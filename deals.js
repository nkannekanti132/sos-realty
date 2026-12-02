/**
 * Builder Deals for the New Construction page: incentives you enter by hand
 * (rate buy-downs, closing-cost credits, price cuts, upgrades).
 * Visitors see active deals whose dates have not passed. Only admins can add,
 * change or delete them.
 */

export const DEAL_TYPES = ['Rate buy-down', 'Closing-cost credit', 'Price reduction', 'Design or upgrade credit', 'Lot premium waived', 'Other'];

export const DEALS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS builder_deals (
    id TEXT PRIMARY KEY, builder TEXT NOT NULL, community TEXT, city TEXT, title TEXT NOT NULL, details TEXT,
    deal_type TEXT, amount TEXT, starts_on TEXT, ends_on TEXT, link TEXT,
    active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0,
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
];
export const DEALS_RESET_TABLES = ['builder_deals'];

const text = (v, max = 300) => String(v == null ? '' : v).trim().slice(0, max);
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
// Deals are dated in Las Vegas time, so "ends Dec 31" means the end of Dec 31 there.
const vegasToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());

const dealOut = r => ({
  id: r.id, builder: r.builder, community: r.community || '', city: r.city || '', title: r.title, details: r.details || '',
  type: r.deal_type || 'Other', amount: r.amount || '', startsOn: r.starts_on || '', endsOn: r.ends_on || '', link: r.link || '',
  active: !!r.active, sort: Number(r.sort || 0), updatedAt: r.updated_at
});

/* Sample deals for the sample builders, written only on a fresh database. */
export function dealsSeed(env, now) {
  const d = n => new Date(Date.parse(now) + n * 86400000).toISOString().slice(0, 10);
  const rows = [
    ['D-s1', 'Mesa Ridge Homes (sample)', 'Valley Vista', 'North Las Vegas', '4.99% fixed rate on quick move-in homes', 'With the builder’s preferred lender. Quick move-in homes only. Sample deal for testing; replace with real incentives.', 'Rate buy-down', '4.99% fixed', d(-5), d(45), '', 1],
    ['D-s2', 'Cobalt Peak Builders (sample)', 'Eldorado', 'North Las Vegas', 'Up to $15,000 toward closing costs', 'On contracts written this month. Sample deal for testing; replace with real incentives.', 'Closing-cost credit', '$15,000', d(-10), d(20), '', 2],
    ['D-s3', 'Silver Sage Communities (sample)', 'Summerlin West', 'Las Vegas', '$10,000 design studio credit on to-be-built homes', 'Applies to new contracts on to-be-built homes. Sample deal for testing; replace with real incentives.', 'Design or upgrade credit', '$10,000', d(-3), d(60), '', 3]
  ];
  return rows.map(r => env.DB.prepare('INSERT OR IGNORE INTO builder_deals (id, builder, community, city, title, details, deal_type, amount, starts_on, ends_on, link, active, sort, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)')
    .bind(r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[10], r[11], 'Janardhan Vangala', now, now));
}

/* Admins get every deal. Visitors get active deals that have started and not ended. */
export async function dealsState(env, isAdmin) {
  const rows = (await env.DB.prepare('SELECT * FROM builder_deals ORDER BY sort, ends_on IS NULL, ends_on, builder').all()).results;
  if (isAdmin) return { deals: rows.map(dealOut), types: DEAL_TYPES };
  const today = vegasToday();
  return { deals: rows.filter(r => r.active && (!r.starts_on || r.starts_on <= today) && (!r.ends_on || r.ends_on >= today)).map(dealOut), types: DEAL_TYPES };
}

/* deal.save and deal.delete. Returns a Response, or null for any other action. */
export async function dealsAction(env, ctx, action, payload) {
  if (!/^deal\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString();
  if (action === 'deal.delete') {
    await env.DB.prepare('DELETE FROM builder_deals WHERE id = ?').bind(String(payload.id || '')).run();
    return json({ ok: true });
  }
  if (action === 'deal.save') {
    const d = payload || {};
    const builder = text(d.builder, 120), title = text(d.title, 160);
    if (!builder) return json({ ok: false, error: 'Enter the builder.' }, 400);
    if (!title) return json({ ok: false, error: 'Enter a headline for the deal.' }, 400);
    if (d.startsOn && !isDate(d.startsOn)) return json({ ok: false, error: 'Start date must look like 2026-12-01.' }, 400);
    if (d.endsOn && !isDate(d.endsOn)) return json({ ok: false, error: 'End date must look like 2026-12-31.' }, 400);
    if (d.startsOn && d.endsOn && d.endsOn < d.startsOn) return json({ ok: false, error: 'The end date is before the start date.' }, 400);
    const link = text(d.link, 500);
    if (link && !/^https?:\/\/[^\s<>"]+$/i.test(link)) return json({ ok: false, error: 'The link must start with http:// or https://.' }, 400);
    const type = DEAL_TYPES.includes(d.type) ? d.type : 'Other';
    const id = d.id ? String(d.id) : 'D-' + crypto.randomUUID().slice(0, 8);
    const by = ctx.user ? ctx.user.name : 'Admin';
    await env.DB.prepare(`INSERT INTO builder_deals (id, builder, community, city, title, details, deal_type, amount, starts_on, ends_on, link, active, sort, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET builder = excluded.builder, community = excluded.community, city = excluded.city, title = excluded.title,
        details = excluded.details, deal_type = excluded.deal_type, amount = excluded.amount, starts_on = excluded.starts_on, ends_on = excluded.ends_on,
        link = excluded.link, active = excluded.active, sort = excluded.sort, updated_at = excluded.updated_at`)
      .bind(id, builder, text(d.community, 120), text(d.city, 80), title, text(d.details, 1500), type, text(d.amount, 60),
        d.startsOn || null, d.endsOn || null, link, d.active === false || d.active === 'false' || d.active === '0' ? 0 : 1, Number(d.sort) || 0, by, now, now).run();
    return json({ ok: true, id });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
