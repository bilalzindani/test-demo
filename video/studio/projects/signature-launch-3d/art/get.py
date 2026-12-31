import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import json,sys,subprocess,concurrent.futures as cf,numpy as np,urllib.request
exec(open(f"{W}/fsd_find.py").read().split('if __name__')[0])
from pathlib import Path
D=Path(f"{W}/snd"); D.mkdir(exist_ok=True)
def g(i):
    v=I[i]; p=D/f"{i}.wav"
    assert "publicdomain/zero" in v["license"]
    if not p.exists(): p.write_bytes(urllib.request.urlopen(f"https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/{v['split']}/{i}.wav",timeout=40).read())
    r=subprocess.run(["ffmpeg","-v","error","-i",str(p),"-f","f32le","-ac","1","-ar","48000","-"],capture_output=True).stdout; a=np.frombuffer(r,np.float32); h=480; n=len(a)//h
    if n<2: return i,"short"
    e=20*np.log10(np.sqrt((a[:n*h].reshape(n,h)**2).mean(1))+1e-6); k=int(e.argmax()); on=np.where(e>e.max()-6)[0]; body=np.where(e>e.max()-20)[0]
    S=np.abs(np.fft.rfft(a[max(0,(k-5)*h):(k+15)*h])); f=np.fft.rfftfreq(len(a[max(0,(k-5)*h):(k+15)*h]),1/48000); c=(S*f).sum()/S.sum()
    return i,f"{len(a)/48000:5.2f}s peak@{k/100:5.2f} body {body[0]/100:.2f}-{body[-1]/100:.2f} floor {np.percentile(e,10)-e.max():4.0f}dB centroid {c:5.0f}Hz pk {20*np.log10(abs(a).max()+1e-9):4.0f}  {v['title'][:44]}"
ids=sys.argv[1:]
with cf.ThreadPoolExecutor(6) as ex:
    for r in ex.map(g,ids): print(*r)
