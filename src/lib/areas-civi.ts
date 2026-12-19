/** Só as abas conhecidas são agrupadas. A ficha, a sessão e as ações permanecem nas rotas originais. */
const grupos: Record<string, string[]> = {
  "/inicio": ["/gerencial", "/mapa"],
  "/orcamentos": ["/cotacoes", "/estudos"],
  "/orcamentos/novo": ["/orcamentos/importar", "/orcamentos/basico"],
  "/orcamentos/:id": ["montar", "planilhas", "cronograma", "abc", "prazo", "nota", "versoes", "ifc", "3d", "cotacoes"],
  "/cotacoes/:id": ["fornecedores", "comparativo", "apuracao", "historico"],
  "/precos": ["/precos/classificacao", "/precos/cobertura", "/precos/composicoes/nova"],
  "/obras": ["/cronograma", "/diario", "/suprimentos", "/equipes", "/qualidade", "/seguranca", "/documentos", "/obras/arquivo"],
  "/obras/nova": ["/comecar/em-andamento"],
  "/obras/:id": ["orcamento", "cronograma", "diario", "equipes", "qualidade", "seguranca", "suprimentos", "contrato", "medicoes", "pagamentos", "documentos", "linha-do-tempo"],
  "/contratos": ["/medicoes", "/pagamentos"],
  "/contratos/:id": ["formalizacao", "prazo", "posicoes"],
  "/cadastros": ["/imoveis", "/veiculos", "/ordens-servico", "/contratos/empresas", "/suprimentos/fornecedores", "/suprimentos/materiais", "/comunicacoes", "/comunicacoes/contatos", "/comunicacoes/historico"],
  "/configuracoes": ["/configuracoes/empresa", "/administracao/usuarios", "/administracao/auditoria", "/minha-conta", "/comunicacoes/configuracao"],
};

export const abasCivi = Object.entries(grupos).flatMap(([source, abas]) => abas.map(aba => ({
  source,
  destination: aba.startsWith("/") ? aba : source + "/" + aba,
  secao: aba.split("/").at(-1)!,
})));

const porDestino = new Map(abasCivi.map(a => [a.destination, a]));
const porSecao = new Map(abasCivi.map(a => [a.source + "?" + a.secao, a.destination]));

function partes(caminho: string) {
  const m = /^\/(obras|orcamentos|cotacoes|contratos)\/([\da-f-]{36})(\/.*)?$/i.exec(caminho);
  return m ? { modelo: "/" + m[1] + "/:id" + (m[3] ?? ""), id: m[2] } : { modelo: caminho, id: "" };
}

export function enderecoDaArea(href: string) {
  const [caminho] = href.split(/[?#]/);
  if (caminho === "/comecar") {
    const resto = href.slice(caminho.length).replace(/^\?/, "&");
    return "/inicio?novo=1" + resto;
  }
  const { modelo, id } = partes(caminho);
  const aba = porDestino.get(modelo);
  if (!aba || /[?&]secao=/.test(href)) return href;
  const resto = href.slice(caminho.length).replace(/^\?/, "&");
  return aba.source.replace(":id", id) + "?secao=" + aba.secao + resto;
}

export function rotaDaAba(caminho: string, secao: string | null) {
  if (!secao) return caminho;
  const { modelo, id } = partes(caminho);
  return porSecao.get(modelo + "?" + secao)?.replace(":id", id) ?? caminho;
}

/** Um filtro relativo limpa os filtros anteriores, sem sair da aba aberta. */
export function enderecoDoLink(href: string, caminho: string, secao: string | null) {
  if (href.startsWith("?") && secao && rotaDaAba(caminho, secao) !== caminho && !/[?&]secao=/.test(href)) {
    return caminho + "?secao=" + encodeURIComponent(secao) + (href.length > 1 ? "&" + href.slice(1) : "");
  }
  return enderecoDaArea(href);
}
