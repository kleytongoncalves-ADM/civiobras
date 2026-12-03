import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Client } from "pg";
import { gravarCargaSinapi } from "../src/servicos/importador-sinapi";
import { gravarClassificacoesSco, montarCargaSco } from "../src/servicos/importador-sco";
try { process.loadEnvFile(".env"); } catch {}
const buf = readFileSync(process.argv[2]);
const d = JSON.parse((process.argv[2].endsWith(".gz") ? gunzipSync(buf) : buf).toString("utf8"));
const fora = d.composicoes.filter((k: any) => k.custo != null && k.linhas.length && Math.abs(k.linhas.reduce((s: number, l: any) => s + Number(l.custoParcial), 0) - Number(k.custo)) > Math.max(0.05, Number(k.custo) * 0.01));
console.log(`mes ${d.mes} regime ${d.regime}: ${d.composicoes.length} composições, ${d.classificacoes.length} classificações; páginas fora da soma: ${fora.length}`);
const carga = montarCargaSco(d.composicoes, { mes: d.mes, regime: d.regime });
console.log(`Carga: ${carga.insumos.size} elementares, ${carga.composicoes.size} serviços, ${carga.analitico.length} linhas`);
(async () => {
const c = new Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
await c.query("begin");
const r = await gravarCargaSinapi(c as never, carga, "sco");
const n = await gravarClassificacoesSco(c as never, d.classificacoes);
await c.query("commit");
console.log(JSON.stringify(r), "classificados", n, "avisos", carga.avisos);
await c.end();
})().catch((e) => { console.error(e); process.exit(1); });
