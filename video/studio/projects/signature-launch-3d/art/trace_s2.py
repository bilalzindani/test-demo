import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import cv2, numpy as np, json
from skimage import measure
from scipy.ndimage import gaussian_filter1d
S="/tmp/claude-0/s/883685229973/scratchpad/sig/"
f=cv2.imread(f"{K}/projects/signature-launch/footage/film_proof.jpg")
x0,y0,x1,y1=610,322,688,427
U=12; a=f[y0:y1,x0:x1].astype(np.float32).max(2)
v=cv2.resize(a,None,fx=U,fy=U,interpolation=cv2.INTER_CUBIC); v=cv2.GaussianBlur(v,(0,0),U*0.42)
v=np.pad(v,2); out=[]
for c in measure.find_contours(v,88):
    c=c[:-1]-2
    if len(c)<40: continue
    ar=0.5*np.sum(c[:,1]*np.roll(c[:,0],-1)-np.roll(c[:,1],-1)*c[:,0])
    if abs(ar)/U/U<12: continue
    p=np.vstack([c,c[:1]]); L=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]
    n=int(L[-1]/2.5); t=np.linspace(0,L[-1],n,endpoint=False)
    q=np.stack([np.interp(t,L,p[:,0]),np.interp(t,L,p[:,1])],1); q=gaussian_filter1d(q,2.6,axis=0,mode="wrap")[::2]
    out.append({"pts":[[x/U,y/U] for y,x in q],"area":float(ar/U/U)})
print(len(out),[round(o["area"]) for o in out])
art=json.load(open(f"{W}/art/logo.json"))
# undo the film's slant, scale to the box logo's S height, centre over it
P=[np.array(o["pts"]) for o in out]; allp=np.vstack(P); ymax=allp[:,1].max(); sh=np.tan(np.radians(9))
P=[np.stack([p[:,0]-(ymax-p[:,1])*sh, p[:,1]],1) for p in P]; allp=np.vstack(P)
old=np.vstack([np.array(c["pts"]) for c in art["S"]]) if "S0" not in art else np.array(art["S0"])
art["S0"]=old.tolist()
k=(old[:,1].max()-old[:,1].min())/(allp[:,1].max()-allp[:,1].min())
cx=(old[:,0].max()+old[:,0].min())/2; c0=(allp[:,0].max()+allp[:,0].min())/2
for o,p in zip(out,P): o["pts"]=np.stack([(p[:,0]-c0)*k+cx,(p[:,1]-allp[:,1].min())*k+old[:,1].min()],1).tolist()
art["S"]=out
# keep only Combo's own outlines: the big one with its holes, and the two rules
co=[c for c in art["COMBO"]]; big=max(co,key=lambda c:abs(c["area"])); bp=np.array(big["pts"])
keep=[big]
for c in co:
    p=np.array(c["pts"]); w=np.ptp(p[:,0]); h=np.ptp(p[:,1])
    if c is big: continue
    inside=cv2.pointPolygonTest(bp.astype(np.float32).reshape(-1,1,2),tuple(map(float,p[0])),False)>=0
    if inside and c["area"]*big["area"]<0 or (w>60 and h<25 and p[:,1].min()>520): keep.append(c)
art["COMBO"]=keep; print("combo",[round(c["area"]) for c in keep])
json.dump(art,open(f"{W}/art/logo.json","w"))
W=np.zeros((1240,2050),np.uint8)
for g in ("S","SIG","COMBO"):
    cv2.fillPoly(W,[np.round((np.array(c["pts"])*2-[850,60])*8).astype(np.int32) for c in art[g]],255,cv2.LINE_AA,3)
cv2.imwrite(S+"trace.png",cv2.resize(W,None,fx=.6,fy=.6,interpolation=cv2.INTER_AREA))
