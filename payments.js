/**
 * Closed Homes Payments: commission and payment tracking, one row per closed home.
 * Linked to closed_homes.id; Address, Purchase Price, First and Last Name are read
 * from the closed home and its lead. Dollar amounts are stored; percents are worked out:
 *  - Gross Commission, Commission Incentive and Net Commission % are of the Purchase Price.
 *  - Neetha Commission % is of the Net Commission.
 *  - After Tax Amount = Net Commission less Tax %.
 * Admins only.
 */

export const JANA_STATUSES = ['Pending', 'Partially Received', 'Received', 'On Hold'];
export const NEETHA_STATUSES = ['Pending', 'Partially Paid', 'Paid', 'On Hold'];

export const PAYMENTS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS closed_home_payments (
    id TEXT PRIMARY KEY, closed_home_id TEXT NOT NULL UNIQUE,
    gross_commission REAL, incentive REAL, net_commission REAL,
    jana_status TEXT, jana_comments TEXT, tax_pct REAL,
    neetha_commission REAL, neetha_status TEXT, neetha_date TEXT, neetha_comments TEXT,
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
];
export const PAYMENTS_RESET_TABLES = ['closed_home_payments'];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const text = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
const cents = n => Math.round(n * 100) / 100;
const pctOf = (part, whole) => part != null && whole ? Math.round(part / whole * 100000) / 1000 : null;

const payOut = r => {
  const price = r.sale_price != null ? Number(r.sale_price) : null;
  const num = v => v != null ? Number(v) : null;
  const gross = num(r.gross_commission), inc = num(r.incentive), net = num(r.net_commission), tax = num(r.tax_pct), neetha = num(r.neetha_commission);
  return {
    id: r.id, closedHomeId: r.closed_home_id, homeMissing: r.home_exists == null, leadId: r.lead_id || '',
    firstName: r.first_name || '', lastName: r.last_name || '', address: r.address || '', purchasePrice: price, closeDate: r.close_date || '',
    grossCommission: gross, grossPct: pctOf(gross, price), incentive: inc, incentivePct: pctOf(inc, price), netCommission: net, netPct: pctOf(net, price),
    janaStatus: r.jana_status || '', janaComments: r.jana_comments || '', taxPct: tax,
    afterTax: net != null ? cents(net * (1 - (tax || 0) / 100)) : null,
    neethaPct: pctOf(neetha, net), neethaCommission: neetha, neethaStatus: r.neetha_status || '', neethaDate: r.neetha_date || '', neethaComments: r.neetha_comments || '',
    updatedAt: r.updated_at
  };
};

export async function paymentsState(env, isAdmin) {
  if (!isAdmin) return [];
  const rows = (await env.DB.prepare(`SELECT p.*, h.id AS home_exists, h.lead_id, h.address, h.sale_price, h.close_date, l.first_name, l.last_name
      FROM closed_home_payments p LEFT JOIN closed_homes h ON h.id = p.closed_home_id LEFT JOIN leads l ON l.id = h.lead_id
      ORDER BY h.close_date DESC, p.created_at DESC`).all()).results;
  return rows.map(payOut);
}

/* Money: up to 9 digits and 2 decimals. Percent: 0 to 100, up to 3 decimals. Blank = null. */
function money(raw, name) {
  const s = String(raw == null ? '' : raw).replace(/[$,\s]/g, '');
  if (!s) return { v: null };
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(s)) return { error: `${name} $ must be a dollar amount, like 16350 or 16350.50.` };
  return { v: Number(s) };
}
function percent(raw, name) {
  const s = String(raw == null ? '' : raw).replace(/[%\s]/g, '');
  if (!s) return { v: null };
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(s) || Number(s) > 100) return { error: `${name} % must be between 0 and 100, like 2.5.` };
  return { v: Number(s) };
}
/* A $ and % pair: the dollar amount wins when both are given; otherwise % of the base. */
function pair(d, dKey, pKey, name, base, baseName) {
  const m = money(d[dKey], name); if (m.error) return m;
  const p = percent(d[pKey], name); if (p.error) return p;
  if (m.v != null) return { v: m.v };
  if (p.v != null) {
    if (!base) return { error: `Enter ${baseName} before ${name} %, or enter ${name} $ instead.` };
    return { v: cents(base * p.v / 100) };
  }
  return { v: null };
}

/* payment.save and payment.delete. Returns a Response, or null for any other action. */
export async function paymentsAction(env, ctx, action, payload) {
  if (!/^payment\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  if (action === 'payment.delete') {
    await env.DB.prepare('DELETE FROM closed_home_payments WHERE id = ?').bind(String(payload.id || '')).run();
    return json({ ok: true });
  }
  if (action !== 'payment.save') return json({ ok: false, error: 'Unknown action.' }, 400);
  const d = payload || {};
  const homeId = text(d.closedHomeId, 60);
  if (!homeId) return json({ ok: false, error: 'Choose the closed home this payment is for.' }, 400);
  const home = await env.DB.prepare('SELECT id, sale_price FROM closed_homes WHERE id = ?').bind(homeId).first();
  if (!home) return json({ ok: false, error: 'That closed home no longer exists.' }, 400);
  const id = d.id ? String(d.id) : 'CP-' + crypto.randomUUID().slice(0, 8);
  const taken = await env.DB.prepare('SELECT id FROM closed_home_payments WHERE closed_home_id = ? AND id <> ?').bind(homeId, id).first();
  if (taken) return json({ ok: false, error: 'This closed home already has a payment record. Edit that one instead.' }, 400);

  const price = home.sale_price != null ? Number(home.sale_price) : null;
  const gross = pair(d, 'grossCommission', 'grossPct', 'Gross Commission', price, 'the purchase price');
  if (gross.error) return json({ ok: false, error: gross.error }, 400);
  const inc = pair(d, 'incentive', 'incentivePct', 'Commission Incentive', price, 'the purchase price');
  if (inc.error) return json({ ok: false, error: inc.error }, 400);
  let net = pair(d, 'netCommission', 'netPct', 'Net Commission', price, 'the purchase price');
  if (net.error) return json({ ok: false, error: net.error }, 400);
  // Net left blank: Gross Commission less Commission Incentive.
  if (net.v == null && gross.v != null) net = { v: cents(gross.v - (inc.v || 0)) };
  if (net.v != null && net.v < 0) return json({ ok: false, error: 'Net Commission can’t be below zero. Check the Commission Incentive.' }, 400);
  const tax = percent(d.taxPct, 'Tax');
  if (tax.error) return json({ ok: false, error: tax.error }, 400);
  const neetha = pair(d, 'neethaCommission', 'neethaPct', 'Neetha Commission', net.v, 'the Net Commission');
  if (neetha.error) return json({ ok: false, error: neetha.error }, 400);

  const pick = (v, list, name) => { const s = text(v, 40); if (s && !list.includes(s)) return { error: `Choose a ${name} from the list.` }; return { v: s }; };
  const js = pick(d.janaStatus, JANA_STATUSES, 'Jana payment status'); if (js.error) return json({ ok: false, error: js.error }, 400);
  const ns = pick(d.neethaStatus, NEETHA_STATUSES, 'Neetha payment status'); if (ns.error) return json({ ok: false, error: ns.error }, 400);
  const nd = text(d.neethaDate, 10);
  if (nd && (!/^\d{4}-\d{2}-\d{2}$/.test(nd) || Number.isNaN(Date.parse(nd + 'T00:00:00Z')) || new Date(nd + 'T00:00:00Z').toISOString().slice(0, 10) !== nd || nd < '1990-01-01'))
    return json({ ok: false, error: 'Enter a real Neetha payment date.' }, 400);

  await env.DB.prepare(`INSERT INTO closed_home_payments (id, closed_home_id, gross_commission, incentive, net_commission, jana_status, jana_comments, tax_pct,
      neetha_commission, neetha_status, neetha_date, neetha_comments, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET closed_home_id = excluded.closed_home_id, gross_commission = excluded.gross_commission, incentive = excluded.incentive,
      net_commission = excluded.net_commission, jana_status = excluded.jana_status, jana_comments = excluded.jana_comments, tax_pct = excluded.tax_pct,
      neetha_commission = excluded.neetha_commission, neetha_status = excluded.neetha_status, neetha_date = excluded.neetha_date,
      neetha_comments = excluded.neetha_comments, updated_at = excluded.updated_at`)
    .bind(id, homeId, gross.v, inc.v, net.v, js.v || null, text(d.janaComments, 2000) || null, tax.v,
      neetha.v, ns.v || null, nd || null, text(d.neethaComments, 2000) || null, by, now, now).run();
  return json({ ok: true, id });
}
