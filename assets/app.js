/* ECOA – lê os conteúdos de /content/*.json (editados no painel /admin) e desenha o site.
   Não é preciso mexer neste ficheiro para alterar textos, datas ou fotos. */
{
  /* as cores vêm das variáveis do style.css, por isso mudam com o tema da época */
  const COR = {
    verde:   { c: 'var(--t)', bg: 'var(--t-bg)' },
    amarelo: { c: 'var(--y-d)', bg: 'var(--y-bg)' },
    lilas:   { c: 'var(--v)', bg: 'var(--v-bg)' },
    vermelho:{ c: 'var(--r)', bg: 'var(--r-bg)' }
  };
  const ORDEM = ['verde', 'amarelo', 'lilas', 'vermelho'];
  const HEX = /^#[0-9a-f]{6}$/i;
  const cor = (k, i) => HEX.test(k || '') ? { c: k, bg: `color-mix(in srgb, ${k} 14%, #fff)` } : COR[k] || COR[ORDEM[(i || 0) % 4]];
  /* cor «aleatória» (auto): escolhe uma das 4 sem repetir a do vizinho de cima nem a do de baixo */
  const cores = l => { let prev = null; return l.map((x, i) => {
    const k = x && x.cor, fixa = v => HEX.test(v || '') || COR[v];
    let r = k;
    if (!fixa(k)) { const nx = l[i + 1] && fixa(l[i + 1].cor) ? l[i + 1].cor : null; for (let n = 0; n < 4; n++) { r = ORDEM[(i + n) % 4]; if (r !== prev && r !== nx) break; } }
    prev = r; return cor(r);
  }); };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const url = v => {
    const s = String(v ?? '').trim();
    // na pré-visualização do painel também aceita imagens ainda por publicar (blob:)
    return /^(https?:\/\/|\/|images\/)/i.test(s) || (ecoaPreview && /^blob:/i.test(s)) ? esc(s) : '';
  };
  const $ = id => document.getElementById(id);
  const paras = t => String(t ?? '').split(/\n\s*\n/).filter(x => x.trim()).map(p => `<p>${esc(p.trim())}</p>`).join('');

  const ecoaPreview = /[?&]preview=1(&|$)/.test(location.search);
  const load = f => {
    // No painel de edicao: usa as alteracoes ainda por guardar
    if (ecoaPreview) { try { const s = localStorage.getItem('ecoa-preview:' + f); if (s) return Promise.resolve(JSON.parse(s)); } catch (e) {} }
    return fetch(`content/${f}.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  };

  /* ---------- anéis do topo ---------- */
  const s = $('rings');
  const drawRings = () => {
    const W = s.clientWidth, H = s.clientHeight;
    if (!W || !H) return;
    const fs = Math.min(H * .62, W / 3.4), step = fs * .78, x0 = W / 2 - step * 1.5, cy = H * .55;
    let g = '';
    'ECOA'.split('').forEach((l, i) => {
      const col = COR[ORDEM[i]].c, cx = x0 + i * step;
      for (let k = 0; k < 3; k++) g += `<circle class="ring" cx="${cx}" cy="${cy}" r="${fs * .55 + k * fs * .32}" style="stroke:${col};animation-delay:${(i * .4 + k * 1.6).toFixed(1)}s"/>`;
    });
    'ECOA'.split('').forEach((l, i) => {
      g += `<text x="${x0 + i * step}" y="${cy + fs * .34}" text-anchor="middle" font-family="DM Serif Display, Georgia, serif" font-size="${fs}" style="fill:${COR[ORDEM[i]].c}">${l}</text>`;
    });
    s.innerHTML = g;
  };
  const roRings = new ResizeObserver(drawRings); roRings.observe(s);

  /* ilustração usada quando um espetáculo ainda não tem foto */
  const placeholder = (k) => {
    const c = cor(k).c;
    let g = '';
    for (let i = 0; i < 5; i++) g += `<circle cx="400" cy="225" r="${50 + i * 55}" fill="none" stroke="${c}" stroke-width="3" opacity="${(0.85 - i * .15).toFixed(2)}"/>`;
    return `<svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${g}<circle cx="400" cy="225" r="26" fill="${c}"/></svg>`;
  };

  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const hoje = (() => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); })();
  const parseData = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };

  Promise.all(['geral', 'espetaculos', 'agenda', 'percurso', 'parceiros', 'galeria'].map(load)).then(([G, E, A, P, PA, GA]) => {
    /* textos simples */
    document.querySelectorAll('[data-c]').forEach(el => { const v = G[el.dataset.c]; if (v) el.textContent = v; });

    /* tema da época (escolhido no painel; ?tema=natal no endereço serve para pré-visualizar) */
    const qs = new URLSearchParams(location.search);
    if (window.ecoaTema) window.ecoaTema(qs.get('tema') || G.tema, qs.get('faixa') ?? G.tema_faixa, G);

    /* valores */
    const cVal = cores(G.valores || []);
    $('valores').innerHTML = (G.valores || []).map((v, i) =>
      `<div class="val" style="--c:${cVal[i].c}"><h3>${esc(v.titulo)}</h3><p>${esc(v.texto)}</p></div>`).join('');

    /* sobre */
    $('sobre-texto').innerHTML = paras(G.sobre_texto);
    $('sobre-foto').innerHTML = url(G.sobre_foto) ? `<img src="${url(G.sobre_foto)}" alt="A equipa da ECOA" loading="lazy">` : '';

    /* espetáculos */
    const shows = (E.itens || []).filter(x => x.visivel !== false);
    /* botão de bilhetes / reserva: só aparece se for escolhido no painel */
    const igUser = String((G.contactos || {}).instagram || '').replace(/^@/, '').replace(/[^\w.]/g, '');
    const linkExt = v => /^https?:\/\//i.test(String(v ?? '').trim()) ? url(v) : '';
    const botaoBilhetes = x => {
      const b = x.bilhetes || {};
      const txt = t => esc(String(b.texto || '').trim() || t);
      const ext = (href, t) => href ? `<a class="btn fill" href="${href}" target="_blank" rel="noopener">${txt(t)}</a>` : '';
      switch (b.tipo) {
        case 'bilhetes': return ext(linkExt(b.link), 'Comprar bilhetes');
        case 'formulario': return ext(linkExt(b.link), 'Inscrever-me');
        case 'instagram': return ext(igUser ? 'https://ig.me/m/' + esc(igUser) : '', 'Enviar mensagem');
        case 'site': return `<a class="btn fill" href="#reservas" data-esp="${esc(x.titulo)}">${txt('Pedir reserva')}</a>`;
        default: return '';
      }
    };
    const limite = Math.max(1, parseInt(E.limite_inicio, 10) || 6);
    const showMais = $('show-mais'); if (showMais) showMais.hidden = shows.length <= limite;
    const cShow = cores(shows);
    $('showlist').innerHTML = shows.slice(0, limite).map((x, i) => {
      const k = cShow[i];
      const ficha = [
        ['Público', x.publico], ['Duração', x.duracao], ['Lotação', x.lotacao],
        ['Espaço e requisitos', x.espaco], ['Ficha artística', x.ficha_tecnica]
      ].filter(r => r[1]);
      const temFicha = ficha.some(r => ['Lotação', 'Espaço e requisitos', 'Ficha artística'].includes(r[0]));
      return `<article class="show" style="--c:${k.c};--cb:${k.bg}">
        <div class="pic">${url(x.foto) ? `<img src="${url(x.foto)}" alt="${esc(x.titulo)}" loading="lazy">` : placeholder(x.cor || ORDEM[i % 4])}</div>
        <div class="body">
          <span class="kind">${esc(x.tipo)}${x.temporada ? ' · ' + esc(x.temporada) : ''}</span>
          <h3>${esc(x.titulo)}</h3>
          <p>${esc(x.sinopse)}</p>
          <div class="meta">${x.publico ? `<span class="chip">${esc(x.publico)}</span>` : ''}${x.duracao ? `<span class="chip">${esc(x.duracao)}</span>` : ''}</div>
          ${temFicha ? `<details><summary>Ficha técnica e requisitos</summary><dl>${ficha.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl></details>` : ''}
          <div class="acts">
            ${botaoBilhetes(x)}
            ${url(x.dossier) ? `<a class="btn" href="${url(x.dossier)}" target="_blank" rel="noopener">Dossier (PDF)</a>` : ''}
          </div>
        </div></article>`;
    }).join('');

    const sel = $('f-esp');
    shows.forEach(x => { const o = document.createElement('option'); o.value = o.textContent = x.titulo; sel.appendChild(o); });
    $('showlist').addEventListener('click', e => { const b = e.target.closest('[data-esp]'); if (b) sel.value = b.dataset.esp; });
    /* vindo da página dos espetáculos: já escolhe o espetáculo no formulário */
    const espQ = new URLSearchParams(location.search).get('esp');
    const rascEsp = (lerRascunho() || {}).espetaculo;
    if (!espQ && rascEsp && shows.some(x => x.titulo === rascEsp)) sel.value = rascEsp;
    if (espQ && shows.some(x => x.titulo === espQ)) { sel.value = espQ; const rv = $('reservas'); if (rv) setTimeout(() => rv.scrollIntoView(), 50); }

    /* agenda: próximos primeiro; mostra só os 3 últimos já realizados */
    const evs = (A.eventos || []).filter(e => e.publico !== false).map(e => ({ ...e, _d: parseData(e.data) })).filter(e => e._d);
    const futuros = evs.filter(e => e._d >= hoje).sort((a, b) => a._d - b._d);
    const passados = evs.filter(e => e._d < hoje).sort((a, b) => b._d - a._d).slice(0, 3);
    const cFut = cores(futuros), cPas = cores(passados);
    const evHtml = (e, past, i) => `<div class="ev${past ? ' past' : ''}" style="--c:${(past ? cPas : cFut)[i].c}">
      <div class="date">${e._d.getDate()}<small>${MESES[e._d.getMonth()]}${e._d.getFullYear() !== hoje.getFullYear() ? ' ' + e._d.getFullYear() : ''}</small></div>
      <div><h3>${esc(e.titulo)}${past ? '<span class="badge">Realizado</span>' : ''}</h3>
      ${e.hora ? `<p class="when">${esc(e.hora)}</p>` : ''}${e.local ? `<p>${esc(e.local)}</p>` : ''}${e.descricao ? `<p>${esc(e.descricao)}</p>` : ''}
      ${url(e.link) && !past ? `<p><a href="${url(e.link)}" target="_blank" rel="noopener">Mais informações</a></p>` : ''}</div></div>`;
    $('evlist').innerHTML =
      (futuros.length ? futuros.map((e, i) => evHtml(e, false, i)).join('') : '<p class="empty">Novas datas em breve. Segue-nos no Instagram para saberes primeiro.</p>') +
      passados.map((e, i) => evHtml(e, true, i)).join('');

    /* percurso */
    /* percurso: os 4 mais recentes; o resto fica em percurso.html */
    const MES_ABR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const chaveP = x => {
      if (/^\d{4}-\d{2}$/.test(x.data || '')) return x.data;
      const t = String(x.quando || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const a = /(\d{4})/.exec(t); if (!a) return '';
      const m = MES_ABR.findIndex(n => new RegExp('\\b' + n).test(t));
      return a[1] + '-' + String(m < 0 ? 1 : m + 1).padStart(2, '0');
    };
    const perc = (P.itens || []).map((x, i) => ({ x, i })).sort((a, b) => chaveP(b.x).localeCompare(chaveP(a.x)) || b.i - a.i).map(o => o.x);
    const cPerc = cores(perc);
    $('tl').innerHTML = perc.slice(0, 4).map((x, i) =>
      `<div class="step" style="--c:${cPerc[i].c}"><span class="m">${esc(x.quando)}</span><h3>${esc(x.titulo)}</h3><p>${esc(x.texto)}</p>${url(x.foto) ? `<img src="${url(x.foto)}" alt="${esc(x.titulo)}" loading="lazy">` : ''}</div>`).join('');
    const tlMais = $('tl-mais'); if (tlMais) tlMais.hidden = perc.length <= 4;

    /* parceiros */
    if (PA.titulo) $('parc-titulo').textContent = PA.titulo;
    const parc = PA.itens || [];
    if (!parc.length) $('parceiros').hidden = true;
    const h = parc.map(p => {
      const inner = `${url(p.logo) ? `<img src="${url(p.logo)}" alt="">` : ''}${esc(p.nome)}`;
      return url(p.link) ? `<a href="${url(p.link)}" target="_blank" rel="noopener">${inner}</a>` : `<span class="p">${inner}</span>`;
    }).join('');
    /* três cópias: em repouso a roleta fica na do meio, para haver espaço para deslizar para os dois lados */
    $('plist').innerHTML = `<div class="ptrack"><div class="pgroup" aria-hidden="true" inert>${h}</div><div class="pgroup">${h}</div><div class="pgroup" aria-hidden="true" inert>${h}</div></div>`;
    /* roleta: anda sozinha e pode ser arrastada com o rato ou o dedo */
    const pl = $('plist');
    if (parc.length && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const SPEED = 40; /* px por segundo */
      let g = 0, pos = 0, last = 0, hover = false, down = false, idleUntil = 0, escrito = -1;
      let toque = false, inercia = false, tSettle = 0, mexeu = false;
      let dragId = null, sx = 0, sl = 0, moved = false, blockClick = false;
      const now = () => performance.now();
      const parado = () => down || toque || inercia || now() < idleUntil;
      const rest = (ms = 2000) => { idleUntil = Math.max(idleUntil, now() + ms); };
      const escrever = x => { pl.scrollLeft = x; escrito = pl.scrollLeft; };
      /* mantém a posição na cópia do meio (entre g e 2g), sem salto visível */
      const centrar = () => {
        if (!g) return;
        const x = pl.scrollLeft;
        if (x >= 2 * g) escrever(x - g); else if (x < g) escrever(x + g);
        pos = pl.scrollLeft;
      };
      const measure = () => {
        const f = pl.querySelector('.pgroup'); const ng = f ? f.offsetWidth : 0;
        if (!ng) return;
        const rel = g ? ((pl.scrollLeft % g) + g) % g : 0;
        g = ng; escrever(g + Math.min(rel, g - 1)); pos = pl.scrollLeft;
      };
      measure();
      pl.querySelectorAll('img').forEach(i => { if (!i.complete) i.addEventListener('load', measure); });
      addEventListener('resize', measure);
      if (document.fonts) document.fonts.ready.then(measure);

      /* fim de um deslize (com o dedo a inércia continua depois de o largar) */
      const settle = () => {
        if (toque || !mexeu) return;
        mexeu = false; inercia = false; centrar(); rest(2500);
      };
      pl.addEventListener('scroll', () => {
        if (Math.abs(pl.scrollLeft - escrito) > 1) {
          /* foi o utilizador (dedo, roda, trackpad), não a animação */
          mexeu = true; rest(2500);
          if (!toque && !inercia) centrar();
          clearTimeout(tSettle); tSettle = setTimeout(settle, 150);
        }
      }, { passive: true });
      pl.addEventListener('scrollend', () => { clearTimeout(tSettle); settle(); }, { passive: true });

      const tick = t => {
        const dt = last ? Math.min(t - last, 1000) : 0; last = t;
        if (g && !hover && !parado()) {
          pos += SPEED * dt / 1000;
          if (pos >= 2 * g) pos -= g; else if (pos < g) pos += g;
          escrever(pos);
        } else pos = pl.scrollLeft;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);

      pl.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hover = true; });
      pl.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hover = false; });
      pl.addEventListener('wheel', () => rest(), { passive: true });
      /* com o dedo: o deslize é o do próprio telemóvel; a animação só espera */
      pl.addEventListener('touchstart', () => { toque = true; inercia = true; mexeu = true; clearTimeout(tSettle); }, { passive: true });
      const fimToque = () => { toque = false; rest(2500); clearTimeout(tSettle); tSettle = setTimeout(settle, 150); };
      pl.addEventListener('touchend', fimToque, { passive: true });
      pl.addEventListener('touchcancel', fimToque, { passive: true });
      pl.addEventListener('dragstart', e => e.preventDefault());

      /* arrastar com o rato */
      pl.addEventListener('pointerdown', e => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        dragId = e.pointerId; sx = e.clientX; sl = pl.scrollLeft; moved = false; down = true;
      });
      pl.addEventListener('pointermove', e => {
        if (e.pointerId !== dragId) return;
        const dx = e.clientX - sx;
        if (!moved && Math.abs(dx) > 5) { moved = true; pl.setPointerCapture(dragId); pl.classList.add('dragging'); }
        if (!moved) return;
        let x = sl - dx;
        if (g) { while (x >= 2 * g) { x -= g; sl -= g; } while (x < g) { x += g; sl += g; } }
        escrever(x);
      });
      const endDrag = e => {
        if (e.pointerId !== dragId) return;
        if (moved) blockClick = true;
        dragId = null; down = false; pl.classList.remove('dragging'); rest();
        setTimeout(() => { blockClick = false; }, 0);
      };
      pl.addEventListener('pointerup', endDrag);
      pl.addEventListener('pointercancel', endDrag);
      /* depois de arrastar, não abrir o link por engano */
      pl.addEventListener('click', e => { if (blockClick) { e.preventDefault(); e.stopPropagation(); blockClick = false; } }, true);
    }

    /* galeria (página inicial: 3 mais recentes, 4 fotos cada; tudo em galeria.html) */
    const slug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const F = f => typeof f === 'string' ? { foto: f, autor: '' } : (f || {});
    const GI = (GA.itens || []).filter(x => (x.fotos || []).some(f => url(F(f).foto)));
    if (!GI.length) $('galeria').hidden = true;
    else {
      if (GA.titulo) $('gal-titulo').textContent = GA.titulo;
      $('gal-intro').textContent = GA.intro || '';
      const cGal = cores(GI);
      $('gallist').innerHTML = GI.slice(0, GA.limite_inicio || 3).map((x, i) => {
        const fotos = x.fotos.map(F).filter(f => url(f.foto));
        return `<article class="galitem" style="--c:${cGal[i].c}"><header><span class="m">${esc(x.quando)}</span><h3>${esc(x.titulo)}</h3>${x.texto ? `<p>${esc(x.texto)}</p>` : ''}</header><div class="gwrap"><div class="gphotos">${fotos.slice(0, 4).map(f => `<a href="${url(f.foto)}"${f.autor ? ` data-autor="${esc(f.autor)}"` : ''}><img src="${url(f.foto)}" alt="${esc(x.titulo)}" loading="lazy"></a>`).join('')}</div><a class="gmore" href="galeria.html#${slug(x.titulo)}">Ver mais fotos${fotos.length > 4 ? ` (${fotos.length})` : ''} &rarr;</a></div></article>`;
      }).join('') + `<p class="gall"><a class="btn" href="galeria.html">Ver galeria completa</a></p>`;
      const lb = $('lightbox'), lbi = lb.querySelector('img');
      let cap = lb.querySelector('.lb-cap'); if (!cap) { cap = document.createElement('p'); cap.className = 'lb-cap'; lb.appendChild(cap); }
      $('gallist').addEventListener('click', e => {
        const a = e.target.closest('.gphotos a'); if (!a) return;
        e.preventDefault(); lbi.src = a.getAttribute('href'); lbi.alt = a.querySelector('img').alt;
        cap.textContent = a.dataset.autor ? `Fotografia: ${a.dataset.autor}` : ''; cap.hidden = !a.dataset.autor;
        if (lb.showModal) lb.showModal(); else window.open(a.href, '_blank');
      });
      lb.addEventListener('click', () => lb.close());
    }

    /* contactos */
    const C = G.contactos || {};
    const ico = {
      mail: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
      tel: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
      /* Instagram e Facebook: logótipos oficiais (Simple Icons) */
      ig: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"/></svg>',
      fb: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg>',
      in: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452z"/></svg>',
      pin: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.6 6.4 12.3 6.9 12.8a.85.85 0 0 0 1.2 0c.5-.5 6.9-7.2 6.9-12.8A7.5 7.5 0 0 0 12 1.5Zm0 4.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/></svg>'
    };
    const card = (href, c, i, t, v, k = '') => href
      ? `<a class="ccard" href="${href}" style="--c:${c}"><span class="ic${k ? ' ' + k : ''}">${i}</span><div><strong>${t}</strong><span>${esc(v)}</span></div></a>`
      : `<div class="ccard" style="--c:${c}"><span class="ic${k ? ' ' + k : ''}">${i}</span><div><strong>${t}</strong><span>${esc(v)}</span></div></div>`;
    const ig = String(C.instagram || '').replace(/^@/, '').replace(/[^\w.]/g, '');
    $('contactos').innerHTML = [
      C.email && card('mailto:' + esc(C.email), COR.vermelho.c, ico.mail, 'Email', C.email),
      C.telefone && card('tel:' + esc(String(C.telefone).replace(/\s/g, '')), COR.amarelo.c, ico.tel, 'Telefone', C.telefone),
      ig && card('https://www.instagram.com/' + ig + '/', COR.lilas.c, ico.ig, 'Instagram', '@' + ig, 'ig'),
      (C.facebook_url || C.facebook_nome) && card(url(C.facebook_url), COR.verde.c, ico.fb, 'Facebook', C.facebook_nome || 'Facebook', 'fb'),
      C.linkedin_url && card(url(C.linkedin_url), COR.amarelo.c, ico.in, 'LinkedIn', C.linkedin_nome || 'LinkedIn', 'in'),
      C.localidade && card('', COR.vermelho.c, ico.pin, 'Onde estamos', C.localidade)
    ].filter(Boolean).join('');

    /* rodapé */
    $('rodape').textContent = ['Associação sem fins lucrativos', C.localidade, G.creditos_foto].filter(Boolean).join(' · ');
  });

  /* formulário de reserva
     - no site publicado: Netlify Forms (os pedidos aparecem em /admin/pedidos.html)
     - no PC (localhost ou 192.168.x.x): envia por email através do Web3Forms, só para testes */
  const WEB3FORMS_KEY = ''; /* chave de teste do Web3Forms (recebida por email) */
  const form = $('form-reserva'), msg = $('fmsg');
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d+\.\d+)$/.test(location.hostname);
  const enviarLocal = () => {
    if (!WEB3FORMS_KEY) return Promise.reject(new Error('sem-chave'));
    const fd = new FormData(form);
    if (fd.get('bot-field')) return Promise.resolve({ ok: true }); /* robô: finge que enviou */
    const dados = { access_key: WEB3FORMS_KEY, subject: 'Novo pedido de reserva – site ECOA', from_name: 'Site ECOA' };
    fd.forEach((v, k) => { if (k !== 'form-name' && k !== 'bot-field') dados[k] = v; });
    return fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(dados) })
      .then(r => r.json().then(j => ({ ok: r.ok && j.success !== false })));
  };
  /* rascunho do formulário: se a pessoa sair a meio, ao voltar está tudo preenchido (guardado só neste navegador, 7 dias) */
  const RASC = 'ecoa-reserva-rascunho', RASC_DIAS = 7;
  function lerRascunho() {
    try {
      const r = JSON.parse(localStorage.getItem(RASC) || 'null');
      if (!r || Date.now() - r.t > RASC_DIAS * 864e5) { localStorage.removeItem(RASC); return null; }
      return r.d;
    } catch (e) { return null; }
  }
  if (!ecoaPreview) {
    const r = lerRascunho();
    if (r) Object.keys(r).forEach(k => { const el = form.elements[k]; if (el && el.tagName !== 'SELECT' && k !== 'bot-field' && k !== 'form-name' && !el.value) el.value = r[k]; });
    let tR;
    form.addEventListener('input', () => {
      clearTimeout(tR);
      tR = setTimeout(() => {
        const d = {}; new FormData(form).forEach((v, k) => { if (k !== 'form-name' && k !== 'bot-field' && String(v).trim()) d[k] = v; });
        try { if (Object.keys(d).length) localStorage.setItem(RASC, JSON.stringify({ t: Date.now(), d })); else localStorage.removeItem(RASC); } catch (e) {}
      }, 400);
    });
  }
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (local && !WEB3FORMS_KEY) { msg.className = 'fmsg err'; msg.textContent = 'Falta configurar a chave de teste'; return; }
    msg.className = 'fmsg'; msg.textContent = 'A enviar…';
    (local ? enviarLocal() : fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(new FormData(form)).toString() }))
      .then(r => {
        if (!r.ok) throw new Error(r.status);
        form.reset();
        try { localStorage.removeItem(RASC); } catch (e) {}
        msg.className = 'fmsg ok'; msg.textContent = 'Obrigado! Recebemos o teu pedido e respondemos em breve.';
      })
      .catch(() => {
        msg.className = 'fmsg err';
        msg.textContent = 'Não foi possível enviar agora. Envia-nos mensagem pelo Instagram, por favor.';
      });
  });
}
