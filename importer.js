/**
 * Bulk import for Closed Homes, Closed Home Payments, Closed Loans, Closed Loan Payments, Tasks and Realtor Partners.
 *
 * The browser reads the CSV or Excel file, maps its columns, and sends the rows here a few at
 * a time. Each row is linked to its lead / closed home / closed loan, matched against existing
 * records (so re-importing an export updates instead of duplicating), and then saved through
 * the same action the admin form uses, so every rule and formula is the same.
 * Admins only.
 */

export const IMPORT_TABLES = ['closed_homes', 'closed_loans', 'home_payments', 'loan_payments', 'tasks', 'realtor_partners'];
export const IMPORT_BATCH = 10;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const low = v => String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' ');
const str = v => String(v == null ? '' : v).trim();

import { partnerState } from './partners.js';

/* One lead from Lead ID, else email, else first + last name. null = make a new lead from the names. */
function findLead(leads, r) {
  if (str(r.leadId)) {
    const l = leads.find(x => x.id === str(r.leadId));
    return l ? { lead: l } : { error: `Contact ID ${str(r.leadId)} was not found.` };
  }
  if (str(r.email)) {
    const hits = leads.filter(x => low(x.email) === low(r.email));
    const live = hits.filter(x => !x.archived);
    if (live.length === 1 || hits.length === 1) return { lead: live[0] || hits[0] };
    if (hits.length > 1) return { error: `More than one contact has the email ${str(r.email)}. Add a Contact ID column.` };
  }
  const f = low(r.firstName), l = low(r.lastName);
  if (!f && !l) return { error: 'Each row needs a Contact ID, or a First Name and Last Name.' };
  const hits = leads.filter(x => low(x.first_name) === f && low(x.last_name) === l);
  const live = hits.filter(x => !x.archived);
  if (live.length === 1) return { lead: live[0] };
  if (live.length > 1 || (!live.length && hits.length > 1)) return { error: `More than one contact is named ${str(r.firstName)} ${str(r.lastName)}. Add a Contact ID column to say which one.` };
  if (hits.length === 1) return { lead: hits[0] };
  return { lead: null };
}

/* A closed home / loan from its ID, else its address (and date or loan number when needed). */
function findParent(list, idKey, r, kind, dateKey) {
  const id = str(r[idKey]);
  if (id) { const p = list.find(x => x.id === id); return p ? { p } : { error: `${kind} ID ${id} was not found.` }; }
  if (kind === 'Closed loan' && str(r.internalLoanNo)) {
    const p = list.find(x => low(x.internal_loan_no) === low(r.internalLoanNo));
    if (p) return { p };
  }
  if (!str(r.address)) return { error: `Each row needs a ${kind} ID or an Address.` };
  let hits = list.filter(x => low(x.address) === low(r.address));
  if (hits.length > 1 && str(r[dateKey])) hits = hits.filter(x => x.date === str(r[dateKey]));
  if (hits.length === 1) return { p: hits[0] };
  if (!hits.length) return { error: `No ${kind.toLowerCase()} was found at ${str(r.address)}.` };
  return { error: `More than one ${kind.toLowerCase()} is at ${str(r.address)}. Add a ${kind} ID column.` };
}

/**
 * payload: { table, rows: [{ row: <file row number>, ...fields }] }
 * run(action, payload) saves one record through the normal mutate path and returns its Response.
 */
export async function importRows(env, ctx, payload, run) {
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const table = String(payload.table || '');
  if (!IMPORT_TABLES.includes(table)) return json({ ok: false, error: 'Unknown table to import into.' }, 400);
  const rows = Array.isArray(payload.rows) ? payload.rows.slice(0, IMPORT_BATCH) : [];
  const q = sql => env.DB.prepare(sql).all().then(r => r.results);
  const leads = table === 'closed_homes' || table === 'closed_loans' || table === 'tasks'
    ? await q('SELECT id, first_name, last_name, name, email, archived FROM leads') : [];
  let homes = [], loans = [], homePays = [], loanPays = [], taskIds = new Set();
  if (table === 'closed_homes') homes = await q('SELECT id, lead_id, address, close_date AS date FROM closed_homes');
  if (table === 'closed_loans') loans = await q('SELECT id, lead_id, address, closing_date AS date, internal_loan_no FROM closed_loans');
  if (table === 'home_payments') { homes = await q('SELECT id, address, close_date AS date FROM closed_homes'); homePays = await q('SELECT id, closed_home_id FROM closed_home_payments'); }
  if (table === 'loan_payments') { loans = await q('SELECT id, address, closing_date AS date, internal_loan_no FROM closed_loans'); loanPays = await q('SELECT id, closed_loan_id FROM closed_loan_payments'); }
  if (table === 'tasks') taskIds = new Set((await q('SELECT id FROM tasks')).map(t => t.id));
  let partners = table === 'realtor_partners' ? await q('SELECT id, name, state FROM realtor_partners') : [];

  const results = [];
  for (const raw of rows) {
    const r = { ...raw }, rowNo = r.row;
    delete r.row;
    const done = (ok, extra) => results.push({ row: rowNo, ok, ...extra });
    try {
      let action, body, updating = false;
      if (table === 'closed_homes' || table === 'closed_loans') {
        const found = findLead(leads, r);
        if (found.error) { done(false, { error: found.error }); continue; }
        body = { ...r };
        delete body.email;
        if (found.lead) { body.leadId = found.lead.id; delete body.firstName; delete body.lastName; } else delete body.leadId;
        if (table === 'closed_homes') {
          action = 'closed.save';
          body.imported = true; // a New Construction value other than Yes or No is left blank
          const same = found.lead && homes.find(h => h.lead_id === found.lead.id && low(h.address) === low(r.address) && h.date === str(r.closeDate));
          if (same) { body.id = same.id; updating = true; }
        } else {
          action = 'closedloan.save';
          body.imported = true; // zip, address, sale price and appraised value may be blank in a file
          const same = (str(r.internalLoanNo) && loans.find(x => low(x.internal_loan_no) === low(r.internalLoanNo)))
            || (found.lead && loans.find(x => x.lead_id === found.lead.id && low(x.address) === low(r.address) && x.date === str(r.closingDate)));
          if (same) { body.id = same.id; updating = true; }
        }
      } else if (table === 'home_payments' || table === 'loan_payments') {
        const isHome = table === 'home_payments';
        const found = isHome ? findParent(homes, 'closedHomeId', r, 'Closed home', 'closeDate') : findParent(loans, 'closedLoanId', r, 'Closed loan', 'closingDate');
        if (found.error) { done(false, { error: found.error }); continue; }
        body = { ...r };
        ['address', 'closeDate', 'closingDate', 'internalLoanNo'].forEach(k => delete body[k]);
        if (isHome) {
          action = 'payment.save'; body.closedHomeId = found.p.id;
          const same = homePays.find(p => p.closed_home_id === found.p.id);
          if (same) { body.id = same.id; updating = true; }
        } else {
          action = 'loanpay.save'; body.closedLoanId = found.p.id;
          const same = loanPays.find(p => p.closed_loan_id === found.p.id);
          if (same) { body.id = same.id; updating = true; }
        }
      } else if (table === 'realtor_partners') {
        // Same name and state = the same partner, so re-importing a list updates it.
        action = 'partner.save';
        body = { ...r };
        delete body.id;
        const st = partnerState(r.state);
        const same = partners.find(p => low(p.name) === low(r.name) && (p.state || '') === st);
        if (same) { body.id = same.id; updating = true; }
      } else {
        action = 'task.save';
        body = { ...r };
        if (str(body.id) && taskIds.has(str(body.id))) updating = true; else delete body.id;
        // One contact per task: a Contact ID, else a Contact name that matches exactly one contact.
        const name = low(body.contact);
        delete body.contact;
        if (str(body.leadId)) {
          if (!leads.some(l => l.id === str(body.leadId))) { done(false, { error: `Contact ID ${str(body.leadId)} was not found.` }); continue; }
        } else if (name) {
          const full = l => low(str(l.name) || [l.first_name, l.last_name].filter(Boolean).join(' '));
          const hits = leads.filter(l => full(l) === name), live = hits.filter(l => !l.archived);
          const pick = live.length === 1 ? live[0] : (!live.length && hits.length === 1 ? hits[0] : null);
          if (!pick) { done(false, { error: hits.length ? `More than one contact is named ${str(r.contact)}. Add a Contact ID column to say which one.` : `No contact is named ${str(r.contact)}. Add them in the CRM first, use a Contact ID, or leave Contact blank.` }); continue; }
          body.leadId = pick.id;
        } else delete body.leadId;
      }
      const res = await run(action, body);
      const data = await res.json().catch(() => ({ ok: false, error: 'The save did not answer.' }));
      if (data.ok === false) { done(false, { error: data.error || 'Not saved.' }); continue; }
      const id = data.id || (data.task && data.task.id) || body.id;
      done(true, { status: updating ? 'updated' : 'added', id });
      // Later rows in this batch see what this one created.
      if (table === 'closed_homes' || table === 'closed_loans') {
        if (data.leadId && !leads.some(l => l.id === data.leadId)) leads.push({ id: data.leadId, first_name: str(r.firstName), last_name: str(r.lastName), email: '', archived: 0 });
        const rec = { id, lead_id: data.leadId || body.leadId, address: str(r.address), date: str(table === 'closed_homes' ? r.closeDate : r.closingDate), internal_loan_no: str(r.internalLoanNo) };
        if (!updating) (table === 'closed_homes' ? homes : loans).push(rec);
      }
      if (table === 'home_payments' && !updating) homePays.push({ id, closed_home_id: body.closedHomeId });
      if (table === 'loan_payments' && !updating) loanPays.push({ id, closed_loan_id: body.closedLoanId });
      if (table === 'tasks') taskIds.add(id);
      if (table === 'realtor_partners' && !updating) partners.push({ id, name: str(r.name), state: partnerState(r.state) });
    } catch (err) {
      done(false, { error: err.message || String(err) });
    }
  }
  return json({ ok: true, results });
}
