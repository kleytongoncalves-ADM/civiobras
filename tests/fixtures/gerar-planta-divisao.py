from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4, landscape
# Sala e cozinha no mesmo espaço (sem parede entre elas), com as áreas escritas; quarto ao lado. Escala 1:50.
s = 72/0.0254/50
c = canvas.Canvas("planta-divisao.pdf", pagesize=landscape(A4))
W,H = landscape(A4)
ox, oy = 100, 200
def P(x,y): return ox + x*s, oy + y*s
def parede(x0,y0,x1,y1):
    c.setFillGray(0); x,y = P(min(x0,x1),min(y0,y1)); c.rect(x,y,abs(x1-x0)*s,abs(y1-y0)*s,stroke=0,fill=1)
e=0.15
# contorno 11 x 4 m
parede(0,0,11,e); parede(0,4-e,11,4); parede(0,0,e,4); parede(11-e,0,11,4)
# parede entre o espaço sala+cozinha e o quarto, em x=8
parede(8,e,8+e,4-e)
c.setFillGray(0)
c.setFont("Helvetica-Bold",9)
c.drawCentredString(*P(2.4,2.1),"SALA"); c.setFont("Helvetica",8); c.drawCentredString(*P(2.4,1.8),"17,20 m²")
c.setFont("Helvetica-Bold",9); c.drawCentredString(*P(6.4,2.1),"COZINHA"); c.setFont("Helvetica",8); c.drawCentredString(*P(6.4,1.8),"11,30 m²")
c.setFont("Helvetica-Bold",9); c.drawCentredString(*P(9.5,2.1),"QUARTO"); c.setFont("Helvetica",8); c.drawCentredString(*P(9.5,1.8),"10,18 m²")
c.setLineWidth(0.3)
def cota(a,b,txt,dy):
    (x0,y0),(x1,y1)=P(*a),P(*b); c.line(x0,y0,x1,y1); c.line(x0,y0-3,x0,y0+3); c.line(x1,y1-3,x1,y1+3); c.drawCentredString((x0+x1)/2,y0+dy,txt)
cota((0,-0.6),(11,-0.6),"11,00",3)
cota((0,-1.2),(8,-1.2),"8,00",3)
c.saveState(); c.translate(*P(-0.6,0)); c.rotate(90); c.line(0,0,4*s,0); c.line(0,-3,0,3); c.line(4*s,-3,4*s,3); c.drawCentredString(2*s,3,"4,00"); c.restoreState()
c.setFont("Helvetica-Bold",12); c.drawString(60, H-60, "PLANTA BAIXA - ESCALA 1:50")
c.showPage()
# Folha 2: sala de reunião com a frente de vidro (caixilho em três linhas finas) aberta para o salão.
c.setFont("Helvetica",8)
parede(0,0,10,e); parede(0,4-e,10,4); parede(0,0,e,4); parede(10-e,0,10,4)
parede(6,2,6+e,4-e)            # parede lateral da sala de reunião
c.setLineWidth(0.25)
for dy in (0.0, 0.05, 0.10):   # vidro de 6,15 a 10-e, em y = 2,0
    c.line(*P(6+e, 2+dy), *P(10-e, 2+dy))
c.setFont("Helvetica-Bold",9); c.drawCentredString(*P(8,3.1),"REUNIÃO"); c.setFont("Helvetica",8); c.drawCentredString(*P(8,2.8),"6,57 m²")
c.setFont("Helvetica-Bold",9); c.drawCentredString(*P(3,1.2),"SALÃO"); c.setFont("Helvetica",8); c.drawCentredString(*P(3,0.9),"30,17 m²")
c.setLineWidth(0.3)
cota((0,-0.6),(10,-0.6),"10,00",3)
cota((0,-1.2),(6,-1.2),"6,00",3)
c.setFont("Helvetica-Bold",12); c.drawString(60, H-60, "PLANTA BAIXA - ESCALA 1:50")
c.showPage(); c.save()
