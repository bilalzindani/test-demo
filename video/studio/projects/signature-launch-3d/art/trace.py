import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import cv2, numpy as np, json
from skimage import measure
from scipy.ndimage import gaussian_filter1d
S="/tmp/claude-0/s/883685229973/scratchpad/sig/"
im=cv2.imread(S+"box_front.png")            # 1900x1000
U=4
def region(x0,y0,x1,y1):                    # in 1140x600 preview units
    k=1900/1140; a=im[int(y0*k):int(y1*k), int(x0*k):int(x1*k)]
    return a,(int(x0*k),int(y0*k))
def trace(name,box,thr_rel,min_area,sig):
    a,(ox,oy)=region(*box); b=a.astype(np.float32)
    # gold/brown against cream: low blue, or simply dark
    v=np.minimum(b[...,0], b.mean(2))
    v=cv2.resize(v,None,fx=U,fy=U,interpolation=cv2.INTER_CUBIC); v=cv2.GaussianBlur(v,(0,0),U*0.9)
    bg=cv2.GaussianBlur(cv2.morphologyEx(v,cv2.MORPH_CLOSE,np.ones((121,121),np.uint8)),(0,0),40)
    d=bg-v; thr=thr_rel*np.percentile(d,97)
    d=np.pad(d,2,constant_values=0)
    out=[]
    for c in measure.find_contours(d,thr):
        if len(c)<20: continue
        c=c[:-1]-2; ar=0.5*np.sum(c[:,1]*np.roll(c[:,0],-1)-np.roll(c[:,1],-1)*c[:,0])
        if abs(ar)<min_area*U*U: continue
        # even spacing, then smooth along the outline
        p=np.vstack([c,c[:1]]); L=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
        n=max(16,int(L[-1]/2)); t=np.linspace(0,L[-1],n,endpoint=False)
        q=np.stack([np.interp(t,L,p[:,0]),np.interp(t,L,p[:,1])],1); q=gaussian_filter1d(q,sig,axis=0,mode="wrap")
        q=q[::2]
        out.append({"pts":[[ox+x/U, oy+y/U] for y,x in q],"area":float(ar/U/U)})
    print(name,len(out),[round(o["area"]) for o in out]); return out
art={"S":trace("S",(512,40,632,220),0.42,12,2.2),
     "SIG":trace("SIG",(285,230,855,300),0.45,20,2.0),
     "COMBO":trace("COMBO",(330,284,810,384),0.45,20,1.8)}
json.dump(art,open(f"{W}/art/logo.json","w"))
cv=np.zeros((1000*1,1900,3),np.uint8)
W=np.zeros((720*2,1900*2),np.uint8)
for g,cs in art.items():
    polys=[np.round(np.array(c["pts"])*2*8).astype(np.int32) for c in cs]
    cv2.fillPoly(W,polys,255,cv2.LINE_AA,3)
cv2.imwrite(S+"trace.png",W[60:1300,850:2900][::1,::1])
