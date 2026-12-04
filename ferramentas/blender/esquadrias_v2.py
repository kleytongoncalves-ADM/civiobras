# Esquadrias de madeira, versão realista: madeira com veio no sentido de cada peça (montantes na vertical, travessas na
# horizontal), batente com rebaixo, guarnições, ferragens completas (maçaneta dos dois lados, roseta, dobradiças com pino)
# e vidro liso. Mantém as medidas nominais usadas pelo site (porta 80 x 210, correr 160 x 210, janelas 120x100, 100x100,
# 60x40 e 60x60).
import os
COLNAME = "09_ESQ"
exec(open(os.path.join(os.path.expanduser("~"), "Documents", "CiviObras 3D", "scripts", "comum.py"), encoding="utf-8").read())
import numpy as np
CODES = ("ESQ-PMD-002", "ESQ-PMD-005", "ESQ-JAN-006", "ESQ-JAN-007", "ESQ-JAN-008", "ESQ-JAN-009")
for o in [o for o in O if o.name.startswith(CODES)]: O.remove(o)
Y = 15.0; X[0] = 0.0
mat("concreto")
rnd = R.Random(11)

def imagem(nome, arr):
    h, w = arr.shape[:2]
    im = bpy.data.images.get(nome) or bpy.data.images.new(nome, w, h, alpha=True)
    im.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel()); im.filepath_raw = os.path.join(MATDIR, nome + ".png"); im.file_format = "PNG"; im.save()
    return im

def tex_madeira(nome, clara, escura, seed, n=512, aneis=26, contraste=1.0):
    """Madeira serrada no sentido do veio (V): linhas de crescimento quase retas, fibras finas e poros."""
    r = np.random.default_rng(seed)
    v, u = np.mgrid[0:n, 0:n].astype(np.float32) / n
    desvio = 0.005 * np.sin(2 * np.pi * (v + 0.3)) + 0.0015 * np.sin(2 * np.pi * (2 * v + u))
    larg = np.cumsum(r.uniform(0.6, 1.4, aneis)); larg = larg / larg[-1]
    x = (u + desvio) % 1.0
    idx = np.searchsorted(larg, x); ini = np.where(idx > 0, larg[np.clip(idx - 1, 0, aneis - 1)], 0.0); fim = larg[np.clip(idx, 0, aneis - 1)]
    t = (x - ini) / (fim - ini + 1e-6)
    anel = t ** 2.2                                             # lenho tardio mais escuro no fim de cada anel
    fibra = r.random((1, n)).astype(np.float32); fibra = np.repeat(fibra, n, 0)
    fibra = (fibra + np.roll(fibra, 1, 1) + np.roll(fibra, -1, 1)) / 3
    poros = (r.random((n, n)) > 0.985).astype(np.float32); poros = np.maximum.reduce([np.roll(poros, k, 0) for k in range(10)])
    tom = 0.42 * anel * contraste + 0.30 * (fibra - 0.5) + 0.10 * poros + 0.06 * (r.random((n, n)) - 0.5)
    tom = np.clip(tom, 0, 1)[..., None]
    img = np.ones((n, n, 4), np.float32); img[..., :3] = np.array(clara) * (1 - tom) + np.array(escura) * tom
    return imagem(nome, img)

def material_imagem(nome, im, rug=0.5, tile=0.5):
    m = bpy.data.materials.get(nome) or bpy.data.materials.new(nome); m.use_nodes = True; nt = m.node_tree
    for nd in [nd for nd in nt.nodes if nd.type not in ("BSDF_PRINCIPLED", "OUTPUT_MATERIAL")]: nt.nodes.remove(nd)
    b = [nd for nd in nt.nodes if nd.type == "BSDF_PRINCIPLED"][0]
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = im; nt.links.new(t.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rug; m["tile_m"] = tile
    return m

MAD = material_imagem("Madeira de lei envernizada", tex_madeira("MAT_madeira-veio-escura_cor", (0.47, 0.29, 0.17), (0.27, 0.15, 0.085), 2, aneis=34), rug=0.38)
FOL = material_imagem("Folha de madeira clara envernizada", tex_madeira("MAT_madeira-veio-clara_cor", (0.72, 0.56, 0.38), (0.56, 0.40, 0.25), 5, aneis=46, contraste=0.6), rug=0.42)
CRO = metal("Cromado", (0.92, 0.92, 0.94), 0.07); INOX = metal("Aço inox escovado", (0.78, 0.79, 0.8), 0.25); LAT = metal("Latão escovado", (0.78, 0.6, 0.28), 0.3)
FUR = liso("Furo escuro", (0.02, 0.02, 0.02), 0.9); BOR = liso("Borracha de vedação", (0.03, 0.03, 0.03), 0.8)
VD = liso("Vidro liso incolor", (0.80, 0.90, 0.90), 0.04)
_b = [nd for nd in VD.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"][0]; _b.inputs["Alpha"].default_value = 0.22
try: VD.surface_render_method = "BLENDED"
except Exception: pass

def veio(o, eixo):
    """UV em metros com o veio (V da textura) correndo no eixo dado; cada peça pega um trecho diferente da tábua."""
    me = o.data
    if not me.uv_layers: me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active.data; t = 0.5; du, dv = rnd.random(), rnd.random(); e = "XYZ".index(eixo)
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i])); outros = [i for i in range(3) if i != ax]
        vi = e if e in outros else outros[1]; ui = [i for i in outros if i != vi][0]
        for li in p.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (co[ui] / t + du, co[vi] / t + dv)
    return o

def T(pre, nome, x0, x1, y0, y1, z0, z1, m, eixo=None, bevel=0.002):
    """Peça por limites; em madeira o veio segue o maior lado (ou o eixo indicado)."""
    o = box(f"{pre}_{nome}", x1 - x0, y1 - y0, z1 - z0, "concreto", bevel=bevel, loc=((x0 + x1) / 2, (y0 + y1) / 2, z0), coll=C); pm(o, m)
    if m in (MAD, FOL):
        d = (x1 - x0, y1 - y0, z1 - z0); veio(o, eixo or "XYZ"[max(range(3), key=lambda i: d[i])])
    return o

def cil(nome, r, h, m, loc, axis="Y", seg=16, bevel=0.001):
    """Cilindro centrado em loc."""
    i = "XYZ".index(axis); l = list(loc); l[i] -= h / 2
    return pm(cyl(nome, r, h, "concreto", seg=seg, bevel=bevel, loc=tuple(l), axis=axis, coll=C), m)

def assar(o, M):
    """Aplica a matriz à malha já com a posição do objeto embutida."""
    o.data.transform(M @ Matrix.Translation(o.location)); o.location = (0, 0, 0)

def moldura(pre, nome, x0, x1, z0, z1, w, y0, y1, m, bevel=0.002):
    """Quadro: montantes inteiros na vertical e travessas entre eles (como a ensambladura real)."""
    return [T(pre, nome + "_e", x0, x0 + w, y0, y1, z0, z1, m, "Z", bevel), T(pre, nome + "_d", x1 - w, x1, y0, y1, z0, z1, m, "Z", bevel),
            T(pre, nome + "_b", x0 + w, x1 - w, y0, y1, z0, z0 + w, m, "X", bevel), T(pre, nome + "_c", x0 + w, x1 - w, y0, y1, z1 - w, z1, m, "X", bevel)]

def macaneta(pre, x, z, yf, sent, m=CRO):
    """Maçaneta de alavanca com roseta redonda e roseta de chave, nas duas faces da folha (yf = meia espessura)."""
    p = []
    for s in (-1, 1):
        y = s * yf
        p += [cil(f"{pre}_roseta{s}", 0.026, 0.008, m, (x, y + s * 0.004, z)), cil(f"{pre}_pescoco{s}", 0.009, 0.045, m, (x, y + s * 0.03, z)),
              T(pre, f"alavanca{s}", min(x, x + sent * 0.125), max(x, x + sent * 0.125), min(y + s * 0.043, y + s * 0.061), max(y + s * 0.043, y + s * 0.061), z - 0.009, z + 0.009, m, None, 0.007),
              cil(f"{pre}_roseta_chave{s}", 0.022, 0.006, m, (x, y + s * 0.003, z - 0.085)), cil(f"{pre}_cilindro{s}", 0.008, 0.004, LAT, (x, y + s * 0.008, z - 0.085))]
    return p

def dobradicas(pre, x, y, zs, m=INOX):
    """Dobradiça de 3 1/2": duas abas e o pino aparente."""
    p = []
    for i, z in enumerate(zs):
        p += [T(pre, f"dobradica{i}_aba", x - 0.016, x + 0.016, y - 0.0015, y + 0.0015, z - 0.045, z + 0.045, m, None, 0.001), cil(f"{pre}_dobradica{i}_pino", 0.006, 0.096, m, (x, y - 0.006, z), "Z", 10)]
    return p

def ficha(nm, **k): d = {"nome": nm, "classe": "peca_media", "unidade": "un", "animacao": "C"}; d.update(k); return d

def batente(code, L, H, e, pr, g, gt, eg=0.012):
    """Batente com rebaixo para a folha e guarnições nas duas faces (g = aba além do batente, gt = aba no topo)."""
    p = [T(code, "batente_e", -L / 2 - e, -L / 2, -pr / 2, pr / 2, 0, H + e, MAD, "Z"), T(code, "batente_d", L / 2, L / 2 + e, -pr / 2, pr / 2, 0, H + e, MAD, "Z"),
         T(code, "batente_c", -L / 2, L / 2, -pr / 2, pr / 2, H, H + e, MAD, "X")]
    for s in (-1, 1):
        y0, y1 = (s * pr / 2, s * (pr / 2 + eg)) if s > 0 else (-(pr / 2 + eg), -pr / 2)
        p += [T(code, f"guarnicao_e{s}", -L / 2 - e - g, -L / 2 - e + 0.008, y0, y1, 0, H + e - 0.008, MAD, "Z", 0.004), T(code, f"guarnicao_d{s}", L / 2 + e - 0.008, L / 2 + e + g, y0, y1, 0, H + e - 0.008, MAD, "Z", 0.004),
              T(code, f"guarnicao_c{s}", -L / 2 - e - g, L / 2 + e + g, y0, y1, H + e - 0.008, H + e + gt, MAD, "X", 0.004)]
    return p

# ---- porta de abrir, folha semioca lisa
def porta_abrir(code, nm, L=0.8, H=2.1):
    e, pr = 0.035, 0.14
    p = batente(code, L, H, e, pr, 0.05, 0.05, 0.010)
    # batedor (rebaixo) onde a folha encosta, com a borracha de vedação
    yb = 0.0175 + 0.002
    p += [T(code, "batedor_e", -L / 2, -L / 2 + 0.012, yb, yb + 0.03, 0, H, MAD, "Z", 0.001), T(code, "batedor_d", L / 2 - 0.012, L / 2, yb, yb + 0.03, 0, H, MAD, "Z", 0.001),
          T(code, "batedor_c", -L / 2 + 0.012, L / 2 - 0.012, yb, yb + 0.03, H - 0.012, H, MAD, "X", 0.001)]
    p.append(T(code, "folha", -L / 2 + 0.003, L / 2 - 0.003, -0.0175, 0.0175, 0.008, H - 0.003, FOL, "Z", 0.002))
    # encabeçamento de madeira maciça nas duas bordas verticais, como nas folhas semiocas
    for s in (-1, 1): p.append(T(code, f"encabeco{s}", s * (L / 2 - 0.003) - (0.004 if s > 0 else 0), s * (L / 2 - 0.003) + (0.004 if s < 0 else 0), -0.0177, 0.0177, 0.008, H - 0.003, MAD, "Z", 0.001))
    p += macaneta(code, L / 2 - 0.06, 1.05, 0.0175, -1) + dobradicas(code, -L / 2 + 0.001, -0.0175, (0.2, 1.05, 1.9))
    p.append(T(code, "testa", L / 2 - 0.0035, L / 2 - 0.0025, -0.011, 0.011, 0.93, 1.13, INOX, None, 0))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)

porta_abrir("ESQ-PMD-002", "Porta de madeira semioca 80 x 210 cm com batente, guarnição e fechadura")

# ---- porta de correr, duas folhas almofadadas, trilho superior embutido na bandeira
def folha_almofadada(pre, x0, x1, y0, y1, z0, z1, n=3):
    w = 0.10; p = moldura(pre, "quadro", x0, x1, z0, z1, w, y0, y1, MAD, 0.003)
    zs = [z0 + w + i * (z1 - z0 - 2 * w) / n for i in range(n + 1)]
    for i in range(1, n): p.append(T(pre, f"travessa{i}", x0 + w, x1 - w, y0, y1, zs[i] - 0.045, zs[i] + 0.045, MAD, "X", 0.003))
    for i in range(n):
        za, zb = zs[i] + (0.045 if i else 0), zs[i + 1] - (0.045 if i < n - 1 else 0); ym = (y0 + y1) / 2
        p.append(T(pre, f"almofada{i}_fundo", x0 + w - 0.006, x1 - w + 0.006, ym - 0.006, ym + 0.006, za - 0.006, zb + 0.006, MAD, "Z", 0))
        p.append(T(pre, f"almofada{i}", x0 + w + 0.03, x1 - w - 0.03, ym - 0.013, ym + 0.013, za + 0.03, zb - 0.03, MAD, "Z", 0.008))
    return p

def porta_correr(code, nm, L=1.6, H=2.1):
    e, pr = 0.04, 0.14
    p = batente(code, L, H, e, pr, 0.065, 0.035, 0.012)
    lf = L / 2 + 0.03
    for i, (xa, ya) in enumerate(((-L / 2 + 0.004, -0.04), (L / 2 - 0.004 - lf, 0.004))):
        pre = f"{code}_folha{i}"; p += folha_almofadada(pre, xa, xa + lf, ya, ya + 0.036, 0.012, H - 0.03)
        xp = xa + lf - 0.05 if i == 0 else xa + 0.05
        for s in (-1, 1):  # puxador concha embutido, nas duas faces
            yy = ya + (0.036 if s > 0 else 0)
            p += [T(pre, f"concha{s}", xp - 0.018, xp + 0.018, min(yy, yy + s * 0.0015), max(yy, yy + s * 0.0015), 0.98, 1.12, LAT, None, 0),
                  T(pre, f"concha_fundo{s}", xp - 0.012, xp + 0.012, min(yy + s * 0.0005, yy + s * 0.002), max(yy + s * 0.0005, yy + s * 0.002), 0.99, 1.11, FUR, None, 0)]
        for k, xr in enumerate((xa + 0.12, xa + lf - 0.12)): p.append(cil(f"{pre}_roldana{k}", 0.014, 0.01, INOX, (xr, ya + 0.018, H - 0.018), "Y", 12))
    p.append(T(code, "trilho", -L / 2, L / 2, -0.05, 0.05, H - 0.012, H, INOX, None, 0.001))
    p.append(T(code, "guia_piso", -0.02, 0.02, -0.045, 0.045, 0, 0.01, INOX, None, 0.001))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.5)

porta_correr("ESQ-PMD-005", "Porta de madeira de correr, duas folhas almofadadas, 160 x 210 cm, com batente e trilho")

# ---- janelas de madeira
def caixilho(pre, x0, x1, z0, z1, y0, y1, w=0.05, pinazio=0):
    """Folha de janela: quadro, vidro de 4 mm em rebaixo com baguete e, se pedido, pinázios horizontais."""
    p = moldura(pre, "quadro", x0, x1, z0, z1, w, y0, y1, MAD, 0.002); ym = (y0 + y1) / 2
    p.append(T(pre, "vidro", x0 + w - 0.008, x1 - w + 0.008, ym - 0.002, ym + 0.002, z0 + w - 0.008, z1 - w + 0.008, VD, None, 0))
    for k, (a, b, c, d) in enumerate(((x0 + w, x1 - w, z0 + w, z0 + w + 0.008), (x0 + w, x1 - w, z1 - w - 0.008, z1 - w))): p.append(T(pre, f"baguete_h{k}", a, b, ym + 0.002, ym + 0.01, c, d, MAD, "X", 0.001))
    for k, xx in enumerate((x0 + w, x1 - w - 0.008)): p.append(T(pre, f"baguete_v{k}", xx, xx + 0.008, ym + 0.002, ym + 0.01, z0 + w + 0.008, z1 - w - 0.008, MAD, "Z", 0.001))
    for i in range(pinazio):
        zp = z0 + (z1 - z0) * (i + 1) / (pinazio + 1); p.append(T(pre, f"pinazio{i}", x0 + w, x1 - w, y0 + 0.004, y1 - 0.004, zp - 0.011, zp + 0.011, MAD, "X", 0.002))
    return p

def marco(code, L, H, pr, e=0.04):
    p = moldura(code, "marco", -L / 2, L / 2, 0, H, e, -pr / 2, pr / 2, MAD, 0.002)
    # pingadeira no peitoril, com caimento para fora
    p.append(T(code, "pingadeira", -L / 2 + e, L / 2 - e, -pr / 2 - 0.0, -pr / 2 + 0.03, e, e + 0.012, MAD, "X", 0.003))
    return p

def janela_correr(code, nm, L=1.2, H=1.0):
    pr = 0.103; e = 0.04; p = marco(code, L, H, pr, e); lf = (L - 2 * e) / 2 + 0.025
    for i, (xa, ya) in enumerate(((-L / 2 + e + 0.002, -0.034), (L / 2 - e - 0.002 - lf, 0.002))):
        pre = f"{code}_folha{i}"; p += caixilho(pre, xa, xa + lf, e + 0.014, H - e - 0.004, ya, ya + 0.032, 0.05, 1)
        xp = xa + lf - 0.025 if i == 0 else xa + 0.025
        p.append(T(pre, "puxador", xp - 0.008, xp + 0.008, ya - 0.012, ya, H / 2 - 0.05, H / 2 + 0.05, LAT, None, 0.004))
    for k, ya in enumerate((-0.018, 0.018)): p.append(T(code, f"trilho{k}", -L / 2 + e, L / 2 - e, ya - 0.004, ya + 0.004, e, e + 0.014, INOX, None, 0.001))
    p.append(cil(code + "_fecho", 0.012, 0.012, LAT, (0, -0.04, H / 2), "Y", 12))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)

def janela_abrir(code, nm, L=1.0, H=1.0):
    pr = 0.10; e = 0.04; p = marco(code, L, H, pr, e); lf = (L - 2 * e) / 2 - 0.002
    for i, xa in enumerate((-L / 2 + e + 0.001, 0.001)):
        pre = f"{code}_folha{i}"; p += caixilho(pre, xa, xa + lf, e + 0.004, H - e - 0.004, -0.02, 0.016, 0.05, 1)
        xd = xa if i == 0 else xa + lf
        p += dobradicas(pre, xd, -0.02, (e + 0.12, H - e - 0.12), LAT)
    # mata-junta na folha da direita e cremona com varão e maçaneta
    p.append(T(code, "mata_junta", -0.016, 0.016, -0.03, -0.02, e + 0.004, H - e - 0.004, MAD, "Z", 0.004))
    p.append(cil(code + "_cremona_varao", 0.005, H - 2 * e - 0.02, LAT, (0, -0.036, H / 2), "Z", 8))
    p += [T(code, "cremona_caixa", -0.014, 0.014, -0.046, -0.03, H / 2 - 0.04, H / 2 + 0.04, LAT, None, 0.003), T(code, "cremona_macaneta", -0.008, 0.008, -0.07, -0.046, H / 2 - 0.008, H / 2 + 0.06, LAT, None, 0.005)]
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)

def janela_basculante(code, nm, L=0.6, H=0.4, n=3):
    pr = 0.09; e = 0.035; p = marco(code, L, H, pr, e); hp = (H - 2 * e) / n; ang = math.radians(28)
    for i in range(n):
        zc = e + hp * (i + 0.5); pre = f"{code}_palheta{i}"
        pc = moldura(pre, "quadro", -L / 2 + e + 0.004, L / 2 - e - 0.004, -hp / 2 + 0.002, hp / 2 - 0.002, 0.022, -0.012, 0.012, MAD, 0.0015)
        pc.append(T(pre, "vidro", -L / 2 + e + 0.02, L / 2 - e - 0.02, -0.002, 0.002, -hp / 2 + 0.018, hp / 2 - 0.018, VD, None, 0))
        for o in pc: assar(o, Matrix.Translation((0, 0, zc)) @ Matrix.Rotation(-ang, 4, "X"))
        p += pc
    p.append(T(code, "haste", L / 2 - e - 0.016, L / 2 - e - 0.008, 0.012, 0.02, e + 0.03, H - e - 0.03, LAT, None, 0.002))
    p.append(T(code, "alavanca", L / 2 - e - 0.02, L / 2 - e - 0.004, 0.02, 0.06, e + 0.03, e + 0.045, LAT, None, 0.004))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)

def janela_maximar(code, nm, L=0.6, H=0.6):
    pr = 0.09; e = 0.035; p = marco(code, L, H, pr, e); ang = math.radians(9)
    pre = code + "_folha"; pc = caixilho(pre, -L / 2 + e + 0.003, L / 2 - e - 0.003, -(H - 2 * e - 0.006), 0, -0.016, 0.016, 0.045)
    pc.append(T(pre, "fecho", -0.035, 0.035, 0.016, 0.03, -(H - 2 * e - 0.006) + 0.012, -(H - 2 * e - 0.006) + 0.03, LAT, None, 0.004))
    for o in pc: assar(o, Matrix.Translation((0, -0.008, H - e - 0.003)) @ Matrix.Rotation(-ang, 4, "X"))
    p += pc
    for s in (-1, 1): p.append(T(code, f"braco{s}", s * (L / 2 - e) - (0.004 if s > 0 else 0), s * (L / 2 - e) + (0.004 if s < 0 else 0), -0.03, -0.004, e + 0.05, e + 0.065, INOX, None, 0.001))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)

janela_correr("ESQ-JAN-006", "Janela de madeira de correr com vidro, duas folhas, 120 x 100 cm")
janela_abrir("ESQ-JAN-007", "Janela de madeira de abrir com vidro, duas folhas, 100 x 100 cm")
janela_basculante("ESQ-JAN-008", "Janela basculante de madeira com três palhetas de vidro, 60 x 40 cm")
janela_maximar("ESQ-JAN-009", "Janela maxim-ar de madeira com vidro, 60 x 60 cm")
result = {"exportados": [(f["codigo"], f["triangulos"], f["kb_lod0"], f["dimensoes_m"]) for f in out]}
