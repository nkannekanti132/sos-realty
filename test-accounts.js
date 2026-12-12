/**
 * Test accounts, set in Configuration > Test Accounts: one admin and one regular user for testing the site.
 * Saving an email or password there changes the real account at once. Passwords are stored only as a hash
 * (never in settings or the audit log), so Configuration shows that a password is set, not what it is.
 * With "Demo accounts skip the code" on, these two accounts sign in without the emailed code.
 */
import { readFlags, saveFlag, resetFlag, audit, EMAIL_RE } from './assumable-automation.js';

export const TEST_ACCOUNTS = {
  admin: { role: 'admin', name: 'Test Admin', emailKey: 'test_admin_email', passKey: 'test_admin_password', uidKey: 'test_admin_uid', def: 'admin@sosrealty.demo' },
  user: { role: 'user', name: 'Test User', emailKey: 'test_user_email', passKey: 'test_user_password', uidKey: 'test_user_uid', def: 'buyer@sosrealty.demo' }
};
const BY_KEY = {};
for (const [which, a] of Object.entries(TEST_ACCOUNTS)) { BY_KEY[a.emailKey] = [which, 'email']; BY_KEY[a.passKey] = [which, 'password']; }
export const isTestAccountKey = key => !!BY_KEY[key];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const setting = (env, key) => env.DB.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first().then(r => r ? r.value : null).catch(() => null);
const putSetting = (env, key, value, by) => env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at')
  .bind(key, value, by, new Date().toISOString()).run();

/* The users row behind a test account: remembered by id; first time, found by its email. */
async function account(env, which) {
  const a = TEST_ACCOUNTS[which];
  const uid = await setting(env, a.uidKey);
  if (uid) { const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(Number(uid)).first(); if (u) return u; }
  const email = (await readFlags(env))[a.emailKey] || a.def;
  const u = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ?').bind(email.toLowerCase()).first();
  if (u) await putSetting(env, a.uidKey, String(u.id), 'System');
  return u || null;
}

async function create(env, which, email, passwordHash) {
  const a = TEST_ACCOUNTS[which];
  const max = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM users').first();
  const id = Number(max.n) + 1;
  const now = new Date().toISOString();
  await env.DB.prepare('INSERT INTO users (id, name, email, password_hash, role, phone, created_at, email_verified, email_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)')
    .bind(id, a.name, email, passwordHash, a.role, '', now, now).run();
  await putSetting(env, a.uidKey, String(id), 'System');
  return id;
}

/* The emails that count as test accounts for signing in without a code. */
export async function testAccountEmails(env) {
  const f = await readFlags(env);
  return Object.values(TEST_ACCOUNTS).map(a => String(f[a.emailKey] || '').toLowerCase()).filter(Boolean);
}

/* flag.save / flag.reset for a Test Accounts setting. */
export async function testAccountAction(env, user, action, key, raw, hashPassword) {
  const [which, part] = BY_KEY[key];
  const a = TEST_ACCOUNTS[which];
  const other = TEST_ACCOUNTS[which === 'admin' ? 'user' : 'admin'];
  let acct = await account(env, which);

  if (part === 'password') {
    if (action === 'flag.reset') return json({ ok: false, error: 'Type a new password instead.' }, 400);
    const pw = String(raw == null ? '' : raw);
    if (pw.length < 8) return json({ ok: false, error: 'Use a password with at least 8 characters.' }, 400);
    if (pw.length > 200) return json({ ok: false, error: 'That password is too long.' }, 400);
    const hash = await hashPassword(pw);
    const now = new Date().toISOString();
    if (acct) await env.DB.prepare('UPDATE users SET password_hash = ?, role = ?, email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').bind(hash, a.role, now, acct.id).run();
    else {
      const email = (await readFlags(env))[a.emailKey] || a.def;
      const taken = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?').bind(email.toLowerCase()).first();
      if (taken) return json({ ok: false, error: `${email} is already used by another account. Change the test ${which} email first.` }, 400);
      await create(env, which, email, hash);
    }
    await putSetting(env, key, 'Set', user.name);
    await audit(env, user.name, 'setting.change', key, '(hidden)', '(new password, hidden)');
    return json({ ok: true, value: 'Set' });
  }

  // Email: change the account's email (or create the account), then save the setting.
  const flags = await readFlags(env);
  let email = action === 'flag.reset' ? a.def : String(raw == null ? '' : raw).trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Enter a valid email address, like name@example.com.' }, 400);
  if (email === String(flags[other.emailKey] || '').toLowerCase()) return json({ ok: false, error: 'The test admin and the test user need different emails.' }, 400);
  const taken = await env.DB.prepare('SELECT id FROM users WHERE lower(email) = ?').bind(email).first();
  if (taken && (!acct || taken.id !== acct.id)) return json({ ok: false, error: `${email} is already used by another account. Choose another email.` }, 400);
  const now = new Date().toISOString();
  if (acct) await env.DB.prepare('UPDATE users SET email = ?, role = ?, email_verified = 1, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?').bind(email, a.role, now, acct.id).run();
  else await create(env, which, email, null);
  const res = action === 'flag.reset' ? await resetFlag(env, user, key) : await saveFlag(env, user, key, email);
  return json(res, res.ok ? 200 : 400);
}
