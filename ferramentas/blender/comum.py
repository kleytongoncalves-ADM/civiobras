import os, math, random as R
P=os.path.join(os.path.expanduser("~"),"Documents","CiviObras 3D","scripts","civiobras_lib.py")
exec(open(P,encoding="utf-8").read())
pass
C=colecao(globals().get("COLNAME","06_REV_PIS")); out=[]; X=[0.0]; O=bpy.data.objects
def place(r,w): r.location=(X[0]+w/2,Y,0); X[0]+=w+0.4
def fecha(code,parts,ficha,w):
    r=root(code,C)
    for o in parts: o.parent=r
    out.append(export(r,ficha)); place(r,w); return r
def liso(nome,cor,rug=0.5):
    m=bpy.data.materials.get(nome) or bpy.data.materials.new(nome); m.use_nodes=True
    b=[n for n in m.node_tree.nodes if n.type=="BSDF_PRINCIPLED"][0]; b.inputs["Base Color"].default_value=(*cor,1); b.inputs["Roughness"].default_value=rug; return m
def texto(nome,txt,tam,mat_,loc,larg_max=None,rot=None):
    cu=bpy.data.curves.new(nome,"FONT"); cu.body=txt; cu.size=tam; cu.align_x="CENTER"; cu.align_y="CENTER"; cu.extrude=0.0003
    o=bpy.data.objects.new(nome,cu); C.objects.link(o); bpy.context.view_layer.update()
    if larg_max and o.dimensions.x>larg_max: cu.size*=larg_max/o.dimensions.x
    dg=bpy.context.evaluated_depsgraph_get(); me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o)
    me.materials.clear(); me.materials.append(mat_); t=bpy.data.objects.new(nome,me); C.objects.link(t); t.location=loc
    if rot: t.rotation_euler=rot
    return t
def com(code,lista):
    for o in [o for o in O if o.name==code or o.name.startswith(code+"_")]: O.remove(o)
def saco(code,esc,cor_faixa,txt,mat_saco=None,escuro=False,dec=0.14):
    sb=O["Saco de cimento 50 kg"]; me=sb.data.copy(); me.name=code+"_saco"; o=bpy.data.objects.new(code+"_saco",me); C.objects.link(o)
    me.transform(Matrix.Diagonal((*esc,1.0))); zmin=min(v.co.z for v in me.vertices)
    for v in me.vertices: v.co.z-=zmin
    if mat_saco: me.materials.clear(); me.materials.append(mat(mat_saco) if isinstance(mat_saco,str) else mat_saco)
    d=o.modifiers.new("dec","DECIMATE"); d.ratio=dec
    bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get(); em=o.evaluated_get(dg).to_mesh()
    wx,wy=0.21*esc[0],0.11*esc[1]
    h=max([v.co.z for v in em.vertices if abs(v.co.x)<wx and abs(v.co.y)<wy] or [max(v.co.z for v in em.vertices)]); o.evaluated_get(dg).to_mesh_clear()
    fx=box(code+"_faixa",0.40*esc[0],0.20*esc[1],0.0012,"papel-cartao-branco",bevel=0,loc=(0,0,h-0.0002),coll=C)
    fx.data.materials.clear(); fx.data.materials.append(liso("Tinta "+code,cor_faixa,0.6))
    ink=liso("Tinta rótulo escura",(0.05,0.05,0.06),0.5) if escuro else liso("Tinta rótulo branca",(0.95,0.95,0.93),0.5)
    tt=texto(code+"_texto",txt,0.03,ink,(0,0,h+0.0012),larg_max=0.36*esc[0])
    return [o,fx,tt]
def peca(code,lx,ly,t,face,corpo="ceramica-vermelha",z=0.0,x=0.0,y=0.0,rz=0.0):
    a=box(code+"_corpo",lx,ly,t-0.0012,corpo,bevel=0.0008,loc=(x,y,z),coll=C)
    b=box(code+"_face",lx-0.001,ly-0.001,0.0012,face,bevel=0.0004,loc=(x,y,z+t-0.0012),coll=C)
    a.rotation_euler.z=rz; b.rotation_euler.z=rz
    return [a,b]
def caixa(code,lx,ly,h,txt,cor=(0.15,0.25,0.45)):
    cx=box(code+"_caixa",lx,ly,h,"papel-kraft",bevel=0.003,coll=C)
    et=box(code+"_etiqueta",lx*0.7,ly*0.45,0.0006,"papel-cartao-branco",bevel=0,loc=(0,-ly*0.12,h),coll=C)
    fa=box(code+"_faixa",lx+0.002,0.03,h*0.6,"papel-cartao-branco",bevel=0,loc=(0,ly*0.3,h*0.2),coll=C)
    fa.data.materials.clear(); fa.data.materials.append(liso("Tinta "+code,cor,0.6))
    tt=texto(code+"_texto",txt,0.02,liso("Tinta rótulo escura",(0.05,0.05,0.06),0.5),(0,-ly*0.12,h+0.0008),larg_max=lx*0.62)
    return [cx,et,fa,tt]
def massa(nome,sx,sy,h,slug,rug=0.01,seed=1,z0=0.0,nx=28,ny=18):
    rr=R.Random(seed); bm=bmesh.new()
    bmesh.ops.create_grid(bm,x_segments=nx,y_segments=ny,size=0.5)
    for v in bm.verts:
        x,y=v.co.x*sx,v.co.y*sy; e=min(1,(0.5-abs(v.co.x))*8,(0.5-abs(v.co.y))*8)
        v.co=Vector((x,y,z0+h+rug*(math.sin(x*23+seed)*0.5+math.sin(y*31+seed*2)*0.4+rr.uniform(-0.6,0.6))*max(e,0.2)))
    ex=bmesh.ops.extrude_face_region(bm,geom=bm.faces[:])
    for v in [g for g in ex["geom"] if isinstance(g,bmesh.types.BMVert)]: v.co.z=z0
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    o=new_obj(nome,bm,slug,C); box_uv(o); smooth(o,50); return o
def perfil_onda(nome,comp,larg,f,t,slug,n=48,afina=None,coll=None):
    """Chapa ondulada: perfil z=f(y) com espessura t, extrudado ao longo de X. afina: fator de escala (y,z) na ponta +X."""
    ys=[-larg/2+larg*i/n for i in range(n+1)]
    def fz(y):
        z=f(y); return z.real if isinstance(z,complex) and abs(z)<1e-6 else (0.0 if isinstance(z,complex) else z)
    top=[(y,fz(y)+t) for y in ys]; bot=[(y,fz(y)) for y in reversed(ys)]
    o=prisma(nome,top+bot,comp,slug,coll or C,bevel=0)
    if afina:
        for v in o.data.vertices:
            u=(v.co.x+comp/2)/comp; s=1+(afina-1)*u; v.co.y*=s; v.co.z*=s
    box_uv(o); return o
def barra(nome,p1,p2,w,h,slug,coll=None):
    """Peça retangular entre dois pontos no plano XZ (w = espessura em Y, h = altura da seção)."""
    p1=Vector(p1); p2=Vector(p2); d=p2-p1; L=d.length
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1)
    for v in bm.verts: v.co=Vector((v.co.x*L,v.co.y*w,v.co.z*h))
    bmesh.ops.bevel(bm,geom=bm.edges[:],offset=min(w,h)*0.04,segments=1,affect="EDGES")
    ang=math.atan2(d.z,d.x); bmesh.ops.rotate(bm,verts=bm.verts,cent=(0,0,0),matrix=Matrix.Rotation(-ang,3,"Y"))
    m=(p1+p2)/2
    for v in bm.verts: v.co+=m
    o=new_obj(nome,bm,slug,coll or C); box_uv(o); return o
def tubo(nome,ro,ri,L,slug,seg=32,coll=None):
    """Tubo oco ao longo de X, base em z=0."""
    bm=bmesh.new()
    a=bmesh.ops.create_circle(bm,cap_ends=False,segments=seg,radius=ro)["verts"]; b=bmesh.ops.create_circle(bm,cap_ends=False,segments=seg,radius=ri)["verts"]
    bmesh.ops.bridge_loops(bm,edges=bm.edges[:])
    ex=bmesh.ops.extrude_face_region(bm,geom=bm.faces[:])
    for v in [g for g in ex["geom"] if isinstance(g,bmesh.types.BMVert)]: v.co.z+=L
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bmesh.ops.rotate(bm,verts=bm.verts,cent=(0,0,0),matrix=Matrix.Rotation(math.pi/2,3,"Y"))
    for v in bm.verts: v.co.x-=L/2; v.co.z+=ro
    o=new_obj(nome,bm,slug,coll or C); box_uv(o); smooth(o,40); return o
def balde(code,r,h,slug_corpo,cor_faixa,txt,alca=True):
    b1=cyl(code+"_balde",r*0.9,h,slug_corpo,seg=40,bevel=0.004,coll=C,r2=r); box_uv(b1,0.3)
    b2=cyl(code+"_tampa",r*1.04,h*0.08,slug_corpo,seg=40,bevel=0.004,loc=(0,0,h*0.985),coll=C); box_uv(b2,0.3)
    b3=cyl(code+"_faixa",r*0.9*1.07+0.0005,h*0.33,"papel-cartao-branco",seg=40,bevel=0,loc=(0,0,h*0.38),coll=C,r2=r*0.98+0.0005); b3.data.materials[0]=liso("Tinta "+code,cor_faixa,0.5)
    p=[b1,b2,b3]
    if alca: p.append(tube_path(code+"_alca",[(-r*0.99,0,h*0.86)]+[(r*0.99*math.cos(math.pi-a*math.pi/12),0,h*0.86+h*0.22*math.sin(a*math.pi/12)) for a in range(1,12)]+[(r*0.99,0,h*0.86)],0.003,"aco-galvanizado",seg=6,coll=C))
    p.append(texto(code+"_texto",txt,r*0.25,liso("Tinta rótulo escura",(0.05,0.05,0.06),0.5),(0,0,h*1.065+0.001),larg_max=r*1.4))
    return p
# ================= lote 5: hidráulica =================
def metal(nome,cor,rug=0.2):
    m=liso(nome,cor,rug); b=[n for n in m.node_tree.nodes if n.type=="BSDF_PRINCIPLED"][0]; b.inputs["Metallic"].default_value=1.0; return m
def vidro_agua():
    m=liso("Água",(0.55,0.75,0.85),0.04); b=[n for n in m.node_tree.nodes if n.type=="BSDF_PRINCIPLED"][0]
    try: b.inputs["Transmission Weight"].default_value=0.85; b.inputs["IOR"].default_value=1.33
    except Exception: pass
    return m
def pm(o,m):
    if isinstance(m,str): m=mat(m)
    o.data.materials.clear(); o.data.materials.append(m); return o
def _obj(nome,bm,m,coll=None,ang=40):
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    o=new_obj(nome,bm,None,coll or C); pm(o,m); box_uv(o); smooth(o,ang); return o
def _frame(d):
    d=Vector(d).normalized(); up=Vector((0,0,1)) if abs(d.z)<0.9 else Vector((1,0,0))
    N=d.cross(up).normalized(); B=d.cross(N).normalized(); return N,B
def secoes(nome,secs,m,n=24,coll=None,tampa=(True,True),ang=40):
    """Tubo (oco se ri>0) passando por seções [(centro, N, B, ro, ri)]."""
    bm=bmesh.new(); OU=[]; IN=[]
    for c,N,B,ro,ri in secs:
        c=Vector(c); OU.append([bm.verts.new(c+ro*(math.cos(2*math.pi*k/n)*N+math.sin(2*math.pi*k/n)*B)) for k in range(n)])
        IN.append([bm.verts.new(c+ri*(math.cos(2*math.pi*k/n)*N+math.sin(2*math.pi*k/n)*B)) for k in range(n)] if ri>0 else None)
    for a,b in zip(OU[:-1],OU[1:]):
        for k in range(n): bm.faces.new((a[k],a[(k+1)%n],b[(k+1)%n],b[k]))
    if IN[0] is not None:
        for a,b in zip(IN[:-1],IN[1:]):
            for k in range(n): bm.faces.new((b[k],b[(k+1)%n],a[(k+1)%n],a[k]))
    for j,t in ((0,tampa[0]),(-1,tampa[1])):
        if not t: continue
        if IN[j] is not None:
            for k in range(n): bm.faces.new((OU[j][k],IN[j][k],IN[j][(k+1)%n],OU[j][(k+1)%n]))
        else: bm.faces.new(OU[j])
    return _obj(nome,bm,m,coll,ang)
def cano(nome,p0,d,L,ro,ri,m,n=24,coll=None):
    d=Vector(d).normalized(); N,B=_frame(d); p0=Vector(p0)
    return secoes(nome,[(p0,N,B,ro,ri),(p0+d*L,N,B,ro,ri)],m,n,coll)
def arco(nome,p0,d,u,R,ang_graus,ro,ri,m,n=24,seg=12,coll=None):
    """Curva plana: parte de p0 na direção d e dobra para u. Devolve (obj, ponto final, direção final)."""
    p0=Vector(p0); d=Vector(d).normalized(); u=Vector(u).normalized(); B0=d.cross(u).normalized(); Cc=p0+u*R; secs=[]
    a=math.radians(ang_graus)
    for i in range(seg+1):
        t=a*i/seg; pos=Cc-u*R*math.cos(t)+d*R*math.sin(t); T=(d*math.cos(t)+u*math.sin(t)).normalized(); N=T.cross(B0).normalized()
        secs.append((pos,N,B0,ro,ri))
    o=secoes(nome,secs,m,n,coll)
    return o, Cc-u*R*math.cos(a)+d*R*math.sin(a), (d*math.cos(a)+u*math.sin(a)).normalized()
def torneado(nome,perfil,m,seg=32,coll=None,ang=360.0,ang_suave=40):
    """Sólido de revolução em torno de Z. perfil = [(r,z)...] em ordem; pontos com r=0 fecham o eixo."""
    bm=bmesh.new(); full=abs(ang-360)<1e-6; ns=seg if full else seg+1; rings=[]
    for r,z in perfil:
        if r<=1e-7: rings.append([bm.verts.new((0,0,z))]); continue
        rings.append([bm.verts.new((r*math.cos(math.radians(ang)*k/seg),r*math.sin(math.radians(ang)*k/seg),z)) for k in range(ns)])
    for a,b in zip(rings[:-1],rings[1:]):
        for k in range(seg):
            k2=(k+1)%ns if full else k+1
            if len(a)==1 and len(b)==1: continue
            if len(a)==1: bm.faces.new((a[0],b[k],b[k2]))
            elif len(b)==1: bm.faces.new((a[k],b[0],a[k2]))
            else: bm.faces.new((a[k],b[k],b[k2],a[k2]))
    return _obj(nome,bm,m,coll,ang_suave)
def gira_x(o):
    """Deita um objeto torneado: eixo Z vira eixo X (base passa a ser a lateral)."""
    o.data.transform(Matrix.Rotation(math.pi/2,4,"Y")); return o
def assenta(parts,centro=True):
    bpy.context.view_layer.update()
    pts=[o.matrix_world @ v.co for o in parts if o.type=="MESH" for v in o.data.vertices]
    zmin=min(p.z for p in pts); cx=(min(p.x for p in pts)+max(p.x for p in pts))/2; cy=(min(p.y for p in pts)+max(p.y for p in pts))/2
    for o in parts:
        o.location.z-=zmin
        if centro: o.location.x-=cx; o.location.y-=cy
    return parts
def hexa(nome,s,L,m,p0=(0,0,0),d=(1,0,0),coll=None):
    """Prisma sextavado (porca) de distância entre faces s, comprimento L, ao longo de d."""
    d=Vector(d).normalized(); N,B=_frame(d); p0=Vector(p0); r=s/2/math.cos(math.pi/6)
    return secoes(nome,[(p0,N,B,r,0),(p0+d*L,N,B,r,0)],m,n=6,coll=coll,ang=20)
def rosca(nome,r,L,passo,m,p0=(0,0,0),d=(1,0,0),coll=None):
    """Trecho roscado: perfil serrilhado girado (anéis), ao longo de d."""
    prof=[(0,0)]; z=0.0; k=0
    while z<L-1e-6:
        prof.append((r*(0.93 if k%2 else 1.0),z)); z+=passo/2; k+=1
    prof+= [(r*0.93,L),(0,L)]
    o=torneado(nome,prof,m,seg=20,coll=coll,ang_suave=60)
    d=Vector(d).normalized(); q=Vector((0,0,1)).rotation_difference(d); o.data.transform(q.to_matrix().to_4x4()); o.location=Vector(p0); return o
