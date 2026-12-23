/**
 * Showings (Dec 22, 2026): the homes Janardhan shows a buyer, and what happens with each one.
 *
 * One row per home per contact (client_homes, IDs SH-0001…). Each home moves through stages:
 *   Suggested → Showing scheduled → Toured → Watch list / Second showing → Offer → Under contract → Closed,
 *   or Rejected (with a reason) / Offer lost / Off market.
 * Admins see and change everything. A buyer signed in with the same email as the contact sees their own homes
 * (shared ones only, without the agent's notes or rating) and can answer: Love it, Watch, Not for me (with a
 * reason), or Request a showing, plus a comment. Every change is written to the contact's history.
 */
import { getDropdowns } from './dropdowns.js';
import { notifyAdmins } from './push.js';

export const SHOWING_STAGES = ['Suggested', 'Showing scheduled', 'Toured', 'Second showing', 'Watch list', 'Offer', 'Under contract', 'Closed', 'Rejected', 'Offer lost', 'Off market'];
export const OFFER_STATUSES = ['Drafting', 'Submitted', 'Countered', 'Accepted', 'Rejected', 'Withdrawn'];
export const BUYER_REACTIONS = ['Love', 'Watch', 'Pass', 'Tour'];
export const REJECT_REASONS = ['Price', 'Location', 'Layout', 'Condition', 'Size', 'HOA', 'Schools', 'Lot / yard', 'Noise / traffic', 'Sold to someone else', 'Other'];

export const SHOWINGS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS client_homes (
    id TEXT PRIMARY KEY, lead_id TEXT NOT NULL, listing_key TEXT, mls TEXT, address TEXT NOT NULL, city TEXT,
    price INTEGER, cur_price INTEGER, beds REAL, baths REAL, sqft INTEGER, photo TEXT, assumable INTEGER NOT NULL DEFAULT 0,
    listing_status TEXT, stage TEXT NOT NULL DEFAULT 'Suggested', showing_at TEXT, rating INTEGER, reject_reason TEXT,
    notes TEXT, offer_amount INTEGER, offer_date TEXT, offer_status TEXT, shared INTEGER NOT NULL DEFAULT 1,
    buyer_reaction TEXT, buyer_reason TEXT, buyer_comment TEXT, buyer_at TEXT, buyer_seen INTEGER NOT NULL DEFAULT 1,
    created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS client_homes_lead ON client_homes (lead_id)',
  'CREATE INDEX IF NOT EXISTS client_homes_showing ON client_homes (showing_at)'
];
export const SHOWINGS_RESET_TABLES = ['client_homes'];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const money = v => { const n = Math.round(Number(String(v == null ? '' : v).replace(/[$,\s]/g, ''))); return Number.isFinite(n) && n > 0 ? n : null; };
const num = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
const realDate = s => { const d = new Date(s + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const usd = n => '$' + Number(n || 0).toLocaleString('en-US');
/* "2026-12-28T10:30" (Las Vegas time) → "Dec 28 at 10:30 AM". */
export function whenText(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(String(v || ''));
  if (!m) return '';
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1];
  if (!m[4]) return `${mon} ${Number(m[3])}`;
  const h = Number(m[4]), ap = h >= 12 ? 'PM' : 'AM';
  return `${mon} ${Number(m[3])} at ${h % 12 || 12}:${m[5]} ${ap}`;
}

const out = r => ({
  id: r.id, leadId: r.lead_id, listingKey: r.listing_key || '', mls: r.mls || '', address: r.address, city: r.city || '',
  price: r.price || null, curPrice: r.cur_price || null, beds: r.beds, baths: r.baths, sqft: r.sqft, photo: r.photo || '',
  assumable: !!r.assumable, listingStatus: r.listing_status || '', stage: r.stage, showingAt: r.showing_at || '',
  rating: r.rating || null, rejectReason: r.reject_reason || '', notes: r.notes || '', offerAmount: r.offer_amount || null,
  offerDate: r.offer_date || '', offerStatus: r.offer_status || '', shared: !!r.shared,
  buyerReaction: r.buyer_reaction || '', buyerReason: r.buyer_reason || '', buyerComment: r.buyer_comment || '', buyerAt: r.buyer_at || '',
  buyerNew: !r.buyer_seen, createdBy: r.created_by || '', createdAt: r.created_at, updatedAt: r.updated_at
});
/* What a buyer may see: no agent notes, rating or private fields. */
const buyerOut = r => ({
  id: r.id, address: r.address, city: r.city || '', mls: r.mls || '', listingKey: r.listing_key || '', price: r.cur_price || r.price || null,
  beds: r.beds, baths: r.baths, sqft: r.sqft, photo: r.photo || '', stage: r.stage, showingAt: r.showing_at || '',
  offerStatus: ['Under contract', 'Closed'].includes(r.stage) || r.offer_status ? (r.offer_status || '') : '',
  buyerReaction: r.buyer_reaction || '', buyerReason: r.buyer_reason || '', buyerComment: r.buyer_comment || ''
});

/* Admins: every home. A signed-in buyer: their own shared homes (contacts with the same email). */
export async function showingsState(env, isAdmin, user) {
  if (isAdmin) return (await env.DB.prepare('SELECT * FROM client_homes ORDER BY updated_at DESC').all()).results.map(out);
  if (!user || !user.email) return [];
  const rows = (await env.DB.prepare(`SELECT h.* FROM client_homes h JOIN leads l ON l.id = h.lead_id
    WHERE lower(l.email) = lower(?) AND h.shared = 1 ORDER BY (h.showing_at IS NULL), h.showing_at, h.updated_at DESC`).bind(user.email).all()).results;
  return rows.map(buyerOut);
}

async function nextId(env) {
  const r = await env.DB.prepare("SELECT MAX(CAST(substr(id, 4) AS INTEGER)) n FROM client_homes WHERE id GLOB 'SH-[0-9]*'").first();
  return 'SH-' + String((Number(r && r.n) || 0) + 1).padStart(4, '0');
}
const note = (env, leadId, body, by, now) => env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
  .bind('N-' + crypto.randomUUID(), leadId, 'status', body, '', by, now);

export async function showingsAction(env, ctx, action, payload) {
  if (!/^showing\./.test(action)) return null;
  payload = payload || {};
  const now = new Date().toISOString(), by = ctx.user ? ctx.user.name : 'Admin';

  /* ---------- Buyer: answer about one of their homes ---------- */
  if (action === 'showing.react') {
    if (!ctx.user || !ctx.user.email) return json({ ok: false, error: 'Sign in to answer.' }, 401);
    const id = text(payload.id, 20);
    const row = await env.DB.prepare(`SELECT h.*, l.email AS lead_email, l.first_name AS lead_first, l.last_name AS lead_last, l.name AS lead_name FROM client_homes h JOIN leads l ON l.id = h.lead_id WHERE h.id = ?`).bind(id).first();
    if (!row || !row.shared || String(row.lead_email || '').toLowerCase() !== String(ctx.user.email).toLowerCase()) return json({ ok: false, error: 'That home is not on your list.' }, 404);
    const reaction = BUYER_REACTIONS.includes(payload.reaction) ? payload.reaction : (payload.reaction === '' ? '' : row.buyer_reaction || '');
    const reason = reaction === 'Pass' ? text(payload.reason, 60) : '';
    const comment = text(payload.comment, 1000);
    await env.DB.batch([
      env.DB.prepare('UPDATE client_homes SET buyer_reaction = ?, buyer_reason = ?, buyer_comment = ?, buyer_at = ?, buyer_seen = 0, updated_at = ? WHERE id = ?')
        .bind(reaction || null, reason || null, comment || null, now, now, id),
      note(env, row.lead_id, `Buyer feedback on ${row.address} (${id}): ${{ Love: 'Loves it', Watch: 'Wants to watch it', Pass: 'Not for them', Tour: 'Asked for a showing', '': 'Cleared their answer' }[reaction]}${reason ? ' — ' + reason : ''}${comment ? '. “' + comment + '”' : ''}`, ctx.user.name || 'Buyer', now)
    ]);
    if (reaction || comment) await notifyAdmins(env, 'feedback', {
      title: `${[row.lead_first, row.lead_last].filter(Boolean).join(' ') || row.lead_name || ctx.user.name || 'Buyer'}: ${{ Love: '♥ loves it', Watch: '👁 watching', Pass: '✕ not for them', Tour: '📅 wants a showing', '': 'left a note' }[reaction]}`,
      body: `${row.address}${reason ? ' — ' + reason : ''}${comment ? ' · “' + comment.slice(0, 100) + '”' : ''}`,
      url: `/?app=admin&go=lead:${row.lead_id}#studio/admin`, tag: 'fb-' + id, urgent: reaction === 'Tour'
    });
    return json({ ok: true });
  }

  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const id = text(payload.id, 20);

  if (action === 'showing.delete') {
    const row = await env.DB.prepare('SELECT lead_id, address FROM client_homes WHERE id = ?').bind(id).first();
    if (!row) return json({ ok: true });
    await env.DB.batch([env.DB.prepare('DELETE FROM client_homes WHERE id = ?').bind(id), note(env, row.lead_id, `Removed ${row.address} (${id}) from their homes list.`, by, now)]);
    return json({ ok: true });
  }
  if (action === 'showing.seen') {
    await env.DB.prepare('UPDATE client_homes SET buyer_seen = 1 WHERE lead_id = ?').bind(text(payload.leadId, 60)).run();
    return json({ ok: true });
  }
  if (action !== 'showing.save') return json({ ok: false, error: 'Unknown showings action.' }, 400);

  const before = id ? await env.DB.prepare('SELECT * FROM client_homes WHERE id = ?').bind(id).first() : null;
  if (id && !before) return json({ ok: false, error: 'That home is no longer on the list.' }, 404);
  const leadId = before ? before.lead_id : text(payload.leadId, 60);
  const lead = await env.DB.prepare('SELECT id, first_name, last_name, name FROM leads WHERE id = ?').bind(leadId).first();
  if (!lead) return json({ ok: false, error: 'Pick the contact (buyer) first.' }, 400);
  const has = k => Object.prototype.hasOwnProperty.call(payload, k);
  const pick = (k, col, fn) => has(k) ? fn(payload[k]) : (before ? before[col] : null);

  const address = pick('address', 'address', v => text(v, 200));
  if (!address) return json({ ok: false, error: 'Enter the home’s address or MLS #.' }, 400);
  const listingKey = pick('listingKey', 'listing_key', v => text(v, 60) || null);
  const mls = pick('mls', 'mls', v => text(v, 30).replace(/^GLVAR/i, '') || null);
  if (!before && (listingKey || mls)) {
    const dup = await env.DB.prepare('SELECT id FROM client_homes WHERE lead_id = ? AND ((listing_key IS NOT NULL AND listing_key = ?) OR (mls IS NOT NULL AND mls = ?))').bind(leadId, listingKey || '', mls || '').first();
    if (dup) return json({ ok: false, error: `This home is already on their list (${dup.id}).`, id: dup.id }, 400);
  }
  const stage = pick('stage', 'stage', v => SHOWING_STAGES.includes(v) ? v : null) || (before ? before.stage : 'Suggested');
  let showingAt = pick('showingAt', 'showing_at', v => { v = text(v, 16); return /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(v) && realDate(v.slice(0, 10)) ? v : null; });
  if (has('showingAt') && text(payload.showingAt, 16) && !showingAt) return json({ ok: false, error: 'Enter the showing date and time.' }, 400);
  const lists = await getDropdowns(env).catch(() => ({}));
  const reasons = lists['showing.reject'] || REJECT_REASONS;
  const rejectReason = pick('rejectReason', 'reject_reason', v => { v = text(v, 60); return !v ? null : reasons.includes(v) || (before && before.reject_reason === v) ? v : null; });
  if (has('rejectReason') && text(payload.rejectReason, 60) && !rejectReason) return json({ ok: false, error: 'Choose a reason from the list.' }, 400);
  const rating = pick('rating', 'rating', v => { const n = Math.round(Number(v)); return n >= 1 && n <= 5 ? n : null; });
  const offerAmount = pick('offerAmount', 'offer_amount', money);
  const offerDate = pick('offerDate', 'offer_date', v => { v = text(v, 10); return realDate(v) ? v : null; });
  let offerStatus = pick('offerStatus', 'offer_status', v => OFFER_STATUSES.includes(v) ? v : null);
  let st = stage;
  // An accepted offer puts the home under contract; a rejected or withdrawn one ends the offer.
  if (has('offerStatus') && offerStatus !== (before && before.offer_status)) {
    if (offerStatus === 'Accepted' && !['Under contract', 'Closed'].includes(st)) st = 'Under contract';
    else if (['Rejected', 'Withdrawn'].includes(offerStatus) && st === 'Offer') st = 'Offer lost';
    else if (['Drafting', 'Submitted', 'Countered'].includes(offerStatus) && !['Offer', 'Under contract', 'Closed'].includes(st)) st = 'Offer';
  }
  if (has('stage') && payload.stage === 'Showing scheduled' && !showingAt) return json({ ok: false, error: 'Enter the showing date and time.' }, 400);
  const row = {
    address, city: pick('city', 'city', v => text(v, 80) || null), listingKey, mls,
    price: pick('price', 'price', money), curPrice: pick('curPrice', 'cur_price', money),
    beds: pick('beds', 'beds', num), baths: pick('baths', 'baths', num), sqft: pick('sqft', 'sqft', v => { const n = num(v); return n == null ? null : Math.round(n); }),
    photo: pick('photo', 'photo', v => { v = text(v, 500); return /^https?:\/\/|^assets\//.test(v) ? v : null; }),
    assumable: pick('assumable', 'assumable', v => v === true || v === 1 || v === '1' || v === 'Yes' ? 1 : 0) || 0,
    listingStatus: pick('listingStatus', 'listing_status', v => text(v, 40) || null),
    stage: st, showingAt, rating, rejectReason: st === 'Rejected' ? rejectReason : (has('rejectReason') ? rejectReason : before && before.reject_reason),
    notes: pick('notes', 'notes', v => text(v, 4000) || null), offerAmount, offerDate, offerStatus,
    shared: has('shared') ? (payload.shared === false || payload.shared === 0 || payload.shared === 'No' ? 0 : 1) : (before ? before.shared : 1)
  };
  if (!row.curPrice && row.price) row.curPrice = row.price;
  const rid = before ? before.id : await nextId(env);
  const stmts = [env.DB.prepare(`INSERT INTO client_homes (id, lead_id, listing_key, mls, address, city, price, cur_price, beds, baths, sqft, photo, assumable, listing_status,
      stage, showing_at, rating, reject_reason, notes, offer_amount, offer_date, offer_status, shared, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET listing_key = excluded.listing_key, mls = excluded.mls, address = excluded.address, city = excluded.city, price = excluded.price,
        cur_price = excluded.cur_price, beds = excluded.beds, baths = excluded.baths, sqft = excluded.sqft, photo = excluded.photo, assumable = excluded.assumable,
        listing_status = excluded.listing_status, stage = excluded.stage, showing_at = excluded.showing_at, rating = excluded.rating, reject_reason = excluded.reject_reason,
        notes = excluded.notes, offer_amount = excluded.offer_amount, offer_date = excluded.offer_date, offer_status = excluded.offer_status, shared = excluded.shared,
        updated_at = excluded.updated_at`)
    .bind(rid, leadId, row.listingKey, row.mls, row.address, row.city, row.price, row.curPrice, row.beds, row.baths, row.sqft, row.photo, row.assumable, row.listingStatus,
      row.stage, row.showingAt, row.rating, row.rejectReason, row.notes, row.offerAmount, row.offerDate, row.offerStatus, row.shared, by, now, now)];
  // History on the contact: added, stage changes, a showing (re)scheduled, offer changes.
  const where = `${row.address}${row.mls ? ' (MLS ' + row.mls + ')' : ''}`;
  if (!before) stmts.push(note(env, leadId, `Added ${where} to their homes list as ${rid}${row.stage !== 'Suggested' ? ' — ' + row.stage : ''}${row.showingAt ? ', showing ' + whenText(row.showingAt) : ''}.`, by, now));
  else {
    const parts = [];
    if (before.stage !== row.stage) parts.push(row.stage === 'Rejected' && row.rejectReason ? `Rejected (${row.rejectReason})` : row.stage);
    if ((before.showing_at || '') !== (row.showingAt || '') && row.showingAt) parts.push('showing ' + whenText(row.showingAt));
    if ((before.offer_status || '') !== (row.offerStatus || '') && row.offerStatus) parts.push(`offer ${row.offerStatus.toLowerCase()}${row.offerAmount ? ' at ' + usd(row.offerAmount) : ''}`);
    else if ((before.offer_amount || null) !== (row.offerAmount || null) && row.offerAmount) parts.push('offer ' + usd(row.offerAmount));
    if (parts.length) stmts.push(note(env, leadId, `${where} (${rid}): ${parts.join(', ')}.`, by, now));
  }
  await env.DB.batch(stmts);
  return json({ ok: true, id: rid, stage: row.stage });
}
