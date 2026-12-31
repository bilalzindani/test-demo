"""Finish: upscale, glow, a thin streak off the brightest points, a lens kick on the hits, grain. python post.py <frames dir> <out.mp4> [WxH] [mix.wav]"""
import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import sys,os,subprocess,numpy as np,cv2
from multiprocessing import Pool
cv2.setNumThreads(1)
SHOTS=dict(A=(0,137),B=(137,186),C=(186,236),D=(236,285),E=(285,335),F=(335,384),G=(384,433),H=(433,606)); D=sys.argv[1]; OUT=sys.argv[2]; W,H=map(int,(sys.argv[3] if len(sys.argv)>3 else "1080x1920").split("x")); MIX=sys.argv[4] if len(sys.argv)>4 else f"{W}/mix.wav"
BF=.4113*30; HITS=[(14,1.0),(101,.4),(113,.4),(125,.5),(137,1.0)]+[(186+BF*k,.35) for k in range(4)]+[(236,.6)]+[(285+BF*k,.5) for k in range(4)]+[(335,.7),(384,.7),(434,1.0),(433+BF*4,.45),(433+BF*8,1.0)]
F=[f"{D}/{k}{i:04d}.jpg" for k,(a,b) in SHOTS.items() for i in range(1,b-a+1)]
def lens(im,k):   # red and blue pulled apart from the centre
    h,w=im.shape[:2]; o=im.copy()
    for c,s in((2,1+k),(0,1-k)): o[...,c]=cv2.warpAffine(im[...,c],np.float32([[s,0,w/2*(1-s)],[0,s,h/2*(1-s)]]),(w,h),borderMode=cv2.BORDER_REFLECT)
    return o
def one(n):
    im=cv2.imread(F[n]); im=cv2.resize(im,(W,H),interpolation=cv2.INTER_LANCZOS4) if im.shape[1]!=W else im; x=im.astype(np.float32)/255; s=W/1080
    b=cv2.GaussianBlur(x,(0,0),1.1*s+.01); x=np.clip(x+(x-b)*.55,0,1)
    k=sum(a*np.exp(-(n-f)/3.2) for f,a in HITS if n>=f)
    if k>.04: x=lens(x,.0065*min(k,1.1))
    lin=x**2.2; sm=cv2.resize(lin,(W//4,H//4),interpolation=cv2.INTER_AREA); L=sm.max(2,keepdims=True); hi=sm*np.clip((L-.42)/.4,0,1)
    g=.16*cv2.GaussianBlur(hi,(0,0),3*s)+.13*cv2.GaussianBlur(hi,(0,0),11*s)+.11*cv2.GaussianBlur(hi,(0,0),34*s)
    pk=sm*np.clip((L-.80)/.2,0,1); st=cv2.GaussianBlur(cv2.GaussianBlur(pk,(0,0),sigmaX=1,sigmaY=.8),(0,0),sigmaX=46*s,sigmaY=.9); g+=st*np.float32([.55,.42,.40])*.30
    lin=lin*(1+.45*min(k,1.1))+cv2.resize(g,(W,H),interpolation=cv2.INTER_LINEAR)*(1+.7*min(k,1.1)); lin=np.where(lin>.8,.8+.2*np.tanh((lin-.8)/.2),lin); y=np.clip(lin,0,1)**(1/2.2)
    y=np.clip((y-.018)/.982,0,1); m=y.mean(2,keepdims=True); y=m+(y-m)*1.13; y=y+.05*np.sin((y-.5)*np.pi)*(1-abs(2*y-1))
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32); r=((xx/W-.5)**2*.8+(yy/H-.5)**2)[...,None]; y*=1-.42*np.clip(r-.10,0,1)
    rg=np.random.default_rng(n); y=y+rg.normal(0,.0115,(H,W,1)).astype(np.float32)*(1-.5*np.clip(y,0,1)); return (np.clip(y,0,1)*255+.5).astype(np.uint8).tobytes()
if __name__=="__main__":
    miss=[f for f in F if not os.path.exists(f)]; print("frames",len(F),"missing",len(miss),miss[:3]); 
    if miss: sys.exit(1)
    p=subprocess.Popen(["ffmpeg","-v","error","-y","-f","rawvideo","-pix_fmt","bgr24","-s",f"{W}x{H}","-r","30","-i","-","-i",MIX,"-map","0:v","-map","1:a","-vf","scale=out_color_matrix=bt709:out_range=tv,format=yuv420p","-c:v","libx264","-preset","slow","-crf","17","-maxrate","24M","-bufsize","48M","-profile:v","high","-colorspace","bt709","-color_primaries","bt709","-color_trc","bt709","-c:a","aac","-b:a","256k","-shortest","-movflags","+faststart",OUT],stdin=subprocess.PIPE)
    with Pool(4) as q:
        for b in q.imap(one,range(len(F)),chunksize=2): p.stdin.write(b)
    p.stdin.close(); print("exit",p.wait())
