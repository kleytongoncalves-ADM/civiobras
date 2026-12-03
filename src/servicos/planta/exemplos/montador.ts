/**
 * Montador dos estudos de exemplo: escreve paredes, cômodos, vãos e acabamentos a partir das medidas
 * de eixo de uma planta de referência, do mesmo jeito que a pessoa faria no modo construção.
 * Pisos e forros ficam na face interna das paredes; pinturas e revestimentos ficam na face do cômodo,
 * no trecho da parede que pertence a ele; louças encostam na parede como são instaladas.
 */
import type { Ponto } from "../geometria";
import { encostarNaParede } from "../loucas";
import type { Elemento, Geometria, Pavimento } from "../quantitativos";
import type { Situacao } from "../catalogo";
import type { ConfigProjeto } from "../automaticos";

export type Lado = "x0" | "x1" | "y0" | "y1";
export type Ret = { x0: number; y0: number; x1: number; y1: number };
type Props = Record<string, number | string>;

export type Comodo = Ret & {
  nome: string;
  uso: string;
  /** Lados sem parede (ambientes integrados): o piso vai até a coordenada informada. */
  abertos?: Lado[];
  acabamento?: "ceramico" | "porcelanato";
  /** Pintura interna: material da tinta, ou false para não pintar. */
  pintura?: "fosco" | "acetinado" | "textura" | false;
  cor?: string;
  /** Revestimento cerâmico nas faces do cômodo (todas ou só nos lados indicados). */
  revestimento?: { de: number; ate: number; placa?: string; aplicacao?: "meia" | "inteira"; lados?: Lado[] };
  impermeabilizar?: boolean;
  forro?: Props | false;
  rodape?: boolean;
  situacaoPiso?: Situacao;
  situacaoAcabamento?: Situacao;
  /** Sem piso novo (só acabamentos). */
  semPiso?: boolean;
  /** Elétrica do cômodo (tomadas e luz); padrão: incluída. */
  eletrica?: boolean;
  /** Unidade autônoma (apartamento) a que o cômodo pertence: cada uma ganha o seu quadro de distribuição. */
  unidade?: string;
};

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const ESP = 0.15;

export class Montador {
  readonly elementos: Elemento[] = [];
  private n = 0;
  pavimento?: string;
  situacao: Situacao = "executar";
  private comodos: { c: Comodo; pav?: string; o: Ponto }[] = [];

  constructor(private prefixo: string, private deslocamento: Ponto = [0, 0]) {}

  /** Origem local: as medidas seguintes são somadas a ela. */
  origem(p: Ponto) { this.deslocamento = p; return this; }
  p(x: number, y: number): Ponto { return [r3(this.deslocamento[0] + x), r3(this.deslocamento[1] + y)]; }

  add(item: string, nome: string, dados: Partial<Elemento> = {}): Elemento {
    const el: Elemento = {
      id: `${this.prefixo}-${++this.n}`, item, nome, situacao: this.situacao, origemMedida: "projeto", props: {}, ...dados,
    };
    if (this.pavimento) el.pavimentoId = this.pavimento;
    this.elementos.push(el);
    return el;
  }

  parede(a: [number, number], b: [number, number], nome = "Parede", props: Props = {}, situacao?: Situacao): Elemento {
    return this.add("parede", nome, { pontos: [this.p(...a), this.p(...b)], props: { altura: 2.8, espessura: ESP, ...props }, ...(situacao ? { situacao } : {}) });
  }

  linha(item: string, nome: string, pontos: [number, number][], props: Props = {}, extra: Partial<Elemento> = {}): Elemento {
    return this.add(item, nome, { pontos: pontos.map((q) => this.p(...q)), props, ...extra });
  }

  area(item: string, nome: string, pontos: [number, number][], props: Props = {}, extra: Partial<Elemento> = {}): Elemento {
    return this.add(item, nome, { fechado: true, pontos: pontos.map((q) => this.p(...q)), props, ...extra });
  }

  ret(item: string, nome: string, r: Ret, props: Props = {}, extra: Partial<Elemento> = {}): Elemento {
    return this.area(item, nome, [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]], props, extra);
  }

  ponto(item: string, nome: string, q: [number, number], props: Props = {}, rotacao = 0): Elemento {
    return this.add(item, nome, { pontos: [this.p(...q)], rotacao, props });
  }

  /** Posição ao longo do eixo da parede do ponto (em coordenadas locais). */
  private posicaoNa(parede: Elemento, q: [number, number]): number {
    const [a, b] = parede.pontos!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const w = this.p(...q);
    return r3(((w[0] - a[0]) * (b[0] - a[0]) + (w[1] - a[1]) * (b[1] - a[1])) / L);
  }

  /** Face da parede voltada para o ponto (A fica à esquerda do sentido a→b na tela, como no editor). */
  private faceVoltadaPara(parede: Elemento, w: Ponto): "A" | "B" {
    const [a, b] = parede.pontos!;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n: Ponto = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    return (w[0] - a[0]) * n[0] + (w[1] - a[1]) * n[1] >= 0 ? "A" : "B";
  }

  /** Porta, janela ou portão no ponto `centro` da parede; `abrePara` é um ponto dentro do ambiente para onde a folha abre. */
  vao(item: "porta" | "janela" | "portao", parede: Elemento, centro: [number, number], props: Props, abrePara?: [number, number], nome?: string, situacao?: Situacao): Elemento {
    const extra: Props = {};
    if (abrePara && item !== "janela") extra.sentido = this.faceVoltadaPara(parede, this.p(...abrePara));
    return this.add(item, nome ?? (item === "porta" ? "Porta" : item === "janela" ? "Janela" : "Portão"), {
      hospedeiro: parede.id, posicao: this.posicaoNa(parede, centro), props: { ...props, ...extra }, ...(situacao ? { situacao } : {}),
    });
  }

  /** Acabamento numa face inteira (ou num trecho, de `de` a `ate` metros ao longo do eixo). */
  face(item: "pintura" | "revestimento" | "impermeabilizacao", nome: string, parede: Elemento, voltadaPara: [number, number], props: Props = {}, intervalo?: [number, number], situacao?: Situacao): Elemento {
    return this.add(item, nome, {
      hospedeiro: parede.id, face: this.faceVoltadaPara(parede, this.p(...voltadaPara)), props,
      ...(intervalo ? { intervalo } : {}), ...(situacao ? { situacao } : {}),
    });
  }

  /** Cômodo: piso pela face interna, forro e, ao fechar a planta, os acabamentos das faces que o cercam. */
  comodo(c: Comodo): Comodo {
    const ab = new Set(c.abertos ?? []);
    const m = ESP / 2;
    const r: Ret = {
      x0: c.x0 + (ab.has("x0") ? 0 : m), x1: c.x1 - (ab.has("x1") ? 0 : m),
      y0: c.y0 + (ab.has("y0") ? 0 : m), y1: c.y1 - (ab.has("y1") ? 0 : m),
    };
    if (!c.semPiso) {
      this.ret("piso", c.nome, r, {
        uso: c.uso, acabamento: c.acabamento ?? "ceramico", rodape: c.rodape === false ? "nao" : "sim", ...(c.unidade ? { unidade: c.unidade } : {}), ...(c.eletrica === false ? { eletrica: "nao" } : {}),
      }, { situacao: c.situacaoPiso ?? "executar" });
    }
    if (c.forro) this.ret("forro", `Forro · ${c.nome}`, r, c.forro, { situacao: c.situacaoAcabamento ?? "executar" });
    this.comodos.push({ c, pav: this.pavimento, o: this.deslocamento });
    return c;
  }

  /** Pinturas, revestimentos e impermeabilização dos cômodos, no trecho de cada parede que os cerca. */
  acabarComodos() {
    const tol = 0.02;
    for (const { c, pav, o } of this.comodos) {
      const paredes = this.elementos.filter((e) => e.item === "parede" && e.pavimentoId === pav && e.situacao !== "remover" && e.pontos?.length === 2);
      const ladoDe = (e: Elemento): { lado: Lado; ini: number; fim: number } | null => {
        const [a, b] = e.pontos!.map(([x, y]) => [r3(x - o[0]), r3(y - o[1])] as Ponto);
        if (Math.abs(a[1] - b[1]) < tol) {
          const lado: Lado | null = Math.abs(a[1] - c.y0) < tol ? "y0" : Math.abs(a[1] - c.y1) < tol ? "y1" : null;
          if (!lado) return null;
          const lo = Math.max(Math.min(a[0], b[0]), c.x0), hi = Math.min(Math.max(a[0], b[0]), c.x1);
          if (hi - lo < 0.2) return null;
          const s = (x: number) => r3(Math.abs(x - a[0]));
          return { lado, ini: Math.min(s(lo), s(hi)), fim: Math.max(s(lo), s(hi)) };
        }
        if (Math.abs(a[0] - b[0]) < tol) {
          const lado: Lado | null = Math.abs(a[0] - c.x0) < tol ? "x0" : Math.abs(a[0] - c.x1) < tol ? "x1" : null;
          if (!lado) return null;
          const lo = Math.max(Math.min(a[1], b[1]), c.y0), hi = Math.min(Math.max(a[1], b[1]), c.y1);
          if (hi - lo < 0.2) return null;
          const s = (y: number) => r3(Math.abs(y - a[1]));
          return { lado, ini: Math.min(s(lo), s(hi)), fim: Math.max(s(lo), s(hi)) };
        }
        return null;
      };
      const meioLocal: Ponto = [(c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2];
      const meio: [number, number] = [meioLocal[0] + o[0] - this.deslocamento[0], meioLocal[1] + o[1] - this.deslocamento[1]];
      for (const w of paredes) {
        const t = ladoDe(w);
        if (!t || (c.abertos ?? []).includes(t.lado)) continue;
        const L = Math.hypot(w.pontos![1][0] - w.pontos![0][0], w.pontos![1][1] - w.pontos![0][1]);
        const intervalo: [number, number] | undefined = t.ini < 0.01 && t.fim > L - 0.01 ? undefined : [t.ini, t.fim];
        const sit = c.situacaoAcabamento ?? "executar";
        const rev = c.revestimento;
        const comRev = rev && (!rev.lados || rev.lados.includes(t.lado));
        if (comRev) this.face("revestimento", `Revestimento · ${c.nome}`, w, meio, { de: rev.de, ate: rev.ate, placa: rev.placa ?? "33x45", aplicacao: rev.aplicacao ?? (rev.ate === 0 ? "inteira" : "meia") }, intervalo, sit);
        if (c.impermeabilizar) this.face("impermeabilizacao", `Impermeabilização · ${c.nome}`, w, meio, { de: 0, ate: 0.3, sistema: "polimerica" }, intervalo, "executar");
        if (c.pintura !== false && !(comRev && rev.de === 0 && rev.ate === 0))
          this.face("pintura", `Pintura · ${c.nome}`, w, meio, { material: c.pintura ?? "fosco", cor: c.cor ?? "#f4efe6", de: 0, ate: 0 }, intervalo, sit);
      }
    }
    this.comodos = [];
  }

  /** Louça encostada na parede mais próxima do ponto, com a frente para o cômodo. */
  louca(item: "bacia" | "lavatorio", q: [number, number], props: Props = {}, situacao?: Situacao): Elemento {
    const paredes = this.elementos.filter((e) => e.item === "parede" && e.pavimentoId === this.pavimento);
    const r = encostarNaParede(paredes, item, this.p(...q));
    const ponto = r?.ponto ?? this.p(...q);
    return this.add(item, item === "bacia" ? "Bacia sanitária" : "Lavatório", { pontos: [ponto], rotacao: r?.rotacao ?? 0, props, ...(situacao ? { situacao } : {}) });
  }

  /** Calçada de proteção em volta do contorno externo (eixo das paredes), com a largura pedida. */
  calcadaEmVolta(r: Ret, largura: number, nome = "Calçada de proteção", props: Props = { material: "cimento" }) {
    const f = ESP / 2, L = largura;
    const X0 = r.x0 - f, X1 = r.x1 + f, Y0 = r.y0 - f, Y1 = r.y1 + f;
    this.ret("calcada", `${nome} (fundos)`, { x0: X0 - L, x1: X1 + L, y0: Y0 - L, y1: Y0 }, props);
    this.ret("calcada", `${nome} (frente)`, { x0: X0 - L, x1: X1 + L, y0: Y1, y1: Y1 + L }, props);
    this.ret("calcada", `${nome} (esquerda)`, { x0: X0 - L, x1: X0, y0: Y0, y1: Y1 }, props);
    this.ret("calcada", `${nome} (direita)`, { x0: X1, x1: X1 + L, y0: Y0, y1: Y1 }, props);
  }
}

export function geometria(nome: string, largura: number, profundidade: number, m: Montador, extra: { pavimentos?: Pavimento[]; config?: ConfigProjeto } = {}): Geometria {
  return { versao: 1, terreno: { nome, largura, profundidade }, elementos: m.elementos, manuais: [], ...extra };
}

/** Retângulo espelhado no eixo x = largura/2 de uma faixa de largura `w` (planta de apartamento espelhada). */
export const espelharX = (w: number) => (r: Ret): Ret => ({ x0: r3(w - r.x1), x1: r3(w - r.x0), y0: r.y0, y1: r.y1 });
