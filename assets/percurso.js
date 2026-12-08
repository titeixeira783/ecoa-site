/* ECOA – página do percurso (arquivo): lê /content/percurso.json (editado no painel /admin). */
{
  const COR = { verde: 'var(--t)', amarelo: 'var(--y-d)', lilas: 'var(--v)', vermelho: 'var(--r)' };
  const ORDEM = ['verde', 'amarelo', 'lilas', 'vermelho'];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const ecoaPreview = /[?&]preview=1(&|$)/.test(location.search);
  const url = v => { const s = String(v ?? '').trim(); return /^(https?:\/\/|\/|images\/)/i.test(s) || (ecoaPreview && /^blob:/i.test(s)) ? esc(s) : ''; };
  const $ = id => document.getElementById(id);
  const load = f => {
    if (ecoaPreview) { try { const s = localStorage.getItem('ecoa-preview:' + f); if (s) return Promise.resolve(JSON.parse(s)); } catch (e) {} }
    return fetch(`content/${f}.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  };
  const MES_ABR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const chaveP = x => {
    if (/^\d{4}-\d{2}$/.test(x.data || '')) return x.data;
    const t = String(x.quando || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const a = /(\d{4})/.exec(t); if (!a) return '';
    const m = MES_ABR.findIndex(n => new RegExp('\\b' + n).test(t));
    return a[1] + '-' + String(m < 0 ? 1 : m + 1).padStart(2, '0');
  };
  Promise.all(['percurso', 'geral'].map(load)).then(([P, G]) => {
    document.querySelectorAll('[data-c]').forEach(el => { const v = G[el.dataset.c]; if (v) el.textContent = v; });
    const qs = new URLSearchParams(location.search);
    if (window.ecoaTema) window.ecoaTema(qs.get('tema') || G.tema, qs.get('faixa') ?? G.tema_faixa);
    const C = G.contactos || {}, rod = $('rodape');
    if (rod) rod.textContent = ['Associação sem fins lucrativos', C.localidade, G.creditos_foto].filter(Boolean).join(' · ');
    const itens = (P.itens || []).map((x, i) => ({ x, i })).sort((a, b) => chaveP(b.x).localeCompare(chaveP(a.x)) || b.i - a.i).map(o => o.x);
    const anos = [];
    itens.forEach(x => { const a = chaveP(x).slice(0, 4) || 'Outros'; let g = anos.find(y => y.a === a); if (!g) anos.push(g = { a, l: [] }); g.l.push(x); });
    let k = 0;
    $('tlarq').innerHTML = itens.length ? anos.map(g => `<h3 class="ano">${esc(g.a)}</h3><div class="tl">${g.l.map(x => {
      const c = COR[x.cor] || COR[ORDEM[k++ % 4]];
      return `<div class="step" style="--c:${c}"><span class="m">${esc(x.quando)}</span><h3>${esc(x.titulo)}</h3><p>${esc(x.texto)}</p>${url(x.foto) ? `<img src="${url(x.foto)}" alt="${esc(x.titulo)}" loading="lazy">` : ''}</div>`;
    }).join('')}</div>`).join('') : '<p class="empty">Em breve.</p>';
  });
}
