import { aiText, DEFAULT_AI_MODELS } from './rentals.js';
import { readFlags, audit, addressKey, newConstructionListings } from './assumable-automation.js';
import { pageText } from './builder-rates.js';
/**
 * Builder Quick Move-in Homes (Admin → Review → Builder Quick Move-in Homes). Admins only.
 *
 * One list of the new homes Las Vegas builders have built or are building now (quick move-in, move-in ready, spec homes):
 *  - MLS: new-construction homes for sale in the listing cache (NewConstructionYN, or condition New / Under Construction),
 *    with builder name and plan from the MLS. Nothing is stored; read fresh from the cache each time.
 *  - Builder websites: qmi_sources holds each builder's Las Vegas page. The scan reads it, follows up to 8 links to
 *    quick move-in / move-in ready / homesite pages on the same site, and asks Workers AI to list the homes.
 *    Homes go in qmi_homes; a home not seen in a builder's next good scan becomes Gone. Pages that block
 *    automated visits can be pasted instead.
 * A builder-site home at the same address as an MLS listing is shown once, with both links.
 */

export const QMI_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS qmi_sources (
    id TEXT PRIMARY KEY, builder TEXT NOT NULL, url TEXT, active INTEGER NOT NULL DEFAULT 1, notes TEXT,
    last_scan_at TEXT, last_status TEXT, last_error TEXT, last_found INTEGER, queued INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS qmi_homes (
    id TEXT PRIMARY KEY, source_id TEXT, builder TEXT NOT NULL, community TEXT, address TEXT, city TEXT, zip TEXT, homesite TEXT,
    plan TEXT, beds REAL, baths REAL, sqft INTEGER, stories INTEGER, garage INTEGER, price INTEGER, was_price INTEGER,
    ready TEXT, incentive TEXT, url TEXT, found_by TEXT, status TEXT NOT NULL DEFAULT 'Available', hidden INTEGER NOT NULL DEFAULT 0,
    fingerprint TEXT, first_seen TEXT, last_seen TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS qmi_homes_fp ON qmi_homes (fingerprint)'
];
export const QMI_RESET_TABLES = ['qmi_sources', 'qmi_homes'];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const t = (v, n = 300) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const num = v => { const s = String(v == null ? '' : v).replace(/[$,\s]/g, ''); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };
const CITY_OK = /las vegas|henderson|north las vegas|boulder city|summerlin|mesquite|pahrump/i;

/* Each builder's Las Vegas page (Dec 22, 2026). The scan follows quick move-in links from it; every row can be edited. */
const SOURCES = [
  ['Lennar', 'https://www.lennar.com/new-homes/nevada/las-vegas'],
  ['Pulte Homes', 'https://www.pulte.com/homes/nevada/las-vegas'],
  ['Del Webb', 'https://www.delwebb.com/homes/nevada/las-vegas'],
  ['Centex', 'https://www.centex.com/homes/nevada/las-vegas'],
  ['KB Home', 'https://www.kbhome.com/new-homes-nevada/las-vegas'],
  ['D.R. Horton / Express Homes', 'https://www.drhorton.com/nevada/las-vegas'],
  ['Tri Pointe Homes (incl. Pardee)', 'https://www.tripointehomes.com/nv/las-vegas/'],
  ['Toll Brothers', 'https://www.tollbrothers.com/new-quick-move-in-homes/Nevada'],
  ['Richmond American', 'https://www.richmondamerican.com/nevada/las-vegas-new-homes'],
  ['Taylor Morrison', 'https://www.taylormorrison.com/nv/las-vegas'],
  ['Woodside Homes', 'https://www.woodsidehomes.com/new-homes/nv/las-vegas'],
  ['Shea Homes', 'https://www.sheahomes.com/new-homes/nevada/las-vegas-area/'],
  ['Century Communities', 'https://www.centurycommunities.com/find-your-new-home/nevada/las-vegas-metro/'],
  ['Beazer Homes', 'https://www.beazer.com/new-las-vegas-homes-for-sale'],
  ['Toll / Christopher Homes', 'https://www.christopherhomes.com/'],
  ['Harmony Homes', 'https://www.harmonyhomeslv.com/'],
  ['StoryBook Homes', 'https://www.storybookhomes.com/']
];
/* Names to find the builder of an MLS listing that has no Builder Name (from its remarks). */
const BUILDER_WORDS = [['Lennar', /\blennar\b/i], ['Pulte Homes', /\bpulte\b/i], ['Del Webb', /\bdel webb\b/i], ['Centex', /\bcentex\b/i], ['KB Home', /\bkb home/i],
  ['D.R. Horton / Express Homes', /\bd\.?\s?r\.?\s?horton\b|\bexpress homes\b/i], ['Tri Pointe Homes (incl. Pardee)', /\btri ?pointe\b|\bpardee\b/i], ['Toll Brothers', /\btoll brothers\b/i],
  ['Richmond American', /\brichmond american\b/i], ['Taylor Morrison', /\btaylor morrison\b/i], ['Woodside Homes', /\bwoodside homes\b/i], ['Shea Homes', /\bshea homes\b|\btrilogy\b/i],
  ['Century Communities', /\bcentury communities\b/i], ['Beazer Homes', /\bbeazer\b/i], ['Toll / Christopher Homes', /\bchristopher homes\b/i], ['Harmony Homes', /\bharmony homes\b/i],
  ['StoryBook Homes', /\bstorybook homes\b/i], ['LGI Homes', /\blgi homes\b/i], ['Blue Heron', /\bblue heron\b/i], ['Edwards Homes', /\bedwards homes\b/i]];
const builderFrom = (name, remarks) => {
  const n = t(name, 120);
  if (n) { const hit = BUILDER_WORDS.find(([, re]) => re.test(n)); return hit ? hit[0] : n; }
  const hit = BUILDER_WORDS.find(([, re]) => re.test(remarks || ''));
  return hit ? hit[0] : '';
};

export async function qmiSeed(env) {
  await env.DB.prepare('ALTER TABLE qmi_sources ADD COLUMN queued INTEGER NOT NULL DEFAULT 0').run().catch(() => {});   // tables made before Dec 23, 2026
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM qmi_sources').first().catch(() => null);
  if (n && Number(n.n)) return;
  const now = new Date().toISOString();
  await env.DB.batch(SOURCES.map(([builder, url], i) => env.DB.prepare('INSERT OR IGNORE INTO qmi_sources (id, builder, url, active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)')
    .bind('QS-' + String(i + 1).padStart(3, '0'), builder, url, now, now)));
}

/* ---------- One home: clean it ---------- */
export function cleanHome(raw, builder, url) {
  const o = raw || {};
  const out = {
    builder: t(o.builder || builder, 120), community: t(o.community, 160), address: t(o.address, 160).replace(/,\s*(las vegas|henderson|north las vegas)\b.*$/i, ''),
    city: t(o.city, 60), zip: (String(o.zip || '').match(/\b\d{5}\b/) || [''])[0], homesite: t(o.homesite, 30), plan: t(o.plan, 120),
    beds: num(o.beds), baths: num(o.baths), sqft: Math.round(num(o.sqft) || 0) || null, stories: Math.round(num(o.stories) || 0) || null, garage: Math.round(num(o.garage) || 0) || null,
    price: Math.round(num(o.price) || 0) || null, was_price: Math.round(num(o.was_price) || 0) || null, ready: t(o.ready, 60), incentive: t(o.incentive, 300),
    url: /^https?:\/\//i.test(String(o.url || '')) ? t(o.url, 500) : t(url, 500), found_by: t(o.found_by, 40)
  };
  if (out.price != null && (out.price < 50000 || out.price > 20000000)) out.price = null;
  if (out.was_price != null && (!out.price || out.was_price <= out.price || out.was_price > out.price * 2)) out.was_price = null;
  if (out.beds != null && (out.beds < 0 || out.beds > 12)) out.beds = null;
  if (out.baths != null && (out.baths < 0 || out.baths > 12)) out.baths = null;
  if (out.sqft != null && (out.sqft < 300 || out.sqft > 20000)) out.sqft = null;
  if (out.city && !CITY_OK.test(out.city)) return null;   // other states and cities
  // A home needs an address or a homesite, and a price or a size; otherwise it is a floor plan, not a home.
  if (!out.address && !out.homesite) return null;
  if (out.price == null && out.sqft == null) return null;
  return out;
}
const fingerprint = h => h.address ? 'a:' + hash(addressKey(h.address, h.city || '') || h.address.toLowerCase())
  : 'h:' + hash([t(h.builder).toLowerCase(), t(h.community).toLowerCase(), t(h.homesite).toLowerCase(), t(h.plan).toLowerCase()].join('|'));

/* ---------- Reading a builder page ---------- */
/* Links on a builder page to quick move-in / move-in ready / homesite pages on the same site. */
export function qmiLinks(html, base, max = 8) {
  const out = new Set();
  let host; try { host = new URL(base).hostname.replace(/^www\./, ''); } catch { return []; }
  for (const m of String(html || '').matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(m[1].replace(/&amp;/g, '&'), base); } catch { continue; }
    if (u.hostname.replace(/^www\./, '') !== host || !/^https?:$/.test(u.protocol)) continue;
    const label = (u.pathname + ' ' + m[2].replace(/<[^>]+>/g, ' ')).toLowerCase();
    if (/quick[- ]?move|move[- ]?in|\/qmis?\b|\/mir\b|inventory|available[- ]homes|spec[- ]homes|ready[- ]now|homesite/.test(label)
      && !/privacy|terms|login|careers|investor|blog|article|faq/.test(label)) out.add(u.toString().split('#')[0]);
    if (out.size >= max) break;
  }
  return [...out];
}
/* Only the lines near prices, sizes and move-in words, so the AI reads the homes and not the menus. */
export function qmiExcerpt(text, max = 12000) {
  const lines = String(text || '').split('\n').map(l => l.trim()).filter(Boolean), keep = new Set();
  lines.forEach((l, i) => { if (/\$\s?\d{3},\d{3}|\b\d{1,2}\s*(bd|beds?|bedrooms?)\b|\b\d,?\d{3}\s*(sq\.?\s?ft|ft²|sqft)|move[- ]in|quick move|homesite|under construction|ready (now|in)/i.test(l)) for (let j = Math.max(0, i - 3); j <= Math.min(lines.length - 1, i + 3); j++) keep.add(j); });
  return [...keep].sort((a, b) => a - b).map(i => lines[i]).join('\n').slice(0, max);
}

const AI_SYSTEM = `You read a home builder's web page and list every QUICK MOVE-IN home on it: a specific new home that is built, under construction or move-in ready and for sale now, in the Las Vegas, Nevada area (Las Vegas, Henderson, North Las Vegas, Summerlin, Boulder City, Mesquite, Pahrump).
Return ONLY JSON: {"homes":[{"community":"","address":"street address only","city":"","zip":"","homesite":"","plan":"","beds":number,"baths":number,"sqft":number,"stories":number,"garage":number,"price":number,"was_price":number,"ready":"e.g. Move-in ready, Ready Feb 2027, Under construction","incentive":"short"}]}
Rules: one entry per specific home (it has an address or a homesite number). Do NOT list floor plans, "from $" community prices or to-be-built plans. price = the current price of that home in dollars; was_price = a crossed-out earlier price, else null. baths: 2.5 for two and a half. Use null for anything the page does not state. Do not invent anything. Skip sold homes and homes outside Nevada. If there are none, return {"homes":[]}.`;

function parseHomes(s) {
  const m = String(s || '').match(/\{[\s\S]*\}/);
  if (!m) return [];
  try { const j = JSON.parse(m[0]); return Array.isArray(j.homes) ? j.homes : []; } catch { return []; }
}
export async function aiHomes(env, model, builder, url, text) {
  if (!(env.AI && env.AI.run)) throw new Error('Workers AI is not available on this site.');
  const models = [String(model || '').trim(), ...DEFAULT_AI_MODELS].filter((v, i, a) => v && a.indexOf(v) === i);
  const user = `Builder: ${builder}\nPage: ${url || '(pasted text)'}\n\nPAGE TEXT:\n${text}`;
  let last;
  for (const m of models) {
    try {
      const res = await env.AI.run(m, { messages: [{ role: 'system', content: AI_SYSTEM }, { role: 'user', content: user }], max_tokens: 3500, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
      return parseHomes(aiText(res));
    } catch (err) { last = err; }
  }
  throw new Error('AI could not read the page: ' + (last && last.message ? last.message : String(last)));
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
async function getPage(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'en-US,en;q=0.9' }, redirect: 'follow', cf: { cacheTtl: 0 } });
  if (!res.ok) throw new Error(`The page answered ${res.status}${res.status === 403 ? ' (the site blocks automated visits: paste the page text instead)' : ''}.`);
  return (await res.text()).slice(0, 2000000);
}
/* Cloudflare Browser Run (the BROWSER binding): opens the page in a real browser, lets its JavaScript load the homes,
   and returns the finished HTML. Used only for pages whose plain HTML shows no prices. */
export const browserAvailable = env => !!(env.BROWSER && typeof env.BROWSER.quickAction === 'function');
export async function renderPage(env, url) {
  if (!browserAvailable(env)) throw new Error('The browser is not set up on this site.');
  let out = await env.BROWSER.quickAction('content', { url, userAgent: UA, gotoOptions: { waitUntil: 'networkidle2', timeout: 45000 }, rejectResourceTypes: ['image', 'media', 'font'] });
  if (out && typeof out.text === 'function') {
    if (out.ok === false) throw new Error(`The browser could not open the page (${out.status}).`);
    out = await out.text();
  }
  if (out && typeof out === 'object') out = out.result != null ? out.result : JSON.stringify(out);
  let html = String(out || '');
  if (/^\s*\{/.test(html)) { try { const j = JSON.parse(html); if (j.success === false) throw new Error((j.errors && j.errors[0] && j.errors[0].message) || 'The browser could not open the page.'); if (typeof j.result === 'string') html = j.result; } catch (err) { if (!(err instanceof SyntaxError)) throw err; } }
  return html.slice(0, 3000000);
}
const hasPrices = html => /\$\s?\d{3},\d{3}/.test(pageText(html));
/* A long page is read in parts so no homes are cut off. */
export function chunks(text, size = 12000, max = 4) {
  const lines = String(text || '').split('\n'), out = [];
  let cur = '';
  for (const l of lines) { if (cur.length + l.length + 1 > size && cur) { out.push(cur); cur = ''; if (out.length >= max) break; } cur += l + '\n'; }
  if (cur && out.length < max) out.push(cur);
  return out;
}

/* Save homes found for one source. New homes are added; known ones get last_seen and the new price; homes from this
   source not seen in this scan become Gone (only when the scan found homes, so a broken page never empties the list). */
async function saveHomes(env, src, homes, now, markGone) {
  let added = 0, seen = 0, gone = 0;
  const fps = new Set();
  for (const h of homes) {
    const fp = fingerprint(h);
    if (fps.has(fp)) continue;
    fps.add(fp);
    const cur = await env.DB.prepare('SELECT id, price FROM qmi_homes WHERE fingerprint = ?').bind(fp).first();
    if (cur) {
      await env.DB.prepare(`UPDATE qmi_homes SET last_seen = ?, status = 'Available', price = COALESCE(?, price), was_price = CASE WHEN ? IS NOT NULL AND price IS NOT NULL AND ? < price THEN price ELSE COALESCE(?, was_price) END,
        ready = COALESCE(NULLIF(?, ''), ready), incentive = COALESCE(NULLIF(?, ''), incentive), community = COALESCE(NULLIF(community, ''), ?), plan = COALESCE(NULLIF(plan, ''), ?), url = COALESCE(NULLIF(?, ''), url), updated_at = ? WHERE id = ?`)
        .bind(now, h.price, h.price, h.price, h.was_price, h.ready, h.incentive, h.community, h.plan, h.url, now, cur.id).run();
      seen++;
    } else {
      await env.DB.prepare(`INSERT INTO qmi_homes (id, source_id, builder, community, address, city, zip, homesite, plan, beds, baths, sqft, stories, garage, price, was_price, ready, incentive, url, found_by,
        status, fingerprint, first_seen, last_seen, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available', ?, ?, ?, ?, ?)`)
        .bind('QM-' + crypto.randomUUID().slice(0, 8), src ? src.id : null, h.builder, h.community, h.address, h.city, h.zip, h.homesite, h.plan, h.beds, h.baths, h.sqft, h.stories, h.garage,
          h.price, h.was_price, h.ready, h.incentive, h.url, h.found_by, fp, now, now, now, now).run();
      added++;
    }
  }
  if (markGone && src && fps.size) {
    const r = await env.DB.prepare(`UPDATE qmi_homes SET status = 'Gone', updated_at = ? WHERE source_id = ? AND status = 'Available' AND found_by = 'AI scan' AND last_seen < ?`).bind(now, src.id, now).run();
    gone = (r && r.meta && r.meta.changes) || 0;
  }
  return { added, seen, gone };
}

/* Scan one builder: its page plus up to 8 quick move-in pages it links to. Each page is read the quick way first;
   if that finds no homes, it is opened in Cloudflare's browser (at most 5 pages per builder) and read again. */
export async function scanQmiSource(env, src, flags) {
  const now = new Date().toISOString(), found = [], budget = { renders: 5, used: 0, errors: [] };
  let error = '', pagesRead = 0;
  const homesIn = async (url, html) => {
    const text = qmiExcerpt(pageText(html), 48000), out = [];
    if (!/\$\s?\d{3},\d{3}/.test(text)) return out;
    pagesRead++;
    for (const part of chunks(text)) for (const raw of await aiHomes(env, flags.builder_rates_model, src.builder, url, part)) {
      const o = cleanHome({ ...raw, found_by: 'AI scan' }, src.builder, url);
      if (o) out.push(o);
    }
    return out;
  };
  /* One page: returns its homes and every HTML seen (for links). */
  const readPage = async url => {
    let plain = '', err = null, homes = [];
    try { plain = await getPage(url); homes = await homesIn(url, plain); } catch (e) { err = e; }
    if (homes.length || budget.renders <= 0 || !browserAvailable(env)) { if (err && !plain) throw err; return { homes, htmls: [plain] }; }
    budget.renders--;
    try { const r = await renderPage(env, url); budget.used++; return { homes: await homesIn(url, r), htmls: [plain, r] }; }
    catch (e) { budget.errors.push(String(e && e.message || e)); if (err && !plain) throw err; return { homes, htmls: [plain] }; }
  };
  try {
    const first = await readPage(src.url);
    found.push(...first.homes);
    const links = [...new Set(first.htmls.flatMap(h => qmiLinks(h, src.url)))].filter(u => u !== src.url).slice(0, 8);
    for (const link of links) { try { found.push(...(await readPage(link)).homes); } catch { /* skip a linked page that fails */ } }
  } catch (err) { error = String(err && err.message || err).slice(0, 400); }
  const res = error ? { added: 0, seen: 0, gone: 0 } : await saveHomes(env, src, found, now, true);
  const how = budget.used ? ` (opened ${budget.used} page${budget.used === 1 ? '' : 's'} in the browser)` : '';
  const status = error ? 'Error' : found.length ? 'Found homes' + how
    : budget.errors.length ? 'No homes found; the browser said: ' + budget.errors[0].slice(0, 160) + ' (use Paste text)'
    : pagesRead ? 'No homes found' + how + ' (use Paste text)' : 'No prices on the page' + how + ' (use Paste text)';
  await env.DB.prepare('UPDATE qmi_sources SET last_scan_at = ?, last_status = ?, last_error = ?, last_found = ?, queued = 0, updated_at = ? WHERE id = ?')
    .bind(now, status, error, found.length, now, src.id).run();
  return { id: src.id, builder: src.builder, found: found.length, rendered: budget.used, pages: pagesRead, browserErrors: budget.errors.slice(0, 3), ...res, error };
}

export async function scanAllQmi(env, who = 'Daily scan', onlyId = '') {
  const flags = await readFlags(env);
  const srcs = (await env.DB.prepare('SELECT * FROM qmi_sources WHERE active = 1' + (onlyId ? ' AND id = ?' : '') + ' ORDER BY builder').bind(...(onlyId ? [onlyId] : [])).all()).results || [];
  const results = [];
  for (const s of srcs) if (s.url) results.push(await scanQmiSource(env, s, flags));
  await audit(env, who, 'qmi.scan', onlyId || 'all', null, results.map(r => `${r.builder}: ${r.error ? 'error' : r.added + ' new, ' + r.seen + ' seen, ' + r.gone + ' gone'}`).join('; ')).catch(() => {});
  return results;
}

/* Every 15 minutes: scan up to 3 builders that were queued (Scan builder websites) or, when Scan daily is Yes,
   not scanned in the last 20 hours. So the whole list is read about once a day, a few builders at a time. */
export async function runQmiTick(env, per = 3) {
  await qmiSeed(env).catch(() => {});
  const flags = await readFlags(env), daily = flags.qmi_daily === 'Yes', since = new Date(Date.now() - 20 * 3600e3).toISOString();
  const due = (await env.DB.prepare(`SELECT * FROM qmi_sources WHERE active = 1 AND COALESCE(url, '') <> '' AND (queued = 1 OR (? = 1 AND (last_scan_at IS NULL OR last_scan_at < ?)))
    ORDER BY queued DESC, COALESCE(last_scan_at, '') LIMIT ?`).bind(daily ? 1 : 0, since, per).all().catch(() => ({ results: [] }))).results || [];
  const results = [];
  for (const s of due) results.push(await scanQmiSource(env, s, flags));
  if (results.length) await audit(env, 'Scheduled scan', 'qmi.scan', results.map(r => r.id).join(','), null, results.map(r => `${r.builder}: ${r.error ? 'error' : r.added + ' new, ' + r.seen + ' seen, ' + r.gone + ' gone'}`).join('; ')).catch(() => {});
  return results;
}

const homeOut = r => ({ id: r.id, sourceId: r.source_id || '', builder: r.builder, community: r.community || '', address: r.address || '', city: r.city || '', zip: r.zip || '',
  homesite: r.homesite || '', plan: r.plan || '', beds: r.beds, baths: r.baths, sqft: r.sqft, stories: r.stories, garage: r.garage, price: r.price, wasPrice: r.was_price,
  ready: r.ready || '', incentive: r.incentive || '', url: r.url || '', foundBy: r.found_by || '', status: r.status, hidden: !!r.hidden, firstSeen: r.first_seen, lastSeen: r.last_seen, notes: r.notes || '' });
const sourceOut = r => ({ id: r.id, builder: r.builder, url: r.url || '', active: !!r.active, notes: r.notes || '', lastScanAt: r.last_scan_at || '', lastStatus: r.last_status || '',
  lastError: r.last_error || '', lastFound: r.last_found ?? null, queued: !!r.queued });

/* Everything the page needs, read when the admin opens it (not part of every page load). */
export async function qmiList(env) {
  await qmiSeed(env).catch(() => {});
  const [homes, sources, cache] = await Promise.all([
    env.DB.prepare('SELECT * FROM qmi_homes ORDER BY builder, price').all().then(r => r.results || []).catch(() => []),
    env.DB.prepare('SELECT * FROM qmi_sources ORDER BY builder').all().then(r => r.results || []).catch(() => []),
    newConstructionListings(env).catch(() => null)
  ]);
  const mls = ((cache && cache.properties) || []).map(p => ({
    key: p.ListingKey, mls: p.ListingId || '', status: p.StandardStatus || '', builder: builderFrom(p.BuilderName, p.PublicRemarks), builderName: p.BuilderName || '', plan: p.BuilderModel || '',
    community: p.SubdivisionName || '', address: p.UnparsedAddress || '', city: p.City || '', price: p.ListPrice || null, beds: p.BedroomsTotal ?? null, baths: p.BathroomsTotalInteger ?? null,
    sqft: p.LivingArea || null, stories: p.Stories || null, garage: p.GarageSpaces || null, condition: p.PropertyCondition || '', yearBuilt: p.YearBuilt || null, dom: p.DaysOnMarket ?? null,
    photo: p.photo || '', addrKey: addressKey(p.UnparsedAddress, p.City)
  }));
  const byAddr = new Map(mls.filter(m => m.addrKey).map(m => [m.addrKey, m]));
  const out = homes.map(r => { const h = homeOut(r), m = h.address ? byAddr.get(addressKey(h.address, h.city)) : null; return m ? { ...h, mlsKey: m.key, mlsNumber: m.mls } : h; });
  return { ok: true, homes: out, mls: mls.map(({ addrKey, ...m }) => m), sources: sources.map(sourceOut), mlsPulledAt: cache ? cache.pulledAt || '' : '', aiAvailable: !!(env.AI && env.AI.run), browser: browserAvailable(env) };
}

/* qmi.* actions (admins). Returns a Response, or null. */
export async function qmiAction(env, ctx, action, payload) {
  if (!/^qmi\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const p = payload || {}, now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  if (action === 'qmi.list') return json(await qmiList(env));
  if (action === 'qmi.scan') {
    if (p.id) return json({ ok: true, results: await scanAllQmi(env, by, t(p.id, 40)) });
    await qmiSeed(env).catch(() => {});
    const r = await env.DB.prepare("UPDATE qmi_sources SET queued = 1, updated_at = ? WHERE active = 1 AND COALESCE(url, '') <> ''").bind(now).run();
    const n = (r && r.meta && r.meta.changes) || 0;
    await audit(env, by, 'qmi.queue', 'all', null, n + ' builders queued').catch(() => {});
    return json({ ok: true, queued: n });
  }
  if (action === 'qmi.extract') {
    const text = String(p.text || '').slice(0, 80000), builder = t(p.builder, 120);
    if (!builder) return json({ ok: false, error: 'Choose the builder.' }, 400);
    if (text.length < 40) return json({ ok: false, error: 'Paste the text of the builder’s quick move-in page (select all on the page, copy, paste here).' }, 400);
    const flags = await readFlags(env), src = await env.DB.prepare('SELECT * FROM qmi_sources WHERE builder = ?').bind(builder).first().catch(() => null);
    let raw;
    try { raw = await aiHomes(env, flags.builder_rates_model, builder, t(p.url, 500), qmiExcerpt(text, 14000) || text.slice(0, 14000)); }
    catch (err) { return json({ ok: false, error: String(err && err.message || err) }, 502); }
    const found = raw.map(r => cleanHome({ ...r, found_by: 'Pasted text' }, builder, t(p.url, 500))).filter(Boolean);
    const res = await saveHomes(env, src, found, now, false);
    await audit(env, by, 'qmi.extract', builder, null, `${found.length} found: ${res.added} new`).catch(() => {});
    return json({ ok: true, found: found.length, ...res });
  }
  if (action === 'qmi.home.save') {
    const h = cleanHome({ ...p, found_by: 'Manual' }, p.builder, p.url);
    if (!h || !h.builder) return json({ ok: false, error: 'A home needs a builder, an address or homesite, and a price or size.' }, 400);
    if (p.id) {
      await env.DB.prepare(`UPDATE qmi_homes SET builder = ?, community = ?, address = ?, city = ?, zip = ?, homesite = ?, plan = ?, beds = ?, baths = ?, sqft = ?, stories = ?, garage = ?, price = ?, was_price = ?,
        ready = ?, incentive = ?, url = ?, notes = ?, fingerprint = ?, updated_at = ? WHERE id = ?`)
        .bind(h.builder, h.community, h.address, h.city, h.zip, h.homesite, h.plan, h.beds, h.baths, h.sqft, h.stories, h.garage, h.price, h.was_price, h.ready, h.incentive, h.url, t(p.notes, 600), fingerprint(h), now, t(p.id, 40)).run();
      return json({ ok: true });
    }
    const res = await saveHomes(env, null, [h], now, false);
    return json({ ok: true, ...res });
  }
  if (action === 'qmi.home.hide') {
    await env.DB.prepare('UPDATE qmi_homes SET hidden = ?, updated_at = ? WHERE id = ?').bind(p.hidden === false ? 0 : 1, now, t(p.id, 40)).run();
    return json({ ok: true });
  }
  if (action === 'qmi.home.status') {
    const st = ['Available', 'Gone'].includes(p.status) ? p.status : null;
    if (!st) return json({ ok: false, error: 'Unknown status.' }, 400);
    await env.DB.prepare('UPDATE qmi_homes SET status = ?, updated_at = ? WHERE id = ?').bind(st, now, t(p.id, 40)).run();
    return json({ ok: true });
  }
  if (action === 'qmi.home.delete') {
    await env.DB.prepare('DELETE FROM qmi_homes WHERE id = ?').bind(t(p.id, 40)).run();
    return json({ ok: true });
  }
  if (action === 'qmi.source.save') {
    const builder = t(p.builder, 120), url = t(p.url, 500);
    if (!builder) return json({ ok: false, error: 'Enter the builder’s name.' }, 400);
    if (url && !/^https:\/\/[^\s]+\.[^\s]+/i.test(url)) return json({ ok: false, error: 'The page must be a full web address starting with https://' }, 400);
    const id = t(p.id, 40) || 'QS-' + crypto.randomUUID().slice(0, 8);
    await env.DB.prepare(`INSERT INTO qmi_sources (id, builder, url, active, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET builder = excluded.builder, url = excluded.url, active = excluded.active, notes = excluded.notes, updated_at = excluded.updated_at`)
      .bind(id, builder, url, p.active === false || p.active === 'false' ? 0 : 1, t(p.notes, 500), now, now).run();
    return json({ ok: true, id });
  }
  if (action === 'qmi.source.delete') {
    await env.DB.prepare('DELETE FROM qmi_sources WHERE id = ?').bind(t(p.id, 40)).run();
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
