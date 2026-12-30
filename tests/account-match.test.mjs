import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { leadFromSignUp } from '../crm.js';

/* Accounts to review (Dec 29, 2026): a new account that looks like a contact waits for an admin. */
const db = new DatabaseSync(':memory:'), now = new Date().toISOString();
const wrap = (sql, params = []) => ({
  bind: (...a) => wrap(sql, a),
  async first(col) { const row = db.prepare(sql).get(...params); return row ? (col ? row[col] : row) : null; },
  async all() { return { results: db.prepare(sql).all(...params), success: true, meta: {} }; },
  async run() { const i = db.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes || 0) } }; }
});
const env = { DB: { prepare: sql => wrap(sql), async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; } }, ASSETS: { fetch: async () => new Response('ok') } };
const call = async (action, payload, cookie = 'sos_session=match-admin') => { const r = await worker.fetch(new Request('https://qa.cherishhomesrealty.com/api/mutate', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ action, payload }) }), env); return { status: r.status, ...(await r.json()) }; };
const lead = (id, first, last, email, phone) => db.prepare("INSERT INTO leads (id, name, first_name, last_name, email, phone, intent, source, home, message, status, submitted_at, sample) VALUES (?, ?, ?, ?, ?, ?, 'info', 'test', '', '', 'New', ?, 0)").run(id, first + ' ' + last, first, last, email, phone, now);
const owner = id => db.prepare('SELECT user_id FROM leads WHERE id = ?').get(id).user_id;
const contacts = u => db.prepare('SELECT id FROM leads WHERE user_id = ?').all(u.id).map(x => x.id);
const signUp = async (id, name, email, phone) => {
  const v = { id, name, email, phone, role: 'user' }, cols = db.prepare('PRAGMA table_info(users)').all().filter(c => v[c.name] !== undefined || (c.notnull && c.dflt_value == null));
  db.prepare(`INSERT INTO users (${cols.map(c => c.name)}) VALUES (${cols.map(() => '?')})`).run(...cols.map(c => v[c.name] !== undefined ? v[c.name] : now));
  await leadFromSignUp(env, v, null); return v;
};
const only = async () => { const m = (await call('match.list', {})).matches; assert.equal(m.length, 1); return m[0]; };

test('accounts that look like a contact wait for an admin, and the decision is kept', async () => {
  await call('match.list', {}, '');
  db.prepare("INSERT INTO sessions (id, user_id, created_at) VALUES ('match-admin', 1, ?)").run(now);
  assert.equal((await call('match.list', {}, '')).status, 403);
  lead('L-6001', 'Ann', 'Sample', 'ann@example.com', '(702) 555-0101'); lead('L-6002', 'Cat', 'Sample', 'cat@example.com', '');

  const ann = await signUp(901, 'Ann Sample', 'other@example.com', '7025550101');
  assert.equal(owner('L-6001'), null, 'not linked by itself');
  await call('match.decide', { id: (await only()).id, decision: 'link' });
  assert.equal(owner('L-6001'), ann.id);

  const other = await signUp(902, 'Other Person', 'cat@example.com', '');
  await call('match.decide', { id: (await only()).id, decision: 'different' });
  assert.equal(owner('L-6002'), null, 'same email, but the admin said it is someone else');
  assert.equal(contacts(other).length, 1); assert.notEqual(contacts(other)[0], 'L-6002');
});
