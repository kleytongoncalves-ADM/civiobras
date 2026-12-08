/**
 * Quantitativos das obras de arte especiais (ponte, passarela), dos pilares de apoio e da recuperação estrutural.
 *
 * São estimativas paramétricas até o projeto estrutural: as medidas da seção (vão, número e altura das vigas,
 * espessura da laje, taxa de armadura, consumo de resina) ficam nas propriedades do elemento, todas editáveis,
 * e os preços vêm das composições publicadas (SICRO e SINAPI). Nada aqui inventa preço.
 */
export type ResultadoOae = { q: number; memoria: string };

const num = (v: unknown, padrao: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : padrao;
};
const f2 = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Volume de um aparelho de apoio de neoprene fretado 30 × 40 × 5 cm, em dm³. */
export const VOLUME_APARELHO_DM3 = 3 * 4 * 0.5;

/** Seção do tabuleiro em vigas pré-moldadas e laje moldada no local. */
export function secaoDoTabuleiro(p: Record<string, unknown>) {
  return {
    largura: num(p.largura, 10),
    vao: num(p.vao, 15),
    vigas: Math.max(2, Math.round(num(p.vigas, 4))),
    alturaViga: num(p.alturaViga, 1.2),
    larguraViga: num(p.larguraViga, 0.4),
    espLaje: num(p.espLaje, 0.2),
    taxa: num(p.taxaAco, 100),
    cota: num(p.cota, 6),
  };
}

export const vaosDe = (L: number, vao: number) => Math.max(1, Math.ceil(L / vao - 1e-6));

/** Medidas "oae:*". L é o comprimento do eixo desenhado (m). */
export function medirOae(item: string, medida: string, p: Record<string, unknown>, L: number): ResultadoOae | null {
  const chave = medida.slice(4);
  if (item === "tabuleiro") {
    const s = secaoDoTabuleiro(p);
    const n = vaosDe(L, s.vao);
    const vLaje = L * s.largura * s.espLaje;
    const vVigas = s.vigas * L * s.larguraViga * s.alturaViga;
    const concreto = vLaje + vVigas;
    switch (chave) {
      case "concreto": return { q: concreto, memoria: `laje ${f2(L)} × ${f2(s.largura)} × ${f2(s.espLaje)} = ${f2(vLaje)} m³ + ${s.vigas} vigas × ${f2(L)} × ${f2(s.larguraViga)} × ${f2(s.alturaViga)} = ${f2(vVigas)} m³` };
      case "aco": return { q: concreto * s.taxa, memoria: `${f2(concreto)} m³ × ${f2(s.taxa)} kg/m³` };
      case "formaLaje": {
        const fundo = Math.max(0, L * (s.largura - s.vigas * s.larguraViga)), bordas = 2 * L * s.espLaje;
        return { q: fundo + bordas, memoria: `fundo ${f2(L)} × (${f2(s.largura)} − ${s.vigas} × ${f2(s.larguraViga)}) + bordas 2 × ${f2(L)} × ${f2(s.espLaje)} = ${f2(fundo + bordas)} m²` };
      }
      case "formaVigas": return { q: s.vigas * L * (2 * s.alturaViga + s.larguraViga), memoria: `${s.vigas} vigas × ${f2(L)} m × (2 × ${f2(s.alturaViga)} + ${f2(s.larguraViga)})` };
      case "lancamento": return { q: s.vigas * n, memoria: `${s.vigas} vigas × ${n} ${n > 1 ? "vãos" : "vão"} de até ${f2(s.vao)} m` };
      case "apoios": return { q: 2 * s.vigas * n * VOLUME_APARELHO_DM3, memoria: `2 apoios × ${s.vigas} vigas × ${n} ${n > 1 ? "vãos" : "vão"} × ${f2(VOLUME_APARELHO_DM3)} dm³ (30 × 40 × 5 cm)` };
      case "juntas": return { q: s.largura * (n + 1), memoria: `${f2(s.largura)} m × ${n + 1} juntas (nas cabeceiras e entre vãos)` };
      case "bordas": return { q: 2 * L, memoria: `2 lados × ${f2(L)} m` };
      case "pavimento": return { q: L * s.largura, memoria: `${f2(L)} × ${f2(s.largura)} m` };
    }
  }
  if (item === "passarela") {
    const vao = num(p.vao, 25), larg = num(p.largura, 2), esp = num(p.espPiso, 0.1);
    const n = vaosDe(L, vao);
    switch (chave) {
      case "vaos": return { q: n, memoria: `${f2(L)} m em ${n} ${n > 1 ? "vãos" : "vão"} de até ${f2(vao)} m` };
      case "piso": return { q: L * larg * esp, memoria: `${f2(L)} × ${f2(larg)} × ${f2(esp)} m` };
      case "pisoAco": return { q: L * larg * esp * num(p.taxaAco, 80), memoria: `${f2(L * larg * esp)} m³ × ${f2(num(p.taxaAco, 80))} kg/m³` };
      case "guardaCorpo": return { q: 2 * L, memoria: `2 lados × ${f2(L)} m` };
    }
  }
  if (item === "pilarPonte") {
    const d = num(p.diametro, 1), h = num(p.altura, 6), n = Math.max(1, Math.round(num(p.quantidade, 2)));
    const de = num(p.diametroEstaca, 1), le = num(p.comprimentoEstaca, 12);
    const aS = Math.PI * (d / 2) ** 2, aE = Math.PI * (de / 2) ** 2;
    switch (chave) {
      case "concreto": return { q: n * aS * h, memoria: `${n} × π × (${f2(d)}/2)² × ${f2(h)} m` };
      case "aco": return { q: n * aS * h * num(p.taxaAco, 120), memoria: `${f2(n * aS * h)} m³ × ${f2(num(p.taxaAco, 120))} kg/m³` };
      case "forma": return { q: n * Math.PI * d * h, memoria: `${n} × π × ${f2(d)} × ${f2(h)} m` };
      case "estaca": return { q: n * aE * le, memoria: `${n} estacas × π × (${f2(de)}/2)² × ${f2(le)} m` };
      case "acoEstaca": return { q: n * aE * le * num(p.taxaEstaca, 60), memoria: `${f2(n * aE * le)} m³ × ${f2(num(p.taxaEstaca, 60))} kg/m³` };
    }
  }
  if (item === "fissura") {
    const sel = num(p.consumoSelagem, 0.25), inj = num(p.consumoInjecao, 0.2), esp = num(p.espacamento, 0.25);
    switch (chave) {
      case "selagem": return { q: L * sel, memoria: `${f2(L)} m × ${f2(sel)} kg/m` };
      case "injecao": return { q: L * inj, memoria: `${f2(L)} m × ${f2(inj)} kg/m` };
      case "bicos": { const b = Math.floor(L / esp) + 1; return { q: b, memoria: `${f2(L)} m ÷ ${f2(esp)} m + 1 = ${b} bicos` }; }
    }
  }
  return null;
}
