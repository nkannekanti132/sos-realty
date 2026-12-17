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
