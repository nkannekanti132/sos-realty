/**
 * Closed Loan Payments: loan compensation and payment tracking, one row per closed loan.
 * Linked to closed_loans.id; First/Last Name come from the loan's lead, Address and
 * Loan Amount from the closed loan. Only the typed fields are stored; every formula field
 * is worked out each time, matching the Closed Loans Payments spreadsheet:
 *
 *   Net Comp            = Broker/Lender Comp + UW Fee + Lender Credit
 *   Tri Valley Proc Fee = -399 when the channel is Broker, else 0
 *   Admin Fee (W2)      = -10% x (Net Comp + Broker Comp + 3rd Party + Tri Valley Fee) when W2, else 0
 *   Final Compensation  = Net Comp + Broker Comp + 3rd Party + Tri Valley Fee + Admin Fee
 *   Final Reimbursement = Credit Report Fee + Appraisal Fee + VOE + Processing Fee Paid by Borrower
 *   Net %               = 75% for 1099, otherwise 100%
 *   After Tax Amount    = Final Compensation x Net %
 *   Neetha Payment      = After Tax Amount x % of Payment
 *
 * Deductions marked (-) are always stored as negative amounts, whichever sign is typed.
 * Admins only.
 */

export const LP_CHANNELS = ['NDC', 'LF', 'Broker'];
export const LP_EMPLOYMENT = ['W2', '1099', 'LF'];
export const LP_STATUSES = ['Pending', 'Partially Paid', 'Paid', 'On Hold'];

/* [key, column, kind]: plus = amount added, minus = deduction (stored negative). */
const INPUTS = [
  ['channel', 'channel', 'enum', LP_CHANNELS], ['employment', 'employment', 'enum', LP_EMPLOYMENT],
  ['lenderComp', 'lender_comp', 'plus'], ['uwFee', 'uw_fee', 'minus'], ['lenderCredit', 'lender_credit', 'minus'],
  ['brokerComp', 'broker_comp', 'minus'], ['thirdParty', 'third_party', 'minus'],
  ['creditPaidBy', 'credit_paid_by', 'text'], ['appraisalPaidBy', 'appraisal_paid_by', 'text'],
  ['creditReportFee', 'credit_report_fee', 'plus'], ['appraisalFee', 'appraisal_fee', 'plus'], ['voeFee', 'voe_fee', 'plus'],
  ['borrowerProcessingFee', 'borrower_processing_fee', 'plus'],
  ['janaStatus', 'jana_status', 'enum', LP_STATUSES], ['janaComments', 'jana_comments', 'note'],
  ['paymentPct', 'payment_pct', 'pct'],
  ['neethaStatus', 'neetha_status', 'enum', LP_STATUSES], ['neethaDate', 'neetha_date', 'date'], ['neethaComments', 'neetha_comments', 'note']
];
const LABEL = {
  channel: 'NDC/Broker Channel/LF', employment: 'W2/1099/LF', lenderComp: 'Broker/Lender Comp', uwFee: 'UW Fee', lenderCredit: 'Lender Credit',
  brokerComp: 'Broker Comp', thirdParty: '3rd Party Services', creditPaidBy: 'Credit Report Paid By', appraisalPaidBy: 'Appraisal Paid By',
  creditReportFee: 'Credit Report Fee', appraisalFee: 'Appraisal Fee', voeFee: 'VOE', borrowerProcessingFee: 'Processing Fee Paid by Borrower',
  janaStatus: 'Jana Payment Status', paymentPct: '% of Payment', neethaStatus: 'Neetha Payment Status', neethaDate: 'Neetha Pay Date'
};
const MONEY = new Set(['plus', 'minus', 'pct']);

export const LOAN_PAYMENTS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS closed_loan_payments (
    id TEXT PRIMARY KEY, closed_loan_id TEXT NOT NULL UNIQUE,
    ${INPUTS.map(([, col, kind]) => `${col} ${MONEY.has(kind) ? 'REAL' : 'TEXT'}`).join(', ')},
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
];
export const LOAN_PAYMENTS_RESET_TABLES = ['closed_loan_payments'];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
/* Round to cents the way the spreadsheet shows it (2658.945 -> 2658.95). */
export const round2 = x => x == null ? null : Math.round(Number((x * 100).toPrecision(12))) / 100;

/** The spreadsheet's formulas. Takes the typed fields; returns the calculated ones. */
export function loanPaymentCalc(p) {
  const n = v => Number(v) || 0;
  const netComp = n(p.lenderComp) + n(p.uwFee) + n(p.lenderCredit);
  const tvFee = p.channel === 'Broker' ? -399 : 0;
  const adminFee = p.employment === 'W2' ? -1 * (netComp + n(p.brokerComp) + n(p.thirdParty) + tvFee) * 0.10 : 0;
  const finalComp = netComp + n(p.brokerComp) + n(p.thirdParty) + tvFee + adminFee;
  const reimbursement = n(p.creditReportFee) + n(p.appraisalFee) + n(p.voeFee) + n(p.borrowerProcessingFee);
  const netPct = p.employment === '1099' ? 75 : 100;
  const afterTax = finalComp * netPct / 100;
  const neetha = afterTax * n(p.paymentPct) / 100;
  return { netComp: round2(netComp), tvFee, adminFee: round2(adminFee) || 0, finalComp: round2(finalComp), reimbursement: round2(reimbursement),
    netPct, afterTax: round2(afterTax), neethaPayment: round2(neetha) };
}

const out = r => {
  const o = { id: r.id, closedLoanId: r.closed_loan_id, loanMissing: r.loan_exists == null, leadId: r.lead_id || '',
    firstName: r.first_name || '', lastName: r.last_name || '', address: r.address || '', loanAmount: r.loan_amount != null ? Number(r.loan_amount) : null,
    closingDate: r.closing_date || '', updatedAt: r.updated_at };
  for (const [key, col, kind] of INPUTS) o[key] = MONEY.has(kind) ? (r[col] != null ? Number(r[col]) : null) : (r[col] || '');
  return Object.assign(o, loanPaymentCalc(o));
};

export async function loanPaymentsState(env, isAdmin) {
  if (!isAdmin) return [];
  const rows = (await env.DB.prepare(`SELECT p.*, c.id AS loan_exists, c.lead_id, c.address, c.loan_amount, c.closing_date, l.first_name, l.last_name
      FROM closed_loan_payments p LEFT JOIN closed_loans c ON c.id = p.closed_loan_id LEFT JOIN leads l ON l.id = c.lead_id
      ORDER BY c.closing_date DESC, p.created_at DESC`).all()).results;
  return rows.map(out);
}

function clean(d) {
  const row = {};
  for (const [key, , kind, list] of INPUTS) {
    const raw = String(d[key] == null ? '' : d[key]).trim(), name = LABEL[key] || key;
    if (kind === 'text') { row[key] = raw.slice(0, 60); continue; }
    if (kind === 'note') { row[key] = raw.replace(/\r\n/g, '\n').slice(0, 2000); continue; }
    if (!raw) { row[key] = MONEY.has(kind) ? null : ''; continue; }
    if (kind === 'enum') { if (!list.includes(raw)) return { error: `Choose a ${name} from the list.` }; row[key] = raw; continue; }
    if (kind === 'date') {
      const ok = /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw + 'T00:00:00Z')) && new Date(raw + 'T00:00:00Z').toISOString().slice(0, 10) === raw && raw >= '1990-01-01';
      if (!ok) return { error: `Enter a real ${name}.` };
      row[key] = raw; continue;
    }
    const s = raw.replace(/[$,%\s]/g, '').replace(/^\((.*)\)$/, '-$1');
    if (!/^-?\d{1,8}(\.\d{1,2})?$/.test(s) || (kind === 'pct' && !/^\d{1,3}(\.\d{1,3})?$/.test(s))) {
      return { error: kind === 'pct' ? `${name} must be between 0 and 100, like 20.` : `${name} must be a dollar amount, like 399 or 3086.07.` };
    }
    const v = Number(s);
    if (kind === 'pct' && v > 100) return { error: `${name} must be between 0 and 100, like 20.` };
    if (kind === 'plus' && v < 0) return { error: `${name} is an amount added, so it can't be negative.` };
    row[key] = kind === 'minus' ? -Math.abs(v) : v;
  }
  if (!row.channel) return { error: 'Choose the NDC/Broker Channel/LF.' };
  if (!row.employment) return { error: 'Choose W2/1099/LF.' };
  return { row };
}

/* loanpay.save and loanpay.delete. Returns a Response, or null for any other action. */
export async function loanPaymentsAction(env, ctx, action, payload) {
  if (!/^loanpay\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  if (action === 'loanpay.delete') {
    await env.DB.prepare('DELETE FROM closed_loan_payments WHERE id = ?').bind(String(payload.id || '')).run();
    return json({ ok: true });
  }
  if (action !== 'loanpay.save') return json({ ok: false, error: 'Unknown action.' }, 400);
  const d = payload || {};
  const loanId = String(d.closedLoanId || '').trim().slice(0, 60);
  if (!loanId) return json({ ok: false, error: 'Choose the closed loan this payment is for.' }, 400);
  const loan = await env.DB.prepare('SELECT id FROM closed_loans WHERE id = ?').bind(loanId).first();
  if (!loan) return json({ ok: false, error: 'That closed loan no longer exists.' }, 400);
  const id = d.id ? String(d.id) : 'LP-' + crypto.randomUUID().slice(0, 8);
  const taken = await env.DB.prepare('SELECT id FROM closed_loan_payments WHERE closed_loan_id = ? AND id <> ?').bind(loanId, id).first();
  if (taken) return json({ ok: false, error: 'This closed loan already has a payment record. Edit that one instead.' }, 400);
  const c = clean(d);
  if (c.error) return json({ ok: false, error: c.error }, 400);
  const cols = INPUTS.map(f => f[1]);
  await env.DB.prepare(`INSERT INTO closed_loan_payments (id, closed_loan_id, ${cols.join(', ')}, created_by, created_at, updated_at)
      VALUES (?, ?, ${cols.map(() => '?').join(', ')}, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET closed_loan_id = excluded.closed_loan_id, ${cols.map(x => `${x} = excluded.${x}`).join(', ')}, updated_at = excluded.updated_at`)
    .bind(id, loanId, ...INPUTS.map(([key, , kind]) => { const v = c.row[key]; return MONEY.has(kind) ? v : (v || null); }), by, now, now).run();
  return json({ ok: true, id });
}
