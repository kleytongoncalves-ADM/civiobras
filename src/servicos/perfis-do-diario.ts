import { ErroDeRegra } from "../lib/db";
import { perfisDe, pode, type Quem } from "./permissoes";
import { PERFIS, ROTULO_PERFIL, type Perfil } from "./rotulos";

/**
 * Quem preenche o diário de obra e quem dá o visto, por obra.
 * Obra sem configuração segue o padrão do sistema (a matriz de permissões). A assinatura do diário não entra aqui.
 */
export type PapelNoDiario = "preenchem" | "visto";
export type PerfisDoDiario = { preenchem: Perfil[]; visto: Perfil[] };

/** Só quem já consulta o diário pode ser marcado. */
export const PERFIS_DO_DIARIO: Perfil[] = PERFIS.filter((p) => perfisDe("diario.ver").includes(p));
export const PADRAO_DO_DIARIO: PerfisDoDiario = { preenchem: perfisDe("diario.lancar"), visto: perfisDe("diario.visto") };
/** A direção sempre preenche e dá o visto. */
export const PERFIL_FIXO: Perfil = "direcao";

const ordenar = (lista: Perfil[]) => PERFIS.filter((p) => lista.includes(p));
const iguais = (a: Perfil[], b: Perfil[]) => a.length === b.length && ordenar(a).every((p, i) => p === ordenar(b)[i]);

export function ehPadraoDoDiario(cfg: PerfisDoDiario | null | undefined): boolean {
  return !cfg || (iguais(cfg.preenchem, PADRAO_DO_DIARIO.preenchem) && iguais(cfg.visto, PADRAO_DO_DIARIO.visto));
}

/** A pessoa preenche (ou dá o visto) no diário desta obra? Sem configuração, vale a matriz de permissões. */
export function podeNoDiario(quem: Quem, cfg: PerfisDoDiario | null | undefined, papel: PapelNoDiario): boolean {
  if (quem.administrador || quem.perfil === PERFIL_FIXO) return true;
  if (!cfg) return pode(quem, papel === "preenchem" ? "diario.lancar" : "diario.visto");
  return cfg[papel].includes(quem.perfil);
}

/** Só a direção ou um administrador altera a configuração. */
export function podeConfigurarDiario(quem: Quem): boolean {
  return quem.administrador || quem.perfil === PERFIL_FIXO;
}

/** Confere a escolha e devolve as duas listas na ordem dos perfis, com a direção sempre presente. */
export function conferirPerfisDoDiario(d: { preenchem: readonly string[]; visto: readonly string[] }): PerfisDoDiario {
  const ler = (lista: readonly string[], papel: string): Perfil[] => {
    const fora = lista.filter((p) => !(PERFIS_DO_DIARIO as string[]).includes(p));
    if (fora.length) {
      const nome = ROTULO_PERFIL[fora[0] as Perfil];
      throw new ErroDeRegra(nome ? `O perfil ${nome} não consulta o diário de obra e não pode ser marcado para ${papel}.` : "Perfil inválido.");
    }
    return ordenar([...new Set([PERFIL_FIXO, ...(lista as Perfil[])])]);
  };
  // A direção conta sozinha: as duas listas nunca ficam vazias.
  return { preenchem: ler(d.preenchem, "preencher"), visto: ler(d.visto, "dar o visto") };
}

/** "direção, engenheiro e fiscal": lista para frases da tela. */
export function nomesDosPerfis(lista: Perfil[]): string {
  const nomes = ordenar(lista).map((p) => ROTULO_PERFIL[p]);
  return nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}
