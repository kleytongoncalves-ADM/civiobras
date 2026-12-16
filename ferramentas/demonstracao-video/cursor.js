// Cursor visível da gravação. Injetado em toda página antes dos scripts dela (addInitScript).
// Guarda a última posição na sessão para o cursor não "pular" quando a página muda.
(() => {
  if (window.__demoCursor) return;
  const CHAVE = "demo-cursor-pos";
  let pos = { x: 640, y: 360 };
  try { const p = JSON.parse(sessionStorage.getItem(CHAVE) || "null"); if (p) pos = p; } catch {}
  const montar = () => {
    if (document.getElementById("demo-cursor")) return;
    const estilo = document.createElement("style");
    estilo.textContent = `
      #demo-cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; z-index: 2147483647; pointer-events: none;
        transform: translate(${pos.x}px, ${pos.y}px); will-change: transform; filter: drop-shadow(0 2px 3px rgba(0,0,0,.35)); }
      #demo-cursor svg { width: 26px; height: 26px; display: block; }
      .demo-clique { position: fixed; z-index: 2147483646; pointer-events: none; width: 44px; height: 44px; margin: -22px 0 0 -22px; border-radius: 50%;
        border: 3px solid #f28c28; background: rgba(242,140,40,.25); animation: demo-clique .55s ease-out forwards; }
      @keyframes demo-clique { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.35); opacity: 0; } }
      html { scrollbar-width: none; } ::-webkit-scrollbar { display: none; }
      *, *::before, *::after { caret-color: #f28c28; }`;
    document.documentElement.appendChild(estilo);
    const c = document.createElement("div");
    c.id = "demo-cursor";
    c.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 2.5l15.5 9.2-6.9 1.6 3.9 7.3-2.9 1.5-3.9-7.3-5.7 4.6z" fill="#fff" stroke="#0e3a47" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
  };
  const el = () => document.getElementById("demo-cursor");
  window.__demoCursor = {
    async mover(x, y, ms = 650) {
      montar();
      const ini = { ...pos }, t0 = performance.now();
      await new Promise((fim) => {
        const passo = (t) => {
          const k = Math.min(1, (t - t0) / ms), e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          pos = { x: ini.x + (x - ini.x) * e, y: ini.y + (y - ini.y) * e };
          el().style.transform = `translate(${pos.x}px, ${pos.y}px)`;
          if (k < 1) requestAnimationFrame(passo); else fim();
        };
        requestAnimationFrame(passo);
      });
      try { sessionStorage.setItem(CHAVE, JSON.stringify(pos)); } catch {}
    },
    clique() {
      montar();
      const r = document.createElement("div");
      r.className = "demo-clique"; r.style.left = `${pos.x + 3}px`; r.style.top = `${pos.y + 3}px`;
      document.documentElement.appendChild(r); setTimeout(() => r.remove(), 700);
    },
    posicao: () => ({ ...pos }),
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", montar); else montar();
})();
