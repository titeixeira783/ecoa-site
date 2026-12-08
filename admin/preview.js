/* ECOA · Pré-visualização ao vivo no painel de edição.
   Mostra o site verdadeiro (com as alterações ainda por guardar) em modo
   computador ou telemóvel. As alterações passam para o site através do
   localStorage do navegador e só são usadas quando o endereço tem ?preview=1. */
(function () {
  if (!window.CMS || !window.h || !window.createClass) return;
  var h = window.h, createClass = window.createClass;
  var ORIGEM = window.location.origin;
  var KEY = 'ecoa-preview:';
  var W_PC = 1280, W_TM = 390, H_TM = 844;

  var PAGINAS = {
    agenda:      [{ t: 'Agenda', u: '/index.html', a: 'agenda' }],
    espetaculos: [{ t: 'Espetáculos', u: '/index.html', a: 'espetaculos' }],
    percurso:    [{ t: 'Percurso', u: '/index.html', a: 'percurso' }],
    galeria:     [{ t: 'Página inicial', u: '/index.html', a: 'galeria' },
                  { t: 'Página da galeria', u: '/galeria.html', a: '' }],
    parceiros:   [{ t: 'Parceiros', u: '/index.html', a: 'parceiros' }],
    geral:       [{ t: 'Topo', u: '/index.html', a: 'topo' },
                  { t: 'Quem somos', u: '/index.html', a: 'sobre' },
                  { t: 'Contactos', u: '/index.html', a: 'contactos' }]
  };

  function lerModo() { try { return localStorage.getItem('ecoa-preview-modo') || 'pc'; } catch (e) { return 'pc'; } }

  var BTN = { border: '0', borderRadius: '999px', padding: '7px 14px', font: '700 13px system-ui,sans-serif', cursor: 'pointer', background: 'transparent', color: '#251d33' };
  var BTN_ON = Object.assign({}, BTN, { background: '#251d33', color: '#fff' });

  function criar(nome) {
    var paginas = PAGINAS[nome] || [{ t: 'Site', u: '/index.html', a: '' }];
    return createClass({
      getInitialState: function () { return { modo: lerModo(), pag: 0, w: 640, h: 800 }; },

      componentDidMount: function () {
        var self = this;
        this.win = this.box.ownerDocument.defaultView;
        this.medir = function () { if (self.box) self.setState({ w: self.box.clientWidth, h: self.box.clientHeight }); };
        this.win.addEventListener('resize', this.medir);
        this.medir();
        this.guardar();
        this.carregar(true);
      },

      componentDidUpdate: function (antes, estadoAntes) {
        var self = this;
        if (antes.entry !== this.props.entry) {
          this.guardar();
          clearTimeout(this.tempo);
          this.tempo = setTimeout(function () { self.carregar(false); }, 700);
        }
        if (estadoAntes.pag !== this.state.pag) this.carregar(true);
      },

      componentWillUnmount: function () {
        clearTimeout(this.tempo);
        if (this.win) this.win.removeEventListener('resize', this.medir);
        try { localStorage.removeItem(KEY + nome); } catch (e) {}
      },

      guardar: function () {
        try { localStorage.setItem(KEY + nome, JSON.stringify(this.props.entry.get('data').toJS())); } catch (e) {}
      },

      endereco: function () {
        var p = paginas[this.state.pag];
        return ORIGEM + p.u + '?preview=1&t=' + Date.now() + (p.a ? '#' + p.a : '');
      },

      carregar: function (inicio) {
        var f = this.frame;
        if (!f) return;
        var y = null;
        if (!inicio) { try { y = f.contentWindow.scrollY; } catch (e) {} }
        this.posicao = y;
        f.src = this.endereco();
      },

      aoCarregar: function () {
        var f = this.frame, d, w;
        try { d = f.contentDocument; w = f.contentWindow; } catch (e) { return; }
        if (!d || !w) return;
        // sem animações de entrada na pré-visualização
        d.documentElement.classList.remove('js-rv');
        var y = this.posicao, alvo = paginas[this.state.pag].a;
        var ir = function () {
          if (y != null) w.scrollTo({ top: y, behavior: 'instant' });
          else if (alvo) { var el = d.getElementById(alvo); if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' }); }
        };
        ir(); setTimeout(ir, 250); setTimeout(ir, 800);
      },

      mudarModo: function (m) {
        try { localStorage.setItem('ecoa-preview-modo', m); } catch (e) {}
        var self = this;
        this.setState({ modo: m }, function () { self.posicao = null; self.aoCarregar(); });
      },

      render: function () {
        var self = this, st = this.state, pc = st.modo === 'pc';
        var livreW = Math.max(st.w - 32, 200), livreH = Math.max(st.h - 32, 300);
        var fw, fh, esc;
        if (pc) { esc = Math.min(1, livreW / W_PC); fw = W_PC; fh = Math.round(livreH / esc); }
        else { esc = Math.min(1, livreW / (W_TM + 20), livreH / (H_TM + 20)); fw = W_TM; fh = H_TM; }

        var barra = h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', padding: '10px 14px', background: '#fff', borderBottom: '1px solid #e6e1ec', font: '600 13px system-ui,sans-serif', color: '#251d33' } },
          h('span', { style: { marginRight: '4px' } }, 'Ver como fica no:'),
          h('div', { style: { display: 'inline-flex', background: '#f1edf5', borderRadius: '999px', padding: '3px' } },
            h('button', { type: 'button', style: pc ? BTN_ON : BTN, onClick: function () { self.mudarModo('pc'); } }, '🖥 Computador'),
            h('button', { type: 'button', style: pc ? BTN : BTN_ON, onClick: function () { self.mudarModo('tm'); } }, '📱 Telemóvel')),
          paginas.length > 1 ? h('select', { value: String(st.pag), onChange: function (e) { self.setState({ pag: +e.target.value }); }, style: { font: '600 13px system-ui,sans-serif', padding: '6px 8px', borderRadius: '8px', border: '1px solid #d9d2e3' } },
            paginas.map(function (p, i) { return h('option', { key: i, value: String(i) }, p.t); })) : null,
          h('span', { style: { flex: '1' } }),
          h('span', { style: { color: '#7a7088', fontWeight: '500' } }, 'Atualiza sozinho. Só fica no site depois de «Publicar».'));

        var moldura = h('div', { style: {
            width: Math.round(fw * esc) + 'px', height: Math.round(fh * esc) + 'px', margin: pc ? '0 auto' : '0 auto', overflow: 'hidden', background: '#fff',
            borderRadius: pc ? '6px' : Math.round(36 * esc) + 'px',
            boxShadow: pc ? '0 2px 12px rgba(37,29,51,.15)' : '0 0 0 ' + Math.max(6, Math.round(10 * esc)) + 'px #251d33, 0 8px 30px rgba(37,29,51,.3)' } },
          h('iframe', { ref: function (el) { self.frame = el; }, onLoad: function () { self.aoCarregar(); }, title: 'Pré-visualização do site',
            style: { width: fw + 'px', height: fh + 'px', border: '0', transform: 'scale(' + esc + ')', transformOrigin: '0 0', display: 'block', background: '#fff' } }));

        return h('div', { style: { position: 'fixed', inset: '0', display: 'flex', flexDirection: 'column', background: '#ece8f1' } },
          barra,
          h('div', { ref: function (el) { self.box = el; }, style: { flex: '1', overflow: 'hidden', padding: '16px', boxSizing: 'border-box', display: 'flex', alignItems: pc ? 'flex-start' : 'center' } },
            moldura));
      }
    });
  }

  Object.keys(PAGINAS).forEach(function (nome) { CMS.registerPreviewTemplate(nome, criar(nome)); });
})();
