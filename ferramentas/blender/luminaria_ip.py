# -*- coding: utf-8 -*-
# CiviObras 3D - ELE-IPU-004 Luminária LED para iluminação pública 150 W
# Roda dentro do Blender (4.x / 5.x):
#   exec(open(r"<pasta>/luminaria_ip.py", encoding="utf-8").read())
# Orientação: comprimento em +X (bocal do braço em x mínimo, frente em x máximo),
# LEDs voltados para -Z, origem no centro do bocal (z = 0 no eixo do bocal).
# Saída: ~/Documents/CiviObras 3D/saida/ELE-IPU-004.glb
import bpy, bmesh, math, os, json
from mathutils import Matrix, Vector

CODE = "ELE-IPU-004"
NOME = "Luminária LED para iluminação pública 150 W"
SAIDA = os.path.join(os.path.expanduser("~"), "Documents", "CiviObras 3D", "saida")
os.makedirs(SAIDA, exist_ok=True)

# ---------------------------------------------------------------- cena
for o in [o for o in bpy.data.objects if o.name.startswith(CODE + "_")]:
    bpy.data.objects.remove(o, do_unlink=True)
for me_ in [m for m in bpy.data.meshes if m.name.startswith(CODE + "_") and m.users == 0]:
    bpy.data.meshes.remove(me_)
COL = bpy.data.collections.get("08_ELE_IPU") or bpy.data.collections.new("08_ELE_IPU")
if COL.name not in bpy.context.scene.collection.children:
    bpy.context.scene.collection.children.link(COL)

# ---------------------------------------------------------------- materiais
def mat(nome, cor, rough=0.5, metal=0.0, trans=0.0, alpha=1.0, emis=None):
    m = bpy.data.materials.get(nome) or bpy.data.materials.new(nome)
    m.use_nodes = True
    b = [n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"][0]
    b.inputs["Base Color"].default_value = (*cor, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    for k in ("Transmission Weight", "Transmission"):
        if k in b.inputs:
            b.inputs[k].default_value = trans
            break
    b.inputs["Alpha"].default_value = alpha
    if alpha < 1.0:
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            m.blend_method = "BLEND"
    if emis:
        b.inputs["Emission Color"].default_value = (*emis, 1)
        b.inputs["Emission Strength"].default_value = 0.0
    return m

M_ALU = mat("IPU_aluminio_RAL7035", (0.60, 0.63, 0.60), 0.45, 0.0)
M_ALU_ESC = mat("IPU_aluminio_interno", (0.36, 0.38, 0.37), 0.5, 0.0)
M_PRETO = mat("IPU_plastico_preto", (0.02, 0.02, 0.022), 0.55, 0.0)
M_RELE = mat("IPU_rele_cupula", (0.72, 0.74, 0.72), 0.35, 0.0)
M_ACO = mat("IPU_aco_zincado", (0.62, 0.63, 0.64), 0.35, 1.0)
M_VIDRO = mat("IPU_vidro_policarbonato", (0.95, 0.97, 0.98), 0.03, 0.0, trans=1.0, alpha=0.18)
M_LENTE = mat("IPU_lente_PC", (0.92, 0.95, 0.97), 0.08, 0.0, trans=1.0, alpha=0.55)
M_PLACA = mat("IPU_placa_LED", (0.85, 0.86, 0.86), 0.4, 0.0)
M_LED = mat("IPU_LED_fosforo", (0.95, 0.80, 0.25), 0.3, 0.0)
M_FURO = mat("IPU_furo_bocal", (0.01, 0.01, 0.01), 0.8, 0.0)

# ---------------------------------------------------------------- utilidades
def obj_from_bm(nome, bm, m, smooth_ang=None, bevel=None):
    me = bpy.data.meshes.new(CODE + "_" + nome)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(CODE + "_" + nome, me)
    COL.objects.link(o)
    o.data.materials.append(m)
    if smooth_ang is not None:
        for p in me.polygons:
            p.use_smooth = True
        try:
            me.set_sharp_from_angle(angle=math.radians(smooth_ang))
        except Exception:
            pass
    if bevel:
        md = o.modifiers.new("bevel", "BEVEL")
        md.width = bevel; md.segments = 1; md.limit_method = "ANGLE"
    return o

def caixa(nome, x0, x1, y0, y1, z0, z1, m, bevel=0.0008):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(x1 - x0, y1 - y0, z1 - z0), verts=bm.verts)
    bmesh.ops.translate(bm, vec=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=bm.verts)
    return obj_from_bm(nome, bm, m, bevel=bevel)

def cilindro(nome, r, h, m, loc, eixo="Z", seg=32, r2=None, bevel=None, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                          radius1=r, radius2=r if r2 is None else r2, depth=h)
    R = Matrix.Identity(4)
    if eixo == "X":
        R = Matrix.Rotation(math.radians(90), 4, "Y")
    elif eixo == "Y":
        R = Matrix.Rotation(math.radians(90), 4, "X")
    bmesh.ops.transform(bm, matrix=Matrix.Translation(loc) @ R, verts=bm.verts)
    return obj_from_bm(nome, bm, m, smooth_ang=35 if smooth else None, bevel=bevel)

def junta(nome, objs):
    """Junta várias malhas num objeto só (mantendo modificadores aplicados)."""
    dg = bpy.context.evaluated_depsgraph_get()
    bm = bmesh.new()
    mats = []
    for o in objs:
        e = o.evaluated_get(dg)
        me = bpy.data.meshes.new_from_object(e)
        me.transform(o.matrix_world)
        idx = []
        for mm in me.materials:
            if mm not in mats:
                mats.append(mm)
            idx.append(mats.index(mm))
        for p in me.polygons:
            p.material_index = idx[p.material_index] if idx else 0
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        bpy.data.objects.remove(o, do_unlink=True)
    me = bpy.data.meshes.new(CODE + "_" + nome)
    bm.to_mesh(me); bm.free()
    for mm in mats:
        me.materials.append(mm)
    o = bpy.data.objects.new(CODE + "_" + nome, me)
    COL.objects.link(o)
    return o

# ---------------------------------------------------------------- perfil do corpo
X0, X1 = 0.0, 0.69          # corpo; o bocal vai de -0.06 a 0 -> comprimento total 0.75
ZB = -0.045                 # fundo plano
E_TOP, E_BOT = 3.0, 7.0     # superelipse (topo arredondado, fundo quase plano)

def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)

def nariz(x):  # arredondamento da frente (vista de cima e de lado)
    if x <= 0.615:
        return 1.0
    t = min(1.0, (x - 0.615) / (X1 - 0.615))
    return max(0.0, math.sqrt(1 - t * t))

def hw(x):   # meia-largura
    base = 0.068 + 0.072 * smooth(0.0, 0.42, x)
    return base * (0.42 + 0.58 * nariz(x))

def zt(x):   # topo no eixo central
    top = 0.055 - 0.022 * smooth(0.27, 0.40, x)
    return ZB + (top - ZB) * (0.55 + 0.45 * nariz(x))

def zb(x):
    return ZB + 0.010 * (1 - nariz(x))

def ponto(x, t, k=1.0, dz=0.0):
    c, s = math.cos(t), math.sin(t)
    e = E_TOP if s >= 0 else E_BOT
    y = k * hw(x) * math.copysign(abs(c) ** (2 / e), c)
    zc = (zt(x) + zb(x)) / 2
    hh = (zt(x) - zb(x)) / 2
    return Vector((x, y, zc + hh * math.copysign(abs(s) ** (2 / e), s) + dz))

def superficie(x, y):  # altura do topo do corpo no ponto (x, y)
    w = hw(x)
    u = min(0.999, abs(y) / w)
    zc = (zt(x) + zb(x)) / 2
    hh = (zt(x) - zb(x)) / 2
    return zc + hh * (1 - u ** E_TOP) ** (1 / E_TOP)

def loft(nome, xs, ring, m, n=44, smooth_ang=40):
    bm = bmesh.new()
    rings = []
    for x in xs:
        rings.append([bm.verts.new(ring(x, 2 * math.pi * i / n)) for i in range(n)])
    for a, b in zip(rings[:-1], rings[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(nome, bm, m, smooth_ang=smooth_ang)

xs = [X0 + (0.60 - X0) * i / 19 for i in range(20)]
xs += [0.60 + (X1 - 0.60) * math.sin(math.pi / 2 * i / 6) for i in range(1, 7)]
xs[-1] = X1 - 0.0005
corpo = loft("corpo", xs, lambda x, t: ponto(x, t), M_ALU)

# cavidade óptica no fundo (boolean)
cav = caixa("tmp_cav", 0.335, 0.645, -0.102, 0.102, -0.09, -0.024, M_ALU_ESC, bevel=0)
md = corpo.modifiers.new("cavidade", "BOOLEAN")
md.operation = "DIFFERENCE"; md.object = cav
try:
    md.solver = "EXACT"
except Exception:
    pass
corpo.data.materials.append(M_ALU_ESC)
cav.data.materials[0] = M_ALU_ESC
if hasattr(md, "material_mode"):
    md.material_mode = "TRANSFER"
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(corpo.evaluated_get(dg))
corpo.modifiers.clear()
old = corpo.data
corpo.data = me
me.name = CODE + "_corpo"
bpy.data.meshes.remove(old)
bpy.data.objects.remove(cav, do_unlink=True)
for p in corpo.data.polygons:
    p.use_smooth = True
try:
    corpo.data.set_sharp_from_angle(angle=math.radians(40))
except Exception:
    pass

# ---------------------------------------------------------------- tampa do driver (articulada)
TX0, TX1 = 0.07, 0.29
xs_t = [TX0 + (TX1 - TX0) * i / 9 for i in range(10)]
def ring_tampa(x, t):
    p = ponto(x, t, k=0.84)
    s = math.sin(t)
    if s >= 0:
        p.z = superficie(x, p.y) + 0.004
    else:
        p.z = superficie(x, p.y) - 0.012
    return p
tampa = loft("tampa_driver", xs_t, ring_tampa, M_ALU, n=36, smooth_ang=50)

# dobradiça na frente da tampa
zh = superficie(TX1, 0) + 0.002
dob = [cilindro("dob_%d" % i, 0.0055, 0.034, M_ACO, Vector((TX1 + 0.002, y, zh)), eixo="Y", seg=14)
       for i, y in enumerate((-0.040, 0.040))]
dob.append(cilindro("dob_pino", 0.0025, 0.118, M_ACO, Vector((TX1 + 0.002, 0, zh)), eixo="Y", seg=8))
dobradica = junta("dobradica", dob)

# fecho (trava) na traseira da tampa
zf = superficie(TX0, 0)
fecho = junta("fecho", [
    caixa("f1", TX0 - 0.018, TX0 + 0.006, -0.016, 0.016, zf - 0.004, zf + 0.009, M_PRETO, bevel=0.002),
    caixa("f2", TX0 - 0.022, TX0 - 0.014, -0.012, 0.012, zf - 0.016, zf + 0.007, M_PRETO, bevel=0.0015),
])

# ---------------------------------------------------------------- aletas de dissipação
def aleta(nome, y, x0=0.36, x1=0.63, esp=0.0040, h=0.019, ns=9):
    bm = bmesh.new()
    sec = []
    for i in range(ns):
        x = x0 + (x1 - x0) * i / (ns - 1)
        f = min(1.0, (x - x0) / 0.035, (x1 - x) / 0.035) * 0.8 + 0.2
        zs = superficie(x, y)
        z0, z1 = zs - 0.004, zs + h * f
        sec.append([bm.verts.new((x, y - esp / 2, z0)), bm.verts.new((x, y + esp / 2, z0)),
                    bm.verts.new((x, y + esp / 2, z1)), bm.verts.new((x, y - esp / 2, z1))])
    for a, b in zip(sec[:-1], sec[1:]):
        for i in range(4):
            bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
    bm.faces.new(list(reversed(sec[0])))
    bm.faces.new(sec[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bm(nome, bm, M_ALU)
N_AL = 10
aletas = junta("aletas", [aleta("al_%d" % i, -0.108 + 0.216 * i / (N_AL - 1)) for i in range(N_AL)])
for p in aletas.data.polygons:
    p.use_smooth = False

# ---------------------------------------------------------------- bocal do braço (48-60 mm)
partes = [
    cilindro("bocal", 0.038, 0.085, M_ALU, Vector((-0.0175, 0, 0)), eixo="X", seg=40),
    cilindro("bocal_aba", 0.042, 0.010, M_ALU, Vector((-0.056, 0, 0)), eixo="X", seg=40, bevel=0.0015),
]
for i, x in enumerate((-0.042, -0.018)):
    partes.append(cilindro("ressalto_%d" % i, 0.0115, 0.014, M_ALU, Vector((x, 0, 0.034)), seg=20))
bocal = junta("bocal", partes)
for p in bocal.data.polygons:
    p.use_smooth = True
try:
    bocal.data.set_sharp_from_angle(angle=math.radians(35))
except Exception:
    pass
furo = cilindro("furo_braco", 0.0305, 0.004, M_FURO, Vector((-0.0595, 0, 0)), eixo="X", seg=24)
paraf = []
for i, x in enumerate((-0.042, -0.018)):
    paraf.append(cilindro("arruela_%d" % i, 0.0105, 0.0015, M_ACO, Vector((x, 0, 0.0418)), seg=20))
    paraf.append(cilindro("cabeca_%d" % i, 0.0075, 0.0065, M_ACO, Vector((x, 0, 0.0457)), seg=6,
                          bevel=0.0007, smooth=False))
parafusos = junta("parafusos_aperto", paraf)

# ---------------------------------------------------------------- conjunto óptico (face de baixo)
ox0, ox1, oy = 0.335, 0.645, 0.102
mold = [
    caixa("m1", ox0 - 0.012, ox1 + 0.012, oy, oy + 0.012, ZB - 0.004, ZB + 0.002, M_PRETO),
    caixa("m2", ox0 - 0.012, ox1 + 0.012, -oy - 0.012, -oy, ZB - 0.004, ZB + 0.002, M_PRETO),
    caixa("m3", ox0 - 0.012, ox0, -oy, oy, ZB - 0.004, ZB + 0.002, M_PRETO),
    caixa("m4", ox1, ox1 + 0.012, -oy, oy, ZB - 0.004, ZB + 0.002, M_PRETO),
]
moldura = junta("moldura_vidro", mold)
vidro = caixa("vidro", ox0, ox1, -oy, oy, ZB - 0.0025, ZB - 0.0005, M_VIDRO, bevel=0)
placa = caixa("placa_LED", ox0 + 0.004, ox1 - 0.004, -oy + 0.004, oy - 0.004, -0.0262, -0.0240, M_PLACA, bevel=0)

# lentes 6 x 8
NX, NY = 8, 6
px = (ox1 - ox0 - 0.020) / NX
py = (2 * oy - 0.016) / NY
bm_l = bmesh.new()
bm_e = bmesh.new()
for i in range(NX):
    for j in range(NY):
        cx = ox0 + 0.010 + px * (i + 0.5)
        cy = -oy + 0.008 + py * (j + 0.5)
        r = 0.0125
        seg, rings = 8, 2
        top = []
        base = [bm_l.verts.new((cx + r * math.cos(2 * math.pi * k / seg),
                                cy + r * math.sin(2 * math.pi * k / seg), -0.0262)) for k in range(seg)]
        prev = base
        for q in range(1, rings + 1):
            a = math.pi / 2 * q / (rings + 1)
            rr, dz = r * math.cos(a), 0.0105 * math.sin(a)
            cur = [bm_l.verts.new((cx + rr * math.cos(2 * math.pi * k / seg),
                                   cy + rr * math.sin(2 * math.pi * k / seg), -0.0262 - dz)) for k in range(seg)]
            for k in range(seg):
                bm_l.faces.new((prev[k], cur[k], cur[(k + 1) % seg], prev[(k + 1) % seg]))
            prev = cur
        tip = bm_l.verts.new((cx, cy, -0.0262 - 0.0105))
        for k in range(seg):
            bm_l.faces.new((prev[k], tip, prev[(k + 1) % seg]))
        # emissor LED (quadradinho amarelo sob a lente)
        s = 0.0025
        v = [bm_e.verts.new((cx + dx, cy + dy, -0.0264)) for dx, dy in ((-s, -s), (s, -s), (s, s), (-s, s))]
        bm_e.faces.new(v)
bmesh.ops.recalc_face_normals(bm_l, faces=bm_l.faces)
lentes = obj_from_bm("lentes", bm_l, M_LENTE, smooth_ang=80)
for f in bm_e.faces:
    f.normal_update()
bmesh.ops.reverse_faces(bm_e, faces=[f for f in bm_e.faces if f.normal.z > 0])
leds = obj_from_bm("emissores_LED", bm_e, M_LED)

# ---------------------------------------------------------------- tomada NEMA 7 pinos + relé fotoelétrico
RX = 0.175
z0 = superficie(RX, 0) + 0.004
rele = [
    cilindro("nema_base", 0.047, 0.008, M_PRETO, Vector((RX, 0, z0 + 0.001)), seg=32),
    cilindro("rele_base", 0.0425, 0.016, M_PRETO, Vector((RX, 0, z0 + 0.013)), seg=32),
]
nema = junta("tomada_NEMA", rele[:1])
rele_base = junta("rele_base", rele[1:])
# cúpula: cilindro com topo arredondado (perfil girado)
bm = bmesh.new()
seg = 36
prof = [(0.0425, 0.0), (0.0425, 0.030), (0.0415, 0.036), (0.0390, 0.040), (0.0340, 0.043),
        (0.0230, 0.0448), (0.0, 0.0452)]
zc0 = z0 + 0.021
ringsv = []
for r, h in prof:
    if r == 0.0:
        ringsv.append([bm.verts.new((RX, 0, zc0 + h))])
    else:
        ringsv.append([bm.verts.new((RX + r * math.cos(2 * math.pi * k / seg),
                                     r * math.sin(2 * math.pi * k / seg), zc0 + h)) for k in range(seg)])
bm.faces.new(list(reversed(ringsv[0])))
for a, b in zip(ringsv[:-1], ringsv[1:]):
    if len(b) == 1:
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[0]))
    else:
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
cupula = obj_from_bm("rele_cupula", bm, M_RELE, smooth_ang=50)
janela = caixa("rele_janela", RX - 0.008, RX + 0.008, 0.0395, 0.0432, zc0 + 0.012, zc0 + 0.026, M_PRETO, bevel=0.001)

# ---------------------------------------------------------------- pronto: exportar
objs = [o for o in COL.objects if o.name.startswith(CODE + "_")]
for o in objs:
    o.location = o.location  # origem no centro do bocal (0,0,0) - geometria já posicionada
bpy.ops.object.select_all(action="DESELECT")
for o in objs:
    o.hide_set(False)
    o.select_set(True)
bpy.context.view_layer.objects.active = objs[0]
glb = os.path.join(SAIDA, CODE + ".glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True,
                          export_apply=True, export_yup=True)

dg = bpy.context.evaluated_depsgraph_get()
tris = 0
mn = Vector((1e9, 1e9, 1e9)); mx = -mn
for o in objs:
    e = o.evaluated_get(dg)
    me = e.to_mesh()
    me.calc_loop_triangles()
    tris += len(me.loop_triangles)
    for v in me.vertices:
        w = o.matrix_world @ v.co
        mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
    e.to_mesh_clear()
dim = [round(c, 4) for c in (mx - mn)]
ficha = {"codigo": CODE, "nome": NOME, "classe": "peca_media", "unidade": "un",
         "triangulos": tris, "kb_lod0": round(os.path.getsize(glb) / 1024),
         "dimensoes_m": dim, "bbox_min": [round(c, 4) for c in mn], "bbox_max": [round(c, 4) for c in mx]}
with open(os.path.join(SAIDA, CODE + ".json"), "w", encoding="utf-8") as f:
    json.dump(ficha, f, ensure_ascii=False, indent=1)
result = {"exportados": [ficha], "objetos": len(objs)}
