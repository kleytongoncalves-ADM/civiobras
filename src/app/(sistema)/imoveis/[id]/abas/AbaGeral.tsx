import Link from "@/componentes/Ligacao";
import { AlertTriangle, Boxes, Building2, Calculator, Car, Wallet, Wrench } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { dataCurta, moeda, percentual } from "@/lib/formato";
import { estoqueDoImovel } from "@/servicos/estoque-imovel";
import { financeiroDoImovel } from "@/servicos/imoveis";
import { listarImportacoes } from "@/servicos/importacao-orcamento";
import type { Ator } from "@/servicos/obras";
import { listarOrdensServico } from "@/servicos/ordens-servico";
import { pode } from "@/servicos/permissoes";
import { veiculosDoImovel } from "@/servicos/veiculos";
import { acaoSituacaoImovel } from "../../acoes";
import type { ConteudoImovel } from "./tipos";

type Pendencia = { texto: string; href: string; acao: string };

/** Visão geral: números do local, o que pede atenção e atalhos para começar algo novo. */
export async function AbaGeral({ ator, dados }: { ator: Ator; dados: ConteudoImovel }) {
  const { imovel: i, obras, orcamentos, verOrcamentos } = dados;
  const ativo = i.situacao === "ativo";
  const [fin, estoque, veiculos, ordens, importacoes] = await Promise.all([
    financeiroDoImovel(ator, i.id),
    estoqueDoImovel(ator, i.id),
    pode(ator, "veiculo.ver") ? veiculosDoImovel(ator, i.id) : Promise.resolve(null),
    pode(ator, "os.ver") ? listarOrdensServico(ator, { imovel: i.id }) : Promise.resolve(null),
    verOrcamentos ? listarImportacoes(ator, { imovelId: i.id }) : Promise.resolve([]),
  ]);
  const base = `/imoveis/${i.id}`;
  const osAbertas = ordens?.filter((o) => o.situacao === "aberta" || o.situacao === "em_andamento") ?? [];
  const atrasadas = osAbertas.filter((o) => o.atrasada).length;
  const urgentes = osAbertas.filter((o) => o.prioridade === "urgente" && !o.atrasada).length;
  const emManutencao = veiculos?.filter((v) => v.situacao === "manutencao").length ?? 0;

  // Abertura direta: com um só registro, o atalho leva a ele; com vários, à aba.
  const hrefOS = (lista: typeof osAbertas) => (lista.length === 1 ? `/ordens-servico/${lista[0].id}` : `${base}?aba=os`);
  const hrefVeiculos = (lista: NonNullable<typeof veiculos>) => (lista.length === 1 ? `/veiculos/${lista[0].id}` : `${base}?aba=veiculos`);
  const pendencias: Pendencia[] = [];
  if (atrasadas) pendencias.push({ texto: `${atrasadas} ${atrasadas === 1 ? "ordem de serviço atrasada" : "ordens de serviço atrasadas"}`, href: hrefOS(osAbertas.filter((o) => o.atrasada)), acao: "Ver" });
  if (urgentes) pendencias.push({ texto: `${urgentes} ${urgentes === 1 ? "ordem de serviço urgente" : "ordens de serviço urgentes"} em aberto`, href: hrefOS(osAbertas.filter((o) => o.prioridade === "urgente" && !o.atrasada)), acao: "Ver" });
  if (estoque?.abaixoMinimo) pendencias.push({ texto: `${estoque.abaixoMinimo} ${estoque.abaixoMinimo === 1 ? "material abaixo" : "materiais abaixo"} do estoque mínimo`, href: `${base}?aba=estoque`, acao: "Ver estoque" });
  if (importacoes.length) pendencias.push({ texto: `${importacoes.length} ${importacoes.length === 1 ? "planilha importada aguarda" : "planilhas importadas aguardam"} conferência`, href: `${base}?aba=orcamentos`, acao: "Conferir" });
  if (emManutencao) pendencias.push({ texto: `${emManutencao} ${emManutencao === 1 ? "veículo" : "veículos"} em manutenção`, href: hrefVeiculos(veiculos!.filter((v) => v.situacao === "manutencao")), acao: "Ver" });
  if (i.latitude == null) pendencias.push({ texto: "Sem localização no mapa", href: `${base}/editar`, acao: pode(ator, "imovel.gerenciar") ? "Informar endereço" : "Ver" });

  const t = fin.totais;
  const pctDe = (a: number, b: number) => (b > 0 ? (a / b) * 100 : 0);
  const atalhos = [
    ativo && pode(ator, "obra.criar") && { icone: Building2, titulo: "Nova obra", texto: "Cadastro já com este imóvel.", href: `/obras/nova?imovel=${i.id}` },
    ativo && pode(ator, "orcamento.editar") && { icone: Calculator, titulo: "Novo orçamento", texto: "Básico, completo ou por planilhas.", href: `${base}?aba=orcamentos#novo` },
    ativo && pode(ator, "os.gerenciar") && { icone: Wrench, titulo: "Nova ordem de serviço", texto: "Manutenção ou execução por contrato.", href: `/ordens-servico/nova?imovel=${i.id}` },
    ativo && estoque?.podeMovimentar && { icone: Boxes, titulo: "Movimentar estoque", texto: "Entrada, consumo ou transferência.", href: `${base}?aba=estoque#movimentar` },
    ativo && pode(ator, "veiculo.gerenciar") && { icone: Car, titulo: "Lotar veículo", texto: "Novo ou vindo de outro imóvel.", href: `${base}?aba=veiculos#lotar` },
  ].filter(Boolean) as { icone: typeof Building2; titulo: string; texto: string; href: string }[];

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div className="indicadores">
        <Link href={`${base}?aba=obras`} className="indicador"><span>Obras</span><b className="num">{obras.length}</b><small>{obras.filter((o) => o.situacao === "em_execucao").length} em execução</small></Link>
        {verOrcamentos && <Link href={`${base}?aba=orcamentos`} className="indicador"><span>Orçamentos</span><b className="num">{orcamentos.length}</b><small>{orcamentos.filter((o) => o.situacao === "rascunho").length} em elaboração</small></Link>}
        {ordens && <Link href={hrefOS(osAbertas)} className="indicador"><span>Ordens de serviço</span><b className="num">{osAbertas.length}</b><small>em aberto</small></Link>}
        {veiculos && <Link href={hrefVeiculos(veiculos)} className="indicador"><span>Veículos</span><b className="num">{veiculos.length}</b><small>lotados aqui</small></Link>}
        {estoque && <Link href={`${base}?aba=estoque`} className="indicador"><span>Estoque próprio</span><b className="num">{moeda(estoque.valor)}</b><small>{(() => { const q = estoque.proprio.filter((l) => l.saldo > 0).length; return `${q} ${q === 1 ? "material" : "materiais"}`; })()}</small></Link>}
      </div>

      <section className="cartao">
        <h2 className="cartao-titulo"><AlertTriangle aria-hidden="true" /> Pede atenção</h2>
        {pendencias.length === 0 ? <p className="cartao-sub">Nada pendente neste imóvel.</p> : (
          <ul className="pendencias">
            {pendencias.map((p) => <li key={p.texto}><AlertTriangle aria-hidden="true" /><span>{p.texto}</span><Link href={p.href}>{p.acao}</Link></li>)}
          </ul>
        )}
      </section>

      {atalhos.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo">Começar</h2>
          <div className="escolhas" style={{ marginTop: 10 }}>
            {atalhos.map((a) => (
              <Link key={a.titulo} href={a.href} className="escolha"><a.icone aria-hidden="true" /><div><b>{a.titulo}</b><span>{a.texto}</span></div></Link>
            ))}
          </div>
        </section>
      )}

      {fin.verFinanceiro && obras.length > 0 && (
        <section className="cartao">
          <h2 className="cartao-titulo"><Wallet aria-hidden="true" /> Resumo financeiro das obras</h2>
          <div className="indicadores" style={{ marginTop: 10, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}>
            <div className="indicador" title="Valor atual dos contratos das obras do imóvel, com aditivos e reajustes"><span>Contratado</span><b className="num">{moeda(t.contratado)}</b></div>
            <div className="indicador" title="Valor bruto das medições aprovadas"><span>Medido</span><b className="num">{moeda(t.medido)}</b><small>{percentual(pctDe(t.medido, t.contratado), 1)} do contratado</small></div>
            <div className="indicador" title="Pagamentos registrados nas medições"><span>Pago</span><b className="num">{moeda(t.pago)}</b><small>{t.aPagar > 0 ? `${moeda(t.aPagar)} a pagar` : "nada a pagar"}</small></div>
            <div className="indicador" title="Contratado menos o medido"><span>Saldo a medir</span><b className="num">{moeda(t.saldo)}</b></div>
            {fin.medias && fin.periodo && <div className="indicador" title={`Pago no período dividido pelos meses entre ${dataCurta(fin.periodo.de)} e ${dataCurta(fin.periodo.ate)}`}><span>Custo médio mensal</span><b className="num">{moeda(fin.medias.mes)}</b><small>desde {dataCurta(fin.periodo.de)}</small></div>}
          </div>
          {fin.periodo == null && <p className="cartao-sub" style={{ marginTop: 10 }}>Ainda não há medição aprovada nem pagamento nas obras deste imóvel.</p>}
        </section>
      )}

      {pode(ator, "imovel.gerenciar") && (
        <section className="cartao">
          <h2 className="cartao-titulo">Situação do imóvel</h2>
          <p className="cartao-sub">{ativo ? "Inativar mantém tudo para consulta e bloqueia novos cadastros." : "Reative para voltar a cadastrar obras, orçamentos, veículos e ordens de serviço."}</p>
          <FormAcao acao={acaoSituacaoImovel.bind(null, i.id)} className="form-linha" style={{ marginTop: 12 }} confirmar={ativo ? `Inativar ${i.nome}?` : `Reativar ${i.nome}?`}>
            <input type="hidden" name="situacao" value={ativo ? "inativo" : "ativo"} />
            <BotaoEnviar enviando="Salvando…" className="botao botao-neutro">{ativo ? "Inativar imóvel" : "Reativar imóvel"}</BotaoEnviar>
          </FormAcao>
        </section>
      )}
    </div>
  );
}
