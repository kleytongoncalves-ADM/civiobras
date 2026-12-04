export const normalizarAnp = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

export type PrecoAnp = {
  cnpj: string; coleta: string; uf: string; municipio: string; municipioBusca: string;
  posto: string; endereco: string; preco: number; fonte: string;
};

const camposCsv = (linha: string) => (linha.match(/("(?:[^"]|"")*"|[^;]*)(?:;|$)/g) ?? [])
  .map((c) => c.replace(/;$/, "").replace(/^"|"$/g, "").replaceAll('""', '"').trim());

/** Mantém a última coleta publicada de cada revenda para gasolina comum. */
export function lerPrecosAnp(csv: string, fonte: string): PrecoAnp[] {
  const linhas = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  const colunas = camposCsv(linhas[0]).map(normalizarAnp);
  const nomes = ["CNPJ DA REVENDA", "DATA DA COLETA", "ESTADO - SIGLA", "MUNICIPIO", "REVENDA", "NOME DA RUA", "NUMERO RUA", "BAIRRO", "VALOR DE VENDA", "PRODUTO"];
  const indices = nomes.map((n) => colunas.indexOf(n));
  if (indices.includes(-1)) throw new Error("As colunas do CSV da ANP não correspondem ao formato esperado.");
  const porPosto = new Map<string, PrecoAnp>();
  const menorColeta = new Date(Date.now() - 150 * 86400000).toISOString().slice(0, 10);
  for (let i = 1; i < linhas.length; i++) {
    if (!linhas[i]) continue;
    const campos = camposCsv(linhas[i]);
    const [cnpjBruto, data, uf, municipio, posto, rua, numero, bairro, valor, produto] = indices.map((n) => campos[n] ?? "");
    if (normalizarAnp(produto) !== "GASOLINA") continue;
    const cnpj = cnpjBruto.replace(/\D/g, "");
    const [dia, mes, ano] = data.split("/");
    const coleta = `${ano}-${mes}-${dia}`;
    const preco = Number(valor.replace(",", "."));
    const instante = new Date(`${coleta}T00:00:00Z`);
    if (cnpj.length !== 14 || !/^[A-Z]{2}$/.test(uf) || !municipio || !posto || !Number.isFinite(preco) || preco <= 0
      || !Number.isFinite(instante.valueOf()) || instante.toISOString().slice(0, 10) !== coleta || coleta < menorColeta) continue;
    if ((porPosto.get(cnpj)?.coleta ?? "") >= coleta) continue;
    porPosto.set(cnpj, { cnpj, coleta, uf, municipio, municipioBusca: normalizarAnp(municipio), posto, endereco: [rua, numero, bairro].filter(Boolean).join(", "), preco, fonte });
  }
  return [...porPosto.values()];
}
