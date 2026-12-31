/**
 * Sign-in, email OTP verification, and password reset for visitors and admins.
 *
 * Email sign-up: creates the user with email_verified = 0 and emails a 6-digit OTP
 *   through Cloudflare Email Service (env.EMAIL binding). Users are blocked from
 *   signing in until their email is verified.
 * Email sign-in: verified users sign in with email + password only (no OTP on every
 *   login). Unverified users are blocked (403) and given a verify / resend flow.
 * Password reset: forgot-password emails a purpose-scoped 6-digit OTP through
 *   Cloudflare Email Service, or tells the visitor to create an account when the
 *   email has none. Completing reset
 *   atomically consumes the code, updates password_hash, invalidates all existing
 *   sessions, and marks email_verified = 1 if still unverified.
 * Google / Facebook: the person must share their email address; it becomes their
 *   account email and is marked verified. Phone is optional. Signing in this way to an
 *   account that was never email-verified removes its password, sessions and unused codes,
 *   because whoever registered the address chose that password.
 *
 * Verification & reset codes are cryptographically random (rejection-sampled, no
 * modulo bias), stored as domain-separated SHA-256 hashes, expire after 10 minutes,
 * allow 5 attempts, are consumed atomically on use, and enforce a 30-second cooldown
 * and 6-sends/hour cap per email.
 *
 * DEV COPY: test accounts (Configuration > Test Accounts) and @sosrealty.demo accounts
 * skip sign-up/sign-in OTP verification while "Demo accounts skip the code" is Yes.
 */
import { recordTermsAcceptance } from './agreements.js';
import { lockState, recordFail, lockMessage, breachedCount, BREACHED_MSG, onSignIn, turnstileOk, TURNSTILE_MSG, secFlags } from './security.js';
import { labelTitle, labelName, labelText, labelHtml } from './email-label.js';
import { addColumn } from './db-columns.js';
import { readFlags, recordErrors, EMAIL_RE } from './assumable-automation.js';
import { makeTwoFA } from './twofa.js';

export const AUTH_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS login_codes (
    id TEXT PRIMARY KEY, purpose TEXT NOT NULL, email TEXT NOT NULL, user_id INTEGER, pending TEXT,
    code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL, sent_at TEXT NOT NULL, created_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS login_codes_email ON login_codes (email, created_at)',
  `CREATE TABLE IF NOT EXISTS otp_sends (
    id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, sent_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS otp_sends_email ON otp_sends (email, sent_at)'
];
export const AUTH_RESET_TABLES = ['login_codes', 'otp_sends'];

export const CODE_MINUTES = 10;
export const MAX_TRIES = 5;
export const RESEND_SECONDS = 30;
export const MAX_PER_HOUR = 6;
export const PURPOSE_VERIFY_EMAIL = 'verify-email';
export const PURPOSE_PASSWORD_RESET = 'password-reset';

export const ACCOUNT_EXISTS_MSG = 'An account with this email already exists. Please sign in.';
export const INVALID_CREDENTIALS_MSG = 'That email and password do not match an account. Check them and try again, or create an account if you are new here.';
export const NO_ACCOUNT_MSG = 'We do not have an account with that email. Please create an account.';
const isVerifyPurpose = purpose => purpose === PURPOSE_VERIFY_EMAIL || purpose === 'sign-up';

const DEMO_RE = /@sosrealty\.demo$/i;
const FB_VERSION = 'v19.0';
const UINT32_LIMIT = Math.floor(0x100000000 / 1000000) * 1000000;

/* Columns added to users for OAuth and email OTP verification. */
export async function authMigrate(env) {
  const cols = (await env.DB.prepare('PRAGMA table_info(users)').all()).results.map(c => c.name);
  if (!cols.includes('google_id')) await addColumn(env, 'ALTER TABLE users ADD COLUMN google_id TEXT');
  if (!cols.includes('facebook_id')) await addColumn(env, 'ALTER TABLE users ADD COLUMN facebook_id TEXT');
  if (!cols.includes('email_verified')) {
    // Grandfather pre-existing accounts as verified so current users and admins are not locked out.
    await addColumn(env, 'ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0');
    await env.DB.prepare('UPDATE users SET email_verified = 1').run();
  }
  if (!cols.includes('email_verified_at')) {
    await addColumn(env, 'ALTER TABLE users ADD COLUMN email_verified_at TEXT');
    await env.DB.prepare('UPDATE users SET email_verified_at = COALESCE(created_at, ?) WHERE email_verified = 1 AND email_verified_at IS NULL')
      .bind(new Date().toISOString()).run();
  }
  // Phone numbers are confirmed with a texted code. Numbers saved before this are not marked verified.
  if (!cols.includes('phone_verified')) await addColumn(env, 'ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0');
  if (!cols.includes('phone_verified_at')) await addColumn(env, 'ALTER TABLE users ADD COLUMN phone_verified_at TEXT');
}

/* ---------- Phone verification by text message (Twilio Verify) ----------
 * Needs three Worker secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SID (a Verify Service).
 * Twilio sends the code, checks it, and limits how often codes can be sent to one number. */
export const smsConfigured = env => !!(env && env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SID);
/* A US or international number as +15551234567, or null. 10 digits means a US number. */
export function phoneE164(raw) {
  const s = String(raw || '').trim(), d = s.replace(/\D/g, '');
  if (!d) return null;
  if (!s.startsWith('+') && d.length === 10) return '+1' + d;
  if (!s.startsWith('+') && d.length === 11 && d[0] === '1') return '+' + d;
  if (s.startsWith('+') && d.length >= 10 && d.length <= 15) return '+' + d;
  return null;
}
export const phoneDisplay = e => /^\+1\d{10}$/.test(e) ? `(${e.slice(2, 5)}) ${e.slice(5, 8)}-${e.slice(8)}` : e;
async function twilio(env, path, form) {
  // Keys are trimmed: a space or line break copied with a secret makes Twilio refuse the sign-in (error 20003).
  const sid = String(env.TWILIO_ACCOUNT_SID || '').trim(), tok = String(env.TWILIO_AUTH_TOKEN || '').trim(), svc = String(env.TWILIO_VERIFY_SID || '').trim();
  const res = await fetch(`https://verify.twilio.com/v2/Services/${svc}/${path}`, {
    method: 'POST',
    headers: { authorization: 'Basic ' + btoa(sid + ':' + tok), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form)
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/* Which sign-in buttons the site shows: switched on in Configuration and keys present. */
export function signinOptions(env, flags) {
  return {
    google: flags.signin_google === 'Yes' && !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    facebook: flags.signin_facebook === 'Yes' && !!(env.FACEBOOK_APP_ID && env.FACEBOOK_APP_SECRET)
  };
}

const sha = async s => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
// Domain-separate password-reset hashes from email-verification hashes.
const otpHashDomain = purpose => (purpose === PURPOSE_PASSWORD_RESET ? PURPOSE_PASSWORD_RESET : PURPOSE_VERIFY_EMAIL);
const hashOtp = (purpose, ticketId, code) => sha(`${otpHashDomain(purpose)}:${ticketId}:${code}`);

/* Cryptographically random 6-digit code using rejection sampling (zero modulo bias). */
export function generateOtpCode() {
  const buf = new Uint32Array(1);
  let n;
  do {
    crypto.getRandomValues(buf);
    n = buf[0];
  } while (n >= UINT32_LIMIT);
  return String(n % 1000000).padStart(6, '0');
}

function timingSafeEqual(a, b) {
  const aa = new TextEncoder().encode(String(a || ''));
  const bb = new TextEncoder().encode(String(b || ''));
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

const mask = email => {
  const [u, d] = email.split('@');
  return (u.length <= 2 ? u[0] + '•' : u.slice(0, 2) + '•'.repeat(Math.min(6, u.length - 2))) + '@' + d;
};

export const DEFAULT_OTP_FROM_EMAIL = 'noreply@cherishhomesrealty.com';
export const DEFAULT_OTP_FROM_NAME = 'SOS Realty';

/* Resolve the Cloudflare Email Service From address: Admin Configuration overrides Wrangler var. */
export function resolveOtpSender(env, flags) {
  const flagEmail = flags && typeof flags.otp_from_email === 'string' ? flags.otp_from_email.trim().toLowerCase() : '';
  const envEmail = env && env.OTP_FROM_EMAIL !== undefined
    ? String(env.OTP_FROM_EMAIL).trim().toLowerCase()
    : DEFAULT_OTP_FROM_EMAIL;
  const fromEmail = flagEmail || envEmail;
  const fromName = String((env && env.OTP_FROM_NAME) || DEFAULT_OTP_FROM_NAME).trim() || DEFAULT_OTP_FROM_NAME;
  return { fromEmail, fromName };
}

function validatePassword(password) {
  if (password.length < 8) return 'Use a password with at least 8 characters.';
  if (password.length > 200) return 'That password is too long.';
  return null;
}

export function buildVerificationEmail(code) {
  const subject = `${code} is your SOS Realty verification code`;
  const text = [
    'Hi,',
    '',
    'Your SOS Realty email verification code is:',
    '',
    `    ${code}`,
    '',
    `Enter this code to verify your email address and activate your account. It expires in ${CODE_MINUTES} minutes.`,
    '',
    'If you did not create an account on SOS Realty, you can safely ignore this email.',
    '',
    'SOS Realty Group LLC · Janardhan Vangala'
  ].join('\n');
  const html = [
    '<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f6f4ef;font-family:Arial,Helvetica,sans-serif;color:#0a1830">',
    '<div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2dccd;border-radius:12px;padding:32px">',
    '<p style="margin:0 0 8px;font-size:11px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:#a8792a">SOS Realty Group LLC</p>',
    '<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;color:#0a1830">Verify your email address</h1>',
    '<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#374151">Enter this 6-digit code to finish creating your account:</p>',
    `<div style="margin:0 0 20px;padding:18px;background:#f6f4ef;border:1px solid #e2dccd;border-radius:10px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:bold;letter-spacing:0.35em;color:#0a1830">${code}</div>`,
    `<p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4b5563">This code expires in ${CODE_MINUTES} minutes. If you did not create an account on SOS Realty, you can safely ignore this email.</p>`,
    '<hr style="border:0;border-top:1px solid #e5e7eb;margin:20px 0 12px">',
    '<p style="margin:0;font-size:12px;color:#6b7280">SOS Realty Group LLC · Janardhan Vangala · (702) 215-1838</p>',
    '</div></body></html>'
  ].join('');
  return { subject, text, html };
}

export function buildPasswordResetEmail(code) {
  const subject = `${code} is your SOS Realty password reset code`;
  const text = [
    'Hi,',
    '',
    'Your SOS Realty password reset code is:',
    '',
    `    ${code}`,
    '',
    `Enter this code to choose a new password. It expires in ${CODE_MINUTES} minutes.`,
    '',
    'If you did not request a password reset, you can safely ignore this email — your password will not change.',
    '',
    'SOS Realty Group LLC · Janardhan Vangala'
  ].join('\n');
  const html = [
    '<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f6f4ef;font-family:Arial,Helvetica,sans-serif;color:#0a1830">',
    '<div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2dccd;border-radius:12px;padding:32px">',
    '<p style="margin:0 0 8px;font-size:11px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:#a8792a">SOS Realty Group LLC</p>',
    '<h1 style="margin:0 0 16px;font-size:22px;line-height:1.25;color:#0a1830">Reset your password</h1>',
    '<p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#374151">Enter this 6-digit code to reset your SOS Realty password:</p>',
    `<div style="margin:0 0 20px;padding:18px;background:#f6f4ef;border:1px solid #e2dccd;border-radius:10px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:bold;letter-spacing:0.35em;color:#0a1830">${code}</div>`,
    `<p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4b5563">This code expires in ${CODE_MINUTES} minutes. If you did not request a password reset, you can safely ignore this email — your password will not change.</p>`,
    '<hr style="border:0;border-top:1px solid #e5e7eb;margin:20px 0 12px">',
    '<p style="margin:0;font-size:12px;color:#6b7280">SOS Realty Group LLC · Janardhan Vangala · (702) 215-1838</p>',
    '</div></body></html>'
  ].join('');
  return { subject, text, html };
}

function assertCloudflareEmailConfigured(env, flags) {
  if (!env || !env.EMAIL || typeof env.EMAIL.send !== 'function') {
    const err = new Error('Cloudflare Email Service binding (EMAIL) is not configured on this Worker.');
    err.code = 'E_EMAIL_BINDING_MISSING';
    throw err;
  }
  const { fromEmail, fromName } = resolveOtpSender(env, flags);
  if (!fromEmail || !EMAIL_RE.test(fromEmail)) {
    const err = new Error('Verification sender email is not configured. Set OTP_FROM_EMAIL in Wrangler/Cloudflare or Verification sender email in Admin → Configuration → Sign-in.');
    err.code = 'E_SENDER_NOT_CONFIGURED';
    throw err;
  }
  return { fromEmail, fromName };
}

/* Send an OTP email through Cloudflare Email Service (send_email binding `EMAIL`). */
export async function sendCloudflareOtpEmail(env, flags, { to, subject, text, html }) {
  const { fromEmail, fromName } = assertCloudflareEmailConfigured(env, flags);
  const res = await env.EMAIL.send({
    from: { email: fromEmail, name: labelName(env, fromName) },
    to,
    subject: labelTitle(env, subject),
    text: labelText(env, text),
    html: labelHtml(env, html)
  });
  return { messageId: res && res.messageId ? res.messageId : null };
}

export function makeAuth(h) {
  const { json, cookie, setCookie, hashPassword, checkPassword, publicUser, leadFromSignUp, testAccountEmails } = h;
  const nowMs = typeof h.now === 'function' ? h.now : () => Date.now();
  const isoNow = () => new Date(nowMs()).toISOString();
  const plusMin = m => new Date(nowMs() + m * 60000).toISOString();

  async function isTestEmail(env, email) {
    return DEMO_RE.test(email) || (testAccountEmails && (await testAccountEmails(env)).includes(email));
  }

  async function startSession(env, request, userId) {
    const sid = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').bind(sid, userId, isoNow()).run();
    // Security (Dec 30, 2026): note the device; email the owner when it is a new one (security.js).
    try {
      const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
      if (u) await onSignIn(env, request, u, sid, async (e, msg) => sendCloudflareOtpEmail(e, await readFlags(e), msg));
    } catch (err) { console.log('onSignIn', err && err.message); }
    /* Keep every signed-in browser. A later visit on this browser stays signed in for 30 days. */
    return setCookie('sos_session', sid, 60 * 60 * 24 * 30, true, request);
  }

  /* Two-step sign-in: the second step after the password or Google / Facebook (see twofa.js). */
  const tf = makeTwoFA({ json, setCookie, cookie, startSession, publicUser, twilio, smsConfigured, phoneE164, isoNow, nowMs,
    sendEmail: async (env, msg) => sendCloudflareOtpEmail(env, await readFlags(env), msg) });
  const twofaOrSession = async (env, request, user, okBody) => {
    const g = await tf.gate(env, request, user);
    if (g) return json({ ok: false, code: 'TWOFA_REQUIRED', twofa: true, ...g });
    return json(okBody, 200, [await startSession(env, request, user.id)]);
  };

  async function createUser(env, request, { name, email, phone, passwordHash, googleId, facebookId, emailVerified = false }) {
    const max = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM users').first();
    const id = Number(max.n) + 1;
    const created = isoNow();
    const verified = emailVerified ? 1 : 0;
    const verifiedAt = verified ? created : null;
    await env.DB.prepare(
      'INSERT INTO users (id, name, email, password_hash, role, phone, created_at, google_id, facebook_id, email_verified, email_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(id, name, email, passwordHash || null, 'user', phone || '', created, googleId || null, facebookId || null, verified, verifiedAt).run();
    await leadFromSignUp(env, { id, name, email, phone: phone || '' }, cookie(request, 'sos_client'));
    return await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  }

  /* Enforce per-email hourly cap and resend cooldown using the immutable otp_sends log. */
  async function checkSendLimits(env, email) {
    const now = nowMs();
    const hourAgo = new Date(now - 3600000).toISOString();
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM otp_sends WHERE email = ? AND sent_at > ?').bind(email, hourAgo).first();
    if (Number(recent && recent.n) >= MAX_PER_HOUR) {
      return { status: 429, error: 'Too many verification codes were requested for this email. Wait an hour and try again.' };
    }
    const last = await env.DB.prepare('SELECT sent_at FROM otp_sends WHERE email = ? ORDER BY id DESC LIMIT 1').bind(email).first();
    if (last && last.sent_at) {
      const elapsed = Math.floor((now - Date.parse(last.sent_at)) / 1000);
      const wait = RESEND_SECONDS - elapsed;
      if (wait > 0) {
        return { status: 429, cooldown: true, retryAfter: wait, error: `Wait ${wait} seconds before asking for a new code.` };
      }
    }
    return { ok: true };
  }

  /* Send a fresh 6-digit OTP via Cloudflare Email Service and persist it scoped by purpose. */
  async function sendAndPersistOtp(env, { ticketId, userId, email, purpose = PURPOSE_VERIFY_EMAIL, isNewTicket }) {
    const limits = await checkSendLimits(env, email);
    if (!limits.ok) return limits;
    const code = generateOtpCode();
    const flags = await readFlags(env);
    const isReset = purpose === PURPOSE_PASSWORD_RESET;
    const { subject, text, html } = isReset ? buildPasswordResetEmail(code) : buildVerificationEmail(code);
    try {
      await sendCloudflareOtpEmail(env, flags, { to: email, subject, text, html });
    } catch (err) {
      const errorCode = err && typeof err === 'object' && 'code' in err && err.code ? String(err.code) : undefined;
      const errMsg = err && err.message ? err.message : String(err);
      const detail = (errorCode ? `[${errorCode}] ` : '') + errMsg;
      const label = isReset ? 'Password reset OTP' : 'Email verification OTP';
      console.error(`[auth] ${label} send failed:`, { code: errorCode || null, message: errMsg, to: email });
      await recordErrors(env, flags, [{
        automation: label,
        listing: null,
        message: 'Could not email a ' + (isReset ? 'password reset' : 'verification') + ' code to ' + email + ': ' + detail
      }]).catch(() => {});
      return {
        status: 503,
        ...(errorCode ? { errorCode } : {}),
        error: 'We could not email your ' + (isReset ? 'password reset' : 'verification') + ' code right now. Please try again in a few minutes, or call (702) 215-1838.'
      };
    }
    const nowIso = isoNow();
    const expiresAt = plusMin(CODE_MINUTES);
    const codeHash = await hashOtp(purpose, ticketId, code);
    const invalidatePrior = isReset
      ? (userId != null
          ? env.DB.prepare('UPDATE login_codes SET used = 1 WHERE (user_id = ? OR lower(email) = ?) AND purpose = ? AND id <> ? AND used = 0').bind(userId, email, PURPOSE_PASSWORD_RESET, ticketId)
          : env.DB.prepare('UPDATE login_codes SET used = 1 WHERE lower(email) = ? AND purpose = ? AND id <> ? AND used = 0').bind(email, PURPOSE_PASSWORD_RESET, ticketId))
      : (userId != null
          ? env.DB.prepare("UPDATE login_codes SET used = 1 WHERE (user_id = ? OR lower(email) = ?) AND purpose IN (?, 'sign-up') AND id <> ? AND used = 0").bind(userId, email, PURPOSE_VERIFY_EMAIL, ticketId)
          : env.DB.prepare("UPDATE login_codes SET used = 1 WHERE lower(email) = ? AND purpose IN (?, 'sign-up') AND id <> ? AND used = 0").bind(email, PURPOSE_VERIFY_EMAIL, ticketId));
    const stmts = [
      env.DB.prepare('INSERT INTO otp_sends (email, sent_at) VALUES (?, ?)').bind(email, nowIso),
      invalidatePrior
    ];
    if (isNewTicket) {
      stmts.push(
        env.DB.prepare(
          'INSERT INTO login_codes (id, purpose, email, user_id, pending, code_hash, attempts, used, expires_at, sent_at, created_at) VALUES (?, ?, ?, ?, NULL, ?, 0, 0, ?, ?, ?)'
        ).bind(ticketId, purpose, email, userId, codeHash, expiresAt, nowIso, nowIso)
      );
    } else {
      stmts.push(
        env.DB.prepare('UPDATE login_codes SET code_hash = ?, attempts = 0, used = 0, expires_at = ?, sent_at = ? WHERE id = ? AND purpose = ?')
          .bind(codeHash, expiresAt, nowIso, ticketId, purpose)
      );
    }
    await env.DB.batch(stmts);
    return { ok: true, ticket: ticketId };
  }

  /* Issue a fresh verification ticket for an unverified user who proved their password,
   * or reuse their active ticket during the resend cooldown. */
  async function issueOrReuseVerification(env, user) {
    const email = String(user.email || '').trim().toLowerCase();
    const nowIso = isoNow();
    const active = await env.DB.prepare(
      "SELECT id FROM login_codes WHERE user_id = ? AND purpose IN (?, 'sign-up') AND used = 0 AND expires_at >= ? ORDER BY created_at DESC LIMIT 1"
    ).bind(user.id, PURPOSE_VERIFY_EMAIL, nowIso).first();

    const ticketId = crypto.randomUUID();
    const sent = await sendAndPersistOtp(env, { ticketId, userId: user.id, email, isNewTicket: true, purpose: PURPOSE_VERIFY_EMAIL });
    if (sent.ok) {
      return { ok: true, ticket: sent.ticket, fresh: true };
    }
    if (sent.cooldown && active) {
      return { ok: true, ticket: active.id, fresh: false, retryAfter: sent.retryAfter };
    }
    return {
      ok: false,
      status: sent.status,
      error: sent.error,
      ...(sent.retryAfter ? { retryAfter: sent.retryAfter } : {}),
      ...(sent.errorCode ? { errorCode: sent.errorCode } : {}),
      ...(active ? { ticket: active.id } : {})
    };
  }

  async function signUp(env, request, body) {
    const email = String(body.email || '').trim().toLowerCase();
    const name = String(body.name || '').trim().slice(0, 120);
    const phone = String(body.phone || '').trim().slice(0, 40);
    const password = String(body.password || '');
    if (!name) return json({ ok: false, error: 'Enter your name.' }, 400);
    if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Enter a valid email address.' }, 400);
    // Dec 30, 2026: email first. The sign-up form no longer asks for a password: the email is verified with a code,
    // then the password is set (setPassword). A password sent here (older pages) is still accepted.
    const emailFirst = !password;
    if (!emailFirst) { const pwErr = validatePassword(password); if (pwErr) return json({ ok: false, error: pwErr }, 400); if (await breachedCount(env, password)) return json({ ok: false, code: 'BREACHED', error: BREACHED_MSG }, 400); }
    // Bot check (Turnstile), when switched on and set up.
    if (!(await turnstileOk(env, request))) return json({ ok: false, code: 'TURNSTILE', error: TURNSTILE_MSG }, 403);

    const existing = await env.DB.prepare('SELECT id, email, password_hash, email_verified FROM users WHERE lower(email) = ?').bind(email).first();
    if (existing) {
      // The same person retrying Create account on their own unverified account (same password)
      // goes straight back to the code screen. Anyone else is sent to Sign in: the stored password
      // is never replaced here and no code is emailed, so only Forgot password can change it.
      // Email first: an unverified account gets a code again. Only the person who reads that inbox can use it,
      // and they set the password after verifying, so nobody else's password is kept or learned.
      const sameOwner = !existing.email_verified && (emailFirst || (!!existing.password_hash &&
        (await checkPassword(password, existing.password_hash))));
      if (!sameOwner) {
        return json({ ok: false, code: 'ACCOUNT_EXISTS', error: ACCOUNT_EXISTS_MSG }, 409);
      }
      const resumed = await issueOrReuseVerification(env, existing);
      if (resumed.ok) {
        return json({
          ok: true,
          needCode: true,
          needsVerification: true,
          ticket: resumed.ticket,
          sentTo: mask(email),
          minutes: CODE_MINUTES,
          ...(resumed.retryAfter ? { retryAfter: resumed.retryAfter } : {})
        });
      }
      return json({
        ok: false,
        code: 'EMAIL_NOT_VERIFIED',
        needsVerification: true,
        ...(resumed.ticket ? { needCode: true, ticket: resumed.ticket, sentTo: mask(email), minutes: CODE_MINUTES } : {}),
        ...(resumed.errorCode ? { emailErrorCode: resumed.errorCode } : {}),
        error: resumed.error
      }, resumed.status || 503);
    }

    const flags = await readFlags(env);
    const passwordHash = emailFirst ? null : await hashPassword(password);
    if ((await isTestEmail(env, email)) && flags.signin_demo_skip === 'Yes') {
      const user = await createUser(env, request, { name, email, phone, passwordHash, emailVerified: true });
      if (body.terms === true) await recordTermsAcceptance(env, request, user).catch(e => console.log('terms record', e && e.message));
      if (emailFirst) return json({ ok: true, verified: true, needPassword: true, ...(await issueSetPassword(env, user)) });
      return json({ ok: true, user: publicUser(user), created: true }, 200, [await startSession(env, request, user.id)]);
    }

    const limits = await checkSendLimits(env, email);
    if (!limits.ok) return json({ ok: false, error: limits.error }, limits.status || 429);

    const user = await createUser(env, request, { name, email, phone, passwordHash, emailVerified: false });
    // Agreements (Dec 30, 2026): keep a record of "I agree to the Terms of use and Privacy policy", with a copy of both.
    if (body.terms === true) await recordTermsAcceptance(env, request, user).catch(e => console.log('terms record', e && e.message));
    const ticketId = crypto.randomUUID();
    const sent = await sendAndPersistOtp(env, { ticketId, userId: user.id, email, purpose: PURPOSE_VERIFY_EMAIL, isNewTicket: true });
    if (!sent.ok) {
      return json({
        ok: false,
        needsVerification: true,
        ...(sent.errorCode ? { emailErrorCode: sent.errorCode } : {}),
        error: sent.error
      }, sent.status || 503);
    }
    return json({ ok: true, needCode: true, needsVerification: true, ticket: sent.ticket, sentTo: mask(email), minutes: CODE_MINUTES });
  }

  async function signIn(env, request, body) {
    const email = String(body.email || '').trim().toLowerCase();
    // Security (Dec 30, 2026): sign-in pauses after too many wrong passwords for this email or from this network.
    const lock = await lockState(env, request, email);
    if (lock.locked) return json({ ok: false, code: 'LOCKED', error: lockMessage(lock.minutes) }, 429);
    const wrong = async () => {
      const f = await recordFail(env, request, email);
      if (f.justLocked && f.byEmail) {
        const s = await secFlags(env);
        const u = s.lockEmail ? await env.DB.prepare('SELECT name, email FROM users WHERE lower(email) = ?').bind(email).first() : null;
        if (u) await sendCloudflareOtpEmail(env, await readFlags(env), {
          to: u.email, subject: 'Too many wrong passwords on your Cherish Homes account',
          text: `Hi ${String(u.name || '').split(' ')[0] || 'there'},\n\nSomeone just typed the wrong password for your account ${s.tries} times, so sign-in is paused for ${f.minutes} minutes.\n\nIf this was you, wait a few minutes or use "Forgot password?" on the sign-in page.\nIf it was not you, your account is safe: nobody signed in. Consider changing your password and turning on two-step sign-in in Account → Settings.\n`,
          html: `<p>Hi ${String(u.name || '').split(' ')[0] || 'there'},</p><p>Someone just typed the wrong password for your account ${s.tries} times, so sign-in is paused for <b>${f.minutes} minutes</b>.</p><p>If this was you, wait a few minutes or use <b>Forgot password?</b> on the sign-in page.</p><p>If it was not you, your account is safe: nobody signed in. Consider changing your password and turning on two-step sign-in in Account → Settings.</p>`
        }).catch(() => {});
      }
      return f.locked ? json({ ok: false, code: 'LOCKED', error: lockMessage(f.minutes) }, 429) : json({ ok: false, code: 'INVALID_CREDENTIALS', error: INVALID_CREDENTIALS_MSG }, 401);
    };
    const user = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?').bind(email).first();
    if (!user) return wrong();
    if (!user.password_hash && !user.google_id && !user.facebook_id) {
      // Sign-up was started but no password was set yet.
      if (!user.email_verified) {
        const resumed = await issueOrReuseVerification(env, user);
        if (resumed.ok) return json({ ok: false, code: 'EMAIL_NOT_VERIFIED', needsVerification: true, needCode: true, ticket: resumed.ticket, sentTo: mask(email), minutes: CODE_MINUTES,
          ...(resumed.retryAfter ? { retryAfter: resumed.retryAfter } : {}), error: `Finish creating your account: enter the 6-digit code we sent to ${mask(email)}, then choose your password.` }, 403);
        return json({ ok: false, error: resumed.error || 'Please try again in a few minutes.' }, resumed.status || 503);
      }
      return json({ ok: false, code: 'NO_PASSWORD', error: 'This account has no password yet. Tap "Forgot password?" to get a code and choose one.' }, 400);
    }
    if (!user.password_hash) {
      return json({ ok: false, error: 'This account signs in with ' + (user.google_id ? 'Google' : user.facebook_id ? 'Facebook' : 'Google or Facebook') + '. Use that button above.' }, 400);
    }
    if (!(await checkPassword(body.password, user.password_hash))) return wrong();

    const flags = await readFlags(env);
    if ((await isTestEmail(env, email)) && flags.signin_demo_skip === 'Yes') {
      return twofaOrSession(env, request, user, { ok: true, user: publicUser(user) });
    }

    if (!user.email_verified) {
      const resumed = await issueOrReuseVerification(env, user);
      if (resumed.ok && resumed.fresh) {
        return json({
          ok: false,
          code: 'EMAIL_NOT_VERIFIED',
          needsVerification: true,
          needCode: true,
          ticket: resumed.ticket,
          sentTo: mask(email),
          minutes: CODE_MINUTES,
          error: `Please verify your email before signing in. We sent a 6-digit verification code to ${mask(email)}.`
        }, 403);
      }
      if (resumed.ok && !resumed.fresh) {
        return json({
          ok: false,
          code: 'EMAIL_NOT_VERIFIED',
          needsVerification: true,
          needCode: true,
          ticket: resumed.ticket,
          sentTo: mask(email),
          minutes: CODE_MINUTES,
          retryAfter: resumed.retryAfter,
          error: `Verify your email before signing in. Enter the 6-digit code sent to ${mask(email)}, or request a new one in ${resumed.retryAfter}s.`
        }, 403);
      }
      return json({
        ok: false,
        code: 'EMAIL_NOT_VERIFIED',
        needsVerification: true,
        ...(resumed.ticket ? { needCode: true, ticket: resumed.ticket, sentTo: mask(email), minutes: CODE_MINUTES } : {}),
        ...(resumed.errorCode ? { emailErrorCode: resumed.errorCode } : {}),
        error: `Please verify your email before signing in. ${resumed.error}`
      }, 403);
    }

    return twofaOrSession(env, request, user, { ok: true, user: publicUser(user) });
  }

  async function verify(env, request, body) {
    const t = await env.DB.prepare('SELECT * FROM login_codes WHERE id = ?').bind(String(body.ticket || '')).first();
    const code = String(body.code || '').replace(/\D/g, '');
    const nowIso = isoNow();
    if (!t || t.used) return json({ ok: false, expired: true, error: 'This code has already been used or expired. Request a new code.' }, 400);
    if (!isVerifyPurpose(t.purpose)) {
      return json({ ok: false, expired: true, error: 'This code is not valid for email verification. Request a new code.' }, 400);
    }
    if (t.expires_at < nowIso) return json({ ok: false, error: 'That code has expired. Tap "Send a new code".' }, 400);
    if (t.attempts >= MAX_TRIES) return json({ ok: false, error: 'Too many wrong tries. Tap "Send a new code".' }, 429);

    let matched = false;
    if (code.length === 6) {
      const expectedHash = await hashOtp(t.purpose, t.id, code);
      matched = timingSafeEqual(expectedHash, t.code_hash);
      if (!matched && t.purpose === 'sign-up') {
        // Legacy pre-domain-separation hash format for in-flight tickets.
        matched = timingSafeEqual(await sha(t.id + ':' + code), t.code_hash);
      }
    }
    if (!matched) {
      const upd = await env.DB.prepare(
        'UPDATE login_codes SET attempts = attempts + 1 WHERE id = ? AND purpose = ? AND used = 0 AND attempts < ?'
      ).bind(t.id, t.purpose, MAX_TRIES).run();
      if (!upd.meta || upd.meta.changes !== 1) {
        return json({ ok: false, error: 'Too many wrong tries. Tap "Send a new code".' }, 429);
      }
      const left = Math.max(0, MAX_TRIES - t.attempts - 1);
      return json({
        ok: false,
        error: left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong tries. Tap "Send a new code".'
      }, left > 0 ? 400 : 429);
    }

    // Consume atomically so concurrent requests cannot redeem the same code twice.
    const consume = await env.DB.prepare(
      'UPDATE login_codes SET used = 1 WHERE id = ? AND purpose = ? AND used = 0 AND attempts < ? AND expires_at >= ?'
    ).bind(t.id, t.purpose, MAX_TRIES, nowIso).run();
    if (!consume.meta || consume.meta.changes !== 1) {
      return json({ ok: false, expired: true, error: 'This code has already been used or expired. Request a new code.' }, 400);
    }

    let user;
    if (t.user_id != null) {
      await env.DB.prepare('UPDATE users SET email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?')
        .bind(nowIso, t.user_id).run();
      user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(t.user_id).first();
      if (!user) return json({ ok: false, error: 'That account no longer exists.' }, 404);
      await env.DB.prepare("UPDATE login_codes SET used = 1 WHERE (user_id = ? OR lower(email) = ?) AND purpose IN (?, 'sign-up') AND used = 0")
        .bind(user.id, t.email.toLowerCase(), PURPOSE_VERIFY_EMAIL).run();
      // Email first (Dec 30, 2026): verified, now choose a password. No session until the password is set.
      if (!user.password_hash && !user.google_id && !user.facebook_id) {
        return json({ ok: true, verified: true, needPassword: true, name: user.name, ...(await issueSetPassword(env, user)) });
      }
    } else if (t.purpose === 'sign-up') {
      // Backwards compatibility for in-flight pre-migration sign-up tickets.
      const p = JSON.parse(t.pending || '{}');
      const taken = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?').bind(t.email).first();
      if (taken) return json({ ok: false, code: 'ACCOUNT_EXISTS', error: ACCOUNT_EXISTS_MSG }, 409);
      user = await createUser(env, request, { name: p.name, email: t.email, phone: p.phone, passwordHash: p.passwordHash, emailVerified: true });
    } else {
      return json({ ok: false, error: 'That account no longer exists.' }, 404);
    }

    const dayAgo = new Date(nowMs() - 86400000).toISOString();
    await env.DB.prepare('DELETE FROM login_codes WHERE created_at < ?').bind(dayAgo).run().catch(() => {});
    await env.DB.prepare('DELETE FROM otp_sends WHERE sent_at < ?').bind(dayAgo).run().catch(() => {});
    return json({ ok: true, user: publicUser(user), verified: true, created: true }, 200, [await startSession(env, request, user.id)]);
  }

  /* Email first (Dec 30, 2026): after the email code is accepted, a one-time pass (30 minutes) lets the person
     choose a password. Stored hashed in login_codes (purpose 'set-password'); the session starts only after. */
  const SET_PW_MINUTES = 30;
  async function issueSetPassword(env, user) {
    const id = crypto.randomUUID(), token = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
    const now = isoNow(), exp = new Date(nowMs() + SET_PW_MINUTES * 60000).toISOString();
    await env.DB.prepare("UPDATE login_codes SET used = 1 WHERE user_id = ? AND purpose = 'set-password' AND used = 0").bind(user.id).run();
    await env.DB.prepare('INSERT INTO login_codes (id, purpose, email, user_id, code_hash, attempts, used, expires_at, sent_at, created_at) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?)')
      .bind(id, 'set-password', String(user.email).toLowerCase(), user.id, await sha('set-password:' + id + ':' + token), exp, now, now).run();
    return { setTicket: id, setToken: token, minutes: SET_PW_MINUTES };
  }
  async function setPassword(env, request, body) {
    const password = String(body.password || ''), id = String(body.ticket || '').slice(0, 64), token = String(body.token || '').slice(0, 100);
    const pwErr = validatePassword(password);
    if (pwErr) return json({ ok: false, error: pwErr }, 400);
    if (await breachedCount(env, password)) return json({ ok: false, code: 'BREACHED', error: BREACHED_MSG }, 400);
    const t = await env.DB.prepare("SELECT * FROM login_codes WHERE id = ? AND purpose = 'set-password'").bind(id).first();
    const nowIso = isoNow();
    if (!t || t.used || t.expires_at < nowIso || t.attempts >= MAX_TRIES) return json({ ok: false, expired: true, error: 'This step has expired. Sign in with your email to get a new code, or use "Forgot password?".' }, 400);
    if (!timingSafeEqual(await sha('set-password:' + t.id + ':' + token), t.code_hash)) {
      await env.DB.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?').bind(t.id).run();
      return json({ ok: false, expired: true, error: 'This step is not valid. Sign in with your email to get a new code.' }, 400);
    }
    const consume = await env.DB.prepare('UPDATE login_codes SET used = 1 WHERE id = ? AND used = 0 AND expires_at >= ?').bind(t.id, nowIso).run();
    if (!consume.meta || consume.meta.changes !== 1) return json({ ok: false, expired: true, error: 'This step has already been used. Sign in with your new password.' }, 400);
    const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(t.user_id).first();
    if (!user) return json({ ok: false, error: 'That account no longer exists.' }, 404);
    if (!user.email_verified) return json({ ok: false, error: 'Verify your email first.' }, 400);
    if (user.password_hash) return json({ ok: false, error: 'This account already has a password. Sign in, or use "Forgot password?".' }, 400);
    await env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND password_hash IS NULL').bind(await hashPassword(password), user.id).run();
    const fresh = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first();
    return json({ ok: true, user: publicUser(fresh), created: true, verified: true }, 200, [await startSession(env, request, user.id)]);
  }

  async function resend(env, body) {
    const ticketId = String(body.ticket || '').trim();
    const t = ticketId ? await env.DB.prepare('SELECT * FROM login_codes WHERE id = ?').bind(ticketId).first() : null;
    if (!t) return json({ ok: false, expired: true, error: 'This verification session has expired. Sign in again to get a new code.' }, 400);
    if (!isVerifyPurpose(t.purpose)) {
      return json({ ok: false, expired: true, error: 'This code is not valid for email verification.' }, 400);
    }
    if (nowMs() - Date.parse(t.created_at) > 3600000) {
      return json({ ok: false, expired: true, error: 'This verification session has expired. Sign in again to get a new code.' }, 400);
    }
    if (t.user_id != null) {
      const user = await env.DB.prepare('SELECT id, email, email_verified FROM users WHERE id = ?').bind(t.user_id).first();
      if (!user) return json({ ok: false, expired: true, error: 'That account no longer exists.' }, 404);
      if (user.email_verified) {
        return json({ ok: false, expired: true, alreadyVerified: true, error: 'Your email is already verified. Sign in with your password.' }, 400);
      }
    } else if (t.used) {
      return json({ ok: false, expired: true, error: 'This verification session has expired. Start again.' }, 400);
    }

    const sent = await sendAndPersistOtp(env, { ticketId: t.id, userId: t.user_id, email: t.email, purpose: t.purpose, isNewTicket: false });
    if (!sent.ok) {
      return json({
        ok: false,
        ...(sent.retryAfter ? { retryAfter: sent.retryAfter } : {}),
        ...(sent.errorCode ? { emailErrorCode: sent.errorCode } : {}),
        error: sent.error
      }, sent.status || 400);
    }
    return json({ ok: true, ticket: t.id, sentTo: mask(t.email), minutes: CODE_MINUTES });
  }

  /* ---------- Password reset (purpose-scoped) ---------- */
  async function forgotPassword(env, body) {
    const email = String(body.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Enter a valid email address.' }, 400);

    const user = await env.DB.prepare('SELECT id, email FROM users WHERE lower(email) = ?').bind(email).first();
    if (!user) return json({ ok: false, code: 'NO_ACCOUNT', error: NO_ACCOUNT_MSG }, 404);

    const flags = await readFlags(env);
    try {
      assertCloudflareEmailConfigured(env, flags);
    } catch (err) {
      const errorCode = err && typeof err === 'object' && 'code' in err && err.code ? String(err.code) : undefined;
      const errMsg = err && err.message ? err.message : String(err);
      const detail = (errorCode ? `[${errorCode}] ` : '') + errMsg;
      console.error('[auth] Password reset OTP send failed:', { code: errorCode || null, message: errMsg, to: email });
      await recordErrors(env, flags, [{
        automation: 'Password reset OTP',
        listing: null,
        message: 'Could not email a password reset code to ' + email + ': ' + detail
      }]).catch(() => {});
      return json({
        ok: false,
        ...(errorCode ? { emailErrorCode: errorCode } : {}),
        error: 'We could not email your password reset code right now. Please try again in a few minutes, or call (702) 215-1838.'
      }, 503);
    }

    const limits = await checkSendLimits(env, email);
    if (!limits.ok) {
      return json({ ok: false, ...(limits.retryAfter ? { retryAfter: limits.retryAfter } : {}), error: limits.error }, limits.status || 429);
    }

    const ticketId = crypto.randomUUID();
    const sent = await sendAndPersistOtp(env, { ticketId, userId: user.id, email, purpose: PURPOSE_PASSWORD_RESET, isNewTicket: true });
    if (!sent.ok) {
      return json({
        ok: false,
        ...(sent.retryAfter ? { retryAfter: sent.retryAfter } : {}),
        ...(sent.errorCode ? { emailErrorCode: sent.errorCode } : {}),
        error: sent.error
      }, sent.status || 503);
    }

    return json({
      ok: true,
      sentTo: mask(email),
      minutes: CODE_MINUTES,
      message: 'We sent a 6-digit password reset code to ' + mask(email) + '. Check your inbox.'
    });
  }

  async function resetPassword(env, request, body) {
    const email = String(body.email || '').trim().toLowerCase();
    const code = String(body.code || '').replace(/\D/g, '');
    const password = String(body.password || '');
    if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Enter a valid email address.' }, 400);
    if (code.length !== 6) return json({ ok: false, error: 'Enter the 6-digit code from the email.' }, 400);
    const pwErr = validatePassword(password);
    if (pwErr) return json({ ok: false, error: pwErr }, 400);
    if (await breachedCount(env, password)) return json({ ok: false, code: 'BREACHED', error: BREACHED_MSG }, 400);

    const nowIso = isoNow();
    const t = await env.DB.prepare(
      'SELECT * FROM login_codes WHERE lower(email) = ? AND purpose = ? AND used = 0 ORDER BY created_at DESC LIMIT 1'
    ).bind(email, PURPOSE_PASSWORD_RESET).first();
    if (!t) return json({ ok: false, error: 'Invalid or expired reset code. Request a new code.' }, 400);
    if (t.expires_at < nowIso) return json({ ok: false, expired: true, error: 'That reset code has expired. Request a new code.' }, 400);
    if (t.attempts >= MAX_TRIES) return json({ ok: false, error: 'Too many wrong tries. Request a new reset code.' }, 429);

    const expectedHash = await hashOtp(PURPOSE_PASSWORD_RESET, t.id, code);
    if (!timingSafeEqual(expectedHash, t.code_hash)) {
      const upd = await env.DB.prepare(
        'UPDATE login_codes SET attempts = attempts + 1 WHERE id = ? AND purpose = ? AND used = 0 AND attempts < ?'
      ).bind(t.id, PURPOSE_PASSWORD_RESET, MAX_TRIES).run();
      if (!upd.meta || upd.meta.changes !== 1) {
        return json({ ok: false, error: 'Too many wrong tries. Request a new reset code.' }, 429);
      }
      const left = Math.max(0, MAX_TRIES - t.attempts - 1);
      return json({
        ok: false,
        error: left > 0 ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong tries. Request a new reset code.'
      }, left > 0 ? 400 : 429);
    }

    // Consume atomically so concurrent reset attempts cannot redeem the same code twice.
    const consume = await env.DB.prepare(
      'UPDATE login_codes SET used = 1 WHERE id = ? AND purpose = ? AND used = 0 AND attempts < ? AND expires_at >= ?'
    ).bind(t.id, PURPOSE_PASSWORD_RESET, MAX_TRIES, nowIso).run();
    if (!consume.meta || consume.meta.changes !== 1) {
      return json({ ok: false, expired: true, error: 'This reset code has already been used or expired. Request a new code.' }, 400);
    }

    const user = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(t.user_id).first();
    if (!user) return json({ ok: false, error: 'That account no longer exists.' }, 404);

    const passwordHash = await hashPassword(password);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET password_hash = ?, email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?')
        .bind(passwordHash, nowIso, user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      env.DB.prepare('UPDATE login_codes SET used = 1 WHERE (user_id = ? OR lower(email) = ?) AND used = 0').bind(user.id, email)
    ]);

    const dayAgo = new Date(nowMs() - 86400000).toISOString();
    await env.DB.prepare('DELETE FROM login_codes WHERE created_at < ?').bind(dayAgo).run().catch(() => {});
    await env.DB.prepare('DELETE FROM otp_sends WHERE sent_at < ?').bind(dayAgo).run().catch(() => {});
    return json(
      { ok: true, message: 'Your password has been reset. Sign in with your new password.' },
      200,
      [setCookie('sos_session', '', 0, true, request)]
    );
  }

  /* ---------- Google and Facebook ---------- */
  const back = (msg, request, extra = []) => {
    const headers = new Headers({ location: '/?auth=' + encodeURIComponent(msg) + '#studio/account' });
    [setCookie('sos_oauth', '', 0, true, request), ...extra].forEach(c => headers.append('Set-Cookie', c));
    return new Response(null, { status: 302, headers });
  };

  /* Google or Facebook has proved who owns this email, but nobody has proved the password on an
   * unverified account: whoever registered the address chose it. Verify the account without that
   * password, and end every session and unused code issued before the owner arrived. */
  async function claimUnverifiedAccount(env, user, nowIso, providerCol, providerId) {
    const email = String(user.email || '').toLowerCase();
    await env.DB.batch([
      providerCol
        ? env.DB.prepare(`UPDATE users SET ${providerCol} = ?, password_hash = NULL, email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?`)
            .bind(providerId, nowIso, user.id)
        : env.DB.prepare('UPDATE users SET password_hash = NULL, email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?')
            .bind(nowIso, user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM login_codes WHERE (user_id = ? OR lower(email) = ?) AND used = 0').bind(user.id, email)
    ]);
  }

  async function socialFinish(env, request, provider, { id, email, name }) {
    if (!email || !EMAIL_RE.test(email)) return back(provider === 'facebook' ? 'fb-no-email' : 'no-email', request);
    email = email.toLowerCase();
    const col = provider === 'google' ? 'google_id' : 'facebook_id';
    let user = await env.DB.prepare(`SELECT * FROM users WHERE ${col} = ?`).bind(id).first();
    let created = false;
    const nowIso = isoNow();
    if (!user) {
      user = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?').bind(email).first();
      if (user && !user.email_verified) {
        await claimUnverifiedAccount(env, user, nowIso, col, id);
      } else if (user) {
        await env.DB.prepare(`UPDATE users SET ${col} = ?, email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?`)
          .bind(id, nowIso, user.id).run();
      } else {
        user = await createUser(env, request, {
          name: name || email.split('@')[0],
          email,
          googleId: provider === 'google' ? id : null,
          facebookId: provider === 'facebook' ? id : null,
          emailVerified: true
        });
        created = true;
      }
    } else if (!user.email_verified) {
      await claimUnverifiedAccount(env, user, nowIso);
    }
    if (!created) {
      const g = await tf.gate(env, request, user);
      if (g) {
        const headers = new Headers({ location: '/?auth=twofa&t=' + encodeURIComponent(g.ticket) + '&m=' + encodeURIComponent(g.method) + '&to=' + encodeURIComponent(g.sentTo || '') + '#studio/account' });
        headers.append('Set-Cookie', setCookie('sos_oauth', '', 0, true, request));
        return new Response(null, { status: 302, headers });
      }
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
        const res = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirect, grant_type: 'authorization_code' })
        });
        const tok = await res.json();
        if (!res.ok || !tok.id_token) throw new Error('Google answered ' + res.status + (tok.error_description ? ': ' + tok.error_description : ''));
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

  /* Signed-in person removes their phone number. Adding or changing one goes through phoneStart / phoneVerify. */
  async function savePhone(env, user, payload) {
    if (String(payload.phone || '').trim()) return json({ ok: false, error: 'Confirm the number with the code we text you first.' }, 400);
    await env.DB.prepare('UPDATE users SET phone = ?, phone_verified = 0, phone_verified_at = NULL WHERE id = ?').bind('', user.id).run();
    return json({ ok: true, phone: '' });
  }

  /* Step 1: text a 6-digit code to the number. */
  async function phoneStart(env, user, payload) {
    const e164 = phoneE164(payload.phone);
    if (!e164) return json({ ok: false, error: 'Enter a mobile number with area code, like (702) 555-0123.' }, 400);
    if (!smsConfigured(env)) return json({ ok: false, error: 'Text message codes are not set up on this site yet, so a phone number can’t be added right now.' }, 503);
    const { status, data } = await twilio(env, 'Verifications', { To: e164, Channel: 'sms' });
    if (status === 429 || data.code === 60203) return json({ ok: false, error: 'Too many codes were sent to this number. Wait 10 minutes and try again.' }, 429);
    if (data.code === 60200 || data.code === 21614 || data.code === 60205) return json({ ok: false, error: 'That number can’t receive text messages. Enter a mobile number.' }, 400);
    if (status >= 300 || !data.sid) {
      // Dec 25, 2026: say why. Admins see Twilio's own code and reason; everyone gets a plain hint for setup problems.
      console.log('twilio verify failed', status, data.code, data.message);
      const why = { 20003: 'the Twilio Account SID or Auth Token is not right', 20404: 'the Verify Service SID was not found in this Twilio account',
        60410: 'Twilio blocked this number (fraud protection)', 60605: 'texts to this country are turned off in Twilio (Verify → Geo permissions)', 21608: 'the Twilio account can only text verified numbers' }[data.code];
      const tail = user && user.role === 'admin' ? ` (Twilio ${data.code || status}: ${why || String(data.message || '').slice(0, 160)})` : '';
      return json({ ok: false, error: ([20003, 20404].includes(data.code) ? 'Text messages are not working on this site right now.' : 'The code could not be sent. Check the number and try again.') + tail, twilioCode: user && user.role === 'admin' ? data.code || status : undefined }, 502);
    }
    return json({ ok: true, phone: e164, display: phoneDisplay(e164) });
  }

  /* Step 2: check the code; only then is the number saved, marked verified. */
  async function phoneVerify(env, user, payload) {
    const e164 = phoneE164(payload.phone), code = String(payload.code || '').replace(/\D/g, '');
    if (!e164) return json({ ok: false, error: 'Enter the phone number again.' }, 400);
    if (!/^\d{4,10}$/.test(code)) return json({ ok: false, error: 'Enter the code from the text message.' }, 400);
    if (!smsConfigured(env)) return json({ ok: false, error: 'Text message codes are not set up on this site yet.' }, 503);
    const { status, data } = await twilio(env, 'VerificationCheck', { To: e164, Code: code });
    if (status === 404 || data.code === 20404) return json({ ok: false, error: 'That code has expired. Send a new code.' }, 400);
    if (status === 429 || data.code === 60202) return json({ ok: false, error: 'Too many tries. Send a new code.' }, 429);
    if (status >= 300) return json({ ok: false, error: 'The code could not be checked. Try again.' }, 502);
    if (data.status !== 'approved') return json({ ok: false, error: 'That code is not right. Check the text message and try again.' }, 400);
    const display = phoneDisplay(e164), now = new Date().toISOString();
    await env.DB.prepare('UPDATE users SET phone = ?, phone_verified = 1, phone_verified_at = ? WHERE id = ?').bind(display, now, user.id).run();
    return json({ ok: true, phone: display, phoneVerified: true });
  }

  /* Signed-in person changes their own name. */
  async function saveProfile(env, user, payload) {
    const name = String(payload.name || '').replace(/\s+/g, ' ').trim();
    if (!name) return json({ ok: false, error: 'Enter your name.' }, 400);
    if (name.length > 80) return json({ ok: false, error: 'That name is too long (80 characters at most).' }, 400);
    // The phone number is changed only through the texted code (phoneStart / phoneVerify).
    await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, user.id).run();
    return json({ ok: true, name });
  }

  /* Signed-in person changes their password. With a password already set, the current one is required;
     an account that so far signs in only with Google or Facebook can set its first password.
     Other signed-in devices are signed out; this one stays signed in. */
  async function changePassword(env, user, payload, sessionId) {
    const current = String(payload.current || ''), next = String(payload.password || '');
    if (user.password_hash) {
      if (!current) return json({ ok: false, error: 'Enter your current password.' }, 400);
      if (!(await checkPassword(current, user.password_hash))) return json({ ok: false, error: 'Your current password is not right.' }, 400);
      if (current === next) return json({ ok: false, error: 'Choose a new password that is different from the current one.' }, 400);
    }
    const bad = validatePassword(next);
    if (bad) return json({ ok: false, error: bad }, 400);
    if (await breachedCount(env, next)) return json({ ok: false, code: 'BREACHED', error: BREACHED_MSG }, 400);
    const hash = await hashPassword(next);
    await env.DB.batch([
      env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(hash, user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(user.id, String(sessionId || ''))
    ]);
    return json({ ok: true, firstPassword: !user.password_hash });
  }

  return { signIn, signUp, verify, setPassword, resend, forgotPassword, resetPassword, oauthRoute, savePhone, phoneStart, phoneVerify, saveProfile, changePassword,
    twofaVerify: tf.verifyLogin, twofaResend: tf.resendLogin, twofaAccount: tf.account };
}
