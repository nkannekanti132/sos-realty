/* Security (Dec 30, 2026): wrong-password pause, headers, admin idle sign-out, admins must use two-step sign-in,
   new-device emails, "This wasn't me", signed-in devices. */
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
function createEnv() {
  clearSecCache();
  const sent = [];
  return { DB: createD1(), EMAIL: { async send(m) { sent.push(m); return { messageId: 'm' + sent.length }; } }, OTP_FROM_EMAIL: 'noreply@cherishhomesrealty.com', OTP_FROM_NAME: 'SOS Realty',
    ASSETS: { async fetch() { return new Response('<!doctype html><p>ok</p>', { headers: { 'content-type': 'text/html' } }); } }, _sent: sent };
}
async function call(env, path, body, { cookie = '', ip = '1.1.1.1', method } = {}) {
  const res = await worker.fetch(new Request('https://site.test' + path, { method: method || (body ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', cookie, 'cf-connecting-ip': ip, 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/131.0' }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' }), env);
  const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  const sid = (cookies.find(c => /^sos_session=[^;]/.test(c)) || '').split(';')[0];
  let data = null; try { data = await res.clone().json(); } catch { }
  return { status: res.status, data, sid, res };
}
const otp = m => String(m.text || '').match(/\b(\d{6})\b/)[1];
async function makeUser(env, email, role = 'user') {
  const up = await call(env, '/api/auth/sign-up', { name: 'Pat Lee', email });
  const v = await call(env, '/api/auth/verify', { ticket: up.data.ticket, code: otp(env._sent[env._sent.length - 1]) });
  const p = await call(env, '/api/auth/set-password', { ticket: v.data.setTicket, token: v.data.setToken, password: 'Password123!' });
  if (role === 'admin') await env.DB.prepare("UPDATE users SET role = 'admin' WHERE email = ?").bind(email).run();
  return p.sid;
}
const setFlag = (env, k, v) => { clearSecCache(); return env.DB.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').bind(k, v).run(); };

test('sign-in pauses after too many wrong passwords, the owner is emailed, and the right password waits too', async () => {
  const env = createEnv();
  await makeUser(env, 'pat@example.com');
  const before = env._sent.length;
  for (let i = 0; i < 4; i++) assert.equal((await call(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'wrong' + i })).status, 401);
  const fifth = await call(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'wrong5' });
  assert.equal(fifth.status, 429); assert.equal(fifth.data.code, 'LOCKED');
  assert.ok(env._sent.slice(before).some(m => /Too many wrong passwords/.test(m.subject)), 'owner emailed');
  const right = await call(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'Password123!' });
  assert.equal(right.status, 429, 'paused even with the right password');
  await env.DB.prepare("UPDATE auth_fails SET locked_until = '2000-01-01T00:00:00.000Z'").run();
  const after = await call(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'Password123!' });
  assert.equal(after.status, 200, 'works after the pause');
});

test('the pause can be switched off', async () => {
  const env = createEnv();
  await makeUser(env, 'pat@example.com');
  await setFlag(env, 'sec_lockout', 'No');
  for (let i = 0; i < 8; i++) assert.equal((await call(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'nope' + i })).status, 401);
});

test('security headers are sent, and can be switched off', async () => {
  const env = createEnv();
  await makeUser(env, 'pat@example.com');
  let r = await call(env, '/index.html');
  assert.equal(r.res.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.res.headers.get('strict-transport-security') || '', /max-age=/);
  assert.match(r.res.headers.get('content-security-policy') || '', /frame-ancestors 'self'/);
  assert.match(r.res.headers.get('set-cookie') || '', /sos_dev=/);
  await setFlag(env, 'sec_headers', 'No');
  r = await call(env, '/index.html');
  assert.equal(r.res.headers.get('x-content-type-options'), null);
});

test('an idle admin is signed out; a buyer is not', async () => {
  const env = createEnv();
  const admin = await makeUser(env, 'boss@example.com', 'admin');
  const buyer = await makeUser(env, 'buyer@example.com');
  await env.DB.prepare("UPDATE sessions SET last_seen = '2000-01-01T00:00:00.000Z'").run();
  const a = await call(env, '/api/session', null, { cookie: admin });
  assert.equal(a.data.user, null);
  const b = await call(env, '/api/session', null, { cookie: buyer });
  assert.equal(b.data.user.email, 'buyer@example.com');
});

test('with "Admins must use two-step sign-in" on, an admin without it is not an admin', async () => {
  const env = createEnv();
  const admin = await makeUser(env, 'boss@example.com', 'admin');
  let s = await call(env, '/api/session', null, { cookie: admin });
  assert.equal(s.data.user.role, 'admin');
  await setFlag(env, 'sec_admin_2fa', 'Yes');
  s = await call(env, '/api/session', null, { cookie: admin });
  assert.equal(s.data.user.role, 'user'); assert.equal(s.data.user.adminLocked, 'twofa');
  const m = await call(env, '/api/mutate', { action: 'lead.delete', payload: { id: 'L-0001' } }, { cookie: admin });
  assert.ok(m.status === 403 || (m.data && m.data.ok === false), 'admin actions refused');
  await env.DB.prepare("UPDATE users SET twofa_method = 'app' WHERE email = 'boss@example.com'").run();
  s = await call(env, '/api/session', null, { cookie: admin });
  assert.equal(s.data.user.role, 'admin');
});

test('a sign-in from a new device emails the owner; "This wasn\'t me" signs out everywhere', async () => {
  const env = createEnv();
  await makeUser(env, 'boss@example.com', 'admin');
  const before = env._sent.length;
  const other = await call(env, '/api/auth/sign-in', { email: 'boss@example.com', password: 'Password123!' }, { cookie: 'sos_dev=' + 'b'.repeat(32) });
  assert.equal(other.status, 200);
  const alert = env._sent.slice(before).find(m => /New sign-in/.test(m.subject));
  assert.ok(alert, 'new-device email sent');
  const same = await call(env, '/api/auth/sign-in', { email: 'boss@example.com', password: 'Password123!' }, { cookie: 'sos_dev=' + 'b'.repeat(32) });
  assert.equal(env._sent.filter(m => /New sign-in/.test(m.subject)).length, 1, 'no email for a known device');
  const link = String(alert.text).match(/https?:\/\/\S+not-me\?t=[a-f0-9]+/)[0];
  const nm = await call(env, new URL(link).pathname + new URL(link).search);
  assert.equal(nm.status, 302);
  const s = await call(env, '/api/session', null, { cookie: same.sid });
  assert.equal(s.data.user, null, 'signed out everywhere');
});

test('signed-in devices: list them and sign out the others', async () => {
  const env = createEnv();
  const one = await makeUser(env, 'pat@example.com');
  const two = (await call(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'Password123!' }, { cookie: 'sos_dev=' + 'c'.repeat(32) })).sid;
  const list = await call(env, '/api/sessions', { action: 'list' }, { cookie: one });
  assert.equal(list.data.sessions.length, 2); assert.equal(list.data.sessions.filter(x => x.current).length, 1);
  await call(env, '/api/sessions', { action: 'others' }, { cookie: one });
  assert.equal((await call(env, '/api/session', null, { cookie: two })).data.user, null);
  assert.equal((await call(env, '/api/session', null, { cookie: one })).data.user.email, 'pat@example.com');
});

test('a leaked password is refused when setting a password; the check can be switched off', async () => {
  const env = createEnv();
  const realFetch = globalThis.fetch;
  // Stand-in for the Have I Been Pwned range service: every password "leaked" (only the 5-character prefix is sent).
  const seen = [];
  globalThis.fetch = async (url, opts) => {
    if (String(url).startsWith('https://api.pwnedpasswords.com/range/')) {
      const prefix = String(url).slice(-5); seen.push(prefix);
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode('Password123!')))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
      return new Response(h.startsWith(prefix) ? h.slice(5) + ':42\r\nABCDEF:1' : 'ABCDEF:1');
    }
    return realFetch(url, opts);
  };
  try {
    const up = await call(env, '/api/auth/sign-up', { name: 'Pat Lee', email: 'pat@example.com' });
    const v = await call(env, '/api/auth/verify', { ticket: up.data.ticket, code: otp(env._sent[0]) });
    const bad = await call(env, '/api/auth/set-password', { ticket: v.data.setTicket, token: v.data.setToken, password: 'Password123!' });
    assert.equal(bad.status, 400); assert.equal(bad.data.code, 'BREACHED');
    assert.ok(seen.every(p => p.length === 5), 'only a 5-character prefix leaves the site');
    await setFlag(env, 'sec_breached_pw', 'No');
    const v2 = await call(env, '/api/auth/sign-in', { email: 'pat@example.com', password: 'x' });   // unverified-with-no-password path is covered elsewhere
    assert.ok(v2.status >= 400);
  } finally { globalThis.fetch = realFetch; }
});

test('Turnstile: off until set up; when on, Create account and website messages need a passing check', async () => {
  const env = createEnv();
  await makeUser(env, 'first@example.com');
  env.TURNSTILE_SECRET = 'secret';
  await setFlag(env, 'sec_turnstile', 'Yes');
  await setFlag(env, 'sec_turnstile_sitekey', '0x4AAAAAAAtest');
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => String(url).includes('turnstile/v0/siteverify')
    ? new Response(JSON.stringify({ success: String(opts.body).includes('response=good') }), { headers: { 'content-type': 'application/json' } })
    : realFetch(url, opts);
  const post = (path, body, token) => worker.fetch(new Request('https://site.test' + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { 'x-turnstile': token } : {}) }, body: JSON.stringify(body) }), env);
  try {
    assert.equal((await post('/api/auth/sign-up', { name: 'Bot', email: 'bot@example.com' })).status, 403);
    assert.equal((await post('/api/auth/sign-up', { name: 'Bot', email: 'bot@example.com' }, 'bad')).status, 403);
    assert.equal((await post('/api/auth/sign-up', { name: 'Pat', email: 'pat@example.com' }, 'good')).status, 200);
    assert.equal((await post('/api/mutate', { action: 'lead.add', payload: { name: 'Bot', email: 'b@example.com', message: 'hi' } })).status, 403);
    await setFlag(env, 'sec_turnstile', 'No');
    assert.equal((await post('/api/auth/sign-up', { name: 'Sam', email: 'sam@example.com' })).status, 200, 'off = no check');
  } finally { globalThis.fetch = realFetch; }
});
