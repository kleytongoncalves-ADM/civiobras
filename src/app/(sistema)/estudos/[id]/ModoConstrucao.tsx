"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "@/componentes/Ligacao";
import { montarConjunto } from "@/servicos/planta/conjuntos";
import { ehLouca, encostarNaParede } from "@/servicos/planta/loucas";
import {
  ArrowLeft, Box, Building2, Check, Columns2, Copy, Hand, Layers, LayoutGrid, Magnet, Maximize2, Minimize2, MousePointer2, Palette, PanelRight, Printer, Redo2, RotateCw, Search, SquareDashed, Trash2, TriangleAlert, Undo2, X, ZoomIn, ZoomOut,
  Map as IconeTerreno, Focus,
  Plus, ChevronDown, FileUp, FileSearch, Ruler, ChevronUp,
} from "lucide-react";
import { ImportarDxf } from "./ImportarDxf";
import { ImportarPlanta, type ResultadoAplicacao } from "./ImportarPlanta";
import { origemDoElemento } from "@/servicos/planta/leitura-pdf/converter";
import { acaoOrigemDoElemento } from "../acoes-planta";
import { CAMADAS_PADRAO, CotaLinear, DefsPlanta, PlantaTecnica, usaConvencaoDeReforma, type Camadas } from "./PlantaTecnica";
import { Prancha } from "./Prancha";
import { ajustarTelhados, cortada, escalaDaTela, espessuraDe } from "@/servicos/planta/desenho";
import { comAutomaticos, configDe, pontoDentro, trechosSemApoio, type ConfigAcabamento, type ConfigCobertura, type ConfigEstrutura } from "@/servicos/planta/automaticos";
import { INCLINACAO_MINIMA, ROTULO_TELHA, fracaoSobreposta, geometriaDoTelhado, type TelhaTipo } from "@/servicos/planta/telhado";
import { geometriaDaEscada } from "@/servicos/planta/escada";
import type { Andar, VistaAndares } from "./Vista3D";

const Vista3D = dynamic(() => import("./Vista3D").then((m) => m.Vista3D), { ssr: false, loading: () => <div className="mc-3d-carregando">Montando a vista 3D…</div> });
import { moeda, unidadeMedida } from "@/lib/formato";
import {
  ROTULO_SITUACAO, SITUACOES, corDaPintura, corValida, itemDoCatalogo,
  type ItemCatalogo, type Situacao, type TipoEstudo,
} from "@/servicos/planta/catalogo";
import {
  amostrar, arcoDoTrecho, areaFechada, comprimento, dentro, distancia, flechaPeloPonto, flechaPeloRaio,
  comprimentoTrecho, maisProximo, naGrade, pontoNaPosicao, trechos, type Ponto, type Trecho,
  amostrarPercurso, contornoValido, guiaOrtogonal, guiaDoQuadrado, alinharComPontas, type GuiaDeAlinhamento,
} from "@/servicos/planta/geometria";
import {
  agrupar, atualizarPavimento, fracaoDentro, LARGURA_MINIMA_DE_COMODO, medidasDoContorno, copiarElementosDoPavimento, pendentesDe, geometriaDoPavimento, pavimentoDo, pavimentosDe, TERREO, medidaPrincipal, n2, propsDe, quantitativos, r2, totalDe, trechosDe, valorDoElemento,
  type Elemento, type Geometria, type Lancamento, type Linha, type Pavimento, type Preco,
} from "@/servicos/planta/quantitativos";
import { cronogramaPorAndar } from "@/servicos/planta/cronograma";
import { cortesAutomaticos } from "@/servicos/planta/elevacoes";
import { MarcaDeCorte, PainelCortes } from "./Elevacoes";
import { ListaCompras } from "./ListaCompras";
import type { PlanoGeracao, ResultadoGeracao } from "@/servicos/estudos-planta";
import { acaoConsultarPreco, acaoGerarOrcamento, acaoPlanoDeGeracao, acaoPrecosDasRefs, acaoSalvarGeometria } from "../acoes";
import { CatalogoBases, type Troca } from "./CatalogoBases";
import type { BaseUsada } from "@/servicos/catalogo-bases";
import { rotuloRef } from "@/servicos/planta/referencias";
import { ETAPA_DA_DISCIPLINA } from "@/servicos/planta/contextos";
import { CATALOGO } from "@/servicos/planta/catalogo";
import { medir, type BasesDoEstudo } from "@/servicos/planta/quantitativos";
import { custosDoEstudo } from "@/servicos/planta/custo-por-local";
import { CartaoDoElemento, ResumoPorLocal } from "./CustoPorLocal";
import { mesmaUnidade as mesmaUnidadeTela } from "@/servicos/planta/referencias";
import { numeroDigitado } from "@/lib/decimal";
import {
  FRENTE_PRINCIPAL, TIPOS_OBRA, buscarNoTipo, classificacaoDe, frentesDe, gruposDoTipo, itensDoTipo, liberado, tipoObra, CATEGORIAS_OBRA,
} from "@/servicos/planta/tipos-obra";
import { FOTO_FERRAMENTA, FOTO_VARIANTE, fotoDoItem } from "@/servicos/planta/imagens-catalogo";
import { comprimentoLinha, deslocarLinha, faixasDaVia, pistaDaVia, pistaEntre as pistaEntreNoEixo, posicaoNaLinha, simplificarLinha, trechoDaLinha } from "@/servicos/planta/rua-mapa";

/** Serviços desenhados ao longo da faixa da rua importada: o traço segue a faixa e pega a largura dela. */
const PELA_RUA = new Set(["recapeamento", "reparoBorda", "selagemTrinca"]);
/** Áreas que ocupam a pista inteira: com rua do mapa, nascem entre dois cliques no eixo, na largura da via. */
const PELA_PISTA = new Set(["pista"]);

type Props = {
  estudo: {
    id: string; nome: string; tipo: TipoEstudo; revisao: number; geometria: Geometria;
    obra: { codigo: string; nome: string } | null; orcamentoId: string | null;
    orcamento: { numero: number; versao: number; situacao: string } | null; geradoNaRevisao: number | null;
  };
  precos: Record<string, Preco>; bdi: string; origemBdi: string; base: string; bases: BaseUsada[];
  obras: { id: string; rotulo: string }[];
  revisoes: { revisao: number; total: number }[];
  podeEditar: boolean;
  destacar: string[];
  orgao: string; autor: string;
  /** Abre direto nesta vista (quem chega pela ficha do imóvel vê o 3D primeiro). */
  vistaInicial?: "3d";
  /** De onde a pessoa veio, para voltar ao mesmo lugar e saber qual planta está aberta. */
  contexto?: { href: string; rotulo: string; detalhe: string };
};

type ModoLinha = "reta" | "arco" | "composto";
type ModoArea = "retangulo" | "contorno" | "preencher" | "comodo" | "rua";
type Ferramenta = { tipo: "selecionar" } | { tipo: "mao" } | { tipo: "medir" } | { tipo: "item"; item: string };
type Snap = { p: Ponto; tipo: "ponta" | "meio" | "grade" | "angulo" | "livre" | "parede" | "alinhamento"; guia?: GuiaDeAlinhamento; nota?: string };
type Gesto =
  | { tipo: "traco"; pontos: Ponto[]; flechas: number[]; fase: "arrasto" | "clique" | "curvatura"; tela: [number, number]; fechar: boolean }
  | { tipo: "retangulo"; a: Ponto; tela: [number, number] }
  | { tipo: "face"; hospedeiro: string; face: "A" | "B"; inicio: number }
  | { tipo: "alca"; id: string; alca: { tipo: "ponto" | "curva" | "lado"; i: number } | { tipo: "mover"; origem: Ponto } | { tipo: "encaixe" } }
  | { tipo: "pan"; tela: [number, number]; vista: Vista }
  | { tipo: "caixa"; a: Ponto; tela: [number, number] }
  | { tipo: "varios"; ids: string[]; origem: Ponto; tela: [number, number] }
  | { tipo: "pista"; rua: string; s: number; tela: [number, number] };
type Vista = { x: number; y: number; k: number };
type Pendente = { geo: Geometria; descricao: string; ids: string[]; ajuste?: { gesto: Extract<Gesto, { tipo: "alca" }>; cursor: Snap; descricao: string } };
/** Texto digitado ("4,50") para número; vazio ou inválido devolve undefined. */
const medidaDigitada = (t: string) => { const v = Number(t.replace(",", ".")); return t && v > 0 ? v : undefined; };

const ROTULO_MODO_LINHA: Record<ModoLinha, string> = { reta: "Reta", arco: "Arco", composto: "Traçado composto" };
const ROTULO_MODO_AREA: Record<ModoArea, string> = { retangulo: "Retângulo", contorno: "Contorno", preencher: "Preencher área fechada", comodo: "Cômodo pronto", rua: "Pela rua" };
const PASSOS = [0.01, 0.05, 0.1, 0.5];
let contador = 0;
const novoId = () => `e${Date.now().toString(36)}${(contador++).toString(36)}`;
const fmtQ = (q: number, u: string) => `${n2(q)} ${unidadeMedida(u)}`;
const sinal = (v: number) => (v > 0.004 ? `+ ${moeda(v)}` : v < -0.004 ? `− ${moeda(-v)}` : moeda(0));

/** Lista de escolha com a foto de cada opção (o select nativo não mostra imagem). */
function SeletorComFoto({ valor, opcoes, aoMudar }: { valor: string; opcoes: { valor: string; nome: string; foto?: string }[]; aoMudar: (v: string) => void }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);
  const atual = opcoes.find((o) => o.valor === valor) ?? opcoes[0];
  const foto = (f?: string) => f ? <span className="mc-seletor-foto" style={{ backgroundImage: `url(${f})` }} /> : <span className="mc-seletor-foto" />;
  return (
    <div className="mc-seletor" ref={ref}>
      <button type="button" className="mc-seletor-atual" aria-haspopup="listbox" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        {foto(atual?.foto)}<span>{atual?.nome}</span><ChevronDown />
      </button>
      {aberto && <ul role="listbox" className="mc-seletor-lista">
        {opcoes.map((o) => (
          <li key={o.valor} role="option" aria-selected={o.valor === valor}>
            <button type="button" onClick={() => { setAberto(false); if (o.valor !== valor) aoMudar(o.valor); }}>{foto(o.foto)}<span>{o.nome}</span>{o.valor === valor && <Check />}</button>
          </li>
        ))}
      </ul>}
    </div>
  );
}

/** Ponto do segmento a–b mais perto de p. */
function projetarNoSegmento(p: Ponto, a: Ponto, b: Ponto): Ponto {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return [a[0] + dx * t, a[1] + dy * t];
}
const normalizarBusca = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();

/** Etapas oferecidas para o item lançado do catálogo: as do catálogo do modo construção e as das disciplinas. */
const ETAPAS_DO_CATALOGO = [...new Set([...CATALOGO.flatMap((i) => i.regras.map((r) => r.etapa)), ...Object.values(ETAPA_DA_DISCIPLINA)])].sort((a, b) => a.localeCompare(b, "pt-BR"));

/** Corte da pista: as camadas desenhadas na espessura real (exagerada), com o volume de cada uma. */
function CortePista({ props, area }: { props: Record<string, string | number>; area: number }) {
  const camadas = [
    { nome: props.revestimento === "pmf" ? "Pré-misturado a frio" : "Concreto asfáltico", e: Number(props.espRevestimento ?? 0.05), cor: "#3b3b3a", ativa: true },
    { nome: props.base === "bgtc" ? "Base BGTC" : "Base BGS", e: Number(props.espBase ?? 0.15), cor: "#9a9488", ativa: props.base !== "nenhuma" },
    { nome: props.subbase === "bgs" ? "Sub-base BGS" : "Sub-base de macadame", e: Number(props.espSubbase ?? 0.2), cor: "#b7a98c", ativa: props.subbase !== "nenhuma" },
  ].filter((c) => c.ativa && c.e > 0);
  const total = camadas.reduce((t, c) => t + c.e, 0) || 1;
  let y = 6;
  return (
    <figure className="mc-corte-pista" aria-label="Corte das camadas da pista">
      <svg viewBox="0 0 230 120" role="img">
        {camadas.map((c) => { const h = (c.e / total) * 96; const r = <g key={c.nome}><rect x="6" y={y} width="90" height={h} fill={c.cor} /><text x="104" y={y + h / 2 - 2} fontSize="10.5" fill="currentColor"><tspan fontWeight="600">{c.nome}</tspan><tspan x="104" dy="12">{n2(c.e * 100)} cm · {n2(area * c.e)} m³</tspan></text></g>; y += h; return r; })}
        <rect x="6" y={y} width="90" height={8} fill="#7a5f3f" opacity="0.5" /><text x="104" y={y + 8} fontSize="10.5" fill="currentColor">Subleito</text>
      </svg>
      <figcaption>O corte explica a pista desenhada: não cria outra pista. Área {n2(area)} m².</figcaption>
    </figure>
  );
}

export function ModoConstrucao({ estudo, precos: precosIniciais, bdi, origemBdi, base, bases: basesIniciais, obras, revisoes, podeEditar, destacar: destacarInicial, orgao, autor, vistaInicial, contexto }: Props) {
  const [projeto, setProjeto] = useState<Geometria>(() => ({ ...estudo.geometria, manuais: estudo.geometria.manuais ?? [] }));
  const [pisoId, setPisoId] = useState(TERREO.id);
  const [vistaAndares, setVistaAndares] = useState<VistaAndares>("inferior");
  const pavimentos = useMemo(() => [...pavimentosDe(projeto)].sort((a, b) => a.cota - b.cota), [projeto]);
  const piso = pavimentos.find((p) => p.id === pisoId) ?? TERREO;
  const geo = useMemo(() => ajustarTelhados(geometriaDoPavimento(projeto, piso.id)), [projeto, piso.id]);
  const inferior = pavimentos.filter((p) => p.cota < piso.cota).at(-1);
  /** Altura piso a piso: a informada; senão a distância até o pavimento de cima; senão parede mais alta + laje de 12 cm. */
  const alturaPisoAPiso = (p: Pavimento) => {
    if (p.altura) return p.altura;
    const acima = pavimentos.find((x) => x.cota > p.cota + 1e-6);
    if (acima) return Math.round((acima.cota - p.cota) * 100) / 100;
    const alturas = projeto.elementos.filter((e) => pavimentoDo(e) === p.id && e.item === "parede").map((e) => Number(propsDe(e).altura ?? 2.8));
    return Math.round(((alturas.length ? Math.max(...alturas) : 2.8) + 0.12) * 100) / 100;
  };
  const [copiaAndar, setCopiaAndar] = useState<{ origem: string; grupos: string[] } | null>(null);
  const [mostrarInferior, setMostrarInferior] = useState(true);
  const [menuAndar, setMenuAndar] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!menuAndar) return;
    const fechar = (e: PointerEvent) => { if (!(e.target as Element).closest?.(".mc-novo-andar")) setMenuAndar(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuAndar(null); };
    document.addEventListener("pointerdown", fechar); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fechar); document.removeEventListener("keydown", esc); };
  }, [menuAndar]);
  const [historico, setHistorico] = useState<{ antes: Geometria[]; depois: Geometria[] }>({ antes: [], depois: [] });
  const [ferramenta, setFerramenta] = useState<Ferramenta>({ tipo: "selecionar" });
  /** Componente escolhido no catálogo e ainda não posicionado: o painel mostra as propriedades dele. */
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [medicao, setMedicao] = useState<{ a: Ponto; b: Ponto | null } | null>(null);
  const [catalogoRecolhido, setCatalogoRecolhido] = useState(true);
  const [mostrarVistas, setMostrarVistas] = useState(vistaInicial === "3d");
  const [modoLinha, setModoLinha] = useState<ModoLinha>("reta");
  const [modoArea, setModoArea] = useState<ModoArea>("retangulo");
  const [arcoProximo, setArcoProximo] = useState(false);
  const [situacao, setSituacao] = useState<Situacao>("executar");
  // Reforma e manutenção começam pelo que já existe: a parede desenhada entra como existente (sem custo);
  // acabamentos e o resto entram como serviço a executar. A situação continua trocável no painel.
  const situacaoPadrao = (item: string): Situacao => {
    const t = tipoObra(classificacaoDe(estudo.tipo, projeto).tipo);
    const doTipo = t?.situacaoPadrao?.[item] ?? t?.situacaoPadrao?.["*"];
    if (doTipo) return doTipo;
    return (estudo.tipo === "reforma" || estudo.tipo === "manutencao") && item === "parede" ? "existente" : "executar";
  };
  const [propsFerramenta, setPropsFerramenta] = useState<Record<string, Record<string, number | string>>>({});
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const [cursor, setCursor] = useState<Snap | null>(null);
  const [telaCursor, setTelaCursor] = useState<[number, number] | null>(null);
  const [sobre, setSobre] = useState<string | null>(null); // elemento sob o mouse, com a seta
  const [selecionado, setSelecionado] = useState<string | null>(null);
  const [varios, setVarios] = useState<string[]>([]); // seleção por caixa
  // Dedo na tela: alças, ímã e alvos ficam maiores, e as medidas aparecem acima do dedo (não embaixo dele).
  const [toque, setToque] = useState(false);
  const fd = toque ? 2.2 : 1;
  const [cotaEditada, setCotaEditada] = useState<{ i: number; texto: string } | null>(null);
  const [pendente, setPendente] = useState<Pendente | null>(null);
  const [destaque, setDestaque] = useState<string[]>(destacarInicial);
  // Anexar planta: modal de importação (lista, conferência) e enquadramento do que acabou de entrar.
  const [importarDxf, setImportarDxf] = useState<boolean | File>(false);
  const [importar, setImportar] = useState<null | { importacaoId?: string; candidato?: string; folha?: number }>(null);
  const [aEnquadrar, setAEnquadrar] = useState<string[] | null>(null);
  // Estudo criado com "Anexar planta": abre a importação já na entrada.
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.searchParams.get("anexar") !== "1") return;
    u.searchParams.delete("anexar");
    window.history.replaceState(window.history.state, "", u.pathname + u.search);
    const q = requestAnimationFrame(() => setImportar({}));
    return () => cancelAnimationFrame(q);
  }, []);
  const [painel, setPainel] = useState<"elemento" | "catalogo" | "orcamento" | "avisos">(destacarInicial.length ? "orcamento" : "elemento");
  const [basesEmUso, setBasesEmUso] = useState<BaseUsada[]>(basesIniciais);
  const [troca, setTroca] = useState<Troca | null>(null);
  const fontePrincipal = basesEmUso.find((b) => b.principal)?.fonte ?? "sinapi";
  const [passo, setPasso] = useState(0.05);
  const [imanLigado, setImanLigado] = useState(true);
  const [entrada, setEntrada] = useState("");
  const [avisoDesenho, setAvisoDesenho] = useState("");
  const [giro, setGiro] = useState(0);
  const [precosExtras, setPrecosExtras] = useState<Record<string, Preco>>({});
  const precos = useMemo(() => ({ ...precosIniciais, ...precosExtras }), [precosIniciais, precosExtras]);
  const [busca, setBusca] = useState("");
  const [categoriaAtiva, setCategoriaAtiva] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>({ x: 40, y: 40, k: 20 });
  const [modoVista, setModoVista] = useState<"planta" | "dividida" | "3d" | "cortes">(vistaInicial ?? "planta");
  const vePlanta = modoVista !== "3d" && modoVista !== "cortes";
  const [camadas, setCamadas] = useState<Camadas>(CAMADAS_PADRAO);
  const [grade, setGrade] = useState(true);
  const [colorida, setColorida] = useState(true); // planta humanizada na tela; a técnica fica para a impressão
  const [menuCamadas, setMenuCamadas] = useState(false);
  const [gaveta, setGaveta] = useState<null | "catalogo" | "painel">(null);
  const [telaCheia, setTelaCheia] = useState(false);
  const toques = useRef(new Map<number, [number, number]>());
  const noCliente = useSyncExternalStore(nada, () => true, () => false);
  const pinca = useRef<{ d: number; c: [number, number]; vista: Vista } | null>(null);
  const [salvo, setSalvo] = useState<"salvo" | "salvando" | "pendente" | string>("salvo");
  const [gerando, setGerando] = useState<null | { plano?: PlanoGeracao; erro?: string; carregando: boolean; resultado?: ResultadoGeracao; obraId: string }>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [tamanhoDaPlanta, setTamanhoDaPlanta] = useState({ largura: 10000, altura: 10000 });
  const revisaoRef = useRef(estudo.revisao);
  const fila = useRef(Promise.resolve());
  const confirmada = useRef(projeto);
  const timerGravacao = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Classificação (categoria e tipo de obra) e frentes de trabalho: o catálogo mostra o tipo da frente ativa.
  const classificacao = classificacaoDe(estudo.tipo, projeto);
  const tipoAtual = tipoObra(classificacao.tipo)!;
  const frentes = frentesDe(estudo.tipo, projeto);
  const [frenteId, setFrenteId] = useState(FRENTE_PRINCIPAL);
  const frente = frentes.find((f) => f.id === frenteId) ?? frentes[0];
  // Lida no momento de gravar (registrar), sem recriar as funções de desenho a cada troca de frente.
  const frenteAtiva = useRef(frente);
  useEffect(() => { frenteAtiva.current = frente; });
  const [menuFrente, setMenuFrente] = useState<null | { x: number; y: number }>(null);
  useEffect(() => {
    if (!menuFrente) return;
    const fechar = (e: PointerEvent) => { if (!(e.target as Element).closest?.(".mc-frente-nova")) setMenuFrente(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuFrente(null); };
    document.addEventListener("pointerdown", fechar); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", fechar); document.removeEventListener("keydown", esc); };
  }, [menuFrente]);
  const [verReferencia, setVerReferencia] = useState(true);
  // Contorno do lote: cantos arrastáveis na planta (grade, alinhamento com os vizinhos) e lados com medida digitada.
  const [editandoLote, setEditandoLote] = useState(false);
  const [arrasteLote, setArrasteLote] = useState<{ i: number; pts: Ponto[] } | null>(null);
  const itemFerramenta = ferramenta.tipo === "item" ? itemDoCatalogo(ferramenta.item) : undefined;
  const somenteLeitura = !podeEditar;

  // ------------------------------------------------------------------ vista
  const enquadrar = useCallback((x0: number, y0: number, x1: number, y1: number, folga?: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const f = folga ?? (r.width < 600 ? 60 : 110);
    const k = Math.max(0.3, Math.min(400, (r.width - f) / Math.max(0.5, x1 - x0), (r.height - f) / Math.max(0.5, y1 - y0)));
    setVista({ k, x: (r.width - (x1 - x0) * k) / 2 - x0 * k, y: (r.height - (y1 - y0) * k) / 2 - y0 * k });
  }, []);
  /** Terreno inteiro, com folga para as cotas da divisa. */
  const verTerreno = useCallback(() => enquadrar(0, 0, geo.terreno.largura, geo.terreno.profundidade, undefined), [enquadrar, geo.terreno]);
  /** Caixa do que está desenhado no pavimento (com 1,2 m de folga); sem desenho, o terreno. */
  const caixaDoDesenho = useCallback((ids?: Set<string>) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const e of geo.elementos) {
      if (ids && !ids.has(e.id)) continue;
      const pts = e.pontos?.length ? e.pontos : (() => {
        const h = e.hospedeiro ? geo.elementos.find((w) => w.id === e.hospedeiro) : undefined;
        return h?.pontos ?? [];
      })();
      for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    }
    return Number.isFinite(x0) ? [x0, y0, x1, y1] as const : null;
  }, [geo.elementos]);
  const ajustarVista = useCallback(() => {
    const c = caixaDoDesenho();
    if (!c) { verTerreno(); return; }
    const m = 1.2;
    enquadrar(c[0] - m, c[1] - m, c[2] + m, c[3] + m, 70);
  }, [caixaDoDesenho, enquadrar, verTerreno]);
  const aproximarDe = useCallback((ids: string[]) => {
    const c = caixaDoDesenho(new Set(ids));
    if (!c) return;
    const m = Math.max(1, Math.max(c[2] - c[0], c[3] - c[1]) * 0.6);
    enquadrar(c[0] - m, c[1] - m, c[2] + m, c[3] + m, 70);
  }, [caixaDoDesenho, enquadrar]);
  useEffect(() => {
    ajustarVista();
    // Tela larga: planta e 3D lado a lado, o 3D acompanha cada mudança feita na planta.
    const quadro = requestAnimationFrame(() => { if (!vistaInicial && window.innerWidth >= 1280) setModoVista("dividida"); });
    // Página de aplicativo: sem rolagem nem zoom do navegador enquanto o modo construção está aberto.
    const html = document.documentElement;
    html.classList.add("mc-aberto");
    const mudouTela = () => setTelaCheia(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", mudouTela);
    return () => { cancelAnimationFrame(quadro); html.classList.remove("mc-aberto"); document.removeEventListener("fullscreenchange", mudouTela); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === "undefined") return;
    let antes: { w: number; h: number } | null = null;
    // Na primeira medida, enquadra a casa; depois (painel que abre ou fecha), só mantém o centro no lugar.
    const ro = new ResizeObserver(() => {
      const r = svg.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      setTamanhoDaPlanta({ largura: r.width, altura: r.height });
      if (!antes) { antes = { w: r.width, h: r.height }; ajustarVista(); return; }
      const dw = r.width - antes.w, dh = r.height - antes.h;
      antes = { w: r.width, h: r.height };
      if (Math.abs(dw) > 0.5 || Math.abs(dh) > 0.5) setVista((v) => ({ ...v, x: v.x + dw / 2, y: v.y + dh / 2 }));
    });
    ro.observe(svg);
    const impedir = (e: WheelEvent) => e.preventDefault();
    svg.addEventListener("wheel", impedir, { passive: false });
    return () => { ro.disconnect(); svg.removeEventListener("wheel", impedir); };
  }, [modoVista, noCliente]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoom = (fator: number) => {
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    const mx = r.width / 2, my = r.height / 2;
    setVista((v) => { const k = Math.max(0.3, Math.min(400, v.k * fator)); return { k, x: mx - ((mx - v.x) / v.k) * k, y: my - ((my - v.y) / v.k) * k }; });
  };
  const alternarTelaCheia = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  const paraMundo = useCallback((cx: number, cy: number): Ponto => {
    const r = svgRef.current!.getBoundingClientRect();
    return [(cx - r.left - vista.x) / vista.k, (cy - r.top - vista.y) / vista.k];
  }, [vista]);

  // ------------------------------------------------------------------ gravação
  const [revisao, setRevisao] = useState(estudo.revisao);
  const salvarAgora = useCallback((g: Geometria) => {
    const gravacao = fila.current.then(async () => {
      if (somenteLeitura || confirmada.current === g) return;
      setSalvo("salvando");
      const r = await acaoSalvarGeometria(estudo.id, g, revisaoRef.current);
      if (r.erro || r.revisao == null) throw new Error(r.erro || "Gravação sem confirmação.");
      revisaoRef.current = r.revisao;
      confirmada.current = g;
      setRevisao(r.revisao);
      setSalvo("salvo");
    });
    fila.current = gravacao.catch(() => {});
    return gravacao.then(() => true, (erro: unknown) => {
      setSalvo(erro instanceof Error ? erro.message : "Falha ao salvar a planta.");
      return false;
    });
  }, [estudo.id, somenteLeitura]);
  useEffect(() => {
    if (somenteLeitura || confirmada.current === projeto) return;
    setSalvo("pendente");
    timerGravacao.current = setTimeout(() => { void salvarAgora(projeto); }, 700);
    const avisar = (evento: BeforeUnloadEvent) => {
      if (confirmada.current !== projeto) { evento.preventDefault(); evento.returnValue = ""; }
    };
    window.addEventListener("beforeunload", avisar);
    return () => {
      clearTimeout(timerGravacao.current);
      window.removeEventListener("beforeunload", avisar);
    };
  }, [projeto, salvarAgora, somenteLeitura]);
  const descarregar = useCallback(() => {
    clearTimeout(timerGravacao.current);
    return salvarAgora(projeto);
  }, [projeto, salvarAgora]);

  const registrarProjeto = useCallback((nova: Geometria) => {
    setHistorico((h) => ({ antes: [...h.antes.slice(-80), projeto], depois: [] }));
    setProjeto(nova);
  }, [projeto]);
  /** A planta foi aplicada no servidor: o desenho e a revisão vêm de lá (já gravados). */
  const aplicouPlanta = (r: ResultadoAplicacao, ver: boolean) => {
    confirmada.current = r.geometria;
    revisaoRef.current = r.revisao;
    setRevisao(r.revisao);
    setSalvo("salvo");
    if (r.resumo.novos > 0) registrarProjeto(r.geometria);
    if (!ver) return;
    const presentes = new Set(r.geometria.elementos.map((e) => e.id));
    const ids = r.resumo.ids.filter((id) => presentes.has(id));
    const primeiro = r.geometria.elementos.find((e) => presentes.has(e.id) && ids.includes(e.id));
    setImportar(null);
    setPisoId(primeiro?.pavimentoId ?? TERREO.id);
    setSelecionado(null); setVarios([]); setDestaque(ids); setPainel("elemento");
    setAEnquadrar(ids);
  };
  useEffect(() => {
    if (!aEnquadrar) return;
    const quadro = requestAnimationFrame(() => { aproximarDe(aEnquadrar); setAEnquadrar(null); });
    return () => cancelAnimationFrame(quadro);
  }, [aEnquadrar, aproximarDe]);
  const verOrigemNaPlanta = async (id: string) => {
    const o = origemDoElemento(id);
    if (!o) return;
    const r = await acaoOrigemDoElemento(estudo.id, o.prefixo);
    if ("id" in r && r.id) setImportar({ importacaoId: r.id, candidato: o.candidato, folha: o.folha });
    else setSalvo(("erro" in r && r.erro) || "A planta de origem deste elemento não foi encontrada.");
  };
  const registrar = useCallback((nova: Geometria) => {
    // Elemento novo entra na frente de trabalho ativa quando o item é do catálogo dela.
    const existentes = new Set(projeto.elementos.map((e) => e.id));
    const f = frenteAtiva.current;
    const daFrente = f.id !== FRENTE_PRINCIPAL ? itensDoTipo(f.tipo) : null;
    const comFrente = daFrente ? { ...nova, elementos: nova.elementos.map((e) => (!existentes.has(e.id) && !e.frenteId && daFrente.has(e.item) ? { ...e, frenteId: f.id } : e)) } : nova;
    registrarProjeto(atualizarPavimento(projeto, piso.id, ajustarTelhados(comFrente)));
  }, [registrarProjeto, projeto, piso.id]);
  const trocarPavimento = (id: string) => {
    setPisoId(id);
    setPendente(null);
    setGesto(null);
    setEntrada("");
    setSelecionado(null);
    setSobre(null);
    setDestaque([]);
  };
  const desfazer = useCallback(() => {
    const anterior = historico.antes.at(-1);
    if (!anterior) return;
    setHistorico({ antes: historico.antes.slice(0, -1), depois: [projeto, ...historico.depois] });
    setProjeto(anterior);
    setPendente(null);
    setGesto(null);
    setSelecionado(null);
  }, [historico, projeto]);
  const refazer = useCallback(() => {
    const proxima = historico.depois[0];
    if (!proxima) return;
    setHistorico({ antes: [...historico.antes, projeto], depois: historico.depois.slice(1) });
    setProjeto(proxima);
    setPendente(null);
    setGesto(null);
    setSelecionado(null);
  }, [historico, projeto]);
  const retanguloDoLote = (t: Geometria["terreno"]): Ponto[] => [[0, 0], [t.largura, 0], [t.largura, t.profundidade], [0, t.profundidade]];
  const contornoLote: Ponto[] = arrasteLote?.pts ?? geo.terreno.contorno ?? retanguloDoLote(geo.terreno);
  /** Grava o contorno (ou volta ao retângulo): a caixa do terreno acompanha o contorno, sempre a partir de 0,0. */
  const gravarLote = (pts: Ponto[] | null, medidas?: { largura?: number; profundidade?: number }) => {
    if (!pts) {
      const t = { ...geo.terreno, ...medidas };
      delete t.contorno;
      registrar({ ...geo, terreno: t });
      return;
    }
    const x0 = Math.min(...pts.map((q) => q[0])), y0 = Math.min(...pts.map((q) => q[1]));
    const norm = pts.map((q) => [Math.round((q[0] - Math.min(0, x0)) * 1000) / 1000, Math.round((q[1] - Math.min(0, y0)) * 1000) / 1000] as Ponto);
    registrar({ ...geo, terreno: { ...geo.terreno, largura: Math.max(1, r2(Math.max(...norm.map((q) => q[0])))), profundidade: Math.max(1, r2(Math.max(...norm.map((q) => q[1])))), contorno: norm } });
  };
  const encaixeDoLote = (p: Ponto, i: number, pts: Ponto[], semIma: boolean): Ponto => {
    if (semIma || !imanLigado) return p;
    let x = Math.round(p[0] / passo) * passo, y = Math.round(p[1] / passo) * passo;
    const tol = 10 / vista.k, n = pts.length;
    for (const v of [pts[(i - 1 + n) % n], pts[(i + 1) % n]]) { if (Math.abs(x - v[0]) < tol) x = v[0]; if (Math.abs(y - v[1]) < tol) y = v[1]; }
    return [x, y];
  };
  const mudarLadoDoLote = (k: number, L: number) => {
    const pts = [...contornoLote], n = pts.length, a = pts[k], b = pts[(k + 1) % n];
    const atual = distancia(a, b);
    if (!(L > 0) || atual < 1e-6) return;
    pts[(k + 1) % n] = [a[0] + ((b[0] - a[0]) / atual) * L, a[1] + ((b[1] - a[1]) / atual) * L];
    gravarLote(pts);
  };
  const esquadrarLote = () => {
    const pts = contornoLote.map((q) => [...q] as Ponto), n = pts.length;
    for (let k = 0; k < n; k++) {
      const a = pts[k], b = pts[(k + 1) % n], L = distancia(a, b);
      if (Math.abs(b[1] - a[1]) < 0.06 * L) b[1] = a[1]; else if (Math.abs(b[0] - a[0]) < 0.06 * L) b[0] = a[0];
    }
    gravarLote(pts);
  };
  const areaDoLote = Math.abs(contornoLote.reduce((s, q, i) => { const r = contornoLote[(i + 1) % contornoLote.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2;

  /** Grupos do catálogo presentes num pavimento, para escolher o que entra na cópia. */
  const gruposDoPavimento = (id: string) => {
    const conta = new Map<string, number>();
    for (const e of projeto.elementos) if (pavimentoDo(e) === id) { const g = itemDoCatalogo(e.item)?.grupo ?? "Outros"; conta.set(g, (conta.get(g) ?? 0) + 1); }
    return [...conta.entries()].map(([grupo, n]) => ({ grupo, n }));
  };
  /** Do chão: não sobem para o andar de cima numa cópia, salvo se a pessoa marcar. */
  const SO_NO_CHAO = new Set(["Fundações", "Movimento de terra", "Pavimentação", "Drenagem", "Manutenção viária", "Área de lazer", "Mobiliário urbano"]);

  const criarPavimento = (copiar: boolean | "paredes", escolha?: { origem: string; grupos: string[] }) => {
    const ultimo = pavimentos[pavimentos.length - 1];
    if (somenteLeitura || pendente || gesto || pavimentos.length >= 50 || ultimo.cota > 997) return;
    const origem = escolha?.origem ?? ultimo.id;
    const grupos = escolha ? new Set(escolha.grupos) : null;
    const incluir = copiar === "paredes" ? (e: Elemento) => e.item === "parede"
      : grupos ? (e: Elemento) => grupos.has(itemDoCatalogo(e.item)?.grupo ?? "Outros") : undefined;
    const copia = copiar ? copiarElementosDoPavimento(projeto, origem, "_", novoId, incluir) : [];
    if (projeto.elementos.length + copia.length > 3000) {
      setSalvo("A cópia ultrapassa o limite de 3.000 elementos.");
      return;
    }
    // Cota do novo andar: altura piso a piso do último, se informada; senão topo das paredes + laje de 12 cm (a laje se gera sozinha).
    const paredesUltimo = projeto.elementos.filter((e) => pavimentoDo(e) === ultimo.id && e.item === "parede" && cortada(e));
    const pe = paredesUltimo.length ? Math.max(...paredesUltimo.map((e) => Number(propsDe(e).altura ?? 2.8))) : 2.8;
    const passo = ultimo.altura ?? pe + 0.12;
    const novo: Pavimento = { id: novoId(), nome: pavimentos.length === 1 ? "Superior" : `Pavimento ${pavimentos.length}`, cota: Math.round((ultimo.cota + passo) * 100) / 100,
      ...(ultimo.altura ? { altura: ultimo.altura } : {}) };
    registrarProjeto({ ...projeto, pavimentos: [...pavimentos, novo], elementos: [...projeto.elementos, ...copia.map((e) => ({ ...e, pavimentoId: novo.id }))] });
    trocarPavimento(novo.id);
    setMostrarInferior(true);
    const temEscada = projeto.elementos.some((e) => e.item === "escada");
    const nomeOrigem = pavimentos.find((p) => p.id === origem)?.nome ?? ultimo.nome;
    setAvisoDesenho(`${novo.nome} criado na cota ${n2(novo.cota)} m.${copiar === "paredes" ? " Paredes repetidas." : copiar ? ` ${copia.length} elementos copiados de ${nomeOrigem}.` : " Desenhe por cima das paredes em cinza."}${temEscada ? "" : ` Falta a escada: coloque-a em ${ultimo.nome} (Estrutura e cobertura).`}`);
  };
  const editarPavimento = (alteracao: Partial<Omit<Pavimento, "id">>) => {
    if (somenteLeitura || pendente || gesto) return;
    // Mudar a altura piso a piso sobe ou desce os pavimentos de cima pela diferença.
    const delta = alteracao.altura != null ? alteracao.altura - (piso.altura ?? alturaPisoAPiso(piso)) : 0;
    registrarProjeto({ ...projeto, pavimentos: pavimentos.map((p) => p.id === piso.id ? { ...p, ...alteracao }
      : delta && p.cota > piso.cota + 1e-6 ? { ...p, cota: Math.round((p.cota + delta) * 100) / 100 } : p) });
  };
  const localizarElemento = (id: string) => {
    const elemento = projeto.elementos.find((e) => e.id === id);
    if (elemento) trocarPavimento(pavimentoDo(elemento));
    setDestaque([id]);
    setSelecionado(id);
    setPainel("elemento");
  };

  /** Outra competência para uma fonte: guarda no estudo e recalcula os preços das referências dela. */
  const trocarModoDaBase = (modo: "todas" | "unica") => trocarBases({ ...(projeto.bases ?? {}), modo: modo === "unica" ? "unica" : undefined });
  const trocarBase = (fonte: "sinapi" | "sicro" | "sco", tabelaId: string) => trocarBases({ ...(projeto.bases ?? {}), [fonte]: tabelaId });
  const trocarBases = async (escolhidas: NonNullable<Geometria["bases"]>) => {
    registrarProjeto({ ...projeto, bases: escolhidas });
    const refs = [...new Set(quantitativos({ ...projeto, bases: escolhidas }).lancamentos.map((l) => l.codigo).filter((c): c is string => !!c))];
    const r = await acaoPrecosDasRefs(estudo.id, refs, escolhidas);
    if ("precos" in r && r.precos) { setPrecosExtras((anteriores) => ({ ...anteriores, ...r.precos })); setBasesEmUso(r.bases); }
    else if ("erro" in r && r.erro) setSalvo(r.erro);
  };

  /** Ambiente pronto: vira os elementos comuns, todos selecionáveis e com quantidade própria. */
  const registrarConjunto = (pontos: Ponto[]) => {
    if (!itemFerramenta) return;
    // Trechos retos das paredes do pavimento: lado do cômodo que cair sobre um deles usa a parede que já existe.
    const paredes: { id: string; a: Ponto; b: Ponto; inicio: number }[] = [];
    const muros: typeof paredes = [];
    for (const e of geo.elementos) {
      const lista = e.item === "parede" && cortada(e) ? paredes : e.item === "muro" ? muros : null;
      if (!lista) continue;
      let ini = 0;
      for (const t of trechosDe(e)) { if (Math.abs(t.flecha) < 1e-6) lista.push({ id: e.id, a: t.a, b: t.b, inicio: ini }); ini += comprimentoTrecho(t); }
    }
    const pisos = geo.elementos.filter((e) => (e.item === "calcada" || e.item === "piso" || e.item === "pista") && e.pontos?.length).map((e) => ({ id: e.id, contorno: e.pontos! }));
    const props = propsDaFerramenta(itemFerramenta);
    const novos = montarConjunto(itemFerramenta.id, pontos, props, {
      novoId, situacao, padrao: (id) => { const it = itemDoCatalogo(id); return it ? propsDaFerramenta(it) : {}; }, paredes, muros, pisos,
    });
    if (!novos.length) { setSalvo("Área pequena demais para este ambiente."); return; }
    registrar({ ...geo, elementos: [...geo.elementos, ...novos] });
    setDestaque(novos.map((e) => e.id));
    const usouExistente = novos.some((e) => (e.item === "porta" || e.item === "janela" || e.item === "portao") && [...paredes, ...muros].some((t) => t.id === e.hospedeiro))
      || (novos.some((e) => e.item === "parede") && !novos.some((e) => e.item === "parede" && e.fechado));
    // Garagem com "usar o piso existente": confere se há mesmo um piso no lugar.
    const centro: Ponto = [pontos.reduce((t, q) => t + q[0], 0) / pontos.length, pontos.reduce((t, q) => t + q[1], 0) / pontos.length];
    const semPiso = itemFerramenta.id === "conj-garagem" && props.piso === "existente" && !pisos.some((x) => pontoDentro(centro, x.contorno));
    setSalvo(`${itemFerramenta.nome}: ${novos.length} elementos incluídos${usouExistente ? ", ligados aos elementos que já existiam" : ""}.${semPiso ? " Não há piso desenhado no lugar: desenhe o piso ou escolha um material." : " Clique em cada um para ajustar."}`);
  };

  // ------------------------------------------------------------------ ímã
  const propsDaFerramenta = (item: ItemCatalogo): Record<string, number | string> => {
    const escolhidas = propsFerramenta[item.id] ?? {};
    const pendentes = (item.confirmarAoCriar ?? []).filter((c) => escolhidas[c] == null);
    return { ...Object.fromEntries(item.props.map((p) => [p.chave, p.padrao])), ...escolhidas, ...(pendentes.length ? { aConfirmar: pendentes.join(" ") } : {}) };
  };

  /** Ruas do mapa já preparadas: pista, faixas de rolamento (eixos deslocados) e eixo simplificado. */
  const ruasDesenho = useMemo(() => (projeto.referencia?.ruas ?? []).map((r) => {
    const f = faixasDaVia(r);
    return { r, pista: pistaDaVia(r), eixo: simplificarLinha(r.eixo as Ponto[]), faixas: f.eixos as Ponto[][], n: f.n, larguraFaixa: f.largura };
  }), [projeto.referencia]);
  /** Rua e faixa sob o ponto: dentro da pista (a selecionada tem preferência) e a faixa de eixo mais próximo. */
  const faixaNoPonto = useCallback((p: Ponto, folga = 0) => {
    let melhor: { rua: (typeof ruasDesenho)[number]; i: number; linha: Ponto[]; q: Ponto; d: number } | null = null;
    for (const rua of ruasDesenho) {
      const noEixo = posicaoNaLinha(rua.eixo, p).d;
      const dentro = pontoDentro(p, rua.pista) || (folga > 0 && noEixo <= rua.r.largura / 2 + folga);
      if (!dentro) continue;
      // Em cruzamento o ponto está em duas pistas: vale a rua cujo eixo está mais perto, em proporção à meia largura.
      const d = noEixo / (rua.r.largura / 2) - (rua.r.selecionada ? 0.05 : 0);
      if (melhor && d >= melhor.d) continue;
      let i = 0, pos = posicaoNaLinha(rua.faixas[0], p);
      rua.faixas.forEach((linha, j) => { const x = posicaoNaLinha(linha, p); if (x.d < pos.d) { pos = x; i = j; } });
      melhor = { rua, i, linha: rua.faixas[i], q: pos.p, d };
    }
    return melhor as { rua: (typeof ruasDesenho)[number]; i: number; linha: Ponto[]; q: Ponto; d: number } | null;
  }, [ruasDesenho]);
  /** Caminho pela faixa entre dois pontos já encaixados nela (curvas da rua incluídas); null se não estão na mesma faixa. */
  const seguirFaixa = useCallback((a: Ponto, b: Ponto): Ponto[] | null => {
    if (!(ferramenta.tipo === "item" && PELA_RUA.has(ferramenta.item)) || !verReferencia || piso.id !== TERREO.id) return null;
    for (const rua of ruasDesenho) for (const linha of rua.faixas) {
      const pa = posicaoNaLinha(linha, a), pb = posicaoNaLinha(linha, b);
      if (pa.d < 0.02 && pb.d < 0.02) { const t = trechoDaLinha(linha, pa.s, pb.s); return t.length >= 2 ? t : null; }
    }
    return null;
  }, [ferramenta, ruasDesenho, verReferencia, piso.id]);

  /** Contorno da pista entre duas posições do eixo (metros), na largura da via; curvas da rua incluídas. */
  const pistaEntre = useCallback((ruaId: string, s1: number, s2: number): Ponto[] | null => {
    const rua = ruasDesenho.find((x) => x.r.id === ruaId);
    if (!rua) return null;
    return pistaEntreNoEixo(rua.eixo, rua.r.largura, s1, s2) as Ponto[] | null;
  }, [ruasDesenho]);
  const ruaNoPonto = useCallback((p: Ponto) => {
    const f = faixaNoPonto(p, 0.5);
    return f ? { id: f.rua.r.id, s: posicaoNaLinha(f.rua.eixo, p).s, nome: f.rua.r.nome, largura: f.rua.r.largura } : null;
  }, [faixaNoPonto]);

  const ancorar = useCallback((p: Ponto, anterior?: Ponto, semIma = false): Snap => {
    if (semIma || !imanLigado) return { p, tipo: "livre" };
    const tol = 12 * fd / vista.k;
    // Piso, calçada, deck e canteiro encostam na FACE da parede (não no eixo): sem faixa de terra entre os dois.
    const itemAtivo = ferramenta.tipo === "item" ? itemDoCatalogo(ferramenta.item) : undefined;
    if (itemAtivo && itemAtivo.desenho === "area" && !itemAtivo.conjunto) {
      const q: Ponto = [p[0], p[1]];
      let ax = tol, ay = tol, pegou = false;
      for (const e of geo.elementos) {
        if ((e.item !== "parede" && e.item !== "muro") || (e.flechas ?? []).some((f) => Math.abs(f) > 1e-6)) continue;
        const meia = espessuraDe(e) / 2;
        const pts = e.pontos ?? [];
        for (let i = 0; i + 1 < pts.length + (e.fechado ? 1 : 0); i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          if (Math.abs(a[1] - b[1]) < 1e-6) { // parede horizontal
            if (p[0] < Math.min(a[0], b[0]) - meia - tol || p[0] > Math.max(a[0], b[0]) + meia + tol) continue;
            for (const y of [a[1] - meia, a[1] + meia]) { const d = Math.abs(p[1] - y); if (d < ay) { ay = d; q[1] = y; pegou = true; } }
          } else if (Math.abs(a[0] - b[0]) < 1e-6) { // parede vertical
            if (p[1] < Math.min(a[1], b[1]) - meia - tol || p[1] > Math.max(a[1], b[1]) + meia + tol) continue;
            for (const x of [a[0] - meia, a[0] + meia]) { const d = Math.abs(p[0] - x); if (d < ax) { ax = d; q[0] = x; pegou = true; } }
          }
        }
      }
      if (pegou) return { p: [ax < tol ? q[0] : naGrade(p[0], passo), ay < tol ? q[1] : naGrade(p[1], passo)], tipo: "parede" };
    }
    let melhor: Snap | null = null, md = tol;
    for (const e of geo.elementos) {
      const pts = e.pontos ?? [];
      for (const q of pts) { const d = distancia(p, q); if (d < md) { md = d; melhor = { p: q, tipo: "ponta" }; } }
      for (const t of trechosDe(e)) {
        const meio = arcoDoTrecho(t) ? amostrar(t, 8)[Math.floor(amostrar(t, 8).length / 2)] : [(t.a[0] + t.b[0]) / 2, (t.a[1] + t.b[1]) / 2] as Ponto;
        const d = distancia(p, meio);
        if (d < md * 0.8) { md = d; melhor = { p: meio, tipo: "meio" }; }
      }
    }
    // Pontas das paredes do andar de baixo: o andar de cima nasce alinhado com o de baixo.
    if (!melhor && inferior) for (const e of projeto.elementos) {
      if (pavimentoDo(e) !== inferior.id || (e.item !== "parede" && e.item !== "muro")) continue;
      for (const q of e.pontos ?? []) { const d = distancia(p, q); if (d < md) { md = d; melhor = { p: q, tipo: "ponta", nota: "Na ponta da parede de baixo" }; } }
    }
    if (gesto?.tipo === "traco" && gesto.pontos.length >= 3) {
      const d = distancia(p, gesto.pontos[0]);
      if (d < tol) return { p: gesto.pontos[0], tipo: "ponta" };
    }
    if (melhor) return melhor;
    // Em qualquer ponto ao longo de outra parede: a nova parede encosta e se liga a ela sozinha (encontro em T).
    {
      let sobre: Snap | null = null, ms = tol;
      for (const e of geo.elementos) {
        if (e.item !== "parede" && e.item !== "muro" && e.item !== "cerca") continue;
        const m = maisProximo(trechosDe(e), p);
        if (m && m.distancia < ms) { ms = m.distancia; sobre = { p: m.ponto, tipo: "parede" }; }
      }
      // Andar de cima: a parede nova (ou a ponta arrastada) gruda no eixo da parede de baixo, que é o apoio dela.
      const ehParede = itemAtivo?.id === "parede" || (gesto?.tipo === "alca" && geo.elementos.find((x) => x.id === gesto.id)?.item === "parede");
      if (!sobre && inferior && ehParede) for (const e of projeto.elementos) {
        if (pavimentoDo(e) !== inferior.id || e.item !== "parede") continue;
        const m = maisProximo(trechosDe(e), p);
        if (m && m.distancia < ms) { ms = m.distancia; sobre = { p: m.ponto, tipo: "parede", nota: "Sobre a parede de baixo" }; }
      }
      if (sobre) return sobre;
    }
    // Recapeamento e reparos: o ponto vai para o eixo da faixa de rolamento em que o cursor está.
    if (itemAtivo && PELA_RUA.has(itemAtivo.id) && projeto.referencia && verReferencia && piso.id === TERREO.id) {
      const f = faixaNoPonto(p);
      if (f) return { p: f.q, tipo: "parede", nota: `${f.rua.r.nome} · faixa ${f.i + 1} de ${f.rua.n} (${n2(f.rua.larguraFaixa)} m)` };
    }
    // Rua importada do mapa: encaixa no eixo e nos bordos da pista existente.
    if (projeto.referencia && verReferencia && piso.id === TERREO.id) {
      let rua: Snap | null = null, mr = tol;
      for (const r of projeto.referencia.ruas) {
        const pista = pistaDaVia(r), meio = pista.length / 2;
        for (const [linha, nota] of [[r.eixo, `No eixo da ${r.nome}`], [pista.slice(0, meio), `No bordo da ${r.nome}`], [pista.slice(meio), `No bordo da ${r.nome}`]] as [Ponto[], string][]) {
          for (let i = 0; i < linha.length - 1; i++) {
            const q = projetarNoSegmento(p, linha[i], linha[i + 1]);
            const d = distancia(p, q);
            if (d < mr) { mr = d; rua = { p: q, tipo: "parede", nota }; }
          }
        }
      }
      if (rua) return rua;
    }
    // Pontas de referência para as guias de alinhamento (fechar o quadrado com a parede ao lado).
    const pontosRef: Ponto[] = [];
    {
      const fora = (id: string, i: number) => gesto?.tipo === "alca" && gesto.id === id && (gesto.alca.tipo === "mover"
        || (gesto.alca.tipo === "ponto" && gesto.alca.i === i)
        || (gesto.alca.tipo === "lado" && (i === gesto.alca.i || i === (gesto.alca.i + 1) % (geo.elementos.find((x) => x.id === id)?.pontos?.length ?? 1))));
      for (const e of geo.elementos) {
        if (!e.pontos || e.item === "telhado" || itemDoCatalogo(e.item)?.desenho === "ponto") continue;
        e.pontos.forEach((q, i) => { if (!fora(e.id, i)) pontosRef.push(q); });
      }
      if (inferior) for (const e of projeto.elementos) if (pavimentoDo(e) === inferior.id && (e.item === "parede" || e.item === "muro")) pontosRef.push(...(e.pontos ?? []));
      if (gesto?.tipo === "traco") pontosRef.push(...gesto.pontos.slice(0, -1));
    }
    const desenhoAtivo = itemAtivo?.desenho;
    const alinhaPontas = (gesto?.tipo === "alca" && (gesto.alca.tipo === "ponto" || gesto.alca.tipo === "lado"))
      || desenhoAtivo === "linha" || desenhoAtivo === "percurso" || desenhoAtivo === "area";
    const guiaDasPontas = (): Snap | null => {
      if (!alinhaPontas) return null;
      const base: Ponto = [naGrade(p[0], passo), naGrade(p[1], passo)];
      const al = alinharComPontas(p, pontosRef, tol * 0.6);
      if (!al) return null;
      const q: Ponto = [al.refs.some((r) => r[0] === al.p[0]) ? al.p[0] : base[0], al.refs.some((r) => r[1] === al.p[1]) ? al.p[1] : base[1]];
      return { p: q, tipo: "alinhamento", guia: { p: q, tipo: "pontas", origem: al.refs[0], refs: al.refs } };
    };
    const guia = gesto?.tipo === "retangulo" ? guiaDoQuadrado(p, gesto.a, tol * 0.55)
      : gesto?.tipo === "traco" && !gesto.flechas.some((f) => Math.abs(f) > 1e-8)
        ? guiaOrtogonal(p, gesto.pontos, tol) : null;
    if (guia) return { p: guia.p, tipo: "alinhamento", guia };
    if (anterior) {
      const dx = p[0] - anterior[0], dy = p[1] - anterior[1];
      const L = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      const horizontal = Math.abs(dy) <= Math.min(tol, Math.abs(dx) * 0.08);
      const vertical = Math.abs(dx) <= Math.min(tol, Math.abs(dy) * 0.08);
      if (L > 0.05 && (horizontal || vertical)) {
        const eixo = horizontal ? 0 : 1;
        const outro = horizontal ? 1 : 0;
        // Puxando na horizontal (ou vertical), a ponta para onde está outra ponta: mostra com quem alinhou.
        let ref: Ponto | null = null;
        let menor = tol * 0.6;
        for (const ponto of pontosRef) {
          const d = Math.abs(p[eixo] - ponto[eixo]);
          if (d < menor && Math.abs(ponto[outro] - anterior[outro]) > 0.05) { ref = ponto; menor = d; }
        }
        const fim: Ponto = [...anterior];
        fim[eixo] = ref ? ref[eixo] : anterior[eixo] + naGrade(p[eixo] - anterior[eixo], passo);
        if (distancia(fim, anterior) > 0.05) {
          return { p: fim, tipo: "alinhamento", guia: { p: fim, origem: anterior, tipo: "eixo", refs: ref ? [ref] : undefined } };
        }
      }
      const pelasPontas = guiaDasPontas();
      if (pelasPontas) return pelasPontas;
      const passoAng = Math.PI / 4;
      const alvo = Math.round(ang / passoAng) * passoAng;
      if (L > 0.05 && Math.abs(ang - alvo) < (4 * Math.PI) / 180) {
        const Lg = naGrade(L, passo);
        return { p: [anterior[0] + Math.cos(alvo) * Lg, anterior[1] + Math.sin(alvo) * Lg], tipo: "angulo" };
      }
    }
    if (!anterior) { const g = guiaDasPontas(); if (g) return g; }
    return { p: [naGrade(p[0], passo), naGrade(p[1], passo)], tipo: "grade" };
  }, [geo.elementos, gesto, imanLigado, passo, vista.k, inferior, projeto.elementos, projeto.referencia, verReferencia, piso.id, ferramenta, fd, faixaNoPonto]);

  // ------------------------------------------------------------------ hospedeiros (encaixe e face)
  const hospedeiroPerto = useCallback((p: Ponto, item: ItemCatalogo) => {
    let melhor: { el: Elemento; pos: number; lado: 1 | -1; d: number; L: number } | null = null;
    for (const e of geo.elementos) {
      if (!(item.hospedeiros ?? []).includes(e.item) || e.situacao === "remover") continue;
      const ts = trechosDe(e);
      const m = maisProximo(ts, p);
      if (!m) continue;
      const tol = Math.max(0.6, 14 / vista.k);
      if (m.distancia < tol && (!melhor || m.distancia < melhor.d)) melhor = { el: e, pos: m.posicao, lado: m.lado, d: m.distancia, L: comprimento(ts) };
    }
    return melhor;
  }, [geo.elementos, vista.k]);

  /** Encaixe, face ou peça no ponto dado (sem gesto em andamento). */
  const elementoSolto = (p: Ponto): Elemento | null => {
    if (!itemFerramenta) return null;
    const props = propsDaFerramenta(itemFerramenta);
    const base = { item: itemFerramenta.id, situacao, props };
    if (itemFerramenta.desenho === "encaixe") {
      const h = hospedeiroPerto(p, itemFerramenta);
      if (!h) return { ...base, id: "previa", pontos: [p] };
      const w = Number(props.largura ?? 0.8);
      return { ...base, id: "previa", hospedeiro: h.el.id, posicao: Math.max(w / 2, Math.min(h.L - w / 2, naGrade(h.pos, passo))) };
    }
    if (itemFerramenta.desenho === "face") {
      const h = hospedeiroPerto(p, itemFerramenta);
      return h ? { ...base, id: "previa", hospedeiro: h.el.id, face: h.lado === 1 ? "A" : "B" } : null;
    }
    if (itemFerramenta.desenho === "ponto") {
      // Bacia e lavatório encostam sozinhos na parede mais próxima, de frente para o cômodo.
      const encosto = ehLouca(itemFerramenta.id) ? encostarNaParede(geo.elementos, itemFerramenta.id, p) : null;
      return encosto ? { ...base, id: "previa", pontos: [encosto.ponto], rotacao: encosto.rotacao } : { ...base, id: "previa", pontos: [p], rotacao: giro };
    }
    return null;
  };
  const faceAte = (g: Extract<Gesto, { tipo: "face" }>, p: Ponto): Elemento | null => {
    if (!itemFerramenta) return null;
    const host = geo.elementos.find((x) => x.id === g.hospedeiro);
    if (!host) return null;
    const m = maisProximo(trechosDe(host), p);
    const fim = m?.posicao ?? g.inicio;
    const intervalo: [number, number] | undefined = Math.abs(fim - g.inicio) > 0.1 ? [Math.min(g.inicio, fim), Math.max(g.inicio, fim)] : undefined;
    return { item: itemFerramenta.id, situacao, props: propsDaFerramenta(itemFerramenta), id: "previa", hospedeiro: host.id, face: g.face, intervalo };
  };

  // ------------------------------------------------------------------ prévia do gesto
  const previa = useMemo((): { geo: Geometria; el: Elemento } | null => {
    if (pendente) return null;
    if (ferramenta.tipo !== "item" || !itemFerramenta || somenteLeitura) return null;
    const props = propsDaFerramenta(itemFerramenta);
    if (itemFerramenta.id === "recapeamento" && propsFerramenta[itemFerramenta.id]?.largura == null && gesto?.tipo === "traco") {
      const f = faixaNoPonto(gesto.pontos[0], 0.05);
      if (f) props.largura = Math.round(f.rua.larguraFaixa * 100) / 100;
    }
    const base: Omit<Elemento, "id"> = { item: itemFerramenta.id, situacao, props };
    const p = cursor?.p;
    let el: Elemento | null = null;
    if (gesto?.tipo === "traco") {
      const pontos = [...gesto.pontos];
      const flechas = [...gesto.flechas];
      if (gesto.fase === "curvatura") {
        const n = pontos.length;
        if (p && n >= 2) flechas[n - 2] = flechaPeloPonto(pontos[n - 2], pontos[n - 1], p);
      } else if (p) {
        const ultimo = pontos[pontos.length - 1];
        let alvo = p;
        const v = Number(entrada.replace(",", "."));
        if (entrada && v > 0 && distancia(ultimo, p) > 1e-6) { const d = distancia(ultimo, p); alvo = [ultimo[0] + (p[0] - ultimo[0]) / d * v, ultimo[1] + (p[1] - ultimo[1]) / d * v]; }
        const caminho = seguirFaixa(ultimo, alvo);
        if (caminho) { for (const q of caminho.slice(1)) { pontos.push(q); flechas.push(0); } }
        else { pontos.push(alvo); flechas.push(0); }
      }
      const fechado = itemFerramenta.desenho === "area" || (pontos.length > 3 && distancia(pontos[0], pontos[pontos.length - 1]) < 1e-6);
      const pts = fechado && distancia(pontos[0], pontos[pontos.length - 1]) < 1e-6 && pontos.length > 3 ? pontos.slice(0, -1) : pontos;
      el = { ...base, id: "previa", pontos: pts, flechas: flechas.slice(0, fechado ? pts.length : pts.length - 1), fechado: fechado || undefined };
    } else if (gesto?.tipo === "retangulo" && p) {
      const a = gesto.a;
      el = { ...base, id: "previa", pontos: [a, [p[0], a[1]], p, [a[0], p[1]]], fechado: true };
    } else if (gesto?.tipo === "pista" && p) {
      const r = ruasDesenho.find((x) => x.r.id === gesto.rua);
      const pontosP = r ? pistaEntre(gesto.rua, gesto.s, posicaoNaLinha(r.eixo, p).s) : null;
      if (pontosP) el = { ...base, id: "previa", pontos: pontosP, fechado: true };
    } else if (gesto?.tipo === "face" && p) {
      el = faceAte(gesto, p);
    } else if (!gesto && p) {
      el = elementoSolto(p);
    }
    if (!el) return null;
    return { geo: { ...geo, elementos: [...geo.elementos, el] }, el };
  }, [cursor, entrada, ferramenta, gesto, geo, giro, hospedeiroPerto, itemFerramenta, passo, pendente, situacao, somenteLeitura, propsFerramenta, seguirFaixa, faixaNoPonto, pistaEntre, ruasDesenho]); // eslint-disable-line react-hooks/exhaustive-deps

  // Prévia ao arrastar alças de um elemento selecionado.
  const calcularAlca = (gesto: Gesto | null, cursor: Snap | null, medida?: number): Geometria | null => {
    if (gesto?.tipo !== "alca" || !cursor) return null;
    const el = geo.elementos.find((x) => x.id === gesto.id);
    if (!el) return null;
    let p = cursor.p;
    let novo: Elemento = el;
    if (gesto.alca.tipo === "ponto" && el.pontos) {
      const pontos = el.pontos.slice();
      const i = gesto.alca.i, n = el.pontos.length;
      if (medida && n >= 2) {
        // Medida digitada: o trecho que chega nesta ponta fica com esse comprimento, na direção do cursor.
        const j = i > 0 ? i - 1 : el.fechado ? n - 1 : 1;
        const o = el.pontos[j], L = distancia(o, p);
        const dir: Ponto = L > 1e-6 ? [(p[0] - o[0]) / L, (p[1] - o[1]) / L] : (() => { const q = el.pontos![i]; const L0 = distancia(o, q) || 1; return [(q[0] - o[0]) / L0, (q[1] - o[1]) / L0] as Ponto; })();
        p = [o[0] + dir[0] * medida, o[1] + dir[1] * medida];
      }
      pontos[i] = p;
      novo = { ...el, pontos };
      if (el.item === "telhado") novo = { ...novo, props: { ...el.props, ajuste: "livre" } };
    } else if (gesto.alca.tipo === "lado" && el.pontos) {
      // Lado inteiro corre na perpendicular: o retângulo cresce ou diminui sem entortar.
      const n = el.pontos.length, i = gesto.alca.i, a = el.pontos[i], b = el.pontos[(i + 1) % n];
      const L = distancia(a, b) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      let d = (p[0] - a[0]) * nx + (p[1] - a[1]) * ny;
      if (medida) {
        // Medida digitada: distância entre este lado e o lado oposto (largura do cômodo, eixo a eixo).
        const outros = el.pontos.filter((_, k) => k !== i && k !== (i + 1) % n).map((q) => (q[0] - a[0]) * nx + (q[1] - a[1]) * ny);
        const oposto = outros.length ? outros.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0) : 0;
        const lado = Math.sign(d - oposto) || Math.sign(-oposto) || 1;
        d = oposto + lado * medida;
      }
      const pontos = el.pontos.slice();
      pontos[i] = [a[0] + nx * d, a[1] + ny * d];
      pontos[(i + 1) % n] = [b[0] + nx * d, b[1] + ny * d];
      novo = { ...el, pontos };
      if (el.item === "telhado") novo = { ...novo, props: { ...el.props, ajuste: "livre" } };
    } else if (gesto.alca.tipo === "curva" && el.pontos) {
      const ts = trechosDe(el);
      const t = ts[gesto.alca.i];
      const flechas = ts.map((x) => x.flecha);
      flechas[gesto.alca.i] = flechaPeloPonto(t.a, t.b, p);
      novo = { ...el, flechas };
    } else if (gesto.alca.tipo === "mover") {
      const dx = p[0] - gesto.alca.origem[0], dy = p[1] - gesto.alca.origem[1];
      if (el.pontos) novo = { ...el, pontos: el.pontos.map((q) => [q[0] + dx, q[1] + dy] as Ponto) };
      if (el.item === "telhado" && el.pontos) novo = { ...novo, props: { ...el.props, ajuste: "livre" } };
    } else if (gesto.alca.tipo === "encaixe") {
      const host = geo.elementos.find((x) => x.id === el.hospedeiro);
      if (host) {
        const ts = trechosDe(host);
        const m = maisProximo(ts, p);
        const w = Number(propsDe(el).largura ?? 0.8);
        if (m) novo = { ...el, posicao: Math.max(w / 2, Math.min(comprimento(ts) - w / 2, naGrade(m.posicao, passo))) };
      }
    }
    if (gesto.alca.tipo === "ponto" || gesto.alca.tipo === "lado") return comLigadas(el, novo);
    return { ...geo, elementos: geo.elementos.map((x) => (x.id === el.id ? novo : x)) };
  };
  /** Troca o elemento e leva junto as peças ligadas: a parede vizinha que nasce na ponta movida e o piso/laje/forro com o mesmo contorno. */
  const comLigadas = (el: Elemento, novo: Elemento): Geometria => {
    const movidos: [Ponto, Ponto][] = [];
    if (el.pontos && novo.pontos) el.pontos.forEach((q, i) => { const r = novo.pontos![i]; if (r && distancia(q, r) > 1e-9) movidos.push([q, r]); });
    const mover = (x: Elemento): Elemento => {
      if (!movidos.length || !x.pontos || x.item === "telhado" || itemDoCatalogo(x.item)?.desenho === "ponto") return x;
      let mudou = false;
      // Piso, forro e laje desenhados pela face interna (canto a meia espessura da parede) acompanham o canto da parede.
      const folga = (el.item === "parede" || el.item === "muro") && itemDoCatalogo(x.item)?.desenho === "area" ? Number(propsDe(el).espessura ?? 0.15) * 0.75 : 1e-6;
      const pontos = x.pontos.map((q) => {
        const m = movidos.find(([de]) => distancia(de, q) < 1e-6) ?? movidos.find(([de]) => distancia(de, q) < folga);
        if (!m) return q;
        mudou = true;
        return [q[0] + m[1][0] - m[0][0], q[1] + m[1][1] - m[0][1]] as Ponto;
      });
      return mudou ? { ...x, pontos } : x;
    };
    return { ...geo, elementos: geo.elementos.map((x) => (x.id === el.id ? novo : mover(x))) };
  };
  /** Cota editada na planta: o trecho i passa a medir "valor"; o que vem depois do trecho acompanha sem entortar. */
  const mudarTrecho = (el: Elemento, i: number, valor: number) => {
    if (!el.pontos) return;
    const n = el.pontos.length, a = el.pontos[i], b = el.pontos[(i + 1) % n];
    const L = distancia(a, b);
    if (L < 1e-6 || Math.abs(valor - L) < 1e-4) return;
    const dx = (b[0] - a[0]) / L * (valor - L), dy = (b[1] - a[1]) / L * (valor - L);
    const desloca = new Set<number>();
    if (el.fechado) { desloca.add((i + 1) % n); if (n >= 4) desloca.add((i + 2) % n); }
    else for (let k = i + 1; k < n; k++) desloca.add(k);
    const novo: Elemento = { ...el, pontos: el.pontos.map((q, k) => (desloca.has(k) ? [q[0] + dx, q[1] + dy] as Ponto : q)) };
    if (novo.fechado && !contornoValido(trechosDe(novo))) { setAvisoDesenho("Essa medida cruza os lados do contorno."); return; }
    const nova = comLigadas(el, novo);
    const ligadas = nova.elementos.filter((x, k) => x.id !== el.id && x !== geo.elementos[k]).map((x) => x.id);
    setPendente({ geo: nova, descricao: `Cota alterada para ${n2(valor)} m${ligadas.length ? " com as peças ligadas" : ""}`, ids: [el.id, ...ligadas] });
  };
  const previaAlca = useMemo(() => calcularAlca(gesto, cursor, gesto?.tipo === "alca" ? medidaDigitada(entrada) : undefined), [cursor, gesto, geo, passo, entrada]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ cálculo
  const atual = useMemo(() => { const q = quantitativos(projeto); return { ...q, linhas: agrupar(q.lancamentos, precos) }; }, [projeto, precos]);
  const totalConfirmado = totalDe(atual.linhas);
  // Serviço sem composição (ou com unidade diferente) não entra na soma: fica separado, para o total não parecer completo.
  const semComposicao = atual.linhas.filter((l) => l.unitario == null || l.unidadeDiferente);
  const comPreco = atual.linhas.length - semComposicao.length;
  const resolverPendencia = (ids: string[]) => { if (ids[0]) localizarElemento(ids[0]); setDestaque(ids); };
  const previaVarios = useMemo(() => {
    if (gesto?.tipo !== "varios" || !cursor) return null;
    const dx = cursor.p[0] - gesto.origem[0], dy = cursor.p[1] - gesto.origem[1];
    const ids = new Set(gesto.ids);
    return { ...geo, elementos: geo.elementos.map((e) => (ids.has(e.id) && e.pontos ? { ...e, pontos: e.pontos.map((q) => [q[0] + dx, q[1] + dy] as Ponto) } : e)) };
  }, [cursor, gesto, geo]);
  const geoComparada = pendente?.geo ?? previaAlca ?? previaVarios ?? previa?.geo ?? null;
  // Estrutura e cobertura automáticas custam alguns milissegundos: durante o arraste, a conta acompanha sem travar o traço.
  const geoComparadaAdiada = useDeferredValue(geoComparada);
  const comparada = useMemo(() => {
    if (!geoComparadaAdiada) return null;
    const q = quantitativos(atualizarPavimento(projeto, piso.id, geoComparadaAdiada));
    return { ...q, linhas: agrupar(q.lancamentos, precos) };
  }, [geoComparadaAdiada, piso.id, precos, projeto]);
  // Custo de cada elemento, pavimento e cômodo: o orçamento do estudo repartido, sem conta nova.
  const custos = useMemo(
    () => custosDoEstudo(comparada && geoComparadaAdiada ? atualizarPavimento(projeto, piso.id, geoComparadaAdiada) : projeto, (comparada ?? atual).lancamentos, precos),
    [atual, comparada, geoComparadaAdiada, piso.id, precos, projeto]);
  const [cartaoFechado, setCartaoFechado] = useState<string | null>(null);
  const totalPrevisto = comparada ? totalDe(comparada.linhas) : totalConfirmado;
  const custoAcao = r2(totalPrevisto - totalConfirmado);
  const geoTela = geoComparada ?? geo;
  // O que se vê: o desenho do pavimento mais o que o sistema gera (laje, cobertura, estrutura).
  const geoTelaAdiada = useDeferredValue(geoTela);
  const completo = useMemo(() => comAutomaticos(atualizarPavimento(projeto, piso.id, geoTelaAdiada)), [projeto, piso.id, geoTelaAdiada]);
  const geoVista = useMemo(() => {
    // O desenho do pavimento vem sempre do traço atual; só o que é gerado pode chegar um quadro depois.
    // Escada com a altura até o andar de cima e rampa já encostada na casa: vêm prontas da conta automática.
    const ajustados = new Map(completo.elementos.filter((e) => e.item === "escada" || e.item === "rampa").map((e) => [e.id, e]));
    const proprios = geoTela.elementos.map((e) => {
      const a = ajustados.get(e.id);
      if (!a || a.item !== e.item) return e;
      return e.item === "escada" ? { ...e, props: { ...e.props, alturaAuto: a.props.alturaAuto } } : { ...e, pontos: a.pontos, props: { ...e.props, sobeAuto: a.props.sobeAuto, desnivelAuto: a.props.desnivelAuto, baseAuto: a.props.baseAuto, encostada: a.props.encostada } };
    });
    return { ...geoTela, elementos: [...proprios, ...completo.elementos.filter((e) => e.id.startsWith("auto:") && pavimentoDo(e) === piso.id)] };
  }, [completo, geoTela, piso.id]);
  const andares = useMemo<Andar[] | undefined>(() => (pavimentos.length > 1
    ? pavimentos.map((p) => ({ id: p.id, cota: p.cota, geo: p.id === piso.id ? geoVista : { ...geoTela, elementos: completo.elementos.filter((e) => pavimentoDo(e) === p.id) } }))
    : undefined), [completo, geoTela, geoVista, pavimentos, piso.id]);
  const indicePiso = pavimentos.findIndex((p) => p.id === piso.id);
  const pisoAbaixo = indicePiso > 0 ? pavimentos[indicePiso - 1] : null;
  const fantasma = useMemo(() => (pisoAbaixo && mostrarInferior ? projeto.elementos.filter((e) => pavimentoDo(e) === pisoAbaixo.id && (e.item === "parede" || e.item === "escada") && e.pontos?.length) : []), [projeto, pisoAbaixo, mostrarInferior]);
  const config = configDe(projeto);
  const mudarConfig = (mudanca: { estrutura?: Partial<ConfigEstrutura>; cobertura?: Partial<ConfigCobertura>; acabamento?: Partial<ConfigAcabamento> }) => {
    if (somenteLeitura) return;
    registrarProjeto({ ...projeto, config: {
      estrutura: { ...(projeto.config?.estrutura ?? {}), ...(mudanca.estrutura ?? {}) },
      cobertura: { ...(projeto.config?.cobertura ?? {}), ...(mudanca.cobertura ?? {}) },
      acabamento: { ...(projeto.config?.acabamento ?? {}), ...(mudanca.acabamento ?? {}) },
    } });
  };
  const [copiado, setCopiado] = useState<Elemento[] | null>(null);

  const cortesDaPlanta = useMemo(() => cortesAutomaticos(geoVista), [geoVista]);
  // ------------------------------------------------------------------ ações de desenho
  const finalizarTraco = useCallback((g: Extract<Gesto, { tipo: "traco" }>, fechar = false) => {
    if (!itemFerramenta) return;
    let pontos = g.pontos.slice(), flechas = g.flechas.slice(0, Math.max(0, pontos.length - 1));
    const area = itemFerramenta.desenho === "area";
    let fechado = area || fechar;
    if (pontos.length > 2 && distancia(pontos[0], pontos[pontos.length - 1]) < 1e-6) { pontos = pontos.slice(0, -1); fechado = true; }
    if (fechado && flechas.length < pontos.length) flechas = [...flechas, ...Array(pontos.length - flechas.length).fill(0)];
    const minimo = area ? 3 : 2;
    if (pontos.length < minimo || comprimento(trechos(pontos, flechas, fechado)) < 0.05) { setGesto(null); setEntrada(""); return; }
    if (fechado && !contornoValido(trechos(pontos, flechas, true))) {
      setAvisoDesenho("O contorno cruza a si mesmo ou não fecha uma área. Volte um ponto e ajuste o traçado.");
      return;
    }
    setAvisoDesenho("");
    if (itemFerramenta.conjunto) { registrarConjunto(pontos); setGesto(null); setEntrada(""); return; }
    const props = propsDaFerramenta(itemFerramenta);
    // Recapeamento traçado numa faixa: nasce com a largura dessa faixa (a pessoa pode ter escolhido outra antes).
    if (itemFerramenta.id === "recapeamento" && propsFerramenta[itemFerramenta.id]?.largura == null) {
      const f = faixaNoPonto(pontos[0], 0.05);
      if (f) props.largura = Math.round(f.rua.larguraFaixa * 100) / 100;
    }
    const el: Elemento = { id: novoId(), item: itemFerramenta.id, situacao, props, pontos, flechas, fechado: fechado || undefined };
    registrar({ ...geo, elementos: [...geo.elementos, el] });
    setGesto(null); setEntrada("");
  }, [geo, itemFerramenta, registrar, situacao, propsFerramenta, faixaNoPonto]); // eslint-disable-line react-hooks/exhaustive-deps

  const pontoAtual = (alvo: Snap | null = cursor): Ponto | null => {
    if (!alvo) return null;
    if (gesto?.tipo === "traco" && gesto.fase !== "curvatura" && entrada) {
      const ultimo = gesto.pontos[gesto.pontos.length - 1];
      const v = Number(entrada.replace(",", "."));
      const d = distancia(ultimo, alvo.p);
      if (v > 0 && d > 1e-6) return [ultimo[0] + (alvo.p[0] - ultimo[0]) / d * v, ultimo[1] + (alvo.p[1] - ultimo[1]) / d * v];
    }
    return alvo.p;
  };
  /** Ponto do evento com o ímã aplicado (não depende do último movimento já ter sido desenhado). */
  const snapDoEvento = (ev: React.PointerEvent, mundo: Ponto): Snap => {
    if (gesto?.tipo === "traco" && gesto.fase === "curvatura") return { p: mundo, tipo: "livre" };
    const anterior = gesto?.tipo === "traco" ? gesto.pontos[gesto.pontos.length - 1] : undefined;
    return ancorar(mundo, anterior, ev.altKey);
  };

  const aoApertar = (ev: React.PointerEvent<SVGSVGElement>) => {
    setAvisoDesenho("");
    if ((ev.pointerType === "touch") !== toque) setToque(ev.pointerType === "touch");
    if (ev.pointerType === "touch") {
      toques.current.set(ev.pointerId, [ev.clientX, ev.clientY]);
      (ev.target as Element).setPointerCapture?.(ev.pointerId);
      if (toques.current.size === 2) {
        // Dois dedos: pinça para aproximar e arrastar a vista; cancela o gesto de um dedo.
        const [a, b] = [...toques.current.values()];
        const r = svgRef.current!.getBoundingClientRect();
        pinca.current = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top], vista };
        if (gesto?.tipo !== "traco" || gesto.fase === "arrasto") setGesto(null);
        return;
      }
      if (toques.current.size > 2) return;
      // Um dedo no vazio com a seta: arrasta a vista, como em qualquer aplicativo de mapa.
      if (ferramenta.tipo === "selecionar" && !elementoSob(paraMundo(ev.clientX, ev.clientY)) && !alcaSob(paraMundo(ev.clientX, ev.clientY)) && !pontaLivreSob(paraMundo(ev.clientX, ev.clientY))) {
        setSelecionado(null);
        setGesto({ tipo: "pan", tela: [ev.clientX, ev.clientY], vista });
        return;
      }
    }
    if (ev.button === 1 || ferramenta.tipo === "mao" || (ev.button === 0 && ev.shiftKey && ferramenta.tipo === "selecionar")) {
      if (ev.button === 1) ev.preventDefault();
      setGesto({ tipo: "pan", tela: [ev.clientX, ev.clientY], vista });
      (ev.target as Element).setPointerCapture?.(ev.pointerId);
      return;
    }
    if (ev.button !== 0) return;
    if (pendente) return;
    const mundo = paraMundo(ev.clientX, ev.clientY);
    if (ferramenta.tipo === "medir") {
      const q = cursor?.p ?? mundo;
      setMedicao((m) => (!m || m.b ? { a: q, b: null } : { ...m, b: q }));
      return;
    }
    if (editandoLote && vePlanta && !somenteLeitura) {
      const tol = 12 * fd / vista.k, n = contornoLote.length;
      const i = contornoLote.findIndex((q) => distancia(q, mundo) < tol);
      if (i >= 0) { setArrasteLote({ i, pts: contornoLote }); (ev.target as Element).setPointerCapture?.(ev.pointerId); return; }
      for (let k = 0; k < n; k++) {
        const a = contornoLote[k], b = contornoLote[(k + 1) % n], m: Ponto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (distancia(m, mundo) < tol && n < 60) { setArrasteLote({ i: k + 1, pts: [...contornoLote.slice(0, k + 1), m, ...contornoLote.slice(k + 1)] }); (ev.target as Element).setPointerCapture?.(ev.pointerId); return; }
      }
    }
    const tela: [number, number] = [ev.clientX, ev.clientY];

    if (ferramenta.tipo === "selecionar") {
      if (varios.length > 1) {
        const sob = elementoSob(mundo);
        if (sob && varios.includes(sob) && !somenteLeitura) {
          // Arrastar uma das peças escolhidas leva todas juntas.
          setGesto({ tipo: "varios", ids: varios, origem: ancorar(mundo).p, tela });
          (ev.target as Element).setPointerCapture?.(ev.pointerId);
          return;
        }
        setVarios([]);
      }
      const livre = !somenteLeitura && selecionado ? pontaLivreSob(mundo) : undefined;
      const base = livre && geo.elementos.find((x) => x.id === selecionado);
      if (livre && base) {
        // Puxa uma parede nova da ponta, com a mesma espessura, altura e material da parede de origem.
        setPropsFerramenta((s) => ({ ...s, [base.item]: { ...base.props } }));
        setSituacao(base.situacao);
        setModoLinha("reta");
        setFerramenta({ tipo: "item", item: base.item });
        setSelecionado(null);
        setGesto({ tipo: "traco", pontos: [livre.ponta], flechas: [], fase: "arrasto", tela, fechar: false });
        (ev.target as Element).setPointerCapture?.(ev.pointerId);
        return;
      }
      const alvo = alcaSob(mundo, ev.ctrlKey || ev.metaKey) ?? null;
      if (alvo && selecionado) {
        if (somenteLeitura) return;
        setEntrada("");
        setGesto({ tipo: "alca", id: selecionado, alca: alvo });
        return;
      }
      const id = elementoSob(mundo);
      setSelecionado(id);
      setDestaque([]);
      setVarios([]);
      if (!id && ev.pointerType !== "touch") {
        // Arrastar no vazio desenha a caixa de seleção.
        setGesto({ tipo: "caixa", a: mundo, tela });
        (ev.target as Element).setPointerCapture?.(ev.pointerId);
        return;
      }
      if (id) {
        // No celular a gaveta não abre sozinha: o cartão junto da peça já mostra as medidas e a planta fica livre para o dedo.
        setPainel("elemento");
        if (!somenteLeitura) {
          const el = geo.elementos.find((x) => x.id === id)!;
          const d = itemDoCatalogo(el.item)!.desenho;
          if (d === "encaixe") setGesto({ tipo: "alca", id, alca: { tipo: "encaixe" } });
          else if (el.pontos && d !== "face") setGesto({ tipo: "alca", id, alca: { tipo: "mover", origem: ancorar(mundo).p } });
        }
      }
      return;
    }
    if (!itemFerramenta || somenteLeitura) return;
    const snap = snapDoEvento(ev, mundo);
    setCursor(snap);
    const p = pontoAtual(snap)!;
    const d = itemFerramenta.desenho;

    if (d === "linha" || d === "percurso" || (d === "area" && modoArea === "contorno")) {
      const composto = d === "percurso" || modoLinha === "composto" || d === "area";
      if (!gesto || gesto.tipo !== "traco") {
        setGesto({ tipo: "traco", pontos: [p], flechas: [], fase: composto ? "clique" : "arrasto", tela, fechar: false });
        return;
      }
      if (gesto.fase === "curvatura") {
        const n = gesto.pontos.length;
        const flechas = [...gesto.flechas];
        flechas[n - 2] = flechaPeloPonto(gesto.pontos[n - 2], gesto.pontos[n - 1], mundo);
        const g = { ...gesto, flechas, fase: "clique" as const };
        if (!composto) finalizarTraco(g);
        else setGesto(g);
        setArcoProximo(false);
        setEntrada("");
        return;
      }
      // fase "clique": mais um ponto (pela faixa da rua, quando o serviço segue a rua)
      const caminho = seguirFaixa(gesto.pontos[gesto.pontos.length - 1], p);
      const novos = caminho ? caminho.slice(1) : [p];
      const pontos = [...gesto.pontos, ...novos];
      const flechas = [...gesto.flechas, ...novos.map(() => 0)];
      const fechou = pontos.length > 3 && distancia(p, pontos[0]) < 1e-6;
      if (fechou) { finalizarTraco({ ...gesto, pontos, flechas }, true); return; }
      // Serviço pela faixa: o segundo clique encerra (na mesma faixa, o traço já acompanha as curvas da rua).
      if (PELA_RUA.has(itemFerramenta.id) && ruasDesenho.length) { finalizarTraco({ ...gesto, pontos, flechas }); setEntrada(""); return; }
      const querArco = (!composto && modoLinha === "arco") || (composto && arcoProximo);
      if (querArco) { setGesto({ ...gesto, pontos, flechas, fase: "curvatura" }); setEntrada(""); return; }
      if (!composto) { finalizarTraco({ ...gesto, pontos, flechas }); return; }
      setGesto({ ...gesto, pontos, flechas });
      setEntrada("");
      return;
    }
    if (d === "area" && modoArea === "rua") {
      const sob = ruaNoPonto(mundo);
      if (gesto?.tipo === "pista") {
        const s2 = sob && sob.id === gesto.rua ? sob.s : (() => { const r = ruasDesenho.find((x) => x.r.id === gesto.rua); return r ? posicaoNaLinha(r.eixo, mundo).s : gesto.s; })();
        const pontosP = pistaEntre(gesto.rua, gesto.s, s2);
        if (!pontosP) { setAvisoDesenho("Trecho curto demais. Clique mais adiante na mesma rua."); return; }
        const el: Elemento = { id: novoId(), item: itemFerramenta.id, situacao, props: propsDaFerramenta(itemFerramenta), pontos: pontosP, fechado: true };
        registrar({ ...geo, elementos: [...geo.elementos, el] });
        setGesto(null);
        return;
      }
      if (!sob) { setAvisoDesenho("Clique sobre uma rua do mapa. Para outra forma, use Retângulo ou Contorno."); return; }
      setGesto({ tipo: "pista", rua: sob.id, s: sob.s, tela });
      return;
    }
    if (d === "area" && (modoArea === "retangulo" || (modoArea === "comodo" && itemFerramenta.id === "piso"))) {
      if (gesto?.tipo === "retangulo") { confirmarRetangulo(gesto.a, p); return; }
      setGesto({ tipo: "retangulo", a: p, tela });
      return;
    }
    if (d === "area" && modoArea === "preencher" && itemFerramenta.id === "telhado") {
      // Telhado: cobre a edificação inteira (face externa das paredes) mais o beiral.
      // Só paredes de altura cheia: muretas e muros baixos ficam fora da cobertura.
      const paredes = geo.elementos.filter((e) => e.item === "parede" && cortada(e) && e.situacao !== "remover" && e.pontos?.length);
      if (!paredes.length) { setSalvo("Desenhe as paredes antes do telhado."); return; }
      const pts = paredes.flatMap((e) => amostrarPercurso(trechosDe(e)));
      const esp = Math.max(...paredes.map((x) => Number(propsDe(x).espessura ?? 0.15)));
      const props = propsDaFerramenta(itemFerramenta);
      const b = esp / 2 + Number(props.beiral ?? 0.5);
      const x0 = Math.min(...pts.map((q) => q[0])) - b, x1 = Math.max(...pts.map((q) => q[0])) + b;
      const y0 = Math.min(...pts.map((q) => q[1])) - b, y1 = Math.max(...pts.map((q) => q[1])) + b;
      const pontosT: Ponto[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      // Um clique a mais não pode criar outra cobertura no mesmo lugar: atualiza a que já existe.
      const existente = geo.elementos.find((e) => e.item === "telhado" && e.situacao !== "remover" && e.pontos && fracaoSobreposta(e.pontos, pontosT) > 0.5);
      if (existente) {
        registrar({ ...geo, elementos: geo.elementos.map((e) => (e.id === existente.id ? { ...e, pontos: pontosT } : e)) });
        setSalvo("Esta edificação já tem telhado. O contorno foi atualizado, sem criar outro.");
        return;
      }
      const el: Elemento = { id: novoId(), item: "telhado", situacao, props, pontos: pontosT, fechado: true };
      registrar({ ...geo, elementos: [...geo.elementos, el] });
      return;
    }
    if (d === "area" && modoArea === "preencher") {
      const paredes = geo.elementos.filter((e) => (e.item === "parede" || e.item === "muro") && e.situacao !== "remover");
      const r = areaFechada(paredes.map(trechosDe), mundo);
      if (!r) { setSalvo("Clique dentro de um ambiente fechado por paredes."); return; }
      const esp = paredes.map((x) => Number(propsDe(x).espessura ?? 0.15)).sort((a, b) => a - b);
      const el: Elemento = { id: novoId(), item: itemFerramenta.id, situacao, props: propsDaFerramenta(itemFerramenta), pontos: r.pontos, flechas: r.flechas, fechado: true, recuo: (esp[Math.floor(esp.length / 2)] ?? 0.15) / 2 };
      const med = medidasDoContorno(el);
      const largura = med.perimetro > 0 ? (2 * med.area) / med.perimetro : 0;
      if (largura < LARGURA_MINIMA_DE_COMODO) {
        setSalvo(`Este espaço tem ${n2(med.area)} m² e ${Math.round(largura * 100)} cm de largura média: é uma fresta entre paredes. Ajuste as paredes ou desenhe o contorno.`);
        return;
      }
      const igual = geo.elementos.find((e) => e.item === el.item && e.situacao !== "remover" && fracaoDentro(e, el) > 0.9 && fracaoDentro(el, e) > 0.9);
      if (igual) { setSalvo(`${igual.nome ?? "Este ambiente"} já está desenhado aqui.`); return; }
      registrar({ ...geo, elementos: [...geo.elementos, el] });
      return;
    }
    if (d === "encaixe" || d === "ponto") {
      const solto = elementoSolto(p);
      if (solto && (d === "ponto" || solto.hospedeiro)) {
        const el = { ...solto, id: novoId() };
        if (d !== "ponto") delete (el as Partial<Elemento>).pontos;
        registrar({ ...geo, elementos: [...geo.elementos, el] });
      } else setSalvo("Aproxime o cursor de uma parede para encaixar.");
      return;
    }
    if (d === "face") {
      const h = hospedeiroPerto(mundo, itemFerramenta);
      if (!h) { setSalvo("Clique numa face de parede."); return; }
      setGesto({ tipo: "face", hospedeiro: h.el.id, face: h.lado === 1 ? "A" : "B", inicio: h.pos });
    }
  };

  const confirmarRetangulo = (a: Ponto, b: Ponto) => {
    if (!itemFerramenta) return;
    if (Math.abs(b[0] - a[0]) < 0.05 || Math.abs(b[1] - a[1]) < 0.05) { setGesto(null); return; }
    if (itemFerramenta.conjunto) { registrarConjunto([a, [b[0], a[1]], b, [a[0], b[1]]]); setGesto(null); return; }
    if (itemFerramenta.id === "piso" && modoArea === "comodo") {
      // Cômodo pronto: paredes no eixo do retângulo, piso pela face interna, rodapé e pintura por dentro.
      const pontos: Ponto[] = [a, [b[0], a[1]], b, [a[0], b[1]]];
      const area2 = pontos.reduce((s2, q, i) => { const r = pontos[(i + 1) % 4]; return s2 + q[0] * r[1] - r[0] * q[1]; }, 0);
      const paredeItem = itemDoCatalogo("parede")!, pinturaItem = itemDoCatalogo("pintura")!;
      const propsParede = propsDaFerramenta(paredeItem);
      const esp = Number(propsParede.espessura ?? 0.15);
      const n = geo.elementos.filter((e) => e.item === "piso").length + 1;
      const w: Elemento = { id: novoId(), item: "parede", situacao, props: propsParede, pontos, fechado: true };
      const piso: Elemento = { id: novoId(), item: "piso", situacao, nome: `Cômodo ${n}`, props: propsDaFerramenta(itemFerramenta), pontos, fechado: true, recuo: esp / 2 };
      const tinta: Elemento = { id: novoId(), item: "pintura", situacao, props: propsDaFerramenta(pinturaItem), hospedeiro: w.id, face: area2 >= 0 ? "A" : "B" };
      registrar({ ...geo, elementos: [...geo.elementos, w, piso, tinta] });
      setGesto(null);
      return;
    }
    const el: Elemento = { id: novoId(), item: itemFerramenta.id, situacao, props: propsDaFerramenta(itemFerramenta), pontos: [a, [b[0], a[1]], b, [a[0], b[1]]], fechado: true };
    registrar({ ...geo, elementos: [...geo.elementos, el] });
    setGesto(null);
  };

  const aoMover = (ev: React.PointerEvent<SVGSVGElement>) => {
    const r = svgRef.current!.getBoundingClientRect();
    if (ev.pointerType === "touch" && toques.current.has(ev.pointerId)) {
      toques.current.set(ev.pointerId, [ev.clientX, ev.clientY]);
      if (pinca.current && toques.current.size >= 2) {
        const [a, b] = [...toques.current.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const c: [number, number] = [(a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top];
        const v0 = pinca.current.vista;
        const k = Math.max(0.3, Math.min(400, v0.k * (d / (pinca.current.d || 1))));
        const mundo = [(pinca.current.c[0] - v0.x) / v0.k, (pinca.current.c[1] - v0.y) / v0.k];
        setVista({ k, x: c[0] - mundo[0] * k, y: c[1] - mundo[1] * k });
        return;
      }
    }
    setTelaCursor([ev.clientX - r.left, ev.clientY - r.top]);
    if (gesto?.tipo === "pan") {
      setVista({ ...gesto.vista, x: gesto.vista.x + ev.clientX - gesto.tela[0], y: gesto.vista.y + ev.clientY - gesto.tela[1] });
      return;
    }
    const mundo = paraMundo(ev.clientX, ev.clientY);
    if (arrasteLote) {
      const pts = [...arrasteLote.pts];
      pts[arrasteLote.i] = encaixeDoLote(mundo, arrasteLote.i, pts, ev.altKey);
      setArrasteLote({ ...arrasteLote, pts });
      setCursor({ p: pts[arrasteLote.i], tipo: "grade" });
      return;
    }
    if (gesto?.tipo === "alca" && gesto.alca.tipo === "curva") { setCursor({ p: mundo, tipo: "livre" }); return; }
    setCursor(snapDoEvento(ev, mundo));
    if (ev.pointerType !== "touch") {
      const id = ferramenta.tipo === "selecionar" && !gesto ? elementoSob(mundo) : null;
      if (id !== sobre) setSobre(id);
    }
  };

  // Cursor perto da borda da planta enquanto desenha, arrasta ou posiciona: a vista corre sozinha para aquele lado.
  const vistaRef = useRef(vista);
  useEffect(() => { vistaRef.current = vista; }, [vista]);
  const posicionando = ferramenta.tipo === "item" && !somenteLeitura;
  const arrastando = (!!gesto && gesto.tipo !== "pan") || !!arrasteLote;
  useEffect(() => {
    const svg = svgRef.current;
    if (!telaCursor || !svg || (!arrastando && !posicionando)) return;
    const r = svg.getBoundingClientRect();
    const M = 40;
    const lado = (v: number, max: number) => (v < M ? -(M - v) / M : v > max - M ? (v - (max - M)) / M : 0);
    const fx = Math.max(-1, Math.min(1, lado(telaCursor[0], r.width))), fy = Math.max(-1, Math.min(1, lado(telaCursor[1], r.height)));
    if (!fx && !fy) return;
    // Só passando o cursor (sem gesto): espera um instante, para não correr a vista a caminho dos botões.
    const espera = arrastando ? 0 : 350;
    let quadro = 0, antes = 0;
    const passo = (t: number) => {
      const dt = antes ? Math.min(50, t - antes) : 16;
      antes = t;
      const v = vistaRef.current, vel = 0.45 * dt;
      const nova = { ...v, x: v.x - fx * vel, y: v.y - fy * vel };
      vistaRef.current = nova;
      setVista(nova);
      const mundo: Ponto = [(telaCursor[0] - nova.x) / nova.k, (telaCursor[1] - nova.y) / nova.k];
      if (arrasteLote || (gesto?.tipo === "alca" && gesto.alca.tipo === "curva") || (gesto?.tipo === "traco" && gesto.fase === "curvatura")) setCursor({ p: mundo, tipo: "livre" });
      else setCursor(ancorar(mundo, gesto?.tipo === "traco" ? gesto.pontos[gesto.pontos.length - 1] : undefined));
      quadro = requestAnimationFrame(passo);
    };
    const inicio = window.setTimeout(() => { quadro = requestAnimationFrame(passo); }, espera);
    return () => { window.clearTimeout(inicio); cancelAnimationFrame(quadro); };
  }, [telaCursor, arrastando, posicionando]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Botão solto fora da planta: a vista para de correr.
    if (!arrastando) return;
    const soltar = (e: PointerEvent) => { if (!svgRef.current?.contains(e.target as Node)) setTelaCursor(null); };
    // Fora da planta, só perto da beirada a vista continua correndo; longe dela (painel, catálogo) para.
    const mover = (e: PointerEvent) => {
      const svg = svgRef.current;
      if (!svg || svg.contains(e.target as Node)) return;
      const r = svg.getBoundingClientRect();
      const fora = Math.max(r.left - e.clientX, e.clientX - r.right, r.top - e.clientY, e.clientY - r.bottom);
      setTelaCursor(fora > 80 ? null : [Math.max(0, Math.min(r.width, e.clientX - r.left)), Math.max(0, Math.min(r.height, e.clientY - r.top))]);
    };
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointermove", mover);
    return () => { window.removeEventListener("pointerup", soltar); window.removeEventListener("pointermove", mover); };
  }, [arrastando]);

  const aoSoltar = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (ev.pointerType === "touch") {
      toques.current.delete(ev.pointerId);
      if (pinca.current) { if (toques.current.size < 2) pinca.current = null; return; }
    }
    if (arrasteLote) { gravarLote(arrasteLote.pts); setArrasteLote(null); return; }
    if (!gesto) return;
    const mundoSolto = paraMundo(ev.clientX, ev.clientY);
    const snapSolto = snapDoEvento(ev, mundoSolto);
    const moveu = "tela" in gesto && Math.hypot(ev.clientX - gesto.tela[0], ev.clientY - gesto.tela[1]) > 4;
    if (gesto.tipo === "pan") { setGesto(null); return; }
    if (gesto.tipo === "traco" && gesto.fase === "arrasto") {
      if (!moveu) { setGesto({ ...gesto, fase: "clique" }); return; }
      const p = pontoAtual(snapSolto)!;
      const pontos = [...gesto.pontos, p];
      if (modoLinha === "arco") { setGesto({ ...gesto, pontos, flechas: [0], fase: "curvatura" }); return; }
      finalizarTraco({ ...gesto, pontos, flechas: [0] });
      return;
    }
    if (gesto.tipo === "retangulo") {
      if (moveu) confirmarRetangulo(gesto.a, snapSolto.p);
      return;
    }
    if (gesto.tipo === "face") {
      const el = faceAte(gesto, mundoSolto);
      if (el) {
        // A mesma face não recebe duas demãos do mesmo serviço sobrepostas: a nova troca a que já existe ali.
        const host = geo.elementos.find((x) => x.id === el.hospedeiro);
        const Lh = host ? comprimento(trechosDe(host)) : 0;
        const faixa = (x: Elemento): [number, number] => x.intervalo ?? [0, Lh];
        const alturas = (x: Elemento): [number, number] => { const q = propsDe(x); return [Number(q.de ?? 0), Number(q.ate ?? 0) || 99]; };
        const cruza = (a: [number, number], b: [number, number]) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.05;
        const ja = geo.elementos.find((x) => x.item === el.item && x.hospedeiro === el.hospedeiro && (x.face ?? "A") === el.face
          && cruza(faixa(x), faixa(el)) && cruza(alturas(x), alturas(el)));
        if (ja) {
          registrar({ ...geo, elementos: geo.elementos.map((x) => x.id === ja.id ? { ...x, props: { ...x.props, ...el.props } } : x) });
          setSelecionado(ja.id); setDestaque([ja.id]);
          setAvisoDesenho(`${itemFerramenta?.nome ?? "Acabamento"} trocado nesta face (já havia um aplicado).`);
        } else registrar({ ...geo, elementos: [...geo.elementos, { ...el, id: novoId() }] });
      }
      setGesto(null);
      return;
    }
    if (gesto.tipo === "caixa") {
      setGesto(null);
      const b = mundoSolto;
      if (!moveu) { setVarios([]); return; }
      const [x0, x1] = [Math.min(gesto.a[0], b[0]), Math.max(gesto.a[0], b[0])], [y0, y1] = [Math.min(gesto.a[1], b[1]), Math.max(gesto.a[1], b[1])];
      const dentroDaCaixa = (q: Ponto) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1;
      // Entra o que está inteiro dentro da caixa; portas, janelas e acabamentos seguem a parede.
      const ids = geo.elementos.filter((e) => {
        if (e.pontos?.length) return amostrarPercurso(trechosDe(e)).every(dentroDaCaixa) && e.pontos.every(dentroDaCaixa);
        const pos = itemDoCatalogo(e.item)?.desenho === "encaixe" ? posicaoDoEncaixe(geo, e) : null;
        return !!pos && dentroDaCaixa(pos.ponto);
      }).map((e) => e.id);
      setVarios(ids);
      setSelecionado(ids.length === 1 ? ids[0] : null);
      if (ids.length > 1) setPainel("elemento");
      return;
    }
    if (gesto.tipo === "varios") {
      setGesto(null);
      const dx = snapSolto.p[0] - gesto.origem[0], dy = snapSolto.p[1] - gesto.origem[1];
      if (!moveu || Math.hypot(dx, dy) < 1e-6) return;
      const ids = new Set(gesto.ids);
      registrar({ ...geo, elementos: geo.elementos.map((e) => (ids.has(e.id) && e.pontos ? { ...e, pontos: e.pontos.map((q) => [q[0] + dx, q[1] + dy] as Ponto) } : e)) });
      return;
    }
    if (gesto.tipo === "alca") {
      const cursorSolto: Snap = gesto.alca.tipo === "curva" ? { p: mundoSolto, tipo: "livre" } : snapSolto;
      const medida = gesto.alca.tipo === "ponto" || gesto.alca.tipo === "lado" ? medidaDigitada(entrada) : undefined;
      const nova = calcularAlca(gesto, cursorSolto, medida);
      setGesto(null);
      if (!nova) return;
      const movido = nova.elementos.find((el) => el.id === gesto.id);
      if (movido?.fechado && !contornoValido(trechosDe(movido))) {
        setAvisoDesenho("Esse ajuste cruza os lados do contorno. Mova o ponto para manter a área fechada.");
        return;
      }
      const antes = JSON.stringify(geo.elementos.find((x) => x.id === gesto.id));
      const depois = JSON.stringify(nova.elementos.find((x) => x.id === gesto.id));
      if (antes === depois) return;
      // Mover o elemento inteiro é só posição; ajustar alças muda medidas e passa pela conferência.
      if (gesto.alca.tipo === "mover" && itemDoCatalogo(geo.elementos.find((x) => x.id === gesto.id)!.item)!.desenho === "ponto") { registrar(nova); return; }
      const ligadas = nova.elementos.filter((x, i) => x.id !== gesto.id && x !== geo.elementos[i]).map((x) => x.id);
      const descricao = gesto.alca.tipo === "curva" ? "Curvatura alterada" : gesto.alca.tipo === "mover" ? "Elemento movido" : gesto.alca.tipo === "encaixe" ? "Posição do encaixe alterada" : gesto.alca.tipo === "lado" ? `Lado deslocado${ligadas.length ? " com as peças ligadas" : ""}` : `Ponta movida${ligadas.length ? " com as peças ligadas" : ""}`;
      // Depois de soltar ainda dá para digitar a medida exata (como no traço): o ajuste fica guardado.
      const ajuste = gesto.alca.tipo === "ponto" || gesto.alca.tipo === "lado" ? { gesto, cursor: cursorSolto, descricao } : undefined;
      setPendente({ geo: nova, descricao: medida ? `${descricao} · ${n2(medida)} m` : descricao, ids: [gesto.id, ...ligadas], ajuste });
    }
  };

  const aoRolar = (ev: React.WheelEvent<SVGSVGElement>) => {
    const r = svgRef.current!.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    // Trackpad: dois dedos arrastam a vista; pinça (Ctrl) aproxima. Roda do mouse aproxima.
    const trackpad = !ev.ctrlKey && ev.deltaMode === 0 && (Math.abs(ev.deltaX) > 0.5 || (Math.abs(ev.deltaY) < 40 && !Number.isInteger(ev.deltaY)));
    if (trackpad) { setVista({ ...vista, x: vista.x - ev.deltaX, y: vista.y - ev.deltaY }); return; }
    const fator = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015));
    const k = Math.max(0.3, Math.min(400, vista.k * fator));
    setVista({ k, x: mx - ((mx - vista.x) / vista.k) * k, y: my - ((my - vista.y) / vista.k) * k });
  };

  // ------------------------------------------------------------------ seleção
  // Botão direito sobre uma peça: abre o cartão dela (na parede, medidas, material e pintura das faces).
  const aoBotaoDireito = (ev: React.MouseEvent<SVGSVGElement>) => {
    ev.preventDefault();
    if (gesto?.tipo === "traco" || gesto?.tipo === "retangulo" || pendente) return;
    const id = elementoSob(paraMundo(ev.clientX, ev.clientY));
    if (!id) { setSelecionado(null); return; }
    const el = geo.elementos.find((x) => x.id === id);
    const alvo = el && itemDoCatalogo(el.item)?.desenho === "face" && el.hospedeiro ? el.hospedeiro : id;
    setGesto(null); setFerramenta({ tipo: "selecionar" }); setSelecionado(alvo); setDestaque([]); setPainel("elemento");
  };

  const elementoSob = (p: Ponto): string | null => {
    const tol = 8 * fd / vista.k;
    // O telhado cobre tudo: só é escolhido quando não há outra peça sob o cursor.
    const ordem = (e: Elemento) => (e.item === "telhado" ? 4 : ({ ponto: 0, encaixe: 0, face: 1, linha: 2, percurso: 2, area: 3 } as const)[itemDoCatalogo(e.item)!.desenho]);
    const lista = [...geo.elementos].sort((a, b) => ordem(a) - ordem(b));
    for (const e of lista) {
      const d = itemDoCatalogo(e.item)!.desenho;
      if (e.item === "escada" && e.pontos && pontoDentro(p, geometriaDaEscada(e.pontos[0], e.rotacao ?? 0, propsDe(e)).contorno)) return e.id;
      if (d === "ponto" && e.pontos && distancia(p, e.pontos[0]) < Math.max(0.45, tol)) return e.id;
      if (d === "encaixe") {
        const pos = posicaoDoEncaixe(geo, e);
        if (pos && distancia(p, pos.ponto) < Math.max(Number(propsDe(e).largura ?? 0.8) / 2, tol)) return e.id;
      }
      if (d === "face") {
        const host = geo.elementos.find((x) => x.id === e.hospedeiro);
        if (host) {
          const m = maisProximo(trechosDe(host), p);
          const esp = Number(propsDe(host).espessura ?? 0.15);
          if (m && m.distancia < esp / 2 + 0.12 && m.distancia > esp / 2 - 0.05 && (m.lado === 1 ? "A" : "B") === (e.face ?? "A")) return e.id;
        }
      }
      if (d === "linha" || d === "percurso") {
        const m = maisProximo(trechosDe(e), p);
        const esp = d === "percurso" ? Number(propsDe(e).diametro ?? 400) / 1000 : Number(propsDe(e).espessura ?? 0.15);
        if (m && m.distancia < Math.max(esp / 2, tol)) return e.id;
      }
      if (d === "area" && e.pontos && dentro(trechosDe(e), p)) return e.id;
    }
    return null;
  };
  const alcaSob = (p: Ponto, ctrl = false): Extract<Gesto, { tipo: "alca" }>["alca"] | undefined => {
    const el = geo.elementos.find((x) => x.id === selecionado);
    if (!el?.pontos || itemDoCatalogo(el.item)!.desenho === "ponto") return;
    const tol = 9 * fd / vista.k;
    const i = el.pontos.findIndex((q) => distancia(q, p) < tol);
    if (i >= 0) return { tipo: "ponto", i };
    const ts = trechosDe(el);
    const j = ts.findIndex((t) => distancia(alcaDaCurva(t), p) < tol);
    // Alça do meio: arrasta o lado inteiro (retângulo maior). Trecho já curvo, ou Ctrl, ajusta a curvatura.
    if (j >= 0) return ctrl || Math.abs(ts[j].flecha) > 1e-8 ? { tipo: "curva", i: j } : { tipo: "lado", i: j };
  };
  /** Pontas livres da parede selecionada: o "+" além da ponta puxa uma parede nova dali. */
  const pontasLivres = (el: Elemento | undefined): { ponta: Ponto; alca: Ponto }[] => {
    if (!el?.pontos || el.fechado || el.pontos.length < 2 || !["parede", "muro", "cerca", "platibanda", "guia"].includes(el.item)) return [];
    const ts = trechosDe(el);
    const fim = (q: Ponto, viz: Ponto) => { const L = distancia(q, viz) || 1; const o = 22 * (toque ? 1.6 : 1) / vista.k; return { ponta: q, alca: [q[0] + (q[0] - viz[0]) / L * o, q[1] + (q[1] - viz[1]) / L * o] as Ponto }; };
    const a = ts[0], b = ts[ts.length - 1];
    return [fim(a.a, Math.abs(a.flecha) > 1e-8 ? alcaDaCurva(a) : a.b), fim(b.b, Math.abs(b.flecha) > 1e-8 ? alcaDaCurva(b) : b.a)];
  };
  const pontaLivreSob = (p: Ponto) => pontasLivres(geo.elementos.find((x) => x.id === selecionado)).find((x) => distancia(x.alca, p) < 9 * fd / vista.k);

  /** Apagar passa pela conferência: lista as peças que saem (inclusive as encaixadas) e a diferença de custo. */
  const excluir = (id: string) => {
    const el = geo.elementos.find((e) => e.id === id);
    const filhos = geo.elementos.filter((e) => e.hospedeiro === id);
    const nome = (e: Elemento) => e.nome ?? itemDoCatalogo(e.item)?.nome ?? "Elemento";
    const lista = el ? [nome(el), ...filhos.map(nome)] : [];
    const fora = new Set([id, ...filhos.map((f) => f.id)]);
    const ligados = (geo.manuais ?? []).filter((m) => m.elementoId && fora.has(m.elementoId));
    if (ligados.length) lista.push(...ligados.map((m) => m.nome));
    setPendente({
      geo: { ...geo, elementos: geo.elementos.filter((e) => !fora.has(e.id)), manuais: (geo.manuais ?? []).filter((m) => !(m.elementoId && fora.has(m.elementoId))) },
      descricao: lista.length > 1 ? `Sai: ${lista.slice(0, 4).join(", ")}${lista.length > 4 ? ` e mais ${lista.length - 4}` : ""}` : `Sai: ${lista[0] ?? "elemento"}`, ids: [],
    });
    setSelecionado(null);
  };
  const excluirVarios = (ids: string[]) => {
    const fora = new Set(ids.filter((id) => !id.startsWith("auto:")));
    geo.elementos.forEach((e) => { if (e.hospedeiro && fora.has(e.hospedeiro)) fora.add(e.id); });
    setPendente({ geo: { ...geo, elementos: geo.elementos.filter((e) => !fora.has(e.id)) }, descricao: `${fora.size} peças apagadas`, ids: [] });
    setVarios([]);
    setSelecionado(null);
  };
  /** Refaz o último ajuste de alça com a medida digitada (vazio volta à posição solta). */
  const aplicarMedidaNoAjuste = (texto: string) => {
    if (!pendente?.ajuste) return;
    const { gesto: g, cursor: c, descricao } = pendente.ajuste;
    const medida = medidaDigitada(texto);
    const nova = calcularAlca(g, c, medida);
    if (!nova) return;
    const el = nova.elementos.find((x) => x.id === g.id);
    if (el?.fechado && !contornoValido(trechosDe(el))) return;
    setPendente({ ...pendente, geo: nova, descricao: medida ? `${descricao} · ${n2(medida)} m` : descricao });
  };
  const duplicar = (id: string) => {
    const el = geo.elementos.find((e) => e.id === id);
    if (!el) return;
    const copia: Elemento = { ...el, id: novoId(), pontos: el.pontos?.map((q) => [q[0] + 0.5, q[1] + 0.5] as Ponto) };
    if (el.posicao != null) copia.posicao = el.posicao + Number(propsDe(el).largura ?? 0.8) + 0.2;
    registrar({ ...geo, elementos: [...geo.elementos, copia] });
    setSelecionado(copia.id);
  };
  const girar = (id: string, passoGraus = 90) => {
    const el = geo.elementos.find((e) => e.id === id);
    if (!el || itemDoCatalogo(el.item)!.desenho !== "ponto") return;
    registrar({ ...geo, elementos: geo.elementos.map((e) => (e.id === id ? { ...e, rotacao: (((e.rotacao ?? 0) + passoGraus) % 360 + 360) % 360 } : e)) });
  };
  /** F: troca o lado da dobradiça; Shift+F: troca a face para onde abre. */
  const espelhar = (id: string, face: boolean) => {
    const el = geo.elementos.find((e) => e.id === id);
    if (!el || !["porta", "portao", "janela"].includes(el.item)) return;
    const p = propsDe(el);
    const props = face ? { ...el.props, sentido: p.sentido === "B" ? "A" : "B" } : { ...el.props, lado: p.lado === "direita" ? "esquerda" : "direita" };
    registrar({ ...geo, elementos: geo.elementos.map((e) => (e.id === id ? { ...e, props } : e)) });
  };
  const copiar = (id: string) => {
    const el = geo.elementos.find((e) => e.id === id);
    if (!el) return;
    setCopiado([el, ...geo.elementos.filter((e) => e.hospedeiro === id)]);
    setSalvo("Copiado. Ctrl+V cola neste ou em outro pavimento.");
  };
  const colar = () => {
    if (!copiado?.length) return;
    const ids = new Map(copiado.map((e) => [e.id, novoId()]));
    const mesmoPiso = copiado.every((e) => geo.elementos.some((x) => x.id === e.id));
    const d = mesmoPiso ? 0.5 : 0;
    const novos = copiado.map((e) => ({
      ...e, id: ids.get(e.id)!, pavimentoId: piso.id,
      hospedeiro: e.hospedeiro ? ids.get(e.hospedeiro) ?? e.hospedeiro : undefined,
      pontos: e.pontos?.map((q) => [q[0] + d, q[1] + d] as Ponto),
    })).filter((e) => !e.hospedeiro || ids.has(copiado.find((x) => ids.get(x.id) === e.hospedeiro)?.id ?? "") || geo.elementos.some((x) => x.id === e.hospedeiro));
    registrar({ ...geo, elementos: [...geo.elementos, ...novos] });
    setSelecionado(novos[0]?.id ?? null);
  };
  /** Tira campos da lista "a confirmar" (o valor atual passa a valer). */
  const semPendente = (props: Elemento["props"], campos: string[]) => {
    if (!props || props.aConfirmar == null) return props;
    const resto = [...pendentesDe({ props } as Elemento)].filter((c) => !campos.includes(c));
    const outros = { ...props };
    delete outros.aConfirmar;
    return resto.length ? { ...outros, aConfirmar: resto.join(" ") } : outros;
  };
  const confirmarCampos = (ids: string[], campos: string[]) => {
    const alvo = new Set(ids);
    const mudar = (e: Elemento) => (alvo.has(e.id) ? { ...e, props: semPendente(e.props, campos) } : e);
    // Pode atingir outros pavimentos: muda o projeto inteiro de uma vez.
    registrarProjeto({ ...projeto, elementos: projeto.elementos.map(mudar) });
  };
  const alterarElemento = (id: string, mudar: (e: Elemento) => Elemento, descricao: string) => {
    const nova = { ...geo, elementos: geo.elementos.map((e) => (e.id === id ? mudar(e) : e)) };
    setPendente({ geo: nova, descricao, ids: [id] });
  };

  // ------------------------------------------------------------------ depois de posicionar
  // O elemento entra uma vez no pavimento aberto; a ferramenta encerra e as propriedades dele abrem para ajuste.
  const idsAntes = useRef<{ piso: string; ids: Set<string> }>({ piso: piso.id, ids: new Set(geo.elementos.map((e) => e.id)) });
  useEffect(() => {
    const ids = new Set(geo.elementos.map((e) => e.id));
    const antes = idsAntes.current;
    idsAntes.current = { piso: piso.id, ids };
    if (antes.piso !== piso.id || ferramenta.tipo !== "item") return;
    const novos = geo.elementos.filter((e) => !antes.ids.has(e.id));
    if (!novos.length) return;
    const el = novos.find((e) => e.item === ferramenta.item) ?? novos[novos.length - 1];
    const nome = itemDoCatalogo(el.item)?.nome ?? "Elemento";
    setFerramenta({ tipo: "selecionar" }); setGesto(null); setEntrada("");
    setSelecionado(el.id); setDestaque([el.id]); setPainel("elemento"); setEscolhido(null); setCartaoFechado(null);
    setAvisoDesenho(`${nome} colocado em ${piso.nome}. Ajuste as propriedades no painel.`);
    if (window.matchMedia?.("(max-width: 960px)").matches) setGaveta("painel");
  }, [geo.elementos]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ teclado
  /** Sai do posicionamento sem criar nada: o desenho, as quantidades e o total ficam como estavam. */
  /** Traço aberto (linha ou percurso) com ao menos um trecho: Esc e "Concluir" guardam o que já foi desenhado. */
  function tracoAproveitavel(g: Extract<Gesto, { tipo: "traco" }>) {
    return !!itemFerramenta && (itemFerramenta.desenho === "linha" || itemFerramenta.desenho === "percurso") && g.pontos.length >= 2;
  }
  function cancelarColocacao() {
    setGesto(null); setEntrada(""); setAvisoDesenho(""); setMedicao(null);
    setFerramenta({ tipo: "selecionar" });
  }
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => {
      const alvo = ev.target as HTMLElement;
      if (alvo && (alvo.tagName === "INPUT" || alvo.tagName === "SELECT" || alvo.tagName === "TEXTAREA")) return;
      const ctrl = ev.ctrlKey || ev.metaKey;
      if (ev.key === "Escape") {
        if (cotaEditada) setCotaEditada(null);
        else if (pendente) { setPendente(null); setEntrada(""); }
        else if (varios.length) setVarios([]);
        else if (gesto?.tipo === "traco" && gesto.fase !== "curvatura" && tracoAproveitavel(gesto)) { finalizarTraco(gesto); }
        else if (gesto) { setGesto(null); setEntrada(""); }
        else if (ferramenta.tipo === "medir" && medicao) setMedicao(null);
        else if (ferramenta.tipo !== "selecionar") cancelarColocacao();
        else if (escolhido) setEscolhido(null);
        else { setSelecionado(null); setDestaque([]); }
        ev.preventDefault();
        return;
      }
      if (ctrl && ev.key.toLowerCase() === "z") { ev.preventDefault(); if (ev.shiftKey) refazer(); else desfazer(); return; }
      if (ctrl && ev.key.toLowerCase() === "y") { ev.preventDefault(); refazer(); return; }
      // Medida exata da alça: digitada durante o arraste ou logo depois de soltar (Enter confirma).
      const ajustando = (gesto?.tipo === "alca" && (gesto.alca.tipo === "lado" || gesto.alca.tipo === "ponto")) || !!pendente?.ajuste;
      if (ajustando && !somenteLeitura && (/^[0-9]$/.test(ev.key) || ((ev.key === "," || ev.key === ".") && !entrada.includes(",")) || ev.key === "Backspace")) {
        ev.preventDefault();
        const texto = ev.key === "Backspace" ? entrada.slice(0, -1) : entrada + (ev.key === "." ? "," : ev.key);
        setEntrada(texto);
        if (pendente?.ajuste) aplicarMedidaNoAjuste(texto);
        return;
      }
      if (pendente && ev.key === "Enter") { registrar(pendente.geo); setPendente(null); setEntrada(""); ev.preventDefault(); return; }
      if (somenteLeitura) return;
      if (gesto?.tipo === "traco") {
        if (/^[0-9]$/.test(ev.key) || ((ev.key === "," || ev.key === ".") && !entrada.includes(","))) { setEntrada((s) => s + (ev.key === "." ? "," : ev.key)); ev.preventDefault(); return; }
        if (ev.key === "Backspace") {
          ev.preventDefault();
          if (entrada) { setEntrada((s) => s.slice(0, -1)); return; }
          if (gesto.pontos.length > 1) setGesto({ ...gesto, pontos: gesto.pontos.slice(0, -1), flechas: gesto.flechas.slice(0, -1), fase: "clique" });
          else setGesto(null);
          return;
        }
        if (ev.key === "Enter") {
          ev.preventDefault();
          if (gesto.fase === "curvatura" && entrada) {
            const n = gesto.pontos.length;
            const atualF = cursor ? flechaPeloPonto(gesto.pontos[n - 2], gesto.pontos[n - 1], cursor.p) : 1;
            const flechas = [...gesto.flechas];
            flechas[n - 2] = flechaPeloRaio(gesto.pontos[n - 2], gesto.pontos[n - 1], Number(entrada.replace(",", ".")), atualF || 1);
            const g = { ...gesto, flechas, fase: "clique" as const };
            setEntrada("");
            if (modoLinha === "composto" || itemFerramenta?.desenho === "percurso" || itemFerramenta?.desenho === "area") setGesto(g); else finalizarTraco(g);
            return;
          }
          if (entrada) {
            const p = pontoAtual();
            if (p) {
              const pontos = [...gesto.pontos, p], flechas = [...gesto.flechas, 0];
              const composto = modoLinha === "composto" || itemFerramenta?.desenho === "percurso" || itemFerramenta?.desenho === "area";
              setEntrada("");
              if (!composto && modoLinha === "arco") setGesto({ ...gesto, pontos, flechas, fase: "curvatura" });
              else if (!composto) finalizarTraco({ ...gesto, pontos, flechas });
              else setGesto({ ...gesto, pontos, flechas, fase: arcoProximo ? "curvatura" : "clique" });
            }
            return;
          }
          finalizarTraco(gesto);
          return;
        }
        if (ev.key.toLowerCase() === "a") { setArcoProximo((v) => !v); return; }
      }
      if (ev.key === "PageUp" || ev.key === "PageDown") {
        const alvo = pavimentos[indicePiso + (ev.key === "PageUp" ? 1 : -1)];
        if (alvo && !pendente && !gesto) trocarPavimento(alvo.id);
        ev.preventDefault();
        return;
      }
      if (selecionado?.startsWith("auto:")) return;
      if (ctrl && ev.key.toLowerCase() === "c" && selecionado) { ev.preventDefault(); copiar(selecionado); return; }
      if (ctrl && ev.key.toLowerCase() === "v" && copiado) { ev.preventDefault(); colar(); return; }
      if (!ctrl && ev.key.toLowerCase() === "f" && selecionado) { ev.preventDefault(); espelhar(selecionado, ev.shiftKey); return; }
      if ((ev.key === "Delete" || ev.key === "Backspace") && varios.length > 1) { ev.preventDefault(); excluirVarios(varios); return; }
      if ((ev.key === "Delete" || ev.key === "Backspace") && selecionado) { ev.preventDefault(); excluir(selecionado); return; }
      if (ctrl && ev.key.toLowerCase() === "d" && selecionado) { ev.preventDefault(); duplicar(selecionado); return; }
      if (!ctrl && (ev.key === "+" || ev.key === "=")) { zoom(1.25); return; }
      if (!ctrl && (ev.key === "-" || ev.key === "_")) { zoom(0.8); return; }
      if (!ctrl && ev.key === "0") { ajustarVista(); return; }
      if (ev.key.toLowerCase() === "r") {
        // R gira 90°; Shift+R gira 15° (ajuste fino).
        const passoGiro = ev.shiftKey ? 15 : 90;
        if (ferramenta.tipo === "item" && itemFerramenta?.desenho === "ponto") setGiro((g) => (g + passoGiro) % 360);
        else if (selecionado) girar(selecionado, passoGiro);
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  // ------------------------------------------------------------------ geração
  const abrirGeracao = async () => {
    setGerando({ carregando: true, obraId: "" });
    if (!(await descarregar())) {
      setGerando((atual) => atual && ({ ...atual, carregando: false, erro: "A planta ainda não foi salva. Confira a mensagem no editor antes de gerar o orçamento." }));
      return;
    }
    const r = await acaoPlanoDeGeracao(estudo.id);
    setGerando({ carregando: false, plano: r.plano, erro: r.erro, obraId: "" });
  };
  const gerar = async () => {
    if (!gerando) return;
    setGerando({ ...gerando, carregando: true });
    if (!(await descarregar())) {
      setGerando((atual) => atual && ({ ...atual, carregando: false, erro: "A planta ainda não foi salva. Confira a mensagem no editor antes de gerar o orçamento." }));
      return;
    }
    const r = await acaoGerarOrcamento(estudo.id, gerando.obraId || null, revisaoRef.current);
    setGerando({ ...gerando, carregando: false, erro: r.erro, resultado: r.resultado });
  };

  // ------------------------------------------------------------------ painel do elemento
  const elementoPainel = selecionado ? geoVista.elementos.find((e) => e.id === selecionado) : previa?.el;
  const automatico = !!elementoPainel && elementoPainel.id.startsWith("auto:");
  const itemEscolhido = !itemFerramenta && escolhido ? itemDoCatalogo(escolhido) : undefined;
  const itemPainel = elementoPainel ? itemDoCatalogo(elementoPainel.item) : itemFerramenta ?? itemEscolhido;
  const pendentesConfirmar = elementoPainel ? [...pendentesDe(elementoPainel)] : [];
  // Elementos do mesmo arquivo e do mesmo tipo que ainda têm algum desses campos a confirmar.
  const prefixoPainel = elementoPainel ? origemDoElemento(elementoPainel.id)?.prefixo : undefined;
  const semelhantesPendentes = elementoPainel && prefixoPainel && pendentesConfirmar.length
    ? projeto.elementos.filter((e) => e.item === elementoPainel.item && origemDoElemento(e.id)?.prefixo === prefixoPainel && pendentesConfirmar.some((c) => pendentesDe(e).has(c))).map((e) => e.id)
    : [];
  const lancamentosDoPainel = elementoPainel ? (comparada ?? atual).lancamentos.filter((l) => l.elementoId === elementoPainel.id) : [];
  const valorDoPainel = r2(lancamentosDoPainel.reduce((s, l) => s + r2(l.quantidade) * ((l.codigo && precos[l.codigo]?.unitario) || 0), 0));
  const principal = previa ? medidaPrincipal(previa.geo, previa.el) : null;

  /** Orientação da faixa de posicionamento, conforme o jeito de desenhar o componente. */
  const textoDaColocacao = (() => {
    const d = itemFerramenta?.desenho;
    if (gesto?.tipo === "retangulo") return "Clique no canto oposto";
    if (gesto?.tipo === "pista") return "Clique onde a pista termina, na mesma rua";
    if (d === "area" && modoArea === "rua") return "Clique na rua onde a pista começa";
    if (gesto?.tipo === "traco" && itemFerramenta && PELA_RUA.has(itemFerramenta.id) && ruasDesenho.length) return "Clique no fim do trecho, na mesma faixa";
    if (gesto?.tipo === "traco") return d === "linha" && modoLinha === "reta" ? "Clique no fim ou digite o comprimento" : "Clique o próximo ponto · Enter conclui";
    if (d === "area") return modoArea === "preencher" ? (itemFerramenta?.id === "telhado" ? "Clique na planta para cobrir a edificação" : "Clique dentro de um ambiente fechado") : modoArea === "contorno" ? "Clique os cantos e feche no primeiro ponto" : "Clique no primeiro canto";
    if (itemFerramenta && PELA_RUA.has(itemFerramenta.id) && ruasDesenho.length) return "Clique na faixa onde o serviço começa";
    if (d === "linha" || d === "percurso") return "Clique no início";
    if (d === "encaixe") return "Clique numa parede para encaixar";
    if (d === "face") return "Clique na face da parede";
    return "Clique para posicionar";
  })();

  const textoDica = (() => {
    if (avisoDesenho) return avisoDesenho;
    if (somenteLeitura) return "Seu perfil só consulta o estudo.";
    if (pendente?.ajuste) return "Digite a medida exata (ex.: 4,50) e Enter, ou confirme como está. Esc cancela.";
    if (pendente) return "Confira a diferença no painel e confirme (Enter) ou cancele (Esc).";
    if (varios.length > 1) return "Arraste uma das peças para mover todas. Delete apaga as escolhidas. Esc limpa.";
    if (ferramenta.tipo === "mao") return "Arraste para mover a vista. A roda do mouse aproxima.";
    if (ferramenta.tipo === "selecionar") return selecionado ? "Bolinha estica a ponta, barrinha desloca o lado (digite a medida ao arrastar), + puxa uma parede nova. Clique numa cota para trocar a medida." : "Clique num elemento para ver medidas. Arraste no vazio para escolher várias peças. Shift + arrastar move a vista.";
    const d = itemFerramenta?.desenho;
    if (gesto?.tipo === "traco" && gesto.fase === "curvatura") return "Mova o cursor para curvar e clique para confirmar. Digite o raio e Enter.";
    if (d === "linha" || d === "percurso") return modoLinha === "composto" || d === "percurso"
      ? (itemFerramenta && PELA_RUA.has(itemFerramenta.id) && ruasDesenho.length
        ? "Clique no início e no fim do trecho: o serviço segue a faixa da rua, com as curvas."
        : "Clique ponto a ponto. A alterna o próximo trecho em arco, Backspace volta um trecho, Enter ou Esc conclui, clique no primeiro ponto fecha.")
      : "Arraste do início ao fim, ou clique e clique. Digite o comprimento e Enter.";
    if (d === "area" && modoArea === "rua") return "Clique no início e no fim do trecho: a pista segue o eixo da rua, na largura da via. Esc cancela.";
    if (d === "area" && itemFerramenta?.id === "telhado" && modoArea === "preencher") return "Clique na planta: o telhado cobre a edificação com o beiral.";
    if (d === "area") return modoArea === "preencher" ? "Clique dentro de um ambiente fechado por paredes." : modoArea === "contorno" ? "Clique os cantos e feche no primeiro ponto ou com Enter." : "Arraste de um canto ao outro.";
    if (d === "encaixe") return "Passe sobre uma parede e clique para encaixar.";
    if (d === "face") return "Clique numa face de parede. Arraste ao longo dela para aplicar só num trecho.";
    if (d === "ponto") return "Clique para posicionar. R gira 90°.";
    return "";
  })();

  // ------------------------------------------------------------------ desenho
  const k = vista.k;
  const destacados = new Set([...destaque, ...varios]);
  /** No mouse a dica fica ao lado do cursor; no dedo, acima dele, para a mão não cobrir a medida. */
  const posicaoDaDica = (t: [number, number]): React.CSSProperties => (toque ? { left: Math.max(8, t[0] - 70), top: Math.max(8, t[1] - 118) } : { left: t[0] + 18, top: t[1] + 18 });
  const cotasDaSelecao = (() => {
    if (!selecionado || gesto || pendente || somenteLeitura || selecionado.startsWith("auto:")) return [];
    const el = geo.elementos.find((x) => x.id === selecionado);
    const d = el ? itemDoCatalogo(el.item)?.desenho : undefined;
    if (!el?.pontos || el.pontos.length < 2 || (d !== "linha" && d !== "area" && d !== "percurso")) return [];
    return trechosDe(el).map((t, i) => ({ ...t, i })).filter((t) => Math.abs(t.flecha) < 1e-8 && distancia(t.a, t.b) >= 0.1);
  })();
  // Andar de cima: trechos de parede sem parede embaixo (aviso e marca vermelha na planta).
  const semApoio = useMemo(() => (indicePiso > 0 ? trechosSemApoio(atualizarPavimento(projeto, piso.id, geoTelaAdiada)).filter((t) => t.pavimentoId === piso.id) : []), [indicePiso, projeto, piso.id, geoTelaAdiada]);
  const pontasSoltas: Ponto[] = (() => {
    const paredes = (previaAlca ?? geo).elementos.filter((e) => (e.item === "parede" || e.item === "muro") && e.pontos && e.pontos.length >= 2);
    const soltas: Ponto[] = [];
    for (const w of paredes) {
      if (w.fechado) continue;
      for (const q of [w.pontos![0], w.pontos![w.pontos!.length - 1]]) {
        const ligada = paredes.some((o) => o !== w && (o.pontos!.some((r) => distancia(r, q) < 0.01) || (maisProximo(trechosDe(o), q)?.distancia ?? 1) < 0.01));
        if (!ligada) soltas.push(q);
      }
    }
    return soltas;
  })();
  const linhasOrcamento = (comparada ?? atual).linhas;
  const elementoDoCartao = selecionado && selecionado !== cartaoFechado ? completo.elementos.find((e) => e.id === selecionado) : undefined;
  const cartaoDeCusto = elementoDoCartao ? (
    <CartaoDoElemento cartao={custos.cartoes.get(elementoDoCartao.id) ?? null} nome={elementoDoCartao.nome ?? itemDoCatalogo(elementoDoCartao.item)?.nome ?? "Elemento"}
      rotuloRef={(c) => rotuloRef(c, fontePrincipal)} aoFechar={() => setCartaoFechado(elementoDoCartao.id)} />
  ) : null;
  const etapas = [...new Set(linhasOrcamento.map((l) => l.etapa))];
  // Catálogo do tipo de obra: categorias em cartões; ao abrir uma, os itens dela no mesmo trilho.
  const categorias = gruposDoTipo(frente.tipo).map((c) => ({ ...c, ferramentas: c.itens.flatMap((id) => CATALOGO.filter((i) => i.id === id)) }));
  const categoria = categoriaAtiva ? categorias.find((c) => c.nome === categoriaAtiva) ?? null : null;
  // Catálogo de baixo: sempre há um grupo aberto (o escolhido, ou o do componente em uso, ou o primeiro).
  const categoriaVista = categoria ?? categorias.find((c) => c.itens.includes(itemFerramenta?.id ?? escolhido ?? "")) ?? categorias[0] ?? null;
  const itemCatalogoAtual = itemFerramenta ?? (escolhido ? itemDoCatalogo(escolhido) : undefined);
  /** Propriedade de escolha mais usada do componente, para trocar sem abrir o painel (espessura, material...). */
  const opcaoRapida = itemCatalogoAtual?.props.find((q) => q.tipo === "opcao" && /espessura/i.test(q.chave)) ?? itemCatalogoAtual?.props.find((q) => q.tipo === "opcao");
  const termo = normalizarBusca(busca);
  // Busca só no catálogo da frente ativa; se o item é de outro tipo de obra, diz onde ele está.
  const resultadoBusca = termo ? buscarNoTipo(frente.tipo, busca) : [];
  const buscaEmOutros = termo && !resultadoBusca.length
    ? TIPOS_OBRA.filter((t) => liberado(t) && t.id !== frente.tipo && buscarNoTipo(t.id, busca).length)
      .sort((x, y) => Number(frentes.some((f) => f.tipo === y.id)) - Number(frentes.some((f) => f.tipo === x.id))).slice(0, 3)
    : [];
  const adicionarFrente = (tipo: string) => {
    const t = tipoObra(tipo);
    if (!t || frentes.some((f) => f.tipo === tipo)) { const f = frentes.find((x) => x.tipo === tipo); if (f) setFrenteId(f.id); return; }
    const id = novoId();
    registrarProjeto({ ...projeto, frentes: [...(projeto.frentes ?? []), { id, tipo, nome: t.nome }] });
    setFrenteId(id); setCategoriaAtiva(null); setBusca(""); setMenuFrente(null);
  };
  const removerFrente = (id: string) => {
    if (projeto.elementos.some((e) => e.frenteId === id)) return;
    registrarProjeto({ ...projeto, frentes: (projeto.frentes ?? []).filter((f) => f.id !== id) });
    setFrenteId(FRENTE_PRINCIPAL);
  };
  const classificar = (tipo: string) => {
    const t = tipoObra(tipo);
    if (!t) return;
    registrarProjeto({ ...projeto, classificacao: { categoria: t.categoria, tipo: t.id } });
    setCategoriaAtiva(null);
  };
  const foraDoCatalogo = projeto.elementos.filter((e) => !e.frenteId && !itensDoTipo(classificacao.tipo).has(e.item) && !itemDoCatalogo(e.item)?.automatico).length;
  /** Catálogo: escolher mostra o componente no painel; posicionar é um passo explícito. */
  const escolherNoCatalogo = (i: ItemCatalogo) => {
    if (ferramenta.tipo === "item") cancelarColocacao();
    setEscolhido(i.id); setSelecionado(null); setDestaque([]); setPainel("elemento");
  };
  const escolherItem = (i: ItemCatalogo) => {
    setFerramenta({ tipo: "item", item: i.id }); setSituacao(situacaoPadrao(i.id));
    if (i.conjunto) setModoArea("retangulo");
    else if (PELA_PISTA.has(i.id)) setModoArea(ruasDesenho.length ? "rua" : "retangulo");
    else if (modoArea === "rua") setModoArea("retangulo");
    if (i.id === "telhado" && geo.elementos.some((e) => e.item === "parede" && cortada(e))) setModoArea("preencher");
    setGesto(null); setSelecionado(null); setPainel("elemento"); setEntrada(""); setGaveta(null); setEscolhido(i.id);
    if (modoVista === "3d" || modoVista === "cortes") setModoVista("planta");
  };
  const reforma = usaConvencaoDeReforma(estudo.tipo, geo);
  // Drenagem e urbanização são obras no chão: sem andares nem cortes de edificação (a não ser que o estudo já tenha andares).
  const comAndares = tipoAtual.andares || pavimentos.length > 1;
  const precisaGerar = estudo.orcamentoId && estudo.geradoNaRevisao != null && revisao !== estudo.geradoNaRevisao;

  const ui = (
    <div className={`mc mc-v2 ${catalogoRecolhido ? "catalogo-recolhido" : ""} ${ferramenta.tipo === "item" ? "posicionando" : ""} ${gaveta ? `gaveta-${gaveta}` : ""} ${!elementoPainel && !itemFerramenta && !pendente && painel === "elemento" ? "painel-compacto" : ""} ${painel === "catalogo" ? "painel-catalogo" : ""}`}>
      <header className="mc-topo">
        {contexto
          ? <Link href={contexto.href} className="mc-voltar mc-voltar-rotulo" aria-label={contexto.rotulo}><ArrowLeft /><span>{contexto.rotulo}</span></Link>
          : <Link href="/estudos" className="mc-voltar" aria-label="Voltar aos estudos"><ArrowLeft /></Link>}
        <strong className="mc-marca">CiviObras</strong>
        <span className="mc-topo-divisor" aria-hidden="true" />
        <div className="mc-titulo">
          <b>{estudo.nome}</b>
          <span>{contexto ? contexto.detalhe : `${tipoAtual.nome} · BDI ${n2(Number(bdi))}%${estudo.obra ? ` · ${estudo.obra.codigo}` : " · sem obra"}`}</span>
        </div>
        <div className="mc-topo-acoes">
          <span className={`mc-salvo ${salvo !== "salvo" && salvo !== "salvando" && salvo !== "pendente" ? "erro" : ""}`} role="status">
            {salvo === "salvo" ? "Salvo" : salvo === "salvando" || salvo === "pendente" ? "Salvando…" : salvo}
          </span>
          {!["salvo", "salvando", "pendente"].includes(salvo) && <button type="button" onClick={() => void descarregar()}>Tentar salvar</button>}
          <button type="button" className="mc-icone" onClick={desfazer} disabled={!historico.antes.length} title="Desfazer (Ctrl+Z)"><Undo2 /></button>
          <button type="button" className="mc-icone" onClick={refazer} disabled={!historico.depois.length} title="Refazer (Ctrl+Y)"><Redo2 /></button>
          <button type="button" className="mc-icone so-largo" onClick={async () => { if (await descarregar()) requestAnimationFrame(() => window.print()); }} title="Imprimir a planta (prancha com carimbo)"><Printer /></button>
          <button type="button" className="mc-icone so-largo" onClick={alternarTelaCheia} title={telaCheia ? "Sair da tela cheia" : "Tela cheia"}>{telaCheia ? <Minimize2 /> : <Maximize2 />}</button>
          <button type="button" className="botao botao-neutro mc-botao" onClick={() => setImportar({})} title="Anexar a planta em PDF ou o desenho do AutoCAD em DXF e conferir o que foi lido" aria-label="Anexar planta"><FileUp aria-hidden="true" /><span className="so-largo">Anexar planta</span></button>
          {podeEditar && <button type="button" className="botao botao-primario mc-botao mc-conferir" onClick={abrirGeracao}><span className="so-largo">Levar para a planilha</span><span className="so-estreito">Orçamento</span></button>}
        </div>
      </header>

      {!classificacao.confirmada && !somenteLeitura && (
        <div className="mc-classificacao" role="status">
          <span>Estudo criado antes da classificação por tipo de obra. Pelo que está desenhado, o tipo sugerido é <b>{tipoAtual.nome}</b>.
            {foraDoCatalogo > 0 && <> {foraDoCatalogo} {foraDoCatalogo === 1 ? "elemento fica" : "elementos ficam"} fora desse catálogo e {foraDoCatalogo === 1 ? "continua" : "continuam"} no estudo e no orçamento.</>}</span>
          <button type="button" className="botao botao-primario botao-pequeno" onClick={() => classificar(tipoAtual.id)}><Check /> Confirmar</button>
          <label className="mc-classificacao-troca"><span>Outro tipo</span>
            <select value="" onChange={(e) => e.target.value && classificar(e.target.value)} aria-label="Escolher outro tipo de obra">
              <option value="">Escolher…</option>
              {CATEGORIAS_OBRA.map((c) => <optgroup key={c.id} label={c.nome}>{TIPOS_OBRA.filter((t) => t.categoria === c.id && liberado(t)).map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</optgroup>)}
            </select>
          </label>
        </div>
      )}

      <div className="mc-pavimentos" aria-label="Pavimentos do projeto">
          <div className="mc-vistas" role="group" aria-label="Ferramentas do desenho">
            <button type="button" aria-pressed={vePlanta && catalogoRecolhido && !mostrarVistas} onClick={() => {
              setModoVista("planta"); setMostrarVistas(false); setCatalogoRecolhido(true); setGaveta(null);
            }}>Desenhar</button>
            {!somenteLeitura && <button type="button" aria-expanded={!catalogoRecolhido || gaveta === "catalogo"} onClick={() => {
              setModoVista("planta"); setMostrarVistas(false); setCatalogoRecolhido(false);
              if (window.matchMedia("(max-width: 960px)").matches) setGaveta("catalogo");
            }}>Colocar</button>}
            <button type="button" aria-expanded={mostrarVistas} onClick={() => {
              setMostrarVistas(v => !v); setCatalogoRecolhido(true); setGaveta(null);
            }}>Ver</button>
          </div>
          {mostrarVistas && <div className="mc-vistas" role="tablist" aria-label="Vista">
            <button type="button" role="tab" aria-selected={modoVista === "planta"} className={modoVista === "planta" ? "ativo" : ""} onClick={() => setModoVista("planta")}><SquareDashed /> Planta</button>
            <button type="button" role="tab" aria-selected={modoVista === "dividida"} className={`so-largo ${modoVista === "dividida" ? "ativo" : ""}`} onClick={() => setModoVista("dividida")} title="Editar na planta e ver o 3D ao mesmo tempo"><Columns2 /> Planta + 3D</button>
            <button type="button" role="tab" aria-selected={modoVista === "3d"} className={modoVista === "3d" ? "ativo" : ""} onClick={() => { setModoVista("3d"); setGesto(null); setFerramenta({ tipo: "selecionar" }); }}><Box /> 3D</button>
            {comAndares && <button type="button" role="tab" aria-selected={modoVista === "cortes"} className={modoVista === "cortes" ? "ativo" : ""} onClick={() => { setModoVista("cortes"); setGesto(null); setFerramenta({ tipo: "selecionar" }); }} title="Cortes AA e BB e as quatro fachadas"><Building2 /> Cortes e fachadas</button>}
          </div>}
            <div className="mc-frentes" role="tablist" aria-label="Frentes de trabalho">
              {frentes.map((f) => (
                <span key={f.id} className={`mc-frente ${f.id === frente.id ? "ativo" : ""}`}>
                  <button type="button" role="tab" aria-selected={f.id === frente.id} onClick={() => { setFrenteId(f.id); setCategoriaAtiva(null); setBusca(""); }}
                    title={f.id === FRENTE_PRINCIPAL ? "Tipo de obra do estudo" : "Frente de trabalho"}>{f.nome}</button>
                  {f.id !== FRENTE_PRINCIPAL && !somenteLeitura && !projeto.elementos.some((e) => e.frenteId === f.id) &&
                    <button type="button" className="mc-frente-tirar" onClick={() => removerFrente(f.id)} aria-label={`Tirar a frente ${f.nome}`}><X /></button>}
                </span>
              ))}
              {!somenteLeitura && <span className="mc-frente-nova">
                <button type="button" className="mc-frente-mais" aria-expanded={!!menuFrente} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenuFrente((v) => v ? null : { x: Math.min(r.left, window.innerWidth - 276), y: r.bottom + 6 }); }} title="Adicionar outra frente de trabalho ao estudo"><Plus /> Frente</button>
                {menuFrente && <div className="mc-menu-frente" role="menu" style={{ left: menuFrente.x, top: menuFrente.y }}>
                  {CATEGORIAS_OBRA.map((c) => {
                    const tipos = TIPOS_OBRA.filter((t) => t.categoria === c.id && liberado(t) && !frentes.some((f) => f.tipo === t.id));
                    return tipos.length ? <div key={c.id}><small>{c.nome}</small>{tipos.map((t) => <button key={t.id} type="button" role="menuitem" onClick={() => adicionarFrente(t.id)}>{t.nome}</button>)}</div> : null;
                  })}
                </div>}
              </span>}
            </div>
        {comAndares && <div className="mc-andares">
          <label className="mc-andar-sel">
            <span className="so-leitor">Pavimento</span>
            <select value={piso.id} disabled={!!pendente || !!gesto} onChange={(e) => trocarPavimento(e.target.value)} aria-label="Pavimento" title="Page Up e Page Down trocam de pavimento">
              {[...pavimentos].reverse().map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
            <ChevronDown aria-hidden="true" />
          </label>
          {!somenteLeitura && <span className="mc-novo-andar">
            <button type="button" className="mc-andar-mais" disabled={!!pendente || !!gesto || pavimentos.length >= 50} aria-expanded={!!menuAndar} title="Criar andar acima" aria-label="Criar andar acima" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenuAndar((v) => v ? null : { x: Math.min(r.left, window.innerWidth - 316), y: r.bottom + 6 }); }}><Plus /></button>
            {menuAndar && <div className="mc-menu-andar" role="menu" style={{ left: menuAndar.x, top: menuAndar.y }}>
              <button type="button" role="menuitem" disabled={!projeto.elementos.some((e) => e.item === "parede" && pavimentoDo(e) === pavimentos[pavimentos.length - 1].id)} onClick={() => { setMenuAndar(null); criarPavimento("paredes"); }}>
                <b>Com as mesmas paredes</b><small>Repete as paredes do andar de baixo. Depois é só apagar ou mover o que muda. A laje entre os dois sai sozinha.</small></button>
              <button type="button" role="menuitem" onClick={() => { setMenuAndar(null); criarPavimento(false); }}>
                <b>Vazio</b><small>As paredes de baixo aparecem em cinza para você desenhar por cima, encaixando nelas.</small></button>
              <button type="button" role="menuitem" disabled={!projeto.elementos.some((e) => pavimentoDo(e) === pavimentos[pavimentos.length - 1].id)} onClick={() => { setMenuAndar(null); criarPavimento(true); }}>
                <b>Cópia completa</b><small>Paredes, portas, janelas, pisos e acabamentos iguais aos do andar de baixo.</small></button>
              <button type="button" role="menuitem" disabled={!projeto.elementos.length} onClick={() => {
                setMenuAndar(null);
                const origem = [...pavimentos].reverse().find((p) => projeto.elementos.some((e) => pavimentoDo(e) === p.id))?.id ?? pavimentos[pavimentos.length - 1].id;
                setCopiaAndar({ origem, grupos: gruposDoPavimento(origem).map((g) => g.grupo).filter((g) => !SO_NO_CHAO.has(g)) });
              }}>
                <b>Escolher o que copiar…</b><small>Escolha o andar de origem e quais grupos repetir. A cópia é independente: mudar um andar não muda o outro.</small></button>
            </div>}
          </span>}
        </div>}
      </div>

      <div className="mc-corpo">
        <section className={`mc-palco ${modoVista === "dividida" ? "dividida" : ""}`}>
          {vePlanta && (
            <nav className="mc-trilho-ferramentas" aria-label="Ferramentas da planta">
              <button type="button" className={ferramenta.tipo === "selecionar" ? "ativo" : ""} onClick={() => { cancelarColocacao(); }} title="Selecionar (Esc)" aria-label="Selecionar"><MousePointer2 /></button>
              <button type="button" className={ferramenta.tipo === "mao" ? "ativo" : ""} onClick={() => { setGesto(null); setMedicao(null); setFerramenta({ tipo: "mao" }); }} title="Mover a vista" aria-label="Mover a vista"><Hand /></button>
              <button type="button" className={ferramenta.tipo === "medir" ? "ativo" : ""} onClick={() => { setGesto(null); setMedicao(null); setFerramenta({ tipo: "medir" }); }} title="Medir distância" aria-label="Medir distância"><Ruler /></button>
              <button type="button" onClick={ajustarVista} title="Enquadrar a obra (0)" aria-label="Enquadrar a obra"><ZoomIn /></button>
            </nav>
          )}
          {vePlanta && itemFerramenta && !somenteLeitura && (
            <div className="mc-faixa-colocacao" role="status">
              <SquareDashed aria-hidden="true" />
              <span><b>{textoDaColocacao}</b> · {gesto?.tipo === "traco" && tracoAproveitavel(gesto) ? "Esc conclui" : "Esc para cancelar"}</span>
              {gesto?.tipo === "traco" && gesto.fase !== "curvatura" && tracoAproveitavel(gesto) && (
                <button type="button" className="mc-faixa-cancelar mc-faixa-concluir" onClick={() => finalizarTraco(gesto)}><Check aria-hidden="true" /> Concluir</button>
              )}
              <button type="button" className="mc-faixa-cancelar" onClick={cancelarColocacao}><X aria-hidden="true" /> Cancelar</button>
            </div>
          )}
          {vePlanta && ferramenta.tipo === "medir" && (
            <div className="mc-faixa-colocacao medir" role="status">
              <Ruler aria-hidden="true" />
              <span><b>{medicao?.b ? `Distância: ${n2(distancia(medicao.a, medicao.b))} m` : medicao ? "Clique no ponto final" : "Clique no ponto inicial"}</b> · Esc para sair</span>
              <button type="button" className="mc-faixa-cancelar" onClick={cancelarColocacao}><X aria-hidden="true" /> Fechar</button>
            </div>
          )}
          {vePlanta && itemFerramenta && (itemFerramenta.desenho === "linha" || itemFerramenta.desenho === "area" || itemFerramenta.desenho === "percurso") && (
            <div className="mc-modos" role="toolbar" aria-label="Forma de desenhar">
              {itemFerramenta.desenho === "linha" && (["reta", "arco", "composto"] as ModoLinha[]).map((m) => (
                <button key={m} type="button" className={modoLinha === m ? "ativo" : ""} onClick={() => { setModoLinha(m); setGesto(null); }}>{ROTULO_MODO_LINHA[m]}</button>
              ))}
              {itemFerramenta.desenho === "area" && ((itemFerramenta.conjunto ? ["retangulo"] : PELA_PISTA.has(itemFerramenta.id) ? [...(ruasDesenho.length ? ["rua" as const] : []), "retangulo", "contorno"] : ["retangulo", "contorno", "preencher", ...(itemFerramenta.id === "piso" ? ["comodo" as const] : [])]) as ModoArea[]).map((m) => (
                <button key={m} type="button" className={modoArea === m ? "ativo" : ""} onClick={() => { setModoArea(m); setGesto(null); }}>{m === "preencher" && itemFerramenta.id === "telhado" ? "Cobrir a edificação" : ROTULO_MODO_AREA[m]}</button>
              ))}
              {(itemFerramenta.desenho === "percurso" || modoLinha === "composto" || (itemFerramenta.desenho === "area" && modoArea === "contorno")) && !(PELA_RUA.has(itemFerramenta.id) && ruasDesenho.length) && (
                <button type="button" className={arcoProximo ? "ativo" : ""} onClick={() => setArcoProximo((v) => !v)}>Próximo trecho em arco (A)</button>
              )}
            </div>
          )}

          {modoVista === "cortes" ? (
            <PainelCortes geo={geoVista} />
          ) : modoVista === "3d" ? (
            <Vista3D geo={geoVista} andares={andares} cotaAtual={piso.cota} soleira={config.estrutura.soleira} vistaAndares={vistaAndares} aoMudarVistaAndares={setVistaAndares} selecionado={selecionado} destacados={destaque} reforma={reforma} sobreposto={cartaoDeCusto}
              aoSelecionar={(id) => { setSelecionado(id); setCartaoFechado(null); setDestaque([]); if (id) setPainel("elemento"); }} />
          ) : (
          <div className={`mc-linha-palco ${modoVista === "dividida" ? "dividida" : ""}`}>
          <svg ref={svgRef} className={`mc-svg ${colorida ? "mc-colorida " : ""}${sobre && sobre !== selecionado ? "sobre " : ""}${ferramenta.tipo === "mao" || gesto?.tipo === "pan" ? "mao" : ferramenta.tipo === "item" ? "lapis" : ""}`}
            onPointerDown={aoApertar} onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); /* sem a rolagem automática do navegador */ }} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={(e) => {
              toques.current.delete(e.pointerId);
              pinca.current = null;
              setGesto(null);
              setCursor(null);
              setTelaCursor(null);
              setEntrada("");
            }} onPointerLeave={(e) => {
              if (e.pointerType === "touch") return;
              if (arrastando) {
                // Saiu pela borda no meio do desenho: o cursor fica preso na beirada e a vista continua correndo.
                const r = svgRef.current!.getBoundingClientRect();
                setTelaCursor([Math.max(0, Math.min(r.width, e.clientX - r.left)), Math.max(0, Math.min(r.height, e.clientY - r.top))]);
                return;
              }
              setCursor(null); setTelaCursor(null); setSobre(null);
            }}
            onWheel={aoRolar} onDoubleClick={() => { if (gesto?.tipo === "traco") finalizarTraco(gesto); }} onContextMenu={aoBotaoDireito}
            role="application" aria-label="Terreno: área de desenho">
            <defs>
              <pattern id="mc-grade" width={1} height={1} patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" stroke="var(--mc-grade)" strokeWidth={1 / k} /></pattern>
              <pattern id="mc-grade5" width={5} height={5} patternUnits="userSpaceOnUse"><path d="M 5 0 L 0 0 0 5" fill="none" stroke="var(--mc-grade-forte)" strokeWidth={1 / k} /></pattern>
              <DefsPlanta u={1 / k} prefixo="pt" />
            </defs>
            <g transform={`translate(${vista.x} ${vista.y}) scale(${k})`}>
              <rect x={0} y={0} width={geo.terreno.largura} height={geo.terreno.profundidade} className="mc-terreno" style={colorida ? { fill: "#e9ebed" } : undefined} />
              {grade && !colorida && k > 6 && <rect x={0} y={0} width={geo.terreno.largura} height={geo.terreno.profundidade} fill="url(#mc-grade)" />}
              {grade && k > 2.5 && <rect x={0} y={0} width={geo.terreno.largura} height={geo.terreno.profundidade} fill="url(#mc-grade5)" />}
              {/* Divisa do lote: traço e dois pontos */}
              {projeto.referencia && !editandoLote ? null : geo.terreno.contorno || arrasteLote
                ? <path d={`M ${contornoLote.map((q) => q.join(" ")).join(" L ")} Z`} className="mc-terreno-borda" strokeWidth={1.2 / k} strokeDasharray={`${14 / k} ${3 / k} ${2 / k} ${3 / k} ${2 / k} ${3 / k}`} />
                : <rect x={0} y={0} width={geo.terreno.largura} height={geo.terreno.profundidade} className="mc-terreno-borda" strokeWidth={1.2 / k} strokeDasharray={`${14 / k} ${3 / k} ${2 / k} ${3 / k} ${2 / k} ${3 / k}`} />}
              {editandoLote && vePlanta && (
                <g className="mc-lote-edicao">
                  {contornoLote.map((a, i) => {
                    const b = contornoLote[(i + 1) % contornoLote.length], m: Ponto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
                    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
                    const ant = contornoLote[(i - 1 + contornoLote.length) % contornoLote.length];
                    const v1 = [ant[0] - a[0], ant[1] - a[1]], v2 = [b[0] - a[0], b[1] - a[1]];
                    const interno = Math.round(Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / ((Math.hypot(v1[0], v1[1]) * Math.hypot(v2[0], v2[1])) || 1)))) * 180 / Math.PI);
                    return (
                      <g key={i}>
                        <text x={m[0]} y={m[1]} transform={`rotate(${ang} ${m[0]} ${m[1]}) translate(0 ${-6 / k})`} textAnchor="middle" className="mc-lote-medida" style={{ fontSize: 11 / k }}>{n2(distancia(a, b))} m</text>
                        <rect x={m[0] - 4 / k} y={m[1] - 4 / k} width={8 / k} height={8 / k} className="mc-lote-meio" strokeWidth={1 / k}><title>Arraste para criar um canto</title></rect>
                        <circle cx={a[0]} cy={a[1]} r={6 * fd / k} className="mc-lote-canto" strokeWidth={1.5 / k} />
                        <text x={a[0] + 8 / k} y={a[1] - 8 / k} className="mc-lote-angulo" style={{ fontSize: 10 / k }}>{interno}°</text>
                      </g>
                    );
                  })}
                </g>
              )}
              {/* Embaixo e à direita: em cima e à esquerda ficam as cotas da edificação. */}
              {/* Rua importada do mapa: o retângulo é só a área de trabalho, não um lote; sem "Divisa". */}
              {!geo.terreno.contorno && !arrasteLote && !editandoLote && !projeto.referencia && <>
                <text x={geo.terreno.largura / 2} y={geo.terreno.profundidade + 15 / k} className="mc-divisa-texto" style={{ fontSize: 10 / k }} textAnchor="middle">Divisa {n2(geo.terreno.largura)} m</text>
                <text x={geo.terreno.largura + 7 / k} y={geo.terreno.profundidade / 2} className="mc-divisa-texto" style={{ fontSize: 10 / k }} textAnchor="middle" transform={`rotate(90 ${geo.terreno.largura + 7 / k} ${geo.terreno.profundidade / 2})`}>Divisa {n2(geo.terreno.profundidade)} m</text>
              </>}
              {geo.terreno.contorno && !editandoLote && !projeto.referencia && (() => {
                // Lote com contorno: a medida de cada divisa do lado de fora.
                const cx = contornoLote.reduce((t, q) => t + q[0], 0) / contornoLote.length, cy = contornoLote.reduce((t, q) => t + q[1], 0) / contornoLote.length;
                return contornoLote.map((a, i) => {
                  const b = contornoLote[(i + 1) % contornoLote.length], L = distancia(a, b);
                  if (L * k < 40) return null;
                  let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
                  const m: Ponto = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
                  if ((m[0] - cx) * nx + (m[1] - cy) * ny < 0) { nx = -nx; ny = -ny; }
                  const p: Ponto = [m[0] + nx * 11 / k, m[1] + ny * 11 / k];
                  let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
                  return <text key={i} x={p[0]} y={p[1]} dominantBaseline="middle" textAnchor="middle" transform={`rotate(${ang} ${p[0]} ${p[1]})`} className="mc-divisa-texto" style={{ fontSize: 10 / k }}>Divisa {n2(L)} m</text>;
                });
              })()}
              {projeto.referencia && verReferencia && piso.id === TERREO.id && (() => {
                // Rua existente no padrão real: meio-fio claro, pista asfaltada; a rua sob o cursor do recapeamento fica destacada.
                const sob = ferramenta.tipo === "item" && PELA_RUA.has(ferramenta.item) && cursor ? faixaNoPonto(cursor.p, 0.5) : null;
                const ruaPista = ferramenta.tipo === "item" && PELA_PISTA.has(ferramenta.item) && modoArea === "rua" && cursor
                  ? (gesto?.tipo === "pista" ? ruasDesenho.find((x) => x.r.id === gesto.rua) : faixaNoPonto(cursor.p, 0.5)?.rua) : null;
                const caminhoL = (l: Ponto[], fechar = false) => `M ${l.map((q) => q.join(" ")).join(" L ")}${fechar ? " Z" : ""}`;
                return (
                  <g className="mc-referencia" pointerEvents="none" aria-label="Área de referência importada do mapa">
                    <path d={caminhoL(projeto.referencia!.contorno, true)} fill="none" stroke="#f08c2e" strokeWidth={1.2 / k} strokeDasharray={`${8 / k} ${4 / k}`} />
                    {ruasDesenho.map(({ r, pista }) => (
                      <path key={`c${r.id}`} d={caminhoL(pista, true)} fill="none" stroke={r.selecionada ? "#c9cdd1" : "#dde0e3"} strokeWidth={0.3} strokeLinejoin="miter" />
                    ))}
                    {ruasDesenho.map(({ r, pista }) => (
                      <path key={r.id} d={caminhoL(pista, true)} fill={r.selecionada ? "#4f5459" : "#a3a8ad"} fillOpacity={r.selecionada ? (colorida ? 0.92 : 0.78) : 0.35} stroke="none" />
                    ))}
                    {ruaPista && <path d={caminhoL(ruaPista.pista, true)} fill="none" stroke="#f08c2e" strokeWidth={2 / k} />}
                    {sob && <>
                      <path d={caminhoL(sob.rua.pista, true)} fill="none" stroke="#f08c2e" strokeWidth={2 / k} />
                      <path d={caminhoL(sob.linha)} fill="none" stroke="#f08c2e" strokeOpacity={0.35} strokeWidth={sob.rua.larguraFaixa} strokeLinejoin="round" />
                    </>}
                  </g>
                );
              })()}

              {fantasma.length > 0 && (
                <g className="mc-fantasma" pointerEvents="none" aria-label={`Paredes do ${pisoAbaixo?.nome}`}>
                  {fantasma.map((e) => e.item === "escada"
                    ? <path key={e.id} d={`M ${geometriaDaEscada(e.pontos![0], e.rotacao ?? 0, propsDe(e)).contorno.map((q) => q.join(" ")).join(" L ")} Z`} fill="none" stroke="#9aa3aa" strokeWidth={1 / k} strokeDasharray={`${4 / k} ${3 / k}`} />
                    : <path key={e.id} d={`M ${amostrarPercurso(trechosDe(e)).map((q) => q.join(" ")).join(" L ")}${e.fechado ? " Z" : ""}`} fill="none" stroke="#b9c0c6" strokeOpacity={0.55} strokeWidth={Number(propsDe(e).espessura ?? 0.15)} strokeLinejoin="miter" />)}
                </g>
              )}
              <PlantaTecnica geo={geoVista} u={1 / k} camadas={camadas} reforma={reforma} humanizada={colorida} sobre={sobre} selecionado={selecionado} destacados={destacados}
                previas={new Set(["previa", ...(pendente?.ids ?? []), ...(gesto?.tipo === "alca" ? [gesto.id] : [])])} />
              {previa && itemFerramenta && (previa.el.pontos?.length ?? 0) > 1 && (() => {
                // Prévia temporária: contorno tracejado e a medida que já dá para calcular. Nada entra no projeto até confirmar.
                const pts = previa.el.pontos!;
                const fechadoPrevia = itemFerramenta.desenho === "area" || !!previa.el.fechado;
                const d = `M ${pts.map((q) => q.join(" ")).join(" L ")}${fechadoPrevia ? " Z" : ""}`;
                const cx = pts.reduce((t, q) => t + q[0], 0) / pts.length, cy = pts.reduce((t, q) => t + q[1], 0) / pts.length;
                const m = principal && principal.valor > 0 ? fmtQ(principal.valor, principal.unidade) : null;
                return (
                  <g className="mc-contorno-previa" pointerEvents="none" aria-hidden="true">
                    <path d={d} strokeWidth={2 / k} strokeDasharray={`${7 / k} ${5 / k}`} style={fechadoPrevia ? undefined : { fill: "none" }} />
                    {m && <text x={cx} y={cy} fontSize={13 / k} strokeWidth={3 / k} textAnchor="middle" dominantBaseline="middle">{m}</text>}
                  </g>
                );
              })()}
              {ferramenta.tipo === "medir" && medicao && (() => {
                const fim = medicao.b ?? cursor?.p ?? medicao.a;
                const mx = (medicao.a[0] + fim[0]) / 2, my = (medicao.a[1] + fim[1]) / 2;
                return (
                  <g className="mc-medicao" pointerEvents="none" aria-hidden="true">
                    <line x1={medicao.a[0]} y1={medicao.a[1]} x2={fim[0]} y2={fim[1]} strokeWidth={2 / k} strokeDasharray={`${6 / k} ${4 / k}`} />
                    <circle cx={medicao.a[0]} cy={medicao.a[1]} r={4 / k} /><circle cx={fim[0]} cy={fim[1]} r={4 / k} />
                    <text x={mx} y={my - 8 / k} fontSize={13 / k} strokeWidth={3 / k} textAnchor="middle">{n2(distancia(medicao.a, fim))} m</text>
                  </g>
                );
              })()}
              {projeto.referencia && verReferencia && piso.id === TERREO.id && (
                <g className="mc-sinalizacao" pointerEvents="none" aria-hidden="true">
                  {ruasDesenho.filter(({ r }) => r.selecionada).map(({ r, eixo, n, larguraFaixa }) => {
                    const L = r.largura, linha = (d: number) => `M ${deslocarLinha(eixo, d).map((q) => q.join(" ")).join(" L ")}`;
                    // A pintura para no cruzamento: o que cai dentro da pista de outra rua fica de fora.
                    const outras = ruasDesenho.filter((o) => o.r.id !== r.id && o.r.nome !== r.nome);
                    const mascara = `mc-pint-${r.id}`;
                    return (
                      <g key={`s${r.id}`} fill="none" strokeLinejoin="miter" mask={outras.length ? `url(#${mascara})` : undefined}>
                        {outras.length > 0 && <mask id={mascara} maskUnits="userSpaceOnUse" x={-1e5} y={-1e5} width={2e5} height={2e5}>
                          <rect x={-1e5} y={-1e5} width={2e5} height={2e5} fill="#fff" />
                          {outras.map((o) => <path key={o.r.id} d={`M ${o.pista.map((q) => q.join(" ")).join(" L ")} Z`} fill="#000" />)}
                        </mask>}
                        {L > 4 && <><path d={linha(L / 2 - 0.3)} stroke="#f4f4f2" strokeWidth={0.1} /><path d={linha(-(L / 2 - 0.3))} stroke="#f4f4f2" strokeWidth={0.1} /></>}
                        {Array.from({ length: n - 1 }, (_, j) => j + 1).map((i) => {
                          const centro = r.sentidoUnico === false && n % 2 === 0 && i === n / 2;
                          return <path key={i} d={linha(L / 2 - larguraFaixa * i)} stroke={centro ? "#f2c230" : "#f4f4f2"} strokeWidth={centro ? 0.12 : 0.1} strokeDasharray={centro ? "3 3" : "2 4"} />;
                        })}
                      </g>
                    );
                  })}
                  {ruasDesenho.filter(({ r }, _, l) => r.selecionada && comprimentoLinha(r.eixo) > 20
                    && !l.some((o) => o.r !== r && o.r.selecionada && o.r.nome === r.nome && comprimentoLinha(o.r.eixo) > comprimentoLinha(r.eixo))).map(({ r, eixo }) => {
                    const m = Math.floor((eixo.length - 1) / 2), a = eixo[m], b = eixo[m + 1];
                    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
                    const c: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
                    return <text key={`t${r.id}`} x={c[0]} y={c[1]} className="mc-rua-nome" style={{ fontSize: 11 / k }} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${ang} ${c[0]} ${c[1]})`}>{r.nome} · {n2(r.largura)} m</text>;
                  })}
                </g>
              )}
              {!colorida && camadas.cotas && cortesDaPlanta.map((c) => <MarcaDeCorte key={c.letra} c={c} u={1 / k} />)}

              {semApoio.length > 0 && (
                <g className="mc-sem-apoio" pointerEvents="none" aria-label="Paredes sem apoio embaixo">
                  {semApoio.map((t) => {
                    // Um rótulo por parede, no maior trecho solto.
                    const maior = t.partes.reduce((m, q) => (distancia(q[0], q[1]) > distancia(m[0], m[1]) ? q : m), t.partes[0]);
                    const vertical = Math.abs(maior[1][0] - maior[0][0]) < Math.abs(maior[1][1] - maior[0][1]);
                    const cx = (maior[0][0] + maior[1][0]) / 2, cy = (maior[0][1] + maior[1][1]) / 2;
                    return (
                      <g key={t.elementoId}>
                        {t.partes.map(([a, b], i) => <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={5 / k} strokeDasharray={`${6 / k} ${4 / k}`} />)}
                        <text x={cx} y={cy - 9 / k} fontSize={11 / k} strokeWidth={3 / k} textAnchor="middle" transform={vertical ? `rotate(-90 ${cx} ${cy})` : undefined}>Sem parede embaixo</text>
                      </g>
                    );
                  })}
                </g>
              )}
              {gesto?.tipo === "caixa" && cursor && (
                <rect className="mc-caixa" x={Math.min(gesto.a[0], cursor.p[0])} y={Math.min(gesto.a[1], cursor.p[1])} width={Math.abs(cursor.p[0] - gesto.a[0])} height={Math.abs(cursor.p[1] - gesto.a[1])} strokeWidth={1.2 / k} strokeDasharray={`${4 / k} ${3 / k}`} />
              )}
              {/* Cotas da peça escolhida: clicar no número troca a medida. */}
              {cotasDaSelecao.map((c) => <CotaLinear key={c.i} a={c.a} b={c.b} u={1 / k} deslocamento={-22} cor="var(--laranja-escuro)" texto="" />)}

              {/* Pontas soltas: parede que não chegou em outra. Some quando a ponta encosta (canto ou T). */}
              {!somenteLeitura && (ferramenta.tipo === "selecionar" || ["parede", "muro"].includes(itemFerramenta?.id ?? "")) && pontasSoltas.map((q, i) => (
                <g key={`solta${i}`} className="mc-ponta-solta" pointerEvents="none">
                  <circle cx={q[0]} cy={q[1]} r={6 / k} strokeWidth={1.8 / k} strokeDasharray={`${2.5 / k} ${2 / k}`} />
                </g>
              ))}

              {selecionado && !gesto && (() => {
                const el = geoTela.elementos.find((x) => x.id === selecionado) ?? geoVista.elementos.find((x) => x.id === selecionado && x.item === "escada");
                if (!el?.pontos || itemDoCatalogo(el.item)!.desenho === "ponto") return null;
                return (
                  <g className="mc-alcas">
                    {trechosDe(el).map((t, i) => {
                      const c = alcaDaCurva(t);
                      if (Math.abs(t.flecha) > 1e-8) return <rect key={`c${i}`} x={c[0] - 4.5 / k} y={c[1] - 4.5 / k} width={9 / k} height={9 / k} transform={`rotate(45 ${c[0]} ${c[1]})`} className="mc-alca-curva" strokeWidth={1.5 / k} />;
                      // Alça de lado: barrinha na direção do trecho; arrastar desloca o lado inteiro.
                      const ang = Math.atan2(t.b[1] - t.a[1], t.b[0] - t.a[0]) * 180 / Math.PI;
                      return <rect key={`c${i}`} x={c[0] - 9 * fd / k} y={c[1] - 3.5 * fd / k} width={18 * fd / k} height={7 * fd / k} rx={3.5 * fd / k} transform={`rotate(${ang} ${c[0]} ${c[1]})`} className="mc-alca-lado" strokeWidth={1.5 / k}><title>Arraste para deslocar este lado. Ctrl + arrastar curva o trecho.</title></rect>;
                    })}
                    {el.pontos.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={5 * fd / k} className="mc-alca" strokeWidth={1.5 / k} />)}
                    {!somenteLeitura && !pendente && pontasLivres(el).map((x, i) => (
                      <g key={`n${i}`} className="mc-alca-nova">
                        <line x1={x.ponta[0]} y1={x.ponta[1]} x2={x.alca[0]} y2={x.alca[1]} strokeWidth={1.2 / k} strokeDasharray={`${3 / k} ${2 / k}`} />
                        <circle cx={x.alca[0]} cy={x.alca[1]} r={7 * (toque ? 1.6 : 1) / k} strokeWidth={1.5 / k}><title>Arraste para puxar uma parede nova desta ponta</title></circle>
                        <path d={`M ${x.alca[0] - 3.5 / k} ${x.alca[1]} H ${x.alca[0] + 3.5 / k} M ${x.alca[0]} ${x.alca[1] - 3.5 / k} V ${x.alca[1] + 3.5 / k}`} strokeWidth={1.6 / k} />
                      </g>
                    ))}
                  </g>
                );
              })()}

              {/* Cotas do traço em andamento */}
              {previa && (itemDoCatalogo(previa.el.item)!.desenho === "linha" || itemDoCatalogo(previa.el.item)!.desenho === "percurso" || itemDoCatalogo(previa.el.item)!.desenho === "area") &&
                trechosDe(previa.el).map((t, i) => <Cota key={i} t={t} k={k} />)}
              {previaAlca && gesto?.tipo === "alca" && (() => { const el = previaAlca.elementos.find((x) => x.id === gesto.id); return el ? trechosDe(el).map((t, i) => <Cota key={i} t={t} k={k} />) : null; })()}

              {cursor && (ferramenta.tipo === "item" || (gesto?.tipo === "alca" && gesto.alca.tipo !== "curva")) && (
                <g className={`mc-ima mc-ima-${cursor.tipo}`}>
                  {cursor.guia && <g className="mc-guia-ortogonal" pointerEvents="none">
                    {cursor.guia.tipo !== "pontas" && <line x1={cursor.guia.origem[0]} y1={cursor.guia.origem[1]} x2={cursor.p[0]} y2={cursor.p[1]} strokeWidth={2 / k} strokeDasharray={`${5 / k} ${3 / k}`} />}
                    {cursor.guia.fechar && <line x1={cursor.p[0]} y1={cursor.p[1]} x2={cursor.guia.fechar[0]} y2={cursor.guia.fechar[1]} strokeWidth={2 / k} strokeDasharray={`${5 / k} ${3 / k}`} />}
                    {/* Linha até a ponta de referência: mostra com qual parede esta ficou alinhada. */}
                    {(cursor.guia.refs ?? []).map((r, i) => (
                      <g key={i} className="mc-guia-ref">
                        <line x1={r[0]} y1={r[1]} x2={cursor.p[0]} y2={cursor.p[1]} strokeWidth={1.6 / k} strokeDasharray={`${2 / k} ${3 / k}`} />
                        <circle cx={r[0]} cy={r[1]} r={5 / k} strokeWidth={2 / k} />
                      </g>
                    ))}
                    <text x={cursor.p[0] + 12 / k} y={cursor.p[1] - 12 / k} fontSize={13 / k} strokeWidth={3 / k}>
                      {cursor.guia.tipo === "pontas" ? ((cursor.guia.refs?.length ?? 0) > 1 ? "Alinhada nos dois sentidos · fecha o canto" : "Alinhada com a outra parede")
                        : cursor.guia.tipo === "eixo" ? (cursor.guia.refs?.length ? "No eixo · alinhada com a outra parede" : "Alinhado no eixo")
                        : cursor.guia.tipo === "perpendicular" ? "90° · perpendicular" : cursor.guia.tipo === "quadrado" ? "Quadrado · lados iguais" : "90° · canto do retângulo"}
                    </text>
                  </g>}
                  {gesto?.tipo === "traco" && gesto.pontos.length >= 3 && Math.hypot(cursor.p[0] - gesto.pontos[0][0], cursor.p[1] - gesto.pontos[0][1]) < 0.02 && <g className="mc-guia-ortogonal" pointerEvents="none">
                    <circle cx={cursor.p[0]} cy={cursor.p[1]} r={9 / k} fill="none" strokeWidth={2 / k} />
                    <text x={cursor.p[0] + 12 / k} y={cursor.p[1] + 22 / k} fontSize={13 / k} strokeWidth={3 / k}>Contorno fechado · clique para concluir</text>
                  </g>}
                  {cursor.nota && !cursor.guia && <g className="mc-guia-ortogonal" pointerEvents="none"><text x={cursor.p[0] + 12 / k} y={cursor.p[1] - 12 / k} fontSize={13 / k} strokeWidth={3 / k}>{cursor.nota}</text></g>}
                  {cursor.tipo === "ponta" && <circle cx={cursor.p[0]} cy={cursor.p[1]} r={6 / k} strokeWidth={2 / k} />}
                  {cursor.tipo === "meio" && <path d={`M ${cursor.p[0]} ${cursor.p[1] - 7 / k} L ${cursor.p[0] + 6 / k} ${cursor.p[1] + 4 / k} L ${cursor.p[0] - 6 / k} ${cursor.p[1] + 4 / k} Z`} strokeWidth={2 / k} />}
                  {cursor.tipo === "parede" && <path d={`M ${cursor.p[0] - 5 / k} ${cursor.p[1] - 5 / k} L ${cursor.p[0] + 5 / k} ${cursor.p[1] + 5 / k} M ${cursor.p[0] + 5 / k} ${cursor.p[1] - 5 / k} L ${cursor.p[0] - 5 / k} ${cursor.p[1] + 5 / k}`} strokeWidth={2 / k} />}
                  {(cursor.tipo === "grade" || cursor.tipo === "angulo") && <rect x={cursor.p[0] - 4 / k} y={cursor.p[1] - 4 / k} width={8 / k} height={8 / k} strokeWidth={1.5 / k} />}
                  <line x1={cursor.p[0] - 10 / k} y1={cursor.p[1]} x2={cursor.p[0] + 10 / k} y2={cursor.p[1]} strokeWidth={1 / k} />
                  <line x1={cursor.p[0]} y1={cursor.p[1] - 10 / k} x2={cursor.p[0]} y2={cursor.p[1] + 10 / k} strokeWidth={1 / k} />
                </g>
              )}
            </g>
          </svg>
          {modoVista === "dividida" && (
            <div className="mc-3d-lado">
              <Vista3D geo={geoVista} andares={andares} cotaAtual={piso.cota} soleira={config.estrutura.soleira} vistaAndares={vistaAndares} aoMudarVistaAndares={setVistaAndares} selecionado={selecionado} destacados={destaque} reforma={reforma} compacto
                aoSelecionar={(id) => { setSelecionado(id); setCartaoFechado(null); setDestaque([]); if (id) setPainel("elemento"); }} />
            </div>
          )}
          </div>
          )}

          {vePlanta && (
            <>
              {selecionado && !gesto && !pendente && !somenteLeitura && (() => {
                // Cartão junto do elemento: medida, altura, material e lado, sem procurar no painel.
                const el = geoVista.elementos.find((x) => x.id === selecionado) ?? geo.elementos.find((x) => x.id === selecionado);
                if (!el) return null;
                const it = itemDoCatalogo(el.item);
                if (!it) return null;
                const automatico = el.id.startsWith("auto:");
                if (automatico && el.item !== "telhado" && el.item !== "escada") return null;
                const host = el.hospedeiro ? geo.elementos.find((x) => x.id === el.hospedeiro) : undefined;
                let ancora: Ponto | null = null;
                let normal: Ponto = [0, -1];
                const reta = it.desenho === "linha" && el.pontos?.length === 2 && !(el.flechas ?? []).some((f) => Math.abs(f) > 1e-6);
                if (it.desenho === "linha" && el.pontos?.length) {
                  const [a0, b0] = [el.pontos[0], el.pontos[1] ?? el.pontos[0]];
                  ancora = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2];
                  const L0 = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) || 1;
                  normal = [-(b0[1] - a0[1]) / L0, (b0[0] - a0[0]) / L0];
                } else if ((it.desenho === "encaixe" || it.desenho === "face") && host) {
                  const r = pontoNaPosicao(trechosDe(host), it.desenho === "encaixe" ? el.posicao ?? 0 : comprimento(trechosDe(host)) / 2);
                  if (r) { ancora = r.ponto; normal = [-r.tangente[1], r.tangente[0]]; }
                } else if (el.item === "escada" && el.pontos?.length) {
                  ancora = el.pontos[0];
                } else if (el.item === "telhado" && el.pontos && el.pontos.length >= 3) {
                  ancora = [Math.max(...el.pontos.map((q) => q[0])), Math.min(...el.pontos.map((q) => q[1]))];
                }
                if (!ancora) return null;
                const nomeLado = (n: Ponto) => Math.abs(n[1]) >= Math.abs(n[0]) ? (n[1] > 0 ? "de baixo" : "de cima") : (n[0] > 0 ? "da direita" : "da esquerda");
                const ladoA = nomeLado(normal), ladoB = nomeLado([-normal[0], -normal[1]]);
                const sx = vista.x + ancora[0] * k, sy = vista.y + ancora[1] * k;
                // Fica dentro da planta: na metade de baixo o cartão abre para cima; perto da direita, para a esquerda.
                const posicaoDoCartao = (x: number, y: number): React.CSSProperties => {
                  const { largura: W, altura: H } = tamanhoDaPlanta;
                  const left = x + 14 + 236 > W ? Math.max(8, x - 14 - 236) : Math.max(8, x + 14);
                  return y > H / 2 ? { left, bottom: Math.max(8, H - y + 14), maxHeight: Math.max(160, y - 22), overflowY: "auto" } : { left, top: Math.max(8, y + 14), maxHeight: Math.max(160, H - y - 22), overflowY: "auto" };
                };
                const pr = propsDe(el);
                const mudar = (chave: string, v: string | number, rotulo: string) => alterarElemento(el.id, (x) => ({ ...x, props: semPendente({ ...x.props, [chave]: v }, [chave]) }), rotulo);
                const aConf = pendentesDe(el);
                const pintar = (face: "A" | "B") => {
                  const ja = geo.elementos.find((x) => x.item === "pintura" && x.hospedeiro === el.id && x.face === face);
                  if (ja) { setSelecionado(ja.id); setDestaque([ja.id]); return; }
                  const pi = itemDoCatalogo("pintura")!;
                  const nova: Elemento = { id: novoId(), item: "pintura", situacao, props: propsDaFerramenta(pi), hospedeiro: el.id, face, nome: `Pintura · face ${face === "A" ? ladoA : ladoB}` };
                  setPendente({ geo: { ...geo, elementos: [...geo.elementos, nova] }, descricao: `Pintar só a face ${face === "A" ? ladoA : ladoB}`, ids: [nova.id] });
                };
                const material = it.props.find((q) => q.chave === "material" && q.opcoes);
                return (
                  <div className="mc-cartao-planta" style={posicaoDoCartao(sx, sy)} role="group" aria-label={`Ajustar ${it.nome.toLowerCase()}`} onPointerDown={(e) => e.stopPropagation()}>
                    <b>{el.nome ?? it.nome}</b>
                    {aConf.size > 0 && <small className="mc-cartao-confirmar">A confirmar: {[...aConf].map((c) => it.props.find((q) => q.chave === c)?.nome.toLocaleLowerCase("pt-BR") ?? c).join(", ")} (não consta na planta)</small>}
                    {(el.item === "parede" || el.item === "muro") && <>
                      {reta && <label><span>Comprimento</span><CampoNumero key={`c${el.id}${comprimento(trechosDe(el))}`} valor={r2(comprimento(trechosDe(el)))} min={0.1} max={200} aoMudar={(v) => {
                        const [a1, b1] = el.pontos!; const L1 = Math.hypot(b1[0] - a1[0], b1[1] - a1[1]) || 1; const f = v / L1;
                        alterarElemento(el.id, (x) => ({ ...x, pontos: [a1, [a1[0] + (b1[0] - a1[0]) * f, a1[1] + (b1[1] - a1[1]) * f]] }), `Comprimento: ${n2(v)} m`);
                      }} /><em>m</em></label>}
                      <label><span>Altura</span><CampoNumero key={`h${el.id}${pr.altura}`} valor={Number(pr.altura ?? 2.8)} min={0.2} max={12} aoMudar={(v) => mudar("altura", v, `Altura: ${n2(v)} m`)} /><em>m</em></label>
                      {material && <div className="mc-cartao-campo"><span>Material</span><SeletorComFoto valor={String(pr.material ?? material.padrao)} opcoes={material.opcoes!.map((o) => ({ ...o, foto: FOTO_VARIANTE[`${el.item}:material:${o.valor}`] }))}
                        aoMudar={(v) => mudar("material", v, `Material: ${material.opcoes!.find((o) => o.valor === v)?.nome}`)} /></div>}
                      {(el.item === "parede" || el.item === "muro") && <div className="mc-cartao-acoes">
                        {(["A", "B"] as const).map((f) => {
                          const ja = geo.elementos.find((x) => x.item === "pintura" && x.hospedeiro === el.id && (x.face ?? "A") === f);
                          const lado = f === "A" ? ladoA : ladoB;
                          return <button key={f} type="button" onClick={() => pintar(f)}>
                            {ja ? <><span className="mc-amostra-cor" style={{ background: corDaPintura(propsDe(ja).cor) }} /> Editar pintura {lado}</> : <><Palette /> Pintar face {lado}</>}
                          </button>;
                        })}
                      </div>}
                      {(() => {
                        const v = valorDoElemento((comparada ?? atual).lancamentos, precos, el.id);
                        return <div className="mc-cartao-valor"><span>{el.situacao === "remover" ? "Custo da demolição" : "Acréscimo estimado"}</span><b>{v > 0 ? moeda(v) : "Sem preço"}</b></div>;
                      })()}
                    </>}
                    {it.desenho === "encaixe" && <>
                      <label><span>Largura</span><CampoNumero key={`l${el.id}${pr.largura}`} valor={Number(pr.largura ?? 1)} min={0.3} max={8} aoMudar={(v) => mudar("largura", v, `Largura: ${n2(v)} m`)} /><em>m</em></label>
                      <label><span>Altura</span><CampoNumero key={`a${el.id}${pr.altura}`} valor={Number(pr.altura ?? 1.2)} min={0.3} max={4} aoMudar={(v) => mudar("altura", v, `Altura: ${n2(v)} m`)} /><em>m</em></label>
                      {el.item === "janela" && <label><span>Peitoril</span><CampoNumero key={`p${el.id}${pr.peitoril}`} valor={Number(pr.peitoril ?? 1)} min={0} max={2.5} aoMudar={(v) => mudar("peitoril", v, `Peitoril: ${n2(v)} m`)} /><em>m</em></label>}
                      {it.props.some((q) => q.chave === "sentido") && <div className="mc-cartao-acoes">
                        <button type="button" onClick={() => mudar("sentido", pr.sentido === "B" ? "A" : "B", "Abertura invertida")}><RotateCw /> Inverter abertura</button>
                        {it.props.some((q) => q.chave === "lado") && <button type="button" onClick={() => mudar("lado", pr.lado === "direita" ? "esquerda" : "direita", "Dobradiça trocada de lado")}>Trocar dobradiça</button>}
                      </div>}
                    </>}
                    {el.item === "escada" && el.pontos?.length && (() => {
                      const e = geometriaDaEscada(el.pontos[0], el.rotacao ?? 0, pr);
                      const acima = pavimentos.find((q) => q.cota > piso.cota + 1e-6);
                      const chegada = piso.cota + e.altura;
                      return <>
                        <p className="mc-cartao-info">Sai de <b>{piso.nome}</b> ({n2(piso.cota)} m) e chega {acima && Math.abs(acima.cota - chegada) < 0.02 ? <>em <b>{acima.nome}</b></> : "a"} {n2(chegada)} m.</p>
                        <p className="mc-cartao-info">{e.espelhos} degraus: espelho {n2(e.espelho * 100)} cm, piso {n2(e.piso * 100)} cm (2e + p = {n2(e.blondel * 100)} cm, NBR 9050 pede 63 a 65).</p>
                        {acima && <div className="mc-cartao-acoes">
                          <button type="button" onClick={() => { setVistaAndares("edificio"); setModoVista(window.innerWidth >= 1280 ? "dividida" : "3d"); }}><Box /> Ver a chegada no 3D</button>
                          <button type="button" onClick={() => trocarPavimento(acima.id)}><Layers /> Ir para {acima.nome}</button>
                        </div>}
                      </>;
                    })()}
                    {el.item === "telhado" && el.pontos && (() => {
                      const t = geometriaDoTelhado(el.pontos, pr);
                      if (!t) return null;
                      const telha = (String(pr.telha ?? "ceramica")) as TelhaTipo;
                      const minimo = INCLINACAO_MINIMA[telha] ?? 0;
                      const graus = Math.atan(t.i) * 180 / Math.PI;
                      return <>
                        {automatico
                          ? <p className="mc-cartao-info">Inclinação <b>{Math.round(t.i * 100)}%</b> ({n2(graus)}°), beiral {n2(t.beiral)} m.</p>
                          : <>
                            <label><span>Inclinação</span><CampoNumero key={`i${el.id}${pr.inclinacao}`} valor={Math.round(t.i * 100)} min={5} max={100} aoMudar={(v) => mudar("inclinacao", v, `Inclinação: ${v}%`)} /><em>%</em></label>
                            <label><span>Beiral</span><CampoNumero key={`b${el.id}${pr.beiral}`} valor={r2(t.beiral)} min={0} max={1.5} aoMudar={(v) => mudar("beiral", v, `Beiral: ${n2(v)} m`)} /><em>m</em></label>
                          </>}
                        <p className={`mc-cartao-info${t.i * 100 + 1e-6 < minimo ? " alerta" : ""}`}>{ROTULO_TELHA[telha] ?? "Telha"}: mínimo {minimo}%{t.i * 100 + 1e-6 < minimo ? ", abaixo do recomendado" : ", atendido"}. Apoio a {n2(t.base)} m, cumeeira a {n2(t.topo)} m.</p>
                        <p className="mc-cartao-info">{pr.encostado === "sim" ? `Encostado na parede da casa, com rufo de ${n2(Number(pr["q:rufoEncosto"] ?? 0))} m.` : "Apoiado nas próprias paredes, sem encontro com a casa."}</p>
                        {automatico && <p className="mc-cartao-info">Feito automaticamente. Ajuste em Estrutura e cobertura.</p>}
                      </>;
                    })()}
                    {el.item === "pintura" && <>
                      <label><span>Cor</span><input type="color" value={corDaPintura(pr.cor)} onChange={(e) => mudar("cor", e.target.value, "Cor da tinta")} aria-label="Cor da tinta" /></label>
                      {material && <label><span>Acabamento</span><select value={String(pr.material ?? material.padrao)} onChange={(e) => mudar("material", e.target.value, `Acabamento: ${material.opcoes!.find((o) => o.valor === e.target.value)?.nome}`)}>
                        {material.opcoes!.map((o) => <option key={o.valor} value={o.valor}>{o.nome}</option>)}</select></label>}
                    </>}
                    {it.desenho === "face" && <div className="mc-cartao-acoes">
                      <span>Na face {el.face === "B" ? ladoB : ladoA}</span>
                      <button type="button" onClick={() => alterarElemento(el.id, (x) => ({ ...x, face: x.face === "B" ? "A" : "B" }), "Passou para a outra face")}><RotateCw /> Passar para a face {el.face === "B" ? ladoA : ladoB}</button>
                    </div>}
                  </div>
                );
              })()}
              {cotasDaSelecao.map((c) => {
                const L = distancia(c.a, c.b), nx = -(c.b[1] - c.a[1]) / L, ny = (c.b[0] - c.a[0]) / L;
                const mx = (c.a[0] + c.b[0]) / 2, my = (c.a[1] + c.b[1]) / 2;
                const left = vista.x + mx * k - nx * 26, top = vista.y + my * k - ny * 26;
                const el = geo.elementos.find((x) => x.id === selecionado)!;
                if (cotaEditada?.i === c.i) return (
                  <input key={`ce${c.i}`} className="mc-cota-campo" style={{ left, top }} autoFocus inputMode="decimal" aria-label="Nova medida do trecho em metros"
                    value={cotaEditada.texto} onPointerDown={(e) => e.stopPropagation()}
                    onChange={(e) => setCotaEditada({ i: c.i, texto: e.target.value.replace(/[^0-9,.]/g, "") })}
                    onFocus={(e) => e.target.select()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") { const v = medidaDigitada(cotaEditada.texto); setCotaEditada(null); if (v) mudarTrecho(el, c.i, v); }
                      if (e.key === "Escape") setCotaEditada(null);
                    }} onBlur={() => setCotaEditada(null)} />
                );
                return (
                  <button key={`cb${c.i}`} type="button" className="mc-cota-botao" style={{ left, top }} title="Clique para digitar a medida"
                    onPointerDown={(e) => e.stopPropagation()} onClick={() => setCotaEditada({ i: c.i, texto: n2(L) })}>{n2(L)}</button>
                );
              })}
              {varios.length > 1 && !gesto && (
                <div className="mc-barra-varios" role="group" aria-label="Peças escolhidas" onPointerDown={(e) => e.stopPropagation()}>
                  <b>{varios.length} peças escolhidas</b>
                  <span>Arraste uma delas para mover todas</span>
                  {!somenteLeitura && <button type="button" className="botao botao-neutro mc-botao" onClick={() => excluirVarios(varios)}><Trash2 /> Apagar</button>}
                  <button type="button" className="mc-icone pequeno" onClick={() => setVarios([])} aria-label="Limpar a escolha"><X /></button>
                </div>
              )}
              {gesto?.tipo === "alca" && (gesto.alca.tipo === "lado" || gesto.alca.tipo === "ponto") && telaCursor && (
                <div className="mc-dica-cursor" style={posicaoDaDica(telaCursor)} aria-hidden="true">
                  {entrada ? <em>{gesto.alca.tipo === "lado" ? "Largura" : "Comprimento"}: {entrada} m</em> : <span>Digite a medida e solte</span>}
                </div>
              )}
              <Norte graus={geo.terreno.norte ?? 0} />
              <div className="mc-zoom" role="group" aria-label="Aproximação">
                <button type="button" onClick={() => zoom(1.25)} aria-label="Aproximar (+)"><ZoomIn /></button>
                <button type="button" onClick={() => zoom(0.8)} aria-label="Afastar (−)"><ZoomOut /></button>
                <button type="button" onClick={ajustarVista} aria-label="Enquadrar a obra (0)" title="Enquadrar a obra (0)"><Maximize2 /></button>
                <button type="button" onClick={verTerreno} aria-label="Ver terreno inteiro" title="Ver terreno inteiro"><IconeTerreno /></button>
                {(selecionado || destacados.size > 0) && <button type="button" onClick={() => aproximarDe(selecionado ? [selecionado] : [...destacados])} aria-label="Aproximar da seleção" title="Aproximar da seleção"><Focus /></button>}
              </div>
              <EscalaGrafica k={k} />
              {reforma && (
                <div className="mc-legenda" aria-label="Legenda da reforma">
                  <span><i className="lg-existente" />Existente a manter</span>
                  <span><i className="lg-construir" />A construir</span>
                  <span><i className="lg-demolir" />A demolir</span>
                </div>
              )}
            </>
          )}

          {vePlanta && telaCursor && previa && principal && (
            <div className="mc-dica-cursor" style={posicaoDaDica(telaCursor)} aria-hidden="true">
              <b>{principal.valor > 0 ? fmtQ(principal.valor, principal.unidade) : itemPainel?.nome}</b>
              {(itemDoCatalogo(previa.el.item)!.desenho === "linha" || itemDoCatalogo(previa.el.item)!.desenho === "percurso") && principal.unidade !== "M" && <span>{n2(comprimento(trechosDe(previa.el)))} m</span>}
              <span className={custoAcao > 0 ? "mais" : ""}>{sinal(custoAcao)}</span>
              {entrada && <em>{gesto?.tipo === "traco" && gesto.fase === "curvatura" ? "Raio" : "Comprimento"}: {entrada} m ↵</em>}
            </div>
          )}

          {vePlanta && telaCursor && !previa && sobre && sobre !== selecionado && (() => {
            const el = geo.elementos.find((x) => x.id === sobre);
            if (!el) return null;
            const item = itemDoCatalogo(el.item)!;
            const m = medidaPrincipal(geo, el);
            const valor = valorDoElemento(atual.lancamentos, precos, el.id);
            return (
              <div className="mc-dica-cursor mc-dica-sobre" style={{ left: telaCursor[0] + 16, top: telaCursor[1] + 16 }} aria-hidden="true">
                <b>{el.nome ?? item.nome}</b>
                {m.valor > 0 && <span>{fmtQ(m.valor, m.unidade)}</span>}
                {valor > 0 && <span>{moeda(valor)}</span>}
                <em>Clique para editar</em>
              </div>
            );
          })()}

          <footer className="mc-rodape">
            <span>{textoDica}</span>
            <span className={`mc-rodape-dir ${modoVista === "3d" ? "oculto" : ""}`}>
              {cursor && <span className="num">x {n2(cursor.p[0])} · y {n2(cursor.p[1])}{cursor.guia ? " · Alinhado" : ""}</span>}
              <span className="mc-camadas-caixa">
                <button type="button" className={`mc-icone pequeno ${menuCamadas ? "ativo" : ""}`} onClick={() => setMenuCamadas((v) => !v)} title="Camadas do desenho" aria-expanded={menuCamadas}><Layers /></button>
                {menuCamadas && (
                  <div className="mc-camadas" role="menu">
                    {([["cotas", "Cotas"], ["ambientes", "Nome e área dos ambientes"], ["esquadrias", "Códigos de portas e janelas"], ["acabamentos", "Acabamentos nas faces"]] as [keyof Camadas, string][]).map(([c, nome]) => (
                      <label key={c}><input type="checkbox" checked={camadas[c]} onChange={(e) => setCamadas((x) => ({ ...x, [c]: e.target.checked }))} /> {nome}</label>
                    ))}
                    <label><input type="checkbox" checked={grade} onChange={(e) => setGrade(e.target.checked)} /> Grade</label>
                    {projeto.referencia && <label><input type="checkbox" checked={verReferencia} onChange={(e) => setVerReferencia(e.target.checked)} /> Ruas e área do mapa</label>}
                    {podeEditar && (
                      <label className="mc-norte-campo">Norte
                        <select value={geo.terreno.norte ?? 0} onChange={(e) => registrar({ ...geo, terreno: { ...geo.terreno, norte: Number(e.target.value) } })}>
                          {Array.from({ length: 24 }, (_, i) => i * 15).map((g) => <option key={g} value={g}>{g}°</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                )}
              </span>
              <button type="button" className={`mc-icone pequeno ${colorida ? "ativo" : ""}`} onClick={() => setColorida((v) => !v)} title={colorida ? "Ver planta técnica (preto e branco)" : "Ver planta colorida"} aria-pressed={colorida}><Palette /></button>
              <button type="button" className={`mc-icone pequeno ${imanLigado ? "ativo" : ""}`} onClick={() => setImanLigado((v) => !v)} title="Ímã (segure Alt para desligar no gesto)"><Magnet /></button>
              <select value={passo} onChange={(e) => setPasso(Number(e.target.value))} aria-label="Passo da grade">
                {PASSOS.map((p) => <option key={p} value={p}>Grade {n2(p)} m</option>)}
              </select>
            </span>
          </footer>
        </section>

        <aside className="mc-painel" aria-label="Medidas e custos">
          <div className="mc-gaveta-cabeca"><b>Medidas e custos</b><button type="button" className="mc-icone pequeno" onClick={() => setGaveta(null)} aria-label="Fechar"><X /></button></div>
          <div className="mc-painel-rolagem" tabIndex={0} role="region" aria-label="Conteúdo de medidas e custos">
            {pendente && (
              <div className="mc-pendente">
                <b>{pendente.descricao}</b>
                {pendente.ajuste && (
                  <label className="mc-pendente-medida">
                    <span>{pendente.ajuste.gesto.alca.tipo === "lado" ? "Largura exata" : "Comprimento exato"}</span>
                    <input inputMode="decimal" placeholder="ex.: 4,50" value={entrada} aria-label="Medida exata em metros"
                      onChange={(e) => { const t = e.target.value.replace(/[^0-9,.]/g, "").replace(".", ","); setEntrada(t); aplicarMedidaNoAjuste(t); }}
                      onKeyDown={(e) => { if (e.key === "Enter") { registrar(pendente.geo); setPendente(null); setEntrada(""); } }} />
                    <em>m</em>
                  </label>
                )}
                <Diferenca antes={atual.linhas} depois={comparada?.linhas ?? []} />
                <div className="mc-pendente-acoes">
                  <button type="button" className="botao botao-neutro mc-botao" onClick={() => { setPendente(null); setEntrada(""); }}><X /> Cancelar</button>
                  <button type="button" className="botao botao-primario mc-botao" onClick={() => { registrar(pendente.geo); setPendente(null); setEntrada(""); }}><Check /> Confirmar</button>
                </div>
              </div>
            )}
  
            <div className="mc-abas" role="tablist">
              <button type="button" role="tab" aria-selected={painel === "elemento"} className={painel === "elemento" ? "ativo" : ""} onClick={() => setPainel("elemento")}>Propriedades</button>
              <button type="button" role="tab" aria-selected={painel === "catalogo"} className={painel === "catalogo" ? "ativo" : ""} onClick={() => { setTroca(null); setPainel("catalogo"); }} title="Buscar qualquer serviço ou insumo nas bases SINAPI, SICRO e SCO">Mais itens</button>
              <button type="button" role="tab" aria-selected={painel === "orcamento"} className={painel === "orcamento" ? "ativo" : ""} onClick={() => setPainel("orcamento")}>Orçamento</button>
              <button type="button" role="tab" aria-selected={painel === "avisos"} className={painel === "avisos" ? "ativo" : ""} onClick={() => setPainel("avisos")}>
                Pendências{atual.avisos.length + semComposicao.length > 0 && <span className="mc-contagem">{atual.avisos.length + semComposicao.length}</span>}
              </button>
            </div>
  
            {painel === "elemento" && (
              <div className="mc-secao">
                {!itemPainel ? (
                  <>
                    <div className="mc-item-cabeca projeto">
                      <span className="mc-item-icone"><Building2 aria-hidden="true" /></span>
                      <div><b>Nada selecionado</b><small>Clique num elemento da planta ou escolha um componente no catálogo.</small></div>
                    </div>
                    {comAndares && (
                      <details className="mc-config-obra" open>
                        <summary>Pavimento · {piso.nome}</summary>
                        <div className="mc-props">
                          {!somenteLeitura && <>
                            <label><span>Nome</span><CampoTexto key={piso.id + piso.nome} valor={piso.nome} disabled={!!pendente || !!gesto}
                              aoMudar={(nome) => { if (nome.trim() && nome.trim() !== piso.nome) editarPavimento({ nome: nome.trim().slice(0, 60) }); }} /></label>
                            <label><span>Cota</span><span className="mc-com-unidade"><CampoNumero key={piso.id + piso.cota} valor={piso.cota} min={-1000} max={1000} disabled={!!pendente || !!gesto}
                              aoMudar={(cota) => { if (cota !== piso.cota) editarPavimento({ cota }); }} /><em>m</em></span></label>
                            <label title="Do piso deste andar ao piso do andar de cima. Mudar sobe ou desce os andares acima."><span>Altura piso a piso</span><span className="mc-com-unidade"><CampoNumero key={piso.id + alturaPisoAPiso(piso)} valor={alturaPisoAPiso(piso)} min={2} max={20} disabled={!!pendente || !!gesto}
                              aoMudar={(altura) => { if (Math.abs(altura - alturaPisoAPiso(piso)) > 1e-6) editarPavimento({ altura }); }} /><em>m</em></span></label>
                          </>}
                          {inferior && vePlanta && <label className="mc-check"><input type="checkbox" checked={mostrarInferior} onChange={(e) => setMostrarInferior(e.target.checked)} /> Ver paredes de {inferior.nome}</label>}
                        </div>
                      </details>
                    )}
                    {piso.id === TERREO.id && !projeto.referencia && (
                      <details className="mc-config-obra mc-lote" open={editandoLote}>
                        <summary>Terreno · {n2(areaDoLote)} m²</summary>
                        {!geo.terreno.contorno ? (
                          <div className="mc-props">
                            <label><span>Largura (m)</span><CampoNumero valor={geo.terreno.largura} min={1} max={2000} disabled={somenteLeitura} aoMudar={(v) => v !== geo.terreno.largura && gravarLote(null, { largura: v })} /></label>
                            <label><span>Profundidade (m)</span><CampoNumero valor={geo.terreno.profundidade} min={1} max={2000} disabled={somenteLeitura} aoMudar={(v) => v !== geo.terreno.profundidade && gravarLote(null, { profundidade: v })} /></label>
                          </div>
                        ) : (
                          <div className="mc-lote-lados">
                            {contornoLote.map((a, i) => (
                              <label key={i}><span>Lado {i + 1}</span><CampoNumero key={`${i}:${n2(distancia(a, contornoLote[(i + 1) % contornoLote.length]))}`} valor={distancia(a, contornoLote[(i + 1) % contornoLote.length])} min={0.1} max={2000} disabled={somenteLeitura} aoMudar={(v) => mudarLadoDoLote(i, v)} /> m
                                {contornoLote.length > 3 && !somenteLeitura && <button type="button" className="mc-icone pequeno" title={`Tirar o canto ${i + 1}`} aria-label={`Tirar o canto ${i + 1}`} onClick={() => gravarLote(contornoLote.filter((_, j) => j !== i))}><X /></button>}
                              </label>
                            ))}
                          </div>
                        )}
                        {!somenteLeitura && <div className="mc-lote-acoes">
                          <button type="button" className={`botao botao-neutro botao-pequeno ${editandoLote ? "ativo" : ""}`} aria-pressed={editandoLote}
                            onClick={() => { if (!editandoLote && !geo.terreno.contorno) gravarLote(retanguloDoLote(geo.terreno)); setEditandoLote((v) => !v); setFerramenta({ tipo: "selecionar" }); }}>
                            {editandoLote ? "Concluir contorno" : "Ajustar contorno do lote"}</button>
                          {geo.terreno.contorno && <button type="button" className="botao botao-neutro botao-pequeno" onClick={esquadrarLote} title="Endireita os lados quase retos em ângulo reto">Esquadrar</button>}
                          {geo.terreno.contorno && <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => { gravarLote(null); setEditandoLote(false); }}>Voltar ao retângulo</button>}
                        </div>}
                        {editandoLote && <p className="mc-nota">Arraste os cantos; o quadradinho no meio de um lado cria um canto novo. Os cantos encaixam na grade e se alinham com os vizinhos (Alt solta o ímã).</p>}
                      </details>
                    )}
                    {projeto.referencia && (
                      <details className="mc-config-obra" open={piso.id === TERREO.id && geo.elementos.length === 0}>
                        <summary>Ruas existentes ({projeto.referencia.ruas.filter((r) => r.selecionada).length})</summary>
                        <p className="mc-nota">Base de trabalho importada do mapa: não entra no orçamento. Larguras da pista sem calçadas; corrija pela medida de campo.</p>
                        <div className="mc-ruas-ref">
                          {projeto.referencia.ruas.map((r) => (
                            <div key={r.id} className="mc-rua-ref">
                              <label className="mc-rua-ref-nome"><input type="checkbox" disabled={somenteLeitura} checked={!!r.selecionada}
                                onChange={(e) => registrarProjeto({ ...projeto, referencia: { ...projeto.referencia!, ruas: projeto.referencia!.ruas.map((x) => x.id === r.id ? { ...x, selecionada: e.target.checked || undefined } : x) } })} />
                                <span>{r.nome}<small>{n2(comprimentoLinha(r.eixo))} m · {r.origemLargura === "osm" ? "largura do OpenStreetMap" : r.origemLargura === "campo" ? "medida de campo" : r.origemLargura === "projeto" ? "largura de projeto" : "largura estimada"}</small></span></label>
                              <label className="mc-rua-ref-largura"><CampoNumero valor={r.largura} min={2} max={60} disabled={somenteLeitura}
                                aoMudar={(v) => { if (v !== r.largura) registrarProjeto({ ...projeto, referencia: { ...projeto.referencia!, ruas: projeto.referencia!.ruas.map((x) => x.id === r.id ? { ...x, largura: v, origemLargura: "campo" } : x) } }); }} /> m</label>
                            </div>
                          ))}
                        </div>
                        <small className="mc-nota">{projeto.referencia.atribuicao} · base de {projeto.referencia.dataOrigem ? new Date(projeto.referencia.dataOrigem).toLocaleDateString("pt-BR") : "data não informada"}</small>
                      </details>
                    )}
                    {comAndares && <details className="mc-config-obra"><summary>Configurar estrutura e cobertura</summary>
                    <div className="mc-props">
                      <label><span>Estrutura de concreto</span>
                        <select disabled={somenteLeitura} value={config.estrutura.ligada ? "sim" : "nao"} onChange={(e) => mudarConfig({ estrutura: { ligada: e.target.value === "sim" } })}>
                          <option value="sim">Calcular pelas paredes</option><option value="nao">Não incluir</option>
                        </select>
                      </label>
                      {config.estrutura.ligada && <label><span>Fundação</span>
                        <select disabled={somenteLeitura} value={config.estrutura.fundacao} onChange={(e) => mudarConfig({ estrutura: { fundacao: e.target.value as ConfigEstrutura["fundacao"] } })}>
                          <option value="estaca">Baldrame sobre estacas</option><option value="sapata">Sapata corrida</option>
                        </select>
                      </label>}
                      <label><span>Piso acima do terreno (m)</span>
                        <CampoNumero key={`sol-${config.estrutura.soleira}`} disabled={somenteLeitura} valor={config.estrutura.soleira} min={0} max={1.5} aoMudar={(v) => mudarConfig({ estrutura: { soleira: Number(v) } })} />
                      </label>
                      <label><span>Fachada</span>
                        <select disabled={somenteLeitura} value={config.acabamento.externo} onChange={(e) => mudarConfig({ acabamento: { externo: e.target.value as ConfigAcabamento["externo"] } })}>
                          <option value="textura">Textura acrílica</option><option value="pintura">Pintura látex</option><option value="nenhum">Não incluir</option>
                        </select>
                      </label>
                      {config.acabamento.externo !== "nenhum" && <label><span>Cor da fachada</span>
                        <input type="color" disabled={somenteLeitura} value={config.acabamento.cor} onChange={(e) => mudarConfig({ acabamento: { cor: e.target.value } })} />
                      </label>}
                      <label><span>Cobertura</span>
                        <select disabled={somenteLeitura} value={config.cobertura.modo === "manual" ? "manual" : config.cobertura.estilo}
                          onChange={(e) => { const v = e.target.value; mudarConfig({ cobertura: v === "manual" ? { modo: "manual" } : { modo: "automatica", estilo: v as ConfigCobertura["estilo"] } }); }}>
                          <option value="telhado">Telhado aparente</option><option value="platibanda">Telhado com platibanda</option>
                          <option value="laje">Laje impermeabilizada</option><option value="manual">Desenhar à mão</option>
                        </select>
                      </label>
                      {config.cobertura.modo !== "manual" && config.cobertura.estilo === "telhado" && <>
                        <label><span>Águas</span>
                          <select disabled={somenteLeitura} value={config.cobertura.forma} onChange={(e) => mudarConfig({ cobertura: { forma: e.target.value as ConfigCobertura["forma"] } })}>
                            <option value="uma">1 água</option><option value="duas">2 águas</option><option value="quatro">4 águas</option>
                          </select>
                        </label>
                        <label><span>Telha</span>
                          <select disabled={somenteLeitura} value={config.cobertura.telha} onChange={(e) => mudarConfig({ cobertura: { telha: e.target.value } })}>
                            {(Object.keys(ROTULO_TELHA) as TelhaTipo[]).map((t) => <option key={t} value={t}>{ROTULO_TELHA[t]}</option>)}
                          </select>
                        </label>
                        <label><span>Inclinação (%)</span>
                          <CampoNumero key={`incl-${config.cobertura.inclinacao}`} disabled={somenteLeitura} valor={config.cobertura.inclinacao} min={5} max={100} aoMudar={(v) => mudarConfig({ cobertura: { inclinacao: Number(v) } })} />
                        </label>
                        <label><span>Beiral (m)</span>
                          <CampoNumero key={`beiral-${config.cobertura.beiral}`} disabled={somenteLeitura} valor={config.cobertura.beiral} min={0} max={1.5} aoMudar={(v) => mudarConfig({ cobertura: { beiral: Number(v) } })} />
                        </label>
                        <label><span>Calha nos beirais</span>
                          <select disabled={somenteLeitura} value={config.cobertura.calha} onChange={(e) => mudarConfig({ cobertura: { calha: e.target.value as ConfigCobertura["calha"] } })}>
                            <option value="nao">Sem calha</option><option value="sim">Calha galvanizada 50 cm</option>
                          </select>
                        </label>
                      </>}
                      {config.cobertura.modo !== "manual" && pavimentos.length > 1 && <label><span>Parte do andar de baixo sem andar em cima</span>
                        <select disabled={somenteLeitura} value={config.cobertura.partesBaixas} onChange={(e) => mudarConfig({ cobertura: { partesBaixas: e.target.value as ConfigCobertura["partesBaixas"] } })}>
                          <option value="telhado">Telhado encostado na parede</option><option value="terraco">Terraço (laje impermeabilizada)</option>
                        </select>
                      </label>}
                      {config.cobertura.modo !== "manual" && config.cobertura.estilo !== "laje" && <label><span>Laje sob o telhado</span>
                        <select disabled={somenteLeitura} value={config.cobertura.lajeDeForro ? "sim" : "nao"} onChange={(e) => mudarConfig({ cobertura: { lajeDeForro: e.target.value === "sim" } })}>
                          <option value="nao">Sem laje (forro)</option><option value="sim">Com laje de forro</option>
                        </select>
                      </label>}
                    </div></details>}
                  </>
                ) : (
                  <>
                    <div className={`mc-item-cabeca ${selecionado ? "" : "novo"}`}>
                      {fotoDoItem(itemPainel.id, elementoPainel?.props) ? <span className="mc-item-foto" style={{ backgroundImage: `url(${fotoDoItem(itemPainel.id, elementoPainel?.props)})` }} /> : <span className="mc-amostra grande" style={{ background: itemPainel.cor }} />}
                      <div>
                        <b>{selecionado ? (elementoPainel?.nome ?? itemPainel.nome) : `Novo: ${itemPainel.nome.toLocaleLowerCase("pt-BR")}`}</b>
                        <small>{selecionado || itemFerramenta ? `${piso.nome} · ${itemPainel.grupo}` : "Ainda será posicionado na planta"}</small>
                      </div>
                      {selecionado && !somenteLeitura && !automatico && (
                        <span className="mc-item-acoes">
                          {itemPainel.desenho === "ponto" && <button type="button" className="mc-icone pequeno" onClick={() => girar(selecionado)} title="Girar 90° (R) · 15° (Shift+R)"><RotateCw /></button>}
                          <button type="button" className="mc-icone pequeno" onClick={() => duplicar(selecionado)} title="Duplicar (Ctrl+D)"><Copy /></button>
                          <button type="button" className="mc-icone pequeno perigo" onClick={() => excluir(selecionado)} title="Excluir (Delete)"><Trash2 /></button>
                        </span>
                      )}
                    </div>
  
                    {selecionado && elementoPainel && (() => {
                      const m = medidaPrincipal(geo, elementoPainel);
                      if (!(m.valor > 0)) return null;
                      return <p className="mc-item-medida">{itemPainel.desenho === "area" ? "Área calculada pelo contorno" : itemPainel.desenho === "linha" || itemPainel.desenho === "percurso" ? "Medida pelo traçado" : "Quantidade"}: <b>{fmtQ(m.valor, m.unidade)}</b></p>;
                    })()}
                    {!selecionado && !itemFerramenta && (
                      <button type="button" className="botao botao-primario mc-painel-posicionar" disabled={somenteLeitura} onClick={() => escolherItem(itemPainel)}>Posicionar na planta</button>
                    )}
                    {selecionado && elementoPainel && !automatico && origemDoElemento(elementoPainel.id) && (
                      <button type="button" className="mc-origem-pdf botao botao-neutro botao-pequeno" onClick={() => void verOrigemNaPlanta(elementoPainel.id)}><FileSearch aria-hidden="true" /> Ver na planta anexada</button>
                    )}
                    {selecionado && elementoPainel && !automatico && pendentesConfirmar.length > 0 && (
                      <div className="mc-a-confirmar" role="note">
                        <b>A confirmar: {pendentesConfirmar.map((c) => itemPainel.props.find((p) => p.chave === c)?.nome.toLocaleLowerCase("pt-BR") ?? c).join(", ")}</b>
                        <span>Valor ainda não informado. O que aparece abaixo é o usual; até você confirmar, {pendentesConfirmar.includes("altura") || pendentesConfirmar.includes("peitoril") ? "as áreas e quantidades que dependem dele ficam fora do orçamento" : "o serviço que depende dele fica fora do orçamento"}.</span>
                        {!somenteLeitura && <span className="linha">
                          <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => confirmarCampos([elementoPainel.id], pendentesConfirmar)}>Confirmar valores</button>
                          {semelhantesPendentes.length > 1 && <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => confirmarCampos(semelhantesPendentes, pendentesConfirmar)}>Confirmar em todos da planta ({semelhantesPendentes.length})</button>}
                        </span>}
                      </div>
                    )}
                    {automatico && <p className="mc-vazio">Calculado pelas paredes. Mude as paredes ou a estrutura e cobertura (clique fora de tudo) para ajustar.</p>}
                    {!automatico && <div className="mc-props">
                      {selecionado && elementoPainel && (() => {
                        // Medida digitada: parede reta (comprimento, a partir do primeiro ponto) e retângulo (largura e profundidade).
                        const pts = elementoPainel.pontos ?? [];
                        const reta = (itemPainel.desenho === "linha" || itemPainel.desenho === "percurso") && pts.length === 2 && !elementoPainel.fechado && !(elementoPainel.flechas ?? []).some((f) => Math.abs(f) > 1e-8);
                        const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
                        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
                        const ret = itemPainel.desenho === "area" && pts.length === 4 && pts.every((q) => (Math.abs(q[0] - x0) < 1e-6 || Math.abs(q[0] - x1) < 1e-6) && (Math.abs(q[1] - y0) < 1e-6 || Math.abs(q[1] - y1) < 1e-6));
                        if (reta) {
                          const L = distancia(pts[0], pts[1]);
                          return <label><span>Comprimento</span>
                            <CampoNumero key={`L-${selecionado}-${L}`} disabled={somenteLeitura} valor={Math.round(L * 1000) / 1000} min={0.05} max={500}
                              aoMudar={(v) => { const n = Number(v); if (!(n > 0) || Math.abs(n - L) < 1e-6) return; const [a, b] = pts; const f = n / L;
                                alterarElemento(selecionado, (x) => ({ ...x, pontos: [a, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]] }), "Comprimento"); }} />
                          </label>;
                        }
                        if (ret) {
                          const muda = (lx: number, ly: number, rotulo: string) => alterarElemento(selecionado, (x) => ({ ...x, pontos: x.pontos!.map((q) => [Math.abs(q[0] - x0) < 1e-6 ? x0 : x0 + lx, Math.abs(q[1] - y0) < 1e-6 ? y0 : y0 + ly] as Ponto) }), rotulo);
                          return <>
                            <label><span>Largura</span><span className="mc-com-unidade"><CampoNumero key={`W-${selecionado}-${x1 - x0}`} disabled={somenteLeitura} valor={Math.round((x1 - x0) * 1000) / 1000} min={0.1} max={500} aoMudar={(v) => { const n = Number(v); if (n > 0) muda(n, y1 - y0, "Largura"); }} /><em>m</em></span></label>
                            <label><span>Comprimento</span><span className="mc-com-unidade"><CampoNumero key={`D-${selecionado}-${y1 - y0}`} disabled={somenteLeitura} valor={Math.round((y1 - y0) * 1000) / 1000} min={0.1} max={500} aoMudar={(v) => { const n = Number(v); if (n > 0) muda(x1 - x0, n, "Comprimento"); }} /><em>m</em></span></label>
                          </>;
                        }
                        return null;
                      })()}
                      {selecionado && elementoPainel && <label>
                        <span>Origem da medida</span>
                        <select disabled={somenteLeitura} value={elementoPainel.origemMedida ?? ""} onChange={(evento) => {
                          const origemMedida = evento.target.value as Elemento["origemMedida"];
                          alterarElemento(selecionado, (x) => ({ ...x, origemMedida: origemMedida || undefined }), "Origem da medida");
                        }}>
                          <option value="">Não informada</option><option value="campo">Medida em campo</option>
                          <option value="projeto">Conforme projeto</option><option value="estimativa">Estimativa</option>
                        </select>
                      </label>}
                      <label>
                        <span>Situação</span>
                        <select disabled={somenteLeitura} value={selecionado && elementoPainel ? elementoPainel.situacao : situacao}
                          onChange={(e) => { const s = e.target.value as Situacao; if (selecionado) alterarElemento(selecionado, (x) => ({ ...x, situacao: s }), `Situação: ${ROTULO_SITUACAO[s]}`); else setSituacao(s); }}>
                          {SITUACOES.map((s) => <option key={s} value={s}>{ROTULO_SITUACAO[s]}</option>)}
                        </select>
                      </label>
                      {itemPainel.desenho === "face" && selecionado && elementoPainel && (
                        <label><span>Face</span>
                          <select disabled={somenteLeitura} value={elementoPainel.face ?? "A"} onChange={(e) => alterarElemento(selecionado, (x) => ({ ...x, face: e.target.value as "A" | "B" }), "Face trocada")}>
                            <option value="A">Face A</option><option value="B">Face B</option>
                          </select>
                        </label>
                      )}
                      {itemPainel.props.map((p) => {
                        const valor = selecionado && elementoPainel ? propsDe(elementoPainel)[p.chave] : propsDaFerramenta(itemPainel)[p.chave];
                        const mudar = (v: number | string) => {
                          if (selecionado) alterarElemento(selecionado, (x) => ({ ...x, props: semPendente({ ...x.props, [p.chave]: v }, [p.chave]) }), `${p.nome}: ${p.opcoes?.find((o) => o.valor === v)?.nome ?? `${String(v).replace(".", ",")} ${p.unidade ?? ""}`}`);
                          else setPropsFerramenta((s) => ({ ...s, [itemPainel.id]: { ...(s[itemPainel.id] ?? {}), [p.chave]: v } }));
                        };
                        return (
                          <label key={p.chave} className={pendentesConfirmar.includes(p.chave) ? "mc-campo-a-confirmar" : undefined}>
                            <span>{p.nome}</span>
                            {p.tipo === "cor" ? (
                              <span className="mc-cor-tinta">
                                <input type="color" aria-label="Selecionar cor da tinta" disabled={somenteLeitura} value={corDaPintura(valor)}
                                  onChange={(e) => mudar(e.target.value)} />
                                <CampoTexto key={corDaPintura(valor)} valor={corDaPintura(valor)} disabled={somenteLeitura}
                                  aoMudar={(cor) => { if (corValida(cor.trim()) && corDaPintura(cor.trim()) !== corDaPintura(valor)) mudar(corDaPintura(cor.trim())); }} />
                              </span>
                            ) : p.tipo === "opcao" ? (
                              <select disabled={somenteLeitura} value={String(valor)} onChange={(e) => mudar(e.target.value)}>
                                {p.opcoes!.map((o) => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
                              </select>
                            ) : (
                              <span className="mc-com-unidade"><CampoNumero key={`${selecionado ?? itemPainel.id}-${p.chave}-${String(valor)}`} disabled={somenteLeitura} valor={Number(valor)} min={p.min} max={p.max} aoMudar={mudar} />{p.unidade && <em>{unidadeMedida(p.unidade)}</em>}</span>
                            )}
                          </label>
                        );
                      })}
                      {selecionado && elementoPainel && (
                        <label><span>Nome no desenho</span>
                          <CampoTexto key={`${selecionado}-${elementoPainel.nome ?? ""}`} disabled={somenteLeitura} valor={elementoPainel.nome ?? ""} aoMudar={(v) => registrar({ ...geo, elementos: geo.elementos.map((x) => (x.id === selecionado ? { ...x, nome: v || undefined } : x)) })} />
                        </label>
                      )}
                    </div>}
  
                    {elementoPainel && (
                      <>
                        <h4 className="mc-sub">Serviços gerados {lancamentosDoPainel.length > 0 && <span className="num">{moeda(valorDoPainel)}</span>}</h4>
                        {lancamentosDoPainel.length === 0 ? <p className="mc-vazio">{elementoPainel.situacao === "existente" ? "Existente a manter: não entra no orçamento." : "Sem serviços ainda."}</p> : (
                          <ul className="mc-servicos">
                            {lancamentosDoPainel.map((l) => {
                              const p = l.codigo ? precos[l.codigo] : undefined;
                              const temPreco = p?.unitario != null && p.unitario > 0 && mesmaUnidadeTela(p.unidade, l.unidade);
                              const avulso = l.regra.startsWith("manual:");
                              const editavel = !somenteLeitura && selecionado && !automatico && !pendente;
                              return (
                                <li key={l.regra}>
                                  <div><b>{l.nome}</b>{l.codigo && <small className="codigo" title={p?.descricao}>{rotuloRef(l.codigo, fontePrincipal)}{p?.mes ? ` · ${p.mes.slice(5)}/${p.mes.slice(0, 4)}` : ""}</small>}</div>
                                  <div className="num">{fmtQ(l.quantidade, l.unidade)} {temPreco && p?.unitario != null ? <>× {moeda(p.unitario)} = <b>{moeda(r2(r2(l.quantidade) * p.unitario))}</b></> : <span className="mc-precificar">{p && p.unitario == null ? "Sem preço nesta competência" : p ? "Unidade diferente" : "Vincular composição"}</span>}</div>
                                  <small className="mc-memoria">{l.memoria}{avulso ? " · item do catálogo" : ""}</small>
                                  {editavel && (
                                    <div className="mc-servico-acoes">
                                      {!avulso && <button type="button" className="mc-cat-link" onClick={() => {
                                        setTroca({ rotulo: l.nome, unidade: l.unidade, codigoAtual: l.codigo, aoUsar: (preco) => {
                                          setPrecosExtras((anteriores) => ({ ...anteriores, [preco.codigo]: preco }));
                                          alterarElemento(selecionado, (x) => ({ ...x, props: { ...x.props, [`composicao:${l.regra}:${l.codigoPadrao ?? ""}`]: preco.codigo } }), `${l.nome}: ${rotuloRef(preco.codigo, fontePrincipal)}`);
                                          setTroca(null); setPainel("elemento");
                                        } });
                                        setPainel("catalogo");
                                      }}>Trocar referência</button>}
                                      {!avulso && l.codigoPadrao && l.codigo !== l.codigoPadrao && <button type="button" className="mc-cat-link" onClick={() => alterarElemento(selecionado, (x) => {
                                        const props = { ...x.props }; delete props[`composicao:${l.regra}:${l.codigoPadrao ?? ""}`]; return { ...x, props };
                                      }, `${l.nome}: volta para ${rotuloRef(l.codigoPadrao!, fontePrincipal)}`)}>Voltar à original</button>}
                                      <button type="button" className="mc-cat-link" onClick={() => {
                                        if (avulso) { const id = l.regra.slice(7); registrarProjeto({ ...projeto, manuais: (projeto.manuais ?? []).filter((m) => m.id !== id) }); setSalvo(`${l.nome} retirado.`); }
                                        else alterarElemento(selecionado, (x) => ({ ...x, props: { ...x.props, [`omitir:${l.regra}`]: 1 } }), `Retirar: ${l.nome}`);
                                      }}>Retirar</button>
                                    </div>
                                  )}
                                {!somenteLeitura && selecionado && !automatico && !pendente && !temPreco && !avulso && (
                                  <VincularPreco key={l.elementoId + l.regra + (l.codigoPadrao ?? "")} estudoId={estudo.id} servico={l} escolhidas={projeto.bases} aoVincular={(preco) => {
                                    setPrecosExtras((anteriores) => ({ ...anteriores, [preco.codigo]: preco }));
                                    alterarElemento(selecionado, (x) => ({
                                      ...x, props: { ...x.props, [`composicao:${l.regra}:${l.codigoPadrao ?? ""}`]: preco.codigo },
                                    }), "Composição do serviço");
                                  }} />
                                )}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        {(() => {
                          const retiradas = (itemPainel?.regras ?? []).filter((r) => elementoPainel.props?.[`omitir:${r.chave}`]);
                          if (!retiradas.length) return null;
                          return (
                            <div className="mc-retiradas">
                              <h5>Retirados deste elemento</h5>
                              <ul>{retiradas.map((r) => (
                                <li key={r.chave}><span>{r.nome}</span>{!somenteLeitura && selecionado && !automatico && !pendente && (
                                  <button type="button" className="mc-cat-link" onClick={() => alterarElemento(selecionado, (x) => { const props = { ...x.props }; delete props[`omitir:${r.chave}`]; return { ...x, props }; }, `Incluir de novo: ${r.nome}`)}>Incluir de novo</button>
                                )}</li>
                              ))}</ul>
                            </div>
                          );
                        })()}
                        {itemPainel?.id === "pista" && <CortePista props={propsDe(elementoPainel)} area={medir(projeto, elementoPainel, "area").q} />}
                        {!somenteLeitura && selecionado && !automatico && !pendente && (
                          <button type="button" className="botao botao-neutro mc-botao mc-incluir-componente" onClick={() => { setTroca(null); setPainel("catalogo"); }}><Plus /> Incluir componente do catálogo</button>
                        )}
                      </>
                    )}
                    {!elementoPainel && itemFerramenta && (
                      <ul className="mc-servicos">
                        {itemFerramenta.regras.filter((r) => (r.quando ?? "executar") === "executar").map((r) => (
                          <li key={r.chave}><div><b>{r.nome}</b><small>{unidadeMedida(r.unidade)}</small></div></li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>
            )}
  
            {painel === "catalogo" && (
              <CatalogoBases key={troca ? `troca:${troca.rotulo}:${troca.codigoAtual ?? ""}` : "catalogo"}
                estudoId={estudo.id} tipoEstudo={estudo.tipo} bdi={bdi} somenteLeitura={somenteLeitura}
                bases={basesEmUso} escolhidas={projeto.bases ?? {}} aoEscolherBase={trocarBase} aoMudarModo={trocarModoDaBase}
                elemento={selecionado && elementoPainel && !automatico ? { id: elementoPainel.id, nome: elementoPainel.nome ?? itemPainel?.nome ?? "Elemento", medir: (m) => { const r = medir(projeto, elementoPainel, m); return r.aviso ? null : r.q; } } : null}
                troca={troca} aoCancelarTroca={() => { setTroca(null); setPainel("elemento"); }}
                existentes={(selecionado && elementoPainel ? lancamentosDoPainel : (comparada ?? atual).lancamentos.filter((l) => l.item === "manual"))
                  .filter((l) => l.codigo).map((l) => ({ ref: l.codigo!, rotulo: l.nome }))}
                etapas={ETAPAS_DO_CATALOGO}
                aoLancar={(item, preco) => {
                  setPrecosExtras((anteriores) => ({ ...anteriores, [preco.codigo]: preco }));
                  registrarProjeto({ ...projeto, manuais: [...(projeto.manuais ?? []), item] });
                  if (item.elementoId) setDestaque([item.elementoId]);
                }}
              />
            )}

            {painel === "orcamento" && (
              <div className="mc-secao">
                {linhasOrcamento.length > 0 && (() => {
                  const porEtapa = etapas.map((et) => {
                    const ls = linhasOrcamento.filter((l) => l.etapa === et);
                    return { et, total: totalDe(ls), elementos: [...new Set(ls.flatMap((l) => l.elementos))] };
                  }).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);
                  const soma = porEtapa.reduce((t, x) => t + x.total, 0) || 1;
                  const maior = porEtapa[0]?.total || 1;
                  return (
                    <div className="mc-grafico" role="list" aria-label="Custo por etapa">
                      <div className="mc-grafico-topo"><span>Custo por etapa</span><b className="num">{moeda(soma)}</b></div>
                      {porEtapa.map((x) => {
                        const ativo = x.elementos.length > 0 && x.elementos.every((id) => destacados.has(id));
                        return (
                          <button key={x.et} type="button" role="listitem" className={`mc-barra-etapa ${ativo ? "ativo" : ""}`}
                            onClick={() => { setDestaque(ativo ? [] : x.elementos); setSelecionado(null); }} title="Mostrar na planta">
                            <span className="mc-barra-rotulo"><span>{x.et}</span><span className="num">{moeda(x.total)} · {Math.round((x.total / soma) * 100)}%</span></span>
                            <span className="mc-barra-trilho"><i style={{ width: `${Math.max(2, (x.total / maior) * 100)}%` }} /></span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
                {linhasOrcamento.length > 0 && (() => {
                  const ordemAndar = new Map(pavimentos.map((pv, k) => [pv.id, k]));
                  const andarDoEl = new Map(completo.elementos.map((e) => [e.id, ordemAndar.get(pavimentoDo(e)) ?? 0]));
                  const cr = cronogramaPorAndar((comparada ?? atual).lancamentos, precos, (id) => andarDoEl.get(id) ?? (ordemAndar.get(piso.id) ?? 0), pavimentos.map((pv) => pv.nome));
                  if (!cr.etapas.length) return null;
                  const total = Math.max(1, cr.prazo);
                  return (
                    <div className="mc-grafico mc-gantt" role="list" aria-label="Prazo estimado">
                      <div className="mc-grafico-topo"><span>{cr.semMaoDeObra ? "Prazo estimado parcial" : "Prazo estimado"}</span><b className="num">{cr.prazo} {cr.prazo === 1 ? "dia útil" : "dias úteis"}</b></div>
                      <p>Jornada de {cr.jornada} h. O cálculo considera os serviços da mesma etapa em paralelo.</p>
                      {cr.semMaoDeObra > 0 && <p>{cr.semMaoDeObra} serviço(s) sem duração calculada. Revise a mão de obra antes de assumir um prazo.</p>}
                      {cr.etapas.map((e) => {
                        const els = e.elementos;
                        const ativo = els.length > 0 && els.every((id) => destacados.has(id));
                        const dica = [
                          `${e.etapa}: dia ${e.inicio} ao ${e.termino}${e.critica ? " (caminho crítico)" : e.folga > 0 ? ` (folga de ${e.folga} dias)` : ""}`,
                          e.depende.length ? `Depois de: ${e.depende.join(", ")}` : "",
                          ...e.servicos.map((x) => x.dias == null ? `${x.nome}: sem mão de obra na composição` : `${x.nome}: ${n2(x.horas)} h de ${x.oficio?.toLowerCase() ?? "mão de obra"}, ${x.equipe} ${x.equipe === 1 ? "pessoa" : "pessoas"}, ${x.dias} ${x.dias === 1 ? "dia" : "dias"}`),
                        ].filter(Boolean).join("\n");
                        return (
                          <button key={e.etapa} type="button" role="listitem" className={`mc-barra-etapa ${ativo ? "ativo" : ""} ${e.critica ? "critica" : ""}`}
                            onClick={() => { setDestaque(ativo ? [] : els); setSelecionado(null); }} title={dica}>
                            <span className="mc-barra-rotulo"><span>{e.etapa}</span><span className="num">{e.dias ? `${e.dias} ${e.dias === 1 ? "dia" : "dias"} · dia ${e.inicio} a ${e.termino}` : "sem mão de obra"}</span></span>
                            <span className="mc-barra-trilho"><i style={{ marginLeft: `${((e.inicio - 1) / total) * 100}%`, width: `${Math.max(1.5, (e.dias / total) * 100)}%` }} /></span>
                          </button>
                        );
                      })}
                      <small className="mc-gantt-nota">Equipe sugerida por serviço e jornada de {cr.jornada} h. Em laranja escuro, o caminho crítico. Passe o mouse para ver a conta.</small>
                    </div>
                  );
                })()}
                {linhasOrcamento.length > 0 && <ResumoPorLocal custos={custos} destacados={destacados} aoDestacar={(ids) => { setDestaque(ids); setSelecionado(null); }} />}
                <p className="mc-nota">Preços com BDI de {n2(Number(bdi))}% ({origemBdi}). Clique numa etapa ou linha para ver de onde ela vem na planta.</p>
                {linhasOrcamento.length === 0 ? <p className="mc-vazio">Nada desenhado ainda.</p> : etapas.map((et) => (
                  <div key={et} className="mc-etapa">
                    <h4>{et}</h4>
                    {linhasOrcamento.filter((l) => l.etapa === et).map((l) => (
                      <button key={l.chave} type="button" className={`mc-linha ${l.elementos.some((x) => destacados.has(x)) ? "ativo" : ""}`}
                        onClick={() => { if (l.total == null) resolverPendencia(l.elementos); else { setDestaque(l.elementos); setSelecionado(null); } }} title={l.memorias.join("\n")}>
                        <span className="mc-linha-nome">{l.nome}{l.codigo && <small className="codigo"> {rotuloRef(l.codigo, fontePrincipal)}</small>}</span>
                        <span className="num">{fmtQ(l.quantidade, l.unidade)}</span>
                        <span className="num">{l.total != null ? moeda(l.total) : <span className="mc-precificar">Vincular composição</span>}</span>
                      </button>
                    ))}
                  </div>
                ))}
                {(projeto.manuais ?? []).some((m) => !m.elementoId) && (
                  <div className="mc-etapa">
                    <h4>Itens com quantidade informada</h4>
                    {(projeto.manuais ?? []).filter((m) => !m.elementoId).map((m) => (
                      <div key={m.id} className="mc-avulso">
                        <span>{m.nome} <small className="codigo">{rotuloRef(m.codigo, fontePrincipal)}</small></span>
                        <span className="num">{fmtQ(m.quantidade, m.unidade)}</span>
                        {!somenteLeitura && <button type="button" className="mc-cat-link" onClick={() => registrarProjeto({ ...projeto, manuais: (projeto.manuais ?? []).filter((x) => x.id !== m.id) })}>Retirar</button>}
                      </div>
                    ))}
                  </div>
                )}
                <div className="mc-total-linha"><span>{semComposicao.length ? "Subtotal dos itens com preço" : "Total"}</span><b className="num">{moeda(totalDe(linhasOrcamento))}</b></div>
                {semComposicao.length > 0 && <button type="button" className="mc-link-pendente" onClick={() => setPainel("avisos")}>+ {semComposicao.length} {semComposicao.length === 1 ? "serviço pendente" : "serviços pendentes"} de composição</button>}
                <ListaCompras estudoId={estudo.id} itens={linhasOrcamento} escolhidas={projeto.bases} fontePrincipal={fontePrincipal} salvo={salvo === "salvo"} />
                {estudo.orcamentoId && (
                  <p className="mc-nota">
                    Orçamento gerado: <Link href={`/orcamentos/${estudo.orcamentoId}`}>{String(estudo.orcamento?.numero ?? 0).padStart(3, "0")} v{estudo.orcamento?.versao}</Link>
                    {precisaGerar ? ". A planta mudou desde a última geração." : "."}
                  </p>
                )}
                {revisoes.length > 0 && (
                  <div className="mc-revisoes">
                    <h4>Revisões geradas</h4>
                    {revisoes.slice(0, 6).map((r) => (
                      <div key={r.revisao}><span>Revisão {r.revisao}</span><span className="num">{moeda(r.total)}</span><span className="num">{sinal(r2(totalConfirmado - r.total))}</span></div>
                    ))}
                  </div>
                )}
              </div>
            )}
  
            {painel === "avisos" && (
              <div className="mc-secao">
                {atual.avisos.length === 0 && semComposicao.length === 0 ? <p className="mc-vazio">Nenhuma pendência. Todos os serviços têm composição e preço.</p> : (
                  <>
                    {semComposicao.length > 0 && (
                      <>
                        <h4 className="mc-subtitulo">Serviços pendentes de composição ({semComposicao.length})</h4>
                        <p className="mc-nota">Não entram no subtotal. Clique para ver o elemento na planta e escolher a composição da base {base}.</p>
                        <ul className="mc-avisos">
                          {semComposicao.map((l) => (
                            <li key={l.chave}><button type="button" onClick={() => resolverPendencia(l.elementos)}>
                              <TriangleAlert /> <span><b>{l.nome}</b> · {fmtQ(l.quantidade, l.unidade)}{l.unidadeDiferente ? ` · a composição está em ${unidadeMedida(l.unidade)}` : ""}</span>
                            </button></li>
                          ))}
                        </ul>
                      </>
                    )}
                    {atual.avisos.length > 0 && (
                      <>
                        <h4 className="mc-subtitulo">Conferências do projeto ({atual.avisos.length})</h4>
                        <ul className="mc-avisos">
                          {atual.avisos.map((a, i) => (
                            <li key={i}><button type="button" onClick={() => { if (a.elementoId) resolverPendencia([a.elementoId]); }}><TriangleAlert /> {a.texto}</button></li>
                          ))}
                        </ul>
                      </>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          <div className="mc-total-rodape">
            {geoComparada && custoAcao !== 0 && ferramenta.tipo !== "item" && <small className={`mc-total-acao ${custoAcao > 0 ? "mais" : "menos"}`}>Esta ação: {sinal(custoAcao)}</small>}
            {semComposicao.length > 0 && (
              <button type="button" className="mc-total-pend" onClick={() => setPainel("avisos")} title="Ver os serviços que ainda não têm composição">
                {semComposicao.length} {semComposicao.length === 1 ? "serviço pendente" : "serviços pendentes"} de composição
              </button>
            )}
            <div className="mc-total-barra">
              <span><Layers aria-hidden="true" /> {semComposicao.length ? "Subtotal com preço" : "Total previsto"}</span>
              <b>{moeda(semComposicao.length ? totalConfirmado : totalPrevisto)}</b>
            </div>
          </div>
        </aside>
      </div>

      <section className="mc-catalogo-baixo" aria-label="Catálogo">
        <div className="mc-cb-topo">
          <b className="mc-cb-titulo"><Layers aria-hidden="true" /> Catálogo</b>
          <label className="mc-cb-busca"><Search aria-hidden="true" />
            <input value={busca} onChange={(e) => { setBusca(e.target.value); if (catalogoRecolhido) setCatalogoRecolhido(false); }} placeholder="Buscar material ou componente" aria-label="Buscar material ou componente" />
          </label>
          <div className="mc-cb-abas" role="tablist" aria-label="Grupos do catálogo">
            {categorias.map((c) => (
              <button key={c.nome} type="button" role="tab" aria-selected={!termo && categoriaVista?.nome === c.nome} className={!termo && categoriaVista?.nome === c.nome ? "ativo" : ""}
                onClick={() => { setBusca(""); setCategoriaAtiva(c.nome); setCatalogoRecolhido(false); }}>{c.nome}</button>
            ))}
          </div>
          <button type="button" className="mc-cb-recolher" onClick={() => setCatalogoRecolhido((v) => !v)} aria-expanded={!catalogoRecolhido}>
            {catalogoRecolhido ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}<span>{catalogoRecolhido ? "Abrir" : "Recolher"}</span>
          </button>
        </div>
        {!catalogoRecolhido && (
          <div className="mc-cb-corpo">
            <div className="mc-cb-cartoes">
              {termo && !resultadoBusca.length && <span className="mc-vazio-trilho">Nada em {frente.nome}.{buscaEmOutros.length > 0 && !somenteLeitura && <> Está em {buscaEmOutros.map((t, k) => <span key={t.id}>{k ? ", " : " "}<button type="button" className="botao-linha mc-link" onClick={() => adicionarFrente(t.id)}>{t.nome}</button></span>)}.</>}</span>}
              {(termo ? resultadoBusca : categoriaVista?.ferramentas ?? []).map((i) => (
                <button key={i.id} type="button" disabled={somenteLeitura}
                  className={`mc-cb-cartao ${(itemFerramenta?.id ?? escolhido) === i.id && !selecionado ? "ativo" : ""}`}
                  onClick={() => escolherNoCatalogo(i)} onDoubleClick={() => escolherItem(i)} title={`${i.nome}: clique para ver as propriedades`}>
                  {FOTO_FERRAMENTA[i.id] ? <span className="mc-cb-foto" style={{ backgroundImage: `url(${FOTO_FERRAMENTA[i.id]})` }} />
                    : <span className="mc-cb-foto sem"><Box aria-hidden="true" /></span>}
                  <span className="mc-cb-nome">{i.nome}</span>
                </button>
              ))}
            </div>
            {itemCatalogoAtual && !somenteLeitura && (
              <div className="mc-cb-acao">
                {opcaoRapida && (
                  <label className="mc-cb-opcao"><span className="so-leitor">{opcaoRapida.nome}</span>
                    <select value={String(propsDaFerramenta(itemCatalogoAtual)[opcaoRapida.chave])} aria-label={opcaoRapida.nome}
                      onChange={(e) => setPropsFerramenta((x) => ({ ...x, [itemCatalogoAtual.id]: { ...(x[itemCatalogoAtual.id] ?? {}), [opcaoRapida.chave]: e.target.value } }))}>
                      {opcaoRapida.opcoes!.map((o) => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
                    </select>
                  </label>
                )}
                {itemFerramenta
                  ? <button type="button" className="botao botao-neutro mc-cb-posicionar" onClick={cancelarColocacao}><X aria-hidden="true" /> Cancelar</button>
                  : <button type="button" className="botao botao-primario mc-cb-posicionar" onClick={() => escolherItem(itemCatalogoAtual)}>Posicionar na planta</button>}
              </div>
            )}
          </div>
        )}
      </section>

      <nav className="mc-barra" aria-label="Ferramentas">
        <button type="button" className={gaveta === "catalogo" ? "ativo" : ""} onClick={() => setGaveta((g) => (g === "catalogo" ? null : "catalogo"))}><LayoutGrid /><span>{itemFerramenta ? itemFerramenta.nome.split(" ")[0] : "Catálogo"}</span></button>
        <button type="button" className={ferramenta.tipo === "selecionar" ? "ativo" : ""} onClick={() => { setFerramenta({ tipo: "selecionar" }); setGesto(null); }}><MousePointer2 /><span>Selecionar</span></button>
        <button type="button" className={modoVista === "3d" ? "ativo" : ""} onClick={() => { if (modoVista === "planta") { setGesto(null); setFerramenta({ tipo: "selecionar" }); } setModoVista(modoVista === "3d" ? "planta" : "3d"); }}><Box /><span>{modoVista === "3d" ? "Planta" : "3D"}</span></button>
        <button type="button" className={gaveta === "painel" ? "ativo" : ""} onClick={() => setGaveta((g) => (g === "painel" ? null : "painel"))}><PanelRight /><span>{comPreco || !semComposicao.length ? moeda(totalPrevisto) : `${semComposicao.length} pendentes`}</span></button>
      </nav>

      <Prancha geo={geoVista} estudo={pavimentos.length > 1 ? { ...estudo, nome: `${estudo.nome} · ${piso.nome}` } : estudo} reforma={reforma} base={base} revisao={revisao} orgao={orgao} autor={autor} />

      {importarDxf && podeEditar && <ImportarDxf
        pavimentos={pavimentos} arquivoInicial={importarDxf instanceof File ? importarDxf : undefined} limite={Math.max(0, 3000 - projeto.elementos.length)} podePiso={CATALOGO.some((item) => item.id === "piso" && item.tipos.includes(estudo.tipo))}
        aoFechar={() => setImportarDxf(false)}
        aoImportar={(elementos, novos) => {
          const terreno = { ...projeto.terreno };
          if (!terreno.contorno) for (const el of elementos) for (const [x, y] of el.pontos ?? []) {
            terreno.largura = Math.max(terreno.largura, Math.ceil(x + 1));
            terreno.profundidade = Math.max(terreno.profundidade, Math.ceil(y + 1));
          }
          registrarProjeto({ ...projeto, terreno, ...(novos.length ? { pavimentos: [...pavimentos, ...novos] } : {}), elementos: [...projeto.elementos, ...elementos] });
          setPisoId(elementos[0].pavimentoId ?? TERREO.id);
          setImportarDxf(false);
          const andares = new Set(elementos.map((e) => e.pavimentoId)).size;
          setAvisoDesenho(`${elementos.length} ${elementos.length === 1 ? "elemento inserido" : "elementos inseridos"} em ${andares} ${andares === 1 ? "andar" : "andares"}${novos.length ? ` (${novos.map((p) => p.nome).join(", ")} ${novos.length === 1 ? "criado" : "criados"})` : ""}.`);
          setModoVista("planta");
          setAEnquadrar(elementos.map((e) => e.id));
        }}
      />}
      {importar && (
        <ImportarPlanta
          key={importar.importacaoId ?? "novo"}
          estudoId={estudo.id} tipoEstudo={estudo.tipo} podeEditar={podeEditar}
          pavimentos={pavimentos.map((p) => ({ id: p.id, nome: p.nome }))} pavimentoAtual={piso.id}
          revisaoAtual={async () => ((await descarregar()) ? revisaoRef.current : null)}
          aoAplicar={aplicouPlanta}
          aoFechar={() => setImportar(null)}
          aoEscolherDxf={podeEditar ? (f) => { setImportar(null); setImportarDxf(f); } : undefined}
          abrir={importar.importacaoId ? { importacaoId: importar.importacaoId, candidato: importar.candidato, folha: importar.folha } : null}
        />
      )}
      {copiaAndar && (() => {
        const lista = gruposDoPavimento(copiaAndar.origem);
        const total = lista.filter((g) => copiaAndar.grupos.includes(g.grupo)).reduce((t, g) => t + g.n, 0);
        return (
          <div className="mc-modal" role="dialog" aria-modal="true" aria-label="Novo andar com cópia">
            <div className="mc-modal-caixa mc-copia-andar">
              <div className="mc-modal-cabeca">
                <h2>Novo andar: o que copiar</h2>
                <button type="button" className="mc-icone" onClick={() => setCopiaAndar(null)} aria-label="Fechar"><X /></button>
              </div>
              <label className="mc-props"><span>Copiar de</span>
                <select value={copiaAndar.origem} onChange={(e) => setCopiaAndar({ origem: e.target.value, grupos: gruposDoPavimento(e.target.value).map((g) => g.grupo).filter((g) => !SO_NO_CHAO.has(g)) })}>
                  {pavimentos.map((p) => <option key={p.id} value={p.id}>{p.nome} · cota {n2(p.cota)} m</option>)}
                </select></label>
              {lista.length ? <div className="mc-copia-grupos">
                {lista.map((g) => (
                  <label key={g.grupo}><input type="checkbox" checked={copiaAndar.grupos.includes(g.grupo)}
                    onChange={(e) => setCopiaAndar({ ...copiaAndar, grupos: e.target.checked ? [...copiaAndar.grupos, g.grupo] : copiaAndar.grupos.filter((x) => x !== g.grupo) })} />
                    <span>{g.grupo}</span><small>{g.n}</small></label>
                ))}
              </div> : <p className="mc-nota">Este andar ainda não tem elementos.</p>}
              <p className="mc-nota">Portas e janelas só vão junto com as paredes onde estão. O novo andar fica em cima de {pavimentos[pavimentos.length - 1].nome}.</p>
              <div className="mc-pendente-acoes">
                <button type="button" className="botao botao-neutro mc-botao" onClick={() => setCopiaAndar(null)}>Cancelar</button>
                <button type="button" className="botao botao-primario mc-botao" disabled={!total} onClick={() => { criarPavimento(true, copiaAndar); setCopiaAndar(null); }}>Criar andar com {total} elementos</button>
              </div>
            </div>
          </div>
        );
      })()}
      {gerando && (
        <div className="mc-modal" role="dialog" aria-modal="true" aria-label="Conferir e gerar orçamento">
          <div className="mc-modal-caixa">
            <div className="mc-modal-cabeca">
              <h2>Conferir antes de levar para a planilha</h2>
              <button type="button" className="mc-icone" onClick={() => setGerando(null)} aria-label="Fechar"><X /></button>
            </div>
            {gerando.erro && <div className="aviso aviso-erro">{gerando.erro}</div>}
            {gerando.carregando && !gerando.plano && <p>Conferindo…</p>}
            {gerando.resultado ? (
              <div className="mc-resultado">
                <p><b>Orçamento atualizado.</b> {gerando.resultado.criados} itens incluídos, {gerando.resultado.atualizados} atualizados, {gerando.resultado.removidos} retirados.
                  {gerando.resultado.novaVersao && " Como o orçamento estava aprovado, as mudanças entraram numa nova versão para revisão."}
                  {gerando.resultado.conflitos > 0 && ` ${gerando.resultado.conflitos} itens alterados no orçamento foram mantidos como estavam.`}
                  </p>
                <div className="mc-pendente-acoes">
                  <button type="button" className="botao botao-neutro mc-botao" onClick={() => { setGerando(null); location.reload(); }}>Voltar à planta</button>
                  <Link href={`/orcamentos/${gerando.resultado.orcamentoId}`} className="botao botao-primario mc-botao">Abrir orçamento</Link>
                </div>
              </div>
            ) : gerando.plano && (
              <>
                <p className="mc-nota">
                  {gerando.plano.orcamento
                    ? gerando.plano.revisaoDeAprovado ? "O orçamento ligado a esta planta está aprovado. As mudanças entram numa nova versão, como proposta de revisão." : `Atualiza o orçamento ${String(gerando.plano.orcamento.numero).padStart(3, "0")} v${gerando.plano.orcamento.versao}. Itens lançados à mão continuam como estão.`
                    : "Cria o orçamento com os serviços abaixo, na base e com o BDI mostrados."}
                </p>
                {!estudo.obra && (
                  <label className="mc-props mc-obra">
                    <span>Obra</span>
                    <select value={gerando.obraId} onChange={(e) => setGerando({ ...gerando, obraId: e.target.value })}>
                      <option value="">Criar obra nova “{estudo.nome}” (em estudo)</option>
                      {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
                    </select>
                  </label>
                )}
                <div className="mc-plano">
                  <table className="tabela tabela-compacta">
                    <thead><tr><th>O que acontece</th><th>Serviço</th><th className="num">Antes</th><th className="num">Depois</th><th className="num">Total</th></tr></thead>
                    <tbody>
                      {gerando.plano.acoes.map((a) => (
                        <tr key={a.chave}>
                          <td><span className={`mc-selo ${a.tipo}`}>{ROTULO_ACAO[a.tipo]}</span>{a.motivo && <small className="mc-memoria">{a.motivo}</small>}</td>
                          <td>{a.codigo && <small className="codigo">{a.codigo} </small>}{a.nome}<small className="mc-memoria">{a.etapa}</small></td>
                          <td className="num">{a.antes != null ? n2(a.antes) : "—"}</td>
                          <td className="num">{a.depois != null ? n2(a.depois) : "—"}</td>
                          <td className="num">{a.total != null ? moeda(a.total) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {gerando.plano.acoes.some((a) => a.tipo === "precificar") && <p role="status">Abra Pendências e vincule as composições que faltam para liberar a geração.</p>}
                {atual.avisos.some((a) => a.aConfirmar) && (
                  <div className="aviso mc-aguardando" role="status">
                    <b>Fora desta geração até a confirmação:</b>
                    <ul>{atual.avisos.filter((a) => a.aConfirmar).map((a, i) => <li key={i}>{a.texto}</li>)}</ul>
                  </div>
                )}
                <div className="mc-total-linha"><span>{gerando.plano.acoes.some((a) => a.tipo === "precificar") ? "Subtotal com preço" : "Total da planta"}</span><b className="num">{moeda(gerando.plano.total)}</b></div>
                <div className="mc-pendente-acoes">
                  <button type="button" className="botao botao-neutro mc-botao" onClick={() => setGerando(null)}>Voltar</button>
                  <button type="button" className="botao botao-primario mc-botao" disabled={gerando.carregando || gerando.plano.acoes.some((a) => a.tipo === "precificar") || !gerando.plano.acoes.some((a) => ["criar", "atualizar", "remover"].includes(a.tipo))} onClick={gerar}>
                    {gerando.carregando ? "Gerando…" : gerando.plano.orcamento ? "Atualizar orçamento" : "Gerar orçamento"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
  // Tela inteira de aplicativo, acima do menu do sistema (fora de qualquer caixa com transformação).
  return noCliente ? createPortal(ui, document.body) : ui;
}

const nada = () => () => {};
const ROTULO_ACAO: Record<PlanoGeracao["acoes"][number]["tipo"], string> = {
  criar: "Incluir", atualizar: "Atualizar", manter: "Sem mudança", remover: "Retirar", conflito: "Mantido (alterado à mão)", precificar: "Vincular composição",
};

// ------------------------------------------------------------------ peças do desenho
function alcaDaCurva(t: Trecho): Ponto {
  const c = distancia(t.a, t.b) || 1;
  const n: Ponto = [-(t.b[1] - t.a[1]) / c, (t.b[0] - t.a[0]) / c];
  return [(t.a[0] + t.b[0]) / 2 + n[0] * t.flecha, (t.a[1] + t.b[1]) / 2 + n[1] * t.flecha];
}

function posicaoDoEncaixe(geo: Geometria, el: Elemento) {
  const host = geo.elementos.find((x) => x.id === el.hospedeiro);
  if (!host) return null;
  return pontoNaPosicao(trechosDe(host), el.posicao ?? 0);
}

/** Cota do trecho em andamento: reta com traço oblíquo; arco com raio e comprimento desenvolvido. */
function Cota({ t, k }: { t: Trecho; k: number }) {
  const L = distancia(t.a, t.b);
  if (L < 0.05) return null;
  const arco = arcoDoTrecho(t);
  if (!arco) return <CotaLinear a={t.a} b={t.b} u={1 / k} deslocamento={-22} cor="var(--laranja-escuro)" />;
  const meio = alcaDaCurva(t);
  let ang = (Math.atan2(t.b[1] - t.a[1], t.b[0] - t.a[0]) * 180) / Math.PI;
  if (ang > 90 || ang < -90) ang += 180;
  return (
    <text x={meio[0]} y={meio[1]} style={{ fontSize: 12 / k }} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${ang} ${meio[0]} ${meio[1]})`} className="mc-cota-texto" paintOrder="stroke" strokeWidth={3 / k}>
      {n2(arco.raio * arco.angulo)} m · R {n2(arco.raio)}
    </text>
  );
}

/** Rosa do norte (NBR 6492: norte verdadeiro em todas as plantas). */
function Norte({ graus }: { graus: number }) {
  return (
    <svg className="mc-norte" viewBox="-24 -24 48 48" aria-label={`Norte a ${graus}°`} role="img">
      <circle r={17} fill="var(--cartao)" stroke="var(--mc-tinta)" strokeWidth={1} />
      <g transform={`rotate(${graus})`}>
        <path d="M 0 -15 L 6 8 L 0 4 L -6 8 Z" fill="var(--mc-tinta)" />
        <path d="M 0 -15 L 0 4 L -6 8 Z" fill="var(--cartao)" stroke="var(--mc-tinta)" strokeWidth={0.8} />
        <text x={0} y={-18.5} textAnchor="middle" style={{ fontSize: 8, fontWeight: 800 }} fill="var(--mc-tinta)">N</text>
      </g>
    </svg>
  );
}

/** Escala gráfica que acompanha a aproximação, com a escala numérica equivalente na tela. */
function EscalaGrafica({ k }: { k: number }) {
  const alvo = 120 / k; // ~120 px
  const passos = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
  const total = passos.reduce((m, p) => (Math.abs(p - alvo) < Math.abs(m - alvo) ? p : m), 1);
  const px = total * k;
  const { usual } = escalaDaTela(k);
  return (
    <div className="mc-escala" aria-label={`Escala aproximada 1:${usual}`}>
      <svg width={px + 2} height={14} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <rect key={i} x={1 + (i * px) / 4} y={3} width={px / 4} height={5} fill={i % 2 ? "var(--cartao)" : "var(--mc-tinta)"} stroke="var(--mc-tinta)" strokeWidth={0.8} />)}
      </svg>
      <span>0</span><span style={{ left: px }}>{n2(total).replace(",00", "")} m</span>
      <small>≈ 1:{usual} na tela</small>
    </div>
  );
}

function Diferenca({ antes, depois }: { antes: Linha[]; depois: Linha[] }) {
  const chaves = [...new Set([...antes.map((l) => l.chave), ...depois.map((l) => l.chave)])];
  const linhas = chaves.map((c) => {
    const a = antes.find((l) => l.chave === c), d = depois.find((l) => l.chave === c);
    const l = d ?? a!;
    return { chave: c, nome: l.nome, unidade: l.unidade, qa: a?.quantidade ?? 0, qd: d?.quantidade ?? 0, va: a?.total ?? 0, vd: d?.total ?? 0 };
  }).filter((x) => Math.abs(x.qa - x.qd) > 0.004 || Math.abs(x.va - x.vd) > 0.004)
    // O que mais pesa primeiro: a causa da mudança aparece no topo.
    .sort((x, y) => Math.abs(y.vd - y.va) - Math.abs(x.vd - x.va));
  if (!linhas.length) return <p className="mc-vazio">Sem mudança nas quantidades.</p>;
  return (
    <table className="mc-dif">
      <thead><tr><th>Serviço</th><th className="num">Antes</th><th className="num">Depois</th><th className="num">Valor</th></tr></thead>
      <tbody>
        {linhas.map((x) => (
          <tr key={x.chave}><td>{x.nome}</td><td className="num">{n2(x.qa)}</td><td className="num">{fmtQ(x.qd, x.unidade)}</td><td className={`num ${x.vd > x.va ? "mais" : "menos"}`}>{sinal(r2(x.vd - x.va))}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

function CampoNumero({ valor, aoMudar, min, max, disabled }: { valor: number; aoMudar: (v: number) => void; min?: number; max?: number; disabled?: boolean }) {
  const [texto, setTexto] = useState(n2(valor));
  const aplicar = () => {
    const v = numeroDigitado(texto);
    if (!Number.isFinite(v) || (min != null && v < min) || (max != null && v > max)) { setTexto(n2(valor)); return; }
    if (Math.abs(v - valor) > 1e-9) aoMudar(v);
  };
  return <input disabled={disabled} inputMode="decimal" value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={aplicar} onKeyDown={(e) => { if (e.key === "Enter") aplicar(); }} />;
}
function CampoTexto({ valor, aoMudar, disabled }: { valor: string; aoMudar: (v: string) => void; disabled?: boolean }) {
  const [texto, setTexto] = useState(valor);
  return <input disabled={disabled} value={texto} maxLength={80} onChange={(e) => setTexto(e.target.value)} onBlur={() => { if (texto.trim() !== valor) aoMudar(texto.trim()); }} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}


function VincularPreco({ estudoId, servico, escolhidas, aoVincular }: { estudoId: string; servico: Lancamento; escolhidas?: BasesDoEstudo; aoVincular: (p: Preco) => void }) {
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [preco, setPreco] = useState<Preco | null>(null);
  const consultar = async () => {
    setOcupado(true);
    setErro("");
    setPreco(null);
    try {
      const r = await acaoConsultarPreco(estudoId, codigo.trim(), servico.unidade, escolhidas);
      if ("preco" in r && r.preco) setPreco(r.preco);
      else if ("erro" in r) setErro(r.erro ?? "Composição indisponível.");
    } catch {
      setErro("Falha ao consultar a base. Tente novamente.");
    } finally {
      setOcupado(false);
    }
  };
  return (
    <div className="mc-vincular-preco">
      <label>Código (SINAPI, ou sicro:código, sco:código)
        <input value={codigo} maxLength={60} disabled={ocupado} onChange={(evento) => { setCodigo(evento.target.value); setPreco(null); }} />
      </label>
      <button type="button" className="botao botao-neutro" onClick={consultar} disabled={ocupado || !codigo.trim()}>{ocupado ? "Consultando…" : "Consultar"}</button>
      {erro && <small role="alert">{erro}</small>}
      {preco && <><small>{preco.descricao} · {moeda(preco.unitario ?? 0)} / {preco.unidade}</small>
        <button type="button" className="botao botao-neutro" onClick={() => aoVincular(preco)}>Usar composição</button></>}
    </div>
  );
}
