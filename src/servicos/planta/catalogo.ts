/**
 * Catálogo do modo construção: o que se desenha, como se desenha, quais propriedades tem
 * e quais serviços gera. Cada regra aponta a composição da base (código SINAPI) e a medida que a alimenta.
 * Um mesmo desenho pode gerar vários serviços, cada um com a sua memória de cálculo.
 */

export type TipoEstudo = "edificacao" | "reforma" | "urbanizacao" | "drenagem" | "manutencao";
export const TIPOS_ESTUDO: TipoEstudo[] = ["edificacao", "reforma", "urbanizacao", "drenagem", "manutencao"];
export const ROTULO_TIPO_ESTUDO: Record<TipoEstudo, string> = {
  edificacao: "Edificação nova",
  reforma: "Reforma interna",
  urbanizacao: "Urbanização",
  drenagem: "Drenagem",
  manutencao: "Manutenção",
};
/** Tipo de obra do cadastro quando o estudo vira obra. */
export const TIPO_OBRA_DO_ESTUDO: Record<TipoEstudo, "edificacao" | "reforma" | "urbanizacao" | "saneamento"> = {
  edificacao: "edificacao", reforma: "reforma", urbanizacao: "urbanizacao", drenagem: "saneamento", manutencao: "reforma",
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
  | "areaParede" | "areaFaces" | "comprimento" | "comprimentoReto" | "comprimentoCurvo" | "volumeParede"
  | "vaos" | "areaVao" | "larguraVao" | "areaFace"
  | "area" | "perimetro" | "volume" | "perimetroReto" | "perimetroCurvo"
  | "valaVolume" | "reaterroVolume" | "unidade"
  | "areaTelhado" | "cumeeira" | "beiral"
  | "piscinaEscavacao" | "piscinaSuperficie" | "piscinaConcreto" | "piscinaTubos";

export type Regra = {
  chave: string;
  nome: string;
  unidade: "M" | "M2" | "M3" | "UN";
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
  /** Para encaixes: em quais itens ele entra. */
  hospedeiros?: string[];
  /** Medida principal mostrada no cursor. */
  principal: Medida;
};

const TODOS: TipoEstudo[] = [...TIPOS_ESTUDO];
const PREDIAL: TipoEstudo[] = ["edificacao", "reforma", "manutencao"];
const URBANO: TipoEstudo[] = ["urbanizacao", "drenagem", "manutencao"];

const altura = (padrao: number): Propriedade => ({ chave: "altura", nome: "Altura", tipo: "numero", unidade: "m", padrao, min: 0.1, max: 12, passo: 0.05 });
const espessura = (padrao: number): Propriedade => ({ chave: "espessura", nome: "Espessura", tipo: "numero", unidade: "m", padrao, min: 0.05, max: 0.6, passo: 0.01 });
const profundidade = (padrao: number): Propriedade => ({ chave: "profundidade", nome: "Profundidade", tipo: "numero", unidade: "m", padrao, min: 0.02, max: 6, passo: 0.01 });
const criterioVaos: Propriedade = {
  chave: "vaos", nome: "Desconto de vãos", tipo: "opcao", padrao: "integral",
  opcoes: [{ valor: "integral", nome: "Desconta o vão inteiro" }, { valor: "acima2", nome: "Desconta o que passar de 2 m²" }, { valor: "nenhum", nome: "Não desconta" }],
};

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
      { chave: "chapisco", nome: "Chapisco", unidade: "M2", medida: "areaFaces", codigo: "87878", etapa: "Revestimentos", se: { prop: "material", valores: ["bloco"] } },
      { chave: "massa", nome: "Massa única", unidade: "M2", medida: "areaFaces", codigo: "104959", etapa: "Revestimentos", se: { prop: "material", valores: ["bloco"] } },
      { chave: "demolicao", nome: "Demolição de alvenaria", unidade: "M3", medida: "volumeParede", codigo: "97622", etapa: "Demolições e remoções", quando: "remover" },
    ],
  },
  {
    id: "muro", nome: "Muro", grupo: "Paredes e vedações", desenho: "linha", tipos: TODOS, cor: "#7d4a33", principal: "areaParede",
    props: [{ chave: "material", nome: "Material do muro", tipo: "opcao", padrao: "ceramico", opcoes: [{ valor: "ceramico", nome: "Bloco cerâmico" }, { valor: "tijolo", nome: "Tijolo maciço" }, { valor: "concreto", nome: "Bloco de concreto" }] }, altura(2.0), espessura(0.15), { chave: "revestir", nome: "Chapisco e massa", tipo: "opcao", padrao: "2", opcoes: [{ valor: "2", nome: "Nas duas faces" }, { valor: "1", nome: "Só na face A" }, { valor: "0", nome: "Sem revestimento" }] }],
    regras: [
      { chave: "alvenaria", nome: "Alvenaria do muro", unidade: "M2", medida: "areaParede", codigo: "103328", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["ceramico"] } },
      { chave: "tijolo", nome: "Muro de tijolo maciço", unidade: "M2", medida: "areaParede", codigo: "101159", etapa: "Muros e fechamentos", se: { prop: "material", valores: ["tijolo"] } },
      { chave: "concreto", nome: "Muro de bloco de concreto", unidade: "M2", medida: "areaParede", porFaixa: { prop: "espessura", faixas: [{ ate: 0.115, codigo: "103316" }, { ate: 0.165, codigo: "103318" }, { ate: 9, codigo: "103320" }] }, etapa: "Muros e fechamentos", se: { prop: "material", valores: ["concreto"] } },
      { chave: "chapisco", nome: "Chapisco", unidade: "M2", medida: "areaFaces", codigo: "87878", etapa: "Muros e fechamentos" },
      { chave: "massa", nome: "Massa única", unidade: "M2", medida: "areaFaces", codigo: "104959", etapa: "Muros e fechamentos" },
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
    props: [{ chave: "material", nome: "Material da guia", tipo: "opcao", padrao: "cimento", opcoes: [{ valor: "cimento", nome: "Concreto pré-moldado" }] }],
    regras: [
      { chave: "reta", nome: "Guia reta", unidade: "M", medida: "comprimentoReto", codigo: "94273", etapa: "Pavimentação", se: { prop: "material", valores: ["cimento"] } },
      { chave: "curva", nome: "Guia curva", unidade: "M", medida: "comprimentoCurvo", codigo: "94274", etapa: "Pavimentação", se: { prop: "material", valores: ["cimento"] } },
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
    ],
    regras: [
      { chave: "porta", nome: "Kit de porta de madeira", unidade: "UN", medida: "unidade", codigo: "91332", etapa: "Esquadrias", se: { prop: "material", valores: ["madeira"] } },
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
    ],
    regras: [
      { chave: "janela", nome: "Janela de alumínio de correr", unidade: "M2", medida: "areaVao", codigo: "94570", etapa: "Esquadrias", se: { prop: "material", valores: ["aluminio"] } },
      { chave: "janela_madeira", nome: "Janela de madeira", unidade: "M2", medida: "areaVao", etapa: "Esquadrias", se: { prop: "material", valores: ["madeira"] },
        porOpcao: { prop: "abertura", codigos: { correr: "100672", basculante: "100669", maximar: "100668", abrir: "100666" } } },
      { chave: "verga", nome: "Verga", unidade: "M", medida: "larguraVao", codigo: "105024", etapa: "Paredes e vedações" },
      { chave: "contraverga", nome: "Contraverga", unidade: "M", medida: "larguraVao", codigo: "105028", etapa: "Paredes e vedações" },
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
    props: [{ chave: "cor", nome: "Cor da tinta", tipo: "cor", padrao: "#f4efe6" }, { chave: "material", nome: "Acabamento da tinta", tipo: "opcao", padrao: "fosco", opcoes: [{ valor: "fosco", nome: "Fosco (látex standard)" }, { valor: "acetinado", nome: "Acetinado (látex premium)" }] }, 
      { chave: "de", nome: "Altura inicial", tipo: "numero", unidade: "m", padrao: 0, min: 0, max: 12, passo: 0.05 },
      { chave: "ate", nome: "Altura final (0 = até o topo)", tipo: "numero", unidade: "m", padrao: 0, min: 0, max: 12, passo: 0.05 },
    ],
    regras: [
      { chave: "selador", nome: "Fundo selador", unidade: "M2", medida: "areaFace", codigo: "88485", etapa: "Pintura" },
      { chave: "massa", nome: "Massa látex", unidade: "M2", medida: "areaFace", codigo: "88495", etapa: "Pintura" },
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
    ],
    regras: [
      { chave: "contrapiso", nome: "Contrapiso", unidade: "M2", medida: "area", codigo: "87624", etapa: "Pisos", se: { prop: "contrapiso", valores: ["sim"] } },
      { chave: "piso", nome: "Revestimento de piso", unidade: "M2", medida: "area", porOpcao: { prop: "acabamento", codigos: { ceramico: "87255", porcelanato: "87263" } }, etapa: "Pisos" },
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
    ],
    regras: [
      { chave: "laje", nome: "Laje pré-moldada treliçada, enchimento cerâmico", unidade: "M2", medida: "area", etapa: "Estrutura", se: { prop: "enchimento", valores: ["ceramica"] },
        porOpcao: { prop: "lt", codigos: { "12": "101947", "16": "101948", "20": "101949", "25": "101950" } } },
      { chave: "lajeEps", nome: "Laje pré-moldada treliçada, enchimento em EPS", unidade: "M2", medida: "area", etapa: "Estrutura", se: { prop: "enchimento", valores: ["eps"] },
        porOpcao: { prop: "lt", codigos: { "12": "101951", "16": "101952", "20": "101953", "25": "101954" } } },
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
      ] },
      { chave: "inclinacao", nome: "Inclinação", tipo: "numero", unidade: "%", padrao: 30, min: 5, max: 100, passo: 1 },
      { chave: "cumeeira", nome: "Cumeeira", tipo: "opcao", padrao: "auto", opcoes: [{ valor: "auto", nome: "No sentido do lado maior" }, { valor: "x", nome: "Na horizontal da planta" }, { valor: "y", nome: "Na vertical da planta" }] },
      { chave: "altura", nome: "Altura do apoio (respaldo)", tipo: "numero", unidade: "m", padrao: 2.8, min: 2, max: 12, passo: 0.05 },
      { chave: "beiral", nome: "Beiral", tipo: "numero", unidade: "m", padrao: 0.5, min: 0, max: 1.5, passo: 0.05 },
      { chave: "calha", nome: "Calha nos beirais", tipo: "opcao", padrao: "nao", opcoes: [{ valor: "nao", nome: "Sem calha" }, { valor: "sim", nome: "Calha galvanizada 50 cm" }] },
    ],
    regras: [
      { chave: "trama", nome: "Trama de madeira (ripas, caibros e terças)", unidade: "M2", medida: "areaTelhado", codigo: "92539", etapa: "Cobertura",
        se: [{ prop: "forma", valores: ["uma", "duas"] }, { prop: "telha", valores: ["ceramica", "colonial", "concreto"] }] },
      { chave: "trama4", nome: "Trama de madeira (ripas, caibros e terças), mais de 2 águas", unidade: "M2", medida: "areaTelhado", codigo: "92540", etapa: "Cobertura",
        se: [{ prop: "forma", valores: ["quatro"] }, { prop: "telha", valores: ["ceramica", "colonial", "concreto"] }] },
      { chave: "tercas", nome: "Trama de madeira (terças)", unidade: "M2", medida: "areaTelhado", codigo: "92543", etapa: "Cobertura", se: { prop: "telha", valores: ["fibrocimento", "metalica"] } },
      { chave: "telhamento", nome: "Telhamento", unidade: "M2", medida: "areaTelhado", etapa: "Cobertura", se: { prop: "forma", valores: ["uma", "duas"] },
        porOpcao: { prop: "telha", codigos: { ceramica: "94195", colonial: "94201", concreto: "94189", fibrocimento: "94207", metalica: "94213" } } },
      { chave: "telhamento4", nome: "Telhamento, mais de 2 águas", unidade: "M2", medida: "areaTelhado", etapa: "Cobertura", se: { prop: "forma", valores: ["quatro"] },
        porOpcao: { prop: "telha", codigos: { ceramica: "94198", colonial: "94204", concreto: "94192", fibrocimento: "94207", metalica: "94213" } } },
      { chave: "cumeeira", nome: "Cumeeira", unidade: "M", medida: "cumeeira", etapa: "Cobertura", se: { prop: "forma", valores: ["duas"] },
        porOpcao: { prop: "telha", codigos: { ceramica: "94221", colonial: "94221", concreto: "94222", fibrocimento: "94223", metalica: "100326" } } },
      { chave: "cumeeira4", nome: "Cumeeira e espigões", unidade: "M", medida: "cumeeira", etapa: "Cobertura", se: { prop: "forma", valores: ["quatro"] },
        porOpcao: { prop: "telha", codigos: { ceramica: "94219", colonial: "94219", concreto: "94220", fibrocimento: "94223", metalica: "100326" } } },
      { chave: "calha", nome: "Calha em chapa galvanizada, 50 cm", unidade: "M", medida: "beiral", codigo: "94228", etapa: "Cobertura", se: { prop: "calha", valores: ["sim"] } },
    ],
  },
  {
    id: "piscina", nome: "Piscina", grupo: "Área de lazer", desenho: "area", tipos: TODOS, cor: "#2386a1", principal: "area",
    props: [
      profundidade(1.4), espessura(0.2),
      { chave: "sistema", nome: "Sistema construtivo", tipo: "opcao", padrao: "concreto", opcoes: [{ valor: "concreto", nome: "Concreto" }, { valor: "fibra", nome: "Casco de fibra" }] },
      { chave: "folga", nome: "Folga de escavação por lado", tipo: "numero", unidade: "m", padrao: 0.5, min: 0, max: 3, passo: 0.05 },
      { chave: "rede", nome: "Traçado hidráulico estimado", tipo: "numero", unidade: "m", padrao: 10, min: 0, max: 500, passo: 0.1 },
      { chave: "descarte", nome: "Transporte e descarte incluídos", tipo: "opcao", padrao: "nao", opcoes: [{ valor: "nao", nome: "Não" }, { valor: "sim", nome: "Sim" }] },
    ],
    regras: [
      { chave: "escavar", nome: "Escavação manual da piscina", codigo: "93358", unidade: "M3", medida: "piscinaEscavacao", etapa: "Movimento de terra" },
      { chave: "descarte", nome: "Carga, transporte e descarte de material da piscina", unidade: "M3", medida: "piscinaEscavacao", etapa: "Movimento de terra", se: { prop: "descarte", valores: ["sim"] } },
      { chave: "lastro", nome: "Preparo e regularização da base da piscina", unidade: "M2", medida: "area", etapa: "Piscinas" },
      { chave: "concreto", nome: "Concretagem da piscina", unidade: "M3", medida: "piscinaConcreto", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "formas", nome: "Formas e armadura da piscina conforme projeto estrutural", unidade: "UN", medida: "unidade", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "impermeabilizar", nome: "Impermeabilização interna da piscina", unidade: "M2", medida: "piscinaSuperficie", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "revestir", nome: "Revestimento interno da piscina", unidade: "M2", medida: "piscinaSuperficie", etapa: "Piscinas", se: { prop: "sistema", valores: ["concreto"] } },
      { chave: "casco", nome: "Fornecimento e instalação do casco de fibra", unidade: "UN", medida: "unidade", etapa: "Piscinas", se: { prop: "sistema", valores: ["fibra"] } },
      { chave: "borda", nome: "Borda da piscina", unidade: "M", medida: "perimetro", etapa: "Piscinas" },
      { chave: "tubos", nome: "Tubulação da piscina conforme traçado", unidade: "M", medida: "piscinaTubos", etapa: "Piscinas" },
      { chave: "equipamentos", nome: "Conjunto de filtragem, acessórios e instalação", unidade: "UN", medida: "unidade", etapa: "Piscinas" },
      { chave: "testes", nome: "Teste de estanqueidade e partida da piscina", unidade: "UN", medida: "unidade", etapa: "Piscinas" },
    ],
  },
  {
    id: "deck", nome: "Deck", grupo: "Área de lazer", desenho: "area", tipos: TODOS, cor: "#916046", principal: "area",
    props: [{ chave: "material", nome: "Material", tipo: "opcao", padrao: "madeira", opcoes: [{ valor: "madeira", nome: "Madeira" }, { valor: "wpc", nome: "Compósito WPC" }] }],
    regras: [
      { chave: "madeira", nome: "Deck de madeira com estrutura de apoio e fixações", unidade: "M2", medida: "area", etapa: "Pavimentação", se: { prop: "material", valores: ["madeira"] } },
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
    props: [{ chave: "material", nome: "Material do tubo", tipo: "opcao", padrao: "concreto", opcoes: [{ valor: "concreto", nome: "Concreto" }, { valor: "pead", nome: "Plástico corrugado (PVC 400, PEAD 600)" }] }, 
      { chave: "diametro", nome: "Diâmetro", tipo: "opcao", padrao: "400", opcoes: [{ valor: "400", nome: "400 mm" }, { valor: "600", nome: "600 mm" }] },
      { chave: "largura", nome: "Largura da vala", tipo: "numero", unidade: "m", padrao: 1.0, min: 0.3, max: 3, passo: 0.05 },
      profundidade(1.2),
    ],
    regras: [
      { chave: "tubo", nome: "Tubo de concreto para drenagem", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "400": "95568", "600": "92212" } }, etapa: "Drenagem", se: { prop: "material", valores: ["concreto"] } },
      { chave: "tubo_pead", nome: "Tubo corrugado de dupla parede", unidade: "M", medida: "comprimento", porOpcao: { prop: "diametro", codigos: { "400": "90706", "600": "90708" } }, etapa: "Drenagem", se: { prop: "material", valores: ["pead"] } },
      { chave: "vala", nome: "Escavação de vala", unidade: "M3", medida: "valaVolume", codigo: "93358", etapa: "Drenagem" },
      { chave: "reaterro", nome: "Reaterro da vala", unidade: "M3", medida: "reaterroVolume", codigo: "93382", etapa: "Drenagem" },
    ],
  },
  {
    id: "caixa", nome: "Caixa de passagem 60×60", grupo: "Drenagem", desenho: "ponto", tipos: ["drenagem", "urbanizacao", "manutencao", "edificacao"], cor: "#1f4f72", principal: "unidade",
    props: [],
    regras: [{ chave: "caixa", nome: "Caixa de passagem 0,60×0,60×0,60 m", unidade: "UN", medida: "unidade", codigo: "97902", etapa: "Drenagem" }],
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

export const itemDoCatalogo = (id: string) => CATALOGO.find((i) => i.id === id);

/** Todos os códigos de composição usados pelo catálogo, para buscar os preços de uma vez. */
export function codigosDoCatalogo(): string[] {
  const s = new Set<string>();
  for (const i of CATALOGO) for (const r of i.regras) {
    if (r.codigo) s.add(r.codigo);
    if (r.porOpcao) Object.values(r.porOpcao.codigos).forEach((c) => s.add(c));
    if (r.porFaixa) r.porFaixa.faixas.forEach((f) => s.add(f.codigo));
  }
  return [...s];
}

export const catalogoDoTipo = (t: TipoEstudo) => CATALOGO.filter((i) => i.tipos.includes(t));

export const COR_PADRAO_PINTURA = "#f4efe6";
export const corValida = (valor: unknown): valor is string => typeof valor === "string" && /^#[\da-f]{6}$/i.test(valor);
export const corDaPintura = (valor: unknown) => corValida(valor) ? valor.toLowerCase() : COR_PADRAO_PINTURA;
