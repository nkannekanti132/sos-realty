import { addColumn } from './db-columns.js';
import { getDropdowns, listValue } from './dropdowns.js';
import { notifyAdmins } from './push.js';
/**
 * CRM for SOS Realty: lead records, activity log, tasks linked to leads,
 * site-activity tracking per lead and a simple engagement score.
 *
 * Every read and write here is for admins only. Visitors can still create a
 * lead (contact forms, sign-up); they can never read one back.
 */

// Past client: a client between deals. A new inquiry from them moves them back to New (see captureLead).
export const LEAD_STAGES = ['New', 'Contacted', 'Nurturing', 'Touring', 'Under contract', 'Closed', 'Past client', 'Lost'];
// Contact type is worked out, never typed: a lead with a closed home or closed loan is a Client.
export const CONTACT_TYPES = ['Lead', 'Client'];
// Stages a person rests in between deals. A new website inquiry reopens these.
const RESTING_STAGES = ['Closed', 'Past client', 'Lost'];
export const LEAD_TYPES = ['Buyer', 'Seller', 'Buyer & seller', 'Renter', 'Investor'];
// Transaction type: what the lead needs from us. Blank means not known yet.
export const TRANSACTION_TYPES = ['Home', 'Loan', 'Both Home and Loans'];
const txn = v => TRANSACTION_TYPES.includes(v) ? v : null;
export const NOTE_KINDS = ['note', 'call', 'email', 'text', 'meeting'];
// Kinds the system writes on its own. People cannot log these by hand.
const SYSTEM_KINDS = ['inquiry', 'status', 'task', 'created'];

export const CRM_SCHEMA = [
  /* Account review (Dec 29, 2026): a new website account that looks like an existing contact (same email, phone or
     name) waits here until an admin links it to the contact or says it's someone else. */
  `CREATE TABLE IF NOT EXISTS account_matches (id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, lead_id TEXT NOT NULL,
    match_on TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, decided_by TEXT, decided_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS lead_notes (
    id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, kind TEXT NOT NULL, body TEXT, outcome TEXT,
    created_by TEXT, created_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS lead_notes_lead ON lead_notes (lead_id, created_at)'
];

// Columns added to existing tables. Each is added once, only if missing.
const LEAD_COLUMNS = [
  ['lead_type', 'TEXT'], ['tags', "TEXT NOT NULL DEFAULT '[]'"], ['starred', 'INTEGER NOT NULL DEFAULT 0'],
  ['archived', 'INTEGER NOT NULL DEFAULT 0'], ['assigned_to', 'TEXT'], ['next_follow_up', 'TEXT'],
  ['last_contacted_at', 'TEXT'], ['updated_at', 'TEXT'], ['user_id', 'INTEGER'], ['client_id', 'TEXT'],
  ['profile', "TEXT NOT NULL DEFAULT '{}'"], ['transaction_type', 'TEXT'],
  ['first_name', 'TEXT'], ['last_name', 'TEXT'], ['date_of_birth', 'TEXT'],
  ['referred_by', 'TEXT'], ['referred_by_ref', 'TEXT'], ['credit_score', 'INTEGER'], ['credit_score_date', 'TEXT'],
  ['middle_name', 'TEXT'], ['spouse_id', 'TEXT'],
  ['contact_type', "TEXT NOT NULL DEFAULT 'Lead'"], ['client_since', 'TEXT']
];
// Name is derived: "First Last". Older rows and single full names are split at the first space.
const SPLIT_NAME_SQL = "first_name = TRIM(SUBSTR(TRIM(name), 1, INSTR(TRIM(name) || ' ', ' ') - 1)), last_name = TRIM(SUBSTR(TRIM(name), INSTR(TRIM(name) || ' ', ' ') + 1))";
const NAME_FROM_PARTS_SQL = "name = TRIM(COALESCE(first_name, '') || ' ' || COALESCE(last_name, ''))";

const crmMigratedDbs = new WeakSet();
/* Lead IDs run L-0001, L-0002, … in the order leads were added. The next one is one more than the highest. */
export async function nextLeadId(env) {
  const r = await env.DB.prepare("SELECT MAX(CAST(SUBSTR(id, 3) AS INTEGER)) AS n FROM leads WHERE id GLOB 'L-[0-9]*' AND SUBSTR(id, 3) NOT GLOB '*[^0-9]*'").first();
  return 'L-' + String((Number(r && r.n) || 0) + 1).padStart(4, '0');
}

/* Tables that store a lead's ID, so renumbering keeps every link. */
const LEAD_REFS = [['closed_homes', 'lead_id'], ['closed_loans', 'lead_id'], ['lost_loans', 'lead_id'], ['refi_tracking', 'lead_id'], ['lead_notes', 'lead_id'], ['tasks', 'lead_id'], ['greeting_log', 'lead_id'], ['loan_borrowers', 'lead_id'], ['lead_links', 'a'], ['lead_links', 'b'], ['client_homes', 'lead_id'], ['leads', 'spouse_id'], ['leads', 'referred_by_ref'], ['plan_entries', 'ref']];

/* Same person by name: the first word of the first name and the last word of the last name, lower case,
   letters only ("Purushotham Reddy | Yadavalli" and "Purushotham | Yadavalli" match). */
const nameWords = x => String(x || '').toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, ' ').trim().split(/\s+/).filter(Boolean);
export function nameKey(first, last) {
  const f = nameWords(first), l = nameWords(last);
  return f.length && l.length ? f[0] + '|' + l[l.length - 1] : '';
}
/* The one existing (not archived) contact with this first and last name, or null when there is none or more
   than one (then a new contact is made and shows up under Possible duplicates for review). */
export async function findLeadByName(env, first, last) {
  const k = nameKey(first, last);
  if (!k) return null;
  const rows = (await env.DB.prepare('SELECT id, name, first_name, last_name FROM leads WHERE archived IS NOT 1').all()).results;
  const hits = rows.filter(r => nameKey(r.first_name != null ? r.first_name : splitName(r.name).first, r.last_name != null ? r.last_name : splitName(r.name).last) === k);
  return hits.length === 1 ? hits[0].id : null;
}

/* Merge duplicate contacts into one. Every link (closed homes and loans, lost loans, refi tracking, notes,
   tasks, deleted tasks, greetings, spouse links) moves to the kept contact; its blank details are filled
   from the others; a differing email or phone is saved as a note; then the duplicates are deleted. */
async function mergeLeads(env, keep, gone, by, now) {
  const ids = gone.map(g => g.id), qs = ids.map(() => '?').join(',');
  const set = {}, extra = [];
  const blank = v => v == null || v === '' || v === '[]' || v === '{}';
  for (const c of ['email', 'phone', 'middle_name', 'date_of_birth', 'referred_by', 'referred_by_ref', 'assigned_to', 'user_id', 'client_id', 'lead_type'])
    if (blank(keep[c])) { const g = gone.find(x => !blank(x[c])); if (g) set[c] = g[c]; }
  if (keep.credit_score == null) { const g = gone.find(x => x.credit_score != null); if (g) { set.credit_score = g.credit_score; set.credit_score_date = g.credit_score_date || null; } }
  const follow = [keep, ...gone].map(x => x.next_follow_up).filter(Boolean).sort()[0];
  if (follow && follow !== keep.next_follow_up) set.next_follow_up = follow;
  const tts = [keep, ...gone].map(x => x.transaction_type).filter(Boolean);
  const tt = tts.some(t => t !== tts[0]) || tts.includes('Both Home and Loans') ? 'Both Home and Loans' : tts[0];
  if (tt && tt !== keep.transaction_type) set.transaction_type = tt;
  const tags = [...new Set([keep, ...gone].flatMap(x => { try { return JSON.parse(x.tags || '[]'); } catch { return []; } }))];
  if (tags.length) set.tags = JSON.stringify(tags);
  if (!keep.starred && gone.some(g => g.starred)) set.starred = 1;
  if (blank(keep.spouse_id)) { const g = gone.find(x => x.spouse_id && x.spouse_id !== keep.id && !ids.includes(x.spouse_id)); if (g) set.spouse_id = g.spouse_id; }
  const email = set.email || keep.email, phone = set.phone || keep.phone, digits = p => String(p || '').replace(/\D/g, '').slice(-10);
  for (const g of gone) {
    if (g.email && email && g.email.toLowerCase() !== String(email).toLowerCase()) extra.push(`Other email: ${g.email}`);
    if (g.phone && phone && digits(g.phone) !== digits(phone)) extra.push(`Other phone: ${g.phone}`);
  }
  const stmts = [];
  for (const [t, c] of LEAD_REFS) {
    if (t === 'leads') continue;
    const cols = (await env.DB.prepare(`PRAGMA table_info(${t})`).all()).results.map(x => x.name);
    if (cols.includes(c)) stmts.push(env.DB.prepare(`UPDATE ${t} SET ${c} = ? WHERE ${c} IN (${qs})`).bind(keep.id, ...ids));
  }
  stmts.push(env.DB.prepare(`UPDATE task_trash SET data = json_set(data, '$.lead_id', ?) WHERE json_extract(data, '$.lead_id') IN (${qs})`).bind(keep.id, ...ids));
  // Relationship links: none to itself, and one per pair (the oldest stays).
  stmts.push(env.DB.prepare('DELETE FROM lead_links WHERE a = b'));
  stmts.push(env.DB.prepare('DELETE FROM lead_links WHERE id NOT IN (SELECT MIN(id) FROM lead_links GROUP BY MIN(a, b), MAX(a, b))'));
  // Co-borrower rows now pointing at the kept contact: drop repeats and any where it is also the loan's main borrower.
  stmts.push(env.DB.prepare('DELETE FROM loan_borrowers WHERE lead_id = ? AND (loan_id IN (SELECT id FROM closed_loans WHERE lead_id = ?) OR id NOT IN (SELECT MIN(id) FROM loan_borrowers WHERE lead_id = ? GROUP BY loan_id))').bind(keep.id, keep.id, keep.id));
  stmts.push(env.DB.prepare(`UPDATE leads SET spouse_id = ? WHERE spouse_id IN (${qs}) AND id <> ?`).bind(keep.id, ...ids, keep.id));
  const cols = Object.keys(set);
  stmts.push(env.DB.prepare(`UPDATE leads SET ${cols.map(c => c + ' = ?').join(', ')}${cols.length ? ', ' : ''}updated_at = ? WHERE id = ?`).bind(...cols.map(c => set[c]), now, keep.id));
  stmts.push(env.DB.prepare(`UPDATE leads SET spouse_id = NULL WHERE id = ? AND (spouse_id = ? OR spouse_id IN (${qs}))`).bind(keep.id, keep.id, ...ids));
  const label = g => `${g.id} (${[g.first_name, g.middle_name, g.last_name].filter(Boolean).join(' ') || g.name || g.email || 'no name'})`;
  stmts.push(env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind('N-' + crypto.randomUUID().slice(0, 8), keep.id, 'status', `Merged duplicate contact${gone.length === 1 ? '' : 's'} ${gone.map(label).join(', ')} into this one.${extra.length ? '\n' + extra.join('\n') : ''}`, '', by, now));
  stmts.push(env.DB.prepare(`DELETE FROM leads WHERE id IN (${qs})`).bind(...ids));
  await env.DB.batch(stmts);
  await syncClients(env);
  // A client resting at New or Contacted moves to Closed (Dec 24, 2026: clients rest at Closed, not Past client).
  const k = await env.DB.prepare('SELECT contact_type, status FROM leads WHERE id = ?').bind(keep.id).first();
  if (k && k.contact_type === 'Client' && ['New', 'Contacted'].includes(k.status)) {
    await env.DB.batch([
      env.DB.prepare("UPDATE leads SET status = 'Closed', updated_at = ? WHERE id = ?").bind(now, keep.id),
      env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind('N-' + crypto.randomUUID().slice(0, 8), keep.id, 'status', `Stage changed from ${k.status} to Closed after merging duplicates.`, 'Closed', by, now)
    ]);
  }
  return { filled: cols.filter(c => c !== 'tags'), notes: extra };
}

/* One time (Dec 11, 2026, at the owner's request): renumber every lead L-0001, L-0002, … in the order they
   were added (submitted date, then insert order), updating every table that links to a lead, all in one
   transaction. A marker in settings stops it from running again. */
async function renumberLeadsOnce(env) {
  const ONCE = 'once_lead_ids_sequence_2026_12_11';
  const done = await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(ONCE).first().catch(() => null);
  if (done) return;
  const rows = (await env.DB.prepare('SELECT id FROM leads ORDER BY submitted_at, rowid').all()).results;
  const map = rows.map((r, i) => [r.id, 'L-' + String(i + 1).padStart(4, '0')]).filter(([a, b]) => a !== b);
  const tables = [];
  for (const [t, c] of LEAD_REFS) {
    const cols = (await env.DB.prepare(`PRAGMA table_info(${t})`).all()).results.map(x => x.name);
    if (cols.includes(c)) tables.push([t, c]);
  }
  const stmts = [env.DB.prepare('CREATE TABLE IF NOT EXISTS lead_id_map (old TEXT PRIMARY KEY, new TEXT NOT NULL)'), env.DB.prepare('DELETE FROM lead_id_map')];
  for (const [a, b] of map) stmts.push(env.DB.prepare('INSERT INTO lead_id_map (old, new) VALUES (?, ?)').bind(a, b));
  if (map.length) {
    for (const [t, c] of tables) stmts.push(env.DB.prepare(`UPDATE ${t} SET ${c} = (SELECT new FROM lead_id_map m WHERE m.old = ${t}.${c}) WHERE ${c} IN (SELECT old FROM lead_id_map)`));
    // Two steps so a new ID never clashes with an old one that has not moved yet.
    stmts.push(env.DB.prepare("UPDATE leads SET id = '~' || (SELECT new FROM lead_id_map m WHERE m.old = leads.id) WHERE id IN (SELECT old FROM lead_id_map)"));
    stmts.push(env.DB.prepare("UPDATE leads SET id = SUBSTR(id, 2) WHERE id LIKE '~%'"));
  }
  stmts.push(env.DB.prepare('DROP TABLE lead_id_map'));
  stmts.push(env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
    .bind(ONCE, String(map.length), 'One-time update: lead IDs renumbered L-0001…', new Date().toISOString()));
  await env.DB.batch(stmts);
}

/* Give one lead a new ID, moving every link to it in the same transaction. Returns false when the old ID
   does not exist or the new one is already taken (then nothing changes). */
export async function renameLeadId(env, oldId, newId) {
  const has = await env.DB.prepare('SELECT id FROM leads WHERE id = ?').bind(oldId).first();
  const taken = await env.DB.prepare('SELECT id FROM leads WHERE id = ?').bind(newId).first();
  if (!has || taken) return false;
  const stmts = [env.DB.prepare('UPDATE leads SET id = ? WHERE id = ?').bind(newId, oldId)];
  for (const [t, c] of LEAD_REFS) {
    const cols = (await env.DB.prepare(`PRAGMA table_info(${t})`).all()).results.map(x => x.name);
    if (cols.includes(c)) stmts.push(env.DB.prepare(`UPDATE ${t} SET ${c} = ? WHERE ${c} = ?`).bind(newId, oldId));
  }
  await env.DB.batch(stmts);
  return true;
}

/* One time (Dec 11, 2026, at the owner's request): lead L-0254 becomes L-0000. */
async function renameL0254Once(env) {
  const ONCE = 'once_lead_L0254_to_L0000_2026_12_11';
  const done = await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(ONCE).first().catch(() => null);
  if (done) return;
  const changed = await renameLeadId(env, 'L-0254', 'L-0000');
  await env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
    .bind(ONCE, changed ? 'renamed' : 'L-0254 not found or L-0000 taken', 'One-time update: L-0254 to L-0000', new Date().toISOString()).run();
}

/* Leads and clients share one table. A lead with at least one closed home or closed loan is a Client, and
   Client since is the earliest of those closing dates. Runs at start-up and after any closing is saved or
   deleted, so the flag always matches the closings (a deleted closing turns a client back into a lead). */
/* A household shares its closings: a contact whose spouse has a closing is a Client too (Dec 21, 2026). */
/* Co-borrowers on a closed loan (loan_borrowers) are Clients as well. */
const OWN_CLOSED = 'SELECT lead_id FROM closed_homes WHERE lead_id IS NOT NULL UNION SELECT lead_id FROM closed_loans WHERE lead_id IS NOT NULL UNION SELECT b.lead_id FROM loan_borrowers b JOIN closed_loans c ON c.id = b.loan_id';
const CLOSED_LEAD_IDS = `${OWN_CLOSED} UNION SELECT id FROM leads WHERE spouse_id IN (${OWN_CLOSED})`;
const HOUSE = '(leads.id, leads.spouse_id)';
const FIRST_CLOSE_SQL = `(SELECT MIN(d) FROM (
    SELECT COALESCE(NULLIF(close_date, ''), SUBSTR(created_at, 1, 10)) AS d FROM closed_homes WHERE lead_id IN ${HOUSE}
    UNION ALL SELECT COALESCE(NULLIF(closing_date, ''), NULLIF(funding_date, ''), SUBSTR(created_at, 1, 10)) FROM closed_loans WHERE lead_id IN ${HOUSE}
    UNION ALL SELECT COALESCE(NULLIF(c.closing_date, ''), NULLIF(c.funding_date, ''), SUBSTR(c.created_at, 1, 10)) FROM loan_borrowers b JOIN closed_loans c ON c.id = b.loan_id WHERE b.lead_id IN ${HOUSE}))`;
export async function syncClients(env) {
  await env.DB.batch([
    // The co-borrower table may not exist yet on the first start-up (closed-loans.js makes it too).
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS loan_borrowers (id INTEGER PRIMARY KEY AUTOINCREMENT, loan_id TEXT NOT NULL, lead_id TEXT NOT NULL,
    relationship TEXT, created_at TEXT NOT NULL)`),
    env.DB.prepare(`UPDATE leads SET contact_type = 'Client', client_since = ${FIRST_CLOSE_SQL}
      WHERE id IN (${CLOSED_LEAD_IDS}) AND (contact_type IS NOT 'Client' OR client_since IS NOT ${FIRST_CLOSE_SQL})`),
    env.DB.prepare(`UPDATE leads SET contact_type = 'Lead', client_since = NULL WHERE contact_type IS NOT 'Lead' AND id NOT IN (${CLOSED_LEAD_IDS})`)
  ]);
}

/* One time (Dec 14, 2026, at the owner's request): clients resting at New, Contacted or Closed move to the
   new Past client stage, each with a history note. Clients at Nurturing, Touring or Under contract are left
   alone (they may be on a new deal). A marker in settings stops it from running again. */
async function pastClientsOnce(env) {
  const ONCE = 'once_clients_past_client_2026_12_14';
  const done = await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(ONCE).first().catch(() => null);
  if (done) return;
  const now = new Date().toISOString();
  const where = "contact_type = 'Client' AND status IN ('New', 'Contacted', 'Closed')";
  const n = await env.DB.prepare(`SELECT COUNT(*) AS n FROM leads WHERE ${where}`).first();
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at)
      SELECT 'N-' || lower(hex(randomblob(16))), id, 'status', 'Stage changed from ' || status || ' to Past client (one-time client conversion).', 'Past client', 'Data conversion', ?
      FROM leads WHERE ${where}`).bind(now),
    env.DB.prepare(`UPDATE leads SET status = 'Past client', updated_at = ? WHERE ${where}`).bind(now),
    env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
      .bind(ONCE, String(Number(n && n.n) || 0), 'One-time update: clients moved to Past client', now)
  ]);
}

/* Relationships between contacts other than Spouse (Dec 21, 2026): one row per pair. A row (a, b, relationship)
   means "b is a's <relationship>", so from b's side it reads the other way: Parent and Child swap, as do
   Grandparent/Grandchild and Employer/Employee; every other relationship reads the same from both sides. */
export const LINK_RELATIONS = ['Partner', 'Parent', 'Child', 'Sibling', 'Grandparent', 'Grandchild', 'Relative', 'Friend', 'Business partner', 'Roommate', 'Other'];
const LINK_INVERSE = { Parent: 'Child', Child: 'Parent', Grandparent: 'Grandchild', Grandchild: 'Grandparent', Employer: 'Employee', Employee: 'Employer' };
export const linkInverse = rel => LINK_INVERSE[rel] || rel;
const LINK_SQL = [
  `CREATE TABLE IF NOT EXISTS lead_links (id INTEGER PRIMARY KEY AUTOINCREMENT, a TEXT NOT NULL, b TEXT NOT NULL, relationship TEXT NOT NULL,
    created_by TEXT, created_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS lead_links_a ON lead_links (a)',
  'CREATE INDEX IF NOT EXISTS lead_links_b ON lead_links (b)'
];
const leadName = x => x ? ([x.first_name, x.last_name].filter(Boolean).join(' ') || x.name || x.email || x.id) : '';
/* Link two contacts ("b is a's rel"), replacing any link the pair already had. Returns null, or an error message.
   onlyIfNew: leave a pair that is already linked (or married to each other) alone and return null. */
export async function linkLeads(env, a, b, rel, by, now, why, onlyIfNew) {
  if (!a || !b || a === b) return 'Pick a different contact.';
  const both = (await env.DB.prepare('SELECT id, first_name, last_name, name, email, spouse_id FROM leads WHERE id IN (?, ?)').bind(a, b).all()).results;
  const A = both.find(x => x.id === a), B = both.find(x => x.id === b);
  if (!A || !B) return 'That contact no longer exists.';
  const had = await env.DB.prepare('SELECT id, a, relationship FROM lead_links WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').bind(a, b, b, a).first();
  if (onlyIfNew && (had || A.spouse_id === b)) return null;
  if (had && (had.a === a ? had.relationship : linkInverse(had.relationship)) === rel) return null;
  const note = (lid, body) => env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('N-' + crypto.randomUUID(), lid, 'status', body, '', by, now);
  const tail = why ? ` (${why})` : '';
  await env.DB.batch([
    env.DB.prepare('DELETE FROM lead_links WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').bind(a, b, b, a),
    env.DB.prepare('INSERT INTO lead_links (a, b, relationship, created_by, created_at) VALUES (?, ?, ?, ?, ?)').bind(a, b, rel, by, now),
    note(a, `${had ? 'Relationship changed' : 'Linked'}: ${leadName(B)} (${b}) is their ${rel}${tail}.`),
    note(b, `${had ? 'Relationship changed' : 'Linked'}: ${leadName(A)} (${a}) is their ${linkInverse(rel)}${tail}.`)
  ]);
  return null;
}

/* Referral sources (Dec 21, 2026): who referred a contact. referred_by_ref points at the source's record: a contact
   (L-…), a Realtor partner (RP-…), a CPA (CPA-…), an attorney (ATT-…) or another referral source (RS-…, kept with
   CPAs and attorneys). referred_by keeps the source's name, or a typed name when the source has no record. */
const REF_RE = /^(L|RP|CPA|ATT|RS|CON|INS)-[\w-]{1,40}$/;
const one = async (env, sql, ...b) => { try { return await env.DB.prepare(sql).bind(...b).first(); } catch { return null; } };
const many = async (env, sql, ...b) => { try { return (await env.DB.prepare(sql).bind(...b).all()).results; } catch { return []; } };
export async function referralSource(env, ref) {
  ref = text(ref, 60);
  if (!ref) return { ref: '' };
  if (!REF_RE.test(ref)) return { error: 'Pick who referred them from the list.' };
  const row = ref.startsWith('L-') ? await one(env, 'SELECT id, first_name, last_name, name, email FROM leads WHERE id = ?', ref)
    : ref.startsWith('RP-') ? await one(env, 'SELECT id, name FROM realtor_partners WHERE id = ?', ref)
      : await one(env, 'SELECT id, name FROM vendor_contacts WHERE id = ?', ref);
  if (!row) return { error: 'That referral source no longer exists. Pick another.' };
  return { ref, name: leadName(row) };
}
/* The one contact, Realtor partner, CPA, attorney or referral source with exactly this name, or ''. */
export async function matchReferrer(env, name, notId) {
  const n = text(name, 120).toLowerCase().replace(/\s+/g, ' ');
  if (!n) return '';
  const hits = [
    ...(await many(env, "SELECT id FROM leads WHERE archived IS NOT 1 AND id <> ? AND (lower(trim(coalesce(first_name,'') || ' ' || coalesce(last_name,''))) = ? OR lower(trim(name)) = ?)", notId || '', n, n)),
    ...(await many(env, 'SELECT id FROM realtor_partners WHERE lower(trim(name)) = ?', n)),
    ...(await many(env, 'SELECT id FROM vendor_contacts WHERE lower(trim(name)) = ?', n))
  ].map(r => r.id);
  const u = [...new Set(hits)];
  return u.length === 1 ? u[0] : '';
}
/* Link typed "Referred by" names that match exactly one record (runs at start-up; cheap). */
async function linkTypedReferrers(env) {
  for (const r of await many(env, "SELECT id, referred_by FROM leads WHERE referred_by IS NOT NULL AND trim(referred_by) <> '' AND (referred_by_ref IS NULL OR referred_by_ref = '')")) {
    const ref = await matchReferrer(env, r.referred_by, r.id);
    if (ref) await env.DB.prepare('UPDATE leads SET referred_by_ref = ? WHERE id = ?').bind(ref, r.id).run();
  }
}

export async function crmMigrate(env) {
  if (crmMigratedDbs.has(env.DB)) return;
  for (const s of LINK_SQL) await env.DB.prepare(s).run();
  const have = async table => (await env.DB.prepare(`PRAGMA table_info(${table})`).all()).results.map(c => c.name);
  const leadCols = await have('leads');
  for (const [name, type] of LEAD_COLUMNS) {
    if (!leadCols.includes(name)) await addColumn(env, `ALTER TABLE leads ADD COLUMN ${name} ${type}`);
  }
  const taskCols = await have('tasks');
  if (!taskCols.includes('lead_id')) await addColumn(env, 'ALTER TABLE tasks ADD COLUMN lead_id TEXT');
  // Older rows: fill a lead type from the original form intent.
  await env.DB.prepare("UPDATE leads SET lead_type = CASE WHEN intent IN ('sell','valuation') THEN 'Seller' ELSE 'Buyer' END WHERE lead_type IS NULL").run();
  // Fill first and last name from the old single Name field, once.
  await env.DB.prepare(`UPDATE leads SET ${SPLIT_NAME_SQL} WHERE first_name IS NULL AND last_name IS NULL AND TRIM(COALESCE(name, '')) != ''`).run();
  // One time only (Dec 11, 2026, at the owner's request): set every lead that exists now to Transaction type "Loan".
  // A marker in settings makes sure it never runs again, so leads added later keep what they are given.
  const ONCE = 'once_all_leads_loan_2026_12_11';
  const done = await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(ONCE).first().catch(() => null);
  if (!done) {
    await env.DB.prepare("UPDATE leads SET transaction_type = 'Loan'").run();
    await env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
      .bind(ONCE, 'done', 'One-time update: all leads set to Loan', new Date().toISOString()).run();
  }
  await renumberLeadsOnce(env);
  await renameL0254Once(env);
  // Contact type comes from closings; then the one-time move of resting clients to Past client.
  await syncClients(env);
  await pastClientsOnce(env);
  await linkTypedReferrers(env).catch(() => null);
  crmMigratedDbs.add(env.DB);
}

/* Sample CRM history for the six sample leads, written only on a fresh database. */
export function crmSeed(env, now) {
  const day = n => new Date(Date.parse(now) - n * 86400000).toISOString();
  const date = n => day(-n).slice(0, 10);
  const rows = [
    ['L-1001', { tags: ['VA buyer', 'Hot'], starred: 1, next: date(1), stage: 'Contacted', profile: { priceMax: 650000, beds: 4, areas: 'North Las Vegas, Henderson', timeframe: '0-3 months', financing: 'VA', preApproved: 'Yes' } }],
    ['L-1002', { tags: ['Assumable'], starred: 1, next: date(0), stage: 'Nurturing', profile: { priceMax: 620000, areas: 'Boulder City', timeframe: '0-3 months', financing: 'Assume existing loan', preApproved: 'In progress' } }],
    ['L-1003', { tags: ['Listing lead'], next: date(7), stage: 'New', profile: { areas: 'Henderson', timeframe: '3-6 months' } }],
    ['L-1004', { tags: [], next: date(-2), stage: 'Contacted', profile: { financing: 'Not sure' } }],
    ['L-1005', { tags: ['Relocation'], next: null, stage: 'Touring', profile: { priceMin: 450000, priceMax: 700000, areas: 'Boulder City', timeframe: '3-6 months', preApproved: 'Yes' } }],
    ['L-1006', { tags: ['FHA'], next: date(3), stage: 'New', profile: { financing: 'FHA', preApproved: 'No' } }]
  ];
  const notes = [
    ['N-s1', 'L-1001', 'call', 'Talked about the North Star. Wants a Saturday showing; has a VA certificate.', 'Connected', day(2)],
    ['N-s2', 'L-1002', 'email', 'Sent the assumable loan checklist and servicer contact steps.', 'Sent', day(3)],
    ['N-s3', 'L-1004', 'call', 'Left a voicemail about the equity gap estimate.', 'Left voicemail', day(4)],
    ['N-s4', 'L-1005', 'meeting', 'Toured 3 homes in Boulder City. Liked the single-story layouts.', 'Completed', day(1)]
  ];
  const stmts = rows.map(([id, r]) => env.DB.prepare('UPDATE leads SET tags = ?, starred = ?, next_follow_up = ?, status = ?, profile = ?, updated_at = ? WHERE id = ?')
    .bind(JSON.stringify(r.tags), r.starred || 0, r.next, r.stage, JSON.stringify(r.profile), now, id));
  for (const n of notes) stmts.push(env.DB.prepare('INSERT OR IGNORE INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(n[0], n[1], n[2], n[3], n[4], 'Janardhan Vangala', n[5]));
  for (const n of notes) if (n[2] === 'call' || n[2] === 'meeting' || n[2] === 'email') stmts.push(env.DB.prepare('UPDATE leads SET last_contacted_at = ? WHERE id = ? AND (last_contacted_at IS NULL OR last_contacted_at < ?)').bind(n[5], n[1], n[5]));
  stmts.push(env.DB.prepare(`UPDATE leads SET ${SPLIT_NAME_SQL} WHERE first_name IS NULL AND last_name IS NULL AND TRIM(COALESCE(name, '')) != ''`));
  return stmts;
}

/* ---------- helpers ---------- */
const text = (v, max = 500) => String(v == null ? '' : v).trim().slice(0, max);
const parse = (v, fallback) => { try { const x = JSON.parse(v); return x == null ? fallback : x; } catch { return fallback; } };
const cleanTags = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(',')).map(t => text(t, 40)).filter(Boolean))].slice(0, 20);
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const PROFILE_KEYS = ['priceMin', 'priceMax', 'beds', 'baths', 'areas', 'homeType', 'timeframe', 'financing', 'preApproved', 'lender', 'motivation'];
function cleanProfile(p) {
  const out = {};
  for (const k of PROFILE_KEYS) {
    if (p == null || p[k] == null || p[k] === '') continue;
    out[k] = ['priceMin', 'priceMax', 'beds', 'baths'].includes(k) ? (Number(p[k]) || null) : text(p[k], 200);
    if (out[k] == null) delete out[k];
  }
  return out;
}
export function splitName(full) {
  const s = String(full || '').trim().replace(/\s+/g, ' ');
  const i = s.indexOf(' ');
  return i < 0 ? { first: s, last: '' } : { first: s.slice(0, i), last: s.slice(i + 1) };
}
const joinName = (first, last) => [first, last].map(x => String(x || '').trim()).filter(Boolean).join(' ');
/* Names from a form: separate first/last when given, otherwise split the full name. */
function nameParts(p) {
  if ('firstName' in p || 'lastName' in p) return { first: text(p.firstName, 60), last: text(p.lastName, 80) };
  const s = splitName(text(p.name, 140));
  return { first: s.first.slice(0, 60), last: s.last.slice(0, 80) };
}
/* Date of birth: a real past date, YYYY-MM-DD, no earlier than 1900. Returns '' (clear), the date, or null (invalid). */
function cleanDob(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return null;
  if (s < '1900-01-01' || s > new Date().toISOString().slice(0, 10)) return null;
  return s;
}
/* Credit score (last known): a FICO-range whole number 300-850. Returns '' (clear), the number, or null (invalid). */
function cleanScore(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (!/^\d{3}$/.test(s)) return null;
  const n = Number(s);
  return n >= 300 && n <= 850 ? n : null;
}
/* The date the score was checked: a real date, not in the future. */
function cleanPastDate(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s || s > new Date().toISOString().slice(0, 10) || s < '1990-01-01') return null;
  return s;
}
const typeFromIntent = intent => ['sell', 'valuation'].includes(intent) ? 'Seller' : 'Buyer';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

export function leadOut(r, signal) {
  return {
    id: r.id, firstName: r.first_name != null ? r.first_name : splitName(r.name).first, lastName: r.last_name != null ? r.last_name : splitName(r.name).last,
    name: (r.first_name != null || r.last_name != null) ? joinName(r.first_name, r.last_name) : (r.name || ''), middleName: r.middle_name || '', spouseId: r.spouse_id || '', referredByRef: r.referred_by_ref || '', dateOfBirth: r.date_of_birth || '', referredBy: r.referred_by || '', creditScore: r.credit_score != null ? Number(r.credit_score) : null, creditScoreDate: r.credit_score_date || '', email: r.email || '', phone: r.phone || '', intent: r.intent, source: r.source, home: r.home,
    message: r.message, status: r.status, submittedAt: r.submitted_at, sample: !!r.sample,
    type: r.lead_type || typeFromIntent(r.intent), transactionType: r.transaction_type || '', tags: parse(r.tags, []), starred: !!r.starred, archived: !!r.archived,
    contactType: r.contact_type === 'Client' ? 'Client' : 'Lead', clientSince: r.client_since || '',
    assignedTo: r.assigned_to || '', nextFollowUp: r.next_follow_up || '', lastContactedAt: r.last_contacted_at || '',
    updatedAt: r.updated_at || r.submitted_at, userId: r.user_id || null, registered: !!r.user_id, fromSite: !!(r.client_id || r.user_id), profile: parse(r.profile, {}),
    ...(signal || { score: 0, heat: 'Cold', views: 0, saves: 0, searches: 0, alerts: 0, inquiries: 1, notes: 0, lastActivity: r.submitted_at })
  };
}
const noteOut = r => ({ id: r.id, leadId: r.lead_id, kind: r.kind, body: r.body || '', outcome: r.outcome || '', by: r.created_by || '', at: r.created_at });

/* Engagement score, 0 to 100, from what the lead did on the site in the last 90 days. */
function score(s, now) {
  const raw = Math.min(30, s.views * 2) + Math.min(24, s.saves * 8) + Math.min(15, s.searches * 5) + Math.min(10, s.alerts * 10) + Math.min(30, s.inquiries * 15);
  const age = (now - Date.parse(s.lastActivity || 0)) / 86400000;
  const value = Math.round(raw * (age > 90 ? 0.2 : age > 30 ? 0.5 : 1));
  return { score: value, heat: value >= 50 ? 'Hot' : value >= 25 ? 'Warm' : 'Cold' };
}

/* Admin-only lead list with signals. Visitors get an empty list. */
export async function crmState(env, isAdmin) {
  if (!isAdmin) return { leads: [], crm: { stages: LEAD_STAGES, types: LEAD_TYPES, contactTypes: CONTACT_TYPES } };
  const nd = await env.DB.prepare("SELECT value FROM settings WHERE key = 'crm_not_dups'").first().catch(() => null);
  let notDuplicates = []; try { notDuplicates = JSON.parse(nd && nd.value || '[]'); } catch {}
  const [leads, events, favs, searches, alerts, notes, links] = await Promise.all([
    env.DB.prepare('SELECT * FROM leads ORDER BY submitted_at DESC').all(),
    env.DB.prepare("SELECT json_extract(payload, '$.clientId') AS cid, type, COUNT(*) AS n, MAX(created_at) AS last FROM events WHERE created_at >= ? GROUP BY cid, type").bind(new Date(Date.now() - 90 * 86400000).toISOString()).all(),
    env.DB.prepare('SELECT user_id, client_id, COUNT(*) AS n, MAX(created_at) AS last FROM favorites GROUP BY user_id, client_id').all(),
    env.DB.prepare('SELECT user_id, client_id, COUNT(*) AS n, MAX(created_at) AS last FROM saved_searches GROUP BY user_id, client_id').all(),
    env.DB.prepare('SELECT user_id, client_id, COUNT(*) AS n, MAX(created_at) AS last FROM alerts GROUP BY user_id, client_id').all(),
    env.DB.prepare("SELECT lead_id, SUM(kind = 'inquiry') AS inquiries, SUM(kind IN ('note','call','email','text','meeting')) AS logged, MAX(created_at) AS last FROM lead_notes GROUP BY lead_id").all(),
    env.DB.prepare('SELECT id, a, b, relationship FROM lead_links ORDER BY id').all().catch(() => ({ results: [] }))
  ]);
  const linkBy = {};
  for (const k of links.results) {
    (linkBy[k.a] = linkBy[k.a] || []).push({ id: k.id, leadId: k.b, relationship: k.relationship });
    (linkBy[k.b] = linkBy[k.b] || []).push({ id: k.id, leadId: k.a, relationship: linkInverse(k.relationship) });
  }
  const byCid = {};
  for (const e of events.results) { if (!e.cid) continue; (byCid[e.cid] = byCid[e.cid] || []).push(e); }
  const owned = (rows, lead) => rows.results.filter(r => (lead.user_id && r.user_id === lead.user_id) || (lead.client_id && r.client_id === lead.client_id && r.user_id == null));
  const noteBy = Object.fromEntries(notes.results.map(n => [n.lead_id, n]));
  const now = Date.now();
  const latest = (...xs) => xs.filter(Boolean).sort().pop() || null;
  return {
    leads: leads.results.map(r => {
      const ev = r.client_id ? (byCid[r.client_id] || []) : [];
      const f = owned(favs, r), s = owned(searches, r), a = owned(alerts, r), nb = noteBy[r.id] || {};
      const sig = {
        views: ev.filter(e => e.type === 'view').reduce((t, e) => t + e.n, 0),
        saves: f.reduce((t, x) => t + x.n, 0),
        searches: s.reduce((t, x) => t + x.n, 0) + ev.filter(e => e.type === 'search').reduce((t, e) => t + e.n, 0),
        alerts: a.reduce((t, x) => t + x.n, 0),
        inquiries: 1 + Number(nb.inquiries || 0),
        notes: Number(nb.logged || 0),
        lastActivity: latest(r.submitted_at, ...ev.map(e => e.last), ...f.map(x => x.last), ...s.map(x => x.last), ...a.map(x => x.last), nb.last)
      };
      const o = leadOut(r, { ...sig, ...score(sig, now) }); o.links = linkBy[r.id] || []; return o;
    }),
    crm: { stages: LEAD_STAGES, types: LEAD_TYPES, transactionTypes: TRANSACTION_TYPES, contactTypes: CONTACT_TYPES, notDuplicates }
  };
}

/* Today's date in Las Vegas, as YYYY-MM-DD. */
const vegasToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());

/* A visitor sends a form. Same email as an open lead: log it on that lead instead of making a duplicate.
   Repeat business: when that lead is resting (Closed, Past client or Lost), the inquiry reopens it at New,
   tags it (Repeat client, or Returning lead for a lead that never closed) and sets a follow-up for today.
   An archived client is restored the same way, so a client's whole history stays on one record. */
/* separate: always make a new contact, even when another one has the same email (an admin said it is someone else). */
export async function captureLead(env, payload, user, client, separate) {
  const now = new Date().toISOString();
  const email = text(payload.email, 200).toLowerCase();
  let existing = email && !separate ? await env.DB.prepare('SELECT * FROM leads WHERE lower(email) = ? AND archived = 0 ORDER BY submitted_at DESC').bind(email).first() : null;
  if (!existing && email && !separate) existing = await env.DB.prepare("SELECT * FROM leads WHERE lower(email) = ? AND archived = 1 AND contact_type = 'Client' ORDER BY submitted_at DESC").bind(email).first();
  const body = [payload.home && payload.home !== '—' ? 'About: ' + text(payload.home, 200) : '', text(payload.message, 2000)].filter(Boolean).join('\n');
  if (existing) {
    const stmts = [
      env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('N-' + crypto.randomUUID(), existing.id, 'inquiry', body || 'Sent another inquiry.', text(payload.source, 60), 'Website', now),
      env.DB.prepare('UPDATE leads SET updated_at = ?, phone = CASE WHEN phone IS NULL OR phone = \'\' THEN ? ELSE phone END, user_id = COALESCE(user_id, ?), client_id = COALESCE(client_id, ?) WHERE id = ?')
        .bind(now, text(payload.phone, 40), user ? user.id : null, client || null, existing.id)
    ];
    const reopened = RESTING_STAGES.includes(existing.status) || !!existing.archived;
    if (reopened) {
      const isClient = existing.contact_type === 'Client';
      const tags = cleanTags([...parse(existing.tags, []), isClient ? 'Repeat client' : 'Returning lead']);
      const today = vegasToday();
      stmts.push(env.DB.prepare("UPDATE leads SET status = 'New', archived = 0, tags = ?, next_follow_up = CASE WHEN next_follow_up IS NULL OR next_follow_up > ? THEN ? ELSE next_follow_up END, updated_at = ? WHERE id = ?")
        .bind(JSON.stringify(tags), today, today, now, existing.id));
      stmts.push(env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind('N-' + crypto.randomUUID(), existing.id, 'status', `${isClient ? 'Repeat client' : 'Returning lead'} sent a new inquiry: stage changed from ${existing.status} to New${existing.archived ? ' and restored from the archive' : ''}.`, 'New', 'Website', now));
    }
    await env.DB.batch(stmts);
    await notifyAdmins(env, 'leads', { title: `${reopened ? (existing.contact_type === 'Client' ? 'Repeat client' : 'Returning lead') : 'New inquiry'}: ${leadName(existing)}`, body: (body || 'Sent another inquiry.').slice(0, 160), url: `/?app=admin&go=lead:${existing.id}#studio/admin`, tag: 'lead-' + existing.id });
    return { id: existing.id, merged: true, reopened };
  }
  const id = await nextLeadId(env);
  const np = nameParts(payload);
  await env.DB.prepare('INSERT INTO leads (id, name, first_name, last_name, email, phone, intent, source, home, message, status, submitted_at, sample, lead_type, user_id, client_id, updated_at, tags, profile) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)')
    .bind(id, joinName(np.first, np.last), np.first, np.last, email, text(payload.phone, 40), text(payload.intent, 30) || 'info', text(payload.source, 60), text(payload.home, 200) || '—', text(payload.message, 2000),
      'New', now, typeFromIntent(payload.intent), user ? user.id : null, client || null, now, '[]', '{}').run();
  await notifyAdmins(env, 'leads', { title: `New lead: ${joinName(np.first, np.last) || email || 'Website visitor'}`, body: [text(payload.source, 60).replace(/-/g, ' '), text(payload.home, 200) !== '—' ? text(payload.home, 120) : '', text(payload.message, 120)].filter(Boolean).join(' · ') || 'From the website.', url: `/?app=admin&go=lead:${id}#studio/admin`, tag: 'lead-' + id, urgent: true });
  return { id, merged: false };
}

/* Someone made an account. Contacts that look like the same person (same email, phone or first + last name, not yet
   linked to another account) are held for an admin to review (Overview → Accounts to review): link to the contact, or
   it's someone else (then a new contact is made). With no look-alike, a new contact is made at once. */
const phoneKey = p => { const d = String(p || '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); return d.length === 10 ? d : ''; };
export async function leadFromSignUp(env, user, client) {
  const email = String(user.email || '').toLowerCase(), ph = phoneKey(user.phone);
  const np = nameParts({ name: user.name });
  const rows = (await env.DB.prepare(`SELECT id, email, phone, first_name, last_name, name, user_id FROM leads
      WHERE (lower(email) = ? OR (? <> '' AND replace(replace(replace(replace(replace(phone,'(',''),')',''),'-',''),' ',''),'.','') LIKE ?)
        OR (? <> '' AND ? <> '' AND lower(first_name) = ? AND lower(last_name) = ?)) LIMIT 10`)
    .bind(email, ph, ph ? '%' + ph : '__none__', np.first || '', np.last || '', String(np.first || '').toLowerCase(), String(np.last || '').toLowerCase()).all().catch(() => ({ results: [] }))).results || [];
  const now = new Date().toISOString();
  const found = rows.filter(r => !r.user_id || r.user_id === user.id);
  if (found.length) {
    for (const r of found) {
      const on = [String(r.email || '').toLowerCase() === email && email ? 'email' : '', ph && phoneKey(r.phone) === ph ? 'phone' : '',
        np.first && np.last && String(r.first_name || '').toLowerCase() === String(np.first).toLowerCase() && String(r.last_name || '').toLowerCase() === String(np.last).toLowerCase() ? 'name' : ''].filter(Boolean).join(',');
      await env.DB.prepare('INSERT INTO account_matches (id, user_id, lead_id, match_on, status, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind('AM-' + crypto.randomUUID(), user.id, r.id, on || 'name', 'pending', now).run();
    }
    await notifyAdmins(env, 'leads', { title: 'Account to review: ' + (user.name || user.email), body: `A new website account looks like ${found.length === 1 ? 'an existing contact' : found.length + ' existing contacts'}. Review it in Admin → Overview.` }).catch(() => {});
    return;
  }
  await captureLead(env, { name: user.name, email: user.email, phone: user.phone, intent: 'buy', source: 'sign-up', message: 'Created a website account.' }, user, client);
}

/* Admin: accounts to review, and the decision. */
export async function accountMatchAction(env, ctx, action, payload) {
  if (action !== 'match.list' && action !== 'match.decide') return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  if (action === 'match.decide') {
    const m = await env.DB.prepare("SELECT * FROM account_matches WHERE id = ? AND status = 'pending'").bind(String(payload.id)).first();
    if (!m) return json({ ok: false, error: 'Already reviewed.' }, 404);
    const user = await env.DB.prepare('SELECT id, name, email, phone FROM users WHERE id = ?').bind(m.user_id).first();
    if (payload.decision === 'link') {
      await env.DB.prepare('UPDATE leads SET user_id = ?, updated_at = ?, phone = CASE WHEN phone IS NULL OR phone = \'\' THEN ? ELSE phone END WHERE id = ?').bind(m.user_id, now, user ? user.phone || '' : '', m.lead_id).run();
      await addNote(env, m.lead_id, 'created', `Website account linked to this contact (matched on ${m.match_on}); approved by ${by}.`, '', by, now);
      // Every other look-alike for this account is settled too.
      await env.DB.prepare("UPDATE account_matches SET status = CASE WHEN id = ? THEN 'linked' ELSE 'other' END, decided_by = ?, decided_at = ? WHERE user_id = ? AND status = 'pending'").bind(m.id, by, now, m.user_id).run();
    } else {
      await env.DB.prepare("UPDATE account_matches SET status = 'different', decided_by = ?, decided_at = ? WHERE id = ?").bind(by, now, m.id).run();
      const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM account_matches WHERE user_id = ? AND status = 'pending'").bind(m.user_id).first();
      const linked = await env.DB.prepare('SELECT id FROM leads WHERE user_id = ?').bind(m.user_id).first();
      if (!left.n && !linked && user) await captureLead(env, { name: user.name, email: user.email, phone: user.phone, intent: 'buy', source: 'sign-up', message: 'Created a website account.' }, user, null, true);
    }
  }
  const rows = (await env.DB.prepare(`SELECT m.id, m.match_on, m.created_at, u.id AS user_id, u.name AS user_name, u.email AS user_email, u.phone AS user_phone,
      l.id AS lead_id, l.name AS lead_name, l.email AS lead_email, l.phone AS lead_phone, l.status AS lead_status, l.contact_type AS lead_type, l.submitted_at AS lead_since
      FROM account_matches m JOIN users u ON u.id = m.user_id JOIN leads l ON l.id = m.lead_id WHERE m.status = 'pending' ORDER BY m.created_at DESC LIMIT 100`).all().catch(() => ({ results: [] }))).results || [];
  return json({ ok: true, matches: rows });
}

async function addNote(env, leadId, kind, body, outcome, by, at) {
  const id = 'N-' + crypto.randomUUID();
  await env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, leadId, kind, text(body, 4000), text(outcome, 60), text(by, 120), at || new Date().toISOString()).run();
  return id;
}

/* Everything known about one lead, for the lead page. */
async function leadDetail(env, id) {
  const lead = await env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first();
  if (!lead) return null;
  const mine = (table, extra = '') => (lead.user_id
    ? env.DB.prepare(`SELECT * FROM ${table} WHERE user_id = ?${extra}`).bind(lead.user_id)
    : env.DB.prepare(`SELECT * FROM ${table} WHERE client_id = ? AND user_id IS NULL${extra}`).bind(lead.client_id || '\u0000')).all();
  const [notes, tasks, events, favorites, searches, alerts, related] = await Promise.all([
    env.DB.prepare('SELECT * FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC').bind(id).all(),
    env.DB.prepare('SELECT * FROM tasks WHERE lead_id = ? ORDER BY status = \'Done\', due_date IS NULL, due_date').bind(id).all(),
    lead.client_id ? env.DB.prepare("SELECT type, payload, created_at FROM events WHERE json_extract(payload, '$.clientId') = ? ORDER BY id DESC LIMIT 300").bind(lead.client_id).all() : { results: [] },
    mine('favorites', ' ORDER BY created_at DESC'),
    mine('saved_searches', ' ORDER BY created_at DESC'),
    mine('alerts', ' ORDER BY created_at DESC'),
    lead.email ? env.DB.prepare('SELECT id, status, submitted_at, archived FROM leads WHERE lower(email) = ? AND id != ?').bind(String(lead.email).toLowerCase(), id).all() : { results: [] }
  ]);
  return {
    lead: leadOut(lead),
    notes: notes.results.map(noteOut),
    tasks: tasks.results.map(r => ({ id: r.id, task: r.task, owner: r.owner || '', priority: r.priority, status: r.status, dueDate: r.due_date || '', category: r.category || '', createdAt: r.created_at })),
    activity: events.results.map(r => ({ type: r.type, ...parse(r.payload, {}), at: r.created_at })),
    favorites: favorites.results.map(r => ({ homeId: r.home_id, at: r.created_at })),
    searches: searches.results.map(r => ({ id: r.id, ...parse(r.payload, {}), at: r.created_at })),
    alerts: alerts.results.map(r => ({ id: r.id, active: !!r.active, ...parse(r.payload, {}), at: r.created_at })),
    related: related.results.map(r => ({ id: r.id, status: r.status, submittedAt: r.submitted_at, archived: !!r.archived }))
  };
}

/**
 * Link two leads as spouses (both sides), or unlink with spouseId ''. A person already linked to
 * someone else is unlinked from them first, so a lead always has at most one spouse.
 * Returns an error message, or null when done.
 */
export async function setSpouse(env, id, spouseId, now) {
  const row = await env.DB.prepare('SELECT spouse_id FROM leads WHERE id = ?').bind(id).first();
  if (!row) return 'That contact no longer exists.';
  if (spouseId === id) return 'A lead cannot be their own spouse.';
  if ((row.spouse_id || '') === spouseId) return null;
  const clear = sid => sid ? env.DB.prepare('UPDATE leads SET spouse_id = NULL, updated_at = ? WHERE id = ? AND spouse_id = ?').bind(now, sid, id).run() : null;
  if (spouseId) {
    const other = await env.DB.prepare('SELECT id, spouse_id FROM leads WHERE id = ?').bind(spouseId).first();
    if (!other) return 'The chosen spouse is not in the leads list.';
    if (row.spouse_id) await clear(row.spouse_id);
    if (other.spouse_id && other.spouse_id !== id) await env.DB.prepare('UPDATE leads SET spouse_id = NULL, updated_at = ? WHERE id = ? AND spouse_id = ?').bind(now, other.spouse_id, spouseId).run();
    await env.DB.prepare('UPDATE leads SET spouse_id = ?, updated_at = ? WHERE id = ?').bind(spouseId, now, id).run();
    await env.DB.prepare('UPDATE leads SET spouse_id = ?, updated_at = ? WHERE id = ?').bind(id, now, spouseId).run();
  } else {
    if (row.spouse_id) await clear(row.spouse_id);
    await env.DB.prepare('UPDATE leads SET spouse_id = NULL, updated_at = ? WHERE id = ?').bind(now, id).run();
  }
  return null;
}

/* Build the SET clause for a lead patch. Only known fields, cleaned. */
function leadPatch(p) {
  const sets = [], vals = [], changes = [];
  const put = (col, v, label) => { sets.push(col + ' = ?'); vals.push(v); if (label) changes.push(label); };
  if ('firstName' in p || 'lastName' in p || 'name' in p) {
    const np = nameParts(p);
    if ('firstName' in p || 'name' in p) put('first_name', np.first);
    if ('lastName' in p || 'name' in p) put('last_name', np.last);
    changes.push('name');
  }
  if ('dateOfBirth' in p) { const dob = cleanDob(p.dateOfBirth); if (dob === null) changes.push('bad-dob'); else put('date_of_birth', dob || null); }
  if ('middleName' in p) put('middle_name', text(p.middleName, 60) || null);
  if ('referredBy' in p) put('referred_by', text(p.referredBy, 120) || null);
  if ('creditScore' in p) { const cs = cleanScore(p.creditScore); if (cs === null) changes.push('bad-score'); else put('credit_score', cs === '' ? null : cs); }
  if ('creditScoreDate' in p) { const cd = cleanPastDate(p.creditScoreDate); if (cd === null) changes.push('bad-score-date'); else put('credit_score_date', cd || null); }
  if ('email' in p) put('email', text(p.email, 200).toLowerCase());
  if ('phone' in p) put('phone', text(p.phone, 40));
  if ('status' in p && LEAD_STAGES.includes(p.status)) put('status', p.status, 'stage:' + p.status);
  if ('type' in p && LEAD_TYPES.includes(p.type)) put('lead_type', p.type);
  if ('transactionType' in p) put('transaction_type', txn(p.transactionType));
  if ('tags' in p) put('tags', JSON.stringify(cleanTags(p.tags)));
  if ('starred' in p) put('starred', p.starred ? 1 : 0);
  if ('archived' in p) put('archived', p.archived ? 1 : 0, p.archived ? 'archived' : 'restored');
  if ('assignedTo' in p) put('assigned_to', text(p.assignedTo, 120));
  if ('nextFollowUp' in p) put('next_follow_up', isDate(p.nextFollowUp) ? p.nextFollowUp : null);
  if ('profile' in p) put('profile', JSON.stringify(cleanProfile(p.profile)));
  return { sets, vals, changes };
}

/**
 * CRM actions. Returns a Response, or null when the action is not a CRM action.
 * ctx: { user, client, admin }
 */
export async function crmAction(env, ctx, action, payload) {
  if (!/^(lead\.|note\.)/.test(action) || action === 'lead.add') return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const by = ctx.user ? ctx.user.name : 'Admin';
  const now = new Date().toISOString();

  /* Relationships: lead.link { id, otherId, relationship } ("otherId is id's relationship"; replaces any link
     the pair had) and lead.unlink { linkId }. */
  if (action === 'lead.link') {
    const id = text(payload.id, 60), other = text(payload.otherId, 60), rel = text(payload.relationship, 60);
    const lists = await getDropdowns(env);
    const list = lists['contact.relationship'] || LINK_RELATIONS;
    const cur = await env.DB.prepare('SELECT a, relationship FROM lead_links WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').bind(id, other, other, id).first();
    const curRel = cur ? (cur.a === id ? cur.relationship : linkInverse(cur.relationship)) : '';
    const r = listValue(list, rel, curRel);
    if (!r) return json({ ok: false, error: 'Choose a relationship from the list.' }, 400);
    const sp = await env.DB.prepare('SELECT spouse_id FROM leads WHERE id = ?').bind(id).first();
    if (sp && sp.spouse_id === other) return json({ ok: false, error: 'These two are already linked as spouses (Contact details → Spouse).' }, 400);
    const err = await linkLeads(env, id, other, r, by, now);
    return err ? json({ ok: false, error: err }, 400) : json({ ok: true });
  }
  if (action === 'lead.unlink') {
    const k = await env.DB.prepare('SELECT * FROM lead_links WHERE id = ?').bind(Number(payload.linkId) || 0).first();
    if (!k) return json({ ok: true });
    const both = (await env.DB.prepare('SELECT id, first_name, last_name, name, email FROM leads WHERE id IN (?, ?)').bind(k.a, k.b).all()).results;
    const nm = id => leadName(both.find(x => x.id === id)) || id;
    const note = (lid, body) => env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('N-' + crypto.randomUUID(), lid, 'status', body, '', by, now);
    await env.DB.batch([env.DB.prepare('DELETE FROM lead_links WHERE id = ?').bind(k.id),
      note(k.a, `Unlinked from ${nm(k.b)} (${k.b}), who was their ${k.relationship}.`), note(k.b, `Unlinked from ${nm(k.a)} (${k.a}), who was their ${linkInverse(k.relationship)}.`)]);
    return json({ ok: true });
  }
  if (action === 'lead.merge') {
    const keepId = String(payload.keep || ''), remove = [...new Set([].concat(payload.remove || []).map(String))].filter(x => x && x !== keepId);
    if (!keepId || !remove.length) return json({ ok: false, error: 'Pick the contact to keep and at least one duplicate.' }, 400);
    const all = [keepId, ...remove];
    const rows = (await env.DB.prepare(`SELECT * FROM leads WHERE id IN (${all.map(() => '?').join(',')})`).bind(...all).all()).results;
    const keep = rows.find(r => r.id === keepId), gone = rows.filter(r => r.id !== keepId);
    const missing = all.filter(id => !rows.some(r => r.id === id));
    if (missing.length) return json({ ok: false, error: `${missing.join(', ')} no longer exist${missing.length === 1 ? 's' : ''} (already merged or deleted). The list is refreshed.` }, 404);
    const res = await mergeLeads(env, keep, gone, by, now);
    await env.DB.prepare('INSERT INTO audit_log (actor, action, target, old_value, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(by, 'lead.merge', keepId, JSON.stringify(gone), JSON.stringify({ keep: keepId, removed: remove, ...res }), now).run().catch(() => {});
    return json({ ok: true, keep: keepId, removed: remove, ...res });
  }
  if (action === 'lead.notdup') {
    const key = [...new Set([].concat(payload.ids || []).map(String))].sort().join(',');
    if (!key.includes(',')) return json({ ok: false, error: 'Pick at least two contacts.' }, 400);
    const cur = await env.DB.prepare("SELECT value FROM settings WHERE key = 'crm_not_dups'").first().catch(() => null);
    let list = []; try { list = JSON.parse(cur && cur.value || '[]'); } catch {}
    list = payload.undo ? list.filter(k => k !== key) : [...new Set([...list, key])];
    await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('crm_not_dups', ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = excluded.updated_at").bind(JSON.stringify(list), by, now).run();
    return json({ ok: true, notDuplicates: list });
  }
  if (action === 'lead.detail') {
    const d = await leadDetail(env, String(payload.id));
    return d ? json({ ok: true, ...d }) : json({ ok: false, error: 'That contact no longer exists.' }, 404);
  }
  if (action === 'lead.create') {
    const np = nameParts(payload);
    if (!np.first && !np.last && !text(payload.email)) return json({ ok: false, error: 'Enter at least a first name, last name or email.' }, 400);
    const dob = cleanDob(payload.dateOfBirth);
    if (dob === null) return json({ ok: false, error: 'Date of birth must be a real past date.' }, 400);
    const score = cleanScore(payload.creditScore), scoreDate = cleanPastDate(payload.creditScoreDate);
    if (score === null) return json({ ok: false, error: 'Credit score must be a whole number from 300 to 850.' }, 400);
    if (scoreDate === null) return json({ ok: false, error: 'The credit score date must be a real date, not in the future.' }, 400);
    const email = text(payload.email, 200).toLowerCase();
    // Leads may share an email (spouses often do). Only the same email AND the same name is a duplicate,
    // which also stops a re-imported file from adding everyone twice.
    if (email) {
      const dupe = await env.DB.prepare("SELECT id FROM leads WHERE lower(email) = ? AND lower(TRIM(COALESCE(first_name, ''))) = ? AND lower(TRIM(COALESCE(last_name, ''))) = ?")
        .bind(email, String(np.first || '').trim().toLowerCase(), String(np.last || '').trim().toLowerCase()).first();
      if (dupe && !payload.allowDuplicate) return json({ ok: false, error: 'A contact with this name and email already exists.', duplicateId: dupe.id }, 409);
    }
    const id = await nextLeadId(env);
    await env.DB.prepare('INSERT INTO leads (id, name, first_name, last_name, date_of_birth, email, phone, intent, source, home, message, status, submitted_at, sample, lead_type, tags, assigned_to, next_follow_up, profile, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)')
      .bind(id, joinName(np.first, np.last), np.first, np.last, dob || null, email, text(payload.phone, 40), 'info', text(payload.source, 60) || 'manual', '—', text(payload.message, 2000),
        LEAD_STAGES.includes(payload.status) ? payload.status : 'New', now, LEAD_TYPES.includes(payload.type) ? payload.type : 'Buyer',
        JSON.stringify(cleanTags(payload.tags)), text(payload.assignedTo, 120), isDate(payload.nextFollowUp) ? payload.nextFollowUp : null, JSON.stringify(cleanProfile(payload.profile)), now).run();
    if (txn(payload.transactionType)) await env.DB.prepare('UPDATE leads SET transaction_type = ? WHERE id = ?').bind(txn(payload.transactionType), id).run();
    await env.DB.prepare('UPDATE leads SET referred_by = ?, credit_score = ?, credit_score_date = ?, middle_name = ? WHERE id = ?').bind(text(payload.referredBy, 120) || null, score === '' ? null : score, scoreDate || null, text(payload.middleName, 60) || null, id).run();
    {
      const r = await referralSource(env, payload.referredByRef);
      const ref = r.ref || (text(payload.referredBy, 120) ? await matchReferrer(env, payload.referredBy, id) : '');
      const src = ref ? (r.ref ? r : await referralSource(env, ref)) : null;
      if (src && src.ref) await env.DB.prepare('UPDATE leads SET referred_by_ref = ?, referred_by = ? WHERE id = ?').bind(src.ref, src.name, id).run();
    }
    if (text(payload.spouseId, 60)) { const err = await setSpouse(env, id, text(payload.spouseId, 60), now); if (err) await addNote(env, id, 'created', 'Spouse not linked: ' + err, '', by, now); else await syncClients(env); }
    await addNote(env, id, 'created', payload.imported ? 'Imported from a spreadsheet.' : 'Added by hand.', '', by, now);
    return json({ ok: true, id });
  }
  if (action === 'lead.update' || action === 'lead.status') {
    const id = String(payload.id);
    const before = await env.DB.prepare('SELECT status, archived FROM leads WHERE id = ?').bind(id).first();
    if (!before) return json({ ok: false, error: 'That contact no longer exists.' }, 404);
    // Referred by: a picked source (referredByRef) sets the name too; a typed name links itself when it matches one record.
    let refSet;
    if (action === 'lead.update' && ('referredByRef' in payload || 'referredBy' in payload)) {
      const r = await referralSource(env, payload.referredByRef);
      if (r.error) return json({ ok: false, error: r.error }, 400);
      if (r.ref === id) return json({ ok: false, error: 'A contact cannot be their own referral source.' }, 400);
      if (r.ref) { payload = { ...payload, referredBy: r.name }; refSet = r.ref; }
      else {
        refSet = text(payload.referredBy, 120) ? (await matchReferrer(env, payload.referredBy, id)) || null : null;
        if (refSet) { const m = await referralSource(env, refSet); if (m.ref) payload = { ...payload, referredBy: m.name }; }
      }
    }
    const { sets, vals, changes } = leadPatch(action === 'lead.status' ? { status: payload.status } : payload);
    if (refSet !== undefined) { sets.push('referred_by_ref = ?'); vals.push(refSet); }
    if (changes.includes('bad-dob')) return json({ ok: false, error: 'Date of birth must be a real past date, like 1985-03-14.' }, 400);
    if (changes.includes('bad-score')) return json({ ok: false, error: 'Credit score must be a whole number from 300 to 850.' }, 400);
    if (changes.includes('bad-score-date')) return json({ ok: false, error: 'The credit score date must be a real date, not in the future.' }, 400);
    const spouseChange = action === 'lead.update' && 'spouseId' in payload;
    if (spouseChange) { const err = await setSpouse(env, id, text(payload.spouseId, 60), now); if (err) return json({ ok: false, error: err }, 400); await syncClients(env); }
    if (!sets.length && !spouseChange) return json({ ok: false, error: 'Nothing to change.' }, 400);
    sets.push('updated_at = ?'); vals.push(now);
    await env.DB.prepare(`UPDATE leads SET ${sets.join(', ')} WHERE id = ?`).bind(...vals, id).run();
    // Name is always rebuilt from first and last name.
    if (changes.includes('name')) await env.DB.prepare(`UPDATE leads SET ${NAME_FROM_PARTS_SQL} WHERE id = ?`).bind(id).run();
    const status = action === 'lead.status' ? payload.status : payload.status;
    if (status && LEAD_STAGES.includes(status) && status !== before.status) await addNote(env, id, 'status', `Stage changed from ${before.status} to ${status}.`, status, by, now);
    if ('archived' in payload && !!payload.archived !== !!before.archived) await addNote(env, id, 'status', payload.archived ? 'Contact archived.' : 'Contact restored.', '', by, now);
    return json({ ok: true });
  }
  if (action === 'lead.bulk') {
    const ids = (Array.isArray(payload.ids) ? payload.ids : []).map(String).slice(0, 500);
    if (!ids.length) return json({ ok: false, error: 'Select at least one contact.' }, 400);
    const stmts = [];
    for (const id of ids) {
      const row = await env.DB.prepare('SELECT status, tags FROM leads WHERE id = ?').bind(id).first();
      if (!row) continue;
      if (payload.status && LEAD_STAGES.includes(payload.status) && payload.status !== row.status) {
        stmts.push(env.DB.prepare('UPDATE leads SET status = ?, updated_at = ? WHERE id = ?').bind(payload.status, now, id));
        stmts.push(env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('N-' + crypto.randomUUID(), id, 'status', `Stage changed from ${row.status} to ${payload.status}.`, payload.status, by, now));
      }
      if (payload.addTag) stmts.push(env.DB.prepare('UPDATE leads SET tags = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(cleanTags([...parse(row.tags, []), payload.addTag])), now, id));
      if ('archived' in payload) stmts.push(env.DB.prepare('UPDATE leads SET archived = ?, updated_at = ? WHERE id = ?').bind(payload.archived ? 1 : 0, now, id));
      if ('transactionType' in payload) stmts.push(env.DB.prepare('UPDATE leads SET transaction_type = ?, updated_at = ? WHERE id = ?').bind(txn(payload.transactionType), now, id));
      if ('assignedTo' in payload) stmts.push(env.DB.prepare('UPDATE leads SET assigned_to = ?, updated_at = ? WHERE id = ?').bind(text(payload.assignedTo, 120), now, id));
    }
    if (stmts.length) await env.DB.batch(stmts);
    return json({ ok: true, updated: ids.length });
  }
  /* Delete all leads, so a fresh list can be imported. Leads linked to a closed home or closed loan are
     kept (those records take their names from the lead). Notes go with their leads; tasks stay but are
     unlinked; website accounts are not touched. 'lead.deleteAll' with confirm: 'DELETE' does it; without,
     it only reports what would happen. */
  if (action === 'lead.deleteAll') {
    // Lost Clients rows take their names from the lead too. (A database made before Lost Clients has the table: it is created at start-up.)
    const keepSql = 'SELECT lead_id FROM closed_homes WHERE lead_id IS NOT NULL UNION SELECT lead_id FROM closed_loans WHERE lead_id IS NOT NULL UNION SELECT lead_id FROM lost_loans WHERE lead_id IS NOT NULL UNION SELECT lead_id FROM loan_borrowers';
    const one = sql => env.DB.prepare(sql).first().then(r => Number(r && r.n) || 0);
    const total = await one('SELECT COUNT(*) AS n FROM leads');
    const kept = await one(`SELECT COUNT(*) AS n FROM leads WHERE id IN (${keepSql})`);
    const notes = await one(`SELECT COUNT(*) AS n FROM lead_notes WHERE lead_id NOT IN (${keepSql})`);
    const tasks = await one(`SELECT COUNT(*) AS n FROM tasks WHERE lead_id IS NOT NULL AND lead_id NOT IN (${keepSql})`);
    const counts = { total, deleting: total - kept, kept, notes, tasks };
    if (payload.confirm !== 'DELETE') return json({ ok: true, preview: true, ...counts });
    await env.DB.batch([
      env.DB.prepare(`UPDATE tasks SET lead_id = NULL WHERE lead_id IS NOT NULL AND lead_id NOT IN (${keepSql})`),
      env.DB.prepare(`DELETE FROM lead_notes WHERE lead_id NOT IN (${keepSql})`),
      env.DB.prepare(`DELETE FROM leads WHERE id NOT IN (${keepSql})`),
      env.DB.prepare('UPDATE leads SET spouse_id = NULL WHERE spouse_id IS NOT NULL AND spouse_id NOT IN (SELECT id FROM leads)'),
      env.DB.prepare('DELETE FROM lead_links WHERE a NOT IN (SELECT id FROM leads) OR b NOT IN (SELECT id FROM leads)')
    ]);
    return json({ ok: true, deleted: counts.deleting, ...counts });
  }
  if (action === 'lead.delete') {
    const id = String(payload.id);
    // Closed homes take their names from the lead, so a lead with closings is archived, not deleted.
    const closings = await env.DB.prepare('SELECT COUNT(*) AS n FROM closed_homes WHERE lead_id = ?').bind(id).first().catch(() => null);
    if (closings && closings.n) return json({ ok: false, error: `This contact has ${closings.n} closed home${closings.n === 1 ? '' : 's'}. Archive the contact instead, so the closings keep their name.` }, 400);
    const loans = await env.DB.prepare('SELECT COUNT(*) AS n FROM closed_loans WHERE lead_id = ?').bind(id).first().catch(() => null);
    if (loans && loans.n) return json({ ok: false, error: `This contact has ${loans.n} closed loan${loans.n === 1 ? '' : 's'}. Archive the contact instead, so the loans keep their name.` }, 400);
    const lost = await env.DB.prepare('SELECT COUNT(*) AS n FROM lost_loans WHERE lead_id = ?').bind(id).first().catch(() => null);
    if (lost && lost.n) return json({ ok: false, error: `This contact has ${lost.n} lost loan${lost.n === 1 ? '' : 's'} in Lost Clients. Delete ${lost.n === 1 ? 'it' : 'them'} first, or archive the contact.` }, 400);
    const cob = await env.DB.prepare('SELECT COUNT(*) AS n FROM loan_borrowers WHERE lead_id = ?').bind(id).first().catch(() => null);
    if (cob && cob.n) return json({ ok: false, error: `This contact is a co-borrower on ${cob.n} closed loan${cob.n === 1 ? '' : 's'}. Archive the contact instead, or remove them from the loan first.` }, 400);
    // Their spouse no longer points at a deleted lead, and their relationship links go.
    await env.DB.prepare('UPDATE leads SET spouse_id = NULL WHERE spouse_id = ?').bind(id).run();
    await env.DB.prepare('DELETE FROM lead_links WHERE a = ? OR b = ?').bind(id, id).run();
    await env.DB.prepare('UPDATE leads SET referred_by_ref = NULL WHERE referred_by_ref = ?').bind(id).run();
    await env.DB.prepare('DELETE FROM client_homes WHERE lead_id = ?').bind(id).run().catch(() => null);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM lead_notes WHERE lead_id = ?').bind(id),
      env.DB.prepare('UPDATE tasks SET lead_id = NULL WHERE lead_id = ?').bind(id),
      env.DB.prepare('DELETE FROM leads WHERE id = ?').bind(id)
    ]);
    return json({ ok: true });
  }
  if (action === 'note.add') {
    const leadId = String(payload.leadId);
    const kind = NOTE_KINDS.includes(payload.kind) ? payload.kind : 'note';
    if (!text(payload.body)) return json({ ok: false, error: 'Write something to log.' }, 400);
    const exists = await env.DB.prepare('SELECT id FROM leads WHERE id = ?').bind(leadId).first();
    if (!exists) return json({ ok: false, error: 'That contact no longer exists.' }, 404);
    const id = await addNote(env, leadId, kind, payload.body, payload.outcome, by, now);
    const contact = ['call', 'email', 'text', 'meeting'].includes(kind);
    await env.DB.prepare(`UPDATE leads SET updated_at = ?${contact ? ', last_contacted_at = ?' : ''}${isDate(payload.nextFollowUp) ? ', next_follow_up = ?' : ''} WHERE id = ?`)
      .bind(...[now, ...(contact ? [now] : []), ...(isDate(payload.nextFollowUp) ? [payload.nextFollowUp] : []), leadId]).run();
    // First real contact moves a brand-new lead to Contacted.
    if (contact) {
      const row = await env.DB.prepare('SELECT status FROM leads WHERE id = ?').bind(leadId).first();
      if (row && row.status === 'New') {
        await env.DB.prepare("UPDATE leads SET status = 'Contacted' WHERE id = ?").bind(leadId).run();
        await addNote(env, leadId, 'status', 'Stage changed from New to Contacted after the first logged contact.', 'Contacted', by, now);
      }
    }
    return json({ ok: true, id });
  }
  if (action === 'note.delete') {
    const row = await env.DB.prepare('SELECT kind FROM lead_notes WHERE id = ?').bind(String(payload.id)).first();
    if (row && SYSTEM_KINDS.includes(row.kind)) return json({ ok: false, error: 'System history cannot be deleted.' }, 400);
    await env.DB.prepare('DELETE FROM lead_notes WHERE id = ?').bind(String(payload.id)).run();
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}

export const CRM_RESET_TABLES = ['lead_notes', 'lead_links', 'account_matches'];
