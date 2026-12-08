import type { Metadata } from "next";
import { Lock, RefreshCw } from "lucide-react";
import { BotaoEnviar, FormAcao } from "@/componentes/FormAcao";
import { mesAno, moeda, percentual } from "@/lib/formato";
import { compararRegimes, predefinidos, responsavelTecnicoDaObra } from "@/servicos/orcamentos";
import { listarTabelas, ROTULO_FONTE, ROTULO_REGIME } from "@/servicos/precos";
import { listarObras } from "@/servicos/obras";
import Link from "@/componentes/Ligacao";
import { acaoDadosGerais, acaoEquipeMensal, acaoImovelDoOrcamento, acaoTrocarBase, acaoVincularOrcamento } from "../../acoes";
import { FUNCOES_MENSAIS, mesesDoPrazo, type ChaveFuncao } from "@/servicos/equipe-tecnica";
import { encargosDeMensalista, equipeNoOrcamento, precosDaEquipe } from "@/servicos/equipe-tecnica-orcamento";
import { imoveisParaEscolher, ROTULO_TIPO_IMOVEL } from "@/servicos/imoveis";
import { pode } from "@/servicos/permissoes";
import { importacaoDoOrcamento } from "@/servicos/importacao-orcamento";
import { carregarOrcamento } from "../carregar";
import { EquipeMensal, type FuncaoMensal } from "./EquipeMensal";
import { FormDados } from "./FormDados";
import { NavPassos } from "../ResumoOrcamento";

export const metadata: Metadata = { title: "BDI e dados do orçamento" };

export default async function Dados({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { ator, orcamento: o, editavel } = await carregarOrcamento(id);
  const [regimes, tabelas] = await Promise.all([compararRegimes(ator, id), editavel ? listarTabelas(ator, { somenteLiberadas: true }) : Promise.resolve([])]);
  const rt = editavel && o.obraId && !o.responsavelTecnico ? await responsavelTecnicoDaObra(ator, o.obraId).catch(() => null) : null;
  const obras = editavel && !o.obraId ? (await listarObras(ator)).filter((obra) => !["concluida", "recebida_provisoriamente", "recebida_definitivamente", "cancelada"].includes(obra.situacao)) : [];
  const outras = tabelas.filter((t) => t.fonte === o.fonte && t.id !== o.tabelaId);
  const mudaImovel = !o.obraId && pode(ator, "orcamento.editar") && pode(ator, "imovel.ver") && o.situacao !== "cancelado";
  const imoveis = mudaImovel ? await imoveisParaEscolher(ator) : [];
  // Equipe técnica mensal: os mesmos itens da tela Equipe técnica, com o preço do SINAPI de cada função.
  const [equipe, precosEquipe] = await Promise.all([equipeNoOrcamento(ator, o), precosDaEquipe(ator, id, o.arredondamento)]);
  const funcoesMensais = Object.fromEntries(FUNCOES_MENSAIS.map((f) => {
    const i = equipe[f.chave];
    return [f.chave, {
      sinapi: precosEquipe.precos[f.chave]?.custo ?? null,
      item: i ? { numero: i.numero, etapa: i.etapa, pessoas: i.pessoas, meses: i.meses, salario: i.salarioInformado ? i.salario : null,
        alimentacao: i.alimentacao, transporte: i.transporte, epi: i.epi, justificativa: i.justificativa } : null,
    }];
  })) as Partial<Record<ChaveFuncao, FuncaoMensal>>;
  const temEquipeMensal = FUNCOES_MENSAIS.some((f) => equipe[f.chave]);
  const encargosBase = predefinidos(o.tipoObraBdi, o).encargos;
  const importacao = o.bdiImportado ? await importacaoDoOrcamento(ator, id) : null;

  return (
    <div className="grade">
      {editavel && !o.obraId && <section className="cartao">
        <h2 className="cartao-titulo">Vincular a uma obra</h2>
        <p className="cartao-sub">Vincule este orçamento para aprovar, iniciar cotação de fornecedores e seguir para a contratação.</p>
        {obras.length ? <FormAcao acao={acaoVincularOrcamento.bind(null, id)} className="form-linha" style={{ marginTop: 12 }} confirmar="Vincular este orçamento à obra selecionada?">
          <select name="obraId" className="entrada-texto" aria-label="Obra para vincular" defaultValue="" required>
            <option value="" disabled>Selecione uma obra</option>
            {obras.map((obra) => <option key={obra.id} value={obra.id}>{obra.codigo} · {obra.nome}{obra.imovelNome ? ` · ${obra.imovelNome}` : ""}</option>)}
          </select>
          {o.imovelDireto && <>
            <label className="caixa-marcar"><input type="checkbox" name="confirmarImovel" value="1" /> Se a obra estiver em outro imóvel, o orçamento passa a aparecer no imóvel da obra</label>
            <label className="caixa-marcar"><input type="checkbox" name="levarObra" value="1" /> Se a obra não tiver imóvel, vincular a obra a {o.imovelNome}</label>
          </>}
          <BotaoEnviar enviando="Vinculando…">Vincular orçamento</BotaoEnviar>
        </FormAcao> : <Link href="/obras" className="botao botao-neutro">Ver obras</Link>}
        {o.imovelDireto && <p className="cartao-sub" style={{ marginTop: 8 }}>Com obra, o orçamento segue o imóvel da obra. Hoje ele está em {o.imovelNome}.</p>}
      </section>}
      {mudaImovel && <section className="cartao">
        <h2 className="cartao-titulo">Imóvel</h2>
        <p className="cartao-sub">{o.imovelDireto ? <>Este orçamento aparece em <Link href={`/imoveis/${o.imovelDireto}`}>{o.imovelNome}</Link>.</> : "Orçamento livre, sem imóvel. Vincule a uma sede, unidade, inspetoria ou posto para ele aparecer na ficha do imóvel."}</p>
        {imoveis.length ? <FormAcao acao={acaoImovelDoOrcamento.bind(null, id)} className="form-linha" style={{ marginTop: 12 }}>
          <select name="imovelId" className="entrada-texto" aria-label="Imóvel do orçamento" defaultValue={o.imovelDireto ?? ""}>
            <option value="">Sem imóvel</option>
            {imoveis.filter((i) => i.situacao === "ativo" || i.id === o.imovelDireto).map((i) => <option key={i.id} value={i.id}>{i.nome} · {ROTULO_TIPO_IMOVEL[i.tipo]} · {i.municipio}</option>)}
          </select>
          <BotaoEnviar enviando="Salvando…">Salvar imóvel</BotaoEnviar>
        </FormAcao> : <Link href="/imoveis" className="botao botao-neutro" style={{ marginTop: 12 }}>Ver imóveis</Link>}
      </section>}
      {o.bdiImportado && (
        <section className="cartao">
          <h2 className="cartao-titulo"><Lock aria-hidden="true" /> BDI travado: {percentual(o.bdiImportado.obra)}{o.bdiImportado.fornecimento && o.bdiImportado.fornecimento !== o.bdiImportado.obra ? ` · fornecimento ${percentual(o.bdiImportado.fornecimento)}` : ""}</h2>
          <p className="cartao-sub">Origem: {o.bdiImportado.origem}. É este BDI que vale nos totais; as parcelas abaixo ficam só como referência do Acórdão TCU 2.622/2013.</p>
          {importacao && <p className="cartao-sub" style={{ marginTop: 6 }}><Link href={`/orcamentos/importar/${importacao.id}`}>Ver a conferência da planilha importada</Link></p>}
        </section>
      )}
      <FormDados
        acao={acaoDadosGerais.bind(null, id)}
        editavel={editavel}
        base={{
          desonerado: o.regime === "desonerado", ano: Number(o.mes.slice(0, 4)),
          encargos: predefinidos(o.tipoObraBdi, o).encargos,
          rotulo: `${ROTULO_FONTE[o.fonte]} ${o.uf} ${mesAno(o.mes)}`,
        }}
        iniciais={{
          nome: o.nome, arredondamento: o.arredondamento, tipoObraBdi: o.tipoObraBdi, bdiObra: o.bdiObra, bdiFornecimento: o.bdiFornecimento,
          responsavelTecnico: o.responsavelTecnico ?? rt?.nome ?? "", registroProfissional: o.registroProfissional ?? rt?.registro ?? "", art: o.art ?? rt?.art ?? "",
        }}
      />

      {(editavel || temEquipeMensal) && (precosEquipe.tabelaId
        ? <EquipeMensal
            id={id} acao={acaoEquipeMensal.bind(null, id)} editavel={editavel} regra={o.arredondamento}
            encargosPct={encargosDeMensalista(o)} origemEncargos={encargosBase?.origem ?? `${ROTULO_FONTE[o.fonte]} ${o.uf} ${mesAno(o.mes)}`}
            bdiObraPct={o.bdiObraPct} mesesPadrao={mesesDoPrazo(o.periodos, o.unidadePeriodo)} funcoes={funcoesMensais} />
        : <section className="cartao" id="equipe-mensal">
            <h3 className="cartao-titulo">Equipe técnica mensal</h3>
            <p className="cartao-sub">As funções da equipe técnica têm preço no SINAPI. Inclua a base em <Link href={`/orcamentos/${id}/montar?escolher=1`} className="botao-texto">Bases de preços</Link>.</p>
          </section>)}

      <section className="cartao">
        <h3 className="cartao-titulo">Data-base e regime</h3>
        <p className="cartao-sub" style={{ marginBottom: 14 }}>{ROTULO_FONTE[o.fonte]} {o.uf} {mesAno(o.mes)} · {ROTULO_REGIME[o.regime]}</p>
        {regimes ? (
          <div className="comparacao">
            <div><span>{ROTULO_REGIME[regimes.atual.regime]} (atual)</span><b className="num">{moeda(regimes.atual.total)}</b><small>BDI {percentual(regimes.atual.bdi)}</small></div>
            <div><span>{ROTULO_REGIME[regimes.outro.regime]}</span><b className="num">{moeda(regimes.outro.total)}</b><small>BDI {percentual(regimes.outro.bdi)}{regimes.outro.semPreco ? ` · ${regimes.outro.semPreco} sem preço` : ""}</small></div>
            <div><span>Diferença</span><b className={`num ${Number(regimes.diferenca) < 0 ? "verde" : "vermelho"}`}>{moeda(regimes.diferenca)}</b><small>{Number(regimes.diferenca) < 0 ? `O ${ROTULO_REGIME[regimes.outro.regime].toLowerCase()} sai mais barato.` : `O ${ROTULO_REGIME[regimes.atual.regime].toLowerCase()} sai mais barato.`}</small></div>
          </div>
        ) : <p className="cartao-sub">Sem tabela do outro regime para esta data-base.</p>}
        {editavel && outras.length > 0 && (
          <FormAcao acao={acaoTrocarBase.bind(null, id)} className="form-linha" style={{ marginTop: 16 }} confirmar="Os preços dos itens serão recalculados com a nova base. Continuar?">
            <select name="tabelaId" className="entrada-texto" aria-label="Nova base de preços" style={{ maxWidth: 360 }} defaultValue={regimes?.outro.tabelaId}>
              {outras.map((t) => <option key={t.id} value={t.id}>{ROTULO_FONTE[t.fonte]} {t.uf} {mesAno(t.mes)} · {ROTULO_REGIME[t.regime]}</option>)}
            </select>
            <BotaoEnviar className="botao botao-neutro" enviando="Atualizando…"><RefreshCw /> Trocar base</BotaoEnviar>
          </FormAcao>
        )}
      </section>
      {o.situacao === "rascunho" && <NavPassos proximo={`/orcamentos/${id}/montar`} rotuloProximo="Escolher os serviços" />}
    </div>
  );
}
