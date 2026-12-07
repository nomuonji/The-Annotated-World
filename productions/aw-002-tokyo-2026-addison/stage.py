import json, pathlib, subprocess, hashlib
root=pathlib.Path("release-media")
root.mkdir(exist_ok=True)
p=root/"annotated-short.mp4"
assert hashlib.sha256(p.read_bytes()).hexdigest()=="acdfa9de8d176d574f205272c768f6fc4fc92683b0eff8d3aaae8158dbec9aae"
b=json.loads(pathlib.Path("productions/aw-002-tokyo-2026-addison/brief.json").read_text())
probe=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(p)]))
assert float(probe["format"]["duration"])==179
assert all(float(s["duration"])<=180 for s in probe["streams"])
v=next(s for s in probe["streams"] if s["codec_type"]=="video")
assert (v["width"],v["height"],int(v["nb_frames"]))==(720,1280,4296)
subprocess.run(["ffmpeg","-v","error","-i",str(p),"-f","null","-"],check=True)
timeline=[{"id":s["id"],**c} for s in b["body"] for c in s["cues"]]
(root/"timeline.json").write_text(json.dumps(timeline,ensure_ascii=False,indent=2))
def stamp(t):
    ms=round(t*1000); h,ms=divmod(ms,3600000); m,ms=divmod(ms,60000); s,ms=divmod(ms,1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"
(root/"captions.srt").write_text("\n\n".join(f"{i+1}\n{stamp(c['start'])} --> {stamp(c['end'])}\n"+c.get("ja",c.get("en","")) for i,c in enumerate(timeline))+"\n")
from PIL import Image,ImageDraw
marks=[0,31,32,39,46,53,62,63,71,74,81,82.5,102,107,117,133,138,148,159.5,169,173,178]
sheet=Image.new("RGB",(5*188,((len(marks)+4)//5)*350),"#e1ded7")
d=ImageDraw.Draw(sheet)
for i,t in enumerate(marks):
    raw=subprocess.check_output(["ffmpeg","-v","error","-ss",str(t),"-i",str(p),"-frames:v","1","-vf","scale=180:320","-f","rawvideo","-pix_fmt","rgb24","-threads","1","-"])
    x=i%5*188+4;y=i//5*350+4;sheet.paste(Image.frombytes("RGB",(180,320),raw),(x,y));d.text((x+3,y+325),str(t),fill="#19272b")
sheet.save(root/"contact-sheet.jpg",quality=94)
(root/"report.json").write_text(json.dumps({"durationSec":179,"cueCount":len(timeline),"sha256":"acdfa9de8d176d574f205272c768f6fc4fc92683b0eff8d3aaae8158dbec9aae","frames":4296,"fullDecode":True,"source":"approved exact trimmed V13"},indent=2))
from faster_whisper import WhisperModel
model=WhisperModel("small",device="cpu",compute_type="int8")
import difflib,re,unicodedata
def norm(s):return "".join(c for c in unicodedata.normalize("NFKC",s).lower() if c.isalnum())
audit=[]
for c in timeline:
    audio=root/"speech.wav"
    subprocess.run(["ffmpeg","-v","error","-y","-ss",str(c["start"]),"-i",str(p),"-t",str(c["end"]-c["start"]),"-ac","1","-ar","16000",str(audio)],check=True)
    lang="ja" if "ja" in c else "en";expected=c[lang]
    parts,_=model.transcribe(str(audio),language=lang,beam_size=3,condition_on_previous_text=False,temperature=0)
    heard=" ".join(s.text for s in parts)
    audit.append({"id":c["id"],"language":lang,"expected":expected,"heard":heard,"similarity":difflib.SequenceMatcher(None,norm(expected),norm(heard)).ratio()})
audio.unlink(missing_ok=True)
(root/"speech-audit.json").write_text(json.dumps(audit,ensure_ascii=False,indent=2))
print(json.dumps(audit,ensure_ascii=False))
