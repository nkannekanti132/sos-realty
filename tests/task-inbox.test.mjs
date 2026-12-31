/* Task inbox (Dec 31, 2026): forwarded emails and the Share menu become tasks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { parseEmail, forwardedFrom, cleanSubject } from '../task-inbox.js';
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
function makeEnv() {
  clearSecCache();
  const sent = [], r2 = new Map();
  return { DB: createD1(), EMAIL: { async send(m) { sent.push(m); return { messageId: 'm' }; } }, OTP_FROM_EMAIL: 'noreply@cherishhomesrealty.com', OTP_FROM_NAME: 'SOS',
    BACKUPS: { async put(k, v, o) { r2.set(k, { v, o }); }, async get(k) { return r2.has(k) ? { body: r2.get(k).v, httpMetadata: r2.get(k).o.httpMetadata } : null; } },
    ASSETS: { async fetch() { return new Response('<!doctype html>ok', { headers: { 'content-type': 'text/html' } }); } }, _sent: sent, _r2: r2 };
}
async function call(env, path, body, cookie = '', headers = {}) {
  const res = await worker.fetch(new Request('https://site.test' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' }), env);
  const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return { status: res.status, res, sid: (cookies.find(c => /^sos_session=[^;]/.test(c)) || '').split(';')[0], data: await res.clone().json().catch(() => null) };
}
const otp = m => String(m.text).match(/\b(\d{6})\b/)[1];
async function admin(env, email) {
  const up = await call(env, '/api/auth/sign-up', { name: 'Janardhan Vangala', email });
  const v = await call(env, '/api/auth/verify', { ticket: up.data.ticket, code: otp(env._sent[env._sent.length - 1]) });
  const p = await call(env, '/api/auth/set-password', { ticket: v.data.setTicket, token: v.data.setToken, password: 'Password123!' });
  await env.DB.prepare("UPDATE users SET role = 'admin' WHERE email = ?").bind(email).run();
  return p.sid;
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const bigPng = Buffer.concat([PNG, Buffer.alloc(400)]);
function gmailForward({ from = 'Janardhan <boss@example.com>', auth = 'mx.cloudflare.net; dkim=pass header.d=example.com; spf=pass; dmarc=pass' } = {}) {
  return [
    `Authentication-Results: ${auth}`, `From: ${from}`, 'To: tasks@cherishhomesrealty.com', 'Subject: =?UTF-8?B?RndkOiBDYWxsIGJhY2sgYWJvdXQgcmVmaSDinJM=?=',
    'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="b1"', '',
    '--b1', 'Content-Type: multipart/alternative; boundary="b2"', '',
    '--b2', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: quoted-printable', '',
    'Please call her back.', '', '---------- Forwarded message ---------', 'From: Shashi Kabra <client@example.com>', 'Date: Tue, Dec 30, 2026', 'Subject: Refi',
    '', 'Hi, can we talk about refinancing? Rate 6.5=25 is too high.', '',
    '--b2', 'Content-Type: text/html; charset="UTF-8"', '', '<div>Please call her back.</div>', '--b2--',
    '--b1', 'Content-Type: image/png; name="shot.png"', 'Content-Disposition: attachment; filename="shot.png"', 'Content-Transfer-Encoding: base64', '',
    bigPng.toString('base64').replace(/(.{76})/g, '$1\r\n'), '--b1--', ''].join('\r\n');
}
function message(raw, envelope = 'boss@example.com') {
  const bytes = new TextEncoder().encode(raw);
  const head = raw.split('\r\n\r\n')[0];
  const h = new Map(); for (const l of head.split('\r\n')) { const i = l.indexOf(':'); if (i > 0) h.set(l.slice(0, i).toLowerCase(), l.slice(i + 1).trim()); }
  const m = { from: envelope, to: 'tasks@cherishhomesrealty.com', rawSize: bytes.length, headers: { get: k => h.get(String(k).toLowerCase()) || null }, raw: new Response(bytes).body, rejected: null, setReject(r) { this.rejected = r; } };
  return m;
}

test('the email reader handles encoded subjects, quoted-printable text and attached pictures', () => {
  const mail = parseEmail(new TextEncoder().encode(gmailForward()));
  assert.equal(cleanSubject(mail.subject), 'Call back about refi ✓');
  assert.match(mail.text, /Rate 6\.5% is too high/);
  assert.equal(forwardedFrom(mail.text), 'client@example.com');
  assert.equal(mail.attachments.length, 1); assert.equal(mail.attachments[0].type, 'image/png');
  assert.equal(mail.attachments[0].bytes[0], 0x89);
});

test('a forwarded email from an admin becomes a task, linked to the contact, with the picture and a reply', async () => {
  const env = makeEnv();
  await admin(env, 'boss@example.com');
  await env.DB.prepare("INSERT INTO leads (id, name, email, status, submitted_at) VALUES ('L-0061', 'Shashi Kabra', 'client@example.com', 'Closed', '2026-01-01')").run().catch(e => { throw e; });
  const m = message(gmailForward());
  await worker.email(m, env, {});
  assert.equal(m.rejected, null);
  const t = await env.DB.prepare('SELECT * FROM tasks ORDER BY created_at DESC LIMIT 1').first();
  assert.equal(t.task, 'Call back about refi ✓'); assert.equal(t.lead_id, 'L-0061'); assert.equal(t.owner, 'Janardhan Vangala');
  assert.match(t.description, /<img src="\/api\/task-image\/TI-/); assert.match(t.description, /Please call her back/);
  assert.equal(env._r2.size, 1);
  assert.ok(env._sent.some(x => /^Task created:/.test(x.subject)));
});

test('emails from other senders, or that fail the mail checks, are refused', async () => {
  const env = makeEnv();
  await admin(env, 'boss@example.com');
  const before = (await env.DB.prepare('SELECT COUNT(*) AS n FROM tasks').first()).n;
  const stranger = message(gmailForward({ from: 'Someone <x@evil.test>' }), 'x@evil.test');
  await worker.email(stranger, env, {});
  assert.ok(stranger.rejected);
  const forged = message(gmailForward({ auth: 'mx.cloudflare.net; dkim=none; spf=fail; dmarc=fail' }));
  await worker.email(forged, env, {});
  assert.ok(forged.rejected);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM tasks').first()).n, before, 'no task made');
});

test('an extra sender from Configurations is accepted', async () => {
  const env = makeEnv();
  await admin(env, 'boss@example.com');
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('task_email_senders', 'me@gmail.test')").run();
  const m = message(gmailForward({ from: 'Me <me@gmail.test>' }), 'me@gmail.test');
  await worker.email(m, env, {});
  assert.equal(m.rejected, null);
});

test('Share / Shortcut: a private key adds a task; a revoked key or no key does not', async () => {
  const env = makeEnv();
  const sid = await admin(env, 'boss@example.com');
  const key = await call(env, '/api/task-tokens', { action: 'create', label: 'My iPhone' }, sid);
  assert.match(key.data.token, /^cht_[a-f0-9]{40}$/);
  const none = await call(env, '/api/task-inbox', { text: 'x' });
  assert.equal(none.status, 401);
  const ok = await call(env, '/api/task-inbox', { text: 'Send Vidya the rate sheet\nShe asked on WhatsApp', due: '2027-01-05', source: 'WhatsApp', image: 'data:image/png;base64,' + bigPng.toString('base64') }, '', { authorization: 'Bearer ' + key.data.token });
  assert.equal(ok.status, 200);
  const t = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(ok.data.id).first();
  assert.equal(t.task, 'Send Vidya the rate sheet'); assert.equal(t.due_date, '2027-01-05'); assert.match(t.description, /WhatsApp/); assert.match(t.description, /<img src=/);
  const list = await call(env, '/api/task-tokens', { action: 'list' }, sid);
  assert.equal(list.data.keys.length, 1); assert.equal(list.data.keys[0].token, undefined, 'keys are never shown again');
  await call(env, '/api/task-tokens', { action: 'revoke', id: key.data.id }, sid);
  assert.equal((await call(env, '/api/task-inbox', { text: 'y' }, '', { authorization: 'Bearer ' + key.data.token })).status, 401);
});

test('Android Share menu: /share-task opens a new task with the shared text', async () => {
  const env = makeEnv();
  const r = await call(env, '/share-task?title=Hello&text=Call%20Neeraj');
  assert.equal(r.status, 302);
  assert.match(r.res.headers.get('location'), /share_text=Call\+Neeraj.*#studio\/admin\/tasks/);
  const man = await (await worker.fetch(new Request('https://site.test/app.webmanifest'), env)).json();
  assert.equal(man.share_target.action, '/share-task');
});
