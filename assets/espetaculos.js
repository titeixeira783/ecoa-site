/* ECOA – página com todos os espetáculos visíveis: lê /content/espetaculos.json (editado no painel /admin). */
{
  const COR = {
    verde: { c: 'var(--t)', bg: 'var(--t-bg)' }, amarelo: { c: 'var(--y-d)', bg: 'var(--y-bg)' },
    lilas: { c: 'var(--v)', bg: 'var(--v-bg)' }, vermelho: { c: 'var(--r)', bg: 'var(--r-bg)' }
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
  const ecoaPreview = /[?&]preview=1(&|$)/.test(location.search);
  const url = v => { const s = String(v ?? '').trim(); return /^(https?:\/\/|\/|images\/)/i.test(s) || (ecoaPreview && /^blob:/i.test(s)) ? esc(s) : ''; };
  const $ = id => document.getElementById(id);
  const load = f => {
    if (ecoaPreview) { try { const s = localStorage.getItem('ecoa-preview:' + f); if (s) return Promise.resolve(JSON.parse(s)); } catch (e) {} }
    return fetch(`content/${f}.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  };
  const placeholder = k => {
    const c = cor(k).c; let g = '';
    for (let i = 0; i < 5; i++) g += `<circle cx="400" cy="225" r="${50 + i * 55}" fill="none" stroke="${c}" stroke-width="3" opacity="${(0.85 - i * .15).toFixed(2)}"/>`;
    return `<svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${g}<circle cx="400" cy="225" r="26" fill="${c}"/></svg>`;
  };
  Promise.all(['espetaculos', 'geral'].map(load)).then(([E, G]) => {
    document.querySelectorAll('[data-c]').forEach(el => { const v = G[el.dataset.c]; if (v) el.textContent = v; });
    const qs = new URLSearchParams(location.search);
    if (window.ecoaTema) window.ecoaTema(qs.get('tema') || G.tema, qs.get('faixa') ?? G.tema_faixa, G);
    const C = G.contactos || {}, rod = $('rodape');
    if (rod) rod.textContent = ['Associação sem fins lucrativos', C.localidade, G.creditos_foto].filter(Boolean).join(' · ');
    const igUser = String(C.instagram || '').replace(/^@/, '').replace(/[^\w.]/g, '');
    const linkExt = v => /^https?:\/\//i.test(String(v ?? '').trim()) ? url(v) : '';
    const botao = x => {
      const b = x.bilhetes || {};
      const txt = t => esc(String(b.texto || '').trim() || t);
      const ext = (href, t) => href ? `<a class="btn fill" href="${href}" target="_blank" rel="noopener">${txt(t)}</a>` : '';
      switch (b.tipo) {
        case 'bilhetes': return ext(linkExt(b.link), 'Comprar bilhetes');
        case 'formulario': return ext(linkExt(b.link), 'Inscrever-me');
        case 'instagram': return ext(igUser ? 'https://ig.me/m/' + esc(igUser) : '', 'Enviar mensagem');
        case 'site': return `<a class="btn fill" href="index.html?esp=${encodeURIComponent(x.titulo || '')}#reservas">${txt('Pedir reserva')}</a>`;
        default: return '';
      }
    };
    const shows = (E.itens || []).filter(x => x.visivel !== false);
    const cs = cores(shows);
    $('showlist').innerHTML = shows.length ? shows.map((x, i) => {
      const k = cs[i];
      const ficha = [['Público', x.publico], ['Duração', x.duracao], ['Lotação', x.lotacao], ['Espaço e requisitos', x.espaco], ['Ficha artística', x.ficha_tecnica]].filter(r => r[1]);
      const temFicha = ficha.some(r => ['Lotação', 'Espaço e requisitos', 'Ficha artística'].includes(r[0]));
      return `<article class="show" style="--c:${k.c};--cb:${k.bg}">
        <div class="pic">${url(x.foto) ? `<img src="${url(x.foto)}" alt="${esc(x.titulo)}" loading="lazy">` : placeholder(x.cor || ORDEM[i % 4])}</div>
        <div class="body">
          <span class="kind">${esc(x.tipo)}${x.temporada ? ' · ' + esc(x.temporada) : ''}</span>
          <h3>${esc(x.titulo)}</h3>
          <p>${esc(x.sinopse)}</p>
          <div class="meta">${x.publico ? `<span class="chip">${esc(x.publico)}</span>` : ''}${x.duracao ? `<span class="chip">${esc(x.duracao)}</span>` : ''}</div>
          ${temFicha ? `<details><summary>Ficha técnica e requisitos</summary><dl>${ficha.map(r => `<dt>${r[0]}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl></details>` : ''}
          <div class="acts">${botao(x)}${url(x.dossier) ? `<a class="btn" href="${url(x.dossier)}" target="_blank" rel="noopener">Dossier (PDF)</a>` : ''}</div>
        </div></article>`;
    }).join('') : '<p class="empty">Em breve.</p>';
  });
}
