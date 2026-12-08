import Image from "next/image";
import { ArrowRight, ChevronRight, CircleAlert, ListChecks, Map as MapaIcone, Pencil, Search } from "lucide-react";
import Link from "@/componentes/Ligacao";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { moeda, unidadeMedida } from "@/lib/formato";
import { ajustar, dec, div, mul, paraNumero, soma, UM } from "@/lib/decimal";
import { basesParaEstudo, registrosDasRefs } from "@/servicos/catalogo-bases";
import type { OrcamentoCompleto } from "@/servicos/orcamentos";
import type { Ator } from "@/servicos/obras";
import { itemDoCatalogo } from "@/servicos/planta/catalogo";
import { FOTO_FERRAMENTA } from "@/servicos/planta/imagens-catalogo";
import { gruposDoRoteiro, medicaoDoItem, nomeDaCategoria, opcoesDoItem, outrosDaCategoria, refsDoItem, type AssuntoRoteiro } from "@/servicos/planta/roteiro-tipo";
import { tipoObra } from "@/servicos/planta/tipos-obra";
import { obterRoteiro } from "@/servicos/roteiro-orcamento";
import { CalculadoraTrecho, type PrecoDaRef } from "./CalculadoraTrecho";
import { TrechosDoOrcamento } from "./TrechosDoOrcamento";
import { acaoConflitoTrecho, acaoIncluirServicoTrecho, acaoRemoverServicoTrecho, acaoSalvarTrechos } from "./acoes-trecho";

const FONTE: Record<string, string> = { sinapi: "SINAPI", sicro: "SICRO", sco: "SCO-Rio" };
const foto = (item: string, grupo: AssuntoRoteiro) => FOTO_FERRAMENTA[item] ?? `/fotos/obra/p/${grupo.foto}.webp`;
const br = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

/** Exemplos de trecho para a categoria (só texto de ajuda). */
const EXEMPLO: Record<string, string> = {
  vias: "Rua das Flores, do nº 10 ao 200, 100 m por 7 m",
  especiais: "Ponte sobre o córrego, 30 m por 10 m de tabuleiro",
};

/**
 * Orçamento por trechos para obras em vias públicas e estruturas especiais:
 * assunto → serviço → medidas de cada trecho → conta de cada composição → planilha.
 */
export async function RoteiroPorTrecho({ ator, o, q, base }: {
  ator: Ator; o: OrcamentoCompleto; base: string;
  q: { item?: string; editar?: string; incluido?: string; trechos?: string };
}) {
  const tipo = tipoObra(o.tipoConstrucao)!;
  const categoria = tipo.tambemEm?.find((c) => c === "especiais") ?? tipo.categoria;
  const estado = await obterRoteiro(ator, o.id);
  const grupos = gruposDoRoteiro(tipo.id);
  const outros = outrosDaCategoria(tipo.id);
  const editando = q.editar ? estado.servicos.find((s) => s.id === q.editar) ?? null : null;
  const todosItens = new Set([...grupos, ...outros].flatMap((g) => g.itens));
  const itemId = editando?.item ?? (q.item && todosItens.has(q.item) ? q.item : null);
  const item = itemId ? itemDoCatalogo(itemId) ?? null : null;
  const grupoDoItem = (id: string) => [...grupos, ...outros].find((g) => g.itens.includes(id))!;

  // Preço de cada composição que o serviço pode usar, nas bases do orçamento, com o BDI dele.
  let precos: Record<string, PrecoDaRef | null> = {};
  if (item) {
    const bases = await basesParaEstudo(ator, o.tabelaId);
    const refs = refsDoItem(item);
    const regs = await registrosDasRefs(ator, refs, bases);
    const taxa = soma(UM, div(dec(o.bdiObraPct), dec(100)));
    precos = Object.fromEntries(refs.map((r) => {
      const g = regs.get(r);
      return [r, g ? {
        fonte: g.fonte, codigo: g.codigo, descricao: g.descricao, unidade: g.unidade, mes: g.mes, regime: g.regime, localidade: g.localidade, motivo: g.motivo,
        unitario: g.custo ? paraNumero(ajustar(mul(dec(g.custo), taxa), 2, o.arredondamento)) : null,
      } : null];
    }));
  }
  // Composições lançadas na planilha por outro caminho, para avisar antes de somar de novo.
  const geradas = new Set(Object.values(estado.itens).map((v) => v.itemId));
  const existentes: Record<string, string[]> = {};
  for (const e of o.etapas) for (const i of e.itens) {
    if (geradas.has(i.id) || !i.codigo) continue;
    const ref = i.modo === "material" ? `i:${i.fonte}:${i.codigo}` : `${i.fonte}:${i.codigo}`;
    (existentes[ref] ??= []).push(i.numero);
  }
  const numeroDoItem = new Map(o.etapas.flatMap((e) => e.itens.map((i) => [i.id, i] as const)));
  const totalRoteiro = Object.values(estado.itens).reduce((s, v) => s + Number(numeroDoItem.get(v.itemId)?.total ?? 0), 0);

  const linkItem = (id: string) => `${base}?item=${id}#calculadora`;
  const ListaAssunto = ({ g }: { g: AssuntoRoteiro }) => (
    <li>
      <b className="roteiro-assunto">{g.nome}</b>
      <ul>
        {g.itens.map((i) => {
          const it = itemDoCatalogo(i)!;
          const incluidos = estado.servicos.filter((s) => s.item === i).length;
          return (
            <li key={i}>
              <Link href={linkItem(i)} className={i === itemId ? "assunto-ativo" : ""} aria-current={i === itemId ? "true" : undefined}>
                <Image className="assunto-miniatura" src={foto(i, g)} alt="" width={40} height={40} unoptimized />
                <span>{it.nome}{incluidos > 0 && <small> · {incluidos} no orçamento</small>}</span>
                <ChevronRight />
              </Link>
            </li>
          );
        })}
      </ul>
    </li>
  );

  return (
    <>
      <section className="cartao roteiro-topo">
        <div className="passo-cabecalho">
          <span className="passo-icone"><ListChecks /></span>
          <div style={{ flex: 1 }}>
            <p className="sobretitulo">{nomeDaCategoria(categoria)} · {tipo.nome}</p>
            <h2 className="cartao-titulo">Serviços e quantidades</h2>
            <p className="cartao-sub">Cadastre os trechos, escolha o serviço e confira a conta de cada composição. O mapa é opcional: serve para gerar o modelo da rua, mas não é preciso para orçar.</p>
          </div>
          <Link href={`/estudos?tipo=${tipo.id}${o.obraId ? `&obra=${o.obraId}` : ""}#novo-estudo`} className="botao botao-texto botao-pequeno"><MapaIcone /> Modelo pelo mapa</Link>
        </div>
      </section>

      <TrechosDoOrcamento acao={acaoSalvarTrechos.bind(null, o.id)} trechos={estado.trechos} aberto={q.trechos === "1"} exemplo={EXEMPLO[categoria] ?? EXEMPLO.vias} />

      <section className="cartao servicos-quadro" id="servicos">
        <div className="servicos-colunas">
          <nav className="assuntos-coluna roteiro-coluna" aria-label="Serviços do tipo de obra">
            <form action={base} className="busca-campo">
              <Search />
              <input type="hidden" name="todos" value="1" />
              <input name="busca" type="search" placeholder="Procurar outro serviço nas bases" aria-label="Procurar outro serviço nas bases" />
            </form>
            <p className="assuntos-titulo">Serviços de {tipo.nome.toLowerCase()}</p>
            <ul className="roteiro-lista">{grupos.map((g) => <ListaAssunto key={g.nome} g={g} />)}</ul>
            {outros.length > 0 && (
              <details className="roteiro-outros" open={!!itemId && !grupos.some((g) => g.itens.includes(itemId))}>
                <summary>Outros serviços de {nomeDaCategoria(categoria).toLowerCase()}</summary>
                <ul className="roteiro-lista">{outros.map((g) => <ListaAssunto key={g.nome} g={g} />)}</ul>
              </details>
            )}
            <p className="cartao-sub"><Link href={`${base}?todos=1`} className="botao-texto">Ver todos os assuntos das bases</Link></p>
          </nav>

          <div className="servicos-area" id="calculadora">
            {item ? (
              <CalculadoraTrecho
                key={`${item.id}:${editando?.id ?? "novo"}`}
                acao={acaoIncluirServicoTrecho.bind(null, o.id)}
                voltar={base} cancelar={base}
                item={{ id: item.id, nome: item.nome }}
                opcoes={opcoesDoItem(item)} medicao={medicaoDoItem(item)}
                trechos={estado.trechos}
                inicial={editando ? { servicoId: editando.id, valores: editando.valores, linhas: editando.linhas, diretas: editando.diretas ?? {} } : null}
                precos={precos} bdiPct={o.bdiObraPct} existentes={existentes} />
            ) : (
              <div className="vazio-guia">
                <ListChecks />
                <b>Escolha um serviço à esquerda</b>
                <span>Os serviços seguem o tipo de obra escolhido. Para um item de outro assunto, abra “Outros serviços” ou procure nas bases.</span>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="cartao" id="incluidos">
        <div className="passo-cabecalho">
          <div style={{ flex: 1 }}>
            <h2 className="cartao-titulo">Incluídos neste orçamento</h2>
            <p className="cartao-sub">{estado.servicos.length ? `${estado.servicos.length} ${estado.servicos.length === 1 ? "serviço" : "serviços"} · ${moeda(totalRoteiro)} com BDI. Cada composição entra uma vez na planilha, somando os trechos.` : "Nada incluído ainda."}</p>
          </div>
        </div>
        {(estado.conflitos ?? []).map((c) => (
          <div key={c.chave} className="aviso aviso-alerta">
            <CircleAlert />
            <span>{c.nome}: na planilha está {br(c.noOrcamento)}, a conta por trecho dá {br(c.calculada)}.</span>
            <FormAcao acao={acaoConflitoTrecho.bind(null, o.id, c.chave)} mostrarOk={false} className="form-linha">
              <BotaoEnviar name="manter" value="calculada" className="botao botao-neutro botao-pequeno">Usar a conta</BotaoEnviar>
              <BotaoEnviar name="manter" value="planilha" className="botao botao-texto botao-pequeno">Manter a planilha</BotaoEnviar>
            </FormAcao>
          </div>
        ))}
        {estado.servicos.map((s) => {
          const it = itemDoCatalogo(s.item);
          return (
            <article key={s.id} className={`roteiro-incluido${q.incluido === s.id ? " servico-recem" : ""}`}>
              <header>
                {it && <Image className="assunto-miniatura" src={foto(s.item, grupoDoItem(s.item) ?? { nome: "", foto: "asfalto", itens: [] })} alt="" width={40} height={40} unoptimized />}
                <b>{s.nome}</b>
                <small>{s.linhas.length ? s.linhas.map((l) => l.trecho).join(", ") : "Quantidade informada"}</small>
                <Link href={`${base}?editar=${s.id}#calculadora`} className="botao botao-texto botao-pequeno"><Pencil /> Alterar</Link>
                <FormAcao acao={acaoRemoverServicoTrecho.bind(null, o.id, s.id)} mostrarOk={false}>
                  <BotaoEnviar className="botao botao-texto botao-pequeno" enviando="Retirando…" confirmar={`Retirar ${s.nome} do orçamento? As composições que só ele usa saem da planilha.`}>Retirar</BotaoEnviar>
                </FormAcao>
              </header>
              <table className="tabela tabela-compacta">
                <tbody>
                  {s.contribuicoes.map((c) => {
                    const [fonte, codigo] = c.ref.startsWith("i:") ? c.ref.slice(2).split(":") : c.ref.split(":");
                    return (
                      <tr key={c.chave}>
                        <td>{c.nome}<small className="calc-memoria">{c.memoria}</small></td>
                        <td className="fraco">{FONTE[fonte] ?? fonte} {codigo}</td>
                        <td className="num">{br(c.quantidade)} {unidadeMedida(c.unidade)}</td>
                      </tr>
                    );
                  })}
                  {s.pendentes.map((p, i) => (
                    <tr key={`p${i}`} className="roteiro-pendente">
                      <td>{p.nome}<small className="calc-aviso">{p.motivo}. Fica pendente: o orçamento não é aprovado sem preço publicado.</small></td>
                      <td className="fraco">{p.ref ? p.ref.replace(/^i:/, "").replace(":", " ").replace("sinapi", "SINAPI").replace("sicro", "SICRO").replace("sco", "SCO-Rio") : "—"}</td>
                      <td className="num">{br(p.quantidade)} {unidadeMedida(p.unidade)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </article>
          );
        })}
      </section>

      <div className="nav-passos nao-imprimir">
        <Link href={`/orcamentos/${o.id}/dados`} className="botao botao-neutro">Identificação</Link>
        {estado.servicos.length > 0 && <Link href={`/orcamentos/${o.id}`} className="botao botao-primario">Revisar orçamento <ArrowRight /></Link>}
      </div>
    </>
  );
}
