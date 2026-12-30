import { addColumn } from './db-columns.js';
import { nextLeadId, syncClients, findLeadByName } from './crm.js';
import { nextRecordId } from './record-ids.js';
import { getDropdowns, listValue } from './dropdowns.js';
import { buydownRates, LOAN_TYPES } from './closed-loans.js';
/**
 * Closed Homes: one row per closed transaction, linked to a lead by the lead's
 * unique ID (leads.id). First and last name are always read from the linked
 * lead, so a name fixed on the lead is fixed here too. Admins only.
 */

export const CLOSED_SIDES = ['Buyer', 'Seller', 'Both'];
export const CLOSED_FINANCING = ['Cash', 'Loan', 'Assumable'];
export const CLOSED_RATE_TYPES = ['Fixed', 'ARM'];

export const CLOSED_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS closed_homes (
    id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, side TEXT, new_construction TEXT, builder TEXT, sale_price INTEGER, address TEXT,
    financing TEXT, note_rate REAL, buydown TEXT, loan_term INTEGER, rate_type TEXT, lender TEXT, close_date TEXT,
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS closed_homes_lead ON closed_homes (lead_id)'
];
export const CLOSED_RESET_TABLES = ['closed_homes'];

/* Columns added after the table was first made. */
export async function closedMigrate(env) {
  const cols = (await env.DB.prepare('PRAGMA table_info(closed_homes)').all()).results.map(c => c.name);
  if (cols.length && !cols.includes('new_construction')) await addColumn(env, 'ALTER TABLE closed_homes ADD COLUMN new_construction TEXT');
  // Refi Opportunities (Dec 2026): the loan type and an estimated balance, both optional, so a home's refi
  // numbers can use real figures instead of the defaults.
  if (cols.length && !cols.includes('loan_type')) await addColumn(env, 'ALTER TABLE closed_homes ADD COLUMN loan_type TEXT');
  if (cols.length && !cols.includes('est_balance')) await addColumn(env, 'ALTER TABLE closed_homes ADD COLUMN est_balance INTEGER');
}

const text = (v, max = 200) => String(v == null ? '' : v).trim().slice(0, max);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const realDate = s => { const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };

const closedOut = r => ({
  id: r.id, leadId: r.lead_id,
  firstName: r.first_name != null ? r.first_name : '', lastName: r.last_name != null ? r.last_name : '',
  leadName: r.lead_name || '', leadEmail: r.lead_email || '', leadMissing: r.lead_exists == null,
  side: r.side || '', newConstruction: r.new_construction || '', builder: r.builder || '', salePrice: r.sale_price != null ? Number(r.sale_price) : null, address: r.address || '',
  financing: r.financing || '', noteRate: r.note_rate != null ? Number(r.note_rate) : null, buydown: r.buydown || '',
  loanTerm: r.loan_term != null ? Number(r.loan_term) : null, rateType: r.rate_type || '', lender: r.lender || '',
  loanType: r.loan_type || '', estBalance: r.est_balance != null ? Number(r.est_balance) : null,
  closeDate: r.close_date || '', year: r.close_date ? Number(String(r.close_date).slice(0, 4)) : null, updatedAt: r.updated_at,
  // 1st–4th year rates: note rate minus the buydown for each year (worked out, not stored).
  ...(([rate1, rate2, rate3, rate4]) => ({ rate1, rate2, rate3, rate4 }))(buydownRates(r.note_rate, r.buydown))
});

const SELECT = `SELECT c.*, l.id AS lead_exists, l.first_name, l.last_name, l.name AS lead_name, l.email AS lead_email
  FROM closed_homes c LEFT JOIN leads l ON l.id = c.lead_id`;

export async function closedState(env, isAdmin) {
  if (!isAdmin) return [];
  const rows = (await env.DB.prepare(SELECT + ' ORDER BY c.close_date IS NULL, c.close_date DESC, c.created_at DESC').all()).results;
  return rows.map(closedOut);
}

/* Check and clean one closed home. Returns { row } or { error }. */
function clean(d, lists = {}, cur = {}) {
  // From Import every column is optional: a blank or unreadable value is left empty instead of failing the row.
  // Added or edited by hand, address, sale price, Cash/Loan/Assumable and close date are required.
  const imported = d.imported === true || d.imported === 'true';
  const pick = (list, v) => list.find(x => x.toLowerCase() === String(v == null ? '' : v).trim().toLowerCase()) || '';
  // Buyer/Seller is no longer shown; a value sent (old imports) is kept, otherwise the saved one stays.
  const side = d.side == null ? null : pick(CLOSED_SIDES, d.side);
  // Dropdown values come from Admin → Dropdowns; the value a home already has stays allowed.
  const fromList = (key, def, field) => listValue(lists[key] || def, d[field], cur[field]) || '';
  const financing = fromList('home.financing', CLOSED_FINANCING, 'financing');
  if (!financing && !imported) return { error: 'Choose Cash, Loan or Assumable from the list.' };
  const address = text(d.address, 200);
  if (!address && !imported) return { error: 'Enter the property address.' };
  const ncRaw = String(d.newConstruction == null ? '' : d.newConstruction).trim();
  const newConstruction = fromList('home.newConstruction', ['Yes', 'No'], 'newConstruction');
  if (ncRaw && !newConstruction && !imported) return { error: 'Choose a new construction value from the list.' };
  const priceRaw = String(d.salePrice == null ? '' : d.salePrice).replace(/[$,\s]/g, '');
  let salePrice = null;
  if (/^\d{4,9}(\.\d{1,2})?$/.test(priceRaw)) salePrice = Math.round(Number(priceRaw));
  else if (!imported) return { error: 'Sale price must be a whole dollar amount, like 545000.' };
  const closeRaw = String(d.closeDate || '').trim();
  const maxDate = new Date(Date.now() + 366 * 86400000).toISOString().slice(0, 10);
  let close = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(closeRaw) && realDate(closeRaw) && closeRaw >= '1990-01-01' && closeRaw <= maxDate) close = closeRaw;
  else if (!imported) return { error: closeRaw > maxDate ? 'The close date is more than a year away.' : 'Enter a real close date.' };
  let rate = null, term = null, rateType = '', buydown = text(d.buydown, 60), lender = text(d.lender, 120);
  const rateRaw = String(d.noteRate == null ? '' : d.noteRate).replace('%', '').trim();
  if (rateRaw) {
    if (/^\d{1,2}(\.\d{1,3})?$/.test(rateRaw) && Number(rateRaw) > 0 && Number(rateRaw) <= 20) rate = Number(rateRaw);
    else if (!imported) return { error: 'Note rate must be a percent between 0 and 20, like 6.125.' };
  }
  const termRaw = String(d.loanTerm == null ? '' : d.loanTerm).trim();
  if (termRaw) {
    if (/^\d{1,2}$/.test(termRaw) && Number(termRaw) >= 1 && Number(termRaw) <= 50) term = Number(termRaw);
    else if (!imported) return { error: 'Loan term must be a whole number of years, 1 to 50.' };
  }
  if (d.rateType) {
    rateType = fromList('home.rateType', CLOSED_RATE_TYPES, 'rateType');
    if (!rateType && !imported) return { error: 'Choose Fixed or ARM.' };
  }
  // Loan type and estimated balance (for Refi Opportunities). Sent only by the Closed Homes form; otherwise the saved values stay.
  let loanType = null, estBalance = null;
  if ('loanType' in d) {
    // Same list as Closed Loans (Admin → Dropdowns → Loan Type).
    loanType = listValue(lists['loan.loanType'] || LOAN_TYPES, d.loanType, cur.loanType) || '';
    if (text(d.loanType) && !loanType && !imported) return { error: 'Choose a loan type from the list.' };
  }
  if ('estBalance' in d) {
    const b = String(d.estBalance == null ? '' : d.estBalance).replace(/[$,\s]/g, '');
    if (b && !/^\d{1,9}(\.\d{1,2})?$/.test(b)) { if (!imported) return { error: 'Estimated balance must be a dollar amount, like 410000.' }; }
    else estBalance = b ? Math.round(Number(b)) : '';
  }
  // A cash purchase has no loan, so loan details are cleared.
  if (financing === 'Cash') { rate = null; term = null; rateType = ''; buydown = ''; lender = ''; loanType = ''; estBalance = ''; }
  return { row: { side, newConstruction, builder: text(d.builder, 120), salePrice, address, financing, rate, buydown, term, rateType, lender, close, loanType, estBalance } };
}

const typeForSide = side => side === 'Seller' ? 'Seller' : side === 'Both' ? 'Buyer & seller' : 'Buyer';

/* closed.save and closed.delete. Returns a Response, or null for any other action. */
export async function closedAction(env, ctx, action, payload) {
  if (!/^closed\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  const note = (leadId, kind, body, outcome) => env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('N-' + crypto.randomUUID(), leadId, kind, body, outcome || '', by, now);

  if (action === 'closed.delete') {
    const pay = await env.DB.prepare('SELECT id FROM closed_home_payments WHERE closed_home_id = ?').bind(String(payload.id || '')).first().catch(() => null);
    if (pay) return json({ ok: false, error: 'This closed home has a payment record. Delete the payment in Closed home payments first.' }, 400);
    await env.DB.prepare('DELETE FROM closed_homes WHERE id = ?').bind(String(payload.id || '')).run();
    await syncClients(env);
    return json({ ok: true });
  }
  /* closed.relink { id, leadId } (Dec 30, 2026): move a closed home that was linked to the wrong contact.
     Notes on both contacts record the move; the new contact becomes Closed / Client. */
  if (action === 'closed.relink') {
    const id = String(payload.id || '').slice(0, 40), to = String(payload.leadId || '').slice(0, 60);
    const rec = await env.DB.prepare('SELECT id, lead_id FROM closed_homes WHERE id = ?').bind(id).first();
    if (!rec) return json({ ok: false, error: 'That closed home no longer exists.' }, 404);
    const lead = to ? await env.DB.prepare('SELECT id, status, first_name, last_name, name FROM leads WHERE id = ?').bind(to).first() : null;
    if (!lead) return json({ ok: false, error: 'Pick the contact to link it to.' }, 400);
    if (rec.lead_id === to) return json({ ok: false, error: 'It is already linked to that contact.' }, 400);
    const nm = x => x ? ([x.first_name, x.last_name].filter(Boolean).join(' ') || x.name || x.id) : '';
    const from = rec.lead_id ? await env.DB.prepare('SELECT id, first_name, last_name, name FROM leads WHERE id = ?').bind(rec.lead_id).first() : null;
    const stmts = [env.DB.prepare('UPDATE closed_homes SET lead_id = ?, updated_at = ? WHERE id = ?').bind(to, now, id)];
    if (lead.status !== 'Closed') stmts.push(env.DB.prepare("UPDATE leads SET status = 'Closed', updated_at = ? WHERE id = ?").bind(now, to), note(to, 'status', `Stage changed from ${lead.status} to Closed: closed home ${id} was linked to this contact.`, 'Closed'));
    stmts.push(note(to, 'status', `Closed home ${id} linked to this contact${from ? ` (moved from ${nm(from)}, ${from.id})` : ''}.`, ''));
    if (from) stmts.push(note(from.id, 'status', `Closed home ${id} moved to ${nm(lead)} (${to}).`, ''));
    await env.DB.batch(stmts);
    await syncClients(env);
    return json({ ok: true, id, leadId: to, from: from ? from.id : '' });
  }
  if (action !== 'closed.save') return json({ ok: false, error: 'Unknown action.' }, 400);

  const d = payload || {};
  const lists = await getDropdowns(env);
  const old = d.id ? await env.DB.prepare('SELECT financing, new_construction, rate_type, loan_type FROM closed_homes WHERE id = ?').bind(String(d.id)).first() : null;
  const c = clean(d, lists, old ? { financing: old.financing, newConstruction: old.new_construction, rateType: old.rate_type, loanType: old.loan_type } : {});
  if (c.error) return json({ ok: false, error: c.error }, 400);
  const r = c.row;
  const stmts = [];

  // Link to a lead: an existing lead, or a new one made from the names given.
  let leadId = text(d.leadId, 60);
  // No contact picked: use the one existing contact with the same first and last name, if there is exactly one.
  if (!leadId) leadId = (await findLeadByName(env, text(d.firstName, 60), text(d.lastName, 80))) || '';
  if (leadId) {
    const lead = await env.DB.prepare('SELECT id, status FROM leads WHERE id = ?').bind(leadId).first();
    if (!lead) return json({ ok: false, error: 'That contact no longer exists. Pick another contact.' }, 400);
    if (lead.status !== 'Closed') {
      stmts.push(env.DB.prepare("UPDATE leads SET status = 'Closed', updated_at = ? WHERE id = ?").bind(now, leadId));
      stmts.push(note(leadId, 'status', `Stage changed from ${lead.status} to Closed after a closed home was recorded.`, 'Closed'));
    }
  } else {
    const first = text(d.firstName, 60), last = text(d.lastName, 80);
    if (!first && !last) return json({ ok: false, error: 'Pick a contact, or enter a first and last name to create one.' }, 400);
    leadId = await nextLeadId(env);
    stmts.push(env.DB.prepare(`INSERT INTO leads (id, name, first_name, last_name, email, phone, intent, source, home, message, status, submitted_at, sample, lead_type, tags, profile, updated_at)
      VALUES (?, ?, ?, ?, '', '', 'info', 'closed-homes', ?, '', 'Closed', ?, 0, ?, '[]', '{}', ?)`)
      .bind(leadId, [first, last].filter(Boolean).join(' '), first, last, r.address, now, typeForSide(r.side), now));
    stmts.push(note(leadId, 'created', 'Created from Closed Homes.', ''));
  }

  const id = d.id ? String(d.id) : await nextRecordId(env, 'closed_homes');
  // loan_type / est_balance: null = not sent (keep the saved value), '' = cleared.
  const keepOr = v => (v === null ? null : v === '' ? null : v), sent = v => (v === null ? 0 : 1);
  stmts.push(env.DB.prepare(`INSERT INTO closed_homes (id, lead_id, side, new_construction, builder, sale_price, address, financing, note_rate, buydown, loan_term, rate_type, lender, close_date, loan_type, est_balance, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)${d.id ? `
    ON CONFLICT(id) DO UPDATE SET lead_id = excluded.lead_id, side = COALESCE(excluded.side, closed_homes.side), new_construction = excluded.new_construction, builder = excluded.builder, sale_price = excluded.sale_price,
      address = excluded.address, financing = excluded.financing, note_rate = excluded.note_rate, buydown = excluded.buydown, loan_term = excluded.loan_term,
      rate_type = excluded.rate_type, lender = excluded.lender, close_date = excluded.close_date,
      loan_type = CASE WHEN ${sent(r.loanType)} = 1 THEN excluded.loan_type ELSE closed_homes.loan_type END,
      est_balance = CASE WHEN ${sent(r.estBalance)} = 1 THEN excluded.est_balance ELSE closed_homes.est_balance END, updated_at = excluded.updated_at` : ''}`)
    .bind(id, leadId, r.side, r.newConstruction, r.builder, r.salePrice, r.address, r.financing, r.rate, r.buydown, r.term, r.rateType, r.lender, r.close, keepOr(r.loanType), keepOr(r.estBalance), by, now, now));
  if (!d.id) stmts.push(note(leadId, 'status', `Closed home recorded: ${[r.address || 'address not given', r.salePrice != null ? '$' + r.salePrice.toLocaleString('en-US') : '', r.close ? 'closed ' + r.close : ''].filter(Boolean).join(', ')}.`, 'Closed'));
  await env.DB.batch(stmts);
  await syncClients(env);
  return json({ ok: true, id, leadId });
}
