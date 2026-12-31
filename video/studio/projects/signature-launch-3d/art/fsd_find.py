import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import json,csv,re,sys
B=f"{W}/fsd/"; I={}
for s in("dev","eval"):
    d=json.load(open(B+f"{s}_clips_info_FSD50K.json")); lab={r["fname"]:r["labels"] for r in csv.DictReader(open(B+f"{s}.csv"))}
    for k,v in d.items(): v["split"]=s; v["labels"]=lab.get(k,""); v["id"]=k; I[k]=v
BAD=re.compile(r"synth|serum|vst|fm8|massive|sound.?design|designed|sci-?fi|laser|digital|electronic|generated|8-?bit|video.?game|cinematic|trailer|riser|plugin|sfxr|bfxr|computer|audacity.gener|massive|reaktor|kontakt|omnisphere|sine|noise.gener|layer|pitch|reverse",re.I)
REAL=re.compile(r"zoom|h1|h2|h4|h5|h6|tascam|rode|recorded|recording|microphone|mic\b|foley|field|owi|sennheiser|sm57|swing|swung|stick|bamboo|sony pcm|olympus|akg|neumann|real",re.I)
def find(label,words=None,n=14):
    out=[]
    for k,v in I.items():
        if "publicdomain/zero" not in v["license"] : continue
        t=" ".join([v["title"]," ".join(v["tags"]),v["description"]])
        if not re.search(label,v["labels"]) or BAD.search(t): continue
        if words and not re.search(words,t,re.I): continue
        out.append((len(set(m.lower() for m in REAL.findall(t))),v))
    out.sort(key=lambda q:-q[0]); print(f"\n## {label} / {words}: {len(out)}")
    for s,v in out[:n]: print(f"  {v['id']:>7} {v['split']} r{s} {v['title'][:46]:46} {v['uploader'][:14]:14} {re.sub(chr(10),' ',v['description'])[:120]}")
if __name__=="__main__":
    find("Whoosh_and",None,30); find("Shatter|Glass","smash|break|shatter|broken",14); find("Whoosh|Whip|Crack","whip",6); find("Thunder$|Thunder,",None,8); find("Slam",None,8); find("Boom|Explosion",None,8); find("Hammer|Metal","anvil|hit|clang",8); find("Thump","box|drop|cardboard|heavy",10); find("Tearing|Rattle|Clatter","tape|domino|tile|falling",8); find("Coin|Tap",None,6); find("Gasp|Breathing","gasp|inhale",6); find("Cymbal|Gong",None,8); find("Camera",None,5)
