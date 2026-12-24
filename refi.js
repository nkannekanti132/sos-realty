import { buydownRates, currentLtv } from './closed-loans.js';
import { getDropdowns } from './dropdowns.js';
const r3 = v => v == null || v === '' || Number.isNaN(Number(v)) ? '' : +Number(v).toFixed(3);   // rates: up to 3 decimals, no trailing zeros (5.375, 6.5)
/**
 * Refi Opportunities: compares every client's loan with Today's Rates and says who could save by refinancing.
 *
 * Sources, one row per loan:
 *  - Closed Loans (M-…): the real loan data.
 *  - Lost Clients (X-…): loans that closed with another lender. No interest rate on file = "Rate unknown".
 *  - Closed Homes (H-…) bought with a Loan, or an Assumable whose rate is above today's. Without an
 *    "Estimated balance" typed on the home, the loan is estimated from the sale price less the default down
 *    payment in the refi settings. Left out when the same contact has a closed loan (that row is better data).
 *
 * Today's Rates is a small rate sheet kept by hand (later a feed can fill the same table). Every save adds a
 * version, so the history shows how rates moved; the current rate for a product is the latest version whose
 * effective date is today or earlier.
 *
 * Everything here is a planning aid, not underwriting: seasoning and MI flags are reminders, and eligibility
 * is still confirmed on each loan. Admins only.
 */

export const REFI_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS refi_rates (
    id TEXT PRIMARY KEY, loan_type TEXT NOT NULL, term INTEGER NOT NULL, note_rate REAL NOT NULL, points REAL,
    buydown TEXT, year1 REAL, year2 REAL, year3 REAL, year4 REAL, effective_date TEXT NOT NULL, note TEXT,
    created_by TEXT, created_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS refi_rates_product ON refi_rates (loan_type, term, effective_date)',
  // One row per opportunity (ref_id = M-…, X-… or H-…): what was done about it.
  `CREATE TABLE IF NOT EXISTS refi_tracking (
    ref_id TEXT PRIMARY KEY, lead_id TEXT, status TEXT, contacted_on TEXT, rate_at REAL, task_id TEXT, note TEXT,
    updated_by TEXT, updated_at TEXT NOT NULL)`
];
export const REFI_RESET_TABLES = ['refi_rates', 'refi_tracking'];
export const REFI_TRACK_STATUSES = ['Contacted', 'Not interested', 'Refinanced elsewhere'];
export const REFI_STATUSES = ['Hot', 'Warm', 'Watch', 'Not in range', 'Rate unknown', 'No rate on sheet'];
const RATE_LOAN_TYPES = ['Conventional', 'FHA', 'VA', 'USDA', 'Jumbo', 'Non-QM', 'DSCR', 'HELOC', 'Other'];

/* Defaults for the refi settings (Admin → Today's Rates → Settings). Saved in settings under refi_settings. */
export const REFI_DEFAULTS = {
  products: [['Conventional', 30], ['Conventional', 15], ['FHA', 30], ['VA', 30], ['Jumbo', 30], ['DSCR', 30]],
  closingCostMode: 'pct',      // 'pct' of the balance, or 'flat' dollars
  closingCostPct: 2,
  closingCostFlat: 5000,
  hotDrop: 0.75, hotSavings: 200, hotBreakeven: 24,
  warmDrop: 0.5, warmSavings: 100, warmBreakeven: 36,
  watchDrop: 0.25,
  stepUpDays: 60,              // flag a buydown step-up this many days ahead
  contactedHideDays: 90,       // "Refi contacted" hides a row this long
  notInterestedDrop: 0.25,     // "Not interested" comes back once today's rate drops this much more
  streamlineDays: 210,         // FHA / VA / USDA streamline seasoning
  rateTermMonths: 6,           // other rate/term refinances
  cashOutMonths: 12,
  homeDownPct: 10              // Closed Homes with no balance: loan = sale price less this down payment
};

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const text = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
const vegasDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
const round2 = n => Math.round(n * 100) / 100;
const round3 = n => Math.round(n * 1000) / 1000;

/* ---------- Loan math ---------- */
/* Monthly principal and interest. */
export function payment(principal, ratePct, years) {
  if (!(principal > 0) || !(years > 0) || ratePct == null) return null;
  const r = ratePct / 1200, n = years * 12;
  return r ? principal * r / (1 - Math.pow(1 + r, -n)) : principal / n;
}
/* Balance left after k monthly payments. */
export function balanceAfter(principal, ratePct, years, k) {
  if (!(principal > 0) || !(years > 0) || ratePct == null) return null;
  const n = years * 12, m = Math.max(0, Math.min(n, k)), r = ratePct / 1200;
  if (!r) return principal * (1 - m / n);
  const p = payment(principal, ratePct, years);
  return Math.max(0, principal * Math.pow(1 + r, m) - p * (Math.pow(1 + r, m) - 1) / r);
}
const ymd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? [Number(m[1]), Number(m[2]) - 1, Number(m[3])] : null; };
const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
export const addMonths = (s, n) => { const p = ymd(s); if (!p) return ''; const last = new Date(Date.UTC(p[0], p[1] + n + 1, 0)).getUTCDate(); return iso(p[0], p[1] + n, Math.min(p[2], last)); };
export const addDays = (s, n) => { const p = ymd(s); return p ? iso(p[0], p[1], p[2] + n) : ''; };
export const daysBetween = (a, b) => { const x = ymd(a), y = ymd(b); return x && y ? Math.round((Date.UTC(...y) - Date.UTC(...x)) / 864e5) : null; };
/* First payment: the first of the month after the month after funding (funded Mar 15 → first payment May 1). */
export const firstPayment = closeDate => { const p = ymd(closeDate); return p ? iso(p[0], p[1] + 2, 1) : ''; };
/* Payments made by `today` (0 before the first payment). */
export function paymentsMade(closeDate, today) {
  const fp = ymd(firstPayment(closeDate)), t = ymd(today);
  if (!fp || !t) return 0;
  const months = (t[0] - fp[0]) * 12 + (t[1] - fp[1]);
  return months < 0 ? 0 : months + 1;
}

/* ---------- Settings and rate sheet ---------- */
export async function getRefiSettings(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'refi_settings'").first().catch(() => null);
  let saved = {};
  try { saved = row ? JSON.parse(row.value) : {}; } catch { saved = {}; }
  return { ...REFI_DEFAULTS, ...saved };
}

/* Year 1–4 rates for a rate-sheet row: typed overrides win, else note rate minus the buydown. */
export function sheetYears(r) {
  const base = buydownRates(r.noteRate, r.buydown);
  return [r.year1, r.year2, r.year3, r.year4].map((v, i) => (v != null ? Number(v) : base[i]));
}
const rateOut = r => {
  const o = { id: r.id, loanType: r.loan_type, term: Number(r.term), noteRate: Number(r.note_rate), points: r.points != null ? Number(r.points) : null,
    buydown: r.buydown || '', year1: r.year1 != null ? Number(r.year1) : null, year2: r.year2 != null ? Number(r.year2) : null,
    year3: r.year3 != null ? Number(r.year3) : null, year4: r.year4 != null ? Number(r.year4) : null,
    effectiveDate: r.effective_date, note: r.note || '', createdBy: r.created_by || '', createdAt: r.created_at };
  o.years = sheetYears(o);
  return o;
};
export const productKey = (type, term) => `${type} ${term}`;

/* Current rate per product: the latest version effective on or before today. */
export function currentRates(history, today) {
  const cur = new Map();
  for (const r of history) {
    if (r.effectiveDate > today) continue;
    const k = productKey(r.loanType, r.term), c = cur.get(k);
    if (!c || r.effectiveDate > c.effectiveDate || (r.effectiveDate === c.effectiveDate && r.createdAt > c.createdAt)) cur.set(k, r);
  }
  return cur;
}
/* Rate for a loan: same loan type and term; else the same loan type at 30 years. */
function rateFor(cur, type, term) {
  return cur.get(productKey(type, term)) || cur.get(productKey(type, 30)) || null;
}

/* ---------- The opportunity list ---------- */
const DNC = /do\s*not\s*contact|^dnc$/i;
const STREAMLINE = new Set(['FHA', 'VA', 'USDA']);

/**
 * Work out one opportunity. src: { refId, source, leadId, name, loanType, term, noteRate, buydown, loanAmount, balance,
 * balanceEstimated, closeDate, currentValue, miPayment, address, rateType, financing }.
 */
export function evaluate(src, cur, s, today) {
  const o = { ...src, flags: [] };
  const type = src.loanType || 'Conventional', term = src.term || 30;
  o.productType = type; o.productTerm = term;
  if (src.noteRate == null) { o.status = 'Rate unknown'; return o; }
  // Balance: typed, else amortized from the loan amount since closing.
  const k = src.closeDate ? paymentsMade(src.closeDate, today) : 0;
  o.paymentsMade = k;
  if (o.balance == null && src.loanAmount > 0) { o.balance = Math.round(balanceAfter(src.loanAmount, src.noteRate, term, k)); o.balanceEstimated = true; }
  // Buydown: the rate this year and the next step up.
  const yrs = buydownRates(src.noteRate, src.buydown);
  const fp = src.closeDate ? firstPayment(src.closeDate) : '';
  const yearIdx = fp && today >= fp ? Math.floor((k - 1) / 12) : 0;
  o.currentRate = yrs[0] != null && yearIdx < 4 ? yrs[Math.max(0, yearIdx)] : src.noteRate;
  o.inBuydown = yrs[0] != null && yearIdx < 4 && o.currentRate < src.noteRate;
  if (yrs[0] != null && src.loanAmount > 0 && fp) {
    for (let i = Math.max(0, yearIdx) + 1; i < 4; i++) {
      if (yrs[i] > yrs[i - 1]) {
        const date = addMonths(fp, 12 * i), days = daysBetween(today, date);
        if (days != null && days >= 0) {
          const up = payment(src.loanAmount, yrs[i], term) - payment(src.loanAmount, yrs[i - 1], term);
          o.stepUp = { year: i + 1, date, days, rate: yrs[i], increase: Math.round(up) };
          if (days <= s.stepUpDays) o.flags.push({ kind: 'stepup', text: `Year ${i + 1} starts ${date}: rate ${yrs[i]}%, payment up ~$${Math.round(up).toLocaleString('en-US')}/mo` });
        }
        break;
      }
    }
  }
  // Seasoning reminders (never a decision).
  if (src.closeDate) {
    const seasoned = STREAMLINE.has(type) ? addDays(src.closeDate, s.streamlineDays) : addMonths(src.closeDate, s.rateTermMonths);
    if (today < seasoned) o.flags.push({ kind: 'season', text: `${STREAMLINE.has(type) ? 'Streamline' : 'Rate/term'} seasoning from ${seasoned}` });
    const cashOut = addMonths(src.closeDate, s.cashOutMonths);
    if (today < cashOut) o.seasonedCashOut = cashOut;
  }
  // FHA with 80% LTV or less on today's value: a Conventional refi could drop the mortgage insurance.
  if (o.balance != null && src.currentValue > 0) o.ltv = round2(o.balance / src.currentValue * 100);
  else if (src.ltv != null && src.currentValue > 0) o.ltv = src.ltv;
  if (type === 'FHA' && o.ltv != null && o.ltv <= 80) o.flags.push({ kind: 'mi', text: `FHA at ${o.ltv}% LTV: Conventional could drop MI${src.miPayment ? ` ($${Math.round(src.miPayment)}/mo)` : ''}` });
  // Compare with today's rate for the same product.
  const rate = rateFor(cur, type, term);
  if (!rate) { o.status = 'No rate on sheet'; return o; }
  o.todayRate = rate.noteRate; o.todayProduct = productKey(rate.loanType, rate.term); o.todayRateId = rate.id; o.todayYears = rate.years; o.todayBuydown = rate.buydown;
  o.rateDrop = round3(src.noteRate - rate.noteRate);
  if (src.loanAmount > 0 && o.balance > 0) {
    o.currentPI = Math.round(payment(src.loanAmount, src.noteRate, term));
    o.newPI = Math.round(payment(o.balance, rate.noteRate, rate.term));
    o.savings = o.currentPI - o.newPI;
    o.closingCost = Math.round((s.closingCostMode === 'flat' ? Number(s.closingCostFlat) || 0 : o.balance * (Number(s.closingCostPct) || 0) / 100) + o.balance * (rate.points || 0) / 100);
    o.breakeven = o.savings > 0 ? Math.max(0, Math.round(o.closingCost / o.savings)) : null;
  }
  const hit = (drop, save, be) => (o.rateDrop >= drop || (o.savings != null && o.savings >= save)) && (o.breakeven == null ? o.savings == null : o.breakeven <= be) && (o.savings == null || o.savings > 0);
  o.status = o.rateDrop <= 0 && !(o.savings > 0) ? 'Not in range'
    : hit(s.hotDrop, s.hotSavings, s.hotBreakeven) ? 'Hot'
    : hit(s.warmDrop, s.warmSavings, s.warmBreakeven) ? 'Warm'
    : o.rateDrop >= s.watchDrop ? 'Watch' : 'Not in range';
  return o;
}

/* Every loan as a refi source. */
export function refiSources({ loans = [], homes = [], lost = [] }, s) {
  const out = [], withLoan = new Set(loans.map(l => l.lead_id));
  for (const l of loans) out.push({ refId: l.id, source: 'Closed loan', leadId: l.lead_id, loanType: l.loan_type || '', term: l.loan_term != null ? Number(l.loan_term) : null,
    noteRate: l.interest_rate != null ? Number(l.interest_rate) : null, buydown: l.buydown || '', loanAmount: l.loan_amount != null ? Number(l.loan_amount) : null,
    balance: l.outstanding_balance != null ? Number(l.outstanding_balance) : null, closeDate: l.funding_date || l.closing_date || '',
    currentValue: l.current_value != null ? Number(l.current_value) : null, miPayment: l.mi_payment != null ? Number(l.mi_payment) : null,
    ltv: currentLtv({ outstandingBalance: l.outstanding_balance, currentValue: l.current_value, loanAmount: l.loan_amount, salePrice: l.sale_price, appraisedValue: l.appraised_value }),
    address: l.address || '', rateType: l.rate_type || '' });
  for (const l of lost) out.push({ refId: l.id, source: 'Lost client', leadId: l.lead_id, loanType: l.loan_type || '', term: l.loan_term != null ? Number(l.loan_term) : null,
    noteRate: l.interest_rate != null ? Number(l.interest_rate) : null, buydown: l.buydown || '', loanAmount: l.loan_amount != null ? Number(l.loan_amount) : null,
    balance: l.outstanding_balance != null ? Number(l.outstanding_balance) : null, closeDate: l.closing_date || '', lender: l.lender || '',
    currentValue: l.current_value != null ? Number(l.current_value) : null, miPayment: l.mi_payment != null ? Number(l.mi_payment) : null,
    address: l.address || '', rateType: l.rate_type || '' });
  for (const h of homes) {
    if (!['Loan', 'Assumable'].includes(h.financing) || withLoan.has(h.lead_id)) continue;
    const typedBal = h.est_balance != null ? Number(h.est_balance) : null;
    const loanAmount = h.sale_price > 0 ? Math.round(Number(h.sale_price) * (1 - (Number(s.homeDownPct) || 0) / 100)) : null;
    out.push({ refId: h.id, source: 'Closed home', leadId: h.lead_id, loanType: h.loan_type || '', term: h.loan_term != null ? Number(h.loan_term) : null,
      noteRate: h.note_rate != null ? Number(h.note_rate) : null, buydown: h.buydown || '', loanAmount: typedBal != null && !loanAmount ? typedBal : loanAmount,
      balance: typedBal, closeDate: h.close_date || '', address: h.address || '', rateType: h.rate_type || '', financing: h.financing, estimatedLoan: true, lender: h.lender || '' });
  }
  return out;
}

/* Hidden by what was done about it (Contacted, Not interested, Refinanced elsewhere). */
function hiddenBy(t, row, s, today) {
  if (!t || !t.status) return '';
  if (t.status === 'Refinanced elsewhere') return 'Refinanced elsewhere';
  if (t.status === 'Contacted' && t.contacted_on) { const until = addDays(t.contacted_on, s.contactedHideDays); if (today < until) return `Contacted ${t.contacted_on} (back ${until})`; }
  if (t.status === 'Not interested') {
    if (row.todayRate == null || t.rate_at == null || row.todayRate > Number(t.rate_at) - s.notInterestedDrop) return `Not interested (back below ${t.rate_at != null ? round3(Number(t.rate_at) - s.notInterestedDrop) + '%' : 'a lower rate'})`;
  }
  return '';
}

const STATUS_ORDER = Object.fromEntries(REFI_STATUSES.map((x, i) => [x, i]));

/* Read everything and build the list. */
export async function refiCompute(env, today = vegasDay()) {
  const q = sql => env.DB.prepare(sql).all().then(r => r.results || []).catch(() => []);
  const [s, rates, loans, homes, lost, leads, track, tasks] = await Promise.all([
    getRefiSettings(env),
    q('SELECT * FROM refi_rates ORDER BY effective_date DESC, created_at DESC'),
    q('SELECT * FROM closed_loans'), q('SELECT * FROM closed_homes'), q('SELECT * FROM lost_loans'),
    q('SELECT id, name, first_name, last_name, email, phone, tags, archived, status, contact_type FROM leads'),
    q('SELECT * FROM refi_tracking'), q("SELECT id, status, lead_id FROM tasks WHERE task LIKE 'Refi:%'")
  ]);
  const history = rates.map(rateOut), cur = currentRates(history, today);
  const leadBy = new Map(leads.map(l => [l.id, l])), trackBy = new Map(track.map(t => [t.ref_id, t])), taskBy = new Map(tasks.map(t => [t.id, t]));
  const rows = refiSources({ loans, homes, lost }, s).map(src => {
    const o = evaluate(src, cur, s, today), lead = leadBy.get(src.leadId), t = trackBy.get(src.refId);
    let tags = []; try { tags = JSON.parse(lead && lead.tags || '[]'); } catch { tags = []; }
    o.name = lead ? ([lead.first_name, lead.last_name].filter(Boolean).join(' ') || lead.name || lead.email || src.leadId) : 'Contact removed';
    o.email = lead ? lead.email || '' : ''; o.phone = lead ? lead.phone || '' : '';
    o.leadMissing = !lead; o.archived = !!(lead && lead.archived);
    o.dnc = tags.some(x => DNC.test(String(x)));
    if (o.dnc) o.flags.push({ kind: 'dnc', text: 'Do not contact' });
    o.track = t ? { status: t.status || '', contactedOn: t.contacted_on || '', rateAt: t.rate_at != null ? Number(t.rate_at) : null, note: t.note || '', updatedAt: t.updated_at, updatedBy: t.updated_by || '' } : null;
    const task = t && t.task_id ? taskBy.get(t.task_id) : null;
    o.openTaskId = task && task.status !== 'Done' ? task.id : '';
    o.hidden = hiddenBy(t, o, s, today);
    return o;
  }).filter(o => !o.archived && !(o.financing === 'Assumable' && !(o.rateDrop > 0)))
    .sort((a, b) => (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) || ((b.savings ?? -1e9) - (a.savings ?? -1e9)) || ((b.rateDrop ?? -9) - (a.rateDrop ?? -9)));
  const live = rows.filter(r => !r.hidden && !r.dnc);
  const summary = {
    hot: live.filter(r => r.status === 'Hot').length, warm: live.filter(r => r.status === 'Warm').length, watch: live.filter(r => r.status === 'Watch').length,
    stepUps: live.filter(r => r.stepUp && r.stepUp.days <= s.stepUpDays).length,
    stepUpsMonth: live.filter(r => r.stepUp && r.stepUp.date.slice(0, 7) === today.slice(0, 7)).length,
    total: rows.length, hidden: rows.filter(r => r.hidden).length,
    lastRate: history.length ? history.reduce((a, r) => (r.effectiveDate > a ? r.effectiveDate : a), '') : ''
  };
  return { today, settings: s, rates: [...cur.values()], history, rows, summary };
}

export async function refiState(env, isAdmin) {
  if (!isAdmin) return null;
  return refiCompute(env);
}

/* ---------- Actions ---------- */
const num = (v, lo, hi) => { const s = String(v == null ? '' : v).replace(/[%$,\s]/g, ''); if (s === '') return undefined; const n = Number(s); return Number.isFinite(n) && n >= lo && n <= hi ? n : NaN; };

function cleanRate(d, today) {
  const loanType = RATE_LOAN_TYPES.find(x => x.toLowerCase() === text(d.loanType).toLowerCase());
  if (!loanType) return { error: 'Choose a loan type for this rate.' };
  const term = num(d.term, 1, 50);
  if (!Number.isInteger(term)) return { error: 'Term must be a whole number of years, like 30.' };
  const noteRate = num(d.noteRate, 0.001, 20);
  if (!(noteRate > 0)) return { error: 'Today’s rate must be a percent between 0 and 20, like 6.25.' };
  const points = num(d.points, -10, 10);
  if (Number.isNaN(points)) return { error: 'Points must be a number between -10 and 10 (a negative number is a lender credit).' };
  let buydown = text(d.buydown, 30);
  if (/^(none|no|-)?$/i.test(buydown)) buydown = '';
  if (buydown && buydownRates(noteRate, buydown)[0] == null) return { error: 'Buydown must look like 2-1, 3-2-1 or 1-1-1, or be None.' };
  const years = [1, 2, 3, 4].map(i => num(d['year' + i], 0, 20));
  if (years.some(Number.isNaN)) return { error: 'Year 1–4 rates must be percents between 0 and 20, or blank to work them out.' };
  const eff = text(d.effectiveDate) || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eff) || addDays(eff, 0) !== eff) return { error: 'Enter a real effective date.' };
  if (eff > addDays(today, 60)) return { error: 'The effective date is more than 60 days away.' };
  return { row: { loanType, term, noteRate, points: points ?? null, buydown, years: years.map(y => y ?? null), eff, note: text(d.note, 300) } };
}

function cleanSettings(d, cur) {
  const out = { ...cur };
  const fields = { closingCostPct: [0, 10], closingCostFlat: [0, 100000], hotDrop: [0, 5], hotSavings: [0, 10000], hotBreakeven: [1, 240],
    warmDrop: [0, 5], warmSavings: [0, 10000], warmBreakeven: [1, 240], watchDrop: [0, 5], stepUpDays: [1, 365], contactedHideDays: [1, 730],
    notInterestedDrop: [0, 5], streamlineDays: [0, 730], rateTermMonths: [0, 60], cashOutMonths: [0, 60], homeDownPct: [0, 100] };
  for (const [k, [lo, hi]] of Object.entries(fields)) {
    if (!(k in d)) continue;
    const v = num(d[k], lo, hi);
    if (v === undefined || Number.isNaN(v)) return { error: `${k.replace(/([A-Z])/g, ' $1').toLowerCase()} must be a number from ${lo} to ${hi}.` };
    out[k] = v;
  }
  if ('closingCostMode' in d) out.closingCostMode = d.closingCostMode === 'flat' ? 'flat' : 'pct';
  if (out.warmDrop > out.hotDrop || out.warmSavings > out.hotSavings) return { error: 'Warm thresholds should be lower than Hot thresholds.' };
  if (Array.isArray(d.products)) {
    const seen = new Set(), list = [];
    for (const p of d.products) {
      const type = RATE_LOAN_TYPES.find(x => x.toLowerCase() === text(p && p[0]).toLowerCase()), term = Number(p && p[1]);
      if (!type || !Number.isInteger(term) || term < 1 || term > 50 || seen.has(type + term)) continue;
      seen.add(type + term); list.push([type, term]);
    }
    out.products = list.slice(0, 30);
  }
  return { settings: out };
}

const saveSettings = (env, s, by) => env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('refi_settings', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at")
  .bind(JSON.stringify(Object.fromEntries(Object.keys(REFI_DEFAULTS).map(k => [k, s[k]]))), by, new Date().toISOString()).run();

const hotIds = st => new Set(st.rows.filter(r => r.status === 'Hot' && !r.hidden && !r.dnc).map(r => r.refId));
const money = n => '$' + Math.round(n).toLocaleString('en-US');
export function refiSummaryLine(r) {
  if (r.noteRate == null) return 'Rate unknown';
  if (r.todayRate == null) return `${r3(r.noteRate)}% · no ${r.productType} ${r.productTerm}-yr rate on the sheet`;
  return `${r3(r.noteRate)}% → ${r3(r.todayRate)}%${r.savings != null ? `, saves ~${money(r.savings)}/mo` : ''}${r.breakeven != null ? `, break-even ${r.breakeven} mo` : ''}`;
}

/* refi.* actions. Returns a Response, or null for any other action. */
export async function refiAction(env, ctx, action, payload) {
  if (!/^refi\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const p = payload || {}, now = new Date().toISOString(), today = vegasDay(), by = ctx.user ? ctx.user.name || ctx.user.email : 'Admin';

  if (action === 'refi.rate.save') {
    const c = cleanRate(p, today);
    if (c.error) return json({ ok: false, error: c.error }, 400);
    const r = c.row, before = hotIds(await refiCompute(env, today));
    const s = await getRefiSettings(env);
    if (!s.products.some(([t, n]) => t === r.loanType && n === r.term)) { s.products = [...s.products, [r.loanType, r.term]]; await saveSettings(env, s, by); }
    const id = 'R-' + crypto.randomUUID();
    await env.DB.prepare('INSERT INTO refi_rates (id, loan_type, term, note_rate, points, buydown, year1, year2, year3, year4, effective_date, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, r.loanType, r.term, r.noteRate, r.points, r.buydown, ...r.years, r.eff, r.note, by, now).run();
    const after = await refiCompute(env, today);
    const newHot = [...hotIds(after)].filter(x => !before.has(x));
    return json({ ok: true, id, newHot, newHotNoTask: newHot.filter(x => !after.rows.find(r => r.refId === x).openTaskId) });
  }
  if (action === 'refi.rate.delete') {
    await env.DB.prepare('DELETE FROM refi_rates WHERE id = ?').bind(text(p.id, 60)).run();
    return json({ ok: true });
  }
  if (action === 'refi.settings.save') {
    const c = cleanSettings(p, await getRefiSettings(env));
    if (c.error) return json({ ok: false, error: c.error }, 400);
    await saveSettings(env, c.settings, by);
    return json({ ok: true, settings: c.settings });
  }
  if (action === 'refi.settings.reset') {
    await env.DB.prepare("DELETE FROM settings WHERE key = 'refi_settings'").run();
    return json({ ok: true });
  }

  // Contacted / Not interested / Refinanced elsewhere / clear.
  if (action === 'refi.track') {
    const st = await refiCompute(env, today), row = st.rows.find(r => r.refId === text(p.refId, 40));
    if (!row) return json({ ok: false, error: 'That loan is no longer on the list.' }, 404);
    const status = p.status ? REFI_TRACK_STATUSES.find(x => x === p.status) : '';
    if (p.status && !status) return json({ ok: false, error: 'Unknown refi status.' }, 400);
    const old = await env.DB.prepare('SELECT task_id FROM refi_tracking WHERE ref_id = ?').bind(row.refId).first();
    const stmts = [env.DB.prepare(`INSERT INTO refi_tracking (ref_id, lead_id, status, contacted_on, rate_at, task_id, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ref_id) DO UPDATE SET lead_id = excluded.lead_id, status = excluded.status, contacted_on = excluded.contacted_on, rate_at = excluded.rate_at, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at`)
      .bind(row.refId, row.leadId, status, status === 'Contacted' ? today : (row.track && row.track.contactedOn) || null, status === 'Not interested' ? (row.todayRate ?? null) : null, old ? old.task_id : null, text(p.note, 500), by, now)];
    if (status && !row.leadMissing) {
      stmts.push(env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind('N-' + crypto.randomUUID(), row.leadId, 'note', `Refi (${row.refId}): ${status.toLowerCase()}. ${refiSummaryLine(row)}.${p.note ? ' ' + text(p.note, 500) : ''}`, status, by, now));
      if (status === 'Contacted') stmts.push(env.DB.prepare('UPDATE leads SET last_contacted_at = ?, updated_at = ? WHERE id = ?').bind(now, now, row.leadId));
    }
    await env.DB.batch(stmts);
    return json({ ok: true });
  }

  // One Priority 1 task per opportunity, due today, linked to the contact, with the numbers in a running note.
  if (action === 'refi.tasks') {
    const ids = (Array.isArray(p.refIds) ? p.refIds : [p.refId]).map(x => text(x, 40)).filter(Boolean).slice(0, 200);
    if (!ids.length) return json({ ok: false, error: 'Pick at least one client.' }, 400);
    const st = await refiCompute(env, today), lists = await getDropdowns(env).catch(() => ({}));
    const cats = lists['task.category'] || [], pris = lists['task.priority'] || [];
    const category = cats.length && !cats.includes('Loans') ? '' : 'Loans', priority = pris.length && !pris.includes('1') ? pris[0] : '1';
    const stmts = [], made = [], skipped = [];
    for (const id of ids) {
      const r = st.rows.find(x => x.refId === id);
      if (!r || r.leadMissing) { skipped.push({ refId: id, why: 'not on the list' }); continue; }
      if (r.dnc) { skipped.push({ refId: id, why: 'do not contact' }); continue; }
      if (r.openTaskId) { skipped.push({ refId: id, why: 'already has an open refi task' }); continue; }
      const tid = 'T-' + crypto.randomUUID(), line = refiSummaryLine(r);
      const lines = [line, r.todayProduct ? `Today’s ${r.todayProduct}-yr rate ${r3(r.todayRate)}% (${r.todayBuydown ? r.todayBuydown + ' buydown: years 1–4 ' + r.todayYears.map(r3).join('% / ') + '%' : 'no buydown'}).` : '',
        r.balance != null ? `Balance ${r.balanceEstimated ? '~' : ''}${money(r.balance)}${r.balanceEstimated ? ' (estimated)' : ''}; P&I ${r.currentPI != null ? money(r.currentPI) : '—'} → ${r.newPI != null ? money(r.newPI) : '—'}; est. closing costs ${r.closingCost != null ? money(r.closingCost) : '—'}.` : '',
        ...r.flags.filter(f => f.kind !== 'dnc').map(f => f.text + '.'), `Source: ${r.source} ${r.refId}${r.address ? ', ' + r.address : ''}. Planning estimate, not underwriting.`].filter(Boolean);
      const notes = JSON.stringify([{ id: 'TN-' + crypto.randomUUID(), text: lines.join('\n'), at: now, by }]);
      stmts.push(env.DB.prepare(`INSERT INTO tasks (id, task, owner, sub_owner, priority, frequency, status, due_date, category, lead_id, description, running_notes, created_at, updated_at)
        VALUES (?, ?, ?, '', ?, 'One-time', 'Not started', ?, ?, ?, ?, ?, ?, ?)`)
        .bind(tid, `Refi: ${r.name} (${r.status}) — ${line}`.slice(0, 500), text(p.owner, 80) || by, priority, today, category, r.leadId, `Call ${r.name} about refinancing. ${line}.`, notes, now, now));
      stmts.push(env.DB.prepare(`INSERT INTO refi_tracking (ref_id, lead_id, status, task_id, updated_by, updated_at) VALUES (?, ?, '', ?, ?, ?)
        ON CONFLICT(ref_id) DO UPDATE SET task_id = excluded.task_id, updated_by = excluded.updated_by, updated_at = excluded.updated_at`).bind(r.refId, r.leadId, tid, by, now));
      stmts.push(env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind('N-' + crypto.randomUUID(), r.leadId, 'task', `Refi task created (${r.status}): ${line}.`, '', by, now));
      made.push({ refId: r.refId, taskId: tid, name: r.name });
    }
    if (stmts.length) await env.DB.batch(stmts);
    return json({ ok: true, made, skipped });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
