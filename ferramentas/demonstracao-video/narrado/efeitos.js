// Efeitos do vídeo narrado, injetados em toda página antes dos scripts dela (addInitScript):
// quadro de abertura do capítulo, zoom no ponto que a voz explica, moldura animada, números contando e gráficos
// se desenhando. Nada disso muda dados: é só apresentação na tela gravada.
(() => {
  if (window.__fx) return;
  const COR = { petroleo: "#0e3a47", laranja: "#f28c28" };
  const css = `
    .fx-quadro { position: fixed; inset: 0; z-index: 2147483600; background: ${COR.petroleo}; color: #fff; display: flex; flex-direction: column;
      justify-content: center; padding: 0 120px; font-family: Inter, system-ui, sans-serif; clip-path: inset(0 0 0 0); }
    .fx-quadro .fx-parte { font-size: 15px; font-weight: 700; letter-spacing: .18em; color: ${COR.laranja}; text-transform: uppercase; opacity: 0; transform: translateY(14px); }
    .fx-quadro .fx-num { font-size: 15px; font-weight: 600; opacity: .55; margin-top: 26px; opacity: 0; }
    .fx-quadro .fx-tit { font-size: 54px; font-weight: 800; line-height: 1.08; margin-top: 6px; max-width: 900px; opacity: 0; transform: translateY(18px); letter-spacing: -.01em; }
    .fx-quadro .fx-barra { height: 5px; width: 0; background: ${COR.laranja}; border-radius: 3px; margin-top: 26px; }
    .fx-quadro.entra .fx-parte { animation: fx-sobe .45s .05s ease-out forwards; }
    .fx-quadro.entra .fx-num { animation: fx-aparece .4s .15s ease-out forwards; }
    .fx-quadro.entra .fx-tit { animation: fx-sobe .5s .18s ease-out forwards; }
    .fx-quadro.entra .fx-barra { animation: fx-barra .7s .3s cubic-bezier(.2,.8,.2,1) forwards; }
    .fx-quadro.sai { animation: fx-sai .55s cubic-bezier(.7,0,.3,1) forwards; }
    @keyframes fx-sobe { to { opacity: 1; transform: none; } }
    @keyframes fx-aparece { to { opacity: .6; } }
    @keyframes fx-barra { to { width: 220px; } }
    @keyframes fx-sai { to { clip-path: inset(0 0 0 100%); } }
    .fx-moldura { position: fixed; z-index: 2147483500; pointer-events: none; border: 3px solid ${COR.laranja}; border-radius: 10px;
      box-shadow: 0 0 0 4000px rgba(14,58,71,.28), 0 0 18px rgba(242,140,40,.55); opacity: 0; transform: scale(1.08);
      transition: opacity .35s ease, transform .45s cubic-bezier(.2,.8,.2,1); }
    .fx-moldura.ve { opacity: 1; transform: none; }
    .fx-moldura .fx-rotulo { position: absolute; left: -3px; top: -34px; background: ${COR.laranja}; color: #fff; font: 700 14px Inter, sans-serif;
      padding: 6px 12px; border-radius: 7px 7px 7px 0; white-space: nowrap; }
    .fx-moldura.embaixo .fx-rotulo { top: auto; bottom: -34px; border-radius: 0 7px 7px 7px; }
    .fx-zoom-raiz { transition: transform .9s cubic-bezier(.45,0,.2,1); will-change: transform; }
    .fx-faixa { position: fixed; left: 50%; top: 22px; transform: translateX(-50%); z-index: 2147483550; background: ${COR.petroleo}; color: #fff;
      font: 700 17px Inter, sans-serif; padding: 11px 20px; border-radius: 999px; box-shadow: 0 8px 24px rgba(0,0,0,.25); opacity: 0;
      transition: opacity .3s ease, transform .3s ease; }
    .fx-faixa.ve { opacity: 1; }
    .fx-faixa b { color: ${COR.laranja}; }
  `;
  const montar = () => {
    if (document.getElementById("fx-estilo")) return;
    const s = document.createElement("style");
    s.id = "fx-estilo";
    s.textContent = css;
    document.documentElement.appendChild(s);
  };
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  const alvo = (x) => (typeof x === "string" ? document.querySelector(x) : x);
  const raiz = () => document.body;

  const lerNumero = (t) => {
    const m = t.match(/-?[\d.]+(,\d+)?/);
    if (!m) return null;
    return { bruto: m[0], valor: Number(m[0].replace(/\./g, "").replace(",", ".")), casas: m[1] ? m[1].length - 1 : 0, antes: t.slice(0, m.index), depois: t.slice(m.index + m[0].length) };
  };
  const formatar = (v, casas) => v.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

  window.__fx = {
    /** Quadro de abertura do capítulo: aparece por cima da tela e sai para a direita. */
    async quadro({ parte, numero, titulo, ms = 1500 }) {
      montar();
      document.querySelectorAll(".fx-quadro").forEach((q) => q.remove());
      const q = document.createElement("div");
      q.className = "fx-quadro";
      q.innerHTML = `<div class="fx-parte"></div><div class="fx-num"></div><div class="fx-tit"></div><div class="fx-barra"></div>`;
      q.querySelector(".fx-parte").textContent = parte ?? "";
      q.querySelector(".fx-num").textContent = numero ? `Capítulo ${numero}` : "";
      q.querySelector(".fx-tit").textContent = titulo;
      document.documentElement.appendChild(q);
      requestAnimationFrame(() => q.classList.add("entra"));
      if (ms == null) return;
      await esperar(ms);
      q.classList.add("sai");
      await esperar(600);
      q.remove();
    },
    /** Cobre a tela com o quadro já montado (sem animação de entrada), para a gravação começar sem mostrar a troca. */
    cobrir() { montar(); const q = document.createElement("div"); q.className = "fx-quadro"; document.documentElement.appendChild(q); },

    /** Aproxima a câmera de um elemento (ou volta, com escala 1). */
    async zoom(sel, escala = 1.6, { ms = 950, dx = 0.5, dy = 0.5 } = {}) {
      montar();
      const r = raiz();
      r.classList.add("fx-zoom-raiz");
      if (escala === 1 || !sel) { r.style.transform = ""; await esperar(ms); return; }
      const e = alvo(sel);
      if (!e) return;
      r.style.transform = "";
      const b = e.getBoundingClientRect();
      const cx = b.left + b.width * dx, cy = b.top + b.height * dy;
      const W = innerWidth, H = innerHeight;
      // Leva o ponto ao centro da tela sem mostrar borda vazia.
      let tx = W / 2 - cx * escala, ty = H / 2 - cy * escala;
      tx = Math.min(0, Math.max(W - W * escala, tx));
      ty = Math.min(window.scrollY * 0 + 0, Math.max(H - H * escala, ty));
      r.style.transformOrigin = "0 0";
      r.style.transform = `translate(${tx}px, ${ty}px) scale(${escala})`;
      await esperar(ms);
    },

    /** Moldura laranja em volta do que importa, com rótulo opcional. Devolve a função que tira. */
    async moldura(sel, { rotulo, folga = 8, ms = 450, embaixo = false } = {}) {
      montar();
      const e = alvo(sel);
      if (!e) return () => {};
      const b = e.getBoundingClientRect();
      const m = document.createElement("div");
      m.className = `fx-moldura${embaixo ? " embaixo" : ""}`;
      Object.assign(m.style, { left: `${b.left - folga}px`, top: `${b.top - folga}px`, width: `${b.width + folga * 2}px`, height: `${b.height + folga * 2}px` });
      if (rotulo) { const r = document.createElement("div"); r.className = "fx-rotulo"; r.textContent = rotulo; m.appendChild(r); }
      document.documentElement.appendChild(m);
      requestAnimationFrame(() => m.classList.add("ve"));
      await esperar(ms);
      return () => { m.classList.remove("ve"); setTimeout(() => m.remove(), 400); };
    },
    limparMolduras() { document.querySelectorAll(".fx-moldura").forEach((m) => m.remove()); },

    /** Faz o número do elemento contar de zero até o valor (texto em formato brasileiro). */
    async contar(sel, ms = 1200) {
      const els = typeof sel === "string" ? [...document.querySelectorAll(sel)] : [alvo(sel)];
      const tarefas = els.filter(Boolean).map((e) => {
        const n = lerNumero(e.textContent || "");
        if (!n || !n.valor) return null;
        const t0 = performance.now();
        return new Promise((fim) => {
          const passo = (t) => {
            const k = Math.min(1, (t - t0) / ms), ease = 1 - Math.pow(1 - k, 3);
            e.textContent = `${n.antes}${formatar(n.valor * ease, n.casas)}${n.depois}`;
            if (k < 1) requestAnimationFrame(passo); else fim();
          };
          requestAnimationFrame(passo);
        });
      });
      await Promise.all(tarefas);
    },

    /** Desenha os gráficos (SVG) do elemento: linhas se traçam e barras crescem a partir da base. */
    async desenhar(sel = "main", ms = 1400) {
      const caixa = alvo(sel) ?? document;
      const svgs = caixa.matches?.("svg") ? [caixa] : [...caixa.querySelectorAll("svg")].filter((s) => s.getBoundingClientRect().width > 120);
      for (const svg of svgs) {
        svg.querySelectorAll("path, polyline, line").forEach((p) => {
          const fill = getComputedStyle(p).fill;
          if (p.getTotalLength && (fill === "none" || p.tagName !== "path")) {
            const L = p.getTotalLength();
            if (L < 20) return;
            p.style.strokeDasharray = `${L}`; p.style.strokeDashoffset = `${L}`;
            p.getBoundingClientRect();
            p.style.transition = `stroke-dashoffset ${ms}ms cubic-bezier(.4,0,.2,1)`;
            requestAnimationFrame(() => { p.style.strokeDashoffset = "0"; });
          } else {
            p.style.opacity = "0"; p.style.transition = `opacity ${ms}ms ease`;
            requestAnimationFrame(() => { p.style.opacity = ""; });
          }
        });
        const rects = [...svg.querySelectorAll("rect")].filter((r) => r.getBBox().width > 0 && r.getBBox().height > 0);
        const W = svg.getBBox().width, H = svg.getBBox().height;
        rects.forEach((r, i) => {
          const bb = r.getBBox();
          if (bb.width >= W * 0.95 && bb.height >= H * 0.95) return; // fundo
          const horizontal = bb.width > bb.height * 1.6;
          r.style.transformBox = "fill-box";
          r.style.transformOrigin = horizontal ? "left center" : "center bottom";
          r.style.transform = horizontal ? "scaleX(0)" : "scaleY(0)";
          r.getBoundingClientRect();
          r.style.transition = `transform ${Math.round(ms * 0.8)}ms cubic-bezier(.2,.8,.2,1) ${Math.min(i * 35, ms * 0.5)}ms`;
          requestAnimationFrame(() => { r.style.transform = "none"; });
        });
        svg.querySelectorAll("circle").forEach((c) => { c.style.opacity = "0"; c.style.transition = `opacity .4s ease ${ms}ms`; requestAnimationFrame(() => { c.style.opacity = ""; }); });
      }
      // Barras em HTML (relatórios): crescem da esquerda.
      (caixa.querySelectorAll ? [...caixa.querySelectorAll(".rel-barras-trilho > i")] : []).forEach((b, i) => {
        b.style.transformOrigin = "left center"; b.style.transform = "scaleX(0)"; b.getBoundingClientRect();
        b.style.transition = `transform ${Math.round(ms * 0.8)}ms cubic-bezier(.2,.8,.2,1) ${Math.min(i * 60, ms * 0.5)}ms`;
        requestAnimationFrame(() => { b.style.transform = "none"; });
      });
      await esperar(ms + 200);
    },

    /** Faixa curta no alto da tela (ex.: "Sem internet"). */
    faixa(html) {
      montar();
      let f = document.querySelector(".fx-faixa");
      if (!html) { f?.classList.remove("ve"); return; }
      if (!f) { f = document.createElement("div"); f.className = "fx-faixa"; document.documentElement.appendChild(f); }
      f.innerHTML = html;
      requestAnimationFrame(() => f.classList.add("ve"));
    },

    /** Esconde da tela o que não pode aparecer (links com código, endereço local). */
    esconder(sel) { document.querySelectorAll(sel).forEach((e) => { e.style.filter = "blur(7px)"; e.style.userSelect = "none"; }); },
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar); else montar();
})();
