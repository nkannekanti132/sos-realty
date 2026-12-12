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
  assert.equal(dupUp.data.code, 'EMAIL_NOT_VERIFIED');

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

test('mismatched-password signup retry for unverified account sends verify-only OTP without overwriting password or granting a session', async () => {
  const DB = createD1();
  const brokenEnv = createEnv({ DB, EMAIL: null });

  // Attempt #1 created unverified account with original password, email failed
  const first = await api(brokenEnv, '/api/auth/sign-up', {
    body: { name: 'Nikhil', email: 'nkannekanti9@gmail.com', password: 'OriginalPassword1!' }
  });
  assert.equal(first.status, 503);

  // Attempt #2 with a DIFFERENT password still sends an OTP and opens verify-only code entry
  const env = createEnv({ DB });
  const retry = await api(env, '/api/auth/sign-up', {
    body: { name: 'Nikhil', email: 'nkannekanti9@gmail.com', password: 'DifferentPassword2!' }
  });
  assert.equal(retry.status, 409);
  assert.equal(retry.data.code, 'EMAIL_NOT_VERIFIED');
  assert.equal(retry.data.needCode, true);
  assert.equal(retry.data.verifyOnly, true);
  assert.ok(retry.data.ticket);
  assert.equal(hasSessionCookie(retry.setCookies), false);
  assert.equal(env._sentEmails.length, 1);

  // Verifying the verify-only ticket marks email verified WITHOUT creating a session
  const code = extractOtp(env._sentEmails[0]);
  const ver = await api(env, '/api/auth/verify', {
    body: { ticket: retry.data.ticket, code }
  });
  assert.equal(ver.status, 200);
  assert.equal(ver.data.ok, true);
  assert.equal(ver.data.verified, true);
  assert.equal(ver.data.requireSignIn, true);
  assert.equal(hasSessionCookie(ver.setCookies), false, 'verify-only must never set a session cookie');

  // Mismatched password did NOT overwrite the stored password
  const badIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'nkannekanti9@gmail.com', password: 'DifferentPassword2!' }
  });
  assert.equal(badIn.status, 401);
  assert.equal(hasSessionCookie(badIn.setCookies), false);

  // Original password now signs straight in cleanly
  const goodIn = await api(env, '/api/auth/sign-in', {
    body: { email: 'nkannekanti9@gmail.com', password: 'OriginalPassword1!' }
  });
  assert.equal(goodIn.status, 200);
  assert.equal(goodIn.data.ok, true);
  assert.equal(goodIn.data.user.emailVerified, true);
  assert.equal(hasSessionCookie(goodIn.setCookies), true);
});

test('cooldown isolation: mismatched password cannot expose active session ticket, and matching sign-in upgrades verify-only ticket', async () => {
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

  // 1) Owner signs up -> active verify-email ticket created
  const up = await (await auth.signUp(env, req, { name: 'Owner', email: 'owner@example.com', password: 'OwnerPassword1!' })).json();
  assert.equal(up.ok, true);
  assert.ok(up.ticket);

  // 2) 5s later (during cooldown), mismatched password MUST NOT receive the owner's verify-email ticket
  clock += 5 * 1000;
  const wrongRes = await auth.signUp(env, req, { name: 'Other', email: 'owner@example.com', password: 'WrongPassword2!' });
  assert.equal(wrongRes.status, 409);
  const wrongData = await wrongRes.json();
  assert.equal(wrongData.code, 'EMAIL_NOT_VERIFIED');
  assert.equal(wrongData.ticket, undefined, 'Must not expose session-granting ticket to mismatched password');

  // 3) Past cooldown, mismatched password gets a fresh verify-only ticket; resending stays verify-only
  clock += 40 * 1000;
  const voRes = await auth.signUp(env, req, { name: 'Other', email: 'owner@example.com', password: 'WrongPassword2!' });
  assert.equal(voRes.status, 409);
  const voData = await voRes.json();
  assert.equal(voData.needCode, true);
  assert.equal(voData.verifyOnly, true);
  assert.ok(voData.ticket);

  clock += 40 * 1000;
  const resent = await auth.resend(env, { ticket: voData.ticket });
  assert.equal(resent.status, 200);
  const resentCode = extractOtp(env._sentEmails[env._sentEmails.length - 1]);

  // 4) 5s later (during cooldown), real owner signs in with CORRECT password -> reuses & upgrades ticket to sign in
  clock += 5 * 1000;
  const inRes = await auth.signIn(env, req, { email: 'owner@example.com', password: 'OwnerPassword1!' });
  assert.equal(inRes.status, 403);
  const inData = await inRes.json();
  assert.equal(inData.code, 'EMAIL_NOT_VERIFIED');
  assert.equal(inData.needCode, true);
  assert.equal(inData.ticket, voData.ticket);

  const verRes = await auth.verify(env, req, { ticket: inData.ticket, code: resentCode });
  assert.equal(verRes.status, 200);
  const verData = await verRes.json();
  assert.equal(verData.ok, true);
  assert.equal(verData.user.emailVerified, true);
  assert.ok(verRes.headers.get('set-cookie')?.includes('sos_session='), 'Upgraded sign-in ticket should establish session');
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
