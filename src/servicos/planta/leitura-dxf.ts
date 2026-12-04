import type { Ponto } from "./geometria";

export type TracoDxf = { camada: string; cota: number; pontos: Ponto[]; fechado: boolean };
export type LeituraDxf = { metrosPorUnidade: number | null; tracos: TracoDxf[]; ignoradas: Record<string, number> };
const ESCALA: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 7: 1000, 10: 0.9144, 14: 0.1 };

/** Lê apenas geometria plana do Model Space de um DXF ASCII. */
export function lerDxf(texto: string): LeituraDxf {
  const linhas = texto.replace(/^\uFEFF/, "").trimEnd().split(/\r\n|\r|\n/);
  if (linhas.length < 8 || linhas.length % 2 || !linhas.every((l, i) => i % 2 || /^\s*\d+\s*$/.test(l))) {
    throw new Error("Arquivo inválido. Exporte o desenho do AutoCAD como DXF ASCII.");
  }
  type Campo = { codigo: number; valor: string };
  const campos: Campo[] = [];
  for (let i = 0; i < linhas.length; i += 2) campos.push({ codigo: Number(linhas[i]), valor: linhas[i + 1].trim() });
  if (campos.at(-1)?.codigo !== 0 || campos.at(-1)?.valor !== "EOF") throw new Error("O arquivo DXF está incompleto.");
  const unidade = campos.findIndex((c) => c.codigo === 9 && c.valor === "$INSUNITS");
  const metrosPorUnidade = unidade >= 0 && campos[unidade + 1]?.codigo === 70 ? ESCALA[Number(campos[unidade + 1].valor)] ?? null : null;
  const inicio = campos.findIndex((c, i) => c.codigo === 0 && c.valor === "SECTION" && campos[i + 1]?.codigo === 2 && campos[i + 1].valor === "ENTITIES");
  if (inicio < 0) throw new Error("Nenhuma seção de desenho encontrada no DXF.");
  const fim = campos.findIndex((c, i) => i > inicio && c.codigo === 0 && c.valor === "ENDSEC");
  if (fim < 0) throw new Error("O desenho DXF está incompleto.");

  const tracos: TracoDxf[] = [];
  const ignoradas: Record<string, number> = Object.create(null);
  const rejeitar = (motivo: string) => { ignoradas[motivo] = (ignoradas[motivo] ?? 0) + 1; };
  for (let i = inicio + 2; i < fim;) {
    const entidade = campos[i++];
    if (entidade.codigo !== 0) continue;
    const itens: Campo[] = [];
    while (i < fim && campos[i].codigo !== 0) itens.push(campos[i++]);
    const valor = (k: number) => itens.find((c) => c.codigo === k)?.valor;
    const num = (k: number, padrao = NaN) => {
      const v = valor(k);
      return v == null ? padrao : v ? Number(v) : NaN;
    };
    if (num(67, 0) !== 0 || (valor(410) && valor(410)?.toLowerCase() !== "model")) { rejeitar("Espaço do papel"); continue; }
    if (!["LINE", "LWPOLYLINE"].includes(entidade.valor)) { rejeitar(entidade.valor); continue; }
    if (num(210, 0) !== 0 || num(220, 0) !== 0 || num(230, 1) !== 1 || num(39, 0) !== 0) { rejeitar("Geometria fora do plano XY"); continue; }
    const linha = entidade.valor === "LINE";
    const cota = linha ? num(30, 0) : num(38, 0);
    if (linha && num(31, 0) !== cota) { rejeitar("Linha inclinada"); continue; }
    if (!linha && itens.some((c) => c.codigo === 42 && Number(c.valor) !== 0)) { rejeitar("Polilinha com arcos"); continue; }
    const pontos: Ponto[] = linha ? [[num(10), num(20)], [num(11), num(21)]] : [];
    if (!linha) for (let j = 0; j < itens.length; j++) {
      if (itens[j].codigo !== 10) continue;
      const y = itens[j + 1];
      pontos.push([Number(itens[j].valor || NaN), y?.codigo === 20 ? Number(y.valor || NaN) : NaN]);
    }
    const fechado = !linha && (num(70, 0) & 1) === 1;
    const minimo = fechado ? 3 : 2;
    if (!Number.isFinite(cota) || pontos.length < minimo || pontos.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) { rejeitar("Coordenadas inválidas"); continue; }
    tracos.push({ camada: valor(8)?.slice(0, 150) || "0", cota, pontos, fechado });
  }
  return { metrosPorUnidade, tracos, ignoradas };
}
