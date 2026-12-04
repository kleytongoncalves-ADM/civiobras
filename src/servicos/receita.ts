/**
 * Consulta à base pública do CNPJ (Receita Federal, dados abertos servidos pela BrasilAPI) e ao CEP.
 * Serve para conferir o cadastro do fornecedor: situação do CNPJ, razão social, endereço e quadro de sócios.
 * A Receita publica o CPF dos sócios só em parte (do 4º ao 9º dígito); por isso a conferência do responsável
 * compara o nome completo e esses seis dígitos. CPF de pessoa física não tem consulta pública gratuita.
 * Se o serviço não responder em poucos segundos, o cadastro segue como "não conferido".
 */
import { soDigitos } from "../lib/documento";

const BASE = () => (process.env.RECEITA_API_URL ?? "https://brasilapi.com.br/api").replace(/\/$/, "");
const ESPERA_MS = 5000;

export type Socio = { nome: string; cpfMeio: string | null };
export type DadosCnpj = {
  razaoSocial: string; nomeFantasia: string | null; ativa: boolean; situacao: string; mei: boolean;
  cep: string | null; logradouro: string | null; numero: string | null; complemento: string | null; bairro: string | null;
  cidade: string | null; uf: string | null; socios: Socio[];
};
export type DadosCep = { logradouro: string | null; bairro: string | null; cidade: string | null; uf: string | null };

const cache = new Map<string, { ate: number; valor: unknown }>();

async function buscarJson(caminho: string): Promise<unknown | null | "nao_existe"> {
  const guardado = cache.get(caminho);
  if (guardado && guardado.ate > Date.now()) return guardado.valor;
  try {
    const r = await fetch(`${BASE()}${caminho}`, { signal: AbortSignal.timeout(ESPERA_MS), headers: { accept: "application/json" }, cache: "no-store" });
    if (r.status === 404 || r.status === 400) return "nao_existe";
    if (!r.ok) return null;
    const valor = await r.json();
    cache.set(caminho, { ate: Date.now() + 3600_000, valor });
    if (cache.size > 2000) cache.clear();
    return valor;
  } catch {
    return null;
  }
}

const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Dados do CNPJ na Receita; "nao_existe" quando a Receita não tem o número; null quando o serviço não respondeu. */
export async function consultarCnpj(cnpj: string): Promise<DadosCnpj | "nao_existe" | null> {
  const j = await buscarJson(`/cnpj/v1/${soDigitos(cnpj)}`);
  if (j === null || j === "nao_existe") return j;
  const d = j as Record<string, unknown>;
  const situacao = texto(d.descricao_situacao_cadastral) ?? String(d.situacao_cadastral ?? "");
  const socios = Array.isArray(d.qsa) ? (d.qsa as Record<string, unknown>[]).map((s) => {
    const meio = soDigitos(String(s.cnpj_cpf_do_socio ?? ""));
    return { nome: texto(s.nome_socio) ?? "", cpfMeio: meio.length === 6 ? meio : null };
  }) : [];
  return {
    razaoSocial: texto(d.razao_social) ?? "", nomeFantasia: texto(d.nome_fantasia), situacao,
    ativa: situacao.toUpperCase() === "ATIVA" || d.situacao_cadastral === 2 || d.situacao_cadastral === "2",
    mei: d.opcao_pelo_mei === true,
    cep: soDigitos(String(d.cep ?? "")) ? soDigitos(String(d.cep)).padStart(8, "0").slice(-8) : null, logradouro: [texto(d.descricao_tipo_de_logradouro), texto(d.logradouro)].filter(Boolean).join(" ") || null,
    numero: texto(d.numero), complemento: texto(d.complemento), bairro: texto(d.bairro), cidade: texto(d.municipio), uf: texto(d.uf),
    socios,
  };
}

export async function consultarCep(cep: string): Promise<DadosCep | null> {
  const c = soDigitos(cep);
  if (c.length !== 8) return null;
  const j = await buscarJson(`/cep/v1/${c}`);
  if (!j || j === "nao_existe") return null;
  const d = j as Record<string, unknown>;
  return { logradouro: texto(d.street), bairro: texto(d.neighborhood), cidade: texto(d.city), uf: texto(d.state) };
}

const normalizar = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();

/**
 * O responsável aparece no quadro de sócios? Nome completo igual (sem acentos) e os seis dígitos do meio do CPF.
 * No MEI o quadro vem vazio; quando a razão social traz o CPF do titular, vale o CPF e o nome que estão nela.
 */
export function responsavelNoQuadro(d: DadosCnpj, nome: string, cpf: string): boolean {
  const n = normalizar(nome), c = soDigitos(cpf);
  if (c.length !== 11) return false;
  if (d.socios.some((s) => normalizar(s.nome) === n && s.cpfMeio === c.slice(3, 9))) return true;
  return cpfDaRazaoSocial(d) === c && normalizar(d.razaoSocial.replace(/\d/g, "")) === n;
}

/** CPF que a razão social do MEI traz (ex.: "JOAO DA SILVA 12345678909"); null quando não traz. */
export function cpfDaRazaoSocial(d: Pick<DadosCnpj, "razaoSocial" | "mei">): string | null {
  if (!d.mei) return null;
  const m = d.razaoSocial.match(/(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\s*$/);
  return m ? soDigitos(m[1]) : null;
}
