// Painel "Pedidos recebidos" (separador #pedidos do painel /admin)
// GET                    -> lista os pedidos do formulário (Netlify Forms) com o "ticket" guardado de cada um
// POST { id, ...campos } -> guarda campos do ticket: estado, notas, checklist, local, links (fotos/documentos)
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
    const id = String(body?.id ?? '').trim();
    if (!/^[\w-]{1,64}$/.test(id)) return json({ erro: 'Dados inválidos' }, 400);
    const atual = (await store.get(id, { type: 'json' })) || {};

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

  const siteId = context?.site?.id || process.env.SITE_ID;
  const tokenNetlify = process.env.NETLIFY_API_TOKEN;
  if (!siteId || !tokenNetlify) return json({ erro: 'Falta configurar NETLIFY_API_TOKEN' }, 500);

  const r = await fetch(`https://api.netlify.com/api/v1/sites/${siteId}/submissions?per_page=100`, {
    headers: { Authorization: `Bearer ${tokenNetlify}` }
  });
  if (!r.ok) return json({ erro: 'Não foi possível ler os pedidos do Netlify' }, 502);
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
  return json({ pedidos });
};
