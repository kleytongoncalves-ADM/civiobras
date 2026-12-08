/**
 * Catálogo de engenharia por tipo de obra: a entrada pelo trabalho que o engenheiro vai executar.
 * Contexto (tipo de obra) → disciplina → atividade (família de itens). Tudo aponta para os mesmos
 * registros oficiais do banco: o filtro só facilita a escolha, não duplica nem renomeia nada.
 *
 * Uma disciplina usa os assuntos que o sistema já atribui às composições (tabela `assunto`) e,
 * para insumos e composições ainda sem assunto, padrões da descrição oficial (sem acento, minúsculas).
 */

export type Atividade = { id: string; nome: string; padrao: string };
export type Disciplina = { id: string; nome: string; assuntos: string[]; atividades: Atividade[] };
export type Contexto = { id: string; nome: string; resumo: string; disciplinas: Disciplina[] };

const at = (id: string, nome: string, padrao: string): Atividade => ({ id, nome, padrao });

// Atividades reaproveitadas em vários contextos (mesmo registro, várias portas de entrada).
const TUBOS = at("tubos", "Tubos", "^tubo|tubulacao");
const CONEXOES = at("conexoes", "Conexões e peças", "^(joelho|curva|te |te,|luva|juncao|reducao|cap |tampao|adaptador|bucha|niple|uniao|registro|valvula|colar)");
const CAIXAS = at("caixas", "Caixas, poços e tampas", "caixa|poco de visita|poco de inspecao|tampao|tampa de ferro|grelha|boca de lobo|boca-de-lobo|chamine");
const ESCAVACAO = at("escavacao", "Escavação", "escavacao");
const ESCORAMENTO = at("escoramento", "Escoramento e esgotamento", "escoramento|esgotamento|rebaixamento de lencol");
const REATERRO = at("reaterro", "Reaterro, aterro e compactação", "reaterro|aterro|compactacao|apiloamento");
const ASSENTAMENTO = at("assentamento", "Assentamento", "^assentamento|assentamento de tubo|fornecimento e assentamento");
const LASTRO = at("lastro", "Lastro e berço", "lastro|berco|envoltoria|colchao de areia");
const RECOMPOSICAO = at("recomposicao", "Recomposição do pavimento", "recomposicao|reposicao de pavimento|repavimenta|fresagem|remendo");
const BASE = at("base", "Base e sub-base", "sub-base|\\mbase\\M|brita graduada|solo-brita|macadame|reforco do subleito|regularizacao do subleito");
const IMPRIMACAO = at("imprimacao", "Imprimação e pintura de ligação", "imprimacao|pintura de ligacao");
const REVESTIMENTO_ASF = at("revestimento", "Revestimento asfáltico e de concreto", "concreto betuminoso|concreto asfaltico|cbuq|pre-misturado|tratamento superficial|pavimento de concreto|placa de concreto");
const INTERTRAVADO = at("intertravado", "Intertravado e paralelepípedo", "intertravad|paralelepipedo|bloquete|piso drenante");
const MEIOFIO = at("meiofio", "Meio-fio, sarjeta e guia", "meio-fio|meio fio|sarjeta|guia|sarjetao");
const SINALIZACAO = at("sinalizacao", "Sinalização", "sinalizacao|faixa|placa de regulamentacao|tacha|pintura de faixa");
const TRANSPORTE = at("transporte", "Transporte e carga", "transporte|carga|descarga|momento de transporte|bota-fora|caminhao basculante");
const MOBILIZACAO = at("mobilizacao", "Mobilização e canteiro", "mobiliza|canteiro|instalacao provisoria|tapume|placa de obra|barracao");
const ADMINISTRACAO = at("administracao", "Administração local e equipe técnica", "administracao|engenheiro|encarregado|tecnico de|apontador|almoxarife|vigia");
const ENSAIOS = at("ensaios", "Ensaios e controle tecnológico", "ensaio|controle tecnologico|sondagem|levantamento topografico|topograf");
const EQUIPAMENTOS = at("equipamentos", "Equipamentos e locação (hora)", "\\mchp\\M|\\mchi\\M|locacao|aluguel|retroescavadeira|escavadeira|rolo compactador|caminhao|motoniveladora|betoneira|guindaste|grupo gerador|compressor");
const DEMOLICAO = at("demolicao", "Demolição e retirada", "demolicao|retirada|remocao|desmontagem|arrancamento");
const ALVENARIA = at("alvenaria", "Alvenaria e vedações", "alvenaria|bloco ceramico|bloco de concreto|tijolo|drywall|divisoria|verga|contraverga|muro");
const ESTRUTURA = at("estrutura", "Concreto, fôrma e armação", "concret|forma|armacao|aco ca|laje|pilar|viga");
const FUNDACAO = at("fundacao", "Fundações", "estaca|sapata|baldrame|radier|tubulao|bloco de coroamento|fundacao");
const IMPERMEABILIZACAO = at("impermeabilizacao", "Impermeabilização", "impermeabiliza|manta asfaltica|membrana|argamassa polimerica|cristalizante");
const REVESTIMENTOS = at("revestimentos", "Chapisco, reboco e revestimentos", "chapisco|emboco|reboco|massa unica|revestimento ceramico|azulejo|pastilha|porcelanato|gesso");
const PISOS = at("pisos", "Pisos e rodapés", "piso|contrapiso|rodape|soleira|granito|marmore|cimentado");
const PINTURA = at("pintura", "Pintura", "pintura|tinta|textura|selador|massa corrida|verniz|esmalte");
const ESQUADRIAS = at("esquadrias", "Portas, janelas e vidros", "porta|janela|portao|vidro|esquadria|grade|guarda-corpo|corrimao");
const COBERTURA = at("cobertura", "Telhado, calhas e rufos", "telha|telhado|cumeeira|calha|rufo|trama|madeiramento|tesoura|cobertura");
const HIDRAULICA = at("hidraulica", "Água fria e quente", "agua fria|agua quente|registro|hidrometro|reservatorio|caixa d.agua|ppr|pex|soldavel");
const ESGOTO_PREDIAL = at("esgoto_predial", "Esgoto e águas pluviais prediais", "esgoto|pluvia|ralo|sifao|caixa sifonada|caixa de gordura|fossa|sumidouro");
const LOUCAS = at("loucas", "Louças e metais", "bacia|lavatorio|pia|cuba|tanque|torneira|chuveiro|mictorio|ducha|metais");
const ELETRICA = at("eletrica", "Elétrica e iluminação", "eletroduto|cabo|fio|disjuntor|quadro|tomada|interruptor|luminaria|lampada|refletor|spda|aterramento|eletrocalha");
const ILUMINACAO_PUBLICA = at("iluminacao_publica", "Postes, braços e luminárias", "poste|braco|luminaria|projetor|rele fotoeletrico");
const BOMBAS = at("bombas", "Bombas e elevatórias", "bomba|motobomba|conjunto motor|elevatoria|quadro de comando");
const PAISAGISMO = at("paisagismo", "Paisagismo e plantio", "plantio|grama|muda|arvore|arbusto|terra vegetal|jardim|irrigacao");
const MOBILIARIO = at("mobiliario", "Mobiliário urbano e lazer", "banco|lixeira|bicicletario|playground|parquinho|quadra|alambrado|pergolado|mesa");
const ACESSIBILIDADE = at("acessibilidade", "Acessibilidade", "piso tatil|rampa|acessib|corrimao");
const CERCAS = at("cercas", "Cercas, muros e alambrados", "cerca|alambrado|muro|gradil|concertina|arame");
const LIMPEZA = at("limpeza", "Limpeza e entrega", "limpeza|entulho|cacamba");
const INCENDIO = at("incendio", "Prevenção e combate a incêndio", "hidrante|extintor|sprinkler|alarme de incendio|detector|incendio|bomba de incendio");
const CLIMATIZACAO = at("climatizacao", "Climatização e exaustão", "ar condicionado|ar-condicionado|split|duto|exaust|ventila");
const OBRAS_ARTE = at("obras_arte", "Pontes, viadutos e passarelas", "ponte|viaduto|passarela|aparelho de apoio|longarina|transversina|tabuleiro|encontro|pre-moldad|protendid");
const RECUPERACAO = at("recuperacao", "Recuperação estrutural", "recuperacao|tratamento de fissura|injecao|graute|reforco estrutural|fibra de carbono");
const TELECOM = at("telecom", "Telecomunicações e lógica", "logica|telefon|cabo de rede|fibra optica|rack|patch");
const PISCINA = at("piscina", "Piscina", "piscina|motobomba|filtro|pastilha");
const CANAIS = at("canais", "Canais, galerias e dissipadores", "galeria|canal|canaleta|aduela|dissipador|escada hidraulica|bueiro|descida d.agua|vertedor");
const VALAS_DRENO = at("drenos", "Drenos e geodrenos", "dreno|geodreno|geotextil|manta geotextil|colchao drenante");

const TRANSVERSAL: Disciplina = {
  id: "apoio", nome: "Administração, mobilização, ensaios e equipamentos", assuntos: ["administracao", "servicos-preliminares", "transporte", "equipamentos"],
  atividades: [MOBILIZACAO, ADMINISTRACAO, ENSAIOS, TRANSPORTE, EQUIPAMENTOS],
};

export const CONTEXTOS: Contexto[] = [
  {
    id: "edificacao", nome: "Edificação", resumo: "Pavimento → ambiente → sistema construtivo",
    disciplinas: [
      { id: "preliminares", nome: "Serviços preliminares", assuntos: ["servicos-preliminares", "demolicoes"], atividades: [MOBILIZACAO, DEMOLICAO, ENSAIOS] },
      { id: "fundacoes", nome: "Fundações e movimento de terra", assuntos: ["fundacoes", "movimento-terra"], atividades: [ESCAVACAO, FUNDACAO, REATERRO, LASTRO] },
      { id: "estrutura", nome: "Estrutura", assuntos: ["estrutura"], atividades: [ESTRUTURA] },
      { id: "vedacoes", nome: "Vedações", assuntos: ["alvenaria"], atividades: [ALVENARIA] },
      { id: "esquadrias", nome: "Esquadrias e vidros", assuntos: ["esquadrias"], atividades: [ESQUADRIAS] },
      { id: "cobertura", nome: "Cobertura", assuntos: ["cobertura"], atividades: [COBERTURA] },
      { id: "impermeabilizacao", nome: "Impermeabilização", assuntos: ["impermeabilizacao"], atividades: [IMPERMEABILIZACAO] },
      { id: "hidrossanitarias", nome: "Instalações hidrossanitárias", assuntos: ["hidrossanitarias"], atividades: [HIDRAULICA, ESGOTO_PREDIAL, LOUCAS, TUBOS, CONEXOES] },
      { id: "eletricas", nome: "Instalações elétricas e lógica", assuntos: ["eletricas"], atividades: [ELETRICA, TELECOM] },
      { id: "incendio", nome: "Incêndio e gás", assuntos: ["incendio-gas"], atividades: [INCENDIO] },
      { id: "climatizacao", nome: "Climatização", assuntos: ["climatizacao"], atividades: [CLIMATIZACAO] },
      { id: "revestimentos", nome: "Revestimentos e forros", assuntos: ["revestimentos"], atividades: [REVESTIMENTOS] },
      { id: "pisos", nome: "Pisos", assuntos: ["pisos"], atividades: [PISOS] },
      { id: "pintura", nome: "Pintura", assuntos: ["pintura"], atividades: [PINTURA] },
      { id: "lazer", nome: "Área externa e lazer", assuntos: ["urbanizacao"], atividades: [PISCINA, CERCAS, PAISAGISMO] },
      { id: "entrega", nome: "Testes, limpeza e entrega", assuntos: ["complementares"], atividades: [LIMPEZA, ENSAIOS] },
      TRANSVERSAL,
    ],
  },
  {
    id: "reforma", nome: "Reforma", resumo: "Pavimento → ambiente → intervenção",
    disciplinas: [
      { id: "protecao", nome: "Levantamento e proteção", assuntos: ["servicos-preliminares"], atividades: [MOBILIZACAO, ENSAIOS] },
      { id: "demolicoes", nome: "Desmontagem e remoção", assuntos: ["demolicoes"], atividades: [DEMOLICAO] },
      { id: "destinacao", nome: "Transporte e destinação", assuntos: ["transporte"], atividades: [TRANSPORTE, LIMPEZA] },
      { id: "instalacoes", nome: "Adequação de instalações", assuntos: ["hidrossanitarias", "eletricas"], atividades: [HIDRAULICA, ESGOTO_PREDIAL, LOUCAS, ELETRICA] },
      { id: "vedacoes", nome: "Vedações e aberturas de vão", assuntos: ["alvenaria", "estrutura"], atividades: [ALVENARIA, ESTRUTURA] },
      { id: "esquadrias", nome: "Troca de esquadrias", assuntos: ["esquadrias"], atividades: [ESQUADRIAS] },
      { id: "revestimentos", nome: "Recomposição e revestimentos", assuntos: ["revestimentos", "impermeabilizacao"], atividades: [REVESTIMENTOS, IMPERMEABILIZACAO] },
      { id: "pisos", nome: "Pisos", assuntos: ["pisos"], atividades: [PISOS, DEMOLICAO] },
      { id: "pintura", nome: "Pintura e acabamento", assuntos: ["pintura"], atividades: [PINTURA] },
      { id: "cobertura", nome: "Cobertura", assuntos: ["cobertura"], atividades: [COBERTURA] },
      TRANSVERSAL,
    ],
  },
  {
    id: "manutencao", nome: "Manutenção", resumo: "Ativo → localização → intervenção",
    disciplinas: [
      { id: "inspecao", nome: "Inspeção e diagnóstico", assuntos: ["complementares"], atividades: [ENSAIOS, LIMPEZA] },
      { id: "pintura", nome: "Recuperação de pintura", assuntos: ["pintura"], atividades: [PINTURA] },
      { id: "revestimentos", nome: "Revestimentos e fachadas", assuntos: ["revestimentos"], atividades: [REVESTIMENTOS, RECUPERACAO] },
      { id: "impermeabilizacao", nome: "Impermeabilização", assuntos: ["impermeabilizacao"], atividades: [IMPERMEABILIZACAO] },
      { id: "cobertura", nome: "Reparo de cobertura", assuntos: ["cobertura"], atividades: [COBERTURA] },
      { id: "hidrossanitarias", nome: "Hidráulica, válvulas e bombas", assuntos: ["hidrossanitarias"], atividades: [HIDRAULICA, ESGOTO_PREDIAL, LOUCAS, BOMBAS, CONEXOES] },
      { id: "eletricas", nome: "Elétrica e luminárias", assuntos: ["eletricas", "iluminacao-publica"], atividades: [ELETRICA, ILUMINACAO_PUBLICA] },
      { id: "esquadrias", nome: "Esquadrias", assuntos: ["esquadrias"], atividades: [ESQUADRIAS] },
      { id: "pisos", nome: "Pisos e calçadas", assuntos: ["pisos", "pavimentacao"], atividades: [PISOS, INTERTRAVADO, MEIOFIO] },
      { id: "drenagem", nome: "Drenagem", assuntos: ["drenagem"], atividades: [CAIXAS, TUBOS, CANAIS] },
      { id: "demolicoes", nome: "Retiradas", assuntos: ["demolicoes"], atividades: [DEMOLICAO] },
      TRANSVERSAL,
    ],
  },
  {
    id: "urbanizacao", nome: "Urbanização", resumo: "Setor → superfície ou equipamento → serviço",
    disciplinas: [
      { id: "implantacao", nome: "Implantação", assuntos: ["servicos-preliminares", "demolicoes"], atividades: [MOBILIZACAO, DEMOLICAO, ENSAIOS] },
      { id: "terraplenagem", nome: "Terraplenagem", assuntos: ["movimento-terra"], atividades: [ESCAVACAO, REATERRO, TRANSPORTE] },
      { id: "passeios", nome: "Passeios e acessibilidade", assuntos: ["pavimentacao", "pisos", "urbanizacao"], atividades: [INTERTRAVADO, MEIOFIO, ACESSIBILIDADE, PISOS] },
      { id: "pracas", nome: "Praças, ciclovias e quadras", assuntos: ["urbanizacao", "pavimentacao"], atividades: [MOBILIARIO, REVESTIMENTO_ASF, CERCAS] },
      { id: "drenagem", nome: "Drenagem superficial", assuntos: ["drenagem"], atividades: [CAIXAS, TUBOS, MEIOFIO, CANAIS] },
      { id: "iluminacao", nome: "Iluminação", assuntos: ["iluminacao-publica", "eletricas"], atividades: [ILUMINACAO_PUBLICA, ELETRICA] },
      { id: "paisagismo", nome: "Mobiliário e paisagismo", assuntos: ["urbanizacao"], atividades: [PAISAGISMO, MOBILIARIO] },
      { id: "sinalizacao", nome: "Sinalização", assuntos: ["sinalizacao"], atividades: [SINALIZACAO] },
      TRANSVERSAL,
    ],
  },
  {
    id: "pavimentacao", nome: "Pavimentação", resumo: "Via → eixo e estacas → faixa → camada",
    disciplinas: [
      { id: "preparacao", nome: "Preparação", assuntos: ["servicos-preliminares", "demolicoes"], atividades: [MOBILIZACAO, DEMOLICAO, ENSAIOS] },
      { id: "terraplenagem", nome: "Movimentação de terra", assuntos: ["movimento-terra"], atividades: [ESCAVACAO, REATERRO] },
      { id: "camadas", nome: "Subleito, sub-base e base", assuntos: ["pavimentacao"], atividades: [BASE, IMPRIMACAO] },
      { id: "revestimento", nome: "Revestimento", assuntos: ["pavimentacao"], atividades: [REVESTIMENTO_ASF, INTERTRAVADO, IMPRIMACAO] },
      { id: "recuperacao", nome: "Recuperação e recomposição", assuntos: ["pavimentacao"], atividades: [RECOMPOSICAO] },
      { id: "dispositivos", nome: "Meio-fio e drenagem da via", assuntos: ["drenagem", "pavimentacao"], atividades: [MEIOFIO, CAIXAS, TUBOS, CANAIS] },
      { id: "sinalizacao", nome: "Sinalização", assuntos: ["sinalizacao"], atividades: [SINALIZACAO] },
      { id: "transporte", nome: "Transporte e controle tecnológico", assuntos: ["transporte"], atividades: [TRANSPORTE, ENSAIOS] },
      TRANSVERSAL,
    ],
  },
  {
    id: "saneamento", nome: "Saneamento", resumo: "Sistema → setor → nó ou trecho",
    disciplinas: [
      { id: "agua", nome: "Abastecimento de água", assuntos: ["hidrossanitarias", "drenagem"], atividades: [TUBOS, CONEXOES, HIDRAULICA, CAIXAS] },
      { id: "esgoto", nome: "Coleta de esgoto e interceptores", assuntos: ["drenagem", "hidrossanitarias"], atividades: [TUBOS, CONEXOES, CAIXAS, ASSENTAMENTO] },
      { id: "valas", nome: "Valas: escavação, escoramento e reaterro", assuntos: ["movimento-terra"], atividades: [ESCAVACAO, ESCORAMENTO, LASTRO, REATERRO] },
      { id: "elevatorias", nome: "Elevatórias e bombas", assuntos: ["hidrossanitarias", "eletricas", "equipamentos"], atividades: [BOMBAS, ELETRICA, CONEXOES] },
      { id: "tratamento", nome: "Tratamento e reservação", assuntos: ["estrutura", "impermeabilizacao", "fundacoes"], atividades: [ESTRUTURA, IMPERMEABILIZACAO, FUNDACAO] },
      { id: "ligacoes", nome: "Ligações prediais", assuntos: ["hidrossanitarias"], atividades: [HIDRAULICA, ESGOTO_PREDIAL, CAIXAS] },
      { id: "recomposicao", nome: "Recomposição da superfície", assuntos: ["pavimentacao"], atividades: [RECOMPOSICAO, INTERTRAVADO, BASE] },
      { id: "ensaios", nome: "Ensaios, limpeza e comissionamento", assuntos: ["complementares"], atividades: [ENSAIOS, LIMPEZA] },
      TRANSVERSAL,
    ],
  },
  {
    id: "drenagem", nome: "Drenagem", resumo: "Bacia ou pátio → dispositivo → trecho e exutório",
    disciplinas: [
      { id: "captacao", nome: "Captação", assuntos: ["drenagem"], atividades: [CAIXAS, MEIOFIO] },
      { id: "conducao", nome: "Condução (tubos e galerias)", assuntos: ["drenagem"], atividades: [TUBOS, ASSENTAMENTO, CONEXOES, CANAIS] },
      { id: "inspecao", nome: "Poços e caixas de inspeção", assuntos: ["drenagem"], atividades: [CAIXAS] },
      { id: "valas", nome: "Valas", assuntos: ["movimento-terra"], atividades: [ESCAVACAO, ESCORAMENTO, LASTRO, REATERRO] },
      { id: "drenos", nome: "Drenos, retenção e dissipação", assuntos: ["drenagem"], atividades: [VALAS_DRENO, CANAIS] },
      { id: "recomposicao", nome: "Recomposição do pavimento", assuntos: ["pavimentacao"], atividades: [RECOMPOSICAO, BASE, IMPRIMACAO, REVESTIMENTO_ASF] },
      { id: "transporte", nome: "Transporte e bota-fora", assuntos: ["transporte"], atividades: [TRANSPORTE] },
      TRANSVERSAL,
    ],
  },
  {
    id: "especial", nome: "Obras especiais e outras especialidades", resumo: "Empreendimento → subsistema → peça ou trecho",
    disciplinas: [
      { id: "obras_arte", nome: "Pontes, viadutos e passarelas", assuntos: ["obras-especiais", "estrutura"], atividades: [OBRAS_ARTE, ESTRUTURA, FUNDACAO] },
      { id: "estruturas", nome: "Estruturas especiais e fundações", assuntos: ["estrutura", "fundacoes"], atividades: [ESTRUTURA, FUNDACAO] },
      { id: "recuperacao", nome: "Recuperação estrutural", assuntos: ["estrutura", "revestimentos"], atividades: [RECUPERACAO] },
      { id: "energia", nome: "Energia e telecomunicações", assuntos: ["eletricas", "iluminacao-publica"], atividades: [ELETRICA, TELECOM, ILUMINACAO_PUBLICA] },
      { id: "incendio", nome: "Incêndio", assuntos: ["incendio-gas"], atividades: [INCENDIO] },
      { id: "climatizacao", nome: "Climatização", assuntos: ["climatizacao"], atividades: [CLIMATIZACAO] },
      { id: "industrial", nome: "Instalações industriais e bombeamento", assuntos: ["hidrossanitarias", "equipamentos"], atividades: [BOMBAS, TUBOS, CONEXOES] },
      TRANSVERSAL,
    ],
  },
];

export const contextoPorId = (id: string | null | undefined) => CONTEXTOS.find((c) => c.id === id) ?? null;

/** Contexto inicial do catálogo a partir do tipo do estudo (o estudo de drenagem abre em drenagem). */
export const CONTEXTO_DO_ESTUDO: Record<string, string> = {
  edificacao: "edificacao", reforma: "reforma", manutencao: "manutencao", urbanizacao: "urbanizacao", drenagem: "drenagem", livre: "edificacao",
};

/** Etapa do orçamento em que um item escolhido numa disciplina entra (a pessoa pode trocar). */
export const ETAPA_DA_DISCIPLINA: Record<string, string> = {
  preliminares: "Serviços preliminares", protecao: "Serviços preliminares", implantacao: "Serviços preliminares", preparacao: "Serviços preliminares",
  fundacoes: "Fundações", estrutura: "Estrutura", estruturas: "Estrutura", vedacoes: "Paredes e vedações", esquadrias: "Esquadrias", cobertura: "Cobertura",
  impermeabilizacao: "Impermeabilização", hidrossanitarias: "Instalações hidrossanitárias", instalacoes: "Instalações", eletricas: "Instalações elétricas",
  incendio: "Incêndio e gás", climatizacao: "Climatização", revestimentos: "Revestimentos", pisos: "Pisos", pintura: "Pintura", lazer: "Área externa",
  entrega: "Limpeza e entrega", demolicoes: "Demolições e remoções", destinacao: "Demolições e remoções", inspecao: "Manutenção", drenagem: "Drenagem",
  terraplenagem: "Movimento de terra", passeios: "Pavimentação", pracas: "Urbanização", iluminacao: "Iluminação", paisagismo: "Urbanização",
  sinalizacao: "Sinalização", camadas: "Pavimentação", revestimento: "Pavimentação", recuperacao: "Pavimentação", dispositivos: "Drenagem",
  transporte: "Transporte", agua: "Rede de água", esgoto: "Rede de esgoto", valas: "Movimento de terra", elevatorias: "Elevatórias", tratamento: "Estrutura",
  ligacoes: "Ligações prediais", recomposicao: "Pavimentação", ensaios: "Ensaios e comissionamento", captacao: "Drenagem", conducao: "Drenagem",
  drenos: "Drenagem", obras_arte: "Obras de arte especiais", energia: "Instalações elétricas", industrial: "Instalações", apoio: "Administração e apoio",
};
export const etapaDaDisciplina = (id: string | null | undefined) => (id && ETAPA_DA_DISCIPLINA[id]) || "Serviços diversos";

/** Assuntos e padrão de descrição de um filtro (contexto inteiro, disciplina ou atividade). */
export function filtroDoContexto(contexto: string | null, disciplina?: string | null, atividade?: string | null): { assuntos: string[]; padrao: string | null } | null {
  const c = contextoPorId(contexto);
  if (!c) return null;
  const ds = disciplina ? c.disciplinas.filter((d) => d.id === disciplina) : c.disciplinas;
  if (!ds.length) return null;
  const ats = ds.flatMap((d) => d.atividades).filter((a) => !atividade || a.id === atividade);
  if (atividade && !ats.length) return null;
  const assuntos = atividade ? [] : [...new Set(ds.flatMap((d) => d.assuntos))];
  const padrao = [...new Set(ats.map((a) => a.padrao))].map((p) => `(${p})`).join("|") || null;
  return { assuntos, padrao };
}
