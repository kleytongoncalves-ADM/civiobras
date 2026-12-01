/**
 * Prancha impressa da planta baixa (A3 paisagem), no padrão da NBR 6492:2021:
 * desenho em escala usual, norte, escala numérica e gráfica, convenções, quadro de áreas,
 * quadro de esquadrias e carimbo no canto inferior direito.
 * Só aparece na impressão (Ctrl+P ou botão Imprimir do modo construção).
 */
import Image from "next/image";
import { amostrarPercurso } from "@/servicos/planta/geometria";
import { ambientes, descricaoAbertura, escalaQueCabe, esquadrias, quadroDeEsquadrias } from "@/servicos/planta/desenho";
import { medidasDoContorno, n2, trechosDe, type Geometria } from "@/servicos/planta/quantitativos";
import { ROTULO_TIPO_ESTUDO, type TipoEstudo } from "@/servicos/planta/catalogo";
import { CAMADAS_PADRAO, DefsPlanta, PlantaTecnica } from "./PlantaTecnica";

type Props = {
  geo: Geometria; reforma: boolean; base: string; revisao: number; orgao: string; autor: string;
  estudo: { nome: string; tipo: TipoEstudo; obra: { codigo: string; nome: string } | null };
};

// Folha A3 paisagem (mm) e áreas úteis
const FOLHA = { l: 420, a: 297 };
const MARGEM = { esq: 25, dir: 10, sup: 10, inf: 10 };
const COLUNA = 118; // coluna de quadros e carimbo
const PT_MM = 0.25; // 1 ponto de pena = 0,25 mm

export function Prancha({ geo, reforma, base, revisao, orgao, autor, estudo }: Props) {
  const pts = geo.elementos.flatMap((e) => (e.pontos?.length ? amostrarPercurso(trechosDe(e)) : []));
  const folga = 2.6;
  let x0 = 0, y0 = 0, x1 = geo.terreno.largura, y1 = geo.terreno.profundidade;
  if (pts.length) {
    x0 = Math.min(...pts.map((p) => p[0])) - folga; x1 = Math.max(...pts.map((p) => p[0])) + folga;
    y0 = Math.min(...pts.map((p) => p[1])) - folga; y1 = Math.max(...pts.map((p) => p[1])) + folga;
  }
  const areaL = FOLHA.l - MARGEM.esq - MARGEM.dir - COLUNA - 8, areaA = FOLHA.a - MARGEM.sup - MARGEM.inf - 16;
  const E = escalaQueCabe(x1 - x0, y1 - y0, areaL, areaA);
  const W = (areaL * E) / 1000, H = (areaA * E) / 1000;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const u = (PT_MM * E) / 1000;
  const hoje = new Date().toLocaleDateString("pt-BR");
  const lista = quadroDeEsquadrias(geo);
  const todas = esquadrias(geo);
  const salas = ambientes(geo).map((a) => ({ ...a, m: medidasDoContorno(a.el) }));
  const totalArea = salas.reduce((s, a) => s + a.m.area, 0);
  const passoGrafico = E <= 50 ? 1 : E <= 100 ? 2 : E <= 250 ? 5 : 10;
  const mmPorM = 1000 / E;

  return (
    <div className="prancha" aria-hidden="true">
      <div className="prancha-folha">
        <div className="prancha-desenho" style={{ left: `${MARGEM.esq}mm`, top: `${MARGEM.sup}mm`, width: `${areaL}mm`, height: `${areaA + 16}mm` }}>
          <svg width={`${areaL}mm`} height={`${areaA}mm`} viewBox={`${cx - W / 2} ${cy - H / 2} ${W} ${H}`}>
            <defs><DefsPlanta u={u} prefixo="pr" /></defs>
            <rect x={0} y={0} width={geo.terreno.largura} height={geo.terreno.profundidade} fill="none" stroke="#5b6f5a" strokeWidth={0.8 * u} strokeDasharray={`${14 * u} ${3 * u} ${2 * u} ${3 * u} ${2 * u} ${3 * u}`} />
            <PlantaTecnica geo={geo} u={u} camadas={{ ...CAMADAS_PADRAO, acabamentos: false }} reforma={reforma} prefixo="pr" espacoCotas={[44, 26]} />
          </svg>
          <div className="prancha-titulo-desenho">
            <b>PLANTA BAIXA</b> <span>ESCALA 1:{E}</span>
            <svg width={`${passoGrafico * 4 * mmPorM + 2}mm`} height="5mm" viewBox={`0 0 ${passoGrafico * 4 * mmPorM + 2} 5`}>
              {[0, 1, 2, 3].map((i) => <rect key={i} x={1 + i * passoGrafico * mmPorM} y={1} width={passoGrafico * mmPorM} height={1.6} fill={i % 2 ? "#fff" : "#111"} stroke="#111" strokeWidth={0.15} />)}
              {[0, 2, 4].map((i) => <text key={i} x={1 + i * passoGrafico * mmPorM} y={4.8} fontSize={1.8} textAnchor="middle">{i * passoGrafico}</text>)}
            </svg>
            <span className="prancha-m">m</span>
          </div>
          <svg className="prancha-norte" viewBox="-24 -24 48 48" width="16mm" height="16mm">
            <circle r={17} fill="none" stroke="#111" strokeWidth={0.8} />
            <g transform={`rotate(${geo.terreno.norte ?? 0})`}>
              <path d="M 0 -15 L 6 8 L 0 4 L -6 8 Z" fill="#111" />
              <path d="M 0 -15 L 0 4 L -6 8 Z" fill="#fff" stroke="#111" strokeWidth={0.6} />
              <text x={0} y={-18.5} textAnchor="middle" fontSize={8} fontWeight={800}>N</text>
            </g>
          </svg>
        </div>

        <div className="prancha-coluna" style={{ right: `${MARGEM.dir}mm`, top: `${MARGEM.sup}mm`, width: `${COLUNA}mm`, height: `${FOLHA.a - MARGEM.sup - MARGEM.inf}mm` }}>
          <header className="prancha-faixa">
            <Image src="/marca/logo.png" alt="CiviObras" width={113} height={24} />
            <span className="prancha-orgao">{orgao}</span>
            <span className="prancha-tipo">Planta baixa · estudo</span>
            <b className="prancha-nome">{estudo.nome}</b>
            <span className="prancha-sub">{ROTULO_TIPO_ESTUDO[estudo.tipo]} · {base}</span>
          </header>

          <section>
            <h3><i>01</i>Convenções</h3>
            <ul className="prancha-convencoes">
              {reforma ? (
                <>
                  <li><i className="cv-existente" />Parede existente a manter</li>
                  <li><i className="cv-construir" />Parede a construir</li>
                  <li><i className="cv-demolir" />Parede a demolir</li>
                </>
              ) : <li><i className="cv-alvenaria" />Parede cortada (alvenaria)</li>}
              <li><i className="cv-tracejado" />Projeção ou elemento acima do corte</li>
              <li><i className="cv-oculto" />Rede enterrada</li>
            </ul>
          </section>

          {salas.length > 0 && (
            <section>
              <h3><i>02</i>Quadro de áreas</h3>
              <table>
                <thead><tr><th>Ambiente</th><th className="n">Área (m²)</th><th className="n">Perímetro (m)</th></tr></thead>
                <tbody>
                  {salas.map((a) => <tr key={a.el.id}><td>{a.nome}</td><td className="n">{n2(a.m.area)}</td><td className="n">{n2(a.m.perimetro)}</td></tr>)}
                  <tr className="total"><td>Total de piso</td><td className="n">{n2(totalArea)}</td><td /></tr>
                </tbody>
              </table>
            </section>
          )}

          {lista.length > 0 && (
            <section>
              <h3><i>{salas.length > 0 ? "03" : "02"}</i>Quadro de esquadrias</h3>
              <table>
                <thead><tr><th>Código</th><th>Tipo</th><th className="n">L × A (m)</th><th className="n">Peitoril</th><th className="n">Qtd.</th></tr></thead>
                <tbody>
                  {lista.map((e) => (
                    <tr key={e.codigo}>
                      <td><b>{e.codigo}</b></td>
                      <td>{e.tipo === "porta" ? "Porta" : e.tipo === "janela" ? "Janela" : "Portão"} {descricaoAbertura(e.abertura)}</td>
                      <td className="n">{n2(e.largura)} × {n2(e.altura)}</td>
                      <td className="n">{e.tipo === "janela" ? n2(e.peitoril) : "—"}</td>
                      <td className="n">{todas.filter((x) => x.codigo === e.codigo).length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="prancha-notas">
            <h3><i>{String(2 + (salas.length > 0 ? 1 : 0) + (lista.length > 0 ? 1 : 0)).padStart(2, "0")}</i>Notas</h3>
            <ol>
              <li>Medidas em metros; áreas em metros quadrados.</li>
              <li>Plano de corte da planta a 1,50 m do piso.</li>
              <li>Esquadrias: largura × altura / peitoril. Cotas nos vãos acabados.</li>
              <li>Estudo para estimativa de custo; conferir no local antes de executar.</li>
            </ol>
          </section>

          <dl className="prancha-carimbo">
            <div className="cb-largo"><dt>Empreendimento</dt><dd>{estudo.obra ? `${estudo.obra.codigo} · ${estudo.obra.nome}` : estudo.nome}</dd></div>
            <div className="cb-largo"><dt>Título do desenho</dt><dd><b>Planta baixa · {estudo.nome}</b></dd></div>
            <div><dt>Escala</dt><dd>1:{E}</dd></div>
            <div><dt>Folha</dt><dd>01/01 · A3</dd></div>
            <div><dt>Data</dt><dd>{hoje}</dd></div>
            <div><dt>Revisão</dt><dd>R{String(revisao).padStart(2, "0")}</dd></div>
            <div><dt>Autoria</dt><dd>{autor}</dd></div>
            <div><dt>Responsável técnico</dt><dd>&nbsp;</dd></div>
          </dl>
        </div>
      </div>
    </div>
  );
}
