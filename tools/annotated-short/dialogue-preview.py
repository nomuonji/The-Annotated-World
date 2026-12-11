#!/usr/bin/env python3
"""Private two-host English dialogue preview. No upload or publication capability."""
import argparse, hashlib, json, math, re, subprocess, wave
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import soundfile as sf

ROOT=Path(__file__).resolve().parents[2]
W,H,FPS,SR=720,1280,24,24000
PAPER,INK,GOLD,TEAL,DARK="#f5eddf","#18363b","#e0b276","#9bc2bd","#12292e"
VOICE={"MAYA":"af_heart","LEO":"am_michael"}
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def require(condition,message):
    if not condition: raise ValueError(message)
def validate(m):
    require(m.get("format")=="dialogue-preview-v1" and m.get("publicationApproved") is False,"Private preview only")
    s=m["source"]; slug=s["slug"]; chapter=s["chapter"]
    require(bool(re.fullmatch(r"[a-z0-9-]+",slug)) and bool(re.fullmatch(r"ch[0-9]+",chapter)),"Invalid source path")
    p=ROOT/"src/content/documents"/slug/"chapters"/(chapter+".json")
    data=p.read_bytes()
    blob=hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()
    require(blob==s["chapterBlob"],"Source blob changed")
    originals={x["id"]:x["english"] for x in json.loads(data)["utterances"]}
    turns=m["turns"]
    require(4<=len(turns)<=24 and set(x["speaker"] for x in turns)==set(VOICE),"Need two actual hosts")
    quoted=[]
    for t in turns:
        require(t["speaker"] in VOICE and isinstance(t["en"],str) and 0<len(t["en"])<=165 and 0<len(t["ja"])<=85,"Cue exceeds layout budget")
        require(t["scene"] in ["question","familiar","novel","quote","syntax","recall"],"Unknown scene")
        if t.get("quoteId"): quoted.append(t)
        else: require(t["scene"]!="quote","Unattributed quote")
    require(bool(quoted),"At least one source quote required")
    for key in set(t["quoteId"] for t in quoted):
        require(" ".join(t["en"] for t in quoted if t["quoteId"]==key)==originals[key],"Quotation must reproduce full frozen utterance")
    return turns
def font(n,j=False,b=False):
    p=("/usr/share/fonts/opentype/noto/NotoSansCJK-"+("Bold" if b else "Regular")+".ttc") if j else "/usr/share/fonts/truetype/dejavu/DejaVuSans"+("-Bold" if b else "")+".ttf"
    return ImageFont.truetype(p,n)
def lines(d,s,f,w,j=False):
    words=list(s) if j else s.split();sep="" if j else " ";out=[];cur=""
    for x in words:
        test=cur+sep+x if cur else x
        if cur and d.textlength(test,font=f)>w:out.append(cur);cur=x
        else:cur=test
    if cur:out.append(cur)
    return out
def draw_text(d,xy,text,n,fill,b=False,j=False,anchor=None):
    d.text(xy,text,font=font(n,j,b),fill=fill,anchor=anchor)
def host(d,x,name,active,level):
    col=GOLD if name=="MAYA" else TEAL
    d.rounded_rectangle((x,235,x+296,422),radius=22,fill="#203d42",outline=col if active else "#39565a",width=3 if active else 1)
    # Original pictogram: studio microphone, stand, and speech indicator.
    cx=x+66;cy=309
    d.rounded_rectangle((cx-18,cy-39,cx+18,cy+12),radius=16,fill=col if active else "#63807e")
    d.arc((cx-29,cy-34,cx+29,cy+29),0,180,fill=col,width=4)
    d.line((cx,cy+27,cx,cy+43),fill=col,width=4);d.line((cx-22,cy+43,cx+22,cy+43),fill=col,width=4)
    draw_text(d,(x+108,263),name,25,col,True)
    draw_text(d,(x+108,303),"HOST 01" if name=="MAYA" else "HOST 02",17,PAPER)
    for k in range(12):
        h=5+int((level if active else 0)*36*(.45+.55*math.sin(k*1.2)**2))
        d.rounded_rectangle((x+110+12*k,369-h,x+116+12*k,369+h),radius=2,fill=col if active else "#486467")
def diagram(d,scene):
    d.rounded_rectangle((48,450,672,617),radius=18,fill="#23434a")
    if scene in ("familiar","novel","question"):
        for k in range(4):
            x=92+k*84
            d.rounded_rectangle((x,483,x+53,533),radius=6,outline="#739a96",width=3)
            d.line((x+10,509,x+43,509),fill="#739a96",width=3)
        d.line((442,509,489,509),fill=GOLD,width=4);d.polygon([(489,509),(473,499),(473,519)],fill=GOLD)
        # A new outline interrupts the repeated sequence; no claim of scientific mechanism.
        cx=564;cy=508;pts=[(cx+math.cos(k*math.pi/6)*(35 if k%2==0 else 17),cy+math.sin(k*math.pi/6)*(35 if k%2==0 else 17)) for k in range(12)]
        d.polygon(pts,outline=GOLD,fill="#36575b")
        draw_text(d,(92,560),"慣れ・反復",24,TEAL,j=True)
        draw_text(d,(535,560),"新奇性",24,GOLD,j=True)
    elif scene=="syntax":
        draw_text(d,(360,485),"It is   THIS   that ...",36,PAPER,True,anchor="ma")
        d.line((285,540,432,540),fill=GOLD,width=4)
        draw_text(d,(360,560),"this = 直前の論理",25,GOLD,j=True,anchor="ma")
    elif scene=="quote":
        draw_text(d,(360,482),"THE SPECTATOR",28,GOLD,True,anchor="ma")
        draw_text(d,(360,532),"No. 412   /   1712",26,PAPER,anchor="ma")
        draw_text(d,(360,575),"原文引用・ホストによる朗読",20,TEAL,j=True,anchor="ma")
    else:
        draw_text(d,(360,485),"EXPLAIN IT YOURSELF",27,GOLD,True,anchor="ma")
        draw_text(d,(360,548),"なぜ奇妙なものに惹かれる？",29,PAPER,j=True,anchor="ma")
def render(manifest,out):
    m=json.loads(manifest.read_text());turns=validate(m)
    from kokoro import KPipeline
    out.mkdir(parents=True,exist_ok=False)
    audio_dir=out/"audio";audio_dir.mkdir()
    pipe=KPipeline(lang_code="a",repo_id="hexgrad/Kokoro-82M",device="cpu")
    pieces=[];timeline=[];position=0
    for i,t in enumerate(turns):
        chunks=[np.asarray(r.audio,dtype=np.float32) for r in pipe(t["en"],voice=VOICE[t["speaker"]],speed=.96) if r.audio is not None]
        require(bool(chunks),"Missing speech")
        a=np.concatenate(chunks);require(np.isfinite(a).all() and len(a)>2400 and float(np.max(np.abs(a)))>.001,"Invalid speech")
        # Normalize each voice gently; do not alter its natural pace.
        a=a*min(1.5,.82/float(np.max(np.abs(a))))
        p=audio_dir/f"{i:02d}.wav";sf.write(p,a,SR,subtype="PCM_16")
        gap=0.35 if i<len(turns)-1 else 1.2
        timeline.append({**t,"voice":VOICE[t["speaker"]],"start":position/SR,"speechEnd":(position+len(a))/SR,"end":(position+len(a)+int(gap*SR))/SR,"audioSha256":sha(p)})
        pieces.extend([a,np.zeros(int(gap*SR),np.float32)]);position+=len(a)+int(gap*SR)
    audio=np.concatenate(pieces);total=len(audio)/SR
    sf.write(out/"dialogue.wav",audio,SR,subtype="PCM_16")
    def frame(tm):
        i=next((k for k,v in enumerate(timeline) if tm<v["end"]),len(timeline)-1);v=timeline[i]
        im=Image.new("RGB",(W,H),DARK);d=ImageDraw.Draw(im)
        draw_text(d,(48,47),"THE ANNOTATED WORLD",23,GOLD,True)
        draw_text(d,(48,85),"READING ROOM  /  TWO HOSTS",18,TEAL)
        d.line((48,118,672,118),fill="#4b696c",width=1)
        draw_text(d,(48,139),m["titleLine1"],37,PAPER,True);draw_text(d,(48,184),m["titleLine2"],37,PAPER,True)
        a0=int(tm*SR);sample=audio[a0:min(len(audio),a0+int(SR/FPS))]
        level=min(1.,float(np.sqrt(np.mean(sample**2)))*8) if len(sample) else 0.
        for x,n in [(48,"MAYA"),(376,"LEO")]:host(d,x,n,n==v["speaker"] and tm<v["speechEnd"],level)
        diagram(d,v["scene"])
        d.rounded_rectangle((48,640,672,1068),radius=22,fill=PAPER)
        draw_text(d,(72,661),"ADDISON  /  ORIGINAL TEXT" if v.get("quoteId") else v["speaker"]+"  /  EDITORIAL DIALOGUE",18,"#45696b",True)
        ef=font(34,b=True);en=lines(d,v["en"],ef,570)
        if len(en)>5:ef=font(29,b=True);en=lines(d,v["en"],ef,570)
        y=704
        for ln in en:d.text((72,y),ln,font=ef,fill=INK);y+=ef.size+9
        d.line((72,y+5,648,y+5),fill="#c8bdad",width=1);y+=27
        jf=font(26,j=True)
        for ln in lines(d,v["ja"],jf,570,True):d.text((72,y),ln,font=jf,fill="#365659");y+=37
        require(y<=1064,f"Caption overflow cue {i}: {y}")
        draw_text(d,(48,1090),"架空のホスト・合成音声 / 原文は区別して表示",19,TEAL,j=True)
        d.rounded_rectangle((48,1164,672,1170),radius=3,fill="#426268")
        d.rounded_rectangle((48,1164,48+624*min(1,tm/total),1170),radius=3,fill=GOLD)
        return im
    # Preflight every cue; contact sheet from exact renderer.
    thumbs=[]
    for i,v in enumerate(timeline):
        img=frame(v["start"]+min(.1,(v["end"]-v["start"])/2));img.save(out/f"cue-{i:02d}.png");thumbs.append(img.resize((216,384)))
    sheet=Image.new("RGB",(216*4,384*math.ceil(len(thumbs)/4)),DARK)
    for i,img in enumerate(thumbs):sheet.paste(img,((i%4)*216,(i//4)*384))
    sheet.save(out/"contact-sheet.png")
    video=out/"dialogue.mp4"
    cmd=["ffmpeg","-y","-loglevel","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}","-r",str(FPS),"-i","-","-i",str(out/"dialogue.wav"),"-c:v","libx264","-preset","fast","-crf","21","-pix_fmt","yuv420p","-c:a","aac","-b:a","128k","-movflags","+faststart","-shortest",str(video)]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    for i in range(math.ceil(total*FPS)):p.stdin.write(frame(i/FPS).tobytes())
    p.stdin.close();require(p.wait()==0,"FFmpeg render failed")
    subprocess.run(["ffmpeg","-v","error","-xerror","-i",str(video),"-f","null","-"],check=True)
    def srt_time(s):
        n=round(s*1000);return f"{n//3600000:02d}:{n//60000%60:02d}:{n//1000%60:02d},{n%1000:03d}"
    (out/"dialogue.srt").write_text("\n".join(f"{i+1}\n{srt_time(v['start'])} --> {srt_time(v['end'])}\n{v['speaker']}: {v['en']}\n{v['ja']}\n" for i,v in enumerate(timeline)))
    report={"source":m["source"],"model":"hexgrad/Kokoro-82M","voices":VOICE,"license":"Apache-2.0 (model; confirm voice/material terms separately)","durationSec":total,"mp4Sha256":sha(video),"timeline":timeline,"publicationApproved":False,"checks":"frozen Git blob, verbatim quote, distinct voice IDs, cue bounds, full FFmpeg decode","limitations":"No independent human listening, viewer test or publication approval."}
    (out/"voice-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k!="timeline"},ensure_ascii=False))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("manifest",type=Path);p.add_argument("--out",type=Path,required=True);p.add_argument("--validate-only",action="store_true");a=p.parse_args()
    if a.validate_only: validate(json.loads(a.manifest.read_text()));print("Validated frozen source and dialogue cues")
    else:render(a.manifest,a.out)
