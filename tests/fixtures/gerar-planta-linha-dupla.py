from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
# Planta com paredes em linha dupla (padrão comum de CAD), escala 1:50, cotas em cm.
s = 72/0.0254/50  # pt por metro em 1:50
c = canvas.Canvas("planta-linha-dupla.pdf", pagesize=A4)
W,H = A4
ox, oy = 90, 250
def P(x,y): return ox + x*s, oy + y*s
def linha(a,b,w=0.5):
    c.setLineWidth(w); c.line(*P(*a),*P(*b))
e=0.15
# Retângulo externo 6 x 4 m, parede interna em x=3.5
for (x0,y0,x1,y1) in [(0,0,6,4)]:
    linha((x0,y0),(x1,y0)); linha((x1,y0),(x1,y1)); linha((x1,y1),(x0,y1)); linha((x0,y1),(x0,y0))
    linha((x0+e,y0+e),(x1-e,y0+e)); linha((x1-e,y0+e),(x1-e,y1-e)); linha((x1-e,y1-e),(x0+e,y1-e)); linha((x0+e,y1-e),(x0+e,y0+e))
linha((3.5,e),(3.5,4-e)); linha((3.65,e),(3.65,4-e))
c.setFont("Helvetica-Bold",9); c.drawCentredString(*P(1.75,2),"SALA"); c.drawCentredString(*P(4.8,2),"QUARTO")
c.setFont("Helvetica",8)
# cotas
linha((0,-0.6),(6,-0.6),0.3); c.drawCentredString(*P(3,-0.5),"600")
linha((-0.6,0),(-0.6,4),0.3)
c.saveState(); c.translate(*P(-0.7,2)); c.rotate(90); c.drawCentredString(0,0,"400"); c.restoreState()
linha((0.15,4.6),(3.5,4.6),0.3); c.drawCentredString(*P(1.8,4.7),"335")
c.setFont("Helvetica-Bold",12); c.drawString(60, H-60, "PLANTA BAIXA - ESCALA 1:50")
c.showPage(); c.save()
