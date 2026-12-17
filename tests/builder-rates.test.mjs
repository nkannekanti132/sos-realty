import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { pageText, promoLinks, rateExcerpt, cleanOffer } from '../builder-rates.js';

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
const aiCalls = [];
const env = { DB: createD1(), ASSETS: { fetch: async () => new Response('ok') },
  AI: { async run(model, input) { aiCalls.push(input.messages[1].content); return { response: JSON.stringify({ offers: [
    { title: '2-1 buydown', lender: '', program: 'Conventional', term: '30-yr fixed', rate_type: 'Buydown', rate: 5.49, apr: 5.9, buydown: '2-1', year1_rate: 3.49, end_date: '2027-01-15', close_by: '2027-02-28' },
    { title: 'market rate', rate: null }] }) }; } } };
const call = async (body) => (await worker.fetch(new Request('https://qa.cherishhomesrealty.com/api/' + (body ? 'mutate' : 'state'), { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie: 'sos_session=sess-admin' }, body: body ? JSON.stringify(body) : undefined }), env)).json();

const PAGE = '<html><script>var x=1</script><body><h1>Las Vegas offers</h1><a href="/promo/holiday">Holiday savings event</a><a href="/careers">Careers</a><p>Rates as low as 3.49% year 1 with a 2-1 buydown, 5.49% (5.90% APR) after.</p></body></html>';
const PROMO = '<html><body><p>Holiday: sign by 1/15/27, close by 2/28/27. 3.49% year one, then 5.49% fixed (5.90% APR) through Builder Mortgage.</p></body></html>';

test('page helpers', () => {
  assert.match(pageText(PAGE), /3\.49%/);
  assert.doesNotMatch(pageText(PAGE), /var x/);
  assert.deepEqual(promoLinks(PAGE, 'https://builder.test/lv'), ['https://builder.test/promo/holiday']);
  assert.match(rateExcerpt('Header\nNothing\n5.49% APR here\nFooter'), /5\.49% APR/);
  assert.equal(cleanOffer({ rate: null }, 'X'), null);
  assert.equal(cleanOffer({ rate: null, closing_credit: 'Up to $20,000 toward closing costs' }, 'X').title, 'Up to $20,000 toward closing costs', 'closing-cost-only offers are kept');
  assert.equal(cleanOffer({ rate: '5.5%', year1_rate: 3.5 }, 'X').rate_type, 'Buydown');
});

test('scan, dedupe, verify, paste and expire', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => { const u = String(url); if (u === 'https://builder.test/lv') return new Response(PAGE); if (u === 'https://builder.test/promo/holiday') return new Response(PROMO); if (u === 'https://blocked.test/') return new Response('no', { status: 403 }); return realFetch(url); };
  try {
    await call();
    env.DB.sqlite.prepare("INSERT INTO sessions (id, user_id, created_at) VALUES ('sess-admin', 1, ?)").run(new Date().toISOString());
    let st = await call();
    assert.ok(st.builderRates.sources.length >= 15, 'builders seeded');
    const research = st.builderRates.offers.filter(o => o.foundBy.startsWith('Research'));
    assert.ok(research.length >= 15, 'research offers seeded: ' + research.length);
    assert.ok(research.every(o => o.status === 'New' || o.status === 'Expired'));
    assert.ok(research.some(o => o.rate == null && /closing/i.test(o.closingCredit || '')), 'closing-cost-only offers included');
    assert.ok(new Set(research.map(o => o.builder)).size >= 9, 'many builders');
    let r = await call({ action: 'builderrates.source.save', payload: { builder: 'Test Builder', lender: 'Builder Mortgage', url: 'https://builder.test/lv' } });
    assert.equal(r.ok, true);
    const id = r.id;
    r = await call({ action: 'builderrates.scan', payload: { id } });
    assert.equal(r.results[0].error, '');
    assert.equal(r.results[0].added, 1, 'same offer on two pages is saved once');
    assert.equal(aiCalls.length, 2, 'the linked promotion page was read too');
    r = await call({ action: 'builderrates.scan', payload: { id } });
    assert.equal(r.results[0].added, 0);
    st = await call();
    const o = st.builderRates.offers.find(x => x.builder === 'Test Builder');
    assert.equal(o.status, 'New');
    assert.equal(o.lender, 'Builder Mortgage');
    assert.equal(o.year1Rate, 3.49);
    assert.equal(o.closeBy, '2027-02-28');
    await call({ action: 'builderrates.offer.status', payload: { id: o.id, status: 'Verified' } });
    // A blocked page is reported, not fatal.
    r = await call({ action: 'builderrates.source.save', payload: { builder: 'Blocked Builder', url: 'https://blocked.test/' } });
    r = await call({ action: 'builderrates.scan', payload: { id: r.id } });
    assert.match(r.results[0].error, /403/);
    // Pasted text.
    r = await call({ action: 'builderrates.extract', payload: { builder: 'Blocked Builder', text: 'Special financing: 3.49% year 1 then 5.49% (5.90% APR), sign by Jan 15.' } });
    assert.equal(r.ok, true);
    assert.equal(r.added, 1);
    // Manual offer that has ended expires on the next scan.
    await call({ action: 'builderrates.offer.save', payload: { builder: 'Test Builder', rate: '4.5', end_date: '2025-01-01' } });
    await call({ action: 'builderrates.scan', payload: { id } });
    st = await call();
    assert.equal(st.builderRates.offers.find(x => x.rate === 4.5).status, 'Expired');
    assert.equal(st.builderRates.offers.find(x => x.id === o.id).status, 'Verified', 'verified offer stays verified while it is still running');
  } finally { globalThis.fetch = realFetch; }
});
