# Prancha com a planta colada como imagem (escaneada) dentro de um carimbo e moldura vetoriais.
# A imagem é a da prancha 01 do acervo escaneado (tests/fixtures/acervo-escaneado/01-Edificacao.pdf),
# extraída com: pdfimages -j 01-Edificacao.pdf planta  (2084 × 1334 px, 150 dpi).
import sys
from reportlab.pdfgen import canvas
img = sys.argv[1] if len(sys.argv) > 1 else "planta.jpg"
W, H = 1100, 780
c = canvas.Canvas("planta-colada.pdf", pagesize=(W, H))
c.drawImage(img, 20, 120, width=2084 * 72 / 150, height=1334 * 72 / 150)
c.setLineWidth(1.2); c.rect(10, 10, W - 20, H - 20)
c.setLineWidth(0.6); c.rect(10, 10, W - 20, 100)
for x in (420, 700, 900): c.line(x, 10, x, 110)
c.setFont("Helvetica-Bold", 11); c.drawString(24, 80, "PREFEITURA - SECRETARIA DE OBRAS")
c.setFont("Helvetica", 9)
c.drawString(24, 60, "PROJETO: RESIDENCIA PADRAO"); c.drawString(24, 44, "ASSUNTO: PLANTA BAIXA")
c.drawString(434, 80, "DESENHO: EQUIPE TECNICA"); c.drawString(434, 60, "DATA: 10/12/2026")
c.drawString(714, 80, "FOLHA"); c.drawString(714, 60, "01/01")
c.drawString(914, 80, "REVISAO"); c.drawString(914, 60, "R00")
c.showPage(); c.save()
