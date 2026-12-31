/* Agreements (Dec 30, 2026): one place for everything a person has agreed to.
   - Terms of use and Privacy policy accepted at Create account: saved here (user_agreements) with the time,
     network address, browser and an exact copy of each document as it read then (agreement_texts, by its SHA-256).
   - Also listed (already saved elsewhere): Investor Access Agreement signatures (investor_agreements, full text),
     newsletter consent (nl_subscribers) and "OK to contact me" on website forms (a note on the CRM contact).
   POST /api/agreements { action: 'mine' } → the signed-in person's list
                        { action: 'user', userId } → one user's list (admins)
   GET  /api/agreements/doc/<kind>/<id> → a copy of one document (the owner or an admin). */

export const AGREEMENTS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS user_agreements (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, email TEXT, kind TEXT NOT NULL, version TEXT NOT NULL,
    accepted_at TEXT NOT NULL, ip TEXT, user_agent TEXT, source TEXT)`,
  'CREATE INDEX IF NOT EXISTS user_agreements_user ON user_agreements (user_id, accepted_at)',
  `CREATE TABLE IF NOT EXISTS agreement_texts (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT, body TEXT NOT NULL, first_seen TEXT NOT NULL)`
];
const DOCS = { terms: { path: '/terms.html', title: 'Terms of use' }, privacy: { path: '/privacy.html', title: 'Privacy policy' } };
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const made = new WeakSet();
export async function agreementsMigrate(env) {
  if (made.has(env.DB)) return;
  for (const q of AGREEMENTS_SCHEMA) await env.DB.prepare(q).run().catch(() => {});
  made.add(env.DB);
}

/* The document as served right now (brand names already filled in). */
async function currentDoc(env, request, kind) {
  const d = DOCS[kind];
  let body = '';
  try {
    const r = await env.ASSETS.fetch(new Request(new URL(d.path, request.url).toString()));
    if (r.ok) body = await r.text();
  } catch { body = ''; }
  if (!body) body = `(${d.title}: the page could not be read when this was recorded.)`;
  const hash = await sha256(body);
  await env.DB.prepare('INSERT OR IGNORE INTO agreement_texts (hash, kind, title, body, first_seen) VALUES (?, ?, ?, ?, ?)').bind(hash, kind, d.title, body, new Date().toISOString()).run().catch(() => {});
  return { hash, title: d.title };
}

/* Called when someone ticks "I agree to the Terms of use and Privacy policy" at Create account. */
export async function recordTermsAcceptance(env, request, user, source = 'Create account') {
  await agreementsMigrate(env);
  const ip = request.headers.get('cf-connecting-ip') || '', ua = String(request.headers.get('user-agent') || '').slice(0, 300), at = new Date().toISOString();
  for (const kind of ['terms', 'privacy']) {
    const doc = await currentDoc(env, request, kind);
    await env.DB.prepare('INSERT INTO user_agreements (id, user_id, email, kind, version, accepted_at, ip, user_agent, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind('UA-' + crypto.randomUUID(), user.id, String(user.email || '').toLowerCase(), kind, doc.hash, at, ip, ua, source).run();
  }
}

/* Everything one person has agreed to, newest first. */
export async function agreementsFor(env, user, { admin = false } = {}) {
  await agreementsMigrate(env);
  const out = [], email = String(user.email || '').toLowerCase();
  const q = async (sql, ...b) => { try { return (await env.DB.prepare(sql).bind(...b).all()).results || []; } catch { return []; } };
  for (const r of await q('SELECT * FROM user_agreements WHERE user_id = ? ORDER BY accepted_at DESC', user.id))
    out.push({ kind: r.kind, title: (DOCS[r.kind] || {}).title || r.kind, at: r.accepted_at, how: `Ticked "I agree" · ${r.source || 'Create account'}`, version: r.version.slice(0, 10), doc: `/api/agreements/doc/${r.kind}/${r.version}`, ...(admin ? { ip: r.ip || '', browser: r.user_agent || '' } : {}) });
  for (const r of await q('SELECT * FROM investor_agreements WHERE user_id = ? ORDER BY accepted_at DESC', user.id))
    out.push({ kind: 'investor', title: 'Investor Access Agreement', at: r.accepted_at, how: `Signed as "${r.signed_name}"${r.revoked_at ? ` · access withdrawn ${String(r.revoked_at).slice(0, 10)}` : ''}`, version: r.version, doc: `/api/agreements/doc/investor/${r.id}`, ...(admin ? { ip: r.ip || '', browser: r.user_agent || '' } : {}) });
  for (const r of await q('SELECT * FROM nl_subscribers WHERE user_id = ? OR lower(email) = ? ORDER BY consent_at DESC', user.id, email))
    out.push({ kind: 'newsletter', title: 'Newsletter consent', at: r.consent_at || r.created_at, how: `${r.frequency || ''} emails · ${r.status || ''}`.trim(), text: r.consent_text || '', ...(admin ? { ip: r.consent_ip || '' } : {}) });
  if (email) for (const r of await q("SELECT n.body, n.created_at FROM lead_notes n JOIN leads l ON l.id = n.lead_id WHERE lower(l.email) = ? AND n.body LIKE 'Agreed to be contacted%' ORDER BY n.created_at DESC LIMIT 20", email))
    out.push({ kind: 'contact', title: 'OK to contact (website form)', at: r.created_at, how: 'Ticked on a website message form', text: admin ? r.body : String(r.body).replace(/, IP [^)\s]+/, '') });
  out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return out;
}

export async function agreementsRoute(env, request, url, user) {
  if (!user) return json({ ok: false, error: 'Sign in first.' }, 401);
  const admin = user.role === 'admin';
  const m = url.pathname.match(/^\/api\/agreements\/doc\/(terms|privacy|investor)\/([A-Za-z0-9-]{8,80})$/);
  if (request.method === 'GET' && m) {
    const [, kind, id] = m;
    let title = '', body = '', isHtml = false;
    if (kind === 'investor') {
      const r = await env.DB.prepare('SELECT * FROM investor_agreements WHERE id = ?').bind(id).first().catch(() => null);
      if (!r || (!admin && r.user_id !== user.id)) return new Response('Not found', { status: 404 });
      title = 'Investor Access Agreement'; body = `${r.agreement_text || ''}\n\nSigned as: ${r.signed_name}\nDate: ${r.accepted_at}\nVersion: ${r.version}`;
    } else {
      await agreementsMigrate(env);
      const owns = admin || await env.DB.prepare('SELECT 1 AS k FROM user_agreements WHERE user_id = ? AND kind = ? AND version = ?').bind(user.id, kind, id).first().catch(() => null);
      const r = owns ? await env.DB.prepare('SELECT * FROM agreement_texts WHERE hash = ?').bind(id).first().catch(() => null) : null;
      if (!r) return new Response('Not found', { status: 404 });
      title = r.title; body = r.body; isHtml = /^\s*<!doctype html|<html/i.test(body);
    }
    const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
    // Shown exactly as it was, in a locked-down page (no scripts run).
    if (isHtml) return new Response(body, { headers: { ...headers, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'self' 'unsafe-inline'; script-src 'none'; frame-ancestors 'self'" } });
    return new Response(`${title}\n${'='.repeat(title.length)}\n\n${body}`, { headers: { ...headers, 'content-type': 'text/plain; charset=utf-8' } });
  }
  if (request.method !== 'POST') return json({ ok: false, error: 'Not found.' }, 404);
  const p = await request.json().catch(() => ({}));
  if (p.action === 'user') {
    if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const u = await env.DB.prepare('SELECT id, email, name FROM users WHERE id = ?').bind(Number(p.userId)).first();
    if (!u) return json({ ok: false, error: 'That user no longer exists.' }, 404);
    return json({ ok: true, agreements: await agreementsFor(env, u, { admin: true }) });
  }
  return json({ ok: true, agreements: await agreementsFor(env, user) });
}
