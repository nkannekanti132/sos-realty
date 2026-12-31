/**
 * Vendors: CPAs, Attorneys, Contractors and other referral sources Janardhan works with. One table, one row per person, with a kind
 * ('cpa' or 'attorney'). Admins only. IDs: CPA-0001…, ATT-0001…
 */
import { PARTNER_STATES, partnerState, cleanPerson, personColumnsMigrate } from './partners.js';

/* 'referrer' (Dec 21, 2026): anyone else who sends referrals and is not a contact, Realtor partner, CPA or attorney,
   such as a friend or a former coworker. IDs RS-0001… */
export const VENDOR_KINDS = { cpa: { prefix: 'CPA', label: 'CPA' }, attorney: { prefix: 'ATT', label: 'Attorney' }, referrer: { prefix: 'RS', label: 'Referral source' },
  /* 'contractor' (Dec 30, 2026): contractors (general, electrical, flooring…), also referral partners. The type is kept in specialty. IDs CON-0001… */
  contractor: { prefix: 'CON', label: 'Contractor' },
  /* 'insurance' (Dec 30, 2026): insurance agents (home, auto, flood…), also referral partners. Type in specialty. IDs INS-0001… */
  insurance: { prefix: 'INS', label: 'Insurance agent' } };
export const VENDORS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS vendor_contacts (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, firm TEXT, specialty TEXT, phone TEXT, email TEXT,
    city TEXT, state TEXT, website TEXT, active INTEGER NOT NULL DEFAULT 1, last_contacted TEXT, comments TEXT,
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS vendor_contacts_kind ON vendor_contacts (kind, name)'
];
export const VENDORS_RESET_TABLES = ['vendor_contacts'];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const realDate = s => { const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const pacificToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const migrated = new WeakSet();
export async function vendorsMigrate(env) {
  if (migrated.has(env.DB)) return;
  await personColumnsMigrate(env, 'vendor_contacts', [['license', 'TEXT']]);   // license (Dec 30, 2026)
  migrated.add(env.DB);
}
const out = r => ({ id: r.id, kind: r.kind, name: r.name, firstName: r.first_name || '', lastName: r.last_name || '', firm: r.firm || '', specialty: r.specialty || '', phone: r.phone || '', email: r.email || '',
  city: r.city || '', state: r.state || '', website: r.website || '', license: r.license || '', active: !!r.active, lastContacted: r.last_contacted || '',
  comments: r.comments || '', createdBy: r.created_by || '', updatedAt: r.updated_at });

export async function vendorsState(env, isAdmin) {
  if (!isAdmin) return [];
  const rows = (await env.DB.prepare('SELECT * FROM vendor_contacts ORDER BY kind, lower(name)').all()).results;
  return rows.map(out);
}

function clean(d) {
  const kind = text(d.kind, 20).toLowerCase();
  if (!VENDOR_KINDS[kind]) return { error: 'Choose CPA, Attorney, Contractor, Insurance agent or Referral source.' };
  const p = cleanPerson(d, VENDOR_KINDS[kind].label.toLowerCase());
  if (p.error) return p;
  const { name, email, phone } = p;
  const state = partnerState(d.state);
  if (state && !PARTNER_STATES.includes(state)) return { error: `"${text(d.state, 30)}" is not a US state. Use a two-letter code like NV.` };
  let website = text(d.website, 300);
  if (website && !/^https?:\/\//i.test(website)) website = 'https://' + website;
  if (website) { try { new URL(website); } catch { return { error: 'Enter a valid website, like firm.com.' }; } }
  const last = text(d.lastContacted, 10);
  if (last) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(last) || !realDate(last) || last < '2000-01-01') return { error: 'Enter a real Last Contacted date.' };
    if (last > pacificToday()) return { error: 'Last Contacted cannot be in the future.' };
  }
  const active = d.active === false || /^(no|false|0|inactive)$/i.test(String(d.active == null ? '' : d.active)) ? 0 : 1;
  return { row: { kind, name, first: p.first, last_: p.last, firm: text(d.firm, 160), specialty: text(d.specialty, 160), license: text(d.license, 60), phone, email, city: text(d.city, 80), state, website, active, last, comments: text(d.comments, 2000) } };
}

/* vendor.save, vendor.delete, vendor.contacted. Returns a Response, or null for any other action. */
export async function vendorsAction(env, ctx, action, payload) {
  if (!/^vendor\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  const id = text(payload && payload.id, 40);
  if (action === 'vendor.delete') {
    await env.DB.prepare('DELETE FROM vendor_contacts WHERE id = ?').bind(id).run();
    // Contacts they referred keep the name as typed text.
    await env.DB.prepare('UPDATE leads SET referred_by_ref = NULL WHERE referred_by_ref = ?').bind(id).run().catch(() => null);
    return json({ ok: true });
  }
  if (action === 'vendor.contacted') {
    const today = pacificToday();
    await env.DB.prepare('UPDATE vendor_contacts SET last_contacted = ?, updated_at = ? WHERE id = ?').bind(today, now, id).run();
    return json({ ok: true, lastContacted: today });
  }
  if (action !== 'vendor.save') return json({ ok: false, error: 'Unknown action.' }, 400);
  const c = clean(payload || {});
  if (c.error) return json({ ok: false, error: c.error }, 400);
  const r = c.row;
  const dupe = await env.DB.prepare('SELECT id FROM vendor_contacts WHERE kind = ? AND lower(name) = lower(?) AND IFNULL(lower(firm),\'\') = lower(?) AND id <> ?')
    .bind(r.kind, r.name, r.firm || '', id || '').first();
  if (dupe) return json({ ok: false, error: `${r.name}${r.firm ? ' at ' + r.firm : ''} is already in the list.` }, 400);
  let rowId = id;
  if (!rowId) {
    const p = VENDOR_KINDS[r.kind].prefix;
    const max = await env.DB.prepare(`SELECT MAX(CAST(substr(id, ${p.length + 2}) AS INTEGER)) n FROM vendor_contacts WHERE id LIKE ?`).bind(p + '-%').first();
    rowId = p + '-' + String((Number(max && max.n) || 0) + 1).padStart(4, '0');
  }
  await vendorsMigrate(env);
  await env.DB.prepare(`INSERT INTO vendor_contacts (id, kind, name, first_name, last_name, firm, specialty, phone, email, city, state, website, active, last_contacted, comments, created_by, created_at, updated_at, license)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, first_name = excluded.first_name, last_name = excluded.last_name, firm = excluded.firm, specialty = excluded.specialty, phone = excluded.phone, email = excluded.email,
      city = excluded.city, state = excluded.state, website = excluded.website, active = excluded.active, last_contacted = excluded.last_contacted,
      comments = excluded.comments, updated_at = excluded.updated_at, license = excluded.license`)
    .bind(rowId, r.kind, r.name, r.first, r.last_, r.firm || null, r.specialty || null, r.phone || null, r.email || null, r.city || null, r.state || null, r.website || null,
      r.active, r.last || null, r.comments, by, now, now, r.license || null).run();
  return json({ ok: true, id: rowId });
}
