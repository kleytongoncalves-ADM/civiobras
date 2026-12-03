/**
 * Anexar planta: leitor geral aplicado à planta de teste (Planta-baixa-vetorial.pdf, redesenho sem escala).
 * O gabarito vem da própria folha (nomes, cotas e quadro de áreas), conferido na sobreposição.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { extrairFolha, type PaginaPdfJs } from "../src/servicos/planta/leitura-pdf/extrair";
import { reconhecer, type Leitura } from "../src/servicos/planta/leitura-pdf/reconhecer";
import { elementosDaLeitura, mesclarNaGeometria, origemDoElemento } from "../src/servicos/planta/leitura-pdf/converter";
import { validarGeometria } from "../src/servicos/estudos-planta";
import { plantaAplicavel } from "../src/servicos/plantas-importadas-rotulos";
import { GEOMETRIA_VAZIA, quantitativos, type Elemento } from "../src/servicos/planta/quantitativos";

const HASH = "a1b2c3d4".padEnd(64, "0");
let l: Leitura;

beforeAll(async () => {
  const data = new Uint8Array(readFileSync("tests/fixtures/planta-baixa-vetorial.pdf"));
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
  const folha = await extrairFolha((await doc.getPage(1)) as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>);
  l = reconhecer(folha);
});

describe("leitura da planta vetorial", () => {
  it("calibra pelas cotas, em duas direções, e aponta as cotas que não conferem", () => {
    expect(l.origem).toBe("vetorial");
    expect(l.escala.metodo).toBe("cotas");
    expect(l.escala.semEscalaDeclarada).toBe(true);
    expect(l.escala.ptPorMetro!).toBeGreaterThan(56.5);
    expect(l.escala.ptPorMetro!).toBeLessThan(58.5);
    expect(l.escala.horizontal).toBeTruthy();
    expect(l.escala.vertical).toBeTruthy();
    expect(Math.abs(l.escala.distorcao!)).toBeLessThan(0.03);
    expect(l.escala.cotasUsadas).toBeGreaterThanOrEqual(10);
    const fora = l.cotas.filter((c) => c.situacao !== "confere");
    // O redesenho tem duas cotas fora do traço: 6,59 (≈ −14 cm) e a varanda de 1,50 (≈ +13 cm).
    expect(fora.map((c) => c.texto).sort()).toEqual(["1,50", "6,59"]);
    for (const c of fora) expect(Math.abs(c.diferenca!)).toBeLessThan(0.2);
    expect(l.cotas.every((c) => c.desenhado != null)).toBe(true);
  });

  it("reconhece os oito ambientes, com os dois quartos separados e as áreas externas", () => {
    const nomes = l.ambientes.map((a) => a.nome).sort();
    expect(nomes).toEqual(["Abrigo", "Banho", "Cozinha", "Quarto 1", "Quarto 2", "Salão", "Varanda", "Área de Serviço"].sort());
    const ext = new Set(l.ambientes.filter((a) => a.externo).map((a) => a.nome));
    expect(ext).toEqual(new Set(["Abrigo", "Varanda", "Área de Serviço"]));
    const q = l.ambientes.filter((a) => a.nome.startsWith("Quarto"));
    expect(q.length).toBe(2);
    for (const a of q) expect(a.area).toBeGreaterThan(9);
  });

  it("paredes, portas e janelas sem confundir cotas, textos ou hachuras", () => {
    expect(l.paredes.length).toBe(9);
    expect(l.aberturas.filter((a) => a.tipo === "porta").length).toBe(6);
    expect(l.aberturas.filter((a) => a.tipo === "janela").length).toBe(7);
    for (const a of l.aberturas) {
      expect(l.paredes.some((p) => p.id === a.paredeId)).toBe(true);
      expect(a.largura).toBeGreaterThan(0.5);
      expect(a.largura).toBeLessThan(2.6);
    }
    // Todo traço da folha tem destino conhecido (hachura, fundo de texto, símbolo...), nenhum vira parede por engano.
    expect(l.naoUsados.length).toBeLessThanOrEqual(3);
    expect(l.destinos["hachura de piso"]).toBeGreaterThan(50);
  });

  it("compara as áreas com o quadro da folha e registra o critério", () => {
    const casa = l.areasDeclaradas.find((d) => /casa/i.test(d.rotulo))!;
    const ext = l.areasDeclaradas.find((d) => /extern/i.test(d.rotulo))!;
    const total = l.areasDeclaradas.find((d) => /total/i.test(d.rotulo))!;
    expect([casa.valor, ext.valor, total.valor]).toEqual([59.44, 25.88, 85.32]);
    for (const d of [casa, ext, total]) {
      expect(d.criterio).toBeTruthy();
      expect(Math.abs(d.diferenca! / d.valor)).toBeLessThan(0.05);
    }
  });

  it("lista o que a prancha não informa", () => {
    const campos = l.pendencias.map((p) => p.id);
    expect(campos).toContain("pd-altura-paredes");
    expect(campos).toContain("pd-material-paredes");
  });
});

describe("aplicação ao desenho", () => {
  it("gera um desenho válido, com portas e janelas na parede certa e os campos a confirmar", () => {
    const { elementos } = elementosDaLeitura(l, HASH);
    const geo = validarGeometria(mesclarNaGeometria(GEOMETRIA_VAZIA(), elementos).geometria);
    const paredes = geo.elementos.filter((e) => e.item === "parede");
    expect(paredes.length).toBe(9);
    expect(paredes.every((p) => p.props?.aConfirmar === "altura material")).toBe(true);
    for (const a of geo.elementos.filter((e) => e.item === "porta" || e.item === "janela")) {
      expect(paredes.some((p) => p.id === a.hospedeiro)).toBe(true);
      expect(origemDoElemento(a.id)?.candidato).toMatch(/^o\d+$/);
    }
    expect(geo.elementos.filter((e) => e.item === "piso").length).toBe(8);
  });

  it("bloqueia as quantidades que dependem da altura até a confirmação", () => {
    const { elementos } = elementosDaLeitura(l, HASH);
    const geo = mesclarNaGeometria(GEOMETRIA_VAZIA(), elementos).geometria;
    const antes = quantitativos(geo);
    expect(antes.avisos.some((a) => /confirme a altura/i.test(a.texto))).toBe(true);
    expect(antes.lancamentos.some((l) => l.elementoId.endsWith("-w1") && /alvenaria/i.test(l.nome))).toBe(false);
    const conf = elementosDaLeitura(l, HASH, { alturaParedes: 2.8, materialParedes: "bloco" }).elementos;
    const depois = quantitativos(mesclarNaGeometria(GEOMETRIA_VAZIA(), conf).geometria);
    // A área da parede desconta os vãos: com portas e janelas ainda a confirmar, a parede espera por elas.
    expect(depois.avisos.some((a) => /confirme altura das (portas|janelas) desta parede/.test(a.texto))).toBe(true);
    const tudo = conf.map((e): Elemento => ({ ...e, props: Object.fromEntries(Object.entries(e.props ?? {}).filter(([k]) => k !== "aConfirmar")) }));
    const liberado = quantitativos(mesclarNaGeometria(GEOMETRIA_VAZIA(), tudo).geometria);
    expect(liberado.lancamentos.filter((x) => /-w\d+$/.test(x.elementoId) && /alvenaria/i.test(x.nome)).length).toBe(9);
    expect(liberado.avisos.some((a) => /confirme/.test(a.texto))).toBe(false);
    // Pisos não dependem da altura: entram desde o início.
    expect(antes.lancamentos.some((x) => /-r\d+$/.test(x.elementoId) && x.quantidade > 0)).toBe(true);
  });

  it("aplicar de novo não duplica e preserva o que a pessoa mudou ou apagou", () => {
    const { elementos } = elementosDaLeitura(l, HASH);
    const primeira = mesclarNaGeometria(GEOMETRIA_VAZIA(), elementos);
    expect(primeira.resumo.novos).toBe(elementos.length);
    // A pessoa muda uma parede e apaga uma janela.
    const janela = primeira.geometria.elementos.find((e) => e.item === "janela")!;
    const editada = primeira.geometria.elementos
      .filter((e) => e.id !== janela.id)
      .map((e): Elemento => (e.id.endsWith("-w1") ? { ...e, props: { ...e.props, altura: 3, aConfirmar: "material" } } : e));
    const segunda = mesclarNaGeometria({ ...primeira.geometria, elementos: editada }, elementos, primeira.resumo.ids);
    expect(segunda.resumo.novos).toBe(0);
    expect(segunda.resumo.mantidosFora).toBe(1);
    expect(segunda.geometria.elementos.length).toBe(editada.length);
    expect(segunda.geometria.elementos.find((e) => e.id.endsWith("-w1"))!.props!.altura).toBe(3);
    // Desfeita a aplicação inteira, aplicar de novo traz tudo de volta.
    const desfeita = mesclarNaGeometria(GEOMETRIA_VAZIA(), elementos, primeira.resumo.ids);
    expect(desfeita.resumo.novos).toBe(elementos.length);
  });
});

async function lerArquivo(nome: string) {
  const data = new Uint8Array(readFileSync(`tests/fixtures/${nome}`));
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
  const r: Leitura[] = [];
  for (let n = 1; n <= doc.numPages; n++) r.push(reconhecer(await extrairFolha((await doc.getPage(n)) as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>)));
  return r;
}

describe("outros padrões de folha", () => {
  it("paredes em linha dupla, com linhas de cota e escala escrita 1:50", async () => {
    const [f] = await lerArquivo("planta-linha-dupla.pdf");
    expect(f.paredes.length).toBe(5);
    for (const p of f.paredes) expect(p.espessura).toBeCloseTo(0.15, 2);
    expect(f.cotas.map((c) => [c.texto, c.tipo, c.situacao])).toEqual([["600", "linha", "confere"], ["400", "linha", "confere"], ["335", "linha", "confere"]]);
    expect(f.escala.ptPorMetro!).toBeCloseTo(72 / 0.0254 / 50, 0);
    const area = Object.fromEntries(f.ambientes.map((a) => [a.nome, a.area]));
    expect(area).toEqual({ Sala: 12.4, Quarto: 8.14 });
    expect(f.areaConstruida).toBe(24);
    expect(f.naoUsados).toEqual([]);
  });

  it("folha escaneada: diz o que falta e como completar, sem inventar paredes", async () => {
    const [f] = await lerArquivo("planta-escaneada.pdf");
    expect(f.origem).toBe("escaneada");
    expect(f.paredes).toEqual([]);
    expect(f.escala.ptPorMetro).toBeNull();
    expect(f.pendencias.map((p) => p.id)).toEqual(["pd-escaneada"]);
    expect(f.pendencias[0].comoCompletar).toMatch(/cotas/);
  });

  it("várias folhas no mesmo PDF não colidem nos ids", async () => {
    const [f] = await lerArquivo("planta-linha-dupla.pdf");
    const a = elementosDaLeitura(f, HASH, { folha: 0 }).elementos.map((e) => e.id);
    const b = elementosDaLeitura(f, HASH, { folha: 2 }).elementos.map((e) => e.id);
    expect(a.some((x) => b.includes(x))).toBe(false);
    expect(origemDoElemento(b[0])).toEqual({ prefixo: "pa1b2c3d", candidato: "w1", folha: 2 });
  });
});

describe("tipo de obra", () => {
  it("reforma: a planta entra como existente e não gera custo", async () => {
    const { elementos } = elementosDaLeitura(l, HASH, { situacao: "existente", alturaParedes: 2.8, materialParedes: "bloco" });
    expect(elementos.every((e) => e.situacao === "existente")).toBe(true);
    const q = quantitativos(mesclarNaGeometria(GEOMETRIA_VAZIA(), elementos).geometria);
    expect(q.lancamentos.filter((x) => x.elementoId.startsWith("pa1b2c3d") && x.quantidade > 0)).toEqual([]);
  });
});
describe("onde a planta pode ser aplicada", () => {
  it("edificação, reforma, manutenção e livre sim; pavimentação e drenagem só guardam o PDF", () => {
    expect(["edificacao", "reforma", "manutencao", "livre"].every((t) => plantaAplicavel(t as never))).toBe(true);
    expect(plantaAplicavel("urbanizacao")).toBe(false);
    expect(plantaAplicavel("drenagem")).toBe(false);
  });
});
