/* Email first (Dec 30, 2026): sign-up asks for no password; the email code comes first, then the password. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';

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
function createEnv() {
  const sent = [];
  return { DB: createD1(), EMAIL: { async send(m) { sent.push(m); return { messageId: 'm' + sent.length }; } }, OTP_FROM_EMAIL: 'noreply@cherishhomesrealty.com', OTP_FROM_NAME: 'SOS Realty',
    ASSETS: { async fetch() { return new Response('ok'); } }, _sent: sent };
}
async function api(env, path, body) {
  const res = await worker.fetch(new Request('https://cherishhomesrealty.com' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env);
  const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  return { status: res.status, data: await res.json(), session: cookies.some(c => /^sos_session=[^;]/.test(c) && !/^sos_session=;/.test(c)) };
}
const otp = m => String(m.text || '').match(/\b(\d{6})\b/)[1];

test('sign-up without a password: email code first, then choose the password, then signed in', async () => {
  const env = createEnv();
  const up = await api(env, '/api/auth/sign-up', { name: 'Pat Lee', email: 'pat@example.com', phone: '' });
  assert.equal(up.status, 200); assert.equal(up.data.needCode, true); assert.equal(up.session, false);
  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind('pat@example.com').first();
  assert.equal(row.password_hash, null); assert.equal(row.email_verified, 0);

  const v = await api(env, '/api/auth/verify', { ticket: up.data.ticket, code: otp(env._sent[0]) });
  assert.equal(v.status, 200); assert.equal(v.data.needPassword, true); assert.equal(v.session, false, 'no session before the password is set');
  assert.ok(v.data.setTicket && v.data.setToken);

  const weak = await api(env, '/api/auth/set-password', { ticket: v.data.setTicket, token: v.data.setToken, password: 'short' });
  assert.equal(weak.status, 400);
  const bad = await api(env, '/api/auth/set-password', { ticket: v.data.setTicket, token: 'wrong', password: 'Password123!' });
  assert.equal(bad.status, 400); assert.equal(bad.session, false);

  const ok = await api(env, '/api/auth/set-password', { ticket: v.data.setTicket, token: v.data.setToken, password: 'Password123!' });
  assert.equal(ok.status, 200); assert.equal(ok.session, true); assert.equal(ok.data.user.email, 'pat@example.com');

  const again = await api(env, '/api/auth/set-password', { ticket: v.data.setTicket, token: v.data.setToken, password: 'Other12345!' });
  assert.equal(again.status, 400, 'the pass works once');
  const signIn = await api(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'Password123!' });
  assert.equal(signIn.status, 200); assert.equal(signIn.session, true);
});

test('a verified account cannot be taken over by starting sign-up again', async () => {
  const env = createEnv();
  const up = await api(env, '/api/auth/sign-up', { name: 'Pat Lee', email: 'pat@example.com' });
  const v = await api(env, '/api/auth/verify', { ticket: up.data.ticket, code: otp(env._sent[0]) });
  await api(env, '/api/auth/set-password', { ticket: v.data.setTicket, token: v.data.setToken, password: 'Password123!' });
  const sends = env._sent.length;
  const again = await api(env, '/api/auth/sign-up', { name: 'Someone', email: 'pat@example.com' });
  assert.equal(again.status, 409); assert.equal(again.data.code, 'ACCOUNT_EXISTS'); assert.equal(env._sent.length, sends, 'no code is emailed');
});

test('sign-up started but never finished: signing in sends the code again and leads to the password step', async () => {
  const env = createEnv();
  await api(env, '/api/auth/sign-up', { name: 'Pat Lee', email: 'pat@example.com' });
  const si = await api(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'anything' });
  assert.equal(si.status, 403); assert.equal(si.data.needCode, true); assert.equal(si.session, false);
});
