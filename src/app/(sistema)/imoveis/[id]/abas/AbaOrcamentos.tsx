import Link from "@/componentes/Ligacao";
import { Calculator, FileSpreadsheet, ListChecks, PencilLine } from "lucide-react";
import { EtiquetaOrcamento } from "@/componentes/EtiquetaOrcamento";
import { dataHora } from "@/lib/formato";
import { listarImportacoes } from "@/servicos/importacao-orcamento";
import type { Ator } from "@/servicos/obras";
import { rotuloOrcamento, type SituacaoOrcamento } from "@/servicos/orcamentos";
import { pode } from "@/servicos/permissoes";
import type { ConteudoImovel } from "./tipos";

/** Os três jeitos de começar um orçamento. Usado na ficha do imóvel e na página Orçamentos. */
export function NovoOrcamentoEscolhas({ consulta }: { consulta: string }) {
  const q = consulta ? `?${consulta}` : "";
  return (
    <div className="escolhas">
      <Link href={`/orcamentos/basico${q}`} className="escolha"><PencilLine aria-hidden="true" /><div><b>Orçamento básico</b><span>Objeto, unidade, quantidade, preço e referência numa tela só.</span></div></Link>
      <Link href={`/orcamentos/importar${q}`} className="escolha"><FileSpreadsheet aria-hidden="true" /><div><b>Importar planilhas</b><span>Sintética e analítica em Excel, com conferência antes de gravar.</span></div></Link>
      <Link href={`/orcamentos/novo${q}`} className="escolha"><ListChecks aria-hidden="true" /><div><b>Montar pela base de preços</b><span>Composições SINAPI, SICRO e SCO, com BDI e cronograma.</span></div></Link>
    </div>
  );
}

export async function AbaOrcamentos({ ator, dados }: { ator: Ator; dados: ConteudoImovel }) {
  const { imovel: i, orcamentos } = dados;
  const cria = i.situacao === "ativo" && pode(ator, "orcamento.editar");
  const importacoes = await listarImportacoes(ator, { imovelId: i.id });
  return (
    <div style={{ display: "grid", gap: 16 }}>
      {cria && (
        <section className="cartao" id="novo">
          <h2 className="cartao-titulo">Novo orçamento</h2>
          <div style={{ marginTop: 10 }}><NovoOrcamentoEscolhas consulta={`imovel=${i.id}`} /></div>
        </section>
      )}

      {importacoes.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo"><FileSpreadsheet aria-hidden="true" /> Planilhas em conferência</h2>
          <ul className="lista-simples" style={{ marginTop: 8 }}>
            {importacoes.map((m) => (
              <li key={m.id}><Link href={`/orcamentos/importar/${m.id}`} className="forte">{m.nome ?? "Planilha sem itens reconhecidos"}</Link> <span className="fraco">· {m.itens} itens · enviada em {dataHora(m.criadoEm)}{m.criadoPor ? ` por ${m.criadoPor}` : ""}</span></li>
            ))}
          </ul>
        </section>
      )}

      <section className="cartao">
        <h2 className="cartao-titulo"><Calculator aria-hidden="true" /> Orçamentos do imóvel</h2>
        {orcamentos.length === 0 ? <p className="cartao-sub">Nenhum orçamento neste imóvel.</p> : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Orçamento</th><th className="lp-opcional">Vínculo</th><th>Situação</th><th className="lp-opcional">Última alteração</th></tr></thead>
              <tbody>
                {orcamentos.map((o) => (
                  <tr key={o.id}>
                    <td><Link href={`/orcamentos/${o.id}`}><span className="forte">{o.nome}</span><br /><span className="fraco num">{rotuloOrcamento(o)}</span></Link></td>
                    <td className="lp-opcional">{o.obraId ? <Link href={`/obras/${o.obraId}`}>Obra {o.obraCodigo}</Link> : <span className="fraco">Sem obra</span>}</td>
                    <td><EtiquetaOrcamento situacao={o.situacao as SituacaoOrcamento} /></td>
                    <td className="num lp-opcional">{dataHora(o.alteradoEm)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
