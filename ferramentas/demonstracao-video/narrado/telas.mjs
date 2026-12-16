// Telas próprias do vídeo (abertura, mosaico de relatórios e encerramento), montadas em HTML e gravadas como as
// telas do sistema. Só apresentação: os números vêm da obra fictícia da cópia local.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const raiz = (aqui) => join(aqui, "../../..");
const dataUri = (arquivo, tipo) => `data:${tipo};base64,${readFileSync(arquivo).toString("base64")}`;

const BASE = `
  * { box-sizing: border-box; margin: 0; }
  html, body { width: 1280px; height: 720px; overflow: hidden; background: #0e3a47; color: #fff; font-family: Inter, system-ui, sans-serif; }
  .fundo { position: absolute; inset: 0; background-size: cover; background-position: center; opacity: .22; filter: saturate(.6); animation: fx-ken 14s linear forwards; }
  .veu { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(14,58,71,.97) 0%, rgba(14,58,71,.86) 55%, rgba(14,58,71,.55) 100%); }
  @keyframes fx-ken { from { transform: scale(1.08); } to { transform: scale(1); } }
  @keyframes sobe { from { opacity: 0; transform: translateY(22px); } to { opacity: 1; transform: none; } }
  @keyframes aparece { from { opacity: 0; } to { opacity: 1; } }
  @keyframes barra { from { width: 0; } to { width: 240px; } }
  .laranja { color: #f28c28; }
`;

/** Abertura: logo, obra e o que o vídeo mostra. */
export function abertura(aqui) {
  const r = raiz(aqui);
  const logo = dataUri(join(r, "public/marca/logo.png"), "image/png");
  const fundo = dataUri(join(r, "public/marca/login-fundo.webp"), "image/webp");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${BASE}
    .caixa { position: absolute; left: 110px; top: 50%; transform: translateY(-50%); width: 820px; }
    .logo { height: 64px; opacity: 0; animation: sobe .8s .2s ease-out forwards; }
    .rotulo { margin-top: 46px; font-size: 15px; font-weight: 700; letter-spacing: .2em; color: #f28c28; opacity: 0; animation: sobe .6s 1.1s ease-out forwards; }
    h1 { margin-top: 12px; font-size: 58px; line-height: 1.05; font-weight: 800; letter-spacing: -.015em; opacity: 0; animation: sobe .7s 1.35s ease-out forwards; }
    .barra { height: 5px; background: #f28c28; border-radius: 3px; margin-top: 28px; width: 0; animation: barra .9s 1.9s cubic-bezier(.2,.8,.2,1) forwards; }
    .sub { margin-top: 24px; font-size: 22px; opacity: 0; color: rgba(255,255,255,.85); animation: sobe .6s 2.4s ease-out forwards; line-height: 1.45; }
    .marcos { margin-top: 34px; display: flex; gap: 10px; flex-wrap: wrap; }
    .marcos span { font-size: 14px; font-weight: 600; padding: 8px 14px; border-radius: 999px; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.18); opacity: 0; animation: sobe .45s ease-out forwards; }
  </style></head><body>
    <div class="fundo" style="background-image:url(${fundo})"></div><div class="veu"></div>
    <div class="caixa">
      <img class="logo" src="${logo}" alt="">
      <div class="rotulo">UMA OBRA DO COMEÇO AO FIM</div>
      <h1>Reforma da Escola<br>Municipal Horizonte</h1>
      <div class="barra"></div>
      <div class="sub">Prefeitura Municipal de Vila Exemplo · contrato 045/2026</div>
      <div class="marcos">${["Planejar", "Contratar", "Executar", "Acompanhar", "Encerrar"].map((m, i) => `<span style="animation-delay:${3 + i * 0.35}s">${m}</span>`).join("")}</div>
    </div>
  </body></html>`;
}

/** Mosaico com as capas reais dos relatórios (fotos tiradas das telas de impressão da cópia local). */
export function mosaico(capas) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${BASE}
    body { background: #e9eef0; }
    .grade { position: absolute; inset: 34px 40px 40px; display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 1fr; gap: 18px; }
    .capa { background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 10px 26px rgba(14,58,71,.18); display: flex; flex-direction: column;
      opacity: 0; transform: translateY(26px) scale(.96); animation: entra .55s cubic-bezier(.2,.8,.2,1) forwards; }
    .capa img { width: 100%; flex: 1; min-height: 0; object-fit: cover; object-position: top; display: block; }
    .capa b { display: block; font-size: 15px; font-weight: 700; color: #0e3a47; padding: 10px 14px; border-top: 3px solid #f28c28; }
    @keyframes entra { to { opacity: 1; transform: none; } }
  </style></head><body><div class="grade">
    ${capas.map((c, i) => `<div class="capa" style="animation-delay:${(i * 0.42).toFixed(2)}s"><img src="${c.imagem}" alt=""><b>${c.nome}</b></div>`).join("")}
  </div></body></html>`;
}

/** Encerramento: a obra em números e a marca. */
export function fechamento(aqui, numeros) {
  const r = raiz(aqui);
  const logo = dataUri(join(r, "public/marca/logo.png"), "image/png");
  const fundo = dataUri(join(r, "public/marca/login-fundo.webp"), "image/webp");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${BASE}
    .caixa { position: absolute; left: 110px; right: 110px; top: 50%; transform: translateY(-50%); }
    .rotulo { font-size: 15px; font-weight: 700; letter-spacing: .2em; color: #f28c28; opacity: 0; animation: sobe .5s .1s ease-out forwards; }
    h2 { margin-top: 10px; font-size: 40px; font-weight: 800; opacity: 0; animation: sobe .6s .3s ease-out forwards; }
    .nums { margin-top: 34px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
    .num { background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.16); border-radius: 14px; padding: 20px 22px; opacity: 0; animation: sobe .5s ease-out forwards; }
    .num small { display: block; font-size: 13px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: rgba(255,255,255,.7); }
    .num strong { display: block; margin-top: 8px; font-size: 24px; font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .marca { margin-top: 56px; display: flex; align-items: center; gap: 22px; opacity: 0; animation: aparece .8s 3.4s ease-out forwards; }
    .marca img { height: 54px; }
    .marca span { font-size: 21px; color: rgba(255,255,255,.85); border-left: 2px solid rgba(255,255,255,.25); padding-left: 22px; }
  </style></head><body>
    <div class="fundo" style="background-image:url(${fundo})"></div><div class="veu"></div>
    <div class="caixa">
      <div class="rotulo">REFORMA DA ESCOLA MUNICIPAL HORIZONTE</div>
      <h2>Do orçamento ao encerramento</h2>
      <div class="nums">${numeros.map(([r, v], i) => `<div class="num" style="animation-delay:${0.7 + i * 0.3}s"><small>${r}</small><strong class="contar">${v}</strong></div>`).join("")}</div>
      <div class="marca"><img src="${logo}" alt=""><span>Gestão de obras públicas</span></div>
    </div>
  </body></html>`;
}

/** Fundo da cena do celular: texto à esquerda e a moldura do aparelho em volta da janela do celular. */
export function fundoCelular(celular, url) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><style>${BASE}
    .texto { position: absolute; left: 70px; top: 50%; transform: translateY(-50%); width: 330px; }
    .texto small { font-size: 14px; letter-spacing: .16em; color: #f28c28; font-weight: 700; }
    .texto h2 { font-size: 34px; line-height: 1.15; margin-top: 10px; font-weight: 800; }
    .texto p { font-size: 17px; line-height: 1.5; margin-top: 14px; color: rgba(255,255,255,.8); }
    .aparelho { position: absolute; left: ${celular.x - 14}px; top: ${celular.y - 14}px; width: ${celular.largura + 28}px; height: ${celular.altura + 28}px;
      border-radius: 34px; background: #0a2731; border: 2px solid rgba(255,255,255,.18); box-shadow: 0 30px 60px rgba(0,0,0,.35); }
    #rede { position: absolute; right: 70px; top: 50%; transform: translateY(-50%); width: 300px; text-align: right; }
    #rede b { display: inline-block; font-size: 20px; padding: 12px 20px; border-radius: 999px; background: rgba(126,226,168,.16); color: #7ee2a8; transition: all .3s; }
    #rede.sem b { background: rgba(242,140,40,.18); color: #f28c28; }
    #rede p { margin-top: 12px; font-size: 15px; color: rgba(255,255,255,.75); line-height: 1.5; }
  </style></head><body>
    <div class="texto"><small>NO CANTEIRO</small><h2>Diário de obra pelo celular</h2><p>O encarregado registra o dia mesmo sem sinal. O envio acontece quando a conexão volta.</p></div>
    <div class="aparelho"></div>
    <iframe id="cel" src="${url}" title="Celular" style="position:absolute;left:${celular.x}px;top:${celular.y}px;width:${celular.largura}px;height:${celular.altura}px;border:0;border-radius:22px;background:#fff"></iframe>
    <div id="rede"><b>Conectado</b><p></p></div>
  </body></html>`;
}
