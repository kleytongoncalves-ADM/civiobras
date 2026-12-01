/**
 * Cronograma estimado do orçamento: sugestão de prazo pelo cadastro da obra, redistribuição dos
 * percentuais quando o número de períodos muda e conversão para meses do calendário, usada para
 * comparar a estimativa do orçamento com o cronograma contratual e com a previsão da execução.
 */

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const UNIDADE = 10_000; // percentuais com 4 casas, em inteiros para a soma fechar sem sobra

/** Meses entre duas datas ISO, contando o mês inicial; 1 a 60. */
export function mesesEntre(inicio: string, fim: string) {
  const [ai, mi, di] = inicio.split("-").map(Number);
  const [af, mf, df] = fim.split("-").map(Number);
  return Math.max(1, Math.min(60, (af - ai) * 12 + (mf - mi) + (df >= di ? 1 : 0)));
}

export type SugestaoPrazo = { inicio: string; periodos: number; fim: string | null };

/** Prazo que o cadastro da obra sugere (datas previstas). Só em meses. */
export function sugestaoDaObra(obra: { dataInicioPrevista?: string | null; dataFimPrevista?: string | null } | null): SugestaoPrazo | null {
  if (!obra?.dataInicioPrevista || !obra.dataFimPrevista) return null;
  return { inicio: obra.dataInicioPrevista, periodos: mesesEntre(obra.dataInicioPrevista, obra.dataFimPrevista), fim: obra.dataFimPrevista };
}

const inteiro = (v: string | number | undefined) => Math.round((Number(String(v ?? "0").replace(",", ".")) || 0) * UNIDADE);

/**
 * Redistribui os percentuais de uma etapa de `de` para `para` períodos, mantendo o formato da curva:
 * o acumulado no novo período k é o acumulado antigo no ponto k·de/para (interpolação linear).
 * A soma da etapa não muda.
 */
export function redistribuir(pcts: Record<number, string | number>, de: number, para: number): Record<number, string> {
  const acum = [0];
  for (let p = 1; p <= de; p++) acum.push(acum[p - 1] + inteiro(pcts[p]));
  const em = (x: number) => {
    const i = Math.floor(x);
    if (i >= de) return acum[de];
    return acum[i] + (acum[i + 1] - acum[i]) * (x - i);
  };
  const saida: Record<number, string> = {};
  let antes = 0;
  for (let k = 1; k <= para; k++) {
    const agora = k === para ? acum[de] : Math.round(em((k * de) / para));
    const v = agora - antes;
    if (v > 0) saida[k] = (v / UNIDADE).toFixed(4);
    antes = agora;
  }
  return saida;
}

/** Mês do calendário (AAAA-MM) e rótulo curto ("fev/27") do período `p` (1, 2, ...) a partir do início. */
export function mesDoPeriodo(inicio: string, unidade: "semana" | "mes", p: number) {
  const [a, m, d] = inicio.split("-").map(Number);
  const data = unidade === "mes" ? new Date(Date.UTC(a, m - 1 + (p - 1), 1)) : new Date(Date.UTC(a, m - 1, d + 7 * (p - 1)));
  const chave = `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, "0")}`;
  return { chave, rotulo: rotuloMes(chave) };
}

export const rotuloMes = (chave: string) => `${MESES[Number(chave.slice(5, 7)) - 1]}/${chave.slice(2, 4)}`;

/** Soma valores por mês do calendário. */
export function somarPorMes(valores: { chave: string; valor: number }[]) {
  const m = new Map<string, number>();
  for (const v of valores) m.set(v.chave, (m.get(v.chave) ?? 0) + v.valor);
  return m;
}

/** Meses consecutivos entre a menor e a maior chave (AAAA-MM). */
export function mesesConsecutivos(chaves: string[]) {
  if (!chaves.length) return [];
  const ord = [...chaves].sort();
  let [a, m] = ord[0].split("-").map(Number);
  const fim = ord[ord.length - 1];
  const lista: string[] = [];
  for (let i = 0; i < 240; i++) {
    const k = `${a}-${String(m).padStart(2, "0")}`;
    lista.push(k);
    if (k >= fim) break;
    m += 1;
    if (m > 12) { m = 1; a += 1; }
  }
  return lista;
}
