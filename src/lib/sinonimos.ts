/**
 * Nomes do canteiro que as bases escrevem de outro jeito. Na pesquisa da base de preços, quem digita
 * um destes termos também encontra as descrições oficiais equivalentes. Só nomes técnicos de uso comum.
 */
const GRUPOS: string[][] = [
  ["reboco", "massa única", "emboço"],
  ["tijolo", "bloco cerâmico"],
  ["meio-fio", "meio fio", "guia"],
  ["asfalto", "asfált", "concreto betuminoso", "cbuq"],
  ["cbuq", "concreto betuminoso", "asfált"],
  ["drywall", "gesso acartonado"],
  ["calçada", "passeio"],
  ["bueiro", "galeria", "bsct", "bstc"],
  ["caixa d'água", "reservatório", "caixa de água"],
  ["fio", "cabo"],
  ["lâmpada", "luminária"],
  ["telhado", "cobertura", "telhamento"],
  ["contrapiso", "regularização"],
  ["boca de lobo", "boca-de-lobo", "caixa com grelha"],
  ["pv", "poço de visita"],
  ["grade", "gradil"],
  ["laje", "lajota"],
  ["portão", "portao"],
  ["concreto usinado", "concreto fck", "bombeável"],
  ["piso tátil", "piso podotátil", "tátil"],
];

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const normalizar = (t: string) => semAcento(t).trim();
const MAPA = new Map<string, string[]>();
for (const g of GRUPOS) {
  const chave = normalizar(g[0]);
  MAPA.set(chave, [...new Set([...(MAPA.get(chave) ?? []), ...g])]);
}

/** Expressões equivalentes ao termo digitado (inclui o próprio termo). */
export function equivalentes(termo: string): string[] {
  return MAPA.get(normalizar(termo)) ?? [termo];
}

/**
 * Separa o texto da busca em termos, mantendo juntas as expressões conhecidas de mais de uma palavra
 * ("boca de lobo", "caixa d'água"), para que a equivalência valha para elas também.
 */
export function termosDaBusca(busca: string, limite = 6): string[] {
  let resto = ` ${busca.trim().replace(/\s+/g, " ")} `;
  const achados: string[] = [];
  for (const chave of MAPA.keys()) {
    if (!chave.includes(" ")) continue;
    const i = semAcento(resto).indexOf(` ${chave} `);
    if (i < 0) continue;
    achados.push(resto.slice(i + 1, i + 1 + chave.length));
    resto = `${resto.slice(0, i)} ${resto.slice(i + 1 + chave.length)}`;
  }
  return [...achados, ...resto.split(" ").filter(Boolean)].slice(0, limite);
}
