/* Security (Dec 30, 2026). Every protection here can be switched off in Admin → Configurations → Security.
   - Wrong-password limits per email and per network, with an email to the account owner (auth_fails).
   - Browser security headers on every response.
   - Admins must use two-step sign-in (optional), and admins are signed out after inactivity.
   - Signed-in devices: a device cookie (sos_dev), the devices each account has used (user_devices), an email about
     a sign-in from a new device with a "This wasn't me" link, and Sign out other devices.
   - Refuse leaked passwords (Have I Been Pwned range check: only the first 5 characters of the SHA-1 leave the site).
   - Cloudflare Turnstile on Create account and website message forms. */
import { readFlags } from './assumable-automation.js';

export const SECURITY_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS auth_fails (key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, first_at TEXT NOT NULL, locked_until TEXT, last_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS user_devices (user_id INTEGER NOT NULL, device TEXT NOT NULL, label TEXT, place TEXT, first_at TEXT NOT NULL, last_at TEXT NOT NULL, PRIMARY KEY (user_id, device))`,
  `CREATE TABLE IF NOT EXISTS security_links (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, kind TEXT NOT NULL, expires_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0)`
];
export const SECURITY_RESET_TABLES = ['auth_fails', 'user_devices', 'security_links'];

const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const sha1 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Settings, read at most every 30 seconds per Worker instance (headers and session checks run on every request). */
let cache = null;
export async function secFlags(env, fresh) {
  if (!fresh && cache && cache.until > Date.now() && cache.db === env.DB) return cache.v;
  let f = {};
  try { f = await readFlags(env); } catch { f = {}; }
  const n = (k, d) => { const x = Number(f[k]); return Number.isFinite(x) ? x : d; };
  const v = {
    lockout: f.sec_lockout !== 'No', tries: n('sec_lockout_tries', 5), minutes: n('sec_lockout_minutes', 15), lockEmail: f.sec_lockout_email !== 'No',
    headers: f.sec_headers !== 'No', admin2fa: f.sec_admin_2fa === 'Yes', idleHours: n('sec_admin_idle_hours', 12),
    alertAdmins: f.sec_device_alert_admins !== 'No', alertUsers: f.sec_device_alert_users === 'Yes',
    breached: f.sec_breached_pw !== 'No', turnstile: f.sec_turnstile === 'Yes' ? String(f.sec_turnstile_sitekey || '') : '', raw: f
  };
  cache = { v, until: Date.now() + 30000, db: env.DB };
  return v;
}
export const clearSecCache = () => { cache = null; };

/* ---------- Browser security headers ---------- */
export function withSecurityHeaders(res, request, on) {
  if (!on || !res || res.status === 101) return res;
  const h = new Headers(res.headers);
  const url = new URL(request.url);
  if (url.protocol === 'https:' && !/localhost|127\.0\.0\.1/.test(url.hostname)) h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  h.set('X-Content-Type-Options', 'nosniff');
  if (!h.has('X-Frame-Options')) h.set('X-Frame-Options', 'SAMEORIGIN');
  if (!h.has('Content-Security-Policy')) h.set('Content-Security-Policy', "frame-ancestors 'self'; base-uri 'self'; object-src 'none'");
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Permissions-Policy', 'camera=(), microphone=(), payment=(), usb=(), interest-cohort=()');
  h.set('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/* ---------- Wrong-password limits ---------- */
const ipOf = request => request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for') || 'unknown';
async function failRow(env, key) { return env.DB.prepare('SELECT * FROM auth_fails WHERE key = ?').bind(key).first().catch(() => null); }
/* Is sign-in paused for this email or network? Returns { locked, minutes } */
export async function lockState(env, request, email) {
  const s = await secFlags(env);
  if (!s.lockout) return { locked: false };
  const now = new Date().toISOString();
  for (const key of ['e:' + String(email || '').toLowerCase(), 'ip:' + ipOf(request)]) {
    const r = await failRow(env, key);
    if (r && r.locked_until && r.locked_until > now) return { locked: true, minutes: Math.max(1, Math.ceil((Date.parse(r.locked_until) - Date.now()) / 60000)), key };
  }
  return { locked: false };
}
/* A wrong password. Returns { locked, minutes, justLocked } */
export async function recordFail(env, request, email) {
  const s = await secFlags(env);
  if (!s.lockout) return { locked: false };
  const now = new Date(), iso = now.toISOString(), windowStart = new Date(now - 60 * 60000).toISOString();
  let out = { locked: false };
  for (const [key, limit] of [['e:' + String(email || '').toLowerCase(), s.tries], ['ip:' + ipOf(request), s.tries * 4]]) {
    const r = await failRow(env, key);
    const fresh = !r || r.first_at < windowStart || (r.locked_until && r.locked_until <= iso);
    const count = fresh ? 1 : r.count + 1;
    const lock = count >= limit ? new Date(now.getTime() + s.minutes * 60000).toISOString() : null;
    await env.DB.prepare('INSERT INTO auth_fails (key, count, first_at, locked_until, last_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET count = excluded.count, first_at = excluded.first_at, locked_until = excluded.locked_until, last_at = excluded.last_at')
      .bind(key, lock ? 0 : count, fresh ? iso : r.first_at, lock, iso).run().catch(() => {});
    if (lock && !out.locked) out = { locked: true, minutes: s.minutes, justLocked: true, byEmail: key.startsWith('e:') };
  }
  return out;
}
export async function clearFails(env, email) {
  await env.DB.prepare('DELETE FROM auth_fails WHERE key = ?').bind('e:' + String(email || '').toLowerCase()).run().catch(() => {});
}
export const lockMessage = minutes => `Too many wrong passwords. For your safety, sign-in for this account is paused for ${minutes} minute${minutes === 1 ? '' : 's'}. You can use "Forgot password?" to reset it.`;

/* ---------- Leaked passwords ---------- */
export async function breachedCount(env, password) {
  const s = await secFlags(env);
  if (!s.breached || !password) return 0;
  try {
    const h = await sha1(password), prefix = h.slice(0, 5), suffix = h.slice(5);
    const r = await fetch('https://api.pwnedpasswords.com/range/' + prefix, { headers: { 'Add-Padding': 'true', 'User-Agent': 'cherishhomesrealty-signup' }, cf: { cacheTtl: 3600 } });
    if (!r.ok) return 0;   // the check never blocks sign-up when the service is down
    for (const line of (await r.text()).split('\n')) { const [suf, n] = line.trim().split(':'); if (suf === suffix) return Number(n) || 0; }
    return 0;
  } catch { return 0; }
}
export const BREACHED_MSG = 'That password has appeared in a data leak on other websites, so it is easy to guess. Please choose a different one.';

/* ---------- Sessions: idle sign-out for admins, admins must use two-step sign-in ---------- */
const migrated = new WeakSet();
async function sessionColumns(env) {
  if (migrated.has(env.DB)) return;
  try {
    const cols = (await env.DB.prepare('PRAGMA table_info(sessions)').all()).results.map(c => c.name);
    if (!cols.includes('last_seen')) await env.DB.prepare('ALTER TABLE sessions ADD COLUMN last_seen TEXT').run();
    if (!cols.includes('device')) await env.DB.prepare('ALTER TABLE sessions ADD COLUMN device TEXT').run();
    if (!cols.includes('label')) await env.DB.prepare('ALTER TABLE sessions ADD COLUMN label TEXT').run();
    if (!cols.includes('place')) await env.DB.prepare('ALTER TABLE sessions ADD COLUMN place TEXT').run();
  } catch { /* another instance added them */ }
  migrated.add(env.DB);
}
const tablesMade = new WeakSet();
export async function securityMigrate(env) {
  if (tablesMade.has(env.DB)) return;
  for (const q of SECURITY_SCHEMA) await env.DB.prepare(q).run().catch(() => {});
  await sessionColumns(env);
  tablesMade.add(env.DB);
}
/* Called by currentUser with the session row joined to the user. Returns the user to use (or null when signed out). */
export async function checkSession(env, sid, row, request) {
  if (!row) return null;
  const s = await secFlags(env);
  // A session from before this update has no last-used time yet: its idle time starts now, so nobody is signed out by the update itself.
  const now = Date.now(), seen = row.__last_seen ? Date.parse(row.__last_seen) : now;
  if (row.role === 'admin' && s.idleHours > 0 && now - seen > s.idleHours * 3600000) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sid),
      env.DB.prepare('INSERT OR REPLACE INTO ended_sessions (id, user_id, reason, ended_at) VALUES (?, ?, ?, ?)').bind(sid, row.id, 'idle', new Date(now).toISOString())
    ]).catch(() => {});
    return null;
  }
  // Mark the session as used, at most every 5 minutes.
  // Sessions from before device names were kept get theirs the next time they are used.
  if (!row.__label && request) await env.DB.prepare('UPDATE sessions SET last_seen = ?, label = ?, place = ? WHERE id = ?').bind(new Date(now).toISOString(), deviceLabel(request), devicePlace(request), sid).run().catch(() => {});
  else if (!row.__last_seen || now - seen > 5 * 60000) await env.DB.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?').bind(new Date(now).toISOString(), sid).run().catch(() => {});
  if (row.role === 'admin' && s.admin2fa && !row.twofa_method) return { ...row, role: 'user', adminLocked: 'twofa' };
  return row;
}

/* ---------- Devices ---------- */
const DEV_RE = /^[a-f0-9]{32}$/;
export function deviceId(request) { const m = (request.headers.get('cookie') || '').match(/(?:^|;\s*)sos_dev=([a-f0-9]{32})/); return m ? m[1] : ''; }
export function deviceCookie(request) {
  if (deviceId(request)) return null;
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `sos_dev=${id}; Path=/; Max-Age=${60 * 60 * 24 * 400}; HttpOnly; SameSite=Lax${secure}`;
}
export function deviceLabel(request) {
  const ua = request.headers.get('user-agent') || '';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Unknown device';
  const br = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'browser';
  return `${br} on ${os}`;
}
export function devicePlace(request) {
  const c = request.cf || {};
  return [c.city, c.region, c.country].filter(Boolean).join(', ') || 'Unknown location';
}
/* After a session starts: remember the device on the session and, if new for this account, email the owner. */
export async function onSignIn(env, request, user, sid, sendEmail) {
  await sessionColumns(env);
  const s = await secFlags(env);
  const dev = deviceId(request) || ('ua:' + (await sha256(request.headers.get('user-agent') || '')).slice(0, 24));
  const label = deviceLabel(request), place = devicePlace(request), now = new Date().toISOString();
  await env.DB.prepare('UPDATE sessions SET device = ?, label = ?, place = ?, last_seen = ? WHERE id = ?').bind(dev, label, place, now, sid).run().catch(() => {});
  await clearFails(env, user.email);
  const known = await env.DB.prepare('SELECT 1 AS k FROM user_devices WHERE user_id = ? AND device = ?').bind(user.id, dev).first().catch(() => null);
  const firstEver = !(await env.DB.prepare('SELECT 1 AS k FROM user_devices WHERE user_id = ? LIMIT 1').bind(user.id).first().catch(() => null));
  await env.DB.prepare('INSERT INTO user_devices (user_id, device, label, place, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, device) DO UPDATE SET label = excluded.label, place = excluded.place, last_at = excluded.last_at')
    .bind(user.id, dev, label, place, now, now).run().catch(() => {});
  const want = user.role === 'admin' ? s.alertAdmins : s.alertUsers;
  // The very first device an account ever uses is not "new" (that is the person creating it).
  if (known || firstEver || !want || !sendEmail) return;
  const token = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare('INSERT INTO security_links (token_hash, user_id, kind, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256('notme:' + token), user.id, 'notme', new Date(Date.now() + 7 * 86400000).toISOString()).run().catch(() => {});
  const origin = new URL(request.url).origin, link = `${origin}/api/security/not-me?t=${token}`;
  const when = new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' }) + ' Pacific';
  await sendEmail(env, {
    to: user.email, subject: 'New sign-in to your Cherish Homes account',
    text: `Hi ${String(user.name || '').split(' ')[0] || 'there'},\n\nYour account just signed in on a device it has not used before.\n\nDevice: ${label}\nLocation (approximate): ${place}\nTime: ${when}\n\nIf this was you, you can ignore this email.\nIf it was not you, open this link to sign out everywhere, then reset your password with "Forgot password?":\n${link}\n`,
    html: `<p>Hi ${esc(String(user.name || '').split(' ')[0] || 'there')},</p><p>Your account just signed in on a device it has not used before.</p><table style="border-collapse:collapse"><tr><td style="padding:2px 12px 2px 0;color:#666">Device</td><td><b>${esc(label)}</b></td></tr><tr><td style="padding:2px 12px 2px 0;color:#666">Location (approximate)</td><td><b>${esc(place)}</b></td></tr><tr><td style="padding:2px 12px 2px 0;color:#666">Time</td><td><b>${esc(when)}</b></td></tr></table><p>If this was you, you can ignore this email.</p><p>If it was <b>not</b> you: <a href="${esc(link)}" style="background:#0a1830;color:#fff;padding:9px 16px;border-radius:6px;text-decoration:none">This wasn't me: sign out everywhere</a></p><p style="color:#666;font-size:13px">Then reset your password with "Forgot password?" on the sign-in page.</p>`
  }).catch(() => {});
}

/* GET /api/security/not-me?t=… : sign this account out everywhere. */
export async function notMeRoute(env, url) {
  const t = String(url.searchParams.get('t') || '').slice(0, 100);
  const row = t ? await env.DB.prepare('SELECT * FROM security_links WHERE token_hash = ? AND kind = ?').bind(await sha256('notme:' + t), 'notme').first().catch(() => null) : null;
  const go = msg => new Response(null, { status: 302, headers: { location: '/?auth=' + encodeURIComponent(msg) + '#studio/account', 'set-cookie': 'sos_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure' } });
  if (!row || row.used || row.expires_at < new Date().toISOString()) return go('That link has expired. Sign in and use Account → Settings → Sign out other devices, or reset your password.');
  await env.DB.batch([
    env.DB.prepare('UPDATE security_links SET used = 1 WHERE token_hash = ?').bind(row.token_hash),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.user_id),
    env.DB.prepare('DELETE FROM user_devices WHERE user_id = ?').bind(row.user_id),
    env.DB.prepare('DELETE FROM twofa_trusted WHERE user_id = ?').bind(row.user_id)
  ]).catch(() => {});
  return go('Done: your account is signed out on every device. Please reset your password now with "Forgot password?".');
}

/* Signed-in devices for Account → Settings. action: 'list' | 'others' | 'one' (id) */
export async function sessionsAction(env, user, sid, payload) {
  await sessionColumns(env);
  const json = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json' } });
  if (!user) return json({ ok: false, error: 'Sign in first.' }, 401);
  const action = String(payload && payload.action || 'list');
  // Admins (Dec 30, 2026): one user's devices, and sign that user out everywhere.
  if (action === 'admin-list' || action === 'admin-signout') {
    if (user.role !== 'admin') return json({ ok: false, error: 'Admins only.' }, 403);
    const uid = Number(payload.userId);
    if (action === 'admin-signout') {
      await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(uid).run();
      await env.DB.prepare('DELETE FROM twofa_trusted WHERE user_id = ?').bind(uid).run().catch(() => {});
      return json({ ok: true });
    }
    const ss = (await env.DB.prepare('SELECT created_at, last_seen, label, place FROM sessions WHERE user_id = ? ORDER BY COALESCE(last_seen, created_at) DESC').bind(uid).all()).results;
    const ds = (await env.DB.prepare('SELECT label, place, first_at, last_at FROM user_devices WHERE user_id = ? ORDER BY last_at DESC').bind(uid).all().catch(() => ({ results: [] }))).results;
    return json({ ok: true, sessions: ss.map(r => ({ label: r.label || 'A device signed in before Dec 30, 2026', place: r.place || '', since: r.created_at, lastSeen: r.last_seen || r.created_at })),
      devices: ds.map(r => ({ label: r.label, place: r.place || '', first: r.first_at, last: r.last_at })) });
  }
  if (action === 'others') {
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(user.id, sid).run();
    await env.DB.prepare('DELETE FROM twofa_trusted WHERE user_id = ?').bind(user.id).run().catch(() => {});
    return json({ ok: true });
  }
  if (action === 'one') {
    const key = String(payload.key || '');
    const rows = (await env.DB.prepare('SELECT id FROM sessions WHERE user_id = ?').bind(user.id).all()).results;
    for (const r of rows) if ((await sha256('s:' + r.id)).slice(0, 16) === key && r.id !== sid) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(r.id).run();
    return json({ ok: true });
  }
  const rows = (await env.DB.prepare('SELECT id, created_at, last_seen, label, place FROM sessions WHERE user_id = ? ORDER BY COALESCE(last_seen, created_at) DESC').bind(user.id).all()).results;
  const list = [];
  for (const r of rows) list.push({ key: (await sha256('s:' + r.id)).slice(0, 16), current: r.id === sid, label: r.label || 'A device signed in before Dec 30, 2026', place: r.place || '', since: r.created_at, lastSeen: r.last_seen || r.created_at });
  return json({ ok: true, sessions: list });
}

/* Daily (Dec 30, 2026): wrong-password counters older than a day (and not paused) are deleted, so network
   addresses are not kept longer than needed; used or expired links after 30 days; devices unused for 400 days. */
export async function securityCleanup(env) {
  await securityMigrate(env);
  const now = new Date(), iso = now.toISOString(), day = new Date(now - 86400000).toISOString(), month = new Date(now - 30 * 86400000).toISOString(), old = new Date(now - 400 * 86400000).toISOString();
  await env.DB.prepare('DELETE FROM auth_fails WHERE last_at < ? AND (locked_until IS NULL OR locked_until < ?)').bind(day, iso).run().catch(() => {});
  await env.DB.prepare('DELETE FROM security_links WHERE expires_at < ? OR (used = 1 AND expires_at < ?)').bind(month, iso).run().catch(() => {});
  await env.DB.prepare('DELETE FROM user_devices WHERE last_at < ?').bind(old).run().catch(() => {});
}

/* ---------- Turnstile ---------- */
export async function turnstileOk(env, request) {
  const s = await secFlags(env);
  if (!s.turnstile || !env.TURNSTILE_SECRET) return true;
  const token = request.headers.get('x-turnstile') || '';
  if (!token) return false;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ipOf(request) }) });
    const j = await r.json();
    return !!j.success;
  } catch { return true; }   // never lock people out if Cloudflare's check itself is down
}
export const TURNSTILE_MSG = 'Please complete the "I am human" check, then try again.';
