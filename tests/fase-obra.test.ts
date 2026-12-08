import { describe, expect, it } from "vitest";
import { faseDaObra, type DadosFase } from "../src/servicos/panorama-obras";

const base = (m: Partial<DadosFase> = {}): DadosFase => ({
  situacaoObra: "em_estudo", orcamentos: [], cotacoes: [], contrato: null, medido: "0", medicoes: 0, pago: "0", ...m,
});
const orc = (situacao: string, itens = 3) => ({ id: `o-${situacao}`, numero: 1, versao: 1, situacao, itens, total: "1000.00" });
const cot = (situacao: "aberta" | "encerrada" | "apurada", prazo = "2099-01-01T00:00:00.000Z") =>
  ({ id: `c-${situacao}`, numero: 1, titulo: "Materiais", situacao, prazo, convidados: 3, respostas: 2, economia: situacao === "apurada" ? "150.00" : null, resultado: null, orcamentoId: "o-rascunho" });
const k = (situacao: string, valor = "2000.00") => ({ id: "k1", numero: "01/2026", situacao, valor, empresa: "Construtora X", assinado: situacao !== "rascunho" });

describe("fase da obra", () => {
  it("segue o caminho orçamento, cotação, cotado, aprovado, contrato e execução", () => {
    expect(faseDaObra("ob", base()).fase).toBe("sem_orcamento");
    expect(faseDaObra("ob", base({ orcamentos: [orc("rascunho")] })).fase).toBe("elaboracao");
    expect(faseDaObra("ob", base({ orcamentos: [orc("rascunho")], cotacoes: [cot("aberta")] })).fase).toBe("cotacao");
    expect(faseDaObra("ob", base({ orcamentos: [orc("rascunho")], cotacoes: [cot("apurada")] })).fase).toBe("cotado");
    expect(faseDaObra("ob", base({ orcamentos: [orc("aprovado")] })).fase).toBe("aprovado");
    expect(faseDaObra("ob", base({ orcamentos: [orc("aprovado")], contrato: k("rascunho") })).fase).toBe("contratacao");
    expect(faseDaObra("ob", base({ orcamentos: [orc("aprovado")], contrato: k("vigente") })).fase).toBe("contratada");
    const ex = faseDaObra("ob", base({ orcamentos: [orc("aprovado")], contrato: k("vigente"), medicoes: 2, medido: "500" }));
    expect(ex.fase).toBe("execucao");
    expect(ex.percentualMedido).toBe(25);
  });

  it("cotação aberta com prazo vencido pede a homologação do resultado", () => {
    const p = faseDaObra("ob", base({ orcamentos: [orc("rascunho")], cotacoes: [cot("aberta", "2020-01-01T00:00:00.000Z")] }), "2026-11-30T12:00:00.000Z");
    expect(p.detalhe).toContain("resultado a homologar");
    expect(p.proximo?.rotulo).toBe("Conferir resultado da cotação");
  });

  it("cotação é opcional: aprovado sem cotação marca a cotação como não usada", () => {
    const p = faseDaObra("ob", base({ orcamentos: [orc("aprovado")] }));
    expect(p.marcos).toEqual(["feito", "pulado", "feito", "atual", "pendente", "pendente"]);
    expect(p.proximo?.href).toBe("/contratos/novo?orcamento=o-aprovado");
  });

  it("orçamento sem serviços leva direto para incluir serviços", () => {
    const p = faseDaObra("ob", base({ orcamentos: [orc("rascunho", 0)] }));
    expect(p.proximo).toEqual({ rotulo: "Incluir serviços", href: "/orcamentos/o-rascunho/montar" });
  });

  it("situação da obra manda em paralisada, concluída, cancelada e execução direta", () => {
    expect(faseDaObra("ob", base({ situacaoObra: "paralisada", contrato: k("vigente") })).fase).toBe("paralisada");
    expect(faseDaObra("ob", base({ situacaoObra: "recebida_definitivamente" })).fase).toBe("concluida");
    expect(faseDaObra("ob", base({ situacaoObra: "cancelada", orcamentos: [orc("rascunho")] })).fase).toBe("cancelada");
    const direta = faseDaObra("ob", base({ situacaoObra: "em_execucao", orcamentos: [orc("aprovado")] }));
    expect(direta.fase).toBe("execucao");
    expect(direta.marcos[3]).toBe("pulado");
  });
});

describe("próximo passo na execução", () => {
  const exec = (m: Partial<DadosFase> = {}) => faseDaObra("ob", base({ situacaoObra: "em_execucao", orcamentos: [orc("aprovado")], contrato: k("vigente"), medicoes: 1, linhaBase: true, ...m })).proximo;
  it("pede a linha de base e o início antes da primeira medição", () => {
    const contratada = (m: Partial<DadosFase>) => faseDaObra("ob", base({ orcamentos: [orc("aprovado")], contrato: k("vigente"), ...m })).proximo;
    expect(contratada({ linhaBase: false })).toEqual({ rotulo: "Aprovar linha de base", href: "/obras/ob/cronograma" });
    expect(contratada({ linhaBase: true })).toEqual({ rotulo: "Iniciar execução", href: "/obras/ob#situacao" });
  });
  it("aponta a medição em andamento, depois o pagamento, depois a nova medição", () => {
    expect(exec({ medicaoAberta: { id: "m2", numero: 2, situacao: "rascunho" } })).toEqual({ rotulo: "Continuar medição 02", href: "/medicoes/m2" });
    expect(exec({ medicaoAberta: { id: "m2", numero: 2, situacao: "atestada" } })).toEqual({ rotulo: "Conferir medição 02", href: "/medicoes/m2" });
    expect(exec({ aPagar: 1 })).toEqual({ rotulo: "Registrar pagamento", href: "/pagamentos?obra=ob" });
    expect(exec()).toEqual({ rotulo: "Registrar serviços executados", href: "/obras/ob/medicoes#nova-medicao" });
  });
  it("tudo medido pede a conclusão; depois os recebimentos e o encerramento do contrato", () => {
    expect(exec({ medido: "2000.00" })).toEqual({ rotulo: "Registrar conclusão da obra", href: "/obras/ob#encerramento" });
    expect(exec({ medido: "2000.00", aPagar: 1 })?.rotulo).toBe("Registrar pagamento");
    const fim = (situacaoObra: DadosFase["situacaoObra"], ks = "vigente") => faseDaObra("ob", base({ situacaoObra, orcamentos: [orc("aprovado")], contrato: k(ks), medicoes: 3, medido: "2000.00" }));
    expect(fim("concluida").proximo).toEqual({ rotulo: "Registrar recebimento provisório", href: "/obras/ob#encerramento" });
    expect(fim("recebida_provisoriamente").proximo?.rotulo).toBe("Registrar recebimento definitivo");
    const def = fim("recebida_definitivamente");
    expect([def.proximo, def.marcos[5]]).toEqual([{ rotulo: "Encerrar contrato", href: "/contratos/k1#encerramento" }, "atual"]);
    const enc = fim("recebida_definitivamente", "encerrado");
    expect([enc.proximo, enc.marcos[5], enc.detalhe]).toEqual([null, "feito", "Contrato 01/2026 encerrado"]);
  });
});
