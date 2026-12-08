/**
 * Fotos reais de obra usadas para identificar assuntos e serviços no orçamento.
 * Os originais ficam em public/fotos/obra/<chave>.jpg e as telas usam a versão leve em public/fotos/obra/p/<chave>.webp (640 px); os créditos (autor, licença e origem)
 * ficam em CREDITOS, e a página de créditos lista todos.
 *
 * Uma foto só aparece se a chave estiver em CREDITOS (quer dizer que o arquivo existe e a licença foi conferida).
 */
import creditos from "./fotos-obra-creditos.json";

export type CreditoFoto = { autor: string; licenca: string; origem: string; titulo: string };
export const CREDITOS = creditos as Record<string, CreditoFoto>;

/** Regras por palavra da descrição (já em minúsculas, sem acento), da mais específica para a mais geral. */
const REGRAS: [RegExp, string][] = [
  // Pavimentação e drenagem precisam ganhar das regras amplas de pintura e concreto.
  [/pintura de ligacao|imprimacao (com|de) asfalto/, "asfalto"],
  // Itens com foto própria (08/12): ganham das regras amplas de drenagem, piso, concreto e louças.
  [/fresagem/, "fresagem"],
  [/remendo|tapa-?buraco|reparo localizado de pavimento|recomposicao de pavimento/, "tapa-buraco"],
  [/selagem de trinca|selante.*trinca|trinca.*selante/, "selagem-trinca"],
  [/base de brita|brita graduada|\bbgs\b|\bbgtc\b|sub-?base|macadame/, "base-brita"],
  [/boca[s]? de lobo|boca[s]? coletora/, "boca-de-lobo"],
  [/poco[s]? de visita.*esgoto|tampao/, "pv-esgoto"],
  [/poco[s]? de visita/, "poco-visita"],
  [/caixa[s]? de (passagem|inspecao|areia|ligacao) .*(drenagem|pluvia|alvenaria|concreto)|caixa[s]? de (passagem|inspecao) em alvenaria/, "caixa-passagem"],
  [/tacha|tachao|olho de gato/, "tacha"],
  [/piso tatil|podotatil/, "piso-tatil"],
  [/poste (de|para) iluminacao|poste (metalico|de aco|conico)|braco (para|de) (iluminacao|luminaria)/, "poste"],
  [/lixeira|cesto de lixo|coletor de lixo/, "lixeira"],
  [/plantio de (arvore|muda)|muda de arvore|arvore/, "arvore"],
  [/placa de (sinalizacao|transito|regulamentacao|advertencia)|suporte (metalico )?para placa/, "placa"],
  [/quadro de distribuicao|quadro distribuicao|centro de distribuicao/, "quadro"],
  [/reservatorio|caixa d.?agua|tanque de (polietileno|fibra)/, "reservatorio"],
  [/bomba centrifuga|conjunto motobomba|motobomba|bomba (de|d.)agua/, "bomba"],
  [/bacia sanitaria|vaso sanitario/, "bacia"],
  [/lavatorio.*inox|cuba.*inox/, "lavatorio-inox"],
  [/lavatorio/, "lavatorio"],
  [/(tubo|tubulacao|rede).*(esgoto)|esgoto.*(tubo|tubulacao|rede)/, "rede-esgoto"],
  [/rampa.*acessib|rebaixamento de (meio-?fio|guia|calcada)/, "rampa-acessivel"],
  [/platibanda/, "platibanda"],
  [/baldrame/, "baldrame"],
  [/sapata corrida|sapata/, "sapata-corrida"],
  [/\bestaca/, "estaca"],
  [/\bvigas?\b(?! metalica)/, "viga"],
  [/muro (de placas|pre-?moldado)|placa pre-?moldada de concreto para muro/, "muro-premoldado"],
  [/\b(tubo[s]? (de|em) concreto|bueiro[s]?)\b/, "drenagem"],
  // Serviços que começam pelo próprio nome (pintura, extintor) e palavras que enganavam regras mais gerais.
  [/^(pintura|emassamento|fundo selador|textura)\b(?! de ligacao)/, "pintura"],
  [/extintor|hidrante|sprinkler|chuveiro automatico|alarme de incendio|detector de fumaca/, "incendio"],
  [/\bsplit\b|condicionador de ar|tubo (de|em) cobre|rede frigorigena/, "climatizacao"],
  [/drywall|gesso acartonado|chapas de gesso/, "drywall"],
  [/protecao mecanica de superficie horizontal/, "contrapiso"],
  [/protecao mecanica de superficie vertical/, "reboco"],
  [/revestimento ceramico para piso|piso ceramico|porcelanato.*piso|piso.*porcelanato/, "piso-ceramico"],
  [/fotoluminescente|placa de (aluminio|acrilico)|braille|mapa tatil|sinalizacao tatil|sinalizacao visual|placa indicativa|rota de fuga/, "placa-emergencia"],
  [/piscina/, "piscina"],
  [/alambrado|cerca de tela|tela de arame|arame farpado|\bcerca\b/, "cerca"],
  [/\bdeck\b/, "deck"],
  [/\bportao\b|portoes/, "portao"],
  [/\bescada\b(?! (tubular|de mao|marinheiro))|degrau de concreto/, "escada"],
  // Itens de acabamento, mobiliário e equipamentos que aparecem em obras de edificação.
  [/torneira|cuba |cuba$|lavatorio|bacia sanitaria|mictorio|tanque de louca|chuveiro/, "loucas"],
  [/plafon|spot |spot$|luminaria/, "iluminacao"],
  [/\b(cadeira|poltrona|sofa|banqueta|puffe?|mesa|armario|locker|estante|prateleiras?|movel|moveis|mobiliario|longarina)\b/, "mobiliario"],
  [/geladeira|refrigerador|micro-?ondas|cafeteira|purificador|bebedouro|fogao|eletrodomestico|frigobar|filtro para uso domestico/, "eletrodomesticos"],
  [/\btv\b|televisor|telao|projetor|caixa de som|sonorizacao|audiovisual/, "audiovisual"],
  [/\bcamera|cftv|controle de acesso|sensor de presenca|sensor presenca|alarme|interfone|fechadura magnetica/, "cftv"],
  [/bancada|tampo|balcao/, "bancada"],
  [/eletrocalha|perfilado|leito para cabo|condulete/, "eletrocalha"],
  [/estrutura metalica|perfil de aco|perfil metalico|aco astm|viga metalica|pilar metalico/, "estrutura-metalica"],
  [/corrimao|guarda-?corpo|parapeito/, "corrimao"],
  [/piso vinilico|vinilico|piso laminado|laminado clicado|lvt|piso podotatil|podotatil|carpete/, "piso-vinilico"],
  [/andaime/, "andaime"],
  [/\bduto|grelha de insuflamento|grelha de retorno|difusor|veneziana de ar|caixa de ventilacao|exaust/, "dutos"],
  [/palmeira|calathea|floreira|vaso de planta|vaso para planta|jardineira|substrato|horto|argila expandida|\bplanta/, "plantas"],
  [/barra de apoio|saboneteira|porta[- ]?papel|papeleira|cabide|espelho(?! (de|para) (tomada|interruptor))|divisoria sanitaria|dispenser|toalheiro|ducha higienica/, "loucas"],
  [/engenheiro|encarregado|apontador|almoxarife|tecnico em seguranca|tecnico de seguranca|vigia|mestre de obras|administracao local/, "administracao"],
  [/entulho|cacamba|bota-?fora/, "limpeza"],
  [/quadro de distribuicao|quadro distribuicao|disjuntor|dps|barramento|tomada|interruptor|cabo|eletroduto|caixa de passagem|caixa de luz|caixa retangular|caixa de ligacao|box reto|conector/, "eletrica"],
  [/rede frigorigena|tubo de cobre|tubo em cobre|evaporadora|condensadora|vrf/, "climatizacao"],
  [/luva|bucha de reducao|adaptador|uniao|\bcap\b|juncao|\bte\b|curva|reducao excentrica|sifao|ralo|valvula|hidrometro|engate flexivel|terminal de ventilacao|caixa de gordura/, "tubo-pvc"],
  [/regularizacao de parede/, "reboco"],
  [/nuvem acustica|painel acustico|forro acustico/, "forro"],
  [/protecao de piso|lona/, "limpeza"],
  [/drywall|gesso acartonado|placa de gesso/, "drywall"],
  [/bloco[s]? de concreto|bloco estrutural de concreto|canaleta de concreto/, "bloco-concreto"],
  [/bloco[s]? ceramico|tijolo[s]? ceramico|tijolo furado|bloco[s]? de ceramica/, "tijolo-ceramico"],
  [/tijolo macico|tijolo comum/, "tijolo-macico"],
  [/pedra argamassada|alvenaria de pedra|muro de pedra|enrocamento|gabiao/, "pedra"],
  [/verga|contraverga/, "verga"],
  [/chapisco|emboco|reboco|massa unica|argamassa de revestimento/, "reboco"],
  [/azulejo|revestimento ceramico|ceramica.*parede|porcelanato.*parede/, "azulejo"],
  [/forro/, "forro"],
  [/contrapiso|regularizacao de piso|lastro/, "contrapiso"],
  [/rodape/, "rodape"],
  [/porcelanato|piso ceramico|revestimento ceramico.*piso|ceramica.*piso|piso/, "piso-ceramico"],
  [/telha ceramica|telhado ceramico|cumeeira/, "telha-ceramica"],
  [/fibrocimento|telha ondulada/, "telha-fibrocimento"],
  [/telha metalica|telha de aco|termoacustica/, "telha-metalica"],
  [/trama|madeiramento|tesoura|ripa|caibro/, "madeiramento"],
  [/calha|rufo|condutor/, "calha"],
  [/impermeabiliza|manta asfaltica|emulsao/, "impermeabilizacao"],
  [/armacao|aco ca-?50|aco ca-?60|vergalhao|tela soldada/, "armacao"],
  [/(?<!de )\bformas?\b|escoramento|desforma/, "forma"],
  [/concretagem|concreto usinado|concreto fck|lancamento de concreto|concreto/, "concreto"],
  [/estaca|broca|sapata|bloco de coroamento|baldrame|radier/, "fundacao"],
  [/escavacao|corte de terreno|vala/, "escavacao"],
  [/aterro|reaterro|compactacao/, "aterro"],
  [/demolicao|remocao|retirada/, "demolicao"],
  [/tapume/, "tapume"],
  [/\blocacao\b(?! de equipamento)|gabarito/, "locacao"],
  [/limpeza/, "limpeza"],
  [/tubo.*pvc|pvc.*tubo|tubulacao|registro|conexao|joelho|caixa sifonada|esgoto|agua fria/, "tubo-pvc"],
  [/vaso sanitario|lavatorio|bacia|cuba|torneira|chuveiro|louca/, "loucas"],
  [/eletroduto|cabo|fio|condutor eletrico|tomada|interruptor|disjuntor|quadro de distribuicao/, "eletrica"],
  [/luminaria|lampada|refletor|poste|iluminacao/, "iluminacao"],
  [/\bportas?\b|portao|ferragens? p/, "porta"],
  [/janela|esquadria|basculante|vidro/, "janela"],
  [/textura|grafiato/, "textura"],
  [/pintura|tinta|latex|acrilica|esmalte|selador|massa corrida/, "pintura"],
  [/meio-?fio|sarjeta/, "meio-fio"],
  [/bloquete|paver|intertravado|paralelepipedo/, "bloquete"],
  [/asfalt|cbuq|imprimacao|pintura de ligacao|tsd|fresagem|sub-?base|base de brita/, "asfalto"],
  [/calcada|passeio/, "calcada"],
  [/grama|plantio|muda|paisagismo/, "paisagismo"],
  [/sinalizacao|faixa|placa de transito|tachao/, "sinalizacao"],
  [/galeria|bueiro|boca de lobo|drenagem|poco de visita|tubo de concreto/, "drenagem"],
  [/extintor|hidrante|sprinkler|incendio|gas/, "incendio"],
  [/ar condicionado|split|climatiza|exaustor|ventila/, "climatizacao"],
  [/transporte|carga|descarga|caminhao|basculante/, "transporte"],
  [/escavadeira|retroescavadeira|betoneira|compactador|rolo|guindaste|andaime|locacao de equipamento/, "equipamento"],
];

/** Foto de referência de cada assunto, quando o serviço não tem uma mais específica. */
export const FOTO_DO_ASSUNTO: Record<string, string> = {
  "servicos-preliminares": "tapume", demolicoes: "demolicao", "movimento-terra": "escavacao", fundacoes: "fundacao",
  estrutura: "concreto", alvenaria: "tijolo-ceramico", cobertura: "telha-ceramica", impermeabilizacao: "impermeabilizacao",
  revestimentos: "reboco", pisos: "piso-ceramico", esquadrias: "janela", pintura: "pintura", hidrossanitarias: "tubo-pvc",
  eletricas: "eletrica", "incendio-gas": "incendio", climatizacao: "climatizacao", drenagem: "drenagem", pavimentacao: "asfalto",
  urbanizacao: "calcada", sinalizacao: "sinalizacao", "iluminacao-publica": "iluminacao", "obras-especiais": "ponte",
  transporte: "transporte", equipamentos: "equipamento", complementares: "limpeza", administracao: "administracao",
};

/** Foto usada quando nada identifica o serviço (itens antigos ou importados sem assunto). */
const FOTO_GERAL = "material-obra";

const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const url = (chave: string | undefined) => (chave && CREDITOS[chave] ? `/fotos/obra/p/${chave}.webp` : null);

/** Foto que identifica um serviço pela descrição; se não houver, a do assunto. Null quando não há foto. */
export function fotoDoServico(descricao: string | null | undefined, assuntoId?: string | null): string | null {
  const d = semAcento(descricao ?? "");
  for (const [re, chave] of REGRAS) if (re.test(d) && CREDITOS[chave]) return url(chave);
  // Sem regra nem assunto, usa a foto geral de materiais de obra para nunca cair no ícone.
  return fotoDoAssunto(assuntoId) ?? url(FOTO_GERAL);
}

export function fotoDoAssunto(assuntoId: string | null | undefined): string | null {
  return assuntoId ? url(FOTO_DO_ASSUNTO[assuntoId]) : null;
}

/** Fotos das telas do assistente (modos de montar, faixa do topo e resumo vazio). */
export const fotoTela = (chave: "modo-assunto" | "modo-livre" | "faixa-obra" | "resumo-vazio") => url(chave);
