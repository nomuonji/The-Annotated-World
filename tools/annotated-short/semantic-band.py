#!/usr/bin/env python3
"""Non-destructive semantic animation pass for a pinned annotated-short review.
Find whitespace in original frames; never draw over original quotation/translation.
Audio is stream-copied from the stock edit. No publication action."""
import argparse, hashlib, json, math, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

W,H,FPS=720,1280,24
X0,X1=48,635
Y0,Y1=340,1044
GOLD=(222,181,102,255)
INK=(29,67,63,255)
LIGHT=(236,231,211,255)
MUTED=(125,160,151,255)
RED=(192,91,73,255)
FONTPATH="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
JP="/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def frame(path,t):
    b=subprocess.check_output(["ffmpeg","-v","error","-ss",str(max(0,t)),"-i",str(path),"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-"])
    return np.frombuffer(b,np.uint8).reshape(H,W,3)
def safe_band(path,cue):
    start,end=cue["start"],min(cue["speechEnd"],cue["end"])
    times=[start+(end-start)*p for p in (.15,.5,.85)]
    occupied=np.zeros(H,dtype=bool)
    for t in times:
        a=frame(path,t).astype(np.int16)
        bg=np.median(a[900:1030,670:710],axis=(0,1))
        diff=np.max(np.abs(a[:,X0:X1]-bg),axis=2)
        occupied|=(diff>24).sum(axis=1)>3
    occupied=np.convolve(occupied.astype(int),np.ones(31,dtype=int),mode="same")>0
    allowed=np.flatnonzero(~occupied[Y0:Y1])+Y0
    runs=np.split(allowed,np.where(np.diff(allowed)>1)[0]+1) if len(allowed) else []
    valid=[(int(r[0]),int(r[-1])+1) for r in runs if len(r)>=114]
    if not valid:
        raise ValueError("No safe annotation space: "+str(cue))
    a,b=max(valid,key=lambda z:z[1]-z[0])
    size=min(208,b-a)
    y=a+(b-a-size)//2
    return [X0,y,X1,y+size]
def label(d,x,y,s,c,size=23,jp=False):
    f=ImageFont.truetype(JP if jp else FONTPATH,size)
    d.text((x,y),s,fill=c,font=f,anchor="mm")
def line(d,pts,c,w=3):
    d.line(pts,fill=c,width=w,joint="curve")
def arrow(d,x,y,u,v,c,q=1.0):
    q=max(.07,min(q,1))
    xx=x+(u-x)*q; yy=y+(v-y)*q
    line(d,[(x,y),(xx,yy)],c,4)
    angle=math.atan2(yy-y,xx-x)
    line(d,[(xx-13*math.cos(angle-.5),yy-13*math.sin(angle-.5)),(xx,yy),(xx-13*math.cos(angle+.5),yy-13*math.sin(angle+.5))],c,4)
def book(d,x,y,c,op=0):
    w=31+int(op*7); h=35
    d.rounded_rectangle((x-w,y-h,x+w,y+h),7,outline=c,width=4)
    line(d,[(x,y-h+3),(x,y+h-3)],c,3)
    for k in [-17,-5,7]:
        line(d,[(x-w+8,y+k),(x-7,y+k)],c,2)
        line(d,[(x+7,y+k),(x+w-8,y+k)],c,2)
def plant(d,x,y,c,q,trim=False):
    h=28+int(q*42)
    line(d,[(x-34,y+32),(x+34,y+32)],c,3)
    line(d,[(x,y+30),(x,y+30-h)],c,4)
    for side,k in [(-1,.30),(1,.56),(-1,.78),(1,.93)]:
        if trim and k>.70 and q>.45: continue
        yy=y+30-h*k; dx=side*(17+q*19)
        line(d,[(x,yy),(x+dx,yy-14)],c,3)
        d.ellipse((x+dx-9,yy-22,x+dx+9,yy-4),outline=c,width=3)
    if trim:
        cutx=x+33; cuty=y-28
        line(d,[(cutx-8,cuty-11),(cutx+8,cuty+11)],RED,3)
        line(d,[(cutx+8,cuty-11),(cutx-8,cuty+11)],RED,3)
def eye(d,x,y,c,q):
    d.arc((x-42,y-24,x+42,y+24),190,350,fill=c,width=4)
    d.arc((x-42,y-24,x+42,y+24),10,170,fill=c,width=4)
    shift=int(8*math.sin(q*math.pi*2))
    d.ellipse((x-12+shift,y-12,x+12+shift,y+12),outline=c,width=4)
def compass(d,x,y,c,q):
    d.ellipse((x-32,y-32,x+32,y+32),outline=c,width=4)
    angle=-math.pi/3+math.sin(q*math.pi)*.7
    xx=x+26*math.cos(angle); yy=y+26*math.sin(angle)
    line(d,[(2*x-xx,2*y-yy),(xx,yy)],c,4)
    d.polygon([(xx,yy),(x+9*math.cos(angle+1),y+9*math.sin(angle+1)),(x+9*math.cos(angle-1),y+9*math.sin(angle-1))],fill=c)
def icon(d,kind,x,y,c,q):
    if kind=="study": book(d,x,y,c,q)
    elif kind=="nature": plant(d,x,y,c,q)
    elif kind=="experience": eye(d,x,y,c,q)
    elif kind=="use": compass(d,x,y,c,q)
def panel(i,role,p,portrait):
    # Semantic illustrations are editorial diagrams, not part of the quoted words.
    im=Image.new("RGBA",(584,172),(0,0,0,0)); d=ImageDraw.Draw(im)
    c=GOLD if role=="QUOTE" else INK
    muted=MUTED if role=="QUOTE" else (92,126,113,255)
    fade=min(1,p*8)
    q=1-(1-min(1,p*1.9))**2
    label(d,29,14,"図解",muted,18,True)
    line(d,[(58,14),(565,14)],muted,1)
    y=85
    if i in (2,3):
        if portrait is None: raise ValueError("Portrait required for context scene")
        portrait_tile=ImageOps.fit(portrait,(98,126),method=Image.Resampling.LANCZOS,centering=(.5,.33))
        im.paste(portrait_tile,(43,32))
        label(d,350,66,"FRANCIS BACON",c,26)
        label(d,350,101,"Portrait · 1617",c,22)
        label(d,350,135,"Paul van Somer I",muted,19)
    elif i in (0,1,4,9,10,11,18,19):
        # The order changes with the logic of the original clause.
        if i==0: a,b="study","nature"
        elif i==1: a,b="experience","study"
        elif i==9: a,b="study","nature"
        elif i==10: a,b="study","experience"
        elif i==11: a,b="experience","use"
        elif i==18: a,b="study","use"
        elif i in (4,19):
            for x,k,txt in [(96,"nature","nature"),(292,"study","study"),(486,"experience","experience")]:
                icon(d,k,x,y,c,q); label(d,x,143,txt,c,21)
            arrow(d,246,y,145,y,c,q); arrow(d,437,y,341,y,c,q)
            if i==19:
                arrow(d,145,35,437,35,muted,q)
            a=b=None
        if a is not None:
            icon(d,a,155,y,c,q); icon(d,b,429,y,c,q)
            arrow(d,208,y,372,y,c,q)
            label(d,155,143,a,c,23); label(d,429,143,b,c,23)
    elif i in (5,6):
        plant(d,155,y,c,q,False); label(d,155,143,"natural plants",c,21)
        if i==6:
            arrow(d,217,y,365,y,c,q)
            plant(d,429,y,c,q,True); label(d,429,143,"pruning",c,23)
        else:
            plant(d,429,y,c,q,False); label(d,429,143,"growth",c,21)
    elif i in (7,8):
        book(d,83,y,c,q)
        for dy in (-43,0,43):
            arrow(d,130,y,489,y+dy,c,q)
        if i==8:
            d.rounded_rectangle((318,35,535,133),12,outline=muted,width=4)
            for dy in (-43,43):
                line(d,[(482,y+dy-7),(496,y+dy+7)],RED,4)
                line(d,[(496,y+dy-7),(482,y+dy+7)],RED,4)
            label(d,427,153,"bounded by experience",c,20)
        else:
            label(d,345,143,"general directions",c,23)
    elif i in (12,13,14):
        # Three modes of approaching learning, displayed one by one.
        for j,(x,word) in enumerate([(104,"contemn"),(292,"admire"),(480,"use")]):
            active=j<=i-12
            col=c if active else muted
            book(d,x,y,col,q if j==i-12 else 0)
            if active and j==0:
                line(d,[(x-36,y-37),(x+36,y+37)],RED,5)
            if active and j==1:
                for ang in range(0,360,90):
                    ar=math.radians(ang)
                    line(d,[(x+44*math.cos(ar),y+44*math.sin(ar)),(x+(46+q*8)*math.cos(ar),y+(46+q*8)*math.sin(ar))],col,3)
            if active and j==2: compass(d,x+31,y+7,col,q)
            label(d,x,143,word,col,22)
            if j==i-12: line(d,[(x-57,164),(x-57+114*q,164)],c,4)
    elif i in (15,16,17):
        book(d,126,y,c,q)
        if i==15:
            line(d,[(185,y),(389,y)],muted,3)
            label(d,292,y,"?",c,34)
            compass(d,455,y,muted,q)
        else:
            eye(d,285,y,c,q); compass(d,480,y,c,q)
            arrow(d,334,y,428,y,c,q)
        label(d,126,143,"study",c,22)
        label(d,480,143,"wisdom",c,22)
    else:
        raise ValueError(f"Unmapped cue {i}")
    if fade<1:
        im.putalpha(im.getchannel("A").point(lambda a:int(a*fade)))
    return im
def main():
    ap=argparse.ArgumentParser()
    for arg in ("baseline","stock","timeline","portrait","output"): ap.add_argument("--"+arg,required=True)
    a=ap.parse_args(); out=Path(a.output); out.mkdir(parents=True,exist_ok=True)
    cues=json.loads(Path(a.timeline).read_text())
    if len(cues)!=20: raise ValueError("Expected fixed 20-cue episode")
    boxes=[safe_band(a.baseline,c) for c in cues]
    portrait=Image.open(a.portrait).convert("RGB")
    meta=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",a.stock]))
    v=next(s for s in meta["streams"] if s["codec_type"]=="video")
    n=int(v["nb_frames"]); assert (int(v["width"]),int(v["height"]),v["r_frame_rate"])==(W,H,"24/1")
    target=out/"final.mp4"
    # 587x704 transparent canvas; untouched original region is never painted.
    cmd=["ffmpeg","-v","error","-y","-i",a.stock,"-f","rawvideo","-pix_fmt","rgba","-s",f"{X1-X0}x{Y1-Y0}","-r",str(FPS),"-i","pipe:0","-filter_complex",f"[0:v][1:v]overlay={X0}:{Y0}:format=auto:shortest=1[v]","-map","[v]","-map","0:a","-c:v","libx264","-crf","16","-preset","fast","-pix_fmt","yuv420p","-c:a","copy","-movflags","+faststart",str(target)]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    idx=0
    for f in range(n):
        t=f/FPS
        while idx<len(cues)-1 and t>=cues[idx]["end"]: idx+=1
        c=cues[idx]; b=boxes[idx]
        canvas=Image.new("RGBA",(X1-X0,Y1-Y0),(0,0,0,0))
        if c["start"]<=t<c["speechEnd"]:
            q=(t-c["start"])/max(.01,c["speechEnd"]-c["start"])
            im=panel(idx,c["role"],q,portrait)
            # Uniform fit into measured blank band, never stretch diagrams.
            scale=min((b[2]-b[0]-6)/im.width,(b[3]-b[1])/im.height)
            im=im.resize((round(im.width*scale),round(im.height*scale)),Image.Resampling.LANCZOS)
            canvas.alpha_composite(im,((X1-X0-im.width)//2,b[1]-Y0+(b[3]-b[1]-im.height)//2))
        p.stdin.write(canvas.tobytes())
    p.stdin.close()
    if p.wait(): raise RuntimeError("Render failed")
    subprocess.run(["ffmpeg","-v","error","-i",str(target),"-f","null","-"],check=True)
    new=json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams","-of","json",str(target)]))
    nv=next(s for s in new["streams"] if s["codec_type"]=="video")
    assert int(nv["nb_frames"])==n
    def audiohash(path):
        return subprocess.check_output(["ffmpeg","-v","error","-i",str(path),"-map","0:a:0","-c","copy","-f","hash","-hash","sha256","-"]).decode().strip()
    assert audiohash(a.stock)==audiohash(target)
    report={"baseline_sha256":sha(a.baseline),"stock_sha256":sha(a.stock),"output_sha256":sha(target),"portrait_sha256":sha(a.portrait),"audio_stream_hash":audiohash(target),"frames":n,"duration":nv["duration"],"safe_bands":[{"cue":i,"start":c["start"],"speechEnd":c["speechEnd"],"bbox":b,"role":c["role"]} for i,(c,b) in enumerate(zip(cues,boxes))],"method":"Whitespace sampled at 15/50/85% of each cue; 15px guard. Original video pixels outside panel remain untouched by overlay; encoding may differ.","limitations":"No human listening or independent audience comparison; sample-based whitespace verification, not full-frame pixel proof."}
    (out/"semantic-review.json").write_text(json.dumps(report,ensure_ascii=False,indent=2))
    subprocess.run(["ffmpeg","-v","error","-i",str(target),"-vf","fps=1/3,scale=180:320,tile=5x5","-frames:v","1",str(out/"contact-sheet.jpg")],check=True)
if __name__=="__main__": main()
