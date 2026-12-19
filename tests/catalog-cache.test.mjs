import test from 'node:test';
import assert from 'node:assert/strict';
import { publicCatalog } from '../assumable-automation.js';

const gzip = async text => new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

function fakeBackups(payload) {
  return {
    async get(key) {
      if (key !== 'site-cache/catalog.json.gz' || !payload) return null;
      const buf = await gzip(JSON.stringify(payload));
      return { arrayBuffer: async () => buf, httpMetadata: { contentEncoding: 'gzip' } };
    }
  };
}

const snap = {
  pulledAt: '2026-12-18T12:00:00.000Z',
  properties: [
    { ListingKey: 'A1', ListingId: '1001', StandardStatus: 'Active', ListPrice: 450000, City: 'Las Vegas', PropertySubType: 'Single Family Residence', BedroomsTotal: 3, BathroomsTotalInteger: 2, LivingArea: 1600, DaysOnMarket: 4, ModificationTimestamp: '2026-12-17T10:00:00Z', UnparsedAddress: '1 Main', Latitude: 36.1, Longitude: -115.1 },
    { ListingKey: 'B2', ListingId: '1002', StandardStatus: 'Active', ListPrice: 890000, City: 'Henderson', PropertySubType: 'Single Family Residence', BedroomsTotal: 4, BathroomsTotalInteger: 3, LivingArea: 2400, DaysOnMarket: 12, ModificationTimestamp: '2026-12-18T10:00:00Z', UnparsedAddress: '2 Lake', Latitude: 36.0, Longitude: -115.0 },
    { ListingKey: 'C3', ListingId: '1003', StandardStatus: 'Pending', ListPrice: 510000, City: 'Las Vegas', PropertySubType: 'Townhouse', BedroomsTotal: 2, BathroomsTotalInteger: 2, LivingArea: 1200, DaysOnMarket: 20, ModificationTimestamp: '2026-12-16T10:00:00Z', UnparsedAddress: '3 Pine', Latitude: 36.2, Longitude: -115.2 }
  ],
  media: [{ ResourceRecordKey: 'A1', MediaURL: 'https://example.invalid/a.jpg', Order: 0 }],
  openHouses: [{ ListingKey: 'B2', OpenHouseDate: '2026-12-20', Label: 'Sunday' }]
};

test('public catalog serves the saved listing cache and does not need Trestle', async () => {
  const env = { BACKUPS: fakeBackups(snap) };
  const page = await publicCatalog(env, new URL('https://cherishhomesrealty.com/api/listings?top=2'));
  assert.equal(page.live, true);
  assert.equal(page.cached, true);
  assert.equal(page.total, 3);
  assert.equal(page.properties.length, 2);
  assert.equal(page.properties[0].ListingKey, 'B2');
  assert.equal(page.pulledAt, snap.pulledAt);
});

test('cached catalog filters by city and keeps photos for the homes on the page', async () => {
  const env = { BACKUPS: fakeBackups(snap) };
  const page = await publicCatalog(env, new URL('https://cherishhomesrealty.com/api/listings?city=Las%20Vegas&top=48'));
  assert.equal(page.total, 2);
  assert.deepEqual(page.properties.map(p => p.ListingKey).sort(), ['A1', 'C3']);
  assert.equal(page.media[0].MediaURL, 'https://example.invalid/a.jpg');
});
