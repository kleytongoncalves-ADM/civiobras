"""Gera um DXF de sobrado (térreo e 1º pavimento lado a lado, corte e fachada), em milímetros, como sai do AutoCAD."""
import sys
L = []
def g(c, v): L.extend([str(c), str(v)])
def linha(cam, x1, y1, x2, y2): g(0, "LINE"); g(8, cam); g(10, x1); g(20, y1); g(30, 0); g(11, x2); g(21, y2); g(31, 0)
def poli(cam, pts, fechado=True):
    g(0, "LWPOLYLINE"); g(8, cam); g(90, len(pts)); g(70, 1 if fechado else 0)
    for x, y in pts: g(10, x); g(20, y)
def ret(cam, x, y, l, p): poli(cam, [(x, y), (x + l, y), (x + l, y + p), (x, y + p)])
def texto(cam, t, x, y, h): g(0, "TEXT"); g(8, cam); g(10, x); g(20, y); g(30, 0); g(40, h); g(1, t)
def mtexto(cam, t, x, y, h): g(0, "MTEXT"); g(8, cam); g(10, x); g(20, y); g(30, 0); g(40, h); g(1, t)
def porta(x, y): g(0, "INSERT"); g(8, "ARQ-ESQUADRIA"); g(2, "PORTA80"); g(10, x); g(20, y)

def planta(ox, titulo, quartos):
    # Eixos das paredes: casa de 8,00 x 10,00 m
    ret("ARQ-PAREDE", ox, 0, 8000, 10000)
    linha("ARQ-PAREDE", ox + 4000, 0, ox + 4000, 10000)
    linha("ARQ-PAREDE", ox, 5000, ox + 8000, 5000)
    if quartos: linha("ARQ-PAREDE", ox + 4000, 7500, ox + 8000, 7500)
    for (x, y, l, p, nome) in ([(0, 0, 4000, 5000, "SALA"), (4000, 0, 4000, 5000, "COZINHA"), (0, 5000, 4000, 5000, "GARAGEM"), (4000, 5000, 4000, 5000, "SERVIÇO")] if not quartos
                               else [(0, 0, 4000, 5000, "QUARTO 1"), (4000, 0, 4000, 5000, "QUARTO 2"), (0, 5000, 4000, 5000, "SUÍTE"), (4000, 5000, 4000, 2500, "BANHO"), (4000, 7500, 4000, 2500, "CIRCULAÇÃO")]):
        ret("ARQ-PISO", ox + x + 75, y + 75, l - 150, p - 150)
        texto("ARQ-TEXTO", nome, ox + x + 800, y + p / 2, 200)
    linha("COTAS", ox, -800, ox + 8000, -800)
    texto("COTAS", "8,00", ox + 3800, -700, 150)
    porta(ox + 1500, 0)
    texto("ARQ-TEXTO", "PROJEÇÃO DA COBERTURA", ox + 500, 9500, 150)
    mtexto("ARQ-TITULO", "{\\fArial;" + titulo + "}\\PESC. 1:50", ox + 1000, -2200, 400)

planta(0, "PLANTA BAIXA - TÉRREO", False)
planta(14000, "PLANTA BAIXA - 1º PAVIMENTO", True)
# Corte AA: perfil com os níveis
ret("ARQ-CORTE", 28000, 0, 8000, 6000); linha("ARQ-CORTE", 28000, 3000, 36000, 3000); linha("ARQ-CORTE", 32000, 0, 32000, 6000)
texto("ARQ-TEXTO", "TÉRREO", 28200, 200, 150); texto("ARQ-TEXTO", "1º PAVIMENTO", 28200, 3200, 150)
mtexto("ARQ-TITULO", "CORTE AA\\PESC. 1:50", 29000, -2200, 400)
# Fachada
ret("ARQ-FACHADA", 40000, 0, 8000, 6500); linha("ARQ-FACHADA", 40000, 3000, 48000, 3000); ret("ARQ-FACHADA", 41000, 800, 1200, 1200)
texto("ARQ-TITULO", "FACHADA FRONTAL", 41000, -2200, 400)

out = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES", *L, "0", "ENDSEC", "0", "EOF"]
sys.stdout.write("\r\n".join(out) + "\r\n")
