import { IMAGEM_ITEM } from "./tipos-obra";

const foto = (nome: string) => `/fotos/obra/p/${nome}.webp`;
const fotoNova = (nome: string) => `/fotos/modo-construcao/${nome}.webp`;
const modelo = (codigo: string) => `/biblioteca-3d/miniaturas/${codigo}.png`;

export const fotoDaCategoria = fotoNova;

/** Imagens ilustrativas das escolhas do assistente, inclusive dos tipos em preparação. */
export const FOTO_TIPO_OBRA: Readonly<Record<string, string>> = {
  casa: fotoNova("casa"), predio: fotoNova("edificacoes"), comercial: foto("faixa-obra"), galpao: foto("estrutura-metalica"),
  "reforma-geral": fotoNova("reformas"), "reforma-banheiro": foto("loucas"), "reforma-cozinha": foto("bancada"),
  "manutencao-predial": foto("pintura"), fachada: foto("textura"), cobertura: foto("telha-ceramica"),
  acessibilidade: modelo("PAV-CAL-005"), demolicao: foto("demolicao"), "recuperacao-estrutural": foto("armacao"),
  pavimentacao: fotoNova("vias"), "manutencao-viaria": modelo("PAV-ASF-002"), calcadas: foto("calcada"),
  "drenagem-viaria": modelo("HID-DRN-005"), "geometria-viaria": foto("meio-fio"), ciclovia: foto("sinalizacao"),
  "redes-via": fotoNova("saneamento"), iluminacao: modelo("ELE-IPU-004"), sinalizacao: modelo("PAV-SIN-001"), paradas: foto("mobiliario"),
  praca: fotoNova("urbanizacao"), parque: foto("paisagismo"), estacionamento: fotoNova("garagem"),
  lazer: foto("piscina"), "area-externa": foto("deck"), "drenagem-lote": modelo("HID-DRN-001"),
  agua: foto("tubo-pvc"), esgoto: modelo("HID-DRN-006"), reservatorio: modelo("HID-RES-004"),
  "preparo-terreno": foto("escavacao"), contencao: fotoNova("terraplenagem"), taludes: foto("aterro"),
  ponte: fotoNova("especiais"), passarela: foto("ponte"),
};

/** Prefere uma referência específica da ferramenta à fotografia genérica do grupo. */
export const FOTO_FERRAMENTA: Readonly<Record<string, string>> = {
  parede: foto("tijolo-ceramico"), muro: foto("bloco-concreto"), cerca: foto("cerca"), guia: foto("meio-fio"),
  porta: foto("porta"), janela: foto("janela"), portao: foto("portao"), pintura: foto("pintura"),
  revestimento: foto("azulejo"), impermeabilizacao: foto("impermeabilizacao"), piso: foto("piso-ceramico"),
  laje: foto("concreto"), telhado: foto("telha-ceramica"), piscina: foto("piscina"), deck: foto("deck"),
  calcada: foto("calcada"), canteiro: foto("paisagismo"), escavacao: foto("escavacao"), aterro: foto("aterro"),
  base: modelo("PAV-BAS-001"), tubo: foto("tubo-pvc"), caixa: foto("drenagem"), forro: foto("forro"),
  escada: foto("escada"), rampa: modelo("PAV-CAL-002"), pilar: foto("forma"), viga: foto("concreto"),
  baldrame: foto("fundacao"), estaca: foto("fundacao"), sapata: foto("fundacao"),
  platibanda: foto("tijolo-ceramico"), guardacorpo: foto("corrimao"), quadro: modelo("ELE-QDR-001"),
  bacia: modelo("HID-LOU-001"), lavatorio: modelo("HID-LOU-003"),
  "conj-sala": fotoNova("sala"), "conj-quarto": fotoNova("quarto"), "conj-cozinha": foto("bancada"),
  "conj-banheiro": foto("loucas"), "conj-servico": fotoNova("lavanderia"), "conj-garagem": fotoNova("garagem"),
  "conj-varanda": fotoNova("varanda"), "conj-piscina": foto("piscina"),
  redeAgua: foto("tubo-pvc"), redeEsgoto: modelo("HID-ESG-005"), pvEsgoto: modelo("HID-DRN-006"),
  faixaPintada: foto("sinalizacao"), tacha: modelo("PAV-SIN-002"),
  reservatorio: modelo("HID-RES-002"), bomba: modelo("HID-BOM-001"), tabuleiro: foto("ponte"), passarela: foto("estrutura-metalica"),
  pilarPonte: foto("fundacao"), reparoConcreto: foto("armacao"), fissura: foto("reboco"),
  ...IMAGEM_ITEM,
};
