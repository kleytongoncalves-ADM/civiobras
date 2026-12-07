import type { Metadata } from "next";
import Link from "@/componentes/Ligacao";
import { ArrowRight, CircleCheck, ClipboardList, Info, PencilRuler, Zap } from "lucide-react";
import { FotoOuIcone } from "@/componentes/IconeAssunto";
import { fotoTela } from "@/lib/fotos-obra";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { mesAno } from "@/lib/formato";
import { comoAtor, exigirUsuario } from "@/lib/sessao";
import { ROTULO_TIPO_BDI, TIPOS_OBRA_BDI } from "@/servicos/calculo";
import { listarObras } from "@/servicos/obras";
import { imoveisParaEscolher, ROTULO_TIPO_IMOVEL } from "@/servicos/imoveis";
import { pode } from "@/servicos/permissoes";
import { listarTabelas, ROTULO_FONTE, ROTULO_REGIME, type Fonte } from "@/servicos/precos";
import { CATEGORIAS_OBRA, TIPOS_OBRA } from "@/servicos/planta/tipos-obra";
import { ClassificarOrcamento } from "./ClassificarOrcamento";
import { acaoCriarOrcamento } from "../acoes";

export const metadata: Metadata = { title: "Novo orçamento" };

const abertasDe = <T extends { situacao: string }>(obras: T[]) =>
  obras.filter((o) => !["concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"].includes(o.situacao));

// Só as bases oficiais são oferecidas para orçar.
const ORDEM_FONTES: Fonte[] = ["sinapi", "sicro", "sco"];

/** Novo orçamento: obra, nome, base de preços principal e regras do BDI. */
export default async function NovoOrcamento({ searchParams }: { searchParams: Promise<{ obra?: string; imovel?: string }> }) {
  const { obra, imovel } = await searchParams;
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
  const sugerida = tabelas.filter((t) => t.fonte === "sinapi").sort((a, b) => b.mes.localeCompare(a.mes))[0] ?? tabelas[0];

  return (
    <>
      <div className="cabecalho orc-faixa">
        <span className="orc-faixa-foto" aria-hidden="true" />
        <div>
          <div className="sobretitulo">
            {noImovel ? <><Link href="/imoveis">Imóveis</Link><span>/</span><Link href={`/imoveis/${noImovel.id}`}>{noImovel.nome}</Link></> : <Link href="/orcamentos">Orçamentos</Link>}
            <span>/</span><span>Novo</span>
          </div>
          <h1 className="titulo">{noImovel ? "Novo orçamento no imóvel" : daObra ? "Novo orçamento da obra" : "Novo orçamento"}</h1>
          <p className="subtitulo">{noImovel ? `Estime um serviço em ${noImovel.nome} antes de existir uma obra. Depois você pode vincular a uma obra.` : "Crie o orçamento de forma simples, com a origem de cada preço guardada."}</p>
        </div>
      </div>
      <Link href={obra ? `/estudos?obra=${obra}` : "/estudos"} className="cartao entrada-planta" style={{ maxWidth: 1000 }}>
        <span className="passo-icone"><PencilRuler /></span>
        <span><b>Montar planta e estimar custo</b><small>Desenhe paredes, pisos, calçadas ou redes no terreno e veja o custo enquanto monta. Não precisa de obra cadastrada.</small></span>
        <ArrowRight aria-hidden="true" />
      </Link>
      {tabelas.length === 0 ? (
        <div className="cartao vazio"><b>Nenhuma base de preços liberada</b><Link href="/precos" className="botao botao-texto">Ver base de preços</Link></div>
      ) : (
        <FormAcao acao={acaoCriarOrcamento} className="cartao" style={{ maxWidth: 1000, marginTop: 16 }}>
          <div className="passo-cabecalho">
            <span className="passo-icone"><ClipboardList /></span>
            <div><h2 className="cartao-titulo">Identificação do orçamento</h2><p className="cartao-sub">Escolha a obra ou comece com um orçamento livre. Você pode vincular uma obra depois em BDI e dados.</p></div>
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
            <div className="campo c6">
              <label htmlFor="obraId">Obra</label>
              <select id="obraId" name="obraId" className="entrada-texto" defaultValue={abertas.some((o) => o.id === obra) ? obra : "livre"} required>
                <option value="livre">Orçamento livre, sem obra nem imóvel</option>
                {abertas.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}{o.imovelNome ? ` · ${o.imovelNome}` : ""}</option>)}
              </select>
              <small className="ajuda">Com obra, o orçamento aparece também no imóvel da obra.</small>
            </div>
            )}
            <div className="campo c6">
              <label htmlFor="nome">Nome do orçamento</label>
              <input id="nome" name="nome" className="entrada-texto" required defaultValue="Orçamento básico" />
              <small className="ajuda">Exemplo: Orçamento básico, Projeto executivo, Reforma da cobertura.</small>
            </div>
            <ClassificarOrcamento categorias={CATEGORIAS_OBRA.map(({ id, nome }) => ({ id, nome }))}
              tipos={TIPOS_OBRA.map(({ id, nome, categoria }) => ({ id, nome, categoria }))} />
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
          <h3 className="cartao-titulo" style={{ marginTop: 20 }}>Escolha como quer montar</h3>
          <div className="montar-modos">
            <label className="modo-cartao">
              <input type="radio" name="modo" value="assunto" defaultChecked required />
              <FotoOuIcone className="modo-foto" src={fotoTela("modo-assunto")} icone="House" alt="" />
              <span className="modo-texto">
                <b>Orçamento por assunto</b>
                <span>Escolha a parte da obra, como alvenaria, pintura ou instalações. Cada assunto vira uma etapa da planilha.</span>
                <em><CircleCheck /> Ideal para obras completas</em>
              </span>
            </label>
            <label className="modo-cartao">
              <input type="radio" name="modo" value="livre" />
              <FotoOuIcone className="modo-foto modo-foto-livre" src={fotoTela("modo-livre")} icone="ClipboardList" alt="" />
              <span className="modo-texto">
                <b>Orçamento livre</b>
                <span>Procure serviço ou material (tijolo, cimento, areia…) pelo nome ou código. Você organiza as etapas.</span>
                <em><Zap /> Ideal para orçamentos pontuais</em>
              </span>
            </label>
          </div>
          <p className="aviso-fonte"><Info /> Cada item guarda a origem do preço (por exemplo, SINAPI 103328 de 10/2026). Dá para trocar a forma de montar depois.</p>
          <div className="nav-passos">
            <Link href={noImovel ? `/imoveis/${noImovel.id}` : "/orcamentos"} className="botao botao-neutro">Cancelar</Link>
            <BotaoEnviar enviando="Criando…">Criar e escolher os serviços <ArrowRight /></BotaoEnviar>
          </div>
        </FormAcao>
      )}
    </>
  );
}
