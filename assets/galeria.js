/* ECOA – página da galeria: lê /content/galeria.json (editado no painel /admin). */
{
  /* cores das variáveis do style.css: mudam com o tema da época */
  const COR = { verde: 'var(--t)', amarelo: 'var(--y-d)', lilas: 'var(--v)', vermelho: 'var(--r)' };
  const ORDEM = ['verde', 'amarelo', 'lilas', 'vermelho'];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const url = v => { const s = String(v ?? '').trim(); return /^(https?:\/\/|\/|images\/)/i.test(s) || (ecoaPreview && /^blob:/i.test(s)) ? esc(s) : ''; };
  const slug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const F = f => typeof f === 'string' ? { foto: f, autor: '' } : (f || {});
  const $ = id => document.getElementById(id);
  const ecoaPreview = /[?&]preview=1(&|$)/.test(location.search);
  const load = f => {
    // No painel de edicao: usa as alteracoes ainda por guardar
    if (ecoaPreview) { try { const s = localStorage.getItem('ecoa-preview:' + f); if (s) return Promise.resolve(JSON.parse(s)); } catch (e) {} }
    return fetch(`content/${f}.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  };
  Promise.all(['galeria', 'geral'].map(load)).then(([GA, G]) => {
    document.querySelectorAll('[data-c]').forEach(el => { const v = G[el.dataset.c]; if (v) el.textContent = v; });
    const qs = new URLSearchParams(location.search);
    if (window.ecoaTema) window.ecoaTema(qs.get('tema') || G.tema, qs.get('faixa') ?? G.tema_faixa);
    const C = G.contactos || {}, rod = $('rodape');
    if (rod) rod.textContent = ['Associação sem fins lucrativos', C.localidade, G.creditos_foto].filter(Boolean).join(' · ');
    if (GA.titulo) $('gal-titulo').textContent = GA.titulo;
    $('gal-intro').textContent = GA.intro || '';
    const GI = (GA.itens || []).filter(x => (x.fotos || []).some(f => url(F(f).foto)));
    $('gallist').innerHTML = GI.length ? GI.map((x, i) =>
      `<article class="galitem" id="${slug(x.titulo)}" style="--c:${COR[x.cor] || COR[ORDEM[i % 4]]}"><header><span class="m">${esc(x.quando)}</span><h3>${esc(x.titulo)}</h3>${x.texto ? `<p>${esc(x.texto)}</p>` : ''}</header><div class="gphotos">${x.fotos.map(F).filter(f => url(f.foto)).map(f => `<a href="${url(f.foto)}"${f.autor ? ` data-autor="${esc(f.autor)}"` : ''}><img src="${url(f.foto)}" alt="${esc(x.titulo)}" loading="lazy"></a>`).join('')}</div></article>`).join('')
      : '<p class="empty">Em breve.</p>';
    if (location.hash) { const t = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (t) t.scrollIntoView(); }
    const lb = $('lightbox'), lbi = lb.querySelector('img');
    let cap = lb.querySelector('.lb-cap'); if (!cap) { cap = document.createElement('p'); cap.className = 'lb-cap'; lb.appendChild(cap); }
    $('gallist').addEventListener('click', e => {
      const a = e.target.closest('.gphotos a'); if (!a) return;
      e.preventDefault(); lbi.src = a.getAttribute('href'); lbi.alt = a.querySelector('img').alt;
      cap.textContent = a.dataset.autor ? `Fotografia: ${a.dataset.autor}` : ''; cap.hidden = !a.dataset.autor;
      if (lb.showModal) lb.showModal(); else window.open(a.href, '_blank');
    });
    lb.addEventListener('click', () => lb.close());
  });
}
