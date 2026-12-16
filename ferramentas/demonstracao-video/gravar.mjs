// Grava a demonstração em vídeo a partir das cópias locais (ver servidores.sh) e monta o vídeo final.
//
//   node ferramentas/demonstracao-video/gravar.mjs --ensaio            confere o roteiro sem gravar (sem tela, com fotos em /tmp/ensaio)
//   node ferramentas/demonstracao-video/gravar.mjs                     grava tudo e gera public/demonstracao/
//   node ferramentas/demonstracao-video/gravar.mjs --so=cotacao,diario  só esses capítulos (ensaio ou gravação)
//
// Antes de cada execução, servidores.sh recria as cópias do banco: o que o robô faz numa rodada não passa para a seguinte.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { abrirJanela, Ator, esperar, gravarTela, ligarTela, TELA } from "./motor.mjs";
import { CAPITULOS, PERFIS, SENHA, resolverInicio } from "./capitulos.mjs";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = join(aqui, "../..");
const args = process.argv.slice(2);
const ENSAIO = args.includes("--ensaio");
const SO = args.find((x) => x.startsWith("--so="))?.slice(5).split(",");
const PASTA = ENSAIO ? "/tmp/ensaio" : "/tmp/video-gravacao";
const DESTINO = join(raiz, "public/demonstracao");
const CURSOR = readFileSync(join(aqui, "cursor.js"), "utf8");
mkdirSync(PASTA, { recursive: true });

if (!args.includes("--sem-reiniciar")) execFileSync("bash", [join(aqui, "servidores.sh")], { stdio: "inherit" });

/** Sessões de cada perfil em cada cópia (cada cópia tem o próprio banco). */
const sessoes = new Map();
async function sessao(porta, perfil) {
  const chave = `${porta}-${perfil}`;
  if (sessoes.has(chave)) return sessoes.get(chave);
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 1280, height: 720 }, locale: "pt-BR" });
  const p = await c.newPage();
  await p.goto(`http://localhost:${porta}/login`);
  await p.fill('input[name="email"]', PERFIS[perfil]);
  await p.fill('input[name="senha"]', SENHA);
  await Promise.all([p.waitForURL(/inicio|campo/), p.click("button.botao-primario")]);
  const estado = await c.storageState();
  await b.close();
  sessoes.set(chave, estado);
  return estado;
}

/** Janela: no ensaio, navegador sem tela; na gravação, Chromium de verdade na tela virtual. */
async function janela(o) {
  if (!ENSAIO) return abrirJanela(o);
  const navegador = await chromium.launch();
  const contexto = await navegador.newContext({
    viewport: { width: o.largura ?? TELA.largura, height: o.altura ?? TELA.altura }, locale: "pt-BR", timezoneId: "America/Sao_Paulo",
    ...(o.estado ? { storageState: o.estado } : {}),
  });
  await contexto.addInitScript(CURSOR);
  const pagina = await contexto.newPage();
  pagina.on("dialog", (d) => d.accept());
  return { navegador, contexto, pagina };
}

const CEL = { largura: 390, altura: 720, x: Math.round((TELA.largura - 390) / 2), y: 0 };

async function gravarCapitulo(cap, n) {
  const url = (c) => `http://localhost:${cap.porta}${c}`;
  const estado = cap.perfil ? await sessao(cap.porta, cap.perfil) : undefined;
  const abertas = [];
  let fundo;
  if (cap.celular && !ENSAIO) {
    fundo = await abrirJanela({});
    abertas.push(fundo.navegador);
    await fundo.pagina.setContent(`<body style="margin:0;height:100vh;background:#0e3a47;font-family:Inter,system-ui,sans-serif;color:#fff">
      <div style="position:absolute;left:48px;top:50%;transform:translateY(-50%);width:330px">
        <div style="font-size:13px;letter-spacing:.14em;color:#f28c28;font-weight:700">NO CANTEIRO</div>
        <div style="font-size:30px;font-weight:700;margin-top:8px;line-height:1.2">Diário de obra pelo celular</div>
        <div style="font-size:16px;opacity:.8;margin-top:12px;line-height:1.5">Funciona sem internet e envia quando a conexão volta.</div>
      </div><div id="rede" style="position:absolute;right:48px;top:50%;transform:translateY(-50%);width:300px;font-size:18px;font-weight:600;text-align:right">Conectado</div></body>`);
    await fundo.pagina.evaluate(() => document.getElementById("demo-cursor")?.remove());
  }
  const jan = await janela(cap.celular ? { ...CEL, celular: true, estado } : { estado });
  abertas.push(jan.navegador);
  const inicio = resolverInicio((sql) => consultar(cap.porta, sql), cap.inicio);
  await jan.pagina.goto(url(inicio), { waitUntil: "networkidle" }).catch(() => {});
  await esperar(800);

  const arquivo = join(PASTA, `${String(n).padStart(2, "0")}-${cap.id}.mp4`);
  let mascara;
  if (cap.celular && !ENSAIO) {
    const largura = await jan.pagina.evaluate(() => window.outerWidth);
    if (largura > CEL.largura) mascara = { x: CEL.x + CEL.largura, largura: largura - CEL.largura + 4, cor: "0x0e3a47" };
  }
  const gravacao = ENSAIO ? { inicio: Date.now(), parar: async () => {} } : gravarTela(arquivo, { mascara });
  await esperar(ENSAIO ? 0 : 400);
  const a = comBase(new Ator(jan.pagina, gravacao.inicio), cap.porta);
  a.consultar = (sql) => consultar(cap.porta, sql);

  const extra = {
    offline: async (sim) => {
      await jan.contexto.setOffline(sim);
      if (fundo) await fundo.pagina.evaluate((s) => { const r = document.getElementById("rede"); r.textContent = s ? "Sem internet" : "Conexão de volta"; r.style.color = s ? "#f28c28" : "#7ee2a8"; }, sim);
    },
    fornecedor: async (link) => {
      const f = await janela({});
      abertas.push(f.navegador);
      const b = comBase(new Ator(f.pagina, gravacao.inicio), cap.porta);
      b.legendas = a.legendas;
      await f.pagina.goto(url(link), { waitUntil: "networkidle" });
      await esperar(900);
      await b.digitar('input[name="email"]', PERFIS.fornecedor, { atraso: 30 });
      await b.digitar('input[name="senha"]', SENHA, { atraso: 60 });
      await b.clicar(f.pagina.getByRole("button", { name: "Entrar" }), { depois: 1500 });
      await b.clicar(f.pagina.getByRole("button", { name: "Informar preços" }), { depois: 900 });
      // Preços um pouco abaixo da referência oficial de cada material, para o comparativo fazer sentido.
      const referencias = consultar(cap.porta, "select preco_referencia from solicitacao_material where solicitacao_id = (select id from solicitacao_cotacao where situacao = 'aberta') order by ordem").split("\n").map(Number);
      const precos = f.pagina.getByLabel(/^Preço por/);
      const marcas = f.pagina.getByLabel("Marca ou fabricante");
      for (let i = 0; i < await precos.count(); i += 1) {
        await b.digitar(precos.nth(i), (referencias[i] * [0.95, 0.99, 0.93][i % 3]).toFixed(2).replace(".", ","), { atraso: 35, depois: 100 });
        await b.digitar(marcas.nth(i), ["Marca Litoral", "Fabricante Sul", "Aços Exemplo"][i % 3], { atraso: 22, depois: 100 });
      }
      await shot(f.pagina, `${n}-forn-precos`);
      for (const nome of [/Revis|Continuar|Próximo/, /Enviar/]) {
        const botao = f.pagina.getByRole("button", { name: nome }).last();
        if (await botao.isVisible().catch(() => false)) await b.clicar(botao, { depois: 1500 });
      }
      a.legenda("A proposta chega na hora, com protocolo, sem e-mail nem planilha.");
      await esperar(2000);
      await shot(f.pagina, `${n}-forn-fim`);
      await f.navegador.close();
    },
  };

  let erro = null;
  try { await cap.acoes(a, extra); } catch (e) { erro = e; }
  await shot(jan.pagina, `${n}-${cap.id}`);
  await esperar(ENSAIO ? 0 : 500);
  await gravacao.parar();
  for (const b of abertas) await b.close().catch(() => {});
  const duracao = ENSAIO ? a.agora : Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", arquivo]).toString());
  console.log(`${erro ? "FALHOU" : "ok"}  ${String(n).padStart(2, "0")} ${cap.titulo}  ${duracao.toFixed(1)} s${erro ? `\n      ${erro.message.split("\n")[0]}` : ""}`);
  return { id: cap.id, titulo: cap.titulo, arquivo, duracao, legendas: a.legendas, erro };
}

function consultar(porta, sql) {
  return execFileSync("sudo", ["-u", "postgres", "psql", "-d", `civiobra_rec_${porta - 3100}`, "-Atc", sql]).toString().trim();
}
function comBase(ator, porta) {
  const ir = ator.ir.bind(ator);
  ator.ir = (u, o) => ir(u.startsWith("http") ? u : `http://localhost:${porta}${u}`, o);
  return ator;
}
async function shot(p, nome) { if (ENSAIO) await p.screenshot({ path: join(PASTA, `${nome}.png`) }).catch(() => {}); }

const desligar = ENSAIO ? () => {} : await ligarTela();
const feitos = [];
try {
  for (const [i, cap] of CAPITULOS.entries()) {
    if (SO && !SO.includes(cap.id)) continue;
    feitos.push(await gravarCapitulo(cap, i + 1).catch((erro) => {
      console.log(`FALHOU  ${String(i + 1).padStart(2, "0")} ${cap.titulo}\n      ${erro.message.split("\n")[0]}`);
      return { id: cap.id, titulo: cap.titulo, duracao: 0, legendas: [], erro };
    }));
  }
} finally { desligar(); }

const falhas = feitos.filter((f) => f.erro);
console.log(`\n${feitos.length - falhas.length} de ${feitos.length} capítulos sem erro; ${feitos.reduce((s, f) => s + f.duracao, 0).toFixed(0)} s no total.`);
if (ENSAIO || falhas.length || SO) process.exit(falhas.length ? 1 : 0);

// Vídeo final: junta os capítulos, comprime para a web e grava capítulos e legendas para o player.
mkdirSync(DESTINO, { recursive: true });
const lista = join(PASTA, "lista.txt");
writeFileSync(lista, feitos.map((f) => `file '${f.arquivo}'`).join("\n"));
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lista, "-c:v", "libx264", "-preset", "slow", "-crf", "27",
  "-tune", "stillimage", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", "30", join(DESTINO, "demonstracao.mp4")], { stdio: "inherit" });
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "3", "-i", join(PASTA, "01-abertura.mp4"), "-frames:v", "1", "-q:v", "4", join(DESTINO, "capa.jpg")]);
let t = 0;
const capitulos = feitos.map((f) => {
  const c = { id: f.id, titulo: f.titulo, inicio: +t.toFixed(2), fim: +(t + f.duracao).toFixed(2),
    legendas: f.legendas.map((l, i) => ({ inicio: +(t + Math.max(0, l.inicio)).toFixed(2), fim: +(t + (f.legendas[i + 1]?.inicio ?? f.duracao)).toFixed(2), texto: l.texto })) };
  t += f.duracao;
  return c;
});
writeFileSync(join(raiz, "src/componentes/demonstracao/capitulos.json"), JSON.stringify({ duracao: +t.toFixed(2), capitulos }, null, 1) + "\n");
console.log(`Vídeo pronto em public/demonstracao (${(t / 60).toFixed(1)} min). ${existsSync(join(DESTINO, "demonstracao.mp4")) ? "" : "Arquivo não encontrado!"}`);
