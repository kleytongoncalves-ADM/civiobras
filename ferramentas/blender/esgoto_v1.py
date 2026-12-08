# Poços de visita de esgoto (SINAPI 98410 pré-moldado Ø 1,00 m; 97980 tijolo maciço Ø 0,80 m; 97988 tijolo maciço Ø 1,20 m).
# Base em anéis pré-moldados ou anel de tijolo maciço (parede de um tijolo, juntas em cunha), laje de redução excêntrica,
# chaminé Ø 60 cm, tampão de ferro fundido com a inscrição ESGOTO, degraus de aço, calha no fundo e tubos de PVC DN 150.
# Funções de malha, anel, laje e tampão copiadas de drenagem_v3.py (biblioteca de drenagem).
import os
COLNAME = "07_DRENAGEM"
exec(open(os.path.join(os.path.expanduser("~"), "Documents", "CiviObras 3D", "scripts", "comum.py"), encoding="utf-8").read())
NOVOS = ("HID-DRN-030", "HID-DRN-031", "HID-DRN-032")
for o in [o for o in O if o.name.startswith(NOVOS)]: O.remove(o)
mat("concreto"); mat("ceramica-vermelha"); mat("argamassa")
for im in bpy.data.images:
    if im.filepath and "MAT_" in im.filepath and im.size[0] > 512: im.scale(512, 512)
FF = metal("Ferro fundido", (0.13, 0.13, 0.14), 0.62)
PVCO = liso("PVC ocre de esgoto", (0.72, 0.42, 0.16), 0.45)
Y = 9.0; X[0] = 0.0

def malha(nome, bm, slug, ang=35):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = new_obj(nome, bm, None, C); pm(o, slug); box_uv(o); smooth(o, ang); return o

def manilha(nome, ri, ro, L, m, seg=48):
    ch = min(0.006, (ro - ri) * 0.2)
    return gira_x(torneado(nome, [(ri, ch), (ri + ch, 0), (ro - ch, 0), (ro, ch), (ro, L - ch), (ro - ch, L), (ri + ch, L), (ri, L - ch), (ri, ch)], m, seg, C))

def tampao(code, z, cx=0.0, cy=0.0, INSCRICAO="ESGOTO"):
    """Tampão de ferro fundido Ø 600 mm classe B125 com requadro (insumo SINAPI 6243): aro com aba, tampa com anéis e
    nervuras radiais em relevo, dois furos de içamento e a inscrição da rede."""
    p = [torneado(code + "_aro", [(0.305, z), (0.42, z), (0.42, z + 0.012), (0.345, z + 0.012), (0.345, z + 0.075), (0.325, z + 0.075), (0.325, z + 0.045), (0.305, z + 0.045), (0.305, z)], FF, seg=64),
         torneado(code + "_tampa", [(0, z + 0.045), (0.303, z + 0.045), (0.303, z + 0.073), (0.29, z + 0.073), (0.29, z + 0.076), (0.27, z + 0.076), (0.27, z + 0.073), (0.19, z + 0.073),
                                    (0.19, z + 0.076), (0.175, z + 0.076), (0.175, z + 0.073), (0, z + 0.073)], FF, seg=64, ang_suave=50)]
    bm = bmesh.new()
    for k in range(16):
        geo = bmesh.ops.create_cube(bm, size=1.0); a = 2 * math.pi * k / 16
        M = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.23, 0, z + 0.0745)) @ Matrix.Diagonal((0.07, 0.012, 0.003, 1))
        bmesh.ops.transform(bm, matrix=M, verts=geo["verts"])
    for k in range(8):
        geo = bmesh.ops.create_cube(bm, size=1.0); a = 2 * math.pi * (k + 0.5) / 8
        if abs(math.sin(a)) < 0.5: bmesh.ops.delete(bm, geom=geo["verts"], context="VERTS"); continue
        M = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.115, 0, z + 0.0745)) @ Matrix.Diagonal((0.10, 0.012, 0.003, 1))
        bmesh.ops.transform(bm, matrix=M, verts=geo["verts"])
    p.append(malha(code + "_nervuras", bm, FF, 30))
    for s in (-1, 1): p.append(pm(cyl(f"{code}_furo{s}", 0.011, 0.002, "concreto", seg=12, bevel=0, loc=(s * 0.25, 0, z + 0.0725), coll=C), liso("Furo escuro", (0.01, 0.01, 0.01), 0.9)))
    p.append(texto(code + "_inscricao", INSCRICAO, 0.034, metal("Ferro fundido gasto", (0.24, 0.24, 0.25), 0.45), (0, 0, z + 0.0735), larg_max=0.3))
    for o in p: o.location.x += cx; o.location.y += cy
    return p

def anel_mf(nome, ri, ro, h, z, seg=64):
    """Anel pré-moldado com encaixe macho e fêmea (meia espessura) e cantos chanfrados."""
    m = (ri + ro) / 2; d = 0.025; c = 0.005; H = h
    per = [(ri, z + d + c), (ri + c, z + d), (m, z + d), (m, z), (ro - c, z), (ro, z + c), (ro, z + H - c), (ro - c, z + H), (m + 0.004, z + H),
           (m + 0.004, z + H + d), (ri + c, z + H + d), (ri, z + H + d - c), (ri, z + d + c)]
    return torneado(nome, per, "concreto", seg, C)

def laje_excentrica(nome, ro, rf, dx, z, h, seg=64):
    """Laje de redução: disco com a abertura de Ø 60 cm deslocada para junto da parede (acesso pelos degraus)."""
    bm = bmesh.new(); n = seg
    def anel(r, cx, zz): return [bm.verts.new((cx + r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n), zz)) for k in range(n)]
    to, ti, bo, bi = anel(ro, 0, z + h), anel(rf, dx, z + h), anel(ro, 0, z), anel(rf, dx, z)
    for k in range(n):
        k2 = (k + 1) % n
        bm.faces.new((to[k], to[k2], ti[k2], ti[k])); bm.faces.new((bo[k], bi[k], bi[k2], bo[k2]))
        bm.faces.new((to[k], bo[k], bo[k2], to[k2])); bm.faces.new((ti[k], ti[k2], bi[k2], bi[k]))
    return malha(nome, bm, "concreto", 40)


def anel_tijolo(code, ri, esp, h, z0, seed=5):
    """Parede circular de tijolo maciço 19 x 9 x 5,7 cm assentado em espelho radial (um tijolo), juntas de 1 cm em cunha."""
    rnd = R.Random(seed); bm = bmesh.new(); ht, jt = 0.057, 0.01; n_f = max(1, round(h / (ht + jt))); hf = h / n_f - jt
    rm = ri + esp / 2; n = max(8, int(2 * math.pi * rm / (0.09 + 0.01)))
    for k in range(n_f):
        z = z0 + k * (hf + jt); off = (k % 2) * 0.5
        for i in range(n):
            a0 = 2 * math.pi * (i + off) / n; da = 2 * math.pi / n
            a1 = a0 + da * 0.5 - 0.005 / rm; a2 = a0 + da * 0.5 + 0.005 / rm  # meio do tijolo
            aa, ab = a0 + 0.005 / ri, a0 + da - 0.005 / ri  # junta de 1 cm na face interna
            ea, eb = a0 + 0.005 / (ri + esp), a0 + da - 0.005 / (ri + esp)
            j = rnd.uniform(-0.002, 0.002)
            pts = [(ri + j, aa), (ri + j, ab), (ri + esp + j, eb), (ri + esp + j, ea)]
            vb = [bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, a in pts]
            vt = [bm.verts.new((r * math.cos(a), r * math.sin(a), z + hf)) for r, a in pts]
            bm.faces.new(vb[::-1]); bm.faces.new(vt)
            for q in range(4): bm.faces.new((vb[q], vb[(q + 1) % 4], vt[(q + 1) % 4], vt[q]))
    t = malha(code + "_alvenaria", bm, "ceramica-vermelha", 30)
    # argamassa de assentamento (cilindro oco 5 mm por dentro das faces) e reboco impermeável por dentro
    arg = torneado(code + "_argamassa", [(ri + 0.006, z0), (ri + esp - 0.006, z0), (ri + esp - 0.006, z0 + h), (ri + 0.006, z0 + h), (ri + 0.006, z0)], "argamassa", 64, C)
    reb = torneado(code + "_reboco", [(ri - 0.02, z0), (ri - 0.002, z0), (ri - 0.002, z0 + h), (ri - 0.02, z0 + h), (ri - 0.02, z0)], "argamassa", 64, C)
    return [t, arg, reb]

def pv_esgoto(code, D, prof, nm, sinapi, tijolo):
    ri = D / 2; e = 0.19 if tijolo else (0.08 if D <= 1.0 else 0.10); ro = ri + e
    p = [cyl(code + "_lastro", ro + 0.15, 0.05, "concreto", seg=64, bevel=0.004, coll=C), cyl(code + "_fundo", ro + 0.10, 0.15, "concreto", seg=64, bevel=0.006, loc=(0, 0, 0.05), coll=C)]
    z0 = 0.20
    if tijolo: p += anel_tijolo(code, ri, e, prof, z0)
    else:
        n = max(1, round(prof / 0.45)); ha = prof / n
        for k in range(n): p.append(anel_mf(f"{code}_anel{k}", ri, ro, ha - 0.004, z0 + k * ha))
    # calha de fundo (meia-cana) ligando entrada e saída
    p.append(box(code + "_calha", 0.22, 2 * ri - 0.02, 0.10, "argamassa", bevel=0.03, loc=(0, 0, z0), coll=C))
    p.append(box(code + "_banqueta", 2 * ri - 0.3, 2 * ri - 0.3, 0.08, "argamassa", bevel=0.01, loc=(0, 0, z0), coll=C))
    zl = z0 + prof; dx = ri - 0.30 - 0.04
    p.append(laje_excentrica(code + "_laje", ro, 0.30, dx, zl, 0.12))
    if tijolo:
        ch = anel_tijolo(code + "_chamine", 0.30, 0.19, 0.30, zl + 0.12, seed=9)
        for o in ch: o.location.x = dx
        p += ch
    else:
        c = torneado(code + "_chamine", [(0.30, zl + 0.12), (0.38, zl + 0.12), (0.38, zl + 0.42), (0.30, zl + 0.42), (0.30, zl + 0.12)], "concreto", 64, C); c.location.x = dx; p.append(c)
    p += tampao(code, zl + 0.12 + 0.30, cx=dx)
    zd = z0 + 0.35; k = 0
    while zd < zl - 0.1:
        xw = ri; pts = [(xw + 0.04, -0.15, zd), (xw - 0.13, -0.15, zd), (xw - 0.15, -0.13, zd), (xw - 0.15, 0.13, zd), (xw - 0.13, 0.15, zd), (xw + 0.04, 0.15, zd)]
        p.append(tube_path(f"{code}_degrau{k}", pts, 0.008, "aco-ca50", seg=8, coll=C)); zd += 0.30; k += 1
    # tubos de PVC DN 150 (ocre) chegando e saindo pela calha
    for s in (-1, 1):
        L = 0.5 + e; t = manilha(f"{code}_tubo{s}", 0.074, 0.08, L, PVCO); t.data.transform(Matrix.Rotation(math.pi / 2, 4, "Z"))
        t.location = (0, (ri - 0.02) if s > 0 else -(ri - 0.02) - L, z0 + 0.02 + 0.08); p.append(t)
    return fecha(code, p, {"nome": nm, "classe": "equipamento", "unidade": "un", "animacao": "G", "sinapi": sinapi, "diametro_interno_m": D, "profundidade_m": prof}, 2 * ro + 1.4)

pv_esgoto("HID-DRN-030", 1.0, 1.35, "Poço de visita de esgoto em anéis de concreto pré-moldado Ø 1,00 m, profundidade 1,35 m, com chaminé e tampão", "98410", False)
pv_esgoto("HID-DRN-031", 0.8, 1.40, "Poço de visita de esgoto em tijolo maciço Ø 0,80 m, profundidade 1,40 m, com chaminé e tampão", "97980", True)
pv_esgoto("HID-DRN-032", 1.2, 1.40, "Poço de visita de esgoto em tijolo maciço Ø 1,20 m, profundidade 1,40 m, com chaminé e tampão", "97988", True)
result = {"exportados": [(f["codigo"], f["triangulos"], f["kb_lod0"], f["dimensoes_m"]) for f in out]}
print(result)
