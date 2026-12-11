#!/usr/bin/env python3
"""Verify an immutable prior preview; no publish/upload or rerender side effects."""
import argparse, hashlib, json, re, shutil, subprocess, tempfile, zipfile
from pathlib import Path

def require(ok,msg):
    if not ok: raise ValueError(msg)
def digest(data): return hashlib.sha256(data).hexdigest()
def blob(data): return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()
def read(p): return json.loads(p.read_text())
def plan(folder):
    p=folder/"status.json"
    if not p.is_file():return None
    s=read(p)
    if s.get("stage")!="rendered" or s.get("script",{}).get("renderMatchesBrief") is not True:return None
    b=(folder/"brief.json").read_bytes();j=json.loads(b);r=s["render"]
    require(s["clipId"]==folder.name and re.fullmatch(r"aw-[0-9]{3}-[a-z0-9-]+",s["clipId"]),"Invalid clip ID")
    require(r.get("renderMatchesBrief") is True and r.get("derivedBriefBlob")==blob(b),"Pinned brief mismatch")
    require(j["publication"]["approved"] is False and r["publicationApproved"] is False,"Private rendered stage only")
    m=re.fullmatch(r"https://github\.com/nomuonji/The-Annotated-World/actions/runs/([0-9]+)/artifacts/([0-9]+)",r["artifactUrl"])
    require(m and re.fullmatch(r"[a-f0-9]{64}",r["sha256"]) and re.fullmatch(r"[a-f0-9]{40}",r["sourceRevision"]),"Invalid pinned receipt")
    h=j["selectedHook"];require(re.fullmatch(r"[a-zA-Z0-9_-]+",h),"Invalid hook")
    return {"clip":s["clipId"],"sha":r["sha256"],"run":m[1],"artifact":m[2],"sourceRevision":r["sourceRevision"],"briefBlob":blob(b),"hook":h}
def api(path):return json.loads(subprocess.check_output(["gh","api",path]))
def download(folder,out):
    p=plan(folder);require(p,"Not a pinned rendered clip")
    repo="repos/nomuonji/The-Annotated-World"
    run=api(repo+"/actions/runs/"+p["run"])
    require(run["conclusion"]=="success" and run["head_sha"]==p["sourceRevision"] and run["path"]==".github/workflows/annotated-production-preview.yml","Artifact source workflow mismatch")
    a=api(repo+"/actions/artifacts/"+p["artifact"])
    require(a["expired"] is False and a["workflow_run"]["id"]==int(p["run"]) and a["name"]=="annotated-production-preview","Artifact identity mismatch")
    out.mkdir(parents=True,exist_ok=False)
    with tempfile.TemporaryDirectory() as td:
        archive=Path(td)/"artifact.zip"
        with archive.open("wb") as f:subprocess.run(["gh","api",repo+"/actions/artifacts/"+p["artifact"]+"/zip"],stdout=f,check=True)
        zbytes=archive.read_bytes()
        if a.get("digest"):require(a["digest"]=="sha256:"+digest(zbytes),"ZIP digest mismatch")
        with zipfile.ZipFile(archive) as z:
            names=z.namelist()
            require(len(set(names))==len(names),"Duplicate ZIP members")
            def exact(name):
                require(name in names,"Missing artifact member: "+name)
                return z.read(name)
            require(blob(exact("brief.json"))==p["briefBlob"],"Artifact brief mismatch")
            media=out/"media";media.mkdir()
            for name in ("annotated-short.mp4","voice-only.wav","timeline.json"):
                data=exact("output/"+p["hook"]+"/"+name)
                if name.endswith(".mp4"):require(digest(data)==p["sha"],"Media hash mismatch")
                (media/name).write_bytes(data)
        (out/"receipt.json").write_text(json.dumps({**p,"zipSha256":digest(zbytes),"publicationApproved":False},indent=2)+"\n")
def main():
    parser=argparse.ArgumentParser();parser.add_argument("mode",choices=["plan","download"]);parser.add_argument("folder",type=Path);parser.add_argument("--out",type=Path);a=parser.parse_args()
    if a.mode=="plan":
        p=plan(a.folder);print("PINNED_PREVIEW="+("true" if p else "false"))
        if p:print("PINNED_CLIP="+p["clip"]+"\nPINNED_MEDIA_SHA="+p["sha"])
    else:download(a.folder,a.out)
if __name__=="__main__":main()
