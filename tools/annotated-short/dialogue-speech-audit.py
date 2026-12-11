#!/usr/bin/env python3
"""ASR of an immutable dialogue preview. No synthesis, rendering or publishing."""
import argparse, difflib, hashlib, io, json, math, re, subprocess, tempfile, wave, zipfile
from pathlib import Path
REPO="repos/nomuonji/The-Annotated-World"
def require(ok,msg):
    if not ok: raise ValueError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def normalize(t):return re.sub(r"[^a-z0-9]+","",t.lower())
def ratio(a,b):return round(difflib.SequenceMatcher(None,normalize(a),normalize(b),autojunk=False).ratio(),4)
def verify_archive(data,m):
    p=m["pinnedSpeechAudit"]
    require(m["format"]=="dialogue-preview-v1" and m["publicationApproved"] is False,"Private dialogue only")
    require(sha(data)==p["zipSha256"],"ZIP digest mismatch")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names=z.namelist()
        require(len(names)==len(set(names)),"Duplicate ZIP entries")
        report=json.loads(z.read("voice-report.json"))
        video=z.read("dialogue.mp4")
        require(sha(video)==p["mp4Sha256"]==report["mp4Sha256"],"MP4 digest mismatch")
        require(report["publicationApproved"] is False and report["source"]==m["source"],"Source mismatch")
        rows=report["timeline"];turns=m["turns"]
        require(len(rows)==len(turns)>0,"Turn count mismatch")
        last=0
        for i,(r,t) in enumerate(zip(rows,turns)):
            require(all(r.get(k)==t.get(k) for k in ("speaker","en","ja","quoteId","scene","visual")),"Turn text or source mismatch: "+str(i))
            require(r["voice"]==report["voices"][r["speaker"]],"Voice assignment mismatch")
            start,end,finish=(r[k] for k in ("start","speechEnd","end"))
            require(all(math.isfinite(v) for v in (start,end,finish)) and abs(start-last)<.001 and start<end<=finish,"Invalid timeline")
            wav=z.read(f"audio/{i:02d}.wav")
            require(sha(wav)==r["audioSha256"],"WAV digest mismatch")
            with wave.open(io.BytesIO(wav)) as w:
                require(abs(w.getnframes()/w.getframerate()-(end-start))<.001,"WAV duration mismatch")
            last=finish
        require(abs(last-report["durationSec"])<.001,"Duration mismatch")
        return report,video
def api(endpoint):return json.loads(subprocess.check_output(["gh","api",endpoint]))
def audit(m,out):
    p=m["pinnedSpeechAudit"]
    require(isinstance(p["runId"],int) and isinstance(p["artifactId"],int),"Invalid artifact reference")
    require(re.fullmatch(r"[0-9a-f]{40}",p["sourceRevision"]) and all(re.fullmatch(r"[0-9a-f]{64}",p[k]) for k in ("zipSha256","mp4Sha256")),"Invalid digest")
    run=api(REPO+"/actions/runs/"+str(p["runId"]))
    a=api(REPO+"/actions/artifacts/"+str(p["artifactId"]))
    require(run["conclusion"]=="success" and run["head_sha"]==p["sourceRevision"] and run["path"]==".github/workflows/annotated-production-preview.yml","Unexpected source run")
    require(a["expired"] is False and a["workflow_run"]["id"]==p["runId"] and a["name"]=="annotated-production-preview" and a["digest"]=="sha256:"+p["zipSha256"],"Unexpected source artifact")
    data=subprocess.check_output(["gh","api",REPO+"/actions/artifacts/"+str(p["artifactId"])+"/zip"])
    r,video=verify_archive(data,m)
    import numpy as np
    from faster_whisper import WhisperModel
    with tempfile.TemporaryDirectory() as td:
        path=Path(td)/"dialogue.mp4";path.write_bytes(video)
        pcm=subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-vn","-ac","1","-ar","16000","-f","f32le","-"])
    audio=np.frombuffer(pcm,dtype="<f4")
    require(np.isfinite(audio).all() and abs(len(audio)/16000-r["durationSec"])<.1,"Invalid decoded MP4 audio")
    model=WhisperModel("small",device="cpu",compute_type="int8",cpu_threads=4,download_root="/tmp/aw-whisper-cache")
    rows=[]
    for i,t in enumerate(r["timeline"]):
        start=int(round(t["start"]*16000));end=int(round(t["speechEnd"]*16000))
        require(0<=start<end<=len(audio),"Invalid decoded interval")
        part=np.concatenate([np.zeros(3200,dtype=np.float32),audio[start:end],np.zeros(3200,dtype=np.float32)])
        segments,_=model.transcribe(part,language="en",beam_size=4,condition_on_previous_text=False,temperature=0)
        recognized=" ".join(s.text.strip() for s in segments)
        rows.append({"index":i,"speaker":t["speaker"],"quoteId":t.get("quoteId"),"expected":t["en"],"recognized":recognized,"similarity":ratio(t["en"],recognized),"start":t["start"],"speechEnd":t["speechEnd"],"sourceWavSha256":t["audioSha256"]})
    groups={}
    for label,group in [("all",rows),("MAYA",[x for x in rows if x["speaker"]=="MAYA"]),("LEO",[x for x in rows if x["speaker"]=="LEO"]),("original_quotes",[x for x in rows if x["quoteId"]]),("editorial_dialogue",[x for x in rows if not x["quoteId"]])]:
        require(group,"Empty audit group: "+label)
        groups[label]={"cues":len(group),"normalizedSimilarity":ratio(" ".join(x["expected"] for x in group)," ".join(x["recognized"] for x in group))}
    result={"source":p,"publicationApproved":False,"method":"faster-whisper small CPU int8, each original MP4 AAC speech interval independently decoded at 16kHz; no expected text prompt","verifiedWavCount":len(rows),"groups":groups,"cues":rows,"limitations":"ASR similarity is not word accuracy, speaker identity verification, pronunciation clearance, human listening or learning effectiveness. Applies to this exact MP4 only; reused WAVs in another edit require separate mix/timing evidence."}
    out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps({"mp4Sha256":p["mp4Sha256"],"groups":groups,"flagged":[{"index":x["index"],"similarity":x["similarity"],"expected":x["expected"],"recognized":x["recognized"]} for x in rows if x["similarity"]<.95]},ensure_ascii=False))
if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("manifest",type=Path);parser.add_argument("--out",required=True,type=Path);a=parser.parse_args()
    audit(json.loads(a.manifest.read_text()),a.out)
