# Detector de apoio e interpenetração de peças em GLB (roda com python3.13 + bpy 5.3.1).
# Uso: python3.13 detector.py saida.json arquivo1.glb arquivo2.glb ...
# Os GLB do site vêm com Draco, que o bpy do pip não lê: confira os da pasta saida do Blender (sem compressão)
# ou descomprima antes com gltf-transform. Tolerâncias: contato 4 mm, entrada 4 mm, apoio de peça mole 6 mm.
# Regras: (1) toda peça precisa estar ligada ao chão (z=0) ou à parede do fundo (quando declarada) por uma cadeia
# de contatos de até TOL_CONTATO; (2) peça mole (travesseiro, almofada, edredom, colchão, assento) tem de ter a
# face de baixo apoiada (>=60% dos pontos de baixo com superfície a até 6 mm); (3) nenhuma peça pode entrar em
# outra mais de TOL_PEN (medido pelos vértices de uma que ficam dentro da outra).
import bpy, bmesh, sys, json, re
from mathutils import Vector
from mathutils.bvhtree import BVHTree
TOL_CONTATO, TOL_PEN, TOL_MOLE = 0.004, 0.004, 0.006
MOLE = re.compile(r"travesseiro|MOB-REF-007_assento|edredom(?!_aba)|colchao", re.I)  # abas do edredom pendem do tampo
PAREDE = re.compile(r"chuveiro|registro|torneira_canopla|torneira$", re.I)  # peças fixadas na parede do fundo
IGNORAR = re.compile(r"_agua$", re.I)  # água parada no sifão: fluido, não peça
# Encaixes de fabricação: (padrão A, padrão B, profundidade máxima em m). Fora disso, entrar uma peça na outra é erro.
ENCAIXES = [
    (r"vidro", r"perfil|trilho", 0.010),                  # vidro preso no perfil U
    (r"visor", r"porta_aro", 0.012),                      # visor da máquina no aro
    (r"abajur_haste", r"abajur_cupula", 0.20),            # haste entra na cúpula aberta
    (r"HID-LOU-001_(bacia|coluna|mesa)", r"HID-LOU-001_(bacia|coluna|mesa)", 0.10),  # uma peça só de louça
    (r"HID-LOU-003_(coluna)", r"HID-LOU-003_lavatorio", 0.02),  # lavatório assentado no encaixe da coluna
    (r"engate|registro|porca|sifao|valvula", r"engate|registro|porca|sifao|valvula|canopla", 0.016),  # roscas
    (r"_t_|torneira", r"_t_|torneira", 0.30),             # torneira: peça fundida única
    (r"cuba$", r"espelho", 0.015),                        # espelho soldado na cuba
    (r"botao", r"painel", 0.005),
    (r"trilho", r"perfil", 0.010),
    (r"braco|registro$", r"canopla", 0.010),             # cano passa pela canopla até a parede
    (r"retrovisor_haste", r"cabine|carroceria|retrovisor", 0.025),  # base do retrovisor embutida na porta
    (r"suspensao", r"carroceria|pneu|roda", 0.02),       # cubo encaixado na roda e na carroceria                       # trilho encaixado no perfil de canto
    (r"ladrao", r"lavatorio", 0.008),                    # furo do ladrão (disco escuro) na louça
    (r"mao_francesa", r"mao_francesa", 0.010),           # mão-francesa soldada
    (r"dobradica", r"dobradica", 0.010),                         # haste do botão no furo do painel
    (r"carroceria|cabine|teto|coluna_b", r"carroceria|cabine|teto|coluna_b", 0.70),  # carroceria: casca única
    (r"farol|lanterna|grade", r"carroceria", 0.11),       # faróis e lanternas embutidos na carroceria
    (r"parachoque", r"carroceria", 0.13),                 # para-choque envolve a ponta da carroceria
]
def encaixe(a, b, pen):
    for pa, pb, mx in ENCAIXES:
        if ((re.search(pa, a) and re.search(pb, b)) or (re.search(pa, b) and re.search(pb, a))) and pen <= mx: return True
    return False

def carregar(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    dg = bpy.context.evaluated_depsgraph_get()
    pecas = []
    for o in bpy.context.scene.objects:
        if o.type != "MESH" or not o.visible_get() or IGNORAR.search(o.name): continue
        me = o.evaluated_get(dg).to_mesh()
        bm = bmesh.new(); bm.from_mesh(me); bm.transform(o.matrix_world); bmesh.ops.triangulate(bm, faces=bm.faces[:])
        bm.verts.ensure_lookup_table(); bm.normal_update()
        verts = [v.co.copy() for v in bm.verts]
        # pontos de amostra: vértices + centros dos triângulos (malha grosseira de caixa tem poucos vértices)
        amostras = verts + [f.calc_center_median() for f in bm.faces]
        pecas.append({"nome": o.name, "bvh": BVHTree.FromBMesh(bm), "verts": verts, "amostras": amostras,
                      "min": Vector([min(v[i] for v in verts) for i in range(3)]), "max": Vector([max(v[i] for v in verts) for i in range(3)])})
        bm.free()
    return pecas

DIRS = [Vector((0.577, 0.5773, 0.5775)).normalized(), Vector((-0.31, 0.83, -0.46)).normalized(), Vector((0.71, -0.42, 0.56)).normalized()]
def cruzamentos(p, d, bvh):
    n, o = 0, p.copy()
    for _ in range(64):
        hit = bvh.ray_cast(o, d, 50)
        if hit[0] is None: break
        n += 1; o = hit[0] + d * 1e-5
    return n
def dentro(p, bvh):
    """Profundidade do ponto dentro do sólido (0 se fora): paridade de cruzamentos em 3 direções, maioria."""
    loc, nrm, _, dist = bvh.find_nearest(p)
    if loc is None or dist < 1e-4: return 0.0
    votos = sum(cruzamentos(p, d, bvh) % 2 for d in DIRS)
    return dist if votos >= 2 else 0.0

def analisar(path):
    pecas = carregar(path)
    if not pecas: return {"arquivo": path, "erro": "sem malhas"}
    gmin = min(p["min"].z for p in pecas)
    ymax = max(p["max"].y for p in pecas)  # fundo (parede) no +Y do Blender
    problemas = []
    n = len(pecas)
    viz = {i: set() for i in range(n)}
    def bbox_perto(a, b, t):
        return all(a["min"][k] - t <= b["max"][k] and b["min"][k] - t <= a["max"][k] for k in range(3))
    for i in range(n):
        for j in range(i + 1, n):
            a, b = pecas[i], pecas[j]
            if not bbox_perto(a, b, TOL_CONTATO): continue
            # contato: menor distância entre amostras de uma e a superfície da outra
            d = min(min(b["bvh"].find_nearest(v)[3] for v in a["amostras"]), min(a["bvh"].find_nearest(v)[3] for v in b["amostras"]))
            if d <= TOL_CONTATO or a["bvh"].overlap(b["bvh"]): viz[i].add(j); viz[j].add(i)
            # interpenetração
            if a["bvh"].overlap(b["bvh"]) or d == 0:
                pa = max((dentro(v, b["bvh"]) for v in a["amostras"]), default=0)
                pb = max((dentro(v, a["bvh"]) for v in b["amostras"]), default=0)
                pen = max(pa, pb)
                if pen > TOL_PEN and not encaixe(a["nome"], b["nome"], pen):
                    problemas.append({"tipo": "interpenetra", "pecas": [a["nome"], b["nome"]], "profundidade_mm": round(pen * 1000, 1)})
    # ligação ao chão / parede
    na_parede = bool(re.search(r"HID-LOU|MOB-REF-01[68]", path))
    raiz = set(i for i, p in enumerate(pecas) if p["min"].z - gmin <= TOL_CONTATO or (na_parede and ymax - p["max"].y <= TOL_CONTATO))
    vis, pilha = set(raiz), list(raiz)
    while pilha:
        k = pilha.pop()
        for m in viz[k]:
            if m not in vis: vis.add(m); pilha.append(m)
    for i, p in enumerate(pecas):
        if i not in vis:
            problemas.append({"tipo": "solta", "peca": p["nome"], "altura_base_m": round(p["min"].z - gmin, 3)})
    # peças moles apoiadas por baixo
    for i, p in enumerate(pecas):
        if not MOLE.search(p["nome"]) or p["min"].z - gmin <= TOL_CONTATO: continue
        base = [v for v in p["verts"] if v.z <= p["min"].z + 0.004]
        # pontos de baixo da peça: para cada coluna (x, y) o vértice mais baixo
        apoiados = 0; folgas = []
        for v in base:
            melhor = None
            for j, q in enumerate(pecas):
                if j == i: continue
                hit = q["bvh"].ray_cast(v + Vector((0, 0, 0.05)), Vector((0, 0, -1)), 0.5)
                if hit[0] is not None and hit[0].z <= v.z + 0.05:
                    gap = v.z - hit[0].z
                    if melhor is None or abs(gap) < abs(melhor): melhor = gap
            if melhor is None: melhor = v.z - gmin
            folgas.append(melhor)
            if abs(melhor) <= TOL_MOLE: apoiados += 1
        if base and apoiados / len(base) < 0.6:
            problemas.append({"tipo": "mole_sem_apoio", "peca": p["nome"], "apoiados_pct": round(100 * apoiados / len(base)), "folga_max_mm": round(1000 * max(folgas), 1)})
    return {"arquivo": path.split("/")[-1], "pecas": n, "problemas": problemas}

saida = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else sys.argv[1]
args = sys.argv[sys.argv.index("--") + 2:] if "--" in sys.argv else sys.argv[2:]
res = [analisar(a) for a in args]
json.dump(res, open(saida, "w"), ensure_ascii=False, indent=1)
for r in res:
    print(r["arquivo"], r.get("pecas"), len(r.get("problemas", [])))
    for q in r.get("problemas", []): print("   ", q)
