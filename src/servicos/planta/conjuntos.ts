/**
 * Ambientes e conjuntos: a pessoa desenha a área uma vez e o sistema monta os elementos que
 * a obra de verdade tem (piso, paredes, cobertura, portão, louças, acabamentos). Cada peça
 * gerada é um elemento comum: continua editável e tem a própria quantidade no orçamento.
 */
import { FUNDO_DA_LOUCA, rotacaoComFundoPara } from "./loucas";
import type { Ponto } from "./geometria";
import type { Elemento } from "./quantitativos";

export type Frente = "baixo" | "cima" | "esquerda" | "direita";

export type ContextoConjunto = {
  novoId: () => string;
  /** Propriedades padrão (já com as escolhas guardadas na ferramenta) de um item do catálogo. */
  padrao: (item: string) => Record<string, string | number>;
  situacao: Elemento["situacao"];
  /** Trechos retos das paredes que já existem no pavimento (com a posição inicial ao longo da parede), para o cômodo se ligar a elas. */
  paredes?: { id: string; a: Ponto; b: Ponto; inicio: number }[];
  /** Trechos retos dos muros que já existem: a garagem usa o muro existente em vez de levantar outro no mesmo lugar. */
  muros?: { id: string; a: Ponto; b: Ponto; inicio: number }[];
  /** Pisos e calçadas que já existem (contorno), para "usar o piso existente". */
  pisos?: { id: string; contorno: Ponto[] }[];
};

const FRENTE = { chave: "frente", nome: "Frente (lado da entrada)", tipo: "opcao" as const, padrao: "baixo", opcoes: [
  { valor: "baixo", nome: "Embaixo na planta" }, { valor: "cima", nome: "Em cima na planta" },
  { valor: "esquerda", nome: "À esquerda na planta" }, { valor: "direita", nome: "À direita na planta" },
] };

/** Itens do catálogo do tipo conjunto: só opções, sem regras de preço próprias. */
export const CONJUNTOS = [
  {
    id: "conj-garagem", nome: "Garagem", resumo: "Piso, cobertura, muros pintados e portão",
    props: [
      { chave: "piso", nome: "Piso", tipo: "opcao" as const, padrao: "cimento", opcoes: [{ valor: "cimento", nome: "Concreto" }, { valor: "intertravado", nome: "Bloco intertravado" }, { valor: "existente", nome: "Usar o piso existente" }] },
      { chave: "cobertura", nome: "Cobertura", tipo: "opcao" as const, padrao: "telhado", opcoes: [{ valor: "telhado", nome: "Coberta, telhado de 1 água" }, { valor: "parcial", nome: "Parcialmente coberta" }, { valor: "nenhuma", nome: "Aberta, sem cobertura" }] },
      { chave: "coberta", nome: "Profundidade coberta (parcial)", tipo: "numero" as const, unidade: "m", padrao: 3, min: 1, max: 30, passo: 0.1 },
      { chave: "fechamento", nome: "Fechamento", tipo: "opcao" as const, padrao: "muro", opcoes: [{ valor: "muro", nome: "Muro nos lados e no fundo" }, { valor: "aberta", nome: "Sem muro" }] },
      { chave: "portao", nome: "Portão na frente", tipo: "opcao" as const, padrao: "sim", opcoes: [{ valor: "sim", nome: "Com portão" }, { valor: "nao", nome: "Sem portão" }] },
      { chave: "pinturaMuro", nome: "Pintura dos muros", tipo: "opcao" as const, padrao: "textura", opcoes: [{ valor: "textura", nome: "Textura acrílica nas duas faces" }, { valor: "nao", nome: "Sem pintura" }] },
      FRENTE,
    ],
  },
  {
    id: "conj-banheiro", nome: "Banheiro", resumo: "Paredes, piso, revestimento, pintura, porta, janela e louças",
    props: [
      { chave: "revestimento", nome: "Revestimento das paredes", tipo: "opcao" as const, padrao: "inteira", opcoes: [{ valor: "inteira", nome: "Até o teto" }, { valor: "meia", nome: "Até 1,50 m" }] },
      { chave: "pinturaExterna", nome: "Face externa das paredes", tipo: "opcao" as const, padrao: "textura", opcoes: [{ valor: "textura", nome: "Textura acrílica" }, { valor: "fosco", nome: "Pintura látex" }, { valor: "nao", nome: "Sem pintura (parede compartilhada)" }] },
      FRENTE,
    ],
  },
  {
    id: "conj-quarto", nome: "Quarto", resumo: "Paredes, piso, pintura por dentro e por fora, porta e janela",
    props: [
      { chave: "pinturaExterna", nome: "Face externa das paredes", tipo: "opcao" as const, padrao: "textura", opcoes: [{ valor: "textura", nome: "Textura acrílica" }, { valor: "fosco", nome: "Pintura látex" }, { valor: "nao", nome: "Sem pintura (parede compartilhada)" }] },
      FRENTE,
    ],
  },
  {
    id: "conj-sala", nome: "Sala", resumo: "Paredes, piso, pintura por dentro e por fora, porta e janela larga",
    props: [
      { chave: "pinturaExterna", nome: "Face externa das paredes", tipo: "opcao" as const, padrao: "textura", opcoes: [{ valor: "textura", nome: "Textura acrílica" }, { valor: "fosco", nome: "Pintura látex" }, { valor: "nao", nome: "Sem pintura (parede compartilhada)" }] },
      FRENTE,
    ],
  },
  {
    id: "conj-cozinha", nome: "Cozinha", resumo: "Paredes, piso, revestimento, pintura, porta e janela",
    props: [
      { chave: "pinturaExterna", nome: "Face externa das paredes", tipo: "opcao" as const, padrao: "textura", opcoes: [{ valor: "textura", nome: "Textura acrílica" }, { valor: "fosco", nome: "Pintura látex" }, { valor: "nao", nome: "Sem pintura (parede compartilhada)" }] },
      FRENTE,
    ],
  },
  {
    id: "conj-servico", nome: "Área de serviço", resumo: "Paredes, piso, revestimento, pintura, porta e janela",
    props: [
      { chave: "pinturaExterna", nome: "Face externa das paredes", tipo: "opcao" as const, padrao: "textura", opcoes: [{ valor: "textura", nome: "Textura acrílica" }, { valor: "fosco", nome: "Pintura látex" }, { valor: "nao", nome: "Sem pintura (parede compartilhada)" }] },
      FRENTE,
    ],
  },
  {
    id: "conj-varanda", nome: "Varanda coberta", resumo: "Piso e telhado de 1 água",
    props: [{ chave: "piso", nome: "Piso", tipo: "opcao" as const, padrao: "ceramico", opcoes: [{ valor: "ceramico", nome: "Cerâmico" }, { valor: "porcelanato", nome: "Porcelanato" }] }, FRENTE],
  },
  {
    id: "conj-piscina", nome: "Piscina com deck", resumo: "Escavação, estrutura, impermeabilização, revestimento, bomba e deck em volta",
    props: [
      { chave: "profundidade", nome: "Profundidade", tipo: "numero" as const, unidade: "m", padrao: 1.4, min: 0.4, max: 3, passo: 0.05 },
      { chave: "deck", nome: "Largura do deck em volta", tipo: "numero" as const, unidade: "m", padrao: 1.2, min: 0, max: 5, passo: 0.1 },
    ],
  },
  {
    id: "conj-calcada", nome: "Calçada completa", resumo: "Passeio, meio-fio com sarjeta do lado da rua, faixa de piso tátil direcional e rampa de travessia",
    props: [
      { chave: "material", nome: "Pavimento do passeio", tipo: "opcao" as const, padrao: "cimento", opcoes: [{ valor: "cimento", nome: "Concreto" }, { valor: "intertravado", nome: "Bloco intertravado" }] },
      { chave: "guia", nome: "Meio-fio do lado da rua", tipo: "opcao" as const, padrao: "30x15", opcoes: [{ valor: "30x15", nome: "Com sarjeta 30 × 15 cm" }, { valor: "nenhuma", nome: "Sem sarjeta" }, { valor: "nao", nome: "Sem meio-fio (existente)" }] },
      { chave: "tatil", nome: "Piso tátil direcional", tipo: "opcao" as const, padrao: "sim", opcoes: [{ valor: "sim", nome: "Faixa de 25 cm no meio do passeio" }, { valor: "nao", nome: "Sem piso tátil" }] },
      { chave: "rampa", nome: "Rampa de travessia (NBR 9050)", tipo: "opcao" as const, padrao: "sim", opcoes: [{ valor: "sim", nome: "Uma rampa de 1,20 m no início" }, { valor: "nao", nome: "Sem rampa" }] },
      { ...FRENTE, nome: "Lado da rua" },
    ],
  },
  {
    id: "conj-drenagem", nome: "Rede de drenagem", resumo: "Tubo ao longo do trecho, poços de visita a cada 80 m no máximo e bocas de lobo junto aos poços",
    props: [
      { chave: "diametro", nome: "Diâmetro do tubo", tipo: "opcao" as const, padrao: "400", opcoes: ["300", "400", "500", "600", "800", "1000"].map((d) => ({ valor: d, nome: `${d} mm` })) },
      { chave: "profundidade", nome: "Profundidade média da vala", tipo: "numero" as const, unidade: "m", padrao: 1.2, min: 0.6, max: 6, passo: 0.05 },
      { chave: "espacamento", nome: "Distância máxima entre poços", tipo: "numero" as const, unidade: "m", padrao: 80, min: 20, max: 120, passo: 5 },
      { chave: "bocas", nome: "Bocas de lobo", tipo: "opcao" as const, padrao: "sim", opcoes: [{ valor: "sim", nome: "Uma junto a cada poço" }, { valor: "nao", nome: "Sem bocas de lobo" }] },
      { ...FRENTE, nome: "Lado do meio-fio" },
    ],
  },
] as const;

export const ehConjunto = (id: string) => id.startsWith("conj-");

/** Ponto sobre o trecho reto a–b (até 3 cm do eixo, dentro das pontas). */
function noTrecho(p: Ponto, a: Ponto, b: Ponto, tol = 0.03): boolean {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  if (L2 < 1e-6) return false;
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2;
  if (t < -tol / Math.sqrt(L2) || t > 1 + tol / Math.sqrt(L2)) return false;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) <= tol;
}

const caixa = (pts: Ponto[]) => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

/** Lados do retângulo como segmentos [início, fim], com o da frente marcado. */
function lados(x0: number, y0: number, x1: number, y1: number, frente: Frente) {
  const todos: { lado: Frente; a: Ponto; b: Ponto }[] = [
    { lado: "cima", a: [x0, y0], b: [x1, y0] }, { lado: "direita", a: [x1, y0], b: [x1, y1] },
    { lado: "baixo", a: [x1, y1], b: [x0, y1] }, { lado: "esquerda", a: [x0, y1], b: [x0, y0] },
  ];
  return { frente: todos.find((l) => l.lado === frente)!, outros: todos.filter((l) => l.lado !== frente) };
}

const oposto: Record<Frente, Frente> = { baixo: "cima", cima: "baixo", esquerda: "direita", direita: "esquerda" };
const comp = (a: Ponto, b: Ponto) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * Monta os elementos do conjunto. O retângulo desenhado é o eixo das paredes (como o "cômodo pronto");
 * pisos ficam pela face interna e as louças encostadas na parede do fundo.
 */
export function montarConjunto(id: string, pontos: Ponto[], props: Record<string, string | number>, ctx: ContextoConjunto): Elemento[] {
  const { x0, y0, x1, y1 } = caixa(pontos);
  const L = x1 - x0, P = y1 - y0;
  if (L < 0.6 || P < 0.6) return [];
  const frente = (String(props.frente ?? "baixo") as Frente);
  const ret: Ponto[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const s = ctx.situacao;
  const els: Elemento[] = [];
  const add = (e: Omit<Elemento, "id" | "situacao">) => { const el = { ...e, id: ctx.novoId(), situacao: s } as Elemento; els.push(el); return el; };
  const { frente: ladoFrente, outros } = lados(x0, y0, x1, y1, frente);
  const fundo = outros.find((l) => l.lado === oposto[frente])!;

  // Cômodo fechado: parede contínua, piso pela face interna, porta na frente e janela no fundo.
  // Lado que cai em cima de uma parede existente não ganha parede nova: o cômodo se liga à que já está lá.
  const comodo = (uso: string, nome: string, porta: number, janela: { largura: number; altura: number; peitoril: number } | null, acabamento = "ceramico") => {
    const pp = ctx.padrao("parede");
    const esp = Number(pp.espessura ?? 0.15);
    const ordem: Frente[] = ["cima", "direita", "baixo", "esquerda"];
    const ladoPts: Record<Frente, [Ponto, Ponto]> = { cima: [ret[0], ret[1]], direita: [ret[1], ret[2]], baixo: [ret[2], ret[3]], esquerda: [ret[3], ret[0]] };
    const tamanho = (l: Frente) => (l === "cima" || l === "baixo" ? L : P);
    const existente = (l: Frente) => {
      const [a, b] = ladoPts[l];
      return (ctx.paredes ?? []).find((t) => noTrecho(a, t.a, t.b) && noTrecho(b, t.a, t.b)) ?? null;
    };
    const compartilhado = Object.fromEntries(ordem.map((l) => [l, existente(l)])) as Record<Frente, ReturnType<typeof existente>>;
    add({ item: "piso", nome, props: { ...ctx.padrao("piso"), uso, acabamento }, pontos: ret, fechado: true, recuo: esp / 2 });
    // Paredes novas: um elemento por sequência de lados livres, no mesmo sentido do contorno (face A para dentro).
    const novas: { el: Elemento; lados: Frente[] }[] = [];
    if (ordem.every((l) => !compartilhado[l])) {
      novas.push({ el: add({ item: "parede", nome: `Paredes · ${nome}`, props: pp, pontos: ret, fechado: true }), lados: ordem });
    } else {
      const k0 = ordem.findIndex((l) => compartilhado[l]);
      let atual: Frente[] = [];
      for (let i = 1; i <= 4; i++) {
        const l = ordem[(k0 + i) % 4];
        if (compartilhado[l]) { if (atual.length) novas.push({ el: null as unknown as Elemento, lados: atual }); atual = []; }
        else atual.push(l);
      }
      if (atual.length) novas.push({ el: null as unknown as Elemento, lados: atual });
      for (const n of novas) {
        const pts: Ponto[] = [ladoPts[n.lados[0]][0], ...n.lados.map((l) => ladoPts[l][1])];
        n.el = add({ item: "parede", nome: `Paredes · ${nome}`, props: pp, pontos: pts });
      }
    }
    const ondeFica = (lado: Frente): { hospedeiro: string; posicao: number } | null => {
      const c = compartilhado[lado];
      if (c) {
        const [a, b] = ladoPts[lado];
        const m: Ponto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        return { hospedeiro: c.id, posicao: c.inicio + Math.hypot(m[0] - c.a[0], m[1] - c.a[1]) };
      }
      const n = novas.find((x) => x.lados.includes(lado));
      if (!n) return null;
      const antes = n.lados.slice(0, n.lados.indexOf(lado)).reduce((t, l) => t + tamanho(l), 0);
      return { hospedeiro: n.el.id, posicao: antes + tamanho(lado) / 2 };
    };
    const pf = ondeFica(frente);
    if (pf) add({ item: "porta", nome: "Porta", ...pf, props: { ...ctx.padrao("porta"), largura: porta } });
    const pj = janela ? ondeFica(oposto[frente]) : null;
    if (janela && pj && !compartilhado[oposto[frente]]) add({ item: "janela", nome: "Janela", ...pj, props: { ...ctx.padrao("janela"), ...janela } });
    // Contorno no sentido de x0,y0 → x1,y0 → x1,y1: a face interna é a A (mesma regra do cômodo pronto).
    return { parede: novas[0]?.el ?? null, paredes: novas.map((n) => n.el), esp, ligado: ordem.filter((l) => compartilhado[l]).length };
  };
  // Pintura interna (face A, a cerâmica da mesma face é descontada na conta) e externa (face B).
  const pintar = (paredes: Elemento[], nome: string, interna = true, materialInterno = "fosco") => {
    const ext = String(props.pinturaExterna ?? "textura");
    for (const parede of paredes) {
      if (interna) add({ item: "pintura", nome: `Pintura interna · ${nome}`, hospedeiro: parede.id, face: "A", props: { ...ctx.padrao("pintura"), material: materialInterno } });
      if (ext !== "nao") add({ item: "pintura", nome: `Pintura externa · ${nome}`, hospedeiro: parede.id, face: "B", props: { ...ctx.padrao("pintura"), material: ext, cor: ext === "textura" ? "#e9e2d4" : String(ctx.padrao("pintura").cor ?? "#f4efe6") } });
    }
  };
  const revestir = (paredes: Elemento[], nome: string, de: number, ate: number) => {
    for (const parede of paredes) add({ item: "revestimento", nome, hospedeiro: parede.id, face: "A", props: { ...ctx.padrao("revestimento"), de, ate } });
  };

  switch (id) {
    case "conj-garagem": {
      // Piso existente: não lança outro piso. Sem piso desenhado no lugar, a garagem fica sem piso e o painel avisa.
      if (props.piso !== "existente") add({ item: "calcada", nome: "Piso da garagem", props: { ...ctx.padrao("calcada"), material: String(props.piso ?? "cimento") }, pontos: ret, fechado: true });
      const muroExistente = (a: Ponto, b: Ponto) => (ctx.muros ?? []).find((t) => noTrecho(a, t.a, t.b) && noTrecho(b, t.a, t.b)) ?? null;
      const muros: Elemento[] = [];
      if (props.fechamento === "muro") for (const l of outros) if (!muroExistente(l.a, l.b)) muros.push(add({ item: "muro", nome: `Muro da garagem (${l.lado})`, props: ctx.padrao("muro"), pontos: [l.a, l.b] }));
      if (props.portao === "sim") {
        const Lf = comp(ladoFrente.a, ladoFrente.b);
        const largura = Math.max(0.8, Math.min(Lf - 0.3, 5));
        const ja = muroExistente(ladoFrente.a, ladoFrente.b);
        if (ja) {
          // Portão no muro que já existe na frente, no meio do lado da garagem.
          const meio: Ponto = [(ladoFrente.a[0] + ladoFrente.b[0]) / 2, (ladoFrente.a[1] + ladoFrente.b[1]) / 2];
          add({ item: "portao", nome: "Portão da garagem", hospedeiro: ja.id, posicao: ja.inicio + comp(ja.a, meio), props: { ...ctx.padrao("portao"), largura } });
        } else {
          const m = add({ item: "muro", nome: "Muro da frente da garagem", props: ctx.padrao("muro"), pontos: [ladoFrente.a, ladoFrente.b] });
          muros.push(m);
          add({ item: "portao", nome: "Portão da garagem", hospedeiro: m.id, posicao: Lf / 2, props: { ...ctx.padrao("portao"), largura } });
        }
      }
      if (String(props.pinturaMuro ?? "textura") === "textura") for (const m of muros) for (const f of ["A", "B"] as const)
        add({ item: "pintura", nome: `Textura · ${m.nome} (face ${f})`, hospedeiro: m.id, face: f, props: { ...ctx.padrao("pintura"), material: "textura", cor: "#e9e2d4" } });
      // Garagem aberta não ganha telhado. Parcial: só a faixa do fundo, com a profundidade informada.
      if (props.cobertura === "telhado" || props.cobertura === "parcial") {
        const aoLongoDeX = frente === "baixo" || frente === "cima";
        const alto = frente === "baixo" || frente === "direita" ? "inicio" : "fim";
        let area = ret;
        if (props.cobertura === "parcial") {
          const prof = Math.min(Number(props.coberta ?? 3), aoLongoDeX ? P : L);
          area = frente === "baixo" ? [[x0, y0], [x1, y0], [x1, y0 + prof], [x0, y0 + prof]]
            : frente === "cima" ? [[x0, y1 - prof], [x1, y1 - prof], [x1, y1], [x0, y1]]
            : frente === "direita" ? [[x0, y0], [x0 + prof, y0], [x0 + prof, y1], [x0, y1]]
            : [[x1 - prof, y0], [x1, y0], [x1, y1], [x1 - prof, y1]];
        }
        add({ item: "telhado", nome: props.cobertura === "parcial" ? "Telhado da garagem (parte coberta)" : "Telhado da garagem", props: { ...ctx.padrao("telhado"), ajuste: "livre", forma: "uma", cumeeira: aoLongoDeX ? "x" : "y", alto, altura: 2.6, beiral: 0.3 }, pontos: area, fechado: true });
      }
      break;
    }
    case "conj-banheiro": {
      const { paredes, esp } = comodo("banheiro", "Banheiro", 0.7, { largura: 0.6, altura: 0.6, peitoril: 1.6 });
      revestir(paredes, "Revestimento do banheiro", 0, props.revestimento === "meia" ? 1.5 : 0);
      // Louças encostadas na parede do fundo, a 40 cm do canto.
      const [fa, fb] = [fundo.a, fundo.b];
      const lf = comp(fa, fb), ux = (fb[0] - fa[0]) / lf, uy = (fb[1] - fa[1]) / lf;
      const nx = -uy, ny = ux; // para dentro do cômodo (sentido horário)
      const ponto = (t: number, d: number): Ponto => [fa[0] + ux * t + nx * d, fa[1] + uy * t + ny * d];
      // Fundo da peça na face interna da parede do fundo, frente para o cômodo.
      const face = esp / 2;
      const giro = rotacaoComFundoPara([-nx, -ny]);
      add({ item: "bacia", nome: "Bacia sanitária", pontos: [ponto(Math.min(0.45, lf / 3), face + FUNDO_DA_LOUCA.bacia)], rotacao: giro, props: {} });
      add({ item: "lavatorio", nome: "Lavatório", pontos: [ponto(Math.max(lf - 0.45, lf * 2 / 3), face + FUNDO_DA_LOUCA.lavatorio)], rotacao: giro, props: ctx.padrao("lavatorio") });
      for (const parede of paredes) add({ item: "impermeabilizacao", nome: "Impermeabilização do box", hospedeiro: parede.id, face: "A", props: ctx.padrao("impermeabilizacao") });
      // Acima da cerâmica a parede leva tinta acetinada (lavável); com cerâmica até o teto, só a face externa.
      pintar(paredes, "Banheiro", props.revestimento === "meia", "acetinado");
      break;
    }
    case "conj-quarto": {
      const { paredes } = comodo("quarto", "Quarto", 0.8, { largura: 1.5, altura: 1.2, peitoril: 1.0 });
      pintar(paredes, "Quarto");
      break;
    }
    case "conj-sala": {
      const { paredes } = comodo("sala", "Sala", 0.9, { largura: 2.0, altura: 1.2, peitoril: 1.0 });
      pintar(paredes, "Sala");
      break;
    }
    case "conj-servico": {
      const { paredes } = comodo("servico", "Área de serviço", 0.8, { largura: 1.0, altura: 1.0, peitoril: 1.2 });
      revestir(paredes, "Revestimento da área de serviço", 0, 1.5);
      pintar(paredes, "Área de serviço", true, "acetinado");
      break;
    }
    case "conj-cozinha": {
      const { paredes } = comodo("cozinha", "Cozinha", 0.8, { largura: 1.2, altura: 1.0, peitoril: 1.2 });
      revestir(paredes, "Revestimento da cozinha", 0.9, 1.6);
      pintar(paredes, "Cozinha", true, "acetinado");
      break;
    }
    case "conj-varanda": {
      add({ item: "piso", nome: "Piso da varanda", props: { ...ctx.padrao("piso"), acabamento: String(props.piso ?? "ceramico"), uso: "ambiente", rodape: "nao" }, pontos: ret, fechado: true });
      const aoLongoDeX = frente === "baixo" || frente === "cima";
      const alto = frente === "baixo" || frente === "direita" ? "inicio" : "fim";
      add({ item: "telhado", nome: "Telhado da varanda", props: { ...ctx.padrao("telhado"), ajuste: "livre", forma: "uma", cumeeira: aoLongoDeX ? "x" : "y", alto, altura: 2.7, beiral: 0.3 }, pontos: ret, fechado: true });
      break;
    }
    case "conj-calcada": {
      // O lado da rua recebe o meio-fio; o passeio vai até o lado oposto (alinhamento dos lotes).
      add({ item: "calcada", nome: "Passeio", props: { ...ctx.padrao("calcada"), material: String(props.material ?? "cimento") }, pontos: ret, fechado: true });
      if (props.guia !== "nao") add({ item: "guia", nome: "Meio-fio do passeio", props: { ...ctx.padrao("guia"), sarjeta: String(props.guia ?? "30x15") === "nenhuma" ? "nenhuma" : "30x15" }, pontos: [ladoFrente.a, ladoFrente.b] });
      const ao = frente === "baixo" || frente === "cima"; // passeio ao longo de x
      if (props.tatil !== "nao") {
        // Faixa direcional de 25 cm no meio da largura livre (NBR 16537).
        const m = ao ? (y0 + y1) / 2 : (x0 + x1) / 2, h = 0.125;
        add({ item: "pisoTatil", nome: "Piso tátil direcional", props: { ...ctx.padrao("pisoTatil"), tipo: "direcional" }, fechado: true,
          pontos: ao ? [[x0, m - h], [x1, m - h], [x1, m + h], [x0, m + h]] : [[m - h, y0], [m + h, y0], [m + h, y1], [m - h, y1]] });
      }
      if (props.rampa !== "nao") {
        // Rampa de 1,20 m de largura no início do trecho, encostada no meio-fio, vencendo 15 cm (8,33%: 1,80 m de projeção).
        const c = Math.min(1.8, ao ? P : L), w = 1.2;
        const pts: Ponto[] = frente === "baixo" ? [[x0 + 0.3, y1 - c], [x0 + 0.3 + w, y1 - c], [x0 + 0.3 + w, y1], [x0 + 0.3, y1]]
          : frente === "cima" ? [[x0 + 0.3, y0], [x0 + 0.3 + w, y0], [x0 + 0.3 + w, y0 + c], [x0 + 0.3, y0 + c]]
          : frente === "direita" ? [[x1 - c, y0 + 0.3], [x1, y0 + 0.3], [x1, y0 + 0.3 + w], [x1 - c, y0 + 0.3 + w]]
          : [[x0, y0 + 0.3], [x0 + c, y0 + 0.3], [x0 + c, y0 + 0.3 + w], [x0, y0 + 0.3 + w]];
        const sobe = frente === "baixo" ? "y0" : frente === "cima" ? "y1" : frente === "direita" ? "x0" : "x1";
        add({ item: "rampa", nome: "Rampa de travessia", props: { ...ctx.padrao("rampa"), desnivel: 0.15, sobe, corrimao: "nao" }, pontos: pts, fechado: true });
        add({ item: "pisoTatil", nome: "Piso tátil de alerta da rampa", props: { ...ctx.padrao("pisoTatil"), tipo: "alerta" }, fechado: true,
          pontos: frente === "baixo" ? [[x0 + 0.3, y1 - c - 0.25], [x0 + 0.3 + w, y1 - c - 0.25], [x0 + 0.3 + w, y1 - c], [x0 + 0.3, y1 - c]]
            : frente === "cima" ? [[x0 + 0.3, y0 + c], [x0 + 0.3 + w, y0 + c], [x0 + 0.3 + w, y0 + c + 0.25], [x0 + 0.3, y0 + c + 0.25]]
            : frente === "direita" ? [[x1 - c - 0.25, y0 + 0.3], [x1 - c, y0 + 0.3], [x1 - c, y0 + 0.3 + w], [x1 - c - 0.25, y0 + 0.3 + w]]
            : [[x0 + c, y0 + 0.3], [x0 + c + 0.25, y0 + 0.3], [x0 + c + 0.25, y0 + 0.3 + w], [x0 + c, y0 + 0.3 + w]] });
      }
      break;
    }
    case "conj-drenagem": {
      // Eixo da rede a 1,00 m do lado do meio-fio; poços nas pontas e a cada `espacamento` no máximo.
      const ao = frente === "baixo" || frente === "cima";
      const off = Math.min(1, (ao ? P : L) / 2);
      const linha = frente === "baixo" ? y1 - off : frente === "cima" ? y0 + off : frente === "direita" ? x1 - off : x0 + off;
      const ini: Ponto = ao ? [x0, linha] : [linha, y0], fim: Ponto = ao ? [x1, linha] : [linha, y1];
      const comprimento = ao ? L : P;
      const n = Math.max(1, Math.ceil(comprimento / Math.max(20, Number(props.espacamento ?? 80))));
      const pvs: Ponto[] = Array.from({ length: n + 1 }, (_, i) => [ini[0] + (fim[0] - ini[0]) * i / n, ini[1] + (fim[1] - ini[1]) * i / n]);
      const prof = Number(props.profundidade ?? 1.2);
      const d = String(props.diametro ?? "400");
      const larg = Math.max(0.6, Math.min(2.5, Number(d) / 1000 + 0.6)); // vala: diâmetro + 0,30 m de cada lado
      for (let i = 0; i < n; i++) add({ item: "tubo", nome: `Rede de drenagem, trecho ${i + 1}`, props: { ...ctx.padrao("tubo"), diametro: d, profundidade: prof, largura: Math.round(larg * 100) / 100 }, pontos: [pvs[i], pvs[i + 1]] });
      pvs.forEach((p, i) => add({ item: "pocoVisita", nome: `PV ${i + 1}`, pontos: [p], props: ctx.padrao("pocoVisita") }));
      if (props.bocas !== "nao") {
        // Boca de lobo junto ao meio-fio, ao lado de cada poço.
        const borda = frente === "baixo" ? y1 - 0.5 : frente === "cima" ? y0 + 0.5 : frente === "direita" ? x1 - 0.5 : x0 + 0.5;
        pvs.forEach((p, i) => add({ item: "bocaDeLobo", nome: `Boca de lobo ${i + 1}`, pontos: [ao ? [Math.min(x1 - 0.6, Math.max(x0 + 0.6, p[0] + 1.5)), borda] : [borda, Math.min(y1 - 0.6, Math.max(y0 + 0.6, p[1] + 1.5))]],
          rotacao: ao ? 0 : 90, props: ctx.padrao("bocaDeLobo") }));
      }
      break;
    }
    case "conj-piscina": {
      add({ item: "piscina", nome: "Piscina", props: { ...ctx.padrao("piscina"), profundidade: Number(props.profundidade ?? 1.4) }, pontos: ret, fechado: true });
      const d = Math.max(0, Number(props.deck ?? 1.2));
      if (d > 0.05) {
        // Deck em quatro faixas, sem passar por cima do espelho d'água.
        const faixas: Ponto[][] = [
          [[x0 - d, y0 - d], [x1 + d, y0 - d], [x1 + d, y0], [x0 - d, y0]],
          [[x0 - d, y1], [x1 + d, y1], [x1 + d, y1 + d], [x0 - d, y1 + d]],
          [[x0 - d, y0], [x0, y0], [x0, y1], [x0 - d, y1]],
          [[x1, y0], [x1 + d, y0], [x1 + d, y1], [x1, y1]],
        ];
        faixas.forEach((f, i) => add({ item: "deck", nome: `Deck da piscina ${i + 1}`, props: ctx.padrao("deck"), pontos: f, fechado: true }));
      }
      break;
    }
  }
  return els;
}
