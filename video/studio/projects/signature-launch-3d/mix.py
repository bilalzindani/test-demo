"""Hitman (Kevin MacLeod), cut to the film, with real recordings on top. Nothing here is generated: every sound is a file."""
import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import subprocess,numpy as np,sys
SR=48000; DUR=20.2; S=f"{W}/snd/"; MUS=f"{K}/assets/music/hitman.mp3"
def load(p,a=0,d=None,sp=1.0):
    c=["ffmpeg","-v","error"]+(["-ss",str(a)] if a else [])+(["-t",str(d)] if d else [])+["-i",p,"-af",f"asetrate={int(SR*sp)},aresample={SR}" if sp!=1 else "anull","-f","f32le","-ac","2","-ar",str(SR),"-"]
    if sp!=1: c[c.index("-af")+1]=f"aresample={SR},asetrate={int(SR*sp)},aresample={SR}"
    return np.frombuffer(subprocess.run(c,capture_output=True,check=True).stdout,np.float32).reshape(-1,2).copy()
N=int(DUR*SR); fx=np.zeros((N,2)); LOG=[]
def put(i,t,db,a=0,d=None,sp=1.0,pan=0,peak=None,rev=False,fi=.002,fo=.03,use=""):
    """Put recording i on the timeline. t is where its loudest point lands (or its start, with peak=0)."""
    x=load(S+f"{i}.wav",a,d,sp); 
    if rev: x=x[::-1].copy()
    x/=np.abs(x).max()+1e-9; f1,f2=int(fi*SR),int(fo*SR); x[:f1]*=np.linspace(0,1,f1)[:,None]; x[-f2:]*=np.linspace(1,0,f2)[:,None]
    if peak is None:
        h=240; e=(x[:len(x)//h*h].reshape(-1,h,2)**2).sum((1,2)); peak=int(e.argmax())*h/SR
    s=int((t-peak)*SR); x=x*10**(db/20)*np.array([min(1,1-pan),min(1,1+pan)]); b=max(0,-s); s=max(0,s); e=min(N,s+len(x)-b)
    if e>s: fx[s:e]+=x[b:b+e-s]; LOG.append((round(t,2),i,db,use))
B=.4113; D=4.567; F=lambda k,f:({"A":0,"B":137,"C":186,"D":236,"E":285,"F":335,"G":384,"H":433}[k]+f-1)/30
BIG=[60003,60030,60007,59992]; SW=[60005,60009,60013,60004,60002]
# --- the phone flies in and breaks
put(60016,.36,-9,sp=.62,use="bamboo stick"); put(60030,.42,-7,sp=.8,use="bamboo stick")
put(155620,.46,-1.5,a=6.55,use="window pane smashed with a hammer"); put(189575,.46,-6,use="tumbler on a floor"); put(249538,.46,-8,a=.30,use="a phone dropped on cement"); put(136413,.46,-2,sp=.6,use="bass drum, mallet")
put(401619,.75,-13,a=1.36,d=2.2,pan=.4,use="bottle smash tail"); put(378285,1.35,-17,a=1.2,pan=-.5,use="glass on pavement")
for f,i in((26,60005),(39,60009)): put(i,F("A",f),-9,sp=.85,use="bamboo stick"); put(136413,F("A",f)+.02,-7,sp=.72,use="bass drum")
put(126465,2.30,-15,a=12.6,d=1.4,pan=.3,use="light bulb"); put(378285,2.62,-15,a=1.7,d=1.2,pan=-.4,use="glass on pavement"); put(401619,2.95,-17,a=1.6,d=.9,pan=.2,use="bottle smash tail")
# --- rewind: the same real glass, played backwards, thrown back by real swings
for f,i,j,p in((101,155620,60007,-.4),(113,189575,60013,.4),(125,155620,60030,0)):
    t=F("A",f); put(j,t+.05,-5,sp=.78,pan=p,use="bamboo stick"); put(136413,t,-8,sp=.8,use="bass drum")
    put(273647,t+.30,-9,a=.55,d=.9,rev=True,peak=.9*1.0-.03,pan=-p,use="bottle smash, backwards")
put(116965,4.50,-9,a=0,d=1.3,rev=True,peak=1.28,use="crash cymbal, backwards"); put(155620,4.44,-10,a=6.70,d=.55,rev=True,peak=.53,use="window pane, backwards")
# --- DROP: it lands
put(136413,D,0,sp=.5,use="bass drum"); put(48980,D,-3,sp=.8,use="industrial metal door"); put(399449,D+.02,-9,a=.40,sp=.8,use="iron cemetery gate"); put(244693,D+.05,-7,a=.9,d=3.2,fo=1.2,use="thunder"); put(116965,D,-9,fo=1.0,d=3,use="crash cymbal"); put(155620,D+.02,-10,a=.98,d=1.2,use="hammer on glass")
put(360908,D+.38,-13,pan=.3,a=.2,use="coins on a floor"); put(387957,D+.72,-11,a=.55,d=1.6,fo=.4,pan=-.2,use="knife out of a block")
# --- the layers spring apart
for k,(f,i) in enumerate(zip((1,13,26,38),(60007,60013,60004,60009))):
    t=F("C",f); p=(-.35,.35)[k%2]; put(i,t+.04,-6,sp=.9,pan=p,use="bamboo stick"); put(338219,t,-13,a=.30,use="SLR shutter"); put(386113,t,-17,sp=.9+.1*k,pan=-p,use="hammer on steel"); put(146977,t,-9,sp=.8,use="desk dropped")
put(60017,F("C",49),-8,sp=.9,use="bamboo stick"); put(48980,F("D",1),-9,use="metal door")
KA=[0,.24,.45,.24]; KB=[.05,.39,4.93,5.61]
# --- dominoes: one real knock a panel
for i in range(33):
    t=F("D",-3+i*1.42+7)
    if t<F("E",1): put(103999 if i%3 else 104001,t,-13+4*(i%4==0)-i*.08,a=(KA if i%3 else KB)[i%4],d=.16,sp=.95+.012*i,pan=.5*np.sin(i*.4),peak=.02,use="knuckles on wood")
put(327515,F("D",2),-15,a=1.75,d=1.75,peak=0,fo=.2,use="cards being shuffled")
for f,i in((1,60003),(13,60005),(26,60013)): put(i,F("D",f)+.03,-7,sp=.85,use="bamboo stick"); put(136413,F("D",f),-6,sp=.75,use="bass drum")
# --- the tunnel: arrows and big swings going past the ears
put(48980,F("E",1),-7,sp=.9,use="metal door"); put(136413,F("E",1),-3,sp=.6,use="bass drum")
for k,f in enumerate((13,26,38,47)):
    t=F("E",f); p=(-.7,.7)[k%2]; put(BIG[k],t-.03,-3,sp=.66,pan=p,use="bamboo stick"); put(394180,t,-13,sp=.7,pan=-p,use="arrow going past"); put(136413,t,-8,sp=.75,use="bass drum")
put(393955,F("E",47),-9,sp=.8,use="plastic hanger")
# --- the wall of screens
put(136413,F("F",1),-2,sp=.55,use="bass drum"); put(48980,F("F",1),-6,sp=.75,use="metal door"); put(60027,F("F",11),-4,sp=.55,use="bamboo stick")
for k in range(9): put(338219,F("F",9)+k*.055,-19+k*.5,a=.36,d=.14,pan=(-.6,.6)[k%2],sp=.9+.03*k,use="SLR shutter")
for f,i in((13,60007),(17,60005),(26,60030),(30,60009)): put(i,F("F",f)+.02,-8,sp=.8,use="bamboo stick"); put(146977,F("F",f),-6,sp=.75,use="desk dropped")
# --- boxes
put(136413,F("G",1),-2,sp=.55,use="bass drum")
CB=[(.0,.5),(.92,.4),(3.33,.5),(4.57,.6),(7.75,.6),(8.96,.35),(9.31,.25)]; hs=[1+(k-3)*B*30/2 for k in range(12)]; n=0
for k in range(3,12):
    for j in range(3):
        t=F("G",hs[k]+j)
        if t<F("H",0): a,d=CB[n%7]; n+=1; put(215473,t,-9-j*2,a=a,d=d,pan=(-.5,0,.5)[j],sp=.92+.02*(n%5),use="cardboard box")
for f,i in((1,60003),(13,60013),(26,60007),(38,59992)): put(i,F("G",f)-.02,-9,sp=.75,pan=.3,use="bamboo stick"); put(146977,F("G",f),-8,sp=.7,use="desk dropped")
# --- the crown lands, the name arrives a letter at a time
t=F("H",2); put(136413,t,0,sp=.5,use="bass drum"); put(386116,t,-6,use="hammer on a 100 kg anvil"); put(48980,t,-5,sp=.7,use="metal door"); put(185824,t,-14,d=5,fo=3,use="gong"); put(360908,t+.45,-15,a=.2,pan=-.3,use="coins")
for i in range(9):
    t=F("H",1+B*30*(1+i/3)); put(SW[i%5],t-.07,-13,sp=1.0,pan=(-.5+i/8),use="bamboo stick"); put(386113,t,-12,sp=.75+.045*i,pan=(-.5+i/8),use="hammer on steel")
t=F("H",1+B*30*4); put(387957,t+.15,-9,a=.55,d=1.6,fo=.5,use="knife out of a block"); put(60030,t-.05,-5,sp=.75,use="bamboo stick"); put(136413,t,-5,sp=.7,use="bass drum")
for b,i in((5,60007),(6,60013)): t=F("H",1+B*30*b); put(i,t-.02,-8,sp=.7,pan=(-.5,.5)[b-5],use="bamboo stick"); put(146977,t+.18,-6,sp=.75,pan=(-.4,.4)[b-5],use="desk dropped")
put(116965,F("H",1+B*30*8)-.02,-10,d=1.5,rev=True,peak=1.48,use="crash cymbal, backwards")
t=F("H",1+B*30*8); put(136413,t,1,sp=.45,use="bass drum"); put(48980,t,-3,sp=.65,use="metal door"); put(386116,t,-8,sp=.8,use="anvil"); put(116965,t,-7,d=3.2,fo=2,use="crash cymbal"); put(185824,t,-8,d=3,fo=1.6,use="gong"); put(244693,t+.03,-7,a=.9,d=2.6,fo=1.5,use="thunder"); put(363089,t+1.1,-17,a=2.6,d=2.0,fo=.8,pan=.3,use="coins poured out of a jar")
put(387957,t+1.15,-13,a=.55,d=1.5,fo=.6,pan=-.2,use="knife out of a block")
# --- music: 6.17-8.27, then 10.73 on (the join is on a beat), and it rings out by itself
a=load(MUS,6.17,2.13); b=load(MUS,10.70,DUR-2.07+.1); x=int(.03*SR); mus=np.zeros((N,2)); n1=int(2.10*SR); mus[:n1]=a[:n1]; r=np.linspace(0,1,x)[:,None]; mus[n1-x:n1]=mus[n1-x:n1]*np.sqrt(1-r)+b[:x]*np.sqrt(r); e=min(N-n1,len(b)-x); mus[n1:n1+e]=b[x:x+e]; mus/=np.abs(mus).max()
# the music steps back a little under each big hit
env=np.ones(N)
for t,g,l in((.45,.55,.5),(D,.75,.35),(F("H",2),.75,.35),(F("H",1+B*240),.75,.4)):
    k=np.arange(N)/SR-t; env*=np.where(k>=0,1-(1-g)*np.exp(-k/l),1)
fade=np.clip((DUR-np.arange(N)/SR)/.7,0,1); MG=float(sys.argv[1]) if len(sys.argv)>1 else -3.5
def rms(x,a,b): return 20*np.log10(np.sqrt((x[int(a*SR):int(b*SR)]**2).mean())+1e-9)
m=mus*10**(MG/20)*env[:,None]*fade[:,None]; fx=fx*10**(-5/20)*fade[:,None]; out=m+fx
# a breath of nothing before it lands
gap=np.interp(np.arange(N)/SR,[0,4.470,4.485,D-.012,D-.002,DUR],[1,1,0,0,1,1]); out=out*gap[:,None]
for n,a,b in(("smash",0,2.1),("freeze",2.1,3.33),("rewind",3.33,4.5),("land",4.57,6.2),("layers",6.2,7.86),("domino",7.86,9.5),("tunnel",9.5,11.15),("wall",11.15,12.8),("boxes",12.8,14.43),("name",14.43,17.7),("end",17.7,20)): print(f"{n:8} music {rms(m,a,b):6.1f}  fx {rms(fx,a,b):6.1f}")
import wave
def save(p,x): 
    w=wave.open(p,"wb"); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x,-1,1)*32767).astype("<i2").tobytes()); w.close()
pk=np.abs(out).max(); save(f"{W}/raw.wav",out/pk*.98); save(f"{W}/fx.wav",fx/np.abs(fx).max()*.9)
def lufs(f):
    r=subprocess.run(["ffmpeg","-hide_banner","-nostats","-i",f,"-af","ebur128=peak=true:framelog=quiet","-f","null","-"],capture_output=True,text=True).stderr; g=lambda k:[l for l in r.splitlines() if l.strip().startswith(k+":")][-1].split(":")[1].split()[0]; return tuple(float(g(k)) for k in("I","LRA","Peak"))
g=0.0   # one fixed gain, so the quiet before the drop stays quiet; the limiter only touches the biggest hits
for _ in range(4):
    subprocess.run(["ffmpeg","-v","error","-y","-i",f"{W}/raw.wav","-af",f"volume={g}dB,alimiter=limit=.80:attack=3:release=60:level=false,aresample=48000",f"{W}/mix.wav"],check=True); L=lufs(f"{W}/mix.wav")
    if abs(L[0]+13.8)<.15: break
    g+=-13.8-L[0]
print("gain",round(g,1),"I LRA Peak",L); r=subprocess.run(["ffmpeg","-v","error","-i",f"{W}/mix.wav","-f","f32le","-ac","2","-ar","48000","-"],capture_output=True).stdout; o=np.frombuffer(r,np.float32).reshape(-1,2)
print("quiet/drop",round(rms(o,2.2,3.3),1),round(rms(o,4.49,4.55),1),round(rms(o,4.57,5.2),1),"| mono loss dB",round(rms(o.mean(1,keepdims=True),0,20)-rms(o,0,20),2),"| end",round(rms(o,20.0,20.19),1))
import json; json.dump(sorted(LOG),open(f"{W}/log_mix.json","w")); print(len(LOG),"placed,",len({l[1] for l in LOG}),"recordings")
