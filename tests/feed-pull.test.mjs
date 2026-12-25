import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { runScheduled, refreshCatalogCache } from '../assumable-automation.js';

/* The daily MLS pull (Dec 25, 2026). The listing cache step used to run out of memory with about 12,000 homes, which
   stopped the worker before the pull was recorded. The pull is now saved first, and a cache that is too big is skipped. */
function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  const wrap = (sql, params = []) => ({
    bind: (...args) => wrap(sql, args),
    async first(col) { const row = sqlite.prepare(sql).get(...params); return row ? (col ? row[col] : row) : null; },
    async all() { return { results: sqlite.prepare(sql).all(...params), success: true, meta: {} }; },
    async run() { const i = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes || 0) } }; }
  });
  return { sqlite, prepare: sql => wrap(sql), async batch(stmts) { const out = []; for (const s of stmts) out.push(await s.run()); return out; } };
}
const setting = (env, key) => { const r = env.DB.sqlite.prepare('SELECT value FROM settings WHERE key = ?').get(key); return r ? r.value : null; };
const home = i => ({ ListingKey: 'K' + i, ListingId: String(1000 + i), StandardStatus: 'Active', ListPrice: 400000, UnparsedAddress: i + ' Sample St', City: 'Las Vegas', PublicRemarks: 'x'.repeat(900), Media: [{ MediaURL: 'https://example.invalid/' + i + '.jpg', Order: 0 }] });

/* total = homes in the feed; count = whether the feed says how many there are; onCache runs on each cache page. */
async function setup({ total, count = true, onCache = async () => {} }) {
  const files = new Map([['site-cache/catalog.json.gz', 'old copy']]), pages = [];
  const env = { DB: createD1(), ASSETS: { fetch: async () => new Response('ok') }, TRESTLE_CLIENT_ID: 'test-' + Math.random(), TRESTLE_CLIENT_SECRET: 'test',
    BACKUPS: { files, async put(k, v) { files.set(k, v); }, async delete(k) { files.delete(k); }, async get() { return null; }, async list() { return { objects: [] }; } } };
  await worker.fetch(new Request('https://qa.cherishhomesrealty.com/api/session'), { ...env, TRESTLE_CLIENT_ID: '', TRESTLE_CLIENT_SECRET: '' });
  const real = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = String(input && input.url || input);
    if (/token/i.test(url)) return Response.json({ access_token: 'test', expires_in: 3600 });
    if (/OpenHouse/i.test(url)) return Response.json({ value: [] });
    if (/PrivateRemarks/.test(url)) return Response.json({ value: [home(1)] });
    pages.push(url); await onCache();
    const at = Number((url.match(/page=(\d+)/) || [])[1] || 0), rows = [];
    for (let i = at * 100; i < Math.min(total, at * 100 + 100); i++) rows.push(home(i));
    return Response.json({ value: rows, ...(count && at === 0 ? { '@odata.count': total } : {}), ...((at + 1) * 100 < total ? { '@odata.nextLink': 'https://feed.invalid/Property?page=' + (at + 1) } : {}) });
  };
  return { env, pages, done: () => { globalThis.fetch = real; } };
}

test('the pull is recorded before the listing cache is built', async () => {
  let during = null;
  const s = await setup({ total: 5, onCache: async () => { during = { run: JSON.parse(setting(s.env, '_trestle_last_run') || 'null'), scan: setting(s.env, '_trestle_last_scan'), running: setting(s.env, '_trestle_running') }; } });
  try {
    const res = await runScheduled(s.env, 'Test pull');
    assert.ok(!res.error, res.error);
    assert.ok(during, 'the cache step ran');
    assert.equal(during.run && during.run.ok, true); assert.ok(during.scan); assert.equal(during.running, '');
    const last = JSON.parse(setting(s.env, '_trestle_last_run'));
    assert.equal(last.ok, true); assert.equal(last.summary.catalog.homes, 5);
  } finally { s.done(); }
});

test('a feed too big to cache is skipped after one page, and an old copy is not left behind', async () => {
  const s = await setup({ total: 12000 });
  try {
    const res = await runScheduled(s.env, 'Test pull');
    assert.ok(!res.error, res.error);
    assert.equal(res.catalog.skipped, true); assert.equal(s.pages.length, 1);
    assert.equal(s.env.BACKUPS.files.has('site-cache/catalog.json.gz'), false);
    assert.equal(JSON.parse(setting(s.env, '_trestle_last_run')).ok, true);
    assert.equal(s.env.DB.sqlite.prepare("SELECT COUNT(*) n FROM automation_errors WHERE automation = 'Listing cache'").get().n, 0, 'not reported as an error');
  } finally { s.done(); }
});

test('the cache stops in time when the feed does not say how many homes there are', async () => {
  const s = await setup({ total: 12000, count: false });
  try { const res = await refreshCatalogCache(s.env); assert.equal(res.skipped, true); assert.ok(s.pages.length > 1 && s.pages.length < 120, s.pages.length + ' pages'); }
  finally { s.done(); }
});

test('a small feed is still cached', async () => {
  const s = await setup({ total: 250 });
  try { const res = await refreshCatalogCache(s.env); assert.equal(res.ok, true); assert.equal(res.homes, 250); assert.ok(s.env.BACKUPS.files.get('site-cache/catalog.json.gz') instanceof Uint8Array || s.env.BACKUPS.files.get('site-cache/catalog.json.gz') !== 'old copy'); }
  finally { s.done(); }
});
