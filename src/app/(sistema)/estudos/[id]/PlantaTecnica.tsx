/**
 * Desenho técnico da planta baixa, no padrão de prancha (NBR 6492:2021).
 *
 * As espessuras de traço e os textos são dados em "pontos de pena" (u = metros por ponto):
 * na tela, 1 ponto = 1 pixel; na impressão, 1 ponto = 0,25 mm de papel. Assim a mesma função
 * desenha a planta da tela e a prancha impressa com a mesma hierarquia de traços:
 *   corte 0,50 mm · vista 0,25 mm · fina 0,13 mm (proporção 1 : 1/2 : 1/4).
 */
import { geometriaDoTelhado, ROTULO_FORMA, ROTULO_TELHA, type TelhaTipo } from "@/servicos/planta/telhado";
import { Fragment } from "react";
import { corDaPintura, itemDoCatalogo } from "@/servicos/planta/catalogo";
import { geometriaDaEscada } from "@/servicos/planta/escada";
import { geometriaDaRampa } from "@/servicos/planta/rampa";
import { amostrar, amostrarPercurso, arcoDoTrecho, dentro, distancia, pontoNaPosicao, type Ponto, type Trecho } from "@/servicos/planta/geometria";
import {
  ALTURA_DO_CORTE, alturaDe, baixa, cortada, cotasExternas, deslocar, dimensoesDoRetangulo, espessuraDe, esquadrias,
  ehFechado, linhaDaFace, percursoProlongado, pontasLigadas, pontoDoRotulo, type Cadeia, type Esquadria,
} from "@/servicos/planta/desenho";
import { medidaPrincipal, n2, propsDe, trechosDe, type Elemento, type Geometria } from "@/servicos/planta/quantitativos";
import { unidadeMedida } from "@/lib/formato";

export const PENA = { corte: 2, vista: 1, fina: 0.55 } as const;

export type Camadas = { cotas: boolean; ambientes: boolean; esquadrias: boolean; acabamentos: boolean };
export const CAMADAS_PADRAO: Camadas = { cotas: true, ambientes: true, esquadrias: true, acabamentos: true };

type Props = {
  geo: Geometria; u: number; camadas: Camadas; reforma: boolean;
  selecionado?: string | null; destacados?: Set<string>; previas?: Set<string>; prefixo?: string;
  /** Afastamento das linhas de cota externas, em pontos: primeira linha e entre linhas. */
  espacoCotas?: [number, number];
  /** Planta colorida (pisos, gramado, sombras) para a tela; a técnica fica para a impressão. */
  humanizada?: boolean;
  /** Elemento sob o mouse: realce leve antes do clique. */
  sobre?: string | null;
};

/**
 * Caminho SVG. Num contorno fechado, o último ponto repetido é tirado antes do "Z": com ele, o fechamento vira um trecho
 * de comprimento zero e o canto inicial fica sem esquadro (a hachura da parede não chega à ponta).
 */
const caminho = (pts: Ponto[], fechado = false) => {
  if (!pts.length) return "";
  let q = pts;
  if (fechado) while (q.length > 2 && Math.hypot(q[q.length - 1][0] - q[0][0], q[q.length - 1][1] - q[0][1]) < 1e-6) q = q.slice(0, -1);
  return `M ${q.map((p) => `${r3(p[0])} ${r3(p[1])}`).join(" L ")}${fechado ? " Z" : ""}`;
};
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const ACABAMENTO: Record<string, string> = { ceramico: "Piso cerâmico", porcelanato: "Porcelanato" };

/** Padrões de hachura com espaçamento constante na tela (ou no papel). */
export function DefsPlanta({ u, prefixo = "pt" }: { u: number; prefixo?: string }) {
  const s = 5 * u;
  return (
    <>
      <pattern id={`${prefixo}-agua`} width="1.6" height="0.8" patternUnits="userSpaceOnUse">
        <path d="M0 .2 Q.4 0 .8 .2 T1.6 .2 M0 .6 Q.4 .4 .8 .6 T1.6 .6" stroke="#d1fffa" strokeOpacity=".35" strokeWidth=".018" fill="none" />
      </pattern>
      <pattern id={`${prefixo}-alvenaria`} width={s} height={s} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={s} height={s} fill="var(--mc-poche)" />
        <line x1={0} y1={0} x2={0} y2={s} stroke="var(--mc-tinta)" strokeWidth={PENA.fina * u * 0.8} />
      </pattern>
      <pattern id={`${prefixo}-construir`} width={s} height={s} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={s} height={s} fill="var(--mc-papel)" />
        <line x1={0} y1={0} x2={0} y2={s} stroke="#c0392b" strokeWidth={PENA.vista * u} />
      </pattern>
      <pattern id={`${prefixo}-substituir`} width={s} height={s} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
        <rect width={s} height={s} fill="var(--mc-papel)" />
        <line x1={0} y1={0} x2={0} y2={s} stroke="#d35400" strokeWidth={PENA.vista * u} />
      </pattern>
      <pattern id={`${prefixo}-terra`} width={s * 1.6} height={s * 1.6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1={0} y1={0} x2={0} y2={s * 1.6} stroke="#8a6a3d" strokeWidth={PENA.fina * u} strokeDasharray={`${2 * u} ${2 * u}`} />
      </pattern>
      <pattern id={`${prefixo}-grama`} width={s * 2.4} height={s * 2.4} patternUnits="userSpaceOnUse">
        <path d={`M ${s * 0.6} ${s * 1.4} l ${s * 0.25} ${-s * 0.6} M ${s * 0.95} ${s * 1.4} l 0 ${-s * 0.7} M ${s * 1.3} ${s * 1.4} l ${-s * 0.25} ${-s * 0.6}`} stroke="#4f8a3a" strokeWidth={PENA.fina * u} fill="none" />
      </pattern>
      {/* Planta colorida: peças em tamanho real (metros), gramado e sombra projetada */}
      <pattern id={`${prefixo}-porcelanato`} width={0.6} height={0.6} patternUnits="userSpaceOnUse">
        <rect width={0.6} height={0.6} fill="#ece6dc" /><rect x={0.3} y={0} width={0.3} height={0.3} fill="#e7e0d4" opacity={0.35} />
        <path d="M 0.6 0 L 0 0 0 0.6" fill="none" stroke="#cfc6b6" strokeWidth={Math.min(0.012, 0.8 * u)} />
      </pattern>
      <pattern id={`${prefixo}-ceramico`} width={0.45} height={0.45} patternUnits="userSpaceOnUse">
        <rect width={0.45} height={0.45} fill="#e9dcc6" /><rect width={0.225} height={0.225} fill="#e4d5bc" opacity={0.3} />
        <path d="M 0.45 0 L 0 0 0 0.45" fill="none" stroke="#cbb898" strokeWidth={Math.min(0.012, 0.8 * u)} />
      </pattern>
      <pattern id={`${prefixo}-molhado`} width={0.3} height={0.3} patternUnits="userSpaceOnUse">
        <rect width={0.3} height={0.3} fill="#e3ecef" />
        <path d="M 0.3 0 L 0 0 0 0.3" fill="none" stroke="#b9c9cf" strokeWidth={Math.min(0.01, 0.8 * u)} />
      </pattern>
      <pattern id={`${prefixo}-gramado`} width={0.9} height={0.9} patternUnits="userSpaceOnUse">
        <rect width={0.9} height={0.9} fill="#cfe0b8" />
        <circle cx={0.2} cy={0.25} r={0.16} fill="#cadcb1" /><circle cx={0.65} cy={0.62} r={0.2} fill="#d3e3bd" /><circle cx={0.7} cy={0.15} r={0.1} fill="#c8dbae" />
        <path d="M 0.15 0.7 l 0.03 -0.08 M 0.2 0.7 l 0 -0.09 M 0.25 0.7 l -0.03 -0.08 M 0.55 0.32 l 0.03 -0.08 M 0.6 0.32 l 0 -0.09" stroke="#b3cd96" strokeWidth={Math.min(0.012, 0.7 * u)} fill="none" />
      </pattern>
      <filter id={`${prefixo}-sombra`} x="-5%" y="-5%" width="110%" height="110%">
        <feDropShadow dx={Math.max(0.05, 3 * u)} dy={Math.max(0.07, 4 * u)} stdDeviation={Math.max(0.05, 3 * u)} floodColor="#1d2b2f" floodOpacity={0.28} />
      </filter>
      <pattern id={`${prefixo}-concreto`} width={s * 3} height={s * 3} patternUnits="userSpaceOnUse">
        <circle cx={s * 0.6} cy={s * 0.8} r={0.5 * u} fill="var(--mc-tinta-suave)" />
        <circle cx={s * 2.1} cy={s * 1.7} r={0.4 * u} fill="var(--mc-tinta-suave)" />
        <path d={`M ${s * 1.2} ${s * 2.5} l ${u * 1.4} ${-u * 1.1} l ${u * 0.4} ${u * 1.5} z`} fill="none" stroke="var(--mc-tinta-suave)" strokeWidth={0.4 * u} />
      </pattern>
    </>
  );
}

export function PlantaTecnica({ geo, u, camadas, reforma, selecionado, destacados, previas, prefixo = "pt", espacoCotas = [26, 17], humanizada = false, sobre }: Props) {
  const els = geo.elementos;
  const ligadas = pontasLigadas(geo);
  const lw = (p: number) => p * u;
  // Opacidade só quando < 1: no Chrome, um grupo com opacity que contém transform sai fora do lugar na impressão em PDF.
  // Etiquetas já postas nesta renderização, por elemento (idempotente: o React pode renderizar um filho duas vezes).
  const ocupados = new Map<string, Caixa>();
  const opac = (e: Elemento) => (previas?.has(e.id) ? 0.75 : undefined);
  const paredesCortadas = els.filter((e) => cortada(e) && e.situacao !== "remover" && e.pontos?.length);
  const prolongado = (e: Elemento, extra = 0) => {
    if (ehFechado(e)) return amostrarPercurso(trechosDe(e));
    const [a, b] = ligadas.get(e.id) ?? [false, false];
    const esp = espessuraDe(e);
    return percursoProlongado(trechosDe(e), (a ? esp / 2 : 0) + extra, (b ? esp / 2 : 0) + extra);
  };
  const preenchimento = (e: Elemento) => {
    if (!reforma) return humanizada ? "var(--mc-parede-h)" : `url(#${prefixo}-alvenaria)`;
    if (e.situacao === "existente") return "var(--mc-existente)";
    if (e.situacao === "substituir") return `url(#${prefixo}-substituir)`;
    return `url(#${prefixo}-construir)`;
  };
  const lista = esquadrias(geo);
  const porId = new Map(lista.map((x) => [x.el.id, x]));
  const pisos = els.filter((e) => itemDoCatalogo(e.item)?.desenho === "area" && e.item !== "telhado" && !e.id.startsWith("auto:aterro"));
  const comRotulo = pisos.filter((e) => e.item !== "forro" && e.item !== "rampa" && !e.id.startsWith("auto:"));
  const escadas = els.filter((e) => e.item === "escada" && e.pontos?.[0]);
  const pilares = els.filter((e) => e.item === "pilar" && e.pontos?.length);
  const telhados = els.filter((e) => e.item === "telhado" && e.pontos?.length);
  // Louças contam como ocupadas: nome de ambiente e etiqueta de janela não ficam por cima delas.
  for (const e of els) if ((e.item === "bacia" || e.item === "lavatorio") && e.pontos?.[0]) {
    const [x, y] = e.pontos[0];
    ocupados.set(`peca:${e.id}`, [x - 0.3, y - 0.3, x + 0.3, y + 0.3]);
  }

  return (
    <g className="pt" strokeLinejoin="miter">
      {/* 1. Áreas: pisos, calçadas, canteiros, terra */}
      {pisos.map((e) => <Area key={e.id} el={e} u={u} prefixo={prefixo} reforma={reforma} opacidade={opac(e)} humanizada={humanizada} />)}

      {/* 2. Redes enterradas (tracejado de elemento oculto) */}
      {els.filter((e) => e.item === "tubo" || e.item === "redeAgua" || e.item === "redeEsgoto").map((e) => {
        const pts = amostrarPercurso(trechosDe(e));
        const d = Number(propsDe(e).diametro ?? 400) / 1000;
        const vala = Number(propsDe(e).largura ?? 1);
        return (
          <g key={e.id} opacity={opac(e)}>
            <path d={caminho(pts)} fill="none" stroke="#8a6a3d" strokeOpacity={0.14} strokeWidth={vala} strokeLinejoin="round" />
            <path d={caminho(deslocarPts(pts, d / 2))} fill="none" stroke="#1f5f8b" strokeWidth={lw(PENA.vista)} strokeDasharray={`${8 * u} ${4 * u}`} />
            <path d={caminho(deslocarPts(pts, -d / 2))} fill="none" stroke="#1f5f8b" strokeWidth={lw(PENA.vista)} strokeDasharray={`${8 * u} ${4 * u}`} />
            <path d={caminho(pts)} fill="none" stroke="#1f5f8b" strokeWidth={lw(PENA.fina)} strokeDasharray={`${14 * u} ${3 * u} ${2 * u} ${3 * u}`} />
          </g>
        );
      })}

      {/* Recapeamento e recuperação de borda: faixa na largura informada; selagem: traço da trinca. */}
      {els.filter((e) => (e.item === "recapeamento" || e.item === "reparoBorda") && e.pontos?.length).map((e) => {
        const pts = amostrarPercurso(trechosDe(e));
        const w = Number(propsDe(e).largura ?? (e.item === "reparoBorda" ? 0.6 : 3.2));
        return (
          <g key={e.id} opacity={opac(e)}>
            {/* Capa nova: asfalto mais escuro que a pista existente, na largura da faixa e acompanhando a rua. */}
            <path d={caminho(pts)} fill="none" stroke={e.item === "recapeamento" ? (humanizada ? "#1d1f21" : "#2a2d30") : (humanizada ? "#34373a" : "rgba(40,40,40,0.55)")} strokeWidth={w} strokeLinejoin="miter" strokeMiterlimit={3} />
            <path d={caminho(deslocarPts(pts, w / 2))} fill="none" stroke="var(--mc-tinta)" strokeWidth={lw(PENA.vista)} />
            <path d={caminho(deslocarPts(pts, -w / 2))} fill="none" stroke="var(--mc-tinta)" strokeWidth={lw(PENA.vista)} />
          </g>
        );
      })}
      {els.filter((e) => e.item === "selagemTrinca" && e.pontos?.length).map((e) => (
        <path key={e.id} opacity={opac(e)} d={caminho(amostrarPercurso(trechosDe(e)))} fill="none" stroke="#111" strokeWidth={Math.max(0.03, lw(PENA.corte))} strokeLinejoin="round" />
      ))}

      {/* 3. Guias, cercas e muretas: abaixo do corte, em vista */}
      {els.filter((e) => e.item === "guia" && e.pontos?.length).map((e) => {
        const ts = trechosDe(e);
        return (
          <g key={e.id} opacity={opac(e)} fill="none" stroke="var(--mc-tinta)" strokeWidth={lw(PENA.vista)}>
            <path d={caminho(deslocar(ts, 0.075), e.fechado)} /><path d={caminho(deslocar(ts, -0.075), e.fechado)} />
          </g>
        );
      })}
      {els.filter((e) => e.item === "cerca" && e.pontos?.length).map((e) => {
        const ts = trechosDe(e);
        const pts = amostrarPercurso(ts);
        const L = ts.reduce((s, t) => s + distancia(t.a, t.b), 0);
        const postes = Array.from({ length: Math.max(2, Math.round(L / 2.5) + 1) }, (_, i) => pontoNaPosicao(ts, (L * i) / Math.max(1, Math.round(L / 2.5))));
        return (
          <g key={e.id} opacity={opac(e)}>
            <path d={caminho(pts, e.fechado)} fill="none" stroke="var(--mc-tinta)" strokeWidth={lw(PENA.vista)} strokeDasharray={`${6 * u} ${2 * u} ${1 * u} ${2 * u}`} />
            {postes.map((p, i) => p && <rect key={i} x={p.ponto[0] - 0.05} y={p.ponto[1] - 0.05} width={0.1} height={0.1} fill="var(--mc-tinta)" />)}
          </g>
        );
      })}
      {els.filter((e) => baixa(e) && e.pontos?.length).map((e) => {
        const ts = trechosDe(e);
        const esp = espessuraDe(e);
        const remover = e.situacao === "remover";
        return (
          <g key={e.id} opacity={opac(e)}>
            <path d={caminho(prolongado(e), ehFechado(e))} fill="none" stroke={remover ? "#f7dc6f" : "var(--mc-papel)"} strokeWidth={esp} />
            <g fill="none" stroke={remover ? "#b7950b" : "var(--mc-tinta)"} strokeWidth={lw(PENA.vista)} strokeDasharray={remover ? `${5 * u} ${3 * u}` : undefined}>
              <path d={caminho(deslocar(ts, esp / 2), e.fechado)} /><path d={caminho(deslocar(ts, -esp / 2), e.fechado)} />
            </g>
          </g>
        );
      })}

      {/* 4. Paredes a demolir: tracejado sobre amarelo */}
      {els.filter((e) => cortada(e) && e.situacao === "remover" && e.pontos?.length).map((e) => {
        const ts = trechosDe(e);
        const esp = espessuraDe(e);
        return (
          <g key={e.id} opacity={opac(e)}>
            <path d={caminho(prolongado(e), ehFechado(e))} fill="none" stroke="#f7dc6f" strokeOpacity={0.75} strokeWidth={esp} />
            <g fill="none" stroke="#b7950b" strokeWidth={lw(PENA.vista * 1.3)} strokeDasharray={`${6 * u} ${3 * u}`}>
              <path d={caminho(deslocar(ts, esp / 2), e.fechado)} /><path d={caminho(deslocar(ts, -esp / 2), e.fechado)} />
            </g>
          </g>
        );
      })}

      {/* 5. Paredes cortadas: contorno grosso de todas e depois o miolo, para os encontros se fundirem */}
      <g fill="none" strokeLinecap="butt" filter={humanizada ? `url(#${prefixo}-sombra)` : undefined}>
        {paredesCortadas.map((e) => (
          <path key={`c${e.id}`} d={caminho(prolongado(e, lw(PENA.corte)), ehFechado(e))} stroke="var(--mc-tinta)" strokeWidth={espessuraDe(e) + 2 * lw(PENA.corte)} opacity={opac(e)} />
        ))}
        {paredesCortadas.map((e) => (
          <path key={`m${e.id}`} d={caminho(prolongado(e), ehFechado(e))} stroke={preenchimento(e)} strokeWidth={espessuraDe(e)} />
        ))}
      </g>

      {/* 5b. Projeção da cobertura (acima do plano de corte): tracejado, com cumeeira e espigões; o texto vem depois das etiquetas */}
      {telhados.map((e) => <ProjecaoTelhado key={e.id} el={e} u={u} opacidade={opac(e)} humanizada={humanizada} parte="linhas" />)}

      {/* 6. Vãos: porta, janela e portão abrem a parede e mostram o símbolo */}
      {els.filter((e) => itemDoCatalogo(e.item)?.desenho === "encaixe").map((e) => <Vao key={e.id} geo={geo} el={e} u={u} esq={porId.get(e.id)} camadas={camadas} opacidade={opac(e)} ocupados={ocupados} />)}

      {/* 7. Peças soltas: louças e caixas */}
      {els.filter((e) => itemDoCatalogo(e.item)?.desenho === "ponto" && !itemDoCatalogo(e.item)?.automatico && e.item !== "escada" && e.pontos?.[0]).map((e) => <Peca key={e.id} el={e} u={u} opacidade={opac(e)} />)}

      {/* 7a. Escadas (parte acima do corte tracejada, seta de subida) e pilares cortados */}
      {escadas.map((e) => <Escada2D key={e.id} el={e} u={u} opacidade={opac(e)} />)}
      {pilares.map((e) => <Pilares2D key={e.id} el={e} />)}
      {els.filter((e) => e.item === "platibanda" && e.pontos?.length).map((e) => {
        const ts = trechosDe(e);
        return (
          <g key={e.id} fill="none" stroke="var(--mc-tinta)" strokeWidth={lw(PENA.fina)} strokeDasharray={`${7 * u} ${3.5 * u}`}>
            <path d={caminho(deslocar(ts, 0.075), e.fechado)} /><path d={caminho(deslocar(ts, -0.075), e.fechado)} />
          </g>
        );
      })}

      {els.filter((e) => e.item === "guardacorpo" && e.pontos?.length).map((e) => (
        <g key={e.id} fill="none" stroke="var(--mc-tinta)" strokeWidth={lw(PENA.fina)}>
          <path d={caminho(deslocar(trechosDe(e), 0.03), false)} /><path d={caminho(deslocar(trechosDe(e), -0.03), false)} />
        </g>
      ))}

      {/* 7b. Legenda da cobertura, num canto livre do beiral */}
      {telhados.map((e, i) => telhados.findIndex((o) => textoDoTelhado(o) === textoDoTelhado(e)) === i
        && <ProjecaoTelhado key={`t${e.id}`} el={e} u={u} opacidade={opac(e)} humanizada={humanizada} ocupados={ocupados} parte="texto" />)}

      {/* 8. Acabamentos aplicados em face de parede */}
      {camadas.acabamentos && els.filter((e) => itemDoCatalogo(e.item)?.desenho === "face").map((e) => {
        const host = els.find((x) => x.id === e.hospedeiro);
        if (!host) return null;
        const esp = espessuraDe(host);
        const lado = (e.face ?? "A") === "A" ? 1 : -1;
        const pts = linhaDaFace(geo, host, lado * (esp / 2 + lw(PENA.corte) + 2.2 * u), e.intervalo);
        return <path key={e.id} d={caminho(pts)} fill="none" stroke={humanizada && e.item === "pintura" && e.situacao !== "remover" ? corDaPintura(propsDe(e).cor) : itemDoCatalogo(e.item)!.cor} strokeWidth={3 * u} strokeLinecap="butt" strokeLinejoin="miter" opacity={0.9 * (opac(e) ?? 1)} />;
      })}

      {/* 9. Textos: ambientes e raios das paredes curvas */}
      {camadas.ambientes && comRotulo.map((e) => <RotuloArea key={`r${e.id}`} geo={geo} el={e} u={u} faixaCotas={(espacoCotas[0] + 2 * espacoCotas[1] + 8) * u} ocupados={ocupados} />)}
      {camadas.cotas && paredesCortadas.concat(els.filter((e) => baixa(e))).map((e) => trechosDe(e).map((t, i) => (arcoDoTrecho(t) ? <CotaArco key={`${e.id}-${i}`} t={t} u={u} esp={espessuraDe(e)} /> : null)))}

      {/* 10. Cotas externas encadeadas */}
      {camadas.cotas && (() => {
        // Afastado demais para ler as parciais: fica só a cota total.
        const cadeias = cotasExternas(geo);
        const visiveis = 1 / u >= 26 ? cadeias : cadeias.filter((c) => c.marcas.length === 2).map((c) => ({ ...c, nivel: 0 }));
        return visiveis.map((c, i) => <CadeiaDeCotas key={i} c={c} u={u} espaco={espacoCotas} ocupados={ocupados} />);
      })()}

      {/* 11. Seleção e destaque */}
      {sobre && sobre !== selecionado && els.filter((e) => e.id === sobre).map((e) => <Halo key={`s${e.id}`} geo={geo} el={e} u={u} destaque sobre />)}
      {els.filter((e) => e.id === selecionado || destacados?.has(e.id)).map((e) => <Halo key={`h${e.id}`} geo={geo} el={e} u={u} destaque={e.id !== selecionado} />)}
    </g>
  );
}

function deslocarPts(pts: Ponto[], d: number): Ponto[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const L = distancia(a, b) || 1;
    return [p[0] - ((b[1] - a[1]) / L) * d, p[1] + ((b[0] - a[0]) / L) * d];
  });
}

// ------------------------------------------------------------------ áreas
function Area({ el, u, prefixo, reforma, opacidade, humanizada }: { el: Elemento; u: number; prefixo: string; reforma: boolean; opacidade?: number; humanizada?: boolean }) {
  const ts = trechosDe(el);
  const pts = amostrarPercurso(ts);
  if (pts.length < 3) return null;
  const d = caminho(pts, true);
  const p = propsDe(el);
  const remover = el.situacao === "remover";
  if (el.item === "piscina") return (
    <g opacity={opacidade} aria-label="Piscina">
      <path d={d} fill={humanizada ? "#148da6" : "#e1f1f5"} stroke={humanizada ? "#dfd5bc" : "var(--mc-tinta)"} strokeWidth={humanizada ? 0.16 : PENA.vista * u} />
      <path d={d} fill={humanizada ? `url(#${prefixo}-agua)` : "none"} />
    </g>
  );
  if (el.item === "deck") return <path d={d} fill={humanizada ? (p.material === "wpc" ? "#74685e" : "#a57950") : `url(#${prefixo}-concreto)`} stroke="var(--mc-tinta)" strokeWidth={PENA.vista * u} opacity={opacidade} />;
  if (el.item === "piso") {
    const lado = p.acabamento === "porcelanato" ? 0.6 : 0.45;
    // Reticulado só nas áreas molhadas (banheiro, cozinha, serviço, varanda), como em prancha.
    const molhada = /banh|wc|lavab|cozinha|copa|servi|lavand|varanda|sacada|vesti/i.test(el.nome ?? "");
    if (humanizada && !remover) {
      const textura = /banh|wc|lavab/i.test(el.nome ?? "") ? "molhado" : p.acabamento === "porcelanato" ? "porcelanato" : "ceramico";
      return (
        <g opacity={opacidade}>
          <path d={d} fill={`url(#${prefixo}-${textura})`} />
          {el.situacao === "existente" && <path d={d} fill="#ffffff" opacity={0.35} />}
          {reforma && el.situacao === "executar" && <path d={d} fill="none" stroke="#c0392b" strokeOpacity={0.5} strokeWidth={PENA.fina * u} />}
        </g>
      );
    }
    const mostraJunta = molhada && lado / u >= 6;
    const id = `${prefixo}-junta-${el.id}`;
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return (
      <g opacity={opacidade}>
        {mostraJunta && (
          <defs>
            <pattern id={id} width={lado} height={lado} patternUnits="userSpaceOnUse" x={Math.min(...xs)} y={Math.min(...ys)}>
              <path d={`M ${lado} 0 L 0 0 0 ${lado}`} fill="none" stroke="var(--mc-junta)" strokeWidth={PENA.fina * u * 0.7} />
            </pattern>
          </defs>
        )}
        <path d={d} fill={remover ? "#fbeec0" : el.situacao === "existente" ? "var(--mc-piso-existente)" : "var(--mc-piso)"} />
        {mostraJunta && !remover && <path d={d} fill={`url(#${id})`} />}
        {remover && <path d={d} fill="none" stroke="#b7950b" strokeWidth={PENA.vista * u} strokeDasharray={`${5 * u} ${3 * u}`} />}
        {reforma && el.situacao === "executar" && <path d={d} fill="none" stroke="#c0392b" strokeOpacity={0.5} strokeWidth={PENA.fina * u} />}
      </g>
    );
  }
  if (el.item === "calcada") return <g opacity={opacidade}><path d={d} fill="var(--mc-calcada)" /><path d={d} fill={`url(#${prefixo}-concreto)`} /><path d={d} fill="none" stroke="var(--mc-tinta)" strokeWidth={PENA.vista * u} /></g>;
  if (el.item === "canteiro" && humanizada) return <g opacity={opacidade}><path d={d} fill={`url(#${prefixo}-gramado)`} /><path d={d} fill="#6f9a52" opacity={0.18} /><path d={d} fill="none" stroke="#5f8a45" strokeWidth={PENA.vista * u} /></g>;
  if (el.item === "canteiro") return <g opacity={opacidade}><path d={d} fill="var(--mc-canteiro)" /><path d={d} fill={`url(#${prefixo}-grama)`} /><path d={d} fill="none" stroke="var(--mc-tinta)" strokeWidth={PENA.vista * u} /></g>;
  if (el.item === "forro") return <path d={d} fill="none" stroke="var(--mc-tinta)" strokeWidth={PENA.fina * u} strokeDasharray={`${3 * u} ${3 * u}`} opacity={opacidade ?? 0.7} />;
  if (el.item === "rampa") {
    const r = geometriaDaRampa(pts, p);
    if (!r) return null;
    const { x0, x1, y0, y1 } = r;
    const i = r.i;
    const cm = (y0 + y1) / 2, cx = (x0 + x1) / 2;
    // A seta aponta para onde a rampa sobe (o lado que encosta na casa).
    const pe: Ponto = r.sobe === "x1" ? [x0 + 0.2, cm] : r.sobe === "x0" ? [x1 - 0.2, cm] : r.sobe === "y1" ? [cx, y0 + 0.2] : [cx, y1 - 0.2];
    const topo: Ponto = r.sobe === "x1" ? [x1 - 0.2, cm] : r.sobe === "x0" ? [x0 + 0.2, cm] : r.sobe === "y1" ? [cx, y1 - 0.2] : [cx, y0 + 0.2];
    const a = pe, b = topo;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const s = 0.15;
    return (
      <g opacity={opacidade}>
        <path d={d} fill="var(--mc-calcada)" /><path d={d} fill="none" stroke="var(--mc-tinta)" strokeWidth={PENA.vista * u} />
        <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--mc-tinta)" strokeWidth={PENA.fina * u} />
        <path d={`M ${b[0]} ${b[1]} L ${b[0] - s * Math.cos(ang - 0.4)} ${b[1] - s * Math.sin(ang - 0.4)} L ${b[0] - s * Math.cos(ang + 0.4)} ${b[1] - s * Math.sin(ang + 0.4)} Z`} fill="var(--mc-tinta)" />
        <text x={(a[0] + b[0]) / 2} y={(a[1] + b[1]) / 2 - 3 * u} style={{ fontSize: 7 * u }} textAnchor="middle" fill="var(--mc-tinta)">{`RAMPA · i = ${n2(i * 100)}%`}</text>
      </g>
    );
  }
  // Reparos do pavimento: fresagem (fresado claro), tapa-buraco (remendo de concreto asfáltico).
  if (el.item === "fresagem") return <g opacity={opacidade}><path d={d} fill={humanizada ? "#8b8b86" : "rgba(120,120,115,0.25)"} /><path d={d} fill={`url(#${prefixo}-terra)`} opacity={0.35} /><path d={d} fill="none" stroke="var(--mc-tinta)" strokeWidth={PENA.vista * u} strokeDasharray={`${6 * u} ${2 * u}`} /></g>;
  if (el.item === "tapaBuraco") return <g opacity={opacidade}><path d={d} fill={humanizada ? "#262626" : "rgba(40,40,40,0.35)"} /><path d={d} fill="none" stroke="var(--mc-tinta)" strokeWidth={PENA.vista * u} /></g>;
  if (el.item === "laje") return <path d={d} fill="none" stroke="var(--mc-tinta)" strokeWidth={PENA.fina * u} strokeDasharray={`${8 * u} ${4 * u}`} opacity={opacidade} />;
  // Escavação, aterro, base: hachura de terra, contorno tracejado.
  return <g opacity={opacidade}><path d={d} fill={el.item === "base" ? "rgba(140,140,130,0.18)" : "rgba(169,129,79,0.12)"} /><path d={d} fill={`url(#${prefixo}-terra)`} /><path d={d} fill="none" stroke="#8a6a3d" strokeWidth={PENA.vista * u} strokeDasharray={`${8 * u} ${3 * u}`} /></g>;
}

function caixaDaEdificacao(geo: Geometria): [number, number, number, number] | undefined {
  const pts = geo.elementos.filter(cortada).flatMap((e) => amostrarPercurso(trechosDe(e)));
  if (!pts.length) return undefined;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function RotuloArea({ geo, el, u, faixaCotas, ocupados }: { geo: Geometria; el: Elemento; u: number; faixaCotas: number; ocupados?: Map<string, Caixa> }) {
  const ts = trechosDe(el);
  if (ts.length < 3) return null;
  const caixa = el.item === "piso" ? undefined : caixaDaEdificacao(geo);
  const [x0, y0] = pontoDoRotulo(ts, caixa);
  // Área externa colada na edificação: a faixa das cotas passa ali; o nome some e a área segue no orçamento.
  if (caixa && Math.hypot(Math.max(caixa[0] - x0, 0, x0 - caixa[2]), Math.max(caixa[1] - y0, 0, y0 - caixa[3])) < faixaCotas) return null;
  const m = medidaPrincipal(geo, el);
  const pts = amostrarPercurso(ts);
  const larg = (Math.max(...pts.map((p) => p[0])) - Math.min(...pts.map((p) => p[0]))) / u;
  const alt = (Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]))) / u;
  const item = itemDoCatalogo(el.item)!;
  const uso = el.item === "piso" ? item.props.find((x) => x.chave === "uso")?.opcoes?.find((o) => o.valor === propsDe(el).uso)?.nome : undefined;
  const nome = (el.nome ?? (el.item === "piso" ? uso ?? "Ambiente" : item.nome)).toUpperCase();
  // Textos encolhem com o ambiente; somem quando não cabem.
  const textoArea = el.item === "piso" ? `A = ${n2(m.valor)} ${unidadeMedida(m.unidade)}` : `${n2(m.valor)} ${unidadeMedida(m.unidade)}`;
  const f = Math.min(11, (larg * 0.86) / (nome.length * 0.7), (larg * 0.86) / (textoArea.length * 0.5), alt / 3.6);
  if (f < 6.5) return null; // não cabe: a área continua no painel e no quadro de áreas
  const s = (v: number) => v * u * (f / 11);
  const p = propsDe(el);
  const dims = el.item === "piso" ? dimensoesDoRetangulo(el) : null;
  const linhas: { t: string; tam: number; peso?: number; cor?: string }[] = el.item === "piso"
    ? [
      { t: nome, tam: 11, peso: 700 },
      { t: textoArea, tam: 9.5 },
      ...(alt > 52 ? [{ t: [ACABAMENTO[String(p.acabamento)] ?? "", dims ? `${n2(dims[0])} × ${n2(dims[1])}` : ""].filter(Boolean).join(" · "), tam: 8.5, cor: "var(--mc-tinta-suave)" }] : []),
    ]
    : [{ t: nome, tam: 9, peso: 650, cor: "var(--mc-tinta-suave)" }, { t: textoArea, tam: 8.5, cor: "var(--mc-tinta-suave)" }];
  // A linha de acabamento só entra se couber na largura do ambiente.
  if (linhas.length === 3 && linhas[2].t.length * s(linhas[2].tam) * 0.56 > larg * u * 0.92) linhas.pop();
  const altura = linhas.reduce((a, l) => a + s(l.tam) * 1.25, 0);
  // Desvia das etiquetas de portas e janelas, sem sair do ambiente.
  const largTexto = Math.max(...linhas.map((l) => l.t.length * s(l.tam) * 0.58));
  const caixaEm = (xc: number, yc: number): Caixa => [xc - largTexto / 2, yc - altura / 2, xc + largTexto / 2, yc + altura / 2];
  // Primeiro sobe ou desce; se não der, encosta o texto para um dos lados do ambiente.
  const folga = Math.max(0, (larg * u - largTexto) / 2 - 0.1);
  let x = x0, y = y0;
  if (ocupados) {
    const passos = [0, ...Array.from({ length: 14 }, (_, i) => [(i + 1) / 10, -(i + 1) / 10]).flat()];
    busca: for (const kx of [0, -1, 1]) {
      for (const k of passos) {
        const xc = x0 + kx * folga, yc = y0 + k * altura;
        if ((k !== 0 || kx !== 0) && [[xc - largTexto / 2, yc - altura / 2], [xc + largTexto / 2, yc + altura / 2], [xc - largTexto / 2, yc + altura / 2], [xc + largTexto / 2, yc - altura / 2]].some((q) => !dentro(ts, q as Ponto))) continue;
        if (![...ocupados.values()].some((o) => cruza(o, caixaEm(xc, yc)))) { x = xc; y = yc; break busca; }
      }
    }
  }
  let yy = y - altura / 2;
  return (
    <g className="pt-rotulo" pointerEvents="none">
      {linhas.map((l, i) => { yy += s(l.tam) * 1.25; return <text key={i} x={x} y={yy - s(l.tam) * 0.28} textAnchor="middle" style={{ fontSize: s(l.tam), fontWeight: l.peso ?? 500 }} fill={l.cor ?? "var(--mc-tinta)"} stroke="var(--mc-piso)" strokeWidth={s(3)} paintOrder="stroke">{l.t}</text>; })}
    </g>
  );
}

// ------------------------------------------------------------------ vãos
type Caixa = [number, number, number, number];
const cruza = (a: Caixa, b: Caixa) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

function Vao({ geo, el, u, esq, camadas, opacidade, ocupados }: { geo: Geometria; el: Elemento; u: number; esq?: Esquadria; camadas: Camadas; opacidade?: number; ocupados?: Map<string, Caixa> }) {
  const host = geo.elementos.find((x) => x.id === el.hospedeiro);
  const r = host ? pontoNaPosicao(trechosDe(host), el.posicao ?? 0) : null;
  if (!host || !r) {
    const q = el.pontos?.[0];
    return q ? <circle cx={q[0]} cy={q[1]} r={0.3} fill="none" stroke="#c0392b" strokeWidth={2 * u} strokeDasharray={`${3 * u} ${3 * u}`} /> : null;
  }
  const p = propsDe(el);
  const w = Number(p.largura ?? 0.8);
  const e = espessuraDe(host);
  const ang = (Math.atan2(r.tangente[1], r.tangente[0]) * 180) / Math.PI;
  const peitoril = el.item === "janela" ? Number(p.peitoril ?? 1) : 0;
  const acima = el.item === "janela" && peitoril >= ALTURA_DO_CORTE; // janela alta: projeção tracejada
  const corta = cortada(host) && !acima;
  const remover = el.situacao === "remover";
  const tinta = remover ? "#b7950b" : el.situacao === "existente" ? "var(--mc-tinta-suave)" : "var(--mc-tinta)";
  const tracejado = remover ? `${5 * u} ${3 * u}` : undefined;
  const s = String(p.sentido ?? "A") === "B" ? -1 : 1;
  const borda = e / 2;
  const abertura = String(p.abertura ?? (el.item === "janela" ? "correr" : "abrir"));
  const arco = (cx: number, cy: number, raio: number, a0: number, a1: number) => {
    const n = 18;
    return caminho(Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * raio, cy + Math.sin(a) * raio] as Ponto; }));
  };
  const folha = 0.035;
  let simbolo: React.ReactNode = null;
  if (el.item === "porta" && abertura === "abrir") {
    const hx = String(p.lado ?? "esquerda") === "direita" ? w / 2 : -w / 2;
    const ox = -hx;
    const a0 = Math.atan2(s, 0), a1 = Math.atan2(0, ox - hx);
    simbolo = (
      <>
        <rect x={Math.min(hx, hx - Math.sign(hx) * folha)} y={s > 0 ? borda : -borda - w} width={folha} height={w} fill="var(--mc-folha, var(--mc-papel))" stroke={tinta} strokeWidth={PENA.vista * u} strokeDasharray={tracejado} />
        <path d={arco(hx, s * borda, w, a0, a1)} fill="none" stroke={tinta} strokeWidth={PENA.fina * u} strokeDasharray={tracejado} />
      </>
    );
  } else if (el.item === "porta") {
    simbolo = (
      <>
        <rect x={-w / 2} y={s > 0 ? borda : -borda - folha} width={w} height={folha} fill="var(--mc-folha, var(--mc-papel))" stroke={tinta} strokeWidth={PENA.vista * u} />
        <rect x={w / 2} y={s > 0 ? borda : -borda - folha} width={w} height={folha} fill="none" stroke={tinta} strokeWidth={PENA.fina * u} strokeDasharray={`${4 * u} ${2 * u}`} />
        <path d={`M ${-w / 4} ${s * (borda + folha + 5 * u)} L ${w / 4} ${s * (borda + folha + 5 * u)} m ${-4 * u} ${-2.5 * u} l ${4 * u} ${2.5 * u} l ${-4 * u} ${2.5 * u}`} fill="none" stroke={tinta} strokeWidth={PENA.fina * u} />
      </>
    );
  } else if (el.item === "portao" && abertura === "abrir") {
    const m = w / 2;
    simbolo = (
      <>
        <line x1={-w / 2} y1={s * borda} x2={-w / 2} y2={s * (borda + m)} stroke={tinta} strokeWidth={PENA.vista * u} />
        <line x1={w / 2} y1={s * borda} x2={w / 2} y2={s * (borda + m)} stroke={tinta} strokeWidth={PENA.vista * u} />
        <path d={arco(-w / 2, s * borda, m, Math.atan2(s, 0), 0)} fill="none" stroke={tinta} strokeWidth={PENA.fina * u} />
        <path d={arco(w / 2, s * borda, m, Math.atan2(s, 0), Math.PI)} fill="none" stroke={tinta} strokeWidth={PENA.fina * u} />
      </>
    );
  } else if (el.item === "portao") {
    simbolo = (
      <>
        <line x1={-w / 2} y1={s * (borda + 0.03)} x2={w / 2} y2={s * (borda + 0.03)} stroke={tinta} strokeWidth={PENA.vista * u * 1.4} />
        <line x1={w / 2} y1={s * (borda + 0.03)} x2={w * 1.5} y2={s * (borda + 0.03)} stroke={tinta} strokeWidth={PENA.fina * u} strokeDasharray={`${4 * u} ${2 * u}`} />
      </>
    );
  } else if (el.item === "janela") {
    const traco = acima ? `${6 * u} ${3 * u}` : tracejado;
    const largura = acima ? PENA.fina : PENA.vista;
    simbolo = (
      <>
        {/* Peitoril visto de cima (as faces da parede continuam abaixo do corte) */}
        <line x1={-w / 2} y1={borda} x2={w / 2} y2={borda} stroke={tinta} strokeWidth={largura * u} strokeDasharray={traco} />
        <line x1={-w / 2} y1={-borda} x2={w / 2} y2={-borda} stroke={tinta} strokeWidth={largura * u} strokeDasharray={traco} />
        {abertura === "correr" && !acima && (
          <>
            <rect x={-w / 2} y={0.004} width={w / 2 + 0.05} height={0.022} fill="var(--mc-vidro)" stroke={tinta} strokeWidth={PENA.fina * u} />
            <rect x={-0.05} y={-0.026} width={w / 2 + 0.05} height={0.022} fill="var(--mc-vidro)" stroke={tinta} strokeWidth={PENA.fina * u} />
          </>
        )}
        {(abertura === "basculante" || abertura === "maximar" || acima) && <rect x={-w / 2} y={-0.012} width={w} height={0.024} fill={acima ? "none" : "var(--mc-vidro)"} stroke={tinta} strokeWidth={PENA.fina * u} strokeDasharray={traco} />}
        {abertura === "abrir" && !acima && (
          <>
            <rect x={-w / 2} y={-0.012} width={w} height={0.024} fill="var(--mc-vidro)" stroke={tinta} strokeWidth={PENA.fina * u} />
            <path d={arco(-w / 2, -s * borda, w / 2, Math.atan2(-s, 0), 0)} fill="none" stroke={tinta} strokeWidth={PENA.fina * u} strokeDasharray={`${3 * u} ${2 * u}`} />
            <path d={arco(w / 2, -s * borda, w / 2, Math.atan2(-s, 0), Math.PI)} fill="none" stroke={tinta} strokeWidth={PENA.fina * u} strokeDasharray={`${3 * u} ${2 * u}`} />
          </>
        )}
      </>
    );
  }
  // Etiqueta do lado de fora do giro da porta, ou do lado que não é ambiente.
  const fora = (() => {
    if (el.item === "porta" || el.item === "portao") return -s;
    const teste = (lado: number): Ponto => [r.ponto[0] - r.tangente[1] * lado * (e / 2 + 0.4), r.ponto[1] + r.tangente[0] * lado * (e / 2 + 0.4)];
    const emAmbiente = (q: Ponto) => geo.elementos.some((x) => x.item === "piso" && x.pontos && dentro(trechosDe(x), q));
    // Janela: etiqueta do lado de dentro, para não cruzar as cotas externas.
    return emAmbiente(teste(-1)) && !emAmbiente(teste(1)) ? -1 : 1;
  })();
  // Em parede vertical o texto fica ao lado (alinhado pela ponta), sem cruzar a parede.
  const nx = -r.tangente[1] * fora, ny = r.tangente[0] * fora;
  const lateral = Math.abs(nx) > 0.7;
  const ancora = lateral ? (nx > 0 ? "start" : "end") : "middle";
  const dist = e / 2 + (lateral ? 6 : 13) * u;
  let tx = r.ponto[0] + nx * dist;
  let ty = r.ponto[1] + ny * dist - (lateral ? 3 * u : 0);
  const mostraEtiqueta = camadas.esquadrias && esq && w / u >= 22 && 1 / u >= 40;
  if (mostraEtiqueta && ocupados) {
    // Largura aproximada do texto (7,5 pt, ~0,55 em por caractere); desce a etiqueta se cruzar outra.
    const larg = Math.max(esq!.rotulo.length * 7.5 * 0.56, esq!.codigo.length * 9.5 * 0.62) * u;
    const caixa = (x: number, y: number): Caixa => {
      const x0 = ancora === "start" ? x : ancora === "end" ? x - larg : x - larg / 2;
      return [x0, y - 10 * u, x0 + larg, y + 10 * u];
    };
    // Se cruzar outra etiqueta, desliza ao longo da parede (nunca para cima dela).
    const [dx, dy] = r.tangente;
    const L = lateral ? 22 : larg / u + 6;
    const tentativas: [number, number][] = [[0, 0], [0, 16], [L, 0], [-L, 0], [L, 16], [-L, 16], [2 * L, 0], [-2 * L, 0]];
    for (const [ao, fo] of tentativas) {
      const x = tx + (dx * ao + nx * fo) * u, y = ty + (dy * ao + ny * fo) * u;
      if (![...ocupados].some(([id, o]) => id !== el.id && cruza(o, caixa(x, y)))) { tx = x; ty = y; break; }
    }
    ocupados.set(el.id, caixa(tx, ty));
  }
  return (
    <g opacity={opacidade}>
      <g transform={`translate(${r3(r.ponto[0])} ${r3(r.ponto[1])}) rotate(${r3(ang)})`}>
        {corta && <rect x={-w / 2} y={-e / 2 - PENA.corte * u * 1.6} width={w} height={e + PENA.corte * u * 3.2} fill="var(--mc-fundo-vao)" />}
        {corta && (
          <g stroke={remover ? "#b7950b" : "var(--mc-tinta)"} strokeWidth={PENA.corte * u}>
            <line x1={-w / 2} y1={-e / 2 - PENA.corte * u * 0.5} x2={-w / 2} y2={e / 2 + PENA.corte * u * 0.5} />
            <line x1={w / 2} y1={-e / 2 - PENA.corte * u * 0.5} x2={w / 2} y2={e / 2 + PENA.corte * u * 0.5} />
          </g>
        )}
        {simbolo}
      </g>
      {mostraEtiqueta && (
        <g pointerEvents="none" className="pt-etiqueta">
          <text x={tx} y={ty - 1 * u} textAnchor={ancora} style={{ fontSize: 9.5 * u, fontWeight: 700 }} fill={tinta} stroke="var(--mc-papel)" strokeWidth={3 * u} paintOrder="stroke">{esq!.codigo}</text>
          <text x={tx} y={ty + 8 * u} textAnchor={ancora} style={{ fontSize: 7.5 * u }} fill="var(--mc-tinta-suave)" stroke="var(--mc-papel)" strokeWidth={3 * u} paintOrder="stroke">{esq!.rotulo}</text>
        </g>
      )}
    </g>
  );
}

// ------------------------------------------------------------------ peças
/** Legenda da projeção do telhado; águas iguais repetem o mesmo texto, que vai uma vez só na planta. */
function textoDoTelhado(el: Elemento): string | null {
  const p = propsDe(el);
  const g = geometriaDoTelhado(el.pontos ?? [], p);
  if (!g) return null;
  return `Projeção da cobertura · ${ROTULO_FORMA[g.forma]} · ${ROTULO_TELHA[String(p.telha) as TelhaTipo] ?? ""} · i = ${n2(g.i * 100).replace(",00", "")}%`;
}

function ProjecaoTelhado({ el, u, opacidade, humanizada, ocupados, parte }: { el: Elemento; u: number; opacidade?: number; humanizada?: boolean; ocupados?: Map<string, Caixa>; parte: "linhas" | "texto" }) {
  const p = propsDe(el);
  const g = geometriaDoTelhado(el.pontos ?? [], p);
  if (!g) return null;
  const cor = humanizada ? "#8a4a2a" : "var(--mc-tinta)";
  const tracejado = `${7 * u} ${3.5 * u}`;
  const eixo = `${14 * u} ${3 * u} ${2 * u} ${3 * u}`;
  const linha = (a: Ponto, b: Ponto, k: number) => <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />;
  const texto = textoDoTelhado(el) ?? "";
  const fs = 7.5 * u;
  const larg = texto.length * fs * 0.55;
  const cabe = larg < g.x1 - g.x0 - 0.3;
  // Nos quatro cantos do beiral, o primeiro que não cruza etiqueta de porta, janela ou outro texto.
  let pos: { x: number; y: number; ancora: "start" | "end" } | null = null;
  if (parte === "texto" && cabe && 1 / u >= 30) {
    const cantos = [
      { x: g.x0 + 0.15, y: g.y0 + 0.12 + fs, ancora: "start" as const },
      { x: g.x1 - 0.15, y: g.y0 + 0.12 + fs, ancora: "end" as const },
      { x: g.x0 + 0.15, y: g.y1 - 0.12, ancora: "start" as const },
      { x: g.x1 - 0.15, y: g.y1 - 0.12, ancora: "end" as const },
    ];
    const caixa = (c: (typeof cantos)[number]): Caixa => {
      const x0 = c.ancora === "start" ? c.x : c.x - larg;
      return [x0, c.y - fs * 1.1, x0 + larg, c.y + fs * 0.3];
    };
    const chave = `telhado:${el.id}`;
    pos = cantos.find((c) => !ocupados || ![...ocupados].some(([id, o]) => id !== chave && cruza(o, caixa(c)))) ?? null;
    if (pos && ocupados) ocupados.set(chave, caixa(pos));
  }
  return (
    <g opacity={opacidade} fill="none" stroke={cor} className="pt-telhado">
      {parte === "linhas" && <rect x={g.x0} y={g.y0} width={g.x1 - g.x0} height={g.y1 - g.y0} strokeWidth={PENA.vista * u} strokeDasharray={tracejado} />}
      {parte === "linhas" && (
        <g strokeWidth={PENA.fina * u} strokeDasharray={eixo}>
          {g.cumeeira && linha(g.cumeeira[0], g.cumeeira[1], 0)}
          {g.espigoes.map((s, i) => linha(s[0], s[1], i + 1))}
        </g>
      )}
      {pos && (
        <text x={pos.x} y={pos.y} textAnchor={pos.ancora} style={{ fontSize: fs }} fill={cor} stroke="none" className="pt-cota-texto">{texto}</text>
      )}
    </g>
  );
}

function Peca({ el, u, opacidade }: { el: Elemento; u: number; opacidade?: number }) {
  const [x, y] = el.pontos![0];
  const t = "var(--mc-tinta)";
  const v = PENA.vista * u, f = PENA.fina * u;
  const remover = el.situacao === "remover";
  return (
    <g transform={`translate(${r3(x)} ${r3(y)}) rotate(${el.rotacao ?? 0})`} opacity={opacidade} strokeDasharray={remover ? `${4 * u} ${2 * u}` : undefined}>
      {el.item === "caixa" && <><rect x={-0.4} y={-0.4} width={0.8} height={0.8} fill="var(--mc-papel)" stroke={t} strokeWidth={v} /><rect x={-0.3} y={-0.3} width={0.6} height={0.6} fill="none" stroke={t} strokeWidth={f} /><path d="M -0.3 -0.3 L 0.3 0.3 M 0.3 -0.3 L -0.3 0.3" stroke={t} strokeWidth={f} /></>}
      {el.item === "bacia" && (
        <>
          <rect x={-0.19} y={-0.36} width={0.38} height={0.17} rx={0.03} fill="var(--mc-papel)" stroke={t} strokeWidth={v} />
          <path d="M -0.17 -0.19 L -0.17 0.02 C -0.17 0.28 0.17 0.28 0.17 0.02 L 0.17 -0.19 Z" fill="var(--mc-papel)" stroke={t} strokeWidth={v} />
          <ellipse cx={0} cy={0.02} rx={0.11} ry={0.15} fill="none" stroke={t} strokeWidth={f} />
        </>
      )}
      {el.item === "lavatorio" && (
        <>
          <path d="M -0.28 -0.22 L 0.28 -0.22 L 0.28 0.02 C 0.28 0.22 -0.28 0.22 -0.28 0.02 Z" fill="var(--mc-papel)" stroke={t} strokeWidth={v} />
          <ellipse cx={0} cy={0.0} rx={0.18} ry={0.12} fill="none" stroke={t} strokeWidth={f} />
          <circle cx={0} cy={-0.16} r={0.02} fill={t} />
        </>
      )}
      {el.item === "bocaDeLobo" && (() => {
        // Caixa (largura interna 1,00 ou 2,20 m) atrás da guia; a abertura fica na face voltada para a rua (y negativo).
        const w = String(el.props?.tipo) === "dupla" ? 2.5 : 1.3;
        return <><rect x={-w / 2} y={-0.45} width={w} height={0.9} fill="var(--mc-papel)" stroke={t} strokeWidth={v} /><rect x={-w / 2 + 0.15} y={-0.3} width={w - 0.3} height={0.6} fill="none" stroke={t} strokeWidth={f} />
          {String(el.props?.grelha) === "sim" && <path d={Array.from({ length: Math.round((w - 0.3) / 0.08) }, (_, i) => `M ${r3(-w / 2 + 0.19 + i * 0.08)} -0.25 L ${r3(-w / 2 + 0.19 + i * 0.08)} 0.25`).join(" ")} stroke={t} strokeWidth={f} />}</>;
      })()}
      {el.item === "tacha" && <rect x={-0.05} y={-0.05} width={0.1} height={0.1} fill="#e8b400" stroke={t} strokeWidth={f} />}
      {(el.item === "pocoVisita" || el.item === "pvEsgoto") && (() => { const r = el.item === "pvEsgoto" ? (el.props?.tipo === "tijolo12" ? 0.6 : el.props?.tipo === "tijolo08" ? 0.4 : 0.5) : Number(el.props?.diametro ?? 1.2) / 2; return <><circle r={r + 0.1} fill="var(--mc-papel)" stroke={t} strokeWidth={v} /><circle r={r} fill="none" stroke={t} strokeWidth={f} /><circle r={0.3} fill="none" stroke={t} strokeWidth={v} /></>; })()}
      {el.item === "lixeira" && <><circle cx={-0.22} r={0.2} fill="var(--mc-papel)" stroke={t} strokeWidth={v} /><circle cx={0.22} r={0.2} fill="var(--mc-papel)" stroke={t} strokeWidth={v} /><circle r={0.03} fill={t} /></>}
      {el.item === "arvore" && <><circle r={1.2} fill="none" stroke={t} strokeWidth={f} strokeDasharray={`${0.15} ${0.08}`} /><circle r={0.12} fill="var(--mc-papel)" stroke={t} strokeWidth={v} /><path d="M -0.4 0 L 0.4 0 M 0 -0.4 L 0 0.4" stroke={t} strokeWidth={f} /></>}
      {el.item === "placa" && <><path d="M -0.3 0 L 0.3 0" stroke={t} strokeWidth={v} /><circle r={0.04} fill={t} /></>}
      {el.item === "poste" && (() => {
        // Poste: pé do fuste, braço de 1,5 m até a luminária e o retângulo da luminária.
        const a = 1.5;
        const lados = String(el.props?.tipo) === "duplo" ? [1, -1] : [1];
        return <><circle r={0.12} fill="var(--mc-papel)" stroke={t} strokeWidth={v} />{lados.map((s) => <g key={s}><path d={`M ${0.12 * s} 0 L ${a * s} 0`} stroke={t} strokeWidth={v} /><rect x={s > 0 ? a : -a - 0.75} y={-0.14} width={0.75} height={0.28} fill="var(--mc-papel)" stroke={t} strokeWidth={f} /></g>)}</>;
      })()}
      {!["caixa", "bacia", "lavatorio", "bocaDeLobo", "pocoVisita", "pvEsgoto", "tacha", "lixeira", "arvore", "placa", "poste"].includes(el.item) && <rect x={-0.3} y={-0.3} width={0.6} height={0.6} fill="var(--mc-papel)" stroke={t} strokeWidth={v} />}
    </g>
  );
}

/** Escada em planta: degraus até o plano de corte em traço contínuo, acima dele tracejados, linha de quebra e seta "SOBE". */
function Escada2D({ el, u, opacidade }: { el: Elemento; u: number; opacidade?: number }) {
  const g = geometriaDaEscada(el.pontos![0], el.rotacao ?? 0, propsDe(el));
  const t = "var(--mc-tinta)";
  const seta = g.seta;
  const fim = seta[seta.length - 1], antes = seta[seta.length - 2] ?? seta[0];
  const ang = Math.atan2(fim[1] - antes[1], fim[0] - antes[0]);
  const s = 0.18;
  const ini = seta[0];
  return (
    <g opacity={opacidade} className="pt-escada">
      <path d={caminho(g.contorno, true)} fill="var(--mc-papel)" stroke="none" />
      {g.degraus.map((d, i) => (
        <path key={i} d={caminho(d.pontos, true)} fill={d.patamar ? "var(--mc-piso)" : "none"} stroke={t} strokeWidth={PENA.fina * u}
          strokeDasharray={d.topo > ALTURA_DO_CORTE + 1e-6 ? `${4 * u} ${2.5 * u}` : undefined} />
      ))}
      {g.forma !== "helicoidal" && <path d={caminho(g.contorno, true)} fill="none" stroke={t} strokeWidth={PENA.vista * u} />}
      {g.forma === "helicoidal" && <circle cx={el.pontos![0][0]} cy={el.pontos![0][1]} r={0.075} fill={t} />}
      <path d={caminho(seta)} fill="none" stroke={t} strokeWidth={PENA.fina * u} />
      <circle cx={ini[0]} cy={ini[1]} r={0.05} fill={t} />
      <path d={`M ${fim[0]} ${fim[1]} L ${fim[0] - s * Math.cos(ang - 0.38)} ${fim[1] - s * Math.sin(ang - 0.38)} L ${fim[0] - s * Math.cos(ang + 0.38)} ${fim[1] - s * Math.sin(ang + 0.38)} Z`} fill={t} />
      <text x={ini[0]} y={ini[1] + 11 * u} style={{ fontSize: 7 * u, fontWeight: 600 }} textAnchor="middle" fill={t}>SOBE</text>
    </g>
  );
}

/** Pilares cortados pelo plano de corte: retângulo cheio, girado com a parede. */
function Pilares2D({ el }: { el: Elemento }) {
  const p = propsDe(el);
  const giros = String(p.giros ?? "").split(";").map(Number);
  const larguras = String(p.larguras ?? "").split(";").map(Number);
  return (
    <g className="pt-pilar">
      {el.pontos!.map(([x, y], i) => {
        const b = larguras[i] || 0.15, h = 0.3;
        return <rect key={i} x={-h / 2} y={-b / 2} width={h} height={b} fill="var(--mc-tinta)" opacity={0.82} transform={`translate(${r3(x)} ${r3(y)}) rotate(${giros[i] || 0})`} />;
      })}
    </g>
  );
}

// ------------------------------------------------------------------ cotas
/** Cota de um trecho reto, com traço oblíquo de 45° nas extremidades e o texto acima da linha. */
export function CotaLinear({ a, b, u, deslocamento = 18, texto, cor = "var(--mc-cota)" }: { a: Ponto; b: Ponto; u: number; deslocamento?: number; texto?: string; cor?: string }) {
  const L = distancia(a, b);
  if (L < 0.01) return null;
  const n: Ponto = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
  const off = deslocamento * u;
  const A: Ponto = [a[0] + n[0] * off, a[1] + n[1] * off], B: Ponto = [b[0] + n[0] * off, b[1] + n[1] * off];
  let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const virar = ang > 90 || ang < -90;
  if (virar) ang += 180;
  const meio: Ponto = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  const lado = Math.sign(deslocamento) || 1;
  const tx = meio[0] + n[0] * 4.5 * u * lado, ty = meio[1] + n[1] * 4.5 * u * lado;
  const tique = (p: Ponto) => {
    const t: Ponto = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const d: Ponto = [(t[0] + n[0]) * 3.2 * u, (t[1] + n[1]) * 3.2 * u];
    return <line x1={p[0] - d[0]} y1={p[1] - d[1]} x2={p[0] + d[0]} y2={p[1] + d[1]} strokeWidth={PENA.vista * u * 1.2} />;
  };
  return (
    <g className="pt-cota" stroke={cor} fill="none">
      <line x1={A[0] - (b[0] - a[0]) / L * 3 * u} y1={A[1] - (b[1] - a[1]) / L * 3 * u} x2={B[0] + (b[0] - a[0]) / L * 3 * u} y2={B[1] + (b[1] - a[1]) / L * 3 * u} strokeWidth={PENA.fina * u} />
      <line x1={a[0] + n[0] * 3 * u * lado} y1={a[1] + n[1] * 3 * u * lado} x2={A[0] + n[0] * 3 * u * lado} y2={A[1] + n[1] * 3 * u * lado} strokeWidth={PENA.fina * u} />
      <line x1={b[0] + n[0] * 3 * u * lado} y1={b[1] + n[1] * 3 * u * lado} x2={B[0] + n[0] * 3 * u * lado} y2={B[1] + n[1] * 3 * u * lado} strokeWidth={PENA.fina * u} />
      {tique(A)}{tique(B)}
      <text x={tx} y={ty} textAnchor="middle" dominantBaseline={virar === lado > 0 ? "hanging" : "auto"} transform={`rotate(${ang} ${tx} ${ty})`} style={{ fontSize: 10 * u }} fill="var(--mc-cota-texto)" stroke="none" className="pt-cota-texto">
        {texto ?? n2(L)}
      </text>
    </g>
  );
}

function CadeiaDeCotas({ c, u, espaco, ocupados }: { c: Cadeia; u: number; espaco: [number, number]; ocupados?: Map<string, Caixa> }) {
  const horizontal = c.lado === "N" || c.lado === "S";
  const fora = c.lado === "N" || c.lado === "O" ? -1 : 1;
  // A cadeia passa por fora das etiquetas de portas, janelas e do telhado que ficam do lado de fora desta fachada.
  let livre = 0;
  for (const [x0, y0, x1, y1] of ocupados?.values() ?? []) {
    // Distância, para fora da face, da borda mais afastada da etiqueta.
    const longe = horizontal ? (fora < 0 ? c.face - y0 : y1 - c.face) : (fora < 0 ? c.face - x0 : x1 - c.face);
    const [a, b] = horizontal ? [x0, x1] : [y0, y1];
    if (longe <= 0 || b < c.marcas[0] || a > c.marcas[c.marcas.length - 1]) continue;
    livre = Math.max(livre, longe / u);
  }
  // O texto da cota fica acima (ou à esquerda) da linha: nos lados S e L ele vira para dentro e pede mais folga.
  const off = (Math.max(espaco[0], livre + (livre ? 18 : 0)) + c.nivel * espaco[1]) * u * fora;
  const linha = c.face + off;
  const ponto = (v: number): Ponto => (horizontal ? [v, linha] : [linha, v]);
  const extensao = (v: number): [Ponto, Ponto] => (horizontal ? [[v, c.face + fora * 5 * u], [v, linha + fora * 3 * u]] : [[c.face + fora * 5 * u, v], [linha + fora * 3 * u, v]]);
  const tique = (v: number) => { const p = ponto(v); return <line key={`t${v}`} x1={p[0] - 3.2 * u} y1={p[1] + 3.2 * u} x2={p[0] + 3.2 * u} y2={p[1] - 3.2 * u} strokeWidth={PENA.vista * u * 1.2} />; };
  const a = ponto(c.marcas[0]), b = ponto(c.marcas[c.marcas.length - 1]);
  return (
    <g className="pt-cota" stroke="var(--mc-cota)" fill="none">
      <line x1={a[0] - (horizontal ? 3 * u : 0)} y1={a[1] - (horizontal ? 0 : 3 * u)} x2={b[0] + (horizontal ? 3 * u : 0)} y2={b[1] + (horizontal ? 0 : 3 * u)} strokeWidth={PENA.fina * u} />
      {c.marcas.map((v) => { const [p, q] = extensao(v); return <Fragment key={v}><line x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} strokeWidth={PENA.fina * u} />{tique(v)}</Fragment>; })}
      {(() => {
        // Textos que não cabem lado a lado vão para o outro lado da linha (e, se preciso, para uma terceira faixa).
        const faixas: [number, number][][] = [[], [], [], [], []];
        return c.marcas.slice(1).map((v, i) => {
          const v0 = c.marcas[i], L = v - v0;
          const curto = L / u < 26;
          const fs = (curto ? 8 : 10) * u;
          const m = (v + v0) / 2;
          const meia = (n2(L).length * 0.56 * fs) / 2 + 1.2 * u;
          let f = faixas.findIndex((fx) => fx.every(([x0, x1]) => m + meia <= x0 || m - meia >= x1));
          if (f < 0) f = 0;
          faixas[f].push([m - meia, m + meia]);
          // Faixas alternadas: 0 e pares acima (ou à esquerda) da linha, ímpares do outro lado, cada par mais afastado.
          const d = f % 2 === 0 ? -3 * u - fs * 1.05 * (f / 2) : 3 * u + fs * 0.78 + fs * 1.05 * ((f - 1) / 2);
          const pos: Ponto = horizontal ? [m, linha + d] : [linha + d, m];
          return (
            <text key={`x${i}`} x={pos[0]} y={pos[1]} textAnchor="middle" transform={horizontal ? undefined : `rotate(-90 ${pos[0]} ${pos[1]})`} style={{ fontSize: fs }} fill="var(--mc-cota-texto)" stroke="var(--mc-papel)" strokeWidth={2.5 * u} paintOrder="stroke" className="pt-cota-texto">
              {n2(L)}
            </text>
          );
        });
      })()}
    </g>
  );
}

function CotaArco({ t, u, esp }: { t: Trecho; u: number; esp: number }) {
  const arco = arcoDoTrecho(t);
  if (!arco) return null;
  const pts = amostrar(t, 24);
  const m = pts[Math.floor(pts.length / 2)];
  const dx = m[0] - arco.centro[0], dy = m[1] - arco.centro[1];
  const L = Math.hypot(dx, dy) || 1;
  const d = esp / 2 + 14 * u;
  const p: Ponto = [m[0] + (dx / L) * d, m[1] + (dy / L) * d];
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  return (
    <text x={p[0]} y={p[1]} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${ang} ${p[0]} ${p[1]})`} style={{ fontSize: 9.5 * u }} fill="var(--mc-cota-texto)" stroke="var(--mc-papel)" strokeWidth={3 * u} paintOrder="stroke" className="pt-cota-texto">
      R {n2(arco.raio)} · {n2(arco.raio * arco.angulo)} m
    </text>
  );
}

// ------------------------------------------------------------------ seleção
function Halo({ geo, el, u, destaque, sobre }: { geo: Geometria; el: Elemento; u: number; destaque: boolean; sobre?: boolean }) {
  const cor = sobre ? "rgba(25,182,194,0.26)" : destaque ? "rgba(25,182,194,0.45)" : "rgba(242,140,40,0.42)";
  const d = itemDoCatalogo(el.item)?.desenho;
  if (d === "linha" || d === "percurso") {
    const pts = amostrarPercurso(trechosDe(el));
    const esp = d === "percurso" ? (propsDe(el).largura != null && !["tubo", "redeAgua", "redeEsgoto"].includes(el.item) ? Number(propsDe(el).largura) : Number(propsDe(el).diametro ?? 400) / 1000) : espessuraDe(el);
    return <path d={caminho(pts, el.fechado)} fill="none" stroke={cor} strokeWidth={esp + 10 * u} strokeLinejoin="round" strokeLinecap="round" pointerEvents="none" />;
  }
  if (d === "area") return <path d={caminho(amostrarPercurso(trechosDe(el)), true)} fill={cor} fillOpacity={0.5} stroke={cor} strokeWidth={4 * u} pointerEvents="none" />;
  if (d === "encaixe") {
    const host = geo.elementos.find((x) => x.id === el.hospedeiro);
    const r = host ? pontoNaPosicao(trechosDe(host), el.posicao ?? 0) : null;
    if (!r || !host) return null;
    const w = Number(propsDe(el).largura ?? 0.8), e = espessuraDe(host);
    return <rect x={-w / 2 - 5 * u} y={-e / 2 - 5 * u} width={w + 10 * u} height={e + 10 * u} rx={3 * u} fill={cor} transform={`translate(${r.ponto[0]} ${r.ponto[1]}) rotate(${(Math.atan2(r.tangente[1], r.tangente[0]) * 180) / Math.PI})`} pointerEvents="none" />;
  }
  if (d === "face") {
    const host = geo.elementos.find((x) => x.id === el.hospedeiro);
    if (!host) return null;
    const esp = espessuraDe(host);
    const lado = (el.face ?? "A") === "A" ? 1 : -1;
    return <path d={caminho(linhaDaFace(geo, host, lado * (esp / 2 + 4 * u), el.intervalo))} fill="none" stroke={cor} strokeWidth={9 * u} strokeLinejoin="miter" pointerEvents="none" />;
  }
  if (d === "ponto" && el.pontos?.[0]) return <circle cx={el.pontos[0][0]} cy={el.pontos[0][1]} r={0.5 + 4 * u} fill={cor} pointerEvents="none" />;
  return null;
}

export const usaConvencaoDeReforma = (tipo: string, geo: Geometria) => tipo === "reforma" || geo.elementos.some((e) => e.situacao !== "executar");
export { alturaDe };
