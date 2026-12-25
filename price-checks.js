import { priceChanges, readFlags } from './assumable-automation.js';
/**
 * Price Changes: data checks, admin review and the public page.
 *
 * Data checks (the same rules as the admin screen in omnipress.js, pcCheck):
 *  - Likely typo: a price 10, 100 or 1,000 times another (an extra or missing digit). The later price is the correction,
 *    unless it is the implausible one (under $50K or $10M and up). Changes are worked out from the real prices.
 *  - Verify price: a change at or above Configurations → Price Changes → Unusual change %.
 * Flagged listings never show on the public Price Changes page until an admin approves them (Show on site). An admin can
 * also hide any listing (Keep hidden). A decision is tied to the prices it was made on: when the prices change again, a
 * flagged listing waits for review again.
 */

export const PRICE_REVIEW_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS price_reviews (
    listing_key TEXT PRIMARY KEY, decision TEXT NOT NULL, price_sig TEXT, note TEXT, decided_by TEXT, decided_at TEXT NOT NULL)`
];
export const PRICE_REVIEW_RESET_TABLES = ['price_reviews'];
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

const pow = (a, b) => { if (!(a > 0) || !(b > 0)) return 0; const r = a > b ? a / b : b / a; for (const p of [10, 100, 1000]) if (Math.abs(r / p - 1) <= 0.03) return p; return 0; };
const odd = x => x >= 10000000 || x < 50000;
const pct = (a, b) => (b ? Math.round((a - b) / b * 10000) / 100 : null);

/* The prices a decision was made on. */
export const priceSig = p => [Number(p.OriginalListPrice) || 0, Number(p.PreviousListPrice) || 0, Number(p.ListPrice) || 0, (p.Relist && p.Relist.ListingKey) || ''].join('|');

/* Classify one feed row (with its Relist, if any). */
export function priceCheck(p, checkPct = 50) {
  const cur = Number(p.ListPrice) || 0, R = p.Relist || null;
  let orig = Number(p.OriginalListPrice) || cur, prev = Number(p.PreviousListPrice) || orig;
  if (R) {
    const rOrig = Number(R.OriginalListPrice) || Number(R.ListPrice) || 0, rLast = Number(R.ListPrice) || rOrig, own = orig !== cur || prev !== cur;
    if (rOrig) orig = rOrig;
    if (!own && rLast) prev = rLast;
  }
  const T = {};
  if (pow(prev, cur) && odd(cur) && !odd(prev)) T.cur = true;
  else {
    if (prev !== cur && pow(prev, cur)) T.prev = true;
    if (orig !== cur && pow(orig, cur) && !(orig === prev && T.prev)) T.orig = true;
    if (orig === prev && T.prev) T.orig = true;
  }
  const realPrev = T.cur ? cur : !T.prev ? prev : !T.orig ? orig : cur, realOrig = T.cur ? cur : !T.orig ? orig : !T.prev ? prev : cur;
  const adj = { lastAmt: cur - realPrev, lastPct: pct(cur, realPrev), totalAmt: cur - realOrig, totalPct: pct(cur, realOrig) };
  const typo = !!(T.cur || T.prev || T.orig);
  const verify = !typo && [adj.lastPct, adj.totalPct].some(x => x != null && Math.abs(x) >= checkPct);
  return { orig, prev, cur, realOrig, realPrev, typoAt: T, typo, verify, adj, changed: adj.lastAmt !== 0 || adj.totalAmt !== 0 };
}

/* Decisions: { listingKey: { decision, sig, by, at } }. */
export async function priceReviews(env) {
  const rows = await env.DB.prepare('SELECT * FROM price_reviews').all().then(r => r.results || []).catch(() => []);
  return Object.fromEntries(rows.map(r => [r.listing_key, { decision: r.decision, sig: r.price_sig || '', by: r.decided_by || '', at: r.decided_at }]));
}

/* Shown on the public page? */
export function priceShown(p, c, review) {
  const d = review && review.sig === priceSig(p) ? review.decision : '';
  if (d === 'Rejected') return false;
  if (c.typo || c.verify) return d === 'Approved';
  return true;
}

/* Saved report (Dec 25, 2026): the report is built every night at 3 AM Las Vegas time and saved in R2, so the Price Changes
   pages open from the saved copy instead of reading about 6,000 listings from the feed each time. Admins can rebuild it
   now (Refresh now). A copy stays in memory for 10 minutes. */
const REPORT_KEY = 'reports/price-changes.json.gz';
let cache = null;
const MEM_MS = 10 * 60 * 1000;
async function gz(text) { return new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); }
async function gunzip(buf) { return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
async function saveReport(env, data) {
  const builtAt = new Date().toISOString();
  cache = { at: Date.now(), data: { ...data, builtAt } };
  if (env.BACKUPS) await env.BACKUPS.put(REPORT_KEY, await gz(JSON.stringify(cache.data)), { httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' }, customMetadata: { builtAt } }).catch(() => {});
  return cache.data;
}
async function loadReport(env) {
  if (!env.BACKUPS) return null;
  const obj = await env.BACKUPS.get(REPORT_KEY).catch(() => null);
  if (!obj) return null;
  try { return JSON.parse(await gunzip(await obj.arrayBuffer())); } catch { return null; }
}
/* force = build from the feed now. Otherwise: memory, then the saved copy (any age), then build. */
async function feed(env, force) {
  if (!force) {
    if (cache && Date.now() - cache.at < MEM_MS) return cache.data;
    const saved = await loadReport(env);
    if (saved && saved.ok) { cache = { at: Date.now(), data: saved }; return saved; }
  }
  const data = await priceChanges(env);
  return data && data.ok && data.live ? saveReport(env, data) : data;
}
/* Every 15 minutes (the push / newsletter tick): from 3 AM Las Vegas time, build today's report once. */
export async function runPriceNightly(env) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  const hour = Number(p.hour), today = `${p.year}-${p.month}-${p.day}`;
  if (hour < 3 || hour > 6) return { skipped: 'not 3–6 AM' };
  const last = cache && cache.data && cache.data.builtAt ? cache.data : await loadReport(env);
  const lastDay = last && last.builtAt ? new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date(last.builtAt)) : '';
  if (lastDay === today) return { skipped: 'already built today' };
  const data = await priceChanges(env);
  if (data && data.ok && data.live) { await saveReport(env, data); return { ok: true, rows: (data.rows || []).length }; }
  return { ok: false, error: data && data.error };
}

/* prices.pull (admin), prices.review (admin), prices.public (anyone). Returns a Response, or null. */
export async function pricesAction(env, ctx, action, payload) {
  if (!/^prices\./.test(action)) return null;
  const p = payload || {};
  if (action === 'prices.public') {
    const [data, reviews, flags] = await Promise.all([feed(env, false), priceReviews(env), readFlags(env)]);
    if (!data || !data.ok) return json({ ok: false, error: 'Price changes are not available right now.' }, 502);
    // Without the live feed, the site shows its sample data; send only the decisions so the same rules apply.
    if (!data.live) return json({ ok: true, live: false, decisions: Object.fromEntries(Object.entries(reviews).map(([k, v]) => [k, { decision: v.decision, sig: v.sig }])) });
    const checkPct = Number(flags.price_check_pct) || 50;
    const rows = [];
    for (const r of data.rows || []) {
      const c = priceCheck(r, checkPct);
      if (!c.changed || !priceShown(r, c, reviews[r.ListingKey])) continue;
      rows.push({ key: r.ListingKey, mls: r.ListingId || r.ListingKey, address: r.UnparsedAddress || '', city: r.City || '', status: r.StandardStatus,
        orig: c.realOrig, prev: c.realPrev, cur: c.cur, ...c.adj, changedAt: String(r.PriceChangeTimestamp || r.BackOnMarket || '').slice(0, 10), dom: r.DaysOnMarket ?? null,
        relist: r.Relist ? { status: r.Relist.StandardStatus, offDate: r.Relist.OffDate, price: r.Relist.ListPrice } : null });
    }
    rows.sort((a, b) => String(b.changedAt).localeCompare(String(a.changedAt)));
    return json({ ok: true, live: true, total: rows.length, rows: rows.slice(0, 2500), at: data.builtAt || new Date(cache ? cache.at : Date.now()).toISOString() });
  }
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  if (action === 'prices.pull') {
    // Opens from the saved report (built at 3 AM); Refresh now (p.refresh) reads the feed again and saves it.
    const res = await feed(env, !!p.refresh);
    if (res && res.ok) res.reviews = await priceReviews(env);
    return json(res, res && res.ok ? 200 : 502);
  }
  if (action === 'prices.review') {
    const key = String(p.key || '').slice(0, 80), decision = ['Approved', 'Rejected'].includes(p.decision) ? p.decision : '';
    if (!key) return json({ ok: false, error: 'Which listing?' }, 400);
    if (!decision) await env.DB.prepare('DELETE FROM price_reviews WHERE listing_key = ?').bind(key).run();
    else await env.DB.prepare(`INSERT INTO price_reviews (listing_key, decision, price_sig, note, decided_by, decided_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(listing_key) DO UPDATE SET decision = excluded.decision, price_sig = excluded.price_sig, note = excluded.note, decided_by = excluded.decided_by, decided_at = excluded.decided_at`)
      .bind(key, decision, String(p.sig || '').slice(0, 200), String(p.note || '').slice(0, 500), ctx.user ? ctx.user.name : 'Admin', new Date().toISOString()).run();
    return json({ ok: true, reviews: await priceReviews(env) });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
