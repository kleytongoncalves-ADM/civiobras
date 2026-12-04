# Biblioteca comum CiviObras para produção dos lotes no Blender (executar com exec()).
import bpy, bmesh, math, os, json, random
from mathutils import Vector, Matrix
BASE = os.path.join(os.path.expanduser("~"), "Documents", "CiviObras 3D")
WEB_DIR_NOME = "saida"
MATDIR = os.path.join(BASE, "materiais")
WEB = os.path.join(BASE, "saida")
os.makedirs(WEB, exist_ok=True)
TILE = {"concreto":1.0,"areia-media":0.25,"argamassa":0.5,"aco-ca50":0.25,"brita-granitica":1.0,"ceramica-vermelha":0.5,
        "madeira-pinus":1.0,"papel-kraft":0.5,"solo-compactado":2.0,"aco-galvanizado":0.5,"aco-carbono":1.0,
        "madeira-de-lei":1.0,"compensado-plastificado":1.2,"eps":0.3,"lona-preta":1.0,"plastico-azul":0.5,
        "plastico-cinza":0.2,"concreto-fresco":1.0,"granito":0.6,
        "asfalto":0.5,"asfalto-liquido":1.0,"grama":0.5,"terra-vegetal":0.8,"tinta-branca":1.0,"tinta-amarela":1.0,
        "plastico-amarelo":0.3,"plastico-vermelho":0.3,"plastico-preto":0.3,"concreto-prensado":0.4,"brita-graduada":0.5,"fresado":0.5,
        "papel-cartao-branco":1.2,"papel-verde":1.2,"papel-rosa":1.2,"gesso":0.4,"concreto-celular":0.6,"vidro":0.2,
        "areia-fina":0.25,"areia-grossa":0.25,"po-de-pedra":0.25,"espuma-pu":0.3,
        "azulejo-branco":0.5,"ceramica-bege":0.6,"porcelanato-cinza":0.8,"granito-escuro":0.5,"marmore-branco":0.8,"pvc-branco":0.5,
        "forro-mineral":0.6,"textura-acrilica":0.4,"grafiato":0.4,"chapisco":0.3,"rejunte-cinza":0.2,"cimentado":1.0,"granilite":0.5,
        "vinilico-madeira":1.0,"laminado-madeira":1.0,"borracha-preta":0.3,"poliestireno-branco":0.5,"latao":0.3,
        "fibrocimento":0.8,"telha-concreto":0.5,"manta-asfaltica":0.5,"aluminio":0.5,"la-de-vidro":0.4,"la-de-rocha":0.4,"xps":0.6}
METAL = {"aco-ca50":0.45,"aco-galvanizado":0.9,"aco-carbono":0.6,"latao":1.0,"aluminio":0.95}

def mat(slug):
    m = bpy.data.materials.get("MAT_"+slug)
    if m: return m
    m = bpy.data.materials.new("MAT_"+slug); m.use_nodes = True
    nt = m.node_tree; b = [n for n in nt.nodes if n.type=="BSDF_PRINCIPLED"][0]
    if not os.path.exists(os.path.join(MATDIR, f"MAT_{slug}_cor.png")):  # sem a textura escaneada: cor lisa
        b.inputs["Base Color"].default_value = (0.6, 0.6, 0.6, 1); m["tile_m"] = TILE.get(slug, 1.0); return m
    def img(k, data):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(os.path.join(MATDIR, f"MAT_{slug}_{k}.png"), check_existing=True)
        if data: n.image.colorspace_settings.name = "Non-Color"
        return n
    nt.links.new(img("cor",False).outputs[0], b.inputs["Base Color"])
    nt.links.new(img("rugosidade",True).outputs[0], b.inputs["Roughness"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(img("normal",True).outputs[0], nm.inputs["Color"]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
    b.inputs["Metallic"].default_value = METAL.get(slug, 0.0)
    m["tile_m"] = TILE.get(slug, 1.0)
    if slug == "vidro":  # bloco de vidro: translúcido
        try: b.inputs["Transmission Weight"].default_value = 0.85; b.inputs["IOR"].default_value = 1.5
        except Exception: pass
    return m

def box_uv(obj, tile=None):
    me = obj.data
    if not me.uv_layers: me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active.data
    for p in me.polygons:
        t = tile or me.materials[p.material_index].get("tile_m",1.0) if me.materials else 1.0
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [(1,2),(0,2),(0,1)][ax]
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (co[u_i]/t, co[v_i]/t)

def new_obj(name, bm, slug, coll=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); (coll or bpy.context.scene.collection).objects.link(o)
    if slug: me.materials.append(mat(slug))
    return o

def box(name, sx, sy, sz, slug, bevel=0.002, loc=(0,0,0), coll=None, seg=2):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x*sx, v.co.y*sy, v.co.z*sz + sz/2))
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, affect="EDGES", profile=0.5)
    o = new_obj(name, bm, slug, coll); o.location = loc; box_uv(o); smooth(o); return o

def cyl(name, r, h, slug, seg=24, bevel=0.002, loc=(0,0,0), axis="Z", coll=None, r2=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r2 if r2 is not None else r, depth=h)
    for v in bm.verts: v.co.z += h/2
    if bevel:
        caps=[e for e in bm.edges if len(e.link_faces)==2 and any(len(f.verts)>4 for f in e.link_faces)]
        bmesh.ops.bevel(bm, geom=caps, offset=bevel, segments=2, affect="EDGES", profile=0.5)
    if axis=="X":
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0,0,0), matrix=Matrix.Rotation(math.pi/2,3,"Y"))
    elif axis=="Y":
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0,0,0), matrix=Matrix.Rotation(-math.pi/2,3,"X"))
    o = new_obj(name, bm, slug, coll); o.location = loc; box_uv(o); smooth(o); return o

def tube_path(name, pts, r, slug, seg=8, coll=None, closed=False):
    """Barra/fio ao longo de uma polilinha (lista de Vector), seção circular."""
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions="3D"; cu.bevel_depth=r; cu.bevel_resolution=max(1,seg//4-1)
    cu.use_fill_caps=True
    sp = cu.splines.new("POLY"); sp.points.add(len(pts)-1); sp.use_cyclic_u = closed
    for i,p in enumerate(pts): sp.points[i].co = (p[0],p[1],p[2],1)
    tmp = bpy.data.objects.new(name+"_tmp", cu); bpy.context.scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp); bpy.data.curves.remove(cu)
    o = bpy.data.objects.new(name, me); (coll or bpy.context.scene.collection).objects.link(o)
    me.materials.append(mat(slug)); box_uv(o); smooth(o); return o

def smooth(o, angle=35):
    for p in o.data.polygons: p.use_smooth = True
    try:
        o.data.set_sharp_from_angle(angle=math.radians(angle))
    except Exception: pass

def root(code, coll=None):
    e = bpy.data.objects.new(code, None); (coll or bpy.context.scene.collection).objects.link(e)
    e.empty_display_size = 0.1; return e

def parent(children, r):
    for c in children: c.parent = r

def tris(objs):
    dg = bpy.context.evaluated_depsgraph_get(); n=0; vistos=set()
    for o in objs:
        if o.type!="MESH": continue
        if not o.modifiers:
            if o.data.name in vistos: continue
            vistos.add(o.data.name)
        me = o.evaluated_get(dg).to_mesh(); n += sum(len(p.vertices)-2 for p in me.polygons); o.evaluated_get(dg).to_mesh_clear()
    return n

def export(r, ficha, extras=False):
    """Exporta a hierarquia de r (Empty na origem) como GLB Draco + ficha JSON."""
    code = r.name
    old = r.location.copy(); r.location = (0,0,0); bpy.context.view_layer.update()
    for o in bpy.context.view_layer.objects: o.select_set(False)
    objs = [r]+list(r.children_recursive)
    for o in objs: o.select_set(True)
    path = os.path.join(WEB, code+".glb")
    import io, contextlib, logging
    logging.disable(logging.CRITICAL)
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
      bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_apply=True, export_yup=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_image_format="WEBP", export_image_quality=85, export_animations=False, export_extras=extras)
    logging.disable(logging.NOTSET)
    r.location = old
    meshes=[o for o in objs if o.type=="MESH"]
    # dimensões pela caixa envolvente em mundo
    pts=[o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    mn=[min(p[i] for p in pts) for i in range(3)]; mx=[max(p[i] for p in pts) for i in range(3)]
    f = {"codigo":code, "triangulos":tris(meshes), "kb_lod0":os.path.getsize(path)//1024,
         "dimensoes_m":[round(mx[i]-mn[i],4) for i in range(3)], "materiais":sorted({s.material.name for o in meshes for s in o.material_slots if s.material})}
    f.update(ficha)
    json.dump(f, open(os.path.join(WEB, code+".json"),"w",encoding="utf-8"), ensure_ascii=False, indent=2)
    return f

def colecao(nome):
    c = bpy.data.collections.get(nome)
    if not c: c = bpy.data.collections.new(nome); bpy.context.scene.collection.children.link(c)
    return c

def recarregar_imagens():
    for im in bpy.data.images:
        if im.filepath: im.reload()

def pedras(prefix, n_var=5, size=0.15, slug="granito", coll=None, seed=1):
    """Cria n_var malhas de pedra irregulares (para instanciar)."""
    rnd = random.Random(seed); out=[]
    for i in range(n_var):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=size/2)
        sx,sy,sz = rnd.uniform(0.8,1.3), rnd.uniform(0.7,1.1), rnd.uniform(0.5,0.85)
        for v in bm.verts:
            d = 1 + rnd.uniform(-0.12,0.12)
            v.co = Vector((v.co.x*sx*d, v.co.y*sy*d, v.co.z*sz*d))
        # achatar algumas faces (fratura)
        for k in range(3):
            nrm = Vector((rnd.uniform(-1,1),rnd.uniform(-1,1),rnd.uniform(-1,1))).normalized(); cut = size*0.32
            for v in bm.verts:
                dd = v.co.dot(nrm)
                if dd > cut: v.co -= nrm*(dd-cut)
        me = bpy.data.meshes.new(f"{prefix}_pedra{i}"); bm.to_mesh(me); bm.free()
        me.materials.append(mat(slug)); o = bpy.data.objects.new(me.name, me)
        box_uv(o, 0.6); smooth(o, 50); out.append(me)
    return out

def monte_pedras(r, meshes, raio, altura, n, coll, seed=2, cx=0, cy=0):
    """Empilha n pedras num cone (simples, sem física): retorna objetos."""
    rnd = random.Random(seed); objs=[]
    for i in range(n):
        h = altura*(1-math.sqrt(rnd.random()))
        rr = raio*(1-h/altura)*math.sqrt(rnd.random())
        a = rnd.uniform(0, 2*math.pi)
        o = bpy.data.objects.new(f"{r.name}_p{i}", rnd.choice(meshes)); coll.objects.link(o)
        o.location = (cx+rr*math.cos(a), cy+rr*math.sin(a), h)
        o.rotation_euler = (rnd.uniform(0,6.3), rnd.uniform(0,6.3), rnd.uniform(0,6.3))
        s = rnd.uniform(0.8,1.2); o.scale=(s,s,s); o.parent = r; objs.append(o)
    return objs

def gaiola(r, nome, comp, larg, alt, d_long, n_long_lado, d_est, esp, coll, z0=0.0, vertical=True, slug="aco-ca50"):
    """Armadura: barras longitudinais + estribos. vertical=True -> barras em Z."""
    objs=[]; c=0.0
    # posições das barras no contorno
    pos=[]
    for i in range(n_long_lado):
        t = -0.5 + i/(n_long_lado-1) if n_long_lado>1 else 0
        pos += [(t*larg, -alt/2), (t*larg, alt/2)]
    for j in range(1, n_long_lado-1):
        t = -0.5 + j/(n_long_lado-1)
        pos += [(-larg/2, t*alt), (larg/2, t*alt)]
    pos = list(dict.fromkeys(pos))
    for k,(a,b) in enumerate(pos):
        if vertical: o = cyl(f"{nome}_barra{k}", d_long/2, comp, slug, seg=8, bevel=0, loc=(a,b,z0), coll=coll)
        else: o = cyl(f"{nome}_barra{k}", d_long/2, comp, slug, seg=8, bevel=0, loc=(-comp/2,a,b+z0), axis="X", coll=coll)
        o.parent=r; objs.append(o)
    n = int(comp/esp)
    w, h = larg/2 + d_long/2 + d_est/2, alt/2 + d_long/2 + d_est/2
    base=None
    for i in range(n):
        s = esp/2 + i*esp
        if vertical: pts=[Vector((-w,-h,0)),Vector((w,-h,0)),Vector((w,h,0)),Vector((-w,h,0))]
        else: pts=[Vector((0,-w,-h)),Vector((0,w,-h)),Vector((0,w,h)),Vector((0,-w,h))]
        if base is None:
            base = tube_path(f"{nome}_estribo", pts, d_est/2, slug, seg=6, coll=coll, closed=True).data
        o = bpy.data.objects.new(f"{nome}_est{i}", base); coll.objects.link(o)
        o.location = (0,0,z0+s) if vertical else (-comp/2+s, 0, z0)
        o.parent = r; objs.append(o)
    return objs


def etapa(objs, ordem, nome, remover_em=None):
    """Marca peças de kit com a ordem de montagem (exportada em extras do glTF)."""
    for i,o in enumerate(objs if isinstance(objs,(list,tuple)) else [objs]):
        o["etapa_ordem"]=ordem; o["etapa"]=nome; o["peca_ordem"]=i
        if remover_em is not None: o["remover_na_etapa"]=remover_em
    return objs

def inst(me, nome, loc, r, coll, rot=(0,0,0), esc=(1,1,1)):
    o=bpy.data.objects.new(nome, me); coll.objects.link(o); o.location=loc; o.rotation_euler=rot; o.scale=esc; o.parent=r; return o

# ---------------- Animações (corpos rígidos) ----------------
SIM_ORIGEM = Vector((200.0, 0.0, 0.0))

def _malha_unica(r, nome, coll):
    """Copia a hierarquia de r numa única malha (modificadores aplicados), com origem no root."""
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new(); mats=[]
    inv = r.matrix_world.inverted()
    for o in [o for o in r.children_recursive if o.type=="MESH"]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        me.transform(inv @ o.matrix_world)
        # remapeia materiais
        idx=[]
        for m in me.materials:
            if m not in mats: mats.append(m)
            idx.append(mats.index(m))
        for p in me.polygons: p.material_index = idx[p.material_index] if idx else 0
        bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(nome, me); coll.objects.link(o)
    return o

def anim_rigida(r, code, posicoes, forma="CONVEX_HULL", frames=90, atrito=0.7, ret=0.15, massa=1.0, amort=0.1, malhas=None, substeps=40, k=1.0, no_ar=False):
    """k: escala da simulação (peças miúdas simulam melhor ampliadas; o resultado volta à escala real)."""
    """posicoes: lista de (Vector loc relativa, Euler rot). Simula queda e grava GLB animado CODE_anim.glb."""
    import io, contextlib, logging
    sc = bpy.context.scene
    if sc.rigidbody_world is not None: bpy.ops.rigidbody.world_remove()
    bpy.ops.rigidbody.world_add()
    rw = sc.rigidbody_world
    old = bpy.data.collections.get("_RB")
    if old: bpy.data.collections.remove(old)
    for o in bpy.data.objects:
        if o.rigid_body is not None and o.name!="_SIM_chao":
            pass
    rw.point_cache.frame_start = 1; rw.point_cache.frame_end = frames
    rw.substeps_per_frame = substeps; rw.solver_iterations = 30
    g_antes = tuple(sc.gravity); sc.gravity = (0, 0, -9.81*k)
    sc.render.fps = 30; sc.frame_start = 1; sc.frame_end = frames
    coll = colecao("_SIM")
    rc = bpy.data.collections.new("_RB"); rw.collection = rc
    # chão
    chao = bpy.data.objects.get("_SIM_chao")
    if chao is not None and (chao.dimensions.z < 0.5 or chao.dimensions.x < 150 or abs(chao.location.z-(SIM_ORIGEM.z-0.5))>1e-4):
        bpy.data.objects.remove(chao); chao = None
    if chao is None:
        # chão grosso (1 m), topo em z=0: evita peças finas atravessarem
        bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1.0)
        # malha centrada (a caixa do Bullet é centrada na origem); objeto descido 0,5 m: topo em z=0
        for v in bm.verts: v.co.x*=200; v.co.y*=200  # 200 m: cobre a área mesmo com k=10
        me=bpy.data.meshes.new("_SIM_chao"); bm.to_mesh(me); bm.free()
        chao=bpy.data.objects.new("_SIM_chao",me); coll.objects.link(chao); chao.location=SIM_ORIGEM-Vector((0,0,0.5))
    if chao.name not in rc.objects: rc.objects.link(chao)
    bpy.context.view_layer.objects.active=chao
    chao.rigid_body.type="PASSIVE"; chao.rigid_body.collision_shape="BOX"; chao.rigid_body.use_margin=True; chao.rigid_body.collision_margin=0.0
    chao.rigid_body.friction=0.8; chao.rigid_body.restitution=0.1
    for o in [o for o in bpy.data.objects if o.name.startswith(code+"_anim") or o.name.startswith(code+"_simbase")]:
        bpy.data.objects.remove(o)
    base = None if malhas else _malha_unica(r, code+"_simbase", coll)
    if base is not None:  # centro de massa no centro da peça (o Bullet usa a origem)
        # caixa do Bullet é centrada na origem: centraliza a malha para não flutuar
        vs=[v.co for v in base.data.vertices]
        c=Vector([(min(v[i] for v in vs)+max(v[i] for v in vs))/2 for i in range(3)])
        for v in base.data.vertices: v.co-=c
    copias=[]
    for i,(loc,rot) in enumerate(posicoes):
        me = malhas[i % len(malhas)] if malhas else base.data
        o = bpy.data.objects.new(f"{code}_anim{i}", me); coll.objects.link(o); rc.objects.link(o)
        o.location = SIM_ORIGEM + loc*k; o.rotation_euler = rot; o.scale = (k, k, k)
        bpy.context.view_layer.objects.active=o
        bpy.ops.rigidbody.object_add(type="ACTIVE")
        rb=o.rigid_body; rb.collision_shape=forma; rb.friction=atrito; rb.restitution=ret; rb.mass=massa
        rb.linear_damping=amort; rb.angular_damping=amort; rb.use_margin=True; rb.collision_margin=0.001
        copias.append(o)
    if base: bpy.data.objects.remove(base)
    # simula quadro a quadro e grava quadros-chave manualmente
    bpy.ops.ptcache.free_bake_all()
    sc.frame_set(1)
    reg={o.name:[] for o in copias}
    for f in range(1, frames+1):
        sc.frame_set(f)
        for o in copias: reg[o.name].append(o.matrix_world.copy())
    for o in copias:
        rc.objects.unlink(o)
    # descarta peças que atravessaram o chão ou fugiram da área
    perdidas=[o for o in copias if reg[o.name][-1].translation.z-SIM_ORIGEM.z < -0.05*k or (reg[o.name][-1].translation-SIM_ORIGEM).length > 6*k]
    # descarta peças presas no ar (acima de 3x a mediana da altura final + 8 cm)
    zs=sorted(reg[o.name][-1].translation.z-SIM_ORIGEM.z for o in copias if o not in perdidas)
    if zs and no_ar:
        zmed=zs[len(zs)//2]
        perdidas+=[o for o in copias if o not in perdidas and reg[o.name][-1].translation.z-SIM_ORIGEM.z > 3*zmed+0.08*k]
    global ULTIMAS_PERDIDAS
    ULTIMAS_PERDIDAS=[tuple(round(x,2) for x in (reg[o.name][-1].translation-SIM_ORIGEM)/k) for o in perdidas]
    for o in perdidas:
        copias.remove(o); bpy.data.objects.remove(o)
    sc.frame_set(1)
    for o in copias:
        o.rotation_mode="QUATERNION"
        for f,mw in enumerate(reg[o.name], start=1):
            loc,rq,_ = mw.decompose()
            o.location=(loc-SIM_ORIGEM)/k; o.rotation_quaternion=rq
            o.keyframe_insert("location", frame=f); o.keyframe_insert("rotation_quaternion", frame=f)
    # remove do mundo rígido (bake_to_keyframes já retira) e monta root de exportação
    for o in copias: o.scale=(1,1,1)
    sc.gravity = g_antes
    ra = bpy.data.objects.new(code+"_anim", None); coll.objects.link(ra)
    for o in copias: o.parent=ra
    # exporta
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ra.select_set(True)
    for o in copias: o.select_set(True)
    path=os.path.join(WEB, code+"_anim.glb")
    sc.frame_set(1)
    logging.disable(logging.CRITICAL)
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_apply=False, export_yup=True,
            export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
            export_image_format="WEBP", export_image_quality=85, export_animations=True, export_frame_range=True,
            export_force_sampling=True, export_optimize_animation_size=True, export_animation_mode="SCENE")
    logging.disable(logging.NOTSET)
    # posição final (para conferência) e limpeza
    sc.frame_set(frames)
    final=[tuple(round(v,3) for v in o.matrix_world.translation) for o in copias]
    em_pe=sum(1 for o in copias if abs((reg[o.name][-1].to_3x3()@Vector((0,0,1))).normalized().z)>0.8)
    sc.frame_set(1)
    for o in copias:
        if o.animation_data and o.animation_data.action: bpy.data.actions.remove(o.animation_data.action)
        bpy.data.objects.remove(o)
    bpy.data.objects.remove(ra)
    return {"codigo":code, "kb_anim":os.path.getsize(path)//1024, "copias":len(copias), "final_z":[f[2] for f in final], "em_pe":em_pe}


def root_temp(nome, objs, coll):
    """Root temporário com cópias dos objetos dados (para peças sem hierarquia, como as do lote 0)."""
    r = root(nome+"_tmp", coll)
    for o in objs:
        c = o.copy(); coll.objects.link(c); c.parent = r; c.matrix_world = o.matrix_world.copy()
    # centraliza na base
    bpy.context.view_layer.update()
    pts=[c.matrix_world @ Vector(b) for c in r.children for b in c.bound_box]
    mn=Vector([min(p[i] for p in pts) for i in range(3)]); mx=Vector([max(p[i] for p in pts) for i in range(3)])
    for c in r.children: c.location -= Vector(((mn.x+mx.x)/2,(mn.y+mx.y)/2,mn.z))
    return r

def apaga_root(r):
    for o in list(r.children_recursive)+[r]: bpy.data.objects.remove(o)

def pos_pilha(n, raio, h0, dh, seed=1, incl=0.4):
    from mathutils import Euler
    rr=random.Random(seed)
    return [(Vector((rr.uniform(-raio,raio),rr.uniform(-raio,raio),h0+i*dh)),Euler((rr.uniform(-incl,incl),rr.uniform(-incl,incl),rr.uniform(0,6.283)))) for i in range(n)]

def pos_camadas(n, passo, por_lado, h0, dh, seed=1, deitado=False):
    """Peças em camadas de grade (por_lado x por_lado) sem sobreposição inicial."""
    from mathutils import Euler
    rr=random.Random(seed); out=[]; pc=por_lado*por_lado
    for i in range(n):
        cam, j = divmod(i, pc); gx, gy = divmod(j, por_lado)
        x=(gx-(por_lado-1)/2)*passo+rr.uniform(-0.1,0.1)*passo; y=(gy-(por_lado-1)/2)*passo+rr.uniform(-0.1,0.1)*passo
        rx = math.pi/2+rr.uniform(-0.3,0.3) if deitado else rr.uniform(-0.5,0.5)
        out.append((Vector((x,y,h0+cam*dh)),Euler((rx,rr.uniform(-0.5,0.5),rr.uniform(0,6.283)))))
    return out

def pos_feixe(n, larg, h0, dh, seed=1, deitar=None):
    from mathutils import Euler
    rr=random.Random(seed); out=[]
    for i in range(n):
        y=(i-(n-1)/2)*larg*1.6+rr.uniform(-larg*0.3,larg*0.3)
        rot=Euler((0 if deitar is None else deitar[0], 0 if deitar is None else deitar[1], rr.uniform(-0.06,0.06)))
        out.append((Vector((rr.uniform(-0.03,0.03),y*0.5,h0+i*dh)),rot))
    return out

def pos_chapas(n, h0, dh, seed=1):
    from mathutils import Euler
    rr=random.Random(seed)
    return [(Vector((rr.uniform(-0.05,0.05),rr.uniform(-0.05,0.05),h0+i*dh)),Euler((rr.uniform(-0.12,0.12),rr.uniform(-0.12,0.12),rr.uniform(-0.08,0.08)))) for i in range(n)]

def monte(nome, volume, angulo_graus, slug, coll=None, seed=1, aneis=24, setores=48, rugos=0.06):
    """Monte de material a granel com ângulo de repouso real; base em z=0, topo arredondado."""
    t = math.tan(math.radians(angulo_graus))
    r = (3*volume/(math.pi*t))**(1/3); h = r*t
    rr = random.Random(seed)
    fase = [rr.uniform(0, 6.283) for _ in range(4)]
    bm = bmesh.new(); grid = []
    for i in range(aneis+1):
        s = i/aneis  # 0 = topo, 1 = base
        linha = []
        for j in range(setores):
            a = 2*math.pi*j/setores
            ond = 1 + rugos*(math.sin(3*a+fase[0])*0.6 + math.sin(5*a+fase[1])*0.3 + math.sin(7*a+fase[2])*0.2)
            rad = r*s*ond
            z = h*(1-s)
            z = z*(1-0.18*(1-s)**6)  # arredonda o topo
            if i == aneis: z = 0.0
            z += 0.0 if i == aneis else rr.uniform(-1, 1)*rugos*0.08*h*s
            linha.append(bm.verts.new((rad*math.cos(a), rad*math.sin(a), max(z, 0.0))))
        grid.append(linha)
    top = bm.verts.new((0, 0, sum(v.co.z for v in grid[1])/len(grid[1]) + h*0.004))
    for j in range(setores):
        bm.faces.new((top, grid[1][j], grid[1][(j+1) % setores]))
    for i in range(1, aneis):
        for j in range(setores):
            jn = (j+1) % setores
            bm.faces.new((grid[i][j], grid[i+1][j], grid[i+1][jn], grid[i][jn]))
    bm.faces.new([grid[aneis][j] for j in reversed(range(setores))])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = new_obj(nome, bm, slug, coll); box_uv(o); smooth(o, 60)
    return o

def prisma(nome, pts2d, comp, slug, coll, bevel=0.003):
    """Extruda um perfil (y, z) ao longo de X, de -comp/2 a +comp/2."""
    bm=bmesh.new(); vs=[bm.verts.new((-comp/2,y,z)) for y,z in pts2d]; f=bm.faces.new(vs)
    ex=bmesh.ops.extrude_face_region(bm,geom=[f])
    for v in [e for e in ex["geom"] if isinstance(e,bmesh.types.BMVert)]: v.co.x+=comp
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    if bevel: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bevel,segments=2,affect="EDGES",profile=0.5,clamp_overlap=True)
    o=new_obj(nome,bm,slug,coll); box_uv(o); smooth(o); return o

def limpa(prefixo):
    for o in [o for o in bpy.data.objects if o.name.startswith(prefixo)]: bpy.data.objects.remove(o)


def _malha_de(objs, r, nome, coll):
    """Une os objetos dados (modificadores aplicados) numa malha, em coordenadas do root r."""
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new(); mats=[]; inv = r.matrix_world.inverted()
    for o in [o for o in objs if o.type=="MESH"]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(inv @ o.matrix_world)
        idx=[]
        for m in me.materials:
            if m not in mats: mats.append(m)
            idx.append(mats.index(m))
        for p in me.polygons: p.material_index = idx[p.material_index] if idx else 0
        bm.from_mesh(me); bpy.data.meshes.remove(me)
    me = bpy.data.meshes.new(nome); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    o = bpy.data.objects.new(nome, me); coll.objects.link(o); return o

def anim_montagem(r, code, partes, frames=90):
    """Animação por quadros-chave (tipos D e G): montagem, assentamento, moldagem.
    partes: lista de (objs, chaves); objs = filhos de r (None = todos);
    chaves = [(quadro, (dx,dy,dz), escala_z)], deslocamento relativo à posição final.
    A origem de cada parte fica no centro da base, então escala_z cresce de baixo para cima."""
    import io, contextlib, logging
    sc = bpy.context.scene; coll = colecao("_SIM")
    sc.render.fps = 30; sc.frame_start = 1; sc.frame_end = frames
    for o in [o for o in bpy.data.objects if o.name.startswith(code+"_anim")]: bpy.data.objects.remove(o)
    r0 = r.location.copy(); r.location = (0,0,0); bpy.context.view_layer.update()
    ra = bpy.data.objects.new(code+"_anim", None); coll.objects.link(ra)
    copias=[]
    for i,(objs,chaves) in enumerate(partes):
        objs = objs if objs is not None else [o for o in r.children_recursive if o.type=="MESH"]
        o = _malha_de(objs, r, f"{code}_anim{i}", coll)
        vs=[v.co for v in o.data.vertices]
        base=Vector(((min(v.x for v in vs)+max(v.x for v in vs))/2,(min(v.y for v in vs)+max(v.y for v in vs))/2,min(v.z for v in vs)))
        for v in o.data.vertices: v.co -= base
        o.parent = ra
        for f,d,ez in chaves:
            o.location = base + Vector(d); o.scale = (0.001,0.001,0.001) if ez < 0.01 else (1,1,ez)  # quase zero = parte ainda não existe
            o.keyframe_insert("location", frame=f); o.keyframe_insert("scale", frame=f)
        if o.animation_data and o.animation_data.action:
            try:
                for fc in o.animation_data.action.fcurves:
                    for kp in fc.keyframe_points: kp.interpolation="BEZIER"; kp.easing="AUTO"
            except Exception: pass
        copias.append(o)
    r.location = r0
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ra.select_set(True)
    for o in copias: o.select_set(True)
    path=os.path.join(WEB, code+"_anim.glb"); sc.frame_set(1)
    logging.disable(logging.CRITICAL)
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_apply=False, export_yup=True,
            export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
            export_image_format="WEBP", export_image_quality=85, export_animations=True, export_frame_range=True,
            export_force_sampling=True, export_optimize_animation_size=True, export_animation_mode="SCENE")
    logging.disable(logging.NOTSET)
    for o in copias:
        if o.animation_data and o.animation_data.action: bpy.data.actions.remove(o.animation_data.action)
        bpy.data.objects.remove(o)
    bpy.data.objects.remove(ra)
    return {"codigo":code, "kb_anim":os.path.getsize(path)//1024, "partes":len(copias)}


def anim_monte(r, code, slug, tam=0.03, n=45, frames=90, seed=1, queda=1.0):
    """Tipo A: o monte cresce (escala radial e vertical, como no basculamento) enquanto
    torrões ou pedras caem em queda livre (z = h - g t²/2) e pousam na superfície do monte."""
    import io, contextlib, logging
    sc = bpy.context.scene; coll = colecao("_SIM"); rnd = random.Random(seed)
    sc.render.fps = 30; sc.frame_start = 1; sc.frame_end = frames
    for o in [o for o in bpy.data.objects if o.name.startswith(code+"_anim")]: bpy.data.objects.remove(o)
    r0 = r.location.copy(); r.location = (0,0,0); bpy.context.view_layer.update()
    ra = bpy.data.objects.new(code+"_anim", None); coll.objects.link(ra)
    m = _malha_de([o for o in r.children_recursive if o.type=="MESH"], r, code+"_anim_monte", coll); m.parent = ra
    vs=[v.co for v in m.data.vertices]; H=max(v.z for v in vs); R=max(max(abs(v.x) for v in vs), max(abs(v.y) for v in vs))
    fim = int(frames*0.8)
    def esc(f):  # crescimento suave, mais rápido no início
        t=min(max((f-1)/(fim-1),0),1); s=1-(1-t)**1.6
        return 0.25+0.75*s, 0.04+0.96*s
    for f in range(1, frames+1, 3):
        sxy,sz=esc(f); m.scale=(sxy,sxy,sz); m.keyframe_insert("scale", frame=f)
    malhas=[me for me in bpy.data.meshes if me.name.startswith(code+"_torrao")]
    if not malhas: malhas=pedras(code+"_torrao", 4, tam, slug, seed=seed)
    for me in malhas: me.name=me.name.replace("_pedra","")
    copias=[m]; g=9.81; fps=30.0
    for i in range(n):
        f_ch = int(4 + (fim-6)*i/n + rnd.uniform(-2,2)); f_ch=max(4,min(fim,f_ch))
        sxy,sz=esc(f_ch); ang=rnd.uniform(0,6.283); rho=rnd.uniform(0.05,0.85)*R*sxy
        zsup=max(0.0,H*sz*(1-rho/(R*sxy)))+tam*0.3
        h0=H+queda; tq=math.sqrt(2*max(h0-zsup,0.05)/g); nq=max(2,int(tq*fps))
        o=bpy.data.objects.new(f"{code}_anim_t{i}", malhas[i%len(malhas)]); coll.objects.link(o); o.parent=ra
        o.rotation_mode="XYZ"; x0,y0=rnd.uniform(-0.05,0.05),rnd.uniform(-0.05,0.05)
        xf,yf=rho*math.cos(ang),rho*math.sin(ang); rx,ry,rz=[rnd.uniform(0,6.28) for _ in range(3)]
        o.scale=(0.001,)*3; o.location=(x0,y0,h0); o.keyframe_insert("scale",frame=max(1,f_ch-nq-1)); o.keyframe_insert("location",frame=max(1,f_ch-nq-1))
        for j in range(nq+1):
            t=j/fps; u=j/nq; f=f_ch-nq+j
            if f<1: continue
            o.location=(x0+(xf-x0)*u, y0+(yf-y0)*u, max(zsup, h0-0.5*g*t*t)); o.rotation_euler=(rx+u*3,ry+u*2,rz)
            o.scale=(1,1,1); o.keyframe_insert("location",frame=f); o.keyframe_insert("rotation_euler",frame=f); o.keyframe_insert("scale",frame=f)
        # assenta e acompanha o crescimento do monte (fica na superfície)
        for f in range(f_ch+3, frames+1, 6):
            s2,z2=esc(f); o.location=(xf*s2/sxy, yf*s2/sxy, max(0.0,H*z2*(1-rho/(R*sxy)))+tam*0.3); o.keyframe_insert("location",frame=f)
        copias.append(o)
    r.location = r0
    for o in bpy.context.view_layer.objects: o.select_set(False)
    ra.select_set(True)
    for o in copias: o.select_set(True)
    path=os.path.join(WEB, code+"_anim.glb"); sc.frame_set(1)
    logging.disable(logging.CRITICAL)
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_apply=False, export_yup=True,
            export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
            export_image_format="WEBP", export_image_quality=85, export_animations=True, export_frame_range=True,
            export_force_sampling=True, export_optimize_animation_size=True, export_animation_mode="SCENE")
    logging.disable(logging.NOTSET)
    for o in copias:
        if o.animation_data and o.animation_data.action: bpy.data.actions.remove(o.animation_data.action)
        bpy.data.objects.remove(o)
    bpy.data.objects.remove(ra)
    return {"codigo":code, "kb_anim":os.path.getsize(path)//1024, "H":round(H,3), "R":round(R,3)}
