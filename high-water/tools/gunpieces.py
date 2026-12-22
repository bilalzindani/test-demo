"""reads an .obj and labels its loose pieces, biggest first"""
import numpy as np
def load(o):
    P=[];F=[];UV=[];FT=[]
    for l in open(o):
        s=l.split()
        if not s: continue
        if s[0]=='v': P.append([float(x) for x in s[1:4]])
        elif s[0]=='vt': UV.append([float(x) for x in s[1:3]])
        elif s[0]=='f': q=[t.split('/') for t in s[1:]]; F.append([int(t[0])-1 for t in q]); FT.append([int(t[1])-1 for t in q])
    return np.array(P),F,np.array(UV),FT
def pieces(P,F):
    # weld by position first
    _,w=np.unique(np.round(P,5),axis=0,return_inverse=True); w=w.ravel(); par=list(range(w.max()+1))
    def r(x):
        while par[x]!=x: par[x]=par[par[x]]; x=par[x]
        return x
    for f in F:
        a=r(w[f[0]])
        for k in f[1:]: par[r(w[k])]=a
    root=np.array([r(w[f[0]]) for f in F]); u,inv,c=np.unique(root,return_inverse=True,return_counts=True); order=np.argsort(-c); rank=np.empty(len(u),int); rank[order]=np.arange(len(u)); return rank[inv]
