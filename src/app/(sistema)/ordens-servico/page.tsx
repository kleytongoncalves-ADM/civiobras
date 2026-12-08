import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { Building2, CalendarDays, Car, ExternalLink, Landmark, Plus, User } from "lucide-react";
import { SemAcesso } from "@/componentes/SemAcesso";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";
import { BuscaNaLista } from "@/componentes/lista-painel/BuscaNaLista";
import { ListaComPainel } from "@/componentes/lista-painel/ListaComPainel";
import { PainelDado, PainelTopo } from "@/componentes/lista-painel/Painel";
import { Selecionavel } from "@/componentes/lista-painel/Selecionavel";
import { endereco } from "@/componentes/lista-painel/url";
import { dataCurta } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarImoveis } from "@/servicos/imoveis";
import { listarOrdensServico, ROTULO_PRIORIDADE_OS, ROTULO_SITUACAO_OS, ROTULO_TIPO_OS, rotuloOS, type OrdemServico, type SituacaoOS, type TipoOS } from "@/servicos/ordens-servico";
import { pode } from "@/servicos/permissoes";
import { placaFormatada } from "@/servicos/veiculos";
import { EtiquetaOS } from "./EtiquetaOS";

export const metadata: Metadata = { title: "Ordens de serviço" };

type Busca = { situacao?: string; tipo?: string; imovel?: string; veiculo?: string; os?: string };

function PainelOS({ o }: { o: OrdemServico }) {
  return (
    <>
      <PainelTopo titulo={<>{rotuloOS(o)} · {o.titulo}</>} sub={ROTULO_TIPO_OS[o.tipo]} />
      <div className="pl-dados">
        {o.imovelNome && <PainelDado icone={Landmark} rotulo="Imóvel" valor={o.imovelNome} />}
        {o.obraNome && <PainelDado icone={Building2} rotulo="Obra" valor={o.obraNome} sub={<span className="num">{o.obraCodigo}{o.contratoNumero ? ` · contrato ${o.contratoNumero}` : ""}</span>} />}
        {o.veiculoPlaca && <PainelDado icone={Car} rotulo="Veículo" valor={<span className="num">{placaFormatada(o.veiculoPlaca)}</span>} />}
        <PainelDado icone={User} rotulo="Responsável" valor={o.responsavelNome ?? "A definir"} />
        <PainelDado icone={CalendarDays} rotulo="Prazo" valor={o.prazo ? dataCurta(o.prazo) : "Sem prazo"} sub={o.atrasada ? "Atrasada" : ROTULO_PRIORIDADE_OS[o.prioridade]} />
      </div>
      {o.descricao && <p className="cartao-sub" style={{ margin: "0 0 12px" }}>{o.descricao}</p>}
      <Link href={`/ordens-servico/${o.id}`} className="botao botao-primario pl-principal"><ExternalLink /> Abrir ordem de serviço</Link>
    </>
  );
}

export default async function OrdensServico({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "os.ver")) return <SemAcesso modulo="as ordens de serviço" />;
  const [todas, imoveis] = await Promise.all([
    listarOrdensServico(ator, { veiculo: q.veiculo }),
    pode(ator, "imovel.ver") ? listarImoveis(ator, {}) : Promise.resolve([]),
  ]);
  const situacao = q.situacao && q.situacao in ROTULO_SITUACAO_OS ? (q.situacao as SituacaoOS) : undefined;
  const tipo = q.tipo && q.tipo in ROTULO_TIPO_OS ? (q.tipo as TipoOS) : undefined;
  const doFiltro = todas.filter((o) => (!tipo || o.tipo === tipo) && (!q.imovel || o.imovelId === q.imovel));
  const lista = doFiltro.filter((o) => (situacao ? o.situacao === situacao : o.situacao === "aberta" || o.situacao === "em_andamento" || q.situacao === "todas"));
  const contagem = doFiltro.reduce<Record<string, number>>((m, o) => ({ ...m, [o.situacao]: (m[o.situacao] ?? 0) + 1 }), {});
  const atuais = { situacao: q.situacao, tipo, imovel: q.imovel, veiculo: q.veiculo, os: q.os };
  const aberta = q.os ? todas.find((o) => o.id === q.os) ?? null : null;
  const pendentes = (contagem.aberta ?? 0) + (contagem.em_andamento ?? 0);

  return (
    <ListaComPainel painel={aberta ? <PainelOS o={aberta} /> : null} fechar={endereco("/ordens-servico", atuais, { os: null })} rotulo="Resumo da ordem de serviço">
      <div className="cabecalho">
        <div><div className="sobretitulo">Executar</div><h1 className="titulo">Ordens de serviço</h1></div>
        {pode(ator, "os.gerenciar") && <div className="barra-acoes"><Link href="/ordens-servico/nova" className="botao botao-primario"><Plus /> Nova ordem de serviço</Link></div>}
      </div>

      <div className="indicadores">
        <div className="indicador"><span>Em aberto</span><b className="num">{pendentes}</b></div>
        <div className="indicador"><span>Atrasadas</span><b className="num">{doFiltro.filter((o) => o.atrasada).length}</b></div>
        <div className="indicador"><span>Manutenção interna</span><b className="num">{doFiltro.filter((o) => o.tipo === "manutencao" && !["concluida", "cancelada"].includes(o.situacao)).length}</b><small>em aberto</small></div>
        <div className="indicador"><span>Execução por contrato</span><b className="num">{doFiltro.filter((o) => o.tipo === "execucao" && !["concluida", "cancelada"].includes(o.situacao)).length}</b><small>em aberto</small></div>
      </div>

      <div className="chips" style={{ marginBottom: 14 }}>
        <Link href={endereco("/ordens-servico", atuais, { situacao: null })} className={`chip ${!q.situacao ? "chip-ativo" : ""}`}>Em aberto <small className="num">{pendentes}</small></Link>
        {(["concluida", "cancelada"] as SituacaoOS[]).map((s) => (
          <Link key={s} href={endereco("/ordens-servico", atuais, { situacao: s })} className={`chip ${situacao === s ? "chip-ativo" : ""}`}>{ROTULO_SITUACAO_OS[s]}s <small className="num">{contagem[s] ?? 0}</small></Link>
        ))}
        <Link href={endereco("/ordens-servico", atuais, { situacao: "todas" })} className={`chip ${q.situacao === "todas" ? "chip-ativo" : ""}`}>Todas <small className="num">{doFiltro.length}</small></Link>
      </div>

      <div className="lp-filtros">
        <BuscaNaLista alvo="lista-os" rotulo="Buscar ordem de serviço" className="lp-filtro-largo" />
        <SelecaoQueNavega parametro="tipo" valor={tipo ?? ""} className="entrada-texto" aria-label="Natureza"
          opcoes={[{ valor: "", rotulo: "Natureza" }, ...(Object.keys(ROTULO_TIPO_OS) as TipoOS[]).map((t) => ({ valor: t, rotulo: ROTULO_TIPO_OS[t] }))]} />
        {imoveis.length > 0 && (
          <SelecaoQueNavega parametro="imovel" valor={q.imovel ?? ""} className="entrada-texto" aria-label="Imóvel"
            opcoes={[{ valor: "", rotulo: "Imóvel" }, ...imoveis.map((i) => ({ valor: i.id, rotulo: i.nome }))]} />
        )}
      </div>

      {lista.length === 0 ? (
        <div className="cartao vazio"><b>Nenhuma ordem de serviço</b>{pode(ator, "os.gerenciar") && todas.length === 0 && <Link href="/ordens-servico/nova" className="botao botao-texto">Abrir a primeira</Link>}</div>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela lp-tabela" id="lista-os">
            <thead><tr><th>Ordem de serviço</th><th className="lp-opcional">Local</th><th className="lp-opcional">Responsável</th><th>Prazo</th><th>Situação</th></tr></thead>
            <tbody>
              {lista.map((o) => (
                <Selecionavel key={o.id} href={endereco("/ordens-servico", atuais, { os: o.id })} selecionado={aberta?.id === o.id}
                  busca={[rotuloOS(o), o.titulo, o.descricao ?? "", o.imovelNome ?? "", o.obraNome ?? "", o.obraCodigo ?? "", o.veiculoPlaca ?? "", o.responsavelNome ?? ""].join(" ")}>
                  <td><Link href={endereco("/ordens-servico", atuais, { os: o.id })}><span className="forte num">{rotuloOS(o)}</span></Link> {o.titulo}<br /><span className="fraco">{ROTULO_TIPO_OS[o.tipo]}{o.prioridade === "urgente" || o.prioridade === "alta" ? ` · prioridade ${ROTULO_PRIORIDADE_OS[o.prioridade].toLowerCase()}` : ""}</span></td>
                  <td className="lp-opcional">{o.obraNome ? <>{o.obraNome}<br /><span className="fraco num">{o.obraCodigo}</span></> : o.imovelNome ?? (o.veiculoPlaca ? <span className="num">{placaFormatada(o.veiculoPlaca)}</span> : "—")}</td>
                  <td className="lp-opcional">{o.responsavelNome ?? <span className="fraco">A definir</span>}</td>
                  <td className="num">{o.prazo ? dataCurta(o.prazo) : "—"}{o.atrasada && <><br /><span className="etiqueta et-vermelha">Atrasada</span></>}</td>
                  <td><EtiquetaOS situacao={o.situacao} /></td>
                </Selecionavel>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ListaComPainel>
  );
}
