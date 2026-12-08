import { etapaExistente, etapaSugerida } from "@/servicos/etapas-obra";
import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowRight, Calculator, Ruler, ChevronRight, CircleCheck, LayoutGrid, Package, Plus, Search, SearchCode, Users, Zap } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { FotoOuIcone } from "@/componentes/IconeAssunto";
import { fotoDoAssunto, fotoDoServico, fotoTela } from "@/lib/fotos-obra";
import { mesAno, moeda, nomeLegivel, resumir, unidadeMedida } from "@/lib/formato";
import { alternativasComPreco, buscarMateriais, buscarServicos, fichaDoServico, gruposDoAssunto, listarAssuntos, materiaisDoAssunto, type ServicoComCusto } from "@/servicos/assistente";
import { motivoSemPreco } from "@/lib/sem-preco";
import { basesDisponiveis, medidasDaObra } from "@/servicos/orcamentos";
import { filtroDoContexto } from "@/servicos/planta/contextos";
import { categoriaObra, tipoObra } from "@/servicos/planta/tipos-obra";
import { MEDIDAS_OBRA, medidasDerivadas, pacoteDoAssunto } from "@/servicos/pacotes";
import { ROTULO_FONTE, ROTULO_REGIME, ROTULO_TIPO_INSUMO, type TipoInsumo } from "@/servicos/precos";
import { acaoIncluirDoAssistente, acaoMedidasDaObra, acaoMontagem } from "../../acoes";
import { carregarOrcamento } from "../carregar";
import { NavPassos, ResumoOrcamento } from "../ResumoOrcamento";
import { acoesFinais } from "../AcoesOrcamento";
import { FichaServico } from "./FichaServico";
import { FichaNaTela } from "./FichaNaTela";
import { PacoteAssunto } from "./PacoteAssunto";
import { MateriaisDoAssunto } from "./MateriaisDoAssunto";
import { RoteiroPorTrecho } from "./RoteiroPorTrecho";
import { temRoteiro } from "@/servicos/planta/roteiro-tipo";

export const metadata: Metadata = { title: "Montar orçamento" };

type Busca = { calc?: string; escolher?: string; obra?: string; assunto?: string; grupo?: string; busca?: string; servico?: string; tabela?: string; ver?: string; tipo?: string; medidas?: string; familia?: string; tamanho?: string; filtro?: string; todas?: string; aba?: string; incluido?: string; item?: string; editar?: string; todos?: string; trechos?: string };

export default async function Montar({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Busca> }) {
  const { id } = await params;
  const q = await searchParams;
  const { ator, orcamento: o, editavel } = await carregarOrcamento(id);
  const acoes = await acoesFinais(ator, o);
  const base = `/orcamentos/${id}/montar`;

  if (!editavel) {
    return <div className="cartao vazio"><b>Orçamento fechado</b>Este orçamento não está em elaboração. Para alterar, crie uma nova versão.<Link href={`/orcamentos/${id}/nota`} className="botao botao-texto">Criar nova versão</Link></div>;
  }

  const bases = await basesDisponiveis(ator, id);
  const escolhidas = bases.filter((b) => b.escolhida);
  const tabelaIds = escolhidas.map((b) => b.tabelaId);
  const medidasObra = await medidasDaObra(ator, id);
  const qtdMedidas = Object.keys(medidasObra).length;

  // Medidas da obra: informadas uma vez, usadas por todos os assuntos.
  if (q.obra) {
    const derivadas = medidasDerivadas(medidasObra);
    const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
    return (
      <div className="assistente">
        <FormAcao acao={acaoMedidasDaObra.bind(null, id)} className="assistente-principal">
          <section className="cartao">
            <div className="passo-cabecalho">
              <span className="passo-icone"><Ruler /></span>
              <div><h2 className="cartao-titulo">Medidas da obra</h2><p className="cartao-sub">Informe uma vez, tirando do projeto. Cada assunto usa estas medidas para calcular as quantidades dos serviços que andam juntos, e a conta fica guardada em cada item. Deixe em branco o que não se aplica.</p></div>
            </div>
            <div className="medidas-grupos">
              {MEDIDAS_OBRA.map((g) => (
                <fieldset key={g.grupo} className="medidas-grupo">
                  <legend>{g.grupo}</legend>
                  {g.medidas.map((x) => (
                    <div key={x.chave} className="campo">
                      <label htmlFor={`obra_${x.chave}`}>{x.rotulo}{x.unidade && <small> ({x.unidade})</small>}</label>
                      <input id={`obra_${x.chave}`} name={`obra_${x.chave}`} className="entrada-texto num" inputMode="decimal" defaultValue={medidasObra[x.chave] != null ? fmt(medidasObra[x.chave]) : ""} />
                    </div>
                  ))}
                </fieldset>
              ))}
            </div>
          </section>
          {Object.keys(derivadas).length > 0 && (
            <section className="cartao">
              <h2 className="cartao-titulo">Calculado a partir das medidas</h2>
              <ul className="medidas-derivadas">
                {derivadas.areaParede && <li><b>Área de parede (uma face)</b><span className="num">{fmt(derivadas.areaParede.valor)} m²</span><small>{derivadas.areaParede.conta} · usada em alvenaria e revestimento</small></li>}
                {derivadas.paredesPintar && <li><b>Paredes a pintar</b><span className="num">{fmt(derivadas.paredesPintar.valor)} m²</span><small>{derivadas.paredesPintar.conta} · usada em pintura</small></li>}
                {derivadas.areaTeto && <li><b>Área de teto</b><span className="num">{fmt(derivadas.areaTeto.valor)} m²</span><small>{derivadas.areaTeto.conta} · usada em pintura do teto</small></li>}
              </ul>
            </section>
          )}
          <div className="nav-passos">
            <Link href={base} className="botao botao-neutro">Voltar aos serviços</Link>
            <BotaoEnviar enviando="Salvando…">Salvar medidas</BotaoEnviar>
          </div>
        </FormAcao>
        <ResumoOrcamento o={o} acoes={acoes} />
      </div>
    );
  }

  // Forma de montar e bases de preços (aberto só quando a pessoa quer mudar).
  if (q.escolher) {
    return (
      <div className="assistente">
        <FormAcao acao={acaoMontagem.bind(null, id)} className="assistente-principal" mostrarOk={false}>
          <section className="cartao">
            <div className="passo-cabecalho">
              <span className="passo-icone"><LayoutGrid /></span>
              <div><h2 className="cartao-titulo">Forma de montar</h2><p className="cartao-sub">Escolha a forma que for mais fácil para você. As duas geram as mesmas planilhas e dá para trocar a qualquer momento.</p></div>
            </div>
            <div className="montar-modos">
              <label className="modo-cartao">
                <input type="radio" name="modo" value="assunto" defaultChecked={o.modoMontagem !== "livre"} required />
                <FotoOuIcone className="modo-foto" src={fotoTela("modo-assunto")} icone="House" alt="Edificação em construção" />
                <span className="modo-texto">
                  <b>Por assunto</b>
                  <span>Escolha a parte da obra, como alvenaria, pintura ou instalações. Cada assunto vira uma etapa da planilha.</span>
                  <em><CircleCheck /> Ideal para obras completas</em>
                </span>
              </label>
              <label className="modo-cartao">
                <input type="radio" name="modo" value="livre" defaultChecked={o.modoMontagem === "livre"} />
                <FotoOuIcone className="modo-foto modo-foto-livre" src={fotoTela("modo-livre")} icone="ClipboardList" alt="Projeto com lupa e capacete" />
                <span className="modo-texto">
                  <b>Livre</b>
                  <span>Procure serviço ou material (tijolo, cimento, areia…) pelo nome ou código. Você organiza as etapas.</span>
                  <em><Zap /> Ideal para orçamentos pontuais</em>
                </span>
              </label>
            </div>
          </section>
          <section className="cartao">
            <h2 className="cartao-titulo">Bases de preços</h2>
            <p className="cartao-sub">A base principal define a data-base. Marque outras para usar serviços que a principal não tem.</p>
            <div className="montar-bases">
              {bases.map((b) => (
                <label key={b.tabelaId} className="base-opcao">
                  <input type="checkbox" name="base" value={b.tabelaId} defaultChecked={b.escolhida} disabled={b.principal} />
                  <span><b>{ROTULO_FONTE[b.fonte]}</b> {mesAno(b.mes)} · {ROTULO_REGIME[b.regime]}{b.principal && <em className="etiqueta et-azul">Principal</em>}</span>
                  {!b.principal && b.mes !== o.mes && <small>Data-base diferente da principal ({mesAno(o.mes)}).</small>}
                  {!b.principal && b.regime !== o.regime && <small>Regime diferente do principal.</small>}
                </label>
              ))}
              {bases.length === 1 && <p className="cartao-sub">Nenhuma outra base liberada para {o.uf}.</p>}
            </div>
          </section>
          <div className="nav-passos">
            <Link href={base} className="botao botao-neutro">Cancelar</Link>
            <BotaoEnviar enviando="Salvando…">Salvar e ver os serviços <ArrowRight /></BotaoEnviar>
          </div>
        </FormAcao>
        <ResumoOrcamento o={o} acoes={acoes} />
      </div>
    );
  }

  // Serviços. Sem forma escolhida, começa por assunto.
  const porAssunto = o.modoMontagem !== "livre";
  // Vias públicas e estruturas especiais: serviços do tipo com a conta por trecho (o mapa fica opcional).
  const comTrechos = porAssunto && temRoteiro(o.tipoConstrucao);
  if (comTrechos && !q.todos && !q.assunto && !q.busca && !q.servico) {
    return (
      // Sem o resumo lateral: o total já está no cabeçalho e na lista do que entrou, e a conta precisa da largura.
      <div className="roteiro-pagina">
        <RoteiroPorTrecho ator={ator} o={o} q={q} base={base} />
      </div>
    );
  }
  // Os cartões grandes ajudam na primeira escolha; depois do primeiro serviço vira uma barra discreta.
  const temItens = o.etapas.some((e) => e.itens.length > 0);
  const assuntos = await listarAssuntos(ator, tabelaIds);
  const tipoObraOrcada = tipoObra(o.tipoConstrucao);
  const assuntosSugeridos = new Set(filtroDoContexto(tipoObraOrcada?.contexto ?? null)?.assuntos ?? []);
  const comServicos = assuntos.filter((s) => s.servicos > 0)
    .sort((a, b) => Number(assuntosSugeridos.has(b.id)) - Number(assuntosSugeridos.has(a.id)));
  const assunto = comServicos.find((s) => s.id === q.assunto) ?? null;
  const grupos = assunto && porAssunto ? await gruposDoAssunto(ator, assunto.id, tabelaIds) : [];
  const grupo = grupos.find((g) => g.chave === q.grupo) ?? null;
  const pacote = pacoteDoAssunto(assunto?.id);
  // Livre: a busca traz serviços e materiais juntos; os chips filtram um ou outro.
  const verServicos = !porAssunto && q.ver !== "materiais";
  const verMateriais = !porAssunto && q.ver !== "servicos";
  const termo = q.busca?.trim() ?? "";
  // Por assunto: os cartões aparecem ao escolher o tipo de serviço ou ao procurar. Assunto com um tipo só já mostra os serviços.
  // Por assunto: a busca sem assunto escolhido procura em todos (quem sabe o código não precisa navegar).
  // Livre com assunto: escolhe o material pelo tipo e pelo tamanho; a aba ao lado traz os serviços prontos do assunto.
  const livreNoAssunto = !porAssunto && !!assunto && !termo;
  const abaServicos = livreNoAssunto && q.aba === "servicos";
  const listarServicos = porAssunto ? (!!assunto && (!!grupo || !!termo || grupos.length <= 1)) || (!assunto && !!termo) : (!!termo && verServicos) || abaServicos;
  const servicos: ServicoComCusto[] = listarServicos
    ? await buscarServicos(ator, { tabelaIds, assuntoId: porAssunto || abaServicos ? assunto?.id : null, grupo: grupo?.chave, busca: termo, regra: o.arredondamento, limite: porAssunto || q.ver || abaServicos ? 48 : 24 })
    : [];
  // Serviço sem preço: procura o equivalente com preço nas outras bases liberadas (só para oferecer a consulta).
  const alternativas = servicos.some((k) => k.motivo) ? await alternativasComPreco(ator, servicos, bases, o.arredondamento) : {};
  const familias = livreNoAssunto && !abaServicos ? await materiaisDoAssunto(ator, assunto.id, tabelaIds) : [];
  const materiais = verMateriais && termo ? await buscarMateriais(ator, { tabelaIds, busca: termo, tipo: (q.tipo || "") as TipoInsumo | "", limite: q.ver ? 48 : 24 }) : [];
  const ficha = q.servico && q.tabela && tabelaIds.includes(q.tabela) ? await fichaDoServico(ator, q.servico, q.tabela).catch(() => null) : null;
  const baseFicha = ficha ? escolhidas.find((b) => b.tabelaId === q.tabela) ?? null : null;

  const link = (mudar: Partial<Busca>) => {
    const p = new URLSearchParams();
    const v: Partial<Busca> = { assunto: q.assunto, grupo: q.grupo, busca: q.busca, ver: q.ver, tipo: q.tipo, familia: q.familia, tamanho: q.tamanho, aba: q.aba, ...mudar };
    for (const [k, x] of Object.entries(v)) if (x) p.set(k, x);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const linkFicha = (k: { id: string; tabelaId: string }) => { const l = link({}); return `${l}${l.includes("?") ? "&" : "?"}servico=${k.id}&tabela=${k.tabelaId}`; };
  const nomeEtapa = etapaSugerida(ficha?.assunto?.id ?? assunto?.id, ficha?.assunto?.nome ?? assunto?.nome) ?? "Serviços";
  const etapaDoNome = etapaExistente(o.etapas, nomeEtapa);
  const etapaPadrao = etapaDoNome?.id ?? (!porAssunto && o.etapas.length ? o.etapas.at(-1)!.id : "nova");
  const icone = (assuntoId: string | null | undefined) => assuntos.find((s) => s.id === assuntoId)?.icone ?? "Layers";
  // Serviços que já estão no orçamento: avisa na ficha e no cartão, para não incluir duas vezes sem querer.
  const noOrcamento = new Map<string, { numero: string; quantidade: string; unidade: string }[]>();
  const insumosNoOrcamento = new Map<string, string[]>();
  for (const e of o.etapas) for (const i of e.itens) {
    if (i.composicaoId) noOrcamento.set(i.composicaoId, [...(noOrcamento.get(i.composicaoId) ?? []), { numero: i.numero, quantidade: i.quantidade, unidade: i.unidade }]);
    if (i.insumoId) insumosNoOrcamento.set(i.insumoId, [...(insumosNoOrcamento.get(i.insumoId) ?? []), i.numero]);
  }

  return (
    <div className="assistente">
      <div className="assistente-principal">
        <FichaNaTela aberta={ficha && baseFicha ? `${ficha.id}:${q.tabela}` : null}
          fechar={ficha ? `${link({})}${link({}).includes("?") ? "&" : "?"}incluido=${ficha.id}` : link({})} />
        {ficha && baseFicha && (
          <FichaServico orcamentoId={id} ficha={ficha} tabelaId={q.tabela!} icone={icone(ficha.assunto?.id ?? assunto?.id)} fechar={link({})}
            base={baseFicha} principal={{ mes: o.mes, regime: o.regime }} etapas={o.etapas} etapaPadrao={etapaPadrao}
            nomeEtapaNova={nomeEtapa} assuntoId={ficha.assunto?.id ?? assunto?.id ?? null} jaIncluido={noOrcamento.get(ficha.id) ?? []} />
        )}

        {temItens ? (
          <div id="como-montar"><FormAcao acao={acaoMontagem.bind(null, id)} className="cartao modo-barra" mostrarOk={false}>
            {escolhidas.filter((b) => !b.principal).map((b) => <input key={b.tabelaId} type="hidden" name="base" value={b.tabelaId} />)}
            <FotoOuIcone className="modo-barra-foto" src={fotoTela(porAssunto ? "modo-assunto" : "modo-livre")} icone="House" alt="" />
            <span><small>Montando</small><b>{porAssunto ? "Por assunto" : "Orçamento livre"}</b></span>
            <button type="submit" name="modo" value={porAssunto ? "livre" : "assunto"} className="botao botao-neutro botao-pequeno">
              {porAssunto ? "Trocar para orçamento livre" : "Trocar para por assunto"}
            </button>
          </FormAcao></div>
        ) : (
        <section className="cartao" id="como-montar">
          <div className="passo-cabecalho">
            <span className="passo-icone"><LayoutGrid /></span>
            <div><h2 className="cartao-titulo">Como montar seu orçamento</h2><p className="cartao-sub">Escolha a forma mais fácil para você. Dá para trocar a qualquer momento sem perder o que já entrou.</p></div>
          </div>
          <FormAcao acao={acaoMontagem.bind(null, id)} className="montar-modos" mostrarOk={false}>
            {escolhidas.filter((b) => !b.principal).map((b) => <input key={b.tabelaId} type="hidden" name="base" value={b.tabelaId} />)}
            <button type="submit" name="modo" value="assunto" className="modo-cartao" aria-pressed={porAssunto}>
              <FotoOuIcone className="modo-foto" src={fotoTela("modo-assunto")} icone="House" alt="" />
              <span className="modo-texto">
                <b>Por assunto</b>
                <span>Escolha a parte da obra, como alvenaria, pintura ou instalações. Cada assunto vira uma etapa da planilha.</span>
                <em><CircleCheck /> Ideal para obras completas</em>
              </span>
              {porAssunto && <span className="modo-marca" aria-hidden="true"><CircleCheck /></span>}
            </button>
            <button type="submit" name="modo" value="livre" className="modo-cartao" aria-pressed={!porAssunto}>
              <FotoOuIcone className="modo-foto modo-foto-livre" src={fotoTela("modo-livre")} icone="ClipboardList" alt="" />
              <span className="modo-texto">
                <b>Orçamento livre</b>
                <span>Procure serviço ou material (tijolo, cimento, areia…) pelo nome ou código. Você organiza as etapas.</span>
                <em><Zap /> Ideal para orçamentos pontuais</em>
              </span>
              {!porAssunto && <span className="modo-marca" aria-hidden="true"><CircleCheck /></span>}
            </button>
          </FormAcao>
        </section>
        )}

        {comTrechos && (
          <p className="aviso aviso-info nao-imprimir"><Link href={base} className="botao-texto">Voltar aos serviços por trecho</Link> Os itens escolhidos aqui entram com a quantidade informada na ficha.</p>
        )}
        <section className="cartao servicos-quadro" id="servicos">
          <div className="passo-cabecalho">
            <span className="passo-icone"><Package /></span>
            <div style={{ flex: 1 }}>
              <h2 className="cartao-titulo">Selecione os serviços</h2>
              <p className="cartao-sub">{porAssunto ? "Escolha o assunto à esquerda, depois o tipo de serviço. Clique em Selecionar para ver a ficha e informar a quantidade." : "Procure pelo nome ou pelo código, ou escolha um assunto à esquerda para escolher o material pelo tipo e pelo tamanho."}</p>
            </div>
            <Link href={`${base}?obra=1`} className="botao botao-texto botao-pequeno"><Ruler /> Medidas da obra{qtdMedidas > 0 && <small className="num"> ({qtdMedidas})</small>}</Link>
            <Link href={`/orcamentos/${id}/equipe`} className="botao botao-texto botao-pequeno"><Users /> Equipe técnica</Link>
            <Link href={`${base}?escolher=1`} className="botao botao-texto botao-pequeno">Bases de preços</Link>
          </div>

          <div className="servicos-colunas">
            <nav className="assuntos-coluna" aria-label="Assuntos">
                {porAssunto && <form action={base} className="busca-campo">
                  <Search />
                  {assunto && <input type="hidden" name="assunto" value={assunto.id} />}
                  <input name="busca" type="search" defaultValue={q.busca} placeholder={assunto ? `Buscar em ${assunto.nome.toLowerCase()}` : "Buscar em todos os assuntos"} aria-label="Buscar" />
                </form>}
                {!porAssunto && <p className="assuntos-titulo">Materiais por assunto</p>}
                {tipoObraOrcada && <p className="cartao-sub">{categoriaObra(tipoObraOrcada.categoria)?.nome} · {tipoObraOrcada.nome}</p>}
                <ul>
                  {comServicos.map((s) => (
                    <li key={s.id}>
                      <Link href={link({ assunto: s.id, grupo: undefined, busca: undefined, calc: undefined, familia: undefined, tamanho: undefined, aba: undefined, ver: porAssunto ? q.ver : undefined })} className={s.id === assunto?.id ? "assunto-ativo" : ""} aria-current={s.id === assunto?.id ? "true" : undefined}>
                        <FotoOuIcone className="assunto-miniatura" src={fotoDoAssunto(s.id)} icone={s.icone} alt="" />
                        <span>{s.nome}{assuntosSugeridos.has(s.id) && <small> · Sugerido</small>}</span>
                        {porAssunto && <small className="num">{s.servicos.toLocaleString("pt-BR")}</small>}
                      </Link>
                    </li>
                  ))}
                </ul>
                {comServicos.length === 0 && <p className="cartao-sub">As bases escolhidas ainda não têm serviços ligados aos assuntos.</p>}
            </nav>

            <div className="servicos-area">
              {porAssunto && !assunto && !termo && (
                <div className="vazio-guia">
                  <LayoutGrid />
                  <b>Comece escolhendo um assunto</b>
                  <span>Os assuntos seguem a ordem da obra: do canteiro à limpeza final. Cada um mostra só os serviços daquela parte.</span>
                </div>
              )}

              {porAssunto && !assunto && termo && (
                <p className="cartao-sub">Resultado em todos os assuntos para “{termo}”. Escolha um assunto à esquerda para procurar só nele.</p>
              )}

              {!porAssunto && (
                <>
                  {!livreNoAssunto && <div className="chips" style={{ marginBottom: 12 }}>
                    <Link href={link({ ver: undefined, tipo: undefined })} className={`chip ${!q.ver ? "chip-ativo" : ""}`}>Tudo</Link>
                    <Link href={link({ ver: "servicos", tipo: undefined })} className={`chip ${q.ver === "servicos" ? "chip-ativo" : ""}`}>Serviços prontos</Link>
                    <Link href={link({ ver: "materiais" })} className={`chip ${q.ver === "materiais" ? "chip-ativo" : ""}`}>Materiais e insumos</Link>
                    <Link href={`/orcamentos/${id}?incluir=cotacao`} className="chip">Item por cotação</Link>
                  </div>}
                  <form className="form-linha" action={base}>
                    {q.ver && <input type="hidden" name="ver" value={q.ver} />}
                    <div className="busca-campo">
                      <Search />
                      <input name="busca" type="search" defaultValue={q.busca} autoFocus={!ficha} placeholder={q.ver === "materiais" ? "Nome ou código do material" : q.ver === "servicos" ? "Nome ou código do serviço" : "Serviço ou material, pelo nome ou código"} aria-label="Procurar" />
                    </div>
                    {q.ver === "materiais" && (
                      <select name="tipo" className="entrada-texto" defaultValue={q.tipo ?? ""} aria-label="Tipo" style={{ width: 170 }}>
                        <option value="">Todos os tipos</option>
                        {(Object.keys(ROTULO_TIPO_INSUMO) as TipoInsumo[]).map((t) => <option key={t} value={t}>{ROTULO_TIPO_INSUMO[t]}</option>)}
                      </select>
                    )}
                    <button className="botao botao-neutro">Procurar</button>
                  </form>
                  {!termo && !assunto && (
                    <div className="vazio-guia">
                      <SearchCode />
                      <b>Procure o que precisa</b>
                      <span>Serviços prontos já trazem material, mão de obra e equipamento. Materiais entram sozinhos, pelo preço da base. A busca olha todas as bases escolhidas.</span>
                      <div className="chips sugestoes">
                        {["Tijolo cerâmico", "Cimento", "Areia", "Concreto", "Alvenaria", "Pintura acrílica", "Piso cerâmico"].map((t) => (
                          <Link key={t} href={link({ busca: t })} className="chip">{t}</Link>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {assunto && (porAssunto || !termo) && (
                <>
                  <div className="assunto-cabecalho">
                    <FotoOuIcone className="assunto-foto" src={fotoDoAssunto(assunto.id)} icone={assunto.icone} alt={assunto.nome} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <h3>{assunto.nome}</h3>
                      <p className="cartao-sub">{assunto.resumo}</p>
                    </div>
                  </div>

                  {livreNoAssunto && (
                    <>
                      <div className="chips mat-abas" role="tablist">
                        <Link href={link({ aba: undefined, familia: undefined, tamanho: undefined })} className={`chip ${!abaServicos ? "chip-ativo" : ""}`} role="tab" aria-selected={!abaServicos}>Materiais</Link>
                        <Link href={link({ aba: "servicos", familia: undefined, tamanho: undefined })} className={`chip ${abaServicos ? "chip-ativo" : ""}`} role="tab" aria-selected={abaServicos}>Serviços prontos</Link>
                      </div>
                      {!abaServicos && (
                        <MateriaisDoAssunto orcamentoId={id} assunto={assunto} familias={familias} familia={q.familia} tamanho={q.tamanho} filtro={q.filtro ?? ""} todas={q.todas === "1"}
                          etapas={o.etapas} etapaPadrao={etapaExistente(o.etapas, etapaSugerida(assunto.id, assunto.nome))?.id ?? "nova"} noOrcamento={insumosNoOrcamento}
                          link={link} acaoGet={base} />
                      )}
                    </>
                  )}
                  {porAssunto && pacote && (
                    <details className="pacote-caixa" open={q.calc === "1" || q.medidas === "1"}>
                      <summary><Calculator /> Calcular pelas medidas <small>{pacote.resumo}</small></summary>
                      <PacoteAssunto ator={ator} orcamentoId={id} pacote={pacote} assuntoId={assunto.id} assuntoNome={etapaSugerida(assunto.id, assunto.nome) ?? assunto.nome} regra={o.arredondamento}
                        bases={escolhidas} etapas={o.etapas} valores={q as Record<string, string | undefined>} acaoGet={base} medidasObra={medidasObra} />
                    </details>
                  )}
                  {assunto.id === "administracao" && (
                    <p className="cartao-sub">Engenheiro, mestre, encarregado e demais funções da obra: monte a equipe pelo porte da obra na <Link href={`/orcamentos/${id}/equipe`} className="botao-texto">equipe técnica</Link>, com salário e encargos do SINAPI pelo prazo.</p>
                  )}
                  {porAssunto && assunto.id === "alvenaria" && (
                    <p className="cartao-sub">Muro de divisa? O <Link href={`/orcamentos/${id}/muro`} className="botao-texto">assistente de muro</Link> calcula fundação, pilaretes, alvenaria e revestimento juntos.</p>
                  )}

                  {(grupo || termo) && grupos.length > 1 && (
                    <div className="trilha">
                      <Link href={link({ grupo: undefined, busca: undefined })}>{assunto.nome}</Link>
                      <ChevronRight />
                      <span>{grupo ? grupo.nome : `Busca: “${termo}”`}</span>
                    </div>
                  )}

                  {!grupo && !termo && grupos.length > 1 && (
                    <>
                      <h4 className="lista-titulo">Tipos de serviço</h4>
                      <div className="tipos-grade">
                        {grupos.map((g) => (
                          <Link key={g.chave} href={link({ grupo: g.chave })} className="tipo-cartao">
                            <FotoOuIcone className="tipo-foto" src={fotoDoServico(g.nome, assunto.id)} icone={assunto.icone} alt="" />
                            <b>{g.nome}</b>
                            <small>{ROTULO_FONTE[g.fonte]}{g.caminho ? ` · ${resumir(g.caminho, 60)}` : ""}</small>
                            <span className="num">{g.servicos.toLocaleString("pt-BR")} {g.servicos === 1 ? "serviço" : "serviços"} <ChevronRight /></span>
                          </Link>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}

              {!porAssunto && !q.ver && termo && <h4 className="lista-titulo">Serviços prontos <small>composições com material, mão de obra e equipamento</small></h4>}
              {listarServicos && (servicos.length === 0
                ? <p className="cartao-sub" style={{ marginTop: 12 }}>Nenhum serviço encontrado{termo ? ` para “${termo}”` : ""}.</p>
                : (
                  <div className="cartoes-servico">
                    {servicos.map((k) => {
                      const ativo = q.servico === k.id && q.tabela === k.tabelaId;
                      return (
                        <article key={`${k.id}-${k.tabelaId}`} className={`servico-cartao ${ativo ? "servico-ativo" : ""}${!ativo && q.incluido === k.id && noOrcamento.has(k.id) ? " servico-recem" : ""}`}>
                          <FotoOuIcone className="servico-foto" src={fotoDoServico(k.descricao, k.assuntoId ?? assunto?.id)} icone={icone(k.assuntoId ?? assunto?.id)} alt="" />
                          <b className="servico-nome" title={k.descricao}>{nomeLegivel(k.descricao)}</b>
                          <span className="servico-origem num">{ROTULO_FONTE[k.fonte]} | {k.codigo}<em>{unidadeMedida(k.unidade)}</em></span>
                          <span className="servico-valor num">{k.custo && !k.motivo ? <>{moeda(k.custo)}<small> /{unidadeMedida(k.unidade)}</small></> : <span className="etiqueta et-vermelha">Sem preço</span>}</span>
                          {k.motivo && (() => {
                            const alt = alternativas[`${k.id}-${k.tabelaId}`];
                            return (
                              <span className="servico-motivo">
                                {k.motivo}.
                                {alt && <span className="servico-outra-base"><Link href={tabelaIds.includes(alt.tabelaId) ? linkFicha(alt) : `/precos/composicoes/${alt.id}?tabela=${alt.tabelaId}`} className="botao-texto"
                                  title={`${ROTULO_FONTE[alt.fonte]} ${alt.codigo} · ${mesAno(alt.mes)} · ${moeda(alt.custo)} /${unidadeMedida(alt.unidade)} · ${nomeLegivel(alt.descricao)}`}>Ver em outra base</Link>
                                  <small className="num"> {ROTULO_FONTE[alt.fonte]} {alt.codigo} · {moeda(alt.custo)}</small></span>}
                              </span>
                            );
                          })()}
                          {noOrcamento.has(k.id) && <span className="etiqueta et-verde etiqueta-mini servico-no-orcamento" role={q.incluido === k.id ? "status" : undefined}>{q.incluido === k.id ? "Incluído agora" : "No orçamento"}: item {noOrcamento.get(k.id)!.map((x) => x.numero).join(", ")}</span>}
                          {ativo ? <span className="botao botao-neutro botao-pequeno servico-selecionar" aria-current="true">Aberto acima</span>
                            : <Link href={linkFicha(k)} className="botao botao-neutro botao-pequeno servico-selecionar"><Plus /> Selecionar</Link>}
                        </article>
                      );
                    })}
                  </div>
                ))}
              {listarServicos && servicos.length === (porAssunto || q.ver ? 48 : 24) && <p className="cartao-sub">Mostrando os 48 primeiros. Refine a busca para ver outros.</p>}

              {!porAssunto && !q.ver && termo && <h4 className="lista-titulo">Materiais e insumos <small>entram sozinhos, pelo preço da base</small></h4>}
              {verMateriais && termo && (materiais.length === 0 ? <p className="cartao-sub" style={{ marginTop: 12 }}>Nenhum material encontrado.</p> : (
                <div className="lista-resultados">
                  {materiais.map((i) => (
                    <div key={`${i.id}-${i.tabelaId}`} className="resultado">
                      <div className="resultado-texto">
                        <span className="forte">{nomeLegivel(i.descricao)}</span>
                        <span className="fraco num">{ROTULO_FONTE[i.fonte]} {i.codigo} · {mesAno(i.mes)} · {unidadeMedida(i.unidade)} · {ROTULO_TIPO_INSUMO[i.tipo]}</span>
                      </div>
                      <b className="num resultado-preco">{i.preco && Number(i.preco) > 0 ? moeda(i.preco) : <span className="etiqueta et-vermelha" title={motivoSemPreco({ tipo: "insumo", valor: i.preco }) ?? undefined}>Sem preço</span>}{!(i.preco && Number(i.preco) > 0) && <small className="servico-motivo">{motivoSemPreco({ tipo: "insumo", valor: i.preco })}.</small>}</b>
                      <FormAcao acao={acaoIncluirDoAssistente.bind(null, id)} className="form-linha" mostrarOk={false}>
                        <input type="hidden" name="tipo" value="insumo" />
                        <input type="hidden" name="refId" value={i.id} />
                        <input type="hidden" name="tabelaId" value={i.tabelaId} />
                        <input type="hidden" name="novaEtapa" value="Materiais" />
                        <select name="etapaId" className="entrada-texto" defaultValue={o.etapas.at(-1)?.id ?? "nova"} aria-label="Etapa" style={{ height: 36, fontSize: 13, maxWidth: 180 }}>
                          {o.etapas.map((e) => <option key={e.id} value={e.id}>{e.ordem}. {e.nome}</option>)}
                          <option value="nova">Nova etapa: Materiais</option>
                        </select>
                        <input name="quantidade" className="entrada-texto num" inputMode="decimal" placeholder={`Qtd. (${unidadeMedida(i.unidade)})`} aria-label="Quantidade" required style={{ width: 110, height: 36 }} />
                        <BotaoEnviar className="botao botao-primario botao-pequeno" enviando="…" ariaLabel={`Incluir ${i.codigo}`}><Plus /></BotaoEnviar>
                      </FormAcao>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>
        {temItens && <NavPassos proximo={`/orcamentos/${id}`} rotuloProximo="Revisar o orçamento" />}
      </div>
      <ResumoOrcamento o={o} acoes={acoes} />
    </div>
  );
}
