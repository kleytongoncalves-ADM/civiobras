import type { Ponto } from "./geometria";

export type TracoDxf = { camada: string; cota: number; pontos: Ponto[]; fechado: boolean };
export type TextoDxf = { camada: string; texto: string; x: number; y: number; altura: number };
export type LeituraDxf = { metrosPorUnidade: number | null; tracos: TracoDxf[]; textos: TextoDxf[]; ignoradas: Record<string, number> };
const ESCALA: Record<number, number> = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 7: 1000, 10: 0.9144, 14: 0.1 };

const volta = Math.PI * 2;

function pontosDoArco(cx: number, cy: number, raio: number, inicio: number, abertura: number): Ponto[] {
  const partes = Math.max(2, Math.ceil(Math.abs(abertura) / (Math.PI / 36)));
  return Array.from({ length: partes + 1 }, (_, i) => {
    const angulo = inicio + abertura * i / partes;
    return [cx + raio * Math.cos(angulo), cy + raio * Math.sin(angulo)];
  });
}

function expandirPolilinha(pontos: Ponto[], curvas: number[], fechado: boolean): Ponto[] {
  return pontos.flatMap((a, i) => {
    const b = pontos[i + 1] ?? (fechado ? pontos[0] : undefined);
    const curva = curvas[i];
    if (!b || !curva) return [a];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const corda = Math.hypot(dx, dy);
    if (!corda) return [a];
    const deslocamento = (1 / curva - curva) / 4;
    const cx = (a[0] + b[0]) / 2 - dy * deslocamento;
    const cy = (a[1] + b[1]) / 2 + dx * deslocamento;
    const raio = Math.hypot(a[0] - cx, a[1] - cy);
    return [a, ...pontosDoArco(cx, cy, raio, Math.atan2(a[1] - cy, a[0] - cx), 4 * Math.atan(curva)).slice(1, -1)];
  });
}

/** Tira os códigos de formatação do AutoCAD (\\P, \\f...;, {}, %%d, %%c) do texto. */
function limparTexto(t: string): string {
  return t.replace(/\\P/g, " ").replace(/\\[fFHCWQTAp][^;\\]*;/g, "").replace(/\\[LlOoKk]/g, "").replace(/[{}]/g, "")
    .replace(/%%[dD]/g, "°").replace(/%%[cC]/g, "Ø").replace(/%%[pP]/g, "±").replace(/%%[uUoO]/g, "").replace(/\s+/g, " ").trim();
}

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
  const textos: TextoDxf[] = [];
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
    if (entidade.valor === "TEXT" || entidade.valor === "MTEXT") {
      // Títulos ("PLANTA BAIXA - TÉRREO") identificam os andares; o texto não vira elemento.
      const bruto = entidade.valor === "MTEXT" ? itens.filter((c) => c.codigo === 3 || c.codigo === 1).map((c) => c.valor).join("") : valor(1) ?? "";
      const texto = limparTexto(bruto);
      const x = num(10), y = num(20);
      if (texto && Number.isFinite(x) && Number.isFinite(y) && textos.length < 5000) textos.push({ camada: valor(8)?.slice(0, 150) || "0", texto: texto.slice(0, 200), x, y, altura: num(40, 0) || 0 });
      continue;
    }
    if (!["LINE", "LWPOLYLINE", "ARC", "CIRCLE"].includes(entidade.valor)) { rejeitar(entidade.valor); continue; }
    if (num(210, 0) !== 0 || num(220, 0) !== 0 || num(230, 1) !== 1 || num(39, 0) !== 0) { rejeitar("Geometria fora do plano XY"); continue; }
    const linha = entidade.valor === "LINE";
    const poli = entidade.valor === "LWPOLYLINE";
    const circulo = entidade.valor === "CIRCLE";
    const cota = poli ? num(38, 0) : num(30, 0);
    if (linha && num(31, 0) !== cota) { rejeitar("Linha inclinada"); continue; }
    const curvas: number[] = [];
    let pontos: Ponto[] = linha ? [[num(10), num(20)], [num(11), num(21)]] : [];
    if (poli) for (let j = 0; j < itens.length; j++) {
      if (itens[j].codigo !== 10) continue;
      const y = itens[j + 1];
      pontos.push([Number(itens[j].valor || NaN), y?.codigo === 20 ? Number(y.valor || NaN) : NaN]);
      let curva = 0;
      while (j + 1 < itens.length && itens[j + 1].codigo !== 10) {
        const campo = itens[++j];
        if (campo.codigo === 42) curva = campo.valor ? Number(campo.valor) : NaN;
      }
      curvas.push(curva);
    }
    const fechado = circulo || (poli && (num(70, 0) & 1) === 1);
    if (!linha && !poli) {
      const raio = num(40), inicio = circulo ? 0 : num(50) * Math.PI / 180;
      const fimArco = circulo ? volta : num(51) * Math.PI / 180;
      const abertura = circulo ? volta : ((fimArco - inicio) % volta + volta) % volta;
      if (!Number.isFinite(raio) || raio <= 0 || !Number.isFinite(abertura) || !abertura) {
        rejeitar("Arco ou círculo inválido");
        continue;
      }
      pontos = pontosDoArco(num(10), num(20), raio, inicio, abertura);
      if (circulo) pontos.pop();
    }
    const minimo = fechado ? 3 : 2;
    if (!Number.isFinite(cota) || pontos.length < minimo || pontos.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) { rejeitar("Coordenadas inválidas"); continue; }
    if (poli) {
      if (curvas.some((c) => !Number.isFinite(c))) { rejeitar("Curvatura inválida"); continue; }
      pontos = expandirPolilinha(pontos, curvas, fechado);
    }
    if (pontos.length > 500 || pontos.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) {
      rejeitar("Traçado acima do limite ou inválido");
      continue;
    }
    tracos.push({ camada: valor(8)?.slice(0, 150) || "0", cota, pontos, fechado });
  }
  return { metrosPorUnidade, tracos, textos, ignoradas };
}
