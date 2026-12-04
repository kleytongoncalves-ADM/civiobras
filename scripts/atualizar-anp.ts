import { pool, fecharPool } from "../src/lib/db";
import { lerPrecosAnp } from "../src/servicos/precos-anp";

const PASTA = "/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/dsan/";

async function publicacoesRecentes() {
  const agora = new Date();
  const mes = agora.getUTCMonth() + 1;
  const ano = agora.getUTCFullYear();
  const anos = mes < 4 ? [ano, ano - 1] : [ano];
  const arquivos = new Map<string, string>();
  for (const a of anos) {
    const pasta = new URL(`https://www.gov.br${PASTA}${a}/`);
    const paginas = await Promise.all([0, 20, 40].map(async (inicio) => {
      const url = new URL(pasta);
      if (inicio) url.searchParams.set("b_start:int", String(inicio));
      const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
      return r.ok ? r.text() : "";
    }));
    for (const pagina of paginas) for (const link of pagina.matchAll(/href=["']([^"']+)["']/gi)) {
      const bruto = link[1];
      if (!/gasolina/i.test(bruto)) continue;
      try {
        const url = new URL(bruto, pasta);
        if (url.origin !== pasta.origin || !url.pathname.startsWith(pasta.pathname)) continue;
        const arquivo = decodeURIComponent(url.pathname.slice(pasta.pathname.length));
        const m = /^(0[1-9]|1[0-2])[-_. ][^/]*gasolina[^/]*\.csv(?:\/@@download\/file)?$/i.exec(arquivo);
        if (!m) continue;
        const id = `${a}-${m[1]}`;
        arquivos.set(id, url.toString());
      } catch { continue; }
    }
  }
  return [...arquivos.entries()].sort(([a], [b]) => b.localeCompare(a)).slice(0, 3).map(([, url]) => url);
}

async function lerArquivo(endereco: string) {
  const url = new URL(endereco);
  if (url.protocol !== "https:" || !["www.gov.br", "gov.br", "dados.gov.br"].includes(url.hostname)) {
    throw new Error("Use um endereço HTTPS oficial do gov.br para a pesquisa da ANP.");
  }
  const resposta = await fetch(url, { signal: AbortSignal.timeout(90000), redirect: "error" });
  if (!resposta.ok) throw new Error(`O CSV da ANP respondeu HTTP ${resposta.status}.`);
  const bytes = await resposta.arrayBuffer();
  const utf8 = new TextDecoder().decode(bytes);
  const csv = utf8.includes("\uFFFD") ? new TextDecoder("windows-1252").decode(bytes) : utf8;
  return lerPrecosAnp(csv, url.toString());
}

async function atualizar() {
  const configurado = process.env.ANP_GASOLINA_CSV_URL;
  const urls = configurado ? [configurado] : await publicacoesRecentes();
  if (!urls.length) throw new Error("Publicação mensal da ANP não encontrada. Confira a página oficial ou informe ANP_GASOLINA_CSV_URL.");
  const porPosto = new Map<string, Awaited<ReturnType<typeof lerArquivo>>[number]>();
  for (const url of urls) for (const p of await lerArquivo(url)) {
    if ((porPosto.get(p.cnpj)?.coleta ?? "") < p.coleta) porPosto.set(p.cnpj, p);
  }
  const postos = [...porPosto.values()];
  if (!postos.length) throw new Error("O arquivo não trouxe coletas recentes de gasolina comum.");
  const c = await pool().connect();
  try {
    await c.query("begin");
    await c.query(`insert into anp_gasolina (cnpj, coleta, uf, municipio, municipio_busca, posto, endereco, preco, fonte)
      select cnpj, coleta::date, uf, municipio, "municipioBusca", posto, endereco, preco, fonte
        from jsonb_to_recordset($1::jsonb) as n(cnpj text, coleta text, uf text, municipio text, "municipioBusca" text, posto text, endereco text, preco numeric, fonte text)
      on conflict (cnpj, coleta) do update set preco = excluded.preco, posto = excluded.posto, endereco = excluded.endereco, fonte = excluded.fonte`,
      [JSON.stringify(postos)]);
    await c.query("delete from anp_gasolina where coleta < current_date - 150");
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally { c.release(); }
  console.log(`${postos.length} postos com coletas de gasolina comum da ANP.`);
}

atualizar().catch((e) => { console.error(e); process.exitCode = 1; }).finally(fecharPool);
