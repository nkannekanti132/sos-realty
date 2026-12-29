/**
 * Investor access: assumable and turnkey rental listings are gated.
 *
 * Until a visitor is signed in AND has signed the Investor Access Agreement, the server does not
 * send anything that ties a deal to a listing (no listing key, MLS #, address, photos, or the
 * per-listing loan / rental rows). It sends "teasers" instead: the motivating numbers, the zip
 * code and city, under an anonymous deal number. Admins always see everything.
 * The agreement text lives in Configuration; changing it asks everyone to sign again.
 */
import { readFlags, audit, DEFAULT_AGREEMENT, listingCoords } from './assumable-automation.js';
export { DEFAULT_AGREEMENT };
import { rentalMetrics } from './rentals.js';

export const INVESTOR_SCHEMA = [
  // Where each listing is, looked up once from the MLS. Used only to place deals on the map; visitors
  // without the agreement get a rounded area (see AREA), never these coordinates.
  `CREATE TABLE IF NOT EXISTS listing_geo (listing_key TEXT PRIMARY KEY, lat REAL, lng REAL, fetched_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS investor_agreements (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, email TEXT, name TEXT, signed_name TEXT NOT NULL,
    version TEXT NOT NULL, agreement_text TEXT, accepted_at TEXT NOT NULL, ip TEXT, user_agent TEXT,
    revoked_at TEXT, revoked_by TEXT)`,
  'CREATE INDEX IF NOT EXISTS investor_agreements_user ON investor_agreements (user_id)'
];
export const INVESTOR_RESET_TABLES = ['investor_agreements'];



const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
export async function agreementVersion(text) { return (await sha(String(text || ''))).slice(0, 12); }

async function salt(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = '_anon_salt'").first();
  if (row && row.value) return row.value;
  const v = crypto.randomUUID() + crypto.randomUUID();
  await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value, updated_by, updated_at) VALUES ('_anon_salt', ?, 'System', ?)").bind(v, new Date().toISOString()).run();
  const again = await env.DB.prepare("SELECT value FROM settings WHERE key = '_anon_salt'").first();
  return again.value;
}
/* A deal number that cannot be turned back into the listing. */
async function dealId(prefix, key, s) { return prefix + '-' + (await sha(s + ':' + key)).slice(0, 6).toUpperCase(); }
/* QA issue CHR-16 (Dec 28, 2026): the ZIP only after the state ("NV 89123") or at the very end after a comma or space,
   and never the house number at the start ("11261 Some St" used to give ZIP 11261). */
const zipOf = address => {
  const a = String(address || '').trim();
  const m = a.match(/\b(?:NV|Nevada|AZ|Arizona|UT|Utah|CA|California)\.?,?\s+(\d{5})(?:-\d{4})?\b/i) || a.match(/[,\s](\d{5})(?:-\d{4})?$/);
  if (!m) return '';
  if (a.indexOf(m[1]) === 0) return '';
  return m[1];
};
const num = v => v == null || v === '' ? null : Number(v);
/* Principal and interest on the remaining balance over the remaining term. */
export function piPayment(balance, rate, months) {
  if (!balance || !months) return null;
  const r = (Number(rate) || 0) / 1200;
  const p = r ? balance * r / (1 - Math.pow(1 + r, -months)) : balance / months;
  return Math.round(p);
}

/** Does this visitor see full details? */
export async function investorAccess(env, user, isAdmin) {
  const flags = await readFlags(env);
  const gate = flags.investor_gate !== 'No';
  const text = flags.investor_agreement || DEFAULT_AGREEMENT;
  const version = await agreementVersion(text);
  let signed = null;
  if (user && !isAdmin) {
    signed = await env.DB.prepare('SELECT accepted_at, version, signed_name FROM investor_agreements WHERE user_id = ? AND revoked_at IS NULL ORDER BY accepted_at DESC LIMIT 1').bind(user.id).first();
  }
  const agreed = !!(signed && signed.version === version);
  return {
    gate, signedIn: !!user, isAdmin, agreed, access: isAdmin || !gate || agreed,
    version, agreement: text, signedAt: signed ? signed.accepted_at : null, signedOldVersion: !!(signed && signed.version !== version)
  };
}

/** Teasers: the motivating numbers for each posted assumable and turnkey rental listing, without anything that identifies it. */
/* The map area shown for a deal to visitors who have not signed the agreement: the grid square (about 1.7 by
   1.4 miles in the Las Vegas valley) that the home is in. Every home in the same square gets the same area,
   so the exact spot cannot be worked out. */
const AREA = 0.025;
const areaOf = (lat, lng) => lat == null || lng == null ? null : { lat: +((Math.floor(lat / AREA) + 0.5) * AREA).toFixed(4), lng: +((Math.floor(lng / AREA) + 0.5) * AREA).toFixed(4), size: AREA };
/* Look up the coordinates of listings not seen before (a failed lookup is retried after a day). */
async function listingGeo(env, keys) {
  const rows = (await env.DB.prepare('SELECT listing_key, lat, lng, fetched_at FROM listing_geo').all().catch(() => ({ results: [] }))).results;
  const geo = new Map(rows.map(r => [r.listing_key, r]));
  const dayAgo = new Date(Date.now() - 86400000).toISOString();
  const missing = keys.filter(k => { const g = geo.get(k); return !g || (g.lat == null && g.fetched_at < dayAgo); }).slice(0, 200);
  if (missing.length) {
    const found = await listingCoords(env, missing).catch(() => []);
    const now = new Date().toISOString(), by = new Map(found.map(r => [r.ListingKey, r]));
    const stmts = missing.map(k => { const r = by.get(k), lat = r && Number(r.Latitude) || null, lng = r && Number(r.Longitude) || null; geo.set(k, { listing_key: k, lat, lng, fetched_at: now });
      return env.DB.prepare('INSERT INTO listing_geo (listing_key, lat, lng, fetched_at) VALUES (?, ?, ?, ?) ON CONFLICT(listing_key) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, fetched_at = excluded.fetched_at').bind(k, lat, lng, now); });
    await env.DB.batch(stmts).catch(() => {});
  }
  return geo;
}

export async function investorTeasers(env) {
  const s = await salt(env);
  const [loans, reviews, fields, values, rentals] = await Promise.all([
    env.DB.prepare('SELECT * FROM assumable_data').all().then(r => r.results),
    env.DB.prepare('SELECT listing_key, address, city, list_price, review_status, verified FROM assumable_review').all().then(r => r.results).catch(() => []),
    env.DB.prepare('SELECT id, name FROM custom_fields').all().then(r => r.results),
    env.DB.prepare('SELECT listing_key, field_id, value FROM custom_values').all().then(r => r.results),
    env.DB.prepare("SELECT * FROM rental_listings WHERE review_status IN ('Posted', 'Posted automatically')").all().then(r => r.results).catch(() => [])
  ]);
  const review = new Map(reviews.map(r => [r.listing_key, r]));
  const geo = await listingGeo(env, loans.filter(r => { const rv = review.get(r.listing_key); return !rv || rv.review_status === 'Posted' || rv.review_status === 'Posted automatically'; }).map(r => r.listing_key));
  const fieldId = name => (fields.find(f => f.name === name) || {}).id;
  const programId = fieldId('Loan program'), verifiedId = fieldId('Loan verified');
  const value = (key, id) => id ? (values.find(v => v.listing_key === key && v.field_id === id) || {}).value || '' : '';
  const assumable = [];
  for (const r of loans) {
    const rv = review.get(r.listing_key);
    if (rv && rv.review_status !== 'Posted' && rv.review_status !== 'Posted automatically') continue; // held for review: not public
    const balance = num(r.remaining_balance), rate = num(r.interest_rate), months = num(r.balance_loan_term);
    const price = rv ? num(rv.list_price) : null;
    const down = num(r.down_payment_required) != null ? num(r.down_payment_required) : price != null && balance != null ? Math.max(0, price - balance) : null;
    assumable.push({
      deal: await dealId('A', r.listing_key, s), zip: rv ? zipOf(rv.address) : '', city: rv ? rv.city || '' : '',
      area: (() => { const g = geo.get(r.listing_key); return g ? areaOf(g.lat, g.lng) : null; })(),
      program: value(r.listing_key, programId) || 'Not set', rate, balance, months, payment: piPayment(balance, rate, months),
      downPayment: down, downEstimated: num(r.down_payment_required) == null && down != null, rentalRestrictions: r.rental_restrictions || 'Not known',
      nonVaBuyers: r.non_va_buyers || 'Not known', piti: num(r.monthly_payment), price: price != null ? price : balance != null && down != null ? balance + down : null,
      verified: !!(rv && rv.verified) || /^(yes|true|verified)$/i.test(value(r.listing_key, verifiedId))
    });
  }
  const rent = [];
  for (const r of rentals) {
    const monthly = r.rent_override != null ? r.rent_override : r.rent_detected;
    const leaseEnd = r.lease_end_override || r.lease_end || '';
    const m = rentalMetrics({ rent: monthly, price: r.list_price, sqft: r.living_area, taxAnnual: r.tax_annual, hoaMonthly: r.hoa_monthly, leaseEnd });
    rent.push({
      deal: await dealId('R', r.listing_key, s), zip: zipOf(r.address), city: r.city || '', beds: r.beds, baths: r.baths, sqft: r.living_area,
      rent: monthly, rentPerSqft: m.rentPerSqft, grossYield: m.grossYield, rentToPrice: m.rentToPrice, grm: m.grm, netYield: m.netYield,
      leaseEnds: leaseEnd ? leaseEnd.slice(0, 7) : '', monthsLeft: m.monthsLeft, tenantPays: r.tenant_pays || ''
    });
  }
  assumable.sort((a, b) => (a.rate ?? 99) - (b.rate ?? 99));
  rent.sort((a, b) => (b.grossYield ?? -1) - (a.grossYield ?? -1));
  return { assumable, rentals: rent };
}

/** Newsletter (newsletter.js): every posted assumable and turnkey rental deal, each with
 *  - full: what a signer sees (address, MLS #, price, loan / rent figures), and
 *  - teaser: the same anonymous numbers as investorTeasers (deal number, city, ZIP), for everyone else,
 *  plus when it was posted (to pick "new since the last edition"). The listing key never leaves the server. */
export async function newsletterDeals(env) {
  const s = await salt(env);
  const [loans, reviews, fields, values, rentals] = await Promise.all([
    env.DB.prepare('SELECT * FROM assumable_data').all().then(r => r.results).catch(() => []),
    env.DB.prepare('SELECT listing_key, mls_number, address, city, list_price, review_status, reviewed_at, first_detected_at, verified FROM assumable_review').all().then(r => r.results).catch(() => []),
    env.DB.prepare('SELECT id, name FROM custom_fields').all().then(r => r.results).catch(() => []),
    env.DB.prepare('SELECT listing_key, field_id, value FROM custom_values').all().then(r => r.results).catch(() => []),
    env.DB.prepare("SELECT * FROM rental_listings WHERE review_status IN ('Posted', 'Posted automatically')").all().then(r => r.results).catch(() => [])
  ]);
  const review = new Map(reviews.map(r => [r.listing_key, r]));
  const fieldId = name => (fields.find(f => f.name === name) || {}).id;
  const programId = fieldId('Loan program'), verifiedId = fieldId('Loan verified');
  const value = (key, id) => id ? (values.find(v => v.listing_key === key && v.field_id === id) || {}).value || '' : '';
  const assumable = [];
  for (const r of loans) {
    const rv = review.get(r.listing_key);
    if (rv && rv.review_status !== 'Posted' && rv.review_status !== 'Posted automatically') continue;
    const balance = num(r.remaining_balance), rate = num(r.interest_rate), months = num(r.balance_loan_term);
    const price = rv ? num(rv.list_price) : null;
    const down = num(r.down_payment_required) != null ? num(r.down_payment_required) : price != null && balance != null ? Math.max(0, price - balance) : null;
    const facts = { program: value(r.listing_key, programId) || '', rate, balance, months, payment: piPayment(balance, rate, months), downPayment: down,
      downEstimated: num(r.down_payment_required) == null && down != null, nonVaBuyers: r.non_va_buyers || 'Not known', rentalRestrictions: r.rental_restrictions || 'Not known',
      verified: !!(rv && rv.verified) || /^(yes|true|verified)$/i.test(value(r.listing_key, verifiedId)) };
    assumable.push({ key: r.listing_key, postedAt: rv ? (rv.review_status === 'Posted' && rv.reviewed_at) || rv.first_detected_at || '' : '',
      full: { ...facts, address: rv ? rv.address || '' : '', city: rv ? rv.city || '' : '', mls: rv ? rv.mls_number || '' : '', price },
      teaser: { ...facts, deal: await dealId('A', r.listing_key, s), city: rv ? rv.city || '' : '', zip: rv ? zipOf(rv.address) : '', price: price != null ? price : balance != null && down != null ? balance + down : null } });
  }
  const rent = [];
  for (const r of rentals) {
    const monthly = r.rent_override != null ? r.rent_override : r.rent_detected, leaseEnd = r.lease_end_override || r.lease_end || '';
    const m = rentalMetrics({ rent: monthly, price: r.list_price, sqft: r.living_area, taxAnnual: r.tax_annual, hoaMonthly: r.hoa_monthly, leaseEnd });
    const facts = { beds: r.beds, baths: r.baths, sqft: r.living_area, rent: monthly, grossYield: m.grossYield, netYield: m.netYield, grm: m.grm, rentPerSqft: m.rentPerSqft,
      leaseEnds: leaseEnd ? leaseEnd.slice(0, 7) : '', monthsLeft: m.monthsLeft, tenantPays: r.tenant_pays || '' };
    rent.push({ key: r.listing_key, postedAt: (r.review_status === 'Posted' && r.reviewed_at) || r.first_detected_at || '',
      full: { ...facts, address: r.address || '', city: r.city || '', mls: r.mls_number || '', price: num(r.list_price) },
      teaser: { ...facts, deal: await dealId('R', r.listing_key, s), city: r.city || '', zip: zipOf(r.address) } });
  }
  return { assumable, rentals: rent };
}

/* investor.agree (a signed-in visitor signs), investor.revoke (admin). Returns a Response, or null. */
export async function investorAction(env, ctx, action, payload, request) {
  if (!/^investor\./.test(action)) return null;
  const now = new Date().toISOString();
  if (action === 'investor.agree') {
    if (!ctx.user) return json({ ok: false, error: 'Sign in or create an account first.' }, 401);
    const flags = await readFlags(env);
    const text = flags.investor_agreement || DEFAULT_AGREEMENT, version = await agreementVersion(text);
    if (String(payload.version || '') !== version) return json({ ok: false, error: 'The agreement was just updated. Please read it again and sign.' }, 409);
    if (payload.agree !== true) return json({ ok: false, error: 'Tick "I agree" to sign.' }, 400);
    const signed = String(payload.signedName || '').replace(/\s+/g, ' ').trim();
    if (signed.length < 4 || !/\s/.test(signed) || /[<>]/.test(signed)) return json({ ok: false, error: 'Type your full legal name (first and last) to sign.' }, 400);
    const ip = request ? (request.headers.get('cf-connecting-ip') || '') : '', ua = request ? String(request.headers.get('user-agent') || '').slice(0, 300) : '';
    await env.DB.prepare(`INSERT INTO investor_agreements (id, user_id, email, name, signed_name, version, agreement_text, accepted_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind('IA-' + crypto.randomUUID(), ctx.user.id, ctx.user.email || '', ctx.user.name || '', signed.slice(0, 120), version, text, now, ip, ua).run();
    await audit(env, ctx.user.name || ctx.user.email, 'investor.agreement.signed', String(ctx.user.id), null, signed + ' · v' + version);
    // A note on the CRM lead for this email, if there is one.
    const lead = ctx.user.email ? await env.DB.prepare('SELECT id FROM leads WHERE lower(email) = ? AND archived = 0 ORDER BY submitted_at DESC LIMIT 1').bind(String(ctx.user.email).toLowerCase()).first().catch(() => null) : null;
    if (lead) await env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind('N-' + crypto.randomUUID(), lead.id, 'note', `Signed the Investor Access Agreement as "${signed}". Can now see assumable and turnkey rental details.`, '', 'Website', now).run().catch(() => {});
    return json({ ok: true });
  }
  if (action === 'investor.revoke') {
    if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const id = String(payload.id || '');
    await env.DB.prepare('UPDATE investor_agreements SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL').bind(now, ctx.user.name, id).run();
    await audit(env, ctx.user.name, 'investor.agreement.revoked', id, null, null);
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}

export async function investorAdminState(env, isAdmin) {
  if (!isAdmin) return [];
  const flags = await readFlags(env);
  const version = await agreementVersion(flags.investor_agreement || DEFAULT_AGREEMENT);
  const rows = (await env.DB.prepare('SELECT id, user_id, email, name, signed_name, version, accepted_at, ip, revoked_at, revoked_by FROM investor_agreements ORDER BY accepted_at DESC LIMIT 1000').all()).results;
  return rows.map(r => ({ id: r.id, userId: r.user_id, email: r.email, name: r.name, signedName: r.signed_name, version: r.version, current: r.version === version,
    signedAt: r.accepted_at, ip: r.ip, revokedAt: r.revoked_at, revokedBy: r.revoked_by }));
}
