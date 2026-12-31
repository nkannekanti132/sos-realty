/* Task inbox (Dec 31, 2026): make tasks from emails, texts and WhatsApp messages.
   1) Email: forward an email to tasks@<your domain> (Cloudflare Email Routing → this Worker's email handler).
      Only allowed senders (admin accounts' emails plus Configurations → Tasks → extra senders), and only when the
      message passed the mail checks (SPF or DKIM). Subject → task, body → description, pictures → attached.
      The original sender of a forwarded email links the task to that contact. A short reply confirms it.
   2) Share: an iPhone Shortcut (or any app) posts to /api/task-inbox with a private key made in
      Account → Settings → Task inbox keys. Android: the installed admin app appears in the Share menu
      (/share-task opens a new task with the shared text filled in).
   Each can be switched off in Admin → Configurations → Tasks. */
import { readFlags } from './assumable-automation.js';

export const INBOX_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS api_tokens (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, label TEXT, token_hash TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL, last_used_at TEXT, revoked_at TEXT)`
];
const made = new WeakSet();
export async function inboxMigrate(env) { if (made.has(env.DB)) return; for (const q of INBOX_SCHEMA) await env.DB.prepare(q).run().catch(() => {}); made.add(env.DB); }
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

/* ---------- A small MIME reader (enough for forwarded emails) ---------- */
const latin1 = bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return s; };
const toBytes = str => { const b = new Uint8Array(str.length); for (let i = 0; i < str.length; i++) b[i] = str.charCodeAt(i) & 255; return b; };
const decodeText = (bytes, charset) => { try { return new TextDecoder(String(charset || 'utf-8').toLowerCase().replace(/^(us-ascii|ascii)$/, 'utf-8')).decode(bytes); } catch { return new TextDecoder('utf-8').decode(bytes); } };
function b64(str) { try { return toBytes(atob(str.replace(/[^A-Za-z0-9+/=]/g, ''))); } catch { return new Uint8Array(0); } }
function qp(str) { return toBytes(str.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))); }
/* =?utf-8?B?...?= and =?utf-8?Q?...?= in headers */
export function decodeWords(s) {
  return String(s || '').replace(/\?=\s+=\?/g, '?==?').replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, cs, enc, txt) =>
    decodeText(enc.toUpperCase() === 'B' ? b64(txt) : qp(txt.replace(/_/g, ' ')), cs));
}
function parseHeaders(block) {
  const h = {};
  for (const line of block.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const i = line.indexOf(':'); if (i < 1) continue;
    const k = line.slice(0, i).trim().toLowerCase(), v = line.slice(i + 1).trim();
    h[k] = h[k] ? h[k] + '\n' + v : v;
  }
  return h;
}
const param = (v, name) => { const m = String(v || '').match(new RegExp(name + '\\*?=\\s*(?:"([^"]*)"|([^;\\s]*))', 'i')); return m ? decodeWords(m[1] ?? m[2] ?? '') : ''; };
function walk(raw, out, depth = 0) {
  const sep = raw.search(/\r?\n\r?\n/);
  const head = sep < 0 ? raw : raw.slice(0, sep), body = sep < 0 ? '' : raw.slice(sep).replace(/^\r?\n\r?\n/, '');
  const h = parseHeaders(head), ct = h['content-type'] || 'text/plain', type = ct.split(';')[0].trim().toLowerCase();
  if (depth === 0) out.headers = h;
  if (type.startsWith('multipart/') && depth < 8) {
    const boundary = param(ct, 'boundary');
    if (!boundary) return;
    for (const part of body.split('--' + boundary).slice(1)) { if (part.startsWith('--')) break; walk(part.replace(/^\r?\n/, ''), out, depth + 1); }
    return;
  }
  if (type === 'message/rfc822' && depth < 8) { walk(body, out, depth + 1); return; }
  const cte = String(h['content-transfer-encoding'] || '').toLowerCase();
  const bytes = cte === 'base64' ? b64(body) : cte === 'quoted-printable' ? qp(body) : toBytes(body);
  const disp = String(h['content-disposition'] || ''), filename = param(disp, 'filename') || param(ct, 'name');
  if (type.startsWith('image/') || /attachment/i.test(disp) || (filename && !type.startsWith('text/'))) { out.attachments.push({ filename: filename || 'picture', type, bytes, cid: String(h['content-id'] || '').replace(/[<>]/g, '') }); return; }
  if (type === 'text/plain' && !out.text) out.text = decodeText(bytes, param(ct, 'charset'));
  else if (type === 'text/html' && !out.html) out.html = decodeText(bytes, param(ct, 'charset'));
}
export function parseEmail(rawBytes) {
  const out = { headers: {}, text: '', html: '', attachments: [] };
  walk(latin1(rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes)), out);
  out.subject = decodeWords(out.headers.subject || '');
  out.from = decodeWords(out.headers.from || '');
  if (!out.text && out.html) out.text = htmlToText(out.html);
  return out;
}
export function htmlToText(html) {
  return String(html || '').replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '\n').replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export const addressOf = s => { const m = String(s || '').match(EMAIL_RE); return m ? m[0].toLowerCase() : ''; };
/* The original sender of a forwarded email ("---------- Forwarded message --------- From: Name <x@y>"). */
export function forwardedFrom(text) {
  const m = String(text || '').match(/(?:Forwarded message|Original Message|Begin forwarded message)[\s\S]{0,400}?\bFrom:\s*([^\n]+)/i);
  return m ? addressOf(m[1]) : '';
}
export const cleanSubject = s => String(s || '').replace(/^\s*((fwd?|fw|re|tr|aw|wg)\s*:\s*)+/i, '').trim();

/* ---------- Settings ---------- */
async function inboxSettings(env) {
  let f = {}; try { f = await readFlags(env); } catch { f = {}; }
  const admins = (await env.DB.prepare("SELECT id, name, email FROM users WHERE role = 'admin'").all().catch(() => ({ results: [] }))).results || [];
  const extra = String(f.task_email_senders || '').split(/[\s,;]+/).map(addressOf).filter(Boolean);
  return { email: f.task_email !== 'No', reply: f.task_email_reply !== 'No', share: f.task_share !== 'No', admins, allowed: new Set([...admins.map(a => String(a.email).toLowerCase()), ...extra]), flags: f };
}
/* Who owns a task from this sender: the admin with that email, else the first admin. */
function ownerFor(s, address) { const a = s.admins.find(x => String(x.email).toLowerCase() === address) || s.admins[0]; return a ? (a.name || a.email) : ''; }

/* Description: the text (escaped, line breaks kept) and pictures. */
function describe(text, imageUrls, footer) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').trim().slice(0, 9000);
  const body = esc(lines).replace(/\n/g, '<br>');
  return [body, ...imageUrls.map(u => `<img src="${u}" alt="Screenshot">`), footer ? `<br><i>${esc(footer)}</i>` : ''].filter(Boolean).join('<br>');
}
async function savePictures(env, atts) {
  const urls = [], skipped = [];
  for (const a of atts.slice(0, 8)) {
    const ok = /^image\/(png|jpe?g|gif|webp)$/i.test(a.type) && a.bytes.length > 200 && a.bytes.length <= 8 * 1024 * 1024 && env.BACKUPS;
    if (!ok) { skipped.push(a.filename); continue; }
    const id = 'TI-' + crypto.randomUUID().replace(/-/g, '');
    await env.BACKUPS.put('task-images/' + id, a.bytes, { httpMetadata: { contentType: a.type.replace('jpg', 'jpeg') }, customMetadata: { from: 'task inbox', at: new Date().toISOString() } });
    urls.push('/api/task-image/' + id);
  }
  return { urls, skipped };
}
async function leadByEmail(env, email) { return email ? env.DB.prepare('SELECT id, name FROM leads WHERE lower(email) = ? ORDER BY submitted_at LIMIT 1').bind(email).first().catch(() => null) : null; }

/* ---------- 1) Email ---------- */
export async function emailToTask(message, env, deps) {
  await inboxMigrate(env);
  const s = await inboxSettings(env);
  if (!s.email) { message.setReject('Creating tasks by email is switched off.'); return; }
  const headerFrom = addressOf(message.headers.get('from')), envelope = addressOf(message.from);
  if (!s.allowed.has(headerFrom) || (envelope && !s.allowed.has(envelope) && envelope !== headerFrom)) {
    console.log('task inbox: sender not allowed', headerFrom, envelope);
    message.setReject('This address only accepts tasks from the site owner.'); return;
  }
  // The message must have passed the mail checks, so a forged From address is not enough.
  const auth = ['authentication-results', 'arc-authentication-results', 'received-spf'].map(k => message.headers.get(k) || '').join(' ');
  if (!/\b(dkim|spf)=pass\b|\bReceived-SPF:\s*pass|^pass\b/i.test(auth) || /\bdmarc=fail\b/i.test(auth)) {
    console.log('task inbox: not authenticated', auth.slice(0, 300));
    message.setReject('The email could not be verified (SPF/DKIM).'); return;
  }
  if (message.rawSize > 20 * 1024 * 1024) { message.setReject('That email is too large (over 20 MB).'); return; }
  const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
  const mail = parseEmail(raw);
  const orig = forwardedFrom(mail.text);
  const lead = await leadByEmail(env, orig && !s.allowed.has(orig) ? orig : '');
  const pics = await savePictures(env, mail.attachments);
  const title = cleanSubject(mail.subject) || String(mail.text).split('\n').find(l => l.trim()) || 'Task from email';
  const footer = `From an email${orig ? ' from ' + orig : ''}, forwarded ${new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' })}${pics.skipped.length ? ` · not attached: ${pics.skipped.join(', ')}` : ''}`;
  const task = await deps.createTask(env, { task: title.slice(0, 200), description: describe(mail.text, pics.urls, footer), owner: ownerFor(s, headerFrom), leadId: lead ? lead.id : null, category: 'Other' }, 'Email from ' + headerFrom);
  if (s.reply && deps.sendEmail) {
    await deps.sendEmail(env, s.flags, { to: headerFrom, subject: `Task created: ${task.task}`.slice(0, 180),
      text: `Your email became task ${task.id}:\n\n${task.task}${lead ? `\nLinked to contact ${lead.name} (${lead.id})` : ''}${pics.urls.length ? `\n${pics.urls.length} picture(s) attached` : ''}\n\nOpen Admin → Tasks to set a due date or owner.`,
      html: `<p>Your email became task <b>${esc(task.id)}</b>:</p><p style="font-size:16px"><b>${esc(task.task)}</b></p>${lead ? `<p>Linked to contact ${esc(lead.name)} (${esc(lead.id)})</p>` : ''}${pics.urls.length ? `<p>${pics.urls.length} picture(s) attached.</p>` : ''}<p>Open <b>Admin → Tasks</b> to set a due date or owner.</p>` }).catch(() => {});
  }
}

/* ---------- 2) Share / iPhone Shortcut ---------- */
export async function tokenAction(env, user, payload) {
  await inboxMigrate(env);
  if (!user || user.role !== 'admin') return json({ ok: false, error: 'Admins only.' }, 403);
  const action = String(payload.action || 'list');
  if (action === 'create') {
    const token = 'cht_' + [...crypto.getRandomValues(new Uint8Array(20))].map(b => b.toString(16).padStart(2, '0')).join('');
    const id = 'K-' + crypto.randomUUID().slice(0, 8), label = String(payload.label || 'iPhone').trim().slice(0, 60) || 'iPhone';
    await env.DB.prepare('INSERT INTO api_tokens (id, user_id, label, token_hash, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, user.id, label, await sha256(token), new Date().toISOString()).run();
    return json({ ok: true, id, label, token });   // shown once
  }
  if (action === 'revoke') {
    await env.DB.prepare('UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL').bind(new Date().toISOString(), String(payload.id || ''), user.id).run();
    return json({ ok: true });
  }
  const rows = (await env.DB.prepare('SELECT id, label, created_at, last_used_at FROM api_tokens WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC').bind(user.id).all()).results;
  return json({ ok: true, keys: rows });
}
export async function inboxRoute(env, request, deps) {
  await inboxMigrate(env);
  const s = await inboxSettings(env);
  if (!s.share) return json({ ok: false, error: 'Creating tasks from the Share menu is switched off (Configurations → Tasks).' }, 403);
  const m = String(request.headers.get('authorization') || '').match(/^Bearer\s+(cht_[a-f0-9]{40})$/i);
  const key = m ? await env.DB.prepare('SELECT t.id, t.user_id, u.name, u.email, u.role FROM api_tokens t JOIN users u ON u.id = t.user_id WHERE t.token_hash = ? AND t.revoked_at IS NULL').bind(await sha256(m[1])).first().catch(() => null) : null;
  if (!key || key.role !== 'admin') return json({ ok: false, error: 'That key is not valid. Make a new one in Account → Settings → Task inbox keys.' }, 401);
  if (Number(request.headers.get('content-length') || 0) > 12 * 1024 * 1024) return json({ ok: false, error: 'Too large (over 12 MB).' }, 413);
  const b = await request.json().catch(() => ({}));
  const text = String(b.text || b.url || '').slice(0, 9000), title = String(b.title || '').trim() || text.split('\n').find(l => l.trim()) || 'Task from my phone';
  const atts = [];
  for (const img of (Array.isArray(b.images) ? b.images : b.image ? [b.image] : []).slice(0, 4)) {
    let given = typeof img === 'object' && img ? String(img.type || '') : '';
    const s64 = String(typeof img === 'object' && img ? img.data || '' : img || '').replace(/^data:([^;]+);base64,/, (_, t) => { given = given || t; return ''; });
    const bytes = b64(s64);
    // Trust the picture's own first bytes over any type given.
    const type = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : bytes[0] === 0x47 && bytes[1] === 0x49 ? 'image/gif' : /webp/i.test(given) ? 'image/webp' : 'application/octet-stream';
    atts.push({ filename: 'picture', type, bytes });
  }
  const pics = await savePictures(env, atts);
  const found = addressOf(text), lead = found ? await leadByEmail(env, found) : null;
  const due = /^\d{4}-\d{2}-\d{2}$/.test(String(b.due || '').trim()) ? String(b.due).trim() : '';
  const source = String(b.source || 'phone').slice(0, 40);
  const task = await deps.createTask(env, { task: title.slice(0, 200), description: describe(text, pics.urls, `Added from ${source} on ${new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' })}`), owner: key.name || key.email, dueDate: due, leadId: lead ? lead.id : null, category: 'Other' }, (key.name || key.email) + ' (Share)');
  await env.DB.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?').bind(new Date().toISOString(), key.id).run().catch(() => {});
  return json({ ok: true, id: task.id, task: task.task, message: `Task added: ${task.task}` });
}
/* Android Share menu (Web Share Target): opens Admin → Tasks with a new task filled in. */
export function shareTaskRedirect(url) {
  const p = new URLSearchParams();
  for (const k of ['title', 'text', 'url']) { const v = url.searchParams.get(k); if (v) p.set('share_' + k, v.slice(0, 4000)); }
  return new Response(null, { status: 302, headers: { location: '/?app=admin&' + p.toString() + '#studio/admin/tasks' } });
}
