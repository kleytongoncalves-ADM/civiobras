/**
 * Acervo de teste do "Anexar planta": oito pranchas sintéticas (edificação, reforma, urbanização, pavimentação,
 * saneamento, drenagem, manutenção e obra especial) lidas pelo mesmo leitor geral, sem regra por arquivo.
 * Os valores esperados são os do gabarito que acompanha as pranchas.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { extrairFolha, type PaginaPdfJs } from "../src/servicos/planta/leitura-pdf/extrair";
import { reconhecer, type Leitura } from "../src/servicos/planta/leitura-pdf/reconhecer";
import { elementosDaLeitura, mesclarNaGeometria } from "../src/servicos/planta/leitura-pdf/converter";
import { validarGeometria } from "../src/servicos/estudos-planta";
import { GEOMETRIA_VAZIA, quantitativos } from "../src/servicos/planta/quantitativos";

const HASH = "c0ffee12".padEnd(64, "0");
const casos = ["01-Edificacao", "02-Reforma", "03-Urbanizacao", "04-Pavimentacao", "05-Saneamento", "06-Drenagem", "07-Manutencao", "08-Outro"] as const;
const L = {} as Record<(typeof casos)[number], Leitura>;

beforeAll(async () => {
  for (const c of casos) {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(`tests/fixtures/acervo/${c}.pdf`)), verbosity: 0 }).promise;
    L[c] = reconhecer(await extrairFolha((await doc.getPage(1)) as unknown as PaginaPdfJs, pdfjs.OPS as unknown as Record<string, number>));
  }
});
const linha = (l: Leitura, re: RegExp) => l.levantamento?.resumo.find((r) => re.test(r.descricao));
const aplicar = (l: Leitura, d: Parameters<typeof elementosDaLeitura>[2] = {}) => {
  const { elementos } = elementosDaLeitura(l, HASH, d);
  const geo = validarGeometria(mesclarNaGeometria(GEOMETRIA_VAZIA(), elementos).geometria);
  return { elementos, geo, q: quantitativos(geo) };
};

describe("todas as pranchas", () => {
  it("calibram pelas cotas com unidade (\"12,00 m\") e todas as cotas conferem", () => {
    for (const c of casos) {
      const l = L[c];
      expect(l.escala.metodo, c).toBe("cotas");
      expect(l.cotas.length, c).toBeGreaterThanOrEqual(2);
      expect(l.cotas.every((x) => x.situacao === "confere"), c).toBe(true);
    }
  });
});

describe("01 Edificação", () => {
  it("casa 72 m² pela face externa, varanda 18 m² fora da área coberta, total 90 m²", () => {
    const l = L["01-Edificacao"];
    expect(l.areaConstruida).toBe(72);
    const varanda = l.ambientes.find((a) => a.nome === "Varanda")!;
    expect(varanda.externo).toBe(true);
    expect(varanda.area).toBe(18);
    expect(l.areaConstruida! + varanda.area).toBe(90);
  });
  it("quatro portas, duas janelas e dois quartos; alturas do quadro de esquadrias e do pé-direito", () => {
    const l = L["01-Edificacao"];
    const portas = l.aberturas.filter((a) => a.tipo === "porta"), janelas = l.aberturas.filter((a) => a.tipo === "janela");
    expect(portas.length).toBe(4);
    expect(janelas.length).toBe(2);
    expect(l.ambientes.filter((a) => /quarto/i.test(a.nome)).length).toBe(2);
    for (const p of portas) expect([p.etiqueta, p.altura]).toEqual(["P1", 2.1]);
    for (const j of janelas) expect([j.etiqueta, j.largura, j.altura, j.peitoril]).toEqual(["J1", 1.5, 1.2, 1]);
    expect(l.paredes.every((p) => p.altura === 2.8)).toBe(true);
    // Na aplicação, o que veio da prancha não fica "a confirmar".
    const { elementos } = aplicar(l);
    expect(elementos.filter((e) => e.item === "parede").every((e) => !/altura/.test(String(e.props.aConfirmar)))).toBe(true);
    expect(elementos.filter((e) => e.item === "janela").every((e) => e.props.aConfirmar === "material")).toBe(true);
  });
});

describe("02 Reforma", () => {
  it("lê a legenda: contorno mantido, tracejado a remover, linha dupla a executar (uma divisória só)", () => {
    const l = L["02-Reforma"];
    const div = l.paredes.filter((p) => p.situacao !== "existente");
    expect(div.map((p) => p.situacao).sort()).toEqual(["executar", "remover"]);
    for (const p of div) {
      expect(Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1])).toBeCloseTo(5, 2);
      expect(p.altura).toBe(2.7);
    }
    expect(l.aberturas.length).toBe(2);
    expect(l.aberturas.every((a) => a.situacao === "existente")).toBe(true);
  });
  it("cada intervenção mede 5 × 2,70 = 13,50 m²; o existente não gera custo", () => {
    const { q } = aplicar(L["02-Reforma"], { materialParedes: "bloco" });
    const nova = q.lancamentos.find((x) => /alvenaria/i.test(x.nome) && x.quantidade > 0)!;
    expect(nova.quantidade).toBeCloseTo(13.5, 2);
    // A demolição é em m³: o tracejado não dá a espessura da divisória, que fica a confirmar.
    expect(q.avisos.some((a) => /confirme espessura para liberar demolição/i.test(a.texto))).toBe(true);
    expect(q.lancamentos.filter((x) => /alvenaria/i.test(x.nome) && x.quantidade > 0).length).toBe(1);
  });
});

describe("03 Urbanização", () => {
  it("praça 288 m², canteiros 2 × 72 m², piso 144 m², dois bancos e quatro árvores", () => {
    const l = L["03-Urbanizacao"];
    expect(linha(l, /total$/)!.quantidade).toBe(288);
    expect(linha(l, /sem C1 e C2/)!.quantidade).toBe(144);
    expect(l.levantamento!.areas.filter((a) => /canteiro/.test(a.descricao ?? "")).map((a) => a.area)).toEqual([72, 72]);
    expect(linha(l, /bancos/i)!.quantidade).toBe(2);
    expect(linha(l, /árvore/i)!.quantidade).toBe(4);
  });
  it("aplicada: passeio intertravado desconta os canteiros sozinho (144 m²)", () => {
    const { q } = aplicar(L["03-Urbanizacao"], { tipo: "urbanizacao" });
    const passeio = q.lancamentos.find((x) => /intertravado/i.test(x.nome))!;
    expect(passeio.quantidade).toBeCloseTo(144, 2);
    expect(q.lancamentos.filter((x) => /grama/i.test(x.nome)).reduce((s, x) => s + x.quantidade, 0)).toBeCloseTo(144, 2);
  });
});

describe("04 Pavimentação", () => {
  it("pista 300 m² e camadas pela espessura da seção, sem somar a geometria da seção", () => {
    const l = L["04-Pavimentacao"];
    expect(l.levantamento!.areas.map((a) => a.area)).toEqual([300]);
    expect(l.levantamento!.camadas.map((c) => [c.nome, c.volume])).toEqual([["Revestimento", 15], ["Base", 45], ["Sub-base", 60]]);
    expect(l.levantamento!.vistas[0]).toMatch(/SEÇÃO/);
  });
});

describe("05 Saneamento", () => {
  it("dois trechos de 30 m entre três poços, queda 1% e profundidades 2,00 / 2,30 / 2,60 m", () => {
    const v = L["05-Saneamento"].levantamento!;
    expect(v.trechos.map((t) => t.comprimento)).toEqual([30, 30]);
    expect(v.trechos.map((t) => t.declividade)).toEqual([0.01, 0.01]);
    expect(v.simbolos.map((s) => [s.etiqueta, s.profundidade])).toEqual([["PV-01", 2], ["PV-02", 2.3], ["PV-03", 2.6]]);
    // O perfil é vista auxiliar: a rede dele não é somada de novo.
    expect(linha(L["05-Saneamento"], /total/i)!.quantidade).toBe(60);
  });
});

describe("06 Drenagem", () => {
  it("pátio 720 m², T1 e T2 com 22 m, T3 com 15 m, total 59 m; duas bocas de lobo e um poço", () => {
    const l = L["06-Drenagem"], v = l.levantamento!;
    expect(v.areas.map((a) => a.area)).toEqual([720]);
    const por = Object.fromEntries(v.trechos.map((t) => [t.etiqueta, t.comprimento]));
    expect(por).toEqual({ T1: 22, T2: 22, T3: 15 });
    expect(linha(l, /total/i)!.quantidade).toBe(59);
    expect(linha(l, /bocas de lobo/i)!.quantidade).toBe(2);
    expect(linha(l, /poço/i)!.quantidade).toBe(1);
    expect(l.pendencias.some((p) => p.id === "pl-vala")).toBe(true);
  });
  it("aplicada: tubos medidos, escavação de vala bloqueada até informar profundidade e largura", () => {
    const { q, elementos } = aplicar(L["06-Drenagem"], { tipo: "drenagem" });
    expect(elementos.filter((e) => e.item === "tubo").length).toBe(3);
    expect(elementos.filter((e) => e.item === "caixa").length).toBe(3);
    expect(elementos.some((e) => e.item === "calcada")).toBe(false);
    expect(q.lancamentos.some((x) => /vala/i.test(x.nome) && x.quantidade > 0)).toBe(false);
  });
});

describe("07 Manutenção", () => {
  it("seis luminárias: três mantidas e três substituídas; três retiradas, três instalações, 108 W", () => {
    const l = L["07-Manutencao"];
    expect(l.levantamento!.simbolos.length).toBe(6);
    expect(linha(l, /^Retiradas/)!.quantidade).toBe(3);
    expect(linha(l, /^Instalações/)!.quantidade).toBe(3);
    expect(linha(l, /Potência/)!.quantidade).toBe(108);
    expect(l.levantamento!.simbolos.filter((s) => s.situacao === "existente").map((s) => s.etiqueta)).toEqual(["L1", "L3", "L5"]);
  });
});

describe("08 Outro / passarela", () => {
  it("tabuleiro 43,20 m², guarda-corpos 2 × 18 m, dois apoios; QX sem material nem preço", () => {
    const l = L["08-Outro"], v = l.levantamento!;
    expect(v.areas.map((a) => a.area)).toEqual([43.2]);
    expect(v.trechos.map((t) => t.comprimento)).toEqual([18, 18]);
    expect(v.simbolos.filter((s) => s.vista).map((s) => s.etiqueta)).toEqual(["A1", "A2"]);
    const qx = v.simbolos.find((s) => s.etiqueta === "QX")!;
    expect(qx.pendente).toBeTruthy();
    expect(l.pendencias.some((p) => p.elementos.includes(qx.id))).toBe(true);
    const { elementos } = aplicar(l, { tipo: "livre" });
    expect(elementos.some((e) => e.id.endsWith(`-${qx.id}`))).toBe(false);
  });
});

describe("escolha do item na conferência", () => {
  it("qualquer item compatível do catálogo vira elemento válido e medido, sem erro", async () => {
    const { catalogoDoTipo, TIPOS_ESTUDO } = await import("../src/servicos/planta/catalogo");
    const { itensDoLevantamento } = await import("../src/servicos/planta/leitura-pdf/converter");
    const compat = { area: ["area"], trecho: ["linha", "percurso"], simbolo: ["ponto"] } as const;
    for (const c of casos) {
      const itens = itensDoLevantamento(L[c]);
      for (const tipo of TIPOS_ESTUDO) {
        const cat = catalogoDoTipo(tipo).filter((i) => !i.automatico && !i.conjunto && i.id !== "parede");
        for (const k of ["area", "trecho", "simbolo"] as const) {
          for (const op of cat.filter((i) => (compat[k] as readonly string[]).includes(i.desenho))) {
            const mapa = Object.fromEntries(itens.filter((i) => i.tipo === k).map((i) => [i.x.id, op.id]));
            if (!Object.keys(mapa).length) continue;
            const { elementos, q } = aplicar(L[c], { tipo, mapa });
            expect(elementos.filter((e) => e.item === op.id).length, `${c} ${tipo} ${op.id}`).toBeGreaterThan(0);
            expect(Array.isArray(q.lancamentos)).toBe(true);
          }
        }
      }
    }
  });
});

describe("pavimentação escolhida como base", () => {
  it("a base de brita usa a espessura da camada lida na seção (300 × 0,15 = 45 m³)", () => {
    const l = L["04-Pavimentacao"];
    const { q } = aplicar(l, { tipo: "livre", mapa: { [l.levantamento!.areas[0].id]: "base" } });
    expect(q.lancamentos.find((x) => /brita/i.test(x.nome))!.quantidade).toBeCloseTo(45, 2);
  });
});
