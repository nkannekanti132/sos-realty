import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import {
  AUTH_SCHEMA,
  CODE_MINUTES,
  DEFAULT_OTP_FROM_EMAIL,
  MAX_PER_HOUR,
  MAX_TRIES,
  RESEND_SECONDS,
  ACCOUNT_EXISTS_MSG,
  INVALID_CREDENTIALS_MSG,
  NO_ACCOUNT_MSG,
  authMigrate,
  generateOtpCode,
  makeAuth,
  resolveOtpSender
} from '../auth.js';
import { AUTOMATION_SCHEMA, saveFlag } from '../assumable-automation.js';

/** Minimal Cloudflare D1 adapter backed by in-memory SQLite (node:sqlite). */
function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  const wrapStmt = (sql, params = []) => ({
    bind(...args) {
      return wrapStmt(sql, args);
    },
    async first(col) {
      const row = sqlite.prepare(sql).get(...params);
      if (!row) return null;
      return col ? row[col] : row;
    },
    async all() {
      const results = sqlite.prepare(sql).all(...params);
      return { results, success: true, meta: {} };
    },
    async run() {
      const info = sqlite.prepare(sql).run(...params);
      return {
        success: true,
        meta: {
          changes: Number(info.changes || 0),
          last_row_id: Number(info.lastInsertRowid || 0)
        }
      };
    }
  });
  return {
    sqlite,
    prepare(sql) {
      return wrapStmt(sql);
    },
    async batch(stmts) {
      const out = [];
      sqlite.exec('BEGIN');
      try {
        for (const s of stmts) out.push(await s.run());
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
      return out;
    }
  };
}

function createEnv(overrides = {}) {
  const DB = overrides.DB || createD1();
  const sentEmails = [];
  const EMAIL = overrides.EMAIL !== undefined
    ? overrides.EMAIL
    : {
        async send(message) {
          sentEmails.push(message);
          return { messageId: 'msg-' + sentEmails.length };
        }
      };
  return {
    DB,
    EMAIL,
    OTP_FROM_EMAIL: 'noreply@cherishhomesrealty.com',
    OTP_FROM_NAME: 'SOS Realty',
    ASSETS: {
      async fetch() {
        return new Response('ok');
      }
    },
    ...overrides,
    _sentEmails: sentEmails
  };
}

async function api(env, path, { method = 'POST', body, cookieHeader = '' } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (cookieHeader) headers.cookie = cookieHeader;
  const req = new Request('https://cherishhomesrealty.com' + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const res = await worker.fetch(req, env);
  const data = await res.json();
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter(Boolean);
  return { status: res.status, data, setCookies };
}

function extractOtp(message) {
  const match = String(message.text || '').match(/\b(\d{6})\b/);
  assert.ok(match, 'Expected a 6-digit OTP code in email text');
  return match[1];
}

function hasSessionCookie(setCookies) {
  return setCookies.some(c => /^sos_session=[^;]/.test(c) && !/^sos_session=;/.test(c));
}

function extractCookieHeader(setCookies) {
  return setCookies.map(c => c.split(';')[0]).join('; ');
}

test('generateOtpCode produces unbiased 6-digit numeric strings', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const code = generateOtpCode();
    assert.match(code, /^\d{6}$/);
    seen.add(code);
  }
  assert.ok(seen.size > 190, 'Expected high uniqueness across 200 random codes');
});

test('full sign-up -> blocked unverified login -> OTP verify -> password-only login flow', async () => {
  const env = createEnv();

  // 1. Sign up: creates unverified user, sends Cloudflare email OTP, does NOT log in
  const up = await api(env, '/api/auth/sign-up', {
    body: { name: 'Jane Doe', email: 'jane@example.com', phone: '(702) 555-0199', password: 'Password123!' }
  });
  assert.equal(up.status, 200);
  assert.equal(up.data.ok, true);
  assert.equal(up.data.needCode, true);
  assert.equal(up.data.needsVerification, true);
  assert.ok(up.data.ticket);
  assert.equal(up.data.minutes, CODE_MINUTES);
  assert.equal(hasSessionCookie(up.setCookies), false, 'Sign-up must not create a session before verification');

  // Verify user row exists with email_verified = 0 and email_verified_at = NULL
  const unverifiedRow = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind('jane@example.com').first();
  assert.ok(unverifiedRow);
  assert.equal(unverifiedRow.email_verified, 0);
  assert.equal(unverifiedRow.email_verified_at, null);

  // Verify Cloudflare Email Service payload shape
  assert.equal(env._sentEmails.length, 1);
  const email1 = env._sentEmails[0];
  assert.deepEqual(email1.from, { email: 'noreply@cherishhomesrealty.com', name: 'SOS Realty' });
  assert.equal(email1.to, 'jane@example.com');
  assert.match(email1.subject, /^\d{6} is your SOS Realty verification code$/);
  assert.ok(email1.html.includes('Verify your email address'));
  const code1 = extractOtp(email1);
  assert.ok(email1.html.includes(code1));

  // 2. Duplicate sign-up for unverified email is rejected without overwriting password
  const dupUp = await api(env, '/api/auth/sign-up', {
    body: { name: 'Attacker', email: 'jane@example.com', password: 'DifferentPassword!' }
  });
  assert.equal(dupUp.status, 409);
  assert.equal(dupUp.data.ok, false);
  assert.equal(dupUp.data.code, 'ACCOUNT_EXISTS');
  assert.equal(dupUp.data.error, ACCOUNT_EXISTS_MSG);
  assert.equal(dupUp.data.ticket, undefined);
  assert.equal(env._sentEmails.length, 1, 'A duplicate sign-up must not email a code');

  // 3. Unverified user is BLOCKED from logging in (403, no session cookie)
  const blockedIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'jane@example.com', password: 'Password123!' }
  });
  assert.equal(blockedIn.status, 403);
  assert.equal(blockedIn.data.ok, false);
  assert.equal(blockedIn.data.code, 'EMAIL_NOT_VERIFIED');
  assert.equal(blockedIn.data.needsVerification, true);
  assert.equal(blockedIn.data.needCode, true);
  assert.equal(blockedIn.data.ticket, up.data.ticket, 'Within cooldown, reuses active ticket instead of spamming');
  assert.equal(hasSessionCookie(blockedIn.setCookies), false, 'Blocked sign-in must not issue a session cookie');
  assert.equal(env._sentEmails.length, 1, 'No duplicate email sent during 30s cooldown');

  // 4. Wrong OTP increments attempts and fails
  const wrongCode = code1 === '000000' ? '111111' : '000000';
  const badVerify = await api(env, '/api/auth/verify', {
    body: { ticket: up.data.ticket, code: wrongCode }
  });
  assert.equal(badVerify.status, 400);
  assert.equal(badVerify.data.ok, false);
  assert.match(badVerify.data.error, /4 tries left/);
  assert.equal(hasSessionCookie(badVerify.setCookies), false);

  // 5. Valid OTP verifies email, marks email_verified = 1 & timestamp, consumes code, and signs in
  const okVerify = await api(env, '/api/auth/verify', {
    body: { ticket: up.data.ticket, code: code1 }
  });
  assert.equal(okVerify.status, 200);
  assert.equal(okVerify.data.ok, true);
  assert.equal(okVerify.data.verified, true);
  assert.equal(okVerify.data.user.email, 'jane@example.com');
  assert.equal(okVerify.data.user.emailVerified, true);
  assert.ok(okVerify.data.user.emailVerifiedAt);
  assert.equal(hasSessionCookie(okVerify.setCookies), true);

  const verifiedRow = await env.DB.prepare('SELECT email_verified, email_verified_at FROM users WHERE email = ?').bind('jane@example.com').first();
  assert.equal(verifiedRow.email_verified, 1);
  assert.ok(verifiedRow.email_verified_at);

  // 6. Reusing the consumed OTP fails (consume on use)
  const reuse = await api(env, '/api/auth/verify', {
    body: { ticket: up.data.ticket, code: code1 }
  });
  assert.equal(reuse.status, 400);
  assert.equal(reuse.data.ok, false);
  assert.equal(reuse.data.expired, true);

  // 7. Subsequent login is PASSWORD-ONLY (no OTP sent, immediate 200 + session cookie)
  const nextIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'jane@example.com', password: 'Password123!' }
  });
  assert.equal(nextIn.status, 200);
  assert.equal(nextIn.data.ok, true);
  assert.equal(nextIn.data.needCode, undefined);
  assert.equal(nextIn.data.user.emailVerified, true);
  assert.equal(hasSessionCookie(nextIn.setCookies), true);
  assert.equal(env._sentEmails.length, 1, 'No OTP email should be sent on post-verification login');

  // 8. Authenticated /api/state reflects the verified user
  const state = await api(env, '/api/state', {
    method: 'GET',
    cookieHeader: extractCookieHeader(nextIn.setCookies)
  });
  assert.equal(state.status, 200);
  assert.equal(state.data.user.email, 'jane@example.com');
  assert.equal(state.data.user.emailVerified, true);
});

test('attempt limiting locks out after MAX_TRIES wrong codes and resend resets attempts & invalidates old code', async () => {
  const DB = createD1();
  await DB.batch([
    ...AUTOMATION_SCHEMA.map(s => DB.prepare(s)),
    ...AUTH_SCHEMA.map(s => DB.prepare(s)),
    DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT,
      role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL,
      google_id TEXT, facebook_id TEXT, email_verified INTEGER NOT NULL DEFAULT 0, email_verified_at TEXT)`),
    DB.prepare('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL)')
  ]);
  const env = createEnv({ DB });
  let clock = Date.parse('2026-12-12T18:00:00Z');
  const auth = makeAuth({
    json: (data, status = 200, cookies = []) => {
      const headers = new Headers({ 'content-type': 'application/json' });
      cookies.forEach(c => headers.append('Set-Cookie', c));
      return new Response(JSON.stringify(data), { status, headers });
    },
    cookie: () => '',
    setCookie: (n, v) => `${n}=${v}; Path=/`,
    hashPassword: async pw => 'hash:' + pw,
    checkPassword: async (pw, h) => h === 'hash:' + pw,
    publicUser: r => ({ id: r.id, email: r.email, emailVerified: !!r.email_verified }),
    leadFromSignUp: async () => {},
    testAccountEmails: async () => [],
    now: () => clock
  });
  const req = new Request('https://cherishhomesrealty.com/api/auth/sign-up');

  const upRes = await auth.signUp(env, req, { name: 'Sam', email: 'sam@example.com', password: 'Password123!' });
  const up = await upRes.json();
  assert.equal(up.ok, true);
  const code1 = extractOtp(env._sentEmails[0]);
  const wrong = code1 === '123456' ? '654321' : '123456';

  for (let i = 0; i < MAX_TRIES; i++) {
    const r = await auth.verify(env, req, { ticket: up.ticket, code: wrong });
    const d = await r.json();
    assert.equal(d.ok, false);
    assert.equal(r.status, i < MAX_TRIES - 1 ? 400 : 429);
  }

  // Even the real code1 is now locked out
  const lockedRes = await auth.verify(env, req, { ticket: up.ticket, code: code1 });
  assert.equal(lockedRes.status, 429);
  assert.equal((await lockedRes.json()).ok, false);

  // Resend during 30s cooldown is rejected
  clock += 10 * 1000;
  const tooSoon = await auth.resend(env, { ticket: up.ticket });
  assert.equal(tooSoon.status, 429);
  assert.equal((await tooSoon.json()).ok, false);

  // Advance past cooldown -> resend succeeds with new code, old code no longer works
  clock += RESEND_SECONDS * 1000;
  const resentRes = await auth.resend(env, { ticket: up.ticket });
  assert.equal(resentRes.status, 200);
  const resent = await resentRes.json();
  assert.equal(resent.ok, true);
  assert.equal(env._sentEmails.length, 2);
  const code2 = extractOtp(env._sentEmails[1]);

  if (code1 !== code2) {
    const oldTry = await auth.verify(env, req, { ticket: up.ticket, code: code1 });
    assert.equal(oldTry.status, 400);
  }

  const okRes = await auth.verify(env, req, { ticket: up.ticket, code: code2 });
  assert.equal(okRes.status, 200);
  assert.equal((await okRes.json()).ok, true);
});

test('OTP expiry rejects codes older than CODE_MINUTES and hourly rate limit counts every resend (no bypass)', async () => {
  const DB = createD1();
  await DB.batch([
    ...AUTOMATION_SCHEMA.map(s => DB.prepare(s)),
    ...AUTH_SCHEMA.map(s => DB.prepare(s)),
    DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT,
      role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL,
      google_id TEXT, facebook_id TEXT, email_verified INTEGER NOT NULL DEFAULT 0, email_verified_at TEXT)`),
    DB.prepare('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL)')
  ]);
  const env = createEnv({ DB });
  let clock = Date.parse('2026-12-12T19:00:00Z');
  const auth = makeAuth({
    json: (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }),
    cookie: () => '',
    setCookie: (n, v) => `${n}=${v}`,
    hashPassword: async pw => 'hash:' + pw,
    checkPassword: async (pw, h) => h === 'hash:' + pw,
    publicUser: r => ({ id: r.id, email: r.email }),
    leadFromSignUp: async () => {},
    testAccountEmails: async () => [],
    now: () => clock
  });
  const req = new Request('https://cherishhomesrealty.com/api/auth/sign-up');

  const up = await (await auth.signUp(env, req, { name: 'Rate Test', email: 'rate@example.com', password: 'Password123!' })).json();
  assert.equal(up.ok, true);
  const firstCode = extractOtp(env._sentEmails[0]);

  // Expire after CODE_MINUTES + 1 second
  clock += (CODE_MINUTES * 60 + 1) * 1000;
  const expiredRes = await auth.verify(env, req, { ticket: up.ticket, code: firstCode });
  assert.equal(expiredRes.status, 400);
  assert.match((await expiredRes.json()).error, /expired/i);

  // Send remaining MAX_PER_HOUR - 1 resends (spaced by 35s) -> all succeed
  for (let i = 1; i < MAX_PER_HOUR; i++) {
    clock += 35 * 1000;
    const r = await auth.resend(env, { ticket: up.ticket });
    assert.equal(r.status, 200, `Resend #${i} should succeed`);
  }
  assert.equal(env._sentEmails.length, MAX_PER_HOUR);

  // Next resend within the hour MUST be blocked by the hourly cap (even on same ticket)
  clock += 35 * 1000;
  const capped = await auth.resend(env, { ticket: up.ticket });
  assert.equal(capped.status, 429);
  assert.match((await capped.json()).error, /Too many verification codes/);
  assert.equal(env._sentEmails.length, MAX_PER_HOUR);
});

test('migration grandfathers pre-existing users as verified so existing accounts are not locked out', async () => {
  const DB = createD1();
  // Create legacy users table WITHOUT email_verified / email_verified_at / google_id / facebook_id
  DB.sqlite.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
      password_hash TEXT, role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL
    );
    INSERT INTO users (id, name, email, password_hash, role, phone, created_at)
    VALUES (10, 'Legacy User', 'legacy@example.com', 'pbkdf2$x$y', 'user', '', '2026-10-01T12:00:00Z');
  `);

  const env = createEnv({ DB });
  await authMigrate(env);

  const row = await DB.prepare('SELECT email_verified, email_verified_at FROM users WHERE id = 10').first();
  assert.equal(row.email_verified, 1);
  assert.equal(row.email_verified_at, '2026-10-01T12:00:00Z');

  // Running migration a second time is idempotent and does NOT overwrite unverified newly created users
  await DB.prepare(
    'INSERT INTO users (id, name, email, password_hash, role, phone, created_at, email_verified, email_verified_at) VALUES (11, ?, ?, ?, ?, ?, ?, 0, NULL)'
  ).bind('New User', 'new@example.com', 'pbkdf2$a$b', 'user', '', '2026-12-12T12:00:00Z').run();
  await authMigrate(env);

  const newRow = await DB.prepare('SELECT email_verified, email_verified_at FROM users WHERE id = 11').first();
  assert.equal(newRow.email_verified, 0);
  assert.equal(newRow.email_verified_at, null);
});

test('demo and test accounts skip OTP when signin_demo_skip is Yes', async () => {
  const env = createEnv();

  // Seeded admin@sosrealty.demo signs in with password only, no email sent
  const adminIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'admin@sosrealty.demo', password: 'Admin@2026' }
  });
  assert.equal(adminIn.status, 200);
  assert.equal(adminIn.data.ok, true);
  assert.equal(adminIn.data.user.role, 'admin');
  assert.equal(hasSessionCookie(adminIn.setCookies), true);
  assert.equal(env._sentEmails.length, 0);

  // Signing up a new @sosrealty.demo account while signin_demo_skip is Yes skips OTP
  const demoUp = await api(env, '/api/auth/sign-up', {
    body: { name: 'Demo Tester', email: 'qa@sosrealty.demo', password: 'Password123!' }
  });
  assert.equal(demoUp.status, 200);
  assert.equal(demoUp.data.ok, true);
  assert.equal(demoUp.data.needCode, undefined);
  assert.equal(hasSessionCookie(demoUp.setCookies), true);
  assert.equal(env._sentEmails.length, 0);
});

test('sender resolution supports default, Wrangler var, and Admin Configuration override', async () => {
  // Default when neither flag nor env var is set
  assert.deepEqual(resolveOtpSender({}, {}), {
    fromEmail: DEFAULT_OTP_FROM_EMAIL,
    fromName: 'SOS Realty'
  });

  // Wrangler var override
  assert.deepEqual(resolveOtpSender({ OTP_FROM_EMAIL: 'verify@cherishhomesrealty.com', OTP_FROM_NAME: 'Cherish Homes' }, {}), {
    fromEmail: 'verify@cherishhomesrealty.com',
    fromName: 'Cherish Homes'
  });

  // Admin Configuration override wins over Wrangler var
  const env = createEnv();
  // Ensure tables exist via /api/state
  await api(env, '/api/state', { method: 'GET' });
  const saved = await saveFlag(env, { name: 'Admin' }, 'otp_from_email', 'auth@cherishhomesrealty.com');
  assert.equal(saved.ok, true);

  const up = await api(env, '/api/auth/sign-up', {
    body: { name: 'Custom Sender', email: 'custom@example.com', password: 'Password123!' }
  });
  assert.equal(up.status, 200);
  assert.equal(env._sentEmails.length, 1);
  assert.deepEqual(env._sentEmails[0].from, { email: 'auth@cherishhomesrealty.com', name: 'SOS Realty' });
});

test('missing EMAIL binding returns 503 with errorCode, logs automation error, and retrying Create account resumes cleanly once EMAIL is restored', async () => {
  const DB = createD1();
  const brokenEnv = createEnv({ DB, EMAIL: null });

  const up = await api(brokenEnv, '/api/auth/sign-up', {
    body: { name: 'No Mail', email: 'nomail@example.com', password: 'Password123!' }
  });
  assert.equal(up.status, 503);
  assert.equal(up.data.ok, false);
  assert.equal(up.data.emailErrorCode, 'E_EMAIL_BINDING_MISSING');
  assert.equal(hasSessionCookie(up.setCookies), false);

  const row = await DB.prepare('SELECT email_verified FROM users WHERE email = ?').bind('nomail@example.com').first();
  assert.equal(row.email_verified, 0);

  const errRow = await DB.prepare("SELECT automation, message FROM automation_errors WHERE automation = 'Email verification OTP'").first();
  assert.ok(errRow);
  assert.match(errRow.message, /E_EMAIL_BINDING_MISSING/);

  // Once EMAIL binding is present, retrying Create account with the same email + password sends OTP and returns ticket
  const fixedEnv = createEnv({ DB });
  const retry = await api(fixedEnv, '/api/auth/sign-up', {
    body: { name: 'No Mail', email: 'nomail@example.com', password: 'Password123!' }
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.data.ok, true);
  assert.equal(retry.data.needCode, true);
  assert.ok(retry.data.ticket);
  assert.equal(fixedEnv._sentEmails.length, 1);

  // Completing verification works cleanly and signs the user in
  const code = extractOtp(fixedEnv._sentEmails[0]);
  const ver = await api(fixedEnv, '/api/auth/verify', {
    body: { ticket: retry.data.ticket, code }
  });
  assert.equal(ver.status, 200);
  assert.equal(ver.data.ok, true);
  assert.equal(ver.data.user.emailVerified, true);
  assert.equal(hasSessionCookie(ver.setCookies), true);
});

test('Create account on an email that already has an account says so, emails nothing, and never changes the password', async () => {
  const DB = createD1();
  const brokenEnv = createEnv({ DB, EMAIL: null });

  // Someone creates an unverified account for this email with their own password.
  const first = await api(brokenEnv, '/api/auth/sign-up', {
    body: { name: 'First Person', email: 'owner@example.com', password: 'FirstPassword1!' }
  });
  assert.equal(first.status, 503);

  // The inbox owner then tries Create account with a different password.
  const env = createEnv({ DB });
  const retry = await api(env, '/api/auth/sign-up', {
    body: { name: 'Owner', email: 'owner@example.com', password: 'OwnerPassword2!' }
  });
  assert.equal(retry.status, 409);
  assert.deepEqual(retry.data, { ok: false, code: 'ACCOUNT_EXISTS', error: ACCOUNT_EXISTS_MSG });
  assert.equal(hasSessionCookie(retry.setCookies), false);
  assert.equal(env._sentEmails.length, 0, 'No verification code may be emailed for a mismatched password');
  const tickets = await DB.prepare('SELECT COUNT(*) AS n FROM login_codes').first();
  assert.equal(tickets.n, 0);

  // A verified account gives the same answer.
  const verifiedDup = await api(env, '/api/auth/sign-up', {
    body: { name: 'Buyer', email: 'buyer@sosrealty.demo', password: 'SomethingElse3!' }
  });
  assert.equal(verifiedDup.status, 409);
  assert.deepEqual(verifiedDup.data, { ok: false, code: 'ACCOUNT_EXISTS', error: ACCOUNT_EXISTS_MSG });

  // The owner's password does not sign in, and the stored password is untouched.
  const ownerIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'owner@example.com', password: 'OwnerPassword2!' }
  });
  assert.equal(ownerIn.status, 401);
  assert.equal(ownerIn.data.code, 'INVALID_CREDENTIALS');
  const row = await DB.prepare('SELECT email_verified FROM users WHERE email = ?').bind('owner@example.com').first();
  assert.equal(row.email_verified, 0, 'The account must stay unverified');

  // Forgot password is the way in: it proves inbox ownership, replaces the password and verifies the email.
  const forgot = await api(env, '/api/auth/forgot-password', { body: { email: 'owner@example.com' } });
  assert.equal(forgot.status, 200);
  assert.equal(env._sentEmails.length, 1);
  const reset = await api(env, '/api/auth/reset-password', {
    body: { email: 'owner@example.com', code: extractOtp(env._sentEmails[0]), password: 'OwnerPassword2!' }
  });
  assert.equal(reset.status, 200);

  const firstPersonIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'owner@example.com', password: 'FirstPassword1!' }
  });
  assert.equal(firstPersonIn.status, 401, 'The first password must stop working after the owner resets it');
  assert.equal(hasSessionCookie(firstPersonIn.setCookies), false);

  const ownerInAfter = await api(env, '/api/auth/sign-in', {
    body: { email: 'owner@example.com', password: 'OwnerPassword2!' }
  });
  assert.equal(ownerInAfter.status, 200);
  assert.equal(ownerInAfter.data.user.emailVerified, true);
  assert.equal(hasSessionCookie(ownerInAfter.setCookies), true);
});

test('sign-in gives one answer for an unknown email and a wrong password', async () => {
  const env = createEnv();

  const unknown = await api(env, '/api/auth/sign-in', {
    body: { email: 'nobody@example.com', password: 'Whatever123!' }
  });
  const wrongPw = await api(env, '/api/auth/sign-in', {
    body: { email: 'buyer@sosrealty.demo', password: 'Whatever123!' }
  });
  const noPw = await api(env, '/api/auth/sign-in', { body: { email: 'buyer@sosrealty.demo' } });

  for (const res of [unknown, wrongPw, noPw]) {
    assert.equal(res.status, 401);
    assert.deepEqual(res.data, { ok: false, code: 'INVALID_CREDENTIALS', error: INVALID_CREDENTIALS_MSG });
    assert.equal(hasSessionCookie(res.setCookies), false);
  }
  assert.match(INVALID_CREDENTIALS_MSG, /create an account/i);
});

test('during the resend cooldown a mismatched password gets no ticket, a matching password reuses it, and old verify-only tickets are refused', async () => {
  const DB = createD1();
  await DB.batch([
    ...AUTOMATION_SCHEMA.map(s => DB.prepare(s)),
    ...AUTH_SCHEMA.map(s => DB.prepare(s)),
    DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT,
      role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL,
      google_id TEXT, facebook_id TEXT, email_verified INTEGER NOT NULL DEFAULT 0, email_verified_at TEXT)`),
    DB.prepare('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL)')
  ]);
  const env = createEnv({ DB });
  let clock = Date.parse('2026-12-12T20:00:00Z');
  const auth = makeAuth({
    json: (data, status = 200, cookies = []) => {
      const headers = new Headers({ 'content-type': 'application/json' });
      cookies.forEach(c => headers.append('Set-Cookie', c));
      return new Response(JSON.stringify(data), { status, headers });
    },
    cookie: () => '',
    setCookie: (n, v) => `${n}=${v}; Path=/`,
    hashPassword: async pw => 'hash:' + pw,
    checkPassword: async (pw, h) => h === 'hash:' + pw,
    publicUser: r => ({ id: r.id, email: r.email, emailVerified: !!r.email_verified }),
    leadFromSignUp: async () => {},
    testAccountEmails: async () => [],
    now: () => clock
  });
  const req = new Request('https://cherishhomesrealty.com/api/auth/sign-up');

  const up = await (await auth.signUp(env, req, { name: 'Owner', email: 'owner@example.com', password: 'OwnerPassword1!' })).json();
  assert.equal(up.ok, true);
  assert.ok(up.ticket);

  // A mismatched password is told the account exists, during the cooldown and after it.
  for (const wait of [5, 40]) {
    clock += wait * 1000;
    const wrongRes = await auth.signUp(env, req, { name: 'Other', email: 'owner@example.com', password: 'WrongPassword2!' });
    assert.equal(wrongRes.status, 409);
    assert.deepEqual(await wrongRes.json(), { ok: false, code: 'ACCOUNT_EXISTS', error: ACCOUNT_EXISTS_MSG });
  }
  assert.equal(env._sentEmails.length, 1, 'Mismatched passwords must never trigger an email');

  // A verify-only ticket issued by the previous release must not verify the account.
  const user = await DB.prepare('SELECT id FROM users WHERE email = ?').bind('owner@example.com').first();
  const nowIso = new Date(clock).toISOString();
  const later = new Date(clock + 10 * 60 * 1000).toISOString();
  await DB.prepare(
    "INSERT INTO login_codes (id, purpose, email, user_id, pending, code_hash, attempts, used, expires_at, sent_at, created_at) VALUES ('legacy-vo', 'verify-only', 'owner@example.com', ?, NULL, 'x', 0, 0, ?, ?, ?)"
  ).bind(user.id, later, nowIso, nowIso).run();
  const legacy = await auth.verify(env, req, { ticket: 'legacy-vo', code: '123456' });
  assert.equal(legacy.status, 400);
  const legacyResend = await auth.resend(env, { ticket: 'legacy-vo' });
  assert.equal(legacyResend.status, 400);
  const stillUnverified = await DB.prepare('SELECT email_verified FROM users WHERE id = ?').bind(user.id).first();
  assert.equal(stillUnverified.email_verified, 0);

  // The owner retries Create account with the same password and lands back on their code.
  const again = await auth.signUp(env, req, { name: 'Owner', email: 'owner@example.com', password: 'OwnerPassword1!' });
  assert.equal(again.status, 200);
  const againData = await again.json();
  assert.equal(againData.needCode, true);
  assert.notEqual(againData.ticket, 'legacy-vo');
  const freshCode = extractOtp(env._sentEmails[env._sentEmails.length - 1]);

  clock += 5 * 1000;
  const inRes = await auth.signIn(env, req, { email: 'owner@example.com', password: 'OwnerPassword1!' });
  assert.equal(inRes.status, 403);
  const inData = await inRes.json();
  assert.equal(inData.needCode, true);
  assert.equal(inData.ticket, againData.ticket, 'Sign-in during the cooldown reuses the active ticket');

  const verRes = await auth.verify(env, req, { ticket: inData.ticket, code: freshCode });
  assert.equal(verRes.status, 200);
  assert.equal((await verRes.json()).user.emailVerified, true);
  assert.ok(verRes.headers.get('set-cookie')?.includes('sos_session='));
});

test('blocked sign-in after expiry issues fresh OTP, invalidates old ticket, and concurrent verify consumes atomically', async () => {
  const DB = createD1();
  await DB.batch([
    ...AUTOMATION_SCHEMA.map(s => DB.prepare(s)),
    ...AUTH_SCHEMA.map(s => DB.prepare(s)),
    DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT,
      role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL,
      google_id TEXT, facebook_id TEXT, email_verified INTEGER NOT NULL DEFAULT 0, email_verified_at TEXT)`),
    DB.prepare('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL)')
  ]);
  const env = createEnv({ DB });
  let clock = Date.parse('2026-12-12T20:00:00Z');
  const auth = makeAuth({
    json: (data, status = 200, cookies = []) => {
      const headers = new Headers({ 'content-type': 'application/json' });
      cookies.forEach(c => headers.append('Set-Cookie', c));
      return new Response(JSON.stringify(data), { status, headers });
    },
    cookie: () => '',
    setCookie: (n, v) => `${n}=${v}; Path=/`,
    hashPassword: async pw => 'hash:' + pw,
    checkPassword: async (pw, h) => h === 'hash:' + pw,
    publicUser: r => ({ id: r.id, email: r.email, emailVerified: !!r.email_verified }),
    leadFromSignUp: async () => {},
    testAccountEmails: async () => [],
    now: () => clock
  });
  const req = new Request('https://cherishhomesrealty.com/api/auth/sign-up');

  // Sign up
  const up = await (await auth.signUp(env, req, { name: 'Race User', email: 'race@example.com', password: 'Password123!' })).json();
  assert.equal(up.ok, true);
  const code1 = extractOtp(env._sentEmails[0]);

  // Come back 15 minutes later (past expiry and cooldown) and try to sign in
  clock += 15 * 60 * 1000;
  const blocked = await auth.signIn(env, req, { email: 'race@example.com', password: 'Password123!' });
  assert.equal(blocked.status, 403);
  const blockedData = await blocked.json();
  assert.equal(blockedData.ok, false);
  assert.equal(blockedData.code, 'EMAIL_NOT_VERIFIED');
  assert.equal(blockedData.needCode, true);
  assert.notEqual(blockedData.ticket, up.ticket);
  assert.equal(env._sentEmails.length, 2);

  // Old ticket was invalidated
  const oldVerify = await auth.verify(env, req, { ticket: up.ticket, code: code1 });
  assert.equal(oldVerify.status, 400);

  // Concurrent double-verify on new ticket: strictly ONE succeeds
  const code2 = extractOtp(env._sentEmails[1]);
  const [r1, r2] = await Promise.all([
    auth.verify(env, req, { ticket: blockedData.ticket, code: code2 }),
    auth.verify(env, req, { ticket: blockedData.ticket, code: code2 })
  ]);
  const [d1, d2] = await Promise.all([r1.json(), r2.json()]);
  const successes = [d1, d2].filter(d => d.ok);
  const failures = [d1, d2].filter(d => !d.ok);
  assert.equal(successes.length, 1, 'Exactly one concurrent verify should succeed');
  assert.equal(failures.length, 1, 'Second concurrent verify must be rejected');

  // Resending after already verified is rejected
  clock += 60 * 1000;
  const resendAfter = await auth.resend(env, { ticket: blockedData.ticket });
  assert.equal(resendAfter.status, 400);
  const resendAfterData = await resendAfter.json();
  assert.equal(resendAfterData.alreadyVerified, true);
});

test('wrangler.jsonc configures send_email EMAIL binding and OTP_FROM_EMAIL for both production and previews', async () => {
  const fs = await import('node:fs');
  const raw = fs.readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const cfg = JSON.parse(raw);
  assert.ok(cfg.send_email?.some(b => b.name === 'EMAIL'), 'top-level send_email must bind EMAIL');
  assert.equal(cfg.vars?.OTP_FROM_EMAIL, DEFAULT_OTP_FROM_EMAIL);
  assert.ok(cfg.previews?.send_email?.some(b => b.name === 'EMAIL'), 'previews.send_email must bind EMAIL');
  assert.equal(cfg.previews?.vars?.OTP_FROM_EMAIL, DEFAULT_OTP_FROM_EMAIL);
});

test('forgot-password emails registered accounts and tells unknown emails to create an account', async () => {
  const env = createEnv();

  const known1 = await api(env, '/api/auth/forgot-password', { body: { email: 'buyer@sosrealty.demo' } });
  assert.equal(known1.status, 200);
  assert.equal(known1.data.ok, true);
  assert.equal(known1.data.minutes, CODE_MINUTES);
  assert.equal(known1.data.ticket, undefined, 'Forgot-password must not return a ticket ID');
  assert.equal(env._sentEmails.length, 1);
  assert.equal(env._sentEmails[0].to, 'buyer@sosrealty.demo');
  assert.deepEqual(env._sentEmails[0].from, { email: 'noreply@cherishhomesrealty.com', name: 'SOS Realty' });
  assert.match(env._sentEmails[0].subject, /^\d{6} is your SOS Realty password reset code$/);

  // An email with no account is told to create one; nothing is emailed or recorded.
  for (const email of ['nobody@example.com', 'NOBODY@example.com']) {
    const unknown = await api(env, '/api/auth/forgot-password', { body: { email } });
    assert.equal(unknown.status, 404);
    assert.deepEqual(unknown.data, { ok: false, code: 'NO_ACCOUNT', error: NO_ACCOUNT_MSG });
  }
  assert.equal(env._sentEmails.length, 1);
  const unknownSends = await env.DB.prepare('SELECT COUNT(*) AS n FROM otp_sends WHERE email = ?').bind('nobody@example.com').first();
  assert.equal(unknownSends.n, 0);
  const unknownCodes = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_codes WHERE email = ?').bind('nobody@example.com').first();
  assert.equal(unknownCodes.n, 0);

  // A code cannot be redeemed for an email with no account.
  const resetUnknown = await api(env, '/api/auth/reset-password', {
    body: { email: 'nobody@example.com', code: '123456', password: 'NewPassword@2026' }
  });
  assert.equal(resetUnknown.status, 400);

  // A repeat for the registered email inside the 30s cooldown is refused.
  const known2 = await api(env, '/api/auth/forgot-password', { body: { email: 'buyer@sosrealty.demo' } });
  assert.equal(known2.status, 429);
  assert.equal(known2.data.ok, false);
  assert.equal(env._sentEmails.length, 1);

  // Without the EMAIL binding a registered email gets the send error; an unknown one is still told to create an account.
  const brokenEnv = createEnv({ EMAIL: null });
  const bKnown = await api(brokenEnv, '/api/auth/forgot-password', { body: { email: 'buyer@sosrealty.demo' } });
  assert.equal(bKnown.status, 503);
  assert.equal(bKnown.data.emailErrorCode, 'E_EMAIL_BINDING_MISSING');
  const bUnknown = await api(brokenEnv, '/api/auth/forgot-password', { body: { email: 'nobody@example.com' } });
  assert.equal(bUnknown.status, 404);
  assert.equal(bUnknown.data.code, 'NO_ACCOUNT');
});

test('password reset updates password, invalidates existing sessions, rejects old password, and rejects code reuse', async () => {
  const env = createEnv();

  // Sign in as verified seeded user to establish an active session
  const login1 = await api(env, '/api/auth/sign-in', {
    body: { email: 'buyer@sosrealty.demo', password: 'Buyer@2026' }
  });
  assert.equal(login1.status, 200);
  const oldSessionCookie = extractCookieHeader(login1.setCookies);
  assert.ok(hasSessionCookie(login1.setCookies));

  // Confirm old session works before reset
  const beforeState = await api(env, '/api/state', { method: 'GET', cookieHeader: oldSessionCookie });
  assert.equal(beforeState.data.user.email, 'buyer@sosrealty.demo');

  // Request password reset code
  const forgot = await api(env, '/api/auth/forgot-password', { body: { email: 'buyer@sosrealty.demo' } });
  assert.equal(forgot.status, 200);
  assert.equal(env._sentEmails.length, 1);
  const resetCode = extractOtp(env._sentEmails[0]);
  assert.ok(env._sentEmails[0].html.includes('Reset your password'));
  assert.ok(env._sentEmails[0].html.includes(resetCode));

  // Short password (<8 chars) is rejected without consuming code
  const shortPw = await api(env, '/api/auth/reset-password', {
    body: { email: 'buyer@sosrealty.demo', code: resetCode, password: 'short' }
  });
  assert.equal(shortPw.status, 400);
  assert.equal(shortPw.data.ok, false);

  // Valid reset succeeds
  const reset = await api(env, '/api/auth/reset-password', {
    body: { email: 'buyer@sosrealty.demo', code: resetCode, password: 'NewPassword@2026' }
  });
  assert.equal(reset.status, 200);
  assert.equal(reset.data.ok, true);

  // Existing session is invalidated immediately
  const afterState = await api(env, '/api/state', { method: 'GET', cookieHeader: oldSessionCookie });
  assert.equal(afterState.data.user, null, 'Existing session must be invalidated on password reset');

  // Reusing the consumed reset code fails
  const reuse = await api(env, '/api/auth/reset-password', {
    body: { email: 'buyer@sosrealty.demo', code: resetCode, password: 'AnotherPassword@2026' }
  });
  assert.equal(reuse.status, 400);
  assert.equal(reuse.data.ok, false);

  // Old password is rejected
  const oldPwIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'buyer@sosrealty.demo', password: 'Buyer@2026' }
  });
  assert.equal(oldPwIn.status, 401);
  assert.equal(oldPwIn.data.ok, false);

  // New password logs in cleanly
  const newPwIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'buyer@sosrealty.demo', password: 'NewPassword@2026' }
  });
  assert.equal(newPwIn.status, 200);
  assert.equal(newPwIn.data.ok, true);
  assert.equal(hasSessionCookie(newPwIn.setCookies), true);
});

test('strict cross-purpose isolation: signup OTP cannot reset password and reset OTP cannot verify signup', async () => {
  const DB = createD1();
  await DB.batch([
    ...AUTOMATION_SCHEMA.map(s => DB.prepare(s)),
    ...AUTH_SCHEMA.map(s => DB.prepare(s)),
    DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT,
      role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL,
      google_id TEXT, facebook_id TEXT, email_verified INTEGER NOT NULL DEFAULT 0, email_verified_at TEXT)`),
    DB.prepare('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL)')
  ]);
  const env = createEnv({ DB });
  let clock = Date.parse('2026-12-12T21:00:00Z');
  const auth = makeAuth({
    json: (data, status = 200, cookies = []) => {
      const headers = new Headers({ 'content-type': 'application/json' });
      cookies.forEach(c => headers.append('Set-Cookie', c));
      return new Response(JSON.stringify(data), { status, headers });
    },
    cookie: () => '',
    setCookie: (n, v) => `${n}=${v}; Path=/`,
    hashPassword: async pw => 'hash:' + pw,
    checkPassword: async (pw, h) => h === 'hash:' + pw,
    publicUser: r => ({ id: r.id, email: r.email, emailVerified: !!r.email_verified }),
    leadFromSignUp: async () => {},
    testAccountEmails: async () => [],
    now: () => clock
  });
  const req = new Request('https://cherishhomesrealty.com/api/auth/sign-up');

  // 1. User signs up -> receives verify-email OTP
  const up = await (await auth.signUp(env, req, { name: 'Cross Test', email: 'cross@example.com', password: 'Password123!' })).json();
  assert.equal(up.ok, true);
  const verifyCode = extractOtp(env._sentEmails[0]);

  // 2. Attempting to use signup verify-email OTP to reset password MUST fail
  const crossReset = await auth.resetPassword(env, req, {
    email: 'cross@example.com',
    code: verifyCode,
    password: 'HackedPassword1!'
  });
  assert.equal(crossReset.status, 400);
  assert.equal((await crossReset.json()).ok, false);

  // 3. Advance past cooldown and request a real password reset code
  clock += 35 * 1000;
  const forgot = await auth.forgotPassword(env, { email: 'cross@example.com' });
  assert.equal(forgot.status, 200);
  assert.equal(env._sentEmails.length, 2);
  const resetCode = extractOtp(env._sentEmails[1]);
  const resetRow = await DB.prepare("SELECT id FROM login_codes WHERE email = ? AND purpose = 'password-reset' AND used = 0")
    .bind('cross@example.com').first();
  assert.ok(resetRow);

  // 4. Attempting to use the password-reset ticket/code on /api/auth/verify or /api/auth/resend MUST fail,
  //    and sign-in during cooldown must NOT return or upgrade the password-reset ticket
  const crossVerify = await auth.verify(env, req, { ticket: resetRow.id, code: resetCode });
  assert.equal(crossVerify.status, 400);
  assert.equal((await crossVerify.json()).ok, false);

  const crossResend = await auth.resend(env, { ticket: resetRow.id });
  assert.equal(crossResend.status, 400);
  assert.equal((await crossResend.json()).ok, false);

  const duringCooldownIn = await auth.signIn(env, req, { email: 'cross@example.com', password: 'Password123!' });
  assert.equal(duringCooldownIn.status, 403);
  const duringCooldownInData = await duringCooldownIn.json();
  assert.notEqual(duringCooldownInData.ticket, resetRow.id, 'signIn must never reuse a password-reset ticket');

  // 5. Completing password reset on the unverified account marks email_verified = 1 and invalidates stale verification codes
  const okReset = await auth.resetPassword(env, req, {
    email: 'cross@example.com',
    code: resetCode,
    password: 'ResetPassword1!'
  });
  assert.equal(okReset.status, 200);
  assert.equal((await okReset.json()).ok, true);

  const userRow = await DB.prepare('SELECT email_verified, email_verified_at FROM users WHERE email = ?').bind('cross@example.com').first();
  assert.equal(userRow.email_verified, 1);
  assert.ok(userRow.email_verified_at);

  // Stale signup verification codes were also marked used
  const staleVerify = await auth.verify(env, req, { ticket: up.ticket, code: verifyCode });
  assert.equal(staleVerify.status, 400);

  // User can now log in directly with the new password
  const signedIn = await auth.signIn(env, req, { email: 'cross@example.com', password: 'ResetPassword1!' });
  assert.equal(signedIn.status, 200);
  assert.equal((await signedIn.json()).ok, true);
});

test('password reset enforces attempt cap, expiry, hourly rate limit, and atomic concurrent consumption', async () => {
  const DB = createD1();
  await DB.batch([
    ...AUTOMATION_SCHEMA.map(s => DB.prepare(s)),
    ...AUTH_SCHEMA.map(s => DB.prepare(s)),
    DB.prepare(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT,
      role TEXT NOT NULL, phone TEXT, created_at TEXT NOT NULL,
      google_id TEXT, facebook_id TEXT, email_verified INTEGER NOT NULL DEFAULT 0, email_verified_at TEXT)`),
    DB.prepare('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL)')
  ]);
  await DB.prepare(
    'INSERT INTO users (id, name, email, password_hash, role, phone, created_at, email_verified, email_verified_at) VALUES (1, ?, ?, ?, ?, ?, ?, 1, ?)'
  ).bind('Limit User', 'limit@example.com', 'hash:Initial123!', 'user', '', '2026-12-12T20:00:00Z', '2026-12-12T20:00:00Z').run();

  const env = createEnv({ DB });
  let clock = Date.parse('2026-12-12T22:00:00Z');
  const auth = makeAuth({
    json: (data, status = 200, cookies = []) => {
      const headers = new Headers({ 'content-type': 'application/json' });
      cookies.forEach(c => headers.append('Set-Cookie', c));
      return new Response(JSON.stringify(data), { status, headers });
    },
    cookie: () => '',
    setCookie: (n, v) => `${n}=${v}; Path=/`,
    hashPassword: async pw => 'hash:' + pw,
    checkPassword: async (pw, h) => h === 'hash:' + pw,
    publicUser: r => ({ id: r.id, email: r.email }),
    leadFromSignUp: async () => {},
    testAccountEmails: async () => [],
    now: () => clock
  });
  const req = new Request('https://cherishhomesrealty.com/api/auth/reset-password');

  // 1. Attempt cap locks out after MAX_TRIES wrong codes
  assert.equal((await auth.forgotPassword(env, { email: 'limit@example.com' })).status, 200);
  const code1 = extractOtp(env._sentEmails[0]);
  const wrong = code1 === '111111' ? '222222' : '111111';
  for (let i = 0; i < MAX_TRIES; i++) {
    const r = await auth.resetPassword(env, req, { email: 'limit@example.com', code: wrong, password: 'NewPassword1!' });
    assert.equal(r.status, i < MAX_TRIES - 1 ? 400 : 429);
  }
  const locked = await auth.resetPassword(env, req, { email: 'limit@example.com', code: code1, password: 'NewPassword1!' });
  assert.equal(locked.status, 429);

  // 2. Expiry rejects code after CODE_MINUTES
  clock += 35 * 1000;
  assert.equal((await auth.forgotPassword(env, { email: 'limit@example.com' })).status, 200);
  const code2 = extractOtp(env._sentEmails[1]);
  clock += (CODE_MINUTES * 60 + 1) * 1000;
  const expired = await auth.resetPassword(env, req, { email: 'limit@example.com', code: code2, password: 'NewPassword1!' });
  assert.equal(expired.status, 400);
  assert.equal((await expired.json()).expired, true);

  // 3. Exhaust remaining hourly sends up to MAX_PER_HOUR, then verify cap blocks the next one
  for (let i = 2; i < MAX_PER_HOUR; i++) {
    clock += 35 * 1000;
    assert.equal((await auth.forgotPassword(env, { email: 'limit@example.com' })).status, 200);
  }
  assert.equal(env._sentEmails.length, MAX_PER_HOUR);
  clock += 35 * 1000;
  const capped = await auth.forgotPassword(env, { email: 'limit@example.com' });
  assert.equal(capped.status, 429);

  // 4. Atomic concurrent reset: strictly one succeeds
  const latestCode = extractOtp(env._sentEmails[env._sentEmails.length - 1]);
  const [r1, r2] = await Promise.all([
    auth.resetPassword(env, req, { email: 'limit@example.com', code: latestCode, password: 'WinnerPassword1!' }),
    auth.resetPassword(env, req, { email: 'limit@example.com', code: latestCode, password: 'LoserPassword1!' })
  ]);
  const [d1, d2] = await Promise.all([r1.json(), r2.json()]);
  assert.equal([d1, d2].filter(d => d.ok).length, 1);
  assert.equal([d1, d2].filter(d => !d.ok).length, 1);
});

/** Complete a Google or Facebook sign-in callback, with the provider's answers stubbed. */
async function socialSignIn(env, provider, profile) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = String(input && input.url ? input.url : input);
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      const claims = { aud: env.GOOGLE_CLIENT_ID, sub: profile.id, email: profile.email, email_verified: true, name: profile.name };
      return Response.json({ id_token: `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature` });
    }
    if (url.includes('graph.facebook.com') && url.includes('/oauth/access_token')) return Response.json({ access_token: 'fb-token' });
    if (url.includes('graph.facebook.com') && url.includes('/me?')) return Response.json({ id: profile.id, name: profile.name, email: profile.email });
    throw new Error('Unexpected outbound request in test: ' + url);
  };
  try {
    const req = new Request(`https://cherishhomesrealty.com/api/auth/${provider}/callback?state=state-1&code=code-1`, {
      headers: { cookie: `sos_oauth=${provider}:state-1` }
    });
    const res = await worker.fetch(req, env);
    return { status: res.status, location: res.headers.get('location') || '', setCookies: res.headers.getSetCookie() };
  } finally {
    globalThis.fetch = realFetch;
  }
}

async function createSocialEnv() {
  const env = createEnv({
    GOOGLE_CLIENT_ID: 'google-client',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    FACEBOOK_APP_ID: 'fb-app',
    FACEBOOK_APP_SECRET: 'fb-secret'
  });
  await api(env, '/api/state', { method: 'GET' });
  assert.equal((await saveFlag(env, { name: 'Admin' }, 'signin_google', 'Yes')).ok, true);
  assert.equal((await saveFlag(env, { name: 'Admin' }, 'signin_facebook', 'Yes')).ok, true);
  return env;
}

test('social sign-in to an unverified account removes the password, sessions and codes someone else set up', async () => {
  const env = await createSocialEnv();

  // Someone registers the owner's email with a password of their own and never verifies it.
  const up = await api(env, '/api/auth/sign-up', {
    body: { name: 'Not The Owner', email: 'owner@example.com', password: 'AttackerPassword1!' }
  });
  assert.equal(up.status, 200);
  assert.ok(up.data.ticket);
  const emailedCode = extractOtp(env._sentEmails[0]);
  const before = await env.DB.prepare('SELECT id, password_hash, email_verified FROM users WHERE email = ?').bind('owner@example.com').first();
  assert.equal(before.email_verified, 0);
  assert.ok(before.password_hash);
  await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)')
    .bind('attacker-session', before.id, new Date().toISOString()).run();

  // The real owner signs in with Google.
  const social = await socialSignIn(env, 'google', { id: 'google-owner-1', email: 'Owner@Example.com', name: 'Real Owner' });
  assert.equal(social.status, 302);
  assert.match(social.location, /auth=signed-in/);
  assert.equal(hasSessionCookie(social.setCookies), true);

  const after = await env.DB.prepare('SELECT password_hash, email_verified, email_verified_at, google_id FROM users WHERE id = ?').bind(before.id).first();
  assert.equal(after.email_verified, 1);
  assert.ok(after.email_verified_at);
  assert.equal(after.google_id, 'google-owner-1');
  assert.equal(after.password_hash, null, 'The unproven password must be removed');

  // The owner's new session works; the earlier session and code do not.
  const ownerState = await api(env, '/api/state', { method: 'GET', cookieHeader: extractCookieHeader(social.setCookies) });
  assert.equal(ownerState.data.user.email, 'owner@example.com');
  const staleState = await api(env, '/api/state', { method: 'GET', cookieHeader: 'sos_session=attacker-session' });
  assert.equal(staleState.data.user, null);
  const sessions = await env.DB.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').bind(before.id).first();
  assert.equal(sessions.n, 1);
  const codes = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_codes WHERE user_id = ? AND used = 0').bind(before.id).first();
  assert.equal(codes.n, 0);
  const staleVerify = await api(env, '/api/auth/verify', { body: { ticket: up.data.ticket, code: emailedCode } });
  assert.equal(staleVerify.status, 400);
  assert.equal(hasSessionCookie(staleVerify.setCookies), false);
  const staleResend = await api(env, '/api/auth/resend', { body: { ticket: up.data.ticket } });
  assert.equal(staleResend.status, 400);

  // The first person's password is refused.
  const attackerIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'owner@example.com', password: 'AttackerPassword1!' }
  });
  assert.equal(attackerIn.data.ok, false);
  assert.ok(attackerIn.status >= 400);
  assert.equal(hasSessionCookie(attackerIn.setCookies), false);

  // The owner can still add a password of their own through Forgot password (once the resend cooldown has passed).
  await env.DB.prepare('UPDATE otp_sends SET sent_at = ? WHERE email = ?')
    .bind(new Date(Date.now() - (RESEND_SECONDS + 5) * 1000).toISOString(), 'owner@example.com').run();
  const forgot = await api(env, '/api/auth/forgot-password', { body: { email: 'owner@example.com' } });
  assert.equal(forgot.status, 200);
  const reset = await api(env, '/api/auth/reset-password', {
    body: { email: 'owner@example.com', code: extractOtp(env._sentEmails[env._sentEmails.length - 1]), password: 'OwnerPassword2!' }
  });
  assert.equal(reset.status, 200);
  const ownerIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'owner@example.com', password: 'OwnerPassword2!' }
  });
  assert.equal(ownerIn.status, 200);
  const attackerAgain = await api(env, '/api/auth/sign-in', {
    body: { email: 'owner@example.com', password: 'AttackerPassword1!' }
  });
  assert.equal(attackerAgain.status, 401);
  assert.equal(hasSessionCookie(attackerAgain.setCookies), false);

  // A later Google sign-in to the now-verified account leaves the owner's password alone.
  const again = await socialSignIn(env, 'google', { id: 'google-owner-1', email: 'owner@example.com', name: 'Real Owner' });
  assert.match(again.location, /auth=signed-in/);
  const kept = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(before.id).first();
  assert.ok(kept.password_hash);
});

test('social sign-in to an already verified account keeps its password, sessions and codes', async () => {
  const env = await createSocialEnv();

  const login = await api(env, '/api/auth/sign-in', {
    body: { email: 'buyer@sosrealty.demo', password: 'Buyer@2026' }
  });
  assert.equal(login.status, 200);
  const existingSession = extractCookieHeader(login.setCookies);
  const forgot = await api(env, '/api/auth/forgot-password', { body: { email: 'buyer@sosrealty.demo' } });
  assert.equal(forgot.status, 200);
  const resetCode = extractOtp(env._sentEmails[0]);
  const before = await env.DB.prepare('SELECT id, password_hash, email_verified_at FROM users WHERE email = ?').bind('buyer@sosrealty.demo').first();

  const social = await socialSignIn(env, 'facebook', { id: 'fb-buyer-1', email: 'buyer@sosrealty.demo', name: 'Alex Morgan' });
  assert.equal(social.status, 302);
  assert.match(social.location, /auth=signed-in/);
  assert.equal(hasSessionCookie(social.setCookies), true);

  const after = await env.DB.prepare('SELECT password_hash, email_verified, email_verified_at, facebook_id FROM users WHERE id = ?').bind(before.id).first();
  assert.equal(after.facebook_id, 'fb-buyer-1');
  assert.equal(after.email_verified, 1);
  assert.equal(after.email_verified_at, before.email_verified_at);
  assert.equal(after.password_hash, before.password_hash, 'A verified account keeps its password');

  const stillIn = await api(env, '/api/state', { method: 'GET', cookieHeader: existingSession });
  assert.equal(stillIn.data.user.email, 'buyer@sosrealty.demo');
  const pwIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'buyer@sosrealty.demo', password: 'Buyer@2026' }
  });
  assert.equal(pwIn.status, 200);
  const reset = await api(env, '/api/auth/reset-password', {
    body: { email: 'buyer@sosrealty.demo', code: resetCode, password: 'NewBuyerPassword@2026' }
  });
  assert.equal(reset.status, 200, 'A reset code requested before linking still works');
});

test('social sign-in matched by provider id also drops the password when the account is unverified', async () => {
  const env = await createSocialEnv();
  await env.DB.prepare(
    "INSERT INTO users (id, name, email, password_hash, role, phone, created_at, google_id, email_verified) VALUES (900, 'Odd Row', 'odd@example.com', 'unproven-hash', 'user', '', ?, 'google-odd-1', 0)"
  ).bind(new Date().toISOString()).run();

  const social = await socialSignIn(env, 'google', { id: 'google-odd-1', email: 'odd@example.com', name: 'Odd Row' });
  assert.match(social.location, /auth=signed-in/);
  const row = await env.DB.prepare('SELECT password_hash, email_verified, google_id FROM users WHERE id = 900').first();
  assert.equal(row.email_verified, 1);
  assert.equal(row.google_id, 'google-odd-1');
  assert.equal(row.password_hash, null);
});

test('session endpoint returns the signed-in user and refreshes the 30-day cookie', async () => {
  const env = createEnv();
  await api(env, '/api/state', { method: 'GET' });
  const user = await env.DB.prepare('SELECT id, email FROM users WHERE email = ?').bind('buyer@sosrealty.demo').first();
  await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').bind('sess-keep', user.id, new Date().toISOString()).run();
  const session = await api(env, '/api/session', { method: 'GET', cookieHeader: 'sos_session=sess-keep' });
  assert.equal(session.status, 200);
  assert.equal(session.data.user.email, 'buyer@sosrealty.demo');
  assert.equal(hasSessionCookie(session.setCookies), true);
  assert.ok(session.setCookies.some(c => /Max-Age=2592000/.test(c)));
});

test('an admin stays signed in on two browsers at the same time', async () => {
  const env = createEnv();
  await api(env, '/api/state', { method: 'GET' });
  const admin = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind('admin@sosrealty.demo').first();
  await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').bind('sess-laptop', admin.id, new Date().toISOString()).run();
  await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').bind('sess-phone', admin.id, new Date().toISOString()).run();
  const laptop = await api(env, '/api/session', { method: 'GET', cookieHeader: 'sos_session=sess-laptop' });
  const phone = await api(env, '/api/session', { method: 'GET', cookieHeader: 'sos_session=sess-phone' });
  assert.equal(laptop.data.user.role, 'admin');
  assert.equal(phone.data.user.role, 'admin');
});
