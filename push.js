import { labelTitle } from './email-label.js';
/**
 * Phone notifications for admins (Dec 22, 2026), sent with the Web Push standard to the installed admin app.
 *
 * Keys: the VAPID key pair is made by the server the first time it's needed and kept in push_keys (one pair per
 * database, so QA and Production each have their own). push_keys is left out of backups. If a VAPID_PRIVATE_JWK
 * secret is ever set in Cloudflare, it is used instead.
 * Messages are encrypted for each phone (RFC 8291, aes128gcm) and signed (RFC 8292, VAPID), using Web Crypto only.
 *
 * What's sent (each admin picks which in Account → Notifications):
 *   feedback  a buyer answered on a home (Love it / Watch / Request a showing / Not for me)
 *   leads     a new contact arrived from the website
 *   tasks     7 AM Las Vegas time: tasks due today and overdue
 *   showings  a reminder about an hour before each scheduled showing
 */
export const PUSH_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
    prefs TEXT, device TEXT, created_at TEXT NOT NULL, last_ok TEXT, fails INTEGER NOT NULL DEFAULT 0)`,
  'CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs (user_id)',
  'CREATE TABLE IF NOT EXISTS push_keys (id TEXT PRIMARY KEY, public_key TEXT NOT NULL, private_jwk TEXT NOT NULL, created_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_sent (key TEXT PRIMARY KEY, sent_at TEXT NOT NULL)'
];
export const PUSH_BACKUP_SKIP = ['push_keys', 'push_subs', 'push_sent'];
export const PUSH_KINDS = ['feedback', 'leads', 'tasks', 'showings'];

const enc = new TextEncoder();
const b64u = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = str => { const s = atob(String(str).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(str).length + 3) % 4)); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

/* ---------- Keys ---------- */
let keyCache = null;
export async function vapidKeys(env) {
  if (keyCache && keyCache.db === env.DB) return keyCache;
  let pub, jwk;
  if (env.VAPID_PRIVATE_JWK) {
    jwk = JSON.parse(env.VAPID_PRIVATE_JWK);
    pub = b64u(concat(new Uint8Array([4]), unb64u(jwk.x), unb64u(jwk.y)));
  } else {
    const row = await env.DB.prepare("SELECT public_key, private_jwk FROM push_keys WHERE id = 'vapid'").first();
    if (row) { pub = row.public_key; jwk = JSON.parse(row.private_jwk); }
    else {
      const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
      pub = b64u(await crypto.subtle.exportKey('raw', kp.publicKey));
      await env.DB.prepare("INSERT OR IGNORE INTO push_keys (id, public_key, private_jwk, created_at) VALUES ('vapid', ?, ?, ?)").bind(pub, JSON.stringify(jwk), new Date().toISOString()).run();
      const again = await env.DB.prepare("SELECT public_key, private_jwk FROM push_keys WHERE id = 'vapid'").first();
      pub = again.public_key; jwk = JSON.parse(again.private_jwk);
    }
  }
  const signKey = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  keyCache = { db: env.DB, publicKey: pub, signKey };
  return keyCache;
}

async function vapidAuth(env, endpoint) {
  const k = await vapidKeys(env);
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.PUSH_CONTACT || 'https://cherishhomesrealty.com' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.signKey, enc.encode(head + '.' + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${k.publicKey}`;
}

/* ---------- RFC 8291 payload encryption (aes128gcm) ---------- */
const hkdf = async (salt, ikm, info, bytes) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info },
  await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bytes * 8));
export async function encryptPayload(p256dh, authSecret, plaintext, testKeys) {
  const uaPub = unb64u(p256dh), auth = unb64u(authSecret);
  const as = testKeys || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, shared, concat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(enc.encode(plaintext), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // record size 4096
  return concat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

/* Send one message to one phone. Gone subscriptions (404/410) are removed. */
async function sendOne(env, sub, msg, fetchImpl) {
  msg = { ...msg, title: labelTitle(env, msg.title) };
  const body = await encryptPayload(sub.p256dh, sub.auth, JSON.stringify(msg));
  const res = await (fetchImpl || fetch)(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidAuth(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: msg.urgent ? 'high' : 'normal', ...(msg.topic ? { Topic: msg.topic } : {}) },
    body
  }).catch(e => ({ ok: false, status: 0, err: e }));
  const now = new Date().toISOString();
  if (res.ok) await env.DB.prepare('UPDATE push_subs SET last_ok = ?, fails = 0 WHERE endpoint = ?').bind(now, sub.endpoint).run();
  else if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).run();
  else await env.DB.prepare('UPDATE push_subs SET fails = fails + 1 WHERE endpoint = ?').bind(sub.endpoint).run();
  return res.ok;
}

/* Send to every admin phone that has this kind turned on. msg: { title, body, url, tag }. */
export async function notifyAdmins(env, kind, msg, opts = {}) {
  try {
    const subs = (await env.DB.prepare(`SELECT s.* FROM push_subs s JOIN users u ON CAST(u.id AS TEXT) = s.user_id WHERE u.role = 'admin' AND s.fails < 10`).all()).results;
    let n = 0;
    for (const s of subs) {
      let prefs = {}; try { prefs = JSON.parse(s.prefs || '{}'); } catch { }
      if (prefs[kind] === false) continue;
      if (await sendOne(env, s, { ...msg, kind }, opts.fetch)) n++;
    }
    return n;
  } catch (e) { console.log('push', e && e.message); return 0; }
}

/* Once only: a key in push_sent (e.g. "tasks:2026-12-23"). Returns false if it was already sent. */
async function once(env, key) {
  const r = await env.DB.prepare('INSERT OR IGNORE INTO push_sent (key, sent_at) VALUES (?, ?)').bind(key, new Date().toISOString()).run();
  return !!(r.meta && r.meta.changes);
}
/* Las Vegas local date and time now. */
function lvNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, stamp: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}` };
}
const lvPlus = mins => lvNow(new Date(Date.now() + mins * 60000)).stamp;
const time12 = s => { const m = /T(\d{2}):(\d{2})/.exec(s || ''); if (!m) return ''; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`; };

/* Every 15 minutes: showing reminders (about an hour ahead) and, at 7 AM, the day's tasks. */
export async function runPushSchedule(env) {
  const now = lvNow();
  // Showings starting in the next 45–75 minutes.
  const from = lvPlus(45), to = lvPlus(75);
  const rows = (await env.DB.prepare(`SELECT h.id, h.address, h.city, h.showing_at, l.first_name, l.last_name, l.name, l.id AS lead_id FROM client_homes h JOIN leads l ON l.id = h.lead_id
    WHERE h.stage = 'Showing scheduled' AND h.showing_at >= ? AND h.showing_at <= ?`).bind(from, to).all().catch(() => ({ results: [] }))).results;
  for (const r of rows) {
    if (!(await once(env, `showing:${r.id}:${r.showing_at}`))) continue;
    const who = [r.first_name, r.last_name].filter(Boolean).join(' ') || r.name || 'Buyer';
    await notifyAdmins(env, 'showings', { title: `Showing at ${time12(r.showing_at)}`, body: `${r.address}${r.city ? ', ' + r.city : ''} with ${who}`, url: '/?app=admin&go=showings#studio/admin', tag: 'showing-' + r.id, urgent: true });
  }
  // 7 AM: tasks due today and overdue.
  if (now.hm >= '07:00' && now.hm < '08:00' && await once(env, 'tasks:' + now.day)) {
    const t = await env.DB.prepare(`SELECT SUM(due_date = ?) AS today, SUM(due_date < ?) AS late, SUM(due_date = ? AND priority = '1') AS p1 FROM tasks WHERE status <> 'Done' AND due_date IS NOT NULL AND due_date <> ''`).bind(now.day, now.day, now.day).first().catch(() => null);
    const today = Number(t && t.today) || 0, late = Number(t && t.late) || 0, p1 = Number(t && t.p1) || 0;
    if (today || late) await notifyAdmins(env, 'tasks', { title: `${today} task${today === 1 ? '' : 's'} due today`, body: [p1 ? `${p1} priority 1` : '', late ? `${late} overdue` : ''].filter(Boolean).join(' · ') || 'Tap to see them.', url: '/?app=admin&go=tasks#studio/admin', tag: 'tasks-' + now.day });
  }
  // Keep push_sent small.
  await env.DB.prepare("DELETE FROM push_sent WHERE sent_at < ?").bind(new Date(Date.now() - 14 * 864e5).toISOString()).run().catch(() => null);
}

/* ---------- Actions: push.key, push.subscribe, push.prefs, push.unsubscribe, push.test, push.status ---------- */
export async function pushAction(env, ctx, action, payload) {
  if (!/^push\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  payload = payload || {};
  const uid = String(ctx.user.id), now = new Date().toISOString();
  if (action === 'push.key') return json({ ok: true, publicKey: (await vapidKeys(env)).publicKey });
  if (action === 'push.status') {
    const rows = (await env.DB.prepare('SELECT endpoint, prefs, device, created_at, last_ok FROM push_subs WHERE user_id = ? ORDER BY created_at').bind(uid).all()).results;
    return json({ ok: true, devices: rows.map(r => ({ endpoint: r.endpoint, device: r.device || '', since: r.created_at, lastOk: r.last_ok || '', prefs: JSON.parse(r.prefs || '{}') })) });
  }
  const sub = payload.subscription || {};
  const endpoint = String(sub.endpoint || payload.endpoint || '').slice(0, 1000);
  if (action === 'push.unsubscribe') {
    await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(endpoint, uid).run();
    return json({ ok: true });
  }
  const prefs = {}; for (const k of PUSH_KINDS) prefs[k] = !(payload.prefs && payload.prefs[k] === false);
  if (action === 'push.subscribe') {
    if (!/^https:\/\//.test(endpoint) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return json({ ok: false, error: 'This browser did not give a notification address. Open the app from the home screen and try again.' }, 400);
    await env.DB.prepare(`INSERT INTO push_subs (endpoint, user_id, p256dh, auth, prefs, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, prefs = excluded.prefs, device = excluded.device, fails = 0`)
      .bind(endpoint, uid, String(sub.keys.p256dh).slice(0, 200), String(sub.keys.auth).slice(0, 100), JSON.stringify(prefs), String(payload.device || '').slice(0, 120), now).run();
    return json({ ok: true });
  }
  if (action === 'push.prefs') {
    await env.DB.prepare('UPDATE push_subs SET prefs = ? WHERE endpoint = ? AND user_id = ?').bind(JSON.stringify(prefs), endpoint, uid).run();
    return json({ ok: true });
  }
  if (action === 'push.test') {
    const row = await env.DB.prepare('SELECT * FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(endpoint, uid).first();
    if (!row) return json({ ok: false, error: 'Turn on notifications on this phone first.' }, 400);
    const ok = await sendOne(env, row, { title: 'Notifications are on ✓', body: 'This is how alerts from SOS Admin will look.', url: '/?app=admin#studio/admin', tag: 'test', kind: 'test' });
    return ok ? json({ ok: true }) : json({ ok: false, error: 'The test could not be delivered. Turn notifications off and on again.' }, 502);
  }
  return json({ ok: false, error: 'Unknown notifications action.' }, 400);
}
