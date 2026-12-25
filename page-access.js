/**
 * Page access for buyers (Admin → Users → Pages).
 *
 * An admin can turn on, for one signed-in buyer at a time, some of the admin Review pages. The buyer then
 * sees those pages under "My pages" in their account, view only.
 *
 * The buyer never gets the admin data. For each page the server builds its own view-only table here, with
 * only the columns listed below: no notes, reject reasons, agent remarks, agent names or emails, review
 * history, or anything else only admins see. A page that is not turned on for that buyer returns nothing.
 * Pages with assumable-loan or rental details also need the Investor Access Agreement (same rule as the
 * public Assumable and Rentals pages).
 */
import { audit } from './assumable-automation.js';
import { investorAccess, newsletterDeals, piPayment } from './investor.js';
import { dealsState } from './deals.js';
import { pricesAction } from './price-checks.js';
import { qmiList } from './quick-moveins.js';

export const PAGE_ACCESS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS user_pages (user_id INTEGER NOT NULL, page TEXT NOT NULL, granted_by TEXT, granted_at TEXT NOT NULL,
    PRIMARY KEY (user_id, page))`
];
export const PAGE_ACCESS_RESET_TABLES = ['user_pages'];

/* The pages an admin can turn on. needsAgreement: shows assumable-loan or rental details. */
export const SHAREABLE_PAGES = [
  { key: 'listings', label: 'Listings and Loans', needsAgreement: true, about: 'Assumable homes for sale with their loan details' },
  { key: 'review', label: 'Assumable for Review', needsAgreement: true, about: 'Homes found in the MLS that may have an assumable loan, still being checked' },
  { key: 'prices', label: 'Price Changes', about: 'Recent price drops and increases' },
  { key: 'deals', label: 'Builder Deals', about: 'Current builder incentives' },
  { key: 'buildrates', label: 'Builder Rate Offers', about: 'Builder lender rate offers' },
  { key: 'qmi', label: 'Builder Quick Move-in Homes', about: 'New homes ready soon, from builder websites and the MLS' },
  { key: 'rentals', label: 'TurnKey Rentals', needsAgreement: true, about: 'Homes for sale with a tenant in place' }
];
const PAGE = new Map(SHAREABLE_PAGES.map(p => [p.key, p]));

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const num = v => v == null || v === '' ? null : Number(v);

export async function pagesFor(env, userId) {
  const r = await env.DB.prepare('SELECT page FROM user_pages WHERE user_id = ?').bind(userId).all().catch(() => ({ results: [] }));
  return r.results.map(x => x.page).filter(k => PAGE.has(k));
}
/* State: a buyer gets the list of their pages; an admin gets every buyer's pages. */
export async function pageAccessState(env, user, isAdmin) {
  if (!user) return { myPages: [], userPages: null, shareablePages: null };
  if (isAdmin) {
    const r = await env.DB.prepare('SELECT user_id, page FROM user_pages').all().catch(() => ({ results: [] }));
    const map = {};
    for (const x of r.results) if (PAGE.has(x.page)) (map[x.user_id] = map[x.user_id] || []).push(x.page);
    return { myPages: [], userPages: map, shareablePages: SHAREABLE_PAGES };
  }
  const mine = await pagesFor(env, user.id);
  return { myPages: SHAREABLE_PAGES.filter(p => mine.includes(p.key)).map(({ key, label, about, needsAgreement }) => ({ key, label, about, needsAgreement: !!needsAgreement })), userPages: null, shareablePages: null };
}

/* ---------- The view-only tables ---------- */
const C = (key, label, type = 'text') => ({ key, label, type });

async function assumableTable(env) {
  const { assumable } = await newsletterDeals(env);
  return {
    columns: [C('address', 'Address'), C('city', 'City'), C('mls', 'MLS #'), C('price', 'Price', 'usd'), C('program', 'Loan'), C('rate', 'Rate', 'rate'), C('balance', 'Balance', 'usd'),
      C('payment', 'Principal & interest', 'usd'), C('downPayment', 'Down payment', 'usd'), C('months', 'Months left', 'num'), C('rentalRestrictions', 'Rental restrictions'), C('nonVaBuyers', 'Non-VA buyers'), C('verified', 'Loan verified', 'yes')],
    rows: assumable.map(a => ({ ...a.full, payment: a.full.payment != null ? Math.round(a.full.payment) : null })).sort((a, b) => (a.rate ?? 99) - (b.rate ?? 99))
  };
}
async function reviewTable(env) {
  const rows = (await env.DB.prepare("SELECT listing_key, mls_number, address, city, list_price, mls_status, review_status, verified, first_detected_at FROM assumable_review WHERE review_status NOT IN ('Rejected', 'Off market') ORDER BY first_detected_at DESC").all().catch(() => ({ results: [] }))).results;
  const loans = new Map((await env.DB.prepare('SELECT listing_key, interest_rate, remaining_balance, balance_loan_term FROM assumable_data').all().catch(() => ({ results: [] }))).results.map(r => [r.listing_key, r]));
  return {
    columns: [C('address', 'Address'), C('city', 'City'), C('mls', 'MLS #'), C('price', 'Price', 'usd'), C('mlsStatus', 'MLS status'), C('status', 'Review status'), C('rate', 'Rate', 'rate'), C('balance', 'Balance', 'usd'), C('payment', 'Principal & interest', 'usd'), C('found', 'Found', 'date')],
    rows: rows.map(r => { const l = loans.get(r.listing_key) || {}, rate = num(l.interest_rate), bal = num(l.remaining_balance), m = num(l.balance_loan_term), p = piPayment(bal, rate, m);
      return { address: r.address || '', city: r.city || '', mls: r.mls_number || '', price: num(r.list_price), mlsStatus: r.mls_status || '', status: /^Posted/.test(r.review_status) ? 'Posted' : r.review_status === 'New' ? 'Being checked' : r.review_status,
        rate, balance: bal, payment: p != null ? Math.round(p) : null, found: String(r.first_detected_at || '').slice(0, 10) }; })
  };
}
async function pricesTable(env, ctx) {
  const res = await pricesAction(env, ctx, 'prices.public', {});
  const d = res ? await res.json().catch(() => null) : null;
  if (!d || !d.ok) return { columns: [], rows: [], note: 'Price changes are not available right now.' };
  if (!d.live) return { columns: [], rows: [], note: 'Price changes come from the MLS feed, which this site does not have.' };
  return {
    columns: [C('address', 'Address'), C('city', 'City'), C('mls', 'MLS #'), C('status', 'Status'), C('orig', 'Original price', 'usd'), C('prev', 'Previous price', 'usd'), C('cur', 'Current price', 'usd'), C('change', 'Change', 'pct'), C('changedAt', 'Changed', 'date'), C('dom', 'Days on market', 'num')],
    rows: (d.rows || []).map(r => ({ address: r.address, city: r.city, mls: r.mls, status: r.status, orig: r.orig, prev: r.prev, cur: r.cur, change: r.prev ? Math.round((r.cur - r.prev) / r.prev * 1000) / 10 : null, changedAt: r.changedAt, dom: r.dom }))
  };
}
async function dealsTable(env) {
  const { deals } = await dealsState(env, false);
  return {
    columns: [C('builder', 'Builder'), C('community', 'Community'), C('city', 'City'), C('title', 'Deal'), C('type', 'Type'), C('amount', 'Amount'), C('details', 'Details'), C('endsOn', 'Ends', 'date'), C('link', 'Link', 'link')],
    rows: deals.map(d => ({ builder: d.builder, community: d.community, city: d.city, title: d.title, type: d.type, amount: d.amount, details: d.details, endsOn: d.endsOn, link: d.link }))
  };
}
async function rateOffersTable(env) {
  const rows = (await env.DB.prepare("SELECT * FROM builder_offers WHERE status IN ('New', 'Verified') ORDER BY builder, rate").all().catch(() => ({ results: [] }))).results;
  return {
    columns: [C('builder', 'Builder'), C('lender', 'Lender'), C('title', 'Offer'), C('program', 'Loan'), C('term', 'Term'), C('rate', 'Rate', 'rate'), C('apr', 'APR', 'rate'), C('buydown', 'Buydown'), C('closingCredit', 'Closing credit'), C('communities', 'Communities'), C('conditions', 'Conditions'), C('endDate', 'Ends', 'date'), C('link', 'Link', 'link')],
    rows: rows.map(r => ({ builder: r.builder, lender: r.lender || '', title: r.title || '', program: r.program || '', term: r.term || '', rate: num(r.rate), apr: num(r.apr), buydown: r.buydown || '', closingCredit: r.closing_credit || '',
      communities: r.communities || '', conditions: r.conditions || '', endDate: r.end_date || r.close_by || '', link: r.source_url || '' }))
  };
}
async function qmiTable(env) {
  const d = await qmiList(env);
  const site = d.homes.filter(h => !h.hidden && h.status !== 'Gone');
  const matched = new Set(site.map(h => h.mlsKey).filter(Boolean));
  const rows = [
    ...site.map(h => ({ source: 'Builder website', builder: h.builder, community: h.community, address: h.address || (h.homesite ? 'Homesite ' + h.homesite : ''), city: h.city, plan: h.plan, beds: h.beds, baths: h.baths, sqft: h.sqft, price: num(h.price), ready: h.ready, incentive: h.incentive, mls: h.mlsNumber || '', link: h.url })),
    ...d.mls.filter(m => !matched.has(m.key)).map(m => ({ source: 'MLS', builder: m.builder || m.builderName, community: m.community, address: m.address, city: m.city, plan: m.plan, beds: m.beds, baths: m.baths, sqft: m.sqft, price: num(m.price), ready: m.status, incentive: '', mls: m.mls, link: '' }))
  ];
  return {
    columns: [C('builder', 'Builder'), C('community', 'Community'), C('address', 'Address'), C('city', 'City'), C('plan', 'Plan'), C('beds', 'Beds', 'num'), C('baths', 'Baths', 'num'), C('sqft', 'Sq ft', 'num'), C('price', 'Price', 'usd'), C('ready', 'Ready / status'), C('incentive', 'Incentive'), C('mls', 'MLS #'), C('source', 'Found on'), C('link', 'Link', 'link')],
    rows: rows.sort((a, b) => (a.price ?? 9e9) - (b.price ?? 9e9))
  };
}
async function rentalsTable(env) {
  const { rentals } = await newsletterDeals(env);
  return {
    columns: [C('address', 'Address'), C('city', 'City'), C('mls', 'MLS #'), C('price', 'Price', 'usd'), C('beds', 'Beds', 'num'), C('baths', 'Baths', 'num'), C('sqft', 'Sq ft', 'num'), C('rent', 'Rent', 'usd'), C('grossYield', 'Gross yield', 'pct'), C('netYield', 'Net yield', 'pct'), C('leaseEnds', 'Lease ends'), C('tenantPays', 'Tenant pays')],
    rows: rentals.map(r => r.full).sort((a, b) => (b.grossYield ?? -1) - (a.grossYield ?? -1))
  };
}
const BUILD = { listings: assumableTable, review: reviewTable, prices: pricesTable, deals: dealsTable, buildrates: rateOffersTable, qmi: qmiTable, rentals: rentalsTable };

/* pages.grant (admin): set which pages one buyer can see. pages.view (signed in): one page's view-only table. */
export async function pageAccessAction(env, ctx, action, payload) {
  if (action !== 'pages.grant' && action !== 'pages.view') return null;
  const p = payload || {};
  if (!ctx.user) return json({ ok: false, error: 'Sign in first.' }, 401);
  if (action === 'pages.grant') {
    if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
    const id = Number(p.userId);
    const target = id ? await env.DB.prepare('SELECT id, name, role FROM users WHERE id = ?').bind(id).first() : null;
    if (!target) return json({ ok: false, error: 'That user no longer exists.' }, 404);
    if (target.role === 'admin') return json({ ok: false, error: 'Admins already see every page.' }, 400);
    const want = [...new Set((Array.isArray(p.pages) ? p.pages : []).map(String))].filter(k => PAGE.has(k));
    const before = await pagesFor(env, id), now = new Date().toISOString(), by = ctx.user.name || 'Admin';
    await env.DB.batch([
      env.DB.prepare('DELETE FROM user_pages WHERE user_id = ?').bind(id),
      ...want.map(k => env.DB.prepare('INSERT INTO user_pages (user_id, page, granted_by, granted_at) VALUES (?, ?, ?, ?)').bind(id, k, by, now))
    ]);
    await audit(env, by, 'pages.grant', `user ${id}`, before.join(', '), want.join(', ')).catch(() => {});
    return json({ ok: true, userId: id, pages: want });
  }
  const key = String(p.page || ''), page = PAGE.get(key);
  if (!page) return json({ ok: false, error: 'That page does not exist.' }, 404);
  if (!ctx.admin && !(await pagesFor(env, ctx.user.id)).includes(key)) return json({ ok: false, error: 'This page is not turned on for your account.' }, 403);
  if (page.needsAgreement && !ctx.admin) {
    const inv = await investorAccess(env, ctx.user, false);
    if (!inv.access) return json({ ok: true, page: key, label: page.label, needsAgreement: true, columns: [], rows: [] });
  }
  const t = await BUILD[key](env, ctx);
  return json({ ok: true, page: key, label: page.label, about: page.about, builtAt: new Date().toISOString(), ...t });
}
