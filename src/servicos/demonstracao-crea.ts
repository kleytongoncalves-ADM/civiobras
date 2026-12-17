/**
 * Obra de demonstração: UNIDADE CREA-RJ RIO DAS OSTRAS (OB-2026-006).
 *
 * Leva a obra do orçamento até a execução com dados FICTÍCIOS, sempre pelos mesmos serviços que a tela usa,
 * para que tudo o que aparece na demonstração respeite as regras do sistema. Pode rodar de novo: cada passo
 * confere se já foi feito. O orçamento é o da planilha de referência; contrato, empresa, datas, medições,
 * notas e pagamentos são inventados e levam a marca "simulado".
 */
import { ordemDeServicoSimulada } from "../dados/ordem-servico-simulada";
import { abrirNc } from "./qualidade";
import { registrarOcorrencia } from "./seguranca";
import { alocarPessoa, listarPessoas, registrarHabilitacao, salvarPessoa } from "./equipes";
import { enviarDocumento } from "./documentos";
import { criarRequisicao, adicionarItemRequisicao, listarMateriais, salvarMaterial } from "./suprimentos";
import { comContexto, ErroDeRegra } from "../lib/db";
import { abrirDiario, adicionarLinha, assinarDiario, salvarDiario, vistarDiario, type Clima, type Condicao } from "./campo";
import { alteracoesDoContrato, criarAditivo, salvarAditivo } from "./aditivos";
import { autorizarContratacao, contratacaoDoOrcamento, iniciarContratacao, julgarProposta, lancarProposta, salvarContratacao } from "./contratacoes";
import { adicionarGarantia, assinarContrato, criarContrato, listarContratos, listarEmpresas, obterContrato, salvarEmpresa } from "./contratos";
import { adicionarPendenciaDaReuniao, registrarReuniao, resolverPendenciaDaReuniao, reunioesDoContrato } from "./formalizacao";
import {
  adicionarConvite, criarSolicitacao, encerrarAntes, enviarSolicitacao, lancarProposta as lancarPropostaDeMateriais, listarSolicitacoes, materiaisDoOrcamento, obterSolicitacao,
} from "./cotacoes";
import { criarCronograma, gravarLinhaBase, obterCronograma, registrarAvanco } from "./cronogramas";
import {
  adicionarRetencao, aprovarMedicao, atestarMedicao, criarMedicao, hoje, listarMedicoes, obterMedicao, registrarNotaFiscal, registrarPagamento, salvarBoletim,
} from "./medicoes";
import { arquivarObra, editarObra, listarObras, listarVinculos, mudarSituacao, obterObra, vincular, type Ator, type DadosObra } from "./obras";
import { aprovarOrcamento, obterOrcamento, salvarCronograma, salvarDadosGerais } from "./orcamentos";
import { salvarDependenciasDasEtapas } from "./prazo-estimado";
import { emitirPosicao, listarPosicoes } from "./posicoes";
import type { Perfil } from "./rotulos";

export const CODIGO_OBRA_CREA = "OB-2026-006";
/** Obras criadas para teste antes da demonstração do CREA; só estas são arquivadas pelo preparo. */
const OBRAS_DE_TESTE_ANTIGAS = ["21220-560", "OB-2026-001", "OB-2026-002", "OB-2026-003", "OB-2026-004", "OB-2026-005"];
const SIMULADO = "dado simulado para demonstração";
const CONTRATO = "045/2026";
const ASSINATURA = "2026-09-25";
const ORDEM_SERVICO = "2026-10-01";
const PRAZO_DIAS = 360;

const br = (v: number, casas = 2) => v.toFixed(casas).replace(".", ",");
/** Completa 9 dígitos com os dois verificadores do CPF (número fictício, só para a demonstração). */
const cpfFicticio = (base: string) => {
  const dv = (s: string) => { let t = 0; for (let i = 0; i < s.length; i++) t += Number(s[i]) * (s.length + 1 - i); const r = (t * 10) % 11; return r === 10 ? 0 : r; };
  const com1 = base + dv(base);
  return com1 + dv(com1);
};

export type PassoDemonstracao = { passo: string; feito: boolean };

/** Diz se o órgão tem a obra de demonstração e em que situação ela está (para a área da plataforma). */
export async function situacaoDemonstracaoCrea(orgaoId: string): Promise<{ situacao: string; pronta: boolean } | null> {
  return comContexto({ usuarioId: null, orgaoId }, async (c) => {
    const o = (await c.query(
      `select o.situacao, exists (select 1 from diario d where d.obra_id = o.id) as pronta
         from obra o where o.codigo = $1`, [CODIGO_OBRA_CREA])).rows[0];
    return o ? { situacao: o.situacao as string, pronta: o.pronta as boolean } : null;
  });
}

/** Prepara a obra do CREA no órgão informado. Devolve o que foi feito agora e o que já estava pronto. */
export async function prepararDemonstracaoCrea(orgaoId: string, opcoes: { objeto?: string; municipio?: string } = {}): Promise<PassoDemonstracao[]> {
  const municipio = opcoes.municipio ?? "Rio das Ostras";
  const objeto = `${opcoes.objeto ?? "Reforma e adequação da Unidade CREA-RJ Rio das Ostras"} (${SIMULADO})`;
  const passos: PassoDemonstracao[] = [];
  const marcar = (passo: string, feito: boolean) => { passos.push({ passo, feito }); };

  const ator = {} as Record<Perfil, Ator>;
  const { obraId, orcamentoId, empresaId } = await comContexto({ usuarioId: null, orgaoId }, async (c) => {
    const o = (await c.query("select id from obra where codigo = $1", [CODIGO_OBRA_CREA])).rows[0];
    if (!o) throw new ErroDeRegra(`A obra ${CODIGO_OBRA_CREA} não existe neste órgão.`);
    const r = (await c.query(
      "select id from orcamento where obra_id = $1 and situacao in ('rascunho', 'aprovado') order by situacao = 'aprovado' desc, criado_em limit 1", [o.id])).rows[0];
    if (!r) throw new ErroDeRegra("A obra de demonstração não tem orçamento.");
    for (const u of (await c.query("select id, perfil, administrador from usuario where ativo order by criado_em")).rows) {
      ator[u.perfil as Perfil] ??= { id: u.id, orgaoId, perfil: u.perfil, administrador: u.administrador };
    }
    const e = (await c.query("select id from empresa where tipo = 'contratada' and ativa order by criado_em limit 1")).rows[0];
    if (!e) throw new ErroDeRegra("Cadastre uma empresa contratada antes de preparar a demonstração.");
    return { obraId: o.id as string, orcamentoId: r.id as string, empresaId: e.id as string };
  });
  for (const p of ["direcao", "engenheiro", "gestor_contrato", "fiscal", "financeiro"] as Perfil[]) {
    if (!ator[p]) throw new ErroDeRegra(`Falta um usuário ativo com o perfil ${p} para preparar a demonstração.`);
  }
  const { direcao, engenheiro, gestor_contrato: gestor, fiscal, financeiro } = ator;

  // 0. As obras de teste antigas saem das listas (ficam no arquivo até serem excluídas).
  const antigas = (await listarObras(direcao)).filter((o) => OBRAS_DE_TESTE_ANTIGAS.includes(o.codigo));
  for (const o of antigas) await arquivarObra(direcao, o.id);
  marcar("Obras de teste antigas arquivadas", antigas.length > 0);

  // 1. Ficha da obra e equipe.
  const obra = await obterObra(direcao, obraId);
  if (!obra.ordemServicoNumero) {
    const d: DadosObra = {
      codigo: obra.codigo, nome: obra.nome, tipo: obra.tipo, formaExecucao: obra.formaExecucao, municipio, uf: "RJ",
      endereco: `Endereço fictício, Centro (${SIMULADO})`, areaM2: 1250, latitude: -22.5269, longitude: -41.945,
      fonteRecurso: `Recursos próprios (${SIMULADO})`, processoAdministrativo: "PA 2026/000158 (simulado)", licitacao: "Concorrência 03/2026 (simulada)",
      dataInicioPrevista: ORDEM_SERVICO, dataFimPrevista: "2027-09-25",
      artNumero: "ART 2020260000158 (simulada)", ordemServicoNumero: "OS 014/2026 (simulada)", ordemServicoData: ORDEM_SERVICO,
    };
    await editarObra(direcao, obraId, d);
  }
  marcar("Ficha da obra com processo, ART e ordem de serviço", !obra.ordemServicoNumero);
  const vinculados = new Set((await listarVinculos(direcao, obraId)).filter((v) => !v.fim).map((v) => `${v.usuarioId}:${v.papel}`));
  let vinculou = false;
  for (const [u, papel] of [[fiscal, "fiscal"], [gestor, "gestor_contrato"], [engenheiro, "responsavel_tecnico"], [financeiro, "financeiro"],
    [ator.campo, "campo"], [ator.administrativo, "administrativo"], [ator.contratada, "contratada"]] as const) {
    if (!u || vinculados.has(`${u.id}:${papel}`)) continue;
    await vincular(direcao, obraId, u.id, papel);
    vinculou = true;
  }
  marcar("Equipe vinculada à obra", vinculou);

  // 2. Orçamento: responsável técnico, cronograma físico-financeiro em 12 meses e aprovação.
  let orc = await obterOrcamento(engenheiro, orcamentoId);
  if (orc.situacao === "rascunho") {
    await salvarDadosGerais(engenheiro, orcamentoId, {
      ...orc, responsavelTecnico: "Carla Nogueira (simulado)", registroProfissional: "CREA-RJ 000000-0", art: "ART 2020260000157 (simulada)",
    });
    if (orc.periodos !== 12) {
      // A planilha de referência distribui a obra em 6 meses. O contrato simulado tem 12: cada mês vira dois, com metade do percentual.
      const percentuais: Record<string, Record<number, string>> = {};
      for (const e of orc.etapas) {
        const linha: Record<number, string> = {};
        let soma = 0;
        const origem = Object.entries(e.percentuais ?? {}).map(([p, v]) => [Number(p), Number(v)] as const).filter(([, v]) => v > 0).sort((x, y) => x[0] - y[0]);
        origem.forEach(([p, v], i) => {
          const metade = Math.round((v / 2) * 100) / 100;
          const ultimo = i === origem.length - 1;
          linha[p * 2 - 1] = br(metade);
          linha[p * 2] = br(ultimo ? Math.round((100 - soma - metade) * 100) / 100 : metade);
          soma += metade * 2;
        });
        if (origem.length) percentuais[e.id] = linha;
      }
      await salvarCronograma(engenheiro, orcamentoId, { periodos: 12, unidadePeriodo: "mes", inicio: ORDEM_SERVICO, percentuais });
    }
    // Sequência entre etapas, coerente com os períodos do cronograma (premissa da demonstração).
    const etapaPorNome = (trecho: string) => orc.etapas.find((e) => e.nome.toUpperCase().includes(trecho));
    const sequencia: [string, string, string][] = [
      ["ALVENARIA", "ESTRUTURA", "II+10"], ["REVESTIMENTO DE PAREDE", "ALVENARIA", "II+60"], ["ESQUADRIAS", "ALVENARIA", "II+40"],
      ["PINTURA", "REVESTIMENTO DE PAREDE", "II+20"], ["FORRO", "INSTALAÇÕES ELÉTRICAS", "II+30"], ["MOBILIÁRIO", "REVESTIMENTO DE PISO", ""], ["LIMPEZA FINAL", "PINTURA", ""],
    ];
    const dependencias: Record<string, string> = {};
    for (const [etapa, antes, tipo] of sequencia) {
      const e = etapaPorNome(etapa), p = etapaPorNome(antes);
      if (e && p) dependencias[e.id] = `${p.ordem}${tipo}`;
    }
    if (Object.keys(dependencias).length) await salvarDependenciasDasEtapas(engenheiro, orcamentoId, dependencias);
    await aprovarOrcamento(direcao, orcamentoId);
    orc = await obterOrcamento(engenheiro, orcamentoId);
    marcar("Orçamento aprovado, com cronograma físico-financeiro em 12 meses", true);
  } else marcar("Orçamento aprovado, com cronograma físico-financeiro em 12 meses", false);

  // 3. Contrato de 12 meses com a contratada fictícia, assinado, com garantia.
  let contratoId = (await listarContratos(gestor, { obraId })).find((k) => k.situacao === "vigente" || k.situacao === "rascunho")?.id;
  const novoContrato = !contratoId;
  if (!contratoId) {
    // Seleção simulada: três propostas, uma desclassificada, e a primeira classificada autorizada.
    if (!(await contratacaoDoOrcamento(gestor, orcamentoId))) {
      const empresas = await listarEmpresas(direcao);
      const concorrente = async (razaoSocial: string, cnpj: string) =>
        empresas.find((e) => e.cnpj === cnpj)?.id ?? salvarEmpresa(direcao, { razaoSocial, cnpj, tipo: "contratada" });
      const segunda = await concorrente("Construtora Modelo Ltda (simulada)", "00000158000161");
      const terceira = await concorrente("Engenharia Padrão S.A. (simulada)", "00000159000106");
      const selecao = await iniciarContratacao(gestor, orcamentoId, "selecao");
      await salvarContratacao(gestor, selecao, { objeto, criterio: "menor_preco" });
      await lancarProposta(gestor, selecao, { empresaId, desconto: "3", prazoDias: PRAZO_DIAS, recebidaEm: "2026-09-08", validade: "2026-11-07" });
      await lancarProposta(gestor, selecao, { empresaId: segunda, desconto: "1,2", prazoDias: PRAZO_DIAS, recebidaEm: "2026-09-09", validade: "2026-11-08" });
      const fora = await lancarProposta(gestor, selecao, { empresaId: terceira, desconto: "4,1", prazoDias: 330, recebidaEm: "2026-09-09", validade: "2026-11-08" });
      await julgarProposta(gestor, selecao, fora, "desclassificada", "Não comprovou a capacidade técnica exigida (simulado).");
      await autorizarContratacao(direcao, selecao);
      marcar("Seleção da contratada com três propostas, autorizada", true);
    }
    contratoId = await criarContrato(gestor, {
      orcamentoId, empresaId, numero: CONTRATO, processo: "PA 2026/000158 (simulado)",
      objeto,
      regime: "preco_unitario", natureza: "reforma", desconto: "3", dataAssinatura: ASSINATURA, dataOrdemServico: ORDEM_SERVICO,
      prazoExecucaoDias: PRAZO_DIAS, vigenciaFim: "2027-12-31", dataBase: "2026-04-01", indiceReajuste: "INCC-DI", gestorId: gestor.id, fiscalId: fiscal.id,
    });
  }
  let k = await obterContrato(gestor, contratoId);
  if (k.situacao === "rascunho") {
    await assinarContrato(gestor, contratoId);
    const garantia = Number(k.valorInicial) * 0.05;
    await adicionarGarantia(gestor, contratoId, {
      modalidade: "seguro_garantia", valor: br(garantia), instituicao: "Seguradora Exemplo S.A. (simulada)", documento: "Apólice 0158/2026 (simulada)",
      inicio: ASSINATURA, vencimento: "2028-03-31",
    });
    k = await obterContrato(gestor, contratoId);
  }
  marcar(`Contrato ${CONTRATO} de ${PRAZO_DIAS} dias assinado, com garantia`, novoContrato);
  if (novoContrato && !(await reunioesDoContrato(gestor, contratoId)).length) {
    const reuniao = await registrarReuniao(gestor, contratoId, {
      data: "2026-09-28", local: `Sede do contratante (${SIMULADO})`,
      participantes: "Gestor do contrato\nFiscal da obra\nPreposto da contratada\nResponsável técnico da contratada",
      pauta: "Apresentação das equipes, canteiro, cronograma, medições e comunicação.",
      ata: "Definidos o local do canteiro, o dia da medição mensal e os contatos de cada parte. A contratada apresentou o plano de segurança.",
    });
    await adicionarPendenciaDaReuniao(gestor, contratoId, reuniao, { descricao: "Entregar a ART de execução", responsavel: "Contratada", prazo: "2026-09-30" });
    await adicionarPendenciaDaReuniao(gestor, contratoId, reuniao, { descricao: "Liberar o acesso ao imóvel", responsavel: "Contratante", prazo: ORDEM_SERVICO });
    for (const p of (await reunioesDoContrato(gestor, contratoId))[0].pendencias) await resolverPendenciaDaReuniao(gestor, contratoId, p.id, true);
    marcar("Reunião de formalização registrada", true);
  }

  // 4. Cronograma do contrato em linha de base.
  const cronos = await comContexto({ usuarioId: engenheiro.id, orgaoId }, async (c) =>
    (await c.query("select id, situacao from cronograma where contrato_id = $1 order by versao desc", [contratoId])).rows as { id: string; situacao: string }[]);
  let cronoId = cronos.find((x) => x.situacao === "linha_base")?.id;
  if (!cronoId) {
    cronoId = cronos[0]?.id ?? await criarCronograma(engenheiro, contratoId, { inicio: ORDEM_SERVICO, calendario: "corridos", unidadePeriodo: "mes" });
    await gravarLinhaBase(engenheiro, cronoId);
    marcar("Cronograma do contrato em linha de base", true);
  } else marcar("Cronograma do contrato em linha de base", false);

  // 5. Início da execução.
  const situacao = (await obterObra(direcao, obraId)).situacao;
  if (situacao === "contratada") await mudarSituacao(gestor, obraId, "em_execucao", "OS 014/2026 (simulada)");
  marcar("Obra em execução", situacao === "contratada");

  // 6. Medição 01 (outubro): dois serviços preliminares concluídos, os demais em andamento, estrutura e alvenaria iniciadas
  //    e a administração local do mês. Pintura, instalações e mobiliário ficam para os meses seguintes.
  const medicoes = await listarMedicoes(gestor, { contratoId });
  const etapaDe = (n: number) => k.itens.filter((i) => i.etapa.startsWith(`${n}. `));
  const parcela = (itens: typeof k.itens, pct: number, memoria: string) =>
    itens.map((i) => ({ itemServicoId: i.id, quantidade: br(Math.floor(Number(i.quantidade) * pct * 100) / 10000, 4), memoria }))
      .filter((l) => Number(l.quantidade.replace(",", ".")) > 0);
  let m1 = medicoes.find((m) => m.numero === 1)?.id;
  if (!m1) {
    const periodo = { periodoInicio: ORDEM_SERVICO, periodoFim: "2026-10-31" };
    m1 = await criarMedicao(engenheiro, contratoId, periodo);
    await salvarBoletim(engenheiro, m1, { ...periodo, observacao: `Medição simulada para demonstração.`, linhas: [
      ...parcela(etapaDe(1).slice(0, 2), 100, "Serviço concluído e conferido em 30/10 (simulado)"),
      ...parcela(etapaDe(1).slice(2), 25, "Canteiro e instalações provisórias em andamento (simulado)"),
      ...parcela(etapaDe(22), 30, "Reforço estrutural dos eixos A a C (simulado)"),
      ...parcela(etapaDe(2), 12, "Demolições e fechamentos do bloco frontal (simulado)"),
      ...parcela(etapaDe(24), 8.33, "Administração local: 1 de 12 meses (simulado)"),
    ] });
    await atestarMedicao(fiscal, m1, "Quantidades conferidas em campo (simulado)");
    const bruto = Number((await obterMedicao(gestor, m1)).bruto);
    const metade = br(bruto / 2);
    await adicionarRetencao(gestor, m1, { tipo: "iss", base: metade, aliquota: "5" });
    await adicionarRetencao(gestor, m1, { tipo: "inss", base: metade, aliquota: "11" });
    await adicionarRetencao(gestor, m1, { tipo: "caucao", base: br(bruto), aliquota: "5" });
    await aprovarMedicao(gestor, m1, "De acordo (simulado)");
    const m = await obterMedicao(financeiro, m1);
    await registrarNotaFiscal(financeiro, m1, { numero: "NF 1042 (simulada)", data: hoje(), valor: br(Number(m.valorNota)) });
    await registrarPagamento(financeiro, m1, {
      data: hoje(), valor: br(Math.floor(Number(m.liquido) * 60) / 100), empenho: "2026NE000158 (simulado)", liquidacao: "2026NL000311 (simulada)", ordemBancaria: "2026OB000520 (simulada)",
    });
    marcar("Medição 01 (outubro) atestada, aprovada, com nota fiscal e pagamento parcial", true);
  } else marcar("Medição 01 (outubro) atestada, aprovada, com nota fiscal e pagamento parcial", false);

  // 7. Avanço físico até 28/11 nas frentes abertas, para o cronograma mostrar concluído, em andamento e futuro.
  const crono = await obterCronograma(engenheiro, cronoId);
  const atividadesDe = (itens: typeof k.itens) => { const ids = new Set(itens.map((i) => i.id)); return crono.atividades.filter((x) => x.itemServicoId && ids.has(x.itemServicoId)); };
  let avancou = false;
  for (const [itens, pct] of [[etapaDe(22), 55], [etapaDe(2), 28]] as const) {
    for (const at of atividadesDe(itens)) {
      if (at.avancoAtual >= pct) continue;
      await registrarAvanco(fiscal, cronoId, at.id, { data: "2026-11-28", percentual: String(pct), justificativa: "Conferência de campo (simulado)" });
      avancou = true;
    }
  }
  marcar("Avanço físico de novembro lançado", avancou);

  // 8. Medição 02 (novembro) em elaboração: o mês em aberto.
  if (!(await listarMedicoes(gestor, { contratoId })).some((m) => m.numero === 2)) {
    const periodo = { periodoInicio: "2026-11-01", periodoFim: "2026-11-30" };
    const m2 = await criarMedicao(engenheiro, contratoId, periodo);
    await salvarBoletim(engenheiro, m2, { ...periodo, observacao: "Medição simulada para demonstração.", linhas: [
      ...parcela(etapaDe(22), 25, "Reforço estrutural dos eixos D e E (simulado)"),
      ...parcela(etapaDe(2), 16, "Alvenarias do bloco frontal (simulado)"),
      ...parcela(etapaDe(24), 8.33, "Administração local: 2 de 12 meses (simulado)"),
    ] });
    marcar("Medição 02 (novembro) em elaboração", true);
  } else marcar("Medição 02 (novembro) em elaboração", false);

  // 9. Diário de obra da última semana de novembro: um dia de chuva, um dia ainda sem assinatura.
  const lanca = ator.campo ?? engenheiro;
  const temDiario = await comContexto({ usuarioId: null, orgaoId }, async (c) => !!(await c.query("select 1 from diario where obra_id = $1 limit 1", [obraId])).rowCount);
  if (!temDiario) {
    const dias: [string, Clima, Clima, Condicao, string][] = [
      ["2026-11-23", "bom", "bom", "praticavel", "Concretagem do reforço do eixo D. Fôrmas do eixo E em montagem."],
      ["2026-11-24", "bom", "nublado", "praticavel", "Desforma do eixo C e elevação da alvenaria do bloco frontal."],
      ["2026-11-25", "chuva_forte", "chuva_fraca", "impraticavel", "Chuva forte pela manhã. Serviços externos parados até as 13 h."],
      ["2026-11-26", "nublado", "bom", "praticavel", "Retomada da alvenaria. Recebimento de aço CA-50 para o eixo E."],
      ["2026-11-27", "bom", "bom", "praticavel", "Armação do eixo E conferida pela fiscalização. Alvenaria do bloco frontal em andamento."],
    ];
    for (const [data, manha, tarde, condicao, relato] of dias) {
      const id = await abrirDiario(lanca, obraId, data);
      await salvarDiario(lanca, id, { climaManha: manha, climaTarde: tarde, condicao, relato: `${relato} (simulado)` });
      await adicionarLinha(lanca, id, { tipo: "efetivo", funcao: "Encarregado", empresa: "Construtora Exemplo Ltda", quantidade: 1 });
      await adicionarLinha(lanca, id, { tipo: "efetivo", funcao: "Pedreiro", empresa: "Construtora Exemplo Ltda", quantidade: 6 });
      await adicionarLinha(lanca, id, { tipo: "efetivo", funcao: "Servente", empresa: "Construtora Exemplo Ltda", quantidade: 8 });
      await adicionarLinha(lanca, id, { tipo: "efetivo", funcao: "Armador", empresa: "Construtora Exemplo Ltda", quantidade: 3 });
      await adicionarLinha(lanca, id, { tipo: "equipamento", descricao: "Betoneira 400 L", quantidade: 1, horas: condicao === "impraticavel" ? 3 : 7 });
      await adicionarLinha(lanca, id, { tipo: "servico", descricao: "Reforço estrutural e alvenaria de fechamento", local: "Bloco frontal" });
      if (condicao === "impraticavel") await adicionarLinha(lanca, id, { tipo: "ocorrencia", subtipo: "paralisacao", motivo: "chuva", horas: 4, descricao: "Chuva forte entre 7 h e 11 h." });
      if (data === "2026-11-27") continue;
      await assinarDiario(engenheiro, id);
      if (data < "2026-11-26") await vistarDiario(fiscal, id, null);
    }
    marcar("Diário de obra de 23 a 27 de novembro", true);
  } else marcar("Diário de obra de 23 a 27 de novembro", false);

  // 10. Pesquisa de preços dos materiais de maior peso, com três fornecedores, para o mapa comparativo.
  const fornecedores: [string, string, number][] = [
    ["Materiais Litoral Ltda (simulada)", "00000160000130", 0.96], ["Depósito Serra Azul Ltda (simulada)", "00000161000185", 1.03], ["Comercial Atlântica S.A. (simulada)", "00000162000120", 0.91],
  ];
  let cotacao = (await listarSolicitacoes(engenheiro, { orcamentoId }))[0]?.id;
  if (!cotacao) {
    const { materiais } = await materiaisDoOrcamento(engenheiro, orcamentoId);
    const escolhidos = materiais.filter((m) => m.preco != null && Number(m.preco) > 0).slice(0, 6);
    const prazo = new Date(Date.now() + 10 * 86400000 - 3 * 3600000).toISOString().slice(0, 11) + "17:00";
    cotacao = await criarSolicitacao(engenheiro, orcamentoId, {
      titulo: "Materiais de maior peso da obra", prazo, criterio: "item", localEntrega: `Canteiro da obra, ${municipio}`, freteIncluso: true,
      observacao: `Pesquisa de preços simulada (${SIMULADO}).`, chaves: escolhidos.map((m) => m.chave),
    });
    const empresas = await listarEmpresas(direcao);
    for (const [razaoSocial, cnpj] of fornecedores) {
      const id = empresas.find((e) => e.cnpj === cnpj)?.id ?? await salvarEmpresa(direcao, { razaoSocial, cnpj, tipo: "fornecedor" });
      await adicionarConvite(engenheiro, cotacao, { empresaId: id, motivo: "Fornecedor da região" });
    }
    await enviarSolicitacao(engenheiro, cotacao);
  }
  const pesquisa = await obterSolicitacao(engenheiro, cotacao);
  const semResposta = pesquisa.situacao === "aberta" ? pesquisa.convites.filter((c) => c.situacao !== "respondeu" && c.situacao !== "declinou") : [];
  for (const convite of semResposta) {
    const i = Math.max(0, fornecedores.findIndex((f) => f[1] === convite.cnpj));
    const fator = fornecedores[i][2];
    await lancarPropostaDeMateriais(engenheiro, cotacao, convite.id, {
      cnpj: convite.cnpj, responsavelNome: "Setor comercial", prazoEntrega: String(7 + i * 4), validadeDias: "30", pagamentoDias: "28",
      documento: `E-mail de ${["12", "13", "14"][i]}/11/2026 (simulado)`,
      // O terceiro fornecedor não tem o último material; cada um ganha em itens diferentes.
      itens: Object.fromEntries(pesquisa.materiais.map((m, j) => [m.id, i === 2 && j === pesquisa.materiais.length - 1
        ? { indisponivel: true }
        : { preco: br(Number(m.precoReferencia ?? 1) * (fator + ((i + j) % 3) * 0.04), 2), marca: ["Marca Alfa", "Marca Beta", "Marca Gama"][(i + j) % 3] }])),
    });
  }
  // Com todas as respostas, o recebimento é encerrado para o mapa comparativo abrir os preços.
  if (pesquisa.situacao === "aberta") await encerrarAntes(engenheiro, cotacao);
  marcar("Pesquisa de preços com três fornecedores", semResposta.length > 0);

  // 11. Termo aditivo em elaboração: acréscimo, supressão e 30 dias de prazo, para conferir os efeitos antes de assinar.
  if (!(await alteracoesDoContrato(gestor, contratoId)).aditivos.length) {
    const itens = (await obterContrato(gestor, contratoId)).itens.filter((i) => Number(i.quantidade) >= 10);
    if (itens.length >= 3) {
      const dados = {
        objeto: `Ajuste de quantidades após o levantamento de campo (${SIMULADO})`, justificativa: "Diferenças entre o projeto e o levantamento feito no início da obra (simulado).",
        prazoDias: 30,
      };
      const aditivo = await criarAditivo(gestor, contratoId, dados);
      await salvarAditivo(gestor, aditivo, { ...dados, linhas: [
        { itemServicoId: itens[0].id, variacao: br(Number(itens[0].quantidade) * 0.1) },
        { itemServicoId: itens[1].id, variacao: br(Number(itens[1].quantidade) * 0.15) },
        { itemServicoId: itens[2].id, variacao: br(-Number(itens[2].quantidade) * 0.2) },
      ] });
      marcar("Termo aditivo em elaboração", true);
    }
  } else marcar("Termo aditivo em elaboração", false);

  // Fechamento: posição do contrato com corte no dia do preparo.
  if (!(await listarPosicoes(gestor, contratoId)).length) {
    await emitirPosicao(gestor, contratoId, hoje());
    marcar("Posição do contrato emitida", true);
  } else marcar("Posição do contrato emitida", false);

  // Identificadores da demonstração: retomar inclusive um preparo interrompido.
  const buscar = (sql: string, parametros: string[]) => comContexto({ usuarioId: direcao.id, orgaoId }, async (c) =>
    (await c.query<{ id: string }>(sql, parametros)).rows[0]?.id);

  const tituloNc = "Falha de cobertura na pintura da recepção (simulada)";
  if (!(await buscar("select id from nao_conformidade where obra_id = $1 and titulo = $2", [obraId, tituloNc]))) {
    await abrirNc(fiscal, obraId, { titulo: tituloNc, descricao: "Retoque necessário junto à porta.", local: "Recepção",
      gravidade: "leve", responsavel: "Encarregado da pintura (simulado)" });
    marcar("Não conformidade da pintura registrada", true);
  } else marcar("Não conformidade da pintura registrada", false);

  const relato = "Material obstruindo a passagem de serviço (simulado)";
  if (!(await buscar("select id from ocorrencia_seguranca where obra_id = $1 and descricao = $2", [obraId, relato]))) {
    await registrarOcorrencia(engenheiro, obraId, { tipo: "quase_acidente", data: hoje(), prazo: hoje(), local: "Recepção",
      descricao: relato, acaoCorretiva: "Desobstruir e sinalizar a passagem.", responsavel: "Encarregado da obra (simulado)" });
    marcar("Ocorrência de segurança registrada", true);
  } else marcar("Ocorrência de segurança registrada", false);

  const nome = "Pintor da recepção (simulado)";
  const pessoa = (await listarPessoas(direcao, nome)).find((p) => p.nome === nome);
  let pessoaId = pessoa?.id;
  if (!pessoaId) {
    // CPF fictício com dígitos válidos que ainda não existe no órgão: o preparo nunca toca numa pessoa já cadastrada.
    let cpf = "";
    for (let i = 1; !cpf && i <= 50; i++) {
      const candidato = cpfFicticio(String(158000000 + i));
      if (!(await buscar("select id from pessoa where cpf = $1", [candidato]))) cpf = candidato;
    }
    if (!cpf) throw new ErroDeRegra("Não foi possível escolher um CPF fictício livre para o pintor da demonstração.");
    pessoaId = await salvarPessoa(direcao, null, { nome, cpf, funcao: "Pintor", empresaId });
  }
  if (!(await buscar("select id from habilitacao where pessoa_id = $1 and tipo = 'aso' and descricao = $2", [pessoaId, "Admissional (simulado)"]))) {
    await registrarHabilitacao(direcao, pessoaId, { tipo: "aso", descricao: "Admissional (simulado)", data: ORDEM_SERVICO, validade: "2027-10-01" });
  }
  if (!(await buscar("select id from alocacao_pessoa where obra_id = $1 and pessoa_id = $2", [obraId, pessoaId]))) {
    await alocarPessoa(direcao, obraId, { pessoaId, inicio: ORDEM_SERVICO, funcao: "Pintor" });
    marcar("Equipe de pintura alocada à recepção", true);
  } else marcar("Equipe de pintura alocada à recepção", false);

  // "necessidade" é a data em que o material é necessário; o motivo vai na observação, que também identifica a requisição.
  const necessidade = "Retoque da pintura da recepção (simulado)";
  const emSeteDias = (() => { const d = new Date(`${hoje()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 7); return d.toISOString().slice(0, 10); })();
  const requisicao = await buscar("select id from requisicao where obra_id = $1 and observacao = $2", [obraId, necessidade])
    ?? await criarRequisicao(engenheiro, obraId, { necessidade: emSeteDias, observacao: necessidade });
  const descricao = "Tinta de acabamento da recepção (simulada)";
  const mat = (await listarMateriais(direcao, descricao)).find((m) => m.descricao === descricao);
  const materialId = mat?.id ?? await salvarMaterial(direcao, null, { descricao, unidade: "L" });
  if (!(await buscar("select id from requisicao_item where requisicao_id = $1 and material_id = $2", [requisicao, materialId]))) {
    await adicionarItemRequisicao(engenheiro, requisicao, { materialId, quantidade: "3", justificativa: necessidade });
    marcar("Requisição de tinta preparada", true);
  } else marcar("Requisição de tinta preparada", false);

  const titulo = "Ordem de serviço da recepção (simulada)";
  if (!(await buscar("select id from documento where obra_id = $1 and titulo = $2", [obraId, titulo]))) {
    await enviarDocumento(direcao, obraId, { categoria: "termo", tipo: "Ordem de serviço", titulo, contratoId },
      { nome: "ordem-de-servico-simulada.pdf", conteudo: Buffer.from(ordemDeServicoSimulada, "ascii") });
    marcar("Ordem de serviço simulada disponível para consulta", true);
  } else marcar("Ordem de serviço simulada disponível para consulta", false);

  return passos;
}
