import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowRight, PencilRuler, Trash2 } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataHora, mesAno } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarEstudos } from "@/servicos/estudos-planta";
import { listarObras } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { listarTabelas, ROTULO_FONTE, ROTULO_REGIME } from "@/servicos/precos";
import { ROTULO_TIPO_ESTUDO, TIPOS_ESTUDO } from "@/servicos/planta/catalogo";
import { acaoAbrirCasaExemplo, acaoCriarEstudo, acaoExcluirEstudo } from "./acoes";

export const metadata: Metadata = { title: "Modo construção" };

/** Estudos de planta: lista e início de um novo estudo, com ou sem obra. */
export default async function Estudos({ searchParams }: { searchParams: Promise<{ obra?: string }> }) {
  const { obra } = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "orcamento.ver")) {
    return <div className="cartao vazio"><b>Seu perfil não acessa orçamentos</b>Peça o acesso ao administrador do sistema.</div>;
  }
  const podeEditar = pode(ator, "orcamento.editar");
  const [estudos, obras, tabelas] = await Promise.all([
    listarEstudos(ator, { obraId: obra }), podeEditar ? listarObras(ator) : Promise.resolve([]), podeEditar ? listarTabelas(ator, { somenteLiberadas: true }) : Promise.resolve([]),
  ]);
  const sinapi = tabelas.filter((x) => x.fonte === "sinapi").sort((a, b) => b.mes.localeCompare(a.mes) || a.regime.localeCompare(b.regime));
  const daObra = obra ? obras.find((o) => o.id === obra) : undefined;

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Orçar</div>
          <h1 className="titulo">Modo construção</h1>
          <p className="subtitulo">Desenhe a obra no terreno e acompanhe as medidas e o custo enquanto monta. No fim, leve tudo ao orçamento.</p>
        </div>
      </div>

      <div style={{ display: "grid", gap: 16 }}>
      {!obra && podeEditar && sinapi.length > 0 && (
        <FormAcao acao={acaoAbrirCasaExemplo} className="cartao">
          <h2 className="cartao-titulo">Casa de teste com piscina e garagem</h2>
          <p className="cartao-sub">Planta editável inspirada na referência. As medidas são estimadas. O estudo fica separado da obra do CREA.</p>
          <input type="hidden" name="tabelaId" value={sinapi[0].id} />
          <div className="nav-passos" style={{ marginTop: 14 }}><BotaoEnviar enviando="Abrindo…">Abrir casa de teste</BotaoEnviar></div>
        </FormAcao>
      )}

      {podeEditar && sinapi.length > 0 && (
        <FormAcao acao={acaoCriarEstudo} className="cartao">
          <div className="passo-cabecalho">
            <span className="passo-icone"><PencilRuler /></span>
            <div>
              <h2 className="cartao-titulo">{daObra ? `Montar planta de ${daObra.codigo}` : "Montar planta e estimar custo"}</h2>
              <p className="cartao-sub">{daObra ? "A planta fica ligada a esta obra." : "Não precisa de obra cadastrada. A obra e o orçamento são criados quando você gerar o orçamento."}</p>
            </div>
          </div>
          <div className="grade-form">
            <div className="campo c6">
              <label htmlFor="nome">Nome do estudo</label>
              <input id="nome" name="nome" className="entrada-texto" required defaultValue={daObra ? daObra.nome : ""} placeholder="Ex.: Reforma da recepção" />
            </div>
            <div className="campo c6">
              <label htmlFor="tipo">Tipo de obra</label>
              <select id="tipo" name="tipo" className="entrada-texto" defaultValue={daObra?.tipo === "reforma" ? "reforma" : "edificacao"}>
                {TIPOS_ESTUDO.map((x) => <option key={x} value={x}>{ROTULO_TIPO_ESTUDO[x]}</option>)}
              </select>
              <small className="ajuda">Define os itens do catálogo: paredes e acabamentos, calçadas, redes de drenagem.</small>
            </div>
            <div className="campo c4">
              <label htmlFor="largura">Largura do terreno ou sala (m)</label>
              <input id="largura" name="largura" className="entrada-texto" inputMode="decimal" required defaultValue="20" />
            </div>
            <div className="campo c4">
              <label htmlFor="profundidade">Profundidade (m)</label>
              <input id="profundidade" name="profundidade" className="entrada-texto" inputMode="decimal" required defaultValue="30" />
            </div>
            <div className="campo c4">
              <label htmlFor="tabelaId">Base de preços</label>
              <select id="tabelaId" name="tabelaId" className="entrada-texto" required defaultValue={sinapi[0]?.id}>
                {sinapi.map((x) => <option key={x.id} value={x.id}>{ROTULO_FONTE[x.fonte]} {x.uf} {mesAno(x.mes)} · {ROTULO_REGIME[x.regime]}</option>)}
              </select>
            </div>
            {daObra && <input type="hidden" name="obraId" value={daObra.id} />}
          </div>
          <div className="nav-passos" style={{ marginTop: 16 }}><BotaoEnviar enviando="Abrindo…">Abrir no terreno <ArrowRight /></BotaoEnviar></div>
        </FormAcao>
      )}

      <div className="cartao">
        <h2 className="cartao-titulo">Estudos de planta</h2>
        {estudos.length === 0 ? (
          <p className="cartao-sub">Nenhum estudo ainda. Comece pela casa de teste ou monte uma planta acima.</p>
        ) : (
          <div className="tabela-caixa" style={{ boxShadow: "none" }}>
            <table className="tabela">
              <thead><tr><th>Estudo</th><th>Tipo</th><th>Obra</th><th className="num">Elementos</th><th>Alterado</th><th>Orçamento</th>{podeEditar && <th aria-label="Excluir" />}</tr></thead>
              <tbody>
                {estudos.map((e) => (
                  <tr key={e.id}>
                    <td><Link href={`/estudos/${e.id}`}>{e.nome}</Link></td>
                    <td>{ROTULO_TIPO_ESTUDO[e.tipo]}</td>
                    <td>{e.obra ?? "Sem obra"}</td>
                    <td className="num">{e.elementos}</td>
                    <td>{dataHora(e.alteradoEm)}</td>
                    <td>{e.orcamentoId ? <Link href={`/orcamentos/${e.orcamentoId}`}>Abrir</Link> : "Ainda não gerado"}</td>
                    {podeEditar && (
                      <td className="num">
                        <FormAcao acao={acaoExcluirEstudo} mostrarOk={false}
                          confirmar={`Excluir o estudo "${e.nome}"? O desenho e as revisões serão apagados.${e.orcamentoId ? " O orçamento gerado continua." : ""}`}>
                          <input type="hidden" name="id" value={e.id} />
                          <BotaoEnviar className="botao botao-texto" title="Excluir estudo" ariaLabel={`Excluir ${e.nome}`}><Trash2 /></BotaoEnviar>
                        </FormAcao>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
    </>
  );
}
