import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { Trash2 } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataHora, mesAno } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarEstudos } from "@/servicos/estudos-planta";
import { listarObras } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";
import { listarTabelas, ROTULO_FONTE, ROTULO_REGIME } from "@/servicos/precos";
import { ROTULO_TIPO_ESTUDO } from "@/servicos/planta/catalogo";
import { tipoObra } from "@/servicos/planta/tipos-obra";
import { EXEMPLOS } from "@/servicos/planta/exemplos";
import { acaoAbrirExemplo, acaoExcluirEstudo } from "./acoes";
import { NovoEstudo } from "./NovoEstudo";

export const metadata: Metadata = { title: "Modo construção" };

/** Estudos de planta: lista e início de um novo estudo, com ou sem obra. */
export default async function Estudos({ searchParams }: { searchParams: Promise<{ obra?: string; tipo?: string; tabela?: string }> }) {
  const { obra, tipo, tabela } = await searchParams;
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
  // As plantas prontas aparecem na lista como qualquer estudo; cada uma só é gravada quando aberta.
  const exemplos = !obra && podeEditar && sinapi.length > 0
    ? EXEMPLOS.filter((x) => !estudos.some((e) => e.nome === x.nome && !e.obra)).map((x) => ({ ...x, elementos: x.gerar().elementos.length }))
    : [];
  const ofereceExemplo = exemplos.length > 0;

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Orçar</div>
          <h1 className="titulo">Desenhos e estudos</h1>
          <p className="subtitulo">Desenhe a obra no terreno e acompanhe as medidas e o custo enquanto monta. No fim, leve tudo ao orçamento.</p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 16 }}>
      {podeEditar && obra && !daObra && (
        <div className="cartao vazio" role="status">
          <b>Obra indisponível</b>
          <p className="cartao-sub">Abra o Modo Construção pela ficha de uma obra à qual você tem acesso.</p>
          <Link href="/estudos">Ver todos os estudos</Link>
        </div>
      )}
      {podeEditar && sinapi.length === 0 && (
        <div className="cartao vazio" role="status">
          <b>Base de preços indisponível para novos estudos</b>
          <p className="cartao-sub">Peça à equipe responsável pela base de preços para liberar uma referência SINAPI.</p>
        </div>
      )}
      {podeEditar && sinapi.length > 0 && (!obra || daObra) && (
        <div id="novo-estudo">
          {tabela && !sinapi.some(t => t.id === tabela) && <p className="aviso aviso-info">Essa base não está disponível no desenho. Confira a referência SINAPI antes de começar.</p>}
          <NovoEstudo
          key={JSON.stringify([tipo, tabela, obra])}
          tabelaInicial={sinapi.find(t => t.id === tabela)?.id}
          tipoInicial={tipo}
          tabelas={sinapi.map((x) => ({ id: x.id, rotulo: `${ROTULO_FONTE[x.fonte]} ${x.uf} ${mesAno(x.mes)} · ${ROTULO_REGIME[x.regime]}` }))}
          estudos={estudos.map((e) => ({ id: e.id, nome: e.nome, tipo: e.tipo }))}
          obra={daObra ? { id: daObra.id, codigo: daObra.codigo, nome: daObra.nome, tipo: daObra.tipo } : null}
        /></div>
      )}

      <div className="cartao">
        <h2 className="cartao-titulo">Estudos de planta</h2>
        {estudos.length === 0 && !ofereceExemplo ? (
          <p className="cartao-sub">Nenhum estudo de planta encontrado.</p>
        ) : (
          <div className="tabela-caixa" style={{ boxShadow: "none" }}>
            <table className="tabela">
              <thead><tr><th>Estudo</th><th>Tipo</th><th>Obra</th><th className="num">Elementos</th><th>Alterado</th><th>Orçamento</th>{podeEditar && <th aria-label="Excluir" />}</tr></thead>
              <tbody>
                {exemplos.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <FormAcao acao={acaoAbrirExemplo} mostrarOk={false}>
                        <input type="hidden" name="exemplo" value={x.id} />
                        <input type="hidden" name="tabelaId" value={sinapi[0].id} />
                        <BotaoEnviar className="botao-linha">{x.nome}</BotaoEnviar>
                      </FormAcao>
                    </td>
                    <td>{ROTULO_TIPO_ESTUDO[x.tipo]}</td>
                    <td>Sem obra</td>
                    <td className="num">{x.elementos}</td>
                    <td>—</td>
                    <td>Ainda não gerado</td>
                    {podeEditar && <td />}
                  </tr>
                ))}
                {estudos.map((e) => (
                  <tr key={e.id}>
                    <td><Link href={`/estudos/${e.id}`}>{e.nome}</Link></td>
                    <td>{tipoObra(e.tipoObra ?? "")?.nome ?? ROTULO_TIPO_ESTUDO[e.tipo]}</td>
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
