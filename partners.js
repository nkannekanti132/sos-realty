/**
 * Realtor Partners: agents Janardhan works with. One row per partner: name, state,
 * whether they accepted ListReports, whether the partnership is active, when they were
 * last contacted, and comments. Admins only.
 */

import { addColumn } from './db-columns.js';
export const PARTNER_STATES = ['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'];
export const LISTREPORTS_CHOICES = ['Yes', 'No', 'Not asked'];
const STATE_NAMES = { alabama:'AL', alaska:'AK', arizona:'AZ', arkansas:'AR', california:'CA', colorado:'CO', connecticut:'CT', delaware:'DE', 'district of columbia':'DC', florida:'FL', georgia:'GA', hawaii:'HI', idaho:'ID', illinois:'IL', indiana:'IN', iowa:'IA', kansas:'KS', kentucky:'KY', louisiana:'LA', maine:'ME', maryland:'MD', massachusetts:'MA', michigan:'MI', minnesota:'MN', mississippi:'MS', missouri:'MO', montana:'MT', nebraska:'NE', nevada:'NV', 'new hampshire':'NH', 'new jersey':'NJ', 'new mexico':'NM', 'new york':'NY', 'north carolina':'NC', 'north dakota':'ND', ohio:'OH', oklahoma:'OK', oregon:'OR', pennsylvania:'PA', 'rhode island':'RI', 'south carolina':'SC', 'south dakota':'SD', tennessee:'TN', texas:'TX', utah:'UT', vermont:'VT', virginia:'VA', washington:'WA', 'west virginia':'WV', wisconsin:'WI', wyoming:'WY' };

/* "NV", "nv", "Nevada" → "NV"; anything else is returned as typed (upper case) so it can be reported. */
export function partnerState(v) {
  const t = String(v == null ? '' : v).trim().replace(/\.$/, '');
  if (!t) return '';
  return STATE_NAMES[t.toLowerCase()] || t.toUpperCase();
}
const yes = v => /^(y|yes|true|1|accepted|active|on|x|✓)$/i.test(String(v == null ? '' : v).trim());
const no = v => /^(n|no|false|0|declined|inactive|off)$/i.test(String(v == null ? '' : v).trim());

export const PARTNERS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS realtor_partners (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, state TEXT, listreports TEXT, active INTEGER NOT NULL DEFAULT 1,
    last_contacted TEXT, comments TEXT, created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS realtor_partners_name ON realtor_partners (name)'
];
export const PARTNERS_RESET_TABLES = ['realtor_partners'];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const realDate = s => { const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const pacificToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/* People fields shared by every Vendors list (Dec 21, 2026): first and last name, email, phone, company.
   name is always first + last. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function splitPersonName(n) {
  const w = String(n || '').trim().split(/\s+/).filter(Boolean);
  return w.length < 2 ? { first: w[0] || '', last: '' } : { first: w.slice(0, -1).join(' '), last: w[w.length - 1] };
}
/* Check first/last name, email and phone (from firstName/lastName, or a single name to split). */
export function cleanPerson(d, who) {
  let first = text(d.firstName, 60), last = text(d.lastName, 80);
  if (!first && !last && text(d.name, 120)) ({ first, last } = splitPersonName(text(d.name, 120)));
  if (!first && !last) return { error: `Enter the ${who}’s first and last name.` };
  const email = text(d.email, 200).toLowerCase();
  if (email && !EMAIL.test(email)) return { error: 'Enter a valid email, like name@company.com.' };
  const phone = text(d.phone, 40);
  if (phone && phone.replace(/\D/g, '').length < 10) return { error: 'Enter the phone number with area code.' };
  return { first, last, name: [first, last].filter(Boolean).join(' '), email, phone };
}
/* Add the person columns to an existing table and fill first/last from the old single name. */
export async function personColumnsMigrate(env, table, extra = []) {
  const cols = (await env.DB.prepare(`PRAGMA table_info(${table})`).all()).results.map(c => c.name);
  if (!cols.length) return;
  for (const [c, t] of [['first_name', 'TEXT'], ['last_name', 'TEXT'], ['email', 'TEXT'], ['phone', 'TEXT'], ...extra])
    if (!cols.includes(c)) await addColumn(env, `ALTER TABLE ${table} ADD COLUMN ${c} ${t}`);
  for (const r of (await env.DB.prepare(`SELECT id, name FROM ${table} WHERE first_name IS NULL AND last_name IS NULL`).all()).results) {
    const n = splitPersonName(r.name);
    await env.DB.prepare(`UPDATE ${table} SET first_name = ?, last_name = ? WHERE id = ?`).bind(n.first, n.last, r.id).run();
  }
}
const migrated = new WeakSet();
/* Realtor partner IDs become RP-0001, RP-0002… (oldest first); links from contacts follow. Runs once per start-up. */
export async function partnersMigrate(env) {
  if (migrated.has(env.DB)) return;
  await personColumnsMigrate(env, 'realtor_partners', [['brokerage', 'TEXT']]);
  const rows = (await env.DB.prepare('SELECT id FROM realtor_partners ORDER BY created_at, id').all()).results;
  const odd = rows.filter(r => !/^RP-\d{4,}$/.test(r.id));
  if (odd.length) {
    let n = Math.max(0, ...rows.filter(r => /^RP-\d{4,}$/.test(r.id)).map(r => Number(r.id.slice(3))));
    for (const r of odd) {
      const nid = 'RP-' + String(++n).padStart(4, '0');
      await env.DB.batch([
        env.DB.prepare('UPDATE realtor_partners SET id = ? WHERE id = ?').bind(nid, r.id),
        env.DB.prepare('UPDATE leads SET referred_by_ref = ? WHERE referred_by_ref = ?').bind(nid, r.id)
      ]).catch(() => null);
    }
  }
  migrated.add(env.DB);
}

const out = r => ({
  id: r.id, name: r.name, firstName: r.first_name || '', lastName: r.last_name || '', email: r.email || '', phone: r.phone || '', brokerage: r.brokerage || '',
  state: r.state || '', listReports: r.listreports || 'Not asked', active: !!r.active,
  lastContacted: r.last_contacted || '', comments: r.comments || '', createdBy: r.created_by || '', updatedAt: r.updated_at
});

export async function partnersState(env, isAdmin) {
  if (!isAdmin) return [];
  const rows = (await env.DB.prepare('SELECT * FROM realtor_partners ORDER BY lower(name)').all()).results;
  return rows.map(out);
}

/* Check and clean one partner. Returns { row } or { error }. */
function clean(d) {
  const p = cleanPerson(d, 'partner');
  if (p.error) return p;
  const name = p.name;
  const state = partnerState(d.state);
  if (state && !PARTNER_STATES.includes(state)) return { error: `"${text(d.state, 30)}" is not a US state. Use a two-letter code like NV.` };
  const lrRaw = String(d.listReports == null ? '' : d.listReports).trim();
  const listReports = LISTREPORTS_CHOICES.find(x => x.toLowerCase() === lrRaw.toLowerCase()) || (yes(lrRaw) ? 'Yes' : no(lrRaw) ? 'No' : 'Not asked');
  const active = d.active === false || d.active === 0 || no(d.active) ? 0 : 1;
  const last = text(d.lastContacted, 10);
  if (last) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(last) || !realDate(last) || last < '2000-01-01') return { error: 'Enter a real Last Contacted date.' };
    if (last > pacificToday()) return { error: 'Last Contacted cannot be in the future.' };
  }
  return { row: { name, first: p.first, last_: p.last, email: p.email, phone: p.phone, brokerage: text(d.brokerage, 160), state, listReports, active, last, comments: text(d.comments, 2000) } };
}

/* partner.save, partner.delete, partner.contacted. Returns a Response, or null for any other action. */
export async function partnersAction(env, ctx, action, payload) {
  if (!/^partner\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';
  const id = text(payload && payload.id, 60);

  if (action === 'partner.delete') {
    await env.DB.prepare('DELETE FROM realtor_partners WHERE id = ?').bind(id).run();
    // Contacts they referred keep the name as typed text.
    await env.DB.prepare('UPDATE leads SET referred_by_ref = NULL WHERE referred_by_ref = ?').bind(id).run().catch(() => null);
    return json({ ok: true });
  }
  if (action === 'partner.contacted') {
    const today = pacificToday();
    const res = await env.DB.prepare('UPDATE realtor_partners SET last_contacted = ?, updated_at = ? WHERE id = ?').bind(today, now, id).run();
    return json({ ok: true, lastContacted: today, changed: res.meta ? res.meta.changes : undefined });
  }
  if (action !== 'partner.save') return json({ ok: false, error: 'Unknown action.' }, 400);

  const c = clean(payload || {});
  if (c.error) return json({ ok: false, error: c.error }, 400);
  const r = c.row;
  const dupe = await env.DB.prepare('SELECT id FROM realtor_partners WHERE lower(name) = lower(?) AND state IS ? AND id <> ?').bind(r.name, r.state || null, id || '').first();
  if (dupe) return json({ ok: false, error: `${r.name}${r.state ? ' (' + r.state + ')' : ''} is already in Realtor partners.` }, 400);
  await partnersMigrate(env);
  let rowId = id;
  if (!rowId) {
    const max = await env.DB.prepare("SELECT MAX(CAST(substr(id, 4) AS INTEGER)) n FROM realtor_partners WHERE id GLOB 'RP-[0-9]*'").first();
    rowId = 'RP-' + String((Number(max && max.n) || 0) + 1).padStart(4, '0');
  }
  await env.DB.prepare(`INSERT INTO realtor_partners (id, name, first_name, last_name, email, phone, brokerage, state, listreports, active, last_contacted, comments, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET name = excluded.name, first_name = excluded.first_name, last_name = excluded.last_name, email = excluded.email, phone = excluded.phone,
      brokerage = excluded.brokerage, state = excluded.state, listreports = excluded.listreports, active = excluded.active,
      last_contacted = excluded.last_contacted, comments = excluded.comments, updated_at = excluded.updated_at`)
    .bind(rowId, r.name, r.first, r.last_, r.email || null, r.phone || null, r.brokerage || null, r.state || null, r.listReports, r.active, r.last || null, r.comments, by, now, now).run();
  return json({ ok: true, id: rowId });
}
