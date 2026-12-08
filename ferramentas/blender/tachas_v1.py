# Tachas refletivas de plástico injetado (SICRO 5219612 monodirecional e 5219605 bidirecional), 10 x 10 x 2 cm,
# corpo amarelo trapezoidal com lentes refletivas prismáticas nas faces inclinadas e pino de fixação.
# Origem no centro da base; a face refletiva principal olha para -Y (contra o tráfego).
import os
COLNAME = "08_PAV"
exec(open(os.path.join(os.path.expanduser("~"), "Documents", "CiviObras 3D", "scripts", "comum.py"), encoding="utf-8").read())
for o in [o for o in O if o.name.startswith(("PAV-SIN-005", "PAV-SIN-006"))]: O.remove(o)
Y = 12.0; X[0] = 0.0
AMA = liso("Plástico injetado amarelo", (0.95, 0.68, 0.05), 0.35)
LEN = liso("Lente refletiva âmbar", (1.0, 0.62, 0.06), 0.08); LENB = liso("Lente refletiva branca", (0.95, 0.95, 0.92), 0.08)
for m_ in (LEN, LENB):
    b = [n for n in m_.node_tree.nodes if n.type == "BSDF_PRINCIPLED"][0]
    try: b.inputs["Emission Color"].default_value = (*b.inputs["Base Color"].default_value[:3], 1); b.inputs["Emission Strength"].default_value = 0.25
    except Exception: pass
PRE = liso("Pino preto", (0.05, 0.05, 0.05), 0.6)
def tronco(nome, bx, by, tx, ty, h, m, z0=0.0):
    bm = bmesh.new()
    vb = [bm.verts.new((sx * bx / 2, sy * by / 2, z0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    vt = [bm.verts.new((sx * tx / 2, sy * ty / 2, z0 + h)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(vb[::-1]); bm.faces.new(vt)
    for q in range(4): bm.faces.new((vb[q], vb[(q + 1) % 4], vt[(q + 1) % 4], vt[q]))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.0015, segments=2, affect="EDGES", profile=0.5)
    return _obj(nome, bm, m, C, 40)
def lente(nome, lado, m):
    """Lente na face inclinada: placa fina paralela à face, 1 mm à frente dela."""
    h, w, inc = 0.012, 0.07, math.atan2(0.025, 0.018)  # inclinação da face em relação à vertical
    o = box(nome, w, 0.0015, h, "concreto", bevel=0.0004, loc=(0, 0, -h / 2), coll=C); pm(o, m)
    o.rotation_euler.x = lado * inc
    nz, ny = 0.025 / 0.0308, 0.018 / 0.0308  # normal da face (para fora)
    o.location = (0, lado * (0.0375 + 0.0009 * ny), 0.009 + 0.0009 * nz)
    return o
def tacha(code, nm, bi, sicro):
    p = [tronco(code + "_corpo", 0.10, 0.10, 0.10, 0.05, 0.018, AMA), cyl(code + "_pino", 0.006, 0.03, "concreto", seg=12, bevel=0, loc=(0, 0, -0.03), coll=C)]
    pm(p[-1], PRE)
    p.append(lente(code + "_lente_a", -1, LEN))
    if bi: p.append(lente(code + "_lente_b", 1, LEN))
    return fecha(code, p, {"nome": nm, "classe": "peca_pequena", "unidade": "un", "animacao": "C", "sicro": sicro}, 0.2)
tacha("PAV-SIN-005", "Tacha refletiva bidirecional de plástico injetado, 10 x 10 cm", True, "5219605")
tacha("PAV-SIN-006", "Tacha refletiva monodirecional de plástico injetado, 10 x 10 cm", False, "5219612")
print({"exportados": [(f["codigo"], f["triangulos"], f["kb_lod0"], f["dimensoes_m"]) for f in out]})
