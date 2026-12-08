/**
 * Classificação do modo construção: Categoria → Tipo de obra → Forma de começar.
 *
 * O tipo de obra define o que se desenha (ferramentas, materiais, variantes e conjuntos). Ele fica guardado
 * no próprio desenho (geometria.classificacao e geometria.frentes), sem mexer na classificação cadastral
 * da obra nem na coluna `tipo` do estudo, que continua com a família antiga (edificacao, reforma...) para
 * o BDI, a convenção de reforma e os fluxos que já existem.
 *
 * Uma obra pode ter várias frentes de trabalho (recapeamento + calçadas + drenagem). Cada frente tem o seu
 * tipo e o seu catálogo; a planta mostra todas ao mesmo tempo.
 */
import type { TipoObraBdi } from "../calculo";
import { CATALOGO, type CategoriaCatalogo, type TipoEstudo } from "./catalogo";
import type { Elemento, Geometria } from "./quantitativos";

export type Inicio = "terreno" | "ambiente" | "mapa" | "pdf" | "salva" | "area";
export const ROTULO_INICIO: Record<Inicio, { nome: string; texto: string }> = {
  terreno: { nome: "Criar terreno plano", texto: "Informe largura e profundidade do lote e ajuste o contorno no editor." },
  ambiente: { nome: "Criar ambiente", texto: "Informe as medidas do cômodo ou da área a reformar." },
  mapa: { nome: "Importar rua pelo mapa", texto: "Recorte a área no mapa. As ruas viram uma planta editável, sem orçamento." },
  pdf: { nome: "Anexar planta do AutoCAD", texto: "Abre o terreno e já pede o DXF. Os andares são identificados pelo desenho." },
  salva: { nome: "Abrir planta salva", texto: "Começa a partir de um estudo já desenhado, que fica preservado." },
  area: { nome: "Desenhar a área", texto: "Informe as medidas da área de trabalho e desenhe por cima." },
};

export type Cadastro = "edificacao" | "pavimentacao" | "saneamento" | "reforma" | "urbanizacao" | "outro";

export type TipoObra = {
  id: string;
  nome: string;
  categoria: string;
  /** Outras categorias em que o tipo também aparece (ex.: muro de contenção em Estruturas especiais). */
  tambemEm?: string[];
  resumo: string;
  /** Família antiga do estudo (coluna `tipo`): BDI, convenção de reforma e compatibilidade. */
  familia: TipoEstudo;
  /** Tipo do cadastro quando o estudo vira obra. */
  cadastro: Cadastro;
  bdi: TipoObraBdi;
  inicios: Inicio[];
  /** Trabalha pavimento por pavimento (níveis e alturas). */
  andares: boolean;
  /** Situação com que os itens nascem (reforma desenha o existente; demolição, o que sai). */
  situacaoPadrao?: Partial<Record<string, "executar" | "existente" | "remover">>;
  /** Grupos do catálogo, na ordem do trabalho. Vazio: tipo ainda em preparação (não abre). */
  grupos: CategoriaCatalogo[];
  /** Palavras que a pessoa usa para procurar, além do nome dos itens. */
  sinonimos?: Record<string, string>;
  /** Disciplinas do Catálogo das bases (contextos.ts) que fazem sentido para o tipo. */
  contexto: string;
};

export type CategoriaObra = { id: string; nome: string; resumo: string; foto: string };

export const CATEGORIAS_OBRA: CategoriaObra[] = [
  { id: "edificacoes", nome: "Edificações", resumo: "Casas, prédios, edifícios comerciais e galpões.", foto: "tijolo-ceramico" },
  { id: "reformas", nome: "Reformas e manutenção predial", resumo: "Intervenções em imóveis existentes.", foto: "reboco" },
  { id: "vias", nome: "Obras em vias públicas", resumo: "Pavimentação, manutenção viária, calçadas e drenagem da rua.", foto: "asfalto" },
  { id: "urbanizacao", nome: "Urbanização e áreas externas", resumo: "Praças, parques, estacionamentos e lazer.", foto: "paisagismo" },
  { id: "saneamento", nome: "Saneamento e drenagem", resumo: "Água, esgoto, drenagem de lote e reservatórios.", foto: "tubo-pvc" },
  { id: "terraplenagem", nome: "Terraplenagem e contenções", resumo: "Preparo do terreno, corte, aterro e muros de contenção.", foto: "escavacao" },
  { id: "especiais", nome: "Estruturas especiais", resumo: "Pontes, passarelas, travessias e contenções.", foto: "ponte" },
];

const G = (nome: string, foto: string, itens: string[]): CategoriaCatalogo => ({ nome, foto, itens });
const COMODOS = ["conj-sala", "conj-quarto", "conj-cozinha", "conj-banheiro", "conj-servico"];

// Grupos reaproveitados entre tipos (mesmo item, mesma identidade no catálogo central).
const PAREDES = G("Paredes", "tijolo-ceramico", ["parede"]);
const ESQUADRIAS = G("Portas e janelas", "janela", ["porta", "janela"]);
const PISOS_FORROS = G("Pisos e forros", "piso-ceramico", ["piso", "forro"]);
const TELHADOS = G("Telhados", "telha-ceramica", ["telhado"]);
const ACABAMENTOS = G("Pintura e revestimento", "pintura", ["pintura", "revestimento", "impermeabilizacao"]);
const LOUCAS = G("Louças", "loucas", ["bacia", "lavatorio"]);
const TERRENO = G("Terreno", "escavacao", ["escavacao", "aterro", "base"]);
const CALCADAS = G("Calçadas e acessibilidade", "calcada", ["calcada", "guia", "pisoTatil", "rampa", "conj-calcada"]);
const DRENAGEM = G("Drenagem", "drenagem", ["tubo", "caixa", "bocaDeLobo", "pocoVisita", "conj-drenagem"]);
const MOBILIARIO = G("Mobiliário e paisagismo", "mobiliario", ["canteiro", "arvore", "lixeira", "placa", "poste"]);
const MANUT_VIARIA = G("Reparos do pavimento", "asfalto", ["recapeamento", "fresagem", "tapaBuraco", "selagemTrinca", "reparoBorda"]);
const PAVIMENTO = G("Pavimento", "asfalto", ["pista", "recapeamento"]);
const REDES = G("Redes de água e esgoto", "tubo-pvc", ["redeAgua", "redeEsgoto", "pvEsgoto"]);
const SINALIZACAO = G("Sinalização", "sinalizacao", ["faixaPintada", "tacha", "placa"]);
const RECOMPOSICAO = G("Recomposição", "asfalto", ["pista", "recapeamento", "calcada", "guia"]);

const EDIFICACAO = [
  PAREDES, ESQUADRIAS, PISOS_FORROS, TELHADOS,
  G("Área externa", "paisagismo", ["muro", "portao", "cerca", "calcada", "guia", "canteiro", "piscina", "deck"]),
  ACABAMENTOS,
  G("Ambientes prontos", "modo-assunto", [...COMODOS, "conj-garagem", "conj-varanda", "conj-piscina"]),
  G("Lajes, escadas e rampas", "escada", ["laje", "escada", "rampa"]),
  G("Louças e esgoto", "loucas", ["bacia", "lavatorio", "tubo", "caixa"]),
  TERRENO,
];

const T = (t: Omit<TipoObra, "contexto"> & { contexto?: string }): TipoObra => ({ contexto: t.familia === "livre" ? "edificacao" : t.familia, ...t });

export const TIPOS_OBRA: TipoObra[] = [
  // ---------------------------------------------------------------- edificações
  T({ id: "casa", nome: "Casa unifamiliar", categoria: "edificacoes", resumo: "Paredes, esquadrias, pisos, cobertura, instalações, acabamentos e área externa.",
    familia: "edificacao", cadastro: "edificacao", bdi: "edificacoes", inicios: ["terreno", "pdf", "salva"], andares: true, grupos: EDIFICACAO }),
  T({ id: "predio", nome: "Prédio residencial", categoria: "edificacoes", resumo: "Pavimento por pavimento: estrutura, lajes, escadas, fachada e unidades.",
    familia: "edificacao", cadastro: "edificacao", bdi: "edificacoes", inicios: ["terreno", "pdf", "salva"], andares: true,
    grupos: [PAREDES, ESQUADRIAS, PISOS_FORROS, G("Lajes, escadas e rampas", "escada", ["laje", "escada", "rampa"]), TELHADOS, ACABAMENTOS,
      G("Unidades e ambientes", "modo-assunto", [...COMODOS, "conj-varanda"]), G("Louças e esgoto", "loucas", ["bacia", "lavatorio", "tubo", "caixa"]),
      G("Área externa e garagem", "paisagismo", ["muro", "portao", "calcada", "guia", "canteiro", "conj-garagem"]), TERRENO] }),
  T({ id: "comercial", nome: "Edifício comercial ou institucional", categoria: "edificacoes", resumo: "Salas, sanitários, circulação, acessibilidade e fachada.",
    familia: "edificacao", cadastro: "edificacao", bdi: "edificacoes", inicios: ["terreno", "pdf", "salva"], andares: true,
    grupos: [PAREDES, ESQUADRIAS, PISOS_FORROS, G("Lajes, escadas e rampas", "escada", ["laje", "escada", "rampa"]), TELHADOS, ACABAMENTOS,
      G("Sanitários", "loucas", ["conj-banheiro", "bacia", "lavatorio"]), G("Acessibilidade e área externa", "calcada", ["calcada", "pisoTatil", "guia", "muro", "portao", "canteiro"]), TERRENO] }),
  T({ id: "galpao", nome: "Galpão", categoria: "edificacoes", resumo: "Fechamento, piso industrial, cobertura metálica e portões.",
    familia: "edificacao", cadastro: "edificacao", bdi: "edificacoes", inicios: ["terreno", "pdf", "salva"], andares: false,
    grupos: [PAREDES, G("Portões, portas e janelas", "portao", ["portao", "porta", "janela"]), G("Piso", "concreto", ["piso", "calcada"]), TELHADOS,
      ACABAMENTOS, G("Sanitário e apoio", "loucas", ["conj-banheiro", "bacia", "lavatorio"]), G("Pátio e drenagem", "drenagem", ["pista", "guia", "tubo", "caixa", "muro", "cerca"]), TERRENO] }),

  // ---------------------------------------------------------------- reformas e manutenção predial
  T({ id: "reforma-geral", nome: "Reforma geral", categoria: "reformas", resumo: "Demolir e levantar paredes, trocar esquadrias, pisos, louças e acabamentos.",
    familia: "reforma", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: true, situacaoPadrao: { parede: "existente" },
    grupos: [PAREDES, ESQUADRIAS, PISOS_FORROS, ACABAMENTOS, LOUCAS, G("Ambientes prontos", "modo-assunto", COMODOS), G("Escadas e rampas", "escada", ["escada", "rampa"])] }),
  T({ id: "reforma-banheiro", nome: "Reforma de banheiro", categoria: "reformas", resumo: "Demolição, impermeabilização, revestimentos, louças e metais.",
    familia: "reforma", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: false, situacaoPadrao: { parede: "existente" },
    grupos: [G("Banheiro completo", "loucas", ["conj-banheiro"]), PAREDES, G("Piso e forro", "piso-ceramico", ["piso", "forro"]),
      G("Impermeabilização e revestimento", "azulejo", ["impermeabilizacao", "revestimento", "pintura"]), LOUCAS, ESQUADRIAS],
    sinonimos: { bacia: "vaso privada sanitario", lavatorio: "pia cuba", revestimento: "azulejo ceramica porcelanato", impermeabilizacao: "manta box" } }),
  T({ id: "reforma-cozinha", nome: "Reforma de cozinha", categoria: "reformas", resumo: "Revestimentos, piso, bancada, pontos e pintura.",
    familia: "reforma", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: false, situacaoPadrao: { parede: "existente" },
    grupos: [G("Cozinha completa", "bancada", ["conj-cozinha"]), PAREDES, G("Piso e forro", "piso-ceramico", ["piso", "forro"]), ACABAMENTOS, LOUCAS, ESQUADRIAS] }),
  T({ id: "manutencao-predial", nome: "Manutenção predial", categoria: "reformas", resumo: "Pintura, revestimento, impermeabilização, telhado, esquadrias e louças.",
    familia: "manutencao", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: true, situacaoPadrao: { parede: "existente" },
    grupos: [G("Paredes existentes", "reboco", ["parede"]), ACABAMENTOS, PISOS_FORROS, ESQUADRIAS, TELHADOS, LOUCAS] }),
  T({ id: "fachada", nome: "Fachada", categoria: "reformas", resumo: "Recuperação de pintura, revestimento, impermeabilização e esquadrias externas.",
    familia: "manutencao", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: true, situacaoPadrao: { parede: "existente" },
    grupos: [G("Paredes da fachada", "reboco", ["parede"]), ACABAMENTOS, ESQUADRIAS] }),
  T({ id: "cobertura", nome: "Cobertura", categoria: "reformas", resumo: "Troca de telhas, calhas, impermeabilização de laje.",
    familia: "manutencao", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: true, situacaoPadrao: { parede: "existente" },
    grupos: [TELHADOS, G("Laje e impermeabilização", "impermeabilizacao", ["laje", "impermeabilizacao"]), G("Paredes de apoio", "reboco", ["parede"])] }),
  T({ id: "acessibilidade", nome: "Acessibilidade predial", categoria: "reformas", resumo: "Rampas, piso tátil, portas largas e sanitário acessível.",
    familia: "reforma", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: true, situacaoPadrao: { parede: "existente" },
    grupos: [G("Rampas e escadas", "escada", ["rampa", "escada"]), G("Piso tátil e calçada", "calcada", ["pisoTatil", "calcada", "piso"]), ESQUADRIAS, G("Sanitário acessível", "loucas", ["conj-banheiro", "bacia", "lavatorio"]), PAREDES] }),
  T({ id: "demolicao", nome: "Demolição seletiva", categoria: "reformas", resumo: "Retirada de paredes, pisos, forros, revestimentos, esquadrias e telhado.",
    familia: "reforma", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: true,
    situacaoPadrao: { parede: "remover", piso: "remover", forro: "remover", revestimento: "remover", porta: "remover", janela: "remover", telhado: "remover", bacia: "remover", lavatorio: "remover", calcada: "remover" },
    grupos: [PAREDES, G("Pisos, forros e revestimentos", "demolicao", ["piso", "forro", "revestimento"]), ESQUADRIAS, TELHADOS, LOUCAS, G("Área externa", "calcada", ["calcada", "muro"])] }),
  T({ id: "recuperacao-estrutural", nome: "Recuperação estrutural", categoria: "reformas", resumo: "Reparo de concreto, tratamento de fissuras e proteção da estrutura.",
    familia: "manutencao", cadastro: "reforma", bdi: "edificacoes", inicios: ["ambiente", "salva", "pdf"], andares: true,
    grupos: [G("Recuperação do concreto", "armacao", ["reparoConcreto", "fissura"]), G("Proteção e acabamento", "impermeabilizacao", ["impermeabilizacao", "pintura", "revestimento"]), G("Paredes e pisos", "tijolo-ceramico", ["parede", "piso"])],
    sinonimos: { reparoConcreto: "armadura exposta corrosao desplacamento cobrimento graute argamassa polimerica", fissura: "trinca rachadura injecao epoxi selagem" } }),

  // ---------------------------------------------------------------- vias públicas
  T({ id: "pavimentacao", nome: "Pavimentação", categoria: "vias", resumo: "Subleito, sub-base, base, asfalto, intertravado e meio-fio.",
    familia: "urbanizacao", cadastro: "pavimentacao", bdi: "rodovias", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "pavimentacao",
    grupos: [PAVIMENTO, G("Meio-fio e sarjeta", "meio-fio", ["guia"]), G("Calçadas", "calcada", ["calcada", "pisoTatil", "rampa"]), TERRENO],
    sinonimos: { pista: "asfalto cbuq pavimento", recapeamento: "asfalto faixa capa" } }),
  T({ id: "manutencao-viaria", nome: "Manutenção viária", categoria: "vias", resumo: "Tapa-buraco, fresagem, recapeamento, selagem e reparo de bordas.",
    familia: "urbanizacao", cadastro: "pavimentacao", bdi: "rodovias", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "pavimentacao",
    grupos: [MANUT_VIARIA, G("Meio-fio e sarjeta", "meio-fio", ["guia"]), G("Sinalização", "sinalizacao", ["placa"])],
    sinonimos: { recapeamento: "asfalto cbuq capa faixa", tapaBuraco: "buraco remendo panela", selagemTrinca: "trinca fissura", reparoBorda: "borda remendo profundo", fresagem: "fresar raspagem" } }),
  T({ id: "calcadas", nome: "Calçadas e acessibilidade", categoria: "vias", resumo: "Remoção, base, piso, guia, rampas, acessos e piso tátil.",
    familia: "urbanizacao", cadastro: "urbanizacao", bdi: "edificacoes", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "urbanizacao",
    grupos: [CALCADAS, G("Arborização e mobiliário", "paisagismo", ["canteiro", "arvore", "lixeira", "placa", "poste"])],
    sinonimos: { calcada: "passeio piso", guia: "meio fio", pisoTatil: "alerta direcional" } }),
  T({ id: "drenagem-viaria", nome: "Drenagem viária", categoria: "vias", resumo: "Vala, tubos, caixas, sarjeta, bocas de lobo, poços de visita e reaterro.",
    familia: "drenagem", cadastro: "saneamento", bdi: "saneamento", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "drenagem",
    grupos: [DRENAGEM, G("Sarjeta e meio-fio", "meio-fio", ["guia"]), TERRENO, G("Recomposição", "asfalto", ["pista", "calcada"])],
    sinonimos: { tubo: "rede galeria manilha vala", bocaDeLobo: "boca de leao captacao", pocoVisita: "pv" } }),
  T({ id: "geometria-viaria", nome: "Geometria viária", categoria: "vias", resumo: "Alargamento, canteiros centrais, ilhas e retornos.",
    familia: "urbanizacao", cadastro: "pavimentacao", bdi: "rodovias", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "pavimentacao",
    grupos: [PAVIMENTO, G("Meio-fio, canteiros e ilhas", "meio-fio", ["guia", "canteiro"]), G("Calçadas", "calcada", ["calcada", "pisoTatil", "rampa"]), G("Sinalização", "sinalizacao", ["placa"]), TERRENO] }),
  T({ id: "ciclovia", nome: "Ciclovia", categoria: "vias", resumo: "Pista em asfalto ou concreto, segregação e sinalização.",
    familia: "urbanizacao", cadastro: "pavimentacao", bdi: "rodovias", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "urbanizacao",
    grupos: [G("Pista", "asfalto", ["pista", "recapeamento", "calcada"]), G("Segregação", "meio-fio", ["guia", "canteiro"]), G("Sinalização", "sinalizacao", ["placa"])] }),
  T({ id: "redes-via", nome: "Redes de água e esgoto na via", categoria: "vias", resumo: "Assentamento de redes com recomposição do pavimento.",
    familia: "drenagem", cadastro: "saneamento", bdi: "saneamento", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "saneamento",
    grupos: [REDES, TERRENO, RECOMPOSICAO, G("Sinalização da obra", "sinalizacao", ["placa"])],
    sinonimos: { redeAgua: "adutora distribuicao pba agua", redeEsgoto: "coletor esgoto manilha", pvEsgoto: "pv poco" } }),
  T({ id: "iluminacao", nome: "Iluminação pública", categoria: "vias", resumo: "Postes, braços, luminárias e rede.", familia: "urbanizacao", cadastro: "urbanizacao", bdi: "edificacoes", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "urbanizacao",
    grupos: [G("Postes e luminárias", "iluminacao", ["poste"]), G("Recomposição", "calcada", ["calcada", "pisoTatil", "escavacao", "aterro"])], sinonimos: { poste: "luminaria led braco iluminacao" } }),
  T({ id: "sinalizacao", nome: "Sinalização viária", categoria: "vias", resumo: "Pintura de faixas, tachas e placas.", familia: "urbanizacao", cadastro: "pavimentacao", bdi: "rodovias", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "pavimentacao",
    grupos: [SINALIZACAO, G("Calçada e travessia", "calcada", ["pisoTatil", "rampa"])], sinonimos: { faixaPintada: "faixa pedestre zebrada pintura tinta", tacha: "olho de gato tachao" } }),
  T({ id: "paradas", nome: "Paradas de ônibus", categoria: "vias", resumo: "Plataforma, acessibilidade, sinalização e mobiliário.", familia: "urbanizacao", cadastro: "urbanizacao", bdi: "edificacoes", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "urbanizacao",
    grupos: [G("Plataforma e acessibilidade", "calcada", ["calcada", "guia", "pisoTatil", "rampa"]), G("Sinalização e mobiliário", "sinalizacao", ["placa", "faixaPintada", "lixeira", "poste", "arvore"])] }),

  // ---------------------------------------------------------------- urbanização
  T({ id: "praca", nome: "Praça", categoria: "urbanizacao", resumo: "Passeios, canteiros, mobiliário, arborização e acessibilidade.",
    familia: "urbanizacao", cadastro: "urbanizacao", bdi: "edificacoes", inicios: ["area", "salva", "pdf"], andares: false,
    grupos: [CALCADAS, MOBILIARIO, G("Lazer", "deck", ["deck", "piscina"]), G("Muros e cercas", "cerca", ["muro", "portao", "cerca"]), DRENAGEM, TERRENO] }),
  T({ id: "parque", nome: "Parque e paisagismo", categoria: "urbanizacao", resumo: "Caminhos, gramados, plantio, cercamento e drenagem.",
    familia: "urbanizacao", cadastro: "urbanizacao", bdi: "edificacoes", inicios: ["area", "salva", "pdf"], andares: false,
    grupos: [G("Caminhos", "calcada", ["calcada", "guia", "pisoTatil", "rampa"]), MOBILIARIO, G("Cercamento", "cerca", ["cerca", "muro", "portao"]), DRENAGEM, TERRENO] }),
  T({ id: "estacionamento", nome: "Estacionamento", categoria: "urbanizacao", resumo: "Pavimento, meio-fio, canteiros, drenagem e sinalização.",
    familia: "urbanizacao", cadastro: "urbanizacao", bdi: "edificacoes", inicios: ["area", "mapa", "salva", "pdf"], andares: false,
    grupos: [G("Pavimento", "asfalto", ["pista", "calcada"]), G("Meio-fio e canteiros", "meio-fio", ["guia", "canteiro", "arvore"]), G("Sinalização", "sinalizacao", ["placa", "pisoTatil"]), DRENAGEM, TERRENO] }),
  T({ id: "lazer", nome: "Área de lazer e quadra", categoria: "urbanizacao", resumo: "Piso de concreto, alambrado, piscina, deck e acessos.",
    familia: "urbanizacao", cadastro: "urbanizacao", bdi: "edificacoes", inicios: ["area", "salva", "pdf"], andares: false,
    grupos: [G("Pisos", "concreto", ["calcada", "deck"]), G("Alambrado e muros", "cerca", ["cerca", "muro", "portao"]), G("Piscina", "piscina", ["conj-piscina", "piscina"]), MOBILIARIO, DRENAGEM, TERRENO] }),
  T({ id: "area-externa", nome: "Área externa", categoria: "urbanizacao", resumo: "Muros, portões, calçadas, jardins, garagem e piscina.",
    familia: "urbanizacao", cadastro: "urbanizacao", bdi: "edificacoes", inicios: ["terreno", "area", "salva", "pdf"], andares: false,
    grupos: [G("Muros e portões", "bloco-concreto", ["muro", "portao", "cerca"]), G("Pisos e calçadas", "calcada", ["calcada", "guia", "pisoTatil", "rampa"]),
      G("Conjuntos", "modo-assunto", ["conj-garagem", "conj-piscina", "conj-calcada"]), G("Jardim e lazer", "paisagismo", ["canteiro", "arvore", "deck", "piscina"]), DRENAGEM, TERRENO] }),

  // ---------------------------------------------------------------- saneamento
  T({ id: "drenagem-lote", nome: "Drenagem de lote", categoria: "saneamento", resumo: "Tubos, caixas de passagem, valas e reaterro dentro do lote.",
    familia: "drenagem", cadastro: "saneamento", bdi: "saneamento", inicios: ["terreno", "area", "salva", "pdf"], andares: false, contexto: "drenagem",
    grupos: [G("Tubos e caixas", "tubo-pvc", ["tubo", "caixa"]), G("Recomposição", "calcada", ["calcada", "guia"]), TERRENO] }),
  T({ id: "agua", nome: "Rede de água", categoria: "saneamento", resumo: "Redes de distribuição em PVC PBA, valas e recomposição.", familia: "drenagem", cadastro: "saneamento", bdi: "saneamento", inicios: ["area", "mapa", "salva", "pdf"], andares: false, contexto: "saneamento",
    grupos: [G("Rede de água", "tubo-pvc", ["redeAgua"]), TERRENO, RECOMPOSICAO] }),
  T({ id: "esgoto", nome: "Rede de esgoto", categoria: "saneamento", resumo: "Coletores em PVC, poços de visita, valas e recomposição.", familia: "drenagem", cadastro: "saneamento", bdi: "saneamento", inicios: ["area", "mapa", "salva", "pdf"], andares: false, contexto: "saneamento",
    grupos: [G("Rede de esgoto", "tubo-pvc", ["redeEsgoto", "pvEsgoto"]), TERRENO, RECOMPOSICAO] }),
  T({ id: "reservatorio", nome: "Reservatório e elevatória", categoria: "saneamento", resumo: "Caixas d'água, bombas, abrigo e rede de recalque.", familia: "drenagem", cadastro: "saneamento", bdi: "saneamento", inicios: ["terreno", "area", "salva", "pdf"], andares: false, contexto: "saneamento",
    grupos: [G("Reservatórios e bombas", "tubo-pvc", ["reservatorio", "bomba"]), G("Abrigo das bombas", "tijolo-ceramico", ["parede", "porta", "piso", "telhado"]), G("Rede", "tubo-pvc", ["redeAgua", "tubo", "caixa"]), TERRENO, G("Fechamento", "cerca", ["cerca", "muro", "portao", "calcada"])],
    sinonimos: { reservatorio: "caixa dagua tanque fibra polietileno", bomba: "recalque elevatoria motobomba" } }),

  // ---------------------------------------------------------------- terraplenagem e contenções
  T({ id: "preparo-terreno", nome: "Preparo do terreno, corte e aterro", categoria: "terraplenagem", resumo: "Escavação, aterro compactado e base.",
    familia: "urbanizacao", cadastro: "outro", bdi: "edificacoes", inicios: ["terreno", "area", "salva", "pdf"], andares: false, contexto: "urbanizacao",
    grupos: [TERRENO, G("Fechamento", "cerca", ["cerca", "muro"])] }),
  T({ id: "contencao", nome: "Muro de contenção", categoria: "terraplenagem", tambemEm: ["especiais"], resumo: "Gabião, blocos segmentais, alvenaria estrutural e drenagem.",
    familia: "urbanizacao", cadastro: "outro", bdi: "edificacoes", inicios: ["terreno", "area", "salva", "pdf"], andares: false, contexto: "urbanizacao",
    grupos: [G("Muros", "bloco-concreto", ["muro"]), G("Drenagem", "drenagem", ["tubo", "caixa"]), TERRENO] }),
  T({ id: "taludes", nome: "Taludes e erosão", categoria: "terraplenagem", resumo: "Corte, aterro, proteção vegetal, drenagem superficial e contenção.", familia: "urbanizacao", cadastro: "outro", bdi: "edificacoes", inicios: ["terreno", "area", "salva", "pdf"], andares: false, contexto: "urbanizacao",
    grupos: [TERRENO, G("Proteção vegetal", "paisagismo", ["canteiro", "arvore"]), G("Drenagem superficial", "drenagem", ["guia", "tubo", "caixa"]), G("Contenção", "bloco-concreto", ["muro"])] }),

  // ---------------------------------------------------------------- estruturas especiais
  T({ id: "ponte", nome: "Ponte e pontilhão", categoria: "especiais", resumo: "Vigas pré-moldadas, laje, apoios, juntas e cabeceiras. Estimativa até o projeto estrutural.", familia: "urbanizacao", cadastro: "outro", bdi: "rodovias", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "pavimentacao",
    grupos: [G("Ponte", "ponte", ["tabuleiro", "pilarPonte"]), G("Pavimento e acessos", "asfalto", ["pista", "recapeamento", "calcada", "guia"]), G("Cabeceiras", "escavacao", ["escavacao", "aterro", "base", "muro"]), G("Drenagem", "drenagem", ["tubo", "caixa"]), G("Sinalização", "sinalizacao", ["placa", "faixaPintada"])],
    sinonimos: { tabuleiro: "superestrutura laje viga longarina", pilarPonte: "pilar estaca fundacao apoio mesoestrutura" } }),
  T({ id: "passarela", nome: "Passarela e travessia", categoria: "especiais", resumo: "Superestrutura metálica, piso, guarda-corpo, apoios e rampas. Estimativa até o projeto estrutural.", familia: "urbanizacao", cadastro: "outro", bdi: "rodovias", inicios: ["mapa", "area", "pdf"], andares: false, contexto: "urbanizacao",
    grupos: [G("Passarela", "estrutura-metalica", ["passarela", "pilarPonte"]), G("Acessos", "escada", ["rampa", "escada", "calcada", "pisoTatil"]), G("Cabeceiras", "escavacao", ["escavacao", "aterro", "base"]), G("Sinalização", "sinalizacao", ["placa"])],
    sinonimos: { passarela: "travessia pedestre metalica", pilarPonte: "pilar estaca fundacao apoio" } }),
];

export const tipoObra = (id: string | undefined | null) => TIPOS_OBRA.find((t) => t.id === id);
/** Tipo com catálogo próprio liberado (abre no modo construção). */
export const liberado = (t: TipoObra) => t.grupos.length > 0 && t.inicios.length > 0;
export const tiposDaCategoria = (c: string) => TIPOS_OBRA.filter((t) => t.categoria === c || t.tambemEm?.includes(c));
export const categoriaObra = (id: string) => CATEGORIAS_OBRA.find((c) => c.id === id);

/** Grupos do catálogo do tipo, só com itens existentes e desenháveis. */
export function gruposDoTipo(id: string): CategoriaCatalogo[] {
  const t = tipoObra(id);
  if (!t) return [];
  return t.grupos.map((g) => ({ ...g, itens: g.itens.filter((i) => CATALOGO.some((c) => c.id === i && !c.automatico)) })).filter((g) => g.itens.length);
}
/** Lista autorizada do tipo: a mesma regra vale no editor (abas, busca, troca, conjuntos) e no servidor. */
export function itensDoTipo(id: string): Set<string> {
  return new Set(gruposDoTipo(id).flatMap((g) => g.itens));
}
export const catalogoDoTipoObra = (id: string) => { const s = itensDoTipo(id); return CATALOGO.filter((i) => s.has(i.id)); };

// ---------------------------------------------------------------------------
// Frentes de trabalho e estudos antigos
// ---------------------------------------------------------------------------
export type Frente = { id: string; tipo: string; nome: string };
export type Classificacao = { categoria: string; tipo: string; /** false: sugerida pelo sistema para um estudo antigo, esperando conferência. */ confirmada: boolean };

export const FRENTE_PRINCIPAL = "principal";

/**
 * Sugestão de tipo para um estudo antigo, pela família e pelo que está desenhado.
 * Nada é apagado: os elementos que ficarem fora do catálogo continuam no projeto.
 */
export function sugerirTipo(familia: TipoEstudo, geo: Pick<Geometria, "elementos" | "pavimentos">): string {
  const itens = new Set(geo.elementos.map((e) => e.item));
  const tem = (...ids: string[]) => ids.some((i) => itens.has(i));
  const varios = (geo.pavimentos?.length ?? 1) > 1;
  switch (familia) {
    case "edificacao": return varios ? "predio" : "casa";
    case "reforma": return itens.size && [...itens].every((i) => ["parede", "piso", "revestimento", "impermeabilizacao", "bacia", "lavatorio", "porta", "pintura", "forro", "conj-banheiro"].includes(i)) && tem("bacia", "conj-banheiro") ? "reforma-banheiro" : "reforma-geral";
    case "manutencao": return tem("pista", "recapeamento", "tapaBuraco", "fresagem") ? "manutencao-viaria" : tem("parede", "pintura", "telhado", "revestimento", "piso") ? "manutencao-predial" : tem("calcada", "guia") ? "calcadas" : tem("tubo", "caixa") ? "drenagem-viaria" : "manutencao-predial";
    case "urbanizacao": return tem("pista") && !tem("canteiro", "deck") ? "pavimentacao" : tem("calcada", "guia") && !tem("canteiro", "deck", "arvore") ? "calcadas" : "praca";
    case "drenagem": return tem("bocaDeLobo", "pocoVisita", "pista", "guia") || !itens.size ? "drenagem-viaria" : "drenagem-lote";
    case "livre": return tem("parede", "telhado") ? (varios ? "predio" : "casa") : tem("pista", "recapeamento") ? "pavimentacao" : tem("tubo", "caixa") ? "drenagem-viaria" : "area-externa";
  }
}

/** Classificação do estudo; para um estudo antigo, a sugestão ainda não confirmada. */
export function classificacaoDe(familia: TipoEstudo, geo: Geometria): Classificacao {
  const c = geo.classificacao;
  if (c && tipoObra(c.tipo)) return { categoria: tipoObra(c.tipo)!.categoria, tipo: c.tipo, confirmada: c.confirmada !== false };
  const tipo = sugerirTipo(familia, geo);
  return { categoria: tipoObra(tipo)!.categoria, tipo, confirmada: false };
}

/** Frentes do estudo; a principal sempre existe e segue a classificação. */
export function frentesDe(familia: TipoEstudo, geo: Geometria): Frente[] {
  const c = classificacaoDe(familia, geo);
  const extras = (geo.frentes ?? []).filter((f) => f.id !== FRENTE_PRINCIPAL && tipoObra(f.tipo));
  return [{ id: FRENTE_PRINCIPAL, tipo: c.tipo, nome: tipoObra(c.tipo)!.nome }, ...extras];
}

export const frenteDoElemento = (el: Pick<Elemento, "frenteId">) => el.frenteId ?? FRENTE_PRINCIPAL;

/** O item cabe no catálogo de alguma frente do estudo? */
export function itemPermitido(familia: TipoEstudo, geo: Geometria, item: string, frenteId?: string): boolean {
  const frentes = frentesDe(familia, geo);
  const f = frentes.find((x) => x.id === (frenteId ?? FRENTE_PRINCIPAL));
  return !!f && itensDoTipo(f.tipo).has(item);
}

/** Frente indicada para um elemento que ficou fora do catálogo da frente atual (vincular). */
export function frenteSugeridaPara(item: string): string | undefined {
  return TIPOS_OBRA.find((t) => liberado(t) && itensDoTipo(t.id).has(item))?.id;
}

/** Busca por nome usual e sinônimos, só dentro do tipo. */
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
export function buscarNoTipo(id: string, termo: string) {
  const t = tipoObra(id);
  const q = sem(termo).trim();
  if (!t || !q) return [];
  return catalogoDoTipoObra(id).filter((i) => {
    const texto = sem(`${i.nome} ${i.grupo} ${t.sinonimos?.[i.id] ?? ""} ${SINONIMOS_GERAIS[i.id] ?? ""}`);
    return q.split(/\s+/).every((p) => texto.includes(p));
  });
}
const SINONIMOS_GERAIS: Record<string, string> = {
  parede: "alvenaria tijolo bloco drywall", telhado: "cobertura telha", piso: "contrapiso ceramica porcelanato", porta: "esquadria", janela: "esquadria vidro",
  calcada: "passeio", guia: "meio-fio meio fio sarjeta", tubo: "rede vala manilha", caixa: "caixa de passagem inspecao", muro: "fechamento divisa",
  pista: "asfalto pavimento cbuq", recapeamento: "asfalto cbuq capa", tapaBuraco: "buraco remendo", pisoTatil: "tatil alerta direcional",
  "conj-calcada": "calcada completa passeio meio-fio", "conj-drenagem": "rede de drenagem boca de lobo pv",
};

/** Imagem de cada item: foto da obra ou miniatura do modelo 3D da biblioteca (o mesmo usado na cena). */
export const IMAGEM_ITEM: Record<string, string> = {
  pista: "/biblioteca-3d/miniaturas/PAV-ASF-003.png", recapeamento: "/fotos/obra/p/asfalto.webp", fresagem: "/biblioteca-3d/miniaturas/PAV-ASF-004.png",
  tapaBuraco: "/biblioteca-3d/miniaturas/PAV-ASF-002.png", selagemTrinca: "/biblioteca-3d/miniaturas/PAV-ASF-001.png", reparoBorda: "/biblioteca-3d/miniaturas/PAV-BAS-001.png",
  bocaDeLobo: "/biblioteca-3d/miniaturas/HID-DRN-005.png", pocoVisita: "/biblioteca-3d/miniaturas/HID-DRN-006.png", lixeira: "/biblioteca-3d/miniaturas/PAV-MOB-002.png", poste: "/biblioteca-3d/miniaturas/ELE-IPU-004.png",
  arvore: "/biblioteca-3d/miniaturas/PAV-PAI-004.png", placa: "/biblioteca-3d/miniaturas/PAV-SIN-001.png", pisoTatil: "/biblioteca-3d/miniaturas/PAV-CAL-005.png",
  "conj-calcada": "/biblioteca-3d/miniaturas/PAV-CAL-002.png", "conj-drenagem": "/biblioteca-3d/miniaturas/HID-DRN-001.png",
};
