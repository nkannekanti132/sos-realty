import test from 'node:test';
import assert from 'node:assert/strict';
import { publicCatalog, multiKind, clearMultiCache } from '../assumable-automation.js';
import { validateMenu } from '../site-menu.js';

const env = { TRESTLE_CLIENT_ID: 'id', TRESTLE_CLIENT_SECRET: 'secret' };
const at = q => new URL('https://site.test/api/listings?' + q);
const row = (n, extra = {}) => ({ ListingKey: 'M' + n, ListingId: String(9000 + n), StandardStatus: 'Active', ListPrice: 400000 + n * 1000, City: n % 3 ? 'Las Vegas' : 'Henderson',
  UnparsedAddress: n + ' Unit St', PropertyType: 'ResidentialIncome', NumberOfUnitsTotal: 4, LivingArea: 3000, Latitude: 36.1, Longitude: -115.1, ModificationTimestamp: '2026-12-20T00:00:00Z', ...extra });

/** Fake Trestle. refuse(url) returns true for a request the feed answers with 400. */
function feed(rows, refuse = () => false) {
  const asked = [];
  globalThis.fetch = async link => {
    const url = String(link);
    if (url.includes('/connect/token')) return Response.json({ access_token: 't', expires_in: 3600 });
    const q = new URL(url).searchParams; asked.push({ path: new URL(url).pathname, filter: q.get('$filter') || '', select: q.get('$select') || '' });
    if (refuse(q)) return new Response('bad', { status: 400 });
    if (!/\/Property$/.test(new URL(url).pathname)) return Response.json({ value: [] });
    const skip = Number(q.get('$skip')) || 0, top = Number(q.get('$top')), next = new URL(url); next.searchParams.set('$skip', skip + top);
    return Response.json({ '@odata.count': rows.length, value: rows.slice(skip, skip + top), ...(skip + top < rows.length ? { '@odata.nextLink': next.href } : {}) });
  };
  clearMultiCache();
  return asked;
}

test('building type comes from the MLS labels, then the number of units', () => {
  assert.equal(multiKind({ PropertySubType: 'Duplex', NumberOfUnitsTotal: 4 }), 'Duplex');
  assert.equal(multiKind({ PropertySubType: 'Quadruplex' }), 'Fourplex');
  assert.equal(multiKind({ StructureType: 'HousePlusUnits' }), 'House plus unit(s)');
  assert.equal(multiKind({ PropertySubType: 'MultiFamily', NumberOfUnitsTotal: 3 }), 'Triplex');
  assert.equal(multiKind({ PropertySubType: 'MultiFamily' }), 'Multi-unit');
});

test('all pages are pulled, Pending is left out unless asked for, and only the multiple dwelling class is read', async () => {
  const rows = Array.from({ length: 179 }, (_, i) => row(i + 1)).concat([row(500, { StandardStatus: 'Pending' })]);
  const asked = feed(rows);
  const first = await publicCatalog(env, at('class=multi&top=48'));
  assert.equal(first.live, true); assert.equal(first.total, 179); assert.equal(first.properties.length, 48);
  assert.equal(first.cities.reduce((n, c) => n + c.count, 0), 179);
  assert.deepEqual(first.kinds, [{ kind: 'Fourplex', count: 179 }]);
  const last = await publicCatalog(env, at('class=multi&top=48&skip=144'));
  assert.equal(last.properties.length, 35);
  assert.equal((await publicCatalog(env, at('class=multi&status=Pending'))).total, 1);
  assert.equal((await publicCatalog(env, at('class=multi&pins=1&top=1000'))).properties[0].NumberOfUnitsTotal, 4);
  // The Las Vegas feed sends multiple dwellings as Residential with these sub-types (Dec 25, 2026), and some feeds as ResidentialIncome.
  assert.ok(asked.every(a => a.filter.includes("PropertyType eq 'ResidentialIncome'") && a.filter.includes("PropertySubType eq 'MultiFamily'") && !a.filter.includes("'Multi Family'") && a.filter.includes("PropertySubType eq 'Duplex'") && a.filter.includes("PropertySubType eq 'Triplex'")));
  assert.equal(asked.length, 2, 'later requests use the copy in memory');
});

test('filters: building type, city and price', async () => {
  feed([row(1, { NumberOfUnitsTotal: 2 }), row(2), row(3, { NumberOfUnitsTotal: 2 })]);
  assert.equal((await publicCatalog(env, at('class=multi&type=Duplex'))).total, 2);
  assert.equal((await publicCatalog(env, at('class=multi&type=Duplex&city=Henderson'))).total, 1);
  assert.equal((await publicCatalog(env, at('class=multi&minPrice=402000'))).total, 2);
});

test('a feed without the extra fields still gives the list, and a failed feed is not shown as empty', async () => {
  feed([row(1)], q => (q.get('$select') || '').includes('NumberOfUnitsTotal'));
  assert.equal((await publicCatalog(env, at('class=multi'))).total, 1);
  feed([], () => true);
  assert.equal((await publicCatalog(env, at('class=multi'))).live, false);
});

test('home search stays homes only; one listing can be looked up in either class', async () => {
  let asked = feed([row(1)]);
  await publicCatalog(env, at('browse=1&city=Reno'));
  assert.ok(asked[0].filter.includes("PropertyType eq 'Residential'") && !asked[0].filter.includes('ResidentialIncome'));
  const hit = await publicCatalog(env, at('key=M1'));
  assert.equal(hit.properties[0].NumberOfUnitsTotal, 4);
  // If the feed refuses the class, homes can still be opened.
  asked = feed([row(2, { PropertyType: 'Residential' })], q => (q.get('$filter') || '').includes('ResidentialIncome'));
  assert.equal((await publicCatalog(env, at('key=M2'))).properties.length, 1);
});

test('a saved menu is stamped version 3 (after the Mortgage Calculator menu)', () => {
  const r = validateMenu({ menus: [{ id: 'a', label: 'Buy', link: { type: 'page', page: 'search' }, items: [] }] });
  assert.equal(r.menu.version, 3);
});
