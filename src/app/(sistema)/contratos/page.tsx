import type { Metadata } from "next";
import { ComoFunciona } from "@/componentes/ComoFunciona";
import Link from "@/componentes/Ligacao";
import { Building, Building2, CalendarDays, CalendarRange, ExternalLink, FileText, Handshake, Plus, Ruler, Wallet } from "lucide-react";
import { Dica } from "@/componentes/Dica";
import { EtiquetaContrato } from "@/componentes/Etiquetas";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";
import { BuscaNaLista } from "@/componentes/lista-painel/BuscaNaLista";
import { ListaComPainel } from "@/componentes/lista-painel/ListaComPainel";
import { PainelAtalho, PainelDado, PainelTopo } from "@/componentes/lista-painel/Painel";
import { Selecionavel } from "@/componentes/lista-painel/Selecionavel";
import { endereco } from "@/componentes/lista-painel/url";
import { dataCurta, moeda, numero } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { formatarCnpj, listarContratos, ROTULO_SITUACAO_CONTRATO, ROTULO_TIPO_CONTRATO, rotuloContrato, type ResumoContrato, type SituacaoContrato } from "@/servicos/contratos";
import { listarObras } from "@/servicos/obras";
import { pode } from "@/servicos/permissoes";

export const metadata: Metadata = { title: "Contratos" };

type Busca = { situacao?: string; imovel?: string; contrato?: string };

function Vigencia({ dias, situacao }: { dias: number | null; situacao: SituacaoContrato }) {
  if (dias == null || situacao !== "vigente") return null;
  if (dias < 0) return <span className="etiqueta et-vermelha">Vencida</span>;
  if (dias <= 30) return <span className="etiqueta et-vermelha">{dias} dias</span>;
  if (dias <= 90) return <span className="etiqueta et-laranja">{dias} dias</span>;
  return <span className="fraco num">{dias} dias</span>;
}

const diasTexto = (k: ResumoContrato) => {
  if (k.diasParaVencer == null || k.situacao !== "vigente") return null;
  if (k.diasParaVencer < 0) return `Vencida há ${-k.diasParaVencer} ${k.diasParaVencer === -1 ? "dia" : "dias"}`;
  return `${k.diasParaVencer} ${k.diasParaVencer === 1 ? "dia" : "dias"}`;
};

function PainelContrato({ k }: { k: ResumoContrato }) {
  const pct = Math.max(0, Math.min(100, k.executadoPct));
  return (
    <>
      <PainelTopo titulo={rotuloContrato(k)} sub={k.objeto} />
      <div className="pl-dados">
        <PainelDado icone={Building2} rotulo="Obra" valor={k.obraNome ?? "Sem obra"} sub={k.obraCodigo ? <span className="num">{k.obraCodigo}</span> : ROTULO_TIPO_CONTRATO[k.tipo]} />
        <PainelDado icone={Handshake} rotulo="Contratada" valor={k.empresaNome ?? "Equipe própria"} sub={k.empresaCnpj ? <span className="num">{formatarCnpj(k.empresaCnpj)}</span> : null} />
        <PainelDado icone={CalendarDays} rotulo="Vigência" valor={k.vigenciaFim ? `Até ${dataCurta(k.vigenciaFim)}` : "Não informada"} sub={diasTexto(k)} />
      </div>
      <div className="pl-aprovado">
        <div className="pl-aprovado-linha">
          <span>Valor aprovado <Dica texto="Soma das medições aprovadas. O percentual compara esse valor com o valor contratado (inicial mais aditivos), a preços do contrato." lado="esquerda" /></span>
          <b className="num">{moeda(k.medido)}</b>
        </div>
        <div className="pl-barra" role="progressbar" aria-valuenow={Math.round(pct * 100) / 100} aria-valuemin={0} aria-valuemax={100} aria-label="Valor aprovado sobre o valor contratado">
          <span><i style={{ width: `${pct}%` }} /></span>
          <b className="num">{numero(k.executadoPct, 2)}%</b>
        </div>
        <small className="num">de {moeda(k.valorContratual)} contratados</small>
      </div>
      <Link href={`/contratos/${k.id}`} className="botao botao-primario pl-principal"><ExternalLink /> Abrir contrato</Link>
      <nav className="pl-atalhos" aria-label="Atalhos do contrato">
        {k.obraId && <PainelAtalho icone={CalendarRange} rotulo="Cronograma" href={`/obras/${k.obraId}/cronograma`} />}
        <PainelAtalho icone={Ruler} rotulo="Medições" href={`/contratos/${k.id}?aba=medicoes`} extra={k.medicoesAbertas ? `${k.medicoesAbertas} em aberto` : null} />
        {k.regime !== "direta" && <PainelAtalho icone={Wallet} rotulo="Pagamentos" href={`/contratos/${k.id}?aba=pagamentos`} />}
        <PainelAtalho icone={FileText} rotulo="Documentos" href={`/contratos/${k.id}?aba=documentos`} />
      </nav>
      <div style={{ marginTop: 18 }}><ComoFunciona area="contratos" /></div>
    </>
  );
}

export default async function Contratos({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "contrato.ver")) {
    return <div className="cartao vazio"><b>Seu perfil não acessa contratos</b>Peça o acesso ao administrador do sistema.</div>;
  }
  const verImoveis = pode(ator, "imovel.ver");
  const [todos, obras] = await Promise.all([listarContratos(ator), verImoveis ? listarObras(ator) : Promise.resolve([])]);
  const imovelDaObra = new Map(obras.filter((o) => o.imovelId).map((o) => [o.id, { id: o.imovelId!, nome: o.imovelNome ?? "Imóvel" }]));
  const imoveis = [...new Map(todos.flatMap((k) => { const i = k.obraId ? imovelDaObra.get(k.obraId) : undefined; return i ? [[i.id, i.nome] as const] : []; })).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));

  const situacao = q.situacao && q.situacao in ROTULO_SITUACAO_CONTRATO ? (q.situacao as SituacaoContrato) : undefined;
  const doImovel = q.imovel ? todos.filter((k) => (k.obraId ? imovelDaObra.get(k.obraId)?.id : undefined) === q.imovel) : todos;
  const lista = situacao ? doImovel.filter((k) => k.situacao === situacao) : doImovel;
  const contagem = doImovel.reduce<Record<string, number>>((m, k) => ({ ...m, [k.situacao]: (m[k.situacao] ?? 0) + 1 }), {});
  const vigentes = todos.filter((k) => k.situacao === "vigente");
  const soma = (v: (k: ResumoContrato) => string) => vigentes.reduce((s, k) => s + Number(v(k)), 0);
  const vencendo = vigentes.filter((k) => k.diasParaVencer != null && k.diasParaVencer <= 90).length;

  const atuais = { situacao, imovel: q.imovel, contrato: q.contrato };
  const aberto = q.contrato ? todos.find((k) => k.id === q.contrato) ?? null : null;
  const fechar = endereco("/contratos", atuais, { contrato: null });

  return (
    <ListaComPainel painel={aberto ? <PainelContrato k={aberto} /> : null} fechar={fechar} rotulo="Resumo do contrato">
      <div className="cabecalho">
        <div>
          <div className="sobretitulo">Contratar e medir</div>
          <h1 className="titulo">Contratos</h1>
        </div>
        <div className="barra-acoes">
          <Link href="/contratos/empresas" className="botao botao-neutro"><Building /> Empresas</Link>
          {pode(ator, "contrato.editar") && <Link href="/contratos/novo" className="botao botao-primario"><Plus /> Novo contrato</Link>}
        </div>
      </div>

      <div className="indicadores">
        <div className="indicador"><span>Vigentes</span><b className="num">{vigentes.length}</b></div>
        <div className="indicador"><span>Valor contratado</span><b className="num">{moeda(soma((k) => k.valorAtual))}</b></div>
        <div className="indicador indicador-destaque"><span>Saldo a executar</span><b className="num">{moeda(soma((k) => k.saldo))}</b></div>
        <div className="indicador"><span>Vencem em até 90 dias</span><b className="num">{vencendo}</b></div>
      </div>

      <div className="chips" style={{ marginBottom: 14 }}>
        <Link href={endereco("/contratos", atuais, { situacao: null })} className={`chip ${!situacao ? "chip-ativo" : ""}`}>Todos <small className="num">{doImovel.length}</small></Link>
        {(Object.keys(ROTULO_SITUACAO_CONTRATO) as SituacaoContrato[]).filter((s) => contagem[s] || s === situacao).map((s) => (
          <Link key={s} href={endereco("/contratos", atuais, { situacao: s })} className={`chip ${situacao === s ? "chip-ativo" : ""}`}>{ROTULO_SITUACAO_CONTRATO[s]} <small className="num">{contagem[s] ?? 0}</small></Link>
        ))}
      </div>

      <div className="lp-filtros">
        <BuscaNaLista alvo="lista-contratos" rotulo="Buscar contrato" className="lp-filtro-largo" />
        <SelecaoQueNavega parametro="situacao" valor={situacao ?? ""} className="entrada-texto" aria-label="Situação"
          opcoes={[{ valor: "", rotulo: "Situação" }, ...(Object.keys(ROTULO_SITUACAO_CONTRATO) as SituacaoContrato[]).map((s) => ({ valor: s, rotulo: ROTULO_SITUACAO_CONTRATO[s] }))]} />
        {verImoveis && (
          <SelecaoQueNavega parametro="imovel" valor={q.imovel ?? ""} className="entrada-texto" aria-label="Imóvel"
            opcoes={[{ valor: "", rotulo: "Imóvel" }, ...imoveis.map(([id, nome]) => ({ valor: id, rotulo: nome }))]} />
        )}
      </div>

      {lista.length === 0 ? (
        <div className="cartao vazio"><b>Nenhum contrato</b>{pode(ator, "contrato.editar") && !situacao && !q.imovel && <Link href="/contratos/novo" className="botao botao-texto">Cadastrar o primeiro</Link>}</div>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela lp-tabela" id="lista-contratos">
            <thead><tr><th>Contrato</th><th className="lp-opcional">Obra</th><th className="lp-opcional">Contratada</th><th className="lp-opcional">Vigência</th><th>Situação</th><th className="dir" title="Valor inicial mais os aditivos assinados.">Valor atual ⓘ</th><th className="dir" title="Valor atual menos o que já foi medido e aprovado.">Saldo ⓘ</th></tr></thead>
            <tbody>
              {lista.map((k) => (
                <Selecionavel key={k.id} href={endereco("/contratos", atuais, { contrato: k.id })} selecionado={aberto?.id === k.id}
                  busca={[rotuloContrato(k), k.objeto, k.obraNome ?? "", k.obraCodigo ?? "", k.empresaNome ?? "Equipe própria", k.empresaCnpj ?? "", k.empresaCnpj ? formatarCnpj(k.empresaCnpj) : "", k.processo ?? ""].join(" ")}>
                  <td><Link href={endereco("/contratos", atuais, { contrato: k.id })}><span className="forte">{rotuloContrato(k)}</span></Link><span className="fraco lp-objeto" title={k.objeto}>{k.objeto}</span></td>
                  <td className="lp-opcional">{k.obraId ? <>{k.obraNome}<br /><span className="fraco num">{k.obraCodigo}</span></> : <span className="fraco">Sem obra · {ROTULO_TIPO_CONTRATO[k.tipo].toLowerCase()}</span>}</td>
                  <td className="lp-opcional">{k.empresaNome ? <>{k.empresaNome}<br /><span className="fraco num">{formatarCnpj(k.empresaCnpj!)}</span></> : <span className="fraco">Equipe própria</span>}</td>
                  <td className="num lp-opcional">{dataCurta(k.vigenciaFim)}<br /><Vigencia dias={k.diasParaVencer} situacao={k.situacao} /></td>
                  <td><EtiquetaContrato situacao={k.situacao} /></td>
                  <td className="dir num forte">{moeda(k.valorAtual)}</td>
                  <td className="dir num">{moeda(k.saldo)}</td>
                </Selecionavel>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ListaComPainel>
  );
}
