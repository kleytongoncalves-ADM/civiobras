import Link from "@/componentes/Ligacao";

const busca = [["composicoes", "Composições"], ["insumos", "Insumos"]];
const atualizacao = [["cargas", "Cargas"], ["cobertura", "Cobertura"], ["classificacao", "Classificação"]];

export function AbasPrecos({ ver, tabela, busca: termo }: { ver: string; tabela?: string; busca?: string }) {
  const grupo = atualizacao.some(([v]) => v === ver) ? "cargas" : ver === "proprias" ? ver : "composicoes";
  const opcoes = grupo === "cargas" ? atualizacao : grupo === "composicoes" ? busca : [];
  function destino(v: string) {
    const q = new URLSearchParams({ ver: v });
    if (tabela) q.set("tabela", tabela);
    if (termo) q.set("busca", termo);
    return "/precos?" + q.toString();
  }
  return (
    <>
      <nav className="abas" style={{ flexWrap: "wrap" }} aria-label="Seções da base de preços">
        {[["composicoes", "Buscar"], ["proprias", "Minhas composições"], ["cargas", "Atualização"]].map(([v, nome]) => (
          <Link key={v} href={destino(v)} className={grupo === v ? "aba aba-ativa" : "aba"} aria-current={grupo === v ? "page" : undefined}>{nome}</Link>
        ))}
      </nav>
      {opcoes.length > 0 && <nav className="chips" style={{ marginBottom: 14, flexWrap: "wrap" }} aria-label="Opções da base">
        {opcoes.map(([v, nome]) => (
          <Link key={v} href={destino(v)} className={v === ver ? "chip chip-ativo" : "chip"} aria-current={v === ver ? "page" : undefined}>{nome}</Link>
        ))}
      </nav>}
    </>
  );
}
