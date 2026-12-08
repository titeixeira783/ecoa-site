/* ECOA · Painel de edição
   Edita os ficheiros content/*.json do site. As alterações ficam guardadas neste
   navegador até carregar em «Publicar no site», que grava tudo de uma vez
   (um só registo no GitHub = uma só atualização do site no Netlify).
   No computador (localhost) grava na pasta através do "npx decap-server". */
(function () {
  'use strict';

  const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(location.hostname);
  const FICHEIROS = ['agenda', 'espetaculos', 'galeria', 'percurso', 'parceiros', 'geral'];
  const CORES = [
    { v: 'verde', n: 'Verde', c: '#3fa595' }, { v: 'amarelo', n: 'Amarelo', c: '#e0a514' },
    { v: 'lilas', n: 'Lilás', c: '#8b63c9' }, { v: 'vermelho', n: 'Vermelho', c: '#d8463b' }
  ];
  const corHex = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : v === 'auto' ? '#9d93ad' : (CORES.find(c => c.v === v) || CORES[0]).c;
  const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
  const GITAPI = '/.netlify/git/github';
  // no telemóvel na mesma rede (ex.: 192.168.1.20:8000) usa o servidor do computador
  const LOCALAPI = 'http://' + (location.hostname === '[::1]' ? 'localhost' : location.hostname) + ':8081/api/v1';
  const RASCUNHO = 'ecoa-painel-rascunho';

  /* ======================= estado ======================= */
  const E = {
    orig: {},          // conteúdo publicado (texto JSON) por ficheiro
    dados: {},         // conteúdo em edição (objeto) por ficheiro
    novos: {},         // imagens/PDFs novos por publicar: caminho -> { blob, url }
    secao: 'agenda',
    aberto: null,      // { lista, i } item aberto no formulário
    novoItem: false,
    pv: { modo: localStorage.getItem('ecoa-pv-modo') || (matchMedia('(max-width: 760px)').matches ? 'tm' : 'pc'), pag: 0, visivel: localStorage.getItem('ecoa-pv-vis') !== '0' },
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
      const atual = obj[chave] || 'verde', propria = /^#[0-9a-f]{6}$/i.test(atual);
      const picker = h('input', { type: 'color', 'aria-label': 'Escolher outra cor',
        onchange: e => { obj[chave] = e.target.value.toLowerCase(); mudou(); desenha(); } });
      picker.value = propria ? atual : '#e86a92';
      wrap.replaceChildren(...CORES.map(c => h('button', {
        type: 'button', title: c.n, 'aria-label': c.n, 'aria-pressed': String(atual === c.v),
        style: `background:${c.c}`, onclick: () => { obj[chave] = c.v; mudou(); desenha(); }
      })),
      h('button', { type: 'button', class: 'cor-auto', title: 'Aleatória: o site escolhe uma das 4 cores sem repetir a das datas vizinhas', 'aria-label': 'Aleatória', 'aria-pressed': String(atual === 'auto'),
        onclick: () => { obj[chave] = 'auto'; mudou(); desenha(); } }, '?'),
      h('label', { class: 'cor-propria', title: 'Escolher outra cor', 'aria-pressed': String(propria), style: propria ? `background:${atual}` : '' }, picker),
      h('span', { class: 'cor-nome' }, atual === 'auto' ? 'Aleatória' : propria ? 'Cor própria' : (CORES.find(c => c.v === atual) || CORES[0]).n));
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

  /* ======================= recorte de imagens ======================= */
  // Abre uma janela para enquadrar a foto: arrastar para mover, roda/deslizador para aproximar.
  // fonte: File/Blob ou endereço; formatos: [{ n: 'Horizontal', r: 16 / 9 }, …]
  // Devolve um Blob JPEG recortado, a fonte original («Usar a foto inteira») ou null (Cancelar).
  async function recortar(fonte, formatos, titulo) {
    const url = typeof fonte === 'string' ? fonte : URL.createObjectURL(fonte);
    const img = new Image();
    const ok = await new Promise(r => { img.onload = () => r(true); img.onerror = () => r(false); img.src = url; });
    if (!ok) { toast('Não foi possível abrir a imagem.', true); return fonte; }
    const iw = img.naturalWidth, ih = img.naturalHeight;
    let fmt = formatos[0], zoom = 1, x = 0, y = 0, Fw = 0, Fh = 0, base = 1;
    const quadro = h('div', { class: 'rc-quadro' }, img);
    img.className = 'rc-img'; img.draggable = false; img.alt = '';
    const zoomEl = h('input', { type: 'range', min: 1, max: 4, step: .01, value: 1, 'aria-label': 'Aproximar', oninput: e => { aproximar(+e.target.value); } });
    const limitar = () => {
      const s = base * zoom, w = iw * s, hh = ih * s;
      x = Math.min(0, Math.max(Fw - w, x)); y = Math.min(0, Math.max(Fh - hh, y));
      img.style.width = w + 'px'; img.style.height = hh + 'px'; img.style.transform = `translate(${x}px,${y}px)`;
    };
    const medir = (centrar) => {
      const maxW = Math.min(640, window.innerWidth - 64), maxH = Math.min(window.innerHeight * .55, 460);
      Fw = maxW; Fh = Fw / fmt.r; if (Fh > maxH) { Fh = maxH; Fw = Fh * fmt.r; }
      quadro.style.width = Fw + 'px'; quadro.style.height = Fh + 'px';
      const antes = base * zoom, cx = (Fw / 2 - x) / (antes || 1), cy = (Fh / 2 - y) / (antes || 1);
      base = Math.max(Fw / iw, Fh / ih);
      if (centrar) { x = (Fw - iw * base * zoom) / 2; y = (Fh - ih * base * zoom) / 2; }
      else { const s = base * zoom; x = Fw / 2 - cx * s; y = Fh / 2 - cy * s; }
      limitar();
    };
    const aproximar = (z, px = Fw / 2, py = Fh / 2) => {
      const s0 = base * zoom; zoom = Math.max(1, Math.min(4, z)); const s1 = base * zoom;
      x = px - (px - x) * s1 / s0; y = py - (py - y) * s1 / s0; zoomEl.value = zoom; limitar();
    };
    quadro.addEventListener('pointerdown', e => {
      e.preventDefault(); quadro.setPointerCapture(e.pointerId); quadro.classList.add('agarrar');
      const x0 = e.clientX - x, y0 = e.clientY - y;
      const mv = ev => { x = ev.clientX - x0; y = ev.clientY - y0; limitar(); };
      quadro.addEventListener('pointermove', mv);
      quadro.addEventListener('pointerup', () => { quadro.removeEventListener('pointermove', mv); quadro.classList.remove('agarrar'); }, { once: true });
    });
    quadro.addEventListener('wheel', e => { e.preventDefault(); const r = quadro.getBoundingClientRect(); aproximar(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    const chips = formatos.length > 1 ? h('div', { class: 'rc-formatos', role: 'group', 'aria-label': 'Formato' }, formatos.map(f =>
      h('button', { type: 'button', class: 'fchip', 'aria-pressed': String(f === fmt), onclick: e => {
        fmt = f; chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); zoom = 1; zoomEl.value = 1; medir(true);
      } }, f.n))) : null;
    return await new Promise(res => {
      const fim = v => { d.close(); if (typeof fonte !== 'string') URL.revokeObjectURL(url); res(v); };
      const aplicar = () => {
        const s = base * zoom, sx = -x / s, sy = -y / s, sw = Fw / s, sh = Fh / s;
        const outW = Math.round(Math.min(1600, sw)), outH = Math.round(outW / fmt.r);
        const c = document.createElement('canvas'); c.width = outW; c.height = outH;
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, outW, outH);
        g.imageSmoothingQuality = 'high'; g.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
        c.toBlob(b => fim(b || fonte), 'image/jpeg', .88);
      };
      const d = h('dialog', { class: 'rc' },
        h('h2', null, titulo || 'Ajustar a foto'),
        h('p', null, 'Arrasta a foto para escolher o que fica à vista. Usa o deslizador (ou a roda do rato) para aproximar.'),
        chips,
        h('div', { class: 'rc-palco' }, quadro),
        h('label', { class: 'rc-zoom' }, h('span', null, '−'), zoomEl, h('span', null, '+')),
        h('div', { class: 'acoes' },
          h('button', { type: 'button', class: 'btn', onclick: () => fim(null) }, 'Cancelar'),
          h('button', { type: 'button', class: 'btn', onclick: () => fim(fonte) }, 'Usar a foto inteira'),
          h('button', { type: 'button', class: 'btn esc', onclick: aplicar }, 'Recortar')));
      d.addEventListener('cancel', e => { e.preventDefault(); fim(null); });
      d.addEventListener('close', () => setTimeout(() => d.remove(), 50));
      document.body.append(d); d.showModal(); medir(true);
    });
  }
  const FORMATOS = {
    horizontal: [{ n: 'Horizontal 16:9', r: 16 / 9 }],
    foto: [{ n: '4:3', r: 4 / 3 }],
    galeria: [{ n: 'Quadrada', r: 1 }, { n: 'Horizontal 4:3', r: 4 / 3 }, { n: 'Vertical 3:4', r: 3 / 4 }, { n: 'Larga 16:9', r: 16 / 9 }]
  };
  // recorta (se for uma foto) e guarda; devolve o caminho ou null
  async function fotoRecortada(f, pasta, formatos, titulo) {
    if (!/^image\/(jpeg|png|webp|heic|avif)/.test(f.type)) return guardarFicheiro(f, pasta);
    const r = await recortar(f, formatos, titulo);
    if (!r) return null;
    if (r === f) return guardarFicheiro(f, pasta);
    return guardarFicheiro(new File([r], f.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg', { type: 'image/jpeg' }), pasta);
  }
  // volta a recortar uma foto que já está no painel
  async function reRecortar(caminho, pasta, formatos) {
    const r = await recortar(ver(caminho), formatos, 'Ajustar o recorte');
    if (!r || typeof r === 'string') return null;
    const nome = (caminho.split('/').pop() || 'foto').replace(/-[a-z0-9]{5}\.[a-z0-9]+$/i, '').replace(/\.[a-z0-9]+$/i, '');
    return guardarFicheiro(new File([r], nome + '.jpg', { type: 'image/jpeg' }), pasta);
  }

  function campoImagem(obj, chave, rot, op = {}) {
    const wrap = h('div', { class: 'campo' + (op.larga ? ' larga' : '') });
    const desenha = () => {
      const v = obj[chave];
      wrap.replaceChildren(...[
        h('span', { class: 'lab' }, rot),
        h('div', { class: 'imgcampo' },
          v ? h('img', { class: 'prev' + (op.logo ? ' logo' : ''), src: ver(v), alt: '' }) : h('div', { class: 'prev' }, 'Sem imagem'),
          h('div', { class: 'bts' },
            h('button', { type: 'button', class: 'btn peq', onclick: async () => {
              const [f] = await escolherFicheiro('image/*');
              if (!f) return;
              const p = op.formato ? await fotoRecortada(f, op.pasta, FORMATOS[op.formato], rot) : await guardarFicheiro(f, op.pasta, { logo: op.logo, max: op.max });
              if (p) { obj[chave] = p; mudou(); desenha(); }
            } }, v ? 'Trocar imagem' : 'Escolher imagem'),
            v && op.formato ? h('button', { type: 'button', class: 'btn peq', onclick: async () => {
              const p = await reRecortar(v, op.pasta, FORMATOS[op.formato]);
              if (p) { obj[chave] = p; mudou(); desenha(); }
            } }, '✂ Ajustar recorte') : null,
            v ? h('button', { type: 'button', class: 'btn peq perigo', onclick: () => { obj[chave] = ''; mudou(); desenha(); } }, 'Tirar imagem') : null)),
        op.dica ? h('span', { class: 'dica' }, op.dica) : null].filter(Boolean));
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
  // guarda tudo o que está por publicar (e o formulário aberto) neste navegador
  function guardarRascunho() {
    try {
      if (!alterados().length) { localStorage.removeItem(RASCUNHO); return; }
      localStorage.setItem(RASCUNHO, JSON.stringify({ orig: E.orig, dados: E.dados,
        ui: { secao: E.secao, aberto: E.aberto, novoItem: E.novoItem, copia: copiaForm } }));
    } catch (e) {}
  }
  function mudou() {
    if (!E.tocados.has(E.secao)) { E.tocados.add(E.secao); localStorage.setItem('ecoa-painel-tocados', JSON.stringify([...E.tocados])); }
    clearTimeout(tGuardar);
    tGuardar = setTimeout(guardarRascunho, 300);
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
    // percurso do mais recente para o mais antigo
    const pc = E.dados.percurso.itens || [];
    pc.sort((a, b) => chaveP(b).localeCompare(chaveP(a)));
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
    espetaculos: [{ t: 'Página inicial', a: 'espetaculos' }, { t: 'Página dos espetáculos', u: '/espetaculos.html', a: '' }],
    galeria: [{ t: 'Página inicial', a: 'galeria' }, { t: 'Página da galeria', u: '/galeria.html', a: '' }],
    percurso: [{ t: 'Página inicial', a: 'percurso' }, { t: 'Página do percurso', u: '/percurso.html', a: '' }],
    parceiros: [{ t: 'Parceiros', a: 'parceiros' }],
    tema: [{ t: 'Topo', a: '' }],
    contactos: [{ t: 'Contactos', a: 'contactos' }],
    textos: [{ t: 'Topo', a: '' }, { t: 'Quem somos', a: 'sobre' }, { t: 'Espetáculos', a: 'espetaculos' }, { t: 'Agenda', a: 'agenda' }]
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
        else if (alvo) { const el = d.getElementById(alvo); if (el) { const nav = d.querySelector('.nav'); w.scrollTo({ top: el.getBoundingClientRect().top + w.scrollY - (nav ? nav.offsetHeight : 0), behavior: 'instant' }); } }
        else w.scrollTo({ top: 0, behavior: 'instant' });
      };
      // a moldura nunca deve rolar (senão corta o topo do site)
      const fixa = () => { [this.el, this.caixa, this.moldura].forEach(e => { if (e) e.scrollTop = 0; }); };
      const tudo = () => { ir(); fixa(); };
      tudo(); setTimeout(tudo, 250); setTimeout(tudo, 900);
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
      [this.el, this.caixa, this.moldura].forEach(e => { if (e) e.scrollTop = 0; });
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
      const pega = h('div', { class: 'pv-pega', role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Arrastar para mudar o tamanho da pré-visualização', title: 'Arrasta para aumentar ou diminuir · duplo clique volta ao normal', tabindex: 0 });
      const larg = v => { const max = Math.max(360, window.innerWidth - 560); v = Math.max(340, Math.min(max, v)); this.el.style.width = v + 'px'; return v; };
      pega.addEventListener('pointerdown', e => {
        e.preventDefault(); pega.setPointerCapture(e.pointerId); document.body.classList.add('a-arrastar');
        const x0 = e.clientX, w0 = this.el.getBoundingClientRect().width;
        const mv = ev => larg(w0 + (x0 - ev.clientX));
        const up = () => { pega.removeEventListener('pointermove', mv); document.body.classList.remove('a-arrastar'); localStorage.setItem('ecoa-pv-larg', Math.round(this.el.getBoundingClientRect().width)); };
        pega.addEventListener('pointermove', mv); pega.addEventListener('pointerup', up, { once: true });
      });
      pega.addEventListener('dblclick', () => { this.el.style.width = ''; localStorage.removeItem('ecoa-pv-larg'); });
      pega.addEventListener('keydown', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); localStorage.setItem('ecoa-pv-larg', larg(this.el.getBoundingClientRect().width + (e.key === 'ArrowLeft' ? 40 : -40))); } });
      this.el = h('aside', { class: 'pv', 'aria-label': 'Pré-visualização' }, pega,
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
      const guardada = +localStorage.getItem('ecoa-pv-larg');
      if (guardada) this.el.style.width = Math.min(guardada, Math.max(360, window.innerWidth - 560)) + 'px';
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
    { id: 'pedidos', t: 'Pedidos recebidos', cor: '#d8463b', grupo: 'Reservas' },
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

  // olho: mostrar/esconder no site sem abrir o item
  const SVG_OLHO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const SVG_OLHO_NAO = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.6 3.5M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
  function botaoOlho({ obj, chave, sim, nao }) {
    const ligado = obj[chave] !== false;
    const b = h('button', { type: 'button', class: 'btn ico olho' + (ligado ? '' : ' fechado'), 'aria-pressed': String(ligado),
      'aria-label': ligado ? `${sim} · carrega para esconder do site` : `${nao} · carrega para mostrar no site`,
      title: ligado ? `${sim}. Carrega para esconder do site` : `${nao}. Carrega para mostrar no site`,
      onclick: () => { obj[chave] = !ligado; mudou(); mostrarSecao(); toast(ligado ? 'Escondido do site (publica para aplicar)' : 'Vai aparecer no site (publica para aplicar)'); } });
    b.innerHTML = ligado ? SVG_OLHO : SVG_OLHO_NAO;
    return b;
  }

  // título e texto que aparecem no site, no topo de cada secção (recolhido para não ocupar espaço)
  function textoSecao(id, ...campos) {
    const chave = 'ecoa-txt-' + id;
    return h('details', { class: 'grupo txt-sec', open: localStorage.getItem(chave) === '1' || null,
      ontoggle: e => localStorage.setItem(chave, e.target.open ? '1' : '0') },
      h('summary', null, h('span', null, '✎ Título e texto desta secção no site')),
      h('div', { class: 'grelha' }, ...campos));
  }

  // botões comuns dos cartões
  function botoesItem(lista, i, op = {}) {
    const arr = op.arr;
    const mover = d => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; mudou(); mostrarSecao(); };
    return h('div', { class: 'btns' },
      op.ordem ? h('button', { type: 'button', class: 'btn ico', 'aria-label': 'Subir', title: 'Subir', disabled: i === 0 || null, onclick: () => mover(-1) }, '↑') : null,
      op.ordem ? h('button', { type: 'button', class: 'btn ico', 'aria-label': 'Descer', title: 'Descer', disabled: i === arr.length - 1 || null, onclick: () => mover(1) }, '↓') : null,
      op.olho ? botaoOlho(op.olho) : null,
      h('button', { type: 'button', class: 'btn peq', onclick: () => { E.aberto = { lista, i }; E.novoItem = false; mostrarSecao(); } }, 'Editar'),
      h('button', { type: 'button', class: 'btn ico perigo', 'aria-label': 'Apagar', title: 'Apagar', onclick: async () => {
        if (await confirmar('Apagar?', `«${op.nome || 'este item'}» deixa de aparecer no site depois de publicares.`, 'Apagar', true)) {
          arr.splice(i, 1); E.aberto = null; mudou(); mostrarSecao();
        }
      } }, '✕'));
  }

  // cópia do item tal como estava quando se abriu o formulário (para «Cancelar»)
  let copiaForm = null;
  function formulario(titulo, corpo, arr, i) {
    const chave = E.secao + ':' + (E.aberto && E.aberto.lista) + ':' + i;
    if (!copiaForm || copiaForm.chave !== chave) copiaForm = { chave, item: clone(arr[i]) };
    const fechar = () => { E.aberto = null; E.novoItem = false; copiaForm = null; guardarRascunho(); mostrarSecao(); };
    const cancelar = () => {
      if (E.novoItem) arr.splice(i, 1); else arr[i] = clone(copiaForm.item);
      fechar(); mudou();
    };
    return h('div', { class: 'form', id: 'form-aberto' },
      h('div', { class: 'form-cab' }, h('h2', null, titulo), h('span', null, 'Os campos com * são obrigatórios')),
      corpo,
      h('div', { class: 'form-pe' },
        h('button', { type: 'button', class: 'btn', title: E.novoItem ? 'Não adiciona nada' : 'Desfaz o que mudaste neste formulário', onclick: cancelar }, 'Cancelar'),
        h('button', { type: 'button', class: 'btn esc', onclick: fechar }, 'Feito')));
  }
  const aberto = (lista, i) => E.aberto && E.aberto.lista === lista && E.aberto.i === i;

  /* ---------- Agenda ---------- */
  const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const MESES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const isoD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const segunda = d => { const r = new Date(d.getFullYear(), d.getMonth(), d.getDate()); r.setDate(r.getDate() - (r.getDay() + 6) % 7); return r; };
  const minutos = h => { const m = /(\d{1,2})\s*[h:]\s*(\d{2})?/i.exec(h || ''); return m ? (+m[1]) * 60 + (+(m[2] || 0)) : 9999; };
  const AG = { vista: localStorage.getItem('ecoa-ag-vista') || 'lista', ref: new Date() };

  function vAgenda() {
    const A = E.dados.agenda; A.eventos = A.eventos || [];
    const arr = A.eventos;
    const hoje = isoD(new Date());
    const novo = data => {
      arr.push({ data: data || '', hora: '', titulo: '', local: '', descricao: '', link: '', cor: 'auto', publico: true, nota: '' });
      E.aberto = { lista: 'eventos', i: arr.length - 1 }; E.novoItem = true; mudou(); mostrarSecao(true);
    };
    const abrir = i => { E.aberto = { lista: 'eventos', i }; E.novoItem = false; mostrarSecao(true); };
    const form = (e, i) => {
      const nota = h('div', { class: 'larga' });
      const desenhaNota = () => nota.replaceChildren(e.publico === false
        ? h('div', { class: 'aviso' }, h('span', null, 'Esta data fica só no painel, para gestão interna. Não aparece no site.'))
        : h('div', { class: 'aviso info' }, h('span', null, 'Esta data aparece na agenda do site.')));
      desenhaNota();
      const tg = interruptor(e, 'publico', 'Pública (aparece no site)', true);
      tg.querySelector('input').addEventListener('change', desenhaNota);
      return formulario(E.novoItem ? 'Nova data' : 'Editar data', h('div', { class: 'grelha tres' },
        campo(e, 'data', 'Dia', { tipo: 'date', obr: true }),
        campo(e, 'hora', 'Hora', { ex: 'ex.: 10h30' }),
        campo(e, 'titulo', 'Espetáculo ou evento', { obr: true, ex: 'ex.: Natal na Avó Mimi' }),
        h('div', { class: 'larga' }, tg), nota,
        campo(e, 'local', 'Local', { ex: 'ex.: Theatro Club, Póvoa de Lanhoso', larga: true }),
        campo(e, 'descricao', 'Frase curta', { tipo: 'area', linhas: 2, ex: 'ex.: Sessão aberta ao público, entrada livre.', larga: true }),
        campo(e, 'link', 'Link para bilhetes ou mais informações', { tipo: 'url', ex: 'https://…', larga: true, dica: 'Opcional. Aparece como «Mais informações».' }),
        campo(e, 'nota', 'Nota interna', { tipo: 'area', linhas: 2, ex: 'ex.: ensaio às 9h, levar som. Contacto: …', larga: true, dica: 'Só aparece aqui no painel.' }),
        h('div', { class: 'larga' }, escolhaCor(e))), arr, i);
    };
    const interno = e => e.publico === false ? h('span', { class: 'selo interno' }, 'Interno') : null;
    const cartao = (e, i) => {
      if (aberto('eventos', i)) return form(e, i);
      const d = e.data ? new Date(e.data + 'T12:00') : null;
      return h('div', { class: 'item' + (e.data && e.data < hoje ? ' passado' : '') + (e.publico === false ? ' privado' : '') },
        h('div', { class: 'data', style: `background:${corHex(e.cor)}` }, h('b', null, d ? d.getDate() : '?'), h('span', null, d ? MESES[d.getMonth()] : '')),
        h('div', { class: 'txt' }, h('b', null, e.titulo || 'Sem nome', interno(e)), h('span', null, [e.hora, e.local].filter(Boolean).join(' · ') || ' ')),
        botoesItem('eventos', i, { arr, nome: e.titulo, olho: { obj: e, chave: 'publico', sim: 'Pública, aparece no site', nao: 'Interna, só no painel' } }));
    };

    const vistaBtn = (v, t) => h('button', { type: 'button', 'aria-pressed': String(AG.vista === v), onclick: () => { AG.vista = v; localStorage.setItem('ecoa-ag-vista', v); mostrarSecao(); } }, t);
    const topo = [
      cabecalho('Agenda', 'Todas as datas da associação. As públicas aparecem no site; as internas ficam só aqui no painel.',
        h('button', { type: 'button', class: 'btn esc', onclick: () => novo('') }, '+ Adicionar data')),
      textoSecao('agenda', campo(E.dados.geral, 'agenda_titulo', 'Título', { larga: true, ex: 'Agenda' }),
        campo(E.dados.geral, 'agenda_intro', 'Texto por baixo do título', { tipo: 'area', linhas: 2, larga: true })),
      h('div', { class: 'ag-barra' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Vista' }, vistaBtn('lista', 'Lista'), vistaBtn('mes', 'Mês'), vistaBtn('semana', 'Semana')),
        h('span', { class: 'ag-leg' }, h('i', { class: 'lg-pub' }), 'Pública', h('i', { class: 'lg-int' }), 'Interna'))
    ];

    if (AG.vista === 'lista') {
      const idx = arr.map((e, i) => i);
      const fut = idx.filter(i => !arr[i].data || arr[i].data >= hoje || aberto('eventos', i));
      const pas = idx.filter(i => !fut.includes(i)).reverse();
      return [...topo,
        h('div', { class: 'rotulo' }, 'Próximas'),
        fut.length ? h('div', { class: 'lista' }, fut.map(i => cartao(arr[i], i))) : h('div', { class: 'vazio' }, 'Não há datas marcadas. Carrega em «+ Adicionar data».'),
        pas.length ? h('details', { class: 'passados', open: localStorage.getItem('ecoa-ag-passados') !== '0', ontoggle: e => localStorage.setItem('ecoa-ag-passados', e.target.open ? '1' : '0') }, h('summary', null, `Já realizadas (${pas.length}) · no site aparecem as 3 públicas mais recentes como «Realizado»`),
          h('div', { class: 'lista' }, pas.map(i => cartao(arr[i], i)))) : null];
    }

    // calendário (mês ou semana)
    const mes = AG.vista === 'mes';
    const r = AG.ref;
    const ini = mes ? segunda(new Date(r.getFullYear(), r.getMonth(), 1)) : segunda(r);
    const nDias = mes ? Math.ceil(((new Date(r.getFullYear(), r.getMonth() + 1, 0) - ini) / 864e5 + 1) / 7) * 7 : 7;
    const porDia = {};
    arr.forEach((e, i) => { if (e.data) (porDia[e.data] = porDia[e.data] || []).push(i); });
    Object.values(porDia).forEach(l => l.sort((a, b) => minutos(arr[a].hora) - minutos(arr[b].hora)));
    const fim = new Date(ini); fim.setDate(fim.getDate() + nDias - 1);
    const titulo = mes ? `${MESES_L[r.getMonth()]} ${r.getFullYear()}`
      : `${ini.getDate()} ${MESES_L[ini.getMonth()].slice(0, 3)} – ${fim.getDate()} ${MESES_L[fim.getMonth()].slice(0, 3)} ${fim.getFullYear()}`;
    const mover = n => { AG.ref = mes ? new Date(r.getFullYear(), r.getMonth() + n, 1) : new Date(r.getFullYear(), r.getMonth(), r.getDate() + 7 * n); mostrarSecao(); };
    const chip = i => {
      const e = arr[i];
      return h('button', { type: 'button', class: 'ev-chip' + (e.publico === false ? ' int' : '') + (aberto('eventos', i) ? ' sel' : ''), style: `--c:${corHex(e.cor)}`,
        title: [e.hora, e.titulo, e.local, e.publico === false ? '(interna)' : ''].filter(Boolean).join(' · '),
        onclick: ev => { ev.stopPropagation(); abrir(i); } },
        e.hora ? h('small', null, e.hora) : null, h('span', null, e.titulo || 'Sem nome'),
        !mes && e.local ? h('em', null, e.local) : null);
    };
    const celulas = [];
    for (let k = 0; k < nDias; k++) {
      const d = new Date(ini); d.setDate(ini.getDate() + k);
      const ds = isoD(d), fora = mes && d.getMonth() !== r.getMonth();
      celulas.push(h('div', { class: 'cal-dia' + (fora ? ' fora' : '') + (ds === hoje ? ' hoje' : '') + (ds < hoje ? ' antes' : ''), onclick: () => novo(ds), title: 'Carrega para adicionar uma data neste dia' },
        h('div', { class: 'cal-num' }, mes ? null : h('span', null, DIAS[k] + ' '), d.getDate()),
        (porDia[ds] || []).map(chip),
        h('span', { class: 'cal-mais', 'aria-hidden': 'true' }, '+')));
    }
    const abertoForm = E.aberto && E.aberto.lista === 'eventos' && arr[E.aberto.i] ? form(arr[E.aberto.i], E.aberto.i) : null;
    const semData = arr.map((e, i) => i).filter(i => !arr[i].data && !aberto('eventos', i));
    return [...topo,
      abertoForm,
      h('div', { class: 'cal-nav' },
        h('button', { type: 'button', class: 'btn ico', 'aria-label': 'Anterior', onclick: () => mover(-1) }, '‹'),
        h('button', { type: 'button', class: 'btn peq', onclick: () => { AG.ref = new Date(); mostrarSecao(); } }, 'Hoje'),
        h('button', { type: 'button', class: 'btn ico', 'aria-label': 'Seguinte', onclick: () => mover(1) }, '›'),
        h('h2', null, titulo)),
      h('div', { class: 'cal ' + (mes ? 'mes' : 'semana') },
        mes ? DIAS.map(d => h('div', { class: 'cal-cab' }, d)) : null,
        celulas),
      h('p', { class: 'dica-cal' }, 'Carrega num dia vazio para adicionar uma data. Carrega numa data para a editar.'),
      semData.length ? h('div', { class: 'lista' }, semData.map(i => cartao(arr[i], i))) : null];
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
            h('div', { class: 'larga' }, interruptor(x, 'visivel', 'Visível no site (desliga para guardar aqui um espetáculo que ainda não está disponível)')),
            campoImagem(x, 'foto', 'Foto', { larga: true, formato: 'horizontal', dica: 'Ao escolher a foto, podes enquadrá-la para ficar igual às outras.' }),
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
      return h('div', { class: 'item' + (x.visivel === false ? ' privado' : '') },
        x.foto ? h('img', { class: 'thumb' + (x.visivel === false ? ' apagada' : ''), src: ver(x.foto), alt: '' }) : h('div', { class: 'thumb' }),
        h('div', { class: 'txt' }, h('b', null, x.titulo || 'Sem título', x.visivel === false ? h('span', { class: 'selo interno' }, 'Escondido do site')
            : arr.filter(y => y.visivel !== false).indexOf(x) < (D.limite_inicio || 6) ? h('span', { class: 'selo verde' }, 'Página inicial') : null),
          h('span', null, [x.tipo, x.temporada].filter(Boolean).join(' · ') || ' ')),
        botoesItem('itens', i, { arr, nome: x.titulo, ordem: true, olho: { obj: x, chave: 'visivel', sim: 'Visível no site', nao: 'Escondido do site' } }));
    };
    return [
      cabecalho('Espetáculos', 'Os espetáculos que escolas e entidades podem reservar. A ordem aqui é a ordem no site. Os que estiverem «Escondido» ficam guardados aqui mas não aparecem no site.',
        h('button', { type: 'button', class: 'btn esc', onclick: () => {
          arr.unshift({ titulo: '', tipo: 'Espetáculo', temporada: '', cor: 'auto', visivel: true, foto: '', sinopse: '', publico: '', duracao: '', lotacao: '', espaco: '', ficha_tecnica: '', dossier: '', bilhetes: { tipo: 'site', link: '', texto: '' } });
          E.aberto = { lista: 'itens', i: 0 }; E.novoItem = true; mudou(); mostrarSecao(true);
        } }, '+ Adicionar espetáculo')),
      textoSecao('espetaculos', campo(E.dados.geral, 'espetaculos_titulo', 'Título', { larga: true }),
        campo(E.dados.geral, 'espetaculos_intro', 'Texto ao lado do título', { tipo: 'area', linhas: 3, larga: true }),
        campo(E.dados.geral, 'espetaculos_mais', 'Botão para a página com todos', { larga: true, ex: 'Ver todos os espetáculos' })),
      h('div', { class: 'limite' },
        h('label', { for: 'limite-esp' }, 'Na página inicial mostrar até'),
        (() => { const inp = h('input', { id: 'limite-esp', type: 'number', min: 1, max: 30, inputmode: 'numeric', onchange: e => {
          const n = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 6)); e.target.value = n; D.limite_inicio = n; mudou(); mostrarSecao(); } });
          inp.value = D.limite_inicio || 6; return inp; })(),
        h('span', null, 'espetáculos visíveis. Se houver mais, aparece «Ver todos os espetáculos», que leva à página com todos.')),
      arr.length ? h('div', { class: 'lista' }, arr.map(cartao)) : h('div', { class: 'vazio' }, 'Ainda não há espetáculos.')
    ];
  }

  /* ---------- Galeria ---------- */
  const F = f => typeof f === 'string' ? { foto: f, autor: '' } : (f || { foto: '', autor: '' });
  function vGaleria() {
    const G = E.dados.galeria; G.itens = G.itens || [];
    const arr = G.itens;
    const lim = G.limite_inicio || 3;
    const cartao = (x, i) => {
      x.fotos = (x.fotos || []).map(F);
      if (aberto('itens', i)) {
        const fotos = h('div', { class: 'fotos' });
        const tituloFotos = h('h2', null);
        // arrastar para ordenar (rato e dedo): pega-se na foto e larga-se no lugar de outra
        const arrastar = (e, tile, j) => {
          if (e.button > 0) return;
          const x0 = e.clientX, y0 = e.clientY; let ativo = false, alvo = null;
          const mover = ev => {
            const dx = ev.clientX - x0, dy = ev.clientY - y0;
            if (!ativo) { if (Math.hypot(dx, dy) < 6) return; ativo = true; tile.classList.add('arrasta'); fotos.classList.add('a-ordenar'); }
            ev.preventDefault();
            tile.style.transform = `translate(${dx}px,${dy}px)`;
            const el = document.elementFromPoint(ev.clientX, ev.clientY);
            const t = el && el.closest('.foto[data-j]');
            if (alvo && alvo !== t) alvo.classList.remove('alvo');
            alvo = t && t !== tile ? t : null; if (alvo) alvo.classList.add('alvo');
          };
          const largar = () => {
            window.removeEventListener('pointermove', mover); window.removeEventListener('pointerup', largar); window.removeEventListener('pointercancel', largar);
            tile.classList.remove('arrasta'); tile.style.transform = ''; fotos.classList.remove('a-ordenar');
            if (alvo) { const k = +alvo.dataset.j; const [m] = x.fotos.splice(j, 1); x.fotos.splice(k, 0, m); mudou(); desenha(); }
          };
          window.addEventListener('pointermove', mover); window.addEventListener('pointerup', largar); window.addEventListener('pointercancel', largar);
        };
        const desenha = () => {
          tituloFotos.textContent = `Fotos (${x.fotos.length})`;
          fotos.replaceChildren(...x.fotos.map((f, j) => {
            const mv = d => { const k = j + d; if (k < 0 || k >= x.fotos.length) return; [x.fotos[j], x.fotos[k]] = [x.fotos[k], x.fotos[j]]; mudou(); desenha(); };
            const aut = h('input', { placeholder: 'Quem tirou a foto?', 'aria-label': `Autor da foto ${j + 1}`, oninput: e => { f.autor = e.target.value; mudou(); } });
            aut.value = f.autor || '';
            const img = h('img', { src: ver(f.foto), alt: '', draggable: 'false', title: 'Arrasta para mudar a ordem' });
            const tile = h('div', { class: 'foto' + (j < 4 ? ' capa' : ''), 'data-j': j },
              j < 4 ? h('span', { class: 'n' }, `Página inicial · ${j + 1}`) : null,
              img,
              h('div', { class: 'fb' },
                h('button', { type: 'button', class: 'btn', 'aria-label': 'Para a esquerda', disabled: j === 0 || null, onclick: () => mv(-1) }, '←'),
                h('button', { type: 'button', class: 'btn perigo', 'aria-label': 'Tirar foto', onclick: () => { x.fotos.splice(j, 1); mudou(); desenha(); } }, '✕'),
                h('button', { type: 'button', class: 'btn', 'aria-label': 'Ajustar recorte', title: 'Ajustar recorte', onclick: async () => { const p = await reRecortar(f.foto, 'galeria', FORMATOS.galeria); if (p) { f.foto = p; mudou(); desenha(); } } }, '✂'),
                h('button', { type: 'button', class: 'btn', 'aria-label': 'Para a direita', disabled: j === x.fotos.length - 1 || null, onclick: () => mv(1) }, '→')),
              aut);
            img.addEventListener('pointerdown', e => arrastar(e, tile, j));
            return tile;
          }), h('button', { type: 'button', class: 'addfoto', onclick: async () => {
            const fs = await escolherFicheiro('image/*', true);
            if (!fs.length) return;
            const um = fs.length === 1 || await confirmar('Enquadrar cada foto?', `Escolheste ${fs.length} fotos. Queres enquadrar uma a uma, ou juntá-las já como estão? Depois podes sempre ajustar cada uma no botão ✂.`, 'Enquadrar uma a uma');
            if (!um) toast(`A preparar ${fs.length} foto(s)…`);
            for (const fl of fs) { const p = um ? await fotoRecortada(fl, 'galeria', FORMATOS.galeria, `Foto ${fs.indexOf(fl) + 1} de ${fs.length}`) : await guardarFicheiro(fl, 'galeria'); if (p) x.fotos.push({ foto: p, autor: '' }); }
            mudou(); desenha();
          } }, '+ Adicionar fotos', h('br'), h('span', { style: 'font-weight:400;font-size:13px' }, 'Podes escolher várias de uma vez')));
        };
        desenha();
        return formulario(E.novoItem ? 'Novo momento' : 'Editar momento', [
          h('div', { class: 'grelha' },
            campo(x, 'titulo', 'Nome do espetáculo ou momento', { obr: true, ex: 'ex.: Natal na Avó Mimi' }),
            (() => { const id = nid(); const mes = h('input', { id, type: 'month', onchange: e => { x.data = e.target.value; const t = textoMes(x.data); if (t) x.quando = t; mudou(); } }); mes.value = chaveP(x);
              return h('div', { class: 'campo' }, h('label', { for: id }, 'Quando (mês e ano)'), h('div', { class: 'caixa' }, mes),
                h('span', { class: 'dica' }, 'Aparece no site por cima do nome do momento.')); })(),
            campo(x, 'texto', 'Texto curto', { tipo: 'area', linhas: 2, larga: true }),
            h('div', { class: 'larga' }, escolhaCor(x))),
          h('div', { class: 'grupo' }, tituloFotos, h('p', null, 'As 4 primeiras aparecem na página inicial. Arrasta as fotos para mudar a ordem (ou usa as setas).'), fotos)
        ], arr, i);
      }
      const vs = x.fotos.filter(f => f.foto);
      return h('div', { class: 'item' },
        h('div', { class: 'barra', style: `background:${corHex(x.cor)}` }),
        h('div', { class: 'txt' }, h('b', null, x.titulo || 'Sem nome', i < lim ? h('span', { class: 'selo' }, 'Na página inicial') : null, !chaveP(x) ? h('span', { class: 'selo' }, 'Sem mês') : null),
          h('span', null, [x.quando, `${vs.length} foto(s)`].filter(Boolean).join(' · ')),
          h('div', { class: 'mini' }, vs.slice(0, 6).map(f => h('img', { src: ver(f.foto), alt: '', loading: 'lazy' })), vs.length > 6 ? h('span', null, `+${vs.length - 6}`) : null)),
        botoesItem('itens', i, { arr, nome: x.titulo, ordem: true }));
    };
    return [
      cabecalho('Galeria de fotos', `Fotos de espetáculos e momentos já realizados. Na página inicial aparecem os ${lim} primeiros desta lista, e na página «Galeria» aparecem todos. A ordem é a desta lista nas duas (usa as setas).`,
        h('button', { type: 'button', class: 'btn esc', onclick: () => {
          const d = new Date(), data = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
          arr.unshift({ titulo: '', data, quando: textoMes(data), texto: '', cor: 'auto', fotos: [] });
          E.aberto = { lista: 'itens', i: 0 }; E.novoItem = true; mudou(); mostrarSecao(true);
        } }, '+ Adicionar momento')),
      textoSecao('galeria', campo(G, 'titulo', 'Título', { larga: true }), campo(G, 'intro', 'Frase de introdução', { tipo: 'area', linhas: 2, larga: true })),
      h('div', { class: 'limite' }, h('label', { for: 'limite-gal' }, 'Na página inicial mostrar'),
        (() => { const inp = h('input', { id: 'limite-gal', type: 'number', min: 1, max: 12, inputmode: 'numeric', onchange: e => { const n = Math.max(1, Math.min(12, parseInt(e.target.value, 10) || 3)); e.target.value = n; G.limite_inicio = n; mudou(); mostrarSecao(); } }); inp.value = lim; return inp; })(),
        h('span', null, 'momentos (os primeiros da lista).')),
      arr.length ? h('div', { class: 'lista' }, arr.map(cartao)) : h('div', { class: 'vazio' }, 'Ainda não há fotos.')
    ];
  }

  /* ---------- Percurso ---------- */
  // chave de ordenação "AAAA-MM": usa o campo data; se faltar, tenta ler o texto «quando» (ex.: «Abril 2026»)
  const MES_ABR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  function chaveP(x) {
    if (/^\d{4}-\d{2}$/.test(x.data || '')) return x.data;
    const t = String(x.quando || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const a = /(\d{4})/.exec(t); if (!a) return '';
    const m = MES_ABR.findIndex(n => new RegExp('\\b' + n).test(t));
    return a[1] + '-' + String(m < 0 ? 1 : m + 1).padStart(2, '0');
  }
  const textoMes = v => { const m = /^(\d{4})-(\d{2})$/.exec(v || ''); if (!m) return ''; const n = MESES_L[+m[2] - 1]; return n[0].toUpperCase() + n.slice(1) + ' ' + m[1]; };
  function vPercurso() {
    const P = E.dados.percurso; P.itens = P.itens || [];
    const arr = P.itens;
    const cartao = (x, i, pos) => {
      if (aberto('itens', i)) {
        const id = nid();
        const quandoBox = h('div', { class: 'larga' });
        const desenhaQuando = () => quandoBox.replaceChildren(campo(x, 'quando', 'Texto que aparece no site', { ex: 'ex.: Abril 2026', dica: 'Preenche-se sozinho quando escolhes o mês. Podes mudar, por exemplo para «Verão 2025».' }));
        const mes = h('input', { id, type: 'month', onchange: e => { x.data = e.target.value; const t = textoMes(x.data); if (t) x.quando = t; mudou(); desenhaQuando(); } });
        mes.value = chaveP(x);
        desenhaQuando();
        return formulario(E.novoItem ? 'Novo momento' : 'Editar momento', h('div', { class: 'grelha' },
          h('div', { class: 'campo' }, h('label', { for: id }, 'Mês', h('span', { class: 'obr', 'aria-hidden': 'true' }, ' *')), h('div', { class: 'caixa' }, mes),
            h('span', { class: 'dica' }, 'Serve para ordenar: o mais recente fica sempre em cima.')),
          campo(x, 'titulo', 'Título', { obr: true }),
          quandoBox,
          campo(x, 'texto', 'Texto', { tipo: 'area', linhas: 3, larga: true }),
          campoImagem(x, 'foto', 'Foto', { larga: true, formato: 'foto' })), arr, i);
      }
      return h('div', { class: 'item' },
        x.foto ? h('img', { class: 'thumb', src: ver(x.foto), alt: '' }) : h('div', { class: 'thumb' }),
        h('div', { class: 'txt' }, h('b', null, x.titulo || 'Sem título', pos < 4 ? h('span', { class: 'selo verde' }, 'Página inicial') : null, !chaveP(x) ? h('span', { class: 'selo' }, 'Sem mês') : null),
          h('span', null, x.quando || ' ')),
        botoesItem('itens', i, { arr, nome: x.titulo }));
    };
    const ord = arr.map((x, i) => i).sort((a, b) => chaveP(arr[b]).localeCompare(chaveP(arr[a])) || a - b);
    return [
      cabecalho('Percurso', 'A história da associação, sempre do mais recente para o mais antigo (a ordem é automática). Na página inicial aparecem os 4 mais recentes; os restantes ficam na página «Percurso», com o botão «Ver mais».',
        h('button', { type: 'button', class: 'btn esc', onclick: () => {
          const d = new Date(); const data = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
          arr.push({ data, quando: textoMes(data), titulo: '', texto: '', foto: '' });
          E.aberto = { lista: 'itens', i: arr.length - 1 }; E.novoItem = true; mudou(); mostrarSecao(true);
        } }, '+ Adicionar momento')),
      textoSecao('percurso', campo(E.dados.geral, 'percurso_titulo', 'Título', { larga: true }),
        campo(E.dados.geral, 'percurso_mais', 'Botão «Ver mais»', { ex: 'Ver mais' }),
        campo(E.dados.geral, 'percurso_arquivo_intro', 'Texto no topo da página do percurso', { tipo: 'area', linhas: 2, larga: true })),
      arr.length ? h('div', { class: 'lista' }, ord.map((i, pos) => cartao(arr[i], i, pos))) : h('div', { class: 'vazio' }, 'Ainda não há momentos.')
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
      textoSecao('parceiros', campo(P, 'titulo', 'Título', { larga: true })),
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
  // faixa no topo do site: mostrar/esconder, texto, cores e link
  const FAIXA_FUNDOS = [{ v: '', n: 'Cor do tema', c: 'linear-gradient(90deg,#1e6b47,#b81f2a)' }, { v: '#251d33', n: 'Escuro', c: '#251d33' }, { v: '#3fa595', n: 'Verde', c: '#3fa595' }, { v: '#d8463b', n: 'Vermelho', c: '#d8463b' }, { v: '#8b63c9', n: 'Lilás', c: '#8b63c9' }, { v: '#e0a514', n: 'Amarelo', c: '#e0a514' }];
  const FAIXA_TEXTOS = [{ v: '', n: 'Branco', c: '#ffffff' }, { v: '#251d33', n: 'Escuro', c: '#251d33' }];
  function escolhaFaixa(G, chave, lista, rot, aoMudar) {
    const wrap = h('div', { class: 'cores', role: 'group', 'aria-label': rot });
    const desenha = () => {
      const atual = G[chave] || '', propria = atual && !lista.some(c => c.v === atual);
      const picker = h('input', { type: 'color', 'aria-label': 'Escolher outra cor', onchange: e => { G[chave] = e.target.value.toLowerCase(); mudou(); desenha(); aoMudar(); } });
      picker.value = /^#[0-9a-f]{6}$/i.test(atual) ? atual : '#e86a92';
      wrap.replaceChildren(...lista.map(c => h('button', { type: 'button', title: c.n, 'aria-label': c.n, 'aria-pressed': String(atual === c.v), style: `background:${c.c}` + (c.c === '#ffffff' ? ';box-shadow:inset 0 0 0 1px #d9d2e3' : ''), onclick: () => { G[chave] = c.v; mudou(); desenha(); aoMudar(); } })),
        h('label', { class: 'cor-propria', title: 'Escolher outra cor', 'aria-pressed': String(!!propria), style: propria ? `background:${atual}` : '' }, picker),
        h('span', { class: 'cor-nome' }, propria ? 'Cor própria' : (lista.find(c => c.v === atual) || lista[0]).n));
    };
    desenha();
    return h('div', { class: 'campo' }, h('span', { class: 'lab' }, rot), wrap);
  }
  function vFaixa(G) {
    const vis = G.tema_faixa_mostrar !== false;
    const sw = h('input', { type: 'checkbox', role: 'switch', onchange: e => { G.tema_faixa_mostrar = e.target.checked; mudou(); mostrarSecao(); } });
    sw.checked = vis;
    const amostra = h('div', { class: 'faixa-amostra', 'aria-hidden': 'true' });
    const pinta = () => { amostra.style.background = G.tema_faixa_fundo || FAIXA_FUNDOS[0].c; amostra.style.color = G.tema_faixa_texto || '#fff'; amostra.textContent = (G.tema_faixa || '').trim() || 'Escreve a mensagem em baixo'; };
    pinta();
    const msg = campo(G, 'tema_faixa', 'Mensagem', { ex: 'ex.: Boas Festas da ECOA!', dica: 'Se ficar em branco, a faixa não aparece.' });
    msg.addEventListener('input', () => setTimeout(pinta, 0));
    return h('div', { class: 'grupo' },
      h('div', { class: 'faixa-cab' }, h('h2', null, 'Faixa no topo do site'),
        h('label', { class: 'interr' }, sw, vis ? 'Visível' : 'Escondida')),
      vis ? [
        amostra,
        msg,
        h('div', { class: 'grelha' }, escolhaFaixa(G, 'tema_faixa_fundo', FAIXA_FUNDOS, 'Cor de fundo', pinta), escolhaFaixa(G, 'tema_faixa_texto', FAIXA_TEXTOS, 'Cor do texto', pinta)),
        campo(G, 'tema_faixa_link', 'Link ao carregar na faixa', { tipo: 'url', ex: 'ex.: #reservas ou https://…', dica: 'Opcional. Por exemplo, para a página de reservas ou um evento.' })
      ] : h('p', null, 'A faixa está escondida. Liga o botão para voltar a mostrá-la.'));
  }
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
      vFaixa(G)
    ];
  }

  /* ---------- Contactos ---------- */
  function vContactos() {
    const G = E.dados.geral; G.contactos = G.contactos || {};
    const C = G.contactos;
    return [
      cabecalho('Contactos', 'Aparecem no fim do site e junto ao formulário de reservas. Os que ficarem em branco não aparecem.'),
      textoSecao('reservas', campo(E.dados.geral, 'reservas_titulo', 'Título da secção de reservas', { larga: true }),
        campo(E.dados.geral, 'reservas_texto', 'Texto por baixo do título', { tipo: 'area', linhas: 3, larga: true }),
        campo(E.dados.geral, 'reservas_botao', 'Botão do formulário', { ex: 'Enviar pedido' })),
      h('div', { class: 'grupo' }, h('h2', null, 'Como falar connosco'),
        h('div', { class: 'grelha' },
          campo(C, 'email', 'Email', { tipo: 'email', ex: 'ex.: geral@ecoa.pt' }),
          campo(C, 'telefone', 'Telefone', { tipo: 'tel', ex: 'ex.: 912 345 678' }))),
      h('div', { class: 'grupo' }, h('h2', null, 'Redes sociais'),
        h('div', { class: 'grelha' },
          campo(C, 'instagram', 'Instagram', { pre: '@', ex: 'nome de utilizador', limpar: v => v.replace(/^@+/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '').trim() }),
          campo(C, 'facebook_url', 'Página de Facebook', { tipo: 'url', ex: 'cola aqui o link da página' }),
          campo(C, 'facebook_nome', 'Nome da página de Facebook', { larga: true, ex: 'ex.: ECOA - Encontros Criativos com Arte' }),
          campo(C, 'linkedin_url', 'Página de LinkedIn', { tipo: 'url', ex: 'cola aqui o link da página' }),
          campo(C, 'linkedin_nome', 'Nome no LinkedIn', { ex: 'ex.: Associação ECOA' }))),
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
        campo(G, 'introducao', 'Introdução', { tipo: 'area', linhas: 3 }),
        h('div', { class: 'grelha' }, campo(G, 'btn_espetaculos', 'Botão 1', { ex: 'Ver espetáculos' }), campo(G, 'btn_reserva', 'Botão 2', { ex: 'Pedir reserva' }))),
      h('div', { class: 'grupo' }, h('h2', null, 'Os nossos valores'), h('p', null, 'As bolas coloridas por baixo do topo.'), valores),
      h('div', { class: 'grupo' }, h('h2', null, 'Quem somos'),
        campo(G, 'sobre_titulo', 'Título'),
        campo(G, 'sobre_texto', 'Texto', { tipo: 'area', linhas: 7, dica: 'Deixa uma linha em branco entre parágrafos.' }),
        campoImagem(G, 'sobre_foto', 'Foto do grupo', { formato: 'foto' })),
      h('div', { class: 'grupo' }, h('h2', null, 'Títulos e textos das secções'),
        h('div', { class: 'grelha' },
          campo(G, 'espetaculos_titulo', 'Espetáculos · título'),
          campo(G, 'percurso_titulo', 'Percurso · título'),
          campo(G, 'espetaculos_intro', 'Espetáculos · introdução', { tipo: 'area', linhas: 3, larga: true }),
          campo(G, 'agenda_intro', 'Agenda · introdução', { tipo: 'area', linhas: 2, larga: true }),
          campo(G, 'agenda_titulo', 'Agenda · título'),
          campo(G, 'espetaculos_mais', 'Espetáculos · botão «ver todos»'),
          campo(G, 'percurso_mais', 'Percurso · botão «ver mais»'),
          campo(G, 'percurso_arquivo_intro', 'Percurso · texto da página do arquivo', { larga: true }),
          campo(G, 'reservas_titulo', 'Reservas · título', { larga: true }),
          campo(G, 'reservas_texto', 'Reservas · texto', { tipo: 'area', linhas: 3, larga: true }),
          campo(G, 'reservas_botao', 'Reservas · botão do formulário'))),
      h('p', { class: 'dica-txt' }, 'Também podes mudar estes textos no topo de cada secção (Agenda, Espetáculos, Galeria, Percurso, Parceiros e Contactos).'),
      h('div', { class: 'grupo' }, h('h2', null, 'Nome e créditos'),
        h('div', { class: 'grelha' },
          campo(G, 'nome', 'Nome curto'),
          campo(G, 'nome_completo', 'Nome completo'),
          campo(G, 'creditos_foto', 'Créditos de fotografia no rodapé', { larga: true, dica: 'Opcional. Ex.: Fotografia: Nome Apelido' })))
    ];
  }

  /* ---------- Pedidos recebidos ---------- */
  const ESTADOS = [
    { v: 'Novo', c: 'novo' }, { v: 'Em contacto', c: 'contacto' }, { v: 'Confirmado', c: 'confirmado' }, { v: 'Recusado', c: 'recusado' }
  ];
  const CAMPOS_P = [['entidade', 'Entidade'], ['email', 'Email'], ['telefone', 'Telefone'], ['espetaculo', 'Espetáculo'], ['data', 'Data pretendida'], ['publico', 'Nº de pessoas'], ['mensagem', 'Mensagem']];
  const PAPI = '/.netlify/functions/pedidos';
  const P = { lista: null, erro: '', q: '', filtro: '', t: null, aberto: null };
  const classeEstado = v => (ESTADOS.find(x => x.v === v) || ESTADOS[0]).c;
  const dataHora = v => { const d = new Date(v); return isNaN(d) ? '' : d.toLocaleString('pt-PT', { dateStyle: 'medium', timeStyle: 'short' }); };
  const EXEMPLO = () => [
    { id: 'ex1', data_envio: new Date(Date.now() - 36e5).toISOString(), nome: 'Ana Silva (exemplo)', entidade: 'EB1 de Exemplo', email: 'ana@exemplo.pt', telefone: '912 345 678', espetaculo: 'Natal na Avó Mimi', data: '2026-12-18', publico: '45', mensagem: 'Duas turmas do 1.º ano.', estado: 'Novo', nota: '' },
    { id: 'ex2', data_envio: new Date(Date.now() - 864e5 * 2).toISOString(), nome: 'Rui Costa (exemplo)', entidade: 'Junta de Freguesia', email: 'rui@exemplo.pt', telefone: '', espetaculo: 'O Carteiro e a Duende', data: '2027-01-10', publico: '80', mensagem: '', estado: 'Em contacto', nota: '', notas: [{ t: new Date(Date.now() - 864e5).toISOString(), texto: 'Liguei, vão confirmar o número de turmas.' }], checklist: [{ texto: 'Colunas de som', feito: true }, { texto: 'Extensão elétrica', feito: false }], local: 'Junta de Freguesia de Garfe, Póvoa de Lanhoso' },
    { id: 'ex3', data_envio: new Date(Date.now() - 864e5 * 6).toISOString(), nome: 'Escola do Bosque (exemplo)', entidade: '', email: 'geral@exemplo.pt', telefone: '', espetaculo: 'Um Conto de Natal no Bosque', data: '2026-12-13', publico: '30', mensagem: '', estado: 'Confirmado', nota: '' },
    { id: 'm-ex5', manual: true, via: 'Telefone', data_envio: new Date(Date.now() - 864e5 * 3).toISOString(), nome: 'Ana Ribeiro (exemplo)', entidade: 'Centro Social', email: '', telefone: '912 345 678', espetaculo: 'Natal na Avó Mimi', data: '2026-12-20', publico: '40', mensagem: 'Ligou a pedir uma sessão para os idosos do centro.', estado: 'Em contacto', nota: '', notas: [], checklist: [], local: '', links: [] },
    { id: 'ex4', data_envio: new Date(Date.now() - 864e5 * 9).toISOString(), nome: 'Pedro (exemplo)', entidade: '', email: 'p@exemplo.pt', telefone: '', espetaculo: '', data: '2026-12-24', publico: '10', mensagem: 'Festa de anos.', estado: 'Recusado', nota: 'Sem disponibilidade nesse dia.' }
  ];
  async function tokenP() { const u = window.netlifyIdentity && window.netlifyIdentity.currentUser(); if (!u) throw new Error('auth'); return u.jwt(); }
  async function carregarPedidos(silencioso) {
    const vazio = !P.lista;
    if (LOCAL) { if (vazio) { P.lista = EXEMPLO(); if (E.secao === 'pedidos') mostrarSecao(); } atualizarSino(); return; }
    try {
      const r = await fetch(PAPI, { headers: { Authorization: 'Bearer ' + await tokenP() } });
      if (r.status === 401) throw new Error('auth');
      if (!r.ok) throw new Error('http');
      const d = await r.json();
      P.lista = (d.pedidos || []).sort((a, b) => String(b.data_envio).localeCompare(String(a.data_envio)));
      P.erro = d.erro || '';
    } catch (e) {
      P.erro = e.message === 'auth' ? 'A sessão expirou. Sai e volta a entrar no painel.' : 'Não foi possível carregar os pedidos. Tenta outra vez daqui a pouco.';
    }
    atualizarSino();
    if (E.secao === 'pedidos' && (!silencioso || vazio)) mostrarSecao();
    else if (E.secao === 'pedidos' && !document.querySelector('.editor textarea:focus, .editor input:focus') && ![...document.querySelectorAll('.editor textarea, .editor .tk-wrap input:not([type=checkbox])')].some(x => x.value.trim()) && !P.editLocal) mostrarSecao();
  }
  function atualizarSino() {
    const n = (P.lista || []).filter(p => p.estado === 'Novo').length;
    const sino = $('#sino'); if (!sino) return;
    sino.querySelector('.n').textContent = n > 9 ? '9+' : String(n);
    sino.querySelector('.n').hidden = !n;
    sino.classList.toggle('tem', n > 0);
    sino.setAttribute('aria-label', n ? `${n} ${n === 1 ? 'pedido novo' : 'pedidos novos'}` : 'Pedidos recebidos: nenhum novo');
    sino.title = sino.getAttribute('aria-label');
    const ola = $('#cab-txt');
    if (ola) ola.textContent = n ? `Tens ${n} ${n === 1 ? 'pedido novo' : 'pedidos novos'} por ver.` : '';
    const m = $('.menu [data-s="pedidos"] .num'); if (m) { m.textContent = n; m.hidden = !n; }
  }
  /* ---------- ticket de cada pedido ---------- */
  const agoraISO = () => new Date().toISOString();
  const RAPIDAS = ['Enviei email', 'Liguei', 'Enviei orçamento', 'Recebi confirmação', 'Aguarda resposta'];
  // notas antigas (campo «nota» de antes do registo) entram como primeira nota
  const notasDe = p => (p.notas && p.notas.length) || !p.nota ? (p.notas || []) : [{ t: '', texto: p.nota }];
  async function apiP(corpo) {
    const r = await fetch(PAPI, { method: 'POST', headers: { Authorization: 'Bearer ' + await tokenP(), 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.erro || 'erro');
    return d;
  }
  // guarda só os campos indicados; em caso de erro volta atrás
  async function guardarPedido(p, campos, msgOk) {
    const antes = {}; for (const k in campos) antes[k] = clone(p[k] ?? null);
    Object.assign(p, campos);
    atualizarSino(); mostrarSecao();
    if (LOCAL) { if (msgOk) toast(msgOk + ' (exemplo)'); return; }
    try { await apiP({ id: p.id, ...campos }); if (msgOk) toast(msgOk); }
    catch (e) { Object.assign(p, antes); atualizarSino(); mostrarSecao(); toast('Não foi possível guardar. Tenta outra vez.', true); }
  }
  function mudarEstado(p, v) {
    if (p.estado === v) return;
    let notas = [...notasDe(p)];
    const ult = notas[notas.length - 1], m = ult && ult.auto && /^Estado: (.+) → (.+)$/.exec(ult.texto);
    // mudanças seguidas (menos de 10 min) ficam numa só linha
    if (m && Date.now() - new Date(ult.t) < 6e5) {
      notas = notas.slice(0, -1);
      if (m[1] !== v) notas.push({ t: agoraISO(), texto: `Estado: ${m[1]} → ${v}`, auto: true });
    } else notas.push({ t: agoraISO(), texto: `Estado: ${p.estado} → ${v}`, auto: true });
    guardarPedido(p, { estado: v, notas }, 'Estado guardado');
  }
  const dataPT = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s || ''); };
  const horaPT = t => new Date(t).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  function diaPT(t) {
    const d = new Date(t), hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    const dd = new Date(d); dd.setHours(0, 0, 0, 0);
    const dif = Math.round((hoje - dd) / 864e5);
    return dif === 0 ? 'Hoje' : dif === 1 ? 'Ontem' : d.toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  // linha do tempo: notas + mudanças de estado (as seguidas juntam-se) + receção do pedido
  function linhaTempo(p, notas) {
    const itens = [];
    notas.forEach((n, i) => {
      const t = n.t || p.data_envio;
      const m = n.auto && /^Estado: (.+) → (.+)$/.exec(n.texto);
      const ant = itens[itens.length - 1];
      if (m && ant && ant.estado && new Date(t) - new Date(ant.t) < 6e5) { ant.para = m[2]; ant.t = t; return; }
      itens.push(m ? { t, estado: true, de: m[1], para: m[2] } : { t, n, i, antiga: !n.t });
    });
    const lista = itens.filter(x => !x.estado || x.de !== x.para).reverse();
    lista.push({ t: p.data_envio, recebido: true });
    return lista;
  }
  function vTicket(p) {
    const notas = notasDe(p);
    const check = p.checklist || [];
    const links = p.links || [];
    const aba = P.aba || 'acomp';
    const irAba = a => { P.aba = a; mostrarSecao(); };
    const voltar = h('button', { type: 'button', class: 'btn peq', onclick: () => { P.aberto = null; P.editLocal = false; history.replaceState(null, '', '#pedidos'); mostrarSecao(); } }, '← Todos os pedidos');

    // ----- cabeçalho: dados principais -----
    let localBox;
    if (P.editLocal || false) {
      const inp = h('input', { type: 'text', maxlength: 300, placeholder: 'Morada ou nome do sítio', 'aria-label': 'Local',
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); guardaLocal(); } if (e.key === 'Escape') { P.editLocal = false; mostrarSecao(); } } });
      inp.value = p.local || '';
      const guardaLocal = () => { P.editLocal = false; guardarPedido(p, { local: inp.value.trim() }, 'Local guardado'); };
      localBox = h('div', { class: 'tk-f tk-f-local edita' }, h('small', null, 'Local'), inp,
        h('div', { class: 'tk-f-ac' }, h('button', { type: 'button', class: 'btn peq esc', onclick: guardaLocal }, 'Guardar'),
          h('button', { type: 'button', class: 'btn peq', onclick: () => { P.editLocal = false; mostrarSecao(); } }, 'Cancelar')));
      setTimeout(() => inp.focus(), 0);
    } else {
      localBox = h('div', { class: 'tk-f tk-f-local' }, h('small', null, 'Local'),
        h('button', { type: 'button', class: 'tk-f-btn', title: 'Mudar o local', onclick: () => { P.editLocal = true; mostrarSecao(); } }, p.local || 'Juntar local', '\u00a0✎'),
        p.local ? h('a', { class: 'tk-mapa', href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.local), target: '_blank', rel: 'noopener' }, '📍 Abrir no mapa ↗') : null);
    }
    if (P.editDados === p.id) return [h('div', { class: 'tk-topo' }, voltar), vFormPedido(p)];
    const facto = (rot, v) => h('div', { class: 'tk-f' }, h('small', null, rot), h('span', null, v || '—'));
    const cab = h('article', { class: 'tk-cab ' + classeEstado(p.estado) },
      h('div', { class: 'tk-l1' },
        h('div', null, h('h2', null, p.nome || 'Sem nome'),
          h('div', { class: 'tk-sub' }, (p.entidade ? p.entidade + ' · ' : '') + (p.manual ? `Criado no painel a ${dataHora(p.data_envio)} · chegou por ${p.via || 'outro meio'}` : 'Pedido recebido pelo site a ' + dataHora(p.data_envio)))),
        h('div', { class: 'tk-seg', role: 'group', 'aria-label': 'Estado do pedido' },
          ESTADOS.map(s => h('button', { type: 'button', class: s.c, 'aria-pressed': String(p.estado === s.v), onclick: () => mudarEstado(p, s.v) }, s.v)))),
      h('div', { class: 'tk-factos' }, facto('Espetáculo', p.espetaculo), facto('Data pretendida', dataPT(p.data)), facto('Pessoas', p.publico), localBox),
      p.mensagem ? h('blockquote', { class: 'tk-msg' }, p.mensagem) : null,
      (p.email || p.telefone) ? h('div', { class: 'tk-contacto' },
        p.email ? h('a', { class: 'btn', href: 'mailto:' + p.email }, '✉ Enviar email') : null,
        p.telefone ? h('a', { class: 'btn', href: 'tel:' + String(p.telefone).replace(/\s/g, '') }, '📞 Ligar ' + p.telefone) : null,
        p.email ? h('span', { class: 'tk-mail' }, p.email) : null) : null,
      p.manual ? h('div', { class: 'tk-man' },
        h('button', { type: 'button', class: 'btn peq', onclick: () => { P.editDados = p.id; mostrarSecao(); } }, '✎ Mudar dados'),
        h('button', { type: 'button', class: 'btn peq perigo', onclick: async () => {
          if (!(await confirmar('Apagar este pedido?', 'O pedido de ' + (p.nome || 'sem nome') + ' e todas as notas desaparecem. Não dá para desfazer.', 'Apagar pedido', true))) return;
          const antes = P.lista; P.lista = P.lista.filter(x => x.id !== p.id); P.aberto = null; atualizarSino(); mostrarSecao();
          if (LOCAL) { toast('Pedido apagado (exemplo)'); return; }
          try { await apiP({ id: p.id, apagar: true }); toast('Pedido apagado'); }
          catch (e) { P.lista = antes; atualizarSino(); mostrarSecao(); toast('Não foi possível apagar. Tenta outra vez.', true); }
        } }, 'Apagar pedido')) : null);

    // ----- separadores -----
    const nNotas = notas.filter(n => !n.auto).length;
    const feitos = check.filter(c => c.feito).length;
    const tabs = [['acomp', 'Acompanhamento', nNotas || ''], ['material', 'Material', check.length ? `${feitos}/${check.length}` : ''], ['docs', 'Fotos e documentos', links.length || '']];
    const barra = h('div', { class: 'tk-tabs', role: 'tablist' }, tabs.map(([id, t, n]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(aba === id), onclick: () => irAba(id) }, t, n !== '' ? h('i', null, String(n)) : null)));

    let painel;
    if (aba === 'material') {
      const novoItem = h('input', { type: 'text', maxlength: 300, placeholder: 'Juntar item (ex.: colunas de som, extensão, cenário)', 'aria-label': 'Novo item',
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); juntarItem(); } } });
      const juntarItem = () => { const t = novoItem.value.trim(); if (!t) return; guardarPedido(p, { checklist: [...check, { texto: t, feito: false }] }); setTimeout(() => { const x = $('.tk-add input'); if (x) x.focus(); }, 0); };
      painel = h('div', { class: 'tk-pane' },
        check.length ? h('div', { class: 'tk-prog' }, h('div', { class: 'tk-bar' }, h('i', { style: `width:${Math.round(feitos / check.length * 100)}%` })), h('span', null, `${feitos} de ${check.length}`)) : h('p', { class: 'vazio' }, 'Ainda não há material na lista.'),
        check.length ? h('ul', { class: 'tk-check' }, check.map((c, i) => {
          const cb = h('input', { type: 'checkbox', onchange: e => guardarPedido(p, { checklist: check.map((x, j) => j === i ? { ...x, feito: e.target.checked } : x) }) });
          cb.checked = c.feito;
          return h('li', { class: c.feito ? 'feito' : '' }, h('label', null, cb, h('span', null, c.texto)),
            h('button', { type: 'button', class: 'btn ico perigo', 'aria-label': 'Tirar da lista', title: 'Tirar da lista', onclick: () => guardarPedido(p, { checklist: check.filter((x, j) => j !== i) }) }, '✕'));
        })) : null,
        h('div', { class: 'tk-add' }, novoItem, h('button', { type: 'button', class: 'btn', onclick: juntarItem }, '+ Juntar')));
    } else if (aba === 'docs') {
      const lNome = h('input', { type: 'text', maxlength: 120, placeholder: 'Nome (ex.: Fotos do palco)', 'aria-label': 'Nome do link' });
      const lUrl = h('input', { type: 'url', maxlength: 1000, placeholder: 'Link (https://drive.google.com/…)', 'aria-label': 'Endereço do link',
        onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); juntarLink(); } } });
      const juntarLink = () => {
        let u = lUrl.value.trim(); if (!u) return;
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        try { new URL(u); } catch (e) { toast('Esse endereço não parece um link válido.', true); return; }
        guardarPedido(p, { links: [...links, { nome: lNome.value.trim() || u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: u, t: agoraISO() }] }, 'Link guardado');
      };
      const dominio = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
      const icone = u => /\.(jpe?g|png|gif|webp|heic)(\?|$)/i.test(u) || /photos\.(google|app)/i.test(u) ? '🖼' : /\.pdf(\?|$)|docs\.google/i.test(u) ? '📄' : '📁';
      painel = h('div', { class: 'tk-pane' },
        h('p', { class: 'tk-dica' }, 'Junta links para fotos, prints ou documentos no Google Drive, Google Fotos, Dropbox… Confirma que a partilha do link está ativa.'),
        links.length ? h('ul', { class: 'tk-links' }, links.map((l, i) => h('li', null,
          h('span', { class: 'ic' }, icone(l.url)),
          h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, h('b', null, l.nome || l.url), h('small', null, dominio(l.url) + ' ↗')),
          h('button', { type: 'button', class: 'btn ico perigo', 'aria-label': 'Tirar link', title: 'Tirar link', onclick: () => guardarPedido(p, { links: links.filter((x, j) => j !== i) }) }, '✕')))) : null,
        h('div', { class: 'tk-add col' }, lNome, lUrl, h('button', { type: 'button', class: 'btn', onclick: juntarLink }, '+ Juntar link')));
    } else {
      const nova = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Escreve o que aconteceu (ex.: mandei email com o orçamento)', 'aria-label': 'Nova nota' });
      const juntarNota = texto => { texto = String(texto || '').trim(); if (!texto) return; guardarPedido(p, { notas: [...notas, { t: agoraISO(), texto }] }, 'Nota guardada'); };
      let diaAnt = '';
      const linhas = [];
      for (const x of linhaTempo(p, notas)) {
        const d = x.antiga ? 'Antes do registo' : diaPT(x.t);
        if (d !== diaAnt) { linhas.push(h('li', { class: 'dia' }, d)); diaAnt = d; }
        if (x.recebido) linhas.push(h('li', { class: 'ev' }, (p.manual ? `Pedido criado no painel (${p.via || 'outro meio'})` : 'Pedido recebido pelo site') + ' · ' + horaPT(x.t)));
        else if (x.estado) linhas.push(h('li', { class: 'ev' }, 'Estado passou a ', h('span', { class: 'tk-pill ' + classeEstado(x.para) }, x.para), ' · ' + horaPT(x.t)));
        else linhas.push(h('li', { class: 'nt' }, h('div', { class: 'tk-nota' },
          h('div', { class: 'q' }, h('time', null, x.antiga ? 'Nota anterior' : horaPT(x.t)),
            h('button', { type: 'button', class: 'btn ico perigo', 'aria-label': 'Apagar nota', title: 'Apagar nota', onclick: async () => {
              if (await confirmar('Apagar esta nota?', x.n.texto, 'Apagar', true)) guardarPedido(p, { notas: notas.filter((y, j) => j !== x.i) }, 'Nota apagada');
            } }, '✕')),
          h('span', null, x.n.texto))));
      }
      painel = h('div', { class: 'tk-pane' },
        h('div', { class: 'tk-comp' }, nova,
          h('div', { class: 'tk-comp-l' },
            h('div', { class: 'tk-rapidas' }, RAPIDAS.map(t => h('button', { type: 'button', class: 'fchip', title: 'Junta logo esta nota', onclick: () => juntarNota(t) }, t))),
            h('button', { type: 'button', class: 'btn esc', onclick: () => juntarNota(nova.value) }, 'Juntar nota'))),
        h('ol', { class: 'tk-tl' }, linhas));
    }

    return [
      h('div', { class: 'tk-topo' }, voltar),
      h('div', { class: 'tk-wrap' }, cab, h('section', { class: 'tk-corpo' }, barra, painel))
    ];
  }

  /* ---------- pedido feito à mão (telefone, email…) ---------- */
  const VIAS = ['Telefone', 'Email', 'Pessoalmente', 'Redes sociais', 'Outro'];
  function vFormPedido(p) {
    const ed = !!p, d = p || { via: 'Telefone' };
    const caixa = (rot, el, larga) => h('label', { class: 'campo' + (larga ? ' larga' : '') }, h('span', { class: 'rot' }, rot), el);
    const inp = (k, tipo, extra) => { const x = h('input', { type: tipo || 'text', name: k, ...(extra || {}) }); x.value = d[k] || ''; return x; };
    const f = {
      nome: inp('nome', 'text', { maxlength: 200, required: true, placeholder: 'Quem pediu' }),
      entidade: inp('entidade', 'text', { maxlength: 200, placeholder: 'Escola, junta, empresa… (opcional)' }),
      telefone: inp('telefone', 'tel', { maxlength: 60 }),
      email: inp('email', 'email', { maxlength: 200 }),
      espetaculo: inp('espetaculo', 'text', { maxlength: 200, list: 'lista-esp' }),
      data: inp('data', 'date'),
      publico: inp('publico', 'number', { min: 0, max: 99999 }),
      mensagem: h('textarea', { name: 'mensagem', rows: 3, maxlength: 4000, placeholder: 'O que pediram, horário, observações…' })
    };
    f.mensagem.value = d.mensagem || '';
    const via = h('select', { name: 'via' }, VIAS.map(v => h('option', { value: v }, v))); via.value = d.via || 'Outro';
    const esps = ((E.dados.espetaculos || {}).itens || []).map(x => x.titulo).filter(Boolean);
    const fechar = () => { P.novo = false; P.editDados = false; mostrarSecao(); };
    const enviar = async () => {
      const dados = { via: via.value }; for (const k in f) dados[k] = f[k].value.trim();
      if (!dados.nome) { toast('Escreve o nome de quem fez o pedido.', true); f.nome.focus(); return; }
      if (ed) {
        const antes = {}; for (const k in dados) antes[k] = p[k];
        Object.assign(p, dados); P.editDados = false; mostrarSecao();
        if (LOCAL) { toast('Dados guardados (exemplo)'); return; }
        try { await apiP({ id: p.id, dados }); toast('Dados guardados'); }
        catch (e) { Object.assign(p, antes); mostrarSecao(); toast('Não foi possível guardar. Tenta outra vez.', true); }
        return;
      }
      let novo;
      if (LOCAL) novo = { id: 'm-ex' + Date.now(), manual: true, data_envio: agoraISO(), estado: 'Novo', notas: [], checklist: [], local: '', links: [], nota: '', ...dados };
      else {
        try { novo = (await apiP({ criar: true, dados })).pedido; }
        catch (e) { toast('Não foi possível criar o pedido. Tenta outra vez.', true); return; }
      }
      P.lista = [novo, ...(P.lista || [])];
      P.novo = false; P.aberto = novo.id; P.aba = 'acomp';
      atualizarSino(); mostrarSecao(); $('.editor').scrollTop = 0;
      toast('Pedido criado' + (LOCAL ? ' (exemplo)' : ''));
    };
    return h('section', { class: 'grupo tk-form' },
      h('h2', null, ed ? 'Mudar os dados do pedido' : 'Novo pedido'),
      ed ? null : h('p', null, 'Para pedidos que chegaram por telefone, email ou em pessoa. Fica guardado só aqui no painel, como os outros.'),
      h('datalist', { id: 'lista-esp' }, esps.map(t => h('option', { value: t }))),
      h('div', { class: 'tk-form-g' },
        caixa('Nome *', f.nome), caixa('Como chegou', via),
        caixa('Entidade', f.entidade), caixa('Telefone', f.telefone),
        caixa('Email', f.email), caixa('Espetáculo', f.espetaculo),
        caixa('Data pretendida', f.data), caixa('Nº de pessoas', f.publico),
        caixa('Detalhes', f.mensagem, true)),
      h('div', { class: 'acoes' },
        h('button', { type: 'button', class: 'btn esc', onclick: enviar }, ed ? 'Guardar' : 'Criar pedido'),
        h('button', { type: 'button', class: 'btn', onclick: fechar }, 'Cancelar')));
  }

  function vPedidos() {
    if (P.aberto && P.lista) { const p = P.lista.find(x => x.id === P.aberto); if (p) return vTicket(p); }
    if (P.novo) return [h('div', { class: 'tk-topo' }, h('button', { type: 'button', class: 'btn peq', onclick: () => { P.novo = false; mostrarSecao(); } }, '← Todos os pedidos')), vFormPedido(null)];
    const topo = h('div', { class: 'topo' },
      h('div', null, h('h1', null, 'Pedidos recebidos'), h('p', null, 'Pedidos de reserva do site e os que crias à mão (telefone, email…). Muda o estado com um clique, ou abre o pedido para juntar notas, material e links.')),
      h('div', { class: 'acoes' },
        h('button', { type: 'button', class: 'btn esc', onclick: () => { P.novo = true; $('.editor').scrollTop = 0; mostrarSecao(); } }, '+ Novo pedido'),
        h('button', { type: 'button', class: 'btn', onclick: () => { P.lista = LOCAL ? P.lista : null; mostrarSecao(); carregarPedidos(); } }, 'Atualizar'),
        h('button', { type: 'button', class: 'btn', disabled: !(P.lista && P.lista.length) || null, onclick: exportarCsv }, 'Exportar CSV')));
    const avisoLocal = LOCAL ? h('div', { class: 'aviso info' }, h('span', null, 'No computador vês pedidos de exemplo. Os pedidos verdadeiros aparecem no painel do site publicado.')) : null;
    if (P.erro && !P.lista) return [topo, h('div', { class: 'aviso' }, h('span', null, P.erro))];
    if (!P.lista) return [topo, h('div', { class: 'vazio' }, 'A carregar os pedidos…')];
    const todos = P.lista;
    const conta = v => todos.filter(p => p.estado === v).length;
    const filtroBtn = (v, t, c) => h('button', { type: 'button', class: 'fchip ' + (c || ''), 'aria-pressed': String(P.filtro === v), onclick: () => { P.filtro = v; mostrarSecao(); } }, t, h('b', null, v ? conta(v) : todos.length));
    const q = P.q.trim().toLowerCase();
    const l = todos.filter(p => (!P.filtro || p.estado === P.filtro) && (!q || [p.nome, ...CAMPOS_P.map(c => p[c[0]]), p.nota, p.local, ...notasDe(p).map(n => n.texto)].join(' ').toLowerCase().includes(q)));
    const procura = h('input', { type: 'search', class: 'procura', placeholder: 'Procurar por nome, entidade, email, espetáculo, notas…', 'aria-label': 'Procurar',
      oninput: e => { P.q = e.target.value; const pos = e.target.selectionStart; mostrarSecao(); const n = $('.procura'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
    procura.value = P.q;
    const abrir = p => { P.aberto = p.id; history.replaceState(null, '', '#pedidos'); $('.editor').scrollTop = 0; mostrarSecao(); };
    const cartao = p => {
      const ns = notasDe(p), ck = p.checklist || [], ult = ns.filter(n => !n.auto).slice(-1)[0];
      return h('article', { class: 'ped clicavel ' + classeEstado(p.estado), title: 'Abrir pedido',
        onclick: e => { if (e.target.closest('button, a, input, select, textarea, label') || String(window.getSelection() || '')) return; abrir(p); } },
        h('div', { class: 'ped-cab' },
          h('div', null, h('span', { class: 'pill' }, p.estado), p.manual ? h('span', { class: 'ped-orig' }, '✍ ' + (p.via || 'Manual')) : null, h('h2', null, p.nome || 'Sem nome')),
          h('span', { class: 'quando' }, dataHora(p.data_envio))),
        h('dl', null, CAMPOS_P.filter(c => p[c[0]] && c[0] !== 'mensagem').map(c => [h('dt', null, c[1]), h('dd', null,
          c[0] === 'email' ? h('a', { href: 'mailto:' + p.email }, p.email)
            : c[0] === 'telefone' ? h('a', { href: 'tel:' + String(p.telefone).replace(/\s/g, '') }, p.telefone)
              : c[0] === 'data' ? dataPT(p.data) : String(p[c[0]]))])),
        ult ? h('p', { class: 'ped-ult' }, h('b', null, ult.t ? dataHora(ult.t) + ': ' : 'Nota: '), ult.texto) : null,
        h('div', { class: 'ped-pe' },
          h('div', { class: 'estados', role: 'group', 'aria-label': 'Estado do pedido' },
            ESTADOS.map(s => h('button', { type: 'button', class: s.c, 'aria-pressed': String(p.estado === s.v), onclick: () => mudarEstado(p, s.v) }, s.v))),
          h('div', { class: 'ped-info' },
            h('span', null, `📝 ${ns.filter(n => !n.auto).length}`),
            ck.length ? h('span', null, `☑ ${ck.filter(c => c.feito).length}/${ck.length}`) : null,
            (p.links || []).length ? h('span', null, `🔗 ${p.links.length}`) : null,
            p.local ? h('span', null, '📍') : null,
            h('button', { type: 'button', class: 'btn esc peq', onclick: () => abrir(p) }, 'Abrir pedido →'))));
    };
    return [topo, avisoLocal, P.erro ? h('div', { class: 'aviso' }, h('span', null, P.erro)) : null,
      h('div', { class: 'ped-filtros' }, filtroBtn('', 'Todos'), ESTADOS.map(s => filtroBtn(s.v, s.v === 'Novo' ? 'Novos' : s.v === 'Em contacto' ? 'Em contacto' : s.v === 'Confirmado' ? 'Confirmados' : 'Recusados', s.c))),
      procura,
      !todos.length ? h('div', { class: 'vazio' }, 'Ainda não chegou nenhum pedido.')
        : !l.length ? h('div', { class: 'vazio' }, 'Nenhum pedido corresponde à pesquisa.')
          : h('div', { class: 'peds' }, l.map(cartao))];
  }
  function exportarCsv() {
    const cols = [['data_envio', 'Data do pedido'], ['origem', 'Origem'], ['nome', 'Nome'], ...CAMPOS_P, ['estado', 'Estado'], ['local', 'Local'], ['notas', 'Notas']];
    const cel = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const val = (p, k) => k === 'data_envio' ? dataHora(p.data_envio) : k === 'origem' ? (p.manual ? 'Manual (' + (p.via || 'outro') + ')' : 'Site') : k === 'notas' ? notasDe(p).map(n => (n.t ? dataHora(n.t) + ' – ' : '') + n.texto).join('\n') : p[k];
    const linhas = [cols.map(c => cel(c[1])).join(';'), ...(P.lista || []).map(p => cols.map(c => cel(val(p, c[0]))).join(';'))];
    const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + linhas.join('\r\n')], { type: 'text/csv;charset=utf-8' })), download: 'pedidos-ecoa.csv' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  const VISTAS = { pedidos: vPedidos, agenda: vAgenda, espetaculos: vEspetaculos, galeria: vGaleria, percurso: vPercurso, parceiros: vParceiros, tema: vTema, contactos: vContactos, textos: vTextos };

  /* ======================= montagem ======================= */
  let editorIn = null, editorEl = null, avisoEl = null;
  function mostrarSecao(irAoForm) {
    const y = editorEl.scrollTop;
    editorIn.replaceChildren(...[avisoEl, VISTAS[E.secao]()].flat(9).filter(Boolean));
    const app = $('.app'); if (app) app.classList.toggle('sem-pv', E.secao === 'pedidos');
    const cs = $('#cab-sec'); if (cs) cs.textContent = (SECOES.find(x => x.id === E.secao) || {}).t || '';
    document.querySelectorAll('.menu [data-s]').forEach(a => { if (a.dataset.s === E.secao) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const f = document.getElementById('form-aberto');
    if (irAoForm && f) { f.scrollIntoView({ block: 'start', behavior: 'smooth' }); const i = f.querySelector('input,textarea'); if (i) setTimeout(() => i.focus({ preventScroll: true }), 300); }
    else editorEl.scrollTop = y;
  }
  function irPara(s) {
    fecharMenu();
    if (E.secao === s) return;
    E.secao = s; E.aberto = null; E.novoItem = false;
    history.replaceState(null, '', '#' + s);
    editorEl.scrollTop = 0;
    mostrarSecao();
    if (s === 'pedidos') { carregarPedidos(true); return; }
    pv.preencherSel(); if (E.pv.visivel || pv.el.classList.contains('aberto')) pv.atualizar(true);
  }

  // menu no telemóvel: abre por cima, como uma gaveta
  function abrirMenu() { const a = $('.app'); if (!a) return; a.classList.add('menu-aberto'); const b = $('#menu-btn'); if (b) b.setAttribute('aria-expanded', 'true'); const x = $('.menu a[aria-current]') || $('.menu a'); if (x) x.focus({ preventScroll: true }); }
  function fecharMenu() { const a = $('.app'); if (!a || !a.classList.contains('menu-aberto')) return; a.classList.remove('menu-aberto'); const b = $('#menu-btn'); if (b) b.setAttribute('aria-expanded', 'false'); }

  function montar() {
    const nav = h('nav', { class: 'menu', id: 'menu', 'aria-label': 'Menu do painel' },
      h('button', { type: 'button', class: 'menu-fechar', 'aria-label': 'Fechar menu', onclick: fecharMenu }, '✕'),
      h('div', { class: 'marca', 'aria-label': 'ECOA' }, h('b', null, 'E'), h('b', null, 'C'), h('b', null, 'O'), h('b', null, 'A')),
      h('div', { class: 'sub' }, LOCAL ? 'Painel · no computador' : 'Painel do site'),
      SECOES.map(s => [
        s.grupo ? h('h2', null, s.grupo) : null,
        h('a', { href: '#' + s.id, 'data-s': s.id, 'data-f': s.f, onclick: e => { e.preventDefault(); irPara(s.id); } },
          h('span', { class: 'dot', style: `background:${s.cor}` }), s.t, s.id === 'pedidos' ? h('span', { class: 'num', hidden: true }) : h('span', { class: 'mudou', title: 'Por publicar', hidden: true }))
      ]),
      h('div', { class: 'fim' },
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
    const sino = h('button', { type: 'button', id: 'sino', class: 'sino', onclick: () => irPara('pedidos') },
      h('span', { html: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z"/></svg>' }),
      h('span', { class: 'n', hidden: true }));
    const menuBtn = h('button', { type: 'button', id: 'menu-btn', class: 'menu-btn', 'aria-controls': 'menu', 'aria-expanded': 'false', onclick: abrirMenu },
      h('span', { html: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16"/></svg>' }), h('span', null, 'Menu'));
    const cab = h('header', { class: 'cab' }, menuBtn, h('span', { id: 'cab-sec', class: 'cab-sec' }), h('span', { id: 'cab-txt', class: 'cab-txt' }), sino);
    const fundo = h('div', { class: 'menu-fundo', onclick: fecharMenu });
    const app = h('div', { class: 'app' }, nav, fundo, h('div', { class: 'main' }, cab, corpo, barra), mostrarPv);
    document.getElementById('painel').replaceChildren(app);
    if (!E.pv.visivel) pvEl.hidden = true;

    window.addEventListener('keydown', e => { if (e.key === 'Escape') fecharMenu(); });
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
    // volta a abrir o formulário que estava a ser preenchido
    const ui = rec && rec.ui;
    if (avisoEl && ui && VISTAS[ui.secao] && (!VISTAS[s] || s === ui.secao)) {
      E.secao = ui.secao;
      if (ui.aberto) { E.aberto = ui.aberto; E.novoItem = !!ui.novoItem; copiaForm = ui.copia || null; }
    }
    montar();
    mostrarSecao();
    atualizarBarra();
    pv.preencherSel();
    pv.atualizar(true);
    carregarPedidos(true);
    setInterval(() => { if (!document.hidden) carregarPedidos(true); }, 120000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) carregarPedidos(true); });
  }

  window.ecoaPainel = { iniciar };
})();
