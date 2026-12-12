/**
 * Sign-in for visitors and admins.
 *
 * Email: password first, then a 6-digit code emailed to that address (every sign-in).
 *   Creating an account also confirms the email with a code before the account exists.
 * Google / Facebook: the person must share their email address; it becomes their account email.
 *   An existing account with the same email is signed in (and linked to that provider).
 *   Phone is optional: the account page asks for it afterwards.
 *
 * Codes are emailed from the connected Gmail (Configuration → Email). They last 10 minutes,
 * allow 5 tries, and a new one can be requested after 30 seconds (at most 6 per hour per email).
 * DEV COPY: the test accounts (Configuration > Test Accounts) and accounts ending in @sosrealty.demo skip the code while "Demo accounts skip the code"
 * is Yes in Configuration, because those addresses cannot receive email. Set it to No in the Prod copy.
 */
import { readFlags, deliver, recordErrors, EMAIL_RE } from './assumable-automation.js';

export const AUTH_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS login_codes (
    id TEXT PRIMARY KEY, purpose TEXT NOT NULL, email TEXT NOT NULL, user_id INTEGER, pending TEXT,
    code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL, sent_at TEXT NOT NULL, created_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS login_codes_email ON login_codes (email, created_at)'
];
export const AUTH_RESET_TABLES = ['login_codes'];

const CODE_MINUTES = 10, MAX_TRIES = 5, RESEND_SECONDS = 30, MAX_PER_HOUR = 6;
const DEMO_RE = /@sosrealty\.demo$/i;
const FB_VERSION = 'v19.0';

/* Columns added to users for Google and Facebook sign-in. */
export async function authMigrate(env) {
  const cols = (await env.DB.prepare('PRAGMA table_info(users)').all()).results.map(c => c.name);
  if (!cols.includes('google_id')) await env.DB.prepare('ALTER TABLE users ADD COLUMN google_id TEXT').run();
  if (!cols.includes('facebook_id')) await env.DB.prepare('ALTER TABLE users ADD COLUMN facebook_id TEXT').run();
}

/* Which sign-in buttons the site shows: switched on in Configuration and keys present. */
export function signinOptions(env, flags) {
  return {
    google: flags.signin_google === 'Yes' && !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    facebook: flags.signin_facebook === 'Yes' && !!(env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET)
  };
}

const sha = async s => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
const plusMin = m => new Date(Date.now() + m * 60000).toISOString();
const mask = email => { const [u, d] = email.split('@'); return (u.length <= 2 ? u[0] + '•' : u.slice(0, 2) + '•'.repeat(Math.min(6, u.length - 2))) + '@' + d; };

export function makeAuth(h) {
  const { json, cookie, setCookie, hashPassword, checkPassword, publicUser, leadFromSignUp, testAccountEmails } = h;

  async function startSession(env, request, userId) {
    const sid = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').bind(sid, userId, new Date().toISOString()).run();
    return setCookie('sos_session', sid, 60 * 60 * 24 * 30, true, request);
  }

  async function createUser(env, request, { name, email, phone, passwordHash, googleId, facebookId }) {
    const max = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM users').first();
    const id = Number(max.n) + 1, created = new Date().toISOString();
    await env.DB.prepare('INSERT INTO users (id, name, email, password_hash, role, phone, created_at, google_id, facebook_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, name, email, passwordHash || null, 'user', phone || '', created, googleId || null, facebookId || null).run();
    await leadFromSignUp(env, { id, name, email, phone: phone || '' }, cookie(request, 'sos_client'));
    return await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  }

  /* Email a fresh code for a ticket. */
  async function sendCode(env, ticket) {
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_codes WHERE email = ? AND sent_at > ?').bind(ticket.email, new Date(Date.now() - 3600000).toISOString()).first();
    if (Number(recent.n) > MAX_PER_HOUR) return { error: 'Too many codes were requested for this email. Wait an hour and try again.' };
    const code = newCode(), now = new Date().toISOString();
    const flags = await readFlags(env);
    const subject = code + ' is your SOS Realty ' + (ticket.purpose === 'sign-up' ? 'confirmation' : 'sign-in') + ' code';
    const body = [
      'Hi,', '',
      'Your SOS Realty ' + (ticket.purpose === 'sign-up' ? 'confirmation' : 'sign-in') + ' code is:', '',
      '    ' + code, '',
      'It works for ' + CODE_MINUTES + ' minutes. If you did not try to ' + (ticket.purpose === 'sign-up' ? 'create an account' : 'sign in') + ', you can ignore this email; nobody can get in without this code.', '',
      'SOS Realty Group LLC · Janardhan Vangala'
    ].join('\n');
    try {
      await deliver(env, flags, { to: ticket.email, subject, body, draft: false });
    } catch (err) {
      await recordErrors(env, flags, [{ automation: 'Sign-in code email', listing: null, message: 'Could not email a sign-in code to ' + ticket.email + ': ' + (err.message || String(err)) }]).catch(() => {});
      return { error: 'We could not email your code right now. Please try again in a few minutes, or call (702) 215-1838.' };
    }
    await env.DB.prepare('UPDATE login_codes SET code_hash = ?, attempts = 0, expires_at = ?, sent_at = ? WHERE id = ?')
      .bind(await sha(ticket.id + ':' + code), plusMin(CODE_MINUTES), now, ticket.id).run();
    return { ok: true };
  }

  async function newTicket(env, purpose, email, userId, pending) {
    const id = crypto.randomUUID(), now = new Date().toISOString();
    await env.DB.prepare('INSERT INTO login_codes (id, purpose, email, user_id, pending, code_hash, expires_at, sent_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, purpose, email, userId || null, pending ? JSON.stringify(pending) : null, '-', now, '1970-01-01T00:00:00Z', now).run();
    const ticket = { id, purpose, email };
    const sent = await sendCode(env, ticket);
    if (sent.error) { await env.DB.prepare('DELETE FROM login_codes WHERE id = ?').bind(id).run(); return json({ ok: false, error: sent.error }); }
    return json({ ok: true, needCode: true, ticket: id, sentTo: mask(email), minutes: CODE_MINUTES });
  }

  async function signIn(env, request, body) {
    const email = String(body.email || '').trim().toLowerCase();
    const user = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?').bind(email).first();
    if (!user) return json({ ok: false, error: 'No account uses that email. Create one, or continue with Google or Facebook.' });
    if (!user.password_hash) return json({ ok: false, error: 'This account signs in with ' + (user.google_id ? 'Google' : user.facebook_id ? 'Facebook' : 'Google or Facebook') + '. Use that button above.' });
    if (!(await checkPassword(body.password, user.password_hash))) return json({ ok: false, error: 'That password does not match. Check it and try again.' });
    const flags = await readFlags(env);
    const isTest = DEMO_RE.test(email) || (testAccountEmails && (await testAccountEmails(env)).includes(email));
    if (isTest && flags.signin_demo_skip === 'Yes') {
      return json({ ok: true, user: publicUser(user) }, 200, [await startSession(env, request, user.id)]);
    }
    return newTicket(env, 'sign-in', email, user.id, null);
  }

  async function signUp(env, request, body) {
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim().slice(0, 120);
    const phone = String(body.phone || '').trim().slice(0, 40);
    if (!name) return json({ ok: false, error: 'Enter your name.' });
    if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Enter a valid email address.' });
    if (String(body.password || '').length < 8) return json({ ok: false, error: 'Use a password with at least 8 characters.' });
    const existing = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?').bind(email).first();
    if (existing) return json({ ok: false, error: 'An account with that email already exists. Sign in instead.' });
    return newTicket(env, 'sign-up', email, null, { name, phone, passwordHash: await hashPassword(String(body.password)) });
  }

  async function verify(env, request, body) {
    const t = await env.DB.prepare('SELECT * FROM login_codes WHERE id = ?').bind(String(body.ticket || '')).first();
    const code = String(body.code || '').replace(/\D/g, '');
    if (!t || t.used) return json({ ok: false, expired: true, error: 'This code has expired. Start again.' });
    if (t.expires_at < new Date().toISOString()) return json({ ok: false, error: 'That code has expired. Tap "Send a new code".' });
    if (t.attempts >= MAX_TRIES) return json({ ok: false, error: 'Too many wrong tries. Tap "Send a new code".' });
    if (code.length !== 6 || (await sha(t.id + ':' + code)) !== t.code_hash) {
      await env.DB.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?').bind(t.id).run();
      const left = MAX_TRIES - t.attempts - 1;
      return json({ ok: false, error: left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong tries. Tap "Send a new code".' });
    }
    await env.DB.prepare('UPDATE login_codes SET used = 1 WHERE id = ?').bind(t.id).run();
    let user;
    if (t.purpose === 'sign-up') {
      const p = JSON.parse(t.pending || '{}');
      const taken = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?').bind(t.email).first();
      if (taken) return json({ ok: false, error: 'An account with that email already exists. Sign in instead.' });
      user = await createUser(env, request, { name: p.name, email: t.email, phone: p.phone, passwordHash: p.passwordHash });
    } else {
      user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(t.user_id).first();
      if (!user) return json({ ok: false, error: 'That account no longer exists.' });
    }
    await env.DB.prepare('DELETE FROM login_codes WHERE created_at < ?').bind(new Date(Date.now() - 86400000).toISOString()).run().catch(() => {});
    return json({ ok: true, user: publicUser(user), created: t.purpose === 'sign-up' }, 200, [await startSession(env, request, user.id)]);
  }

  async function resend(env, body) {
    const t = await env.DB.prepare('SELECT * FROM login_codes WHERE id = ?').bind(String(body.ticket || '')).first();
    if (!t || t.used) return json({ ok: false, expired: true, error: 'This sign-in has expired. Start again.' });
    if (Date.now() - Date.parse(t.created_at) > 3600000) return json({ ok: false, expired: true, error: 'This sign-in has expired. Start again.' });
    const wait = RESEND_SECONDS - Math.floor((Date.now() - Date.parse(t.sent_at)) / 1000);
    if (wait > 0) return json({ ok: false, error: `Wait ${wait} seconds before asking for a new code.` });
    const sent = await sendCode(env, t);
    if (sent.error) return json({ ok: false, error: sent.error });
    return json({ ok: true, sentTo: mask(t.email) });
  }

  /* ---------- Google and Facebook ---------- */
  const back = (msg, request, extra = []) => {
    const headers = new Headers({ location: '/?auth=' + encodeURIComponent(msg) + '#studio/account' });
    [setCookie('sos_oauth', '', 0, true, request), ...extra].forEach(c => headers.append('Set-Cookie', c));
    return new Response(null, { status: 302, headers });
  };

  async function socialFinish(env, request, provider, { id, email, name }) {
    if (!email || !EMAIL_RE.test(email)) return back(provider === 'facebook' ? 'fb-no-email' : 'no-email', request);
    email = email.toLowerCase();
    const col = provider === 'google' ? 'google_id' : 'facebook_id';
    let user = await env.DB.prepare(`SELECT * FROM users WHERE ${col} = ?`).bind(id).first();
    let created = false;
    if (!user) {
      user = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?').bind(email).first();
      if (user) await env.DB.prepare(`UPDATE users SET ${col} = ? WHERE id = ?`).bind(id, user.id).run();
      else { user = await createUser(env, request, { name: name || email.split('@')[0], email, googleId: provider === 'google' ? id : null, facebookId: provider === 'facebook' ? id : null }); created = true; }
    }
    return back(created ? 'welcome' : 'signed-in', request, [await startSession(env, request, user.id)]);
  }

  async function oauthRoute(env, request, url) {
    const provider = url.pathname.includes('/google') ? 'google' : 'facebook';
    const flags = await readFlags(env);
    if (!signinOptions(env, flags)[provider]) return back('off', request);
    const redirect = url.origin + '/api/auth/' + provider + '/callback';
    if (!url.pathname.endsWith('/callback')) {
      const state = crypto.randomUUID();
      const go = provider === 'google'
        ? 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirect, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' })
        : `https://www.facebook.com/${FB_VERSION}/dialog/oauth?` + new URLSearchParams({ client_id: env.FACEBOOK_APP_ID, redirect_uri: redirect, response_type: 'code', scope: 'email,public_profile', state, ...(url.searchParams.get('rerequest') ? { auth_type: 'rerequest' } : {}) });
      return new Response(null, { status: 302, headers: { location: go, 'Set-Cookie': setCookie('sos_oauth', provider + ':' + state, 600, true, request) } });
    }
    if (url.searchParams.get('error')) return back('cancelled', request);
    if (!url.searchParams.get('state') || cookie(request, 'sos_oauth') !== provider + ':' + url.searchParams.get('state')) return back('expired', request);
    const code = url.searchParams.get('code') || '';
    try {
      if (provider === 'google') {
        const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirect, grant_type: 'authorization_code' }) });
        const tok = await res.json();
        if (!res.ok || !tok.id_token) throw new Error('Google answered ' + res.status + (tok.error_description ? ': ' + tok.error_description : ''));
        // The ID token came straight from Google over HTTPS, so its contents can be trusted without re-checking the signature.
        const p = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(tok.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
        if (p.aud !== env.GOOGLE_CLIENT_ID) throw new Error('Google sign-in token was for another app.');
        if (!p.email || p.email_verified === false) return back('no-email', request);
        return await socialFinish(env, request, 'google', { id: String(p.sub), email: p.email, name: p.name || '' });
      }
      const tr = await fetch(`https://graph.facebook.com/${FB_VERSION}/oauth/access_token?` + new URLSearchParams({ client_id: env.FACEBOOK_APP_ID, client_secret: env.FACEBOOK_APP_SECRET, redirect_uri: redirect, code }));
      const tok = await tr.json();
      if (!tr.ok || !tok.access_token) throw new Error('Facebook answered ' + tr.status + (tok.error && tok.error.message ? ': ' + tok.error.message : ''));
      const me = await (await fetch(`https://graph.facebook.com/${FB_VERSION}/me?` + new URLSearchParams({ fields: 'id,name,email', access_token: tok.access_token }))).json();
      if (!me.id) throw new Error('Facebook did not return the profile.');
      return await socialFinish(env, request, 'facebook', { id: String(me.id), email: me.email || '', name: me.name || '' });
    } catch (err) {
      await recordErrors(env, flags, [{ automation: (provider === 'google' ? 'Google' : 'Facebook') + ' sign-in', listing: null, message: err.message || String(err) }]).catch(() => {});
      return back('failed', request);
    }
  }

  /* Signed-in person adds or changes their own phone number. */
  async function savePhone(env, user, payload) {
    const phone = String(payload.phone || '').trim();
    const digits = phone.replace(/\D/g, '');
    if (phone && (digits.length < 10 || digits.length > 15)) return json({ ok: false, error: 'Enter a phone number with area code, like (702) 555-0123.' }, 400);
    await env.DB.prepare('UPDATE users SET phone = ? WHERE id = ?').bind(phone, user.id).run();
    return json({ ok: true, phone });
  }

  return { signIn, signUp, verify, resend, oauthRoute, savePhone };
}
