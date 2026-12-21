/* Two-step sign-in (optional, recommended).
   After the password (or Google / Facebook), a second step: a 6-digit code from an authenticator app (TOTP,
   RFC 6238: SHA-1, 30-second steps, 6 digits), a code texted by Twilio Verify, or a code emailed to the account.
   Ten one-time backup codes are given when it is turned on (stored only as hashes). A browser can be trusted for
   30 days so the second step is not asked every time on that browser.
   Tables: twofa_tickets (a sign-in waiting for its second step, or a setup waiting for its first code) and
   twofa_trusted (trusted browsers). Columns on users: twofa_method, totp_secret, twofa_backup, twofa_last_step,
   twofa_enabled_at, twofa_nudge_until. */

import { addColumn } from './db-columns.js';
export const TWOFA_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS twofa_tickets (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, purpose TEXT NOT NULL, method TEXT NOT NULL,
    code_hash TEXT, secret TEXT, attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS twofa_trusted (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL)`
];
export async function twofaMigrate(env) {
  for (const s of TWOFA_SCHEMA) await env.DB.prepare(s).run();
  const cols = (await env.DB.prepare('PRAGMA table_info(users)').all()).results.map(c => c.name);
  for (const [c, t] of [['twofa_method', 'TEXT'], ['totp_secret', 'TEXT'], ['twofa_backup', 'TEXT'], ['twofa_last_step', 'INTEGER'], ['twofa_enabled_at', 'TEXT'], ['twofa_nudge_until', 'TEXT']])
    if (!cols.includes(c)) await addColumn(env, `ALTER TABLE users ADD COLUMN ${c} ${t}`);
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes) {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) { value = (value << 8) | b; bits += 8; while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function unbase32(s) {
  const clean = String(s || '').toUpperCase().replace(/[^A-Z2-7]/g, ''), out = [];
  let bits = 0, value = 0;
  for (const ch of clean) { value = (value << 5) | B32.indexOf(ch); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
export const newSecret = () => base32(crypto.getRandomValues(new Uint8Array(20)));

/* The 6-digit code for a 30-second step. */
export async function totpAt(secret, step) {
  const key = await crypto.subtle.importKey('raw', unbase32(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const msg = new Uint8Array(8); let n = step;
  for (let i = 7; i >= 0; i--) { msg[i] = n & 255; n = Math.floor(n / 256); }
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg)), o = h[19] & 15;
  const bin = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(bin % 1000000).padStart(6, '0');
}
/* The step a code matches (now, or one step either side for clock drift), or -1. */
export async function totpMatch(secret, code, nowMs = Date.now()) {
  const step = Math.floor(nowMs / 30000);
  for (const d of [0, -1, 1]) if (await totpAt(secret, step + d) === code) return step + d;
  return -1;
}

const sha = async s => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
const digits = s => String(s || '').replace(/\D/g, '');
const randomCode = () => { const b = new Uint32Array(1); let n; do { crypto.getRandomValues(b); n = b[0]; } while (n >= 4294000000); return String(n % 1000000).padStart(6, '0'); };
function backupCodes() {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 10 }, () => { const b = crypto.getRandomValues(new Uint8Array(8)); const s = [...b].map(x => A[x % A.length]).join(''); return s.slice(0, 4) + '-' + s.slice(4); });
}
const normBackup = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function makeTwoFA(h) {
  const { json, setCookie, cookie, startSession, publicUser, sendEmail, twilio, smsConfigured, phoneE164, isoNow, nowMs } = h;
  const plusMin = m => new Date(nowMs() + m * 60000).toISOString();
  const maskEmail = e => { const [a, d] = String(e).split('@'); return (a || '').slice(0, 1) + '•••@' + (d || ''); };
  const maskPhone = p => { const d = digits(p); return d ? '(•••) •••-' + d.slice(-4) : ''; };
  const where = (user, method) => method === 'sms' ? maskPhone(user.phone) : method === 'email' ? maskEmail(user.email) : '';

  async function sendCode(env, user, method, ticketId) {
    if (method === 'sms') {
      const to = phoneE164(user.phone);
      if (!smsConfigured(env) || !to) return { ok: false, error: 'Text message codes are not available right now. Use a backup code.' };
      const { status, data } = await twilio(env, 'Verifications', { To: to, Channel: 'sms' });
      if (status === 429 || data.code === 60203) return { ok: false, error: 'Too many codes were sent. Wait 10 minutes, or use a backup code.' };
      if (status >= 300 || !data.sid) return { ok: false, error: 'The text could not be sent. Try again, or use a backup code.' };
      return { ok: true };
    }
    if (method === 'email') {
      const code = randomCode();
      await env.DB.prepare('UPDATE twofa_tickets SET code_hash = ? WHERE id = ?').bind(await sha('2fa:' + ticketId + ':' + code), ticketId).run();
      const text = `Your Cherish Homes sign-in code is ${code}. It expires in 10 minutes. If you did not try to sign in, change your password.`;
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#111"><p>Your sign-in code:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>It expires in 10 minutes. If you did not try to sign in, change your password.</p></div>`;
      try { await sendEmail(env, { to: user.email, subject: `Your sign-in code: ${code}`, text, html }); } catch (e) { return { ok: false, error: 'The email could not be sent. Try again, or use a backup code.' }; }
      return { ok: true };
    }
    return { ok: true };
  }
  async function checkCode(env, user, method, ticket, code) {
    if (method === 'app') {
      const secret = ticket && ticket.secret || user.totp_secret;
      const step = await totpMatch(secret, code, nowMs());
      if (step < 0) return false;
      if (ticket && ticket.purpose === 'login' && user.twofa_last_step != null && step <= user.twofa_last_step) return false;   // a code works once
      await env.DB.prepare('UPDATE users SET twofa_last_step = ? WHERE id = ?').bind(step, user.id).run();
      return true;
    }
    if (method === 'sms') {
      const { status, data } = await twilio(env, 'VerificationCheck', { To: phoneE164(user.phone), Code: code });
      return status < 300 && data.status === 'approved';
    }
    if (method === 'email') return !!(ticket && ticket.code_hash && ticket.code_hash === await sha('2fa:' + ticket.id + ':' + code));
    return false;
  }
  async function useBackup(env, user, code) {
    const list = JSON.parse(user.twofa_backup || '[]'), hsh = await sha('backup:' + user.id + ':' + normBackup(code));
    if (!list.includes(hsh)) return false;
    await env.DB.prepare('UPDATE users SET twofa_backup = ? WHERE id = ?').bind(JSON.stringify(list.filter(x => x !== hsh)), user.id).run();
    return list.length - 1;
  }
  async function newBackups(env, user) {
    const codes = backupCodes(), hashes = await Promise.all(codes.map(c => sha('backup:' + user.id + ':' + normBackup(c))));
    await env.DB.prepare('UPDATE users SET twofa_backup = ? WHERE id = ?').bind(JSON.stringify(hashes), user.id).run();
    return codes;
  }
  async function trusted(env, request, user) {
    const tok = cookie(request, 'sos_2fa');
    if (!tok) return false;
    const row = await env.DB.prepare('SELECT user_id, expires_at FROM twofa_trusted WHERE token_hash = ?').bind(await sha('trust:' + tok)).first().catch(() => null);
    return !!(row && row.user_id === user.id && row.expires_at > isoNow());
  }

  /* Called where a sign-in would start a session. Without two-step sign-in, or on a trusted browser, it signs
     in; otherwise it answers with a ticket for the second step. */
  async function gate(env, request, user, extra = {}) {
    if (!user.twofa_method || await trusted(env, request, user)) return null;
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO twofa_tickets (id, user_id, purpose, method, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, user.id, 'login', user.twofa_method, isoNow(), plusMin(10)).run();
    await env.DB.prepare('DELETE FROM twofa_tickets WHERE expires_at < ?').bind(isoNow()).run().catch(() => {});
    const sent = await sendCode(env, user, user.twofa_method, id);
    return { ticket: id, method: user.twofa_method, sentTo: where(user, user.twofa_method), sendError: sent.ok ? '' : sent.error, ...extra };
  }
  async function loadTicket(env, id, purpose) {
    const t = await env.DB.prepare('SELECT * FROM twofa_tickets WHERE id = ? AND purpose = ?').bind(String(id || ''), purpose).first();
    if (!t || t.used || t.expires_at < isoNow()) return null;
    return t;
  }

  /* POST /api/auth/2fa {ticket, code | backupCode, trust} */
  async function verifyLogin(env, request, body) {
    const t = await loadTicket(env, body.ticket, 'login');
    if (!t) return json({ ok: false, expired: true, error: 'That sign-in took too long. Sign in again.' }, 400);
    if (t.attempts >= 5) return json({ ok: false, expired: true, error: 'Too many tries. Sign in again.' }, 429);
    await env.DB.prepare('UPDATE twofa_tickets SET attempts = attempts + 1 WHERE id = ?').bind(t.id).run();
    const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(t.user_id).first();
    if (!user) return json({ ok: false, error: 'That account no longer exists.' }, 400);
    let ok = false, backupLeft = null;
    if (body.backupCode) { const r = await useBackup(env, user, body.backupCode); if (r !== false) { ok = true; backupLeft = r; } }
    else { const code = digits(body.code); if (/^\d{6}$/.test(code)) ok = await checkCode(env, user, t.method, t, code); }
    if (!ok) return json({ ok: false, error: body.backupCode ? 'That backup code is not right, or it was already used.' : 'That code is not right. Check it and try again.', triesLeft: Math.max(0, 4 - t.attempts) }, 400);
    await env.DB.prepare('UPDATE twofa_tickets SET used = 1 WHERE id = ?').bind(t.id).run();
    const cookies = [await startSession(env, request, user.id, { twofaDone: true })];
    if (body.trust) {
      const tok = crypto.randomUUID() + crypto.randomUUID();
      await env.DB.prepare('INSERT INTO twofa_trusted (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await sha('trust:' + tok), user.id, isoNow(), plusMin(30 * 24 * 60)).run();
      cookies.push(setCookie('sos_2fa', tok, 60 * 60 * 24 * 30, true, request));
    }
    return json({ ok: true, user: publicUser(user), backupLeft }, 200, cookies);
  }
  /* POST /api/auth/2fa/resend {ticket} */
  async function resendLogin(env, body) {
    const t = await loadTicket(env, body.ticket, 'login');
    if (!t) return json({ ok: false, expired: true, error: 'That sign-in took too long. Sign in again.' }, 400);
    if (t.method === 'app') return json({ ok: false, error: 'Open your authenticator app for the current code.' }, 400);
    if (Date.parse(t.created_at) > nowMs() - 30000 && !body.force) return json({ ok: false, error: 'Wait 30 seconds before asking for another code.' }, 429);
    const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(t.user_id).first();
    await env.DB.prepare('UPDATE twofa_tickets SET created_at = ? WHERE id = ?').bind(isoNow(), t.id).run();
    const sent = await sendCode(env, user, t.method, t.id);
    return json(sent.ok ? { ok: true, sentTo: where(user, t.method) } : { ok: false, error: sent.error }, sent.ok ? 200 : 502);
  }

  /* Account settings (signed in). */
  async function account(env, user, action, p) {
    user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    if (action === 'twofa.dismiss') {
      await env.DB.prepare('UPDATE users SET twofa_nudge_until = ? WHERE id = ?').bind(plusMin(30 * 24 * 60), user.id).run();
      return json({ ok: true, user: publicUser({ ...user, twofa_nudge_until: plusMin(30 * 24 * 60) }) });
    }
    if (action === 'twofa.start') {
      const method = ['app', 'sms', 'email'].includes(p.method) ? p.method : 'app';
      if (method === 'sms' && (!user.phone_verified || !phoneE164(user.phone))) return json({ ok: false, error: 'Confirm your mobile number first (Phone, above), then choose text message.' }, 400);
      if (method === 'sms' && !smsConfigured(env)) return json({ ok: false, error: 'Text message codes are not set up on this site yet. Choose the authenticator app or email.' }, 400);
      const id = crypto.randomUUID(), secret = method === 'app' ? newSecret() : null;
      await env.DB.prepare('DELETE FROM twofa_tickets WHERE user_id = ? AND purpose = ?').bind(user.id, 'setup').run();
      await env.DB.prepare('INSERT INTO twofa_tickets (id, user_id, purpose, method, secret, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, user.id, 'setup', method, secret, isoNow(), plusMin(30)).run();
      if (method !== 'app') { const s = await sendCode(env, user, method, id); if (!s.ok) return json({ ok: false, error: s.error }, 502); }
      const issuer = 'Cherish Homes', label = encodeURIComponent(issuer + ':' + user.email);
      return json({ ok: true, ticket: id, method, sentTo: where(user, method),
        ...(secret ? { secret, uri: `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30` } : {}) });
    }
    if (action === 'twofa.confirm') {
      const t = await loadTicket(env, p.ticket, 'setup');
      if (!t || t.user_id !== user.id) return json({ ok: false, error: 'This setup expired. Start again.' }, 400);
      if (t.attempts >= 8) return json({ ok: false, error: 'Too many tries. Start again.' }, 429);
      await env.DB.prepare('UPDATE twofa_tickets SET attempts = attempts + 1 WHERE id = ?').bind(t.id).run();
      const code = digits(p.code);
      if (!/^\d{6}$/.test(code) || !(await checkCode(env, user, t.method, t, code))) return json({ ok: false, error: t.method === 'app' ? 'That code is not right. Enter the 6-digit code your app shows now.' : 'That code is not right. Check it and try again.' }, 400);
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET twofa_method = ?, totp_secret = ?, twofa_enabled_at = ? WHERE id = ?').bind(t.method, t.method === 'app' ? t.secret : null, isoNow(), user.id),
        env.DB.prepare('UPDATE twofa_tickets SET used = 1 WHERE id = ?').bind(t.id)
      ]);
      const codes = await newBackups(env, user);
      const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
      return json({ ok: true, backupCodes: codes, user: publicUser(fresh) });
    }
    if (action === 'twofa.disable' || action === 'twofa.backups' || action === 'twofa.check') {
      if (!user.twofa_method) return json({ ok: false, error: 'Two-step sign-in is not on.' }, 400);
      // A current code (or a backup code) is needed, so someone at an unlocked computer cannot turn it off.
      let ok = false;
      if (p.backupCode) ok = (await useBackup(env, user, p.backupCode)) !== false;
      else if (p.code) ok = await checkCode(env, user, user.twofa_method, p.ticket ? await loadTicket(env, p.ticket, 'check') : null, digits(p.code));
      else if (user.twofa_method !== 'app' && action === 'twofa.check') {
        const id = crypto.randomUUID();
        await env.DB.prepare('INSERT INTO twofa_tickets (id, user_id, purpose, method, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, user.id, 'check', user.twofa_method, isoNow(), plusMin(10)).run();
        const s = await sendCode(env, user, user.twofa_method, id);
        return json(s.ok ? { ok: true, ticket: id, sentTo: where(user, user.twofa_method) } : { ok: false, error: s.error }, s.ok ? 200 : 502);
      }
      if (!ok) return json({ ok: false, error: 'That code is not right.' }, 400);
      if (action === 'twofa.disable') {
        await env.DB.batch([
          env.DB.prepare('UPDATE users SET twofa_method = NULL, totp_secret = NULL, twofa_backup = NULL, twofa_last_step = NULL, twofa_enabled_at = NULL WHERE id = ?').bind(user.id),
          env.DB.prepare('DELETE FROM twofa_trusted WHERE user_id = ?').bind(user.id)
        ]);
        const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
        return json({ ok: true, user: publicUser(fresh) });
      }
      if (action === 'twofa.backups') return json({ ok: true, backupCodes: await newBackups(env, user) });
      return json({ ok: true });
    }
    return json({ ok: false, error: 'Unknown action.' }, 400);
  }
  return { gate, verifyLogin, resendLogin, account };
}
