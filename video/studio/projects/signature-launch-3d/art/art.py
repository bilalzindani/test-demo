"""Flat art for the 3D: the film's gold mask (logo traced from the box, the film's own words set in type), the lock screen."""
import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import json, cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont
F=f"{K}/assets/fonts/"; A=f"{W}/art/"
art=json.load(open(A+"logo.json"))
art["S"]=[c for c in art["S"] if abs(c["area"])>500]
json.dump(art,open(A+"logo.json","w"))
W,H=1080,2340; SS=2
m=np.zeros((H*SS,W*SS),np.uint8)
def put(g,cx,y0,k,shear=0.0,base=None):
    P=[np.array(c["pts"]) for c in art[g]]; al=np.vstack(P); mx=(LX0+LX1)/2
    ps=[]
    for p in P:
        x=(p[:,0]-mx)*k; y=(p[:,1]-LY0)*k; x=x+(base*k-y)*shear if base else x
        ps.append(np.round(np.stack([cx+x,y0+y],1)*SS*16).astype(np.int32))
    cv2.fillPoly(m,ps,255,cv2.LINE_AA,4)
al=np.vstack([np.array(c["pts"]) for c in art["SIG"]]); LX0,LX1=al[:,0].min(),al[:,0].max()
LY0=min(np.array(c["pts"])[:,1].min() for c in art["S"]); LY1=al[:,1].max()
k=820/(LX1-LX0)
put("S",W/2,270,k,0.14,LY1-LY0); put("SIG",W/2,270,k,0.14,LY1-LY0); put("COMBO",W/2,270,k)
im=Image.fromarray(m); d=ImageDraw.Draw(im)
def text(s,x,y,size,font,wt=None,track=0,anchor="m"):
    f=ImageFont.truetype(F+font,size*SS)
    if wt: f.set_variation_by_axes([wt])
    w=sum(f.getlength(c) for c in s)+track*SS*(len(s)-1); X=x*SS-(w/2 if anchor=="m" else 0)
    for c in s: d.text((X,y*SS),c,font=f,fill=235); X+=f.getlength(c)+track*SS
text("MOBILE LCD & TOUCH PANELS",W/2,905,44,"inter-tight-var.ttf",600,7)
rows=["Scratch Resistant","Anti Fingerprint","Smooth Touch","Bubble Free"]
for i,r in enumerate(rows):
    y=1130+i*138; cx,cy=430,y+45
    d.ellipse([(cx-42)*SS,(cy-42)*SS,(cx+42)*SS,(cy+42)*SS],outline=235,width=6*SS)
    a,b=r.split(" ",1)
    text(a,500,y+6,34,"inter-tight-var.ttf",600,1,"l"); text(b,500,y+46,34,"inter-tight-var.ttf",600,1,"l")
c=(430,1175); d.line([(c[0]-18)*SS,(c[1]+18)*SS,(c[0]+18)*SS,(c[1]-18)*SS],fill=235,width=7*SS)
for r in (10,19,28): d.arc([(430-r)*SS,(1313-r)*SS,(430+r)*SS,(1313+r)*SS],150,400,fill=235,width=4*SS)
d.ellipse([(418)*SS,(1439)*SS,(442)*SS,(1463)*SS],fill=235); d.arc([(430-26)*SS,(1451-26)*SS,(430+26)*SS,(1451+26)*SS],200,340,fill=235,width=5*SS)
d.ellipse([(414)*SS,(1575)*SS,(438)*SS,(1599)*SS],outline=235,width=5*SS); d.ellipse([(438)*SS,(1567)*SS,(450)*SS,(1579)*SS],outline=235,width=4*SS)
text("QUALITY    |    TRUST    |    ALWAYS",W/2,1790,38,"inter-tight-var.ttf",600,4)
d.line([165*SS,1850*SS,915*SS,1850*SS],fill=235,width=4*SS)
text("Signature Combo",W/2,1900,92,"great-vibes.ttf"); text("Your Best Choice",W/2,2000,92,"great-vibes.ttf")
im=im.resize((W,H),Image.LANCZOS); im.save(A+"film_mask.png")
# a plain lock screen for the phone that breaks (no maker's look: a gradient, a clock)
y,x=np.mgrid[0:H,0:W].astype(np.float32); u=x/W; v=y/H
g=np.zeros((H,W,3),np.float32)
for (cx,cy,r,col) in [(0.2,0.2,0.75,(30,120,255)),(0.95,0.45,0.7,(190,40,255)),(0.15,0.85,0.7,(0,220,230)),(0.8,1.0,0.6,(255,70,140))]:
    q=np.exp(-(((u-cx)**2+((v-cy)*H/W/1.6)**2)/(r*r*0.35))); g+=q[...,None]*np.array(col,np.float32)
g=np.clip(g,0,255).astype(np.uint8); L=Image.fromarray(g); d=ImageDraw.Draw(L)
f=ImageFont.truetype(F+"inter-tight-var.ttf",300); f.set_variation_by_axes([700]); d.text((W/2,470),"11:59",font=f,fill=(255,255,255),anchor="mm")

L.save(A+"lock.png")
b=cv2.imread("/tmp/claude-0/s/883685229973/scratchpad/sig/box_front.png"); cv2.imwrite(A+"box_front.png",b)
