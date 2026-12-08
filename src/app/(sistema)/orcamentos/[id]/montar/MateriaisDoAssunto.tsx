import { ChevronRight, Plus, Search } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { Dica } from "@/componentes/Dica";
import { mesAno, moeda, nomeLegivel, unidadeMedida } from "@/lib/formato";
import type { FamiliaDeMaterial } from "@/servicos/assistente";
import { etapaExistente, etapaSugerida } from "@/servicos/etapas-obra";
import { ROTULO_FONTE } from "@/servicos/precos";
import { acaoIncluirDoAssistente } from "../../acoes";

type Etapa = { id: string; ordem: number; nome: string };
type Props = {
  orcamentoId: string; assunto: { id: string; nome: string }; familias: FamiliaDeMaterial[];
  familia: string | undefined; tamanho: string | undefined; filtro: string; todas: boolean;
  etapas: Etapa[]; etapaPadrao: string; noOrcamento: Map<string, string[]>;
  link: (m: { familia?: string; tamanho?: string; filtro?: string; todas?: string }) => string; acaoGet: string;
};

const PRIMEIRAS = 24;
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Orçamento livre: escolhe o material dentro do assunto, primeiro pelo tipo, depois pelo tamanho. */
export function MateriaisDoAssunto({ orcamentoId, assunto, familias, familia, tamanho, filtro, todas, etapas, etapaPadrao, noOrcamento, link, acaoGet }: Props) {
  const nomeEtapa = etapaSugerida(assunto.id, assunto.nome) ?? assunto.nome;
  const escolhida = familia ? familias.find((f) => f.nome === familia) ?? null : null;

  if (!escolhida) {
    const f = semAcento(filtro.trim());
    const filtradas = f ? familias.filter((x) => semAcento(x.nome).includes(f) || x.itens.some((i) => semAcento(i.descricao).includes(f) || i.codigo.toLowerCase() === f)) : familias;
    const visiveis = todas || f ? filtradas : filtradas.slice(0, PRIMEIRAS);
    return (
      <>
        <div className="mat-topo">
          <h4 className="lista-titulo">Tipos de material <Dica texto="Materiais que os serviços deste assunto usam nas bases escolhidas, agrupados pelo nome e pelo material de que são feitos. O preço é o da base, sem alteração." /></h4>
          <form action={acaoGet} className="busca-campo mat-filtro">
            <Search />
            <input type="hidden" name="assunto" value={assunto.id} />
            <input name="filtro" type="search" defaultValue={filtro} placeholder={`Filtrar materiais de ${assunto.nome.toLowerCase()}`} aria-label="Filtrar materiais" />
          </form>
        </div>
        {familias.length === 0 ? <p className="cartao-sub">As bases escolhidas não têm materiais ligados a este assunto.</p>
          : filtradas.length === 0 ? <p className="cartao-sub">Nenhum material com “{filtro}”.</p> : (
            <div className="mat-familias">
              {visiveis.map((x) => (
                <Link key={x.nome} href={link({ familia: x.nome, tamanho: undefined })} className="mat-familia">
                  <b>{x.nome}</b>
                  <small>{x.itens.length} {x.itens.length === 1 ? "opção" : "opções"}{x.tamanhos.length > 1 ? ` · ${x.tamanhos.length} tamanhos` : ""} · {x.fontes.map((s) => ROTULO_FONTE[s]).join(", ")}</small>
                  <span className="num">{x.menor == null ? "Sem preço" : x.menor === x.maior ? moeda(x.menor) : `${moeda(x.menor)} a ${moeda(x.maior!)}`}<ChevronRight /></span>
                </Link>
              ))}
            </div>
          )}
        {!todas && !f && filtradas.length > PRIMEIRAS && (
          <Link href={link({ todas: "1" })} className="botao botao-texto botao-pequeno">Ver todos os {filtradas.length} tipos</Link>
        )}
      </>
    );
  }

  const itens = tamanho ? escolhida.itens.filter((i) => i.tamanho === tamanho) : escolhida.itens;
  return (
    <>
      <div className="trilha">
        <Link href={link({ familia: undefined, tamanho: undefined })}>Materiais de {assunto.nome.toLowerCase()}</Link>
        <ChevronRight />
        <span>{escolhida.nome}</span>
      </div>
      {escolhida.tamanhos.length > 1 && (
        <>
          <h4 className="lista-titulo">Tamanho</h4>
          <div className="chips mat-tamanhos">
            <Link href={link({ tamanho: undefined })} className={`chip ${!tamanho ? "chip-ativo" : ""}`}>Todos</Link>
            {escolhida.tamanhos.map((t) => <Link key={t} href={link({ tamanho: t })} className={`chip num ${tamanho === t ? "chip-ativo" : ""}`}>{t}</Link>)}
          </div>
        </>
      )}
      <div className="lista-resultados">
        {itens.map((i) => {
          const ja = noOrcamento.get(i.id);
          return (
            <div key={`${i.id}-${i.tabelaId}`} className="resultado">
              <div className="resultado-texto">
                <span className="forte">{nomeLegivel(i.descricao)}</span>
                <span className="fraco num">{ROTULO_FONTE[i.fonte]} {i.codigo} · {mesAno(i.mes)} · {unidadeMedida(i.unidade)}{i.tamanho ? ` · ${i.tamanho}` : ""}</span>
                {ja && <span className="etiqueta et-verde etiqueta-mini">No orçamento: item {ja.join(", ")}</span>}
              </div>
              <b className="num resultado-preco">{i.preco ? <>{moeda(i.preco)}<small> /{unidadeMedida(i.unidade)}</small></> : <><span className="etiqueta et-vermelha">Sem preço</span><small className="servico-motivo">Sem preço nesta competência.</small></>}</b>
              <FormAcao acao={acaoIncluirDoAssistente.bind(null, orcamentoId)} className="form-linha" mostrarOk={false}>
                <input type="hidden" name="tipo" value="insumo" />
                <input type="hidden" name="refId" value={i.id} />
                <input type="hidden" name="tabelaId" value={i.tabelaId} />
                <input type="hidden" name="assuntoId" value={assunto.id} />
                <input type="hidden" name="novaEtapa" value={nomeEtapa} />
                <select name="etapaId" className="entrada-texto" defaultValue={etapaPadrao} aria-label="Etapa" style={{ height: 36, fontSize: 13, maxWidth: 180 }}>
                  {etapas.map((e) => <option key={e.id} value={e.id}>{e.ordem}. {e.nome}</option>)}
                  {!etapaExistente(etapas, nomeEtapa) && <option value="nova">Nova etapa: {nomeEtapa}</option>}
                </select>
                <input name="quantidade" className="entrada-texto num" inputMode="decimal" placeholder={`Qtd. (${unidadeMedida(i.unidade)})`} aria-label="Quantidade" required style={{ width: 110, height: 36 }} />
                <BotaoEnviar className="botao botao-primario botao-pequeno" enviando="…" ariaLabel={`Incluir ${i.codigo}`}><Plus /> Incluir</BotaoEnviar>
              </FormAcao>
            </div>
          );
        })}
      </div>
    </>
  );
}
