// Branding (brand.js): text, phone, color and image replacement. Run: node tests/brand.test.mjs
import assert from 'node:assert';
const { loadBrand, brandAsset, brandResponse } = await import('../brand.js');
const data = { fields: { agentName: 'Maria Lopez', agentFirst: 'Maria', agentPhone: '(480) 555-0101', brokerageName: 'Desert Peak Realty LLC', companyName: 'Lopez Home Team', siteDomain: 'lopezhomes.com', mainColor: '#123456', agentLicense: 'SA123' },
  custom: 'Las Vegas Valley homes => Phoenix homes', images: { heroImage: { key: 'brand/heroImage-1', type: 'image/jpeg' }, companyLogo: { key: 'brand/companyLogo-1', type: 'image/png' } }, version: 5 };
const src = "Janardhan Vangala · SOS Realty Group LLC · SOS Realty Group · tel:+17022151838 · (702) 215-1838 · Talk with Janardhan · S.0199103 · cherishhomesrealty.com · Cherish Homes Realty · #0A1830 · Las Vegas Valley homes · assets/janardhan-vangala.webp";
const env = { DB: { prepare: () => ({ run: async () => {}, first: async () => ({ data: JSON.stringify(data) }) }) }, BACKUPS: { get: async k => ({ body: 'IMG:' + k }) },
  ASSETS: { fetch: async () => new Response(src, { headers: { 'Content-Type': 'text/javascript' } }) } };
const b = await loadBrand(env, true), U = u => [new Request(u), new URL(u)];
assert.equal(await (await brandAsset(env, ...U('https://x.com/app.js?v=1'), b)).text(),
  "Maria Lopez · Desert Peak Realty LLC · Desert Peak Realty · tel:+14805550101 · (480) 555-0101 · Talk with Maria · SA123 · lopezhomes.com · Lopez Home Team · #123456 · Phoenix homes · assets/janardhan-vangala.webp");
assert.equal(await (await brandAsset(env, ...U('https://x.com/assets/vegas-valley.jpg?v=3'), b)).text(), 'IMG:brand/heroImage-1');
assert.equal(await brandAsset(env, ...U('https://x.com/assets/home-01.jpg'), b), null);
assert.match(await (await brandResponse(new Response('<img src="assets/sos-logo-white.webp"/>', { headers: { 'Content-Type': 'text/html' } }), b)).text(), /brand-company-logo/);
assert.equal(b.json('{"a":"Janardhan Vangala"}'), '{"a":"Maria Lopez"}');
// No settings: nothing changes.
const env0 = { ...env, DB: { prepare: () => ({ run: async () => {}, first: async () => null }) } };
const b0 = await loadBrand(env0, true); assert.equal(b0.changed, false); assert.equal(await brandAsset(env0, ...U('https://x.com/app.js'), b0), null);
console.log('brand: all checks passed');
