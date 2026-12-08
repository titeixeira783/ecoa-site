/* ECOA – página do percurso (arquivo): lê /content/percurso.json (editado no painel /admin). */
{
  const COR = { verde: 'var(--t)', amarelo: 'var(--y-d)', lilas: 'var(--v)', vermelho: 'var(--r)' };
  const ORDEM = ['verde', 'amarelo', 'lilas', 'vermelho'];
  const HEX = /^#[0-9a-f]{6}$/i;
  /* cor «aleatória» (auto): escolhe uma das 4 sem repetir a do vizinho de cima nem a do de baixo */
  const cores = l => { let prev = null; return l.map((x, i) => {
    const k = x && x.cor, fixa = v => HEX.test(v || '') || COR[v];
    let r = k;
    if (!fixa(k)) { const nx = l[i + 1] && fixa(l[i + 1].cor) ? l[i + 1].cor : null; for (let n = 0; n < 4; n++) { r = ORDEM[(i + n) % 4]; if (r !== prev && r !== nx) break; } }
    prev = r; return HEX.test(r) ? r : COR[r];
  }); };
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
    if (window.ecoaTema) window.ecoaTema(qs.get('tema') || G.tema, qs.get('faixa') ?? G.tema_faixa, G);
    const C = G.contactos || {}, rod = $('rodape');
    if (rod) rod.textContent = ['Associação sem fins lucrativos', C.localidade, G.creditos_foto].filter(Boolean).join(' · ');
    const itens = (P.itens || []).map((x, i) => ({ x, i })).sort((a, b) => chaveP(b.x).localeCompare(chaveP(a.x)) || b.i - a.i).map(o => o.x);
    const anos = [];
    itens.forEach(x => { const a = chaveP(x).slice(0, 4) || 'Outros'; let g = anos.find(y => y.a === a); if (!g) anos.push(g = { a, l: [] }); g.l.push(x); });
    const cP = cores(itens), pos = new Map(itens.map((x, i) => [x, i]));
    $('tlarq').innerHTML = itens.length ? anos.map(g => `<h3 class="ano">${esc(g.a)}</h3><div class="tl">${g.l.map(x => {
      const c = cP[pos.get(x)];
      return `<div class="step" style="--c:${c}"><span class="m">${esc(x.quando)}</span><h3>${esc(x.titulo)}</h3><p>${esc(x.texto)}</p>${url(x.foto) ? `<img src="${url(x.foto)}" alt="${esc(x.titulo)}" loading="lazy">` : ''}</div>`;
    }).join('')}</div>`).join('') : '<p class="empty">Em breve.</p>';
  });
}
