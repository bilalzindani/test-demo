"""The eight shots. Every time comes from the music: DROP at 4.57 s, 0.411 s a beat."""
import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import sys,random; sys.path.insert(0,f"{W}")
from lib import *
from mathutils import Matrix,Quaternion
FPS=30; DROP=4.57; B=0.411; BF=B*FPS
G={"A":(0,137),"B":(137,186),"C":(186,236),"D":(236,285),"E":(285,335),"F":(335,384),"G":(384,433),"H":(433,606)}
R=lambda x,y,z:(math.radians(x),math.radians(y),math.radians(z))
UP=(math.radians(90),0,0)
def shake(f,f0,amp,dec=5,seed=0):
    if f<f0: return Vector((0,0,0))
    r=random.Random(int(f)*7+seed); k=amp*math.exp(-(f-f0)/dec); return Vector((r.uniform(-1,1)*k,0,r.uniform(-1,1)*k))
def vis(o,a,b,last):
    for f,h in ((0,True),(a,False),(b,True)):
        if f<=last+1:
            o.hide_render=h; o.keyframe_insert("hide_render",frame=f)
def empty(loc=(0,0,0),rot=(0,0,0),parent=None):
    o=bpy.data.objects.new("e",None); bpy.context.scene.collection.objects.link(o); o.location=loc; o.rotation_euler=rot; o.parent=parent; return o
def chip_mesh(m,s=0.03):
    me=bpy.data.meshes.new("chip"); me.from_pydata([(-s,-s*.6,0),(s,-s*.4,s*.15),(s*.7,s*.7,0),(-s*.8,s*.5,s*.12)],[],[(0,1,2),(0,2,3)]); me.materials.append(m); return me
def chips(n,origin,m,frames,f0,vmin,vmax,up=(1,4),s=0.03,g=9.8,seed=1,floorz=0.01,slow=1.0,flat=None):
    r=random.Random(seed); ms=[chip_mesh(m,s*k) for k in (.6,1,1.5)]
    for i in range(n):
        a=r.uniform(0,2*math.pi); v=r.uniform(vmin,vmax); vel=Vector((math.cos(a)*v,math.sin(a)*v*(flat or 1),r.uniform(*up))); ax=Vector((r.uniform(-1,1),r.uniform(-1,1),r.uniform(-1,1))).normalized(); w=r.uniform(3,16); o=obj(ms[i%3],"chip",origin)
        def fn(f,vel=vel,ax=ax,w=w):
            t=max(0,(f-f0)/FPS*slow); drag=(1-math.exp(-2.2*t))/2.2; p=Vector(origin)+Vector((vel.x*drag,vel.y*drag,vel.z*t-g/2*t*t)); 
            if p.z<floorz: p.z=floorz
            return dict(location=p,rotation_euler=Quaternion(ax,w*t).to_euler())
        bake(o,frames,fn); o.hide_render=False
def ring(origin,f0,frames,rmax=5,dur=14,col=(1,.6,.2),st=9,rot=(0,0,0)):
    n=96; V=[];F=[]
    for i in range(n):
        a=2*math.pi*i/n; V+=[(math.cos(a),math.sin(a),0),(math.cos(a)*.985,math.sin(a)*.985,0)]
    for i in range(n): j=(i+1)%n; F.append((2*i,2*j,2*j+1,2*i+1))
    me=bpy.data.meshes.new("ring"); me.from_pydata(V,[],F); m=emit(col,st); me.materials.append(m); o=obj(me,"ring",origin,rot); e=m.node_tree.nodes[0] if m.node_tree.nodes[0].type=="EMISSION" else m.node_tree.nodes[1]
    for f in frames:
        p=(f-f0+1)/dur; q=1-(1-min(1,max(0,p)))**2.6; o.scale=(max(.05,rmax*q),)*2+(1,); o.keyframe_insert("scale",frame=f)
        e.inputs[1].default_value=st*max(0,1-p)**1.5 if p>=0 else 0; e.inputs[1].keyframe_insert("default_value",frame=f)
    for f,h in((frames[0],True),(int(f0),False)): o.hide_render=h; o.keyframe_insert('hide_render',frame=f)
    return o
def words(cam,items,depth,last,y=0,size=1,col=(1,1,1),st=1.0,font="anton.ttf",sy=1.0,dy=None,pop=True):
    """Type hung on the camera, `depth` behind the action. items: (text, y, size, f_in, f_out, colour)"""
    out=[]
    for s,yy,sz,a,b,c in items:
        o=text(s,sz,font,emit(c or col,st),loc=(0,yy,-depth),parent=cam,sy=sy); base=o.scale.copy(); vis(o,a,b,last)
        if pop:
            for k in range(6):
                q=1+0.55*(1-out_expo(k/5)); o.scale=(base[0]*q,base[1]*q,1); o.keyframe_insert("scale",frame=a+k)
        out.append(o)
    return out
WHITE=(1,1,1); GOLDC=(1.0,0.43,0.03)
def fit(s,width,mat,loc=(0,0,0),rot=(0,0,0),parent=None,font="anton.ttf",maxh=None,sy=1.0,space=1.0,extrude=0,bevel=0):
    """One line of type, scaled to an exact width (or to a cap height, whichever is smaller)."""
    o=text(s,1.0,font,mat,loc=loc,rot=(0,0,0),space=space,extrude=extrude,bevel=bevel); bpy.context.view_layer.update(); d=o.dimensions; k=width/d.x
    if maxh: k=min(k,maxh/(d.y*sy))
    o.scale=(k,k*sy,k if extrude else 1); o.rotation_euler=rot; o.parent=parent; return o
def hud(cam,s,width,y,t0,t1,last,col=WHITE,depth=2.2,st=1.5,maxh=None,sy=1.15,pop=1.6):
    """Type in front of everything, hung on the camera. width and y are parts of the frame's half width / half height."""
    hw=depth*18*9/16/cam.data.lens; hh=depth*18/cam.data.lens; o=fit(s,2*hw*width,emit(col,st),loc=(0,hh*y,-depth),parent=cam,maxh=maxh and 2*hh*maxh,sy=sy); vis(o,t0,t1,last); b=o.scale.copy()
    for k in range(7): q=1+(pop-1)*(1-out_expo(k/6)); o.scale=(b[0]*q,b[1]*q,1); o.keyframe_insert("scale",frame=t0+k)
    return o
def punch(m,f0s,frames,base,amp,dec=6):
    e=[n for n in m.node_tree.nodes if n.type=="BSDF_PRINCIPLED"][0].inputs["Emission Strength"]
    for f in frames: e.default_value=base+sum(amp*math.exp(-(f-t)/dec) for t in f0s if f>=t); e.keyframe_insert("default_value",frame=f)

# ---------------------------------------------------------------- A: a phone hits the lens, breaks, hangs, rewinds as ours
def A_break(N):
    from scipy.spatial import Voronoi
    fr=range(0,N+2); HIT=14; Fz=63; T=[101,113,125]; END=134
    rng=np.random.default_rng(11); w,h=PW,PH; imp=np.array([.08,.22])
    pts=[]
    while len(pts)<125:
        p=rng.uniform([-w/2,-h/2],[w/2,h/2]) if rng.random()<.62 else imp+rng.normal(0,.19,2)
        if abs(p[0])<w/2 and abs(p[1])<h/2 and (not pts or min(np.hypot(*(np.array(pts)-p).T))>.036): pts.append(p)
    P=np.array(pts); M=[P]+[P*[s,1]+[o,0] for s,o in((-1,w),(-1,-w))]+[P*[1,s]+[0,o] for s,o in((-1,h),(-1,-h))]; vo=Voronoi(np.vstack(M))
    lock=screen_mat(A+"lock.png",1.15); film=film_mat(); film.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value=.9
    edge=mat("glass",Base_Color=(.75,.9,1,1),Roughness=.08,Emission_Color=(.55,.8,1,1),Emission_Strength=.30); eb=edge.node_tree.nodes["Principled BSDF"]
    for f in fr:
        q=smooth((f-T[0])/(END-T[0])); eb.inputs["Emission Color"].default_value=(.55+.45*q,.8-.38*q,1-.96*q,1); eb.inputs["Emission Strength"].default_value=.30+4*q
        for k in("Emission Color","Emission Strength"): eb.inputs[k].keyframe_insert("default_value",frame=f)
    rig=empty((0,-1.0,0),UP)
    def s_of(f):
        if f<=HIT: return 0
        a=.66*(1-math.exp(-(f-HIT)/5.5))+.24*min(1,(f-HIT)/(Fz-HIT))+.08*min(1,max(0,(f-Fz)/(T[0]-Fz)))
        for k,(t,to) in enumerate(zip(T,(.62,.30,0.0))):
            if f>t: a=a+(to-a)*out_expo((f-t)/(17 if k<2 else 10))
        return a
    def spin(f):
        a=math.radians(6)*smooth((f-HIT)/80)
        for t,to in zip(T,(62,121,180)):
            if f>t: a=a+(math.radians(to)-a)*out_expo((f-t)/17)
        return a
    TH=.011
    for i in range(len(P)):
        reg=vo.regions[vo.point_region[i]]; V=vo.vertices[reg]; c=V.mean(0); a=np.argsort(np.arctan2(*(V-c).T[::-1])); V=V[a]; n=len(V); Q=c+(V-c)*.985
        me=bpy.data.meshes.new("sh"); me.from_pydata([(*(q-c),TH/2) for q in Q]+[(*(q-c),-TH/2) for q in Q],[],[tuple(range(n)),tuple(reversed(range(n,2*n)))]+[(k,k+n,(k+1)%n+n,(k+1)%n) for k in range(n)])
        for m in(lock,film,edge): me.materials.append(m)
        uv=me.uv_layers.new(name="art")
        for p in me.polygons:
            p.material_index=min(p.index,2)
            for li in p.loop_indices:
                v=me.vertices[me.loops[li].vertex_index].co; x=(v.x+c[0])/w; uv.data[li].uv=((.5-x) if p.index==1 else (x+.5),(v.y+c[1])/h+.5)
        o=obj(me,"shard",(*c,0),parent=rig); d=c-imp; L=np.hypot(*d)+1e-3; far=rng.random()**1.6
        D=Vector((*(d/L*(.06+.62*rng.random()+.34*L)),.15+1.45*far*(1.15-min(1,L)))); D.z*=rng.choice([1,1,1,-.7]); ax=Vector(rng.normal(size=3)).normalized(); an=rng.uniform(.8,5.5)
        c3=Vector((*c,0))
        def fn(f,D=D,ax=ax,an=an,c3=c3):
            s=s_of(f); return dict(location=c3+D*s,rotation_quaternion=Quaternion(ax,an*s+.12*math.sin(f/22+an)*min(1,s)))
        o.rotation_mode="QUATERNION"; bake(o,fr,fn); 
        for f,hh in((0,True),(HIT,False)): o.hide_render=hh; o.keyframe_insert("hide_render",frame=f)
    def rigfn(f): return dict(rotation_euler=(Matrix.Rotation(spin(f),3,"Z")@Matrix.Rotation(math.pi/2,3,"X")).to_euler())
    bake(rig,fr,rigfn)
    # the phone: flies in, then its dead body falls back
    body=obj(slab("phone",PW+.05,PH+.05,.07,.1,screen_mat(A+"lock.png",1.15),mat("rail",Base_Color=(.05,.05,.06,1),Metallic=1.0,Roughness=.25)),"phone")
    dead=obj(slab("dead",PW+.05,PH+.05,.07,.1,mat("deadf",Base_Color=(.006,.006,.008,1),Roughness=.2),mat("rail2",Base_Color=(.05,.05,.06,1),Metallic=1.0,Roughness=.25)),"dead")
    base=Matrix.Rotation(math.pi/2,3,"X")
    def fly(f):
        p=min(1,(f+1.5)/(HIT+1.5)); q=p**1.5; y=3.4*(1-q)-.96
        rot=Matrix.Rotation(math.radians(62)*(1-q),3,"X")@Matrix.Rotation(math.radians(-48)*(1-q),3,"Y")@Matrix.Rotation(math.radians(38)*(1-q),3,"Z")@base
        return dict(location=Vector((.35*(1-q),y,.55*(1-q))),rotation_euler=rot.to_euler())
    bake(body,range(0,HIT+1),fly); vis(body,0,HIT,N)
    def back(f):
        t=max(0,f-HIT)/FPS; e=1-math.exp(-1.6*t); return dict(location=Vector((-.5*e,-.94+7.5*e,-.9*e-1.2*t*t)),rotation_euler=(Matrix.Rotation(-1.5*e,3,"X")@Matrix.Rotation(.9*e,3,"Z")@base).to_euler())
    bake(dead,range(HIT,N+2),back); vis(dead,HIT,80,N)
    # light: cold glass, then gold as it comes back
    area((-3,-2.5,2.2),(0,-.8,0),(.5,4),190,(.55,.75,1)); area((3,-1.6,-.6),(0,-.8,0),(.4,4),150,(1,.35,.8)); area((0,-3.6,3.2),(0,-1,0),(2.5,.7),90)
    g1=area((2.4,-3,2),(0,-1,0),(.6,4),0,(1,.66,.28)); g2=area((-2.4,-3,-1),(0,-1,0),(.6,4),0,(1,.7,.35))
    for f in fr:
        for l in(g1,g2): l.data.energy=300*smooth((f-T[0])/25); l.data.keyframe_insert("energy",frame=f)
    cam=camera((0,-3.2,0),(0,-1,0),34)
    def cf(f):
        az=-34*smooth((f-HIT-4)/52)-13*smooth((f-Fz)/40); 
        for t,k in zip(T,(-24,-8,0)):
            if f>t: az=az+(k-az)*out_expo((f-t)/17)
        d=2.32+.5*smooth((f-HIT)/20)-.25*smooth((f-Fz)/38)-.12*smooth((f-125)/10); a=math.radians(az); S=shake(f,HIT,.13,6)+shake(f,125,.03,4)
        if f<HIT: d=2.2
        return Vector((math.sin(a)*d,-1-math.cos(a)*d,.10*math.sin(f/30)))+S,Vector((0,-1,0))+S*.6,(-7*smooth((f-HIT)/50) if f<T[0] else -7*(1-out_expo((f-T[0])/20)))
    bake_cam(cam,fr,cf)
    for w,wd,y,t,u,c,mh in(("BROKEN",.90,.235,26,T[0],WHITE,None),("SCREEN?",.90,-.235,39,T[0],WHITE,None),("NOT",.92,0,T[0],T[1],GOLDC,.5),("ANY",.92,0,T[1],T[2],GOLDC,.5),("MORE.",.92,.80,T[2],N+1,GOLDC,.135)): hud(cam,w,wd,y,t,u,N,c,depth=4.6,st=1.9 if c==WHITE else 1.25,maxh=mh,sy=1.22)
# ---------------------------------------------------------------- B: the panel lands
def crackfloor(f0,frames,seed=3,rmax=4.2,n=15,col=(1,.30,.02)):
    r=random.Random(seed); V=[];F=[]
    def branch(p,a,l,wd,dep):
        k=9
        for i in range(k):
            a+=r.uniform(-.55,.55); q=(p[0]+math.cos(a)*l/k,p[1]+math.sin(a)*l/k); w2=wd*(1-(i+1)/k*.8); nx,ny=-math.sin(a),math.cos(a); b=len(V)
            w1=wd*(1-i/k*.8); V.extend([(p[0]-nx*w1,p[1]-ny*w1,.004),(p[0]+nx*w1,p[1]+ny*w1,.004),(q[0]+nx*w2,q[1]+ny*w2,.004),(q[0]-nx*w2,q[1]-ny*w2,.004)]); F.append((b,b+1,b+2,b+3))
            if dep and r.random()<.33: branch(q,a+r.choice([-1,1])*r.uniform(.5,1.1),l*.45,w2*.7,dep-1)
            p=q
    for i in range(n): a=2*math.pi*(i+r.uniform(-.3,.3))/n; branch((math.cos(a)*.1,math.sin(a)*.1),a,r.uniform(.4,1)*rmax,.0085,3)
    me=bpy.data.meshes.new("cr"); me.from_pydata(V,[],F); m=bpy.data.materials.new("crack"); m.use_nodes=True; t=m.node_tree; t.nodes.clear()
    geo=t.nodes.new("ShaderNodeNewGeometry"); ln=t.nodes.new("ShaderNodeVectorMath"); ln.operation="LENGTH"; val=t.nodes.new("ShaderNodeValue"); lt=t.nodes.new("ShaderNodeMath"); lt.operation="LESS_THAN"; st=t.nodes.new("ShaderNodeValue"); e=t.nodes.new("ShaderNodeEmission"); tr=t.nodes.new("ShaderNodeBsdfTransparent"); mx=t.nodes.new("ShaderNodeMixShader"); o=t.nodes.new("ShaderNodeOutputMaterial")
    t.links.new(geo.outputs["Position"],ln.inputs[0]); t.links.new(ln.outputs["Value"],lt.inputs[0]); t.links.new(val.outputs[0],lt.inputs[1]); e.inputs[0].default_value=(*col,1); t.links.new(st.outputs[0],e.inputs[1]); t.links.new(lt.outputs[0],mx.inputs[0]); t.links.new(tr.outputs[0],mx.inputs[1]); t.links.new(e.outputs[0],mx.inputs[2]); t.links.new(mx.outputs[0],o.inputs[0])
    for f in frames:
        val.outputs[0].default_value=0 if f<f0 else rmax*1.6*out_expo((f-f0)/12); val.outputs[0].keyframe_insert("default_value",frame=f); st.outputs[0].default_value=26*math.exp(-max(0,f-f0)/16)+2.2; st.outputs[0].keyframe_insert("default_value",frame=f)
    me.materials.append(m); return obj(me,"cracks")
def B_slam(N):
    fr=range(-1,N+2); floor(.10); H=1
    pm=panel_mesh(); punch(pm.materials[0],[H],fr,1.25,3.0,7); p=obj(pm,"panel")
    def fn(f):
        z=PH/2+.01+(max(0,(H-f))*1.5 if f<H else 0); k=math.exp(-max(0,f-H)/4)*math.sin(max(0,f-H)*1.5)*.05 if f>H else 0
        return dict(location=Vector((0,0,z)),rotation_euler=(math.radians(90)+k,0,math.radians(-30+34*smooth((f-H)/42))))
    bake(p,fr,fn); crackfloor(H,fr,n=22); ring((0,0,.02),H,fr,7,18,st=14); chips(210,(0,0,.06),gold(.2),fr,H,1.2,7.5,(1.2,6.2),.028,seed=5)
    area((-2.6,-2.2,2.6),(0,0,.8),(.5,3.4),240); area((2.8,-.9,1.8),(0,0,.8),(.5,3),240,(1,.7,.36)); area((0,3.2,3.2),(0,0,.9),(4,.5),260,(.75,.85,1)); area((1.2,-5,3.6),(0,0,.8),(3,1.2),130,(1,.86,.7))
    sw=area((-3.5,-2.5,1),(0,0,.85),(.22,3.2),230)
    bake(sw,fr,lambda f:dict(location=Vector((-3.6+7.4*smooth((f-8)/30),-2.6,1.1))))
    cam=camera((0,-4.6,.5),(0,0,.95),36,dof=4,f=1.6)
    def cf(f):
        S=shake(f,H,.16,5,2); a=math.radians(-16+30*smooth(f/N)); d=3.5-.95*smooth(f/N); return Vector((math.sin(a)*d,-math.cos(a)*d,.30+.50*smooth(f/N)))+S,Vector((0,0,.86))+S*.7,-5+8*smooth(f/N)
    bake_cam(cam,fr,cf); cam.data.dof.use_dof=False
# ---------------------------------------------------------------- C: exploded view
def C_explode(N):
    fr=range(-1,N+2); e0=mat("rim",Base_Color=(.02,.02,.022,1),Metallic=1.0,Roughness=.2)
    film=slab("f",PW,PH,.016,.085,film_mat(),e0); film.materials[0].node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value=.8
    gl=mat("g",Base_Color=(.85,.95,1,1),Roughness=.03,Transmission=1.0,IOR=1.45); ge=mat("ge",Base_Color=(.4,.8,1,1),Emission_Color=(.35,.75,1,1),Emission_Strength=2.4)
    glass=slab("g",PW,PH,.022,.085,gl,ge,gl); lcd=slab("l",PW-.02,PH-.02,.022,.08,screen_mat(A+"lock.png",1.5),e0)
    bl=slab("b",PW-.02,PH-.02,.02,.08,mat("bl",Base_Color=(1,1,1,1),Emission_Color=(.75,.88,1,1),Emission_Strength=.85),mat("ble",Base_Color=(1,1,1,1),Emission_Color=(1,1,1,1),Emission_Strength=3.0))
    back=slab("bk",PW,PH,.03,.085,gold(.24),gold(.2))
    hold=empty(); parts=[obj(m,"part",parent=hold) for m in(back,bl,lcd,glass,film)]
    fx=bpy.data.meshes.new("flex"); V=[];F=[]
    for i in range(15):
        t=i/14; y=-PH/2+.05-.62*t; z=-.10*math.sin(t*3)-.12*t; V+=[(-.16,y,z),(.16+(.12 if t>.6 else 0),y,z)]
        if i: F.append((2*i-2,2*i-1,2*i+1,2*i))
    fx.from_pydata(V,[],F); fx.materials.append(mat("fx",Base_Color=(.9,.32,.03,1),Roughness=.3,Metallic=.4,Coat=.6)); obj(fx,"flex",parent=parts[0])
    BT=[1,13,26,38]; gap=.46; CL=N-5
    def z(i,f):   # each beat throws the next layer open; the last frames snap shut
        tot=0
        for k in range(1,i+1):
            b=BT[4-k]; tot+=gap*(out_expo((f-b)/8)*(1+.10*math.sin((f-b)*.9)*math.exp(-max(0,f-b)/5)) if f>b else 0)
        return tot*(1-in_expo((f-CL)/6))+.022*i
    for i,p in enumerate(parts): bake(p,fr,lambda f,i=i:dict(location=Vector((0,0,z(i,f)-z(4,f)/2))))
    bake(hold,fr,lambda f:dict(rotation_euler=(0,0,math.radians(28+62*smooth(f/N)+90*in_expo((f-CL)/8)))))
    area((-3,-2,3.4),(0,0,0),(.5,4),190); area((3,-1,1.6),(0,0,0),(.4,4),170,(1,.68,.34)); area((0,3.4,1.2),(0,0,0),(4,.5),130,(.6,.8,1)); area((0,-3.4,-2.2),(0,0,0),(3,.6),60,(1,.5,.8))
    cam=camera((0,-5,3),(0,0,0),38)
    def cf(f):
        el=math.radians(47-20*smooth(f/40)); d=4.55-.45*smooth(f/N)-1.3*in_expo((f-CL)/6); S=Vector((0,0,0))
        for b in BT: S+=shake(f,b,.03,3,b)
        return Vector((0,-math.cos(el)*d,math.sin(el)*d))+S,(0,0,-.05),6*math.sin(f/18)
    bake_cam(cam,fr,cf)
    for (a,b),t,u in zip([("SCRATCH","RESISTANT"),("ANTI","FINGERPRINT"),("SMOOTH","TOUCH"),("BUBBLE","FREE")],BT,BT[1:]+[N+2]):
        hud(cam,a,.86,.74,t,u,N,WHITE,depth=2.6,st=1.9,maxh=.17); hud(cam,b,.86,-.74,t,u,N,GOLDC,depth=2.6,st=1.3,maxh=.17)
# ---------------------------------------------------------------- D: dominoes
def D_domino(N):
    """A wave of light: black panels stand in an S, and each one wakes up as a screen when it falls."""
    fr=range(-1,N+2); floor(.06); sp=.56; n=60
    m=film_mat(); t=m.node_tree; b=t.nodes["Principled BSDF"]; b.inputs["Emission Strength"].default_value=1.0
    x=t.nodes.new("ShaderNodeTexImage"); x.image=img(A+"lock.png"); oi=t.nodes.new("ShaderNodeObjectInfo"); sc=t.nodes.new("ShaderNodeSeparateColor"); t.links.new(oi.outputs["Color"],sc.inputs[0])
    old=b.inputs["Emission Color"].links[0].from_socket; mx=t.nodes.new("ShaderNodeMix"); mx.data_type="RGBA"; mx.clamp_factor=True; t.links.new(sc.outputs[0],mx.inputs[0]); t.links.new(old,mx.inputs[6]); t.links.new(x.outputs[0],mx.inputs[7]); t.links.new(mx.outputs[2],b.inputs["Emission Color"])
    st=t.nodes.new("ShaderNodeMath"); st.operation="MULTIPLY_ADD"; t.links.new(sc.outputs[1],st.inputs[0]); st.inputs[1].default_value=3.2; st.inputs[2].default_value=1.0; t.links.new(st.outputs[0],b.inputs["Emission Strength"])
    pm=slab("panel",PW,PH,PT,.085,m,mat("edge",Base_Color=(.05,.05,.055,1),Metallic=1.0,Roughness=.2),mat("back",Base_Color=(.5,.51,.55,1),Metallic=.9,Roughness=.28))
    X=lambda s:-1.75*math.sin(s*2*math.pi/14.5); pos=lambda s:Vector((X(s),s,0)); hd=lambda s:math.atan2(-(X(s+.05)-X(s-.05)),.1); sp=.46; n=33; rate=1.42; t0=lambda i:-3+i*rate; top=math.radians(75)
    for f in fr: v=1+sum(1.6*math.exp(-(f-q)/4) for q in(1,13,26,38) if f>=q); st.inputs[2].default_value=v; st.inputs[2].keyframe_insert("default_value",frame=f)
    def ang(i,f):
        q=(f-t0(i))/8
        if q<=0: return 0
        return top*q**2.1 if q<1 else top-math.radians(3)*abs(math.sin((q-1)*4))*math.exp(-(q-1)*2.4)
    for i in range(n):
        c=pos(i*sp); h=hd(i*sp); o=obj(pm,"dom",scale=1.12); o.rotation_mode="QUATERNION"
        def fn(f,i=i,c=c,h=h):
            M=Matrix.Rotation(h,3,"Z")@Matrix.Rotation(-ang(i,f),3,"X"); return dict(location=c+M@Vector((0,0,PH*.56+.005)),rotation_quaternion=(M@Matrix.Rotation(math.pi/2,3,"X")).to_quaternion())
        bake(o,fr,fn)
        for f in range(max(-1,int(t0(i))-1),min(N+2,int(t0(i))+16)):
            k=smooth((f-t0(i))/3); o.color=(k,k*math.exp(-max(0,f-t0(i)-3)/3.5)*.8,0,1); o.keyframe_insert("color",frame=f)
        if t0(i)<-1: o.color=(1,0,0,1); o.keyframe_insert("color",frame=-1)
    area((-5,3,5),(0,6,0),(.6,12),330); area((5,6,4),(0,6,0),(.6,12),330,(1,.6,.25)); area((0,19,7),(0,8,0),(9,1.2),600,(.7,.82,1))
    cam=camera((0,-3,3),(0,3,.6),25)
    def cf(f):
        k=f/N; e=smooth(k); return Vector((1.9-3.8*e,-3.9+2.6*k,5.4+1.5*e))+sum((shake(f,b,.04,3,b) for b in(1,13,26,38)),Vector((0,0,0))),Vector((.1,4.3+2.7*k,.35)),-13+26*e
    bake_cam(cam,fr,cf)
    for w,t,u,c in(("QUALITY",1,13,WHITE),("TRUST",13,26,GOLDC),("ALWAYS",26,N+2,WHITE)): hud(cam,w,.88,.74,t,u,N,c,maxh=.20,st=1.9 if c==WHITE else 1.25)
# ---------------------------------------------------------------- E: tunnel of boxes, flying through the words
def E_tunnel(N):
    fr=range(-1,N+2); bm=box_mesh(.0); pm=panel_mesh(); Rr=1.62; rings=14; gapy=2.02; LEN=rings*gapy; BT=[1,13,26,38]; pl=pm.materials[0]; punch(pl,BT,fr,1.0,3.5,5)
    bpy.context.scene.render.motion_blur_shutter=.2; END=LEN-.75; y=lambda f:-1.6+(END-1.12+1.6)*(.8*min(1,f/(N-1))+.2*smooth(f/(N-1))); roll=lambda f:-25+115*smooth(f/(N-4))
    for k in range(rings):
        for s in range(4):
            for j in(-1,1):
                rot=Matrix.Rotation(s*math.pi/2,3,"Y"); black=(k+s)%2==1; o=obj(pm if black else bm,"b",scale=1.17 if black else 1); o.rotation_mode="QUATERNION"
                q=(rot if black else rot@Matrix.Rotation(math.pi/2,3,"Z")).to_quaternion(); r=random.Random(k*31+s*7+j); base=Vector((j*.53,k*gapy,-Rr-r.uniform(-.04,.16)))
                def fn(f,base=base,rot=rot,q=q,ph=black):
                    b=sum(.40*math.exp(-(f-t)/4.5) for i,t in enumerate(BT) if f>=t and (i+ph)%2==0); return dict(location=rot@(base+Vector((0,0,b))),rotation_quaternion=q)
                bake(o,fr,fn)
    m=emit((1,.36,.03),9)
    for sx in(-1,1):
        for sz in(-1,1):
            me=bpy.data.meshes.new("t"); t=.016; X,Zc=sx*1.60,sz*1.60; me.from_pydata([(X+a*t,yy,Zc+b*t) for yy in(-3,LEN+.2) for a,b in((-1,-1),(1,-1),(1,1),(-1,1))],[],[(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]); me.materials.append(m); obj(me,"tube")
    for k in range(5):
        l=bpy.data.lights.new("p","POINT"); l.energy=62; l.color=(1,.88,.72); l.shadow_soft_size=.6; obj(l,"p",(0,2+k*6.0,0)).visible_glossy=False
    k=1.12*2*18*9/16/21/PW*1.02; e=obj(slab("scr",PW,PH,.02,.03,screen_mat(f"{W}/center/0001.jpg",1.15,60,1,0),mat("k",Base_Color=(0,0,0,1))),"end",(0,END,0),scale=k); e.rotation_euler=R(90,0,0); e.rotation_mode="QUATERNION"; e.rotation_quaternion=Quaternion((0,1,0),-math.radians(90))@Quaternion((1,0,0),math.pi/2)
    for sz in(-1,1):
        w=obj(pm,"side",(0,END+.02,sz*(PW*k+.05)),scale=k); w.rotation_mode="QUATERNION"; w.rotation_quaternion=e.rotation_quaternion
    cam=camera((0,-1,0),(0,5,0),21); BZ=math.radians(roll(N)); 
    def cf(f):
        a=1-smooth((f-N+14)/12); return Vector((.18*math.sin(f/7)*a,y(f),.15*math.cos(f/9)*a)),Vector((0,y(f)+6,0)),roll(f)
    bake_cam(cam,fr,cf)
    for (a,b),t,u in zip([("PREMIUM","QUALITY"),("HIGH","RESPONSIVENESS"),("CRYSTAL CLEAR","DISPLAY"),("PERFECT","FIT")],BT,BT[1:]+[N-3]):
        for w,yy,c in((a,.17,WHITE),(b,-.17,GOLDC)):
            o=hud(cam,w,.80,yy,t,u,N,c,depth=2.2,st=1.9 if c==WHITE else 1.25,maxh=.15,sy=1.1,pop=1); p=o.location.copy()
            for f in range(t,u+1):   # comes out of the far end, hangs, then goes past the lens
                z=.22+.78*out_expo((f-t+1)/7)+.012*(f-t); out=in_expo((f-u+4)/4); q=1/(z); o.location=Vector((0,p.y*1.0,p.z))*1.0; o.location.z=p.z*q; o.location.y=p.y*(1+2.6*out); o.keyframe_insert("location",frame=f)
# ---------------------------------------------------------------- F: the wall of screens
def F_wall(N):
    fr=range(-1,N+2); cols,rows=15,9; dx,dy=PW+.07,PH+.08; Rw=9.5; rail=mat("r",Base_Color=(.02,.02,.022,1),Metallic=1.0,Roughness=.25)
    at=screen_mat(f"{W}/atlas/0001.jpg",1.05,60,1,0); ce=screen_mat(f"{W}/center/0001.jpg",1.15,60,1,0); fl=film_mat(); BT=[1,13,26,38]
    cells=[]
    for i in range(12):
        me=slab(f"s{i}",PW,PH,PT,.075,at,rail)
        for l in me.uv_layers[0].data: u,v=l.uv; l.uv=(((i%4)+.02+.96*u)/4,1-((i//4)+1-(.01+.98*v))/3)
        cells.append(me)
    cen=slab("cen",PW,PH,PT,.075,ce,rail); fm=slab("fm",PW,PH,PT,.075,fl,rail); r=random.Random(8)
    for i in range(cols):
        for j in range(rows):
            a=(i-cols//2)*dx/Rw; z=(j-rows//2)*dy+(0 if (i-cols//2)%2==0 else dy*.5); me=cen if (i==cols//2 and j==rows//2) else (fm if r.random()<.13 else r.choice(cells)); D=math.hypot((i-cols//2)*dx,z)
            o=obj(me,"s",rot=(math.radians(90),0,-a))
            def fn(f,a=a,z=z,D=D):
                p=0
                for b in BT[1:]:
                    t=f-b-D*.95
                    if t>0: p+=.85*math.sin(min(math.pi,t/7*math.pi))
                rr=Rw-p; return dict(location=Vector((math.sin(a)*rr,-Rw+math.cos(a)*rr,z)))
            bake(o,fr,fn)
    area((0,-9,8),(0,0,0),(8,1),260); area((-8,-7,0),(0,0,0),(1,8),200,(1,.7,.36))
    for m_,b0 in((at,1.05),(ce,1.15),(fl,1.0)):
        e=m_.node_tree.nodes['Principled BSDF'].inputs['Emission Strength']
        for f in fr: e.default_value=b0*(1-.74*smooth((f-10)/5))*(1+sum(1.3*math.exp(-(f-t)/3) for t in BT[1:] if f>=t)); e.keyframe_insert('default_value',frame=f)
    cam=camera((0,-1,0),(0,0,0),30)
    def cf(f):
        d=1.12+ .5*smooth(f/12)+7.9*out_expo(max(0,f-7)/36) ; k=smooth((f-6)/N); S=sum((shake(f,b,.05,3,b) for b in BT[1:]),Vector((0,0,0))); a=math.radians(20*k)
        return Vector((math.sin(a)*d,-math.cos(a)*d,-1.7*k))+S,Vector((0,0,.15*k))+S,-14*k
    bake_cam(cam,fr,cf)
    for w,yy,t,c in(("YOUR",.40,13,WHITE),("TRUST",.145,17,WHITE),("OUR",-.13,26,GOLDC),("PRIORITY",-.385,30,GOLDC)): hud(cam,w,.86,yy,t,N+2,N,c,depth=1.0,st=2.0 if c==WHITE else 1.3,maxh=.125,sy=1.0)
# ---------------------------------------------------------------- G: the tower of boxes
def G_stack(N):
    bpy.context.scene.render.motion_blur_shutter=.22; fr=range(-1,N+2); floor(.10); bm=box_mesh(.05); rowsn=12; hs=[max(-3,1+(k-3)*BF/2) for k in range(rowsn)]; r=random.Random(4); DP=.9
    # a deeper box so that a wall of them stands
    bm=box_mesh(.16); q=bm.materials[0].node_tree.nodes['Principled BSDF']; q.inputs['Coat Weight'].default_value=.1
    for l in list(bm.materials[0].node_tree.links):
        if l.to_socket.name=='Metallic': bm.materials[0].node_tree.links.remove(l)
    fr2=slab("deep",BW,BH,DP,.012,bm.materials[0],bm.materials[1],bm.materials[2],bev=.006)
    for k in range(rowsn):
        for j in range(-1,2):
            x=j*(BW+.03)+(BW/2 if k%2 else 0)-(BW/4); t0=hs[k]+(j+1)*1.0; jx=r.uniform(-.05,.05); ry=r.uniform(-3,3); x0=r.uniform(-1.6,1.6); o=obj(fr2,"b")
            def fn(f,x=x,k=k,t0=t0,jx=jx,ry=ry,x0=x0):
                p=min(1,max(0,1-(t0-f)/7)); e=1-p; sq=math.exp(-max(0,f-t0)/2.5)*.05 if f>=t0 else 0
                return dict(location=Vector((x+jx+x0*e*e,0,BH/2+k*(BH+.012)+7.5*e*e-sq)),rotation_euler=(math.radians(90+38*e),math.radians((60 if j>0 else -60)*e),math.radians(ry)))
            bake(o,fr,fn)
            if t0>8: vis(o,int(t0-7),N+2,N)
    for k in range(0,rowsn,2):
        if hs[k]>0: chips(70,(0,-DP/2-.1,k*(BH+.012)+.05),gold(.2),fr,int(hs[k]),.6,3.4,(.6,3.4),.034,seed=50+k,floorz=-5)
    for z in(1.5,5.5,9.5):
        area((-4,-4,z+1.5),(0,0,z),(.5,4),34); area((4.4,-2.2,z),(0,0,z),(.4,4),95,(1,.46,.12))
    area((0,3,12),(0,0,8),(6,1),300,(.7,.82,1))
    cam=camera((0,-6,1),(0,0,2),28)
    def cf(f):
        q=f/N; z=.55+9.6*(q*.82+.18*smooth(q)); S=Vector((0,0,0))
        for k in range(rowsn):
            if hs[k]>0: S+=shake(f,hs[k]+1,.05,2,k)
        a=math.radians(-30+58*smooth(q)); d=6.1; return Vector((math.sin(a)*d,-math.cos(a)*d,z))+S,Vector((0,0,z+.9))+S*.5,8-15*q
    bake_cam(cam,fr,cf)
    for w,t,u,c in(("YOUR",1,13,WHITE),("BEST",13,26,WHITE),("CHOICE",26,N+2,GOLDC)): hud(cam,w,.92,.66,t,u,N,c,depth=8.6,st=1.9 if c==WHITE else 1.3,maxh=.27,sy=1.2)
# ---------------------------------------------------------------- H: the crown lands
def H_logo(N):
    fr=range(-1,N+2); gd=gold(.17,film=0); gb=gd.node_tree.nodes['Principled BSDF']; gb.inputs['Emission Color'].default_value=(1,.40,.06,1); gb.inputs['Emission Strength'].default_value=.16; floor(.09,z=-2.55); L=logo(width=3.3,depth=.16,bevel=.011,material=gd); hold=empty((0,0,1.25),UP); BT=[1+BF*k for k in range(9)]; HIT=BT[8]
    def fly(o,t0,dur,frm,rot0,seed=0):
        p0=o.location.copy(); o.parent=hold; o.rotation_mode="QUATERNION"; ax=Vector(random.Random(seed).choice([(1,.3,0),(.2,1,0),(.4,1,.6),(1,-.4,.5)])).normalized()
        def fn(f):
            p=max(0,min(1,(f-(t0-dur))/dur)); e=1-p**2.2; k=math.exp(-max(0,f-t0)/3)*math.sin(max(0,f-t0)*1.7)*.05 if f>t0 else 0; return dict(location=p0+Vector(frm)*e+Vector((0,0,k)),rotation_quaternion=Quaternion(ax,rot0*e))
        bake(o,fr,fn)
        if t0-dur>0: vis(o,int(t0-dur),N+2,N)
    for o in L["S"]: fly(o,BT[0]+1,7,(.1,.5,2.2),1.6,1)
    letters=sorted(L["SIG"],key=lambda o:o.location.x)
    for i,o in enumerate(letters): fly(o,BT[1]+i*BF/3,7,((i-4)*.45,-.7,6.8),2.6 if i%2 else -2.6,i)
    for o in L["COMBO"]: fly(o,BT[4],8,(-1.2,-1.0,6.5),1.9,3)
    ring((0,0,2.25),BT[0]+1,fr,6,16,st=9,rot=UP); chips(150,(0,.1,2.2),gd,fr,int(BT[0]+1),1,5,(-1,4),.026,g=5,seed=9,floorz=-2.54,flat=.6)
    ring((0,.2,.2),HIT,fr,9,20,st=12,rot=UP); chips(330,(0,.4,.6),gd,fr,int(HIT),1.2,6.5,(.5,7.5),.03,g=3.2,seed=21,floorz=-2.54,flat=.7)
    # the product rises on both sides of the floor
    bx=obj(box_mesh(.06),"box"); pn=obj(panel_mesh(),"pn")
    def rise(o,x,t0,rot,h,yy=.1):
        bake(o,fr,lambda f:dict(location=Vector((x+(2.2 if x>0 else -2.2)*(1-out_expo((f-t0+4)/14)),yy,-2.55+h)),rotation_euler=(math.radians(90),0,math.radians(rot*(1+2.5*(1-out_expo((f-t0+4)/18)))+5*math.sin(f/40)))))
        vis(o,int(t0-4),N+2,N)
    pn.scale=(.86,)*3; bx.scale=(.98,)*3; punch(pn.data.materials[0],[HIT],fr,1.3,3,8)
    rise(pn,-1.12,BT[5],20,PH*.43+.01,-.25); rise(bx,.52,BT[6],-14,BH*.49+.01,.15)
    t=fit("MOBILE LCD & TOUCH PANELS",3.05,emit((1,.80,.52),1.2),loc=(0,0,-.02),rot=UP,font="inter-tight-var.ttf",space=1.12); vis(t,int(BT[5]),N+2,N)
    gt=gold(.2,film=0); gq=gt.node_tree.nodes['Principled BSDF']; gq.inputs['Emission Color'].default_value=(1,.42,.05,1); gq.inputs['Emission Strength'].default_value=.8; o=fit("NOW LAUNCHING",3.3,gt,loc=(0,-.05,-.66),rot=UP,sy=1.15,extrude=.035,bevel=.006); vis(o,int(HIT),N+2,N); b0=o.scale.copy(); l0=o.location.copy()
    for q in range(8): z=1+1.5*(1-out_expo(q/7)); o.scale=(b0[0]*z,b0[1]*z,b0[2]); o.location=l0+Vector((0,-.5*(z-1),0)); o.keyframe_insert("scale",frame=int(HIT)+q); o.keyframe_insert("location",frame=int(HIT)+q)
    # on the last hit a halo of screens opens behind the name
    rail=mat("rl",Base_Color=(.03,.03,.033,1),Metallic=1.0,Roughness=.2); sm=screen_mat(A+"lock.png",.5); fm=film_mat(); punch(sm,[HIT],fr,.42,2.2,6); punch(fm,[HIT],fr,.9,2.5,7); ha=slab("h1",PW,PH,PT,.085,sm,rail); hb=slab("h2",PW,PH,PT,.085,fm,rail); K=14
    for i in range(K):
        o=obj(ha if i%2 else hb,"halo")
        def fn(f,i=i):
            q=out_expo((f-HIT+1)/22) if f>HIT-1 else 0; a=2*math.pi*(i+.5)/K+math.radians(-150*(1-q)+.32*max(0,f-HIT)); r=.2+2.72*q; return dict(location=Vector((math.sin(a)*r,1.5+(1-q)*1.2,.62+math.cos(a)*r)),rotation_euler=(Matrix.Rotation(a,3,"Y")@Matrix.Rotation(math.radians(-13),3,"X")@Matrix.Rotation(math.pi/2,3,"X")).to_euler(),scale=(.25+.87*q,)*3)
        bake(o,fr,fn); vis(o,int(HIT),N+2,N)
    area((0,-9,3.4),(0,0,1),(5.5,1.3),120,(1,.78,.5)); area((-4.6,-6,-.4),(0,0,.8),(.9,6),170,(1,.8,.6)); area((-3.6,-3.4,3.6),(0,0,1),(.5,5),240); area((3.8,-2.6,2.2),(0,0,.8),(.4,5),240,(1,.72,.4)); area((0,-3.8,-1.9),(0,0,.6),(4,.35),60,(1,.75,.5)); area((0,2.6,4.6),(0,0,1),(5,.5),260,(.75,.85,1))
    sw=area((-5,-3,1.4),(0,0,1.2),(.16,4.5),420)
    def swf(f):
        x=-5.5+11*smooth((f-HIT-16)/36) if f>HIT else -5.5; return dict(location=Vector((x,-3,1.6)))
    bake(sw,fr,swf); hl=area((5,-3.2,1.6),(0,0,1.2),(.25,4),0,(.5,.6,1))
    cam=camera((0,-7.4,.1),(0,0,.1),32)
    def cf(f):
        S=shake(f,BT[0]+1,.10,4,1)+shake(f,HIT,.17,6,2)
        for i in range(9): S+=shake(f,BT[1]+i*BF/3,.018,2,i)
        S+=shake(f,BT[4],.05,3,5); k=smooth(f/52); a=math.radians(-34*(1-smooth(f/88))+8*smooth((f-HIT)/75)); d=2.7+3.75*(.55*out_expo(f/60)+.45*k)-.35*smooth((f-HIT)/75)+.9*math.exp(-abs(f-HIT-3)/5)*(f>HIT)
        return Vector((math.sin(a)*d,-math.cos(a)*d,.05+1.25*(1-smooth(f/80))))+S,Vector((0,0,.05+2.15*(1-smooth(f/70))))+S*.6,-9*(1-smooth(f/90))
    bake_cam(cam,fr,cf)
SH=dict(A=A_break,B=B_slam,C=C_explode,D=D_domino,E=E_tunnel,F=F_wall,G=G_stack,H=H_logo)
if __name__=="__main__":
    import argparse,os,time
    ap=argparse.ArgumentParser(); ap.add_argument("shot"); ap.add_argument("--res",default="270x480"); ap.add_argument("--spp",type=int,default=6); ap.add_argument("--frames",default=""); ap.add_argument("--out",default=f"{W}/prev"); ap.add_argument("--threads",type=int,default=0); a=ap.parse_args()
    for k in a.shot:
        t=time.time(); g0,g1=G[k]; N=g1-g0; s=reset(res=tuple(map(int,a.res.split("x"))),spp=a.spp)
        if a.threads: s.render.threads_mode="FIXED"; s.render.threads=a.threads
        SH[k](N); os.makedirs(a.out,exist_ok=True); print("BUILT",k,N,round(time.time()-t,1),flush=True)
        F=list(range(1,N+1))
        if a.frames:
            if a.frames.startswith("/"): F=F[::int(a.frames[1:])]
            else: x=[int(v) for v in a.frames.split(",")]; F=x
        F=[f for f in F if not os.path.exists(f"{a.out}/{k}{f:04d}.jpg")] if not a.frames else F
        render(f"{a.out}/{k}",F) if F else None
