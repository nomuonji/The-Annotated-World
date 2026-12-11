#!/usr/bin/env python3
"""Private two-host English dialogue preview. No upload or publication capability."""
import argparse, hashlib, json, math, re, subprocess, wave
from functools import lru_cache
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
    require(isinstance(m.get("recall"),dict) and 3<=m["recall"].get("seconds",0)<=10,"Recall must be 3–10 seconds")
    require(all(isinstance(m["recall"].get(k),str) and 0<len(m["recall"][k])<=65 for k in ("promptEn","promptJa")),"Recall prompt missing")
    require(isinstance(s.get("author"),str) and 0<len(s["author"])<=35,"Source author required")
    quoted=[]
    for t in turns:
        require(t["speaker"] in VOICE and isinstance(t["en"],str) and 0<len(t["en"])<=165 and 0<len(t["ja"])<=85,"Cue exceeds layout budget")
        require(t["scene"] in ["question","familiar","novel","quote","syntax","recall"],"Unknown scene")
        v=t.get("visual",{})
        require(v.get("kind") in ("question","contrast","sequence","source","focus","answer","recall","stack","book","argument","weigh"),"Invalid visual kind")
        require(all(isinstance(v.get(k),str) and 0<len(v[k])<=58 for k in ("headline","detailJa")),"Missing visual text")
        require(v.get("kind")!="source" or t.get("quoteId"),"Source visual requires quote")
        if t.get("quoteId"): quoted.append(t)
        else: require(t["scene"]!="quote","Unattributed quote")
    require(bool(quoted),"At least one source quote required")
    for key in set(t["quoteId"] for t in quoted):
        require(" ".join(t["en"] for t in quoted if t["quoteId"]==key)==originals[key],"Quotation must reproduce full frozen utterance")
    return turns
@lru_cache(maxsize=128)
def font(n,j=False,b=False):
    p=("/usr/share/fonts/opentype/noto/NotoSansCJK-"+("Bold" if b else "Regular")+".ttc") if j else "/usr/share/fonts/truetype/dejavu/DejaVuSans"+("-Bold" if b else "")+".ttf"
    return ImageFont.truetype(p,n)
def lines(d,s,f,w,j=False):
    words=list(s) if j else s.split();sep="" if j else " ";out=[];cur=""
    for x in words:
        test=cur+sep+x if cur else x
        if cur and d.textlength(test,font=f)>w:
            if j and x in "、。？！：；）】」』〉》…!?.,": 
                require(len(cur)>1,"Cannot keep punctuation with previous character")
                out.append(cur[:-1]);cur=cur[-1]+x
            else:out.append(cur);cur=x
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
def fit_center(d,txt,y,size,fill,j=False,b=False,width=570):
    while d.textlength(txt,font=font(size,j,b))>width and size>17:size-=1
    require(d.textlength(txt,font=font(size,j,b))<=width,"Visual label overflow")
    draw_text(d,(360,y),txt,size,fill,b,j,anchor="ma")
def diagram(d,v):
    kind=v["kind"]
    d.rounded_rectangle((48,450,672,617),radius=18,fill="#23434a")
    # Content is specified by each manifest; no particular author or lesson is embedded.
    if kind=="sequence":
        for k in range(4):
            x=126+k*115
            d.rounded_rectangle((x,469,x+70,490),radius=5,outline=TEAL,width=2)
    elif kind=="contrast":
        d.ellipse((131,470,153,492),outline=TEAL,width=3)
        d.line((163,481,557,481),fill="#52797b",width=2)
        d.polygon([(568,468),(581,481),(568,494),(555,481)],outline=GOLD,width=3)
    elif kind=="source":
        d.polygon([(327,468),(357,473),(357,493),(327,488)],outline=GOLD,width=2)
        d.polygon([(363,473),(393,468),(393,488),(363,493)],outline=GOLD,width=2)
    elif kind=="focus":
        d.line((322,492,398,492),fill=GOLD,width=4)
        d.ellipse((346,466,374,490),outline=GOLD,width=2)
    elif kind=="answer":
        d.line((343,478,355,490,378,467),fill=TEAL,width=4)
    else:
        draw_text(d,(360,467),"?" if kind=="question" else "YOUR TURN",20,GOLD,True,anchor="ma")
    fit_center(d,v["headline"],506,32,GOLD,b=True)
    fit_center(d,v["detailJa"],566,24,PAPER,j=True)
def desk_scene(d,v,tm):
    """Original desk illustrations, schematic rather than historical artifacts."""
    kind=v["kind"];paper="#f6e9d3";line="#977b53"
    d.rounded_rectangle((48,245,672,604),radius=24,fill="#4a3d33")
    d.rounded_rectangle((60,257,660,592),radius=20,fill="#705541")
    for y in (290,380,470,560):
        d.line((70,y,650,y+2),fill="#7e604a",width=2)
    if kind=="stack":
        for i in range(12):
            x=105+(i%4)*127; y=278+(i//4)*56
            d.rounded_rectangle((x,y,x+104,y+44),radius=5,fill=paper,outline=line,width=2)
            draw_text(d,(x+10,y+9),f"{i+1:02d}",16,INK,True)
            d.line((x+37,y+15,x+87,y+15),fill=line,width=3)
            d.line((x+37,y+25,x+77,y+25),fill=line,width=2)
    elif kind in ("book","source","focus"):
        d.rounded_rectangle((103,276,617,463),radius=12,fill="#213e3d")
        d.polygon([(114,284),(352,303),(352,450),(114,432)],fill=paper)
        d.polygon([(368,303),(606,284),(606,432),(368,450)],fill=paper)
        for j in range(7):
            y=322+j*16
            d.line((137,y-12,331,y),fill=line,width=2)
            d.line((389,y,580,y-12),fill=line,width=2)
        d.line((360,305,360,448),fill="#ae8a61",width=3)
        if kind=="focus":
            d.rounded_rectangle((386,348,584,370),radius=4,fill="#e0b276")
            d.line((394,359,574,359),fill=INK,width=3)
        if kind=="source":
            draw_text(d,(360,280),"SOURCE TEXT",19,GOLD,True,anchor="ma")
    elif kind=="argument":
        for x,label in [(118,"A"),(393,"B")]:
            d.rounded_rectangle((x,279,x+209,392),radius=8,fill=paper)
            draw_text(d,(x+14,291),label,24,INK,True)
            for j in range(3):d.line((x+55,306+j*20,x+184-j*9,306+j*20),fill=line,width=3)
        for x in (222,497):
            d.line((x,394,x,421,360,448),fill=GOLD,width=4)
        d.rounded_rectangle((215,439,505,478),radius=6,fill="#263e3c")
        draw_text(d,(360,448),"SAME CONCLUSION",20,PAPER,True,anchor="ma")
    elif kind=="weigh":
        d.line((360,300,360,455),fill=GOLD,width=8)
        d.line((289,455,431,455),fill=GOLD,width=7)
        d.line((170,332,550,332),fill=GOLD,width=7)
        for x in (190,530):
            d.line((x,332,x-61,401,x+61,401,x,332),fill=GOLD,width=3)
            d.arc((x-62,380,x+62,425),0,180,fill=GOLD,width=5)
        draw_text(d,(190,430),"CLAIM",20,PAPER,True,anchor="ma")
        draw_text(d,(530,430),"REASONS",20,PAPER,True,anchor="ma")
    else:
        # The question is a real page being examined, not unrelated ornament.
        d.rounded_rectangle((205,277,515,468),radius=9,fill=paper)
        draw_text(d,(360,311),"?",86,INK,True,anchor="ma")
        d.line((250,427,470,427),fill=line,width=3)
    d.rounded_rectangle((75,490,645,581),radius=12,fill="#203b3a")
    fit_center(d,v["headline"],500,30,GOLD,b=True,width=535)
    fit_center(d,v["detailJa"],545,24,PAPER,j=True,width=535)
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
        gap=0.35 if i<len(turns)-1 else float(m["recall"]["seconds"])
        timeline.append({**t,"voice":VOICE[t["speaker"]],"start":position/SR,"speechEnd":(position+len(a))/SR,"end":(position+len(a)+int(gap*SR))/SR,"audioSha256":sha(p)})
        pieces.extend([a,np.zeros(int(gap*SR),np.float32)]);position+=len(a)+int(gap*SR)
    audio=np.concatenate(pieces);total=len(audio)/SR
    sf.write(out/"dialogue-raw.wav",audio,SR,subtype="PCM_16")
    subprocess.run(["ffmpeg","-y","-v","error","-i",str(out/"dialogue-raw.wav"),"-af","loudnorm=I=-16:TP=-1.5:LRA=11","-ar",str(SR),"-ac","1",str(out/"dialogue.wav")],check=True)
    audio,rate=sf.read(out/"dialogue.wav",dtype="float32");require(rate==SR and abs(len(audio)/SR-total)<.05,"Normalized audio duration changed")
    def frame(tm):
        i=next((k for k,v in enumerate(timeline) if tm<v["end"]),len(timeline)-1);v=timeline[i]
        im=Image.new("RGB",(W,H),DARK);d=ImageDraw.Draw(im)
        draw_text(d,(48,47),"THE ANNOTATED WORLD",23,GOLD,True)
        draw_text(d,(48,85),"READING ROOM  /  TWO HOSTS",18,TEAL)
        d.line((48,118,672,118),fill="#4b696c",width=1)
        draw_text(d,(48,139),m["titleLine1"],37,PAPER,True);draw_text(d,(48,184),m["titleLine2"],37,PAPER,True)
        a0=int(tm*SR);sample=audio[a0:min(len(audio),a0+int(SR/FPS))]
        level=min(1.,float(np.sqrt(np.mean(sample**2)))*8) if len(sample) else 0.
        if m.get("layout")=="desk-v1":
            for x,n in [(48,"MAYA"),(376,"LEO")]:
                active=n==v["speaker"] and tm<v["speechEnd"]
                color=(GOLD if n=="MAYA" else TEAL) if active else "#63807e"
                d.rounded_rectangle((x,230,x+296,242),radius=5,fill=color)
            desk_scene(d,v["visual"],tm)
        else:
            for x,n in [(48,"MAYA"),(376,"LEO")]:host(d,x,n,n==v["speaker"] and tm<v["speechEnd"],level)
            diagram(d,v["visual"])
        d.rounded_rectangle((48,640,672,1068),radius=22,fill=PAPER)
        draw_text(d,(72,661),m["source"]["author"].upper()+"  /  ORIGINAL TEXT" if v.get("quoteId") else v["speaker"]+"  /  EDITORIAL DIALOGUE",18,"#45696b",True)
        ef=font(34,b=True);en=lines(d,v["en"],ef,570)
        if len(en)>5:ef=font(29,b=True);en=lines(d,v["en"],ef,570)
        y=704
        for ln in en:d.text((72,y),ln,font=ef,fill=INK);y+=ef.size+9
        d.line((72,y+5,648,y+5),fill="#c8bdad",width=1);y+=27
        jf=font(26,j=True)
        for ln in lines(d,v["ja"],jf,570,True):d.text((72,y),ln,font=jf,fill="#365659");y+=37
        require(y<=1064,f"Caption overflow cue {i}: {y}")
        if tm>=timeline[-1]["speechEnd"]:
            d.rounded_rectangle((48,640,672,1068),radius=22,fill=PAPER)
            fit_center(d,"THINKING TIME",670,29,INK,b=True)
            draw_text(d,(360,730),str(max(1,math.ceil(total-tm))),110,INK,True,anchor="ma")
            fit_center(d,m["recall"]["promptEn"],900,26,INK,b=True)
            fit_center(d,m["recall"]["promptJa"],956,25,INK,j=True)
        draw_text(d,(48,1090),"架空のホスト・合成音声 / 原文は区別して表示",19,TEAL,j=True)
        d.rounded_rectangle((48,1164,672,1170),radius=3,fill="#426268")
        d.rounded_rectangle((48,1164,48+624*min(1,tm/total),1170),radius=3,fill=GOLD)
        return im
    # Preflight every cue; contact sheet from exact renderer.
    thumbs=[]
    for i,v in enumerate(timeline):
        img=frame(v["start"]+min(.1,(v["end"]-v["start"])/2));img.save(out/f"cue-{i:02d}.png");thumbs.append(img.resize((216,384)))
    thumbs.append(frame(total-1).resize((216,384)))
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
    (out/"dialogue.srt").write_text("\n".join(f"{i+1}\n{srt_time(v['start'])} --> {srt_time(v['speechEnd'] if i==len(timeline)-1 else v['end'])}\n{v['speaker']}: {v['en']}\n{v['ja']}\n" for i,v in enumerate(timeline)))
    report={"recallSeconds":m["recall"]["seconds"],"source":m["source"],"model":"hexgrad/Kokoro-82M","voices":VOICE,"license":"Apache-2.0 (model; confirm voice/material terms separately)","durationSec":total,"mp4Sha256":sha(video),"timeline":timeline,"publicationApproved":False,"checks":"frozen Git blob, verbatim quote, distinct voice IDs, cue bounds, full FFmpeg decode","limitations":"No independent human listening, viewer test or publication approval."}
    (out/"voice-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
    print(json.dumps({k:v for k,v in report.items() if k!="timeline"},ensure_ascii=False))
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("manifest",type=Path);p.add_argument("--out",type=Path,required=True);p.add_argument("--validate-only",action="store_true");a=p.parse_args()
    if a.validate_only:
        import copy
        m=json.loads(a.manifest.read_text());validate(m)
        for mutation in ("quote","rights","recall","visual"):
            bad=copy.deepcopy(m)
            if mutation=="quote": next(t for t in bad["turns"] if t.get("quoteId"))["en"]+=" altered"
            elif mutation=="rights":bad["publicationApproved"]=True
            elif mutation=="recall":bad["recall"]["seconds"]=0
            else:bad["turns"][0]["visual"]["kind"]="unregistered"
            try:validate(bad)
            except (ValueError,KeyError):continue
            raise AssertionError("Negative case accepted: "+mutation)
        print("Validated source and four rejection cases")
    else:render(a.manifest,a.out)
