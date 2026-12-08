// Painel "Pedidos recebidos" (separador #pedidos do painel /admin)
// GET                    -> lista os pedidos do formulário (Netlify Forms) com o "ticket" guardado de cada um
// POST { id, ...campos } -> guarda campos do ticket: estado, notas, checklist, local, links (fotos/documentos)
// POST { criar: true, dados } -> cria um pedido à mão (telefone, email…), guardado só aqui (id começa por m-)
// POST { id, dados }       -> muda os dados de um pedido feito à mão
// POST { id, apagar: true } -> apaga um pedido feito à mão
// Tudo fica no Netlify Blobs deste site (privado: só quem entra no painel consegue ver).
// Só funciona para quem entrou no painel (Netlify Identity).
// Variável de ambiente (Netlify → Site configuration → Environment variables):
//   NETLIFY_API_TOKEN  token pessoal do Netlify
import { getStore } from '@netlify/blobs';

const ESTADOS = ['Novo', 'Em contacto', 'Confirmado', 'Recusado'];
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});

// Confirma a sessão junto do próprio Netlify Identity do site (só utilizadores convidados conseguem entrar)
async function autorizado(req, context) {
  if (context?.clientContext?.user) return true;
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
  if (!m) return false;
  const origem = new URL(req.url).origin;
  const r = await fetch(`${origem}/.netlify/identity/user`, { headers: { Authorization: `Bearer ${m[1]}` } });
  if (!r.ok) return false;
  const u = await r.json().catch(() => null);
  return Boolean(u && u.email);
}

const txt = (v, n) => String(v ?? '').slice(0, n);
const limparNotas = l => (Array.isArray(l) ? l : []).slice(0, 500)
  .map(n => ({ t: txt(n?.t, 40), texto: txt(n?.texto, 2000), auto: n?.auto ? true : undefined }))
  .filter(n => n.texto.trim());
const limparLinks = l => (Array.isArray(l) ? l : []).slice(0, 100)
  .map(x => ({ nome: txt(x?.nome, 120), url: txt(x?.url, 1000), t: txt(x?.t, 40) }))
  .filter(x => /^https?:\/\//i.test(x.url));
const ORIGENS = ['Telefone', 'Email', 'Pessoalmente', 'Redes sociais', 'Outro'];
const limparDados = d => ({
  nome: txt(d?.nome, 200), entidade: txt(d?.entidade, 200), email: txt(d?.email, 200), telefone: txt(d?.telefone, 60),
  espetaculo: txt(d?.espetaculo, 200), data: txt(d?.data, 40), publico: txt(d?.publico, 20), mensagem: txt(d?.mensagem, 4000),
  via: ORIGENS.includes(d?.via) ? d.via : 'Outro'
});
const vistaManual = (id, x) => ({
  id, manual: true, data_envio: x.criado || x.atualizado || '',
  nome: x.nome || '', entidade: x.entidade || '', email: x.email || '', telefone: x.telefone || '',
  espetaculo: x.espetaculo || '', data: x.data || '', publico: x.publico || '', mensagem: x.mensagem || '', via: x.via || 'Outro',
  estado: ESTADOS.includes(x.estado) ? x.estado : 'Novo', nota: x.nota || '', notas: x.notas || [],
  checklist: x.checklist || [], local: x.local || '', links: x.links || []
});
const limparChecklist = l => (Array.isArray(l) ? l : []).slice(0, 200)
  .map(c => ({ texto: txt(c?.texto, 300), feito: Boolean(c?.feito) }))
  .filter(c => c.texto.trim());

export default async (req, context) => {
  if (!['GET', 'POST'].includes(req.method)) return json({ erro: 'Método não permitido' }, 405);
  if (!(await autorizado(req, context))) return json({ erro: 'Sem acesso' }, 401);

  const store = getStore('pedidos');

  if (req.method === 'POST') {
    let body;
    try { body = await req.json(); } catch { return json({ erro: 'Pedido inválido' }, 400); }
    if (body?.criar) {
      const dados = limparDados(body.dados);
      if (!dados.nome.trim()) return json({ erro: 'Falta o nome' }, 400);
      const id = 'm-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      const agora = new Date().toISOString();
      const novo = { manual: true, criado: agora, atualizado: agora, estado: 'Novo', ...dados };
      await store.setJSON(id, novo);
      return json({ ok: true, pedido: vistaManual(id, novo) });
    }
    const id = String(body?.id ?? '').trim();
    if (!/^[\w-]{1,64}$/.test(id)) return json({ erro: 'Dados inválidos' }, 400);
    const atual = (await store.get(id, { type: 'json' })) || {};
    const manual = id.startsWith('m-') && atual.manual;
    if (body?.apagar) {
      if (!manual) return json({ erro: 'Só se podem apagar pedidos feitos à mão' }, 400);
      await store.delete(id);
      return json({ ok: true });
    }
    if ('dados' in body) {
      if (!manual) return json({ erro: 'Dados inválidos' }, 400);
      const dados = limparDados(body.dados);
      if (!dados.nome.trim()) return json({ erro: 'Falta o nome' }, 400);
      Object.assign(atual, dados);
    }

    // campos do ticket (só os que vierem no pedido)
    if ('estado' in body) {
      if (!ESTADOS.includes(body.estado)) return json({ erro: 'Dados inválidos' }, 400);
      atual.estado = body.estado;
    }
    if ('nota' in body) atual.nota = txt(body.nota, 1000);
    if ('notas' in body) atual.notas = limparNotas(body.notas);
    if ('checklist' in body) atual.checklist = limparChecklist(body.checklist);
    if ('local' in body) atual.local = txt(body.local, 300);
    if ('links' in body) atual.links = limparLinks(body.links);
    atual.atualizado = new Date().toISOString();
    await store.setJSON(id, atual);
    return json({ ok: true });
  }

  // pedidos feitos à mão (guardados só no Blobs)
  const { blobs } = await store.list({ prefix: 'm-' });
  const manuais = (await Promise.all(blobs.map(async b => {
    const x = await store.get(b.key, { type: 'json' });
    return x && x.manual ? vistaManual(b.key, x) : null;
  }))).filter(Boolean);

  const siteId = context?.site?.id || process.env.SITE_ID;
  const tokenNetlify = process.env.NETLIFY_API_TOKEN;
  if (!siteId || !tokenNetlify) return json({ pedidos: manuais, erro: 'Falta configurar NETLIFY_API_TOKEN' });

  const r = await fetch(`https://api.netlify.com/api/v1/sites/${siteId}/submissions?per_page=100`, {
    headers: { Authorization: `Bearer ${tokenNetlify}` }
  });
  if (!r.ok) return json({ pedidos: manuais, erro: 'Não foi possível ler os pedidos do formulário do site' });
  const subs = await r.json();

  const pedidos = await Promise.all(subs.map(async s => {
    const d = s.data || {};
    const extra = (await store.get(s.id, { type: 'json' })) || {};
    return {
      id: s.id,
      data_envio: s.created_at,
      nome: d.nome || s.name || '',
      entidade: d.entidade || '',
      email: d.email || s.email || '',
      telefone: d.telefone || '',
      espetaculo: d.espetaculo || '',
      data: d.data || '',
      publico: d.publico || '',
      mensagem: d.mensagem || '',
      estado: ESTADOS.includes(extra.estado) ? extra.estado : 'Novo',
      nota: extra.nota || '',
      notas: extra.notas || [],
      checklist: extra.checklist || [],
      local: extra.local || '',
      links: extra.links || []
    };
  }));
  return json({ pedidos: [...pedidos, ...manuais] });
};
