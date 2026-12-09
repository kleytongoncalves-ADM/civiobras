# Móveis de referência do modo construção (só dão escala; não entram no orçamento).
# Medidas comerciais mais comuns no Brasil, as mesmas de src/app/(sistema)/estudos/[id]/moveis3d.ts.
# Convenção: origem no centro da base, frente voltada para -Y do Blender (+z no three.js), largura em X.
# Peças que encostam ficam recuadas ou avançadas pelo menos 2 mm (sem faces no mesmo plano).
import os
COLNAME = "12_MOB"
exec(open(os.path.join(os.path.expanduser("~"), "Documents", "CiviObras 3D", "scripts", "comum.py"), encoding="utf-8").read())
for o in [o for o in O if o.name.startswith("MOB-REF-")]: O.remove(o)
Y = 30.0; X[0] = 0.0
mat("concreto")
V = Vector

def _bsdf(m): return [nd for nd in m.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"][0]
TEC = liso("Tecido cinza-azulado", (0.23, 0.27, 0.31), 0.97); ALM = liso("Tecido das almofadas", (0.33, 0.37, 0.40), 0.97)
LEN = liso("Lençol branco", (0.90, 0.89, 0.86), 0.92); EDR = liso("Edredom azul", (0.16, 0.25, 0.33), 0.95)
MAD = mat("madeira-de-lei"); MADE = liso("Madeira escura envernizada", (0.16, 0.10, 0.06), 0.45)
MDF = liso("MDF branco", (0.88, 0.87, 0.84), 0.42); MDFC = liso("MDF cinza", (0.42, 0.42, 0.41), 0.5); MDFF = liso("MDF freijó", (0.52, 0.36, 0.22), 0.5)
INX = metal("Aço inox escovado", (0.74, 0.74, 0.76), 0.32); CRO = metal("Cromado", (0.92, 0.92, 0.94), 0.07)
PRE = liso("Plástico preto", (0.035, 0.035, 0.04), 0.4); PREF = liso("Preto fosco", (0.06, 0.06, 0.065), 0.85)
GRA = mat("granito-escuro"); LOU = liso("Louça branca", (0.95, 0.95, 0.94), 0.06)
TELA = liso("Tela desligada", (0.012, 0.013, 0.016), 0.12); BOR = liso("Borracha", (0.02, 0.02, 0.02), 0.9)
PINT = metal("Pintura vermelha metálica", (0.42, 0.03, 0.04), 0.22); FAROL = liso("Lente do farol", (0.93, 0.93, 0.9), 0.05)
LANT = liso("Lente da lanterna", (0.55, 0.02, 0.02), 0.2); FUR = liso("Vão escuro", (0.02, 0.02, 0.02), 0.9)
VID = liso("Vidro temperado incolor", (0.82, 0.9, 0.9), 0.03); _bsdf(VID).inputs["Alpha"].default_value = 0.28
VIDF = liso("Vidro fumê", (0.06, 0.07, 0.08), 0.04); _bsdf(VIDF).inputs["Alpha"].default_value = 0.8
for im in list(bpy.data.images):
    if im.size[0] > 512: im.scale(512, 512)
for m_ in (VID, VIDF):
    try: m_.surface_render_method = "BLENDED"
    except Exception: pass

def T(pre, nome, x0, x1, y0, y1, z0, z1, m, bevel=0.002, seg=1):
    """Caixa pelos limites (x0..x1, y0..y1, z0..z1)."""
    o = box(f"{pre}_{nome}", x1 - x0, y1 - y0, z1 - z0, "concreto", bevel=min(bevel, 0.45 * min(x1 - x0, y1 - y0, z1 - z0)), loc=((x0 + x1) / 2, (y0 + y1) / 2, z0), coll=C, seg=seg)
    return pm(o, m)
def S(pre, nome, x0, x1, y0, y1, z0, z1, m, raio=0.03, seg=3):
    """Estofado: caixa de cantos bem arredondados."""
    return T(pre, nome, x0, x1, y0, y1, z0, z1, m, bevel=raio, seg=seg)
def cil(nome, r, h, m, loc, axis="Z", seg=24, bevel=0.001, r2=None):
    return pm(cyl(nome, r, h, "concreto", seg=seg, bevel=bevel, loc=tuple(loc), axis=axis, coll=C, r2=r2), m)
def furo(o, x0, x1, y0, y1, z0, z1):
    """Abre um vão retangular (booleana aplicada na exportação)."""
    c = box(o.name + "_corte", x1 - x0, y1 - y0, z1 - z0, None, bevel=0, loc=((x0 + x1) / 2, (y0 + y1) / 2, z0), coll=C)
    c.hide_render = True; c.hide_viewport = True
    md = o.modifiers.new("vao", "BOOLEAN"); md.object = c; md.operation = "DIFFERENCE"; md.solver = "EXACT"
    bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); old = o.data; o.data = me; bpy.data.meshes.remove(old)
    O.remove(c); box_uv(o); smooth(o); return o
def loft(nome, aneis, m, tampas=(True, True), ang=50):
    bm = bmesh.new(); R_ = [[bm.verts.new(q) for q in a] for a in aneis]; n = len(R_[0])
    for a, b in zip(R_[:-1], R_[1:]):
        for k in range(n): bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    if tampas[0]: bm.faces.new(R_[0])
    if tampas[1]: bm.faces.new(R_[-1])
    return _obj(nome, bm, m, C, ang)
def gira(o, M): bpy.context.view_layer.update(); o.matrix_world = M @ o.matrix_world; return o
def ficha(nm, **k): d = {"nome": nm, "classe": "movel", "unidade": "un", "animacao": "C", "referencia": True}; d.update(k); return d
def pes4(pre, W, D, h, lado, recuo, m, z0=0.0, redondo=False):
    p = []
    for i, x in enumerate((-W / 2 + recuo, W / 2 - recuo - lado)):
        for j, y in enumerate((-D / 2 + recuo, D / 2 - recuo - lado)):
            if redondo: p.append(cil(f"{pre}_pe{i}{j}", lado / 2, h, m, (x + lado / 2, y + lado / 2, z0), seg=16, r2=lado * 0.35))
            else: p.append(T(pre, f"pe{i}{j}", x, x + lado, y, y + lado, z0, z0 + h, m, 0.003))
    return p
def travesseiro(pre, nome, x0, x1, y0, y1, z0, h, m):
    """Travesseiro: caixa estofada abaulada no meio."""
    o = S(pre, nome, x0, x1, y0, y1, z0, z0 + h, m, raio=min(h * 0.45, 0.05), seg=4)
    # Os vértices estão em coordenadas locais (origem no centro da base da caixa, em z0). A face de baixo fica
    # plana sobre o apoio (colchão, base do sofá) e só o topo abaula: alto no meio, baixo nas bordas.
    hx, hy = (x1 - x0) / 2, (y1 - y0) / 2
    for v in o.data.vertices:
        u, w = v.co.x / hx, v.co.y / hy
        k = max(0.0, 1 - u * u) * max(0.0, 1 - w * w)
        v.co.z = v.co.z * (0.55 + 0.45 * k)
    return o

# ------------------------------------------------------------------ quarto
def cama(code, nm, colchao):
    W, D = colchao + 0.06, 1.96; p = []; yb = D / 2  # cabeceira em +Y (fundo), pés em -Y (frente)
    # cabeceira estofada sobre painel de madeira
    p.append(T(code, "cabeceira_painel", -W / 2, W / 2, yb - 0.05, yb, 0, 1.0, MADE, 0.006))
    nq = 3 if colchao > 1 else 2; lq = (W - 0.08) / nq
    for i in range(nq):
        x = -W / 2 + 0.04 + i * lq
        p.append(S(code, f"cabeceira_estofado{i}", x + 0.004, x + lq - 0.004, yb - 0.11, yb - 0.048, 0.565, 0.96, TEC, 0.025))  # começa acima do colchão
    p += pes4(code, W, D - 0.05, 0.12, 0.05, 0.04, MADE, z0=0.0)
    for o in p[-4:]: o.location.y -= 0.025
    p.append(T(code, "estrado", -W / 2 + 0.005, W / 2 - 0.005, -D / 2, yb - 0.052, 0.12, 0.32, MAD, 0.008))
    p.append(S(code, "colchao", -colchao / 2, colchao / 2, -D / 2 + 0.03, yb - 0.06, 0.3205, 0.56, LEN, 0.05))  # sobre o estrado
    # Edredom como manta de 2 cm: tampo deitado sobre o colchão e abas caindo rente às laterais e aos pés
    # (nada atravessa o colchão); a dobra da cabeceira fica por cima do tampo.
    ye, e = yb - 0.62, 0.02; xf = colchao / 2
    yp = -D / 2 + 0.03
    p.append(T(code, "edredom", -xf - 0.002 - e, xf + 0.002 + e, yp - 0.002 - e, ye, 0.5605, 0.5605 + e, EDR, 0.008))
    for s_, nm_ in ((-1, "edredom_aba_esq"), (1, "edredom_aba_dir")):
        xa = s_ * (xf + 0.002)
        p.append(T(code, nm_, min(xa, xa + s_ * e), max(xa, xa + s_ * e), yp - 0.002 - e, ye, 0.36, 0.5605, EDR, 0.006))
    p.append(T(code, "edredom_aba_pes", -xf - 0.002, xf + 0.002, yp - 0.002 - e, yp - 0.002, 0.36, 0.5605, EDR, 0.006))
    p.append(S(code, "edredom_dobra", -xf - 0.002 - e, xf + 0.002 + e, ye - 0.14, ye, 0.5605 + e + 0.0005, 0.5605 + e + 0.04, EDR, 0.018))
    n, lt = (2, 0.6) if colchao > 1 else (1, 0.62)
    for i in range(n):
        x0 = -colchao / 2 + (colchao - n * lt) / (n + 1) * (i + 1) + lt * i
        p.append(travesseiro(code, f"travesseiro{i}", x0, x0 + lt, yb - 0.5, yb - 0.12, 0.5605, 0.14, LEN))  # deitado no colchão, encostado no estofado
    return fecha(code, p, ficha(nm, pegada_m=[W, D]), W)

def criado_mudo(code):
    W, D = 0.45, 0.4; p = []
    p.append(T(code, "corpo", -W / 2, W / 2, -D / 2 + 0.02, D / 2, 0.06, 0.55, MDFF, 0.004))
    p.append(T(code, "tampo", -W / 2 - 0.005, W / 2 + 0.005, -D / 2 + 0.012, D / 2 + 0.005, 0.55, 0.57, MDFF, 0.004))
    p += pes4(code, W - 0.04, D - 0.06, 0.06, 0.03, 0.01, MADE, redondo=True)
    p.append(T(code, "gaveta", -W / 2 + 0.02, W / 2 - 0.02, -D / 2, -D / 2 + 0.019, 0.36, 0.53, MDF, 0.003))
    p.append(T(code, "gaveta2", -W / 2 + 0.02, W / 2 - 0.02, -D / 2, -D / 2 + 0.019, 0.08, 0.34, MDF, 0.003))
    for k, z in enumerate((0.445, 0.3)): p.append(T(code, f"puxador{k}", -0.06, 0.06, -D / 2 - 0.014, -D / 2 + 0.001, z - 0.006, z + 0.006, CRO, 0.004))
    # abajur
    p.append(cil(code + "_abajur_base", 0.06, 0.02, PREF, (0.08, 0.05, 0.57), seg=24, bevel=0.004))
    p.append(cil(code + "_abajur_haste", 0.008, 0.25, CRO, (0.08, 0.05, 0.59), seg=12))
    p.append(cil(code + "_abajur_cupula", 0.11, 0.16, LEN, (0.08, 0.05, 0.78), seg=32, bevel=0.002, r2=0.07))
    return fecha(code, p, ficha("Criado-mudo com gaveta e abajur", pegada_m=[W, D]), W)

def guarda_roupa(code, W):
    D, H = 0.55, 2.1; p = []; portas = max(2, round(W / 0.45))
    p.append(T(code, "corpo", -W / 2, W / 2, -D / 2 + 0.02, D / 2, 0.08, H, MDF, 0.003))
    p.append(T(code, "rodape", -W / 2 + 0.02, W / 2 - 0.02, -D / 2 + 0.05, D / 2 - 0.03, 0.0, 0.082, MDFC, 0.002))
    lp = (W - 0.004 * (portas + 1)) / portas
    for i in range(portas):
        x = -W / 2 + 0.004 + i * (lp + 0.004)
        p.append(T(code, f"porta{i}", x, x + lp, -D / 2, -D / 2 + 0.018, 0.086, H - 0.006, MDF, 0.002))
        # puxador cava de alumínio na lateral de encontro das portas
        xp = x + lp - 0.035 if i % 2 == 0 else x + 0.02
        p.append(T(code, f"puxador{i}", xp, xp + 0.015, -D / 2 - 0.016, -D / 2 + 0.001, 0.85, 1.25, INX, 0.004))
    return fecha(code, p, ficha(f"Guarda-roupa de {portas} portas, {W:.2f} m".replace(".", ","), pegada_m=[W, D]), W)

# ------------------------------------------------------------------ sala
def sofa(code):
    W, D = 2.0, 0.9; p = []
    p += pes4(code, W - 0.04, D - 0.08, 0.1, 0.04, 0.0, MADE, redondo=True)
    p.append(S(code, "base", -W / 2 + 0.181, W / 2 - 0.181, -D / 2 + 0.012, D / 2 - 0.012, 0.1, 0.36, TEC, 0.03))  # entre os braços
    for s, nome in ((-1, "braco_esq"), (1, "braco_dir")):
        x0, x1 = (-W / 2, -W / 2 + 0.18) if s < 0 else (W / 2 - 0.18, W / 2)
        p.append(S(code, nome, x0, x1, -D / 2, D / 2, 0.098, 0.64, TEC, 0.06))
    p.append(S(code, "encosto", -W / 2 + 0.181, W / 2 - 0.181, D / 2 - 0.2, D / 2 - 0.012, 0.3605, 0.86, TEC, 0.06))  # sobre a base
    # Almofada do encosto inclinada 8°: a quina de baixo de trás apoia no assento e a de cima de trás no encosto.
    t_, inc = 0.15, math.radians(8)
    for i in range(3):
        x = -W / 2 + 0.185 + i * 0.545
        p.append(travesseiro(code, f"assento{i}", x, x + 0.535, -D / 2 + 0.006, D / 2 - 0.205, 0.3605, 0.13, ALM))
        za = 0.3605 + 0.13 * 0.55  # topo do assento junto ao encosto (o abaulado baixa nas bordas)
        h_ = 0.86 - za
        yt = D / 2 - 0.2 - h_ * math.sin(inc)  # quina de baixo de trás: recuada para a de cima tocar o encosto
        a = S(code, f"almofada{i}", x + 0.01, x + 0.525, yt - t_, yt, za, za + h_, ALM, 0.05, 4)
        # gira em torno da quina de baixo de trás
        gira(a, Matrix.Translation((0, yt, za)) @ Matrix.Rotation(-inc, 4, "X") @ Matrix.Translation((0, -yt, -za)))
        p.append(a)
    return fecha(code, p, ficha("Sofá de 3 lugares", pegada_m=[W, D]), W)

def mesa_centro(code):
    W, D = 0.8, 0.5; p = []
    p += pes4(code, W, D, 0.37, 0.04, 0.03, MADE)
    p.append(T(code, "tampo", -W / 2, W / 2, -D / 2, D / 2, 0.37, 0.4, MAD, 0.006))
    p.append(T(code, "prateleira", -W / 2 + 0.0705, W / 2 - 0.0705, -D / 2 + 0.03, D / 2 - 0.03, 0.1, 0.118, MAD, 0.001))  # entre os pés, cavilhada
    return fecha(code, p, ficha("Mesa de centro", pegada_m=[W, D]), W)

def rack_tv(code):
    W, D = 1.6, 0.4; p = []
    p.append(T(code, "corpo", -W / 2, W / 2, -D / 2 + 0.014, D / 2, 0.1, 0.5, MDFF, 0.004))
    p.append(T(code, "base", -W / 2 + 0.04, W / 2 - 0.04, -D / 2 + 0.05, D / 2 - 0.04, 0, 0.102, PREF, 0.002))
    for i in range(3):
        x = -W / 2 + 0.02 + i * 0.523
        p.append(T(code, f"porta{i}", x, x + 0.513, -D / 2, -D / 2 + 0.016, 0.13, 0.47, MDF if i != 1 else MDFF, 0.003))
    # TV de 50" com pé central
    p.append(T(code, "tv_pe", -0.12, 0.12, -0.05, 0.08, 0.5, 0.512, PRE, 0.004))
    p.append(T(code, "tv_haste", -0.025, 0.025, -0.015, 0.015, 0.512, 0.5855, PRE, 0.002))
    p.append(T(code, "tv", -0.56, 0.56, -0.02, 0.025, 0.585, 1.235, PRE, 0.006))
    p.append(T(code, "tv_tela", -0.548, 0.548, -0.0225, -0.0195, 0.597, 1.223, TELA, 0))
    p.append(T(code, "aparelho", 0.3, 0.6, -0.05, 0.18, 0.5, 0.55, PRE, 0.004))
    return fecha(code, p, ficha("Rack com TV de 50 polegadas", pegada_m=[W, D]), W)

def mesa_jantar(code):
    W, D = 1.2, 1.6; p = []
    for i, x in enumerate((-0.55, 0.5)):
        for j, y in enumerate((-0.35, 0.3)): p.append(T(code, f"pe{i}{j}", x, x + 0.05, y, y + 0.05, 0, 0.72, MADE, 0.004))
    p.append(T(code, "tampo", -W / 2, W / 2, -0.4, 0.4, 0.72, 0.75, MAD, 0.006))
    p.append(T(code, "saia", -0.4995, 0.4995, -0.2995, 0.2995, 0.64, 0.7195, MADE, 0.001))  # entre as faces internas dos pés
    for k, (x, y, frente) in enumerate(((-0.45, -0.75, True), (0.0, -0.75, True), (-0.45, 0.3, False), (0.0, 0.3, False))):
        pre = f"{code}_cad{k}"; y0 = y
        for i, dx in enumerate((0.02, 0.4)):
            for j, dy in enumerate((0.02, 0.4)): p.append(T(pre, f"pe{i}{j}", x + dx, x + dx + 0.03, y0 + dy, y0 + dy + 0.03, 0, 0.45, MADE, 0.003))
        p.append(S(pre, "assento", x, x + 0.45, y0, y0 + 0.45, 0.45, 0.5, TEC, 0.015))
        yc = y0 + 0.01 if frente else y0 + 0.41
        # cadeiras de frente (lado -Y) têm encosto do lado de fora da mesa
        yc = y0 + 0.01 if y0 < 0 else y0 + 0.41
        p.append(T(pre, "encosto", x + 0.02, x + 0.43, yc, yc + 0.03, 0.5, 0.92, MAD, 0.004))
    return fecha(code, p, ficha("Mesa de jantar com 4 cadeiras", pegada_m=[W, D]), W)

# ------------------------------------------------------------------ cozinha e serviço
def bancada(code, W):
    D, H = 0.6, 0.9; p = []
    nP = max(2, round((W - 0.02) / 0.45)); lp = (W - 0.02 - 0.004 * (nP + 1)) / nP
    p.append(T(code, "rodape", -W / 2 + 0.04, W / 2 - 0.04, -D / 2 + 0.07, D / 2 - 0.03, 0, 0.1, PREF, 0.002))
    cx = -W / 2 + min(W - 0.35, max(0.35, W * 0.3)); cw, cd = 0.5, 0.4; cy0 = D / 2 - 0.08 - cd  # cuba
    arm = T(code, "armario", -W / 2 + 0.01, W / 2 - 0.01, -D / 2 + 0.04, D / 2, 0.1, H - 0.02, MDF, 0.002)
    p.append(furo(arm, cx - cw / 2 - 0.02, cx + cw / 2 + 0.02, cy0 - 0.01, cy0 + cd + 0.01, H - 0.24, H))
    for i in range(nP):
        x = -W / 2 + 0.014 + i * (lp + 0.004)
        p.append(T(code, f"porta{i}", x, x + lp, -D / 2 + 0.022, -D / 2 + 0.04, 0.105, H - 0.025, MDF, 0.002))
        p.append(T(code, f"puxador{i}", x + lp / 2 - 0.08, x + lp / 2 + 0.08, -D / 2 + 0.008, -D / 2 + 0.0222, H - 0.085, H - 0.073, INX, 0.003))
    tampo = T(code, "tampo", -W / 2, W / 2, -D / 2, D / 2, H - 0.02, H, GRA, 0.002)
    p.append(furo(tampo, cx - cw / 2, cx + cw / 2, cy0, cy0 + cd, H - 0.03, H + 0.01))
    p.append(T(code, "frontao", -W / 2, W / 2, D / 2 - 0.02, D / 2, H, H + 0.1, GRA, 0.002))
    # cuba de inox estampada (paredes e fundo 5 mm por dentro do granito)
    f, e = 0.005, 0.008; x0, x1, y0, y1 = cx - cw / 2 + f, cx + cw / 2 - f, cy0 + f, cy0 + cd - f; zf = H - 0.2; h0 = H - 0.0005 - zf
    # aba de 1 mm da cuba de embutir apoiada sobre o granito, 2 cm além do recorte (é ela que segura a cuba)
    aba = T(code, "cuba_aba", cx - cw / 2 - 0.02, cx + cw / 2 + 0.02, cy0 - 0.02, cy0 + cd + 0.02, H, H + 0.001, INX, 0)
    p.append(furo(aba, x0 + e, x1 - e, y0 + e, y1 - e, H - 0.01, H + 0.01))
    p += [T(code, "cuba_fundo", x0 + e, x1 - e, y0 + e, y1 - e, zf, zf + e, INX, 0), T(code, "cuba_l1", x0, x0 + e, y0, y1, zf, zf + h0, INX, 0),
          T(code, "cuba_l2", x1 - e, x1, y0, y1, zf, zf + h0, INX, 0), T(code, "cuba_f1", x0 + e, x1 - e, y0, y0 + e, zf, zf + h0, INX, 0),
          T(code, "cuba_f2", x0 + e, x1 - e, y1 - e, y1, zf, zf + h0, INX, 0)]
    p.append(cil(code + "_valvula", 0.022, 0.003, CRO, (cx, (y0 + y1) / 2, zf + e), seg=20, bevel=0.001))
    # torneira de mesa com bica alta
    ty = cy0 + cd + 0.035
    p.append(cil(code + "_torneira_base", 0.022, 0.03, CRO, (cx, ty, H), seg=24, bevel=0.003))
    p.append(cil(code + "_torneira_corpo", 0.012, 0.25, CRO, (cx, ty, H + 0.03), seg=16))
    a, fim, d = arco(code + "_torneira_bica", (cx, ty, H + 0.28), Vector((0, 0, 1)), Vector((0, -1, 0)), 0.06, 180, 0.011, 0, CRO, n=16, seg=16); p.append(a)
    p.append(T(code, "torneira_alavanca", cx + 0.012, cx + 0.07, ty - 0.006, ty + 0.006, H + 0.17, H + 0.18, CRO, 0.003))
    return fecha(code, p, ficha(f"Bancada de cozinha com cuba, {W:.2f} m".replace(".", ","), pegada_m=[W, D]), W)

def fogao(code):
    W, D = 0.51, 0.6; p = []
    p.append(T(code, "corpo", -W / 2, W / 2, -D / 2 + 0.02, D / 2, 0.05, 0.85, INX, 0.004))
    p.append(T(code, "base", -W / 2 + 0.02, W / 2 - 0.02, -D / 2 + 0.05, D / 2 - 0.03, 0, 0.052, PRE, 0.002))
    p.append(T(code, "mesa", -W / 2 + 0.003, W / 2 - 0.003, -D / 2 + 0.023, D / 2 - 0.003, 0.85, 0.858, PRE, 0.002))
    for i, x in enumerate((-0.115, 0.115)):
        for j, y in enumerate((-0.11, 0.15)):
            r = 0.045 if (i + j) % 2 == 0 else 0.035
            p.append(cil(f"{code}_queimador{i}{j}", r, 0.014, PREF, (x, y, 0.858), seg=24, bevel=0.002))
            p.append(cil(f"{code}_espalhador{i}{j}", r * 0.6, 0.008, PRE, (x, y, 0.872), seg=20, bevel=0.002))
            # grade de ferro fundido acima do espalhador, apoiada na mesa pelos 4 pés das pontas
            p.append(T(code, f"grade_a{i}{j}", x - 0.1, x + 0.1, y - 0.004, y + 0.004, 0.8805, 0.8905, PREF, 0.002))
            p.append(T(code, f"grade_b{i}{j}", x - 0.004, x + 0.004, y - 0.11, y + 0.11, 0.8905, 0.9005, PREF, 0.002))
            for k_, (gx, gy) in enumerate(((x - 0.096, y), (x + 0.088, y), (x, y - 0.106), (x, y + 0.098))):
                p.append(T(code, f"grade_pe{i}{j}{k_}", gx - 0.004, gx + 0.004, gy - 0.004, gy + 0.004, 0.858, 0.8805 if k_ < 2 else 0.8905, PREF, 0.001))
    p.append(T(code, "porta_forno", -W / 2 + 0.03, W / 2 - 0.03, -D / 2 + 0.004, -D / 2 + 0.022, 0.12, 0.6, INX, 0.004))
    p.append(T(code, "visor", -0.185, 0.185, -D / 2 + 0.002, -D / 2 + 0.0045, 0.2, 0.48, VIDF, 0.004))
    p.append(cil(code + "_puxador", 0.009, 0.4, CRO, (-0.2, -D / 2 - 0.02, 0.56), axis="X", seg=12))
    for k_, xs in enumerate((-0.17, 0.17)):  # suportes do puxador parafusados na porta
        p.append(T(code, f"puxador_suporte{k_}", xs - 0.007, xs + 0.007, -D / 2 - 0.0112, -D / 2 + 0.0045, 0.553, 0.567, CRO, 0.002))
    for i in range(4): p.append(cil(f"{code}_botao{i}", 0.017, 0.03, PRE, (-0.16 + i * 0.105, -D / 2 - 0.026, 0.73), axis="Y", seg=20, bevel=0.003))
    p.append(T(code, "painel", -W / 2 + 0.02, W / 2 - 0.02, -D / 2 + 0.0, -D / 2 + 0.022, 0.66, 0.8, PRE, 0.003))
    return fecha(code, p, ficha("Fogão de piso 4 bocas", pegada_m=[W, D]), W)

def geladeira(code):
    W, D = 0.7, 0.7; p = []
    p.append(T(code, "corpo", -W / 2, W / 2, -D / 2 + 0.06, D / 2, 0.03, 1.8, INX, 0.01))
    p.append(T(code, "base", -W / 2 + 0.03, W / 2 - 0.03, -D / 2 + 0.07, D / 2 - 0.03, 0, 0.032, PRE, 0.002))
    p.append(T(code, "porta_cong", -W / 2 + 0.004, W / 2 - 0.004, -D / 2 + 0.004, -D / 2 + 0.058, 1.3, 1.796, INX, 0.012))
    p.append(T(code, "porta_ref", -W / 2 + 0.004, W / 2 - 0.004, -D / 2 + 0.004, -D / 2 + 0.058, 0.034, 1.29, INX, 0.012))
    p.append(T(code, "puxador_cong", -W / 2 + 0.05, -W / 2 + 0.07, -D / 2 - 0.022, -D / 2 + 0.005, 1.36, 1.66, CRO, 0.008))
    p.append(T(code, "puxador_ref", -W / 2 + 0.05, -W / 2 + 0.07, -D / 2 - 0.022, -D / 2 + 0.005, 0.85, 1.22, CRO, 0.008))
    p.append(T(code, "painel", 0.12, 0.28, -D / 2 - 0.0005, -D / 2 + 0.005, 1.15, 1.24, PRE, 0.004))
    return fecha(code, p, ficha("Geladeira duplex", pegada_m=[W, D]), W)

def tanque(code):
    W, D = 0.6, 0.55; p = []
    p.append(S(code, "coluna", -0.1, 0.1, -0.06, 0.16, 0, 0.62, LOU, 0.04))
    bac = S(code, "bacia", -W / 2, W / 2, -D / 2, D / 2, 0.62, 0.85, LOU, 0.03)
    p.append(furo(bac, -W / 2 + 0.05, W / 2 - 0.05, -D / 2 + 0.06, D / 2 - 0.1, 0.65, 0.9))
    p.append(T(code, "esfregador", -W / 2 + 0.055, W / 2 - 0.055, -D / 2 + 0.065, -D / 2 + 0.2, 0.6505, 0.68, LOU, 0.002))  # assentado no fundo da bacia
    for i in range(6): p.append(T(code, f"friso{i}", -W / 2 + 0.07, W / 2 - 0.07, -D / 2 + 0.075 + i * 0.02, -D / 2 + 0.083 + i * 0.02, 0.68, 0.686, LOU, 0.002))
    p.append(cil(code + "_valvula", 0.02, 0.003, CRO, (0, 0.1, 0.65), seg=16))
    p.append(cil(code + "_torneira_canopla", 0.028, 0.008, CRO, (0, D / 2 - 0.008, 1.0), axis="Y", seg=24, bevel=0.002))
    p.append(cil(code + "_torneira", 0.013, 0.16, CRO, (0, D / 2 - 0.168, 1.0), axis="Y", seg=16))
    p.append(cil(code + "_torneira_volante", 0.02, 0.03, CRO, (0, D / 2 - 0.05, 1.013), seg=16, bevel=0.003))
    return fecha(code, p, ficha("Tanque de louça com coluna", pegada_m=[W, D]), W)

def maquina(code):
    W, D = 0.6, 0.65; p = []
    p.append(S(code, "corpo", -W / 2, W / 2, -D / 2 + 0.02, D / 2, 0.0, 0.85, MDF, 0.02))
    p.append(T(code, "painel", -W / 2 + 0.02, W / 2 - 0.02, -D / 2 + 0.014, -D / 2 + 0.022, 0.73, 0.83, MDFC, 0.003))
    p.append(T(code, "visor_painel", 0.02, 0.2, -D / 2 + 0.011, -D / 2 + 0.016, 0.76, 0.8, TELA, 0.002))
    p.append(cil(code + "_seletor", 0.03, 0.02, CRO, (-0.15, -D / 2 + 0.0, 0.78), axis="Y", seg=24, bevel=0.003))
    p.append(cil(code + "_gaveta", 0.0, 0.0, PRE, (0, 0, 0)) if False else T(code, "gaveta", -W / 2 + 0.03, -0.05, -D / 2 + 0.011, -D / 2 + 0.016, 0.76, 0.81, MDF, 0.003))
    aro = cil(code + "_porta_aro", 0.205, 0.035, CRO, (0, -D / 2 - 0.013, 0.38), axis="Y", seg=48, bevel=0.01)
    p.append(furo(aro, -0.16, 0.16, -D / 2 - 0.03, -D / 2 + 0.03, 0.22, 0.54))
    p.append(cil(code + "_visor", 0.17, 0.02, VIDF, (0, -D / 2 - 0.006, 0.38), axis="Y", seg=48, bevel=0.006))
    p.append(cil(code + "_tambor", 0.15, 0.004, INX, (0, -D / 2 + 0.017, 0.38), axis="Y", seg=48, bevel=0))
    return fecha(code, p, ficha("Máquina de lavar de abertura frontal", pegada_m=[W, D]), W)

# ------------------------------------------------------------------ banheiro
def box_vidro(code):
    W, D = 0.9, 0.9; p = []
    # Box de canto: soleira (baguete) de granito de 2 cm sob os vidros, apoiada no piso; o piso do box é o do
    # banheiro, com caimento para o ralo. Vidros no perfil U sobre a soleira; trilho no alto, preso na parede.
    sb, hs = 0.04, 0.02
    p.append(T(code, "soleira_frente", -W / 2, W / 2, -D / 2, -D / 2 + sb, 0, hs, GRA, 0.002))
    p.append(T(code, "soleira_lado", -W / 2, -W / 2 + sb, -D / 2 + sb + 0.0005, D / 2, 0, hs, GRA, 0.002))
    p.append(cil(code + "_ralo", 0.05, 0.002, CRO, (0.1, 0.1, 0.0), seg=24))
    p.append(T(code, "perfil_frente", -W / 2 + 0.012, W / 2, -D / 2 + 0.014, -D / 2 + 0.026, hs, hs + 0.015, CRO, 0.001))
    p.append(T(code, "perfil_lado", -W / 2 + 0.014, -W / 2 + 0.026, -D / 2 + 0.0265, D / 2, hs, hs + 0.015, CRO, 0.001))
    p.append(T(code, "vidro_frente", -W / 2 + 0.03, W / 2 - 0.002, -D / 2 + 0.016, -D / 2 + 0.024, hs + 0.007, 1.95, VID, 0))
    p.append(T(code, "vidro_lado", -W / 2 + 0.016, -W / 2 + 0.024, -D / 2 + 0.03, D / 2 - 0.002, hs + 0.007, 1.95, VID, 0))
    p.append(T(code, "trilho", -W / 2 + 0.012, W / 2, -D / 2 + 0.012, -D / 2 + 0.028, 1.945, 1.97, CRO, 0.002))
    p.append(T(code, "perfil_canto", -W / 2 + 0.012, -W / 2 + 0.03, -D / 2 + 0.012, -D / 2 + 0.03, hs, 1.97, CRO, 0.002))
    p.append(T(code, "puxador", 0.15, 0.165, -D / 2 - 0.006, -D / 2 + 0.016, 0.9, 1.2, CRO, 0.003))
    # Chuveiro na parede do fundo: braço de 30 cm saindo da parede a 2,10 m, canopla na parede, chuveiro rosqueado
    # na ponta do braço; registro a 1,10 m.
    xc = W / 2 - 0.3; zc = 2.10
    p.append(cil(code + "_chuveiro_canopla", 0.03, 0.008, CRO, (xc, D / 2 - 0.008, zc), axis="Y", seg=24, bevel=0.002))
    p.append(cil(code + "_chuveiro_braco", 0.01, 0.3, CRO, (xc, D / 2 - 0.3, zc), axis="Y", seg=12))
    p.append(cil(code + "_chuveiro_rosca", 0.014, 0.03, CRO, (xc, D / 2 - 0.29, zc - 0.04), seg=16))
    p.append(cil(code + "_chuveiro", 0.08, 0.015, CRO, (xc, D / 2 - 0.29, zc - 0.055), seg=32, bevel=0.004))
    p.append(cil(code + "_registro_canopla", 0.03, 0.008, CRO, (xc, D / 2 - 0.008, 1.1), axis="Y", seg=24, bevel=0.002))
    p.append(cil(code + "_registro", 0.012, 0.03, CRO, (xc, D / 2 - 0.038, 1.1), axis="Y", seg=16))
    p.append(cil(code + "_registro_volante", 0.025, 0.012, CRO, (xc, D / 2 - 0.05, 1.1), axis="Y", seg=6, bevel=0.003))
    return fecha(code, p, ficha("Box de vidro temperado 8 mm, 0,90 x 0,90 m", pegada_m=[W, D]), W)

# ------------------------------------------------------------------ garagem
def carro(code):
    """Hatch compacto 4,20 x 1,75 x 1,45 m; frente em -Y."""
    W, L = 1.75, 4.2; p = []
    def sec(y, meia, z0, z1, e=2.6, n=36):
        pts = []
        for k in range(n):
            t = 2 * math.pi * k / n; c, s = math.cos(t), math.sin(t)
            x = meia * math.copysign(abs(c) ** (2 / e), c); zz = (z0 + z1) / 2 + (z1 - z0) / 2 * math.copysign(abs(s) ** (2 / e), s)
            pts.append(V((x, y, zz)))
        return pts
    # carroceria (até a linha de cintura) e cabine em lofts por seções ao longo do comprimento
    corpo = [(-L / 2, 0.70, 0.30, 0.62), (-L / 2 + 0.06, 0.82, 0.24, 0.72), (-L / 2 + 0.35, 0.86, 0.22, 0.80), (-L / 2 + 1.0, 0.875, 0.21, 0.86),
             (0.6, 0.875, 0.21, 0.92), (L / 2 - 0.35, 0.86, 0.22, 0.95), (L / 2 - 0.06, 0.82, 0.26, 0.93), (L / 2, 0.72, 0.32, 0.86)]
    car = loft(code + "_carroceria", [sec(y, m, a, b) for y, m, a, b in corpo], PINT, ang=50)
    # Caixas de roda: o pneu (Ø 0,62 m) gira dentro do arco com 3,5 cm de folga. O corte entra só pelos lados
    # (até 0,62 m do eixo do carro); a parede do fundo do arco fica preta, como o para-barro de plástico.
    for k, yr in enumerate((-L / 2 + 0.85, L / 2 - 0.8)):
        for s_ in (-1, 1):
            x0_ = 0.62 if s_ > 0 else -1.2
            c_ = pm(cyl(f"{code}_arco{k}{s_}", 0.345, 0.58, None, seg=48, bevel=0, loc=(x0_, yr, 0.31), axis="X", coll=C), FUR)
            c_.hide_render = True; c_.hide_viewport = True
            md = car.modifiers.new("arco", "BOOLEAN"); md.object = c_; md.operation = "DIFFERENCE"; md.solver = "EXACT"; md.material_mode = "TRANSFER"
            bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
            me = bpy.data.meshes.new_from_object(car.evaluated_get(dg)); car.modifiers.clear(); old = car.data; car.data = me; bpy.data.meshes.remove(old); O.remove(c_)
    smooth(car)
    p.append(car)
    cab = [(-L / 2 + 1.15, 0.70, 0.86, 0.88), (-L / 2 + 1.75, 0.66, 0.84, 1.43), (0.75, 0.66, 0.86, 1.45), (L / 2 - 0.42, 0.68, 0.9, 1.35), (L / 2 - 0.18, 0.7, 0.92, 0.98)]
    p.append(loft(code + "_cabine", [sec(y, m, a, b, e=3.2) for y, m, a, b in cab], VIDF, ang=50))
    # colunas e teto pintados por cima do vidro
    p.append(loft(code + "_teto", [sec(y, m, a, b, e=3.2) for y, m, a, b in [(-L / 2 + 1.72, 0.62, 1.38, 1.442), (0.75, 0.625, 1.40, 1.462), (L / 2 - 0.45, 0.64, 1.30, 1.37)]], PINT, ang=50))
    for s in (-1, 1):  # coluna central, por dentro do contorno da cabine
        p.append(T(code, f"coluna_b{'e' if s < 0 else 'd'}", s * 0.645 - 0.02, s * 0.645 + 0.02, -0.1, 0.0, 0.86, 1.36, PINT, 0.008))
    # para-choques, grade, faróis e lanternas
    p.append(S(code, "parachoque_d", -0.85, 0.85, -L / 2 - 0.02, -L / 2 + 0.12, 0.22, 0.42, PREF, 0.05))
    p.append(S(code, "parachoque_t", -0.85, 0.85, L / 2 - 0.12, L / 2 + 0.02, 0.24, 0.44, PREF, 0.05))
    p.append(T(code, "grade", -0.42, 0.42, -L / 2 - 0.01, -L / 2 + 0.05, 0.45, 0.6, PRE, 0.01))
    for s in (-1, 1):
        p.append(S(code, f"farol{s}", s * 0.6 - 0.17, s * 0.6 + 0.17, -L / 2 + 0.02, -L / 2 + 0.12, 0.6, 0.7, FAROL, 0.02))
        p.append(S(code, f"lanterna{s}", s * 0.66 - 0.12, s * 0.66 + 0.12, L / 2 - 0.1, L / 2 - 0.0, 0.7, 0.86, LANT, 0.02))
        # retrovisor (largura total do carro com os espelhos ≈ 1,92 m) preso na porta pela haste
        p.append(S(code, f"retrovisor{s}", s * 0.90 - 0.06, s * 0.90 + 0.06, -L / 2 + 1.35, -L / 2 + 1.45, 0.9, 1.0, PINT, 0.02))
        xa_, xb_ = sorted((s * 0.66, s * 0.845))
        p.append(T(code, f"retrovisor_haste{s}", xa_, xb_, -L / 2 + 1.38, -L / 2 + 1.42, 0.925, 0.955, PREF, 0.004))
    # rodas: pneu 185/65 R15 (diâmetro 0,62 m), calota e caixa de roda escura
    for s in (-1, 1):
        for k, y in enumerate((-L / 2 + 0.85, L / 2 - 0.8)):
            x = s * (W / 2 - 0.105)
            p.append(torneado(f"{code}_pneu{k}{s}", [(0.0, -0.095), (0.24, -0.095), (0.3, -0.085), (0.31, -0.04), (0.31, 0.04), (0.3, 0.085), (0.24, 0.095), (0.0, 0.095)], BOR, seg=36))
            gira_x(p[-1]); p[-1].location = (x, y, 0.31)
            p.append(cil(f"{code}_roda{k}{s}", 0.19, 0.01, INX, (x + s * 0.092, y, 0.31), axis="X", seg=28, bevel=0.004))
            p[-1].location.x = x + 0.094 if s > 0 else x - 0.104  # calota presa na face do pneu (1 mm de encaixe)
            # cubo e suspensão: ligam a roda à carroceria pelo fundo da caixa de roda
            xa_, xb_ = (0.615, W / 2 - 0.2) if s > 0 else (-(W / 2 - 0.2), -0.615)
            p.append(cil(f"{code}_suspensao{k}{s}", 0.06, xb_ - xa_ + 0.001, PREF, (xa_, y, 0.31), axis="X", seg=20))
    return fecha(code, p, ficha("Carro de passeio compacto", pegada_m=[W, L]), W)

cama("MOB-REF-001", "Cama de casal com colchão 1,38 x 1,88 m", 1.38)
cama("MOB-REF-002", "Cama de solteiro com colchão 0,88 x 1,88 m", 0.88)
criado_mudo("MOB-REF-003")
guarda_roupa("MOB-REF-004", 1.2); guarda_roupa("MOB-REF-005", 1.6); guarda_roupa("MOB-REF-006", 2.0)
sofa("MOB-REF-007"); mesa_centro("MOB-REF-008"); rack_tv("MOB-REF-009"); mesa_jantar("MOB-REF-010")
bancada("MOB-REF-011", 1.2); bancada("MOB-REF-012", 1.5); bancada("MOB-REF-013", 1.8)
fogao("MOB-REF-014"); geladeira("MOB-REF-015"); tanque("MOB-REF-016"); maquina("MOB-REF-017")
box_vidro("MOB-REF-018"); carro("MOB-REF-019")
result = {"exportados": [(f["codigo"], f["triangulos"], f["kb_lod0"], f["dimensoes_m"]) for f in out]}
print(result)
