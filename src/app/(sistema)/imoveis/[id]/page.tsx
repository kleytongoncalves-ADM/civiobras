import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { notFound } from "next/navigation";
import { Building2, Calculator, Link2, MapPin, Pencil, Plus } from "lucide-react";
import { ErroDeRegra } from "@/lib/db";
import { dataCurta, dataHora } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { pode, SemPermissao } from "@/servicos/permissoes";
import { SemAcesso } from "@/componentes/SemAcesso";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { EtiquetaSituacao } from "@/componentes/Situacao";
import { EtiquetaOrcamento } from "@/componentes/EtiquetaOrcamento";
import { conteudoDoImovel, ROTULO_SITUACAO_IMOVEL, ROTULO_TIPO_IMOVEL } from "@/servicos/imoveis";
import { rotuloOrcamento, type SituacaoOrcamento } from "@/servicos/orcamentos";
import { destinoDoEvento, listarObras } from "@/servicos/obras";
import type { Situacao } from "@/servicos/rotulos";
import { acaoSituacaoImovel } from "../acoes";
import { acaoVincularObraAoImovel } from "./acoes";

export const metadata: Metadata = { title: "Imóvel" };

export default async function FichaImovel({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "imovel.ver")) return <SemAcesso modulo="os imóveis" />;
  let dados: Awaited<ReturnType<typeof conteudoDoImovel>>;
  try {
    dados = await conteudoDoImovel(ator, id);
  } catch (e) {
    if (e instanceof ErroDeRegra || e instanceof SemPermissao) notFound();
    throw e;
  }
  const { imovel: i, obras, orcamentos, historico, verOrcamentos } = dados;
  const ativo = i.situacao === "ativo";
  const criaObra = ativo && pode(ator, "obra.criar");
  const criaOrc = ativo && pode(ator, "orcamento.editar");
  const vinculaObra = ativo && pode(ator, "obra.editar");
  const gerencia = pode(ator, "imovel.gerenciar");
  const livres = vinculaObra ? await listarObras(ator, { semImovel: true }) : [];
  const local = [i.endereco, `${i.municipio}${i.uf ? ` / ${i.uf}` : ""}`].filter(Boolean).join(" · ");

  return (
    <>
      <div className="cabecalho">
        <div>
          <div className="sobretitulo"><Link href="/imoveis">Imóveis</Link><span>/</span><span>{ROTULO_TIPO_IMOVEL[i.tipo]}</span></div>
          <h1 className="titulo">{i.nome}</h1>
          <p className="subtitulo" style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}><MapPin aria-hidden="true" style={{ width: 15, height: 15, flex: "none" }} /><span>{local}{i.codigo ? ` · ${i.codigo}` : ""}</span></p>
        </div>
        <div className="barra-acoes">
          {gerencia && <Link href={`/imoveis/${i.id}/editar`} className="botao botao-neutro"><Pencil /> Editar</Link>}
          {criaObra && <Link href={`/obras/nova?imovel=${i.id}`} className="botao botao-neutro"><Building2 /> Nova obra no imóvel</Link>}
          {criaOrc && <Link href={`/orcamentos/novo?imovel=${i.id}`} className="botao botao-primario"><Plus /> Novo orçamento no imóvel</Link>}
        </div>
      </div>

      {!ativo && (
        <div className="aviso aviso-info" role="status" style={{ marginBottom: 16 }}>
          Imóvel inativo. Obras, orçamentos e histórico continuam para consulta; novos vínculos ficam bloqueados até reativar.
        </div>
      )}

      <div className="indicadores">
        <div className="indicador"><span>Tipo</span><b>{ROTULO_TIPO_IMOVEL[i.tipo]}</b><small>{ROTULO_SITUACAO_IMOVEL[i.situacao]}</small></div>
        <div className="indicador"><span>Obras</span><b className="num">{obras.length}</b><small>{pode(ator, "obra.ver_todas") ? "todas do imóvel" : "às quais você tem acesso"}</small></div>
        {verOrcamentos && <div className="indicador"><span>Orçamentos</span><b className="num">{orcamentos.length}</b><small>{orcamentos.filter((o) => o.vinculo === "direto").length} sem obra</small></div>}
      </div>

      <section className="cartao" style={{ marginTop: 16 }}>
        <div className="cartao-cabecalho">
          <h2 className="cartao-titulo"><Building2 aria-hidden="true" /> Obras</h2>
          {criaObra && <Link href={`/obras/nova?imovel=${i.id}`} className="botao botao-texto botao-pequeno"><Plus /> Nova obra no imóvel</Link>}
        </div>
        {obras.length === 0 ? (
          <p className="cartao-sub">Nenhuma obra neste imóvel{criaObra ? ". Cadastre uma obra aqui ou vincule uma obra livre abaixo." : "."}</p>
        ) : (
          <div className="tabela-caixa">
            <table className="tabela">
              <thead><tr><th>Obra</th><th>Situação</th><th>Término previsto</th></tr></thead>
              <tbody>
                {obras.map((o) => (
                  <tr key={o.id}>
                    <td><Link href={`/obras/${o.id}`}><span className="forte">{o.nome}</span><br /><span className="fraco num">{o.codigo}</span></Link></td>
                    <td><EtiquetaSituacao situacao={o.situacao as Situacao} /></td>
                    <td className="num">{o.dataFimPrevista ? dataCurta(o.dataFimPrevista) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {vinculaObra && livres.length > 0 && (
          <FormAcao acao={acaoVincularObraAoImovel.bind(null, i.id)} className="form-linha" style={{ marginTop: 14 }} confirmar={`Vincular a obra selecionada a ${i.nome}?`}>
            <select name="obraId" className="entrada-texto" aria-label="Obra livre para vincular" defaultValue="" required>
              <option value="" disabled>Vincular obra livre…</option>
              {livres.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}
            </select>
            <BotaoEnviar enviando="Vinculando…"><Link2 /> Vincular obra</BotaoEnviar>
          </FormAcao>
        )}
      </section>

      {verOrcamentos && (
        <section className="cartao" style={{ marginTop: 16 }}>
          <div className="cartao-cabecalho">
            <h2 className="cartao-titulo"><Calculator aria-hidden="true" /> Orçamentos</h2>
            {criaOrc && <Link href={`/orcamentos/novo?imovel=${i.id}`} className="botao botao-texto botao-pequeno"><Plus /> Novo orçamento no imóvel</Link>}
          </div>
          {orcamentos.length === 0 ? (
            <p className="cartao-sub">Nenhum orçamento neste imóvel{criaOrc ? ". Crie um orçamento para estimar um serviço antes de existir uma obra." : "."}</p>
          ) : (
            <div className="tabela-caixa">
              <table className="tabela">
                <thead><tr><th>Orçamento</th><th>Vínculo</th><th>Situação</th><th>Última alteração</th></tr></thead>
                <tbody>
                  {orcamentos.map((o) => (
                    <tr key={o.id}>
                      <td><Link href={`/orcamentos/${o.id}`}><span className="forte">{o.nome}</span><br /><span className="fraco num">{rotuloOrcamento(o)}</span></Link></td>
                      <td>{o.obraId ? <Link href={`/obras/${o.obraId}`}>Obra {o.obraCodigo}</Link> : <span className="fraco">Direto no imóvel, sem obra</span>}</td>
                      <td><EtiquetaOrcamento situacao={o.situacao as SituacaoOrcamento} /></td>
                      <td className="num">{dataHora(o.alteradoEm)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <section className="cartao" style={{ marginTop: 16 }}>
        <h2 className="cartao-titulo">Histórico</h2>
        {historico.length === 0 ? <p className="cartao-sub">Sem registros.</p> : (
          <ol className="linha-tempo-simples">
            {historico.map((h) => (
              <li key={h.id}>
                <span className="fraco num">{dataHora(h.quando)}</span>{" "}
                {h.registroId && h.registroTipo === "obra" ? <Link href={`/obras/${h.registroId}`}>{h.resumo}</Link>
                  : h.registroId && h.registroTipo ? <Link href={destinoDoEvento(h, "")}>{h.resumo}</Link> : h.resumo}
                {h.autor && <span className="fraco"> · {h.autor}</span>}
              </li>
            ))}
          </ol>
        )}
      </section>

      {gerencia && (
        <section className="cartao" style={{ marginTop: 16 }}>
          <h2 className="cartao-titulo">Situação do imóvel</h2>
          <p className="cartao-sub">{ativo ? "Inativar mantém obras, orçamentos e histórico para consulta e bloqueia novos vínculos." : "Reative para voltar a cadastrar obras e orçamentos neste imóvel."}</p>
          <FormAcao acao={acaoSituacaoImovel.bind(null, i.id)} className="form-linha" style={{ marginTop: 12 }}
            confirmar={ativo ? `Inativar ${i.nome}?` : `Reativar ${i.nome}?`}>
            <input type="hidden" name="situacao" value={ativo ? "inativo" : "ativo"} />
            <BotaoEnviar enviando="Salvando…" className="botao botao-neutro">{ativo ? "Inativar imóvel" : "Reativar imóvel"}</BotaoEnviar>
          </FormAcao>
        </section>
      )}
    </>
  );
}
