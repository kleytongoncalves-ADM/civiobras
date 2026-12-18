import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ClipboardList, Info } from "lucide-react";
import { FormAcao } from "@/componentes/FormAcao";
import { mesAno } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { ROTULO_TIPO_BDI, TIPOS_OBRA_BDI } from "@/servicos/calculo";
import { listarObras } from "@/servicos/obras";
import { imoveisParaEscolher, ROTULO_TIPO_IMOVEL } from "@/servicos/imoveis";
import { pode } from "@/servicos/permissoes";
import { listarTabelas, ROTULO_FONTE, ROTULO_REGIME, type Fonte } from "@/servicos/precos";
import { tipoObra } from "@/servicos/planta/tipos-obra";
import { temRoteiro, trechosDoLink } from "@/servicos/planta/roteiro-tipo";
import { CampoObra, PassosOrcamento } from "./PassosOrcamento";
import { acaoCriarOrcamento } from "../acoes";

export const metadata: Metadata = { title: "Novo orçamento" };

const abertasDe = <T extends { situacao: string }>(obras: T[]) =>
  obras.filter((o) => !["concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"].includes(o.situacao));

/** Tipo de obra sugerido a partir do cadastro da obra (mesma regra do modo construção). */
const DO_CADASTRO: Record<string, string> = { edificacao: "casa", reforma: "reforma-geral", pavimentacao: "pavimentacao", saneamento: "drenagem-viaria", urbanizacao: "praca", outro: "area-externa" };

// Só as bases oficiais são oferecidas para orçar.
const ORDEM_FONTES: Fonte[] = ["sinapi", "sicro", "sco"];

/** Novo orçamento: obra, nome, base de preços principal e regras do BDI. */
export default async function NovoOrcamento({ searchParams }: { searchParams: Promise<{ obra?: string; imovel?: string; tipo?: string; local?: string; t?: string | string[] }> }) {
  const { obra, imovel, tipo, local, t } = await searchParams;
  // Vindo do mapa ("Orçar sem o mapa"): mesmo tipo de obra, endereço no nome e ruas marcadas como trechos.
  const pedido = tipoObra(tipo);
  const trechosMapa = pedido && temRoteiro(pedido.id) ? trechosDoLink(t) : [];
  const nomeSugerido = pedido && local?.trim() ? `${pedido.nome} · ${local.trim().slice(0, 120)}` : "Orçamento básico";
  const ator = comoAtor(await exigirUsuario());
  if (!pode(ator, "orcamento.editar")) {
    return <div className="cartao vazio"><b>Seu perfil não elabora orçamentos</b>Quem pode: direção e engenheiro responsável.</div>;
  }
  const [obras, liberadas, imoveis] = await Promise.all([listarObras(ator), listarTabelas(ator, { somenteLiberadas: true }), imovel ? imoveisParaEscolher(ator) : Promise.resolve([])]);
  const noImovel = imoveis.find((i) => i.id === imovel && i.situacao === "ativo") ?? null;
  const daObra = noImovel ? null : abertasDe(obras).find((o) => o.id === obra) ?? null;
  const tabelas = liberadas.filter((t) => ORDEM_FONTES.includes(t.fonte));
  const abertas = abertasDe(obras);
  const fontes = ORDEM_FONTES.filter((f) => tabelas.some((t) => t.fonte === f));
  // A base mais recente do SINAPI vem marcada; é a referência mais usada em obra pública.
  const consulta = noImovel ? `?imovel=${noImovel.id}` : daObra ? `?obra=${daObra.id}` : "";
  const sugerida = tabelas.filter((t) => t.fonte === "sinapi").sort((a, b) => b.mes.localeCompare(a.mes))[0] ?? tabelas[0];

  return (
    <>
      <div className="cabecalho orc-faixa">
        <span className="orc-faixa-foto" aria-hidden="true" />
        <div>
          <div className="sobretitulo">1 de 3 · Começar ·
            {noImovel ? <><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={`/imoveis/${noImovel.id}`}>{noImovel.nome}</Link></> : <Link href="/orcamentos">Orçamentos</Link>}
            <span>/</span><span>Novo</span>
          </div>
          <h1 className="titulo">{noImovel ? "Novo orçamento no imóvel" : daObra ? "Novo orçamento da obra" : "Novo orçamento"}</h1>
          <p className="subtitulo">{noImovel ? `Estime um serviço em ${noImovel.nome} antes de existir uma obra. Depois você pode vincular a uma obra.` : "Crie o orçamento de forma simples, com a origem de cada preço guardada."}</p>
        </div>
      </div>
      <nav className="chips" aria-label="Alternativas de montagem">
        <Link className="chip" href={`/orcamentos/basico${consulta}`}>Usar modelo básico</Link>
        <Link className="chip" href={`/orcamentos/importar${consulta}`}>Importar planilha</Link>
      </nav>
      {tabelas.length === 0 ? (
        <div className="cartao vazio"><b>Nenhuma base de preços liberada</b><Link href="/precos" className="botao botao-texto">Ver base de preços</Link></div>
      ) : (
        <FormAcao acao={acaoCriarOrcamento} className="cartao" style={{ maxWidth: 1000, marginTop: 16 }}>
          <div className="passo-cabecalho">
            <span className="passo-icone"><ClipboardList /></span>
            <div><h2 className="cartao-titulo">Identificação do orçamento</h2><p className="cartao-sub">Escolha a obra ou marque orçamento livre. Dá para vincular uma obra depois, em BDI e dados.</p></div>
          </div>
          <div className="grade-form">
            {noImovel ? (
              <div className="campo c6">
                <span className="rotulo-campo">Imóvel</span>
                <input type="hidden" name="obraId" value="livre" />
                <input type="hidden" name="imovelId" value={noImovel.id} />
                <p className="campo-fixo"><b>{noImovel.nome}</b> · {ROTULO_TIPO_IMOVEL[noImovel.tipo]} · {noImovel.municipio}</p>
              </div>
            ) : (
            <CampoObra obras={abertas.map((o) => ({ id: o.id, rotulo: `${o.codigo} · ${o.nome}${o.imovelNome ? ` · ${o.imovelNome}` : ""}` }))} inicial={daObra?.id ?? null} />
            )}
            <div className="campo c6">
              <label htmlFor="nome">Nome do orçamento</label>
              <input id="nome" name="nome" className="entrada-texto" required defaultValue={nomeSugerido} />
              <small className="ajuda">Exemplo: Orçamento básico, Projeto executivo, Reforma da cobertura.</small>
            </div>
            <details className="campo c12">
              <summary style={{ cursor: "pointer" }}>Preços e BDI · Sugestão inicial · {sugerida && `${ROTULO_FONTE[sugerida.fonte]} ${sugerida.uf} · ${mesAno(sugerida.mes)} · ${ROTULO_REGIME[sugerida.regime]}`}</summary>
              <div className="grade-form">
            <div className="campo c12">
              <label htmlFor="tabelaId">Base de preços principal e data-base</label>
              <select id="tabelaId" name="tabelaId" className="entrada-texto" required defaultValue={sugerida?.id}>
                {fontes.map((f) => (
                  <optgroup key={f} label={ROTULO_FONTE[f]}>
                    {tabelas.filter((t) => t.fonte === f).map((t) => (
                      <option key={t.id} value={t.id}>{ROTULO_FONTE[t.fonte]} {t.uf} {mesAno(t.mes)}{t.fonte === "sinapi" ? ` · ${ROTULO_REGIME[t.regime]}` : ""}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <small className="ajuda">O BDI e as etapas seguem esta base. Depois você pode somar serviços do SICRO e do SCO-Rio; cada item guarda a base e a data-base de onde veio.</small>
            </div>
            <div className="campo c6">
              <label htmlFor="tipoObraBdi">Tipo de obra (para o BDI)</label>
              <select id="tipoObraBdi" name="tipoObraBdi" className="entrada-texto" defaultValue="">
                <option value="">Conforme o tipo selecionado ou o cadastro da obra</option>
                {TIPOS_OBRA_BDI.filter((t) => t !== "fornecimento").map((t) => <option key={t} value={t}>{ROTULO_TIPO_BDI[t]}</option>)}
              </select>
              <small className="ajuda">O BDI começa com os valores de referência do Acórdão TCU 2.622/2013 para o tipo escolhido.</small>
            </div>
            <div className="campo c6">
              <label htmlFor="arredondamento">Casas decimais dos totais</label>
              <select id="arredondamento" name="arredondamento" className="entrada-texto" defaultValue="">
                <option value="">Padrão do órgão</option><option value="arredondar">Arredondar em 2 casas</option><option value="truncar">Truncar em 2 casas</option>
              </select>
            </div>
              </div>
            </details>
          </div>
          <h3 className="cartao-titulo" style={{ marginTop: 20 }}>Como montar o orçamento</h3>
          {trechosMapa.length > 0 && (
            <details className="trechos-do-mapa">
              <input type="hidden" name="trechosMapa" value={JSON.stringify(trechosMapa)} />
              <summary><b>{trechosMapa.length} {trechosMapa.length === 1 ? "trecho trazido" : "trechos trazidos"} do mapa</b> · {trechosMapa.reduce((s, x) => s + x.comprimento, 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} m</summary>
              <ul>{trechosMapa.map((x) => <li key={x.nome}>{x.nome}: {x.comprimento.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m{x.largura ? ` × ${x.largura.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} m` : ""}</li>)}</ul>
              <small className="ajuda">As larguras do mapa podem ser estimadas pela classe da via. Confira as medidas na próxima tela.</small>
            </details>
          )}
          <PassosOrcamento tipoInicial={pedido?.id ?? (daObra ? DO_CADASTRO[daObra.tipo] ?? "casa" : "casa")} cancelar={noImovel ? `/imoveis/${noImovel.id}` : "/orcamentos"} />
          <p className="aviso-fonte"><Info /> Cada item guarda a origem do preço (por exemplo, SINAPI 103328 de 10/2026). Dá para trocar a forma de montar depois.</p>
        </FormAcao>
      )}
    </>
  );
}
