import { addColumn } from './db-columns.js';
import { nextLeadId, findLeadByName } from './crm.js';
import { nextRecordId } from './record-ids.js';
import { LOAN_TYPES, LOAN_PURPOSES, OCCUPANCY_TYPES, HOUSE_STRUCTURES, RATE_TYPES, buydownRates, fixBuydown, check } from './closed-loans.js';
import { getDropdowns } from './dropdowns.js';
/**
 * Lost Clients: one row per loan a contact closed with another lender (they went elsewhere). Laid out like
 * Closed Loans and linked to a contact by the contact's ID (leads.id); first and last name always come from
 * the contact. Every loan field is optional, because what we know about a lost loan varies: a row with no
 * interest rate shows in Refi Opportunities as "Rate unknown". IDs run X-0001, X-0002, … Admins only.
 */

export const LOST_REASONS = ['Rate', 'Fees / closing costs', 'Went with another lender', 'Realtor referral elsewhere', 'Credit / qualification', 'Timing', 'Stopped responding', 'Other'];

// Used until a list is saved in Admin → Dropdowns (Loan Type and the others are shared with Closed Loans).
const ENUM_DEFAULTS = { 'loan.rateType': RATE_TYPES, 'loan.loanType': LOAN_TYPES, 'loan.loanPurpose': LOAN_PURPOSES, 'loan.occupancy': OCCUPANCY_TYPES,
  'loan.structure': HOUSE_STRUCTURES, 'lost.reason': LOST_REASONS };

/* key (API) -> column, kind, and limits (for a dropdown: its Admin → Dropdowns key). Kinds are checked by closed-loans.js check(). */
const FIELDS = [
  ['lender', 'lender', 'text', 120], ['loanOfficer', 'loan_officer', 'text', 80], ['realtor', 'realtor', 'text', 120],
  ['address', 'address', 'text', 200], ['city', 'city', 'text', 80], ['state', 'state', 'state'], ['zip', 'zip', 'zip'],
  ['interestRate', 'interest_rate', 'rate'], ['buydown', 'buydown', 'text', 60], ['loanTerm', 'loan_term', 'term'], ['rateType', 'rate_type', 'enum', 'loan.rateType'],
  ['loanType', 'loan_type', 'enum', 'loan.loanType'], ['loanPurpose', 'loan_purpose', 'enum', 'loan.loanPurpose'], ['occupancy', 'occupancy', 'enum', 'loan.occupancy'],
  ['structure', 'structure', 'enum', 'loan.structure'], ['salePrice', 'sale_price', 'money'], ['currentValue', 'current_value', 'money'],
  ['loanAmount', 'loan_amount', 'money'], ['outstandingBalance', 'outstanding_balance', 'money'], ['miPayment', 'mi_payment', 'cents'],
  ['creditScore', 'credit_score', 'score'], ['closingDate', 'closing_date', 'date'], ['lostReason', 'lost_reason', 'enum', 'lost.reason'],
  ['lostDate', 'lost_date', 'date'], ['notes', 'notes', 'text', 1000]
];
const LABEL = {
  lender: 'Lender', loanOfficer: 'Their loan officer', realtor: 'Realtor', address: 'Property address', city: 'City', state: 'State', zip: 'Zip code',
  interestRate: 'Interest rate', buydown: 'Buydown', loanTerm: 'Loan term', rateType: 'Fixed/ARM', loanType: 'Loan type', loanPurpose: 'Loan purpose',
  occupancy: 'Occupancy type', structure: 'House structure', salePrice: 'Sale price', currentValue: 'Current market value', loanAmount: 'Loan amount',
  outstandingBalance: 'Outstanding loan amount', miPayment: 'MI payment', creditScore: 'Credit score', closingDate: 'Closing date',
  lostReason: 'Why we lost it', lostDate: 'Date we lost it', notes: 'Notes'
};
const NUMERIC = new Set(['money', 'cents', 'rate', 'term', 'score']);
const COLS = FIELDS.map(f => f[1]);
const colType = kind => kind === 'money' || kind === 'term' || kind === 'score' ? 'INTEGER' : NUMERIC.has(kind) ? 'REAL' : 'TEXT';

export const LOST_LOANS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS lost_loans (
    id TEXT PRIMARY KEY, lead_id TEXT NOT NULL,
    ${FIELDS.map(([, col, kind]) => `${col} ${colType(kind)}`).join(', ')},
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS lost_loans_lead ON lost_loans (lead_id)'
];
export const LOST_LOANS_RESET_TABLES = ['lost_loans'];

export async function lostLoansMigrate(env) {
  const cols = (await env.DB.prepare('PRAGMA table_info(lost_loans)').all()).results.map(c => c.name);
  if (!cols.length) return;
  for (const [, col, kind] of FIELDS) if (!cols.includes(col)) await addColumn(env, `ALTER TABLE lost_loans ADD COLUMN ${col} ${colType(kind)}`);
}

const text = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

const lostOut = r => {
  const o = { id: r.id, leadId: r.lead_id, firstName: r.first_name != null ? r.first_name : '', lastName: r.last_name != null ? r.last_name : '',
    leadName: r.lead_name || '', leadEmail: r.lead_email || '', leadStatus: r.lead_status || '', leadMissing: r.lead_exists == null, updatedAt: r.updated_at };
  for (const [key, col, kind] of FIELDS) o[key] = NUMERIC.has(kind) ? (r[col] != null ? Number(r[col]) : null) : (r[col] || '');
  [o.rate1, o.rate2, o.rate3, o.rate4] = buydownRates(o.interestRate, o.buydown);
  o.year = o.closingDate ? Number(o.closingDate.slice(0, 4)) : null;
  return o;
};

const SELECT = `SELECT c.*, l.id AS lead_exists, l.first_name, l.last_name, l.name AS lead_name, l.email AS lead_email, l.status AS lead_status
  FROM lost_loans c LEFT JOIN leads l ON l.id = c.lead_id`;

export async function lostLoansState(env, isAdmin) {
  if (!isAdmin) return [];
  const rows = (await env.DB.prepare(SELECT + " ORDER BY CAST(SUBSTR(c.id, 3) AS INTEGER) DESC, c.created_at DESC").all().catch(() => ({ results: [] }))).results;
  return rows.map(lostOut);
}

/* Check and clean one lost loan. Every field is optional; what is typed must be readable. */
function clean(d, lists = {}, cur = {}) {
  const row = {}, maxDate = new Date(Date.now() + 366 * 86400000).toISOString().slice(0, 10);
  for (const [key, , kind, ex] of FIELDS) {
    const raw = String(d[key] == null ? '' : d[key]).trim();
    // A dropdown value must be in its list (Admin → Dropdowns), or be the value this loan already has.
    const extra = kind === 'enum' ? { list: lists[ex] || ENUM_DEFAULTS[ex], cur: cur[key] } : ex;
    const r = check(kind, key, raw, LABEL[key] || key, extra, maxDate);
    if (r.error) return { error: r.error };
    row[key] = key === 'buydown' ? fixBuydown(r.v) : r.v;
  }
  if (row.buydown && buydownRates(6, row.buydown)[0] == null) return { error: 'Buydown must look like 2-1, 3-2-1 or 1-0, or be None.' };
  if (row.outstandingBalance != null && row.loanAmount != null && row.outstandingBalance > row.loanAmount * 1.05) return { error: 'The outstanding loan amount is more than the loan amount.' };
  return { row };
}

const OPEN_STAGES_TO_LOST = ['New', 'Contacted', 'Nurturing', 'Touring', 'Under contract'];

/* lostloan.save and lostloan.delete. Returns a Response, or null for any other action. */
export async function lostLoansAction(env, ctx, action, payload) {
  if (!/^lostloan\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  const note = (leadId, kind, body, outcome) => env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('N-' + crypto.randomUUID(), leadId, kind, body, outcome || '', by, now);

  if (action === 'lostloan.delete') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM lost_loans WHERE id = ?').bind(String(payload.id || '')),
      env.DB.prepare('DELETE FROM refi_tracking WHERE ref_id = ?').bind(String(payload.id || ''))
    ]);
    return json({ ok: true });
  }
  if (action !== 'lostloan.save') return json({ ok: false, error: 'Unknown action.' }, 400);

  const d = payload || {};
  const lists = await getDropdowns(env).catch(() => ({}));
  const old = d.id ? await env.DB.prepare('SELECT * FROM lost_loans WHERE id = ?').bind(String(d.id)).first() : null;
  if (d.id && !old) return json({ ok: false, error: 'That lost loan no longer exists.' }, 404);
  const c = clean(d, lists, old ? Object.fromEntries(FIELDS.map(([k, col]) => [k, old[col]])) : {});
  if (c.error) return json({ ok: false, error: c.error }, 400);
  const r = c.row, stmts = [];
  let leadId = text(d.leadId, 60);
  if (!leadId) leadId = (await findLeadByName(env, text(d.firstName, 60), text(d.lastName, 80))) || '';
  if (leadId) {
    const lead = await env.DB.prepare('SELECT id, status FROM leads WHERE id = ?').bind(leadId).first();
    if (!lead) return json({ ok: false, error: 'That contact no longer exists. Pick another contact.' }, 400);
    // A lead still being worked moves to Lost. Clients and contacts already resting keep their stage.
    if (!d.id && OPEN_STAGES_TO_LOST.includes(lead.status)) {
      stmts.push(env.DB.prepare("UPDATE leads SET status = 'Lost', updated_at = ? WHERE id = ?").bind(now, leadId));
      stmts.push(note(leadId, 'status', `Stage changed from ${lead.status} to Lost after a lost loan was recorded.`, 'Lost'));
    }
  } else {
    const first = text(d.firstName, 60), last = text(d.lastName, 80);
    if (!first && !last) return json({ ok: false, error: 'Pick a contact, or enter a first and last name to create one.' }, 400);
    leadId = await nextLeadId(env);
    stmts.push(env.DB.prepare(`INSERT INTO leads (id, name, first_name, last_name, email, phone, intent, source, home, message, status, submitted_at, sample, lead_type, transaction_type, tags, profile, updated_at)
      VALUES (?, ?, ?, ?, '', '', 'info', 'lost-clients', ?, '', 'Lost', ?, 0, 'Buyer', 'Loan', '[]', '{}', ?)`)
      .bind(leadId, [first, last].filter(Boolean).join(' '), first, last, r.address, now, now));
    stmts.push(note(leadId, 'created', 'Created from Lost Clients.', ''));
  }
  const id = d.id ? String(d.id) : await nextRecordId(env, 'lost_loans');
  stmts.push(env.DB.prepare(`INSERT INTO lost_loans (id, lead_id, ${COLS.join(', ')}, created_by, created_at, updated_at)
    VALUES (?, ?, ${COLS.map(() => '?').join(', ')}, ?, ?, ?)${d.id ? `
    ON CONFLICT(id) DO UPDATE SET lead_id = excluded.lead_id, ${COLS.map(c => `${c} = excluded.${c}`).join(', ')}, updated_at = excluded.updated_at` : ''}`)
    .bind(id, leadId, ...FIELDS.map(([key]) => r[key]), by, now, now));
  if (!d.id) stmts.push(note(leadId, 'status', `Lost loan recorded: ${[r.lender ? 'went with ' + r.lender : 'went elsewhere', r.interestRate != null ? r.interestRate + '%' : '', r.loanAmount != null ? '$' + r.loanAmount.toLocaleString('en-US') : '', r.address].filter(Boolean).join(', ')}.`, 'Lost'));
  await env.DB.batch(stmts);
  return json({ ok: true, id, leadId });
}
