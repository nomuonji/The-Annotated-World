#!/usr/bin/env python3
"""Approved exam question-start timer; never changes the source timeline or audio."""
import argparse, json, math, subprocess
from fractions import Fraction
from PIL import Image, ImageDraw, ImageFont
WIDTH, HEIGHT, X, Y = 610, 70, 49, 1025
FONT = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
def windows(report, fps, duration):
    result = []
    for item in report['timeline']:
        if 'question' not in item: continue
        a=item['reading'][0]
        c,b=item['decision']
        if not (0 <= a < item['reading'][1] == c < b == item['reveal'][0] < item['reveal'][1] <= duration):
            raise ValueError('reading, decision and reveal must be contiguous and ordered')
        if any(abs(t*fps-round(t*fps)) > 1e-6 for t in (a,c,b)) or (result and a < result[-1][2]):
            raise ValueError('unaligned or overlapping decision windows')
        result.append((a,c,b))
    if not result: raise ValueError('no decision windows')
    return result
def overlay(t, spans, font):
    im=Image.new('RGBA',(WIDTH,HEIGHT))
    for a,c,b in spans:
        if a <= t < b:
            d=ImageDraw.Draw(im)
            d.text((0,3),('読解・思考タイム' if t<c else '思考タイム'),font=font,fill=(255,202,107,255))
            d.text((WIDTH-1,3),f'残り {math.ceil(b-t)} 秒',font=font,fill=(245,239,225,255),anchor='rt')
            d.rounded_rectangle((0,44,WIDTH-1,51),radius=4,fill=(70,85,87,255))
            n=max(1,round(WIDTH*(b-t)/(b-a)))
            d.rounded_rectangle((0,44,n-1,51),radius=min(4,n//2),fill=(255,202,107,255))
            break
    return im
def main():
    ap=argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('timing'); ap.add_argument('output'); ap.add_argument('--font',default=FONT); args=ap.parse_args()
    report=json.load(open(args.timing)); probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_streams','-of','json',args.video]))['streams'][0]
    fps=float(Fraction(probe['r_frame_rate'])); duration=float(probe['duration']); frames=int(probe['nb_frames'])
    if (probe['width'],probe['height'])!=(720,1280) or fps!=24 or abs(duration-report['duration'])>1e-6 or frames!=round(duration*fps):
        raise ValueError('video does not match approved timing manifest')
    spans=windows(report,fps,duration); font=ImageFont.truetype(args.font,23,index=0)
    cmd=['ffmpeg','-y','-v','error','-filter_complex_threads','2','-i',args.video,'-f','rawvideo','-pixel_format','rgba','-video_size',f'{WIDTH}x{HEIGHT}','-framerate',str(int(fps)),'-i','-','-filter_complex',f'[0:v][1:v]overlay={X}:{Y}:format=auto[v]','-map','[v]','-map','0:a:0','-c:v','libx264','-preset','veryfast','-crf','17','-threads','4','-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart',args.output]
    p=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    blank=Image.new('RGBA',(WIDTH,HEIGHT)).tobytes()
    for i in range(frames):
        t=i/fps
        p.stdin.write(overlay(t,spans,font).tobytes() if any(a<=t<b for a,c,b in spans) else blank)
    p.stdin.close()
    if p.wait(): raise RuntimeError('ffmpeg failed')
if __name__=='__main__': main()
