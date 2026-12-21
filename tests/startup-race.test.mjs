import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';

/* The first requests after a deploy arrive together, each on its own copy of the worker's memory (a new DB binding
   object), while the database still has the old columns. None may fail, and every column must be there after. */
const tick = () => new Promise(r => setImmediate(r));
function binding(sqlite, before = async () => {}) {
  const wrap = (sql, params = []) => ({
    sql, params,
    bind: (...args) => wrap(sql, args),
    async first(col) { await tick(); const row = sqlite.prepare(sql).get(...params); return row ? (col ? row[col] : row) : null; },
    async all() { await tick(); return { results: sqlite.prepare(sql).all(...params), success: true, meta: {} }; },
    async run() { await tick(); await before(sql); const i = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes || 0) } }; }
  });
  return {
    prepare: sql => wrap(sql),
    async batch(stmts) {
      await tick(); sqlite.exec('BEGIN');
      try { const out = stmts.map(s => { const i = sqlite.prepare(s.sql).run(...s.params); return { success: true, results: [], meta: { changes: Number(i.changes || 0) } }; }); sqlite.exec('COMMIT'); return out; }
      catch (e) { sqlite.exec('ROLLBACK'); throw e; }
    }
  };
}
const envFor = (sqlite, before) => ({ DB: binding(sqlite, before), ASSETS: { fetch: async () => new Response('ok') } });
const get = (env, path) => worker.fetch(new Request('https://qa.cherishhomesrealty.com' + path), env);
const ADDED = [['leads', 'referred_by_ref'], ['leads', 'spouse_id'], ['tasks', 'lead_id'], ['tasks', 'running_notes'], ['users', 'twofa_method'], ['users', 'totp_secret'],
  ['users', 'phone_verified'], ['realtor_partners', 'first_name'], ['realtor_partners', 'brokerage'], ['vendor_contacts', 'first_name'], ['closed_homes', 'est_balance'], ['assumable_review', 'loan_hints']];
const columns = (sqlite, t) => sqlite.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);

async function oldDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  assert.equal((await get(envFor(sqlite), '/api/session')).status, 200);
  for (const [t, c] of ADDED) if (columns(sqlite, t).includes(c)) sqlite.exec(`ALTER TABLE ${t} DROP COLUMN ${c}`);
  return sqlite;
}
const check = sqlite => { for (const [t, c] of ADDED) assert.ok(columns(sqlite, t).includes(c), `${t}.${c} was added`); };

test('several first requests at once after a deploy all succeed', async () => {
  const sqlite = await oldDatabase();
  const paths = ['/api/session', '/api/state', '/api/session', '/api/state', '/api/session'];
  const res = await Promise.all(paths.map(p => get(envFor(sqlite), p)));
  for (const r of res) assert.equal(r.status, 200, r.status === 200 ? '' : await r.text());
  check(sqlite);
});

test('partner IDs stay unique and linked when the first requests arrive together', async () => {
  const sqlite = await oldDatabase();
  for (const [id, name, at] of [['RP-aaaa1111', 'Ann Lee', '2026-01-01'], ['RP-bbbb2222', 'Bo Diaz', '2026-01-02'], ['RP-cccc3333', 'Cy Park', '2026-01-03']])
    sqlite.prepare("INSERT INTO realtor_partners (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)").run(id, name, at, at);
  const res = await Promise.all([1, 2, 3, 4].map(() => get(envFor(sqlite), '/api/session')));
  for (const r of res) assert.equal(r.status, 200);
  const rows = sqlite.prepare('SELECT id, name, first_name, last_name FROM realtor_partners ORDER BY created_at').all();
  assert.deepEqual(rows.map(r => r.id), ['RP-0001', 'RP-0002', 'RP-0003']);
  assert.deepEqual(rows.map(r => r.first_name), ['Ann', 'Bo', 'Cy']);
});

test('a real database error is still reported, not hidden', async () => {
  const sqlite = await oldDatabase();
  const res = await get(envFor(sqlite, async sql => { if (/ALTER TABLE users/.test(sql)) throw new Error('D1_ERROR: database is locked'); }), '/api/session');
  assert.equal(res.status, 500);
  assert.match((await res.json()).error, /locked/);
});
