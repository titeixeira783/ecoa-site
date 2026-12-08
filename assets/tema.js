/* ECOA – temas da época (Natal, Páscoa, Carnaval, 25 de Abril).
   Escolhe-se no painel: Textos e contactos → Tema da época.
   Para pré-visualizar: acrescentar ?tema=natal (ou pascoa, carnaval, abril) ao endereço. */
{
  const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const TEMAS = ['natal', 'pascoa', 'carnaval', 'abril'];
  const pascoa = y => { /* domingo de Páscoa (algoritmo gregoriano anónimo) */
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mes - 1, dia);
  };
  const temaAuto = (hoje = new Date()) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()), y = d.getFullYear();
    const mais = (x, n) => new Date(x.getFullYear(), x.getMonth(), x.getDate() + n);
    const entre = (a, b) => d >= a && d <= b;
    const P = pascoa(y), carn = mais(P, -47);
    if (d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6)) return 'natal';
    if (entre(mais(carn, -10), carn)) return 'carnaval';
    if (entre(mais(P, -10), mais(P, 1))) return 'pascoa';
    if (d.getMonth() === 3 && d.getDate() >= 18 && d.getDate() <= 30) return 'abril';
    return '';
  };
  const DECO = {
    natal: n => `<svg class="d" viewBox="0 0 20 20" style="--i:${n}"><path d="M10 1v18M2.2 5.5l15.6 9M2.2 14.5l15.6-9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
    carnaval: n => `<i class="d" style="--i:${n}"></i>`,
    pascoa: n => n % 2
      ? `<svg class="d" viewBox="0 0 20 26" style="--i:${n}"><ellipse cx="10" cy="14" rx="9" ry="11.5" fill="currentColor"/><path d="M2 12q4-3 8 0t8 0" stroke="#fff" stroke-width="2" fill="none"/></svg>`
      : `<svg class="d" viewBox="0 0 24 24" style="--i:${n}"><g fill="currentColor"><circle cx="12" cy="5" r="5"/><circle cx="19" cy="12" r="5"/><circle cx="12" cy="19" r="5"/><circle cx="5" cy="12" r="5"/></g><circle cx="12" cy="12" r="4" fill="#f2c66d"/></svg>`,
    abril: n => `<svg class="d" viewBox="0 0 24 40" style="--i:${n}"><path d="M12 16v24" stroke="#3a7d44" stroke-width="2"/><path d="M12 18q-6-3-10-2" stroke="#3a7d44" stroke-width="2" fill="none"/><path d="M4 9q-1-6 3-8 2 3 5 1 3 2 5-1 4 2 3 8-3 7-8 7T4 9z" fill="currentColor"/><path d="M7 7l2 4m3-6v6m3-4-2 4" stroke="#fff" stroke-opacity=".45" stroke-width="1"/></svg>`
  };
  const QTD = { natal: 14, carnaval: 18, pascoa: 6, abril: 4 };
  /* faixa no topo: mensagem, cores e link escolhidos no painel (G = geral.json) */
  function porFaixa(t, faixa, G) {
    G = G || {};
    const txt = String(faixa || '').trim();
    if (!txt || G.tema_faixa_mostrar === false || document.querySelector('.tema-faixa')) return;
    const previa = /[?&]preview=1/.test(location.search);
    const chave = 'ecoa-faixa:' + t + ':' + txt;
    let fechada = false; try { fechada = !previa && sessionStorage.getItem(chave) === '1'; } catch (e) {}
    if (fechada) return;
    const hex = v => /^#[0-9a-f]{6}$/i.test(String(v || '')) ? v : '';
    const link = /^https?:\/\/|^\/|^#/i.test(String(G.tema_faixa_link || '').trim()) ? String(G.tema_faixa_link).trim() : '';
    const b = document.createElement('div');
    b.className = 'tema-faixa';
    if (hex(G.tema_faixa_fundo)) b.style.background = G.tema_faixa_fundo;
    if (hex(G.tema_faixa_texto)) b.style.color = G.tema_faixa_texto;
    b.innerHTML = `<p>${link ? `<a href="${esc(link)}">${esc(txt)}</a>` : esc(txt)}</p><button type="button" aria-label="Fechar mensagem">×</button>`;
    b.querySelector('button').addEventListener('click', () => { b.remove(); try { sessionStorage.setItem(chave, '1'); } catch (e) {} });
    document.body.insertBefore(b, document.body.firstChild);
  }
  window.ecoaTema = function aplicarTema(escolha, faixa, G) {
    let t = String(escolha || '').toLowerCase();
    if (t === 'auto') t = temaAuto();
    porFaixa(TEMAS.includes(t) ? t : 'nenhum', faixa, G);
    if (!TEMAS.includes(t)) return;
    document.documentElement.dataset.tema = t;
    decorarPagina(t);
    const hero = document.querySelector('.hero');
    if (hero && !hero.querySelector('.tema-deco')) {
      const vars = n => { /* posição, tamanho e ritmo variados mas sempre iguais */
        const r = k => ((n + 1) * 9301 + k * 49297) % 233280 / 233280;
        return `--x:${(n * 100 / QTD[t] + r(1) * 4).toFixed(1)}%;--s:${10 + Math.round(r(2) * 10)}px;--dur:${(10 + r(3) * 8).toFixed(1)}s;--del:${(-r(4) * 18).toFixed(1)}s;--y0:${Math.round(r(5) * 85)}%`;
      };
      hero.insertAdjacentHTML('afterbegin', `<div class="tema-deco" aria-hidden="true">${Array.from({ length: QTD[t] }, (_, n) => DECO[t](n).replace(`--i:${n}`, vars(n))).join('')}</div>`);
    }
  }


  /* ---------- decorações pela página toda ----------
     - cantos: uma figura pequena e parada num canto de cada secção (atrás do conteúdo)
     - viajante: de vez em quando uma figura atravessa o ecrã (trenó, coelho, balão, pétalas)
     Tudo desenhado aqui em SVG simples, sem imagens externas. */
  const SVG = (vb, corpo, cls = '') => `<svg class="${cls}" viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">${corpo}</svg>`;
  const CRAVO = '<path d="M12 16v24" stroke="#3a7d44" stroke-width="2"/><path d="M12 22q-6-3-10-2" stroke="#3a7d44" stroke-width="2" fill="none"/><path d="M4 9q-1-6 3-8 2 3 5 1 3 2 5-1 4 2 3 8-3 7-8 7T4 9z" fill="#d32f2f"/><path d="M7 7l2 4m3-6v6m3-4-2 4" stroke="#fff" stroke-opacity=".45"/>';
  const CANTOS = {
    natal: [
      SVG('0 0 60 40', '<path d="M30 22C22 6 8 8 2 16c8 0 10 6 6 12 10-2 16-2 22-6z" fill="#1e6b47"/><path d="M30 22c8-16 22-14 28-6-8 0-10 6-6 12-10-2-16-2-22-6z" fill="#2f8a5c"/><circle cx="27" cy="24" r="4.5" fill="#b81f2a"/><circle cx="34" cy="25" r="4.5" fill="#c8323c"/><circle cx="30.5" cy="18.5" r="4.5" fill="#b81f2a"/>'),
      SVG('0 0 40 56', '<path d="M20 0v14" stroke="#9a6b0c" stroke-width="1.5"/><rect x="15" y="12" width="10" height="6" rx="1.5" fill="#d4a02c"/><circle cx="20" cy="36" r="18" fill="#b81f2a"/><path d="M3 32q17 8 34 0" stroke="#d4a02c" stroke-width="3" fill="none"/><circle cx="13" cy="28" r="4" fill="#fff" opacity=".35"/>')
    ],
    pascoa: [
      SVG('0 0 60 36', '<ellipse cx="18" cy="30" rx="14" ry="18" fill="#efc75e"/><path d="M5 26q6-5 13 0t13 0" stroke="#fff" stroke-width="2.5" fill="none"/><ellipse cx="44" cy="32" rx="12" ry="15" fill="#b9a8e6"/><circle cx="40" cy="28" r="2" fill="#fff"/><circle cx="47" cy="25" r="2" fill="#fff"/><circle cx="46" cy="33" r="2" fill="#fff"/>'),
      SVG('0 0 50 60', '<path d="M14 60V30M36 60V34" stroke="#3e8a72" stroke-width="2.5"/><path d="M14 40q-9-4-12-12 9 1 12 8zM36 44q9-4 12-12-9 1-12 8z" fill="#5fae8f"/><path d="M6 18q0 12 8 12t8-12l-4 4-4-8-4 8z" fill="#e88c9d"/><path d="M28 22q0 12 8 12t8-12l-4 4-4-8-4 8z" fill="#b9a8e6"/>')
    ],
    carnaval: [
      SVG('0 0 70 40', '<path d="M4 10q31-8 62 0-2 20-15 24-10 3-16-6-6 9-16 6Q6 30 4 10z" fill="#6d28d9"/><ellipse cx="22" cy="18" rx="7" ry="5" fill="#fffdf8"/><ellipse cx="48" cy="18" rx="7" ry="5" fill="#fffdf8"/><path d="M66 10q6-8 2-14M4 10q-6-8-2-14" stroke="#e11d63" stroke-width="2.5" fill="none"/><circle cx="35" cy="6" r="3" fill="#ffb703"/>'),
      SVG('0 0 60 60', '<path d="M4 4q20 4 14 16T34 34t14 22" stroke="#e11d63" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M14 2q16 10 8 20t12 18" stroke="#00838f" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="46" cy="12" r="3" fill="#ffb703"/><rect x="30" y="8" width="5" height="8" rx="1" fill="#6d28d9" transform="rotate(30 32 12)"/>')
    ],
    abril: [
      SVG('0 0 50 44', `<g transform="translate(0 2)">${CRAVO}</g><g transform="translate(18 6) rotate(12 12 40)">${CRAVO}</g>`),
      SVG('0 0 24 44', CRAVO)
    ]
  };
  const VIAJANTE = {
    /* trenó com renas em silhueta */
    natal: SVG('0 0 240 70', '<g fill="currentColor"><g transform="translate(-146 0)"><path d="M150 40h60q12 0 14-12h6q-2 20-20 20h-64z"/><path d="M156 48h-6v4h76v-4z"/><rect x="170" y="22" width="26" height="18" rx="5"/><circle cx="183" cy="16" r="7"/><path d="M178 10l5-10 6 10z"/><rect x="200" y="26" width="16" height="14" rx="3"/></g>' +
      [0, 46, 92].map(x => `<g transform="translate(${x + 96} 0)"><ellipse cx="22" cy="34" rx="14" ry="7"/><path d="M33 30l7-10 4 2-6 11z"/><circle cx="42" cy="19" r="4.5"/><path d="M40 15l-3-8m3 8l2-9m-5 3l-3-3m8 3l4-4" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M12 38l-4 12m8-12l2 12m12-12l-3 12m8-13l4 11" stroke="currentColor" stroke-width="2.2"/></g>`).join('') +
      '<path d="M80 30Q96 26 112 32" stroke="currentColor" stroke-width="1.2" fill="none"/></g>'),
    /* coelho a saltar */
    pascoa: SVG('0 0 60 56', '<g fill="currentColor"><ellipse cx="28" cy="38" rx="17" ry="13"/><circle cx="45" cy="26" r="9"/><path d="M42 18q-4-16 2-17t3 17zM48 18q2-15 8-14t-5 16z"/><circle cx="11" cy="34" r="5"/><ellipse cx="20" cy="50" rx="9" ry="4"/><ellipse cx="40" cy="50" rx="6" ry="3.5"/></g><circle cx="48" cy="24" r="1.6" fill="#fff"/>', 'salta'),
    /* balão a subir */
    carnaval: SVG('0 0 40 90', '<path d="M20 52q-3 10 2 18t-2 18" stroke="#47436b" stroke-width="1.2" fill="none"/><path d="M20 2C8 2 2 12 2 22c0 14 12 26 18 30 6-4 18-16 18-30C38 12 32 2 20 2z" fill="#e11d63"/><path d="M17 52h6l-3 4z" fill="#e11d63"/><ellipse cx="13" cy="16" rx="4" ry="7" fill="#fff" opacity=".35"/>'),
    /* cravo a cair devagar */
    abril: SVG('0 0 24 44', CRAVO)
  };
  let viajanteTimer = 0;
  function decorarPagina(t) {
    const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
    /* cantos das secções (sem o topo, que já tem a sua decoração) */
    document.querySelectorAll('.band:not(.hero)').forEach((sec, i) => {
      if (sec.querySelector(':scope > .tema-canto')) return;
      const lado = i % 2 ? 'esq' : 'dir';
      sec.insertAdjacentHTML('afterbegin', `<div class="tema-canto ${lado}${i % 2 ? ' so-pc' : ''}" aria-hidden="true">${CANTOS[t][i % CANTOS[t].length]}</div>`);
    });
    /* Natal: fio de luzes a piscar por baixo do menu */
    const nav = document.querySelector('.nav');
    if (t === 'natal' && nav && !nav.querySelector('.tema-luzes')) {
      const cores = ['#e53935', '#f4c430', '#2e9d5b', '#3b82f6', '#ff7a1a'];
      const n = Math.max(12, Math.min(48, Math.round(innerWidth / 30)));
      nav.insertAdjacentHTML('beforeend', `<div class="tema-luzes" aria-hidden="true">${Array.from({ length: n }, (_, i) =>
        `<i style="--c:${cores[i % cores.length]};--d:${(1.2 + ((i * 7) % 13) / 10).toFixed(1)}s;--a:${(-((i * 5) % 17) / 10).toFixed(1)}s"></i>`).join('')}</div>`);
    }
    if (calmo || document.querySelector('.tema-viagem')) return;
    /* uma figura que atravessa o ecrã de vez em quando (no máximo uma de cada vez) */
    const camada = document.createElement('div');
    camada.className = 'tema-viagem';
    camada.setAttribute('aria-hidden', 'true');
    document.body.appendChild(camada);
    const lancar = () => {
      if (document.hidden || camada.firstChild) return;
      camada.innerHTML = `<div class="v v-${t}"><div class="vi">${VIAJANTE[t]}</div></div>`;
      camada.firstChild.addEventListener('animationend', e => { if (e.target === camada.firstChild) camada.innerHTML = ''; });
    };
    setTimeout(lancar, 4000);
    clearInterval(viajanteTimer);
    viajanteTimer = setInterval(lancar, 40000);
  }

}
