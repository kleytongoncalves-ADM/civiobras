/**
 * Catálogo do modo construção: o que se desenha, como se desenha, quais propriedades tem
 * e quais serviços gera. Cada regra aponta a composição da base (código SINAPI) e a medida que a alimenta.
 * Um mesmo desenho pode gerar vários serviços, cada um com a sua memória de cálculo.
 */

import { CONJUNTOS } from "./conjuntos";

export type TipoEstudo = "edificacao" | "reforma" | "urbanizacao" | "drenagem" | "manutencao" | "livre";
export const TIPOS_ESTUDO: TipoEstudo[] = ["edificacao", "reforma", "manutencao", "urbanizacao", "drenagem", "livre"];
export const ROTULO_TIPO_ESTUDO: Record<TipoEstudo, string> = {
  edificacao: "Edificação nova",
  reforma: "Reforma interna",
  urbanizacao: "Urbanização",
  drenagem: "Drenagem",
  manutencao: "Manutenção",
  livre: "Construção livre",
};
/** O que cada tipo de obra cobre: aparece no cadastro do estudo para a escolha ficar clara. */
export const DESCRICAO_TIPO_ESTUDO: Record<TipoEstudo, string> = {
  edificacao: "Casa ou prédio do zero: terreno, fundação, paredes, aberturas, pisos, telhado e área externa.",
  reforma: "Dentro de um imóvel existente: demolir e levantar paredes, trocar portas, janelas, pisos, louças e acabamentos.",
  manutencao: "Conservação do que já existe: pintura, revestimento, impermeabilização, telhado, calçada e drenagem.",
  urbanizacao: "Espaço público: calçadas, meio-fio, praças, jardins, muros, rampas e drenagem da via.",
  drenagem: "Redes de águas pluviais: vala, tubos, caixas de passagem e recomposição do pavimento.",
  livre: "Sem restrição: todos os itens do catálogo, para estudos que misturam tipos de obra.",
};
/** Tipo de obra do cadastro quando o estudo vira obra. */
export const TIPO_OBRA_DO_ESTUDO: Record<TipoEstudo, "edificacao" | "reforma" | "urbanizacao" | "saneamento"> = {
  edificacao: "edificacao", reforma: "reforma", urbanizacao: "urbanizacao", drenagem: "saneamento", manutencao: "reforma", livre: "edificacao",
};

/** Como o elemento é desenhado no terreno. */
export type Desenho = "linha" | "area" | "encaixe" | "face" | "percurso" | "ponto";
export const ROTULO_DESENHO: Record<Desenho, string> = {
  linha: "Traçado: reta, arco ou composto",
  area: "Área: retângulo, contorno ou área fechada",
  encaixe: "Encaixe na parede",
  face: "Face da parede",
  percurso: "Percurso por pontos e curvas",
  ponto: "Posicionar e girar",
};

export type Situacao = "executar" | "existente" | "remover" | "substituir";
export const SITUACOES: Situacao[] = ["executar", "existente", "remover", "substituir"];
export const ROTULO_SITUACAO: Record<Situacao, string> = {
  executar: "A executar",
  existente: "Existente a manter",
  remover: "A remover",
  substituir: "A substituir",
};

/** Medidas que o motor de quantitativos sabe calcular. */
export type Medida =
  | "areaParede" | "areaFaces" | "areaFacesInternas" | "areaFacesExternas" | "areaFacesPintadas" | "areaFacesLatex" | "areaFacesTextura" | "comprimento" | "comprimentoReto" | "comprimentoCurvo" | "volumeParede"
  | "vaos" | "areaOitao" | "areaVao" | "larguraVao" | "areaFace"
  | "area" | "perimetro" | "volume" | "perimetroReto" | "perimetroCurvo"
  | "valaVolume" | "reaterroVolume" | "unidade"
  | "areaTelhado" | "cumeeira" | "beiral" | "rincao" | "areaPlaca"
  | "peitorilJanela" | "areaExposta"
  | "volumeEscada" | "alturaEscada" | "acoEscadaHelicoidal" | "areaDegraus" | "corrimaoEscada" | "areaGuardaCorpo"
  | "areaRampa" | "corrimaoRampa"
  | "condutorPluvial" | "rufoEncosto"
  | "tomadas" | "interruptores" | "pontosLuz" | "caixas4x2" | "eletroduto" | "caboEletrico"
  | "volumeConcreto" | "areaForma" | "acoLongitudinal" | "acoEstribo" | "escavacaoVolume"
  | "piscinaEscavacao" | "piscinaSuperficie" | "piscinaConcreto" | "piscinaTubos" | "piscinaForma" | "piscinaAco"
  | "volumeRevestimento" | "volumeBase" | "volumeSubbase" | "transporteCbuq"
  /** Obras de arte especiais e recuperação estrutural (oae.ts). */
  | `oae:${string}`;

export type Regra = {
  chave: string;
  nome: string;
  unidade: "M" | "M2" | "M3" | "UN" | "KG" | "TXKM" | "DM3";
  medida: Medida;
  /** Código da composição; quando depende de uma propriedade, usa `porOpcao`. */
  codigo?: string;
  porOpcao?: { prop: string; codigos: Record<string, string> };
  /** Para propriedades numéricas: a primeira faixa cujo limite `ate` cobre o valor; acima de todas, vale a última. */
  porFaixa?: { prop: string; faixas: { ate: number; codigo: string }[] };
  etapa: string;
  /** Em que situação a regra vale: execução (padrão) ou remoção. */
  quando?: "executar" | "remover";
  /** Só vale quando a propriedade tem um destes valores. */
  se?: { prop: string; valores: string[] } | { prop: string; valores: string[] }[];
};

export type Propriedade = {
  chave: string;
  nome: string;
  tipo: "numero" | "opcao" | "cor";
  unidade?: string;
  padrao: number | string;
  opcoes?: { valor: string; nome: string }[];
  min?: number; max?: number; passo?: number;
};

export type ItemCatalogo = {
  id: string;
  nome: string;
  grupo: string;
  desenho: Desenho;
  tipos: TipoEstudo[];
  cor: string;
  props: Propriedade[];
  regras: Regra[];
  /** Campos que nascem "a confirmar" ao desenhar: o padrão é só uma estimativa e os serviços que dependem dele esperam. */
  confirmarAoCriar?: string[];
  /** Para encaixes: em quais itens ele entra. */
  hospedeiros?: string[];
  /** Medida principal mostrada no cursor. */
  principal: Medida;
  /** Gerado pelo sistema a partir do desenho (estrutura, laje e cobertura automáticas): não aparece na paleta. */
  automatico?: boolean;
  /** Ambiente pronto: ao desenhar, vira vários elementos comuns. */
  conjunto?: boolean;
};

const TODOS: TipoEstudo[] = [...TIPOS_ESTUDO];
const PREDIAL: TipoEstudo[] = ["edificacao", "reforma", "manutencao"];
const URBANO: TipoEstudo[] = ["urbanizacao", "drenagem", "manutencao"];

const altura = (padrao: number): Propriedade => ({ chave: "altura", nome: "Altura", tipo: "numero", unidade: "m", padrao, min: 0.1, max: 12, passo: 0.05 });
const espessura = (padrao: number): Propriedade => ({ chave: "espessura", nome: "Espessura", tipo: "numero", unidade: "m", padrao, min: 0.05, max: 0.6, passo: 0.01 });
/** Materiais de alvenaria do muro: só eles levam chapisco, massa e pintura (pré-moldado e gabião ficam aparentes). */
const ALVENARIA_MURO = ["ceramico", "tijolo", "concreto", "estrutural", "estruturalCeramico"];
/** Acabamento escolhido para cada face do muro, independente da outra. */
const acabamentoMuro = (face: "A" | "B"): Propriedade => ({
  chave: `acabamento${face}`, nome: `Acabamento da face ${face}`, tipo: "opcao", padrao: "massa", opcoes: [
    { valor: "bruto", nome: "Aparente" }, { valor: "massa", nome: "Massa única" },
    { valor: "latex", nome: "Massa e látex" }, { valor: "textura", nome: "Massa e textura" },
  ] });
const profundidade = (padrao: number): Propriedade => ({ chave: "profundidade", nome: "Profundidade", tipo: "numero", unidade: "m", padrao, min: 0.02, max: 6, passo: 0.01 });
const criterioVaos: Propriedade = {
  chave: "vaos", nome: "Desconto de vãos", tipo: "opcao", padrao: "integral",
  opcoes: [{ valor: "integral", nome: "Desconta o vão inteiro" }, { valor: "acima2", nome: "Desconta o que passar de 2 m²" }, { valor: "nenhum", nome: "Não desconta" }],
};

/** Seções de sarjeta da SINAPI: base × altura em cm. */
export const SARJETAS: [string, string][] = [["30x15", "30 × 15 cm"], ["45x15", "45 × 15 cm"], ["60x15", "60 × 15 cm"], ["30x10", "30 × 10 cm"]];
/** Placas de sinalização vertical (CTB) e a área da chapa. */
export const PLACAS: Record<string, { nome: string; area: number }> = {
  r1: { nome: "Parada obrigatória R-1, octogonal 60 cm", area: 0.298 },
  circular: { nome: "Regulamentação, circular Ø 60 cm", area: 0.283 },
  advertencia: { nome: "Advertência, quadrada 60 cm", area: 0.36 },
  indicacao: { nome: "Indicação, retangular 100 × 50 cm", area: 0.5 },
};

/**
 * Poste de iluminação: composição completa da SINAPI quando a Caixa publica o preço no RJ (reto engastado 7 e 9 m,
 * curvo simples flangeado 7 e 9 m, curvo engastado 9 m, duplo 9 m). Nas demais combinações o poste é montado com
 * as composições da SCO-Rio (padrão RIOLUZ): poste reto de aço, assentamento ou base flangeada com fundação e,
 * no curvo, braço curvo de 1,77 m com a colocação.
 */
const POSTE = (tipos: string[], alturas: string[], fixacao?: string) => [
  { prop: "tipo", valores: tipos }, { prop: "altura", valores: alturas }, ...(fixacao ? [{ prop: "fixacao", valores: [fixacao] }] : []),
];
const IP = "Iluminação pública";
const REGRAS_POSTE: Regra[] = [
  { chave: "poste_reto_engastado", nome: "Poste de aço cônico contínuo reto, engastado, fornecimento e instalação", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["reto"], ["7", "9"], "engastado"), porOpcao: { prop: "altura", codigos: { "7": "105953", "9": "105955" } } },
  { chave: "poste_simples_flangeado", nome: "Poste de aço cônico contínuo curvo simples, flangeado, fornecimento e instalação", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["7", "9"], "flangeado"), porOpcao: { prop: "altura", codigos: { "7": "105958", "9": "100620" } } },
  { chave: "poste_simples_engastado", nome: "Poste de aço cônico contínuo curvo simples, engastado, fornecimento e instalação", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["9"], "engastado"), codigo: "100622" },
  { chave: "poste_duplo", nome: "Poste de aço cônico contínuo curvo duplo, fornecimento e instalação", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["duplo"], ["9"]), porOpcao: { prop: "fixacao", codigos: { engastado: "100623", flangeado: "100621" } } },
  // Montagem pela SCO-Rio: fornecimento do poste reto.
  { chave: "poste_fornecimento", nome: "Poste de aço reto cônico contínuo, sem sapata (fornecimento)", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["reto", "simples", "duplo"], ["6"]), codigo: "sco:IP 04.10.0450" },
  { chave: "poste_fornecimento_reto", nome: "Poste de aço reto cônico contínuo, sem sapata (fornecimento)", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["reto"], ["7", "9"], "flangeado"), porOpcao: { prop: "altura", codigos: { "7": "sco:IP 04.10.0500", "9": "sco:IP 04.10.0700" } } },
  { chave: "poste_fornecimento_curvo", nome: "Poste de aço reto cônico contínuo, sem sapata (fornecimento)", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["7"], "engastado"), codigo: "sco:IP 04.10.0500" },
  { chave: "poste_fornecimento_duplo", nome: "Poste de aço reto cônico contínuo, sem sapata (fornecimento)", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["duplo"], ["7"]), codigo: "sco:IP 04.10.0500" },
  // Assentamento engastado no solo.
  { chave: "assentamento", nome: "Assentamento do poste engastado no solo", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples", "duplo"], ["6", "7"], "engastado"), porOpcao: { prop: "altura", codigos: { "6": "sco:IP 04.25.0150", "7": "sco:IP 04.25.0200" } } },
  { chave: "assentamento_reto", nome: "Assentamento do poste engastado no solo", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["reto"], ["6"], "engastado"), codigo: "sco:IP 04.25.0150" },
  // Base flangeada: assentamento com chumbadores e fundação pré-moldada.
  { chave: "flange_reto", nome: "Assentamento do poste flangeado em fundação de concreto", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["reto"], ["6", "7", "9"], "flangeado"), porOpcao: { prop: "altura", codigos: { "6": "sco:IP 04.30.0200", "7": "sco:IP 04.30.0250", "9": "sco:IP 04.30.0250" } } },
  { chave: "fundacao_reto", nome: "Fundação de concreto pré-moldado com chumbadores para poste", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["reto"], ["6", "7", "9"], "flangeado"), porOpcao: { prop: "altura", codigos: { "6": "sco:IP 04.35.0100", "7": "sco:IP 04.35.0150", "9": "sco:IP 04.35.0150" } } },
  { chave: "flange_curvo", nome: "Assentamento do poste flangeado em fundação de concreto", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["6"], "flangeado"), codigo: "sco:IP 04.30.0200" },
  { chave: "fundacao_curvo", nome: "Fundação de concreto pré-moldado com chumbadores para poste", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["6"], "flangeado"), codigo: "sco:IP 04.35.0100" },
  { chave: "flange_duplo", nome: "Assentamento do poste flangeado em fundação de concreto", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["duplo"], ["6", "7"], "flangeado"), porOpcao: { prop: "altura", codigos: { "6": "sco:IP 04.30.0200", "7": "sco:IP 04.30.0250" } } },
  { chave: "fundacao_duplo", nome: "Fundação de concreto pré-moldado com chumbadores para poste", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["duplo"], ["6", "7"], "flangeado"), porOpcao: { prop: "altura", codigos: { "6": "sco:IP 04.35.0100", "7": "sco:IP 04.35.0150" } } },
  // Braço curvo de 1,77 m e colocação (no duplo, dois).
  { chave: "braco_curvo", nome: "Braço curvo de aço galvanizado, 1,77 m de projeção (fornecimento)", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["6"]), codigo: "sco:IP 04.50.0506" },
  { chave: "braco_curvo7", nome: "Braço curvo de aço galvanizado, 1,77 m de projeção (fornecimento)", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["7"], "engastado"), codigo: "sco:IP 04.50.0506" },
  { chave: "braco_duplo", nome: "Braços curvos de aço galvanizado, 1,77 m de projeção (fornecimento)", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["duplo"], ["6", "7"]), codigo: "sco:IP 04.50.0506" },
  { chave: "braco_duplo2", nome: "Segundo braço curvo de aço galvanizado (fornecimento)", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["duplo"], ["6", "7"]), codigo: "sco:IP 04.50.0506" },
  { chave: "colocacao", nome: "Colocação do braço no poste", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["6"]), codigo: "sco:IP 04.55.0150" },
  { chave: "colocacao7", nome: "Colocação do braço no poste", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["simples"], ["7"], "engastado"), codigo: "sco:IP 04.55.0150" },
  { chave: "colocacao_duplo", nome: "Colocação do braço no poste", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["duplo"], ["6", "7"]), codigo: "sco:IP 04.55.0150" },
  { chave: "colocacao_duplo2", nome: "Colocação do segundo braço no poste", unidade: "UN", medida: "unidade", etapa: IP, se: POSTE(["duplo"], ["6", "7"]), codigo: "sco:IP 04.55.0150" },
  { chave: "braco", nome: "Braço de aço galvanizado de 1,50 m para poste metálico", unidade: "UN", medida: "unidade", codigo: "101637", etapa: IP, se: { prop: "tipo", valores: ["reto"] } },
];

export const CATALOGO: ItemCatalogo[] = [
  // ----------------------------------------------------------------- vedações
  {
    id: "parede", nome: "Parede", grupo: "Paredes e vedações", desenho: "linha", tipos: PREDIAL, cor: "#9a5b3c", principal: "areaParede",
    props: [
      { chave: "material", nome: "Material", tipo: "opcao", padrao: "bloco", opcoes: [{ valor: "bloco", nome: "Bloco cerâmico 9 cm" }, { valor: "drywall", nome: "Drywall" }] },
      altura(2.8), espessura(0.15), criterioVaos,
      { chave: "revestir", nome: "Chapisco e massa", tipo: "opcao", padrao: "2", opcoes: [{ valor: "2", nome: "Nas duas faces" }, { valor: "1", nome: "Só na face A" }, { valor: "0", nome: "Sem revestimento" }] },
    ],
    regras: [
      { chave: "alvenaria", nome: "Alvenaria de vedação", unidade: "M2", medida: "areaParede", codigo: "103328", etapa: "Paredes e vedações", se: { prop: "material", valores: ["bloco"] } },
      { chave: "drywall", nome: "Parede de drywall", unidade: "M2", medida: "areaParede", codigo: "96360", etapa: "Paredes e vedações", se: { prop: "material", valores: ["drywall"] } },
      // Face voltada para um cômodo desenhado leva o revestimento interno; a que dá para fora, o de fachada.
      { chave: "chapisco", nome: "Chapisco interno", unidade: "M2", medida: "areaFacesInternas", codigo: "87878", etapa: "Revestimentos", se: { prop: "material", valores: ["bloco"] } },
      { chave: "massa", nome: "Massa única interna", unidade: "M2", medida: "areaFacesInternas", codigo: "104959", etapa: "Revestimentos", se: { prop: "material", valores: ["bloco"] } },
      { chave: "chapiscoFachada", nome: "Chapisco de fachada", unidade: "M2", medida: "areaFacesExternas", codigo: "87904", etapa: "Revestimentos", se: { prop: "material", valores: ["bloco"] } },
      { chave: "massaFachada", nome: "Emboço de fachada (25 mm)", unidade: "M2", medida: "areaFacesExternas", codigo: "87777", etapa: "Revestimentos", se: { prop: "material", valores: ["bloco"] } },
      { chave: "demolicao", nome: "Demolição de alvenaria", unidade: "M3", medida: "volumeParede", codigo: "97622", etapa: "Demolições e remoções", quando: "remover" },
    ],
  },
  {
    id: "muro", nome: "Muro", grupo: "Paredes e vedações", desenho: "linha", tipos: TODOS, cor: "#7d4a33", principal: "areaParede",
    props: [{ chave: "material", nome: "Material do muro", tipo: "opcao", padrao: "ceramico", opcoes: [
      { valor: "ceramico", nome: "Bloco cerâmico de vedação" }, { valor: "tijolo", nome: "Tijolo maciço" }, { valor: "concreto", nome: "Bloco de concreto de vedação" },
      { valor: "estrutural", nome: "Bloco de concreto estrutural 14 cm" }, { valor: "estruturalCeramico", nome: "Bloco cerâmico estrutural 14 cm" },
      { valor: "premoldado", nome: "Blocos segmentais pré-moldados (SICRO)" }, { valor: "gabiao", nome: "Gabião de pedra rachão" }] }, altura(2.0), espessura(0.15), acabamentoMuro("A"), acabamentoMuro("B")],
    regras: [
      { chave: "alvenaria", nome: "Alvenaria do muro", unidade: "M2", medida: "areaParede", codigo: "103328", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["ceramico"] } },
      { chave: "tijolo", nome: "Muro de tijolo maciço", unidade: "M2", medida: "areaParede", codigo: "101159", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["tijolo"] } },
      { chave: "concreto", nome: "Muro de bloco de concreto", unidade: "M2", medida: "areaParede", porFaixa: { prop: "espessura", faixas: [{ ate: 0.115, codigo: "103316" }, { ate: 0.165, codigo: "103318" }, { ate: 9, codigo: "103320" }] }, etapa: "Muros e fechamentos", se: { prop: "material", valores: ["concreto"] } },
      // Muro fica ao tempo: chapisco e emboço de pano cego externo.
      { chave: "estrutural", nome: "Muro de bloco de concreto estrutural 14 × 19 × 39 cm, fbk 4,5 MPa", unidade: "M2", medida: "areaParede", codigo: "89453", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["estrutural"] } },
      { chave: "estruturalCeramico", nome: "Muro de bloco cerâmico estrutural 14 × 19 × 39 cm, fbk 6 MPa", unidade: "M2", medida: "areaParede", codigo: "89282", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["estruturalCeramico"] } },
      { chave: "premoldado", nome: "Muro em blocos segmentais pré-moldados, até 4 m", unidade: "M2", medida: "areaParede", codigo: "sicro:1505930", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["premoldado"] } },
      { chave: "gabiao", nome: "Muro de gabião com pedra rachão", unidade: "M3", medida: "volumeParede", codigo: "92743", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["gabiao"] } },
      { chave: "chapisco", nome: "Chapisco externo", unidade: "M2", medida: "areaFaces", codigo: "87893", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["ceramico", "tijolo", "concreto", "estrutural", "estruturalCeramico"] } },
      { chave: "massa", nome: "Emboço externo (25 mm)", unidade: "M2", medida: "areaFaces", codigo: "87794", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["ceramico", "tijolo", "concreto", "estrutural", "estruturalCeramico"] } },
      { chave: "selador", nome: "Fundo selador nas faces pintadas", unidade: "M2", medida: "areaFacesPintadas", codigo: "88485", etapa: "Pintura", se: { prop: "material", valores: ALVENARIA_MURO } },
      { chave: "latex", nome: "Pintura látex acrílica", unidade: "M2", medida: "areaFacesLatex", codigo: "104642", etapa: "Pintura", se: { prop: "material", valores: ALVENARIA_MURO } },
      { chave: "textura", nome: "Textura acrílica", unidade: "M2", medida: "areaFacesTextura", codigo: "95305", etapa: "Pintura", se: { prop: "material", valores: ALVENARIA_MURO } },
      { chave: "demolicao", nome: "Demolição do muro", unidade: "M3", medida: "volumeParede", codigo: "97622", etapa: "Demolições e remoções", quando: "remover" },
    ],
  },
  {
    id: "cerca", nome: "Cerca de tela", grupo: "Paredes e vedações", desenho: "linha", tipos: URBANO.concat("edificacao"), cor: "#5f6b73", principal: "comprimento",
    props: [{ chave: "material", nome: "Material dos mourões", tipo: "opcao", padrao: "concreto", opcoes: [{ valor: "concreto", nome: "Concreto" }, { valor: "aco", nome: "Aço galvanizado" }] }, altura(2.0)],
    regras: [{ chave: "alambrado", nome: "Alambrado com mourões de concreto", unidade: "M", medida: "comprimento", codigo: "98522", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["concreto"] } },
      { chave: "alambrado_aco", nome: "Alambrado em tubos de aço galvanizado", unidade: "M2", medida: "areaParede", codigo: "102362", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["aco"] } }],
  },
  {
    id: "guia", nome: "Meio-fio (guia)", grupo: "Pavimentação", desenho: "linha", tipos: URBANO.concat("edificacao"), cor: "#8c8c8c", principal: "comprimento",
    props: [{ chave: "material", nome: "Material da guia", tipo: "opcao", padrao: "cimento", opcoes: [{ valor: "cimento", nome: "Concreto pré-moldado" }] },
      { chave: "sarjeta", nome: "Sarjeta", tipo: "opcao", padrao: "nenhuma", opcoes: [{ valor: "nenhuma", nome: "Sem sarjeta" }, ...SARJETAS.map(([v, n]) => ({ valor: v, nome: n }))] },
      { chave: "ladoSarjeta", nome: "Lado da sarjeta", tipo: "opcao", padrao: "auto", opcoes: [{ valor: "auto", nome: "Do lado da pista" }, { valor: "A", nome: "Face A" }, { valor: "B", nome: "Face B" }] }],
    regras: [
      { chave: "reta", nome: "Guia reta", unidade: "M", medida: "comprimentoReto", codigo: "94273", etapa: "Pavimentação", se: { prop: "material", valores: ["cimento"] } },
      { chave: "curva", nome: "Guia curva", unidade: "M", medida: "comprimentoCurvo", codigo: "94274", etapa: "Pavimentação", se: { prop: "material", valores: ["cimento"] } },
      // Sarjeta de concreto moldada no local junto à guia, nas seções da SINAPI (AF_01/2024).
      { chave: "sarjetaReta", nome: "Sarjeta de concreto em trecho reto", unidade: "M", medida: "comprimentoReto", etapa: "Pavimentação", se: { prop: "sarjeta", valores: SARJETAS.map(([v]) => v) },
        porOpcao: { prop: "sarjeta", codigos: { "30x15": "94281", "45x15": "94283", "60x15": "94285", "30x10": "94287" } } },
      { chave: "sarjetaCurva", nome: "Sarjeta de concreto em trecho curvo", unidade: "M", medida: "comprimentoCurvo", etapa: "Pavimentação", se: { prop: "sarjeta", valores: SARJETAS.map(([v]) => v) },
        porOpcao: { prop: "sarjeta", codigos: { "30x15": "94282", "45x15": "94284", "60x15": "94286", "30x10": "94288" } } },
    ],
  },
  // ----------------------------------------------------------------- vãos
  {
    id: "porta", nome: "Porta", grupo: "Portas e janelas", desenho: "encaixe", tipos: PREDIAL, cor: "#b07a3b", principal: "unidade", hospedeiros: ["parede", "muro"],
    props: [{ chave: "material", nome: "Material da porta", tipo: "opcao", padrao: "madeira", opcoes: [{ valor: "madeira", nome: "Madeira" }, { valor: "aluminio", nome: "Alumínio" }] }, 
      { chave: "largura", nome: "Largura", tipo: "numero", unidade: "m", padrao: 0.8, min: 0.6, max: 2.4, passo: 0.05 }, altura(2.1),
      { chave: "abertura", nome: "Abertura", tipo: "opcao", padrao: "abrir", opcoes: [{ valor: "abrir", nome: "De abrir" }, { valor: "correr", nome: "De correr" }] },
      { chave: "lado", nome: "Dobradiça", tipo: "opcao", padrao: "esquerda", opcoes: [{ valor: "esquerda", nome: "À esquerda" }, { valor: "direita", nome: "À direita" }] },
      { chave: "sentido", nome: "Abre para", tipo: "opcao", padrao: "A", opcoes: [{ valor: "A", nome: "Face A" }, { valor: "B", nome: "Face B" }] },
      { chave: "fechadura", nome: "Fechadura", tipo: "opcao", padrao: "interna", opcoes: [{ valor: "interna", nome: "Interna" }, { valor: "externa", nome: "Externa, com cilindro" }, { valor: "banheiro", nome: "De banheiro" }, { valor: "nenhuma", nome: "Sem fechadura" }] },
    ],
    regras: [
      // O kit SINAPI é por medida (60, 70, 80 ou 90 × 210). Acima de 95 cm, porta de 2 folhas 120 × 210 (100700).
      { chave: "porta", nome: "Kit de porta de madeira", unidade: "UN", medida: "unidade", etapa: "Esquadrias", se: { prop: "material", valores: ["madeira"] },
        porFaixa: { prop: "largura", faixas: [{ ate: 0.65, codigo: "91328" }, { ate: 0.75, codigo: "91330" }, { ate: 0.85, codigo: "91332" }, { ate: 0.95, codigo: "90844" }, { ate: 99, codigo: "100700" }] } },
      { chave: "fechadura", nome: "Fechadura de embutir", unidade: "UN", medida: "unidade", etapa: "Esquadrias", se: [{ prop: "material", valores: ["madeira"] }, { prop: "fechadura", valores: ["interna", "externa", "banheiro"] }],
        porOpcao: { prop: "fechadura", codigos: { interna: "91306", externa: "90830", banheiro: "90831" } } },
      { chave: "verga", nome: "Verga", unidade: "M", medida: "larguraVao", codigo: "105024", etapa: "Paredes e vedações" },
      { chave: "porta_aluminio", nome: "Porta de alumínio de abrir com vidro", unidade: "UN", medida: "unidade", codigo: "94805", etapa: "Esquadrias", se: [{ prop: "material", valores: ["aluminio"] }, { prop: "abertura", valores: ["abrir"] }] },
      { chave: "porta_aluminio_correr", nome: "Porta de alumínio de correr com vidro", unidade: "M2", medida: "areaVao", codigo: "100702", etapa: "Esquadrias", se: [{ prop: "material", valores: ["aluminio"] }, { prop: "abertura", valores: ["correr"] }] },
      { chave: "remocao", nome: "Remoção de porta", unidade: "M2", medida: "areaVao", codigo: "97644", etapa: "Demolições e remoções", quando: "remover" },
    ],
  },
  {
    id: "janela", nome: "Janela", grupo: "Portas e janelas", desenho: "encaixe", tipos: PREDIAL, cor: "#4c8bb0", principal: "areaVao", hospedeiros: ["parede", "muro"],
    props: [{ chave: "material", nome: "Material do caixilho", tipo: "opcao", padrao: "aluminio", opcoes: [{ valor: "aluminio", nome: "Alumínio" }, { valor: "madeira", nome: "Madeira" }] }, 
      { chave: "largura", nome: "Largura", tipo: "numero", unidade: "m", padrao: 1.2, min: 0.4, max: 4, passo: 0.05 }, altura(1.2),
      { chave: "peitoril", nome: "Peitoril", tipo: "numero", unidade: "m", padrao: 1.0, min: 0, max: 2.5, passo: 0.05 },
      { chave: "abertura", nome: "Abertura", tipo: "opcao", padrao: "correr", opcoes: [{ valor: "correr", nome: "De correr" }, { valor: "basculante", nome: "Basculante" }, { valor: "maximar", nome: "Maxim-ar" }, { valor: "abrir", nome: "De abrir" }] },
      { chave: "acabamentoPeitoril", nome: "Peitoril (pedra)", tipo: "opcao", padrao: "granito", opcoes: [{ valor: "granito", nome: "Granito 15 cm" }, { valor: "concreto", nome: "Concreto pré-moldado" }, { valor: "nenhum", nome: "Sem peitoril" }] },
    ],
    regras: [
      // Alumínio: o SINAPI publica só a de correr (94570) e a maxim-ar (94569). A basculante usa a maxim-ar (mesma família, de projetar)
      // e a de abrir usa a de correr, como referência mais próxima.
      { chave: "janela", nome: "Janela de alumínio", unidade: "M2", medida: "areaVao", etapa: "Esquadrias", se: { prop: "material", valores: ["aluminio"] },
        porOpcao: { prop: "abertura", codigos: { correr: "94570", maximar: "94569", basculante: "94569", abrir: "94570" } } },
      { chave: "janela_madeira", nome: "Janela de madeira", unidade: "M2", medida: "areaVao", etapa: "Esquadrias", se: { prop: "material", valores: ["madeira"] },
        porOpcao: { prop: "abertura", codigos: { correr: "100672", basculante: "100669", maximar: "100668", abrir: "100666" } } },
      { chave: "verga", nome: "Verga", unidade: "M", medida: "larguraVao", codigo: "105024", etapa: "Paredes e vedações" },
      { chave: "contraverga", nome: "Contraverga", unidade: "M", medida: "larguraVao", codigo: "105028", etapa: "Paredes e vedações" },
      { chave: "peitoril", nome: "Peitoril de granito", unidade: "M", medida: "peitorilJanela", codigo: "101965", etapa: "Esquadrias", se: { prop: "acabamentoPeitoril", valores: ["granito"] } },
      { chave: "peitorilConcreto", nome: "Peitoril de concreto pré-moldado", unidade: "M", medida: "peitorilJanela", etapa: "Esquadrias", se: { prop: "acabamentoPeitoril", valores: ["concreto"] },
        porFaixa: { prop: "largura", faixas: [{ ate: 1.95, codigo: "101967" }, { ate: 99, codigo: "101968" }] } },
      { chave: "remocao", nome: "Remoção de janela", unidade: "M2", medida: "areaVao", codigo: "97645", etapa: "Demolições e remoções", quando: "remover" },
    ],
  },
  {
    id: "portao", nome: "Portão", grupo: "Portas e janelas", desenho: "encaixe", tipos: TODOS, cor: "#6b5a4a", principal: "areaVao", hospedeiros: ["muro", "parede", "cerca"],
    props: [{ chave: "material", nome: "Material do portão", tipo: "opcao", padrao: "ferro", opcoes: [{ valor: "ferro", nome: "Ferro" }] }, 
      { chave: "largura", nome: "Largura", tipo: "numero", unidade: "m", padrao: 3, min: 0.8, max: 8, passo: 0.1 }, altura(2.0),
      { chave: "abertura", nome: "Abertura", tipo: "opcao", padrao: "abrir", opcoes: [{ valor: "abrir", nome: "Duas folhas de abrir" }, { valor: "correr", nome: "De correr" }] },
      { chave: "sentido", nome: "Abre para", tipo: "opcao", padrao: "A", opcoes: [{ valor: "A", nome: "Face A" }, { valor: "B", nome: "Face B" }] },
    ],
    regras: [
      { chave: "portao", nome: "Portão de ferro tipo grade com chapa", unidade: "M2", medida: "areaVao", codigo: "100701", etapa: "Esquadrias", se: { prop: "material", valores: ["ferro"] } },
      { chave: "remocao", nome: "Remoção de portão", unidade: "M2", medida: "areaVao", codigo: "97644", etapa: "Demolições e remoções", quando: "remover" },
    ],
  },
  // ----------------------------------------------------------------- acabamentos por face
  {
    id: "pintura", nome: "Pintura de parede", grupo: "Acabamentos", desenho: "face", tipos: PREDIAL, cor: "#e2a03f", principal: "areaFace", hospedeiros: ["parede", "muro"],
    props: [{ chave: "cor", nome: "Cor da tinta", tipo: "cor", padrao: "#f4efe6" }, { chave: "material", nome: "Acabamento da tinta", tipo: "opcao", padrao: "fosco", opcoes: [{ valor: "fosco", nome: "Fosco (látex standard)" }, { valor: "acetinado", nome: "Acetinado (látex premium)" }, { valor: "textura", nome: "Textura acrílica (externa)" }] }, 
      { chave: "de", nome: "Altura inicial", tipo: "numero", unidade: "m", padrao: 0, min: 0, max: 12, passo: 0.05 },
      { chave: "ate", nome: "Altura final (0 = até o topo)", tipo: "numero", unidade: "m", padrao: 0, min: 0, max: 12, passo: 0.05 },
    ],
    regras: [
      { chave: "selador", nome: "Fundo selador", unidade: "M2", medida: "areaFace", codigo: "88485", etapa: "Pintura" },
      { chave: "massa", nome: "Massa látex", unidade: "M2", medida: "areaFace", codigo: "88495", etapa: "Pintura", se: { prop: "material", valores: ["fosco", "acetinado"] } },
      { chave: "textura", nome: "Textura acrílica", unidade: "M2", medida: "areaFace", codigo: "95305", etapa: "Pintura", se: { prop: "material", valores: ["textura"] } },
      { chave: "tinta", nome: "Pintura látex acrílica", unidade: "M2", medida: "areaFace", codigo: "104642", etapa: "Pintura", se: { prop: "material", valores: ["fosco"] } },
      { chave: "tinta_acetinado", nome: "Pintura látex acrílica premium", unidade: "M2", medida: "areaFace", codigo: "88489", etapa: "Pintura", se: { prop: "material", valores: ["acetinado"] } },
    ],
  },
  {
    id: "revestimento", nome: "Revestimento cerâmico de parede", grupo: "Acabamentos", desenho: "face", tipos: PREDIAL, cor: "#6aa39a", principal: "areaFace", hospedeiros: ["parede"],
    props: [
      { chave: "de", nome: "Altura inicial", tipo: "numero", unidade: "m", padrao: 0, min: 0, max: 12, passo: 0.05 },
      { chave: "ate", nome: "Altura final (0 = até o topo)", tipo: "numero", unidade: "m", padrao: 1.5, min: 0, max: 12, passo: 0.05 },
      { chave: "placa", nome: "Placa", tipo: "opcao", padrao: "33x45", opcoes: [
        { valor: "20x20", nome: "20×20 cm" }, { valor: "25x35", nome: "25×35 cm" }, { valor: "33x45", nome: "33×45 cm" }, { valor: "60x60", nome: "60×60 cm" },
      ] },
      { chave: "aplicacao", nome: "Aplicação", tipo: "opcao", padrao: "meia", opcoes: [{ valor: "meia", nome: "Meia altura" }, { valor: "inteira", nome: "Altura inteira" }] },
    ],
    regras: [
      { chave: "ceramica", nome: "Revestimento cerâmico de parede, meia altura", unidade: "M2", medida: "areaFace", etapa: "Revestimentos", se: { prop: "aplicacao", valores: ["meia"] },
        porOpcao: { prop: "placa", codigos: { "20x20": "87267", "25x35": "87271", "33x45": "87275", "60x60": "104612" } } },
      { chave: "ceramicaInteira", nome: "Revestimento cerâmico de parede, altura inteira", unidade: "M2", medida: "areaFace", etapa: "Revestimentos", se: { prop: "aplicacao", valores: ["inteira"] },
        porOpcao: { prop: "placa", codigos: { "20x20": "87265", "25x35": "87269", "33x45": "87273", "60x60": "104611" } } },
    ],
  },
  {
    id: "impermeabilizacao", nome: "Impermeabilização", grupo: "Acabamentos", desenho: "face", tipos: TODOS, cor: "#3d6e8f", principal: "areaFace", hospedeiros: ["parede", "muro"],
    props: [
      { chave: "de", nome: "Altura inicial", tipo: "numero", unidade: "m", padrao: 0, min: 0, max: 12, passo: 0.05 },
      { chave: "ate", nome: "Altura final (0 = até o topo)", tipo: "numero", unidade: "m", padrao: 0.6, min: 0, max: 12, passo: 0.05 },
      { chave: "sistema", nome: "Sistema", tipo: "opcao", padrao: "polimerica", opcoes: [
        { valor: "polimerica", nome: "Argamassa polimérica, 3 demãos" }, { valor: "aditivo", nome: "Argamassa com aditivo, 1,5 cm" },
        { valor: "emulsao", nome: "Emulsão asfáltica, 2 demãos" }, { valor: "poliuretano", nome: "Membrana de poliuretano" }, { valor: "manta", nome: "Manta asfáltica 4 mm" },
      ] },
    ],
    regras: [{ chave: "imper", nome: "Impermeabilização de superfície", unidade: "M2", medida: "areaFace", etapa: "Impermeabilização",
      porOpcao: { prop: "sistema", codigos: { polimerica: "98555", aditivo: "98562", emulsao: "98557", poliuretano: "98553", manta: "98546" } } }],
  },
  // ----------------------------------------------------------------- áreas
  {
    id: "piso", nome: "Piso do cômodo", grupo: "Pisos e cômodos", desenho: "area", tipos: PREDIAL, cor: "#c9b28a", principal: "area",
    props: [
      { chave: "acabamento", nome: "Acabamento", tipo: "opcao", padrao: "ceramico", opcoes: [{ valor: "ceramico", nome: "Cerâmico" }, { valor: "porcelanato", nome: "Porcelanato 60×60" }] },
      { chave: "contrapiso", nome: "Contrapiso", tipo: "opcao", padrao: "sim", opcoes: [{ valor: "sim", nome: "Com contrapiso" }, { valor: "nao", nome: "Sem contrapiso" }] },
      { chave: "rodape", nome: "Rodapé", tipo: "opcao", padrao: "sim", opcoes: [{ valor: "sim", nome: "Com rodapé" }, { valor: "nao", nome: "Sem rodapé" }] },
      { chave: "uso", nome: "Uso do cômodo", tipo: "opcao", padrao: "ambiente", opcoes: [
        { valor: "ambiente", nome: "Ambiente" }, { valor: "sala", nome: "Sala" }, { valor: "quarto", nome: "Quarto" }, { valor: "cozinha", nome: "Cozinha" },
        { valor: "servico", nome: "Área de serviço" }, { valor: "banheiro", nome: "Banheiro" }, { valor: "garagem", nome: "Garagem" }, { valor: "circulacao", nome: "Circulação" }] },
      { chave: "eletrica", nome: "Elétrica", tipo: "opcao", padrao: "sim", opcoes: [{ valor: "sim", nome: "Tomadas e luz (NBR 5410)" }, { valor: "nao", nome: "Não incluir" }] },
    ],
    regras: [
      { chave: "tomadas", nome: "Tomadas de uso geral", unidade: "UN", medida: "tomadas", codigo: "91996", etapa: "Instalações elétricas", se: { prop: "eletrica", valores: ["sim"] } },
      { chave: "interruptores", nome: "Interruptores", unidade: "UN", medida: "interruptores", codigo: "91953", etapa: "Instalações elétricas", se: { prop: "eletrica", valores: ["sim"] } },
      { chave: "luz", nome: "Pontos de luz (plafon LED 12/13 W)", unidade: "UN", medida: "pontosLuz", codigo: "103782", etapa: "Instalações elétricas", se: { prop: "eletrica", valores: ["sim"] } },
      { chave: "caixas", nome: "Caixas 4×2 das tomadas e interruptores", unidade: "UN", medida: "caixas4x2", codigo: "91941", etapa: "Instalações elétricas", se: { prop: "eletrica", valores: ["sim"] } },
      { chave: "eletroduto", nome: "Eletroduto corrugado 3/4\"", unidade: "M", medida: "eletroduto", codigo: "91854", etapa: "Instalações elétricas", se: { prop: "eletrica", valores: ["sim"] } },
      { chave: "cabo", nome: "Cabo de cobre 2,5 mm²", unidade: "M", medida: "caboEletrico", codigo: "91926", etapa: "Instalações elétricas", se: { prop: "eletrica", valores: ["sim"] } },
      { chave: "contrapiso", nome: "Contrapiso", unidade: "M2", medida: "area", codigo: "87624", etapa: "Pisos", se: { prop: "contrapiso", valores: ["sim"] } },
      // O SINAPI separa o piso pela área do cômodo (menor que 5 m², de 5 a 10 m² e maior que 10 m²).
      { chave: "piso", nome: "Revestimento de piso cerâmico", unidade: "M2", medida: "area", etapa: "Pisos", se: { prop: "acabamento", valores: ["ceramico"] },
        porFaixa: { prop: "_area", faixas: [{ ate: 5, codigo: "87255" }, { ate: 10, codigo: "87256" }, { ate: 1e9, codigo: "87257" }] } },
      { chave: "piso", nome: "Revestimento de piso porcelanato", unidade: "M2", medida: "area", etapa: "Pisos", se: { prop: "acabamento", valores: ["porcelanato"] },
        porFaixa: { prop: "_area", faixas: [{ ate: 5, codigo: "87261" }, { ate: 10, codigo: "87262" }, { ate: 1e9, codigo: "87263" }] } },
      { chave: "rodape", nome: "Rodapé", unidade: "M", medida: "perimetro", codigo: "88648", etapa: "Pisos", se: { prop: "rodape", valores: ["sim"] } },
      { chave: "demolicao", nome: "Demolição de piso cerâmico", unidade: "M2", medida: "area", codigo: "97633", etapa: "Demolições e remoções", quando: "remover" },
    ],
  },
  {
    id: "laje", nome: "Laje", grupo: "Pisos e cômodos", desenho: "area", tipos: ["edificacao"], cor: "#a0a0a0", principal: "area",
    props: [
      { chave: "lt", nome: "Altura total", tipo: "opcao", padrao: "12", opcoes: [{ valor: "12", nome: "12 cm (8+4)" }, { valor: "16", nome: "16 cm (12+4)" }, { valor: "20", nome: "20 cm (16+4)" }, { valor: "25", nome: "25 cm (20+5)" }] },
      { chave: "enchimento", nome: "Enchimento", tipo: "opcao", padrao: "ceramica", opcoes: [{ valor: "ceramica", nome: "Lajota cerâmica" }, { valor: "eps", nome: "EPS" }] },
      { chave: "nivel", nome: "Nível da laje", tipo: "numero", unidade: "m", padrao: 2.8, min: 0, max: 30, passo: 0.05 },
      { chave: "impermeabilizar", nome: "Impermeabilização por cima", tipo: "opcao", padrao: "nao", opcoes: [{ valor: "nao", nome: "Não (fica coberta)" }, { valor: "sim", nome: "Manta asfáltica 4 mm" }] },
    ],
    regras: [
      { chave: "laje", nome: "Laje pré-moldada treliçada, enchimento cerâmico", unidade: "M2", medida: "area", etapa: "Estrutura", se: { prop: "enchimento", valores: ["ceramica"] },
        porOpcao: { prop: "lt", codigos: { "12": "101947", "16": "101948", "20": "101949", "25": "101950" } } },
      { chave: "lajeEps", nome: "Laje pré-moldada treliçada, enchimento em EPS", unidade: "M2", medida: "area", etapa: "Estrutura", se: { prop: "enchimento", valores: ["eps"] },
        porOpcao: { prop: "lt", codigos: { "12": "101951", "16": "101952", "20": "101953", "25": "101954" } } },
      { chave: "manta", nome: "Impermeabilização da laje com manta asfáltica", unidade: "M2", medida: "areaExposta", codigo: "98546", etapa: "Impermeabilização" },
    ],
  },
  {
    id: "telhado", nome: "Telhado", grupo: "Cobertura", desenho: "area", tipos: PREDIAL, cor: "#b5562f", principal: "areaTelhado",
    props: [
      { chave: "ajuste", nome: "Medidas", tipo: "opcao", padrao: "edificacao", opcoes: [{ valor: "edificacao", nome: "Acompanhar as paredes" }, { valor: "livre", nome: "Desenho livre" }] },
      { chave: "forma", nome: "Forma", tipo: "opcao", padrao: "duas", opcoes: [{ valor: "uma", nome: "1 água" }, { valor: "duas", nome: "2 águas" }, { valor: "quatro", nome: "4 águas" }] },
      { chave: "telha", nome: "Telha", tipo: "opcao", padrao: "ceramica", opcoes: [
        { valor: "ceramica", nome: "Cerâmica portuguesa" }, { valor: "colonial", nome: "Cerâmica colonial" }, { valor: "concreto", nome: "Concreto" },
        { valor: "fibrocimento", nome: "Fibrocimento 6 mm" }, { valor: "metalica", nome: "Aço 0,5 mm" },
        { valor: "termoacustica", nome: "Termoacústica 30 mm" },
      ] },
      { chave: "corTelha", nome: "Cor da telha metálica", tipo: "cor", padrao: "#b05a3a" },
      { chave: "inclinacao", nome: "Inclinação", tipo: "numero", unidade: "%", padrao: 30, min: 5, max: 100, passo: 1 },
      { chave: "cumeeira", nome: "Cumeeira", tipo: "opcao", padrao: "auto", opcoes: [{ valor: "auto", nome: "No sentido do lado maior" }, { valor: "x", nome: "Na horizontal da planta" }, { valor: "y", nome: "Na vertical da planta" }] },
      { chave: "alto", nome: "Lado alto (1 água)", tipo: "opcao", padrao: "fim", opcoes: [{ valor: "fim", nome: "Embaixo / à direita na planta" }, { valor: "inicio", nome: "Em cima / à esquerda na planta" }] },
      { chave: "altura", nome: "Altura do apoio (respaldo)", tipo: "numero", unidade: "m", padrao: 2.8, min: 2, max: 12, passo: 0.05 },
      { chave: "beiral", nome: "Beiral", tipo: "numero", unidade: "m", padrao: 0.5, min: 0, max: 1.5, passo: 0.05 },
      { chave: "calha", nome: "Calha nos beirais", tipo: "opcao", padrao: "nao", opcoes: [{ valor: "nao", nome: "Sem calha" }, { valor: "sim", nome: "Calha galvanizada 50 cm" }] },
    ],
    regras: [
      { chave: "trama", nome: "Trama de madeira (ripas, caibros e terças)", unidade: "M2", medida: "areaTelhado", codigo: "92539", etapa: "Cobertura",
        se: [{ prop: "forma", valores: ["uma", "duas"] }, { prop: "telha", valores: ["ceramica", "colonial", "concreto"] }] },
      { chave: "trama4", nome: "Trama de madeira (ripas, caibros e terças), mais de 2 águas", unidade: "M2", medida: "areaTelhado", codigo: "92540", etapa: "Cobertura",
        se: [{ prop: "forma", valores: ["quatro"] }, { prop: "telha", valores: ["ceramica", "colonial", "concreto"] }] },
      { chave: "tercas", nome: "Trama de madeira (terças)", unidade: "M2", medida: "areaTelhado", codigo: "92543", etapa: "Cobertura", se: { prop: "telha", valores: ["fibrocimento", "metalica", "termoacustica"] } },
      { chave: "telhamento", nome: "Telhamento", unidade: "M2", medida: "areaTelhado", etapa: "Cobertura", se: { prop: "forma", valores: ["uma", "duas"] },
        porOpcao: { prop: "telha", codigos: { ceramica: "94195", colonial: "94201", concreto: "94189", fibrocimento: "94207", metalica: "94213", termoacustica: "94216" } } },
      { chave: "telhamento4", nome: "Telhamento, mais de 2 águas", unidade: "M2", medida: "areaTelhado", etapa: "Cobertura", se: { prop: "forma", valores: ["quatro"] },
        porOpcao: { prop: "telha", codigos: { ceramica: "94198", colonial: "94204", concreto: "94192", fibrocimento: "94207", metalica: "94213", termoacustica: "94216" } } },
      { chave: "cumeeira", nome: "Cumeeira", unidade: "M", medida: "cumeeira", etapa: "Cobertura", se: { prop: "forma", valores: ["duas"] },
        porOpcao: { prop: "telha", codigos: { ceramica: "94221", colonial: "94221", concreto: "94222", fibrocimento: "94223", metalica: "sco:CI 04.40.0250", termoacustica: "sco:CI 04.40.0250" } } },
      { chave: "cumeeira4", nome: "Cumeeira e espigões", unidade: "M", medida: "cumeeira", etapa: "Cobertura", se: { prop: "forma", valores: ["quatro"] },
        porOpcao: { prop: "telha", codigos: { ceramica: "94219", colonial: "94219", concreto: "94220", fibrocimento: "94223", metalica: "sco:CI 04.40.0250", termoacustica: "sco:CI 04.40.0250" } } },
      { chave: "rufoEncosto", nome: "Rufo no encontro com a parede, chapa galvanizada", unidade: "M", medida: "rufoEncosto", codigo: "100327", etapa: "Cobertura", se: { prop: "encostado", valores: ["sim"] } },
      { chave: "frontal", nome: "Rufo frontal em chapa galvanizada na telha termoacústica", unidade: "M", medida: "beiral", codigo: "100327", etapa: "Cobertura", se: { prop: "telha", valores: ["termoacustica"] } },
      { chave: "calha", nome: "Calha em chapa galvanizada, 50 cm", unidade: "M", medida: "beiral", codigo: "94228", etapa: "Cobertura", se: { prop: "calha", valores: ["sim"] } },
      { chave: "condutor", nome: "Condutor vertical de águas pluviais, PVC DN 100", unidade: "M", medida: "condutorPluvial", codigo: "89578", etapa: "Cobertura", se: { prop: "calha", valores: ["sim"] } },
      { chave: "rincao", nome: "Calha de rincão em chapa galvanizada", unidade: "M", medida: "rincao", codigo: "94228", etapa: "Cobertura" },
      { chave: "oitao", nome: "Alvenaria dos oitões", unidade: "M2", medida: "areaOitao", codigo: "103328", etapa: "Paredes e vedações", se: { prop: "forma", valores: ["uma", "duas"] } },
      { chave: "oitaoChapisco", nome: "Chapisco dos oitões (face externa)", unidade: "M2", medida: "areaOitao", codigo: "87893", etapa: "Revestimentos", se: { prop: "forma", valores: ["uma", "duas"] } },
      { chave: "oitaoMassa", nome: "Massa única dos oitões (face externa)", unidade: "M2", medida: "areaOitao", codigo: "104234", etapa: "Revestimentos", se: { prop: "forma", valores: ["uma", "duas"] } },
    ],
  },
  {
    id: "piscina", nome: "Piscina", grupo: "Área de lazer", desenho: "area", tipos: TODOS, cor: "#2386a1", principal: "area",
    props: [
      { chave: "perfil", nome: "Perfil do fundo", tipo: "opcao", padrao: "plano", opcoes: [{ valor: "plano", nome: "Fundo plano" }, { valor: "rampa", nome: "Fundo em rampa (raso a fundo)" }, { valor: "prainha", nome: "Com prainha de 40 cm" }] },
      profundidade(1.4),
      { chave: "rasa", nome: "Profundidade na parte rasa", tipo: "numero", unidade: "m", padrao: 0.9, min: 0.3, max: 3, passo: 0.05 },
      { chave: "prainha", nome: "Comprimento da prainha", tipo: "numero", unidade: "m", padrao: 1.2, min: 0.3, max: 6, passo: 0.05 },
      espessura(0.2),
      { chave: "sistema", nome: "Sistema construtivo", tipo: "opcao", padrao: "concreto", opcoes: [{ valor: "concreto", nome: "Concreto" }, { valor: "fibra", nome: "Casco de fibra" }] },
      { chave: "folga", nome: "Folga de escavação por lado", tipo: "numero", unidade: "m", padrao: 0.5, min: 0, max: 3, passo: 0.05 },
      { chave: "rede", nome: "Traçado hidráulico estimado", tipo: "numero", unidade: "m", padrao: 10, min: 0, max: 500, passo: 0.1 },
      { chave: "descarte", nome: "Transporte e descarte incluídos", tipo: "opcao", padrao: "nao", opcoes: [{ valor: "nao", nome: "Não" }, { valor: "sim", nome: "Sim" }] },
    ],
    regras: [
      { chave: "escavar", nome: "Escavação manual da piscina", codigo: "93358", unidade: "M3", medida: "piscinaEscavacao", etapa: "Movimento de terra" },
      { chave: "descarte", nome: "Carga e descarga do solo da piscina em caminhão basculante", codigo: "100974", unidade: "M3", medida: "piscinaEscavacao", etapa: "Movimento de terra", se: { prop: "descarte", valores: ["sim"] } },
      { chave: "lastro", nome: "Lastro de concreto magro no fundo da piscina, 5 cm", codigo: "95241", unidade: "M2", medida: "area", etapa: "Piscinas" },
      { chave: "concreto", nome: "Concretagem do fundo e das paredes da piscina", codigo: "100349", unidade: "M3", medida: "piscinaConcreto", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "formas", nome: "Fôrma das paredes da piscina, compensado plastificado", codigo: "100341", unidade: "M2", medida: "piscinaForma", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "armacao", nome: "Armação da piscina, aço CA-50 8 mm", codigo: "100343", unidade: "KG", medida: "piscinaAco", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "impermeabilizar", nome: "Impermeabilização interna com argamassa polimérica e véu de poliéster", codigo: "98556", unidade: "M2", medida: "piscinaSuperficie", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "revestir", nome: "Revestimento interno em pastilha 5 x 5 cm", codigo: "104615", unidade: "M2", medida: "piscinaSuperficie", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "casco", nome: "Fornecimento e instalação do casco de fibra", unidade: "UN", medida: "unidade", etapa: "Piscinas", se: { prop: "sistema", valores: ["fibra"] } },
      { chave: "borda", nome: "Borda da piscina em granito", codigo: "101965", unidade: "M", medida: "perimetro", etapa: "Piscinas" },
      { chave: "tubos", nome: "Tubulação da piscina, PVC soldável 50 mm", codigo: "103979", unidade: "M", medida: "piscinaTubos", etapa: "Piscinas" },
      { chave: "equipamentos", nome: "Motobomba de 0,5 cv para filtragem", codigo: "102111", unidade: "UN", medida: "unidade", etapa: "Piscinas" },
    ],
  },
  {
    id: "deck", nome: "Deck", grupo: "Área de lazer", desenho: "area", tipos: TODOS, cor: "#916046", principal: "area",
    props: [{ chave: "material", nome: "Material", tipo: "opcao", padrao: "madeira", opcoes: [{ valor: "madeira", nome: "Madeira" }, { valor: "wpc", nome: "Compósito WPC" }] }],
    regras: [
      { chave: "madeira", nome: "Deck em réguas de madeira sobre barrotes", codigo: "101746", unidade: "M2", medida: "area", etapa: "Pavimentação", se: { prop: "material", valores: ["madeira"] } },
      { chave: "wpc", nome: "Deck de WPC com estrutura de apoio e fixações", unidade: "M2", medida: "area", etapa: "Pavimentação", se: { prop: "material", valores: ["wpc"] } },
    ],
  },
  {
    id: "calcada", nome: "Calçada", grupo: "Pavimentação", desenho: "area", tipos: TODOS, cor: "#bdbdb5", principal: "area",
    props: [{ chave: "material", nome: "Pavimento", tipo: "opcao", padrao: "cimento", opcoes: [{ valor: "cimento", nome: "Concreto" }, { valor: "intertravado", nome: "Bloco intertravado" }] }, { chave: "lastro", nome: "Lastro de brita", tipo: "numero", unidade: "m", padrao: 0.05, min: 0, max: 0.3, passo: 0.01 }],
    regras: [
      { chave: "calcada", nome: "Calçada em concreto armado, 6 cm", unidade: "M2", medida: "area", codigo: "94992", etapa: "Pavimentação", se: { prop: "material", valores: ["cimento"] } },
      { chave: "calcada_intertravado", nome: "Passeio em piso intertravado, 6 cm", unidade: "M2", medida: "area", codigo: "92396", etapa: "Pavimentação", se: { prop: "material", valores: ["intertravado"] } },
      { chave: "lastro", nome: "Lastro de brita", unidade: "M3", medida: "volume", codigo: "96622", etapa: "Pavimentação" },
    ],
  },
  {
    // Uma pista só, com as camadas como propriedades: o corte desenhado no painel explica, não cria outra pista.
    id: "pista", nome: "Pista com pavimento asfáltico", grupo: "Pavimentação", desenho: "area", tipos: URBANO.concat("livre"), cor: "#4a4a48", principal: "area",
    props: [
      { chave: "revestimento", nome: "Revestimento", tipo: "opcao", padrao: "cbuq", opcoes: [{ valor: "cbuq", nome: "Concreto asfáltico (CBUQ)" }, { valor: "pmf", nome: "Pré-misturado a frio" }] },
      { chave: "espRevestimento", nome: "Espessura do revestimento", tipo: "numero", unidade: "m", padrao: 0.05, min: 0.02, max: 0.15, passo: 0.005 },
      { chave: "base", nome: "Base", tipo: "opcao", padrao: "bgs", opcoes: [{ valor: "bgs", nome: "Brita graduada simples" }, { valor: "bgtc", nome: "Brita graduada tratada com cimento" }, { valor: "nenhuma", nome: "Sem base" }] },
      { chave: "espBase", nome: "Espessura da base", tipo: "numero", unidade: "m", padrao: 0.15, min: 0.05, max: 0.4, passo: 0.01 },
      { chave: "subbase", nome: "Sub-base", tipo: "opcao", padrao: "macadame", opcoes: [{ valor: "macadame", nome: "Macadame seco" }, { valor: "bgs", nome: "Brita graduada simples" }, { valor: "nenhuma", nome: "Sem sub-base" }] },
      { chave: "espSubbase", nome: "Espessura da sub-base", tipo: "numero", unidade: "m", padrao: 0.2, min: 0.05, max: 0.4, passo: 0.01 },
      { chave: "subleito", nome: "Subleito", tipo: "opcao", padrao: "arenoso", opcoes: [{ valor: "arenoso", nome: "Regularizar solo arenoso" }, { valor: "argiloso", nome: "Regularizar solo argiloso" }, { valor: "nao", nome: "Não incluir" }] },
    ],
    regras: [
      { chave: "subleito", nome: "Regularização e compactação do subleito", unidade: "M2", medida: "area", porOpcao: { prop: "subleito", codigos: { arenoso: "100577", argiloso: "100576" } }, etapa: "Pavimentação", se: { prop: "subleito", valores: ["arenoso", "argiloso"] } },
      { chave: "subbase", nome: "Sub-base de macadame seco", unidade: "M3", medida: "volumeSubbase", porFaixa: { prop: "espSubbase", faixas: [{ ate: 0.125, codigo: "105749" }, { ate: 0.175, codigo: "96400" }, { ate: 0.225, codigo: "105752" }, { ate: 9, codigo: "105754" }] }, etapa: "Pavimentação", se: { prop: "subbase", valores: ["macadame"] } },
      { chave: "subbaseBgs", nome: "Sub-base de brita graduada simples", unidade: "M3", medida: "volumeSubbase", porFaixa: { prop: "espSubbase", faixas: [{ ate: 0.125, codigo: "105727" }, { ate: 0.175, codigo: "96396" }, { ate: 9, codigo: "105730" }] }, etapa: "Pavimentação", se: { prop: "subbase", valores: ["bgs"] } },
      { chave: "base", nome: "Base de brita graduada simples", unidade: "M3", medida: "volumeBase", porFaixa: { prop: "espBase", faixas: [{ ate: 0.125, codigo: "105727" }, { ate: 0.175, codigo: "96396" }, { ate: 9, codigo: "105730" }] }, etapa: "Pavimentação", se: { prop: "base", valores: ["bgs"] } },
      { chave: "baseBgtc", nome: "Base de brita graduada tratada com cimento", unidade: "M3", medida: "volumeBase", porFaixa: { prop: "espBase", faixas: [{ ate: 0.125, codigo: "105732" }, { ate: 0.175, codigo: "96397" }, { ate: 9, codigo: "105735" }] }, etapa: "Pavimentação", se: { prop: "base", valores: ["bgtc"] } },
      { chave: "imprimacao", nome: "Imprimação com asfalto diluído CM-30", unidade: "M2", medida: "area", codigo: "sco:BP 04.05.0400(A)", etapa: "Pavimentação", se: { prop: "base", valores: ["bgs", "bgtc"] } },
      { chave: "ligacao", nome: "Pintura de ligação com emulsão RR-2C", unidade: "M2", medida: "area", codigo: "sco:BP 09.05.0400(B)", etapa: "Pavimentação" },
      { chave: "revestimento", nome: "Revestimento em concreto asfáltico, camada de rolamento", unidade: "M3", medida: "volumeRevestimento", codigo: "95995", etapa: "Pavimentação", se: { prop: "revestimento", valores: ["cbuq"] } },
      { chave: "revestimentoPmf", nome: "Revestimento em pré-misturado a frio, camada de rolamento", unidade: "M3", medida: "volumeRevestimento", codigo: "sco:BP 09.05.0150", etapa: "Pavimentação", se: { prop: "revestimento", valores: ["pmf"] } },
    ],
  },
  // ----------------------------------------------------------------- manutenção viária
  {
    // Faixa desenhada ao longo da via: a área é o comprimento do percurso vezes a largura da faixa (40 m × 3,20 m = 128 m²).
    id: "recapeamento", nome: "Recapeamento por faixa", grupo: "Manutenção viária", desenho: "percurso", tipos: ["manutencao", "urbanizacao", "livre"], cor: "#2f2f2d", principal: "area",
    props: [
      { chave: "largura", nome: "Largura da faixa", tipo: "numero", unidade: "m", padrao: 3.2, min: 0.5, max: 30, passo: 0.05 },
      { chave: "fresar", nome: "Fresagem antes do recapeamento", tipo: "opcao", padrao: "sim", opcoes: [{ valor: "sim", nome: "Fresar o revestimento existente" }, { valor: "nao", nome: "Sem fresagem (camada sobre o existente)" }] },
      { chave: "via", nome: "Largura total da via (fresagem)", tipo: "opcao", padrao: "ate6", opcoes: [{ valor: "ate6", nome: "Até 6,00 m" }, { valor: "6a10", nome: "De 6,00 a 10,00 m" }, { valor: "mais10", nome: "Mais de 10,00 m" }] },
      { chave: "interferencia", nome: "Interferência no local", tipo: "opcao", padrao: "baixa", opcoes: [{ valor: "baixa", nome: "Baixa (pouco tráfego e poucas tampas)" }, { valor: "alta", nome: "Alta (tráfego, tampas e acessos)" }] },
      { chave: "espRevestimento", nome: "Espessura do concreto asfáltico", tipo: "numero", unidade: "m", padrao: 0.04, min: 0.02, max: 0.12, passo: 0.005 },
      { chave: "dmt", nome: "Distância da usina (DMT)", tipo: "numero", unidade: "km", padrao: 15, min: 0, max: 30, passo: 0.5 },
    ],
    confirmarAoCriar: ["dmt"],
    regras: [
      { chave: "fresagem", nome: "Fresagem do revestimento asfáltico", unidade: "M2", medida: "area", etapa: "Pavimentação", se: [{ prop: "fresar", valores: ["sim"] }, { prop: "interferencia", valores: ["baixa"] }], porOpcao: { prop: "via", codigos: { ate6: "106134", "6a10": "96001", mais10: "106135" } } },
      { chave: "fresagemAlta", nome: "Fresagem do revestimento asfáltico (interferência alta)", unidade: "M2", medida: "area", etapa: "Pavimentação", se: [{ prop: "fresar", valores: ["sim"] }, { prop: "interferencia", valores: ["alta"] }], porOpcao: { prop: "via", codigos: { ate6: "106136", "6a10": "106137", mais10: "106138" } } },
      { chave: "ligacao", nome: "Pintura de ligação com emulsão RR-2C (pavimento existente)", unidade: "M2", medida: "area", codigo: "105757", etapa: "Pavimentação" },
      { chave: "revestimento", nome: "Concreto asfáltico, camada de rolamento", unidade: "M3", medida: "volumeRevestimento", codigo: "95995", etapa: "Pavimentação" },
      { chave: "transporte", nome: "Transporte do concreto asfáltico da usina (2,4 t/m³)", unidade: "TXKM", medida: "transporteCbuq", codigo: "95878", etapa: "Pavimentação" },
    ],
  },
  {
    id: "fresagem", nome: "Fresagem", grupo: "Manutenção viária", desenho: "area", tipos: ["manutencao", "urbanizacao", "livre"], cor: "#6b6b66", principal: "area",
    props: [
      { chave: "via", nome: "Largura total da via", tipo: "opcao", padrao: "ate6", opcoes: [{ valor: "ate6", nome: "Até 6,00 m" }, { valor: "6a10", nome: "De 6,00 a 10,00 m" }, { valor: "mais10", nome: "Mais de 10,00 m" }] },
      { chave: "interferencia", nome: "Interferência no local", tipo: "opcao", padrao: "baixa", opcoes: [{ valor: "baixa", nome: "Baixa" }, { valor: "alta", nome: "Alta" }] },
    ],
    regras: [
      { chave: "fresagem", nome: "Fresagem do revestimento asfáltico", unidade: "M2", medida: "area", etapa: "Pavimentação", se: { prop: "interferencia", valores: ["baixa"] }, porOpcao: { prop: "via", codigos: { ate6: "106134", "6a10": "96001", mais10: "106135" } } },
      { chave: "fresagemAlta", nome: "Fresagem do revestimento asfáltico (interferência alta)", unidade: "M2", medida: "area", etapa: "Pavimentação", se: { prop: "interferencia", valores: ["alta"] }, porOpcao: { prop: "via", codigos: { ate6: "106136", "6a10": "106137", mais10: "106138" } } },
    ],
  },
  {
    // Polígono do buraco recortado; a composição já inclui a pintura de ligação (não lançar outra).
    id: "tapaBuraco", nome: "Tapa-buraco", grupo: "Manutenção viária", desenho: "area", tipos: ["manutencao", "urbanizacao", "livre"], cor: "#1f1f1d", principal: "volume",
    props: [
      { chave: "material", nome: "Massa asfáltica", tipo: "opcao", padrao: "cbuq", opcoes: [{ valor: "cbuq", nome: "Concreto asfáltico (usina)" }, { valor: "pmf", nome: "Pré-misturado a frio (usina)" }] },
      profundidade(0.05),
    ],
    regras: [
      { chave: "tapaBuraco", nome: "Tapa-buraco com pintura de ligação", unidade: "M3", medida: "volume", etapa: "Pavimentação", porOpcao: { prop: "material", codigos: { cbuq: "104387", pmf: "102097" } } },
    ],
  },
  {
    id: "selagemTrinca", nome: "Selagem de trincas", grupo: "Manutenção viária", desenho: "linha", tipos: ["manutencao", "urbanizacao", "livre"], cor: "#d08b2c", principal: "comprimento",
    props: [],
    regras: [{ chave: "selagem", nome: "Selagem de trincas mecanizada com emulsão", unidade: "M", medida: "comprimento", codigo: "sicro:4915626", etapa: "Pavimentação" }],
  },
  {
    // Remendo profundo ao longo da borda: corte com serra, demolição, base e revestimento numa só composição (SICRO).
    id: "reparoBorda", nome: "Recuperação de borda", grupo: "Manutenção viária", desenho: "percurso", tipos: ["manutencao", "urbanizacao", "livre"], cor: "#7a5a3a", principal: "volume",
    props: [
      { chave: "largura", nome: "Largura do reparo", tipo: "numero", unidade: "m", padrao: 0.6, min: 0.2, max: 3, passo: 0.05 },
      profundidade(0.3),
    ],
    regras: [{ chave: "remendo", nome: "Remendo profundo com corte com serra e demolição mecânica", unidade: "M3", medida: "volume", codigo: "sicro:4915631", etapa: "Pavimentação" }],
  },
  {
    id: "canteiro", nome: "Canteiro", grupo: "Pavimentação", desenho: "area", tipos: URBANO.concat("edificacao"), cor: "#7fae6b", principal: "area",
    props: [],
    regras: [
      { chave: "grama", nome: "Plantio de grama em placas", unidade: "M2", medida: "area", codigo: "103946", etapa: "Pavimentação" },
      { chave: "guiaReta", nome: "Guia reta do canteiro", unidade: "M", medida: "perimetroReto", codigo: "94273", etapa: "Pavimentação" },
      { chave: "guiaCurva", nome: "Guia curva do canteiro", unidade: "M", medida: "perimetroCurvo", codigo: "94274", etapa: "Pavimentação" },
    ],
  },
  {
    id: "escavacao", nome: "Escavação", grupo: "Movimento de terra", desenho: "area", tipos: TODOS, cor: "#a9814f", principal: "volume",
    props: [profundidade(0.5)],
    regras: [{ chave: "escavacao", nome: "Escavação manual", unidade: "M3", medida: "volume", codigo: "93358", etapa: "Movimento de terra" }],
  },
  {
    id: "aterro", nome: "Aterro compactado", grupo: "Movimento de terra", desenho: "area", tipos: TODOS, cor: "#c4a26e", principal: "volume",
    props: [profundidade(0.3)],
    regras: [{ chave: "aterro", nome: "Reaterro compactado", unidade: "M3", medida: "volume", codigo: "93382", etapa: "Movimento de terra" }],
  },
  {
    id: "base", nome: "Base de brita", grupo: "Movimento de terra", desenho: "area", tipos: TODOS, cor: "#9e9e94", principal: "volume",
    props: [profundidade(0.1)],
    regras: [{ chave: "lastro", nome: "Lastro de brita", unidade: "M3", medida: "volume", codigo: "96622", etapa: "Movimento de terra" }],
  },
  // ----------------------------------------------------------------- redes
  {
    id: "tubo", nome: "Tubo de drenagem", grupo: "Drenagem", desenho: "percurso", tipos: ["drenagem", "urbanizacao", "manutencao"], cor: "#2f6f9f", principal: "comprimento",
    // A profundidade da vala vem do perfil da rede; sem ela, escavação e reaterro ficam pendentes.
    confirmarAoCriar: ["profundidade"],
    props: [{ chave: "material", nome: "Material do tubo", tipo: "opcao", padrao: "concreto", opcoes: [{ valor: "concreto", nome: "Concreto armado, junta rígida" }, { valor: "pead", nome: "Corrugado de dupla parede (composição de rede de esgoto)" }] },
      { chave: "diametro", nome: "Diâmetro", tipo: "opcao", padrao: "400", opcoes: ["300", "400", "500", "600", "700", "800", "900", "1000"].map((d) => ({ valor: d, nome: `${d} mm` })) },
      { chave: "largura", nome: "Largura da vala", tipo: "numero", unidade: "m", padrao: 1.0, min: 0.3, max: 3, passo: 0.05 },
      profundidade(1.2),
    ],
    regras: [
      // Fornecimento e assentamento: o assentamento já está na composição, não se soma outro.
      { chave: "tubo", nome: "Tubo de concreto para águas pluviais", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "300": "95565", "400": "92210", "500": "92211", "600": "92212", "700": "92213", "800": "92214", "900": "92215", "1000": "92216" } }, etapa: "Drenagem", se: { prop: "material", valores: ["concreto"] } },
      { chave: "tubo_pead", nome: "Tubo PEAD corrugado para drenagem (fornecimento e instalação)", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "400": "sicro:2003983", "600": "sicro:2003986" } }, etapa: "Drenagem", se: [{ prop: "material", valores: ["pead"] }, { prop: "diametro", valores: ["400", "600"] }] },
      { chave: "vala", nome: "Escavação de vala", unidade: "M3", medida: "valaVolume", codigo: "93358", etapa: "Drenagem" },
      { chave: "reaterro", nome: "Reaterro da vala", unidade: "M3", medida: "reaterroVolume", codigo: "93382", etapa: "Drenagem" },
    ],
  },
  {
    // Rede de distribuição de água: o SINAPI separa o assentamento (sem fornecimento) do tubo PBA (insumo, NBR 5647).
    id: "redeAgua", nome: "Rede de água", grupo: "Redes de água e esgoto", desenho: "percurso", tipos: ["drenagem", "urbanizacao", "manutencao"], cor: "#3b82c4", principal: "comprimento",
    confirmarAoCriar: ["profundidade"],
    props: [{ chave: "diametro", nome: "Diâmetro", tipo: "opcao", padrao: "75", opcoes: ["50", "75", "100"].map((d) => ({ valor: d, nome: `DN ${d} mm` })) },
      { chave: "classe", nome: "Classe de pressão do tubo PVC PBA", tipo: "opcao", padrao: "15", opcoes: [{ valor: "12", nome: "Classe 12 (60 mca)" }, { valor: "15", nome: "Classe 15 (75 mca)" }, { valor: "20", nome: "Classe 20 (100 mca)" }] },
      { chave: "largura", nome: "Largura da vala", tipo: "numero", unidade: "m", padrao: 0.6, min: 0.3, max: 2, passo: 0.05 },
      profundidade(1.0),
    ],
    regras: [
      { chave: "assentamento", nome: "Assentamento de tubo PVC PBA para rede de água", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "50": "97124", "75": "97125", "100": "97126" } }, etapa: "Rede de água" },
      { chave: "tubo12", nome: "Tubo PVC PBA JEI classe 12", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "50": "i:sinapi:36084", "75": "i:sinapi:36373", "100": "i:sinapi:36374" } }, etapa: "Rede de água", se: { prop: "classe", valores: ["12"] } },
      { chave: "tubo15", nome: "Tubo PVC PBA JEI classe 15", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "50": "i:sinapi:36375", "75": "i:sinapi:36376", "100": "i:sinapi:36377" } }, etapa: "Rede de água", se: { prop: "classe", valores: ["15"] } },
      { chave: "tubo20", nome: "Tubo PVC PBA JEI classe 20", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "50": "i:sinapi:36378", "75": "i:sinapi:36379", "100": "i:sinapi:36380" } }, etapa: "Rede de água", se: { prop: "classe", valores: ["20"] } },
      { chave: "vala", nome: "Escavação de vala", unidade: "M3", medida: "valaVolume", codigo: "93358", etapa: "Rede de água" },
      { chave: "reaterro", nome: "Reaterro da vala", unidade: "M3", medida: "reaterroVolume", codigo: "93382", etapa: "Rede de água" },
    ],
  },
  {
    id: "redeEsgoto", nome: "Rede de esgoto", grupo: "Redes de água e esgoto", desenho: "percurso", tipos: ["drenagem", "urbanizacao", "manutencao"], cor: "#7a5c3a", principal: "comprimento",
    confirmarAoCriar: ["profundidade"],
    props: [{ chave: "diametro", nome: "Diâmetro", tipo: "opcao", padrao: "150", opcoes: ["100", "150", "200", "250", "300", "350", "400"].map((d) => ({ valor: d, nome: `DN ${d} mm` })) },
      { chave: "largura", nome: "Largura da vala", tipo: "numero", unidade: "m", padrao: 0.8, min: 0.4, max: 2.5, passo: 0.05 },
      profundidade(1.5),
    ],
    regras: [
      // Fornecimento e assentamento na mesma composição (PVC de parede maciça, junta elástica).
      { chave: "tubo", nome: "Tubo PVC para rede coletora de esgoto, parede maciça", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "100": "90694", "150": "90695", "200": "90696", "250": "90697", "300": "90698", "350": "90699", "400": "90700" } }, etapa: "Rede de esgoto" },
      { chave: "vala", nome: "Escavação de vala", unidade: "M3", medida: "valaVolume", codigo: "93358", etapa: "Rede de esgoto" },
      { chave: "reaterro", nome: "Reaterro da vala", unidade: "M3", medida: "reaterroVolume", codigo: "93382", etapa: "Rede de esgoto" },
    ],
  },
  {
    id: "pvEsgoto", nome: "Poço de visita de esgoto", grupo: "Redes de água e esgoto", desenho: "ponto", tipos: ["drenagem", "urbanizacao", "manutencao"], cor: "#5a4630", principal: "unidade",
    props: [{ chave: "tipo", nome: "Poço", tipo: "opcao", padrao: "premoldado", opcoes: [{ valor: "premoldado", nome: "Concreto pré-moldado, Ø 1,00 m, profundidade 1,35 m" }, { valor: "tijolo08", nome: "Tijolo maciço, Ø 0,80 m, profundidade 1,40 m" }, { valor: "tijolo12", nome: "Tijolo maciço, Ø 1,20 m, profundidade 1,40 m" }] }],
    regras: [
      { chave: "pv", nome: "Base de poço de visita circular para esgoto", unidade: "UN", medida: "unidade", etapa: "Rede de esgoto", porOpcao: { prop: "tipo", codigos: { premoldado: "98410", tijolo08: "97980", tijolo12: "97988" } } },
      { chave: "tampao", nome: "Tampão de ferro fundido Ø 60 cm, classe B125", unidade: "UN", medida: "unidade", codigo: "i:sinapi:6243", etapa: "Rede de esgoto" },
    ],
  },
  {
    id: "faixaPintada", nome: "Faixa pintada", grupo: "Sinalização", desenho: "area", tipos: URBANO, cor: "#f2f2f2", principal: "area",
    props: [{ chave: "tipo", nome: "Faixa", tipo: "opcao", padrao: "acrilica", opcoes: [{ valor: "acrilica", nome: "Faixa de rolamento, tinta acrílica 0,6 mm" }, { valor: "termoplastico", nome: "Faixa de rolamento, termoplástico 1,5 mm" }, { valor: "pedestre", nome: "Faixa de pedestre ou zebrada, tinta acrílica" }] }],
    regras: [{ chave: "faixa", nome: "Pintura de faixa", unidade: "M2", medida: "area", porOpcao: { prop: "tipo", codigos: { acrilica: "sicro:5213401", termoplastico: "sicro:5213408", pedestre: "102503" } }, etapa: "Sinalização" }],
  },
  {
    id: "tacha", nome: "Tacha refletiva", grupo: "Sinalização", desenho: "ponto", tipos: URBANO, cor: "#e8b400", principal: "unidade",
    props: [{ chave: "tipo", nome: "Tipo", tipo: "opcao", padrao: "bi", opcoes: [{ valor: "mono", nome: "Monodirecional, plástico injetado" }, { valor: "bi", nome: "Bidirecional, plástico injetado" }] }],
    regras: [{ chave: "tacha", nome: "Tacha refletiva, fornecimento e colocação", unidade: "UN", medida: "unidade", porOpcao: { prop: "tipo", codigos: { mono: "sicro:5219612", bi: "sicro:5219605" } }, etapa: "Sinalização" }],
  },
  {
    // Caixa de rede de drenagem (a de 0,60 m de esgoto, 97902, não serve aqui).
    id: "caixa", nome: "Caixa de passagem", grupo: "Drenagem", desenho: "ponto", tipos: ["drenagem", "urbanizacao", "manutencao", "edificacao"], cor: "#1f4f72", principal: "unidade",
    props: [
      { chave: "material", nome: "Alvenaria", tipo: "opcao", padrao: "tijolo", opcoes: [{ valor: "tijolo", nome: "Tijolo cerâmico maciço" }, { valor: "concreto", nome: "Bloco de concreto" }] },
      { chave: "tamanho", nome: "Dimensões internas", tipo: "opcao", padrao: "0.6", opcoes: [{ valor: "0.3", nome: "0,30 × 0,30 × 0,30 m" }, { valor: "0.4", nome: "0,40 × 0,40 × 0,40 m" }, { valor: "0.6", nome: "0,60 × 0,60 × 0,60 m" }, { valor: "0.8", nome: "0,80 × 0,80 × 0,60 m" }, { valor: "1", nome: "1,00 × 1,00 × 0,60 m" }] },
    ],
    regras: [
      { chave: "caixa", nome: "Caixa de passagem de drenagem em tijolo maciço", unidade: "UN", medida: "unidade", porOpcao: { prop: "tamanho", codigos: { "0.3": "99250", "0.4": "99251", "0.6": "99253", "0.8": "99255", "1": "99257" } }, etapa: "Drenagem", se: { prop: "material", valores: ["tijolo"] } },
      { chave: "caixaConcreto", nome: "Caixa de passagem de drenagem em bloco de concreto", unidade: "UN", medida: "unidade", porOpcao: { prop: "tamanho", codigos: { "0.4": "99258", "0.6": "99260", "0.8": "99262", "1": "99264" } }, etapa: "Drenagem", se: [{ prop: "material", valores: ["concreto"] }, { prop: "tamanho", valores: ["0.4", "0.6", "0.8", "1"] }] },
    ],
  },
  {
    // Boca de lobo junto à guia: caixa com a guia chapéu (SINAPI 97935 a 97957) e, se pedida, grelha de ferro fundido por cima.
    id: "bocaDeLobo", nome: "Boca de lobo", grupo: "Drenagem", desenho: "ponto", tipos: ["drenagem", "urbanizacao", "manutencao"], cor: "#1f4f72", principal: "unidade",
    props: [
      { chave: "tipo", nome: "Tipo", tipo: "opcao", padrao: "simples", opcoes: [{ valor: "simples", nome: "Simples, 0,60 × 1,00 × 1,20 m" }, { valor: "dupla", nome: "Dupla, 0,60 × 2,20 × 1,20 m" }] },
      { chave: "material", nome: "Caixa", tipo: "opcao", padrao: "premoldado", opcoes: [{ valor: "premoldado", nome: "Concreto pré-moldado" }, { valor: "tijolo", nome: "Tijolo cerâmico maciço" }, { valor: "bloco", nome: "Bloco de concreto" }] },
      { chave: "grelha", nome: "Grelha", tipo: "opcao", padrao: "nao", opcoes: [{ valor: "nao", nome: "Só a abertura na guia" }, { valor: "sim", nome: "Com grelha de ferro fundido" }] },
    ],
    regras: [
      { chave: "bocaPremoldada", nome: "Caixa de boca de lobo em concreto pré-moldado", unidade: "UN", medida: "unidade", etapa: "Drenagem", se: { prop: "material", valores: ["premoldado"] }, porOpcao: { prop: "tipo", codigos: { simples: "97935", dupla: "97936" } } },
      { chave: "bocaTijolo", nome: "Caixa de boca de lobo em tijolo maciço", unidade: "UN", medida: "unidade", etapa: "Drenagem", se: { prop: "material", valores: ["tijolo"] }, porOpcao: { prop: "tipo", codigos: { simples: "97949", dupla: "97950" } } },
      { chave: "bocaBloco", nome: "Caixa de boca de lobo em bloco de concreto", unidade: "UN", medida: "unidade", etapa: "Drenagem", se: { prop: "material", valores: ["bloco"] }, porOpcao: { prop: "tipo", codigos: { simples: "97956", dupla: "97957" } } },
      { chave: "grelha", nome: "Grelha de ferro fundido 30 × 100 cm", unidade: "UN", medida: "unidade", codigo: "103003", etapa: "Drenagem", se: { prop: "grelha", valores: ["sim"] } },
      { chave: "grelha2", nome: "Segunda grelha da boca de lobo dupla", unidade: "UN", medida: "unidade", codigo: "103003", etapa: "Drenagem", se: [{ prop: "grelha", valores: ["sim"] }, { prop: "tipo", valores: ["dupla"] }] },
    ],
  },
  {
    // Poço de visita de drenagem em anéis pré-moldados; a composição exclui o tampão, que entra como insumo.
    id: "pocoVisita", nome: "Poço de visita", grupo: "Drenagem", desenho: "ponto", tipos: ["drenagem", "urbanizacao", "manutencao"], cor: "#1f4f72", principal: "unidade",
    props: [{ chave: "diametro", nome: "Diâmetro interno", tipo: "opcao", padrao: "1.2", opcoes: [{ valor: "1.2", nome: "1,20 m, profundidade 1,60 m" }, { valor: "1.5", nome: "1,50 m, profundidade 1,35 m" }] }],
    regras: [
      { chave: "pv", nome: "Poço de visita circular em concreto pré-moldado", unidade: "UN", medida: "unidade", etapa: "Drenagem", porOpcao: { prop: "diametro", codigos: { "1.2": "102457", "1.5": "102142" } } },
      { chave: "tampao", nome: "Tampão de ferro fundido Ø 60 cm, classe B125", unidade: "UN", medida: "unidade", codigo: "i:sinapi:6243", etapa: "Drenagem" },
    ],
  },
  // ----------------------------------------------------------------- mobiliário urbano (só o que a SINAPI orça com a peça)
  {
    id: "lixeira", nome: "Lixeira", grupo: "Mobiliário urbano", desenho: "ponto", tipos: URBANO, cor: "#4f6f52", principal: "unidade", props: [],
    regras: [{ chave: "lixeira", nome: "Lixeira metálica dupla 60 L sobre solo", unidade: "UN", medida: "unidade", codigo: "103310", etapa: "Urbanização" }],
  },
  {
    id: "arvore", nome: "Árvore", grupo: "Mobiliário urbano", desenho: "ponto", tipos: URBANO.concat("edificacao"), cor: "#3f7d3a", principal: "unidade", props: [],
    regras: [{ chave: "arvore", nome: "Plantio de árvore ornamental, muda de 2 a 4 m", unidade: "UN", medida: "unidade", codigo: "98511", etapa: "Urbanização" }],
  },
  {
    // Poste de aço cônico contínuo (SINAPI AF_04/2025): o tipo, a fixação e a altura escolhem a composição; a luminária LED e o relé entram por braço. A SINAPI não tem poste curvo duplo de 5 m: ele sai com 6 m, no preço e no 3D.
    id: "poste", nome: "Poste de iluminação", grupo: "Mobiliário urbano", desenho: "ponto", tipos: URBANO.concat("edificacao"), cor: "#6b7780", principal: "unidade",
    props: [
      { chave: "tipo", nome: "Tipo", tipo: "opcao", padrao: "simples", opcoes: [{ valor: "simples", nome: "Curvo simples (um braço)" }, { valor: "duplo", nome: "Curvo duplo (dois braços)" }, { valor: "reto", nome: "Reto (luminária no topo)" }] },
      { chave: "altura", nome: "Altura útil", tipo: "opcao", padrao: "7", opcoes: ["6", "7", "9"].map((h) => ({ valor: h, nome: `${h} m` })) },
      { chave: "fixacao", nome: "Fixação", tipo: "opcao", padrao: "flangeado", opcoes: [{ valor: "engastado", nome: "Engastado no solo" }, { valor: "flangeado", nome: "Flangeado em base de concreto" }] },
      { chave: "potencia", nome: "Luminária LED", tipo: "opcao", padrao: "137", opcoes: [{ valor: "50", nome: "33 a 50 W" }, { valor: "67", nome: "51 a 67 W" }, { valor: "97", nome: "68 a 97 W" }, { valor: "137", nome: "98 a 137 W" }, { valor: "180", nome: "138 a 180 W" }, { valor: "239", nome: "181 a 239 W" }, { valor: "350", nome: "240 a 350 W" }] },
    ],
    regras: [
      ...REGRAS_POSTE,
      { chave: "luminaria", nome: "Luminária LED para iluminação pública", unidade: "UN", medida: "unidade", porOpcao: { prop: "potencia", codigos: { "50": "101654", "67": "101655", "97": "101656", "137": "101657", "180": "101658", "239": "101659", "350": "101660" } }, etapa: "Iluminação pública" },
      { chave: "luminaria2", nome: "Luminária LED do segundo braço", unidade: "UN", medida: "unidade", porOpcao: { prop: "potencia", codigos: { "50": "101654", "67": "101655", "97": "101656", "137": "101657", "180": "101658", "239": "101659", "350": "101660" } }, etapa: "Iluminação pública", se: { prop: "tipo", valores: ["duplo"] } },
      { chave: "rele", nome: "Relé fotoelétrico para comando de iluminação externa", unidade: "UN", medida: "unidade", codigo: "101632", etapa: "Iluminação pública" },
      { chave: "rele2", nome: "Relé fotoelétrico do segundo braço", unidade: "UN", medida: "unidade", codigo: "101632", etapa: "Iluminação pública", se: { prop: "tipo", valores: ["duplo"] } },
    ],
  },
  {
    id: "placa", nome: "Placa de sinalização", grupo: "Mobiliário urbano", desenho: "ponto", tipos: URBANO, cor: "#b8322a", principal: "areaPlaca",
    props: [{ chave: "modelo", nome: "Placa", tipo: "opcao", padrao: "r1", opcoes: Object.entries(PLACAS).map(([v, x]) => ({ valor: v, nome: x.nome })) }],
    // SICRO: placa de aço com película retrorrefletiva e suporte galvanizado, cada um com fornecimento e implantação.
    regras: [
      { chave: "suporte", nome: "Suporte metálico galvanizado da placa, fornecimento e implantação", unidade: "UN", medida: "unidade", etapa: "Sinalização",
        porOpcao: { prop: "modelo", codigos: { r1: "sicro:5213855", circular: "sicro:5213863", advertencia: "sicro:5213863", indicacao: "sicro:5213865" } } },
      { chave: "placa", nome: "Placa de aço com película retrorrefletiva, fornecimento e implantação", unidade: "UN", medida: "unidade", etapa: "Sinalização", se: { prop: "modelo", valores: ["r1", "circular", "advertencia"] },
        porOpcao: { prop: "modelo", codigos: { r1: "sicro:5213444", circular: "sicro:5213440", advertencia: "sicro:5213464" } } },
      { chave: "chapa", nome: "Placa de alumínio com película retrorrefletiva e fixação", unidade: "M2", medida: "areaPlaca", codigo: "sco:ST 69.05.0150", etapa: "Sinalização", se: { prop: "modelo", valores: ["indicacao"] } },
    ],
  },
  {
    id: "pisoTatil", nome: "Piso tátil", grupo: "Pavimentação", desenho: "area", tipos: URBANO.concat("edificacao"), cor: "#d9a400", principal: "area",
    props: [{ chave: "tipo", nome: "Tipo", tipo: "opcao", padrao: "alerta", opcoes: [{ valor: "alerta", nome: "Alerta" }, { valor: "direcional", nome: "Direcional" }] }],
    regras: [{ chave: "pisoTatil", nome: "Piso podotátil de concreto assentado com argamassa", unidade: "M2", medida: "area", codigo: "104658", etapa: "Pavimentação" }],
  },
  // ----------------------------------------------------------------- forro, escada e rampa
  {
    id: "forro", nome: "Forro", grupo: "Pisos e cômodos", desenho: "area", tipos: PREDIAL, cor: "#d9cbb3", principal: "area",
    props: [
      { chave: "material", nome: "Material", tipo: "opcao", padrao: "gesso", opcoes: [{ valor: "gesso", nome: "Placas de gesso" }, { valor: "pvc", nome: "Réguas de PVC" }, { valor: "drywall", nome: "Drywall" }, { valor: "madeira", nome: "Madeira pinus" }] },
      { chave: "altura", nome: "Altura do forro", tipo: "numero", unidade: "m", padrao: 2.6, min: 2, max: 8, passo: 0.05 },
      { chave: "acabamento", nome: "Acabamento na borda", tipo: "opcao", padrao: "sim", opcoes: [{ valor: "sim", nome: "Com moldura ou roda-forro" }, { valor: "nao", nome: "Sem acabamento" }] },
    ],
    regras: [
      { chave: "forro", nome: "Forro", unidade: "M2", medida: "area", etapa: "Revestimentos", porOpcao: { prop: "material", codigos: { gesso: "96109", pvc: "96485", drywall: "96110", madeira: "96112" } } },
      { chave: "rodaforro", nome: "Acabamento do forro", unidade: "M", medida: "perimetro", etapa: "Revestimentos", se: { prop: "acabamento", valores: ["sim"] },
        porOpcao: { prop: "material", codigos: { gesso: "96120", pvc: "96121", drywall: "96121", madeira: "96121" } } },
    ],
  },
  {
    id: "escada", nome: "Escada", grupo: "Escadas e rampas", desenho: "ponto", tipos: PREDIAL, cor: "#8d8378", principal: "unidade",
    props: [
      { chave: "forma", nome: "Forma", tipo: "opcao", padrao: "reta", opcoes: [{ valor: "reta", nome: "Reta" }, { valor: "L", nome: "Em L, com patamar" }, { valor: "U", nome: "Em U, com patamar" }, { valor: "helicoidal", nome: "Helicoidal metálica" }] },
      { chave: "largura", nome: "Largura", tipo: "numero", unidade: "m", padrao: 0.9, min: 0.6, max: 2.4, passo: 0.05 },
      { chave: "altura", nome: "Altura a vencer (0 = até o próximo pavimento)", tipo: "numero", unidade: "m", padrao: 0, min: 0, max: 8, passo: 0.01 },
      { chave: "acabamento", nome: "Revestimento dos degraus", tipo: "opcao", padrao: "granito", opcoes: [{ valor: "granito", nome: "Granito" }, { valor: "nenhum", nome: "Concreto aparente" }] },
      { chave: "protecao", nome: "Proteção lateral", tipo: "opcao", padrao: "corrimao", opcoes: [{ valor: "corrimao", nome: "Corrimão de aço galvanizado" }, { valor: "guardacorpo", nome: "Guarda-corpo de aço galvanizado" }, { valor: "vidro", nome: "Guarda-corpo de vidro" }, { valor: "nenhum", nome: "Sem proteção" }] },
      { chave: "lados", nome: "Lados com proteção", tipo: "opcao", padrao: "1", opcoes: [{ valor: "1", nome: "Um lado" }, { valor: "2", nome: "Os dois lados" }] },
    ],
    regras: [
      { chave: "escada", nome: "Escada em concreto armado", unidade: "M3", medida: "volumeEscada", etapa: "Estrutura", se: { prop: "forma", valores: ["reta", "L", "U"] },
        porOpcao: { prop: "forma", codigos: { reta: "102073", L: "102075", U: "102074" } } },
      { chave: "helicoidal", nome: "Escada helicoidal em estrutura metálica, fornecimento e montagem", unidade: "KG", medida: "acoEscadaHelicoidal", codigo: "sco:ET 24.05.0180(B)", etapa: "Estrutura", se: { prop: "forma", valores: ["helicoidal"] } },
      { chave: "granito", nome: "Revestimento dos degraus em granito", unidade: "M2", medida: "areaDegraus", codigo: "106791", etapa: "Pisos", se: [{ prop: "acabamento", valores: ["granito"] }, { prop: "forma", valores: ["reta", "L", "U"] }] },
      { chave: "protecao", nome: "Proteção da escada", unidade: "M", medida: "corrimaoEscada", etapa: "Esquadrias", se: [{ prop: "protecao", valores: ["corrimao", "guardacorpo", "vidro"] }, { prop: "forma", valores: ["reta", "L", "U"] }],
        porOpcao: { prop: "protecao", codigos: { corrimao: "sco:ES 04.30.0050", guardacorpo: "99842", vidro: "sco:ES 04.30.0050" } } },
      { chave: "vidro", nome: "Vidro laminado 10 mm do guarda-corpo (1,10 m de altura)", unidade: "M2", medida: "areaGuardaCorpo", codigo: "sco:ES 44.05.0262", etapa: "Esquadrias", se: [{ prop: "protecao", valores: ["vidro"] }, { prop: "forma", valores: ["reta", "L", "U"] }] },
    ],
  },
  {
    id: "rampa", nome: "Rampa", grupo: "Escadas e rampas", desenho: "area", tipos: TODOS, cor: "#a7a69c", principal: "area",
    props: [
      { chave: "desnivel", nome: "Desnível a vencer (0 = até o piso da casa)", tipo: "numero", unidade: "m", padrao: 0, min: 0, max: 3, passo: 0.01 },
      { chave: "sobe", nome: "Sobe para", tipo: "opcao", padrao: "auto", opcoes: [{ valor: "auto", nome: "O lado que encosta na casa" }, { valor: "x1", nome: "A direita" }, { valor: "x0", nome: "A esquerda" }, { valor: "y0", nome: "Cima (na planta)" }, { valor: "y1", nome: "Baixo (na planta)" }] },
      { chave: "corrimao", nome: "Corrimão", tipo: "opcao", padrao: "sim", opcoes: [{ valor: "sim", nome: "Duplo, nos dois lados" }, { valor: "nao", nome: "Sem corrimão" }] },
    ],
    regras: [
      { chave: "piso", nome: "Rampa em concreto moldado in loco", unidade: "M2", medida: "areaRampa", codigo: "94992", etapa: "Pavimentação" },
      { chave: "corrimao", nome: "Corrimão duplo de aço galvanizado Ø 1 1/2\"", unidade: "M", medida: "corrimaoRampa", codigo: "99858", etapa: "Esquadrias", se: { prop: "corrimao", valores: ["sim"] } },
    ],
  },
  // ----------------------------------------------------------------- gerados pelo sistema (estrutura e cobertura)
  {
    id: "pilar", nome: "Pilares", grupo: "Estrutura", desenho: "ponto", tipos: [], cor: "#6d7378", principal: "volumeConcreto", automatico: true, props: [],
    regras: [
      { chave: "concreto", nome: "Concretagem de pilares, fck 25 MPa", unidade: "M3", medida: "volumeConcreto", codigo: "103669", etapa: "Estrutura" },
      { chave: "formaFab", nome: "Fabricação de fôrma para pilares", unidade: "M2", medida: "areaForma", codigo: "92269", etapa: "Estrutura" },
      { chave: "formaMont", nome: "Montagem e desmontagem de fôrma de pilares", unidade: "M2", medida: "areaForma", codigo: "92411", etapa: "Estrutura" },
      { chave: "aco10", nome: "Armação de pilares, aço CA-50 10 mm", unidade: "KG", medida: "acoLongitudinal", codigo: "92762", etapa: "Estrutura" },
      { chave: "aco5", nome: "Estribos de pilares, aço CA-60 5 mm", unidade: "KG", medida: "acoEstribo", codigo: "92759", etapa: "Estrutura" },
    ],
  },
  {
    id: "viga", nome: "Vigas e cintas", grupo: "Estrutura", desenho: "linha", tipos: [], cor: "#6d7378", principal: "volumeConcreto", automatico: true,
    props: [{ chave: "andares", nome: "Edificação", tipo: "opcao", padrao: "um", opcoes: [{ valor: "um", nome: "Térrea" }, { valor: "varios", nome: "Com mais de um pavimento" }] }],
    regras: [
      { chave: "concreto", nome: "Concretagem de vigas, fck 25 MPa", unidade: "M3", medida: "volumeConcreto", etapa: "Estrutura", porOpcao: { prop: "andares", codigos: { um: "103682", varios: "103683" } } },
      { chave: "formaFab", nome: "Fabricação de fôrma para vigas", unidade: "M2", medida: "areaForma", codigo: "92270", etapa: "Estrutura" },
      { chave: "formaMont", nome: "Montagem e desmontagem de fôrma de vigas", unidade: "M2", medida: "areaForma", codigo: "92447", etapa: "Estrutura" },
      { chave: "aco10", nome: "Armação de vigas, aço CA-50 10 mm", unidade: "KG", medida: "acoLongitudinal", codigo: "92762", etapa: "Estrutura" },
      { chave: "aco5", nome: "Estribos de vigas, aço CA-60 5 mm", unidade: "KG", medida: "acoEstribo", codigo: "92759", etapa: "Estrutura" },
    ],
  },
  {
    id: "baldrame", nome: "Viga baldrame", grupo: "Fundações", desenho: "linha", tipos: [], cor: "#6d7378", principal: "volumeConcreto", automatico: true, props: [],
    regras: [
      { chave: "escavacao", nome: "Escavação manual para viga baldrame", unidade: "M3", medida: "escavacaoVolume", codigo: "96527", etapa: "Fundações" },
      { chave: "forma", nome: "Fôrma para viga baldrame", unidade: "M2", medida: "areaForma", codigo: "96533", etapa: "Fundações" },
      { chave: "concreto", nome: "Concretagem de viga baldrame", unidade: "M3", medida: "volumeConcreto", codigo: "96555", etapa: "Fundações" },
      { chave: "aco10", nome: "Armação de viga baldrame, aço CA-50 10 mm", unidade: "KG", medida: "acoLongitudinal", codigo: "104919", etapa: "Fundações" },
      { chave: "aco5", nome: "Estribos de viga baldrame, aço CA-60 5 mm", unidade: "KG", medida: "acoEstribo", codigo: "104916", etapa: "Fundações" },
    ],
  },
  {
    id: "estaca", nome: "Estacas", grupo: "Fundações", desenho: "ponto", tipos: [], cor: "#6d7378", principal: "comprimento", automatico: true, props: [],
    regras: [{ chave: "broca", nome: "Estaca broca de concreto, Ø 25 cm", unidade: "M", medida: "comprimento", codigo: "101174", etapa: "Fundações" }],
  },
  {
    id: "sapata", nome: "Sapata corrida", grupo: "Fundações", desenho: "linha", tipos: [], cor: "#6d7378", principal: "volumeConcreto", automatico: true, props: [],
    regras: [
      { chave: "escavacao", nome: "Escavação manual para sapata corrida", unidade: "M3", medida: "escavacaoVolume", codigo: "96527", etapa: "Fundações" },
      { chave: "forma", nome: "Fôrma para sapata corrida", unidade: "M2", medida: "areaForma", codigo: "104925", etapa: "Fundações" },
      { chave: "concreto", nome: "Concretagem de sapata corrida", unidade: "M3", medida: "volumeConcreto", codigo: "104923", etapa: "Fundações" },
      { chave: "aco8", nome: "Armação de sapata corrida, aço CA-50 8 mm", unidade: "KG", medida: "acoLongitudinal", codigo: "104918", etapa: "Fundações" },
    ],
  },
  {
    id: "platibanda", nome: "Platibanda", grupo: "Cobertura", desenho: "linha", tipos: [], cor: "#9a5b3c", principal: "areaParede", automatico: true, props: [],
    regras: [
      { chave: "alvenaria", nome: "Alvenaria da platibanda", unidade: "M2", medida: "areaParede", codigo: "103328", etapa: "Paredes e vedações" },
      { chave: "chapisco", nome: "Chapisco da platibanda", unidade: "M2", medida: "areaFaces", codigo: "87893", etapa: "Revestimentos" },
      { chave: "massa", nome: "Emboço da platibanda (25 mm)", unidade: "M2", medida: "areaFaces", codigo: "87794", etapa: "Revestimentos" },
      { chave: "chapim", nome: "Chapim de concreto 14 × 10 cm moldado no local", unidade: "M", medida: "comprimento", codigo: "sco:ET 04.45.0100", etapa: "Cobertura" },
      { chave: "rufo", nome: "Rufo em chapa galvanizada", unidade: "M", medida: "comprimentoReto", codigo: "100327", etapa: "Cobertura" },
    ],
  },
  {
    id: "guardacorpo", nome: "Guarda-corpo", grupo: "Cobertura", desenho: "linha", tipos: [], cor: "#5f6b73", principal: "comprimento", automatico: true, props: [],
    regras: [{ chave: "guardacorpo", nome: "Guarda-corpo de aço galvanizado, 1,10 m", unidade: "M", medida: "comprimento", codigo: "99842", etapa: "Esquadrias" }],
  },
  {
    id: "quadro", nome: "Quadro de distribuição", grupo: "Instalações elétricas", desenho: "ponto", tipos: [], cor: "#6d7378", principal: "unidade", automatico: true, props: [],
    regras: [{ chave: "quadro", nome: "Quadro de distribuição de embutir, 6 disjuntores", unidade: "UN", medida: "unidade", codigo: "101876", etapa: "Instalações elétricas" }],
  },
  // ----------------------------------------------------------------- reservatórios e bombas
  {
    id: "reservatorio", nome: "Reservatório", grupo: "Reservatórios e bombas", desenho: "ponto", tipos: ["drenagem", "urbanizacao", "edificacao", "livre"], cor: "#3f7fa6", principal: "unidade",
    props: [{ chave: "modelo", nome: "Reservatório", tipo: "opcao", padrao: "pe1000", opcoes: [
      { valor: "pe500", nome: "Polietileno 500 L" }, { valor: "pe750", nome: "Polietileno 750 L" }, { valor: "pe1000", nome: "Polietileno 1.000 L" },
      { valor: "pe1500", nome: "Polietileno 1.500 L" }, { valor: "pe2000", nome: "Polietileno 2.000 L" }, { valor: "pe3000", nome: "Polietileno 3.000 L" },
      { valor: "fv500", nome: "Fibra de vidro 500 L" }, { valor: "fv1000", nome: "Fibra de vidro 1.000 L" }, { valor: "fv2000", nome: "Fibra de vidro 2.000 L" },
      { valor: "fv3000", nome: "Fibra de vidro 3.000 L" }, { valor: "fv5000", nome: "Fibra de vidro 5.000 L" }, { valor: "fv7000", nome: "Fibra de vidro 7.000 L" },
      { valor: "fv10000", nome: "Fibra de vidro 10.000 L" }, { valor: "fv15000", nome: "Fibra de vidro 15.000 L" }, { valor: "fv20000", nome: "Fibra de vidro 20.000 L" }] }],
    regras: [{ chave: "reservatorio", nome: "Caixa d'água, fornecimento e instalação", unidade: "UN", medida: "unidade", etapa: "Reservatórios", porOpcao: { prop: "modelo", codigos: {
      pe500: "102605", pe750: "102606", pe1000: "102607", pe1500: "102608", pe2000: "102609", pe3000: "102610",
      fv500: "102611", fv1000: "102613", fv2000: "102615", fv3000: "102616", fv5000: "102617", fv7000: "102618", fv10000: "102619", fv15000: "102620", fv20000: "102621" } } }],
  },
  {
    id: "bomba", nome: "Bomba centrífuga", grupo: "Reservatórios e bombas", desenho: "ponto", tipos: ["drenagem", "urbanizacao", "edificacao", "livre"], cor: "#2f5d7c", principal: "unidade",
    props: [{ chave: "potencia", nome: "Bomba", tipo: "opcao", padrao: "1", opcoes: [
      { valor: "0.5", nome: "0,5 cv monofásica, 6 a 20 mca" }, { valor: "1", nome: "1 cv trifásica, 14 a 40 mca" }, { valor: "1.5", nome: "1,5 cv trifásica, 10 a 24 mca" },
      { valor: "3", nome: "3 cv trifásica, 34 a 40 mca" }, { valor: "10", nome: "10 cv trifásica, 85 a 140 mca" }] }],
    regras: [{ chave: "bomba", nome: "Bomba centrífuga, fornecimento e instalação", unidade: "UN", medida: "unidade", etapa: "Reservatórios", porOpcao: { prop: "potencia", codigos: { "0.5": "102111", "1": "102113", "1.5": "102116", "3": "102118", "10": "102122" } } }],
  },
  // ----------------------------------------------------------------- obras de arte especiais (estimativa até o projeto estrutural)
  {
    id: "tabuleiro", nome: "Tabuleiro de ponte", grupo: "Ponte", desenho: "percurso", tipos: ["urbanizacao", "livre"], cor: "#8c8f93", principal: "comprimento",
    props: [
      { chave: "largura", nome: "Largura do tabuleiro", tipo: "numero", unidade: "m", padrao: 10, min: 3, max: 30, passo: 0.1 },
      { chave: "vao", nome: "Vão máximo entre apoios", tipo: "numero", unidade: "m", padrao: 15, min: 5, max: 35, passo: 0.5 },
      { chave: "vigas", nome: "Vigas pré-moldadas por vão", tipo: "numero", unidade: "un", padrao: 4, min: 2, max: 12, passo: 1 },
      { chave: "alturaViga", nome: "Altura das vigas", tipo: "numero", unidade: "m", padrao: 1.2, min: 0.5, max: 2.5, passo: 0.05 },
      { chave: "larguraViga", nome: "Largura da alma das vigas", tipo: "numero", unidade: "m", padrao: 0.4, min: 0.2, max: 0.8, passo: 0.05 },
      { chave: "espLaje", nome: "Espessura da laje", tipo: "numero", unidade: "m", padrao: 0.2, min: 0.15, max: 0.4, passo: 0.01 },
      { chave: "taxaAco", nome: "Taxa de armadura", tipo: "numero", unidade: "kg/m³", padrao: 100, min: 40, max: 250, passo: 5 },
      { chave: "cota", nome: "Altura do tabuleiro sobre o terreno", tipo: "numero", unidade: "m", padrao: 6, min: 1, max: 30, passo: 0.1 },
      { chave: "borda", nome: "Proteção lateral", tipo: "opcao", padrao: "barreira", opcoes: [{ valor: "barreira", nome: "Barreira de concreto New Jersey" }, { valor: "guardacorpo", nome: "Guarda-corpo metálico para pedestres" }] },
    ],
    regras: [
      { chave: "concreto", nome: "Concreto fck 35 MPa da laje e das vigas", unidade: "M3", medida: "oae:concreto", codigo: "sicro:1107904", etapa: "Superestrutura" },
      { chave: "aco", nome: "Armação em aço CA-50", unidade: "KG", medida: "oae:aco", codigo: "sicro:0407819", etapa: "Superestrutura" },
      { chave: "formaLaje", nome: "Fôrma de compensado resinado 12 mm da laje", unidade: "M2", medida: "oae:formaLaje", codigo: "sicro:3108001", etapa: "Superestrutura" },
      { chave: "formaVigas", nome: "Fôrma metálica para vigas pré-moldadas", unidade: "M2", medida: "oae:formaVigas", codigo: "sicro:3106427", etapa: "Superestrutura" },
      { chave: "lancamento", nome: "Lançamento de viga pré-moldada com guindaste", unidade: "UN", medida: "oae:lancamento", codigo: "sicro:3806420", etapa: "Superestrutura" },
      { chave: "apoios", nome: "Aparelho de apoio de neoprene fretado", unidade: "DM3", medida: "oae:apoios", codigo: "sicro:0307732", etapa: "Superestrutura" },
      { chave: "juntas", nome: "Junta de dilatação em elastômero, perfil VV 25 × 50 mm", unidade: "M", medida: "oae:juntas", codigo: "sicro:0307734", etapa: "Superestrutura" },
      { chave: "barreira", nome: "Barreira de concreto New Jersey moldada no local", unidade: "M", medida: "oae:bordas", codigo: "sicro:3713617", etapa: "Acabamentos da ponte", se: { prop: "borda", valores: ["barreira"] } },
      { chave: "guardacorpo", nome: "Guarda-corpo e corrimão metálico", unidade: "M", medida: "oae:bordas", codigo: "sicro:3806386", etapa: "Acabamentos da ponte", se: { prop: "borda", valores: ["guardacorpo"] } },
    ],
  },
  {
    id: "passarela", nome: "Passarela metálica", grupo: "Passarela", desenho: "percurso", tipos: ["urbanizacao", "livre"], cor: "#5d6b78", principal: "comprimento",
    props: [
      { chave: "vao", nome: "Vão da superestrutura", tipo: "opcao", padrao: "25", opcoes: [{ valor: "15", nome: "PL-15 (15 m)" }, { valor: "20", nome: "PL-20 (20 m)" }, { valor: "25", nome: "PL-25 (25 m)" }, { valor: "30", nome: "PL-30 (30 m)" }, { valor: "35", nome: "PL-35 (35 m)" }] },
      { chave: "largura", nome: "Largura útil", tipo: "numero", unidade: "m", padrao: 2, min: 1.5, max: 4, passo: 0.1 },
      { chave: "espPiso", nome: "Espessura do piso de concreto", tipo: "numero", unidade: "m", padrao: 0.1, min: 0.08, max: 0.2, passo: 0.01 },
      { chave: "taxaAco", nome: "Taxa de armadura do piso", tipo: "numero", unidade: "kg/m³", padrao: 80, min: 30, max: 200, passo: 5 },
      { chave: "cota", nome: "Altura livre sob a passarela", tipo: "numero", unidade: "m", padrao: 5.5, min: 2.5, max: 12, passo: 0.1 },
    ],
    regras: [
      { chave: "superestrutura", nome: "Fabricação de superestrutura metálica de passarela (exceto piso)", unidade: "UN", medida: "oae:vaos", etapa: "Superestrutura", porOpcao: { prop: "vao", codigos: { "15": "sicro:3806400", "20": "sicro:3806399", "25": "sicro:3806387", "30": "sicro:3806397", "35": "sicro:3806396" } } },
      { chave: "lancamento", nome: "Lançamento da superestrutura metálica com guindaste", unidade: "UN", medida: "oae:vaos", codigo: "sicro:3806401", etapa: "Superestrutura" },
      { chave: "piso", nome: "Concreto fck 30 MPa do piso", unidade: "M3", medida: "oae:piso", codigo: "sicro:1107900", etapa: "Superestrutura" },
      { chave: "pisoAco", nome: "Armação do piso em aço CA-50", unidade: "KG", medida: "oae:pisoAco", codigo: "sicro:0407819", etapa: "Superestrutura" },
      { chave: "guardacorpo", nome: "Guarda-corpo e corrimão metálico para passarela", unidade: "M", medida: "oae:guardaCorpo", codigo: "sicro:3806386", etapa: "Acabamentos da passarela" },
    ],
  },
  {
    id: "pilarPonte", nome: "Apoio (pilares e estacas)", grupo: "Ponte", desenho: "ponto", tipos: ["urbanizacao", "livre"], cor: "#6d7378", principal: "unidade",
    props: [
      { chave: "quantidade", nome: "Pilares no apoio", tipo: "numero", unidade: "un", padrao: 2, min: 1, max: 8, passo: 1 },
      { chave: "diametro", nome: "Diâmetro do pilar", tipo: "numero", unidade: "m", padrao: 1, min: 0.4, max: 2.5, passo: 0.05 },
      { chave: "altura", nome: "Altura do pilar", tipo: "numero", unidade: "m", padrao: 6, min: 1, max: 30, passo: 0.1 },
      { chave: "afastamento", nome: "Afastamento entre pilares", tipo: "numero", unidade: "m", padrao: 5, min: 1, max: 20, passo: 0.1 },
      { chave: "taxaAco", nome: "Taxa de armadura do pilar", tipo: "numero", unidade: "kg/m³", padrao: 120, min: 40, max: 300, passo: 5 },
      { chave: "diametroEstaca", nome: "Diâmetro da estaca escavada", tipo: "numero", unidade: "m", padrao: 1, min: 0.6, max: 2.5, passo: 0.05 },
      { chave: "comprimentoEstaca", nome: "Comprimento da estaca", tipo: "numero", unidade: "m", padrao: 12, min: 3, max: 50, passo: 0.5 },
      { chave: "taxaEstaca", nome: "Taxa de armadura da estaca", tipo: "numero", unidade: "kg/m³", padrao: 60, min: 20, max: 200, passo: 5 },
    ],
    regras: [
      { chave: "estaca", nome: "Estaca escavada com fluido estabilizante", unidade: "M3", medida: "oae:estaca", codigo: "sicro:2306072", etapa: "Fundações da ponte" },
      { chave: "acoEstaca", nome: "Armação de estaca escavada em aço CA-50", unidade: "KG", medida: "oae:acoEstaca", codigo: "sicro:2306076", etapa: "Fundações da ponte" },
      { chave: "concreto", nome: "Concreto fck 35 MPa dos pilares", unidade: "M3", medida: "oae:concreto", codigo: "sicro:1107904", etapa: "Mesoestrutura" },
      { chave: "aco", nome: "Armação dos pilares em aço CA-50", unidade: "KG", medida: "oae:aco", codigo: "sicro:0407819", etapa: "Mesoestrutura" },
      { chave: "forma", nome: "Fôrma curva de compensado resinado", unidade: "M2", medida: "oae:forma", codigo: "sicro:3107970", etapa: "Mesoestrutura" },
    ],
  },
  // ----------------------------------------------------------------- recuperação estrutural
  {
    id: "reparoConcreto", nome: "Reparo de concreto", grupo: "Recuperação estrutural", desenho: "area", tipos: ["manutencao", "reforma", "edificacao", "livre"], cor: "#9aa3a8", principal: "area",
    props: [
      { chave: "local", nome: "Onde fica", tipo: "opcao", padrao: "teto", opcoes: [{ valor: "teto", nome: "Fundo de laje ou viga" }, { valor: "piso", nome: "Piso ou face superior" }] },
      { chave: "profundidade", nome: "Profundidade do reparo", tipo: "numero", unidade: "m", padrao: 0.03, min: 0.01, max: 0.15, passo: 0.005 },
      { chave: "preparo", nome: "Remoção do concreto solto", tipo: "opcao", padrao: "manual", opcoes: [{ valor: "manual", nome: "Apicoamento manual" }, { valor: "mecanizado", nome: "Apicoamento mecanizado" }] },
      { chave: "material", nome: "Material de reparo", tipo: "opcao", padrao: "argamassa", opcoes: [{ valor: "argamassa", nome: "Argamassa para reparo, lançamento manual" }, { valor: "microconcreto", nome: "Microconcreto para reparo" }, { valor: "polimerica", nome: "Argamassa polimérica projetada" }] },
      { chave: "pe", nome: "Pé-direito (fundo da laje)", tipo: "numero", unidade: "m", padrao: 2.8, min: 2, max: 12, passo: 0.05 },
    ],
    regras: [
      { chave: "apicoamento", nome: "Apicoamento de concreto", unidade: "M2", medida: "area", etapa: "Recuperação estrutural", porOpcao: { prop: "preparo", codigos: { manual: "sicro:1600408", mecanizado: "sicro:3806413" } } },
      { chave: "limpeza", nome: "Limpeza do concreto com jato d'água sob pressão", unidade: "M2", medida: "area", codigo: "sicro:3806402", etapa: "Recuperação estrutural" },
      { chave: "reparo", nome: "Reparo com argamassa ou microconcreto", unidade: "M3", medida: "volume", etapa: "Recuperação estrutural", porOpcao: { prop: "material", codigos: { argamassa: "sicro:1109680", microconcreto: "sicro:1108059", polimerica: "sicro:1107748" } } },
    ],
  },
  {
    id: "fissura", nome: "Tratamento de fissura", grupo: "Recuperação estrutural", desenho: "percurso", tipos: ["manutencao", "reforma", "edificacao", "livre"], cor: "#3b3f44", principal: "comprimento",
    props: [
      { chave: "local", nome: "Onde fica", tipo: "opcao", padrao: "teto", opcoes: [{ valor: "teto", nome: "Fundo de laje ou viga" }, { valor: "piso", nome: "Piso ou face superior" }] },
      { chave: "tratamento", nome: "Tratamento", tipo: "opcao", padrao: "injecao", opcoes: [{ valor: "injecao", nome: "Injeção de resina epóxi com selagem" }, { valor: "selagem", nome: "Só selagem superficial com epóxi" }] },
      { chave: "consumoSelagem", nome: "Consumo de resina na selagem", tipo: "numero", unidade: "kg/m", padrao: 0.25, min: 0.05, max: 2, passo: 0.05 },
      { chave: "consumoInjecao", nome: "Consumo de resina na injeção", tipo: "numero", unidade: "kg/m", padrao: 0.2, min: 0.02, max: 3, passo: 0.02 },
      { chave: "espacamento", nome: "Espaçamento dos bicos", tipo: "numero", unidade: "m", padrao: 0.25, min: 0.1, max: 0.6, passo: 0.05 },
      { chave: "pe", nome: "Pé-direito (fundo da laje)", tipo: "numero", unidade: "m", padrao: 2.8, min: 2, max: 12, passo: 0.05 },
    ],
    regras: [
      { chave: "selagem", nome: "Selagem superficial de fissuras com epóxi de alta viscosidade", unidade: "KG", medida: "oae:selagem", codigo: "sicro:4915653", etapa: "Recuperação estrutural" },
      { chave: "injecao", nome: "Injeção de resina epóxi de baixa viscosidade em fissuras", unidade: "KG", medida: "oae:injecao", codigo: "sicro:4915645", etapa: "Recuperação estrutural", se: { prop: "tratamento", valores: ["injecao"] } },
      { chave: "bicos", nome: "Bico de adesão para injeção de epóxi", unidade: "UN", medida: "oae:bicos", codigo: "sicro:4915652", etapa: "Recuperação estrutural", se: { prop: "tratamento", valores: ["injecao"] } },
    ],
  },
  // ----------------------------------------------------------------- peças
  {
    id: "bacia", nome: "Bacia sanitária", grupo: "Louças e equipamentos", desenho: "ponto", tipos: PREDIAL, cor: "#e9eef2", principal: "unidade",
    props: [],
    regras: [{ chave: "bacia", nome: "Bacia sanitária com caixa acoplada", unidade: "UN", medida: "unidade", codigo: "86932", etapa: "Louças e metais" }],
  },
  {
    id: "lavatorio", nome: "Lavatório", grupo: "Louças e equipamentos", desenho: "ponto", tipos: PREDIAL, cor: "#e9eef2", principal: "unidade",
    props: [{ chave: "material", nome: "Material da cuba", tipo: "opcao", padrao: "louca", opcoes: [{ valor: "louca", nome: "Louça" }, { valor: "inox", nome: "Aço inox" }] }],
    regras: [{ chave: "lavatorio", nome: "Lavatório suspenso com torneira", unidade: "UN", medida: "unidade", codigo: "86942", etapa: "Louças e metais", se: { prop: "material", valores: ["louca"] } },
      { chave: "lavatorio_inox", nome: "Cuba de inox com válvula e sifão", unidade: "UN", medida: "unidade", codigo: "86935", etapa: "Louças e metais", se: { prop: "material", valores: ["inox"] } },
      { chave: "torneira_inox", nome: "Torneira de mesa para lavatório", unidade: "UN", medida: "unidade", codigo: "86906", etapa: "Louças e metais", se: { prop: "material", valores: ["inox"] } }],
  },
];

// Ambientes e conjuntos: só opções; ao desenhar, viram os elementos comuns (ver conjuntos.ts).
for (const c of CONJUNTOS) CATALOGO.push({
  id: c.id, nome: c.nome, grupo: "Ambientes e conjuntos", desenho: "area", tipos: c.id === "conj-garagem" || c.id === "conj-piscina" ? TODOS : c.id === "conj-calcada" || c.id === "conj-drenagem" ? URBANO.concat("livre") : PREDIAL,
  cor: "#e58a3c", props: JSON.parse(JSON.stringify(c.props)) as Propriedade[], regras: [], principal: "area", conjunto: true,
});

export const itemDoCatalogo = (id: string) => CATALOGO.find((i) => i.id === id);

/** Todos os códigos de composição usados pelo catálogo, para buscar os preços de uma vez. */
export function codigosDoCatalogo(): string[] {
  const s = new Set<string>();
  for (const i of CATALOGO) for (const r of i.regras) {
    if (r.codigo) s.add(r.codigo);
    if (r.porOpcao) Object.values(r.porOpcao.codigos).forEach((c) => { if (c) s.add(c); });
    if (r.porFaixa) r.porFaixa.faixas.forEach((f) => { if (f.codigo) s.add(f.codigo); });
  }
  return [...s];
}

/**
 * Categorias do catálogo por tipo de obra, na ordem em que a obra acontece. Cada tipo mostra só o que faz
 * sentido para ele (manutenção não levanta casa nova; drenagem não tem pintura). A foto é de /fotos/obra/p.
 */
export type CategoriaCatalogo = { nome: string; foto: string; itens: string[] };
const C = (nome: string, foto: string, itens: string[]): CategoriaCatalogo => ({ nome, foto, itens });
const COMODOS = ["conj-sala", "conj-quarto", "conj-cozinha", "conj-banheiro", "conj-servico"];
export const CATEGORIAS_DO_TIPO: Record<TipoEstudo, CategoriaCatalogo[]> = {
  edificacao: [
    C("Paredes", "tijolo-ceramico", ["parede"]),
    C("Portas e janelas", "janela", ["porta", "janela"]),
    C("Pisos e forros", "piso-ceramico", ["piso", "forro"]),
    C("Telhados", "telha-ceramica", ["telhado"]),
    C("Área externa", "paisagismo", ["muro", "portao", "cerca", "calcada", "guia", "canteiro", "piscina", "deck"]),
    C("Pintura e revestimento", "pintura", ["pintura", "revestimento", "impermeabilizacao"]),
    C("Ambientes prontos", "modo-assunto", [...COMODOS, "conj-garagem", "conj-varanda", "conj-piscina"]),
    C("Lajes, escadas e rampas", "escada", ["laje", "escada", "rampa"]),
    C("Louças e esgoto", "loucas", ["bacia", "lavatorio", "tubo", "caixa"]),
    C("Terreno", "escavacao", ["escavacao", "aterro", "base"]),
  ],
  reforma: [
    C("Paredes", "tijolo-ceramico", ["parede"]),
    C("Portas e janelas", "janela", ["porta", "janela"]),
    C("Pisos e forros", "piso-ceramico", ["piso", "forro"]),
    C("Pintura e revestimento", "pintura", ["pintura", "revestimento", "impermeabilizacao"]),
    C("Louças", "loucas", ["bacia", "lavatorio"]),
    C("Ambientes prontos", "modo-assunto", COMODOS),
    C("Escadas e rampas", "escada", ["escada", "rampa"]),
  ],
  manutencao: [
    C("Paredes existentes", "reboco", ["parede"]),
    C("Pintura e revestimento", "pintura", ["pintura", "revestimento", "impermeabilizacao"]),
    C("Pisos e forros", "piso-ceramico", ["piso", "forro"]),
    C("Portas e janelas", "janela", ["porta", "janela"]),
    C("Telhados", "telha-ceramica", ["telhado"]),
    C("Louças", "loucas", ["bacia", "lavatorio"]),
    C("Calçadas e muros", "calcada", ["calcada", "guia", "muro", "portao", "cerca", "rampa"]),
    C("Drenagem", "drenagem", ["tubo", "caixa"]),
  ],
  urbanizacao: [
    C("Calçadas, pista e meio-fio", "calcada", ["calcada", "pista", "guia"]),
    C("Praças e jardins", "paisagismo", ["canteiro", "deck", "rampa"]),
    C("Muros e cercas", "bloco-concreto", ["muro", "portao", "cerca"]),
    C("Drenagem", "drenagem", ["tubo", "caixa"]),
    C("Terreno", "escavacao", ["escavacao", "aterro", "base"]),
  ],
  drenagem: [
    C("Tubos", "tubo-pvc", ["tubo"]),
    C("Caixas de passagem", "drenagem", ["caixa"]),
    C("Terreno", "escavacao", ["escavacao", "aterro", "base"]),
    C("Recomposição", "calcada", ["pista", "calcada", "guia"]),
  ],
  livre: [],
};
// Construção livre: as categorias da edificação nova mais o que só aparece nos outros tipos.
CATEGORIAS_DO_TIPO.livre = [
  ...CATEGORIAS_DO_TIPO.edificacao.map((c) => c.nome === "Louças e esgoto" ? C("Louças", "loucas", ["bacia", "lavatorio"]) : c),
  C("Drenagem", "drenagem", ["tubo", "caixa"]),
  C("Pavimentação", "calcada", ["pista"]),
];

export const categoriasDoTipo = (t: TipoEstudo) => (CATEGORIAS_DO_TIPO[t] ?? CATEGORIAS_DO_TIPO.livre)
  .map((c) => ({ ...c, itens: c.itens.filter((id) => CATALOGO.some((i) => i.id === id && !i.automatico)) }))
  .filter((c) => c.itens.length);
export const catalogoDoTipo = (t: TipoEstudo) => {
  const ids = new Set(categoriasDoTipo(t).flatMap((c) => c.itens));
  return CATALOGO.filter((i) => ids.has(i.id));
};

export const COR_PADRAO_PINTURA = "#f4efe6";
export const corValida = (valor: unknown): valor is string => typeof valor === "string" && /^#[\da-f]{6}$/i.test(valor);
export const corDaPintura = (valor: unknown) => corValida(valor) ? valor.toLowerCase() : COR_PADRAO_PINTURA;
