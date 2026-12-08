// Login do painel (/admin) com "utilizador" e palavra-passe.
// POST { utilizador, palavra_passe }
//   utilizador "admin" -> usa o email da conta partilhada (variável ADMIN_EMAIL no Netlify)
//   utilizador com "@"  -> usa esse email (outras pessoas convidadas)
// Pede a sessão ao Netlify Identity do próprio site e devolve-a tal como vem.
// A palavra-passe é a que a pessoa escolheu ao aceitar o convite do Netlify Identity.
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
});
const ERRO = 'Utilizador ou palavra-passe errados';
const espera = ms => new Promise(r => setTimeout(r, ms));

// Limite simples de tentativas falhadas por IP (memória da função; recomeça quando a função reinicia)
const falhas = new Map();
const JANELA = 15 * 60 * 1000, MAX_FALHAS = 10;
function bloqueado(ip) {
  const f = falhas.get(ip);
  if (!f) return false;
  if (Date.now() - f.inicio > JANELA) { falhas.delete(ip); return false; }
  return f.n >= MAX_FALHAS;
}
function registarFalha(ip) {
  const f = falhas.get(ip);
  if (!f || Date.now() - f.inicio > JANELA) falhas.set(ip, { n: 1, inicio: Date.now() });
  else f.n++;
}

export default async (req, context) => {
  if (req.method !== 'POST') return json({ erro: 'Método não permitido' }, 405);
  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || '?';
  if (bloqueado(ip)) return json({ erro: 'Demasiadas tentativas. Tenta outra vez daqui a 15 minutos.' }, 429);

  let body;
  try { body = await req.json(); } catch { return json({ erro: 'Pedido inválido' }, 400); }
  const utilizador = String(body?.utilizador ?? '').trim().toLowerCase().slice(0, 200);
  const palavra = String(body?.palavra_passe ?? '').slice(0, 200);

  let email = '';
  if (utilizador === 'admin') email = (process.env.ADMIN_EMAIL || '').trim();
  else if (utilizador.includes('@')) email = utilizador;
  if (utilizador === 'admin' && !email) return json({ erro: 'Falta configurar ADMIN_EMAIL no Netlify' }, 500);

  if (!email || !palavra) { registarFalha(ip); await espera(1000); return json({ erro: ERRO }, 401); }

  const origem = new URL(req.url).origin;
  const r = await fetch(`${origem}/.netlify/identity/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'password', username: email, password: palavra }).toString()
  }).catch(() => null);

  if (!r || !r.ok) { registarFalha(ip); await espera(1000); return json({ erro: ERRO }, 401); }
  const token = await r.json().catch(() => null);
  if (!token || !token.access_token) return json({ erro: ERRO }, 401);
  falhas.delete(ip);
  return json(token);
};
