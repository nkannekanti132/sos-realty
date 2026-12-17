import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';

function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  const wrap = (sql, params = []) => ({
    bind: (...a) => wrap(sql, a),
    async first(col) { const r = sqlite.prepare(sql).get(...params); return r ? (col ? r[col] : r) : null; },
    async all() { return { results: sqlite.prepare(sql).all(...params), success: true, meta: {} }; },
    async run() { const i = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes || 0) } }; }
  });
  return { sqlite, prepare: s => wrap(s), async batch(st) { const o = []; sqlite.exec('BEGIN'); try { for (const s of st) o.push(await s.run()); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } return o; } };
}
const env = { DB: createD1(), ASSETS: { fetch: async () => new Response('ok') } };
const call = async (path, body, cookie = 'sos_session=sess-admin') => (await worker.fetch(new Request('https://qa.cherishhomesrealty.com' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined }), env)).json();

test('Non-VA buyers accepted and the comparison settings', async () => {
  await call('/api/state');
  env.DB.sqlite.prepare("INSERT INTO sessions (id, user_id, created_at) VALUES ('sess-admin', 1, ?)").run(new Date().toISOString());
  let r = await call('/api/mutate', { action: 'assumable.save', payload: { listingKey: 'GLVAR99001', patch: { interest_rate: 2.5, remaining_balance: 300000, non_va_buyers: 'Yes', monthly_payment: 1576.55 } } });
  assert.equal(r.ok, true, JSON.stringify(r));
  r = await call('/api/mutate', { action: 'listing.save', payload: { listingKey: 'GLVAR99002', row: { interest_rate: 3, remaining_balance: 250000, rental_restrictions: 'No', non_va_buyers: 'bogus' } } });
  assert.equal(r.ok, true, JSON.stringify(r));
  let st = await call('/api/state');
  const row = k => st.assumable_data.find(x => x.listing_key === k);
  assert.equal(row('GLVAR99001').non_va_buyers, 'Yes');
  assert.equal(row('GLVAR99002').non_va_buyers, 'Not known', 'unknown values fall back to Not known');
  assert.equal(st.site_flags.compare.rate, 7);
  assert.equal((await call('/api/mutate', { action: 'flag.save', payload: { key: 'compare_rate', value: '6.5%' } })).ok, true);
  assert.equal((await call('/api/mutate', { action: 'flag.save', payload: { key: 'compare_down_pct', value: '150' } })).ok, false);
  st = await call('/api/state');
  assert.equal(st.site_flags.compare.rate, 6.5);
  // Visitors (no session) get the comparison settings too, and teasers carry Non-VA buyers and a price.
  const pub = await call('/api/state', null, '');
  assert.equal(pub.site_flags.compare.rate, 6.5);
  const t = (pub.investorTeasers || { assumable: [] }).assumable.find(x => x.balance === 300000);
  assert.ok(t && t.nonVaBuyers === 'Yes');
  assert.equal(t.piti, 1576.55);
  assert.equal(row('GLVAR99001').monthly_payment, 1576.55);
});
