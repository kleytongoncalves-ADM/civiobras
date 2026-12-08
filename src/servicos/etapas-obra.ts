/**
 * Etapas da obra: um só jeito de nomear e ordenar as etapas no orçamento, no modo construção e no assistente.
 * - A classificação da fonte (classe SINAPI, categoria SCO, grupo SICRO) não muda com a etapa.
 * - O grupo do catálogo (assunto) sugere a etapa; a pessoa confirma ou troca.
 * - A sequência usual entre etapas sugere as predecessoras do prazo estimado, sem sobrescrever o que foi digitado.
 */
import { SEQUENCIA as SEQUENCIA_DO_ESTUDO } from "./planta/cronograma";

/** Etapas na ordem usual de execução. Os nomes são os mesmos que o modo construção gera. */
export const ETAPAS_DA_OBRA = [
  "Administração local", "Serviços preliminares", "Demolições e remoções", "Movimento de terra", "Fundações", "Estrutura",
  "Paredes e vedações", "Muros e fechamentos", "Cobertura", "Impermeabilização", "Instalações hidrossanitárias", "Rede de água",
  "Rede de esgoto", "Ligações prediais", "Drenagem", "Instalações elétricas", "Incêndio e gás", "Climatização", "Revestimentos",
  "Esquadrias", "Pisos", "Pintura", "Louças e metais", "Piscinas", "Pavimentação", "Sinalização", "Iluminação pública",
  "Urbanização", "Obras de arte especiais", "Ensaios e comissionamento", "Transporte", "Equipamentos", "Limpeza e entrega",
] as const;
export type EtapaDaObra = (typeof ETAPAS_DA_OBRA)[number];

/** Etapa sugerida para cada grupo do catálogo (assunto da migração 020). */
export const ETAPA_DO_ASSUNTO: Record<string, EtapaDaObra> = {
  "servicos-preliminares": "Serviços preliminares", demolicoes: "Demolições e remoções", "movimento-terra": "Movimento de terra",
  fundacoes: "Fundações", estrutura: "Estrutura", alvenaria: "Paredes e vedações", cobertura: "Cobertura",
  impermeabilizacao: "Impermeabilização", revestimentos: "Revestimentos", pisos: "Pisos", esquadrias: "Esquadrias", pintura: "Pintura",
  hidrossanitarias: "Instalações hidrossanitárias", eletricas: "Instalações elétricas", "incendio-gas": "Incêndio e gás",
  climatizacao: "Climatização", drenagem: "Drenagem", pavimentacao: "Pavimentação", urbanizacao: "Urbanização",
  sinalizacao: "Sinalização", "iluminacao-publica": "Iluminação pública", "obras-especiais": "Obras de arte especiais",
  transporte: "Transporte", equipamentos: "Equipamentos", complementares: "Limpeza e entrega", administracao: "Administração local",
};

/**
 * Nomes que já existem em orçamentos e estudos e que equivalem a uma etapa da lista: os nomes antigos dos
 * assuntos (a etapa nova recebia o nome do assunto) e os das disciplinas do Catálogo das bases.
 */
const SINONIMOS: Record<string, EtapaDaObra> = {
  "servicos preliminares e canteiro": "Serviços preliminares", "alvenaria e vedacoes": "Paredes e vedações",
  "fundacoes e contencoes": "Fundações", "impermeabilizacao e isolamento": "Impermeabilização", "revestimentos e forros": "Revestimentos",
  "esquadrias e vidros": "Esquadrias", "instalacoes eletricas e logica": "Instalações elétricas", "drenagem e redes enterradas": "Drenagem",
  "paisagismo e urbanizacao": "Urbanização", "sinalizacao viaria": "Sinalização", "obras de arte, tuneis e ferrovias": "Obras de arte especiais",
  "transporte, carga e descarga": "Transporte", "equipamentos e locacoes": "Equipamentos", "servicos complementares e limpeza": "Limpeza e entrega",
  "administracao local e apoio tecnico": "Administração local", "administracao e apoio": "Administração local", iluminacao: "Iluminação pública",
  "area externa": "Urbanização", "demolicoes": "Demolições e remoções",
  // Etapas dos tipos de obra com projeto estrutural (ponte, passarela, reservatório, recuperação).
  superestrutura: "Obras de arte especiais", mesoestrutura: "Obras de arte especiais", "fundacoes da ponte": "Obras de arte especiais",
  "acabamentos da ponte": "Obras de arte especiais", "acabamentos da passarela": "Obras de arte especiais",
  reservatorios: "Instalações hidrossanitárias", "recuperacao estrutural": "Estrutura",
};

const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const PELO_NOME = new Map<string, EtapaDaObra>([
  ...ETAPAS_DA_OBRA.map((e) => [normalizar(e), e] as [string, EtapaDaObra]),
  ...Object.entries(SINONIMOS),
]);

/** Etapa da lista que corresponde a um nome digitado ou antigo; o sufixo de pavimento (" · Superior") é ignorado. */
export function etapaCanonica(nome: string): EtapaDaObra | null {
  const semAndar = nome.split(" · ")[0];
  return PELO_NOME.get(normalizar(semAndar)) ?? null;
}

/** Duas etapas são a mesma quando têm o mesmo nome ou equivalem à mesma etapa da lista. */
export function mesmaEtapa(a: string, b: string) {
  if (normalizar(a) === normalizar(b)) return true;
  // Etapas por pavimento ("Pintura · Superior") só equivalem dentro do mesmo pavimento.
  const andar = (t: string) => normalizar(t.split(" · ").slice(1).join(" · "));
  if (andar(a) !== andar(b)) return false;
  const x = etapaCanonica(a);
  return x != null && x === etapaCanonica(b);
}

/** Etapa sugerida para um serviço escolhido num grupo do catálogo; sem grupo, a de nome dado (ou nenhuma). */
export function etapaSugerida(assuntoId: string | null | undefined, nomeDoGrupo?: string | null): string | null {
  if (assuntoId && ETAPA_DO_ASSUNTO[assuntoId]) return ETAPA_DO_ASSUNTO[assuntoId];
  return nomeDoGrupo ? etapaCanonica(nomeDoGrupo) ?? nomeDoGrupo : null;
}

/** Etapa existente do orçamento que corresponde à sugerida. */
export function etapaExistente<T extends { nome: string }>(etapas: T[], sugerida: string | null): T | undefined {
  return sugerida ? etapas.find((e) => mesmaEtapa(e.nome, sugerida)) : undefined;
}

/**
 * Sequência usual: etapas que precisam terminar antes de cada uma começar. Parte da sequência do modo
 * construção e completa com as etapas que só aparecem no orçamento.
 */
export const SEQUENCIA: Record<string, string[]> = {
  ...SEQUENCIA_DO_ESTUDO,
  "Administração local": [],
  "Serviços preliminares": [],
  "Demolições e remoções": ["Serviços preliminares"],
  "Movimento de terra": ["Serviços preliminares", "Demolições e remoções"],
  "Instalações hidrossanitárias": ["Paredes e vedações"],
  "Rede de água": ["Movimento de terra"],
  "Rede de esgoto": ["Movimento de terra"],
  "Ligações prediais": ["Rede de água", "Rede de esgoto", "Instalações hidrossanitárias"],
  "Incêndio e gás": ["Paredes e vedações"],
  "Climatização": ["Paredes e vedações"],
  "Revestimentos": [...(SEQUENCIA_DO_ESTUDO["Revestimentos"] ?? []), "Instalações hidrossanitárias"],
  "Piscinas": ["Movimento de terra"],
  "Sinalização": ["Pavimentação"],
  "Iluminação pública": ["Movimento de terra"],
  "Urbanização": ["Pavimentação"],
  "Obras de arte especiais": ["Fundações"],
  "Ensaios e comissionamento": ["Instalações hidrossanitárias", "Instalações elétricas", "Rede de água", "Rede de esgoto"],
  "Limpeza e entrega": ["Pintura", "Louças e metais", "Pavimentação", "Urbanização"],
};

/**
 * Predecessoras sugeridas para as etapas de um orçamento, pela sequência usual. Quando a etapa anterior não
 * existe no orçamento, herda as dela. Etapas sem regra (nome próprio) e as que correm a obra inteira
 * (administração, transporte, equipamentos) ficam sem sugestão.
 */
export function sugerirSequencia(etapas: { ordem: number; nome: string }[]): Map<number, number[]> {
  const porCanonica = new Map<string, number>();
  for (const e of etapas) {
    const c = etapaCanonica(e.nome);
    if (c && !porCanonica.has(c)) porCanonica.set(c, e.ordem);
  }
  const preds = (etapa: string, visto = new Set<string>()): number[] => {
    const r = new Set<number>();
    for (const p of SEQUENCIA[etapa] ?? []) {
      if (visto.has(p)) continue;
      visto.add(p);
      const ordem = porCanonica.get(p);
      if (ordem != null) r.add(ordem);
      else preds(p, visto).forEach((x) => r.add(x));
    }
    return [...r];
  };
  const todas = new Map<number, number[]>();
  for (const e of etapas) {
    const c = etapaCanonica(e.nome);
    if (!c) continue;
    const lista = preds(c).filter((o) => o !== e.ordem);
    // Só a etapa "dona" do nome recebe a sugestão; uma segunda etapa com o mesmo nome fica como está.
    if (lista.length && porCanonica.get(c) === e.ordem) todas.set(e.ordem, lista);
  }
  // Tira a predecessora que já vem por outra (pintura depende do revestimento, que já depende das paredes).
  const antes = (o: number, visto = new Set<number>()): Set<number> => {
    for (const p of todas.get(o) ?? []) if (!visto.has(p)) { visto.add(p); antes(p, visto); }
    return visto;
  };
  const saida = new Map<number, number[]>();
  for (const [o, lista] of todas) {
    const diretas = lista.filter((p) => !lista.some((q) => q !== p && antes(q).has(p)));
    saida.set(o, diretas.sort((x, y) => x - y));
  }
  return saida;
}
