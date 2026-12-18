import test from 'node:test';
import assert from 'node:assert/strict';
import { relistedListings, addressKey } from '../assumable-automation.js';

const env = { DB: { prepare: () => ({ all: async () => ({ results: [{ key: 'relist_days', value: '180' }] }), bind() { return this; }, first: async () => null }) } };
const today = new Date('2026-12-16T20:00:00Z');

test('address keys match common spellings', () => {
  assert.equal(addressKey('1818 Waldman Avenue', 'Las Vegas'), addressKey('1818 waldman ave', 'LAS VEGAS'));
});

test('a withdrawn listing that came back is matched, and only when it went off market first', async () => {
  const off = [
    { ListingKey: 'OLD1', ListingId: '2701111', StandardStatus: 'Withdrawn', ListPrice: 450000, OriginalListPrice: 475000, UnparsedAddress: '1818 Waldman Avenue', City: 'Las Vegas', StatusChangeTimestamp: '2026-11-20T18:00:00Z' },
    { ListingKey: 'OLD2', ListingId: '2702222', StandardStatus: 'Expired', ListPrice: 300000, OriginalListPrice: 300000, UnparsedAddress: '9 Late St', City: 'Henderson', StatusChangeTimestamp: '2026-12-15T18:00:00Z' }
  ];
  const recent = [{ ListingKey: 'NEW1', ListingId: '2830001', StandardStatus: 'Active', ListPrice: 469000, OriginalListPrice: 469000, PreviousListPrice: null, UnparsedAddress: '1818 Waldman Ave', City: 'Las Vegas', DaysOnMarket: 10, OnMarketDate: '2026-12-06' }];
  const calls = [];
  const get = async (filter, order, top, skip, fields) => { calls.push(filter); return { value: /Withdrawn/.test(filter) ? off : /OnMarketDate/.test(filter) ? recent : [] }; };
  const out = [{ ListingKey: 'ACT2', ListingId: '2830002', StandardStatus: 'Active', ListPrice: 310000, OriginalListPrice: 310000, PreviousListPrice: 310000, UnparsedAddress: '9 Late St', City: 'Henderson', DaysOnMarket: 40 }];
  const res = await relistedListings(env, get, "StandardStatus eq 'Active'", 'ListingKey', out, s => s, today);
  assert.equal(res.days, 180);
  const back = out.find(r => r.ListingKey === 'NEW1');
  assert.ok(back, 'the relisted home is added even without a price change of its own');
  assert.equal(back.Relist.ListingId, '2701111');
  assert.equal(back.Relist.OffDate, '2026-11-20');
  assert.equal(out.find(r => r.ListingKey === 'ACT2').Relist, undefined, 'went off market after this listing started, so not a relist of it');
  assert.equal(res.count, 1);
  assert.ok(calls.some(f => /StatusChangeTimestamp ge 2026-06-19/.test(f)));
});

import { priceCheck, priceShown, priceSig } from '../price-checks.js';
test('typo and verify checks, and what the public page shows', () => {
  const row = (o, p, c, k = 'K') => ({ ListingKey: k, OriginalListPrice: o, PreviousListPrice: p, ListPrice: c });
  const villa = row(399000, 38900000, 389000), villaC = priceCheck(villa);
  assert.ok(villaC.typo && villaC.typoAt.prev && !villaC.typoAt.orig);
  assert.equal(villaC.adj.lastAmt, -10000);
  const mandalay = priceCheck(row(32500000, 32500000, 325000));
  assert.ok(mandalay.typo && !mandalay.changed, 'only the typo was fixed: no real change');
  const turtle = row(2588888, 2588888, 898888), turtleC = priceCheck(turtle);
  assert.ok(!turtleC.typo && turtleC.verify);
  const normal = row(500000, 480000, 465000), normalC = priceCheck(normal);
  assert.ok(!normalC.typo && !normalC.verify && normalC.changed);
  // Public: flagged rows only after approval for these prices; any row can be hidden.
  assert.equal(priceShown(normal, normalC, null), true);
  assert.equal(priceShown(normal, normalC, { decision: 'Rejected', sig: priceSig(normal) }), false);
  assert.equal(priceShown(villa, villaC, null), false);
  assert.equal(priceShown(villa, villaC, { decision: 'Approved', sig: priceSig(villa) }), true);
  assert.equal(priceShown(villa, villaC, { decision: 'Approved', sig: 'old|prices' }), false, 'a new price change needs a new review');
  assert.equal(priceShown(turtle, turtleC, { decision: 'Approved', sig: priceSig(turtle) }), true);
});
