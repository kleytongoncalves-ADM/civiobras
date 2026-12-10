"use client";
/**
 * Anexar planta: escolhe o PDF, lê com o leitor geral, mostra a mesa de conferência (prancha original
 * com o traçado reconhecido por cima) e aplica ao estudo. Também reabre uma planta já anexada
 * ("Retomar conferência" e "Ver origem" a partir de um elemento do desenho).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { AlertTriangle, Check, FileUp, Minus, PenLine, Plus, Ruler, Undo2, X } from "lucide-react";
import type { Importacao, LeituraDoArquivo } from "@/servicos/plantas-importadas";
import { ROTULO_SITUACAO_IMPORTACAO } from "@/servicos/plantas-importadas-rotulos";
import { catalogoDoTipo, type TipoEstudo } from "@/servicos/planta/catalogo";
import type { Geometria } from "@/servicos/planta/quantitativos";
import { reconhecer, type Leitura, type P } from "@/servicos/planta/leitura-pdf/reconhecer";
import type { FolhaPdf } from "@/servicos/planta/leitura-pdf/extrair";
import { acaoAplicarPlanta, acaoGuardarPdf, acaoListarPlantas, acaoObterPlanta, acaoRegistrarPlanta, acaoSubstituirLeitura } from "../acoes-planta";
import { elementosDaLeitura, itemSugerido, itensDoLevantamento, origemDoElemento, type ResumoAplicacao } from "@/servicos/planta/leitura-pdf/converter";
import { abrirPdf, desenharFolha, hashDoArquivo, lerFolhas } from "./lerPdf";

const LIMITE = 40 * 1024 * 1024;
const PARTE = 4 * 1024 * 1024;
const fmt = (v: number, c = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: c, maximumFractionDigits: c });
const pct = (v: number) => `${v > 0 ? "+" : ""}${fmt(v * 100, 1)}%`;
const TIPO_COTA: Record<string, string> = { livre: "Livre", eixo: "Eixo", externa: "Externa", extensao: "Extensão", linha: "Linha de cota" };
const SITUACAO_COTA: Record<string, string> = { confere: "Confere", pequena: "Pequena diferença", diverge: "Diverge", "sem-associacao": "Sem trecho no desenho" };

type Aberta = { id: string; jaExistia: boolean; situacao: Importacao["situacao"]; resumo: ResumoAplicacao | null; aplicadoEm: Date | null; aplicada: boolean; folhasAplicadas: number[] };
type Aba = "resumo" | "escala" | "elementos" | "levantamento" | "areas" | "pendencias" | "folhas";
const SITUACAO_LIDA: Record<string, string> = { existente: "existente", executar: "a executar", remover: "a remover", substituir: "a substituir" };
/** Itens do catálogo que podem receber cada tipo de peça do levantamento. */
const DESENHO_COMPATIVEL = { area: ["area"], trecho: ["linha", "percurso"], simbolo: ["ponto"] } as const;

const temDesenho = (l: Leitura) => l.paredes.length > 0 || (!!l.levantamento && l.levantamento.areas.length + l.levantamento.trechos.length + l.levantamento.simbolos.length > 0);

export type ResultadoAplicacao = { revisao: number; geometria: Geometria; resumo: ResumoAplicacao };

export function ImportarPlanta({ estudoId, tipoEstudo, podeEditar, pavimentos, pavimentoAtual, revisaoAtual, aoAplicar, aoFechar, aoEscolherDxf, abrir }: {
  estudoId: string; tipoEstudo: TipoEstudo; podeEditar: boolean; pavimentos: { id: string; nome: string }[]; pavimentoAtual: string;
  revisaoAtual: () => Promise<number | null>;
  aoAplicar: (r: ResultadoAplicacao, verResultado: boolean) => void;
  aoFechar: () => void;
  /** Desenho do AutoCAD escolhido aqui: segue para a importação do DXF. */
  aoEscolherDxf?: (f: File) => void;
  abrir?: { importacaoId: string; candidato?: string; folha?: number } | null;
}) {
  const [lista, setLista] = useState<Importacao[] | null>(null);
  const [etapa, setEtapa] = useState<"inicio" | "lendo" | "conferencia">("inicio");
  const [progresso, setProgresso] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [arquivo, setArquivo] = useState<{ nome: string; tamanho: number; hash: string } | null>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [folhasPdf, setFolhasPdf] = useState<FolhaPdf[]>([]);
  const [leituras, setLeituras] = useState<Leitura[]>([]);
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [folhaIdx, setFolhaIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [opacidade, setOpacidade] = useState(0.75);
  const [camadas, setCamadas] = useState({ paredes: true, aberturas: true, ambientes: true, cotas: true, pecas: true, levantamento: true });
  const [sel, setSel] = useState<string | null>(abrir?.candidato ?? null);
  const [excluir, setExcluir] = useState<Set<string>>(new Set());
  const [altura, setAltura] = useState("");
  const [material, setMaterial] = useState<"" | "bloco" | "drywall">("");
  const [pavimentoId, setPavimentoId] = useState(pavimentoAtual);
  // Reforma e manutenção: a planta costuma mostrar o que já existe.
  const [existente, setExistente] = useState(tipoEstudo === "reforma" || tipoEstudo === "manutencao");
  const [mapa, setMapa] = useState<Record<string, string>>({});
  const [aba, setAba] = useState<Aba>(abrir?.candidato ? "elementos" : "resumo");
  const [calib, setCalib] = useState<{ pontos: P[]; distancia: string } | null>(null);
  // "Fechar ambiente": linha traçada com dois cliques onde falta a divisória.
  const [fechar, setFechar] = useState<P[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [resultado, setResultado] = useState<ResultadoAplicacao | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const mesaRef = useRef<HTMLDivElement>(null);
  const leitura = leituras[folhaIdx];
  const estaAplicada = !!aberta?.folhasAplicadas.includes(folhaIdx);
  const folha = folhasPdf[folhaIdx];

  const carregarLista = useCallback(async () => {
    const r = await acaoListarPlantas(estudoId);
    if ("lista" in r && r.lista) setLista(r.lista); else setErro(("erro" in r && r.erro) || "Não foi possível listar as plantas.");
  }, [estudoId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega a lista do servidor ao abrir
  useEffect(() => { void carregarLista(); }, [carregarLista]);

  // Ajusta o zoom para a folha caber na mesa.
  const ajustar = useCallback(() => {
    if (!leitura || !mesaRef.current) return;
    const r = mesaRef.current.getBoundingClientRect();
    setZoom(Math.max(0.3, Math.min(4, Math.min((r.width - 24) / leitura.folha.largura, (r.height - 24) / leitura.folha.altura))));
  }, [leitura]);
  useEffect(() => { if (etapa === "conferencia") requestAnimationFrame(ajustar); }, [etapa, folhaIdx, ajustar]);

  useEffect(() => {
    if (!doc || !canvasRef.current || etapa !== "conferencia") return;
    const d = desenharFolha(doc, folhaIdx + 1, canvasRef.current, zoom);
    d.pronto.catch(() => setAviso("Não foi possível desenhar a folha original."));
    return () => d.cancelar();
  }, [doc, folhaIdx, zoom, etapa]);

  const abrirExistente = useCallback(async (id: string, jaExistia = false) => {
    setErro(""); setEtapa("lendo"); setProgresso("Abrindo a planta anexada…");
    const r = await acaoObterPlanta(id);
    if (!("importacao" in r) || !r.importacao) { setErro(("erro" in r && r.erro) || "Planta não encontrada."); setEtapa("inicio"); return; }
    const imp = r.importacao;
    const leit = (imp.leitura as LeituraDoArquivo).folhas;
    setLeituras(leit);
    setArquivo({ nome: imp.arquivo, tamanho: imp.tamanho, hash: imp.hash });
    setAberta({ id: imp.id, jaExistia, situacao: imp.situacao, resumo: imp.resumo, aplicadoEm: imp.aplicadoEm, aplicada: imp.elementosAplicados.length > 0,
      folhasAplicadas: [...new Set(imp.elementosAplicados.map((x) => origemDoElemento(x)?.folha ?? 0))] });
    setFolhaIdx(abrir?.folha ?? imp.decisoes.folha ?? Math.max(0, leit.findIndex(temDesenho)));
    if (!abrir?.candidato && !leit[imp.decisoes.folha ?? 0]?.paredes.length && leit.some((f) => f.levantamento)) setAba("levantamento");
    setExcluir(new Set(imp.decisoes.excluir ?? []));
    setAltura(imp.decisoes.alturaParedes ? String(imp.decisoes.alturaParedes).replace(".", ",") : "");
    setMaterial(imp.decisoes.materialParedes ?? "");
    setMapa(imp.decisoes.mapa ?? {});
    if (imp.decisoes.pavimentoId) setPavimentoId(imp.decisoes.pavimentoId);
    // Busca o original para mostrar por baixo do traçado.
    if (imp.partes > 0) {
      try {
        const partes = await Promise.all(Array.from({ length: imp.partes }, (_, i) => fetch(`/estudos/${estudoId}/planta/${imp.id}?parte=${i}`).then((x) => { if (!x.ok) throw new Error(); return x.arrayBuffer(); })));
        const bytes = new Uint8Array(partes.reduce((s, p) => s + p.byteLength, 0));
        let o = 0;
        for (const p of partes) { bytes.set(new Uint8Array(p), o); o += p.byteLength; }
        const d = await abrirPdf(bytes.buffer);
        setDoc(d);
        setProgresso("Lendo os traços do original…");
        const lidas = await lerFolhas(d, (n, t, e) => e && setProgresso(`Relendo a folha escaneada ${n} de ${t}: ${e}…`));
        setFolhasPdf(lidas.map((x) => x.folha));
      } catch { setAviso("O original não pôde ser carregado. A conferência mostra só o traçado reconhecido."); }
    } else setAviso("O original deste PDF não foi guardado (armazenamento de arquivos desligado). A conferência mostra só o traçado reconhecido.");
    setEtapa("conferencia");
  }, [estudoId, abrir?.folha, abrir?.candidato]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- abre a planta pedida ao montar
  useEffect(() => { if (abrir?.importacaoId) void abrirExistente(abrir.importacaoId); }, [abrir?.importacaoId, abrirExistente]);

  async function escolher(f: File) {
    setErro(""); setAviso(""); setResultado(null);
    if (/\.(dxf|dwg)$/i.test(f.name) && aoEscolherDxf) { aoEscolherDxf(f); return; }
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") { setErro(aoEscolherDxf ? "Escolha a planta em PDF ou o desenho do AutoCAD em DXF." : "Escolha um arquivo PDF."); return; }
    if (f.size > LIMITE) { setErro("O PDF passa de 40 MB. Divida as pranchas em arquivos menores."); return; }
    setEtapa("lendo"); setProgresso("Abrindo o PDF…");
    try {
      const bytes = await f.arrayBuffer();
      const hash = await hashDoArquivo(bytes);
      const d = await abrirPdf(bytes);
      const lidas = await lerFolhas(d, (n, t, e) => setProgresso(e ? `Folha ${n} de ${t} escaneada: ${e}…` : `Lendo a folha ${n} de ${t}…`));
      setProgresso("Guardando a leitura…");
      const reg = await acaoRegistrarPlanta(estudoId, { arquivo: f.name, hash, tamanho: f.size, paginas: d.numPages, leitura: { folhas: lidas.map((x) => x.leitura) } });
      if (!("id" in reg) || !reg.id) throw new Error(("erro" in reg && reg.erro) || "Não foi possível registrar a planta.");
      if (reg.jaExistia) {
        setAviso("Este arquivo já foi anexado a este estudo. Abrimos a conferência que já existe, com as decisões guardadas.");
        await abrirExistente(reg.id, true);
        setAviso("Este arquivo já foi anexado a este estudo. Abrimos a conferência que já existe, com as decisões guardadas.");
        return;
      }
      if (reg.guardarPdf) {
        const total = Math.ceil(f.size / PARTE);
        for (let i = 0; i < total; i++) {
          setProgresso(`Guardando o original (${i + 1} de ${total})…`);
          const fd = new FormData();
          fd.set("parte", new Blob([bytes.slice(i * PARTE, (i + 1) * PARTE)], { type: "application/pdf" }));
          const g = await acaoGuardarPdf(reg.id, i, total, fd);
          if (g.erro) throw new Error(g.erro);
        }
      }
      setDoc(d);
      setArquivo({ nome: f.name, tamanho: f.size, hash });
      setFolhasPdf(lidas.map((x) => x.folha));
      setLeituras(lidas.map((x) => x.leitura));
      const primeira = Math.max(0, lidas.findIndex((x) => temDesenho(x.leitura)));
      setFolhaIdx(primeira);
      setAba(!lidas[primeira]?.leitura.paredes.length && lidas[primeira]?.leitura.levantamento ? "levantamento" : "resumo");
      setAberta({ id: reg.id, jaExistia: false, situacao: "aguardando_revisao", resumo: null, aplicadoEm: null, aplicada: false, folhasAplicadas: [] });
      setExcluir(new Set()); setAltura(""); setMaterial(""); setMapa({});
      setEtapa("conferencia");
      void carregarLista();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ler o PDF.");
      setEtapa("inicio");
    }
  }

  const s = leitura?.escala.ptPorMetro ?? null;
  const pt = (p: P): [number, number] => (s ? [p[0] * s, p[1] * s] : p);

  async function aplicar() {
    if (!aberta || !leitura) return;
    setOcupado(true); setErro("");
    try {
      const revisao = await revisaoAtual();
      if (revisao == null) throw new Error("Não foi possível salvar o desenho antes de aplicar. Tente de novo.");
      const alt = Number(altura.replace(",", "."));
      const r = await acaoAplicarPlanta(aberta.id, revisao, {
        folha: folhaIdx, excluir: [...excluir], pavimentoId, situacao: existente && !legendaDefineSituacao ? "existente" : undefined, mapa: mapaDaFolha,
        alturaParedes: altura && alt >= 2 && alt <= 12 ? alt : undefined, materialParedes: material || undefined,
      });
      if ("erro" in r && r.erro) throw new Error(r.erro);
      const ok = r as ResultadoAplicacao;
      setResultado(ok);
      setAberta({ ...aberta, situacao: excluir.size ? "parcialmente_aplicado" : "aplicado", resumo: ok.resumo, aplicada: true, aplicadoEm: new Date(), folhasAplicadas: [...new Set([...aberta.folhasAplicadas, folhaIdx])] });
      aoAplicar(ok, false);
      void carregarLista();
    } catch (e) { setErro(e instanceof Error ? e.message : "Não foi possível aplicar a planta."); }
    setOcupado(false);
  }

  // Calibração por dois pontos: clique na folha.
  function cliqueNaFolha(ev: React.MouseEvent<SVGSVGElement>) {
    if (!svgRef.current || !leitura || (!calib && !fechar)) return;
    const r = svgRef.current.getBoundingClientRect();
    const p: P = [((ev.clientX - r.left) / r.width) * leitura.folha.largura, ((ev.clientY - r.top) / r.height) * leitura.folha.altura];
    if (fechar) {
      if (fechar.length === 0) { setFechar([p]); return; }
      setFechar([]);
      void lerDeNovo({ limites: [...(leitura.ajustes?.limites ?? []), [fechar[0], p]] });
      return;
    }
    if (!calib || calib.pontos.length >= 2) return;
    setCalib({ ...calib, pontos: [...calib.pontos, p] });
  }
  // Lê a folha de novo com os ajustes da conferência (escala e limites) e guarda a nova leitura.
  async function lerDeNovo(mudar: { ptPorMetro?: number; limites?: [P, P][] }) {
    if (!folha || !aberta || !leitura) return false;
    const ajustes = { ...leitura.ajustes, ...mudar };
    if (!ajustes.limites?.length) delete ajustes.limites;
    const nova = reconhecer(folha, ajustes);
    const todas = leituras.map((l, i) => (i === folhaIdx ? nova : l));
    const r = await acaoSubstituirLeitura(aberta.id, { folhas: todas });
    if (r.erro) { setErro(r.erro); return false; }
    setLeituras(todas); setErro("");
    return true;
  }
  async function confirmarCalibracao() {
    if (!calib || calib.pontos.length < 2 || !folha || !aberta) return;
    const dReal = Number(calib.distancia.replace(",", "."));
    if (!(dReal > 0)) { setErro("Informe a distância real em metros."); return; }
    const dPt = Math.hypot(calib.pontos[1][0] - calib.pontos[0][0], calib.pontos[1][1] - calib.pontos[0][1]);
    if (await lerDeNovo({ ptPorMetro: dPt / dReal })) setCalib(null);
  }

  const alternar = (id: string) => setExcluir((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const contagem = useMemo(() => {
    if (!leitura) return null;
    const conta = (ids: string[]) => ids.filter((i) => !excluir.has(i)).length;
    return {
      paredes: conta(leitura.paredes.map((p) => p.id)), portas: conta(leitura.aberturas.filter((a) => a.tipo === "porta").map((a) => a.id)),
      janelas: conta(leitura.aberturas.filter((a) => a.tipo === "janela").map((a) => a.id)), ambientes: conta(leitura.ambientes.map((a) => a.id)),
      loucas: conta(leitura.pecas.filter((p) => p.aplicavel).map((p) => p.id)), referencias: leitura.pecas.filter((p) => !p.aplicavel).length,
    };
  }, [leitura, excluir]);
  // Levantamento (áreas, traçados e símbolos): item do catálogo de cada um, sugerido ou escolhido.
  const lev = leitura?.levantamento;
  const itensLev = useMemo(() => (leitura ? itensDoLevantamento(leitura) : []), [leitura]);
  const opcoesLev = useMemo(() => {
    const cat = catalogoDoTipo(tipoEstudo).filter((i) => !i.automatico && !i.conjunto && i.id !== "parede");
    return Object.fromEntries((Object.keys(DESENHO_COMPATIVEL) as (keyof typeof DESENHO_COMPATIVEL)[]).map((k) => [k, cat.filter((i) => (DESENHO_COMPATIVEL[k] as readonly string[]).includes(i.desenho))])) as Record<keyof typeof DESENHO_COMPATIVEL, typeof cat>;
  }, [tipoEstudo]);
  const idsLev = new Set(itensLev.map((i) => i.x.id));
  const mapaDaFolha = Object.fromEntries(Object.entries(mapa).filter(([k]) => idsLev.has(k)));
  const itemDe = (it: (typeof itensLev)[number]) => mapaDaFolha[it.x.id] ?? (leitura ? itemSugerido(leitura, it, tipoEstudo) : "");
  // Com a situação na legenda (contorno mantido, tracejado a remover...), a escolha geral não se aplica.
  const legendaDefineSituacao = !!leitura?.paredes.some((p) => p.situacao);
  const previa = (() => {
    if (!leitura?.escala.ptPorMetro) return 0;
    try {
      return elementosDaLeitura(leitura, arquivo?.hash ?? "0".repeat(64), {
        excluir: [...excluir], tipo: tipoEstudo, mapa: mapaDaFolha, folha: folhaIdx, situacao: existente && !legendaDefineSituacao ? "existente" : undefined,
      }).elementos.length;
    } catch { return 0; }
  })();
  const tracosDestacados = useMemo(() => {
    if (!sel || !leitura) return new Set<number>();
    const c = [...leitura.paredes, ...leitura.aberturas, ...leitura.pecas, ...itensLev.map((i) => i.x)].find((x) => x.id === sel) as { tracos?: number[] } | undefined;
    return new Set(c?.tracos ?? []);
  }, [sel, leitura, itensLev]);
  const textosDestacados = useMemo(() => {
    const a = leitura?.ambientes.find((x) => x.id === sel)?.textoIds ?? lev?.areas.find((x) => x.id === sel)?.textoIds ?? [];
    const t = [...(lev?.trechos ?? []), ...(lev?.simbolos ?? [])].find((x) => x.id === sel)?.textoId;
    return new Set(t != null ? [...a, t] : a);
  }, [sel, leitura, lev]);

  // ------------------------------------------------------------------ tela
  return (
    <div className="mc-modal ip" role="dialog" aria-modal="true" aria-label="Anexar planta">
      <div className={`mc-modal-caixa ip-caixa ${etapa === "conferencia" ? "ip-grande" : ""}`}>
        <div className="mc-modal-cabeca">
          <h2>{etapa === "conferencia" && arquivo ? <>Conferir planta <small className="ip-arquivo">{arquivo.nome}</small></> : "Anexar planta"}</h2>
          <button type="button" className="mc-icone" onClick={aoFechar} aria-label="Fechar"><X /></button>
        </div>
        {erro && <div className="aviso aviso-erro" role="alert">{erro}</div>}
        {aviso && <div className="aviso" role="status">{aviso}</div>}

        {etapa === "inicio" && (
          <div className="ip-inicio">
            {podeEditar && (
              <label className="ip-soltar" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void escolher(f); }}>
                <FileUp aria-hidden="true" />
                <b>{aoEscolherDxf ? "Escolher a planta (PDF ou DXF)" : "Escolher PDF da planta"}</b>
                <span>PDF exportado do CAD ou do Revit, ou escaneado, até 40 MB: o sistema lê paredes, portas, janelas, ambientes e cotas, e você confere antes de aplicar.{aoEscolherDxf ? " DXF do AutoCAD: os andares são identificados pelo desenho." : ""}</span>
                <input type="file" accept={aoEscolherDxf ? "application/pdf,.pdf,.dxf,.dwg" : "application/pdf,.pdf"} onChange={(e) => { const f = e.target.files?.[0]; if (f) void escolher(f); e.target.value = ""; }} />
              </label>
            )}
            <h3 className="mc-sub">Plantas anexadas a este estudo</h3>
            {lista == null ? <p className="mc-vazio">Carregando…</p> : lista.length === 0 ? <p className="mc-vazio">Nenhuma planta anexada ainda.</p> : (
              <ul className="ip-lista">
                {lista.map((i) => (
                  <li key={i.id}>
                    <div><b>{i.arquivo}</b><small>{i.paginas} {i.paginas === 1 ? "folha" : "folhas"} · {fmt(i.tamanho / 1024, 0)} KB · anexada em {new Date(i.criadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}{i.criadoPor ? ` por ${i.criadoPor}` : ""}</small></div>
                    <div>
                      <span className={`ip-situacao s-${i.situacao}`}>{ROTULO_SITUACAO_IMPORTACAO[i.situacao]}</span>
                      {i.resumo && <small>{i.resumo.total} elementos{i.aplicadoEm ? ` · aplicada em ${new Date(i.aplicadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : ""}</small>}
                    </div>
                    <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => void abrirExistente(i.id)}>{i.elementosAplicados.length ? "Ver resultado aplicado" : "Retomar conferência"}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {etapa === "lendo" && <p className="ip-lendo" role="status">{progresso}</p>}

        {etapa === "conferencia" && leitura && (
          <div className="ip-conferencia">
            <div className="ip-palco">
              <div className="ip-ferramentas">
                <button type="button" className="mc-icone pequeno" onClick={() => setZoom((z) => Math.max(0.3, z / 1.25))} aria-label="Afastar"><Minus /></button>
                <span className="num">{Math.round(zoom * 100)}%</span>
                <button type="button" className="mc-icone pequeno" onClick={() => setZoom((z) => Math.min(6, z * 1.25))} aria-label="Aproximar"><Plus /></button>
                <button type="button" className="botao botao-neutro botao-pequeno" onClick={ajustar}>Ajustar</button>
                <label className="ip-opacidade">Traçado <input type="range" min={0} max={1} step={0.05} value={opacidade} onChange={(e) => setOpacidade(Number(e.target.value))} aria-label="Transparência do traçado reconhecido" /></label>
                {(["paredes", "aberturas", "ambientes", "cotas", "pecas", "levantamento"] as const).filter((k) => k !== "levantamento" || lev).map((k) => (
                  <label key={k} className="ip-camada"><input type="checkbox" checked={camadas[k]} onChange={(e) => setCamadas({ ...camadas, [k]: e.target.checked })} />{k === "pecas" ? "peças" : k}</label>
                ))}
                {podeEditar && !estaAplicada && leitura.origem !== "escaneada" && <button type="button" className={`botao botao-neutro botao-pequeno ${calib ? "ativo" : ""}`} onClick={() => { setFechar(null); setCalib(calib ? null : { pontos: [], distancia: "" }); }}><Ruler aria-hidden="true" /> Calibrar por dois pontos</button>}
                {podeEditar && !estaAplicada && folha && leitura.escala.ptPorMetro && leitura.paredes.length > 0 && <button type="button" className={`botao botao-neutro botao-pequeno ${fechar ? "ativo" : ""}`} onClick={() => { setCalib(null); setFechar(fechar ? null : []); }} title="Trace a divisória que a planta não desenha: o ambiente é separado sem custo de parede"><PenLine aria-hidden="true" /> Fechar ambiente</button>}
              </div>
              {calib && (
                <div className="ip-calibrar">
                  {calib.pontos.length < 2 ? <span>Clique em {calib.pontos.length ? "o segundo ponto" : "dois pontos com distância conhecida (o primeiro)"} na folha.</span> : (
                    <>
                      <label>Distância real (m) <input inputMode="decimal" value={calib.distancia} onChange={(e) => setCalib({ ...calib, distancia: e.target.value })} autoFocus /></label>
                      <button type="button" className="botao botao-primario botao-pequeno" onClick={() => void confirmarCalibracao()}>Aplicar escala</button>
                    </>
                  )}
                  <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => setCalib(null)}>Cancelar</button>
                </div>
              )}
              {fechar && (
                <div className="ip-calibrar">
                  <span>{fechar.length ? "Clique no fim da divisória." : "Clique no início da divisória que falta, junto de uma parede."}</span>
                  {!!leitura.ajustes?.limites?.length && <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => void lerDeNovo({ limites: leitura.ajustes!.limites!.slice(0, -1) })}><Undo2 aria-hidden="true" /> Desfazer a última</button>}
                  <button type="button" className="botao botao-neutro botao-pequeno" onClick={() => setFechar(null)}>Concluir</button>
                </div>
              )}
              <div className="ip-mesa" ref={mesaRef}>
                <div className="ip-folha" style={{ width: leitura.folha.largura * zoom, height: leitura.folha.altura * zoom }}>
                  {doc ? <canvas ref={canvasRef} aria-label="Prancha original" /> : <div className="ip-sem-original">Original indisponível</div>}
                  <svg ref={svgRef} viewBox={`0 0 ${leitura.folha.largura} ${leitura.folha.altura}`} className={calib || fechar ? "calibrando" : ""} onClick={cliqueNaFolha} aria-label="Traçado reconhecido">
                    <g style={{ opacity: opacidade }}>
                      {s && camadas.ambientes && leitura.ambientes.map((a) => {
                        const ps = a.contorno.map(pt);
                        const c = ps.reduce((m, p) => [m[0] + p[0] / ps.length, m[1] + p[1] / ps.length], [0, 0]);
                        const fora = excluir.has(a.id);
                        return (
                          <g key={a.id} className={`ip-amb ${a.externo ? "externo" : ""} ${fora ? "fora" : ""} ${sel === a.id ? "sel" : ""}`} onClick={(e) => { e.stopPropagation(); setSel(a.id); setAba("elementos"); }}>
                            <polygon points={ps.map((p) => p.join(",")).join(" ")} />
                            <text x={c[0]} y={c[1] + 12} textAnchor="middle">{fmt(a.area)} m²</text>
                          </g>
                        );
                      })}
                      {s && camadas.paredes && leitura.paredes.map((p) => (
                        <line key={p.id} className={`ip-par ${excluir.has(p.id) ? "fora" : ""} ${sel === p.id ? "sel" : ""}`} x1={pt(p.a)[0]} y1={pt(p.a)[1]} x2={pt(p.b)[0]} y2={pt(p.b)[1]} strokeWidth={p.espessura * s}
                          onClick={(e) => { e.stopPropagation(); setSel(p.id); setAba("elementos"); }} />
                      ))}
                      {s && camadas.aberturas && leitura.aberturas.map((o) => {
                        const w = leitura.paredes.find((p) => p.id === o.paredeId);
                        if (!w) return null;
                        const L = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) || 1;
                        const u = [(w.b[0] - w.a[0]) / L, (w.b[1] - w.a[1]) / L];
                        const a = pt([o.centro[0] - (u[0] * o.largura) / 2, o.centro[1] - (u[1] * o.largura) / 2]);
                        const b = pt([o.centro[0] + (u[0] * o.largura) / 2, o.centro[1] + (u[1] * o.largura) / 2]);
                        return <line key={o.id} className={`ip-ab ${o.tipo} ${excluir.has(o.id) ? "fora" : ""} ${sel === o.id ? "sel" : ""}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth={w.espessura * s + 2}
                          onClick={(e) => { e.stopPropagation(); setSel(o.id); setAba("elementos"); }} />;
                      })}
                      {s && camadas.pecas && leitura.pecas.map((x) => (
                        <rect key={x.id} className={`ip-peca ${x.aplicavel ? "aplicavel" : ""} ${sel === x.id ? "sel" : ""}`} x={pt(x.centro)[0] - (x.largura * s) / 2} y={pt(x.centro)[1] - (x.profundidade * s) / 2} width={x.largura * s} height={x.profundidade * s}
                          onClick={(e) => { e.stopPropagation(); setSel(x.id); setAba("elementos"); }} />
                      ))}
                      {s && lev && camadas.levantamento && (
                        <g className="ip-lev">
                          {lev.areas.map((a) => {
                            const ps = a.contorno.map(pt);
                            const c = ps.reduce((m, p) => [m[0] + p[0] / ps.length, m[1] + p[1] / ps.length], [0, 0]);
                            return (
                              <g key={a.id} className={`ip-lev-area ${a.dentro ? "dentro" : ""} ${excluir.has(a.id) ? "fora" : ""} ${sel === a.id ? "sel" : ""}`} onClick={(e) => { e.stopPropagation(); setSel(a.id); setAba("levantamento"); }}>
                                <polygon points={ps.map((p) => p.join(",")).join(" ")} />
                                <text x={c[0]} y={c[1] + (a.dentro ? 0 : 14)} textAnchor="middle">{fmt(a.area)} m²</text>
                              </g>
                            );
                          })}
                          {lev.trechos.map((t) => (
                            <polyline key={t.id} className={`ip-lev-trecho ${excluir.has(t.id) ? "fora" : ""} ${sel === t.id ? "sel" : ""}`} points={t.pontos.map((p) => pt(p).join(",")).join(" ")}
                              onClick={(e) => { e.stopPropagation(); setSel(t.id); setAba("levantamento"); }} />
                          ))}
                          {lev.simbolos.map((x) => (
                            <circle key={x.id} className={`ip-lev-simb s-${x.situacao ?? "nd"} ${x.pendente ? "pendente" : ""} ${excluir.has(x.id) ? "fora" : ""} ${sel === x.id ? "sel" : ""}`} cx={pt(x.centro)[0]} cy={pt(x.centro)[1]} r={Math.max(4, (Math.max(x.largura, x.altura) * s) / 2 + 2)}
                              onClick={(e) => { e.stopPropagation(); setSel(x.id); setAba("levantamento"); }} />
                          ))}
                        </g>
                      )}
                      {camadas.cotas && leitura.cotas.map((c) => c.de && c.ate && (
                        <g key={c.textoId} className={`ip-cota c-${c.situacao} ${sel === `c${c.textoId}` ? "sel" : ""}`} onClick={(e) => { e.stopPropagation(); setSel(`c${c.textoId}`); setAba("escala"); }}>
                          <line x1={c.de[0]} y1={c.de[1]} x2={c.ate[0]} y2={c.ate[1]} />
                          <circle cx={c.de[0]} cy={c.de[1]} r={2.4} /><circle cx={c.ate[0]} cy={c.ate[1]} r={2.4} />
                          {(c.situacao !== "confere" || sel === `c${c.textoId}`) && c.desenhado != null && (
                            <text x={(c.de[0] + c.ate[0]) / 2 + (c.direcao === "vertical" ? 5 : 0)} y={(c.de[1] + c.ate[1]) / 2 + (c.direcao === "vertical" ? 0 : -4)} textAnchor={c.direcao === "vertical" ? "start" : "middle"}>{fmt(c.desenhado)} no desenho</text>
                          )}
                        </g>
                      ))}
                    </g>
                    {folha && tracosDestacados.size > 0 && folha.tracos.filter((t) => tracosDestacados.has(t.id)).map((t) => (
                      <polyline key={t.id} className="ip-origem" points={t.pontos.map((p) => p.join(",")).join(" ")} />
                    ))}
                    {folha && textosDestacados.size > 0 && folha.textos.filter((t) => textosDestacados.has(t.id)).map((t) => (
                      <rect key={t.id} className="ip-origem-texto" x={t.x - t.largura / 2 - 2} y={t.y - t.altura / 2 - 2} width={t.largura + 4} height={t.altura + 4} />
                    ))}
                    {calib?.pontos.map((p, i) => <circle key={i} className="ip-ponto" cx={p[0]} cy={p[1]} r={3} />)}
                    {leitura.ajustes?.limites?.map(([a, b], i) => <line key={`l${i}`} className="ip-limite" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />)}
                    {fechar?.map((p, i) => <circle key={`f${i}`} className="ip-ponto" cx={p[0]} cy={p[1]} r={3} />)}
                    {calib && calib.pontos.length === 2 && <line className="ip-ponto" x1={calib.pontos[0][0]} y1={calib.pontos[0][1]} x2={calib.pontos[1][0]} y2={calib.pontos[1][1]} />}
                  </svg>
                </div>
              </div>
            </div>

            <aside className="ip-lado">
              <div className="mc-abas ip-abas" role="tablist">
                {([["resumo", "Resumo"], ["escala", "Escala"], ["elementos", "Elementos"], ["levantamento", "Levantamento"], ["areas", "Áreas"], ["pendencias", "A confirmar"], ["folhas", "Folhas"]] as [Aba, string][]).filter(([k]) => k !== "levantamento" || lev).map(([k, t]) => (
                  <button key={k} type="button" role="tab" aria-selected={aba === k} className={aba === k ? "ativo" : ""} onClick={() => setAba(k)}>{t}</button>
                ))}
              </div>
              <div className="ip-painel">
                {aba === "resumo" && contagem && (
                  <>
                    <p className="ip-origem-folha">Folha {leitura.folha.numero} · {leitura.lidaDaImagem ? "Folha escaneada, lida pela imagem" : leitura.origem === "vetorial" ? "PDF vetorial" : leitura.origem === "escaneada" ? "Folha escaneada" : leitura.origem === "hibrida" ? "Folha híbrida" : "Folha sem desenho"}{leitura.escala.semEscalaDeclarada ? " · sem escala de impressão" : ""}</p>
                    <ul className="ip-numeros">
                      <li><b>{contagem.paredes}</b> paredes</li><li><b>{contagem.portas}</b> portas</li><li><b>{contagem.janelas}</b> janelas</li>
                      <li><b>{contagem.ambientes}</b> ambientes</li><li><b>{contagem.loucas}</b> louças</li><li><b>{contagem.referencias}</b> referências</li>
                      {lev && <><li><b>{lev.areas.length}</b> áreas</li><li><b>{lev.trechos.length}</b> traçados</li><li><b>{lev.simbolos.length}</b> símbolos</li></>}
                    </ul>
                    {lev && lev.resumo.length > 0 && <p>Levantamento da folha com {lev.resumo.length} {lev.resumo.length === 1 ? "linha" : "linhas"}. <button type="button" className="ip-link" onClick={() => setAba("levantamento")}>Ver levantamento</button></p>}
                    {leitura.escala.ptPorMetro ? (
                      <p>Escala pelas cotas: <b>{leitura.escala.cotasUsadas} de {leitura.cotas.length}</b> conferem.{leitura.escala.distorcao != null && <> Horizontal × vertical: <b>{pct(leitura.escala.distorcao)}</b>.</>}</p>
                    ) : leitura.origem !== "escaneada" && <p className="ip-alerta"><AlertTriangle aria-hidden="true" /> Escala não determinada. Use “Calibrar por dois pontos”.</p>}
                    {leitura.avisos.length > 0 && <ul className="ip-avisos">{leitura.avisos.map((a, i) => <li key={i}><AlertTriangle aria-hidden="true" />{a}</li>)}</ul>}
                    {leitura.notas.length > 0 && <details><summary>Textos e notas da folha ({leitura.notas.length})</summary><ul className="ip-notas">{leitura.notas.map((n, i) => <li key={i}>{n}</li>)}</ul></details>}
                    <details>
                      <summary>Destino de cada traço da folha</summary>
                      <table className="ip-tabela"><tbody>{Object.entries(leitura.destinos).map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{v}</td></tr>)}</tbody></table>
                    </details>
                  </>
                )}

                {aba === "escala" && (
                  <>
                    <p>{leitura.escala.metodo === "cotas" ? "Calibrada pelas cotas escritas na folha." : leitura.escala.metodo === "manual" ? "Calibrada por dois pontos." : leitura.escala.metodo === "escala-escrita" ? `Pela escala escrita (${leitura.escala.escalaEscrita}).` : leitura.escala.metodo === "portas" ? "Estimada pela largura das portas (0,80 m). Confira com uma medida conhecida." : "Sem escala."}
                      {leitura.escala.ptPorMetro && <> 1 m = {fmt(leitura.escala.ptPorMetro, 2)} pt{leitura.escala.horizontal && leitura.escala.vertical ? ` (horizontal ${fmt(leitura.escala.horizontal, 2)}, vertical ${fmt(leitura.escala.vertical, 2)})` : ""}.</>}</p>
                    <table className="ip-tabela">
                      <thead><tr><th>Cota</th><th>Direção</th><th>Medida</th><th className="num">Desenho</th><th className="num">Diferença</th><th>Situação</th></tr></thead>
                      <tbody>
                        {leitura.cotas.map((c) => (
                          <tr key={c.textoId} className={`c-${c.situacao} ${sel === `c${c.textoId}` ? "sel" : ""}`} onClick={() => setSel(`c${c.textoId}`)}>
                            <td className="num">{c.texto} {c.unidade}</td><td>{c.direcao}</td><td>{c.tipo ? TIPO_COTA[c.tipo] : "—"}</td>
                            <td className="num">{c.desenhado != null ? fmt(c.desenhado) : "—"}</td>
                            <td className="num">{c.diferenca != null ? `${c.diferenca > 0 ? "+" : ""}${fmt(c.diferenca)} m` : "—"}</td>
                            <td><span className={`ip-tag c-${c.situacao}`}>{SITUACAO_COTA[c.situacao]}</span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mc-nota">Linha de cota: a linha desenhada junto do texto. Livre: entre faces de parede. Eixo: entre eixos. Externa: pelas faces externas. Extensão: comprimento da peça ao lado da cota. Clique numa cota para ver o trecho medido na folha. A medida do desenho fica guardada para comparar com a cota.</p>
                  </>
                )}

                {aba === "elementos" && (
                  <div className="ip-elementos">
                    {[
                      { t: "Paredes", itens: leitura.paredes.map((p) => ({ id: p.id, nome: p.nome, det: `${fmt(Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1]))} m · espessura ${fmt(p.espessura)} m${p.tracoSimples ? " (traço simples, a confirmar)" : ""}${p.altura ? ` · altura ${fmt(p.altura)} m pela legenda` : ""}${p.situacao ? ` · ${SITUACAO_LIDA[p.situacao] ?? p.situacao}${p.convencao ? ` (${p.convencao})` : ""}` : ""}` })) },
                      { t: "Portas e janelas", itens: leitura.aberturas.map((o) => ({ id: o.id, nome: o.nome ?? o.tipo, det: `${o.tipo === "porta" ? "Porta" : "Janela"} de ${fmt(o.largura)}${o.altura ? ` × ${fmt(o.altura)}` : ""} m${o.peitoril ? `, peitoril ${fmt(o.peitoril)} m` : ""}${o.situacao ? ` · ${SITUACAO_LIDA[o.situacao] ?? o.situacao}` : ""} · na ${leitura.paredes.find((p) => p.id === o.paredeId)?.nome.toLocaleLowerCase("pt-BR") ?? "parede"}` })) },
                      { t: "Ambientes", itens: leitura.ambientes.map((a) => ({ id: a.id, nome: a.nome, det: `${fmt(a.area)} m² · ${fmt(a.largura)} × ${fmt(a.profundidade)} m${a.externo ? " · externo" : ""}${a.hachura ? " · hachura de piso" : ""}` })) },
                      { t: "Peças e símbolos", itens: leitura.pecas.map((x) => ({ id: x.id, nome: x.descricao, det: x.aplicavel ? "Entra no desenho" : "Referência (sem ferramenta no catálogo)", ref: !x.aplicavel })) },
                    ].map((g) => g.itens.length > 0 && (
                      <section key={g.t}>
                        <h4 className="mc-sub">{g.t} <span className="num">{g.itens.length}</span></h4>
                        <ul>
                          {g.itens.map((i) => (
                            <li key={i.id} className={`${sel === i.id ? "sel" : ""} ${excluir.has(i.id) ? "fora" : ""}`} ref={(el) => { if (el && sel === i.id) el.scrollIntoView({ block: "nearest" }); }}>
                              {!("ref" in i && i.ref) && <input type="checkbox" checked={!excluir.has(i.id)} disabled={!podeEditar || !!estaAplicada} onChange={() => alternar(i.id)} aria-label={`Aplicar ${i.nome}`} />}
                              <button type="button" onClick={() => setSel(i.id)}><b>{i.nome}</b><small>{i.det}</small></button>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}

                {aba === "levantamento" && lev && (
                  <div className="ip-elementos">
                    <table className="ip-tabela">
                      <thead><tr><th>Levantamento</th><th className="num">Quantidade</th></tr></thead>
                      <tbody>{lev.resumo.map((x, i) => (
                        <tr key={i} className={x.ids.includes(sel ?? "") ? "sel" : ""} onClick={() => x.ids[0] && setSel(x.ids[0])}>
                          <td><small className="ip-grupo">{x.grupo}</small>{x.descricao}<small className="ip-criterio">{x.criterio}</small></td>
                          <td className="num">{fmt(x.quantidade, x.unidade === "un" || x.unidade === "W" ? 0 : 2)} {x.unidade}</td>
                        </tr>
                      ))}</tbody>
                    </table>
                    {lev.camadas.length > 0 && (
                      <table className="ip-tabela">
                        <thead><tr><th>Camada</th><th className="num">Espessura</th><th className="num">Área</th><th className="num">Volume</th></tr></thead>
                        <tbody>{lev.camadas.map((c) => <tr key={c.nome} title={c.frase}><td>{c.nome}</td><td className="num">{fmt(c.espessura)} m</td><td className="num">{fmt(c.area)} m²</td><td className="num">{fmt(c.volume)} m³</td></tr>)}</tbody>
                      </table>
                    )}
                    {lev.vistas.length > 0 && <p className="mc-nota">Vistas auxiliares, conferidas mas não somadas de novo: {lev.vistas.join("; ")}.</p>}
                    <p className="mc-nota">Escolha o item do modo construção de cada peça. “Só referência” não entra no orçamento.</p>
                    {([["area", "Áreas"], ["trecho", "Traçados"], ["simbolo", "Símbolos"]] as const).map(([k, t]) => {
                      const grupo = itensLev.filter((i) => i.tipo === k);
                      if (!grupo.length) return null;
                      return (
                        <section key={k}>
                          <h4 className="mc-sub">{t} <span className="num">{grupo.length}</span></h4>
                          <ul>
                            {grupo.map((it) => {
                              const x = it.x, item = itemDe(it), pend = it.tipo === "simbolo" && it.x.pendente;
                              const nome = it.tipo === "simbolo" ? `${it.x.etiqueta ? `${it.x.etiqueta} · ` : ""}${it.x.descricao ?? it.x.nomeForma}` : `${it.x.nome}${it.x.descricao && it.x.descricao !== it.x.nome ? ` · ${it.x.descricao}` : ""}`;
                              const det = it.tipo === "area" ? `${fmt(it.x.area)} m²${it.x.contem.length ? ` · ${fmt(it.x.liquida)} m² descontando o que está dentro` : ""}${it.x.dentro ? " · dentro de outra área" : ""}`
                                : it.tipo === "trecho" ? `${fmt(it.x.comprimento)} m${it.x.declarado != null ? ` (nota: ${fmt(it.x.declarado)} m)` : ""}${it.x.dn ? ` · DN ${it.x.dn}` : ""}${it.x.declividade != null ? ` · ${fmt(it.x.declividade * 100, 1)}%` : ""}`
                                : `${it.x.nomeForma}${it.x.situacao ? ` · ${SITUACAO_LIDA[it.x.situacao] ?? it.x.situacao}` : ""}${it.x.potencia ? ` · ${it.x.potencia} W` : ""}${it.x.profundidade != null ? ` · prof. ${fmt(it.x.profundidade)} m` : ""}${it.x.vista ? ` · ${it.x.vista.toLocaleLowerCase("pt-BR")}` : ""}${pend ? ` · ${pend}` : ""}`;
                              return (
                                <li key={x.id} className={`${sel === x.id ? "sel" : ""} ${excluir.has(x.id) ? "fora" : ""}`} ref={(el) => { if (el && sel === x.id) el.scrollIntoView({ block: "nearest" }); }}>
                                  <input type="checkbox" checked={!excluir.has(x.id)} disabled={!podeEditar || !!estaAplicada} onChange={() => alternar(x.id)} aria-label={`Aplicar ${nome}`} />
                                  <button type="button" onClick={() => setSel(x.id)}><b>{nome}</b><small>{det}</small></button>
                                  <select className="ip-item" value={item} disabled={!podeEditar || !!estaAplicada || !!pend} onChange={(e) => setMapa((m) => ({ ...m, [x.id]: e.target.value }))} aria-label={`Item do catálogo para ${nome}`}>
                                    <option value="">Só referência</option>
                                    {opcoesLev[it.tipo].map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
                                  </select>
                                </li>
                              );
                            })}
                          </ul>
                        </section>
                      );
                    })}
                    {leitura.legenda && (leitura.legenda.convencoes.length > 0 || leitura.legenda.frases.length > 0) && (
                      <details>
                        <summary>Dados lidos da legenda e das notas</summary>
                        {leitura.legenda.convencoes.length > 0 && <ul className="ip-notas">{leitura.legenda.convencoes.map((c, i) => <li key={i}><b>{c.significado}</b>{c.situacao ? ` · ${SITUACAO_LIDA[c.situacao] ?? c.situacao}` : ""}<small> “{c.frase}”</small></li>)}</ul>}
                        <ul className="ip-notas">{leitura.legenda.frases.map((f, i) => <li key={i}>{f}</li>)}</ul>
                      </details>
                    )}
                  </div>
                )}

                {aba === "areas" && (
                  <>
                    {leitura.areasDeclaradas.length > 0 ? (
                      <table className="ip-tabela">
                        <thead><tr><th>Referência na folha</th><th className="num">Indicada</th><th className="num">Calculada</th><th className="num">Diferença</th></tr></thead>
                        <tbody>{leitura.areasDeclaradas.map((d) => (
                          <tr key={d.textoId} title={d.criterio}>
                            <td>{d.rotulo}<small className="ip-criterio">{d.criterio || "Sem critério correspondente"}</small></td><td className="num">{fmt(d.valor)} m²</td>
                            <td className="num">{d.calculado != null ? `${fmt(d.calculado)} m²` : "—"}</td>
                            <td className="num">{d.diferenca != null ? `${d.diferenca > 0 ? "+" : ""}${fmt(d.diferenca)} m² (${pct(d.diferenca / d.valor)})` : "—"}</td>
                          </tr>
                        ))}</tbody>
                      </table>
                    ) : <p className="mc-vazio">A folha não traz áreas indicadas para comparar.</p>}
                    <table className="ip-tabela">
                      <thead><tr><th>Ambiente</th><th className="num">Área</th><th className="num">Perímetro</th></tr></thead>
                      <tbody>{leitura.ambientes.map((a) => <tr key={a.id} onClick={() => setSel(a.id)} className={sel === a.id ? "sel" : ""}><td>{a.nome}{a.externo ? " (externo)" : ""}</td><td className="num">{fmt(a.area)} m²</td><td className="num">{fmt(a.perimetro)} m</td></tr>)}</tbody>
                    </table>
                    {leitura.areaConstruida != null && <p className="mc-nota">Área construída pelas faces externas das paredes: <b>{fmt(leitura.areaConstruida)} m²</b>. Ambientes medidos pelas faces internas.</p>}
                  </>
                )}

                {aba === "pendencias" && (
                  <>
                    <p className="mc-nota">O que a prancha não informa. Você pode completar aqui ou depois, no cartão de cada elemento. Até confirmar, as quantidades que dependem do dado ficam fora do orçamento.</p>
                    <ul className="ip-pendencias">
                      {leitura.pendencias.map((p) => (
                        <li key={p.id}>
                          <b>{p.campo}</b><small>{p.alvo} · afeta: {p.afeta}</small><span>{p.comoCompletar}</span>
                          {p.id === "pd-altura-paredes" && podeEditar && !estaAplicada && (
                            <label>Altura (m) <input inputMode="decimal" placeholder="ex.: 2,80" value={altura} onChange={(e) => setAltura(e.target.value)} /></label>
                          )}
                          {p.id === "pd-material-paredes" && podeEditar && !estaAplicada && (
                            <label>Material <select value={material} onChange={(e) => setMaterial(e.target.value as typeof material)}>
                              <option value="">Confirmar depois</option><option value="bloco">Bloco cerâmico 9 cm</option><option value="drywall">Drywall</option>
                            </select></label>
                          )}
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {aba === "folhas" && (
                  <table className="ip-tabela">
                    <thead><tr><th>Folha</th><th>Origem</th><th className="num">Paredes</th><th className="num">Ambientes</th><th>Situação</th></tr></thead>
                    <tbody>{leituras.map((l, i) => (
                      <tr key={i} className={i === folhaIdx ? "sel" : ""} onClick={() => { if (i !== folhaIdx) { setFolhaIdx(i); setExcluir(new Set()); setMapa({}); setResultado(null); setSel(null); } }}>
                        <td>{l.folha.numero}</td><td>{l.lidaDaImagem ? "escaneada (lida)" : l.origem}</td><td className="num">{l.paredes.length}</td><td className="num">{l.ambientes.length}</td>
                        <td>{i === folhaIdx ? "Em conferência" : l.paredes.length || l.levantamento ? "Pode ser aplicada" : l.origem === "escaneada" ? "Escaneada: traçado assistido" : l.semPlanta ? "Sem planta (corte, vista ou capa)" : "Sem planta reconhecida"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                )}
              </div>

              <div className="ip-rodape">
                {resultado ? (
                  <div className="ip-resultado" role="status">
                    <p><Check aria-hidden="true" /> <b>{resultado.resumo.novos ? `${resultado.resumo.novos} elementos entraram no desenho.` : "Nada novo para aplicar."}</b>
                      {resultado.resumo.preservados > 0 && ` ${resultado.resumo.preservados} já estavam no desenho e foram mantidos como estão.`}
                      {resultado.resumo.mantidosFora > 0 && ` ${resultado.resumo.mantidosFora} que você apagou continuam fora.`}</p>
                    <button type="button" className="botao botao-primario mc-botao" onClick={() => aoAplicar(resultado, true)}>Ver resultado aplicado</button>
                  </div>
                ) : (
                  <>
                    {pavimentos.length > 1 && <label className="ip-pav">Pavimento <select value={pavimentoId} onChange={(e) => setPavimentoId(e.target.value)} disabled={!!estaAplicada}>{pavimentos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}
                    {legendaDefineSituacao && <p className="mc-nota">A situação de cada parede (existente, a remover, a executar) vem da legenda da prancha.</p>}
                    {!legendaDefineSituacao && (tipoEstudo === "reforma" || tipoEstudo === "manutencao") && <label className="ip-pav">A planta mostra <select value={existente ? "existente" : "executar"} onChange={(e) => setExistente(e.target.value === "existente")} disabled={estaAplicada}>
                      <option value="existente">O que já existe (sem custo)</option><option value="executar">O que será construído</option></select></label>}
                    {estaAplicada && aberta && <p className="mc-nota">Já aplicada{aberta.aplicadoEm ? ` em ${new Date(aberta.aplicadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : ""}. Aplicar de novo não duplica: só entra o que ainda não está no desenho.</p>}
                    {podeEditar && <button type="button" className="botao botao-primario mc-botao" disabled={ocupado || !leitura.escala.ptPorMetro || previa === 0} onClick={() => void aplicar()}>
                      {ocupado ? "Aplicando…" : estaAplicada ? "Aplicar de novo" : previa ? `Aplicar ao estudo (${previa} ${previa === 1 ? "elemento" : "elementos"})` : "Aplicar ao estudo"}
                    </button>}
                    {podeEditar && leitura.escala.ptPorMetro && previa === 0 && <p className="mc-nota">Nada desta folha tem item no catálogo deste tipo de obra. Escolha um item no levantamento ou deixe a planta só para consulta.</p>}
                  </>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </div>
  );
}
