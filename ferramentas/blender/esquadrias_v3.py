# Esquadrias de alumínio e portões de ferro, versão realista: perfis com as larguras reais (linha 25), vidro em rebaixo com
# guarnição de borracha, trilhos, roldanas, fechos e puxadores; lambris em réguas com friso; portões em metalon 50 x 30 com
# barras de 5/8", gonzos, ferrolho e fechadura. Mantém as medidas nominais usadas pelo site.
import os
COLNAME = "09_ESQ"
exec(open(os.path.join(os.path.expanduser("~"), "Documents", "CiviObras 3D", "scripts", "comum.py"), encoding="utf-8").read())
CODES = ("ESQ-PAL-001", "ESQ-PAL-002", "ESQ-PAL-004", "ESQ-PAL-005", "ESQ-JAN-001", "ESQ-JAN-002", "ESQ-JAN-003", "ESQ-JAN-010", "ESQ-PFE-002", "ESQ-PFE-005")
for o in [o for o in O if o.name.startswith(CODES)]: O.remove(o)
Y = 18.5; X[0] = 0.0
mat("concreto")

def _bsdf(m): return [nd for nd in m.node_tree.nodes if nd.type == "BSDF_PRINCIPLED"][0]
ALU = metal("Alumínio anodizado fosco", (0.80, 0.81, 0.82), 0.38)
BR = liso("Alumínio com pintura eletrostática branca", (0.93, 0.93, 0.92), 0.36)
CRO = metal("Cromado", (0.92, 0.92, 0.94), 0.07); INOX = metal("Aço inox escovado", (0.78, 0.79, 0.8), 0.25)
FER = liso("Ferro com esmalte sintético grafite", (0.075, 0.08, 0.085), 0.36)
GAL = metal("Aço galvanizado", (0.62, 0.64, 0.66), 0.45)
FUR = liso("Furo escuro", (0.02, 0.02, 0.02), 0.9); BOR = liso("Borracha de vedação", (0.03, 0.03, 0.03), 0.8)
NYL = liso("Náilon preto", (0.04, 0.04, 0.045), 0.5)
def _vidro(nome, cor, alfa, rug):
    m = liso(nome, cor, rug); _bsdf(m).inputs["Alpha"].default_value = alfa
    try: m.surface_render_method = "BLENDED"
    except Exception: pass
    return m
VD = _vidro("Vidro liso incolor", (0.80, 0.90, 0.90), 0.22, 0.04)
VB = _vidro("Vidro mini-boreal", (0.86, 0.93, 0.92), 0.62, 0.32)

def T(pre, nome, x0, x1, y0, y1, z0, z1, m, bevel=0.0015):
    o = box(f"{pre}_{nome}", x1 - x0, y1 - y0, z1 - z0, "concreto", bevel=min(bevel, 0.45 * min(x1 - x0, y1 - y0, z1 - z0)), loc=((x0 + x1) / 2, (y0 + y1) / 2, z0), coll=C)
    return pm(o, m)
def cil(nome, r, h, m, loc, axis="Y", seg=16, bevel=0.001):
    i = "XYZ".index(axis); l = list(loc); l[i] -= h / 2
    return pm(cyl(nome, r, h, "concreto", seg=seg, bevel=bevel, loc=tuple(l), axis=axis, coll=C), m)
def assar(o, M):
    o.data.transform(M @ Matrix.Translation(o.location)); o.location = (0, 0, 0)
def quadro(pre, nome, x0, x1, z0, z1, w, y0, y1, m, wb=None, bevel=0.0015):
    """Quadro de perfil: montantes inteiros e travessas entre eles (wb = altura da travessa de baixo)."""
    wb = wb or w
    return [T(pre, nome + "_e", x0, x0 + w, y0, y1, z0, z1, m, bevel), T(pre, nome + "_d", x1 - w, x1, y0, y1, z0, z1, m, bevel),
            T(pre, nome + "_b", x0 + w, x1 - w, y0, y1, z0, z0 + wb, m, bevel), T(pre, nome + "_c", x0 + w, x1 - w, y0, y1, z1 - w, z1, m, bevel)]
def envidracado(pre, x0, x1, z0, z1, ym, vd=VD, esp=0.004):
    """Vidro no vão livre x0..x1 / z0..z1 com a guarnição de borracha aparente nas duas faces."""
    p = [T(pre, "vidro", x0 - 0.006, x1 + 0.006, ym - esp / 2, ym + esp / 2, z0 - 0.006, z1 + 0.006, vd, 0)]
    g = 0.005
    for s in (-1, 1):
        ya, yb = (ym + esp / 2, ym + esp / 2 + 0.004) if s > 0 else (ym - esp / 2 - 0.004, ym - esp / 2)
        p += [T(pre, f"guarn_b{s}", x0, x1, ya, yb, z0, z0 + g, BOR, 0), T(pre, f"guarn_c{s}", x0, x1, ya, yb, z1 - g, z1, BOR, 0),
              T(pre, f"guarn_e{s}", x0, x0 + g, ya, yb, z0 + g, z1 - g, BOR, 0), T(pre, f"guarn_d{s}", x1 - g, x1, ya, yb, z0 + g, z1 - g, BOR, 0)]
    return p
def folha_vidro(pre, x0, x1, z0, z1, y0, y1, w, m, vd=VD, wb=None, travessas=()):
    p = quadro(pre, "quadro", x0, x1, z0, z1, w, y0, y1, m, wb); ym = (y0 + y1) / 2; zs = [z0 + (wb or w)] + [z for z in travessas] + [z1 - w]
    for i, zt in enumerate(travessas): p.append(T(pre, f"travessa{i}", x0 + w, x1 - w, y0, y1, zt - w / 2, zt + w / 2, m))
    for i in range(len(zs) - 1):
        a = zs[i] + (w / 2 if i else 0); b = zs[i + 1] - (w / 2 if i < len(zs) - 2 else 0)
        p += envidracado(f"{pre}_v{i}", x0 + w, x1 - w, a, b, ym, vd)
    return p
def lambri(pre, x0, x1, z0, z1, y0, y1, m, passo=0.09, eixo="Z"):
    """Réguas de lambri com friso entre elas, sobre um fundo recuado."""
    ym = (y0 + y1) / 2; p = [T(pre, "lambri_fundo", x0, x1, ym - 0.003, ym + 0.003, z0, z1, m, 0)]
    if eixo == "Z":
        n = max(1, round((z1 - z0) / passo)); h = (z1 - z0) / n
        for i in range(n): p.append(T(pre, f"regua{i}", x0, x1, y0, y1, z0 + i * h + 0.0015, z0 + (i + 1) * h - 0.0015, m, 0.0025))
    else:
        n = max(1, round((x1 - x0) / passo)); h = (x1 - x0) / n
        for i in range(n): p.append(T(pre, f"regua{i}", x0 + i * h + 0.0015, x0 + (i + 1) * h - 0.0015, y0, y1, z0, z1, m, 0.0025))
    return p
def macaneta(pre, x, z, yf, sent, m=CRO, chave=True):
    p = []
    for s in (-1, 1):
        y = s * yf
        p += [T(pre, f"espelho{s}", x - 0.02, x + 0.02, min(y, y + s * 0.006), max(y, y + s * 0.006), z - 0.12, z + 0.05, m, 0.003), cil(f"{pre}_pescoco{s}", 0.009, 0.04, m, (x, y + s * 0.026, z)),
              T(pre, f"alavanca{s}", min(x, x + sent * 0.12), max(x, x + sent * 0.12), min(y + s * 0.038, y + s * 0.054), max(y + s * 0.038, y + s * 0.054), z - 0.008, z + 0.008, m, 0.006)]
        if chave: p.append(cil(f"{pre}_cilindro{s}", 0.008, 0.004, INOX, (x, y + s * 0.008, z - 0.08)))
    return p
def dobradicas(pre, x, y, zs, m=INOX, h=0.09):
    p = []
    for i, z in enumerate(zs):
        p += [T(pre, f"dobradica{i}_aba", x - 0.014, x + 0.014, y - 0.0015, y + 0.0015, z - h / 2, z + h / 2, m, 0.001), cil(f"{pre}_dobradica{i}_pino", 0.0055, h + 0.006, m, (x, y - 0.0055, z), "Z", 10)]
    return p
def concha(pre, x, z, y, s, m=ALU, h=0.11):
    """Puxador concha embutido na face y (s = lado para onde olha)."""
    return [T(pre, f"concha{s}", x - 0.014, x + 0.014, min(y, y + s * 0.0015), max(y, y + s * 0.0015), z - h / 2, z + h / 2, m, 0),
            T(pre, f"concha_fundo{s}", x - 0.009, x + 0.009, min(y + s * 0.0005, y + s * 0.002), max(y + s * 0.0005, y + s * 0.002), z - h / 2 + 0.008, z + h / 2 - 0.008, FUR, 0)]
def ficha(nm, **k): d = {"nome": nm, "classe": "peca_media", "unidade": "m²", "animacao": "C"}; d.update(k); return d

# ---- porta de alumínio de abrir com lambri, branca (vão 80 x 210)
def porta_al_abrir(code, nm, L=0.8, H=2.1):
    e, pr = 0.04, 0.07
    p = [T(code, "marco_e", -L / 2 - e, -L / 2, -pr / 2, pr / 2, 0, H + e, BR), T(code, "marco_d", L / 2, L / 2 + e, -pr / 2, pr / 2, 0, H + e, BR), T(code, "marco_c", -L / 2, L / 2, -pr / 2, pr / 2, H, H + e, BR)]
    yb = 0.017  # batedor do marco com a borracha
    p += [T(code, "batedor_e", -L / 2, -L / 2 + 0.012, yb, pr / 2, 0, H, BR, 0.001), T(code, "batedor_d", L / 2 - 0.012, L / 2, yb, pr / 2, 0, H, BR, 0.001), T(code, "batedor_c", -L / 2 + 0.012, L / 2 - 0.012, yb, pr / 2, H - 0.012, H, BR, 0.001),
          T(code, "borracha_e", -L / 2, -L / 2 + 0.012, yb - 0.003, yb, 0.008, H, BOR, 0), T(code, "borracha_d", L / 2 - 0.012, L / 2, yb - 0.003, yb, 0.008, H, BOR, 0)]
    x0, x1, z0, z1, w = -L / 2 + 0.004, L / 2 - 0.004, 0.008, H - 0.004, 0.065
    p += quadro(code + "_folha", "quadro", x0, x1, z0, z1, w, -0.014, 0.014, BR, 0.10)
    p += lambri(code + "_folha", x0 + w, x1 - w, z0 + 0.10, z1 - w, -0.009, 0.009, BR)
    p += macaneta(code, L / 2 - 0.004 - w / 2, 1.05, 0.014, -1) + dobradicas(code, -L / 2 + 0.001, -0.014, (0.22, 1.05, 1.88), BR)
    p.append(T(code, "testa", L / 2 - 0.0045, L / 2 - 0.0035, -0.01, 0.01, 0.93, 1.13, INOX, 0))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)

# ---- porta de correr de alumínio com vidro, duas folhas (vão 160 x 210)
def porta_al_correr(code, nm, L=1.6, H=2.1):
    e, pr = 0.04, 0.09
    p = quadro(code, "marco", -L / 2 - e, L / 2 + e, 0, H + e, e, -pr / 2, pr / 2, ALU, 0.022)
    lf = L / 2 + 0.025; zf0, zf1 = 0.03, H - 0.006
    for i, (xa, ya) in enumerate(((-L / 2 + 0.003, -0.034), (L / 2 - 0.003 - lf, 0.004))):
        pre = f"{code}_folha{i}"; p += folha_vidro(pre, xa, xa + lf, zf0, zf1, ya, ya + 0.03, 0.055, ALU, VD, 0.085, (1.0,))
        xp = xa + lf - 0.0275 if i == 0 else xa + 0.0275
        p += concha(pre, xp, 1.05, ya, -1) + concha(pre, xp, 1.05, ya + 0.03, 1)
        for k, xr in enumerate((xa + 0.1, xa + lf - 0.1)): p.append(cil(f"{pre}_roldana{k}", 0.012, 0.008, NYL, (xr, ya + 0.015, zf0 - 0.004), "Y", 12))
    for k, ya in enumerate((-0.019, 0.019)):
        p.append(T(code, f"trilho{k}", -L / 2, L / 2, ya - 0.003, ya + 0.003, 0.022, 0.032, ALU, 0.001))
        p.append(T(code, f"guia_sup{k}", -L / 2, L / 2, ya - 0.019, ya + 0.019, H - 0.004, H, ALU, 0.0005))
    p.append(T(code, "fecho", -0.012, 0.012, -0.042, -0.034, 0.98, 1.12, INOX, 0.003))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.5)

# ---- janelas de alumínio
def marco_janela(code, L, H, pr, e, m=ALU):
    p = quadro(code, "marco", -L / 2, L / 2, 0, H, e, -pr / 2, pr / 2, m)
    p.append(T(code, "pingadeira", -L / 2 + e, L / 2 - e, -pr / 2, -pr / 2 + 0.02, e, e + 0.006, m, 0.001))
    return p
def janela_al_correr(code, nm, L=1.2, H=1.0):
    pr, e = 0.08, 0.03; p = marco_janela(code, L, H, pr, e); lf = (L - 2 * e) / 2 + 0.018
    for i, (xa, ya) in enumerate(((-L / 2 + e + 0.002, -0.028), (L / 2 - e - 0.002 - lf, 0.003))):
        pre = f"{code}_folha{i}"; p += folha_vidro(pre, xa, xa + lf, e + 0.012, H - e - 0.004, ya, ya + 0.025, 0.036, ALU)
        xp = xa + lf - 0.018 if i == 0 else xa + 0.018
        p += concha(pre, xp, H / 2, ya, -1, ALU, 0.09) + concha(pre, xp, H / 2, ya + 0.025, 1, ALU, 0.09)
    for k, ya in enumerate((-0.0155, 0.0155)): p.append(T(code, f"trilho{k}", -L / 2 + e, L / 2 - e, ya - 0.0025, ya + 0.0025, e, e + 0.012, ALU, 0.0008))
    for k, xx in enumerate((-L / 4, L / 4)): p.append(T(code, f"dreno{k}", xx - 0.012, xx + 0.012, -pr / 2 - 0.0005, -pr / 2 + 0.001, 0.009, 0.014, FUR, 0))
    p.append(T(code, "fecho", -0.01, 0.01, -0.036, -0.028, H / 2 - 0.04, H / 2 + 0.04, NYL, 0.003))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)
def janela_al_abrir(code, nm, L=1.0, H=1.0):
    pr, e = 0.07, 0.03; p = marco_janela(code, L, H, pr, e); lf = (L - 2 * e) / 2 - 0.0015
    for i, xa in enumerate((-L / 2 + e + 0.001, 0.0005)):
        pre = f"{code}_folha{i}"; p += folha_vidro(pre, xa, xa + lf, e + 0.003, H - e - 0.003, -0.016, 0.012, 0.042, ALU)
        p += dobradicas(pre, xa if i == 0 else xa + lf, -0.016, (e + 0.12, H - e - 0.12), ALU, 0.07)
    p += [T(code, "mata_junta", -0.012, 0.012, -0.022, -0.016, e + 0.003, H - e - 0.003, ALU, 0.002),
          T(code, "fecho_base", -0.011, 0.011, -0.03, -0.022, H / 2 - 0.035, H / 2 + 0.035, ALU, 0.003), T(code, "fecho_punho", -0.007, 0.007, -0.05, -0.03, H / 2 - 0.007, H / 2 + 0.065, ALU, 0.004)]
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)
def janela_al_basculante(code, nm, L=0.6, H=0.4, n=3):
    pr, e = 0.08, 0.028; p = marco_janela(code, L, H, pr, e); hp = (H - 2 * e) / n; ang = math.radians(30)
    for i in range(n):
        zc = e + hp * (i + 0.5); pre = f"{code}_palheta{i}"
        pc = quadro(pre, "quadro", -L / 2 + e + 0.003, L / 2 - e - 0.003, -hp / 2 + 0.002, hp / 2 - 0.002, 0.014, -0.008, 0.008, ALU, None, 0.001)
        pc.append(T(pre, "vidro", -L / 2 + e + 0.013, L / 2 - e - 0.013, -0.002, 0.002, -hp / 2 + 0.012, hp / 2 - 0.012, VB, 0))
        for s in (-1, 1): pc.append(cil(f"{pre}_pivo{s}", 0.004, 0.006, INOX, (s * (L / 2 - e - 0.001), 0, 0), "X", 8, 0.0005))
        for o in pc: assar(o, Matrix.Translation((0, 0, zc)) @ Matrix.Rotation(-ang, 4, "X"))
        p += pc
    p.append(T(code, "haste", L / 2 - e - 0.014, L / 2 - e - 0.008, 0.01, 0.016, e + 0.03, H - e - 0.03, ALU, 0.001))
    p.append(T(code, "alavanca", L / 2 - e - 0.018, L / 2 - e - 0.004, 0.016, 0.039, e + 0.03, e + 0.042, NYL, 0.003))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)
def janela_al_maximar(code, nm, L=0.6, H=0.6):
    pr, e = 0.075, 0.03; p = marco_janela(code, L, H, pr, e); ang = math.radians(10); hf = H - 2 * e - 0.006
    pre = code + "_folha"; pc = folha_vidro(pre, -L / 2 + e + 0.003, L / 2 - e - 0.003, -hf, 0, -0.014, 0.014, 0.04, ALU, VB)
    pc += [T(pre, "fecho_base", -0.03, 0.03, 0.014, 0.02, -hf + 0.01, -hf + 0.03, ALU, 0.002), T(pre, "fecho_punho", -0.008, 0.008, 0.02, 0.034, -hf + 0.012, -hf + 0.085, NYL, 0.004)]
    for o in pc: assar(o, Matrix.Translation((0, -0.006, H - e - 0.003)) @ Matrix.Rotation(-ang, 4, "X"))
    p += pc
    for s in (-1, 1):  # braço articulado de inox nas laterais
        xa = s * (L / 2 - e) - (0.003 if s > 0 else 0); p.append(T(code, f"braco{s}", xa, xa + 0.003, -0.034, -0.002, e + 0.06, e + 0.074, INOX, 0.0005))
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.4)

# ---- portões
def gonzos(pre, x, zs, m):
    p = []
    for i, z in enumerate(zs): p += [cil(f"{pre}_gonzo{i}", 0.011, 0.07, m, (x, 0, z), "Z", 12), cil(f"{pre}_gonzo{i}_pino", 0.006, 0.09, GAL, (x, 0, z), "Z", 8, 0.0005)]
    return p
def ferragens_portao(code, H, m, z0):
    """Fechadura de sobrepor com maçaneta, puxador e ferrolho de chão na folha que fica travada."""
    p = [T(code, "fechadura", 0.006, 0.076, -0.03, 0.03, 0.98, 1.12, m, 0.003)] + macaneta(code + "_fech", 0.04, 1.06, 0.03, 1, CRO)
    p += [T(code, "batedor", -0.012, 0.004, -0.0285, -0.0225, z0, H, m, 0.001)]
    p += [cil(code + "_ferrolho", 0.007, 0.34, GAL, (-0.06, -0.022, z0 + 0.13), "Z", 10), T(code, "ferrolho_guia0", -0.072, -0.048, -0.031, -0.015, z0 + 0.06, z0 + 0.085, m, 0.002),
          T(code, "ferrolho_guia1", -0.072, -0.048, -0.031, -0.015, z0 + 0.2, z0 + 0.225, m, 0.002), T(code, "ferrolho_pega", -0.066, -0.054, -0.05, -0.022, z0 + 0.27, z0 + 0.282, GAL, 0.003)]
    return p
def folha_grade(pre, x0, x1, z0, z1, m, chapa=0.0, ty=0.015):
    """Folha em metalon 50 x 30 com barras quadradas de 5/8" a cada ~11,5 cm; chapa = altura fechada em chapa na parte de baixo."""
    w = 0.05; p = quadro(pre, "quadro", x0, x1, z0, z1, w, -ty, ty, m, None, 0.003)
    zm = z0 + chapa if chapa else (z0 + z1) / 2
    p.append(T(pre, "travessa", x0 + w, x1 - w, -ty + 0.002, ty - 0.002, zm - 0.02, zm + 0.02, m, 0.003))
    n = max(1, round((x1 - x0 - 2 * w) / 0.115)); passo = (x1 - x0 - 2 * w) / n
    for i in range(1, n): xb = x0 + w + i * passo; p.append(T(pre, f"barra{i}", xb - 0.008, xb + 0.008, -0.008, 0.008, (zm + 0.02) if chapa else z0 + w, z1 - w, m, 0.0015))
    if chapa:
        p.append(T(pre, "chapa", x0 + w, x1 - w, -0.002, 0.002, z0 + w, zm - 0.02, m, 0))
        for k in range(1, 3): xr = x0 + w + (x1 - x0 - 2 * w) * k / 3; p.append(T(pre, f"reforco{k}", xr - 0.015, xr + 0.015, -0.012, -0.002, z0 + w, zm - 0.02, m, 0.002))
    return p
def folha_lambri(pre, x0, x1, z0, z1, m, ty=0.02):
    w = 0.06; p = quadro(pre, "quadro", x0, x1, z0, z1, w, -ty, ty, m, 0.08, 0.003)
    return p + lambri(pre, x0 + w, x1 - w, z0 + 0.08, z1 - w, -0.012, 0.012, m, 0.10)
def portao_abrir(code, nm, tipo, L=3.0, H=1.97):
    m = FER if tipo == "ferro" else BR; z0 = 0.05; p = []
    for i, (xa, xb) in enumerate(((-L / 2 + 0.012, -0.004), (0.004, L / 2 - 0.012))):
        pre = f"{code}_folha{i}"; p += folha_grade(pre, xa, xb, z0, H, m) if tipo == "ferro" else folha_lambri(pre, xa, xb, z0, H, m)
        p += gonzos(pre, -L / 2 + 0.011 if i == 0 else L / 2 - 0.011, (z0 + 0.2, (z0 + H) / 2, H - 0.2), m)
    p += ferragens_portao(code, H, m, z0)
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), L + 0.5)
def portao_correr(code, nm, tipo, L=3.0, H=2.0, Lt=3.4):
    m = FER if tipo == "ferro" else BR; z0 = 0.075
    p = folha_grade(code + "_folha", -L / 2, L / 2, z0, H, m, chapa=0.95) if tipo == "ferro" else folha_lambri(code + "_folha", -L / 2, L / 2, z0, H, m)
    # trilho: barra redonda de 5/8" soldada em barra chata chumbada no piso
    p += [T(code, "trilho_base", -Lt / 2, Lt / 2, -0.019, 0.019, 0, 0.005, GAL, 0.001), pm(cyl(code + "_trilho", 0.008, Lt, "concreto", seg=12, bevel=0, loc=(-Lt / 2, 0, 0.013), axis="X", coll=C), GAL)]
    for k, xr in enumerate((-L / 2 + 0.3, L / 2 - 0.3)):
        p += [cil(f"{code}_roldana{k}", 0.04, 0.016, GAL, (xr, 0, 0.058), "Y", 20), cil(f"{code}_roldana{k}_eixo", 0.007, 0.05, GAL, (xr, 0, 0.058), "Y", 8, 0.0005),
              T(code, f"roldana{k}_caixa", xr - 0.06, xr + 0.06, -0.022, 0.022, 0.068, z0 + 0.004, m, 0.002)]
    yt = 0.022 if tipo == "ferro" else 0.022
    p += [T(code, "puxador_base", L / 2 - 0.045, L / 2 - 0.005, -yt - 0.003, -yt + 0.001, 1.0, 1.2, m, 0.001), T(code, "puxador", L / 2 - 0.033, L / 2 - 0.017, -yt - 0.016 if tipo != "ferro" else -0.025, -yt - 0.003, 1.03, 1.17, GAL if tipo == "ferro" else ALU, 0.004),
          T(code, "batente_fim", Lt / 2 - 0.02, Lt / 2, -0.019, 0.019, 0.005, 0.06, GAL, 0.002), T(code, "batente_inicio", -Lt / 2, -Lt / 2 + 0.02, -0.019, 0.019, 0.005, 0.06, GAL, 0.002)]
    return fecha(code, p, ficha(nm, largura_m=L, altura_m=H), Lt + 0.5)

porta_al_abrir("ESQ-PAL-001", "Porta de alumínio de abrir com lambri, 80 x 210 cm, pintura branca")
porta_al_correr("ESQ-PAL-002", "Porta de correr de alumínio com vidro, duas folhas, 160 x 210 cm")
janela_al_correr("ESQ-JAN-001", "Janela de alumínio de correr com vidro, duas folhas, 120 x 100 cm")
janela_al_maximar("ESQ-JAN-002", "Janela de alumínio maxim-ar com vidro mini-boreal, 60 x 60 cm")
janela_al_basculante("ESQ-JAN-003", "Janela basculante de alumínio com três palhetas de vidro, 60 x 40 cm")
janela_al_abrir("ESQ-JAN-010", "Janela de alumínio de abrir com vidro, duas folhas, 100 x 100 cm")
Y = 22.0; X[0] = 0.0
portao_abrir("ESQ-PFE-002", "Portão de ferro de grade com duas folhas de abrir, 300 x 200 cm", "ferro")
portao_correr("ESQ-PFE-005", "Portão de ferro de correr, grade com chapa, 300 x 200 cm, com trilho e roldanas", "ferro")
portao_abrir("ESQ-PAL-004", "Portão de alumínio com lambri, duas folhas de abrir, 300 x 200 cm", "aluminio")
portao_correr("ESQ-PAL-005", "Portão de alumínio com lambri, de correr, 300 x 200 cm, com trilho e roldanas", "aluminio")
result = {"exportados": [(f["codigo"], f["triangulos"], f["kb_lod0"], f["dimensoes_m"]) for f in out]}
