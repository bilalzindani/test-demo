import os
W=os.environ.get("B3D",os.path.expanduser("~/b3d"))   # work folder: art, sounds, frames
K=os.environ.get("STUDIO",os.path.expanduser("~/test-demo/video/studio"))
import bpy, json, math, numpy as np
from mathutils import Vector, Euler
A=f"{W}/art/"; FONTS=f"{K}/assets/fonts/"
PW,PH,PT=0.78,1.69,0.055          # the panel
BW,BH,BD=1.9,1.0,0.26             # the box
def reset(fps=30,res=(720,1280),spp=20):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine="CYCLES"; c=s.cycles
    c.device="CPU"; c.samples=spp; c.use_adaptive_sampling=True; c.adaptive_threshold=0.05; c.adaptive_min_samples=8
    c.use_denoising=True; c.denoiser="OPENIMAGEDENOISE"; c.denoising_input_passes="RGB_ALBEDO_NORMAL"
    try: c.denoising_prefilter="FAST"; c.denoising_quality="BALANCED"
    except Exception: pass
    c.max_bounces=5; c.diffuse_bounces=1; c.glossy_bounces=4; c.transmission_bounces=4; c.transparent_max_bounces=6
    c.caustics_reflective=False; c.caustics_refractive=False; c.sample_clamp_indirect=4
    s.render.resolution_x,s.render.resolution_y=res; s.render.fps=fps
    s.render.use_motion_blur=True; s.render.motion_blur_shutter=0.5
    s.render.use_persistent_data=True
    s.view_settings.view_transform="AgX"; s.view_settings.look="AgX - Medium High Contrast"
    s.render.image_settings.file_format="JPEG"; s.render.image_settings.quality=97
    w=bpy.data.worlds.new("w"); s.world=w; w.use_nodes=True; w.node_tree.nodes["Background"].inputs[0].default_value=(0.004,0.004,0.006,1)
    return s
def mat(name,**k):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes["Principled BSDF"]
    for a,v in k.items():
        n=a.replace("_"," "); n={"Coat":"Coat Weight","Transmission":"Transmission Weight"}.get(n,n)
        b.inputs[n].default_value=v
    return m
def img(path,cs="sRGB"):
    i=bpy.data.images.load(path,check_existing=True); i.colorspace_settings.name=cs; return i
GOLD=(1.0,0.62,0.22,1)
def gold(rough=0.16,film=0.0):
    k=dict(Base_Color=GOLD,Metallic=1.0,Roughness=rough)
    m=mat("gold",**k)
    if film: b=m.node_tree.nodes["Principled BSDF"]; b.inputs["Thin Film Thickness"].default_value=film; b.inputs["Thin Film IOR"].default_value=1.6
    return m
def film_mat(sweep=False):
    """Black gloss with the artwork as gold foil. Uses the 'art' UV."""
    m=mat("film",Base_Color=(0.004,0.004,0.005,1),Roughness=0.09,Coat=1.0); t=m.node_tree; b=t.nodes["Principled BSDF"]
    b.inputs["Coat Roughness"].default_value=0.03
    x=t.nodes.new("ShaderNodeTexImage"); x.image=img(A+"film_mask.png","Non-Color"); x.extension="CLIP"
    mx=t.nodes.new("ShaderNodeMix"); mx.data_type="RGBA"; mx.inputs[6].default_value=(0.004,0.004,0.005,1); mx.inputs[7].default_value=GOLD
    t.links.new(x.outputs[0],mx.inputs[0]); t.links.new(mx.outputs[2],b.inputs["Base Color"]); t.links.new(x.outputs[0],b.inputs["Metallic"])
    mr=t.nodes.new("ShaderNodeMapRange"); mr.inputs[3].default_value=0.09; mr.inputs[4].default_value=0.24
    t.links.new(x.outputs[0],mr.inputs[0]); t.links.new(mr.outputs[0],b.inputs["Roughness"])
    # the foil also glows a touch, so the name reads in a dark room
    e=t.nodes.new("ShaderNodeMix"); e.data_type="RGBA"; e.inputs[6].default_value=(0,0,0,1); e.inputs[7].default_value=(1,0.55,0.16,1)
    t.links.new(x.outputs[0],e.inputs[0]); t.links.new(e.outputs[2],b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value=0.35
    m["glow"]=1; return m
def screen_mat(path,strength=1.6,seq=None,start=0,off=0,uv=None):
    m=bpy.data.materials.new("screen"); m.use_nodes=True; t=m.node_tree; b=t.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value=(0.004,0.004,0.005,1); b.inputs["Roughness"].default_value=0.06
    x=t.nodes.new("ShaderNodeTexImage"); x.image=img(path)
    if seq:
        x.image=x.image.copy(); x.image.source="SEQUENCE"; u=x.image_user; u.frame_duration=seq; u.frame_start=start; u.frame_offset=off; u.use_auto_refresh=True; u.use_cyclic=True
    t.links.new(x.outputs[0],b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value=strength; return m
def rrect(w,h,r,n=8):
    P=[]
    for cx,cy,a0 in ((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for i in range(n+1):
            a=math.radians(a0+90*i/n); P.append((cx+r*math.cos(a),cy+r*math.sin(a)))
    return P
def slab(name,w,h,t,r,front,side,back=None,z=0.0,bev=0.012):
    """A rounded slab facing +Z, art UV on its front. Origin at the centre."""
    P=rrect(w,h,r); n=len(P); V=[];F=[];M=[]
    rings=[(1.0,-t/2,bev),(1.0,-t/2+bev,0),(1.0,t/2-bev,0),(1.0,t/2,bev)]
    for _,zz,ins in rings:
        Q=rrect(w-2*ins,h-2*ins,max(r-ins,0.001)); V+=[(x,y,zz+z) for x,y in Q]
    for k in range(3):
        for i in range(n): F.append((k*n+i,k*n+(i+1)%n,(k+1)*n+(i+1)%n,(k+1)*n+i)); M.append(1)
    F.append(tuple(3*n+i for i in range(n))); M.append(0); F.append(tuple(reversed(range(n)))); M.append(2)
    me=bpy.data.meshes.new(name); me.from_pydata(V,[],F); uv=me.uv_layers.new(name="art")
    for p in me.polygons:
        p.material_index=M[p.index]
        for li in p.loop_indices:
            v=me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv=(v.x/w+.5,v.y/h+.5)
    for m in (front,side,back or side): me.materials.append(m)
    me.update(); return me
def obj(me,name=None,loc=(0,0,0),rot=(0,0,0),parent=None,scale=1):
    o=bpy.data.objects.new(name or getattr(me,"name","o"),me); bpy.context.scene.collection.objects.link(o); o.location=loc; o.rotation_euler=rot
    o.scale=(scale,)*3 if np.isscalar(scale) else scale
    if parent: o.parent=parent
    return o
def panel_mesh():
    return slab("panel",PW,PH,PT,0.085,film_mat(),mat("edge",Base_Color=(0.02,0.02,0.022,1),Metallic=1.0,Roughness=0.22),mat("back",Base_Color=(0.55,0.56,0.6,1),Metallic=0.9,Roughness=0.3))
def box_mesh(glow=0.0):
    """The box: the front from the photo; cream sides with the black and gold of the artwork."""
    fr=mat("bfront",Roughness=0.32,Coat=0.35); t=fr.node_tree; b=t.nodes["Principled BSDF"]
    x=t.nodes.new("ShaderNodeTexImage"); x.image=img(A+"box_front.png"); t.links.new(x.outputs[0],b.inputs["Base Color"])
    # the logo is foil: metallic where the art is gold (saturated), with the rainbow the real foil has
    s=t.nodes.new("ShaderNodeSeparateColor"); s.mode="HSV"; t.links.new(x.outputs[0],s.inputs[0])
    r=t.nodes.new("ShaderNodeMapRange"); r.inputs[1].default_value=0.28; r.inputs[2].default_value=0.5; t.links.new(s.outputs[1],r.inputs[0]); t.links.new(r.outputs[0],b.inputs["Metallic"])
    if glow: t.links.new(x.outputs[0],b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value=glow
    cr=mat("cream",Base_Color=(0.82,0.78,0.70,1),Roughness=0.4); bk=mat("bblack",Base_Color=(0.01,0.01,0.012,1),Roughness=0.25)
    return slab("box",BW,BH,BD,0.012,fr,cr,bk,bev=0.006)
def logo(groups=("S","SIG","COMBO"),width=3.0,depth=0.09,bevel=0.018,material=None):
    """The brand's logo as solid gold. Returns {group: [objects]}, letters apart, centred on SIGNATURE."""
    art=json.load(open(A+"logo.json")); al=np.vstack([np.array(c["pts"]) for c in art["SIG"]])
    x0,x1=al[:,0].min(),al[:,0].max(); cx=(x0+x1)/2; k=width/(x1-x0); cy=np.vstack([np.array(c["pts"]) for g in art if g in("S","COMBO") for c in art[g]])[:,1]; cy=(cy.min()+cy.max())/2
    out={}
    for g in groups:
        cs=[(np.array(c["pts"]),c["area"]) for c in art[g]]; sgn=np.sign(max(cs,key=lambda q:abs(q[1]))[1])
        solids=[c for c in cs if c[1]*sgn>0]; holes=[c for c in cs if c[1]*sgn<0]; L=[]
        for p,a in sorted(solids,key=lambda q:q[0][:,0].mean()):
            mn,mxx=p.min(0),p.max(0); hs=[h for h,_ in holes if (h.mean(0)>mn).all() and (h.mean(0)<mxx).all()]
            c0=(mn+mxx)/2; cu=bpy.data.curves.new(g,"CURVE"); cu.dimensions="2D"; cu.fill_mode="BOTH"; cu.extrude=depth/2; cu.bevel_depth=bevel; cu.bevel_resolution=3; cu.offset=-bevel*0.7
            for q in [p]+hs:
                sp=cu.splines.new("POLY"); sp.points.add(len(q)-1); q2=np.c_[(q-c0)*[k,-k],np.zeros(len(q)),np.ones(len(q))]; sp.points.foreach_set("co",q2.ravel()); sp.use_cyclic_u=True
            cu.materials.append(material or gold())
            o=obj(cu,g,((c0[0]-cx)*k,-(c0[1]-cy)*k,0)); L.append(o)
        out[g]=L
    return out
def text(s,size=1.0,font="anton.ttf",material=None,extrude=0.0,bevel=0.0,loc=(0,0,0),rot=(0,0,0),sx=1,sy=1,align="CENTER",space=1.0,parent=None):
    c=bpy.data.curves.new("t","FONT"); c.body=s; c.font=bpy.data.fonts.load(FONTS+font,check_existing=True); c.size=size; c.align_x=align; c.align_y="CENTER"; c.extrude=extrude; c.bevel_depth=bevel; c.space_character=space
    c.materials.append(material or emit((1,1,1),1)); o=obj(c,s,loc,rot,parent); o.scale=(sx,sy,1); return o
def emit(col,st):
    m=bpy.data.materials.new("emit"); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); e=t.nodes.new("ShaderNodeEmission"); o=t.nodes.new("ShaderNodeOutputMaterial"); e.inputs[0].default_value=(*col,1); e.inputs[1].default_value=st; t.links.new(e.outputs[0],o.inputs[0]); return m
def area(loc,to,size,power,col=(1,1,1),cam=False):
    l=bpy.data.lights.new("a","AREA"); l.shape="RECTANGLE"; l.size,l.size_y=size; l.energy=power; l.color=col
    o=obj(l,"light",loc); o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat("-Z","Y").to_euler(); o.visible_camera=cam; return o
def camera(loc,to,lens=35,roll=0,dof=None,f=2.0):
    c=bpy.data.cameras.new("c"); c.lens=lens; c.sensor_fit="VERTICAL"; c.sensor_height=36; o=obj(c,"cam",loc); aim(o,to,roll); bpy.context.scene.camera=o; c.clip_end=500
    if dof: c.dof.use_dof=True; c.dof.focus_distance=dof; c.dof.aperture_fstop=f
    return o
def aim(o,to,roll=0):
    q=(Vector(to)-o.location).to_track_quat("-Z","Y"); from mathutils import Quaternion
    o.rotation_mode="QUATERNION"; o.rotation_quaternion=q@Quaternion((0,0,1),math.radians(roll))
def bake(o,frames,fn,linear=True):
    """fn(frame)->dict(location=,rotation_euler=,rotation_quaternion=,scale=) keyed on every frame, so motion blur is true."""
    prev=None
    for f in frames:
        for k,v in fn(f).items():
            if k=="rotation_quaternion" and prev is not None and prev.dot(v)<0: v=-v
            if k=="rotation_quaternion": prev=v.copy()
            setattr(o,k,v); o.keyframe_insert(k,frame=f)
def bake_cam(o,frames,fn):
    prev=[None]
    def g(f):
        l,to,roll=fn(f)[:3]; o.location=l; aim(o,to,roll); return dict(location=Vector(l),rotation_quaternion=o.rotation_quaternion.copy())
    bake(o,frames,g)
def smooth(x): x=min(1,max(0,x)); return x*x*(3-2*x)
def out_expo(x): return 1 if x>=1 else 1-2**(-10*max(0,x))
def in_expo(x): return 0 if x<=0 else 2**(10*min(1,x)-10)
def floor(rough=0.12,col=(0.006,0.006,0.007,1),size=60,z=0):
    me=bpy.data.meshes.new("floor"); s=size; me.from_pydata([(-s,-s,0),(s,-s,0),(s,s,0),(-s,s,0)],[],[(0,1,2,3)]); m=mat("floor",Base_Color=col,Roughness=rough); me.materials.append(m); return obj(me,"floor",(0,0,z))
def render(path,frames):
    import time
    s=bpy.context.scene; s.frame_start,s.frame_end=min(frames),max(frames)
    for f in frames:
        t=time.time(); s.frame_set(f); s.render.filepath=f"{path}{f:04d}.jpg"; bpy.ops.render.render(write_still=True); print("FRAME",f,round(time.time()-t,2),flush=True)
