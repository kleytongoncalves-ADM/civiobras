# Planta com paredes em linha dupla no mesmo traço fino dos móveis (cama e bancada também em linha dupla).
# Gera duas versões: sem camadas (o leitor separa pela forma) e com camadas do CAD gravadas no PDF
# (Optional Content: "A-PAREDE" e "A-MOBILIARIO"). Escala 1:50, escrito à mão em PDF puro.
s = 72 / 0.0254 / 50
OX, OY = 120, 140
def P(x, y): return (OX + x * s, OY + y * s)
def ln(a, b): (x0, y0), (x1, y1) = P(*a), P(*b); return f"{x0:.2f} {y0:.2f} m {x1:.2f} {y1:.2f} l S\n"
def caixa(x0, y0, x1, y1): return ln((x0, y0), (x1, y0)) + ln((x1, y0), (x1, y1)) + ln((x1, y1), (x0, y1)) + ln((x0, y1), (x0, y0))
e = 0.15
paredes = ""
# contorno 9 x 6 m em linha dupla, parede interna em x = 5 com porta de 0,80 m (y de 2,0 a 2,8)
paredes += caixa(0, 0, 9, 6) + caixa(e, e, 9 - e, 6 - e)
paredes += ln((5, e), (5, 2.0)) + ln((5.12, e), (5.12, 2.0)) + ln((5, 2.0), (5.12, 2.0))
paredes += ln((5, 2.8), (5, 6 - e)) + ln((5.12, 2.8), (5.12, 6 - e)) + ln((5, 2.8), (5.12, 2.8))
mob = ""
mob += caixa(6.2, 3.2, 7.6, 5.1) + caixa(6.25, 3.25, 7.55, 5.05)       # cama de casal (moldura dupla)
mob += ln((e, 4.0), (2.2, 4.0)) + ln((e, 4.15), (2.2, 4.15)) + ln((2.2, 4.0), (2.2, 4.15))  # bancada encostada na parede
arco = ""
# porta: folha e arco de giro (polilinha) na parede interna
import math
cx, cy, r = 5.12, 2.0, 0.8
pts = [P(cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a))) for a in range(0, 91, 10)]
arco += f"{pts[0][0]:.2f} {pts[0][1]:.2f} m " + " ".join(f"{x:.2f} {y:.2f} l" for x, y in pts[1:]) + " S\n" + ln((cx, cy), (cx + r, cy))
txt = ""
def texto(x, y, t, tam=9):
    X, Y = P(x, y); return f"BT /F1 {tam} Tf {X:.2f} {Y:.2f} Td ({t}) Tj ET\n"
txt += texto(2.0, 2.5, "SALA") + texto(6.5, 1.2, "QUARTO")
cotas = ln((0, -0.6), (9, -0.6)) + ln((0, -0.7), (0, -0.5)) + ln((9, -0.7), (9, -0.5)) + texto(4.3, -0.5, "9,00", 8)
cotas += ln((-0.6, 0), (-0.6, 6)) + ln((-0.7, 0), (-0.5, 0)) + ln((-0.7, 6), (-0.5, 6))
X, Y = P(-0.75, 2.8); cotas += f"BT /F1 8 Tf 0 1 -1 0 {X:.2f} {Y:.2f} Tm (6,00) Tj ET\n"
cotas += f"BT /F1 12 Tf 60 560 Td (PLANTA BAIXA - ESCALA 1:50) Tj ET\n"

def pdf(nome, camadas, semEscala=False):
    pen = "0.25 w 0 G\n"
    if semEscala:
        corpo = pen + paredes + arco + mob + txt
    elif camadas:
        corpo = pen + "/OC /oc1 BDC\n" + paredes + arco + "EMC\n/OC /oc2 BDC\n" + mob + "EMC\n" + txt + cotas
    else:
        corpo = pen + paredes + arco + mob + txt + cotas
    objs = []
    objs.append("<< /Type /Catalog /Pages 2 0 R" + (" /OCProperties << /OCGs [6 0 R 7 0 R] /D << /Order [6 0 R 7 0 R] >> >>" if camadas else "") + " >>")
    objs.append("<< /Type /Pages /Kids [3 0 R] /Count 1 >>")
    props = " /Properties << /oc1 6 0 R /oc2 7 0 R >>" if camadas else ""
    objs.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >>{props} >> >>")
    objs.append(f"<< /Length {len(corpo)} >>\nstream\n{corpo}endstream")
    objs.append("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    if camadas:
        objs.append("<< /Type /OCG /Name (A-PAREDE) >>")
        objs.append("<< /Type /OCG /Name (A-MOBILIARIO) >>")
    out = "%PDF-1.5\n"; offs = []
    for i, o in enumerate(objs, 1):
        offs.append(len(out.encode("latin-1"))); out += f"{i} 0 obj\n{o}\nendobj\n"
    x = len(out.encode("latin-1"))
    out += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n" + "".join(f"{o:010d} 00000 n \n" for o in offs)
    out += f"trailer\n<< /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n"
    open(nome, "wb").write(out.encode("latin-1"))
pdf("planta-traco-fino.pdf", False)
pdf("planta-camadas.pdf", True)
pdf("planta-sem-escala.pdf", False, True)  # sem cotas e sem escala escrita: só as portas
