/**
 * Dropdown lists, maintained in Admin → Dropdowns. Each list is saved in settings as "dropdown:<key>" (a JSON
 * array, in display order). A list that was never saved uses its default: either a fixed list, or for lists
 * that used to be free text (Lender, Company, …) the values already in use.
 *
 * "fixed" lists are checked by the server: a value must be in the list, or be the value the record already has
 * (so removing a value never blocks editing an older record). "open" lists were free text before; the forms
 * offer them as a dropdown, and imports may still bring in other values, which Admin → Dropdowns then shows
 * as "in use but not in the list".
 * "keep" values cannot be removed because the site depends on them (a task is finished when its status is
 * Done; a Cash purchase has no loan; …).
 */

const STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX',
  'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];
const YES_NO = ['Yes', 'No'];
const TERMS = ['30', '25', '20', '15', '10', '40'];
const BUYDOWNS = ['None', '1-0', '2-1', '3-2-1', 'Permanent'];

// key, table, label, fixed (server-checked) or open, default list or the column whose values in use seed it, keep
export const DROPDOWNS = [
  { key: 'task.owner', table: 'Tasks', label: 'Owner', open: true, def: ['Janardhan Vangala', 'Neetha Vangala'], use: ['tasks', 'owner'] },
  { key: 'task.subOwner', table: 'Tasks', label: 'Sub-Owner', open: true, use: ['tasks', 'sub_owner'] },
  { key: 'task.priority', table: 'Tasks', label: 'Priority', def: ['1', '2', '3', '4', '5'], use: ['tasks', 'priority'], note: '1 is the most urgent. The list order is the order tasks sort in.' },
  { key: 'task.status', table: 'Tasks', label: 'Status', def: ['Not started', 'In progress', 'Waiting', 'Done'], keep: ['Done'], use: ['tasks', 'status'], note: 'A task counts as finished when its status is Done.' },
  { key: 'task.category', table: 'Tasks', label: 'Category', def: ['Personal Tasks', 'Loans', 'Homes', 'Both Home and Loan', 'Personal Finances', 'Website Tasks', 'Other'], use: ['tasks', 'category'] },

  { key: 'loan.loanOfficer', table: 'Closed Loans', label: 'Loan Officer', open: true, use: ['closed_loans', 'loan_officer'] },
  { key: 'loan.company', table: 'Closed Loans', label: 'Company', open: true, use: ['closed_loans', 'company'] },
  { key: 'loan.lender', table: 'Closed Loans', label: 'Lender', open: true, use: ['closed_loans', 'lender'] },
  { key: 'loan.state', table: 'Closed Loans', label: 'State', open: true, def: STATES, use: ['closed_loans', 'state'], note: 'Two-letter state codes, like NV.', upper: true, max: 2 },
  { key: 'loan.occupancy', table: 'Closed Loans', label: 'Occupancy Type', def: ['Primary Residence', 'Second Home', 'Investment Property'], use: ['closed_loans', 'occupancy'] },
  { key: 'loan.structure', table: 'Closed Loans', label: 'House Structure', def: ['Single Family', 'Townhouse', 'Condo', 'PUD', '2-4 Unit', 'Manufactured', 'Other'], use: ['closed_loans', 'structure'] },
  { key: 'loan.newConstruction', table: 'Closed Loans', label: 'New Construction', def: YES_NO, keep: YES_NO, use: ['closed_loans', 'new_construction'] },
  { key: 'loan.loanType', table: 'Closed Loans', label: 'Loan Type', def: ['Conventional', 'FHA', 'VA', 'USDA', 'Jumbo', 'Non-QM', 'DSCR', 'HELOC', 'Other'], use: ['closed_loans', 'loan_type'] },
  { key: 'loan.loanPurpose', table: 'Closed Loans', label: 'Loan Purpose', def: ['Purchase', 'Rate/Term Refinance', 'Cash-Out Refinance', 'Streamline Refinance', 'Construction', 'Other'], keep: ['Purchase'], use: ['closed_loans', 'loan_purpose'], note: 'For a Purchase, the down payment is worked out from the sale price.' },
  { key: 'loan.loanTerm', table: 'Closed Loans', label: 'Loan Term (years)', open: true, def: TERMS, use: ['closed_loans', 'loan_term'], numeric: true, note: 'Whole years, 1 to 50.' },
  { key: 'loan.rateType', table: 'Closed Loans', label: 'Fixed/ARM', def: ['Fixed', 'ARM'], use: ['closed_loans', 'rate_type'] },
  { key: 'loan.buydown', table: 'Closed Loans', label: 'Buydown Type', open: true, def: BUYDOWNS, use: ['closed_loans', 'buydown'], note: 'Write steps as 2-1, 3-2-1, 1-0 so the 1st/2nd/3rd-year rates can be worked out.' },
  { key: 'loan.channel', table: 'Closed Loans', label: 'NDC/Broker/Loan Factory', def: ['NDC', 'Broker', 'Loan Factory'], use: ['closed_loans', 'channel'] },
  { key: 'loan.compPaid', table: 'Closed Loans', label: 'BPC/LPC Paid', def: ['Borrower Paid Comp', 'Lender Comp'], use: ['closed_loans', 'comp_paid'] },
  { key: 'loan.appraisalWaiver', table: 'Closed Loans', label: 'Appraisal Waiver', def: YES_NO, keep: YES_NO, use: ['closed_loans', 'appraisal_waiver'] },

  { key: 'home.newConstruction', table: 'Closed Homes', label: 'New Construction', def: YES_NO, keep: YES_NO, use: ['closed_homes', 'new_construction'] },
  { key: 'home.financing', table: 'Closed Homes', label: 'Cash/Loan/Assumable', def: ['Cash', 'Loan', 'Assumable'], keep: ['Cash'], use: ['closed_homes', 'financing'], note: 'A Cash purchase has no loan, so its loan details are cleared.' },
  { key: 'home.buydown', table: 'Closed Homes', label: 'Buydown', open: true, def: BUYDOWNS, use: ['closed_homes', 'buydown'] },
  { key: 'home.loanTerm', table: 'Closed Homes', label: 'Loan Term (years)', open: true, def: TERMS, use: ['closed_homes', 'loan_term'], numeric: true, note: 'Whole years, 1 to 50.' },
  { key: 'home.rateType', table: 'Closed Homes', label: 'Fixed/ARM', def: ['Fixed', 'ARM'], use: ['closed_homes', 'rate_type'] },
  { key: 'home.lender', table: 'Closed Homes', label: 'Lender', open: true, use: ['closed_homes', 'lender'] },

  { key: 'showing.reject', table: 'Showings', label: 'Reason a home was rejected', def: ['Price', 'Location', 'Layout', 'Condition', 'Size', 'HOA', 'Schools', 'Lot / yard', 'Noise / traffic', 'Sold to someone else', 'Other'], use: ['client_homes', 'reject_reason'], note: 'Why a buyer passed on a home (Contacts → Homes & showings). Buyers pick from the same list when they answer Not for me.' },
  { key: 'contact.relationship', table: 'Contacts', label: 'Relationship', def: ['Partner', 'Parent', 'Child', 'Sibling', 'Grandparent', 'Grandchild', 'Relative', 'Friend', 'Business partner', 'Roommate', 'Other'], use: ['lead_links', 'relationship'], note: 'How two linked contacts are related (Spouse is set in Contact details). Parent and Child, Grandparent and Grandchild, and Employer and Employee read the other way from the other contact; any other value reads the same from both sides.' },

  { key: 'vendor.insuranceType', table: 'Vendors', label: 'Insurance Type', def: ['Home', 'Auto', 'Home & auto', 'Flood', 'Earthquake', 'Umbrella', 'Landlord / rental property', 'Condo / HO-6', 'Builder’s risk', 'Life', 'Commercial', 'Other'], use: ['vendor_contacts', 'specialty'], where: "kind = 'insurance'" },
  { key: 'vendor.contractorType', table: 'Vendors', label: 'Contractor Type', def: ['General contractor', 'Construction', 'Electrical', 'Plumbing', 'HVAC', 'Roofing', 'Flooring', 'Painting', 'Kitchen & bath remodeling', 'Windows & doors', 'Concrete & masonry', 'Landscaping', 'Pool & spa', 'Solar', 'Pest control', 'Handyman', 'Home inspector', 'Cleaning', 'Other'], use: ['vendor_contacts', 'specialty'], where: "kind = 'contractor'" },

  { key: 'lost.reason', table: 'Lost Clients', label: 'Why we lost it', def: ['Rate', 'Fees / closing costs', 'Went with another lender', 'Realtor referral elsewhere', 'Credit / qualification', 'Timing', 'Stopped responding', 'Other'], use: ['lost_loans', 'lost_reason'] },
  { key: 'lost.lender', table: 'Lost Clients', label: 'Lender they went with', open: true, use: ['lost_loans', 'lender'] }
];
const BY_KEY = Object.fromEntries(DROPDOWNS.map(d => [d.key, d]));
const PREFIX = 'dropdown:';

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const parse = v => { try { const a = JSON.parse(v); return Array.isArray(a) ? a.map(String) : null; } catch { return null; } };

async function inUse(env, d) {
  const [table, col] = d.use;
  try {
    const rows = (await env.DB.prepare(`SELECT ${col} AS v, COUNT(*) AS n FROM ${table} WHERE ${d.where ? d.where + ' AND ' : ''}${col} IS NOT NULL AND TRIM(CAST(${col} AS TEXT)) <> '' GROUP BY ${col}`).all()).results;
    return rows.map(r => ({ v: String(r.v).trim(), n: Number(r.n) }));
  } catch { return []; }
}
const sortValues = (d, vals) => d.numeric ? vals.sort((a, b) => Number(a) - Number(b)) : vals.sort((a, b) => a.localeCompare(b));

/* Every list (saved, or its default). With withUse, open lists without a default are seeded from values in
   use, and each list also gets the values in use that are not in it. */
export async function getDropdowns(env, withUse = false) {
  const saved = {};
  try {
    for (const r of (await env.DB.prepare('SELECT key, value FROM settings WHERE key LIKE ?').bind(PREFIX + '%').all()).results) {
      const a = parse(r.value); if (a) saved[r.key.slice(PREFIX.length)] = a;
    }
  } catch {}
  const lists = {}, extra = {}, custom = {};
  for (const d of DROPDOWNS) {
    let list = saved[d.key];
    custom[d.key] = !!list;
    const use = withUse || (!list && !d.def) ? await inUse(env, d) : [];
    if (!list) list = d.def ? [...d.def] : sortValues(d, [...new Set(use.map(u => u.v))]);
    lists[d.key] = list;
    if (withUse) {
      const have = new Set(list.map(v => v.toLowerCase()));
      extra[d.key] = use.filter(u => !have.has(u.v.toLowerCase())).map(u => ({ value: u.v, count: u.n }));
    }
  }
  return withUse ? { lists, extra, custom } : lists;
}

/* Admin → Dropdowns: the lists, their descriptions, and what is in use but missing. */
export async function dropdownsState(env) {
  const { lists, extra, custom } = await getDropdowns(env, true);
  return {
    lists, extra, custom,
    meta: DROPDOWNS.map(d => ({ key: d.key, table: d.table, label: d.label, open: !!d.open, keep: d.keep || [], note: d.note || '', numeric: !!d.numeric, upper: !!d.upper, hasDefault: !!d.def }))
  };
}

/* A value for a fixed list: the list's own spelling (any capitalization matches), or the record's current
   value if it is no longer in the list. Returns null when it is neither. */
export function listValue(list, raw, current) {
  const v = String(raw == null ? '' : raw).trim();
  if (!v) return '';
  const hit = (list || []).find(x => x.toLowerCase() === v.toLowerCase());
  if (hit) return hit;
  if (current != null && String(current).trim().toLowerCase() === v.toLowerCase()) return String(current).trim();
  return null;
}

/* dropdown.save { key, values } and dropdown.reset { key }. Admins only (checked by the caller). */
export async function dropdownAction(env, user, action, payload, audit) {
  const d = BY_KEY[String(payload.key || '')];
  if (!d) return json({ ok: false, error: 'That list does not exist.' }, 400);
  const by = user ? user.name : 'Admin', now = new Date().toISOString();
  const before = (await getDropdowns(env))[d.key];
  if (action === 'dropdown.reset') {
    await env.DB.prepare('DELETE FROM settings WHERE key = ?').bind(PREFIX + d.key).run();
    if (audit) await audit(env, by, 'dropdown.reset', d.key, before.join(' | '), '(default)');
    return json({ ok: true });
  }
  const raw = Array.isArray(payload.values) ? payload.values : String(payload.values || '').split('\n');
  const seen = new Set(), values = [];
  for (let v of raw) {
    v = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    if (!v) continue;
    if (d.upper) v = v.toUpperCase();
    if (v.length > (d.max || 120)) return json({ ok: false, error: `"${v.slice(0, 40)}…" is too long.` }, 400);
    if (d.max === 2 && !/^[A-Z]{2}$/.test(v)) return json({ ok: false, error: `"${v}" is not a two-letter state code.` }, 400);
    if (d.numeric && !(/^\d{1,2}$/.test(v) && Number(v) >= 1 && Number(v) <= 50)) return json({ ok: false, error: `"${v}" is not a loan term in whole years (1 to 50).` }, 400);
    if (seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase()); values.push(v);
  }
  if (values.length > 300) return json({ ok: false, error: 'A list can have at most 300 values.' }, 400);
  if (!values.length && !d.open) return json({ ok: false, error: 'This list needs at least one value.' }, 400);
  const missing = (d.keep || []).filter(k => !seen.has(k.toLowerCase()));
  if (missing.length) return json({ ok: false, error: `${missing.join(' and ')} can’t be removed: the site depends on ${missing.length === 1 ? 'it' : 'them'}.` }, 400);
  await env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at')
    .bind(PREFIX + d.key, JSON.stringify(values), by, now).run();
  if (audit) await audit(env, by, 'dropdown.save', d.key, before.join(' | '), values.join(' | '));
  return json({ ok: true, values });
}
