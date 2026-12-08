/* ECOA – animações ao fazer scroll: os blocos aparecem suavemente quando entram no ecrã.
   Respeita a opção do sistema «reduzir movimento». Não é preciso mexer neste ficheiro. */
(() => {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  /* nota: a roleta de parceiros aparece inteira (.plist); a faixa interna é muito mais larga do que o ecrã
     e no telemóvel nunca ficava visível o suficiente para aparecer */
  const SEL = [
    '.band h2', '.band .lead', '.gal-intro', '.about-pic', '.prose',
    '.val', '.show', '#evlist > *', '.step', '.galitem header', '.gphotos a', '.gall',
    '.plist', '.cards > *', '.form'
  ].join(',');
  document.documentElement.classList.add('js-rv');
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target; el.classList.add('in'); io.unobserve(el);
    /* depois de aparecer, devolve o elemento ao estilo normal (para não bloquear efeitos de hover) */
    setTimeout(() => { el.classList.remove('rv', 'in', 'rv-zoom'); el.style.removeProperty('--rv-d'); }, 1000 + (parseInt(el.style.getPropertyValue('--rv-d')) || 0));
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  const seen = new WeakSet();
  const scan = () => {
    document.querySelectorAll(SEL).forEach(el => {
      if (seen.has(el) || el.closest('.hero, header.nav, dialog')) return;
      seen.add(el);
      const sibs = el.parentElement ? [...el.parentElement.children].filter(x => x.matches(SEL)) : [el];
      const i = Math.max(0, sibs.indexOf(el));
      el.style.setProperty('--rv-d', `${Math.min(i, 6) * 90}ms`);
      if (el.matches('.gphotos a, .plist')) el.classList.add('rv-zoom');
      el.classList.add('rv');
      io.observe(el);
    });
  };
  scan();
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  /* segurança: se algo ficar por mostrar (ex.: impressão), mostra tudo */
  addEventListener('beforeprint', () => document.querySelectorAll('.rv').forEach(el => el.classList.add('in')));
})();
