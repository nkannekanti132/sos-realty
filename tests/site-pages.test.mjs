import test from 'node:test';
import assert from 'node:assert/strict';
import '../site-pages-ui.js';
import { sitePage, featureHomes, FEATURES, landingPaths } from '../site-pages.js';
import { clearFeatureCache } from '../assumable-automation.js';
const { caTax, capCheck, fiscal, areaMatch, CA } = globalThis.SitePages, DAY = new Date(2026, 11, 27);

test('California tax matches the published schedule', () => {
  // FTB 2026 Schedule X: $100,000 single, less $5,900 and the $158 credit, is $4,911.
  assert.ok(Math.abs(caTax(100000, 'single', 0) - 4911) <= 1, String(caTax(100000, 'single', 0)));
  assert.equal(caTax(5000, 'single', 0), 0); assert.ok(caTax(150000, 'joint', 2) === caTax(150000, 'joint', 0) - 982);
  for (const s of ['single', 'joint', 'head']) assert.equal(CA.from[s].length, CA.rates.length);
});
test('tax cap answers', () => {
  assert.deepEqual(fiscal(DAY), { label: '2026–27', deadline: 'June 30, 2027' }); assert.equal(fiscal(new Date(2027, 6, 1)).deadline, 'June 30, 2028');
  const live = { use: 'live', shown: 'unknown', last: 2400, now: 2592 };
  const r = capCheck(live, DAY); assert.equal(r.kind, 'act'); assert.equal(r.extra, 120);
  assert.equal(capCheck({ ...live, now: 2472 }, DAY).kind, 'check'); assert.equal(capCheck({ ...live, shown: 'low', now: 2472 }, DAY).kind, 'ok');
  assert.equal(capCheck({ use: 'live', shown: 'high' }, DAY).kind, 'act');
  for (const x of [{ ...live, isNew: true }, { ...live, use: 'rent' }, { ...live, use: 'other' }]) { const y = capCheck(x, DAY); assert.equal(y.kind, 'info'); assert.equal(y.extra, 0); }
});
test('area quiz uses place and features', () => {
  assert.equal(areaMatch('nellis', ['new', 'golf'])[0].name, 'Aliante & North Las Vegas'); assert.equal(areaMatch('home', ['small', 'lake'])[0].name, 'Boulder City'); assert.ok(areaMatch('strip', []).length === 3);
});
test('pages: one per address, readable without scripts, QA not indexed', async () => {
  for (const p of landingPaths()) { const h = await sitePage(new URL('https://cherishhomesrealty.com' + p), true).text(); assert.equal((h.match(/<h1>/g) || []).length, 1, p); JSON.parse(h.match(/ld\+json">(.*?)<\/script>/)[1]); assert.ok(!/undefined|\[object/.test(h), p); }
  assert.equal(sitePage(new URL('https://qa.cherishhomesrealty.com/homes/pool'), false).headers.get('X-Robots-Tag'), 'noindex, nofollow');
  assert.equal(sitePage(new URL('https://x.test/homes/pool/'), true).status, 301); assert.equal(sitePage(new URL('https://x.test/homes/nope'), true), null); assert.equal(sitePage(new URL('https://x.test/'), true), null);
});
test('homes by feature: falls back when a field is refused, drops private fields, ignores other parameters', async () => {
  clearFeatureCache(); const asked = [];
  globalThis.fetch = async link => {
    if (String(link).includes('/connect/token')) return Response.json({ access_token: 't', expires_in: 3600 });
    const f = new URL(String(link)).searchParams.get('$filter'); asked.push(f);
    if (f.includes('PoolPrivateYN')) return new Response('', { status: 400 });
    return Response.json({ '@odata.count': 40, value: [{ ListingKey: 'K', ListingId: '1', StandardStatus: 'Active', ListPrice: 5e5, UnparsedAddress: '1 A St', City: 'Henderson', ListOfficeName: 'Other Realty', PrivateRemarks: 'secret' }] });
  };
  const env = { TRESTLE_CLIENT_ID: 'i', TRESTLE_CLIENT_SECRET: 's' }, get = q => featureHomes(env, new URL('https://x.test/api/homes/' + q)).then(r => r.json());
  const d = await get("pool?city=Henderson&maxPrice=600000&status=Sold&class=multi&key=1");
  assert.equal(d.total, 40); assert.equal(d.matchedBy, 'the listing description'); assert.equal(d.properties[0].office, 'Other Realty'); assert.ok(!JSON.stringify(d).includes('secret'));
  assert.ok(asked.every(f => f.includes("StandardStatus eq 'Active'") && f.includes("City eq 'Henderson'") && !f.includes('Closed') && !f.includes('ListingKey')));
  const n = asked.length; await get('pool?minBeds=3'); assert.equal(asked.length, n + 1, 'the refused field is not asked for again');
  assert.equal((await get('nope')).live, false); assert.equal(Object.keys(FEATURES).length, 7);
});
test('robots.txt, sitemap.xml and llms.txt answer through the Worker', async () => {
  const { default: worker } = await import('../worker.js'), empty = { bind: () => empty, first: async () => null, all: async () => ({ results: [] }), run: async () => ({}) };
  const env = { DB: { prepare: () => empty, batch: async () => [] }, ASSETS: { fetch: async () => new Response('asset') } };
  for (const [p, want] of [['robots.txt', /Sitemap:/], ['sitemap.xml', /property-tax-cap/], ['llms.txt', /homes\/rv-garage/], ['llms-full.txt', /tax cap/i]]) {
    const r = await worker.fetch(new Request('https://cherishhomesrealty.com/' + p), env); assert.equal(r.status, 200, p); assert.match(await r.text(), want, p);
  }
});
