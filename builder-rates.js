import { DEFAULT_AI_MODELS, aiText } from './rentals.js';
import { readFlags, audit } from './assumable-automation.js';
/**
 * Builder Rate Offers (Admin → Review → Builder Rate Offers).
 *
 * Las Vegas builders advertise mortgage rates through their preferred (often in-house) lenders: a special fixed rate,
 * a 2-1 or 1-0 buydown, an FHA ARM, usually with "sign by" and "close by" dates. This module keeps one consolidated list:
 *  - builder_sources: each builder, its preferred lender and the page(s) where it posts Las Vegas offers.
 *  - builder_offers: every offer found, with rate, APR, program, buydown, closing-cost credit, dates and the source link.
 * "Scan builder websites" reads each source page (and promotion pages it links to), turns the page into text, and asks
 * Workers AI to pull out the rate offers. New or changed offers arrive as New for an admin to Verify or Reject. When a
 * page cannot be read (some builder sites block automated visits), the admin can paste the page text instead.
 * Nothing here is shown to visitors yet: only verified offers will be, once a public page is added.
 */

export const BUILDER_RATES_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS builder_sources (
    id TEXT PRIMARY KEY, builder TEXT NOT NULL, lender TEXT, url TEXT, active INTEGER NOT NULL DEFAULT 1, notes TEXT,
    last_scan_at TEXT, last_status TEXT, last_error TEXT, last_found INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS builder_offers (
    id TEXT PRIMARY KEY, builder TEXT NOT NULL, lender TEXT, title TEXT, program TEXT, term TEXT, rate_type TEXT,
    rate REAL, apr REAL, buydown TEXT, year1_rate REAL, closing_credit TEXT, home_type TEXT, communities TEXT, conditions TEXT,
    effective_date TEXT, end_date TEXT, close_by TEXT, source_url TEXT, found_by TEXT, status TEXT NOT NULL DEFAULT 'New',
    fingerprint TEXT, first_seen TEXT, last_seen TEXT, verified_by TEXT, verified_at TEXT, notes TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS builder_offers_fp ON builder_offers (fingerprint)'
];
export const BUILDER_RATES_RESET_TABLES = ['builder_sources', 'builder_offers'];
export const OFFER_STATUSES = ['New', 'Verified', 'Rejected', 'Expired'];
export const OFFER_PROGRAMS = ['Conventional', 'FHA', 'VA', 'USDA', 'Jumbo', 'Any'];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const t = (v, n = 300) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const vegasDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
const num = v => { const s = String(v == null ? '' : v).replace(/[%$,\s]/g, ''); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const rateOk = v => { const n = num(v); return n != null && n > 0 && n < 20 ? Math.round(n * 1000) / 1000 : null; };
const dateOk = v => { const s = t(v, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''; const d = new Date(s + 'T12:00:00Z'); return isNaN(d) || d.toISOString().slice(0, 10) !== s ? '' : s; };
const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };

/* The Las Vegas builders and where they post offers. Seeded once; every row can be edited, turned off or added to. */
const SOURCES = [
  ['Lennar', 'Lennar Mortgage', 'https://www.lennar.com/new-homes/nevada/las-vegas'],
  ['Pulte Homes', 'Pulte Mortgage', 'https://www.pulte.com/homes/nevada/las-vegas'],
  ['Del Webb', 'Pulte Mortgage', 'https://www.delwebb.com/homes/nevada/las-vegas'],
  ['Centex', 'Pulte Mortgage', 'https://www.centex.com/homes/nevada/las-vegas'],
  ['KB Home', 'KBHS Home Loans', 'https://www.kbhome.com/special-low-rates'],
  ['D.R. Horton / Express Homes', 'DHI Mortgage', 'https://www.drhorton.com/nevada/las-vegas'],
  ['Tri Pointe Homes (incl. Pardee)', 'Tri Pointe Connect', 'https://www.tripointehomes.com/promotion/nv/las-vegas/move-into-more-sales-event'],
  ['Toll Brothers', 'Toll Brothers Mortgage', 'https://www.tollbrothers.com/luxury-homes/Nevada/Las-Vegas'],
  ['Richmond American', 'HomeAmerican Mortgage', 'https://www.richmondamerican.com/nevada/las-vegas-new-homes'],
  ['Taylor Morrison', 'Taylor Morrison Home Funding', 'https://www.taylormorrison.com/nv/las-vegas'],
  ['Woodside Homes', '', 'https://www.woodsidehomes.com/new-homes/nv/las-vegas'],
  ['Shea Homes', 'Shea Mortgage', 'https://www.sheahomes.com/new-homes/nevada/las-vegas-area/'],
  ['Century Communities', 'Inspire Home Loans', 'https://www.centurycommunities.com/find-your-new-home/nevada/las-vegas-metro/'],
  ['Toll / Christopher Homes', '', 'https://www.christopherhomes.com/'],
  ['Harmony Homes', '', 'https://www.harmonyhomeslv.com/'],
  ['StoryBook Homes', '', 'https://www.storybookhomes.com/']
];
/* Offers found by hand research on Dec 17, 2026 (builder pages and reports of them), so the list does not start empty.
   Only offers still open on Dec 17 or with no end date; all wait for verification. */
const R = 'Research (Dec 17, 2026)';
const RESEARCH = [
  { builder: 'KB Home', lender: 'KBHS Home Loans', title: 'Special low rate: 4.99% (5.781% APR) 5/1 FHA ARM', program: 'FHA', term: '5/1 ARM', rate_type: 'ARM', rate: 4.99, apr: 5.781,
    closing_credit: 'APR includes a $5,000 closing cost credit', home_type: 'Las Vegas-area communities', end_date: '2026-12-31',
    conditions: 'Sign a purchase agreement by 12/31/26, finance with KBHS and lock within 30 days of the purchase agreement; owner-occupied.', source_url: 'https://www.kbhome.com/special-low-rates' },
  { builder: 'Taylor Morrison', lender: 'Taylor Morrison Home Funding', title: 'Make Moves: 4.99% fixed (5.06% APR)', program: 'Conventional', term: '30-yr fixed', rate_type: 'Fixed', rate: 4.99, apr: 5.06,
    closing_credit: 'Seller pays up to $6,000 toward a temporary buydown fund, discount points, up to 1 year of HOA dues, closing costs and/or prepaids', home_type: 'Select Las Vegas quick move-in homes',
    conditions: 'Contracts 12/01/26–12/31/26; close on or before 02/05/27. Rate from a pool of funds while it lasts.', effective_date: '2026-12-01', end_date: '2026-12-31', close_by: '2027-02-05',
    source_url: 'https://www.taylormorrison.com/make-moves/las-vegas' },
  { builder: 'Taylor Morrison', lender: 'Taylor Morrison Home Funding', title: 'Make Moves: ARM from 4.25% (5.30% APR)', program: 'Conventional', term: 'ARM', rate_type: 'ARM', rate: 4.25, apr: 5.30,
    closing_credit: 'Seller pays up to $6,000 toward a temporary buydown fund, discount points, up to 1 year of HOA dues, closing costs and/or prepaids', home_type: 'Select Las Vegas-area quick move-in homes',
    conditions: 'Contracts 12/01/26–12/31/26; close on or before 01/29/27.', effective_date: '2026-12-01', end_date: '2026-12-31', close_by: '2027-01-29', source_url: 'https://www.taylormorrison.com/make-moves/las-vegas' },
  { builder: 'Taylor Morrison', lender: 'Taylor Morrison Home Funding', title: 'Up to $14,000 toward closing costs (with a 4.25% 7/6 ARM, 5.52% APR)', program: 'Conventional', term: '7/6 ARM', rate_type: 'ARM', rate: 4.25, apr: 5.52,
    closing_credit: 'Up to $14,000 in closing costs', conditions: 'Reported from Taylor Morrison’s Las Vegas page on 12/06/26; confirm the communities and dates.',
    source_url: 'https://www.nevadarealestategroup.com/blog/las-vegas-home-builders-compared-2026/' },
  { builder: 'Pulte Homes', lender: 'Pulte Mortgage', title: 'Limited promotional rate: 4.75% (5.672% APR) 7/6 ARM', program: 'Conventional', term: '7/6 ARM', rate_type: 'ARM', rate: 4.75, apr: 5.672,
    home_type: 'Select homes (Cordora and other Las Vegas communities)', conditions: 'Buy before 12/31/26; rate adjusts every 6 months from year 8.', end_date: '2026-12-31',
    source_url: 'https://www.pulte.com/homes/nevada/las-vegas/las-vegas/cordora-210920' },
  { builder: 'Pulte Homes', lender: 'Pulte Mortgage', title: '30-year fixed 5.99% (6.092% APR)', program: 'Conventional', term: '30-yr fixed', rate_type: 'Fixed', rate: 5.99, apr: 6.092,
    conditions: 'Contract by 12/31/26 (the page also shows a 06/30/27 date: confirm with Pulte).', end_date: '2026-12-31', source_url: 'https://www.pulte.com/homes/nevada/las-vegas/las-vegas/cordora-210920' },
  { builder: 'Pulte Homes', lender: 'Pulte Mortgage', title: 'Cordora: up to $38,000 in closing costs', closing_credit: 'Up to $38,000 in closing costs', home_type: 'Select quick move-in homes at Cordora (e.g. homesite 03200)',
    conditions: 'Shown on Cordora quick move-in homes; confirm which homes and the lender requirement.', source_url: 'https://www.pulte.com/homes/nevada/las-vegas/las-vegas/cordora-210920' },
  { builder: 'Pulte Homes', lender: 'Pulte Mortgage', title: 'Dalea at Aries (Henderson): $20,000 closing cost incentive', closing_credit: '$20,000 closing cost incentive plus appliance package', home_type: 'Select available homes at Dalea',
    communities: 'Dalea at Aries, Henderson', conditions: 'Reported from Pulte’s site on 11/26/26; also Flex Cash up to 3% of base price on the first four to-be-built homes at Aries for closing costs or a rate buydown.',
    source_url: 'https://www.snowgrouplv.com/post/henderson-nv-new-construction-homes-builders' },
  { builder: 'Tri Pointe Homes (incl. Pardee)', lender: 'Tri Pointe Connect', title: 'Move Into More: as low as 3.99% year 1, 4.99% years 2-30 (5.702% APR)', program: 'Conventional', term: '30-yr fixed', rate_type: 'Buydown',
    rate: 4.99, apr: 5.702, buydown: '1-0', year1_rate: 3.99, home_type: 'Select move-in ready homes', conditions: 'Limited time; dates not stated. Finance through Tri Pointe Connect.',
    source_url: 'https://www.tripointehomes.com/promotion/nv/las-vegas/move-into-more-sales-event' },
  { builder: 'Tri Pointe Homes (incl. Pardee)', lender: 'Tri Pointe Connect', title: 'Move Into More: 5.25% 30-year fixed (5.723% APR)', program: 'Conventional', term: '30-yr fixed', rate_type: 'Fixed',
    rate: 5.25, apr: 5.723, conditions: 'Limited time; dates not stated. Finance through Tri Pointe Connect.', source_url: 'https://www.tripointehomes.com/promotion/nv/las-vegas/move-into-more-sales-event' },
  { builder: 'Tri Pointe Homes (incl. Pardee)', lender: 'Tri Pointe Connect', title: 'Lakeview Ridge: up to $50,000 closing credit', closing_credit: 'Up to $50,000 toward design options, a special low rate (buydown) and/or homesite premium',
    home_type: 'Select move-in ready homes', communities: 'Lakeview Ridge', conditions: 'List-price purchase, financed through Tri Pointe Connect; dates not stated.',
    source_url: 'https://www.tripointehomes.com/promotion/nv/las-vegas/las-vegas-move-into-more-sales-event-25flex' },
  { builder: 'Toll Brothers', lender: 'Toll Brothers Mortgage', title: 'Year-End Savings Event: 5.99% (6.28% APR) with no-cost extended rate lock', program: 'Conventional', term: '30-yr fixed', rate_type: 'Fixed', rate: 5.99, apr: 6.28,
    home_type: 'Select homes, including to-be-built (lock while it is built)', communities: 'e.g. Toll Brothers at Inspirada', conditions: 'Event 12/05/26–01/03/27; sign an Agreement of Sale on or after 12/04/26. Limited availability.',
    effective_date: '2026-12-05', end_date: '2027-01-03', source_url: 'https://www.tollbrothers.com/luxury-homes-for-sale/Nevada/Toll-Brothers-at-Inspirada' },
  { builder: 'Toll Brothers', lender: 'Toll Brothers Mortgage', title: 'Quick move-in: 5.49% (5.76% APR) 30-year fixed', program: 'Conventional', term: '30-yr fixed', rate_type: 'Fixed', rate: 5.49, apr: 5.76,
    home_type: 'Select Nevada quick move-in homes', conditions: 'Limited time only on select homes; no end date shown.', source_url: 'https://www.tollbrothers.com/new-quick-move-in-homes/Nevada' },
  { builder: 'Shea Homes', lender: 'Shea Mortgage', title: 'Trilogy Sunstone: 2.99% first-year payment rate (6.615% APR)', program: 'Conventional', rate_type: 'Buydown', year1_rate: 2.99, apr: 6.615,
    home_type: 'Quick move-in homes (55+)', communities: 'Trilogy Sunstone', conditions: 'Terms and conditions apply; some homes show 2.99% / 6.098% APR. Prices include up to $10,000 in total incentives.',
    source_url: 'https://www.sheahomes.com/new-homes/nevada/las-vegas-area/las-vegas/trilogy-sunstone/homesite-0006' },
  { builder: 'Shea Homes', lender: 'Shea Mortgage', title: '$10,000 closing cost credit with Shea Mortgage', closing_credit: '$10,000 closing cost credit', home_type: 'Select homes',
    conditions: 'Reported 10/17/26 with no end date; confirm it is still offered.', source_url: 'https://www.homestimulus.com/builders/shea-homes' },
  { builder: 'Century Communities', lender: 'Inspire Home Loans', title: 'Up to $30,000 in Flex Cash', closing_credit: 'Up to $30,000 Flex Cash toward closing costs, a rate buydown or upgrades',
    home_type: 'Select homes', communities: 'Skye Canyon (Skyeview) and southwest Las Vegas', conditions: 'Terms apply; using it for closing costs or a buydown requires Inspire Home Loans. Dates not shown.',
    source_url: 'https://www.centurycommunities.com/find-your-new-home/nevada/las-vegas-metro/las-vegas/' },
  { builder: 'Beazer Homes', lender: 'Beazer Mortgage Choice lenders', title: '1.99% first-year rate with Beazer’s buydown', program: 'Conventional', rate_type: 'Buydown', year1_rate: 1.99,
    closing_credit: 'Closing cost credit up to 4% of the purchase price', home_type: 'Select quick move-in homes', conditions: 'Seen on Beazer’s Las Vegas page; dates not shown. Verify (a later read of the page showed no offer).',
    source_url: 'https://www.beazer.com/new-las-vegas-homes-for-sale' },
  { builder: 'D.R. Horton / Express Homes', lender: 'Any lender', title: 'Heroes program: up to $1,500 toward closing costs and options', closing_credit: 'Up to $1,500 toward closing costs and options',
    home_type: 'Buyers in the military, veterans, law enforcement, firefighters, healthcare and education', conditions: 'Contracts through 12/31/26; usable with any lender.', end_date: '2026-12-31',
    source_url: 'https://www.nevadarealestategroup.com/builders/dr-horton/' }
].map(o => ({ ...o, found_by: R }));
/* Better pages to scan, found by the same research (replaced only where the first guess is still in place), and builders added. */
const SOURCE_FIXES = [
  ['Taylor Morrison', 'https://www.taylormorrison.com/nv/las-vegas', 'https://www.taylormorrison.com/make-moves/las-vegas'],
  ['Toll Brothers', 'https://www.tollbrothers.com/luxury-homes/Nevada/Las-Vegas', 'https://www.tollbrothers.com/new-quick-move-in-homes/Nevada'],
  ['Richmond American', 'https://www.richmondamerican.com/nevada/las-vegas-new-homes', 'https://www.richmondamerican.com/campaigns/1805/'],
  ['Woodside Homes', 'https://www.woodsidehomes.com/new-homes/nv/las-vegas', 'https://www.woodsidehomes.com/special-offers'],
  ['Shea Homes', 'https://www.sheahomes.com/new-homes/nevada/las-vegas-area/', 'https://www.sheahomes.com/new-homes/nevada/las-vegas-area/las-vegas/trilogy-sunstone/'],
  ['Pulte Homes', 'https://www.pulte.com/homes/nevada/las-vegas', 'https://www.pulte.com/homes/nevada/las-vegas/las-vegas/cordora-210920'],
  ['Tri Pointe Homes (incl. Pardee)', 'https://www.tripointehomes.com/promotion/nv/las-vegas/move-into-more-sales-event', 'https://www.tripointehomes.com/promotion/nv/las-vegas/las-vegas-move-into-more-sales-event-25flex']
];
const SOURCE_ADDS = [['Beazer Homes', 'Beazer Mortgage Choice lenders', 'https://www.beazer.com/new-las-vegas-homes-for-sale'], ['LGI Homes', 'LGI Homes in-house financing', 'https://www.lgihomes.com/'],
  ['Blue Heron', '', 'https://blueheron.com/'], ['Edwards Homes', '', 'https://www.edwardshomes.com/']];
const RESEARCH_ONCE = 'once_builder_rates_research_2026_12_17b';

const fingerprint = o => hash([t(o.builder).toLowerCase(), o.program || '', o.rate_type || '', o.rate ?? '', o.apr ?? '', o.year1_rate ?? '', o.end_date || '', o.close_by || '',
  o.rate == null && o.year1_rate == null ? t(o.closing_credit).toLowerCase().replace(/[^a-z0-9$]/g, '') : ''].join('|'));

export async function builderRatesSeed(env) {
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM builder_sources').first().catch(() => null);
  const now = new Date().toISOString();
  if (!n || !Number(n.n)) {
    const stmts = [];
    SOURCES.forEach(([builder, lender, url], i) => stmts.push(env.DB.prepare('INSERT OR IGNORE INTO builder_sources (id, builder, lender, url, active, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
      .bind('BS-' + String(i + 1).padStart(3, '0'), builder, lender, url, now, now)));
    await env.DB.batch(stmts);
  }
  // One time (Dec 17, 2026): the full research list, better pages and more builders. Research offers you have not
  // reviewed yet are replaced; ones you verified or rejected are kept as they are.
  const done = await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(RESEARCH_ONCE).first().catch(() => null);
  if (done) return;
  const stmts = [env.DB.prepare("DELETE FROM builder_offers WHERE status = 'New' AND found_by LIKE 'Research%'")];
  for (const [builder, oldUrl, url] of SOURCE_FIXES) stmts.push(env.DB.prepare('UPDATE builder_sources SET url = ?, updated_at = ? WHERE builder = ? AND url = ?').bind(url, now, builder, oldUrl));
  SOURCE_ADDS.forEach(([builder, lender, url], i) => stmts.push(env.DB.prepare('INSERT INTO builder_sources (id, builder, lender, url, active, created_at, updated_at) SELECT ?, ?, ?, ?, 1, ?, ? WHERE NOT EXISTS (SELECT 1 FROM builder_sources WHERE builder = ?)')
    .bind('BS-R' + String(i + 1).padStart(2, '0'), builder, lender, url, now, now, builder)));
  const kept = new Set(((await env.DB.prepare('SELECT fingerprint FROM builder_offers').all().catch(() => ({ results: [] }))).results || []).map(r => r.fingerprint));
  for (const o of RESEARCH) if (!kept.has(fingerprint(o))) stmts.push(insertOffer(env, o, now));
  stmts.push(env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING').bind(RESEARCH_ONCE, String(RESEARCH.length), 'One-time update: builder offer research', now));
  await env.DB.batch(stmts);
  await expireOld(env);
}

const COLS = ['builder', 'lender', 'title', 'program', 'term', 'rate_type', 'rate', 'apr', 'buydown', 'year1_rate', 'closing_credit', 'home_type', 'communities', 'conditions', 'effective_date', 'end_date', 'close_by', 'source_url', 'found_by'];
function insertOffer(env, o, now) {
  return env.DB.prepare(`INSERT INTO builder_offers (id, ${COLS.join(', ')}, status, fingerprint, first_seen, last_seen, created_at, updated_at)
    VALUES (?, ${COLS.map(() => '?').join(', ')}, 'New', ?, ?, ?, ?, ?)`).bind('BO-' + crypto.randomUUID(), ...COLS.map(c => o[c] ?? null), fingerprint(o), now, now, now, now);
}

/* Clean one offer (from the AI, a form or research). Returns null when it is not a usable rate offer. */
export function cleanOffer(raw, builder, url) {
  const o = raw || {};
  const out = {
    builder: t(o.builder || builder, 120), lender: t(o.lender, 120), title: t(o.title, 200), program: OFFER_PROGRAMS.find(p => p.toLowerCase() === t(o.program).toLowerCase()) || (/fha/i.test(o.program) ? 'FHA' : /va\b/i.test(o.program) ? 'VA' : /conv/i.test(o.program) ? 'Conventional' : ''),
    term: t(o.term, 40), rate_type: ['Fixed', 'ARM', 'Buydown'].find(x => x.toLowerCase() === t(o.rate_type).toLowerCase()) || '', rate: rateOk(o.rate), apr: rateOk(o.apr),
    buydown: t(o.buydown, 20).replace(/\s/g, ''), year1_rate: rateOk(o.year1_rate), closing_credit: t(o.closing_credit, 200), home_type: t(o.home_type, 120),
    communities: t(Array.isArray(o.communities) ? o.communities.join(', ') : o.communities, 400), conditions: t(o.conditions, 600),
    effective_date: dateOk(o.effective_date), end_date: dateOk(o.end_date), close_by: dateOk(o.close_by), source_url: t(o.source_url || url, 500), found_by: t(o.found_by, 60)
  };
  // A rate offer, or closing-cost help (flex cash, credits) without a rate.
  if (out.rate == null && out.year1_rate == null && !/\$\s?\d|\d\s?%|percent/i.test(out.closing_credit)) return null;
  if (out.rate == null && out.year1_rate == null) { if (!out.title) out.title = out.closing_credit; return out; }
  if (!out.rate_type) out.rate_type = out.year1_rate != null && out.year1_rate !== out.rate ? 'Buydown' : /arm/i.test(out.term) ? 'ARM' : 'Fixed';
  if (!out.title) out.title = `${out.year1_rate != null && out.year1_rate !== out.rate ? (+Number(out.year1_rate).toFixed(3)) + '% year 1, then ' : ''}${(+Number(out.rate ?? out.year1_rate).toFixed(3))}%${out.apr ? ` (${(+Number(out.apr).toFixed(3))}% APR)` : ''} ${[out.program, out.term].filter(Boolean).join(' ')}`.trim();
  return out;
}

/* ---------- Reading a page ---------- */
export function pageText(html) {
  return String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/&[a-z]+;/gi, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}
/* Promotion pages linked from a builder page (same site, words like promo, offer, special, rate, incentive). */
export function promoLinks(html, base) {
  const out = new Set();
  let host; try { host = new URL(base).hostname.replace(/^www\./, ''); } catch { return []; }
  for (const m of String(html || '').matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[1], base); } catch { continue; }
    if (u.hostname.replace(/^www\./, '') !== host || !/^https?:$/.test(u.protocol)) continue;
    const label = (u.pathname + ' ' + m[2].replace(/<[^>]+>/g, ' ')).toLowerCase();
    if (/promo|offer|special|incentive|rate|financ|savings|sales-event|buydown/.test(label) && !/privacy|terms|login|careers|investor/.test(label)) out.add(u.toString().split('#')[0]);
    if (out.size >= 6) break;
  }
  return [...out];
}
/* Only the part of the page that talks about rates, so the AI reads what matters. */
export function rateExcerpt(text, max = 9000) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean), keep = new Set();
  lines.forEach((l, i) => { if (/\d\.\d{1,3}\s?%|\bAPR\b|buy-?down|interest rate|closing cost|purchase agreement|close by|preferred lender|mortgage/i.test(l)) for (let j = Math.max(0, i - 2); j <= Math.min(lines.length - 1, i + 3); j++) keep.add(j); });
  const out = [...keep].sort((a, b) => a - b).map(i => lines[i]).join('\n');
  return out.slice(0, max);
}

const AI_SYSTEM = `You read a home builder's web page and list the MORTGAGE INTEREST RATE offers and the CLOSING COST incentives (closing cost credits, flex cash or seller contributions that can pay closing costs or buy down the rate) it advertises for the Las Vegas, Nevada area (Las Vegas, Henderson, North Las Vegas, Summerlin, Mesquite, Boulder City).
Return ONLY JSON: {"offers":[{"title":"","lender":"","program":"Conventional|FHA|VA|USDA|Jumbo|Any","term":"e.g. 30-yr fixed, 5/1 ARM","rate_type":"Fixed|ARM|Buydown","rate":number,"apr":number,"buydown":"e.g. 2-1, 1-0, or empty","year1_rate":number,"closing_credit":"","home_type":"e.g. move-in ready, to-be-built, select homes","communities":"","conditions":"short","effective_date":"YYYY-MM-DD","end_date":"YYYY-MM-DD","close_by":"YYYY-MM-DD"}]}
Rules: a closing cost incentive with no rate is its own offer: put the amount in closing_credit (e.g. "Up to $20,000 toward closing costs") and leave rate null. rate = the note rate for the life of the loan (after any temporary buydown); year1_rate = the first-year rate of a temporary buydown, else null. end_date = the last day to sign a purchase agreement or the offer end date; close_by = the date the loan must close by. Use null for anything the page does not state. Do not invent numbers. Ignore "market rate" comparison figures and rates for other states. Ignore design-studio-only credits and price cuts. If there is no rate or closing cost offer, return {"offers":[]}.`;

function parseOffers(s) {
  const txt = String(s || '');
  const m = txt.match(/\{[\s\S]*\}/);
  if (!m) return [];
  try { const j = JSON.parse(m[0]); return Array.isArray(j.offers) ? j.offers : []; } catch { return []; }
}

export async function aiOffers(env, model, builder, url, text, today) {
  if (!(env.AI && env.AI.run)) throw new Error('Workers AI is not available on this site.');
  const models = [String(model || '').trim(), ...DEFAULT_AI_MODELS].filter((v, i, a) => v && a.indexOf(v) === i);
  const user = `Builder: ${builder}\nPage: ${url || '(pasted text)'}\nToday: ${today}\n\nPAGE TEXT:\n${text}`;
  let last;
  for (const m of models) {
    try {
      const res = await env.AI.run(m, { messages: [{ role: 'system', content: AI_SYSTEM }, { role: 'user', content: user }], max_tokens: 1200, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
      return parseOffers(aiText(res));
    } catch (err) { last = err; }
  }
  throw new Error('AI could not read the page: ' + (last && last.message ? last.message : String(last)));
}

/* Save offers found for a builder: new ones arrive as New; ones already known get "last seen" updated. */
async function saveFound(env, offers, now) {
  let added = 0, seen = 0;
  for (const o of offers) {
    const fp = fingerprint(o);
    const cur = await env.DB.prepare('SELECT id FROM builder_offers WHERE fingerprint = ?').bind(fp).first();
    if (cur) { await env.DB.prepare('UPDATE builder_offers SET last_seen = ?, updated_at = ? WHERE id = ?').bind(now, now, cur.id).run(); seen++; }
    else { await insertOffer(env, o, now).run(); added++; }
  }
  return { added, seen };
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
async function getPage(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-US,en;q=0.9' }, redirect: 'follow', cf: { cacheTtl: 0 } });
  if (!res.ok) throw new Error(`The page answered ${res.status}${res.status === 403 ? ' (the site blocks automated visits: paste the page text instead)' : ''}.`);
  return (await res.text()).slice(0, 1500000);
}

/* Scan one source: its page plus up to 4 linked promotion pages. */
export async function scanSource(env, src, flags, today = vegasDay()) {
  const now = new Date().toISOString(), found = [];
  let error = '';
  try {
    const html = await getPage(src.url);
    const pages = [[src.url, html]];
    for (const link of promoLinks(html, src.url).filter(u => u !== src.url).slice(0, 4)) { try { pages.push([link, await getPage(link)]); } catch { /* skip a linked page that fails */ } }
    for (const [url, h] of pages) {
      const text = rateExcerpt(pageText(h));
      if (!/\d\.\d{1,3}\s?%|closing cost|flex cash/i.test(text)) continue;
      for (const raw of await aiOffers(env, flags.builder_rates_model, src.builder, url, text, today)) {
        const o = cleanOffer({ ...raw, lender: raw.lender || src.lender }, src.builder, url);
        if (o) found.push({ ...o, found_by: 'AI scan' });
      }
    }
  } catch (err) { error = String(err && err.message || err).slice(0, 400); }
  const res = error ? { added: 0, seen: 0 } : await saveFound(env, found, now);
  await env.DB.prepare('UPDATE builder_sources SET last_scan_at = ?, last_status = ?, last_error = ?, last_found = ?, updated_at = ? WHERE id = ?')
    .bind(now, error ? 'Error' : found.length ? 'Found offers' : 'No rate offers found', error, found.length, now, src.id).run();
  return { id: src.id, builder: src.builder, found: found.length, ...res, error };
}

/* Offers whose end date has passed become Expired (Rejected ones are left alone). */
async function expireOld(env, today = vegasDay()) {
  await env.DB.prepare("UPDATE builder_offers SET status = 'Expired', updated_at = ? WHERE status IN ('New', 'Verified') AND COALESCE(NULLIF(end_date, ''), NULLIF(close_by, '')) IS NOT NULL AND COALESCE(NULLIF(end_date, ''), NULLIF(close_by, '')) < ?")
    .bind(new Date().toISOString(), today).run();
}

export async function scanAll(env, who = 'Daily scan', onlyId = '') {
  const flags = await readFlags(env);
  const srcs = (await env.DB.prepare('SELECT * FROM builder_sources WHERE active = 1' + (onlyId ? ' AND id = ?' : '') + ' ORDER BY builder').bind(...(onlyId ? [onlyId] : [])).all()).results || [];
  const results = [];
  for (const s of srcs) if (s.url) results.push(await scanSource(env, s, flags));
  await expireOld(env);
  await audit(env, who, 'builder_rates.scan', onlyId || 'all', null, results.map(r => `${r.builder}: ${r.error ? 'error' : r.added + ' new, ' + r.seen + ' seen'}`).join('; ')).catch(() => {});
  return results;
}

/* Daily, with the morning cron, when Configurations → Builder Rate Offers → Scan daily is Yes. */
export async function runBuilderRates(env) {
  const flags = await readFlags(env);
  if (flags.builder_rates_daily !== 'Yes') return { skipped: true };
  return scanAll(env, 'Daily scan');
}

const offerOut = r => ({ id: r.id, builder: r.builder, lender: r.lender || '', title: r.title || '', program: r.program || '', term: r.term || '', rateType: r.rate_type || '',
  rate: r.rate != null ? Number(r.rate) : null, apr: r.apr != null ? Number(r.apr) : null, buydown: r.buydown || '', year1Rate: r.year1_rate != null ? Number(r.year1_rate) : null,
  closingCredit: r.closing_credit || '', homeType: r.home_type || '', communities: r.communities || '', conditions: r.conditions || '', effectiveDate: r.effective_date || '',
  endDate: r.end_date || '', closeBy: r.close_by || '', sourceUrl: r.source_url || '', foundBy: r.found_by || '', status: r.status, firstSeen: r.first_seen, lastSeen: r.last_seen,
  verifiedBy: r.verified_by || '', verifiedAt: r.verified_at || '', notes: r.notes || '', updatedAt: r.updated_at });
const sourceOut = r => ({ id: r.id, builder: r.builder, lender: r.lender || '', url: r.url || '', active: !!r.active, notes: r.notes || '', lastScanAt: r.last_scan_at || '',
  lastStatus: r.last_status || '', lastError: r.last_error || '', lastFound: r.last_found ?? null });

export async function builderRatesState(env, isAdmin) {
  if (!isAdmin) return null;
  await builderRatesSeed(env).catch(() => {});
  const [o, s] = await Promise.all([
    env.DB.prepare('SELECT * FROM builder_offers ORDER BY builder, rate').all().then(r => r.results || []).catch(() => []),
    env.DB.prepare('SELECT * FROM builder_sources ORDER BY builder').all().then(r => r.results || []).catch(() => [])
  ]);
  return { offers: o.map(offerOut), sources: s.map(sourceOut), aiAvailable: !!(env.AI && env.AI.run) };
}

/* builderrates.* actions (admins). Returns a Response, or null. */
export async function builderRatesAction(env, ctx, action, payload) {
  if (!/^builderrates\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const p = payload || {}, now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin', today = vegasDay();
  if (action === 'builderrates.scan') {
    const results = await scanAll(env, by, t(p.id, 40));
    return json({ ok: true, results });
  }
  if (action === 'builderrates.extract') {
    const text = String(p.text || '').slice(0, 60000), builder = t(p.builder, 120);
    if (!builder) return json({ ok: false, error: 'Choose the builder.' }, 400);
    if (text.length < 40) return json({ ok: false, error: 'Paste the text of the builder’s offer page (select all on the page, copy, paste here).' }, 400);
    const flags = await readFlags(env), src = await env.DB.prepare('SELECT lender FROM builder_sources WHERE builder = ?').bind(builder).first().catch(() => null);
    const raw = await aiOffers(env, flags.builder_rates_model, builder, t(p.url, 500), rateExcerpt(text, 12000) || text.slice(0, 12000), today);
    const found = raw.map(r => cleanOffer({ ...r, lender: r.lender || (src && src.lender) || '' }, builder, t(p.url, 500))).filter(Boolean).map(o => ({ ...o, found_by: 'Pasted text' }));
    const res = await saveFound(env, found, now);
    return json({ ok: true, found: found.length, ...res });
  }
  if (action === 'builderrates.offer.save') {
    const o = cleanOffer({ ...p, found_by: p.id ? undefined : 'Manual' }, p.builder, p.source_url);
    if (!o || !o.builder) return json({ ok: false, error: 'An offer needs a builder and a rate, a year-1 rate or a closing cost amount.' }, 400);
    if (p.id) {
      const sets = COLS.filter(c => c !== 'found_by');
      await env.DB.prepare(`UPDATE builder_offers SET ${sets.map(c => c + ' = ?').join(', ')}, fingerprint = ?, notes = ?, updated_at = ? WHERE id = ?`)
        .bind(...sets.map(c => o[c] ?? null), fingerprint(o), t(p.notes, 600), now, t(p.id, 60)).run();
    } else await insertOffer(env, { ...o, found_by: 'Manual' }, now).run();
    return json({ ok: true });
  }
  if (action === 'builderrates.offer.status') {
    const status = OFFER_STATUSES.includes(p.status) ? p.status : null;
    if (!status) return json({ ok: false, error: 'Unknown status.' }, 400);
    const ids = (Array.isArray(p.ids) ? p.ids : [p.id]).map(x => t(x, 60)).filter(Boolean).slice(0, 200);
    await env.DB.batch(ids.map(id => env.DB.prepare('UPDATE builder_offers SET status = ?, verified_by = ?, verified_at = ?, updated_at = ? WHERE id = ?')
      .bind(status, status === 'Verified' ? by : null, status === 'Verified' ? now : null, now, id)));
    return json({ ok: true });
  }
  if (action === 'builderrates.offer.delete') {
    await env.DB.prepare('DELETE FROM builder_offers WHERE id = ?').bind(t(p.id, 60)).run();
    return json({ ok: true });
  }
  if (action === 'builderrates.source.save') {
    const builder = t(p.builder, 120), url = t(p.url, 500);
    if (!builder) return json({ ok: false, error: 'Enter the builder’s name.' }, 400);
    if (url && !/^https:\/\/[^\s]+\.[^\s]+/i.test(url)) return json({ ok: false, error: 'The page must be a full web address starting with https://' }, 400);
    const id = t(p.id, 40) || 'BS-' + crypto.randomUUID().slice(0, 8);
    await env.DB.prepare(`INSERT INTO builder_sources (id, builder, lender, url, active, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET builder = excluded.builder, lender = excluded.lender, url = excluded.url, active = excluded.active, notes = excluded.notes, updated_at = excluded.updated_at`)
      .bind(id, builder, t(p.lender, 120), url, p.active === false || p.active === 'false' ? 0 : 1, t(p.notes, 500), now, now).run();
    return json({ ok: true, id });
  }
  if (action === 'builderrates.source.delete') {
    await env.DB.prepare('DELETE FROM builder_sources WHERE id = ?').bind(t(p.id, 40)).run();
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
