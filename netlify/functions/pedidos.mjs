// Painel "Pedidos recebidos" (/admin/pedidos.html)
// GET  -> lista os pedidos do formulário (Netlify Forms) com o estado e a nota guardados
// POST -> { id, estado, nota } guarda o estado e a nota de um pedido
// Só funciona para quem entrou no painel (Netlify Identity: email e palavra-passe).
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

export default async (req, context) => {
  if (!['GET', 'POST'].includes(req.method)) return json({ erro: 'Método não permitido' }, 405);
  if (!(await autorizado(req, context))) return json({ erro: 'Sem acesso' }, 401);

  const store = getStore('pedidos');

  if (req.method === 'POST') {
    let body;
    try { body = await req.json(); } catch { return json({ erro: 'Pedido inválido' }, 400); }
    const id = String(body?.id ?? '').trim();
    const estado = String(body?.estado ?? '');
    const nota = String(body?.nota ?? '').slice(0, 1000);
    if (!/^[\w-]{1,64}$/.test(id) || !ESTADOS.includes(estado)) return json({ erro: 'Dados inválidos' }, 400);
    await store.setJSON(id, { estado, nota, atualizado: new Date().toISOString() });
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
      nota: extra.nota || ''
    };
  }));
  return json({ pedidos });
};
