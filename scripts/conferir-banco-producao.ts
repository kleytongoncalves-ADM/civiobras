import { readdirSync } from "node:fs";
import { setTimeout as esperar } from "node:timers/promises";
import { fecharPool, pool } from "../src/lib/db";

async function conferir() {
  if (process.env.VERCEL_ENV !== "production" && process.env.CONTEXT !== "production") return;
  const esperadas = readdirSync("db/migracoes").filter((nome) => nome.endsWith(".sql"));
  let pendentes = esperadas;
  for (let tentativa = 0; tentativa < 24; tentativa++) {
    const { rows } = await pool().query<{ nome: string }>("select nome from public.migracao");
    const aplicadas = new Set(rows.map((r) => r.nome));
    pendentes = esperadas.filter((nome) => !aplicadas.has(nome));
    if (!pendentes.length) {
      console.log("Migrações de produção conferidas.");
      return;
    }
    if (tentativa < 23) await esperar(10000);
  }
  throw new Error(`Migrações de produção pendentes: ${pendentes.join(", ")}.`);
}

conferir().catch((erro: Error) => {
  console.error(erro.message);
  process.exitCode = 1;
}).finally(fecharPool);
