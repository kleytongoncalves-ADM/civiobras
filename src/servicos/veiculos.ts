import { comContexto, ErroDeRegra, type Contexto } from "../lib/db";
import { exigir, pode, SemPermissao } from "./permissoes";
import type { Ator } from "./obras";

const ctx = (a: Ator): Contexto => ({ usuarioId: a.id, orgaoId: a.orgaoId });
const uuid = (v: string | null | undefined): v is string => !!v && /^[0-9a-f-]{36}$/i.test(v);
const limpo = (v: string | null | undefined) => {
  const t = (v ?? "").trim();
  return t === "" ? null : t;
};
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export const TIPOS_VEICULO = ["automovel", "utilitario", "caminhonete", "caminhao", "motocicleta", "maquina", "outro"] as const;
export type TipoVeiculo = (typeof TIPOS_VEICULO)[number];
export const ROTULO_TIPO_VEICULO: Record<TipoVeiculo, string> = {
  automovel: "Automóvel", utilitario: "Utilitário", caminhonete: "Caminhonete", caminhao: "Caminhão", motocicleta: "Motocicleta", maquina: "Máquina", outro: "Outro",
};
export const SITUACOES_VEICULO = ["ativo", "manutencao", "baixado"] as const;
export type SituacaoVeiculo = (typeof SITUACOES_VEICULO)[number];
export const ROTULO_SITUACAO_VEICULO: Record<SituacaoVeiculo, string> = { ativo: "Em uso", manutencao: "Em manutenção", baixado: "Baixado" };

/** Placa sem hífen e maiúscula. Aceita o modelo antigo (ABC1234) e o Mercosul (ABC1D23). */
export function normalizarPlaca(v: string | null | undefined): string | null {
  const p = (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(p) ? p : null;
}
/** Placa para exibir: ABC-1234 ou ABC1D23 (Mercosul sem hífen). */
export function placaFormatada(p: string): string {
  return /^[A-Z]{3}[0-9]{4}$/.test(p) ? `${p.slice(0, 3)}-${p.slice(3)}` : p;
}

/** Ano para exibir: "2022/2023" quando fabricação e modelo diferem; com rótulo quando só um é conhecido. */
export function anoDoVeiculo(fab: number | null, mod: number | null): string {
  if (fab && mod) return fab === mod ? String(fab) : `${fab}/${mod}`;
  if (fab) return `${fab} (fabricação)`;
  if (mod) return `${mod} (modelo)`;
  return "Não informado";
}

export type DadosVeiculo = {
  placa: string; tipo: string; marca?: string | null; modelo: string; anoFabricacao?: string | number | null; anoModelo?: string | number | null;
  renavam?: string | null; patrimonio?: string | null; situacao?: string | null; observacao?: string | null;
};

export class VeiculoInvalido extends Error {
  constructor(public erros: Record<string, string>) {
    super(Object.values(erros)[0] ?? "Confira os dados do veículo.");
    this.name = "VeiculoInvalido";
  }
}

const ano = (v: string | number | null | undefined) => {
  if (v == null || String(v).trim() === "") return null;
  const n = Number(String(v).trim());
  return Number.isInteger(n) ? n : NaN;
};

export function validarVeiculo(d: DadosVeiculo) {
  const e: Record<string, string> = {};
  const placa = normalizarPlaca(d.placa);
  if (!placa) e.placa = "Placa inválida. Use o modelo ABC-1234 ou ABC1D23.";
  if (!(TIPOS_VEICULO as readonly string[]).includes(d.tipo)) e.tipo = "Escolha o tipo do veículo.";
  if (!limpo(d.modelo)) e.modelo = "Informe o modelo.";
  const fab = ano(d.anoFabricacao), mod = ano(d.anoModelo);
  const limite = new Date().getFullYear() + 1;
  if (fab != null && (Number.isNaN(fab) || fab < 1950 || fab > limite)) e.anoFabricacao = "Ano de fabricação inválido.";
  if (mod != null && (Number.isNaN(mod) || mod < 1950 || mod > limite + 1)) e.anoModelo = "Ano do modelo inválido.";
  if (!e.anoFabricacao && !e.anoModelo && fab != null && mod != null && (mod < fab || mod > fab + 1)) e.anoModelo = "O ano do modelo é o de fabricação ou o seguinte.";
  const renavam = (d.renavam ?? "").replace(/\D/g, "");
  if (renavam && !/^\d{9,11}$/.test(renavam)) e.renavam = "O Renavam tem 9 a 11 números.";
  if (d.situacao && !(SITUACOES_VEICULO as readonly string[]).includes(d.situacao)) e.situacao = "Escolha a situação.";
  return { erros: e, placa, fab, mod, renavam: renavam || null };
}

export type Veiculo = {
  id: string; placa: string; tipo: TipoVeiculo; marca: string | null; modelo: string; anoFabricacao: number | null; anoModelo: number | null;
  renavam: string | null; patrimonio: string | null; situacao: SituacaoVeiculo; observacao: string | null;
  lotacaoId: string | null; imovelId: string | null; imovelNome: string | null; lotadoDesde: string | null; responsavel: string | null;
};

const COLUNAS = `v.id, v.placa, v.tipo, v.marca, v.modelo, v.ano_fabricacao as "anoFabricacao", v.ano_modelo as "anoModelo", v.renavam, v.patrimonio,
  v.situacao, v.observacao, l.id as "lotacaoId", l.imovel_id as "imovelId", i.nome as "imovelNome", to_char(l.inicio, 'YYYY-MM-DD') as "lotadoDesde", l.responsavel`;
const DE = `from veiculo v left join veiculo_lotacao l on l.veiculo_id = v.id and l.fim is null left join imovel i on i.id = l.imovel_id`;

function exigirVer(a: Ator) {
  if (!pode(a, "veiculo.ver")) throw new SemPermissao("Seu perfil não consulta veículos.");
}

export type FiltrosVeiculo = { busca?: string; imovel?: string; situacao?: string; tipo?: string };

export async function listarVeiculos(a: Ator, f: FiltrosVeiculo = {}): Promise<Veiculo[]> {
  exigirVer(a);
  return comContexto(ctx(a), async (c) => {
    const cond = ["true"]; const p: unknown[] = [];
    if (f.imovel === "sem") cond.push("l.id is null");
    else if (uuid(f.imovel)) { p.push(f.imovel); cond.push(`l.imovel_id = $${p.length}`); }
    if (f.situacao && (SITUACOES_VEICULO as readonly string[]).includes(f.situacao)) { p.push(f.situacao); cond.push(`v.situacao = $${p.length}`); }
    if (f.tipo && (TIPOS_VEICULO as readonly string[]).includes(f.tipo)) { p.push(f.tipo); cond.push(`v.tipo = $${p.length}`); }
    if (f.busca?.trim()) {
      const placa = f.busca.toUpperCase().replace(/[^A-Z0-9]/g, "");
      p.push(`%${f.busca.trim()}%`, `%${placa || "§"}%`);
      cond.push(`(v.modelo ilike $${p.length - 1} or v.marca ilike $${p.length - 1} or v.patrimonio ilike $${p.length - 1} or v.placa like $${p.length})`);
    }
    return (await c.query(`select ${COLUNAS} ${DE} where ${cond.join(" and ")} order by v.situacao = 'baixado', v.placa`, p)).rows as Veiculo[];
  });
}

export type Lotacao = { id: string; imovelId: string; imovelNome: string; inicio: string; fim: string | null; responsavel: string | null; motivo: string | null; registradoPor: string | null };

export async function obterVeiculo(a: Ator, id: string): Promise<Veiculo & { lotacoes: Lotacao[] }> {
  exigirVer(a);
  if (!uuid(id)) throw new ErroDeRegra("Veículo não encontrado.");
  return comContexto(ctx(a), async (c) => {
    const v = (await c.query(`select ${COLUNAS} ${DE} where v.id = $1`, [id])).rows[0] as Veiculo | undefined;
    if (!v) throw new ErroDeRegra("Veículo não encontrado.");
    const lotacoes = (await c.query(
      `select l.id, l.imovel_id as "imovelId", i.nome as "imovelNome", to_char(l.inicio, 'YYYY-MM-DD') as inicio, to_char(l.fim, 'YYYY-MM-DD') as fim,
              l.responsavel, l.motivo, u.nome as "registradoPor"
         from veiculo_lotacao l join imovel i on i.id = l.imovel_id left join usuario u on u.id = l.criado_por
        where l.veiculo_id = $1 order by l.inicio desc, l.criado_em desc`, [id])).rows as Lotacao[];
    return { ...v, lotacoes };
  });
}

function traduzir(e: unknown): never {
  const m = e as { code?: string; constraint?: string };
  if (m instanceof ErroDeRegra && /placa/.test(m.message)) throw new VeiculoInvalido({ placa: m.message });
  if (m?.code === "23505" && m.constraint === "veiculo_placa_unica") throw new VeiculoInvalido({ placa: "Já existe um veículo com esta placa." });
  if (m?.code === "23505" && m.constraint === "veiculo_lotacao_vigente") throw new ErroDeRegra("O veículo já tem lotação vigente. Encerre-a antes.");
  throw e;
}

/** Cadastra o veículo e, se informado, já o lota num imóvel. */
export async function criarVeiculo(a: Ator, d: DadosVeiculo & { imovelId?: string | null; inicio?: string | null; responsavel?: string | null }): Promise<string> {
  exigir(a, "veiculo.gerenciar");
  const v = validarVeiculo(d);
  if (Object.keys(v.erros).length) throw new VeiculoInvalido(v.erros);
  if (d.imovelId && !uuid(d.imovelId)) throw new ErroDeRegra("Imóvel não encontrado.");
  try {
    return await comContexto(ctx(a), async (c) => {
      const id = (await c.query(
        `insert into veiculo (orgao_id, placa, tipo, marca, modelo, ano_fabricacao, ano_modelo, renavam, patrimonio, situacao, observacao)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
        [a.orgaoId, v.placa, d.tipo, limpo(d.marca), d.modelo.trim(), v.fab, v.mod, v.renavam, limpo(d.patrimonio), d.situacao || "ativo", limpo(d.observacao)])).rows[0].id as string;
      if (d.imovelId) {
        await c.query(`insert into veiculo_lotacao (orgao_id, veiculo_id, imovel_id, inicio, responsavel, criado_por) values ($1,$2,$3,$4,$5,$6)`,
          [a.orgaoId, id, d.imovelId, dataOuHoje(d.inicio), limpo(d.responsavel), a.id]);
      }
      return id;
    });
  } catch (e) { traduzir(e); }
}

export async function editarVeiculo(a: Ator, id: string, d: DadosVeiculo): Promise<void> {
  exigir(a, "veiculo.gerenciar");
  if (!uuid(id)) throw new ErroDeRegra("Veículo não encontrado.");
  const v = validarVeiculo(d);
  if (Object.keys(v.erros).length) throw new VeiculoInvalido(v.erros);
  try {
    await comContexto(ctx(a), async (c) => {
      const r = await c.query(
        `update veiculo set placa = $2, tipo = $3, marca = $4, modelo = $5, ano_fabricacao = $6, ano_modelo = $7, renavam = $8, patrimonio = $9,
                situacao = $10, observacao = $11 where id = $1`,
        [id, v.placa, d.tipo, limpo(d.marca), d.modelo.trim(), v.fab, v.mod, v.renavam, limpo(d.patrimonio), d.situacao || "ativo", limpo(d.observacao)]);
      if (!r.rowCount) throw new ErroDeRegra("Veículo não encontrado.");
      // Baixado sai da lotação no mesmo dia.
      if (d.situacao === "baixado") await c.query("update veiculo_lotacao set fim = greatest(inicio, hoje_local()) where veiculo_id = $1 and fim is null", [id]);
    });
  } catch (e) { traduzir(e); }
}

function dataOuHoje(v: string | null | undefined) {
  const d = (v ?? "").trim();
  if (!d) return hoje();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new ErroDeRegra("Data inválida.");
  if (d > hoje()) throw new ErroDeRegra("A data não pode ser futura.");
  return d;
}

/**
 * Lota o veículo num imóvel. A lotação vigente, se houver, termina na véspera do início da nova
 * (o histórico guarda as duas). O banco recusa períodos sobrepostos.
 */
export async function lotarVeiculo(a: Ator, veiculoId: string, d: { imovelId: string; inicio?: string | null; responsavel?: string | null; motivo?: string | null }) {
  exigir(a, "veiculo.gerenciar");
  if (!uuid(veiculoId)) throw new ErroDeRegra("Veículo não encontrado.");
  if (!uuid(d.imovelId)) throw new ErroDeRegra("Escolha o imóvel.");
  const inicio = dataOuHoje(d.inicio);
  try {
    await comContexto(ctx(a), async (c) => {
      const atual = (await c.query(
        "select id, imovel_id, to_char(inicio, 'YYYY-MM-DD') as inicio from veiculo_lotacao where veiculo_id = $1 and fim is null for update", [veiculoId])).rows[0];
      if (atual?.imovel_id === d.imovelId) throw new ErroDeRegra("O veículo já está lotado neste imóvel.");
      if (atual) {
        if (atual.inicio >= inicio) throw new ErroDeRegra(`A lotação atual começou em ${atual.inicio.split("-").reverse().join("/")}. A nova precisa começar depois.`);
        await c.query("update veiculo_lotacao set fim = ($2::date - 1) where id = $1", [atual.id, inicio]);
      }
      await c.query(
        `insert into veiculo_lotacao (orgao_id, veiculo_id, imovel_id, inicio, responsavel, motivo, criado_por) values ($1,$2,$3,$4,$5,$6,$7)`,
        [a.orgaoId, veiculoId, d.imovelId, inicio, limpo(d.responsavel), limpo(d.motivo), a.id]);
    });
  } catch (e) { traduzir(e); }
}

/** Encerra a lotação vigente (o veículo fica sem imóvel). */
export async function encerrarLotacao(a: Ator, veiculoId: string, fim?: string | null) {
  exigir(a, "veiculo.gerenciar");
  if (!uuid(veiculoId)) throw new ErroDeRegra("Veículo não encontrado.");
  const data = dataOuHoje(fim);
  await comContexto(ctx(a), async (c) => {
    const atual = (await c.query("select id, to_char(inicio, 'YYYY-MM-DD') as inicio from veiculo_lotacao where veiculo_id = $1 and fim is null for update", [veiculoId])).rows[0];
    if (!atual) throw new ErroDeRegra("O veículo não tem lotação vigente.");
    if (data < atual.inicio) throw new ErroDeRegra("O fim não pode ser antes do início da lotação.");
    await c.query("update veiculo_lotacao set fim = $2 where id = $1", [atual.id, data]);
  });
}

/** Veículos lotados no imóvel hoje. */
export async function veiculosDoImovel(a: Ator, imovelId: string): Promise<Veiculo[]> {
  if (!pode(a, "veiculo.ver")) return [];
  return listarVeiculos(a, { imovel: imovelId });
}

export type LotacaoEncerrada = {
  id: string; veiculoId: string; placa: string; marca: string | null; modelo: string; inicio: string; fim: string; responsavel: string | null; motivo: string | null;
  /** Onde o veículo está hoje (null: sem lotação). */
  imovelAtualId: string | null; imovelAtualNome: string | null; situacao: SituacaoVeiculo;
};

/** Veículos que já estiveram lotados no imóvel: o período fica guardado quando o veículo muda de lugar. */
export async function lotacoesEncerradasDoImovel(a: Ator, imovelId: string): Promise<LotacaoEncerrada[]> {
  if (!pode(a, "veiculo.ver") || !uuid(imovelId)) return [];
  return comContexto(ctx(a), async (c) => (await c.query(
    `select l.id, v.id as "veiculoId", v.placa, v.marca, v.modelo, to_char(l.inicio, 'YYYY-MM-DD') as inicio, to_char(l.fim, 'YYYY-MM-DD') as fim,
            l.responsavel, l.motivo, atual.imovel_id as "imovelAtualId", i.nome as "imovelAtualNome", v.situacao
       from veiculo_lotacao l join veiculo v on v.id = l.veiculo_id
       left join veiculo_lotacao atual on atual.veiculo_id = v.id and atual.fim is null
       left join imovel i on i.id = atual.imovel_id
      where l.imovel_id = $1 and l.fim is not null
      order by l.fim desc, l.inicio desc limit 100`, [imovelId])).rows as LotacaoEncerrada[]);
}
