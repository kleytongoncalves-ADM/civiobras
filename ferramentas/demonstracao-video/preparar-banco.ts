/**
 * Banco LOCAL da demonstração em vídeo. Nunca roda em produção.
 *
 * Monta, num Postgres local, a obra fictícia "Reforma da Escola Municipal Horizonte" da Prefeitura Municipal de
 * Vila Exemplo (cidade inventada), com o orçamento de referência da obra de exemplo do sistema, e guarda três
 * fotografias do banco, uma para cada momento do vídeo:
 *   civiobra_video_0  órgão, usuários, empresas e bases de preço, ainda sem a obra (capítulos de abertura e cadastro);
 *   civiobra_video_1  obra cadastrada e orçamento em elaboração (capítulos do orçamento);
 *   civiobra_video_2  obra contratada e em execução, com medições, diário e o resto, mais quatro obras de apoio
 *                     (atrasada, parada, em dia e concluída) para o painel gerencial (demais capítulos);
 *   civiobra_video_3  a mesma obra perto do fim: medição final aprovada, para o checklist de encerramento.
 *
 * Uso: DATABASE_URL=postgres://<superusuário local>/civiobra_video_base SENHA_DEMO=... npx tsx ferramentas/demonstracao-video/preparar-banco.ts
 * O banco indicado precisa estar migrado e vazio. As cópias são feitas com createdb -T (precisa de acesso de administrador local).
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { comContexto, fecharPool, pool } from "../../src/lib/db";
import { gerarHashSenha } from "../../src/servicos/auth";
import { registrarMovimento, salvarMaterial } from "../../src/servicos/suprimentos";
import { prepararDemonstracaoCrea } from "../../src/servicos/demonstracao-crea";
import { gravarCargaSinapi, type CargaSinapi } from "../../src/servicos/importador-sinapi";
import type { TipoInsumo } from "../../src/servicos/calculo";
import { DADOS } from "./dados";
import { criarImovel } from "../../src/servicos/imoveis";
import { criarVeiculo } from "../../src/servicos/veiculos";
import { abrirOrdemServico } from "../../src/servicos/ordens-servico";
import { criarEstudo } from "../../src/servicos/estudos-planta";
import { registrarInspecao, MODELOS } from "../../src/servicos/qualidade";
import type { Ator } from "../../src/servicos/obras";
import { criarObra, mudarSituacao } from "../../src/servicos/obras";
import { cadastrarContratoExistente } from "../../src/servicos/contratos";
import { registrarObraEmAndamento, registrarSaldoInicial } from "../../src/servicos/saldo-inicial";
import { atestarMedicao, aprovarMedicao, adicionarRetencao, listarMedicoes, obterMedicao, salvarBoletim } from "../../src/servicos/medicoes";
import { adicionarConvite, criarSolicitacao, enviarSolicitacao, homologar, lancarProposta, listarSolicitacoes, materiaisDoOrcamento, obterSolicitacao } from "../../src/servicos/cotacoes";

type Linha = Record<string, unknown>;
type Modelo = {
  orgao: Linha; unidade: Linha[]; usuario: Linha[]; empresa: Linha[]; obra: Linha; tabela_preco: Linha[]; orcamento: Linha;
  orcamento_etapa: Linha[]; orcamento_item: Linha[]; orcamento_item_insumo: Linha[]; orcamento_cronograma: Linha[];
};

const url = process.env.DATABASE_URL ?? "";
if (!/localhost|127\.0\.0\.1/.test(url)) throw new Error("Este script só roda num banco local.");
const senha = process.env.SENHA_DEMO;
if (!senha) throw new Error("Defina SENHA_DEMO (senha local dos logins do vídeo).");

const banco = new URL(url).pathname.slice(1);
const fotografar = async (nome: string) => {
  await fecharPool();
  execFileSync("sudo", ["-u", "postgres", "dropdb", "--if-exists", nome]);
  execFileSync("sudo", ["-u", "postgres", "createdb", "-T", banco, "-O", "civiobra", nome]);
  console.log(`Fotografia ${nome} pronta.`);
};

/** Só no banco local: põe aprovação e pagamento de cada medição na data em que aconteceriam (logo depois do período
 *  medido), para o gráfico mensal ter meses diferentes. Os serviços gravam a hora do seed; o gatilho de proteção de
 *  medição aprovada é desligado só nesta sessão (session_replication_role). */
const retroagir = async () => {
  await fecharPool();
  execFileSync("sudo", ["-u", "postgres", "psql", "-q", "-d", banco, "-v", "ON_ERROR_STOP=1", "-c", `
    set session_replication_role = replica;
    update medicao set aprovada_em = (periodo_fim::timestamp + time '18:00') at time zone 'America/Sao_Paulo'
     where situacao = 'aprovada' and inicial;
    update medicao set atestada_em = ((periodo_fim + 3)::timestamp + time '10:00') at time zone 'America/Sao_Paulo',
                       aprovada_em = ((periodo_fim + 5)::timestamp + time '15:00') at time zone 'America/Sao_Paulo'
     where situacao = 'aprovada' and not inicial and periodo_fim + 5 < current_date;
    update pagamento p set data = least(m.periodo_fim + 20, current_date) from medicao m where m.id = p.medicao_id and not p.inicial;`]);
};

const trocarTextos = (v: unknown): unknown => {
  if (typeof v === "string") return DADOS.trocas.reduce((s, [de, para]) => s.split(de).join(para), v);
  if (Array.isArray(v)) return v.map(trocarTextos);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trocarTextos(x)]));
  return v;
};

/** Base de preços local montada com as composições do próprio orçamento de referência (só para o vídeo). */
function cargaDaFonte(m: Modelo, fonte: "sinapi" | "sicro" | "sco", mes: string): CargaSinapi {
  const carga: CargaSinapi = {
    uf: "RJ", mes, arquivos: ["Base local da demonstração em vídeo"], insumos: new Map(), composicoes: new Map(),
    precos: { nao_desonerado: new Map(), desonerado: new Map() }, custos: { nao_desonerado: new Map(), desonerado: new Map() }, analitico: [], avisos: [],
  };
  for (const i of m.orcamento_item.filter((x) => x.fonte === fonte && x.codigo)) {
    const codigo = String(i.codigo);
    carga.composicoes.set(codigo, { descricao: String(i.descricao), unidade: String(i.unidade), grupo: null });
    for (const l of m.orcamento_item_insumo.filter((x) => x.item_id === i.id)) {
      const cod = String(l.codigo);
      if (cod === codigo) continue;
      carga.insumos.set(cod, { descricao: String(l.descricao), unidade: String(l.unidade || "UN"), tipo: l.tipo as TipoInsumo, grupo: null });
      if (l.preco != null) for (const r of ["nao_desonerado", "desonerado"] as const) carga.precos[r].set(cod, { preco: String(l.preco), origem: null });
      if (!carga.analitico.some((a) => a.composicao === codigo && a.item === cod)) {
        carga.analitico.push({ composicao: codigo, tipo: "insumo", item: cod, coeficiente: String(l.coeficiente) });
      }
    }
  }
  return carga;
}

async function principal() {
  const modelo = trocarTextos(JSON.parse(readFileSync(join(process.cwd(), "db", "demonstracao", "crea-rio-das-ostras.json"), "utf8"))) as Modelo;
  const orgaoId = modelo.orgao.id as string;
  const hash = gerarHashSenha(senha!);

  // 1. Órgão, unidade e usuários fictícios.
  await pool().query("insert into orgao select * from json_populate_recordset(null::orgao, $1::json)", [JSON.stringify([{
    setor: "publico", papel: "contratante", ...modelo.orgao, ...DADOS.orgao, demonstracao: false,
  }])]);
  const inserir = (c: { query: (sql: string, p: unknown[]) => Promise<unknown> }, tabela: string, linhas: Linha[]) =>
    c.query(`insert into ${tabela} select * from json_populate_recordset(null::${tabela}, $1::json)`, [JSON.stringify(linhas)]);
  await comContexto({ usuarioId: null, orgaoId }, async (c) => {
    await inserir(c, "unidade", modelo.unidade.map((u) => ({ ...u, ...DADOS.unidade })));
    await inserir(c, "usuario", modelo.usuario.map((u) => ({
      ...u, ...DADOS.usuarios[u.perfil as string], orgao_id: orgaoId, senha_hash: hash, tentativas_falhas: 0, criado_em: modelo.orgao.criado_em,
    })));
  });

  // 2. Bases de preço (SINAPI out/2026, SICRO jul/2026 e SCO-Rio out/2026), com as composições do orçamento.
  const tabelaSinapi = modelo.tabela_preco[0];
  const c = await pool().connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.carga_precos', 'sim', true)");
    await inserir(c, "tabela_preco", [tabelaSinapi]);
    await gravarCargaSinapi(c, cargaDaFonte(modelo, "sinapi", "2026-10-01"), "sinapi");
    await gravarCargaSinapi(c, cargaDaFonte(modelo, "sicro", "2026-07-01"), "sicro");
    await gravarCargaSinapi(c, cargaDaFonte(modelo, "sco", "2026-10-01"), "sco");
    await c.query("update tabela_preco set situacao = 'liberada', liberada_em = now() where orgao_id is null");
    await c.query("commit");
  } catch (e) { await c.query("rollback"); throw e; } finally { c.release(); }

  const direcao = modelo.usuario.find((u) => u.perfil === "direcao")!.id as string;
  await comContexto({ usuarioId: direcao, orgaoId }, (c) => inserir(c, "empresa", modelo.empresa));
  await fotografar("civiobra_video_0");

  // 3. Obra e orçamento em elaboração.
  await comContexto({ usuarioId: direcao, orgaoId }, async (c) => {
    await inserir(c, "obra", [{ ...modelo.obra, ...DADOS.obra }]);
    await inserir(c, "orcamento", [{ ...modelo.orcamento, nome: DADOS.orcamento }]);
    await inserir(c, "orcamento_etapa", modelo.orcamento_etapa);
    await inserir(c, "orcamento_item", modelo.orcamento_item);
    await inserir(c, "orcamento_item_insumo", modelo.orcamento_item_insumo);
    await inserir(c, "orcamento_cronograma", modelo.orcamento_cronograma);
  });
  await fotografar("civiobra_video_1");

  // 4. Do orçamento à execução, pelo mesmo preparo da demonstração da plataforma.
  for (const p of await prepararDemonstracaoCrea(orgaoId, { objeto: DADOS.objeto, municipio: DADOS.obra.municipio })) console.log(`${p.feito ? "feito" : "já estava"}  ${p.passo}`);
  await pool().query("update obra set endereco = $2 where id = $1", [modelo.obra.id, DADOS.endereco]);

  // 5. Patrimônio e apoio: o imóvel da escola, um veículo da secretaria, uma ordem de serviço, um estudo de planta
  // e uma inspeção de pintura com checklist.
  const ator = (perfil: string): Ator => {
    const u = modelo.usuario.find((x) => x.perfil === perfil)!;
    return { id: u.id as string, orgaoId, perfil: u.perfil as Ator["perfil"], administrador: !!u.administrador };
  };
  const obraId = modelo.obra.id as string;
  const imovelId = await criarImovel(ator("direcao"), {
    nome: "Escola Municipal Horizonte", tipo: "unidade", codigo: "IM-014", municipio: DADOS.obra.municipio, uf: "RJ",
    endereco: DADOS.endereco, latitude: -22.5269, longitude: -41.945, observacao: "Prédio escolar com 8 salas de aula (dado fictício).",
  });
  const veiculoId = await criarVeiculo(ator("direcao"), {
    placa: "ABC1D23", tipo: "utilitario", marca: "Fiat", modelo: "Strada Endurance", anoFabricacao: 2023, anoModelo: 2024,
    patrimonio: "PM-0458", imovelId, observacao: "Apoio à fiscalização de obras (dado fictício).",
  });
  await abrirOrdemServico(ator("direcao"), {
    tipo: "manutencao", titulo: "Trocar lâmpadas queimadas do corredor do bloco B", descricao: "Seis luminárias sem funcionar (dado fictício).",
    solicitante: "Direção da escola", imovelId, prioridade: "normal", prazo: "2026-12-22",
  });
  await abrirOrdemServico(ator("direcao"), {
    tipo: "manutencao", titulo: "Levar o fiscal à vistoria da cobertura", solicitante: "Fiscalização", veiculoId, obraId, prioridade: "alta", prazo: "2026-12-18",
  });
  await criarEstudo(ator("engenheiro"), { exemplo: "manutencao", nome: "", tipo: "manutencao", tabelaId: String(modelo.tabela_preco[0].id), largura: 0, profundidade: 0, obraId });
  const pintura = MODELOS.find((m) => m.chave === "pintura")!;
  await registrarInspecao(ator("fiscal"), obraId, {
    modelo: "pintura", data: "2026-11-26", local: "Bloco A, salas 1 a 4",
    respostas: pintura.itens.map(() => ({ resposta: "conforme" })),
    observacao: "Pintura das salas conferida pelo fiscal (dado fictício).",
  });
  // Estoque da obra: material que chegou e o que a pintura já consumiu (entra como ajuste, com justificativa).
  const pinturaItem = (await pool().query(
    "select i.id from item_servico i join contrato k on k.id = i.contrato_id where k.obra_id = $1 and i.descricao ilike 'PINTURA LÁTEX%' limit 1", [obraId])).rows[0].id as string;
  for (const [descricao, unidade, entrou, usou] of [["Tinta látex acrílica premium, branco gelo (simulada)", "L", "540", "324"], ["Massa corrida PVA (simulada)", "L", "180", "126"], ["Lixa para parede, grão 150 (simulada)", "UN", "200", "85"]] as const) {
    const materialId = await salvarMaterial(ator("direcao"), null, { descricao, unidade });
    await registrarMovimento(ator("engenheiro"), obraId, { tipo: "ajuste_entrada", materialId, quantidade: entrou, data: "2026-11-09", observacao: "Recebido do fornecedor, nota fiscal conferida (simulado)" });
    await registrarMovimento(ator("engenheiro"), obraId, { tipo: "saida", materialId, quantidade: usou, data: "2026-11-25", itemServicoId: pinturaItem });
  }
  // 6. Segunda pesquisa de preços, ainda aberta: dois fornecedores já responderam e o terceiro responde pelo link no vídeo.
  const orcamentoId = modelo.orcamento.id as string;
  const primeira = (await listarSolicitacoes(ator("engenheiro"), { orcamentoId }))[0];
  const ja = (await obterSolicitacao(ator("engenheiro"), primeira.id)).materiais.map((m) => m.codigo);
  const { materiais } = await materiaisDoOrcamento(ator("engenheiro"), orcamentoId);
  const novos = materiais.filter((m) => m.preco != null && Number(m.preco) > 0 && !ja.includes(m.codigo)).slice(0, 3);
  const prazo = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 11) + "17:00";
  const aberta = await criarSolicitacao(ator("engenheiro"), orcamentoId, {
    titulo: "Equipamentos e estrutura metálica", prazo, criterio: "item", localEntrega: `Canteiro da obra, ${DADOS.obra.municipio}`, freteIncluso: true,
    chaves: novos.map((m) => m.chave),
  });
  const convidados = (await obterSolicitacao(ator("engenheiro"), primeira.id)).convites;
  for (const c of convidados) await adicionarConvite(ator("engenheiro"), aberta, { empresaId: c.empresaId, motivo: "Fornecedor da região" });
  await enviarSolicitacao(ator("engenheiro"), aberta);
  const s2 = await obterSolicitacao(ator("engenheiro"), aberta);
  for (const [i, c] of s2.convites.slice(0, 2).entries()) {
    await lancarProposta(ator("engenheiro"), aberta, c.id, {
      cnpj: c.cnpj, responsavelNome: "Setor comercial", prazoEntrega: String(5 + i * 3), validadeDias: "30", pagamentoDias: "28",
      documento: "Proposta recebida por e-mail (fictícia)",
      itens: Object.fromEntries(s2.materiais.map((m, j) => [m.id, { preco: (Number(m.precoReferencia ?? 1) * (0.97 + ((i + j) % 3) * 0.03)).toFixed(2).replace(".", ","), marca: ["Marca Alfa", "Marca Beta"][i] }])),
    });
  }
  // A primeira pesquisa fica homologada: o relatório dela traz a classificação e o gráfico de economia.
  await homologar(ator("direcao"), primeira.id);
  // 7. Conta do fornecedor que responde pelo link no vídeo (área do fornecedor, com login próprio).
  const conta = (await pool().query(
    `insert into conta_fornecedor (cnpj, tipo_pessoa, razao_social, telefone, cidade, uf, conferencia)
     values ('00000160000130', 'juridica', 'Materiais Litoral Ltda (simulada)', '(21) 3000-0000', $1, 'RJ', 'nao_conferido') returning id`, [DADOS.obra.municipio])).rows[0].id;
  await pool().query("insert into acesso_fornecedor (conta_id, nome, email, senha_hash) values ($1, 'Lúcia Prado', $2, $3)",
    [conta, DADOS.fornecedor.email, gerarHashSenha(senha!)]);
  // 8. Outras obras da prefeitura, já em andamento quando entraram no sistema, para o painel ter o que comparar.
  const empresas = (await pool().query("select id, razao_social from empresa where razao_social like '%(simulada)' order by razao_social")).rows as { id: string }[];
  const outras = [
    { codigo: "OB-2026-002", nome: "PAVIMENTAÇÃO DA RUA DAS PALMEIRAS", tipo: "pavimentacao", intervencao: "obra_nova", valor: "1.284.600,00", medido: "706.530,00", pago: "642.300,00", executado: "52", corte: "2026-08-31",
      assinatura: "2026-03-02", vigencia: "2026-12-05", para: null },
    { codigo: "OB-2026-003", nome: "CONSTRUÇÃO DA UNIDADE DE SAÚDE JARDIM ESPERANÇA", tipo: "edificacao", intervencao: "obra_nova", valor: "2.957.300,00", medido: "828.044,00", pago: "828.044,00", executado: "30", corte: "2026-07-31",
      assinatura: "2026-02-10", vigencia: "2027-08-10", para: { situacao: "paralisada", documento: "Ofício 112/2026 (simulado)", justificativa: "Aguardando licença ambiental do novo acesso (simulado)." } },
    { codigo: "OB-2026-004", nome: "DRENAGEM DO CANAL DO CENTRO", tipo: "saneamento", intervencao: "obra_nova", valor: "1.865.420,00", medido: "1.119.252,00", pago: "1.007.326,80", executado: "61", corte: "2026-09-30",
      assinatura: "2026-04-06", vigencia: "2027-04-06", para: null },
    { codigo: "OB-2026-005", nome: "REFORMA DA PRAÇA CENTRAL", tipo: "urbanizacao", intervencao: "reforma", valor: "684.900,00", medido: "684.900,00", pago: "684.900,00", executado: "100", corte: "2026-10-31",
      assinatura: "2026-05-04", vigencia: "2027-02-04", para: { situacao: "concluida", documento: "Termo de conclusão 07/2026 (simulado)", justificativa: null } },
  ];
  for (const [i, o] of outras.entries()) {
    const id = await criarObra(ator("direcao"), {
      codigo: o.codigo, nome: o.nome, tipo: o.tipo as never, intervencao: o.intervencao as never, formaExecucao: "contratada",
      municipio: DADOS.obra.municipio, uf: "RJ", endereco: "Endereço fictício", dataInicioPrevista: o.assinatura, dataFimPrevista: o.vigencia,
    });
    await registrarObraEmAndamento(ator("direcao"), id, { dataCorte: o.corte, executadoPct: o.executado, documento: "Relatório de situação (simulado)" });
    const k = await cadastrarContratoExistente(ator("direcao"), {
      obraId: id, tipo: "obra", acompanhamento: "global", empresaId: empresas[i % empresas.length].id, numero: `0${30 + i}/2026`,
      objeto: `${o.nome.charAt(0)}${o.nome.slice(1).toLowerCase()} (dado simulado para demonstração)`, regime: "preco_unitario",
      natureza: o.intervencao === "reforma" ? "reforma" : "obra_nova", valor: o.valor, dataAssinatura: o.assinatura, dataOrdemServico: o.assinatura,
      vigenciaFim: o.vigencia, gestorNome: "Marcos Teixeira", fiscalNome: "Rafael Pinto",
    });
    await registrarSaldoInicial(ator("direcao"), k, { dataCorte: o.corte, executadoPct: o.executado, medidoValor: o.medido, pagoValor: o.pago });
    if (o.para) await mudarSituacao(ator("direcao"), id, o.para.situacao as never, o.para.documento, o.para.justificativa);
  }
  await retroagir();
  await fotografar("civiobra_video_2");

  // 9. A mesma obra perto do fim: a medição 02 passa a medir todo o saldo e é aprovada. Pagamentos, tributos,
  //    garantia, ART e termo ficam em aberto, como no checklist real de encerramento.
  const contratoId = (await pool().query("select id from contrato where obra_id = $1", [obraId])).rows[0].id as string;
  const m2 = (await listarMedicoes(ator("gestor_contrato"), { contratoId })).find((m) => m.numero === 2)!.id;
  const saldo = (await pool().query(
    `select i.id, i.quantidade - coalesce((select sum(x.quantidade) from item_medido x join medicao m on m.id = x.medicao_id
                                          where x.item_servico_id = i.id and m.id <> $2 and m.situacao <> 'cancelada'), 0) as resta
       from item_servico i where i.contrato_id = $1 and i.aditivo_id is null`, [contratoId, m2])).rows as { id: string; resta: string }[];
  await salvarBoletim(ator("engenheiro"), m2, { periodoInicio: "2026-11-01", periodoFim: "2026-11-30", observacao: "Medição final simulada para demonstração.",
    linhas: saldo.filter((l) => Number(l.resta) > 0).map((l) => ({ itemServicoId: l.id, quantidade: String(l.resta).replace(".", ","), memoria: "Saldo final conferido em campo (simulado)" })) });
  await atestarMedicao(ator("fiscal"), m2, "Medição final conferida (simulado)");
  const bruto = Number((await obterMedicao(ator("gestor_contrato"), m2)).bruto);
  await adicionarRetencao(ator("gestor_contrato"), m2, { tipo: "iss", base: (bruto / 2).toFixed(2).replace(".", ","), aliquota: "5" });
  await aprovarMedicao(ator("gestor_contrato"), m2, "De acordo (simulado)");
  await mudarSituacao(ator("direcao"), obraId, "concluida", "Comunicado de conclusão 01/2027 (simulado)");
  await retroagir();
  await fotografar("civiobra_video_3");
}

principal().catch((e) => { console.error(e); process.exitCode = 1; }).finally(fecharPool);
