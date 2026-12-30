import { addColumn } from './db-columns.js';
import { nextLeadId, syncClients, findLeadByName, setSpouse, linkLeads } from './crm.js';
import { nextRecordId } from './record-ids.js';
import { getDropdowns, listValue } from './dropdowns.js';
/**
 * Closed Loans: one row per closed loan, linked to a lead by the lead's unique
 * ID (leads.id). First and last name are always read from the linked lead.
 * Current LTV and the 1st/2nd/3rd-year interest rates (from the buydown) are worked out. Admins only.
 */

export const LOAN_TYPES = ['Conventional', 'FHA', 'VA', 'USDA', 'Jumbo', 'Non-QM', 'DSCR', 'HELOC', 'Other'];
export const LOAN_PURPOSES = ['Purchase', 'Rate/Term Refinance', 'Cash-Out Refinance', 'Streamline Refinance', 'Construction', 'Other'];
export const OCCUPANCY_TYPES = ['Primary Residence', 'Second Home', 'Investment Property'];
export const HOUSE_STRUCTURES = ['Single Family', 'Townhouse', 'Condo', 'PUD', '2-4 Unit', 'Manufactured', 'Other'];
export const LOAN_CHANNELS = ['NDC', 'Broker', 'Loan Factory'];
export const RATE_TYPES = ['Fixed', 'ARM'];
export const YES_NO = ['Yes', 'No'];
export const COMP_PAID = ['Borrower Paid Comp', 'Lender Comp'];
// Used until a list is saved in Admin → Dropdowns.
const ENUM_DEFAULTS = { 'loan.appraisalWaiver': YES_NO, 'loan.loanType': LOAN_TYPES, 'loan.loanPurpose': LOAN_PURPOSES, 'loan.occupancy': OCCUPANCY_TYPES,
  'loan.structure': HOUSE_STRUCTURES, 'loan.newConstruction': YES_NO, 'loan.rateType': RATE_TYPES, 'loan.channel': LOAN_CHANNELS, 'loan.compPaid': COMP_PAID };

/* key (API) -> column, kind, and limits. */
const FIELDS = [
  ['internalLoanNo', 'internal_loan_no', 'text', 40], ['externalLoanNo', 'external_loan_no', 'text', 40],
  ['loanOfficer', 'loan_officer', 'text', 80], ['company', 'company', 'text', 120], ['lender', 'lender', 'text', 120],
  ['realtor', 'realtor', 'text', 120], ['realtorPhone', 'realtor_phone', 'phone'], ['realtorEmail', 'realtor_email', 'email'],
  ['state', 'state', 'state'], ['city', 'city', 'text', 80], ['county', 'county', 'text', 80], ['zip', 'zip', 'zip'],
  ['address', 'address', 'text', 200], ['interestRate', 'interest_rate', 'rate'],
  ['salePrice', 'sale_price', 'money'], ['appraisedValue', 'appraised_value', 'money'], ['appraisalWaiver', 'appraisal_waiver', 'enum', 'loan.appraisalWaiver'], ['currentValue', 'current_value', 'money'],
  ['downPayment', 'down_payment', 'money'], ['loanAmount', 'loan_amount', 'money'], ['outstandingBalance', 'outstanding_balance', 'money'],
  ['miPayment', 'mi_payment', 'cents'], ['loanType', 'loan_type', 'enum', 'loan.loanType'], ['loanPurpose', 'loan_purpose', 'enum', 'loan.loanPurpose'],
  ['occupancy', 'occupancy', 'enum', 'loan.occupancy'], ['structure', 'structure', 'enum', 'loan.structure'],
  ['newConstruction', 'new_construction', 'enum', 'loan.newConstruction'], ['builderName', 'builder_name', 'text', 120],
  ['loanTerm', 'loan_term', 'term'], ['rateType', 'rate_type', 'enum', 'loan.rateType'], ['buydown', 'buydown', 'text', 60],
  ['creditScoreAtClose', 'credit_score_at_close', 'score'], ['channel', 'channel', 'enum', 'loan.channel'], ['compPaid', 'comp_paid', 'enum', 'loan.compPaid'],
  ['closingDate', 'closing_date', 'date'], ['fundingDate', 'funding_date', 'date']
];
const LABEL = {
  internalLoanNo: 'Internal loan number', externalLoanNo: 'External loan number', realtorPhone: 'Realtor phone', realtorEmail: 'Realtor email',
  state: 'State', zip: 'Zip code', interestRate: 'Interest rate', salePrice: 'Sale price', appraisedValue: 'Appraised value',
  currentValue: 'Current market value', downPayment: 'Down payment', loanAmount: 'Loan amount', outstandingBalance: 'Outstanding loan amount',
  miPayment: 'MI payment', loanType: 'Loan type', loanPurpose: 'Loan purpose', occupancy: 'Occupancy type', structure: 'House structure',
  loanTerm: 'Loan term', closingDate: 'Closing/signing date', fundingDate: 'Funding date',
  creditScoreAtClose: 'Credit score as of close date', rateType: 'Fixed/ARM', appraisalWaiver: 'Appraisal waiver', newConstruction: 'New construction', builderName: 'Builder name', channel: 'NDC/Broker/Loan Factory', compPaid: 'BPC/LPC paid'
};
const NUMERIC = new Set(['money', 'cents', 'rate', 'term', 'score']);
const COLS = FIELDS.map(f => f[1]);

/* Co-borrowers (Dec 21, 2026): other contacts on the same closed loan, each with how they relate to the main
   borrower (Spouse, Partner, Family, Friend, Business partner, Other). The loan keeps one main contact (lead_id);
   these rows add the others, so the loan shows on every borrower's contact screen and each of them is a Client. */
export const BORROWER_RELATIONS = ['Spouse', 'Partner', 'Family', 'Friend', 'Business partner', 'Other'];
const LOAN_BORROWERS_SQL = [
  `CREATE TABLE IF NOT EXISTS loan_borrowers (id INTEGER PRIMARY KEY AUTOINCREMENT, loan_id TEXT NOT NULL, lead_id TEXT NOT NULL,
    relationship TEXT, created_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS loan_borrowers_loan ON loan_borrowers (loan_id)',
  'CREATE INDEX IF NOT EXISTS loan_borrowers_lead ON loan_borrowers (lead_id)'
];
export const CLOSED_LOANS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS closed_loans (
    id TEXT PRIMARY KEY, lead_id TEXT NOT NULL,
    ${FIELDS.map(([, col, kind]) => `${col} ${kind === 'money' || kind === 'term' || kind === 'score' ? 'INTEGER' : NUMERIC.has(kind) ? 'REAL' : 'TEXT'}`).join(', ')},
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS closed_loans_lead ON closed_loans (lead_id)',
  LOAN_BORROWERS_SQL[0], LOAN_BORROWERS_SQL[1]
];
export const CLOSED_LOANS_RESET_TABLES = ['closed_loans', 'loan_borrowers'];

/* Columns added after the table was first made. */
export async function closedLoansMigrate(env) {
  for (const s of LOAN_BORROWERS_SQL) await env.DB.prepare(s).run();
  const cols = (await env.DB.prepare('PRAGMA table_info(closed_loans)').all()).results.map(c => c.name);
  if (!cols.length) return;
  for (const [, col, kind] of FIELDS) {
    if (!cols.includes(col)) await addColumn(env, `ALTER TABLE closed_loans ADD COLUMN ${col} ${kind === 'money' || kind === 'term' || kind === 'score' ? 'INTEGER' : NUMERIC.has(kind) ? 'REAL' : 'TEXT'}`);
  }
}

/**
 * Interest rate in years 1, 2 and 3 from the note rate and the buydown: "2-1" takes 2 points off year 1 and
 * 1 off year 2; "3-2-1" takes 3, 2, 1; "1-0" takes 1 off year 1. None, Permanent or blank = the note rate
 * every year (a permanent buydown is already in the note rate). Returns [null, null, null] when the buydown
 * cannot be read, so nothing wrong is shown.
 */
/* Excel turns a buydown typed as "2-1" into a date shown as "1-Feb", "1-0" into "Jan-00" and "3-2" into
   "2-Mar". Turn those back: "D-Mon" -> "M-D", "Mon-YY" -> "M-Y". Anything else is kept as typed. */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function fixBuydown(v) {
  const s = String(v || '').trim();
  let m = s.match(/^(\d{1,2})-([a-z]{3})$/i);
  if (m && MONTHS.includes(m[2].toLowerCase())) return `${MONTHS.indexOf(m[2].toLowerCase()) + 1}-${Number(m[1])}`;
  m = s.match(/^([a-z]{3})-(\d{1,2})$/i);
  if (m && MONTHS.includes(m[1].toLowerCase())) return `${MONTHS.indexOf(m[1].toLowerCase()) + 1}-${Number(m[2])}`;
  return s;
}

/* Year 1-4 rates: the note rate minus each year's buydown step (2-1 → 2, 1, 0, 0; 3-2-1; 4-3-2-1). */
export function buydownRates(noteRate, buydown) {
  if (noteRate == null || noteRate === '') return [null, null, null, null];
  const r = Number(noteRate), b = String(buydown || '').trim().toLowerCase();
  let steps = [];
  if (b && !/^(none|no|n\/a|permanent|perm|0)$/.test(b)) {
    const m = b.match(/^(\d+(?:\.\d+)?)(?:\s*[-/]\s*(\d+(?:\.\d+)?))?(?:\s*[-/]\s*(\d+(?:\.\d+)?))?(?:\s*[-/]\s*(\d+(?:\.\d+)?))?(?:\s*buy\s*-?down)?$/);
    if (!m) return [null, null, null, null];
    steps = [m[1], m[2], m[3], m[4]].map(x => (x == null ? 0 : Number(x)));
  }
  return [0, 1, 2, 3].map(i => Math.max(0, Math.round((r - (steps[i] || 0)) * 1000) / 1000));
}

const text = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const realDate = s => { const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const pct = (a, b) => a != null && b ? Math.round(a / b * 10000) / 100 : null;

/* Current LTV: outstanding balance over current market value; before those are known,
   loan amount over the lower of sale price and appraised value. */
export function currentLtv(r) {
  const bal = r.outstandingBalance != null ? r.outstandingBalance : null;
  if (bal != null && r.currentValue) return pct(bal, r.currentValue);
  const base = [r.salePrice, r.appraisedValue].filter(v => v > 0);
  return r.loanAmount != null && base.length ? pct(r.loanAmount, Math.min(...base)) : null;
}

const loanOut = r => {
  const o = { id: r.id, leadId: r.lead_id, firstName: r.first_name != null ? r.first_name : '', lastName: r.last_name != null ? r.last_name : '',
    leadName: r.lead_name || '', leadEmail: r.lead_email || '', leadMissing: r.lead_exists == null, updatedAt: r.updated_at };
  for (const [key, col, kind] of FIELDS) o[key] = NUMERIC.has(kind) ? (r[col] != null ? Number(r[col]) : null) : (r[col] || '');
  o.ltv = currentLtv(o);
  [o.rate1, o.rate2, o.rate3, o.rate4] = buydownRates(o.interestRate, o.buydown);
  const d = o.closingDate || o.fundingDate;
  o.year = d ? Number(d.slice(0, 4)) : null;
  return o;
};

const SELECT = `SELECT c.*, l.id AS lead_exists, l.first_name, l.last_name, l.name AS lead_name, l.email AS lead_email
  FROM closed_loans c LEFT JOIN leads l ON l.id = c.lead_id`;

export async function closedLoansState(env, isAdmin) {
  if (!isAdmin) return [];
  const rows = (await env.DB.prepare(SELECT + " ORDER BY c.id GLOB 'M-[0-9]*' DESC, CAST(SUBSTR(c.id, 3) AS INTEGER) DESC, c.created_at DESC").all()).results;
  const cob = (await env.DB.prepare(`SELECT b.loan_id, b.lead_id, b.relationship, l.first_name, l.last_name, l.name FROM loan_borrowers b
    JOIN leads l ON l.id = b.lead_id ORDER BY b.id`).all().catch(() => ({ results: [] }))).results;
  const by = new Map();
  for (const b of cob) { if (!by.has(b.loan_id)) by.set(b.loan_id, []); by.get(b.loan_id).push({ leadId: b.lead_id, relationship: b.relationship || '', name: [b.first_name, b.last_name].filter(Boolean).join(' ') || b.name || b.lead_id }); }
  return rows.map(r => { const o = loanOut(r); o.coBorrowers = by.get(r.id) || []; return o; });
}

/* Check and clean one closed loan. Returns { row } or { error }. */
/* Check and clean one closed loan. d.imported = the row comes from Import: then a blank or unreadable
   zip code, property address, loan type, house structure, sale price, appraised value, appraisal waiver, new construction,
   loan purpose, Fixed/ARM or down payment is left empty instead of failing the row.
   Added or edited by hand, property address, zip code, loan type and house structure are required. */
const IMPORT_LENIENT = new Set(['zip', 'loanType', 'structure', 'salePrice', 'appraisedValue', 'appraisalWaiver', 'newConstruction', 'loanPurpose', 'rateType', 'downPayment']);
function clean(d, lists = {}, cur = {}) {
  const imported = d.imported === true || d.imported === 'true' || d.imported === 1;
  const row = {};
  const maxDate = new Date(Date.now() + 366 * 86400000).toISOString().slice(0, 10);
  for (const [key, , kind, ex] of FIELDS) {
    const raw = String(d[key] == null ? '' : d[key]).trim(), name = LABEL[key] || key;
    // A dropdown value must be in its list (Admin → Dropdowns), or be the value this loan already has.
    const extra = kind === 'enum' ? { list: lists[ex] || ENUM_DEFAULTS[ex], cur: cur[key] } : ex;
    if (imported && IMPORT_LENIENT.has(key)) {
      const r1 = check(kind, key, raw, name, extra, maxDate);
      row[key] = r1.error ? (NUMERIC.has(kind) ? null : '') : r1.v;
      continue;
    }
    const r0 = check(kind, key, raw, name, extra, maxDate);
    if (r0.error) return { error: r0.error };
    row[key] = r0.v;
  }
  if (!imported) {
    if (!row.address) return { error: 'Enter the property address.' };
    if (!row.zip) return { error: 'Enter the zip code.' };
    if (!row.loanType) return { error: 'Choose the loan type.' };
    if (!row.structure) return { error: 'Choose the house structure.' };
  }
  return finish(d, row);
}

/* One field: { v } or { error }. Money may be typed with $, commas and cents (rounded to whole dollars). */
export function check(kind, key, raw, name, extra, maxDate) {
    let v = null;
    if (kind === 'text') v = key === 'buydown' ? fixBuydown(text(raw, extra)) : text(raw, extra);
    else if (!raw) v = NUMERIC.has(kind) ? null : '';
    else if (kind === 'money') {
      const n = raw.replace(/[$,\s]/g, '');
      if (!/^\d{1,9}(\.\d{1,2})?$/.test(n)) return { error: `${name} must be a dollar amount, like 450000.` };
      v = Math.round(Number(n));
    } else if (kind === 'cents') {
      const n = raw.replace(/[$,\s]/g, '');
      if (!/^\d{1,6}(\.\d{1,2})?$/.test(n)) return { error: `${name} must be a dollar amount, like 145.50.` };
      v = Number(n);
    } else if (kind === 'rate') {
      const n = raw.replace('%', '').trim();
      if (!/^\d{1,2}(\.\d{1,3})?$/.test(n) || Number(n) <= 0 || Number(n) > 20) return { error: `${name} must be a percent between 0 and 20, like 6.125.` };
      v = Number(n);
    } else if (kind === 'score') {
      if (!/^\d{3}$/.test(raw) || Number(raw) < 300 || Number(raw) > 850) return { error: `${name} must be a whole number from 300 to 850.` };
      v = Number(raw);
    } else if (kind === 'term') {
      if (!/^\d{1,2}$/.test(raw) || Number(raw) < 1 || Number(raw) > 50) return { error: `${name} must be a whole number of years, 1 to 50.` };
      v = Number(raw);
    } else if (kind === 'enum') {
      const hit = listValue(extra.list, raw, extra.cur);
      if (hit === null) return { error: `Choose a ${name.toLowerCase()} from the list.` };
      v = hit;
    } else if (kind === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !realDate(raw) || raw < '1990-01-01') return { error: `Enter a real ${name.toLowerCase()}.` };
      if (raw > maxDate) return { error: `The ${name.toLowerCase()} is more than a year away.` };
      v = raw;
    } else if (kind === 'phone') {
      const digits = raw.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
      if (digits.length !== 10) return { error: `${name} must be a 10-digit US phone number.` };
      v = `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
    } else if (kind === 'email') {
      if (raw.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) return { error: `${name} doesn't look like an email address.` };
      v = raw.toLowerCase();
    } else if (kind === 'state') {
      if (!/^[A-Za-z]{2}$/.test(raw)) return { error: 'State must be a 2-letter code, like NV.' };
      v = raw.toUpperCase();
    } else if (kind === 'zip') {
      if (!/^\d{5}(-\d{4})?$/.test(raw)) return { error: 'Zip code must be 5 digits, like 89138.' };
      v = raw;
    }
    return { v };
}

function finish(d, row) {
  // Current LTV and the loan amount work each other out: an LTV typed without a loan amount fills it in.
  const ltvIn = String(d.ltv == null ? '' : d.ltv).replace('%', '').trim();
  if (ltvIn && row.loanAmount == null) {
    const l = Number(ltvIn), base = [row.salePrice, row.appraisedValue].filter(v => v > 0);
    if (!(l > 0 && l <= 150)) return { error: 'Current LTV must be a percent between 0 and 150, like 80.' };
    if (!base.length) return { error: 'Enter the sale price or appraised value, so the loan amount can be worked out from the LTV.' };
    row.loanAmount = Math.round(Math.min(...base) * l / 100);
  }
  if (!row.loanAmount) return { error: 'Enter the loan amount.' };
  if (!row.closingDate) return { error: 'Enter the closing/signing date.' };
  if (row.fundingDate && row.fundingDate < row.closingDate) return { error: 'The funding date can’t be before the closing/signing date.' };
  // A purchase with no down payment typed: sale price minus loan amount.
  if (row.downPayment == null && row.loanPurpose === 'Purchase' && row.salePrice && row.salePrice >= row.loanAmount) row.downPayment = row.salePrice - row.loanAmount;
  return { row };
}

/* closedloan.save and closedloan.delete. Returns a Response, or null for any other action. */
export async function closedLoansAction(env, ctx, action, payload) {
  if (!/^closedloan\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  const note = (leadId, kind, body, outcome) => env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('N-' + crypto.randomUUID(), leadId, kind, body, outcome || '', by, now);

  /* Delete all closed loans, so a fresh file can be imported. Loans with a payment record are kept (delete
     those payments first to remove them). Leads and their notes are not touched. Without confirm: 'DELETE'
     it only reports what would happen. */
  if (action === 'closedloan.deleteAll') {
    const one = sql => env.DB.prepare(sql).first().then(r => Number(r && r.n) || 0).catch(() => 0);
    const paid = 'SELECT closed_loan_id FROM closed_loan_payments';
    const total = await one('SELECT COUNT(*) AS n FROM closed_loans');
    const kept = await one(`SELECT COUNT(*) AS n FROM closed_loans WHERE id IN (${paid})`);
    const counts = { total, deleting: total - kept, kept };
    if (payload.confirm !== 'DELETE') return json({ ok: true, preview: true, ...counts });
    await env.DB.prepare(`DELETE FROM closed_loans WHERE id NOT IN (${paid})`).run();
    await env.DB.prepare('DELETE FROM loan_borrowers WHERE loan_id NOT IN (SELECT id FROM closed_loans)').run();
    await syncClients(env);
    return json({ ok: true, deleted: counts.deleting, ...counts });
  }
  if (action === 'closedloan.delete') {
    const pay = await env.DB.prepare('SELECT id FROM closed_loan_payments WHERE closed_loan_id = ?').bind(String(payload.id || '')).first().catch(() => null);
    if (pay) return json({ ok: false, error: 'This closed loan has a payment record. Delete the payment in Loan payments first.' }, 400);
    await env.DB.prepare('DELETE FROM closed_loans WHERE id = ?').bind(String(payload.id || '')).run();
    await env.DB.prepare('DELETE FROM loan_borrowers WHERE loan_id = ?').bind(String(payload.id || '')).run();
    await syncClients(env);
    return json({ ok: true });
  }
  /* closedloan.relink { id, leadId } (Dec 30, 2026): move a closed loan that was linked to the wrong contact.
     Notes on both contacts record the move; the new contact becomes Closed / Client. */
  if (action === 'closedloan.relink') {
    const id = String(payload.id || '').slice(0, 40), to = String(payload.leadId || '').slice(0, 60);
    const rec = await env.DB.prepare('SELECT id, lead_id FROM closed_loans WHERE id = ?').bind(id).first();
    if (!rec) return json({ ok: false, error: 'That closed loan no longer exists.' }, 404);
    const lead = to ? await env.DB.prepare('SELECT id, status, first_name, last_name, name FROM leads WHERE id = ?').bind(to).first() : null;
    if (!lead) return json({ ok: false, error: 'Pick the contact to link it to.' }, 400);
    if (rec.lead_id === to) return json({ ok: false, error: 'It is already linked to that contact.' }, 400);
    const nm = x => x ? ([x.first_name, x.last_name].filter(Boolean).join(' ') || x.name || x.id) : '';
    const from = rec.lead_id ? await env.DB.prepare('SELECT id, first_name, last_name, name FROM leads WHERE id = ?').bind(rec.lead_id).first() : null;
    const stmts = [env.DB.prepare('UPDATE closed_loans SET lead_id = ?, updated_at = ? WHERE id = ?').bind(to, now, id)];
    stmts.push(env.DB.prepare('DELETE FROM loan_borrowers WHERE loan_id = ? AND lead_id = ?').bind(id, to));   // not also a co-borrower on it
    if (lead.status !== 'Closed') stmts.push(env.DB.prepare("UPDATE leads SET status = 'Closed', updated_at = ? WHERE id = ?").bind(now, to), note(to, 'status', `Stage changed from ${lead.status} to Closed: closed loan ${id} was linked to this contact.`, 'Closed'));
    stmts.push(note(to, 'status', `Closed loan ${id} linked to this contact${from ? ` (moved from ${nm(from)}, ${from.id})` : ''}.`, ''));
    if (from) stmts.push(note(from.id, 'status', `Closed loan ${id} moved to ${nm(lead)} (${to}).`, ''));
    await env.DB.batch(stmts);
    await syncClients(env);
    return json({ ok: true, id, leadId: to, from: from ? from.id : '' });
  }
  if (action !== 'closedloan.save') return json({ ok: false, error: 'Unknown action.' }, 400);

  const d = payload || {};
  const lists = await getDropdowns(env);
  const old = d.id ? await env.DB.prepare('SELECT * FROM closed_loans WHERE id = ?').bind(String(d.id)).first() : null;
  const c = clean(d, lists, old ? Object.fromEntries(FIELDS.map(([k, col]) => [k, old[col]])) : {});
  if (c.error) return json({ ok: false, error: c.error }, 400);
  const r = c.row;
  const id = d.id ? String(d.id) : await nextRecordId(env, 'closed_loans');
  if (r.internalLoanNo) {
    const dup = await env.DB.prepare('SELECT id FROM closed_loans WHERE internal_loan_no = ? AND id <> ?').bind(r.internalLoanNo, id).first();
    if (dup) return json({ ok: false, error: `Internal loan number ${r.internalLoanNo} is already used by another closed loan.` }, 400);
  }
  const stmts = [];

  // Link to a lead: an existing lead, or a new one made from the names given.
  let leadId = text(d.leadId, 60);
  // No contact picked: use the one existing contact with the same first and last name, if there is exactly one.
  if (!leadId) leadId = (await findLeadByName(env, text(d.firstName, 60), text(d.lastName, 80))) || '';
  if (leadId) {
    const lead = await env.DB.prepare('SELECT id, status, transaction_type FROM leads WHERE id = ?').bind(leadId).first();
    if (!lead) return json({ ok: false, error: 'That contact no longer exists. Pick another contact.' }, 400);
    if (lead.status !== 'Closed') {
      stmts.push(env.DB.prepare("UPDATE leads SET status = 'Closed', updated_at = ? WHERE id = ?").bind(now, leadId));
      stmts.push(note(leadId, 'status', `Stage changed from ${lead.status} to Closed after a closed loan was recorded.`, 'Closed'));
    }
    const tt = !lead.transaction_type ? 'Loan' : lead.transaction_type === 'Home' ? 'Both Home and Loans' : null;
    if (tt) stmts.push(env.DB.prepare('UPDATE leads SET transaction_type = ?, updated_at = ? WHERE id = ?').bind(tt, now, leadId));
  } else {
    const first = text(d.firstName, 60), last = text(d.lastName, 80);
    if (!first && !last) return json({ ok: false, error: 'Pick a contact, or enter a first and last name to create one.' }, 400);
    leadId = await nextLeadId(env);
    stmts.push(env.DB.prepare(`INSERT INTO leads (id, name, first_name, last_name, email, phone, intent, source, home, message, status, submitted_at, sample, lead_type, transaction_type, tags, profile, updated_at)
      VALUES (?, ?, ?, ?, '', '', 'info', 'closed-loans', ?, '', 'Closed', ?, 0, 'Buyer', 'Loan', '[]', '{}', ?)`)
      .bind(leadId, [first, last].filter(Boolean).join(' '), first, last, r.address, now, now));
    stmts.push(note(leadId, 'created', 'Created from Closed Loans.', ''));
  }

  stmts.push(env.DB.prepare(`INSERT INTO closed_loans (id, lead_id, ${COLS.join(', ')}, created_by, created_at, updated_at)
    VALUES (?, ?, ${COLS.map(() => '?').join(', ')}, ?, ?, ?)${d.id ? `
    ON CONFLICT(id) DO UPDATE SET lead_id = excluded.lead_id, ${COLS.map(c => `${c} = excluded.${c}`).join(', ')}, updated_at = excluded.updated_at` : ''}`)
    .bind(id, leadId, ...FIELDS.map(([key]) => r[key]), by, now, now));
  if (!d.id) stmts.push(note(leadId, 'status', `Closed loan recorded: ${r.address}, $${r.loanAmount.toLocaleString('en-US')} loan, signed ${r.closingDate}.`, 'Closed'));
  // Co-borrowers: sent as a list only by the closed loan form; an import or older caller leaves them as they are.
  if (Array.isArray(d.coBorrowers)) {
    const seen = new Set([leadId]), list = [];
    for (const x of d.coBorrowers.slice(0, 10)) {
      const lid = text(x && x.leadId, 60); if (!lid || seen.has(lid)) continue; seen.add(lid);
      const rel = BORROWER_RELATIONS.includes(x.relationship) ? x.relationship : 'Other';
      const ok = await env.DB.prepare('SELECT id FROM leads WHERE id = ?').bind(lid).first();
      if (!ok) return json({ ok: false, error: `Co-borrower ${lid} is no longer a contact. Pick another contact.` }, 400);
      list.push([lid, rel]);
    }
    const before = (await env.DB.prepare('SELECT lead_id, relationship FROM loan_borrowers WHERE loan_id = ?').bind(id).all()).results;
    const was = new Map(before.map(b => [b.lead_id, b.relationship || '']));
    stmts.push(env.DB.prepare('DELETE FROM loan_borrowers WHERE loan_id = ?').bind(id));
    for (const [lid, rel] of list) {
      stmts.push(env.DB.prepare('INSERT INTO loan_borrowers (loan_id, lead_id, relationship, created_at) VALUES (?, ?, ?, ?)').bind(id, lid, rel, now));
      if (!was.has(lid)) stmts.push(note(lid, 'status', `Added as co-borrower (${rel}) on closed loan ${id}: ${r.address}, signed ${r.closingDate}.`, ''));
    }
    for (const [lid] of was) if (!seen.has(lid)) stmts.push(note(lid, 'status', `Removed as co-borrower from closed loan ${id}.`, ''));
  }
  await env.DB.batch(stmts);
  // A co-borrower marked Spouse is linked as the main borrower's spouse on both contacts. A contact already
  // married to someone else in the contact list is not changed; the reply says so, so it can be fixed by hand.
  let spouseNote = '';
  const sp = Array.isArray(d.coBorrowers) ? d.coBorrowers.find(x => x && x.relationship === 'Spouse' && text(x.leadId, 60) && text(x.leadId, 60) !== leadId) : null;
  if (sp) {
    const sid = text(sp.leadId, 60);
    const both = (await env.DB.prepare('SELECT id, spouse_id, first_name, last_name, name FROM leads WHERE id IN (?, ?)').bind(leadId, sid).all()).results;
    const me = both.find(x => x.id === leadId), them = both.find(x => x.id === sid);
    const nm = x => [x.first_name, x.last_name].filter(Boolean).join(' ') || x.name || x.id;
    if (me && them && !(me.spouse_id === sid && them.spouse_id === leadId)) {
      const other = me.spouse_id && me.spouse_id !== sid ? me : them.spouse_id && them.spouse_id !== leadId ? them : null;
      if (other) spouseNote = `${nm(other)} is already linked to a different spouse in Contacts, so the spouse link was not changed. Fix it in Contact details if needed.`;
      else {
        const err = await setSpouse(env, leadId, sid, now);
        if (err) spouseNote = 'Spouse not linked: ' + err;
        else await env.DB.batch([note(leadId, 'status', `Linked as spouse of ${nm(them)} (${sid}) from closed loan ${id}.`), note(sid, 'status', `Linked as spouse of ${nm(me)} (${leadId}) from closed loan ${id}.`)]);
      }
    }
  }
  // Other co-borrowers are linked to the main borrower in Contacts → Relationships (a pair already linked keeps its link).
  if (Array.isArray(d.coBorrowers)) {
    const REL = { Partner: 'Partner', Family: 'Relative', Friend: 'Friend', 'Business partner': 'Business partner', Other: 'Other' };
    for (const x of d.coBorrowers) {
      const lid = text(x && x.leadId, 60), rel = REL[x && x.relationship];
      if (lid && rel && lid !== leadId) await linkLeads(env, leadId, lid, rel, by, now, `co-borrowers on closed loan ${id}`, true).catch(() => null);
    }
  }
  await syncClients(env);
  // IDs are fixed once given: a new loan gets the next number, and nothing is renumbered.
  return json({ ok: true, id, leadId, spouseNote });
}
