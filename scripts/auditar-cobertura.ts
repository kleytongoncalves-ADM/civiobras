import { writeFileSync } from "node:fs";
import { fecharPool } from "../src/lib/db";
import { coberturaDasBases } from "../src/servicos/catalogo-bases";

async function auditar() {
  const sistema = "00000000-0000-0000-0000-000000000000";
  const cobertura = await coberturaDasBases({ id: sistema, orgaoId: sistema, perfil: "direcao", administrador: false }, true);
  const resumo = cobertura.tabelas.map((t) => ({
    fonte: t.fonte, uf: t.uf, mes: t.mes, regime: t.regime, carregados: t.carregados, utilizaveis: t.utilizaveis,
  }));
  console.table(resumo);
  console.log(JSON.stringify({
    regras: cobertura.catalogo.length,
    regrasComPendencias: cobertura.catalogo.filter((r) => r.situacao !== "ok").length,
    pendenciasNasBases: cobertura.pendencias.length,
  }));
  if (!resumo.length) throw new Error("Nenhuma base oficial liberada foi encontrada.");
  writeFileSync("cobertura-oficial.json", JSON.stringify(cobertura, null, 2));
}

auditar().catch((erro: Error) => {
  console.error(erro.message);
  process.exitCode = 1;
}).finally(fecharPool);
