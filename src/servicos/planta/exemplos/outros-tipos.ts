import { flechaPeloPonto, type Ponto } from "../geometria";
import { geometria, Montador } from "./montador";

export const NOME_REFORMA = "Reforma de apartamento: cozinha integrada e banheiro novo";
export const NOME_MANUTENCAO = "Manutenção de escola municipal de 2 salas";
export const NOME_PRACA = "Praça de bairro com caminhos e jardins";
export const NOME_DRENAGEM = "Rede de águas pluviais de rua (120 m)";
export const NOME_QUIOSQUE = "Quiosque com sanitários, estacionamento e drenagem";

/**
 * Apartamento de 2 quartos com 65 m² (8,60 × 7,60 m de eixo), típico de prédios dos anos 1980 no Rio.
 * Reforma: derrubar a parede entre cozinha e sala, piso novo em porcelanato na área social,
 * banheiro refeito (cerâmica até o teto, louças e impermeabilização), janelas trocadas e pintura geral.
 */
export function reformaApartamento() {
  const m = new Montador("rf");
  m.origem([0.7, 0.7]);
  m.situacao = "existente";
  const fundos = m.parede([0, 0], [8.6, 0], "Parede dos fundos");
  const frente = m.parede([0, 7.6], [8.6, 7.6], "Parede da fachada");
  const entrada = m.parede([0, 0], [0, 7.6], "Parede do hall do prédio");
  m.parede([8.6, 0], [8.6, 7.6], "Parede lateral");
  m.parede([3.0, 0], [3.0, 3.2], "Parede entre cozinha e banheiro");
  const cozSala = m.parede([0, 3.2], [3.0, 3.2], "Parede entre cozinha e sala (a demolir)", {}, "remover");
  const banho = m.parede([3.0, 2.2], [4.8, 2.2], "Parede do banheiro");
  const quartos = m.parede([4.8, 0], [4.8, 7.6], "Parede dos quartos");
  m.parede([4.8, 3.6], [8.6, 3.6], "Parede entre os quartos");

  m.vao("porta", entrada, [0, 6.3], { largura: 0.9 }, [1, 6.3], "Porta de entrada");
  m.vao("porta", cozSala, [1.5, 3.2], { largura: 0.8 }, [1.5, 2], "Porta da cozinha (a remover)", "remover");
  m.vao("porta", banho, [3.9, 2.2], { largura: 0.8 }, [3.9, 1], "Porta do banheiro (nova)", "substituir");
  m.vao("porta", quartos, [4.8, 2.75], { largura: 0.8 }, [6, 2.75], "Porta do quarto 2");
  m.vao("porta", quartos, [4.8, 4.2], { largura: 0.8 }, [6, 4.2], "Porta do quarto 1");
  m.vao("janela", frente, [2.4, 7.6], { largura: 2.5, altura: 1.5, peitoril: 0.9 }, undefined, "Janela da sala (nova)", "substituir");
  m.vao("janela", frente, [6.7, 7.6], { largura: 2.0, altura: 1.2, peitoril: 1.0 }, undefined, "Janela do quarto 1 (nova)", "substituir");
  m.vao("janela", fundos, [6.7, 0], { largura: 2.0, altura: 1.2, peitoril: 1.0 }, undefined, "Janela do quarto 2 (nova)", "substituir");
  m.vao("janela", fundos, [1.5, 0], { largura: 1.5, altura: 1.0, peitoril: 1.2 }, undefined, "Janela da cozinha (nova)", "substituir");
  m.vao("janela", fundos, [3.9, 0], { largura: 0.8, altura: 0.7, peitoril: 1.5, abertura: "basculante", acabamentoPeitoril: "nenhum" }, undefined, "Janela do banheiro (nova)", "substituir");

  // Área social integrada: um piso só, já cobrindo a faixa da parede demolida.
  m.area("piso", "Sala, cozinha e circulação integradas", [[0.075, 0.075], [2.925, 0.075], [2.925, 2.275], [4.725, 2.275], [4.725, 7.525], [0.075, 7.525]],
    { uso: "sala", acabamento: "porcelanato", rodape: "sim" }, { situacao: "substituir" });
  m.comodo({ x0: 0, y0: 0, x1: 3.0, y1: 3.2, nome: "Cozinha", uso: "cozinha", abertos: ["y1"], semPiso: true, pintura: "acetinado",
    revestimento: { de: 0.9, ate: 1.6, lados: ["y0"], placa: "60x60" } });
  m.comodo({ x0: 0, y0: 3.2, x1: 4.8, y1: 7.6, nome: "Sala", uso: "sala", abertos: ["y0"], semPiso: true });
  m.comodo({ x0: 3.0, y0: 2.2, x1: 4.8, y1: 3.2, nome: "Circulação", uso: "circulacao", abertos: ["y1"], semPiso: true });
  m.comodo({ x0: 3.0, y0: 0, x1: 4.8, y1: 2.2, nome: "Banheiro", uso: "banheiro", rodape: false, impermeabilizar: true, eletrica: false,
    situacaoPiso: "substituir", situacaoAcabamento: "substituir", revestimento: { de: 0, ate: 0 } });
  m.comodo({ x0: 4.8, y0: 0, x1: 8.6, y1: 3.6, nome: "Quarto 2", uso: "quarto", situacaoPiso: "existente" });
  m.comodo({ x0: 4.8, y0: 3.6, x1: 8.6, y1: 7.6, nome: "Quarto 1", uso: "quarto", situacaoPiso: "existente" });
  m.acabarComodos();
  m.pavimento = undefined;
  m.situacao = "substituir";
  m.louca("bacia", [3.5, 1.0]);
  m.louca("lavatorio", [4.35, 1.2]);
  return geometria(NOME_REFORMA, 10, 9, m, {
    config: { estrutura: { ligada: false, soleira: 0 }, cobertura: { modo: "manual" }, acabamento: { externo: "nenhum" } },
  });
}

/**
 * Escola de 2 salas de aula (7,20 × 7,20 m, 48 m² cada) e sanitários, existente.
 * Manutenção: pintura interna e externa, forro de PVC, telhado de fibrocimento trocado com calhas,
 * sanitários com cerâmica, piso, louças e portas novas, calçada refeita e drenagem da frente.
 */
export function manutencaoEscola() {
  const m = new Montador("mt");
  m.origem([2.2, 2.2]);
  m.situacao = "existente";
  const H = { altura: 3.2 };
  const A = m.parede([0, 0], [17.6, 0], "Parede dos fundos", H);
  const B = m.parede([0, 7.2], [17.6, 7.2], "Parede da frente", H);
  const C = m.parede([0, 0], [0, 7.2], "Parede lateral esquerda", H);
  const D = m.parede([17.6, 0], [17.6, 7.2], "Parede lateral direita", H);
  m.parede([7.2, 0], [7.2, 7.2], "Parede entre as salas", H);
  m.parede([14.4, 0], [14.4, 7.2], "Parede dos sanitários", H);
  m.parede([14.4, 3.6], [17.6, 3.6], "Parede entre os sanitários", H);

  m.vao("porta", B, [1.2, 7.2], { largura: 0.9 }, [1.2, 6], "Porta da sala 1");
  m.vao("porta", B, [8.4, 7.2], { largura: 0.9 }, [8.4, 6], "Porta da sala 2");
  m.vao("porta", D, [17.6, 1.8], { largura: 0.8 }, [16, 1.8], "Porta do sanitário masculino (nova)", "substituir");
  m.vao("porta", D, [17.6, 5.4], { largura: 0.8 }, [16, 5.4], "Porta do sanitário feminino (nova)", "substituir");
  for (const [x, nome] of [[1.3, "sala 1"], [3.6, "sala 1"], [5.9, "sala 1"], [8.5, "sala 2"], [10.8, "sala 2"], [13.1, "sala 2"]] as const)
    m.vao("janela", A, [x, 0], { largura: 2.0, altura: 1.2, peitoril: 1.1 }, undefined, `Janela da ${nome}`);
  m.vao("janela", B, [4.5, 7.2], { largura: 2.0, altura: 1.2, peitoril: 1.1 }, undefined, "Janela da sala 1");
  m.vao("janela", B, [11.7, 7.2], { largura: 2.0, altura: 1.2, peitoril: 1.1 }, undefined, "Janela da sala 2");
  m.vao("janela", A, [16.0, 0], { largura: 1.5, altura: 0.9, peitoril: 1.5, abertura: "basculante", acabamentoPeitoril: "nenhum" }, undefined, "Janela do sanitário masculino");
  m.vao("janela", B, [16.0, 7.2], { largura: 1.5, altura: 0.9, peitoril: 1.5, abertura: "basculante", acabamentoPeitoril: "nenhum" }, undefined, "Janela do sanitário feminino");

  const forro = { material: "pvc", altura: 3.0 };
  for (const [x0, nome] of [[0, "Sala de aula 1"], [7.2, "Sala de aula 2"]] as const)
    m.comodo({ x0, y0: 0, x1: x0 + 7.2, y1: 7.2, nome, uso: "sala", situacaoPiso: "existente", pintura: "acetinado", forro });
  for (const [y0, nome] of [[0, "Sanitário masculino"], [3.6, "Sanitário feminino"]] as const)
    m.comodo({ x0: 14.4, y0, x1: 17.6, y1: y0 + 3.6, nome, uso: "banheiro", rodape: false, eletrica: false, situacaoPiso: "substituir",
      situacaoAcabamento: "substituir", revestimento: { de: 0, ate: 0, placa: "20x20" }, forro });
  m.acabarComodos();
  // Fachadas: textura acrílica nova nas quatro faces externas.
  for (const [w, fora] of [[A, [8.8, -1]], [B, [8.8, 8.2]], [C, [-1, 3.6]], [D, [18.6, 3.6]]] as const)
    m.face("pintura", `Textura da fachada · ${w.nome!.toLowerCase()}`, w, fora as [number, number], { material: "textura", cor: "#e9e2d4" }, undefined, "executar");
  m.situacao = "substituir";
  m.louca("bacia", [14.9, 1.0]); m.louca("lavatorio", [16.6, 0.4]);
  m.louca("bacia", [14.9, 6.2]); m.louca("lavatorio", [16.6, 6.8]);
  // Telhado de 4 águas trocado (sem oitões), com calha e beiral de 60 cm.
  const b = 0.6 + 0.075;
  m.area("telhado", "Telhado (troca das telhas e da trama)", [[-b, -b], [17.6 + b, -b], [17.6 + b, 7.2 + b], [-b, 7.2 + b]],
    { ajuste: "livre", forma: "quatro", telha: "fibrocimento", inclinacao: 15, altura: 3.2, beiral: 0.6, calha: "sim" });
  m.situacao = "substituir";
  m.calcadaEmVolta({ x0: 0, y0: 0, x1: 17.6, y1: 7.2 }, 1.2, "Calçada refeita");
  // Drenagem da frente: duas caixas e tubo até a rua.
  m.situacao = "executar";
  const yc = 7.2 + 0.075 + 1.2 + 0.6;
  m.ponto("caixa", "Caixa de passagem (frente da sala 1)", [1.0, yc]);
  m.ponto("caixa", "Caixa de passagem (frente da sala 2)", [10.0, yc]);
  m.linha("tubo", "Tubo de drenagem entre as caixas", [[1.0, yc], [10.0, yc]], { diametro: "400", profundidade: 0.8, largura: 0.8 });
  m.linha("tubo", "Tubo de drenagem até a rua", [[10.0, yc], [10.0, 14 - 2.2 - 0.2]], { diametro: "400", profundidade: 0.9, largura: 0.8 });
  return geometria(NOME_MANUTENCAO, 22, 14, m, {
    config: { estrutura: { ligada: false, soleira: 0 }, cobertura: { modo: "manual" }, acabamento: { externo: "nenhum" } },
  });
}

/** Arco de canto: flecha do trecho a→b que passa pelo ponto do arco de raio r com centro c. */
const flechaDoCanto = (a: Ponto, b: Ponto, c: Ponto, r: number) => {
  const mx = (a[0] + b[0]) / 2 - c[0], my = (a[1] + b[1]) / 2 - c[1];
  const d = Math.hypot(mx, my);
  return flechaPeloPonto(a, b, [c[0] + (mx / d) * r, c[1] + (my / d) * r]);
};

/**
 * Praça de bairro numa quadra de 36 × 26 m, no padrão dos memoriais de praças do interior do RJ:
 * meio-fio de concreto com cantos arredondados (raio 3 m), passeio de 2 m em concreto, praça central
 * e caminhos em bloco intertravado de 6 cm, quatro jardins com grama em placas e meio-fio de jardim,
 * e duas bocas de lobo ligadas na sarjeta.
 */
export function pracaDeBairro() {
  const m = new Montador("pc");
  const R = 3, X0 = 2, Y0 = 2, X1 = 38, Y1 = 28, P = 2;
  const cantos: { c: Ponto; a: Ponto; b: Ponto }[] = [
    { c: [X0 + R, Y0 + R], a: [X0, Y0 + R], b: [X0 + R, Y0] },
    { c: [X1 - R, Y0 + R], a: [X1 - R, Y0], b: [X1, Y0 + R] },
    { c: [X1 - R, Y1 - R], a: [X1, Y1 - R], b: [X1 - R, Y1] },
    { c: [X0 + R, Y1 - R], a: [X0 + R, Y1], b: [X0, Y1 - R] },
  ];
  // Meio-fio contínuo: retas e arcos alternados (sentido horário).
  const pts: Ponto[] = [], fl: number[] = [];
  for (const k of [0, 1, 2, 3]) { const q = cantos[k]; pts.push(q.a, q.b); fl.push(flechaDoCanto(q.a, q.b, q.c, R), 0); }
  m.add("guia", "Meio-fio da quadra", { pontos: pts, flechas: fl, fechado: true, props: { material: "cimento" } });
  // Passeio: quatro faixas retas e quatro cantos curvos.
  const I0 = X0 + P, I1 = X1 - P, J0 = Y0 + P, J1 = Y1 - P;
  const conc = { material: "cimento" };
  m.ret("calcada", "Passeio norte", { x0: X0 + R, x1: X1 - R, y0: Y0, y1: J0 }, conc);
  m.ret("calcada", "Passeio sul", { x0: X0 + R, x1: X1 - R, y0: J1, y1: Y1 }, conc);
  m.ret("calcada", "Passeio oeste", { x0: X0, x1: I0, y0: Y0 + R, y1: Y1 - R }, conc);
  m.ret("calcada", "Passeio leste", { x0: I1, x1: X1, y0: Y0 + R, y1: Y1 - R }, conc);
  const interno: Ponto[] = [[I0, J0], [I1, J0], [I1, J1], [I0, J1]];
  cantos.forEach((q, k) => {
    const i = interno[k];
    const contorno: Ponto[] = k % 2 === 0
      ? [q.a, q.b, [q.b[0], i[1]], i, [i[0], q.a[1]]]
      : [q.a, q.b, [i[0], q.b[1]], i, [q.a[0], i[1]]];
    m.add("calcada", `Passeio, canto ${["noroeste", "nordeste", "sudeste", "sudoeste"][k]}`, {
      fechado: true, pontos: contorno, flechas: [flechaDoCanto(q.a, q.b, q.c, R), 0, 0, 0, 0], props: conc,
    });
  });
  // Praça central e caminhos de 3 m em intertravado.
  const inter = { material: "intertravado" };
  const cx = 20, cy = 15;
  m.ret("calcada", "Praça central", { x0: cx - 6, x1: cx + 6, y0: cy - 6, y1: cy + 6 }, inter);
  m.ret("calcada", "Caminho oeste", { x0: I0, x1: cx - 6, y0: cy - 1.5, y1: cy + 1.5 }, inter);
  m.ret("calcada", "Caminho leste", { x0: cx + 6, x1: I1, y0: cy - 1.5, y1: cy + 1.5 }, inter);
  m.ret("calcada", "Caminho norte", { x0: cx - 1.5, x1: cx + 1.5, y0: J0, y1: cy - 6 }, inter);
  m.ret("calcada", "Caminho sul", { x0: cx - 1.5, x1: cx + 1.5, y0: cy + 6, y1: J1 }, inter);
  // Jardins: o que sobra entre passeio, caminhos e praça.
  const jardim = (nome: string, sx: number, sy: number) => {
    const q = (dx: number, dy: number): [number, number] => [cx + sx * dx, cy + sy * dy];
    const ext = (sx < 0 ? cx - I0 : I1 - cx), exty = (sy < 0 ? cy - J0 : J1 - cy);
    const c: [number, number][] = [q(1.5, exty), q(ext, exty), q(ext, 1.5), q(6, 1.5), q(6, 6), q(1.5, 6)];
    // Mantém o sentido horário na tela.
    m.area("canteiro", nome, sx * sy > 0 ? c : [...c].reverse());
  };
  jardim("Jardim noroeste", -1, -1); jardim("Jardim nordeste", 1, -1); jardim("Jardim sudeste", 1, 1); jardim("Jardim sudoeste", -1, 1);
  // Bocas de lobo na sarjeta da rua de baixo e ligação entre elas.
  m.ponto("caixa", "Caixa coletora junto ao meio-fio (oeste)", [12, Y1 + 0.5]);
  m.ponto("caixa", "Caixa coletora junto ao meio-fio (leste)", [28, Y1 + 0.5]);
  m.linha("tubo", "Ligação entre as caixas coletoras", [[12, Y1 + 0.5], [28, Y1 + 0.5]], { diametro: "400", profundidade: 1.0, largura: 0.8 });
  return geometria(NOME_PRACA, 40, 30, m);
}

/**
 * Microdrenagem de uma rua de 9 m entre passeios de 2,50 m, no padrão dos projetos de conjuntos
 * habitacionais do RJ: galeria de concreto Ø 400 mm no eixo com caixas de passagem a cada 35 m,
 * caixas coletoras junto ao meio-fio ligadas por ramais Ø 400 mm, e saída Ø 600 mm até o lançamento.
 * Meio-fio e passeios já existem (só aparecem no desenho).
 */
export function redeDrenagem() {
  const m = new Montador("dr");
  const L = 130, y0 = 5.5, y1 = 14.5, ye = 10;
  m.situacao = "existente";
  m.ret("calcada", "Passeio existente (norte)", { x0: 0, x1: L, y0: 3, y1: y0 });
  m.ret("calcada", "Passeio existente (sul)", { x0: 0, x1: L, y0: y1, y1: 17 });
  m.linha("guia", "Meio-fio existente (norte)", [[0, y0], [L, y0]]);
  m.linha("guia", "Meio-fio existente (sul)", [[0, y1], [L, y1]]);
  m.situacao = "executar";
  const xs = [10, 45, 80, 115];
  const prof = [1.2, 1.35, 1.5, 1.65];
  xs.forEach((x, i) => {
    m.ponto("caixa", `Caixa de passagem da galeria ${i + 1}`, [x, ye]);
    m.ponto("caixa", `Caixa coletora ${i + 1} (lado norte)`, [x, y0 + 0.4]);
    m.ponto("caixa", `Caixa coletora ${i + 1} (lado sul)`, [x, y1 - 0.4]);
    m.linha("tubo", `Ramal ${i + 1} norte`, [[x, y0 + 0.4], [x, ye]], { diametro: "400", profundidade: 1.0, largura: 0.8 });
    m.linha("tubo", `Ramal ${i + 1} sul`, [[x, y1 - 0.4], [x, ye]], { diametro: "400", profundidade: 1.0, largura: 0.8 });
    if (i < xs.length - 1)
      m.linha("tubo", `Galeria, trecho ${i + 1}–${i + 2}`, [[x, ye], [xs[i + 1], ye]], { diametro: "400", profundidade: (prof[i] + prof[i + 1]) / 2, largura: 1.0 });
  });
  m.linha("tubo", "Saída até o lançamento", [[xs[3], ye], [L - 2, ye]], { diametro: "600", profundidade: 1.8, largura: 1.3 });
  return geometria(NOME_DRENAGEM, L, 20, m);
}

/**
 * Quiosque de praça (lanchonete de 25 m² e dois sanitários acessíveis de 3,45 × 2,35 m, NBR 9050),
 * com rampa de 8,33% até a porta, calçada em volta, estacionamento em intertravado, gramado e drenagem
 * do estacionamento até a rua: mistura edificação, urbanização e drenagem num estudo só.
 */
export function quiosque() {
  const m = new Montador("qs");
  m.origem([3, 4]);
  const A = m.parede([0, 0], [9, 0], "Parede dos fundos");
  const B = m.parede([0, 5], [9, 5], "Parede da frente");
  const C = m.parede([0, 0], [0, 5], "Parede lateral esquerda");
  const D = m.parede([9, 0], [9, 5], "Parede lateral direita");
  m.parede([5.4, 0], [5.4, 5], "Parede entre quiosque e sanitários");
  m.parede([5.4, 2.5], [9, 2.5], "Parede entre os sanitários");
  m.vao("porta", B, [4.6, 5], { largura: 0.9 }, [4.6, 4], "Porta do quiosque");
  m.vao("janela", B, [2.0, 5], { largura: 2.4, altura: 1.1, peitoril: 1.1 }, undefined, "Janela do balcão");
  m.vao("janela", C, [0, 2.5], { largura: 1.2, altura: 1.0, peitoril: 1.2 }, undefined, "Janela lateral");
  m.vao("porta", D, [9, 1.6], { largura: 0.9 }, [8, 1.6], "Porta do sanitário masculino");
  m.vao("porta", D, [9, 3.4], { largura: 0.9 }, [8, 3.4], "Porta do sanitário feminino");
  m.vao("janela", A, [7.2, 0], { largura: 1.2, altura: 0.9, peitoril: 1.5, abertura: "basculante", acabamentoPeitoril: "nenhum" }, undefined, "Janela do sanitário masculino");
  m.vao("janela", B, [7.2, 5], { largura: 1.2, altura: 0.9, peitoril: 1.5, abertura: "basculante", acabamentoPeitoril: "nenhum" }, undefined, "Janela do sanitário feminino");
  m.comodo({ x0: 0, y0: 0, x1: 5.4, y1: 5, nome: "Quiosque", uso: "cozinha", pintura: "acetinado", revestimento: { de: 0, ate: 1.8 } });
  m.comodo({ x0: 5.4, y0: 0, x1: 9, y1: 2.5, nome: "Sanitário masculino", uso: "banheiro", rodape: false, impermeabilizar: true, revestimento: { de: 0, ate: 0 } });
  m.comodo({ x0: 5.4, y0: 2.5, x1: 9, y1: 5, nome: "Sanitário feminino", uso: "banheiro", rodape: false, impermeabilizar: true, revestimento: { de: 0, ate: 0 } });
  m.acabarComodos();
  m.louca("bacia", [5.85, 1.0]); m.louca("lavatorio", [8.2, 0.4]);
  m.louca("bacia", [5.85, 4.0]); m.louca("lavatorio", [8.2, 4.6]);
  // Calçada de 1,20 m em volta; na frente ela abre espaço para a rampa da porta.
  const f = 0.075, w = 1.2, cc = { material: "cimento" };
  m.ret("calcada", "Calçada (fundos)", { x0: -f - w, x1: 9 + f + w, y0: -f - w, y1: -f }, cc);
  m.ret("calcada", "Calçada (esquerda)", { x0: -f - w, x1: -f, y0: -f, y1: 5 + f + w }, cc);
  m.ret("calcada", "Calçada (direita)", { x0: 9 + f, x1: 9 + f + w, y0: -f, y1: 5 + f + w }, cc);
  m.ret("calcada", "Calçada da frente (esquerda da rampa)", { x0: -f, x1: 3.85, y0: 5 + f, y1: 5 + f + w }, cc);
  m.ret("calcada", "Calçada da frente (direita da rampa)", { x0: 5.35, x1: 9 + f, y0: 5 + f, y1: 5 + f + w }, cc);
  // Rampa de 1,50 m vencendo os 15 cm da soleira a 8,33% (1,80 m), com corrimão duplo.
  m.ret("rampa", "Rampa de acesso", { x0: 3.85, x1: 5.35, y0: 5 + f, y1: 5 + f + 1.8 }, { corrimao: "sim" });
  m.ret("calcada", "Patamar da rampa e passeio até o estacionamento", { x0: 3.25, x1: 11, y0: 5 + f + 1.8, y1: 5 + f + 3.0 }, cc);
  // Estacionamento de 14 × 10 m (8 vagas de 2,50 × 5,00 m e circulação) com meio-fio.
  m.origem([0, 0]);
  m.ret("calcada", "Estacionamento", { x0: 14, x1: 28, y0: 2, y1: 12 }, { material: "intertravado" });
  m.linha("guia", "Meio-fio do estacionamento", [[14, 2], [28, 2], [28, 12], [14, 12]], {}, { fechado: true });
  m.ret("canteiro", "Gramado", { x0: 1, x1: 13, y0: 13, y1: 19 });
  // Drenagem: duas caixas no pé do estacionamento e tubo até a rede da rua.
  m.ponto("caixa", "Caixa de passagem (estacionamento, oeste)", [15, 12.6]);
  m.ponto("caixa", "Caixa de passagem (estacionamento, leste)", [27, 12.6]);
  m.linha("tubo", "Tubo entre as caixas", [[15, 12.6], [27, 12.6]], { diametro: "400", profundidade: 0.8, largura: 0.8 });
  m.linha("tubo", "Tubo até a rede da rua", [[27, 12.6], [27, 19.8]], { diametro: "400", profundidade: 1.0, largura: 0.8 });
  return geometria(NOME_QUIOSQUE, 30, 20, m);
}
