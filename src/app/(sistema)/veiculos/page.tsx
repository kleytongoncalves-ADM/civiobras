import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { CalendarDays, Car, ExternalLink, Landmark, Plus, User, Wrench } from "lucide-react";
import { SemAcesso } from "@/componentes/SemAcesso";
import { EtiquetaVeiculo } from "./EtiquetaVeiculo";
import { SelecaoQueNavega } from "@/componentes/SelecaoQueNavega";
import { BuscaNaLista } from "@/componentes/lista-painel/BuscaNaLista";
import { ListaComPainel } from "@/componentes/lista-painel/ListaComPainel";
import { PainelAtalho, PainelDado, PainelTopo } from "@/componentes/lista-painel/Painel";
import { Selecionavel } from "@/componentes/lista-painel/Selecionavel";
import { endereco } from "@/componentes/lista-painel/url";
import { dataCurta } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { listarImoveis } from "@/servicos/imoveis";
import { pode } from "@/servicos/permissoes";
import {
  anoDoVeiculo, listarVeiculos, placaFormatada, ROTULO_SITUACAO_VEICULO, ROTULO_TIPO_VEICULO, SITUACOES_VEICULO, TIPOS_VEICULO, type Veiculo,
} from "@/servicos/veiculos";

export const metadata: Metadata = { title: "Veículos" };

type Busca = { situacao?: string; imovel?: string; tipo?: string; veiculo?: string };

function PainelVeiculo({ v, osHref }: { v: Veiculo; osHref: string | null }) {
  return (
    <>
      <PainelTopo titulo={<span className="num">{placaFormatada(v.placa)}</span>} sub={[v.marca, v.modelo].filter(Boolean).join(" ")} />
      <div className="pl-dados">
        <PainelDado icone={Car} rotulo="Tipo e ano" valor={ROTULO_TIPO_VEICULO[v.tipo]} sub={anoDoVeiculo(v.anoFabricacao, v.anoModelo)} />
        <PainelDado icone={Landmark} rotulo="Lotação" valor={v.imovelNome ?? "Sem lotação"} sub={v.lotadoDesde ? `desde ${dataCurta(v.lotadoDesde)}` : null} />
        {v.responsavel && <PainelDado icone={User} rotulo="Responsável" valor={v.responsavel} />}
        {v.patrimonio && <PainelDado icone={CalendarDays} rotulo="Patrimônio" valor={<span className="num">{v.patrimonio}</span>} />}
      </div>
      <Link href={`/veiculos/${v.id}`} className="botao botao-primario pl-principal"><ExternalLink /> Abrir veículo</Link>
      <nav className="pl-atalhos" aria-label="Atalhos do veículo">
        {v.imovelId && <PainelAtalho icone={Landmark} rotulo="Imóvel" href={`/imoveis/${v.imovelId}?aba=veiculos`} />}
        {osHref && <PainelAtalho icone={Wrench} rotulo="Ordens de serviço" href={osHref} />}
      </nav>
    </>
  );
}

export default async function Veiculos({ searchParams }: { searchParams: Promise<Busca> }) {
  const q = await searchParams;
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "veiculo.ver")) return <SemAcesso modulo="os veículos" />;
  const [todos, imoveis] = await Promise.all([listarVeiculos(ator), listarImoveis(ator, {})]);
  const situacao = q.situacao && (SITUACOES_VEICULO as readonly string[]).includes(q.situacao) ? q.situacao : undefined;
  const tipo = q.tipo && (TIPOS_VEICULO as readonly string[]).includes(q.tipo) ? q.tipo : undefined;
  const lista = todos.filter((v) => (!situacao || v.situacao === situacao) && (!tipo || v.tipo === tipo)
    && (!q.imovel || (q.imovel === "sem" ? !v.imovelId : v.imovelId === q.imovel)));
  const atuais = { situacao, imovel: q.imovel, tipo, veiculo: q.veiculo };
  const aberto = q.veiculo ? todos.find((v) => v.id === q.veiculo) ?? null : null;
  const emUso = todos.filter((v) => v.situacao !== "baixado");

  return (
    <ListaComPainel painel={aberto ? <PainelVeiculo v={aberto} osHref={pode(ator, "os.ver") ? `/ordens-servico?veiculo=${aberto.id}` : null} /> : null}
      fechar={endereco("/veiculos", atuais, { veiculo: null })} rotulo="Resumo do veículo">
      <div className="cabecalho">
        <div><div className="sobretitulo">Executar</div><h1 className="titulo">Veículos</h1></div>
        {pode(ator, "veiculo.gerenciar") && <div className="barra-acoes"><Link href="/veiculos/novo" className="botao botao-primario"><Plus /> Novo veículo</Link></div>}
      </div>

      <div className="indicadores">
        <div className="indicador"><span>Em uso ou manutenção</span><b className="num">{emUso.length}</b></div>
        <div className="indicador"><span>Lotados em imóveis</span><b className="num">{emUso.filter((v) => v.imovelId).length}</b></div>
        <div className="indicador"><span>Sem lotação</span><b className="num">{emUso.filter((v) => !v.imovelId).length}</b></div>
        <div className="indicador"><span>Em manutenção</span><b className="num">{todos.filter((v) => v.situacao === "manutencao").length}</b></div>
      </div>

      <div className="lp-filtros">
        <BuscaNaLista alvo="lista-veiculos" rotulo="Buscar por placa, modelo ou patrimônio" className="lp-filtro-largo" />
        <SelecaoQueNavega parametro="imovel" valor={q.imovel ?? ""} className="entrada-texto" aria-label="Lotação"
          opcoes={[{ valor: "", rotulo: "Lotação" }, { valor: "sem", rotulo: "Sem lotação" }, ...imoveis.map((i) => ({ valor: i.id, rotulo: i.nome }))]} />
        <SelecaoQueNavega parametro="tipo" valor={tipo ?? ""} className="entrada-texto" aria-label="Tipo"
          opcoes={[{ valor: "", rotulo: "Tipo" }, ...TIPOS_VEICULO.map((t) => ({ valor: t, rotulo: ROTULO_TIPO_VEICULO[t] }))]} />
        <SelecaoQueNavega parametro="situacao" valor={situacao ?? ""} className="entrada-texto" aria-label="Situação"
          opcoes={[{ valor: "", rotulo: "Situação" }, ...SITUACOES_VEICULO.map((s) => ({ valor: s, rotulo: ROTULO_SITUACAO_VEICULO[s] }))]} />
      </div>

      {lista.length === 0 ? (
        <div className="cartao vazio"><b>Nenhum veículo</b>{pode(ator, "veiculo.gerenciar") && todos.length === 0 && <Link href="/veiculos/novo" className="botao botao-texto">Cadastrar o primeiro</Link>}</div>
      ) : (
        <div className="tabela-caixa">
          <table className="tabela lp-tabela" id="lista-veiculos">
            <thead><tr><th>Placa</th><th>Veículo</th><th className="lp-opcional">Ano</th><th>Lotação</th><th>Situação</th></tr></thead>
            <tbody>
              {lista.map((v) => (
                <Selecionavel key={v.id} href={endereco("/veiculos", atuais, { veiculo: v.id })} selecionado={aberto?.id === v.id}
                  busca={[v.placa, placaFormatada(v.placa), v.marca ?? "", v.modelo, v.patrimonio ?? "", v.imovelNome ?? ""].join(" ")}>
                  <td><Link href={endereco("/veiculos", atuais, { veiculo: v.id })}><span className="forte num">{placaFormatada(v.placa)}</span></Link></td>
                  <td>{[v.marca, v.modelo].filter(Boolean).join(" ")}<br /><span className="fraco">{ROTULO_TIPO_VEICULO[v.tipo]}</span></td>
                  <td className="num lp-opcional">{anoDoVeiculo(v.anoFabricacao, v.anoModelo)}</td>
                  <td>{v.imovelNome ?? <span className="fraco">Sem lotação</span>}{v.lotadoDesde && <><br /><span className="fraco num">desde {dataCurta(v.lotadoDesde)}</span></>}</td>
                  <td><EtiquetaVeiculo situacao={v.situacao} /></td>
                </Selecionavel>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ListaComPainel>
  );
}
