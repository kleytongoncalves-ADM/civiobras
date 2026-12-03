import { geometria, Montador } from "./montador";
import { LARGURA_UNIDADE as W, PROFUNDIDADE_UNIDADE as D, unidadeDoisQuartos } from "./dois-quartos";
import type { Pavimento } from "../quantitativos";
import { geometriaDaEscada } from "../escada";

export const NOME_CASA_POPULAR = "Casa térrea de 2 quartos (padrão MCMV)";
export const NOME_PREDIO = "Prédio de 4 pavimentos com 8 apartamentos";

/**
 * Casa térrea de 2 quartos, 45 m² úteis, em lote de 10 × 20 m: recuo de 5 m na frente,
 * calçada de proteção de 0,50 m em volta (especificação do programa), caminho até a porta e jardim.
 */
export function casaPopular() {
  const m = new Montador("cp");
  const ox = 1.425, oy = 8;
  m.origem([ox, oy]);
  unidadeDoisQuartos(m, { entrada: "frente", forro: true, portaDeServico: true });
  m.acabarComodos();
  m.calcadaEmVolta({ x0: 0, y0: 0, x1: W, y1: D }, 0.5);
  // Caminho da rua (y = 20) até a calçada da frente, alinhado com a porta.
  const frente = D + 0.075 + 0.5;
  m.ret("calcada", "Caminho de entrada", { x0: 0.4, x1: 1.6, y0: frente, y1: 20 - oy }, { material: "cimento" });
  m.ret("canteiro", "Jardim da frente", { x0: 1.8, x1: 8.4, y0: frente + 0.3, y1: 20 - oy - 0.3 });
  return geometria(NOME_CASA_POPULAR, 10, 20, m);
}

/**
 * Prédio residencial de térreo + 3 pavimentos, sem elevador, com 2 apartamentos de 2 quartos por andar
 * (8 unidades) e escada em U no centro. Pé-direito de 2,80 m e laje de 12 cm entre andares;
 * cobertura com laje, telhado de fibrocimento e platibanda, como nos conjuntos do programa.
 * Bloco de 17,40 × 7,00 m (eixos) em lote de 24 × 22 m, com estacionamento na frente.
 */
export function predio() {
  const m = new Montador("pr");
  const ox = 3.3, oy = 6;
  const NUCLEO = 3.1;
  const pavimentos: Pavimento[] = [
    { id: "terreo", nome: "Térreo", cota: 0 },
    { id: "pav1", nome: "1º pavimento", cota: 2.92 },
    { id: "pav2", nome: "2º pavimento", cota: 5.84 },
    { id: "pav3", nome: "3º pavimento", cota: 8.76 },
  ];
  // Escada em U de 1,40 m ocupando a caixa (2,95 m livres): comprimento pela fórmula de Blondel para 2,92 m.
  const ESCADA = { forma: "U", largura: 1.4, protecao: "corrimao", lados: "2", acabamento: "granito" };
  const U = geometriaDaEscada([0, 0], 0, { ...ESCADA, alturaAuto: 2.92 }).dimensoes[0];
  const fimDaEscada = Math.round((0.075 + U) * 1000) / 1000;
  pavimentos.forEach((pav, k) => {
    m.pavimento = pav.id;
    const andar = k === 0 ? "térreo" : `${k}º andar`;
    const numero = (lado: number) => `Apto ${k + 1}0${lado}`;
    // Apartamento da esquerda (espelhado): sala encostada no hall.
    m.origem([ox, oy]);
    unidadeDoisQuartos(m, { espelhar: true, entrada: "lateral", semParedeLateral: true, rotulo: numero(1) });
    // Hall e escada.
    m.origem([ox + W, oy]);
    const esq = m.parede([0, 0], [0, D], `Parede do hall (esquerda) · ${andar}`);
    const dir = m.parede([NUCLEO, 0], [NUCLEO, D], `Parede do hall (direita) · ${andar}`);
    m.parede([0, 0], [NUCLEO, 0], `Parede dos fundos da escada · ${andar}`);
    const frenteHall = m.parede([0, D], [NUCLEO, D], `Parede da frente do hall · ${andar}`);
    m.comodo({ x0: 0, y0: 0, x1: NUCLEO, y1: D, nome: `Hall e escada · ${andar}`, uso: "circulacao", pintura: "acetinado", semPiso: k > 0 });
    // Nos andares de cima o piso fica só no patamar: atrás dele está o vão da escada na laje.
    if (k > 0) m.ret("piso", `Hall · ${andar}`, { x0: 0.075, x1: NUCLEO - 0.075, y0: fimDaEscada, y1: D - 0.075 }, { uso: "circulacao", acabamento: "ceramico" });
    if (k === 0) m.vao("porta", frenteHall, [NUCLEO / 2, D], { largura: 1.0, material: "aluminio" }, [NUCLEO / 2, 5], "Porta de entrada do prédio");
    else m.vao("janela", frenteHall, [NUCLEO / 2, D], { largura: 1.2, altura: 1.0, peitoril: 1.1 }, undefined, `Janela do hall · ${andar}`);
    // Portas dos apartamentos no hall (a lateral da sala de cada unidade é a parede do hall).
    m.vao("porta", esq, [0, 5.3], { largura: 0.9 }, [-1.5, 5.3], `Porta de entrada · ${numero(1)}`);
    m.vao("porta", dir, [NUCLEO, 5.3], { largura: 0.9 }, [NUCLEO + 1.5, 5.3], `Porta de entrada · ${numero(2)}`);
    // Escada: sai e chega pelo hall, primeiro lance junto à parede da esquerda.
    if (k < pavimentos.length - 1) m.ponto("escada", `Escada · ${andar}`, [NUCLEO / 2, 0.075 + U / 2], ESCADA, 270);
    // Apartamento da direita.
    m.origem([ox + W + NUCLEO, oy]);
    unidadeDoisQuartos(m, { entrada: "lateral", semParedeLateral: true, rotulo: numero(2) });
    m.acabarComodos();
  });
  // Área externa no térreo.
  m.pavimento = "terreo";
  m.origem([ox, oy]);
  const L = 2 * W + NUCLEO;
  m.calcadaEmVolta({ x0: 0, y0: 0, x1: L, y1: D }, 0.6);
  const frente = D + 0.075 + 0.6;
  m.ret("calcada", "Passeio da frente do prédio", { x0: -0.675, x1: L + 0.675, y0: frente, y1: frente + 1.5 }, { material: "cimento" });
  m.ret("calcada", "Estacionamento (6 vagas de 2,50 × 5,00 m)", { x0: 0.55, x1: 15.55, y0: frente + 1.5, y1: frente + 6.5 }, { material: "intertravado" });
  m.linha("guia", "Meio-fio do estacionamento", [[0.55, frente + 1.5], [0.55, frente + 6.5], [15.55, frente + 6.5], [15.55, frente + 1.5]]);
  m.ret("canteiro", "Jardim lateral (esquerda)", { x0: -2.5, x1: 0.25, y0: frente + 1.8, y1: frente + 6.5 });
  m.ret("canteiro", "Jardim lateral (direita)", { x0: 15.85, x1: L + 2.6, y0: frente + 1.8, y1: frente + 6.5 });
  m.pavimento = undefined;
  return geometria(NOME_PREDIO, 24, 22, m, {
    pavimentos,
    config: { cobertura: { estilo: "platibanda", lajeDeForro: true } },
  });
}
