/**
 * Unidade de 2 quartos no padrão de habitação de interesse social (Minha Casa, Minha Vida):
 * 7,15 × 7,00 m de eixo, cerca de 45 m² úteis. Sala e cozinha conjugadas, hall com 2 quartos e banheiro.
 * Dimensões conferidas com as especificações mínimas do programa (sala ≥ 2,40 m de largura,
 * cozinha ≥ 1,80 m, banheiro ≥ 1,50 m, portas com 0,80 m de vão, janela de 1,5 m² nos quartos e 2,0 m² na sala).
 *
 *   y=0 (fundos)  ┌──────────┬──────────┐
 *                 │ Cozinha  │ Quarto 2 │
 *            2,60 │          ├──┬───────┤
 *                 │   Sala   │H │ Banho │
 *            4,40 │          ├──┴───────┤
 *                 │          │ Quarto 1 │
 *   y=7 (frente)  └──────────┴──────────┘
 *                 x=0      3,65 4,65   7,15
 */
import { Montador, type Comodo } from "./montador";

export const LARGURA_UNIDADE = 7.15;
export const PROFUNDIDADE_UNIDADE = 7.0;

type Opcoes = {
  /** Planta espelhada: sala e cozinha do lado direito. */
  espelhar?: boolean;
  /** Onde fica a porta de entrada: na frente (casa) ou na parede lateral da sala (apartamento, saindo para o hall do prédio). */
  entrada: "frente" | "lateral";
  /** Paredes laterais que já existem (parede do hall do prédio): não são criadas de novo. */
  semParedeLateral?: boolean;
  forro?: boolean;
  /** Porta de serviço da cozinha para o quintal (casa térrea). */
  portaDeServico?: boolean;
  /** Prefixo dos nomes, para distinguir as unidades de um mesmo andar. */
  rotulo?: string;
};

export function unidadeDoisQuartos(m: Montador, o: Opcoes) {
  const W = LARGURA_UNIDADE, D = PROFUNDIDADE_UNIDADE;
  const X = (x: number) => (o.espelhar ? Math.round((W - x) * 1000) / 1000 : x);
  const P = (x: number, y: number): [number, number] => [X(x), y];
  const R = (x0: number, y0: number, x1: number, y1: number) => ({ x0: Math.min(X(x0), X(x1)), x1: Math.max(X(x0), X(x1)), y0, y1 });
  const nome = (t: string) => (o.rotulo ? `${t} · ${o.rotulo}` : t);
  const ladoX = (l: "x0" | "x1") => (o.espelhar ? (l === "x0" ? "x1" : "x0") : l);

  // Paredes (eixo). A lateral da sala (x = 0) é a parede da entrada no apartamento.
  const fundos = m.parede(P(0, 0), P(W, 0), nome("Parede dos fundos"));
  const frente = m.parede(P(0, D), P(W, D), nome("Parede da frente"));
  const latSala = o.semParedeLateral ? null : m.parede(P(0, 0), P(0, D), nome("Parede lateral da sala"));
  const latQuartos = m.parede(P(W, 0), P(W, D), nome("Parede lateral dos quartos"));
  const cozQ2 = m.parede(P(3.65, 0), P(3.65, 2.6), nome("Parede entre cozinha e quarto 2"));
  const salaQ1 = m.parede(P(3.65, 4.4), P(3.65, D), nome("Parede entre sala e quarto 1"));
  const q2Hall = m.parede(P(3.65, 2.6), P(W, 2.6), nome("Parede do quarto 2"));
  const hallQ1 = m.parede(P(3.65, 4.4), P(W, 4.4), nome("Parede do quarto 1"));
  const hallBanho = m.parede(P(4.65, 2.6), P(4.65, 4.4), nome("Parede do banheiro"));

  // Cômodos pelo eixo; o hall abre para a sala (lado da parede de 3,65 m).
  const forro = o.forro ? { material: "pvc", altura: 2.6 } : false;
  const comodos: Comodo[] = [
    { ...R(0, 0, 3.65, 2.6), nome: nome("Cozinha"), uso: "cozinha", abertos: ["y1"], pintura: "acetinado", forro,
      revestimento: { de: 0, ate: 1.5, lados: ["y0"] } },
    { ...R(0, 2.6, 3.65, D), nome: nome("Sala de estar e jantar"), uso: "sala", abertos: ["y0"], forro },
    // O piso do hall vai até a face interna da parede da sala (3,575) para encostar no piso da sala.
    { ...R(3.575, 2.6, 4.65, 4.4), nome: nome("Hall dos quartos"), uso: "circulacao", abertos: [ladoX("x0")], forro },
    { ...R(4.65, 2.6, W, 4.4), nome: nome("Banheiro"), uso: "banheiro", rodape: false, pintura: "acetinado", impermeabilizar: true, forro,
      revestimento: { de: 0, ate: 1.5 } },
    { ...R(3.65, 0, W, 2.6), nome: nome("Quarto 2"), uso: "quarto", forro },
    { ...R(3.65, 4.4, W, D), nome: nome("Quarto 1"), uso: "quarto", forro },
  ];
  for (const c of comodos) m.comodo(o.rotulo ? { ...c, unidade: o.rotulo } : c);

  // Portas (vão livre de 0,80 m) e janelas.
  if (o.entrada === "frente") m.vao("porta", frente, P(0.9, D), { largura: 0.9 }, P(0.9, 5.5), nome("Porta de entrada"));
  else if (latSala) m.vao("porta", latSala, P(0, 5.3), { largura: 0.9 }, P(1.5, 5.3), nome("Porta de entrada"));
  if (o.portaDeServico) m.vao("porta", fundos, P(0.65, 0), { largura: 0.8 }, P(1.5, 1.2), nome("Porta da cozinha"));
  m.vao("porta", q2Hall, P(4.15, 2.6), { largura: 0.8 }, P(4.5, 1.2), nome("Porta do quarto 2"));
  m.vao("porta", hallQ1, P(4.15, 4.4), { largura: 0.8 }, P(4.5, 5.6), nome("Porta do quarto 1"));
  m.vao("porta", hallBanho, P(4.65, 3.5), { largura: 0.8 }, P(5.5, 3.5), nome("Porta do banheiro"));
  m.vao("janela", fundos, P(2.4, 0), { largura: 1.2, altura: 1.0, peitoril: 1.2 }, undefined, nome("Janela da cozinha"));
  m.vao("janela", frente, P(o.entrada === "frente" ? 2.55 : 1.8, D), { largura: 2.0, altura: 1.3, peitoril: 1.0 }, undefined, nome("Janela da sala"));
  m.vao("janela", frente, P(5.4, D), { largura: 1.25, altura: 1.2, peitoril: 1.0 }, undefined, nome("Janela do quarto 1"));
  m.vao("janela", fundos, P(5.4, 0), { largura: 1.25, altura: 1.2, peitoril: 1.0 }, undefined, nome("Janela do quarto 2"));
  m.vao("janela", latQuartos, P(W, 3.5), { largura: 0.8, altura: 0.7, peitoril: 1.5, abertura: "basculante", acabamentoPeitoril: "nenhum" }, undefined, nome("Janela do banheiro"));

  // Bacia na parede do quarto 2, lavatório na parede do quarto 1; box junto à janela.
  m.louca("bacia", P(5.4, 3.0));
  m.louca("lavatorio", P(5.25, 4.0));
  return { fundos, frente, latSala, latQuartos, cozQ2, salaQ1, q2Hall, hallQ1, hallBanho };
}
