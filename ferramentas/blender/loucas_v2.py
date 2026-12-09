# Louças e quadro, versão realista: bacia com caixa acoplada (saia fechada, aro, assento, tampa, botão duplo e engate
# flexível), lavatório de louça com coluna (cuba em seções, mesa da torneira, válvula), lavatório de aço inox de parede
# (cuba estampada 50 x 40 com espelho, mãos-francesas, torneira de parede e sifão copo) e quadro de distribuição de embutir
# para 12 disjuntores (caixa, moldura, espelho com rasgo, disjuntores no trilho e porta fumê).
import os
COLNAME = "05_HID"
exec(open(os.path.join(os.path.expanduser("~"), "Documents", "CiviObras 3D", "scripts", "comum.py"), encoding="utf-8").read())
CODES = ("HID-LOU-001", "HID-LOU-003", "HID-LOU-007", "ELE-QDR-001")
for o in [o for o in O if o.name.startswith(CODES)]: O.remove(o)
Y = 25.5; X[0] = 0.0
mat("concreto")
V = Vector; X1 = V((1, 0, 0)); Y1 = V((0, 1, 0)); Z1 = V((0, 0, 1))
def _bsdf(m): return [nd for nd in m.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"][0]
LOU = liso("Louça branca", (0.95, 0.95, 0.94), 0.06); CRO = metal("Cromado", (0.92, 0.92, 0.94), 0.07); INX = metal("Aço inox escovado", (0.78, 0.78, 0.8), 0.3)
PLA = liso("Plástico branco do assento", (0.93, 0.93, 0.92), 0.22); AG = vidro_agua(); FUR = liso("Furo escuro", (0.02, 0.02, 0.02), 0.9)
MALHA = metal("Malha de aço trançada", (0.72, 0.72, 0.74), 0.45); PVC = liso("PVC branco", (0.93, 0.93, 0.91), 0.3)
PRE = liso("Plástico preto", (0.04, 0.04, 0.045), 0.5); CIN = liso("Plástico cinza claro", (0.78, 0.79, 0.8), 0.35); AZ = liso("Plástico azul", (0.1, 0.3, 0.7), 0.4)
FUME = liso("Policarbonato fumê", (0.16, 0.17, 0.19), 0.08); _bsdf(FUME).inputs["Alpha"].default_value = 0.42
try: FUME.surface_render_method = "BLENDED"
except Exception: pass
ESC = liso("Tinta rótulo escura", (0.05, 0.05, 0.06), 0.5)

def T(pre, nome, x0, x1, y0, y1, z0, z1, m, bevel=0.002, seg=1):
    o = box(f"{pre}_{nome}", x1 - x0, y1 - y0, z1 - z0, "concreto", bevel=min(bevel, 0.45 * min(x1 - x0, y1 - y0, z1 - z0)), loc=((x0 + x1) / 2, (y0 + y1) / 2, z0), coll=C, seg=seg)
    return pm(o, m)
def cil(nome, r, h, m, loc, axis="Z", seg=24, bevel=0.001):
    """Cilindro com a base em loc."""
    return pm(cyl(nome, r, h, "concreto", seg=seg, bevel=bevel, loc=tuple(loc), axis=axis, coll=C), m)
def _p(v, e): return math.copysign(abs(v) ** (2.0 / e), v)
def anel(z, a, bf, bb=None, cy=0.0, e=2.0, n=44, ymax=None):
    """Contorno em planta: superelipse de meia-largura a, frente bf (-Y) e fundo bb (+Y); ymax corta reto junto à parede."""
    bb = bf if bb is None else bb; pts = []
    for k in range(n):
        t = 2 * math.pi * k / n; c, s = math.cos(t), math.sin(t)
        y = cy + (bb if s > 0 else bf) * _p(s, e)
        pts.append(V((a * _p(c, e), min(y, ymax) if ymax is not None else y, z)))
    return pts
def loft(nome, aneis, m, tampas=(True, True), ciclo=False, ang=50):
    bm = bmesh.new(); R_ = [[bm.verts.new(p) for p in a] for a in aneis]; n = len(R_[0])
    pares = list(zip(R_[:-1], R_[1:])) + ([(R_[-1], R_[0])] if ciclo else [])
    for a, b in pares:
        for k in range(n): bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    if not ciclo:
        if tampas[0]: bm.faces.new(R_[0])
        if tampas[1]: bm.faces.new(R_[-1])
    return _obj(nome, bm, m, C, ang)
def gira(o, M): o.data.transform(M); return o
def torneira_mesa(pre, o=(0, 0, 0)):
    """Torneira de mesa para lavatório: base, corpo, bica curva com arejador e volante de alavanca."""
    o = V(o); p = [cil(pre + "_base", 0.026, 0.012, CRO, o, seg=32, bevel=0.003), cil(pre + "_corpo", 0.017, 0.085, CRO, o + V((0, 0, 0.012)), seg=32, bevel=0.002), cil(pre + "_topo", 0.019, 0.012, CRO, o + V((0, 0, 0.095)), seg=32, bevel=0.003)]
    a, e, d = arco(pre + "_bica", o + V((0, 0, 0.07)), Z1, -Y1, 0.035, 90, 0.0105, 0, CRO, n=20, seg=10); p.append(a)
    p.append(cano(pre + "_bica2", e, d, 0.065, 0.0105, 0, CRO, 20)); f = e + d * 0.065
    p.append(cano(pre + "_arejador", f + V((0, 0, 0.004)), -Z1, 0.018, 0.0115, 0.008, CRO, 20))
    p.append(T(pre, "alavanca", o.x - 0.006, o.x + 0.006, o.y - 0.055, o.y + 0.012, o.z + 0.106, o.z + 0.115, CRO, 0.003))
    return p
def valvula(pre, x, y, z, r=0.021):
    return [cil(pre + "_valvula", r, 0.004, CRO, (x, y, z), seg=24, bevel=0.001), cil(pre + "_valvula_furo", r * 0.45, 0.0045, FUR, (x, y, z), seg=12, bevel=0)]
def ficha(nm, **k): d = {"nome": nm, "classe": "peca_media", "unidade": "un", "animacao": "C"}; d.update(k); return d

# ---- bacia sanitária com caixa acoplada (assento a 40 cm, 37 x 64 x 77 cm)
def bacia(code, nm):
    hs, cy = 0.385, -0.05; p = []
    # corpo: sobe pela saia, vira o aro e desce por dentro até o poço do sifão, numa peça só
    A = [anel(0.0, 0.118, 0.205, 0.15, cy + 0.02), anel(0.018, 0.118, 0.205, 0.15, cy + 0.02), anel(0.035, 0.108, 0.192, 0.14, cy + 0.02), anel(0.13, 0.102, 0.185, 0.135, cy + 0.02),
         anel(0.24, 0.128, 0.215, 0.15, cy + 0.01), anel(0.32, 0.165, 0.25, 0.165, cy), anel(hs - 0.028, 0.182, 0.268, 0.172, cy), anel(hs - 0.008, 0.185, 0.272, 0.174, cy), anel(hs, 0.178, 0.265, 0.168, cy),
         anel(hs, 0.15, 0.235, 0.14, cy), anel(hs - 0.012, 0.142, 0.226, 0.132, cy), anel(hs - 0.05, 0.136, 0.215, 0.125, cy), anel(hs - 0.11, 0.115, 0.18, 0.11, cy), anel(hs - 0.16, 0.085, 0.13, 0.085, cy - 0.01), anel(hs - 0.19, 0.06, 0.085, 0.07, cy - 0.015), anel(hs - 0.205, 0.03, 0.04, 0.035, cy - 0.015)]
    p.append(loft(code + "_bacia", A, LOU))
    ag = pm(cyl(code + "_agua", 0.072, 0.002, "concreto", seg=32, bevel=0, loc=(0, cy - 0.03, hs - 0.16), coll=C), AG)
    gira(ag, Matrix.Diagonal((1, 1.3, 1, 1))); p.append(ag)
    # coluna traseira e mesa onde a caixa apoia
    p += [T(code, "coluna", -0.105, 0.105, 0.04, 0.27, 0, hs - 0.06, LOU, 0.03, 3), T(code, "mesa", -0.135, 0.135, 0.07, 0.295, hs - 0.085, hs, LOU, 0.022, 3)]
    # caixa acoplada, tampa e botão de duplo acionamento
    p += [T(code, "caixa", -0.185, 0.185, 0.135, 0.31, hs, hs + 0.335, LOU, 0.028, 3), T(code, "tampa_caixa", -0.192, 0.192, 0.128, 0.317, hs + 0.335, hs + 0.372, LOU, 0.013, 3),
          cil(code + "_botao", 0.024, 0.006, CRO, (0, 0.222, hs + 0.372), seg=28, bevel=0.002), T(code, "botao_divisao", -0.0008, 0.0008, 0.199, 0.245, hs + 0.3775, hs + 0.3785, FUR, 0)]
    # assento (anel) abaixado e tampa levantada, com as dobradiças
    za = hs + 0.0008; S = [anel(za, 0.184, 0.27, 0.15, cy, n=44), anel(za + 0.016, 0.18, 0.266, 0.146, cy, n=44), anel(za + 0.018, 0.17, 0.256, 0.136, cy, n=44), anel(za + 0.016, 0.128, 0.205, 0.105, cy, n=44), anel(za, 0.122, 0.198, 0.1, cy, n=44)]
    p.append(loft(code + "_assento", S, PLA, ciclo=True))
    zt = za + 0.019; Tm = [anel(zt, 0.182, 0.268, 0.148, cy, n=44), anel(zt + 0.01, 0.184, 0.27, 0.15, cy, n=44), anel(zt + 0.017, 0.176, 0.262, 0.142, cy, n=44)]
    tp = loft(code + "_tampa_assento", Tm, PLA); yh, zh = cy + 0.152, zt + 0.004
    # Tampa levantada: gira na dobradiça até encostar na caixa acoplada (como fica quando alguém a levanta).
    from mathutils.bvhtree import BVHTree
    cx_ = [o for o in p if o.name in (code + "_caixa", code + "_tampa_caixa")]
    def _bvh(o, M=Matrix()):
        me_ = o.data; mw = o.matrix_world
        return BVHTree.FromPolygons([M @ (mw @ v.co) for v in me_.vertices], [tuple(f.vertices) for f in me_.polygons])
    bpy.context.view_layer.update(); b_caixa = [_bvh(o) for o in cx_]
    giro = lambda a: Matrix.Translation((0, yh, zh)) @ Matrix.Rotation(math.radians(-a), 4, "X") @ Matrix.Translation((0, -yh, -zh))
    ang = 91.0
    while ang < 125 and not any(_bvh(tp, giro(ang + 0.25)).overlap(b) for b in b_caixa): ang += 0.25
    gira(tp, giro(ang)); p.append(tp)
    for s in (-1, 1):
        # dobradiça: base parafusada no aro, sob o pino
        xd = s * 0.075 - 0.015
        p += [T(code, f"dobradica_base{s}", xd, xd + 0.03, yh - 0.009, yh + 0.009, hs, zh - 0.009, CRO, 0.002),
              cil(f"{code}_dobradica{s}", 0.009, 0.03, CRO, (xd, yh, zh), axis="X", seg=14),
              # parafusos de fixação no piso, com capa, ao lado do pé da bacia
              cil(f"{code}_fixacao{s}", 0.011, 0.012, PLA, (s * 0.131, -0.03, 0.0), seg=14, bevel=0.004)]
    # registro de parede e engate flexível até a caixa
    yw = 0.317
    p += [cil(code + "_canopla", 0.027, 0.006, CRO, (-0.24, yw - 0.006, 0.2), axis="Y", seg=24), cil(code + "_registro", 0.012, 0.04, CRO, (-0.24, yw - 0.046, 0.2), axis="Y", seg=16),
          cil(code + "_registro_volante", 0.016, 0.014, CRO, (-0.24, yw - 0.06, 0.2), axis="Y", seg=12, bevel=0.003)]
    xi, yi, zi = -0.16, 0.225, hs - 0.018
    pts = [(-0.24, yw - 0.03, 0.205), (-0.24, yw - 0.03, 0.225)] + [(-0.24 + (xi + 0.24) * t * t, yw - 0.03 + (yi - yw + 0.03) * t ** 1.5 - 0.02 * math.sin(math.pi * t), 0.225 + (zi - 0.225) * (1 - (1 - t) ** 2)) for t in [i / 12 for i in range(1, 13)]]
    p.append(pm(tube_path(code + "_engate", pts, 0.0055, "concreto", seg=8, coll=C), MALHA))
    p.append(cil(code + "_engate_porca", 0.009, 0.018, CRO, (xi, yi, zi), seg=6, bevel=0.001))
    return fecha(code, p, ficha(nm, altura_assento_m=0.40), 0.6)

# ---- lavatório de louça com coluna (46 x 36 cm, borda a 85 cm)
def lavatorio(code, nm):
    hb, yw = 0.85, 0.185; e = 2.7; p = []
    B = [anel(hb - 0.185, 0.085, 0.07, 0.085, 0.07, e), anel(hb - 0.16, 0.13, 0.11, 0.14, 0.05, e, ymax=yw), anel(hb - 0.09, 0.2, 0.165, 0.2, 0.01, e, ymax=yw), anel(hb - 0.03, 0.226, 0.182, 0.2, 0.0, e, ymax=yw), anel(hb - 0.006, 0.23, 0.186, 0.2, 0.0, e, ymax=yw), anel(hb, 0.224, 0.18, 0.2, 0.0, e, ymax=yw - 0.004),
         anel(hb, 0.198, 0.156, 0.118, -0.008, e), anel(hb - 0.012, 0.19, 0.148, 0.11, -0.008, e), anel(hb - 0.07, 0.165, 0.125, 0.095, -0.012, e), anel(hb - 0.125, 0.11, 0.085, 0.07, -0.02, 2.3), anel(hb - 0.142, 0.04, 0.035, 0.03, -0.022, 2.0)]
    p.append(loft(code + "_lavatorio", B, LOU))
    Cc = [anel(0.0, 0.105, 0.085, 0.1, 0.085, 2.4, ymax=yw), anel(0.02, 0.103, 0.083, 0.1, 0.085, 2.4, ymax=yw), anel(0.045, 0.085, 0.068, 0.1, 0.085, 2.4, ymax=yw), anel(0.35, 0.075, 0.06, 0.1, 0.085, 2.4, ymax=yw), anel(hb - 0.2, 0.082, 0.065, 0.1, 0.085, 2.4, ymax=yw), anel(hb - 0.17, 0.098, 0.08, 0.1, 0.085, 2.4, ymax=yw)]
    p.append(loft(code + "_coluna", Cc, LOU))
    p += valvula(code, 0, -0.022, hb - 0.142)
    p.append(cil(code + "_ladrao", 0.007, 0.003, FUR, (0, 0.092, hb - 0.045), axis="Y", seg=12, bevel=0))
    p += torneira_mesa(code + "_t", (0, 0.145, hb))
    return fecha(code, p, ficha(nm, largura_m=0.46, altura_borda_m=0.85), 0.6)

# ---- lavatório de aço inox de parede, cuba 50 x 40 cm (borda a 42 cm da base da peça; o site assenta a 85 cm)
def lavatorio_inox(code, nm):
    hb, e = 0.42, 7.0; yw = 0.2425; p = []
    K = [anel(hb - 0.15, 0.2, 0.15, 0.15, 0, e, 56), anel(hb - 0.144, 0.214, 0.164, 0.164, 0, e, 56), anel(hb - 0.004, 0.2515, 0.2015, 0.2015, 0, e, 56), anel(hb - 0.004, 0.265, 0.215, 0.2425, 0, 14, 56), anel(hb, 0.265, 0.215, 0.2425, 0, 14, 56),
         anel(hb, 0.25, 0.2, 0.2, 0, e, 56), anel(hb - 0.008, 0.246, 0.196, 0.196, 0, e, 56), anel(hb - 0.138, 0.212, 0.162, 0.162, 0, e, 56), anel(hb - 0.1465, 0.196, 0.146, 0.146, 0, e, 56)]
    p.append(loft(code + "_cuba", K, INX))
    p.append(T(code, "espelho", -0.265, 0.265, yw - 0.012, yw, hb, hb + 0.09, INX, 0.003))
    for s in (-1, 1):  # mão-francesa em chapa dobrada, parafusada na parede
        xa = s * 0.2585
        p += [T(code, f"mao_francesa{s}_h", xa - 0.006, xa + 0.006, yw - 0.36, yw, hb - 0.008, hb - 0.004, INX, 0.001), T(code, f"mao_francesa{s}_v", xa - 0.006, xa + 0.006, yw - 0.004, yw, hb - 0.24, hb - 0.008, INX, 0.001)]
        # diagonal soldada da chapa da parede (16 mm acima da ponta de baixo) até a chapa de cima (perto da ponta)
        Ld, Hd = 0.336, 0.222
        b = barra(f"{code}_mao_francesa{s}_d", (0, 0, 0), (Ld, 0, Hd), 0.012, 0.004, "concreto", C); pm(b, INX)
        gira(b, Matrix.Translation((xa, yw - 0.004, hb - 0.23)) @ Matrix.Rotation(-math.pi / 2, 4, "Z")); p.append(b)
        for k, zz in enumerate((hb - 0.05, hb - 0.2)): p.append(cil(f"{code}_parafuso{s}{k}", 0.005, 0.003, CRO, (xa, yw - 0.007, zz), axis="Y", seg=8, bevel=0.0005))
    # torneira de parede acima do espelho
    zt = hb + 0.2; o = V((0, yw, zt))
    p += [cil(code + "_t_canopla", 0.028, 0.008, CRO, (0, yw - 0.008, zt), axis="Y", seg=28, bevel=0.002), cil(code + "_t_corpo", 0.016, 0.05, CRO, (0, yw - 0.058, zt), axis="Y", seg=24),
          cil(code + "_t_castelo", 0.014, 0.03, CRO, (0, yw - 0.04, zt + 0.014), seg=20), T(code, "t_volante", -0.03, 0.03, yw - 0.046, yw - 0.034, zt + 0.044, zt + 0.054, CRO, 0.004)]
    p.append(cano(code + "_t_bica", (0, yw - 0.055, zt), -Y1, 0.1, 0.0105, 0, CRO, 20))
    a, f, d = arco(code + "_t_curva", (0, yw - 0.155, zt), -Y1, -Z1, 0.028, 90, 0.0105, 0, CRO, n=20, seg=8); p.append(a)
    p.append(cano(code + "_t_arejador", f, d, 0.02, 0.0118, 0.008, CRO, 20))
    # válvula, sifão copo e saída para a parede
    zc = hb - 0.1465; p += valvula(code, 0, 0, zc)
    p += [cil(code + "_valvula_corpo", 0.02, 0.035, CRO, (0, 0, hb - 0.185), seg=20), cil(code + "_valvula_porca", 0.027, 0.012, CRO, (0, 0, hb - 0.165), seg=6, bevel=0.002),
          cil(code + "_sifao_tubo", 0.014, hb - 0.185 - 0.1, CRO, (0, 0, 0.1), seg=20), cil(code + "_sifao_porca", 0.022, 0.014, CRO, (0, 0, 0.105), seg=12, bevel=0.002),
          cil(code + "_sifao_copo", 0.034, 0.105, CRO, (0, 0, 0.0), seg=28, bevel=0.008)]
    p.append(cano(code + "_sifao_saida", (0, 0.03, 0.075), Y1, yw - 0.03 - 0.006, 0.014, 0, CRO, 20))
    p.append(cil(code + "_sifao_canopla", 0.03, 0.006, CRO, (0, yw - 0.006, 0.075), axis="Y", seg=24, bevel=0.002))
    return fecha(code, p, ficha(nm, cuba_m=[0.5, 0.4]), 0.7)

# ---- quadro de distribuição de embutir, 12 disjuntores DIN
def quadro(code, nm):
    L, H, pr = 0.335, 0.275, 0.085; yf = -pr / 2; p = []
    p += [T(code, "caixa", -0.15, 0.15, yf, pr / 2, -0.12, 0.12, PVC, 0.004), T(code, "moldura", -L / 2, L / 2, yf - 0.012, yf, -H / 2, H / 2, PVC, 0.005, 2),
          T(code, "espelho", -0.14, 0.14, yf - 0.02, yf - 0.012, -0.108, 0.108, PVC, 0.003), T(code, "rasgo", -0.11, 0.11, yf - 0.0205, yf - 0.0195, -0.024, 0.024, FUR, 0)]
    n, w = 12, 0.0178; x0 = -n * w / 2
    for i in range(n):
        xa = x0 + i * w; pre = f"{code}_dj{i}"; dr = i < 2
        p += [T(pre, "corpo", xa + 0.0004, xa + w - 0.0004, yf - 0.0275, yf - 0.019, -0.0225, 0.0225, CIN if not dr else PVC, 0.0008), T(pre, "alavanca", xa + 0.005, xa + w - 0.005, yf - 0.036, yf - 0.0275, 0.002, 0.014, AZ if dr else PRE, 0.0015),
              T(pre, "etiqueta", xa + 0.004, xa + w - 0.004, yf - 0.0277, yf - 0.0274, -0.016, -0.006, ESC if not dr else AZ, 0)]
    for k, zz in enumerate((0.07, -0.07)): p.append(T(code, f"identificacao{k}", -0.11, 0.11, yf - 0.0203, yf - 0.0199, zz - 0.012, zz + 0.012, liso("Etiqueta branca fosca", (0.97, 0.97, 0.95), 0.7), 0))
    for k, (xx, zz) in enumerate(((-0.128, 0.096), (0.128, 0.096), (-0.128, -0.096), (0.128, -0.096))): p.append(cil(f"{code}_parafuso{k}", 0.004, 0.0015, CIN, (xx, yf - 0.0215, zz), axis="Y", seg=10, bevel=0.0003))
    # porta fumê com dobradiças à esquerda e fecho de pressão
    p += [T(code, "porta", -0.152, 0.152, yf - 0.043, yf - 0.04, -0.118, 0.118, FUME, 0.002), T(code, "porta_fecho", 0.132, 0.15, yf - 0.047, yf - 0.043, -0.02, 0.02, PVC, 0.002)]
    for k, zz in enumerate((0.08, -0.08)): p.append(T(code, f"porta_dobradica{k}", -0.158, -0.148, yf - 0.045, yf - 0.012, zz - 0.015, zz + 0.015, PVC, 0.002))
    for k, (xx, zz) in enumerate(((0.14, 0.11), (0.14, -0.11))): p.append(T(code, f"porta_apoio{k}", xx - 0.006, xx + 0.006, yf - 0.04, yf - 0.012, zz - 0.004, zz + 0.004, PVC, 0.001))
    return fecha(code, p, ficha(nm, disjuntores=12), 0.5)

bacia("HID-LOU-001", "Bacia sanitária com caixa acoplada, louça branca")
lavatorio("HID-LOU-003", "Lavatório de louça com coluna e torneira")
lavatorio_inox("HID-LOU-007", "Lavatório de aço inox de parede, cuba 50 x 40 cm, com torneira e sifão")
quadro("ELE-QDR-001", "Quadro de distribuição de embutir em PVC para 12 disjuntores")
result = {"exportados": [(f["codigo"], f["triangulos"], f["kb_lod0"], f["dimensoes_m"]) for f in out]}
