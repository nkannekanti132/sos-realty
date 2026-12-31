/* Agreements (Dec 30, 2026): Terms / Privacy acceptance is saved with a copy of each document. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { clearSecCache } from '../security.js';

function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  const wrap = (sql, params = []) => ({
    bind: (...a) => wrap(sql, a),
    async first(col) { const r = sqlite.prepare(sql).get(...params); return r ? (col ? r[col] : r) : null; },
    async all() { return { results: sqlite.prepare(sql).all(...params), success: true, meta: {} }; },
    async run() { const i = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes || 0), last_row_id: Number(i.lastInsertRowid || 0) } }; }
  });
  return { sqlite, prepare: sql => wrap(sql), async batch(st) { const o = []; sqlite.exec('BEGIN'); try { for (const s of st) o.push(await s.run()); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } return o; } };
}
const env = (() => { clearSecCache(); const sent = []; return { DB: createD1(), EMAIL: { async send(m) { sent.push(m); return { messageId: 'm' }; } }, OTP_FROM_EMAIL: 'noreply@cherishhomesrealty.com', OTP_FROM_NAME: 'SOS',
  ASSETS: { async fetch(req) { const p = new URL(req.url).pathname; return new Response(p === '/terms.html' ? '<!doctype html><h1>Terms v1</h1>' : p === '/privacy.html' ? '<!doctype html><h1>Privacy v1</h1>' : 'ok', { headers: { 'content-type': 'text/html' } }); } }, _sent: sent }; })();
async function call(path, body, cookie = '') {
  const res = await worker.fetch(new Request('https://site.test' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie, 'cf-connecting-ip': '9.9.9.9', 'user-agent': 'TestBrowser' }, body: body ? JSON.stringify(body) : undefined }), env);
  const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const sid = (cookies.find(c => /^sos_session=[^;]/.test(c)) || '').split(';')[0];
  return { status: res.status, res, sid, data: await res.clone().json().catch(() => null) };
}
const otp = m => String(m.text).match(/\b(\d{6})\b/)[1];

test('ticking "I agree" at Create account saves both documents; the owner and admins can see them', async () => {
  const up = await call('/api/auth/sign-up', { name: 'Pat Lee', email: 'pat@example.com', terms: true });
  const v = await call('/api/auth/verify', { ticket: up.data.ticket, code: otp(env._sent[0]) });
  const s = await call('/api/auth/set-password', { ticket: v.data.setTicket, token: v.data.setToken, password: 'Password123!' });
  const mine = await call('/api/agreements', { action: 'mine' }, s.sid);
  const kinds = mine.data.agreements.map(a => a.kind).sort();
  assert.deepEqual(kinds, ['privacy', 'terms']);
  assert.equal(mine.data.agreements[0].ip, undefined, 'the owner does not see network details');
  const doc = await call(mine.data.agreements.find(a => a.kind === 'terms').doc, null, s.sid);
  assert.equal(doc.status, 200); assert.match(await doc.res.text(), /Terms v1/);
  assert.match(doc.res.headers.get('content-security-policy') || '', /script-src 'none'/);
  // Another person cannot open it.
  const up2 = await call('/api/auth/sign-up', { name: 'Sam Roe', email: 'sam@example.com', terms: true });
  const v2 = await call('/api/auth/verify', { ticket: up2.data.ticket, code: otp(env._sent[env._sent.length - 1]) });
  const s2 = await call('/api/auth/set-password', { ticket: v2.data.setTicket, token: v2.data.setToken, password: 'Password456!' });
  const peek = await call(mine.data.agreements.find(a => a.kind === 'privacy').doc.replace(/privacy\/[a-f0-9]+/, 'privacy/' + 'f'.repeat(64)), null, s2.sid);
  assert.equal(peek.status, 404);
  // Admin view includes network details.
  await env.DB.prepare("UPDATE users SET role = 'admin' WHERE email = 'sam@example.com'").run();
  const pat = await env.DB.prepare("SELECT id FROM users WHERE email = 'pat@example.com'").first();
  const adm = await call('/api/agreements', { action: 'user', userId: pat.id }, s2.sid);
  assert.equal(adm.data.agreements.length, 2); assert.equal(adm.data.agreements[0].ip, '9.9.9.9');
  const devs = await call('/api/sessions', { action: 'admin-list', userId: pat.id }, s2.sid);
  assert.equal(devs.data.sessions.length, 1);
  await call('/api/sessions', { action: 'admin-signout', userId: pat.id }, s2.sid);
  assert.equal((await call('/api/session', null, s.sid)).data.user, null);
});
