/* ECOA · Painel de edição
   Edita os ficheiros content/*.json do site. As alterações ficam guardadas neste
   navegador até carregar em «Publicar no site», que grava tudo de uma vez
   (um só registo no GitHub = uma só atualização do site no Netlify).
   No computador (localhost) grava na pasta através do "npx decap-server". */
(function () {
  'use strict';

  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const FICHEIROS = ['agenda', 'espetaculos', 'galeria', 'percurso', 'parceiros', 'geral'];
  const CORES = [
    { v: 'verde', n: 'Verde', c: '#3fa595' }, { v: 'amarelo', n: 'Amarelo', c: '#e0a514' },
    { v: 'lilas', n: 'Lilás', c: '#8b63c9' }, { v: 'vermelho', n: 'Vermelho', c: '#d8463b' }
  ];
  const corHex = v => (CORES.find(c => c.v === v) || CORES[0]).c;
  const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const GITAPI = '/.netlify/git/github';
  const LOCALAPI = 'http://localhost:8081/api/v1';
  const RASCUNHO = 'ecoa-painel-rascunho';

  /* ======================= estado ======================= */
  const E = {
    orig: {},          // conteúdo publicado (texto JSON) por ficheiro
    dados: {},         // conteúdo em edição (objeto) por ficheiro
    novos: {},         // imagens/PDFs novos por publicar: caminho -> { blob, url }
    secao: 'agenda',
    aberto: null,      // { lista, i } item aberto no formulário
    novoItem: false,
    pv: { modo: localStorage.getItem('ecoa-pv-modo') || 'pc', pag: 0, visivel: localStorage.getItem('ecoa-pv-vis') !== '0' },
    erros: {},
    tocados: new Set(JSON.parse(localStorage.getItem('ecoa-painel-tocados') || '[]'))
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const texto = o => JSON.stringify(o, null, 2) + '\n';

  /* ======================= utilidades DOM ======================= */
  function h(tag, at, ...filhos) {
    const el = document.createElement(tag);
    if (at) for (const k in at) {
      const v = at[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (const f of filhos.flat(9)) if (f != null && f !== false) el.append(f.nodeType ? f : String(f));
    return el;
  }
  const $ = s => document.querySelector(s);
  let idc = 0; const nid = () => 'c' + (++idc);

  function toast(msg, erro) {
    const t = h('div', { class: 'toast' + (erro ? ' erro' : ''), role: 'status' }, msg);
    document.body.append(t); setTimeout(() => t.remove(), erro ? 7000 : 4000);
  }
  function confirmar(titulo, msg, sim, perigo) {
    return new Promise(res => {
      const d = h('dialog', null,
        h('h2', null, titulo), msg ? h('p', null, msg) : null,
        h('div', { class: 'acoes' },
          h('button', { class: 'btn', type: 'button', onclick: () => { d.close(); res(false); } }, 'Cancelar'),
          h('button', { class: 'btn ' + (perigo ? 'perigo' : 'esc'), type: 'button', onclick: () => { d.close(); res(true); } }, sim)));
      d.addEventListener('close', () => setTimeout(() => d.remove(), 50));
      document.body.append(d); d.showModal();
    });
  }

  /* ======================= campos ======================= */
  // Cada campo lê e escreve diretamente no objeto (obj[chave]) e avisa que algo mudou.
  function campo(obj, chave, rot, op = {}) {
    const id = nid();
    const val = obj[chave] ?? '';
    let input;
    const muda = v => { obj[chave] = v; mudou(); };
    if (op.tipo === 'area') {
      input = h('textarea', { id, placeholder: op.ex || '', rows: op.linhas || 4, oninput: e => muda(e.target.value) });
      input.value = val;
    } else {
      input = h('input', { id, type: op.tipo || 'text', placeholder: op.ex || '', inputmode: op.modo, autocomplete: 'off',
        oninput: e => { let v = e.target.value; if (op.limpar) v = op.limpar(v); muda(v); } });
      input.value = val;
    }
    const caixa = op.tipo === 'area' ? input : h('div', { class: 'caixa' }, op.pre ? h('span', { class: 'pre' }, op.pre) : null, input);
    const erro = E.erros[op.chaveErro || ''];
    return h('div', { class: 'campo' + (op.larga ? ' larga' : '') + (erro ? ' mal' : '') },
      h('label', { for: id }, rot, op.obr ? h('span', { class: 'obr', 'aria-hidden': 'true' }, ' *') : null),
      caixa,
      erro ? h('span', { class: 'msg' }, erro) : null,
      op.dica ? h('span', { class: 'dica' }, op.dica) : null);
  }

  function escolhaCor(obj, chave = 'cor', rot = 'Cor') {
    const wrap = h('div', { class: 'cores', role: 'group', 'aria-label': rot });
    const desenha = () => {
      wrap.replaceChildren(...CORES.map(c => h('button', {
        type: 'button', title: c.n, 'aria-label': c.n, 'aria-pressed': String((obj[chave] || 'verde') === c.v),
        style: `background:${c.c}`, onclick: () => { obj[chave] = c.v; mudou(); desenha(); }
      })));
    };
    desenha();
    return h('div', { class: 'campo' }, h('span', { class: 'lab' }, rot), wrap);
  }

  function interruptor(obj, chave, rot, padrao = true) {
    const inp = h('input', { type: 'checkbox', role: 'switch', onchange: e => { obj[chave] = e.target.checked; mudou(); } });
    inp.checked = obj[chave] ?? padrao;
    return h('label', { class: 'interr' }, inp, rot);
  }

  /* ======================= imagens e ficheiros ======================= */
  const slugNome = s => String(s || 'imagem').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'imagem';
  const sufixo = () => Date.now().toString(36).slice(-5);

  // Caminho -> endereço para mostrar (imagens novas ainda por publicar usam o ficheiro do navegador)
  const ver = p => (p && E.novos[p]) ? E.novos[p].url : (p || '');

  async function reduzir(file, max, logo) {
    if (/svg|gif/.test(file.type)) return file; // vetor ou animação: fica como está
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp) return file;
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 600000) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d');
    const png = logo && /png|webp/.test(file.type);
    if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), png ? 'image/png' : 'image/jpeg', .85));
  }

  async function guardarFicheiro(file, pasta, op = {}) {
    let blob = file, ext = (file.name.match(/\.([a-z0-9]+)$/i) || [, 'jpg'])[1].toLowerCase();
    if (op.pdf) {
      if (file.size > 10 * 1024 * 1024) { toast('O PDF é grande demais (máximo 10 MB).', true); return null; }
      ext = 'pdf';
    } else {
      if (!/^image\//.test(file.type)) { toast('Escolhe uma imagem (JPG, PNG…).', true); return null; }
      blob = await reduzir(file, op.max || 1600, op.logo);
      ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : ext;
    }
    const caminho = `/images/uploads/${pasta ? pasta + '/' : ''}${slugNome(file.name)}-${sufixo()}.${ext}`;
    E.novos[caminho] = { blob, url: URL.createObjectURL(blob) };
    guardarBlob(caminho, blob);
    return caminho;
  }

  function escolherFicheiro(aceita, multiplo) {
    return new Promise(res => {
      const i = h('input', { type: 'file', accept: aceita, multiple: multiplo || null, style: 'display:none' });
      i.addEventListener('change', () => { res([...i.files]); i.remove(); });
      document.body.append(i); i.click();
    });
  }

  function campoImagem(obj, chave, rot, op = {}) {
    const wrap = h('div', { class: 'campo' + (op.larga ? ' larga' : '') });
    const desenha = () => {
      const v = obj[chave];
      wrap.replaceChildren(
        h('span', { class: 'lab' }, rot),
        h('div', { class: 'imgcampo' },
          v ? h('img', { class: 'prev' + (op.logo ? ' logo' : ''), src: ver(v), alt: '' }) : h('div', { class: 'prev' }, 'Sem imagem'),
          h('div', { class: 'bts' },
            h('button', { type: 'button', class: 'btn peq', onclick: async () => {
              const [f] = await escolherFicheiro('image/*');
              if (!f) return;
              const p = await guardarFicheiro(f, op.pasta, { logo: op.logo, max: op.max });
              if (p) { obj[chave] = p; mudou(); desenha(); }
            } }, v ? 'Trocar imagem' : 'Escolher imagem'),
            v ? h('button', { type: 'button', class: 'btn peq perigo', onclick: () => { obj[chave] = ''; mudou(); desenha(); } }, 'Tirar imagem') : null)),
        op.dica ? h('span', { class: 'dica' }, op.dica) : null);
    };
    desenha();
    return wrap;
  }

  function campoPdf(obj, chave, rot) {
    const wrap = h('div', { class: 'campo' });
    const desenha = () => {
      const v = obj[chave];
      wrap.replaceChildren(h('span', { class: 'lab' }, rot),
        h('div', { class: 'acoes' },
          v ? h('a', { class: 'btn peq', href: ver(v), target: '_blank', rel: 'noopener' }, 'Abrir PDF') : h('span', { class: 'dica' }, 'Nenhum PDF.'),
          h('button', { type: 'button', class: 'btn peq', onclick: async () => {
            const [f] = await escolherFicheiro('application/pdf');
            if (!f) return;
            const p = await guardarFicheiro(f, '', { pdf: true });
            if (p) { obj[chave] = p; mudou(); desenha(); }
          } }, v ? 'Trocar PDF' : 'Escolher PDF'),
          v ? h('button', { type: 'button', class: 'btn peq perigo', onclick: () => { obj[chave] = ''; mudou(); desenha(); } }, 'Tirar') : null));
    };
    desenha();
    return wrap;
  }

  /* IndexedDB: guarda as imagens novas para não se perderem se a página fechar */
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise((res, rej) => {
      const r = indexedDB.open('ecoa-painel', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('f');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    }).catch(() => null);
    return dbp;
  }
  async function guardarBlob(k, b) { const d = await db(); if (d) d.transaction('f', 'readwrite').objectStore('f').put(b, k); }
  async function lerBlobs() {
    const d = await db(); if (!d) return {};
    return new Promise(res => {
      const out = {}, st = d.transaction('f').objectStore('f'), c = st.openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out[cur.key] = cur.value; cur.continue(); } else res(out); };
      c.onerror = () => res(out);
    });
  }
  async function limparBlobs() { const d = await db(); if (d) d.transaction('f', 'readwrite').objectStore('f').clear(); }

  /* ======================= alterações ======================= */
  const alterados = () => FICHEIROS.filter(f => texto(E.dados[f]) !== E.orig[f]);
  let tGuardar = null, tPv = null;
  function mudou() {
    if (!E.tocados.has(E.secao)) { E.tocados.add(E.secao); localStorage.setItem('ecoa-painel-tocados', JSON.stringify([...E.tocados])); }
    clearTimeout(tGuardar);
    tGuardar = setTimeout(() => {
      try { localStorage.setItem(RASCUNHO, JSON.stringify({ orig: E.orig, dados: E.dados })); } catch (e) {}
    }, 300);
    atualizarBarra();
    clearTimeout(tPv); tPv = setTimeout(() => pv.atualizar(false), 600);
  }

  const NOMES = { agenda: 'Agenda', espetaculos: 'Espetáculos', galeria: 'Galeria de fotos', percurso: 'Percurso', parceiros: 'Parceiros', geral: 'Tema, contactos e textos' };
  function atualizarBarra() {
    const a = alterados();
    const est = $('#pub-estado'); if (!est) return;
    est.className = 'estado' + (a.length ? ' pendente' : '');
    const nomes = SECOES.filter(s => a.includes(s.f) && (E.tocados.has(s.id) || s.f !== 'geral')).map(s => s.t);
    if (a.includes('geral') && !SECOES.some(s => s.f === 'geral' && E.tocados.has(s.id))) nomes.push('Tema, contactos e textos');
    est.textContent = a.length ? `Por publicar: ${nomes.join(', ')}` : 'Está tudo publicado';
    $('#pub-btn').disabled = !a.length;
    $('#pub-desfazer').hidden = !a.length;
    if (!a.length && E.tocados.size) { E.tocados.clear(); localStorage.removeItem('ecoa-painel-tocados'); }
    document.querySelectorAll('.menu [data-f]').forEach(el => { el.querySelector('.mudou').hidden = !a.includes(el.dataset.f) || (el.dataset.f === 'geral' && !E.tocados.has(el.dataset.s)); });
  }

  /* ======================= ler e publicar ======================= */
  async function token() {
    const u = window.netlifyIdentity && window.netlifyIdentity.currentUser();
    if (!u) throw new Error('A sessão terminou. Volta a entrar.');
    return u.jwt();
  }
  async function git(caminho, op = {}) {
    const r = await fetch(GITAPI + caminho, {
      method: op.method || 'GET',
      headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' },
      body: op.body ? JSON.stringify(op.body) : undefined, cache: 'no-store'
    });
    if (!r.ok) { const t = await r.text().catch(() => ''); const e = new Error(`GitHub ${r.status}: ${t.slice(0, 200)}`); e.status = r.status; throw e; }
    return r.status === 204 ? null : r.json();
  }
  const deBase64 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
  const paraBase64 = async blob => {
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  };

  async function lerTudo() {
    const res = await Promise.all(FICHEIROS.map(async f => {
      if (!LOCAL) {
        try {
          const j = await git(`/contents/content/${f}.json?ref=main`);
          return deBase64(j.content);
        } catch (e) { /* se falhar, usa a versão publicada no site */ }
      }
      const r = await fetch(`/content/${f}.json?t=${Date.now()}`, { cache: 'no-store' });
      return r.ok ? r.text() : '{}';
    }));
    FICHEIROS.forEach((f, i) => {
      let o; try { o = JSON.parse(res[i]); } catch (e) { o = {}; }
      E.orig[f] = texto(o);
      E.dados[f] = o;
    });
  }

  function arrumar() {
    // agenda por ordem de data
    const ev = E.dados.agenda.eventos || [];
    ev.sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));
  }

  function validar() {
    const faltas = [];
    (E.dados.agenda.eventos || []).forEach((e, i) => { if (!e.data || !e.titulo) faltas.push(['agenda', 'eventos', i, 'uma data sem dia ou sem nome']); });
    (E.dados.espetaculos.itens || []).forEach((e, i) => { if (!e.titulo) faltas.push(['espetaculos', 'itens', i, 'um espetáculo sem título']); });
    (E.dados.galeria.itens || []).forEach((e, i) => { if (!e.titulo) faltas.push(['galeria', 'itens', i, 'um momento da galeria sem nome']); });
    (E.dados.percurso.itens || []).forEach((e, i) => { if (!e.titulo) faltas.push(['percurso', 'itens', i, 'um momento do percurso sem título']); });
    (E.dados.parceiros.itens || []).forEach((e, i) => { if (!e.nome) faltas.push(['parceiros', 'itens', i, 'um parceiro sem nome']); });
    return faltas;
  }

  async function publicar() {
    arrumar();
    const faltas = validar();
    if (faltas.length) {
      const [f, lista, i, q] = faltas[0];
      toast(`Falta completar ${q}.`, true);
      E.secao = f === 'geral' ? 'tema' : f; E.aberto = { lista, i }; E.novoItem = false; mostrarSecao();
      return;
    }
    const mud = alterados();
    if (!mud.length) return;
    // imagens novas que ainda são usadas
    const todo = JSON.stringify(mud.map(f => E.dados[f]));
    const imgs = Object.keys(E.novos).filter(p => todo.includes(JSON.stringify(p).slice(1, -1)));
    const ok = await confirmar('Publicar no site?',
      `Vai atualizar: ${mud.map(f => NOMES[f]).join(', ')}${imgs.length ? ` e ${imgs.length} ficheiro(s) novo(s)` : ''}. O site muda em cerca de 1 a 2 minutos.`, 'Publicar');
    if (!ok) return;
    const btn = $('#pub-btn'); btn.disabled = true; btn.textContent = 'A publicar…';
    try {
      if (LOCAL) await publicarLocal(mud, imgs); else await publicarGit(mud, imgs);
      mud.forEach(f => { E.orig[f] = texto(E.dados[f]); });
      imgs.forEach(p => delete E.novos[p]);
      if (!alterados().length) { localStorage.removeItem(RASCUNHO); limparBlobs(); }
      toast(LOCAL ? 'Guardado na pasta do site.' : 'Publicado! O site atualiza dentro de 1 a 2 minutos.');
    } catch (e) {
      console.error(e);
      if (e.conflito) toast(e.message, true);
      else if (LOCAL) toast('Não foi possível guardar. No computador é preciso ter o "npx decap-server" a correr na pasta do site.', true);
      else toast('Não foi possível publicar: ' + e.message, true);
    } finally {
      btn.textContent = 'Publicar no site'; atualizarBarra(); mostrarSecao();
    }
  }

  async function publicarGit(mud, imgs) {
    const ref = await git('/git/refs/heads/main');
    const base = ref.object.sha;
    // alguém publicou entretanto? confirma que os ficheiros a gravar não mudaram
    for (const f of mud) {
      const j = await git(`/contents/content/${f}.json?ref=${base}`).catch(() => null);
      if (j && texto(JSON.parse(deBase64(j.content))) !== E.orig[f]) {
        const e = new Error(`«${NOMES[f]}» foi mudado por outra pessoa entretanto. Recarrega a página (as tuas alterações ficam guardadas) e confirma antes de publicar.`);
        e.conflito = true; throw e;
      }
    }
    const commit = await git('/git/commits/' + base);
    const arvore = [];
    for (const p of imgs) {
      const b = await git('/git/blobs', { method: 'POST', body: { content: await paraBase64(E.novos[p].blob), encoding: 'base64' } });
      arvore.push({ path: p.replace(/^\//, ''), mode: '100644', type: 'blob', sha: b.sha });
    }
    for (const f of mud) arvore.push({ path: `content/${f}.json`, mode: '100644', type: 'blob', content: texto(E.dados[f]) });
    const nova = await git('/git/trees', { method: 'POST', body: { base_tree: commit.tree.sha, tree: arvore } });
    const c = await git('/git/commits', { method: 'POST', body: { message: `Atualiza ${mud.map(f => NOMES[f]).join(', ')} (painel)`, tree: nova.sha, parents: [base] } });
    await git('/git/refs/heads/main', { method: 'PATCH', body: { sha: c.sha, force: false } });
  }

  async function publicarLocal(mud, imgs) {
    const assets = [];
    for (const p of imgs) assets.push({ path: p.replace(/^\//, ''), content: await paraBase64(E.novos[p].blob), encoding: 'base64' });
    const r = await fetch(LOCALAPI, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'persistEntry', params: {
        branch: 'main',
        dataFiles: mud.map(f => ({ slug: f, path: `content/${f}.json`, raw: texto(E.dados[f]) })),
        assets,
        options: { commitMessage: 'Atualiza (painel)', useWorkflow: false, status: 'draft' }
      } })
    });
    if (!r.ok) throw new Error('decap-server ' + r.status);
  }

  /* ======================= pré-visualização ======================= */
  const PAGS = {
    agenda: [{ t: 'Agenda', a: 'agenda' }],
    espetaculos: [{ t: 'Espetáculos', a: 'espetaculos' }],
    galeria: [{ t: 'Página inicial', a: 'galeria' }, { t: 'Página da galeria', u: '/galeria.html', a: '' }],
    percurso: [{ t: 'Percurso', a: 'percurso' }],
    parceiros: [{ t: 'Parceiros', a: 'parceiros' }],
    tema: [{ t: 'Topo', a: 'topo' }],
    contactos: [{ t: 'Contactos', a: 'contactos' }],
    textos: [{ t: 'Topo', a: 'topo' }, { t: 'Quem somos', a: 'sobre' }, { t: 'Espetáculos', a: 'espetaculos' }, { t: 'Agenda', a: 'agenda' }]
  };
  const pv = {
    el: null, frame: null, caixa: null, moldura: null, pos: null,
    escrever() {
      const troca = o => {
        if (typeof o === 'string') return E.novos[o] ? E.novos[o].url : o;
        if (Array.isArray(o)) return o.map(troca);
        if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = troca(o[k]); return r; }
        return o;
      };
      FICHEIROS.forEach(f => { try { localStorage.setItem('ecoa-preview:' + f, JSON.stringify(troca(E.dados[f]))); } catch (e) {} });
    },
    pagina() { const l = PAGS[E.secao] || PAGS.tema; return l[Math.min(E.pv.pag, l.length - 1)]; },
    atualizar(inicio) {
      if (!this.frame) return;
      this.escrever();
      let y = null;
      if (!inicio) { try { y = this.frame.contentWindow.scrollY; } catch (e) {} }
      this.pos = y;
      const p = this.pagina();
      this.frame.src = (p.u || '/index.html') + '?preview=1&t=' + Date.now() + (p.a ? '#' + p.a : '');
    },
    aoCarregar() {
      let d, w; try { d = this.frame.contentDocument; w = this.frame.contentWindow; } catch (e) { return; }
      if (!d || !w) return;
      d.documentElement.classList.remove('js-rv');
      const y = this.pos, alvo = this.pagina().a;
      const ir = () => {
        if (y != null) w.scrollTo({ top: y, behavior: 'instant' });
        else if (alvo) { const el = d.getElementById(alvo); if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' }); }
      };
      ir(); setTimeout(ir, 250); setTimeout(ir, 900);
    },
    medir() {
      if (!this.caixa || !this.frame) return;
      const W = this.caixa.clientWidth - 28, H = this.caixa.clientHeight - 28;
      const pc = E.pv.modo === 'pc';
      let fw, fh, k;
      if (pc) { fw = 1280; k = Math.min(1, W / fw); fh = Math.round(H / k); }
      else { fw = 390; fh = 844; k = Math.min(1, (W - 20) / fw, (H - 20) / fh); }
      this.frame.style.width = fw + 'px'; this.frame.style.height = fh + 'px'; this.frame.style.transform = `scale(${k})`;
      this.moldura.style.width = Math.round(fw * k) + 'px'; this.moldura.style.height = Math.round(fh * k) + 'px';
      this.caixa.classList.toggle('tm', !pc);
    },
    criar() {
      const modoBtn = (m, t) => h('button', { type: 'button', 'aria-pressed': String(E.pv.modo === m), onclick: () => {
        E.pv.modo = m; localStorage.setItem('ecoa-pv-modo', m);
        this.el.querySelectorAll('.seg button').forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0 ? 'pc' : 'tm') === m)));
        this.medir(); this.pos = null; this.aoCarregar();
      } }, t);
      this.frame = h('iframe', { title: 'Pré-visualização do site', onload: () => this.aoCarregar() });
      this.moldura = h('div', { class: 'pv-moldura' }, this.frame);
      this.caixa = h('div', { class: 'pv-caixa' }, this.moldura);
      this.sel = h('select', { 'aria-label': 'Parte do site', onchange: e => { E.pv.pag = +e.target.value; this.atualizar(true); } });
      this.el = h('aside', { class: 'pv', 'aria-label': 'Pré-visualização' },
        h('div', { class: 'pv-barra' },
          h('span', null, 'Como fica no site'),
          h('div', { class: 'seg' }, modoBtn('pc', 'Computador'), modoBtn('tm', 'Telemóvel')),
          this.sel,
          h('span', { class: 'esp' }),
          h('button', { type: 'button', class: 'btn peq pv-esconder', onclick: () => this.esconder() }, 'Esconder'),
          h('button', { type: 'button', class: 'btn peq esc pv-fechar', onclick: () => this.el.classList.remove('aberto') }, 'Fechar')),
        this.caixa,
        h('div', { class: 'pv-nota' }, 'Mostra as tuas alterações antes de publicar. Atualiza sozinho.'));
      new ResizeObserver(() => this.medir()).observe(this.caixa);
      return this.el;
    },
    preencherSel() {
      const l = PAGS[E.secao] || PAGS.tema;
      E.pv.pag = 0;
      this.sel.replaceChildren(...l.map((p, i) => h('option', { value: i }, p.t)));
      this.sel.hidden = l.length < 2;
    },
    esconder() { E.pv.visivel = false; localStorage.setItem('ecoa-pv-vis', '0'); this.el.hidden = true; $('#pv-mostrar').hidden = false; },
    mostrar() { E.pv.visivel = true; localStorage.setItem('ecoa-pv-vis', '1'); this.el.hidden = false; $('#pv-mostrar').hidden = true; this.medir(); this.atualizar(true); }
  };

  /* ======================= secções ======================= */
  const SECOES = [
    { id: 'agenda', t: 'Agenda', cor: '#3fa595', f: 'agenda', grupo: 'O que mostramos' },
    { id: 'espetaculos', t: 'Espetáculos', cor: '#d8463b', f: 'espetaculos' },
    { id: 'galeria', t: 'Galeria de fotos', cor: '#8b63c9', f: 'galeria' },
    { id: 'percurso', t: 'Percurso', cor: '#e0a514', f: 'percurso' },
    { id: 'parceiros', t: 'Parceiros', cor: '#3fa595', f: 'parceiros' },
    { id: 'tema', t: 'Tema do site', cor: '#d8463b', f: 'geral', grupo: 'Definições' },
    { id: 'contactos', t: 'Contactos', cor: '#cfc6dc', f: 'geral' },
    { id: 'textos', t: 'Textos da página', cor: '#cfc6dc', f: 'geral' }
  ];

  function cabecalho(titulo, desc, ...acoes) {
    return h('div', { class: 'topo' },
      h('div', null, h('h1', null, titulo), desc ? h('p', null, desc) : null),
      h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'btn abrir-pv', onclick: () => { pv.el.hidden = false; pv.el.classList.add('aberto'); pv.medir(); pv.pos = null; pv.aoCarregar(); } }, 'Ver no site'), ...acoes));
  }

  // botões comuns dos cartões
  function botoesItem(lista, i, op = {}) {
    const arr = op.arr;
    const mover = d => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; mudou(); mostrarSecao(); };
    return h('div', { class: 'btns' },
      op.ordem ? h('button', { type: 'button', class: 'btn ico', 'aria-label': 'Subir', title: 'Subir', disabled: i === 0 || null, onclick: () => mover(-1) }, '↑') : null,
      op.ordem ? h('button', { type: 'button', class: 'btn ico', 'aria-label': 'Descer', title: 'Descer', disabled: i === arr.length - 1 || null, onclick: () => mover(1) }, '↓') : null,
      h('button', { type: 'button', class: 'btn peq', onclick: () => { E.aberto = { lista, i }; E.novoItem = false; mostrarSecao(); } }, 'Editar'),
      h('button', { type: 'button', class: 'btn ico perigo', 'aria-label': 'Apagar', title: 'Apagar', onclick: async () => {
        if (await confirmar('Apagar?', `«${op.nome || 'este item'}» deixa de aparecer no site depois de publicares.`, 'Apagar', true)) {
          arr.splice(i, 1); E.aberto = null; mudou(); mostrarSecao();
        }
      } }, '✕'));
  }

  function formulario(titulo, corpo, arr, i) {
    const fechar = () => { E.aberto = null; E.novoItem = false; mostrarSecao(); };
    return h('div', { class: 'form', id: 'form-aberto' },
      h('div', { class: 'form-cab' }, h('h2', null, titulo), h('span', null, 'Os campos com * são obrigatórios')),
      corpo,
      h('div', { class: 'form-pe' },
        h('button', { type: 'button', class: 'btn perigo peq', onclick: async () => {
          if (await confirmar('Apagar?', 'Este item deixa de aparecer no site depois de publicares.', 'Apagar', true)) { arr.splice(i, 1); fechar(); mudou(); }
        } }, 'Apagar'),
        h('button', { type: 'button', class: 'btn esc', onclick: fechar }, 'Feito')));
  }
  const aberto = (lista, i) => E.aberto && E.aberto.lista === lista && E.aberto.i === i;

  /* ---------- Agenda ---------- */
  function vAgenda() {
    const A = E.dados.agenda; A.eventos = A.eventos || [];
    const arr = A.eventos;
    const hoje = new Date().toISOString().slice(0, 10);
    const cartao = (e, i) => {
      if (aberto('eventos', i)) return formulario(E.novoItem ? 'Nova data' : 'Editar data', h('div', { class: 'grelha tres' },
        campo(e, 'data', 'Dia', { tipo: 'date', obr: true }),
        campo(e, 'hora', 'Hora', { ex: 'ex.: 10h30' }),
        campo(e, 'titulo', 'Espetáculo ou evento', { obr: true, ex: 'ex.: Natal na Avó Mimi' }),
        campo(e, 'local', 'Local', { ex: 'ex.: Theatro Club, Póvoa de Lanhoso', larga: true }),
        campo(e, 'descricao', 'Frase curta', { tipo: 'area', linhas: 2, ex: 'ex.: Sessão aberta ao público, entrada livre.', larga: true }),
        campo(e, 'link', 'Link para bilhetes ou mais informações', { tipo: 'url', ex: 'https://…', larga: true, dica: 'Opcional. Aparece como «Mais informações».' }),
        h('div', { class: 'larga' }, escolhaCor(e))), arr, i);
      const d = e.data ? new Date(e.data + 'T12:00') : null;
      return h('div', { class: 'item' + (e.data && e.data < hoje ? ' passado' : '') },
        h('div', { class: 'data', style: `background:${corHex(e.cor)}` }, h('b', null, d ? d.getDate() : '?'), h('span', null, d ? MESES[d.getMonth()] : '')),
        h('div', { class: 'txt' }, h('b', null, e.titulo || 'Sem nome'), h('span', null, [e.hora, e.local].filter(Boolean).join(' · ') || ' ')),
        botoesItem('eventos', i, { arr, nome: e.titulo }));
    };
    const idx = arr.map((e, i) => i);
    const fut = idx.filter(i => !arr[i].data || arr[i].data >= hoje || aberto('eventos', i));
    const pas = idx.filter(i => !fut.includes(i)).reverse();
    return [
      cabecalho('Agenda', 'As próximas datas em que o público vos pode ver. Ficam ordenadas pelo dia, sozinhas.',
        h('button', { type: 'button', class: 'btn esc', onclick: () => {
          arr.push({ data: '', hora: '', titulo: '', local: '', descricao: '', link: '', cor: 'verde' });
          E.aberto = { lista: 'eventos', i: arr.length - 1 }; E.novoItem = true; mudou(); mostrarSecao(true);
        } }, '+ Adicionar data')),
      h('div', { class: 'rotulo' }, 'Próximas'),
      fut.length ? h('div', { class: 'lista' }, fut.map(i => cartao(arr[i], i))) : h('div', { class: 'vazio' }, 'Não há datas marcadas. Carrega em «+ Adicionar data».'),
      pas.length ? h('details', { class: 'passados' }, h('summary', null, `Já realizadas (${pas.length}) · no site aparecem as 3 mais recentes como «Realizado»`),
        h('div', { class: 'lista' }, pas.map(i => cartao(arr[i], i)))) : null
    ];
  }

  /* ---------- Espetáculos ---------- */
  const BOTOES = [
    { v: 'nenhum', t: 'Sem botão', d: 'O cartão não tem botão.' },
    { v: 'site', t: 'Pedido de reserva', d: 'Leva ao formulário deste site.' },
    { v: 'bilhetes', t: 'Comprar bilhetes', d: 'Leva a um link de bilhetes.' },
    { v: 'formulario', t: 'Formulário de inscrição', d: 'Leva a um link (ex.: Google Form).' },
    { v: 'instagram', t: 'Mensagem no Instagram', d: 'Abre o Instagram da ECOA.' }
  ];
  function vEspetaculos() {
    const D = E.dados.espetaculos; D.itens = D.itens || [];
    const arr = D.itens;
    const cartao = (x, i) => {
      if (aberto('itens', i)) {
        x.bilhetes = x.bilhetes || { tipo: 'nenhum', link: '', texto: '' };
        const b = x.bilhetes;
        const opc = h('div', { class: 'opcoes' });
        const linkCampo = h('div');
        const desenhaBotao = () => {
          opc.replaceChildren(...BOTOES.map(o => h('button', { type: 'button', 'aria-pressed': String((b.tipo || 'nenhum') === o.v), onclick: () => { b.tipo = o.v; mudou(); desenhaBotao(); } }, h('b', null, o.t), h('span', null, o.d))));
          linkCampo.replaceChildren(...(['bilhetes', 'formulario'].includes(b.tipo) ? [campo(b, 'link', 'Link do botão', { tipo: 'url', ex: 'https://…' })] : []),
            ...(b.tipo && b.tipo !== 'nenhum' ? [campo(b, 'texto', 'Texto do botão', { ex: 'Se ficar vazio, usa um texto automático' })] : []));
        };
        desenhaBotao();
        return formulario(E.novoItem ? 'Novo espetáculo' : 'Editar espetáculo', [
          h('div', { class: 'grelha' },
            campo(x, 'titulo', 'Título', { obr: true, larga: true }),
            campo(x, 'tipo', 'Tipo', { ex: 'ex.: Espetáculo, Mini-conto, Animação interativa' }),
            campo(x, 'temporada', 'Temporada', { ex: 'ex.: Natal', dica: 'Aparece como etiqueta no cartão.' }),
            h('div', { class: 'larga' }, interruptor(x, 'visivel', 'Mostrar no site')),
            campoImagem(x, 'foto', 'Foto', { larga: true, dica: 'De preferência horizontal.' }),
            h('div', { class: 'larga' }, escolhaCor(x, 'cor', 'Cor do cartão')),
            campo(x, 'sinopse', 'Sinopse', { tipo: 'area', linhas: 5, larga: true })),
          h('div', { class: 'grupo' }, h('h2', null, 'Para quem quer reservar'),
            h('div', { class: 'grelha' },
              campo(x, 'publico', 'Público', { ex: 'ex.: Maiores de 5 anos' }),
              campo(x, 'duracao', 'Duração', { ex: 'ex.: 40 minutos' }),
              campo(x, 'lotacao', 'Lotação máxima', { ex: 'ex.: 50 crianças' }),
              campoPdf(x, 'dossier', 'Dossier em PDF'),
              campo(x, 'espaco', 'Espaço e requisitos', { tipo: 'area', linhas: 2, larga: true, ex: 'ex.: sala de 4×4 m, uma tomada elétrica' }),
              campo(x, 'ficha_tecnica', 'Ficha artística', { tipo: 'area', linhas: 3, larga: true, ex: 'Interpretação, texto, figurinos…' }))),
          h('div', { class: 'grupo' }, h('h2', null, 'Botão no cartão'), opc, linkCampo)
        ], arr, i);
      }
      return h('div', { class: 'item' },
        x.foto ? h('img', { class: 'thumb', src: ver(x.foto), alt: '' }) : h('div', { class: 'thumb' }),
        h('div', { class: 'txt' }, h('b', null, x.titulo || 'Sem título', x.visivel === false ? h('span', { class: 'selo' }, 'Escondido') : null),
          h('span', null, [x.tipo, x.temporada].filter(Boolean).join(' · ') || ' ')),
        botoesItem('itens', i, { arr, nome: x.titulo, ordem: true }));
    };
    return [
      cabecalho('Espetáculos', 'Os espetáculos que escolas e entidades podem reservar. A ordem aqui é a ordem no site.',
        h('button', { type: 'button', class: 'btn esc', onclick: () => {
          arr.unshift({ titulo: '', tipo: 'Espetáculo', temporada: '', cor: 'verde', visivel: true, foto: '', sinopse: '', publico: '', duracao: '', lotacao: '', espaco: '', ficha_tecnica: '', dossier: '', bilhetes: { tipo: 'site', link: '', texto: '' } });
          E.aberto = { lista: 'itens', i: 0 }; E.novoItem = true; mudou(); mostrarSecao(true);
        } }, '+ Adicionar espetáculo')),
      arr.length ? h('div', { class: 'lista' }, arr.map(cartao)) : h('div', { class: 'vazio' }, 'Ainda não há espetáculos.')
    ];
  }

  /* ---------- Galeria ---------- */
  const F = f => typeof f === 'string' ? { foto: f, autor: '' } : (f || { foto: '', autor: '' });
  function vGaleria() {
    const G = E.dados.galeria; G.itens = G.itens || [];
    const arr = G.itens;
    const cartao = (x, i) => {
      x.fotos = (x.fotos || []).map(F);
      if (aberto('itens', i)) {
        const fotos = h('div', { class: 'fotos' });
        const desenha = () => {
          fotos.replaceChildren(...x.fotos.map((f, j) => {
            const mv = d => { const k = j + d; if (k < 0 || k >= x.fotos.length) return; [x.fotos[j], x.fotos[k]] = [x.fotos[k], x.fotos[j]]; mudou(); desenha(); };
            const aut = h('input', { placeholder: 'Quem tirou a foto?', 'aria-label': `Autor da foto ${j + 1}`, oninput: e => { f.autor = e.target.value; mudou(); } });
            aut.value = f.autor || '';
            return h('div', { class: 'foto' + (j < 4 ? ' capa' : '') },
              j < 4 ? h('span', { class: 'n' }, `Página inicial · ${j + 1}`) : null,
              h('img', { src: ver(f.foto), alt: '' }),
              h('div', { class: 'fb' },
                h('button', { type: 'button', class: 'btn', 'aria-label': 'Para a esquerda', disabled: j === 0 || null, onclick: () => mv(-1) }, '←'),
                h('button', { type: 'button', class: 'btn perigo', 'aria-label': 'Tirar foto', onclick: () => { x.fotos.splice(j, 1); mudou(); desenha(); } }, '✕'),
                h('button', { type: 'button', class: 'btn', 'aria-label': 'Para a direita', disabled: j === x.fotos.length - 1 || null, onclick: () => mv(1) }, '→')),
              aut);
          }), h('button', { type: 'button', class: 'addfoto', onclick: async () => {
            const fs = await escolherFicheiro('image/*', true);
            if (!fs.length) return;
            toast(`A preparar ${fs.length} foto(s)…`);
            for (const fl of fs) { const p = await guardarFicheiro(fl, 'galeria'); if (p) x.fotos.push({ foto: p, autor: '' }); }
            mudou(); desenha();
          } }, '+ Adicionar fotos', h('br'), h('span', { style: 'font-weight:400;font-size:13px' }, 'Podes escolher várias de uma vez')));
        };
        desenha();
        return formulario(E.novoItem ? 'Novo momento' : 'Editar momento', [
          h('div', { class: 'grelha' },
            campo(x, 'titulo', 'Nome do espetáculo ou momento', { obr: true, ex: 'ex.: Natal na Avó Mimi' }),
            campo(x, 'quando', 'Quando', { ex: 'ex.: Dezembro 2026' }),
            campo(x, 'texto', 'Texto curto', { tipo: 'area', linhas: 2, larga: true }),
            h('div', { class: 'larga' }, escolhaCor(x))),
          h('div', { class: 'grupo' }, h('h2', null, `Fotos (${x.fotos.length})`), h('p', null, 'As 4 primeiras aparecem na página inicial. Usa as setas para mudar a ordem.'), fotos)
        ], arr, i);
      }
      const vs = x.fotos.filter(f => f.foto);
      return h('div', { class: 'item' },
        h('div', { class: 'barra', style: `background:${corHex(x.cor)}` }),
        h('div', { class: 'txt' }, h('b', null, x.titulo || 'Sem nome', i < 3 ? h('span', { class: 'selo' }, 'Na página inicial') : null),
          h('span', null, [x.quando, `${vs.length} foto(s)`].filter(Boolean).join(' · ')),
          h('div', { class: 'mini' }, vs.slice(0, 6).map(f => h('img', { src: ver(f.foto), alt: '', loading: 'lazy' })), vs.length > 6 ? h('span', null, `+${vs.length - 6}`) : null)),
        botoesItem('itens', i, { arr, nome: x.titulo, ordem: true }));
    };
    return [
      cabecalho('Galeria de fotos', 'Fotos de espetáculos e momentos já realizados. Os 3 primeiros da lista aparecem na página inicial; todos aparecem na página «Galeria».',
        h('button', { type: 'button', class: 'btn esc', onclick: () => {
          arr.unshift({ titulo: '', quando: '', texto: '', cor: 'verde', fotos: [] });
          E.aberto = { lista: 'itens', i: 0 }; E.novoItem = true; mudou(); mostrarSecao(true);
        } }, '+ Adicionar momento')),
      arr.length ? h('div', { class: 'lista' }, arr.map(cartao)) : h('div', { class: 'vazio' }, 'Ainda não há fotos.'),
      h('div', { class: 'grupo' }, h('h2', null, 'Textos da secção'),
        h('div', { class: 'grelha' }, campo(G, 'titulo', 'Título'), campo(G, 'intro', 'Frase de introdução', { larga: true })))
    ];
  }

  /* ---------- Percurso ---------- */
  function vPercurso() {
    const P = E.dados.percurso; P.itens = P.itens || [];
    const arr = P.itens;
    const cartao = (x, i) => {
      if (aberto('itens', i)) return formulario(E.novoItem ? 'Novo momento' : 'Editar momento', h('div', { class: 'grelha' },
        campo(x, 'quando', 'Quando', { ex: 'ex.: Abril 2026' }),
        campo(x, 'titulo', 'Título', { obr: true }),
        campo(x, 'texto', 'Texto', { tipo: 'area', linhas: 3, larga: true }),
        campoImagem(x, 'foto', 'Foto', { larga: true })), arr, i);
      return h('div', { class: 'item' },
        x.foto ? h('img', { class: 'thumb', src: ver(x.foto), alt: '' }) : h('div', { class: 'thumb' }),
        h('div', { class: 'txt' }, h('b', null, x.titulo || 'Sem título'), h('span', null, x.quando || ' ')),
        botoesItem('itens', i, { arr, nome: x.titulo, ordem: true }));
    };
    return [
      cabecalho('Percurso', 'A história da associação, do momento mais antigo (em cima) para o mais recente. No site aparece do mais recente para o mais antigo.',
        h('button', { type: 'button', class: 'btn esc', onclick: () => {
          arr.push({ quando: '', titulo: '', texto: '', foto: '' });
          E.aberto = { lista: 'itens', i: arr.length - 1 }; E.novoItem = true; mudou(); mostrarSecao(true);
        } }, '+ Adicionar momento')),
      arr.length ? h('div', { class: 'lista' }, arr.map(cartao)) : h('div', { class: 'vazio' }, 'Ainda não há momentos.')
    ];
  }

  /* ---------- Parceiros ---------- */
  function vParceiros() {
    const P = E.dados.parceiros; P.itens = P.itens || [];
    const arr = P.itens;
    const ab = E.aberto && E.aberto.lista === 'itens' ? E.aberto.i : -1;
    return [
      cabecalho('Parceiros', 'Entidades com quem já trabalharam. Aparecem com o logótipo na secção «Com quem já trabalhámos».',
        h('button', { type: 'button', class: 'btn esc', onclick: () => {
          arr.push({ nome: '', logo: '', link: '' });
          E.aberto = { lista: 'itens', i: arr.length - 1 }; E.novoItem = true; mudou(); mostrarSecao(true);
        } }, '+ Adicionar parceiro')),
      ab >= 0 && arr[ab] ? formulario(E.novoItem ? 'Novo parceiro' : 'Editar parceiro', h('div', { class: 'grelha' },
        campo(arr[ab], 'nome', 'Nome da entidade', { obr: true, larga: true }),
        campoImagem(arr[ab], 'logo', 'Logótipo', { logo: true, max: 600, larga: true, dica: 'De preferência com fundo transparente ou branco.' }),
        campo(arr[ab], 'link', 'Site ou página', { tipo: 'url', ex: 'https://…', larga: true })), arr, ab) : null,
      arr.length ? h('div', { class: 'pgrid' }, arr.map((x, i) => h('div', { class: 'pcard' },
        x.logo ? h('img', { src: ver(x.logo), alt: '' }) : h('div', { class: 'semlogo' }, 'Sem logótipo'),
        h('b', null, x.nome || 'Sem nome'),
        h('div', { class: 'btns' },
          h('button', { type: 'button', class: 'btn ico', 'aria-label': 'Para trás', disabled: i === 0 || null, onclick: () => { [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]]; E.aberto = null; mudou(); mostrarSecao(); } }, '←'),
          h('button', { type: 'button', class: 'btn peq', onclick: () => { E.aberto = { lista: 'itens', i }; E.novoItem = false; mostrarSecao(true); } }, 'Editar'),
          h('button', { type: 'button', class: 'btn ico', 'aria-label': 'Para a frente', disabled: i === arr.length - 1 || null, onclick: () => { [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]]; E.aberto = null; mudou(); mostrarSecao(); } }, '→'))))) : h('div', { class: 'vazio' }, 'Ainda não há parceiros.'),
      h('div', { class: 'grupo' }, h('h2', null, 'Título da secção'), campo(P, 'titulo', 'Título'))
    ];
  }

  /* ---------- Tema do site ---------- */
  const TEMAS = [
    { v: 'nenhum', t: 'Sem tema', d: 'O site normal, sem decorações.', c: ['#d9d2e3', '#ebe5f0', '#f6f3ef'], bg: '#faf8fb' },
    { v: 'auto', t: 'Automático', d: 'Muda sozinho: Natal (1 dez – 6 jan), Carnaval e Páscoa (10 dias antes) e 25 de Abril (18 – 30 abr).', c: ['#3fa595', '#e0a514', '#d8463b'], bg: '#f2f7f5' },
    { v: 'natal', t: 'Natal', d: 'Vermelho e verde, ambiente de festa.', c: ['#d8463b', '#2f7d55', '#f3d27a'], bg: '#fbefed' },
    { v: 'carnaval', t: 'Carnaval', d: 'Cores vivas de festa.', c: ['#8b63c9', '#e0a514', '#3fa595'], bg: '#f4effa' },
    { v: 'pascoa', t: 'Páscoa', d: 'Tons suaves de primavera.', c: ['#9fd3c7', '#f5c6d6', '#f3e08a'], bg: '#f3faf8' },
    { v: 'abril', t: '25 de Abril', d: 'Cravos vermelhos.', c: ['#d8463b', '#2f7d55', '#251d33'], bg: '#fbefed' }
  ];
  function vTema() {
    const G = E.dados.geral;
    const grelha = h('div', { class: 'temas' });
    const desenha = () => grelha.replaceChildren(...TEMAS.map(t => {
      const on = (G.tema || 'nenhum') === t.v;
      return h('button', { type: 'button', class: 'tema', 'aria-pressed': String(on), onclick: () => { G.tema = t.v; mudou(); desenha(); } },
        h('div', { class: 'amostra', style: `background:${t.bg}` }, t.c.map((c, k) => h('i', { style: `background:${c};width:${26 - k * 7}px;height:${26 - k * 7}px` }))),
        h('div', { class: 'nm' }, t.t, on ? h('em', null, 'Ativo') : null),
        h('span', { class: 'ds' }, t.d));
    }));
    desenha();
    return [
      cabecalho('Tema do site', 'Escolhe como o site fica decorado. Basta carregar num cartão.'),
      grelha,
      h('div', { class: 'grupo' },
        campo(G, 'tema_faixa', 'Mensagem na faixa do topo', { ex: 'ex.: Boas Festas da ECOA!', dica: 'Aparece numa faixa colorida no topo do site enquanto houver um tema ativo. Podes deixar em branco.' }))
    ];
  }

  /* ---------- Contactos ---------- */
  function vContactos() {
    const G = E.dados.geral; G.contactos = G.contactos || {};
    const C = G.contactos;
    return [
      cabecalho('Contactos', 'Aparecem no fim do site e junto ao formulário de reservas. Os que ficarem em branco não aparecem.'),
      h('div', { class: 'grupo' }, h('h2', null, 'Como falar connosco'),
        h('div', { class: 'grelha' },
          campo(C, 'email', 'Email', { tipo: 'email', ex: 'ex.: geral@ecoa.pt' }),
          campo(C, 'telefone', 'Telefone', { tipo: 'tel', ex: 'ex.: 912 345 678' }))),
      h('div', { class: 'grupo' }, h('h2', null, 'Redes sociais'),
        h('div', { class: 'grelha' },
          campo(C, 'instagram', 'Instagram', { pre: '@', ex: 'nome de utilizador', limpar: v => v.replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '').trim() }),
          campo(C, 'facebook_url', 'Página de Facebook', { tipo: 'url', ex: 'cola aqui o link da página' }),
          campo(C, 'facebook_nome', 'Nome da página de Facebook', { larga: true, ex: 'ex.: ECOA - Encontros Criativos com Arte' }))),
      h('div', { class: 'grupo' }, h('h2', null, 'Onde estamos'),
        campo(C, 'localidade', 'Localidade', { ex: 'ex.: Póvoa de Lanhoso, Braga' }))
    ];
  }

  /* ---------- Textos da página ---------- */
  function vTextos() {
    const G = E.dados.geral; G.valores = G.valores || [];
    const valores = h('div', { style: 'display:flex;flex-direction:column;gap:12px' });
    const desenhaValores = () => valores.replaceChildren(...G.valores.map((v, i) => h('div', { class: 'valor' },
      campo(v, 'titulo', 'Valor'), campo(v, 'texto', 'Frase'), escolhaCor(v),
      h('button', { type: 'button', class: 'btn ico perigo', 'aria-label': 'Tirar valor', onclick: () => { G.valores.splice(i, 1); mudou(); desenhaValores(); } }, '✕'))),
      G.valores.length < 6 ? h('button', { type: 'button', class: 'btn peq', style: 'align-self:flex-start', onclick: () => { G.valores.push({ titulo: '', texto: '', cor: CORES[G.valores.length % 4].v }); mudou(); desenhaValores(); } }, '+ Adicionar valor') : null);
    desenhaValores();
    return [
      cabecalho('Textos da página', 'Os textos fixos do site, pela ordem em que aparecem.'),
      h('div', { class: 'grupo' }, h('h2', null, 'Topo do site'),
        campo(G, 'etiqueta', 'Frase pequena por cima do título'),
        campo(G, 'titulo', 'Título principal'),
        campo(G, 'introducao', 'Introdução', { tipo: 'area', linhas: 3 })),
      h('div', { class: 'grupo' }, h('h2', null, 'Os nossos valores'), h('p', null, 'As bolas coloridas por baixo do topo.'), valores),
      h('div', { class: 'grupo' }, h('h2', null, 'Quem somos'),
        campo(G, 'sobre_titulo', 'Título'),
        campo(G, 'sobre_texto', 'Texto', { tipo: 'area', linhas: 7, dica: 'Deixa uma linha em branco entre parágrafos.' }),
        campoImagem(G, 'sobre_foto', 'Foto do grupo')),
      h('div', { class: 'grupo' }, h('h2', null, 'Títulos das secções'),
        h('div', { class: 'grelha' },
          campo(G, 'espetaculos_titulo', 'Espetáculos · título'),
          campo(G, 'percurso_titulo', 'Percurso · título'),
          campo(G, 'espetaculos_intro', 'Espetáculos · introdução', { tipo: 'area', linhas: 3, larga: true }),
          campo(G, 'agenda_intro', 'Agenda · introdução', { tipo: 'area', linhas: 2, larga: true }))),
      h('div', { class: 'grupo' }, h('h2', null, 'Nome e créditos'),
        h('div', { class: 'grelha' },
          campo(G, 'nome', 'Nome curto'),
          campo(G, 'nome_completo', 'Nome completo'),
          campo(G, 'creditos_foto', 'Créditos de fotografia no rodapé', { larga: true, dica: 'Opcional. Ex.: Fotografia: Nome Apelido' })))
    ];
  }

  const VISTAS = { agenda: vAgenda, espetaculos: vEspetaculos, galeria: vGaleria, percurso: vPercurso, parceiros: vParceiros, tema: vTema, contactos: vContactos, textos: vTextos };

  /* ======================= montagem ======================= */
  let editorIn = null, editorEl = null, avisoEl = null;
  function mostrarSecao(irAoForm) {
    const y = editorEl.scrollTop;
    editorIn.replaceChildren(...[avisoEl, VISTAS[E.secao]()].flat(9).filter(Boolean));
    document.querySelectorAll('.menu [data-s]').forEach(a => { if (a.dataset.s === E.secao) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const f = document.getElementById('form-aberto');
    if (irAoForm && f) { f.scrollIntoView({ block: 'start', behavior: 'smooth' }); const i = f.querySelector('input,textarea'); if (i) setTimeout(() => i.focus({ preventScroll: true }), 300); }
    else editorEl.scrollTop = y;
  }
  function irPara(s) {
    if (E.secao === s) return;
    E.secao = s; E.aberto = null; E.novoItem = false;
    history.replaceState(null, '', '#' + s);
    editorEl.scrollTop = 0;
    mostrarSecao();
    pv.preencherSel(); if (E.pv.visivel || pv.el.classList.contains('aberto')) pv.atualizar(true);
  }

  function montar() {
    const nav = h('nav', { class: 'menu', 'aria-label': 'Menu do painel' },
      h('div', { class: 'marca', 'aria-label': 'ECOA' }, h('b', null, 'E'), h('b', null, 'C'), h('b', null, 'O'), h('b', null, 'A')),
      h('div', { class: 'sub' }, LOCAL ? 'Painel · no computador' : 'Painel do site'),
      SECOES.map(s => [
        s.grupo ? h('h2', null, s.grupo) : null,
        h('a', { href: '#' + s.id, 'data-s': s.id, 'data-f': s.f, onclick: e => { e.preventDefault(); irPara(s.id); } },
          h('span', { class: 'dot', style: `background:${s.cor}` }), s.t, h('span', { class: 'mudou', title: 'Por publicar', hidden: true }))
      ]),
      h('div', { class: 'fim' },
        h('a', { href: '/admin/pedidos.html' }, 'Pedidos recebidos'),
        h('a', { href: '/', target: '_blank', rel: 'noopener' }, 'Abrir o site ↗'),
        !LOCAL ? h('button', { type: 'button', class: 'mi', onclick: async () => {
          if (alterados().length && !(await confirmar('Sair?', 'As alterações por publicar ficam guardadas neste navegador.', 'Sair'))) return;
          window.netlifyIdentity.logout();
        } }, 'Sair') : null));

    editorIn = h('div', { class: 'editor-in' });
    editorEl = h('section', { class: 'editor' }, editorIn);
    const pvEl = pv.criar();
    const corpo = h('div', { class: 'corpo' }, editorEl, pvEl);
    const barra = h('div', { class: 'pub' },
      h('span', { id: 'pub-estado', class: 'estado' }),
      h('button', { type: 'button', id: 'pub-desfazer', class: 'btn', onclick: async () => {
        if (!(await confirmar('Desfazer tudo?', 'Volta tudo a ficar como está no site agora. As alterações por publicar perdem-se.', 'Desfazer tudo', true))) return;
        FICHEIROS.forEach(f => { E.dados[f] = JSON.parse(E.orig[f]); });
        E.novos = {}; E.aberto = null; localStorage.removeItem(RASCUNHO); limparBlobs();
        mudou(); mostrarSecao();
      } }, 'Desfazer'),
      h('button', { type: 'button', id: 'pub-btn', class: 'btn verde', onclick: publicar }, 'Publicar no site'));
    const mostrarPv = h('button', { type: 'button', id: 'pv-mostrar', class: 'btn esc pv-mostrar', hidden: E.pv.visivel || null, onclick: () => pv.mostrar() }, 'Mostrar pré-visualização');
    const app = h('div', { class: 'app' }, nav, h('div', { class: 'main' }, corpo, barra), mostrarPv);
    document.getElementById('painel').replaceChildren(app);
    if (!E.pv.visivel) pvEl.hidden = true;

    window.addEventListener('beforeunload', e => { if (alterados().length) { e.preventDefault(); e.returnValue = ''; } });
    window.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (alterados().length) publicar(); } });
  }

  async function iniciar() {
    const raiz = document.getElementById('painel');
    raiz.hidden = false;
    raiz.replaceChildren(h('div', { class: 'carregar' }, 'A carregar o painel…'));
    try { await lerTudo(); } catch (e) { raiz.replaceChildren(h('div', { class: 'carregar' }, 'Não foi possível carregar os conteúdos. Recarrega a página.')); return; }

    // recupera alterações por publicar de uma visita anterior
    let rec = null;
    try { rec = JSON.parse(localStorage.getItem(RASCUNHO) || 'null'); } catch (e) {}
    if (rec && rec.dados) {
      const blobs = await lerBlobs();
      for (const k in blobs) E.novos[k] = { blob: blobs[k], url: URL.createObjectURL(blobs[k]) };
      let usados = 0, conflito = false;
      FICHEIROS.forEach(f => {
        if (!rec.dados[f]) return;
        const r = texto(rec.dados[f]);
        if (r === E.orig[f]) return;
        if (rec.orig && rec.orig[f] && rec.orig[f] !== E.orig[f]) conflito = true;
        E.dados[f] = rec.dados[f]; usados++;
      });
      if (usados) avisoEl = h('div', { class: 'aviso' + (conflito ? '' : ' info') },
        h('span', null, conflito
          ? 'Recuperámos alterações tuas que ainda não publicaste, mas o site foi mudado entretanto. Confirma tudo antes de publicar.'
          : 'Recuperámos alterações tuas que ainda não estavam publicadas.'),
        h('button', { type: 'button', class: 'btn peq', onclick: () => { avisoEl.remove(); avisoEl = null; } }, 'OK'));
    }

    const s = location.hash.slice(1);
    if (VISTAS[s]) E.secao = s;
    montar();
    mostrarSecao();
    atualizarBarra();
    pv.preencherSel();
    pv.atualizar(true);
  }

  window.ecoaPainel = { iniciar };
})();
