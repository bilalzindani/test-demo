import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import json,numpy as np,subprocess
from scipy.ndimage import gaussian_filter1d
# smoother outlines: resample evenly, smooth, keep the letter's size
p=f"{W}/art/logo.json"; a=json.load(open(p))
if not a.get("_smooth"):
    for g,s in (("S",3.2),("SIG",2.6),("COMBO",2.2)):
        for c in a[g]:
            q=np.array(c["pts"]); q=np.vstack([q,q[:1]]); L=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; n=max(24,int(L[-1]/0.8)); t=np.linspace(0,L[-1],n,endpoint=False)
            r=np.stack([np.interp(t,L,q[:,i]) for i in(0,1)],1); r=gaussian_filter1d(r,s,axis=0,mode="wrap"); c["pts"]=r.tolist()
    a["_smooth"]=1; json.dump(a,open(p,"w"))
F=f"{K}/projects/signature-launch/footage/"
# 12 real moments, 60 frames each, cropped to the panel's shape
clips=[("c",0.6),("c",5.6),("c",9.0),("c",14.2),("c",17.6),("c",21.0),("c",23.6),("c",28.6),("c",36.2),("c",41.0),("c",47.2),("a",0.6)]
cell=(270,586); inp=[];flt=[]
for i,(k,t) in enumerate(clips):
    inp+=["-ss",str(t),"-t","2.1","-i",F+k+".mp4"]; flt.append(f"[{i}]fps=30,crop=ih*{cell[0]}/{cell[1]}:ih,scale={cell[0]}:{cell[1]}:flags=lanczos,eq=contrast=1.12:saturation=1.15[v{i}]")
lay="|".join(f"{(i%4)*cell[0]}_{(i//4)*cell[1]}" for i in range(12))
subprocess.run(["ffmpeg","-v","error","-y",*inp,"-filter_complex",";".join(flt)+";"+"".join(f"[v{i}]" for i in range(12))+f"xstack=inputs=12:layout={lay}","-frames:v","60","-q:v","2",f"{W}/atlas/%04d.jpg"],check=True)
subprocess.run(["ffmpeg","-v","error","-y","-ss","46.6","-t","2.1","-i",F+"c.mp4","-vf","fps=30,crop=ih*0.4615:ih,scale=720:-2:flags=lanczos,unsharp=5:5:0.6,eq=contrast=1.12:saturation=1.25","-frames:v","60","-q:v","2",f"{W}/center/%04d.jpg"],check=True)
