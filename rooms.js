/**
 * Rooms & Roommates (Dec 27, 2026): free room rentals and roommate search for the Las Vegas Valley, at /rooms.
 *
 *  - Owners, and tenants with a spare room, post a home and its rooms (room_homes RH-0001…, room_units).
 *  - People looking for a roommate post a profile (room_seekers). Only signed-in people can see profiles.
 *  - Accounts are optional. Anyone can search. To post or send a message without an account, a visitor gives a name and
 *    email and types the 6-digit code we email them. That makes a "guest": a row in room_guests, used here as user id
 *    minus its own id, remembered by the rooms_key cookie. A guest is never signed in to the rest of the site or an admin.
 *  - Messages stay on the site (room_threads, room_messages). Emails, phone numbers and street addresses are never
 *    sent to another user; people share them themselves in a message.
 *  - Every new or edited post waits for an admin (Pending → Live). Admins also see reports and can block a user.
 *  - A post is hidden 60 days after it was last confirmed, until the poster clicks "Still available".
 *
 * Advertising and introductions only: no rent, deposit or application goes through the site.
 * Fair housing: posts have no field for who the tenant should be, matching never uses a protected trait, and wording
 * that may describe a preferred tenant is flagged for the admin. Stays are at least 31 days, because 30 days or
 * less is a short-term rental that needs a license.
 *
 * Photos are resized in the browser and kept in the BACKUPS bucket under room-photos/ (backups.js leaves them alone).
 */
import { readFlags, audit, EMAIL_RE } from './assumable-automation.js';
import { sendCloudflareOtpEmail } from './auth.js';
import { notifyAdmins } from './push.js';

export const ROOMS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS room_homes (
    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, poster TEXT NOT NULL, title TEXT NOT NULL, address TEXT NOT NULL,
    city TEXT NOT NULL, area TEXT, zip TEXT NOT NULL, lat REAL, lng REAL, home_type TEXT, bedrooms INTEGER, people INTEGER,
    utilities TEXT, features TEXT, smoking TEXT, pets TEXT, min_months INTEGER NOT NULL DEFAULT 1, description TEXT, rules TEXT,
    status TEXT NOT NULL DEFAULT 'Pending', flags TEXT, review_note TEXT, reviewed_by TEXT, reviewed_at TEXT,
    confirmed_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS room_homes_status ON room_homes (status)',
  `CREATE TABLE IF NOT EXISTS room_units (
    id TEXT PRIMARY KEY, home_id TEXT NOT NULL, name TEXT NOT NULL, rent INTEGER NOT NULL, deposit INTEGER, available TEXT,
    bath TEXT, furnished INTEGER NOT NULL DEFAULT 0, size TEXT, status TEXT NOT NULL DEFAULT 'Available', sort INTEGER NOT NULL DEFAULT 0)`,
  'CREATE INDEX IF NOT EXISTS room_units_home ON room_units (home_id)',
  `CREATE TABLE IF NOT EXISTS room_photos (
    id TEXT PRIMARY KEY, home_id TEXT NOT NULL, user_id INTEGER NOT NULL, sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS room_photos_home ON room_photos (home_id)',
  `CREATE TABLE IF NOT EXISTS room_seekers (
    id TEXT PRIMARY KEY, user_id INTEGER UNIQUE NOT NULL, name TEXT NOT NULL, budget INTEGER NOT NULL, areas TEXT, move_in TEXT, months INTEGER,
    sleep TEXT, tidy TEXT, guests TEXT, smoking TEXT, pets TEXT, home_work TEXT, about TEXT,
    status TEXT NOT NULL DEFAULT 'Pending', flags TEXT, review_note TEXT, reviewed_by TEXT, reviewed_at TEXT,
    confirmed_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS room_threads (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, ref_id TEXT NOT NULL, about TEXT, from_user INTEGER NOT NULL, to_user INTEGER NOT NULL,
    created_at TEXT NOT NULL, last_at TEXT NOT NULL, UNIQUE (kind, ref_id, from_user))`,
  `CREATE TABLE IF NOT EXISTS room_messages (
    id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, sender INTEGER NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT)`,
  'CREATE INDEX IF NOT EXISTS room_messages_thread ON room_messages (thread_id, created_at)',
  `CREATE TABLE IF NOT EXISTS room_reports (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, ref_id TEXT NOT NULL, user_id INTEGER NOT NULL, reason TEXT NOT NULL, details TEXT,
    status TEXT NOT NULL DEFAULT 'Open', closed_by TEXT, closed_at TEXT, created_at TEXT NOT NULL)`,
  // by_user 0 = blocked from Rooms by an admin; otherwise one person blocked another.
  'CREATE TABLE IF NOT EXISTS room_guests (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, phone TEXT, created_at TEXT NOT NULL)',
  // uid: a site account's id, or minus the guest's id.
  'CREATE TABLE IF NOT EXISTS room_keys (hash TEXT PRIMARY KEY, uid INTEGER NOT NULL, created_at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS room_codes (id TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL, code_hash TEXT NOT NULL, ip_hash TEXT, tries INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)',
  `CREATE TABLE IF NOT EXISTS room_blocks (by_user INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (by_user, user_id))`
];
export const ROOMS_RESET_TABLES = ['room_homes', 'room_units', 'room_photos', 'room_seekers', 'room_threads', 'room_messages', 'room_reports', 'room_blocks', 'room_guests', 'room_keys', 'room_codes'];
/** Columns added after the first release. */
export async function roomsColumns(env, addColumn) {
  const cols = (await env.DB.prepare('PRAGMA table_info(room_units)').all()).results || [];
  if (cols.length && !cols.some(c => c.name === 'period')) await addColumn(env, "ALTER TABLE room_units ADD COLUMN period TEXT NOT NULL DEFAULT 'month'");
}
/* Everyone who can post or write here: site accounts and guests. */
const PEOPLE = '(SELECT id, name, email, phone FROM users UNION ALL SELECT -id AS id, name, email, phone FROM room_guests)';

export const PHOTO_PREFIX = 'room-photos/';
const MAX = { homes: 10, rooms: 12, photos: 12, photoBytes: 1500000 };
const FRESH_DAYS = 60;
export const CHOICES = {
  poster: ['Owner', 'Tenant'],
  city: ['Las Vegas', 'Henderson', 'North Las Vegas', 'Boulder City'],
  area: ['Summerlin', 'Centennial Hills', 'Downtown', 'Spring Valley', 'Southwest / Enterprise', 'Paradise / UNLV', 'East Las Vegas', 'Silverado Ranch', 'Green Valley', 'Anthem / Inspirada', 'Central Henderson', 'Lake Las Vegas / Cadence', 'Aliante', 'North Las Vegas', 'Boulder City', 'Other'],
  homeType: ['House', 'Townhome', 'Condo', 'Apartment', 'Casita / guest house'],
  utilities: ['All included', 'Split evenly', 'Flat monthly amount', 'Tenant pays own'],
  features: ['Wi-Fi', 'Laundry in home', 'Kitchen use', 'Parking', 'Garage space', 'Pool', 'Private entrance', 'Air conditioning', 'Near bus line', 'Step-free entry'],
  smoking: ['No smoking', 'Outside only', 'Allowed'],
  pets: ['No pets', 'Ask first', 'Pets OK'],
  bath: ['Private bath', 'Shared bath'],
  size: ['Small', 'Medium', 'Large / primary'],
  sleep: ['Early to bed', 'Night owl', 'Flexible'],
  tidy: ['Very tidy', 'Average', 'Relaxed'],
  guests: ['Rarely', 'Sometimes', 'Often'],
  mySmoking: ['I don\u2019t smoke', 'I smoke outside'],
  myPets: ['No pets, prefer none', 'No pets, fine with them', 'I have a pet'],
  homeWork: ['Mostly out', 'Work from home', 'A mix'],
  report: ['Scam or fake', 'Already rented', 'Discrimination', 'Harassment', 'Wrong information', 'Other']
};
/* Las Vegas Valley only (Dec 27, 2026): ZIP codes and map limits. */
export const valleyZip = z => /^891\d\d$/.test(z) || ['89002', '89005', '89011', '89012', '89014', '89015', '89030', '89031', '89032', '89033', '89036', '89044', '89052', '89074', '89081', '89084', '89085', '89086', '89087'].includes(z);
const inValley = (lat, lng) => lat > 35.85 && lat < 36.45 && lng > -115.5 && lng < -114.75;

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const bad = (error, status = 400) => json({ ok: false, error }, status);
const text = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, n);
const line = (v, n) => text(v, 5000).replace(/\s+/g, ' ').slice(0, n);
const pick = (list, v) => CHOICES[list].includes(v) ? v : '';
const picks = (list, v) => (Array.isArray(v) ? v : []).filter(x => CHOICES[list].includes(x));
const int = (v, lo, hi) => { const s = String(v == null ? '' : v).replace(/[$,\s]/g, ''); if (!s) return null; const n = Number(s); return Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n) : NaN; };
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const list = v => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const first = n => line(n, 80).split(' ')[0].slice(0, 30) || 'Member';
const freshCut = () => new Date(Date.now() - FRESH_DAYS * 864e5).toISOString();
const all = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results || [];
const one = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).first();
const run = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).run();
const NOT_BANNED = 'NOT EXISTS (SELECT 1 FROM room_blocks b WHERE b.by_user = 0 AND b.user_id = ';

/* Wording an admin should look at before a post goes live. It is a prompt to look, not a legal decision. */
const WORDING = [
  [/\b(?:no|without)\s+(?:kids?|child(?:ren)?|famil(?:y|ies)|infants?|bab(?:y|ies))\b|\badults? only\b|\bsingles? only\b|\bno pregnan/i, 'children or family'],
  [/\b(?:fe)?males?\b|\b(?:ladies|women|men|girls?|guys?|boys?|gentlem[ae]n|bachelors?)\b/i, 'sex or gender'],
  [/\b(?:christians?|muslims?|jewish|jews?|hindus?|catholics?|mormons?|buddhists?|sikhs?|atheists?)\b/i, 'religion'],
  [/\b(?:whites?|blacks?|asians?|hispanics?|latin[oax]s?|indians?|chinese|filipin[oa]s?|mexicans?|caucasians?|africans?|arabs?|koreans?)\s+(?:only|preferred|people|person|tenants?|roommates?|famil)/i, 'race or national origin'],
  [/\b(?:english|spanish|hindi|telugu|tagalog|chinese|korean)[- ]speak/i, 'language / national origin'],
  [/\b(?:gay|lesbian|lgbt\w*|trans(?:gender)?|straight)\b/i, 'sexual orientation or gender identity'],
  [/\b(?:disabled|disabilit|handicap|wheelchair|able[- ]bodied|mental(?:ly)? (?:ill|health)|service (?:animal|dog))/i, 'disability'],
  [/\b(?:section\s?8|vouchers?|ssi|ssdi|welfare)\b/i, 'source of income'],
  [/\b(?:citizens?|immigrants?|undocumented|visa)\b/i, 'national origin']
];
const CONTACT = /[\w.+-]+@[\w-]+\.\w{2,}|(?:\+?1[\s.-]*)?\(?\b\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}\b/;
export function wordingFlags(...parts) {
  const t = parts.join(' \n '), out = [];
  for (const [re, label] of WORDING) { const m = re.exec(t); if (m) out.push(`“${m[0]}” (${label})`); }
  if (CONTACT.test(t)) out.push('phone number or email in the text');
  if (/\b(?:nightly|per night|short[- ]term|airbnb|vrbo)\b/i.test(t)) out.push('may be a short-term stay');
  if (/\b(?:western union|moneygram|gift cards?|wire (?:me|the)|bitcoin|crypto)\b/i.test(t)) out.push('possible scam wording');
  return out;
}

/* ---------- What each person may see ---------- */
const unitOut = u => ({ id: u.id, name: u.name, rent: u.rent, period: u.period === 'week' ? 'week' : 'month', deposit: u.deposit, available: u.available || '', bath: u.bath || '', furnished: !!u.furnished, size: u.size || '', status: u.status });
function homeOut(h, units, photos, full) {
  const o = {
    id: h.id, poster: h.poster, posterName: first(h.user_name), title: h.title, city: h.city, area: h.area || '', zip: h.zip,
    // About half a mile: enough for the map, not enough to find the house.
    lat: h.lat == null ? null : Math.round(h.lat * 100) / 100, lng: h.lng == null ? null : Math.round(h.lng * 100) / 100,
    homeType: h.home_type || '', bedrooms: h.bedrooms, people: h.people, utilities: h.utilities || '', features: list(h.features),
    smoking: h.smoking || '', pets: h.pets || '', minMonths: h.min_months, description: h.description || '', rules: h.rules || '',
    confirmedAt: h.confirmed_at, rooms: units.map(unitOut), photos: photos.map(p => p.id)
  };
  if (full) Object.assign(o, { address: h.address, lat: h.lat, lng: h.lng, status: h.status, reviewNote: h.review_note || '', createdAt: h.created_at, updatedAt: h.updated_at, stale: h.status === 'Live' && h.confirmed_at < freshCut() });
  return o;
}
async function withParts(env, homes, full) {
  if (!homes.length) return [];
  const units = [], photos = [];
  for (let i = 0; i < homes.length; i += 80) {
    const ids = homes.slice(i, i + 80).map(h => h.id), q = ids.map(() => '?').join(',');
    units.push(...await all(env, `SELECT * FROM room_units WHERE home_id IN (${q}) ORDER BY sort, id`, ...ids));
    photos.push(...await all(env, `SELECT id, home_id FROM room_photos WHERE home_id IN (${q}) ORDER BY sort, created_at`, ...ids));
  }
  return homes.map(h => homeOut(h, units.filter(u => u.home_id === h.id), photos.filter(p => p.home_id === h.id), full));
}
const LIVE_HOMES = `SELECT h.*, u.name AS user_name FROM room_homes h JOIN ${PEOPLE} u ON u.id = h.user_id
  WHERE h.status = 'Live' AND h.confirmed_at >= ? AND ${NOT_BANNED}h.user_id)`;
const seekerOut = (s, full) => {
  const o = { id: s.id, name: s.name, budget: s.budget, areas: list(s.areas), moveIn: s.move_in || '', months: s.months, sleep: s.sleep || '', tidy: s.tidy || '', guests: s.guests || '',
    smoking: s.smoking || '', pets: s.pets || '', homeWork: s.home_work || '', about: s.about || '' };
  if (full) Object.assign(o, { status: s.status, reviewNote: s.review_note || '', stale: s.status === 'Live' && s.confirmed_at < freshCut() });
  return o;
};

/** How well two roommate profiles fit, 0–100, with the reasons. Practical answers only; no personal traits. */
export function matchScore(a, b) {
  let got = 0, max = 0; const why = [], differ = [];
  const add = (w, share, good, badText) => { max += w; got += w * share; if (share >= 0.99 && good) why.push(good); else if (share <= 0.01 && badText) differ.push(badText); };
  const shared = a.areas.filter(x => b.areas.includes(x));
  add(25, !a.areas.length || !b.areas.length ? 0.6 : shared.length ? 1 : 0, shared.length ? 'Same area: ' + shared.slice(0, 2).join(', ') : '', 'Different areas');
  const gap = Math.abs(a.budget - b.budget) / Math.max(a.budget, b.budget, 1);
  add(20, gap <= 0.15 ? 1 : gap <= 0.35 ? 0.5 : 0, 'Similar budget', 'Budgets are far apart');
  if (a.moveIn && b.moveIn) { const d = Math.abs(Date.parse(a.moveIn) - Date.parse(b.moveIn)) / 864e5; add(15, d <= 21 ? 1 : d <= 60 ? 0.5 : 0, 'Similar move-in date', 'Move-in dates are far apart'); }
  const same = (k, w, order, good, badText) => { if (!a[k] || !b[k]) return; if (order) { const d = Math.abs(CHOICES[k].indexOf(a[k]) - CHOICES[k].indexOf(b[k])); add(w, 1 - d / 2, good, badText); } else add(w, a[k] === b[k] || a[k] === 'Flexible' || b[k] === 'Flexible' ? 1 : 0, good, badText); };
  same('sleep', 12, false, 'Sleep hours fit', 'Different sleep hours');
  same('tidy', 12, true, 'Same tidiness', 'Different tidiness');
  same('guests', 6, true, 'Same view on guests', 'Different view on guests');
  if (a.smoking && b.smoking) add(5, a.smoking === b.smoking ? 1 : 0, '', 'One of you smokes');
  if (a.pets && b.pets) { const clash = (x, y) => x === 'I have a pet' && y === 'No pets, prefer none'; add(5, clash(a.pets, b.pets) || clash(b.pets, a.pets) ? 0 : 1, 'Fine on pets', 'Pets may be a problem'); }
  return { score: max ? Math.round(got / max * 100) : 0, why: why.slice(0, 4), differ: differ.slice(0, 3) };
}

/* ---------- Email ---------- */
async function email(env, to, subject, lines, link, label) {
  try {
    if (!EMAIL_RE.test(String(to || ''))) return;
    const flags = await readFlags(env), foot = 'Cherish Homes Realty · Rooms & Roommates';
    await sendCloudflareOtpEmail(env, flags, {
      to, subject, text: lines.join('\n\n') + '\n\n' + label + ': ' + link + '\n\n' + foot,
      html: `<div style="font:15px/1.6 Arial,sans-serif;color:#0a1830;max-width:560px">${lines.map(l => `<p>${esc(l)}</p>`).join('')}<p><a href="${esc(link)}" style="display:inline-block;background:#0a1830;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none">${esc(label)}</a></p><p style="color:#6b7280;font-size:13px">${foot}</p></div>`
    });
  } catch (e) { console.log('rooms email', e && e.message); }
}
async function tellAdmins(env, origin, title, body) {
  await notifyAdmins(env, 'rooms', { title, body, url: '/rooms#admin', tag: 'rooms' });
  const flags = await readFlags(env).catch(() => ({}));
  await email(env, String(flags.inquiry_notify_email || '').trim(), title, [body], origin + '/rooms#admin', 'Open Rooms review');
}

/* ---------- Actions ---------- */
async function nextId(env, table, prefix) {
  const r = await one(env, `SELECT MAX(CAST(substr(id, 4) AS INTEGER)) AS n FROM ${table}`);
  return prefix + '-' + String((Number(r && r.n) || 0) + 1).padStart(4, '0');
}
async function removeHome(env, id) {
  const photos = await all(env, 'SELECT id FROM room_photos WHERE home_id = ?', id);
  await env.DB.batch(['DELETE FROM room_photos WHERE home_id = ?', 'DELETE FROM room_units WHERE home_id = ?', 'DELETE FROM room_homes WHERE id = ?'].map(q => env.DB.prepare(q).bind(id)));
  if (env.BACKUPS && photos.length) await env.BACKUPS.delete(photos.map(p => PHOTO_PREFIX + p.id)).catch(() => {});
}
/** Called when an admin deletes an account: user ids can be used again, so nothing of theirs may stay behind. */
export async function roomsForgetUser(env, userId) {
  for (const h of await all(env, 'SELECT id FROM room_homes WHERE user_id = ?', userId)) await removeHome(env, h.id);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM room_messages WHERE thread_id IN (SELECT id FROM room_threads WHERE from_user = ? OR to_user = ?)').bind(userId, userId),
    env.DB.prepare('DELETE FROM room_threads WHERE from_user = ? OR to_user = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM room_seekers WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM room_reports WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM room_blocks WHERE by_user = ? OR user_id = ?').bind(userId, userId),
    env.DB.prepare('DELETE FROM room_keys WHERE uid = ?').bind(userId)
  ]);
}

function cleanHome(p) {
  const h = {
    poster: pick('poster', p.poster), title: line(p.title, 90), address: line(p.address, 160), city: pick('city', p.city), area: pick('area', p.area), zip: line(p.zip, 5),
    homeType: pick('homeType', p.homeType), bedrooms: int(p.bedrooms, 1, 20), people: int(p.people, 0, 30), utilities: pick('utilities', p.utilities),
    features: picks('features', p.features), smoking: pick('smoking', p.smoking), pets: pick('pets', p.pets), minMonths: int(p.minMonths, 1, 24),
    description: text(p.description, 3000), rules: text(p.rules, 1500), lat: null, lng: null
  };
  if (!h.poster) return { error: 'Choose whether you own the home or rent it.' };
  if (p.allowed !== true) return { error: h.poster === 'Tenant' ? 'Confirm that your landlord allows you to rent out the room.' : 'Confirm that you own this home or may rent it out.' };
  if (h.title.length < 5) return { error: 'Add a short title, like “Two rooms near Green Valley Ranch”.' };
  if (h.address.length < 5) return { error: 'Enter the street address. It is never shown to visitors.' };
  if (!h.city) return { error: 'Choose the city.' };
  if (!valleyZip(h.zip)) return { error: 'Enter a Las Vegas Valley ZIP code. We only cover the Las Vegas Valley for now.' };
  if (Number.isNaN(h.bedrooms) || Number.isNaN(h.people)) return { error: 'Check the number of bedrooms and people.' };
  if (h.minMonths == null) h.minMonths = 1;
  if (Number.isNaN(h.minMonths)) return { error: 'The shortest stay must be 1 to 24 months.' };
  if (p.lat != null && p.lat !== '' && p.lng != null && p.lng !== '') {
    const lat = Number(p.lat), lng = Number(p.lng);
    if (!inValley(lat, lng)) return { error: 'Put the map pin inside the Las Vegas Valley.' };
    h.lat = lat; h.lng = lng;
  }
  const rooms = Array.isArray(p.rooms) ? p.rooms : [];
  if (!rooms.length) return { error: 'Add at least one room.' };
  if (rooms.length > MAX.rooms) return { error: 'Add at most ' + MAX.rooms + ' rooms.' };
  h.rooms = [];
  for (const [i, r] of rooms.entries()) {
    const name = line(r && r.name, 60) || 'Room ' + (i + 1), period = r && r.period === 'week' ? 'week' : 'month', rent = int(r && r.rent, period === 'week' ? 25 : 100, period === 'week' ? 2500 : 10000), deposit = int(r && r.deposit, 0, 20000), available = line(r && r.available, 10);
    if (!rent) return { error: name + ': enter the rent, like ' + (period === 'week' ? '200 a week.' : '850 a month.') };
    if (Number.isNaN(deposit)) return { error: name + ': check the deposit.' };
    if (available && !isDay(available)) return { error: name + ': enter a real move-in date.' };
    h.rooms.push({ id: /^RU-[0-9a-f-]{36}$/.test(String(r.id || '')) ? r.id : '', name, rent, period, deposit, available, bath: pick('bath', r.bath), furnished: r.furnished === true ? 1 : 0, size: pick('size', r.size), status: r.status === 'Rented' ? 'Rented' : 'Available' });
  }
  return { home: h };
}

async function act(env, ctx, action, p) {
  const { user, admin, origin } = ctx, now = new Date().toISOString(), who = user.name || user.email;

  /* ----- Admin ----- */
  if (/^admin\./.test(action)) {
    if (!admin) return bad('Admins only.', 403);
    const id = line(p.id, 60);
    if (action === 'admin.review') {
      const table = p.kind === 'mate' ? 'room_seekers' : 'room_homes', ok = p.op === 'approve';
      if (!['approve', 'reject'].includes(p.op)) return bad('Unknown review action.');
      const note = text(p.note, 500);
      if (!ok && !note) return bad('Write a short reason. The poster sees it.');
      const row = await one(env, `SELECT t.*, u.email FROM ${table} t JOIN ${PEOPLE} u ON u.id = t.user_id WHERE t.id = ?`, id);
      if (!row) return bad('That post no longer exists.', 404);
      // The poster may have edited it after this page loaded: only what the admin saw is approved.
      if (p.seen && p.seen !== row.updated_at) return bad('This post was changed after you opened it. Reload and check it again.', 409);
      await run(env, `UPDATE ${table} SET status = ?, review_note = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?`, ok ? 'Live' : 'Rejected', ok ? null : note, who, now, id);
      await audit(env, who, 'rooms.' + p.op, id, row.status, ok ? 'Live' : 'Rejected: ' + note);
      const what = p.kind === 'mate' ? 'roommate profile' : `post “${row.title}”`;
      await email(env, row.email, ok ? 'Your post is live' : 'Your post needs a change', [ok ? `Your ${what} is now live.` : `Your ${what} is not live yet.`, ...(ok ? [] : ['Reason: ' + note, 'Edit it and send it again any time.'])], origin + '/rooms#mine', 'Open my posts');
      return json({ ok: true });
    }
    if (action === 'admin.closeReport') {
      await run(env, "UPDATE room_reports SET status = 'Closed', closed_by = ?, closed_at = ? WHERE id = ?", who, now, id);
      return json({ ok: true });
    }
    if (action === 'admin.ban') {
      const uid = Number(p.userId);
      if (!uid || uid === user.id) return bad('Choose another person.');
      if (p.on) await run(env, 'INSERT OR IGNORE INTO room_blocks (by_user, user_id, created_at) VALUES (0, ?, ?)', uid, now);
      else await run(env, 'DELETE FROM room_blocks WHERE by_user = 0 AND user_id = ?', uid);
      await audit(env, who, p.on ? 'rooms.block' : 'rooms.unblock', 'User ' + uid, null, null);
      return json({ ok: true });
    }
    return bad('Unknown action.');
  }

  if (await one(env, 'SELECT 1 AS x FROM room_blocks WHERE by_user = 0 AND user_id = ?', user.id)) return bad('Your account can’t use Rooms & Roommates. Contact us if you think this is a mistake.', 403);
  if (!user.email_verified) return bad('Verify your email address first, from My account.', 403);

  /* ----- Homes ----- */
  if (action === 'home.save') {
    const { home: h, error } = cleanHome(p);
    if (error) return bad(error);
    let id = line(p.id, 20);
    const cur = id ? await one(env, 'SELECT * FROM room_homes WHERE id = ? AND user_id = ?', id, user.id) : null;
    if (id && !cur) return bad('That post is not yours or no longer exists.', 404);
    if (!cur && (await one(env, 'SELECT COUNT(*) AS n FROM room_homes WHERE user_id = ?', user.id)).n >= MAX.homes) return bad('You can post up to ' + MAX.homes + ' homes.');
    const flags = JSON.stringify(wordingFlags(h.title, h.description, h.rules, ...h.rooms.map(r => r.name)));
    if (!cur) id = await nextId(env, 'room_homes', 'RH');
    const old = cur ? await all(env, 'SELECT id FROM room_units WHERE home_id = ?', id) : [];
    const v = [h.poster, h.title, h.address, h.city, h.area, h.zip, h.lat, h.lng, h.homeType, h.bedrooms, h.people, h.utilities, JSON.stringify(h.features), h.smoking, h.pets, h.minMonths, h.description, h.rules, flags, now, now];
    const st = [cur
      ? env.DB.prepare(`UPDATE room_homes SET poster=?, title=?, address=?, city=?, area=?, zip=?, lat=?, lng=?, home_type=?, bedrooms=?, people=?, utilities=?, features=?, smoking=?, pets=?, min_months=?, description=?, rules=?, flags=?, confirmed_at=?, updated_at=?, status='Pending', review_note=NULL WHERE id = ?`).bind(...v, id)
      : env.DB.prepare(`INSERT INTO room_homes (poster, title, address, city, area, zip, lat, lng, home_type, bedrooms, people, utilities, features, smoking, pets, min_months, description, rules, flags, confirmed_at, updated_at, status, id, user_id, created_at) VALUES (${v.map(() => '?').join(', ')}, 'Pending', ?, ?, ?)`).bind(...v, id, user.id, now),
    env.DB.prepare('DELETE FROM room_units WHERE home_id = ?').bind(id)];
    h.rooms.forEach((r, i) => st.push(env.DB.prepare('INSERT INTO room_units (id, home_id, name, rent, period, deposit, available, bath, furnished, size, status, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(old.some(o => o.id === r.id) ? r.id : 'RU-' + crypto.randomUUID(), id, r.name, r.rent, r.period, r.deposit, r.available || null, r.bath, r.furnished, r.size, r.status, i)));
    await env.DB.batch(st);
    // One notice per post waiting, not one per edit.
    if (!cur || cur.status !== 'Pending') await tellAdmins(env, origin, cur ? 'Room post changed: please review' : 'New room post to review', `${h.title} · ${h.city} ${h.zip} · ${h.rooms.length} room${h.rooms.length === 1 ? '' : 's'}`);
    return json({ ok: true, id });
  }
  if (/^home\.(status|room|delete|photoDelete)$/.test(action)) {
    const cur = await one(env, 'SELECT * FROM room_homes WHERE id = ? AND user_id = ?', line(p.id, 20), user.id);
    if (!cur) return bad('That post is not yours or no longer exists.', 404);
    if (action === 'home.delete') { await removeHome(env, cur.id); return json({ ok: true }); }
    if (action === 'home.photoDelete') {
      const ph = await one(env, 'SELECT id FROM room_photos WHERE id = ? AND home_id = ?', line(p.photo, 60), cur.id);
      if (ph) { await run(env, 'DELETE FROM room_photos WHERE id = ?', ph.id); if (env.BACKUPS) await env.BACKUPS.delete(PHOTO_PREFIX + ph.id).catch(() => {}); }
      return json({ ok: true });
    }
    if (action === 'home.room') {
      await run(env, 'UPDATE room_units SET status = ? WHERE id = ? AND home_id = ?', p.status === 'Rented' ? 'Rented' : 'Available', line(p.room, 60), cur.id);
      return json({ ok: true });
    }
    // pause / resume a live post, or confirm it is still available
    if (p.op === 'pause' && cur.status === 'Live') await run(env, "UPDATE room_homes SET status = 'Paused' WHERE id = ?", cur.id);
    else if (p.op === 'resume' && cur.status === 'Paused') await run(env, "UPDATE room_homes SET status = 'Live', confirmed_at = ? WHERE id = ?", now, cur.id);
    else if (p.op === 'confirm' && cur.status === 'Live') await run(env, 'UPDATE room_homes SET confirmed_at = ? WHERE id = ?', now, cur.id);
    else return bad('That can’t be done with this post right now.');
    return json({ ok: true });
  }

  /* ----- Roommate profile ----- */
  if (action === 'mate.save') {
    const budget = int(p.budget, 200, 10000), months = int(p.months, 1, 36), moveIn = line(p.moveIn, 10), name = first(p.name || user.name);
    if (p.adult !== true) return bad('Confirm that you are 18 or older.');
    if (!budget) return bad('Enter the most you want to pay a month, like 900.');
    if (Number.isNaN(months)) return bad('The stay must be 1 to 36 months.');
    if (moveIn && !isDay(moveIn)) return bad('Enter a real move-in date.');
    const cur = await one(env, 'SELECT * FROM room_seekers WHERE user_id = ?', user.id), about = text(p.about, 1500);
    const v = [name, budget, JSON.stringify(picks('area', p.areas)), moveIn || null, months, pick('sleep', p.sleep), pick('tidy', p.tidy), pick('guests', p.guests), pick('mySmoking', p.smoking), pick('myPets', p.pets), pick('homeWork', p.homeWork), about,
      JSON.stringify(wordingFlags(about, name)), now, now];
    if (cur) await run(env, `UPDATE room_seekers SET name=?, budget=?, areas=?, move_in=?, months=?, sleep=?, tidy=?, guests=?, smoking=?, pets=?, home_work=?, about=?, flags=?, confirmed_at=?, updated_at=?, status='Pending', review_note=NULL WHERE user_id = ?`, ...v, user.id);
    else await run(env, `INSERT INTO room_seekers (name, budget, areas, move_in, months, sleep, tidy, guests, smoking, pets, home_work, about, flags, confirmed_at, updated_at, status, id, user_id, created_at) VALUES (${v.map(() => '?').join(', ')}, 'Pending', ?, ?, ?)`, ...v, await nextId(env, 'room_seekers', 'RM'), user.id, now);
    if (!cur || cur.status !== 'Pending') await tellAdmins(env, origin, 'Roommate profile to review', `${name} · up to $${budget} a month`);
    return json({ ok: true });
  }
  if (action === 'mate.status') {
    const cur = await one(env, 'SELECT * FROM room_seekers WHERE user_id = ?', user.id);
    if (!cur) return bad('You don’t have a roommate profile yet.', 404);
    if (p.op === 'delete') await run(env, 'DELETE FROM room_seekers WHERE user_id = ?', user.id);
    else if (p.op === 'pause' && cur.status === 'Live') await run(env, "UPDATE room_seekers SET status = 'Paused' WHERE user_id = ?", user.id);
    else if (p.op === 'resume' && cur.status === 'Paused') await run(env, "UPDATE room_seekers SET status = 'Live', confirmed_at = ? WHERE user_id = ?", now, user.id);
    else if (p.op === 'confirm' && cur.status === 'Live') await run(env, 'UPDATE room_seekers SET confirmed_at = ? WHERE user_id = ?', now, user.id);
    else return bad('That can’t be done with your profile right now.');
    return json({ ok: true });
  }

  /* ----- Messages ----- */
  if (action === 'message.start' || action === 'message.send') {
    const body = text(p.body, 2000);
    if (!body) return bad('Write a message first.');
    const since = m => new Date(Date.now() - m * 60000).toISOString();
    if ((await one(env, 'SELECT COUNT(*) AS n FROM room_messages WHERE sender = ? AND created_at >= ?', user.id, since(10))).n >= 20) return bad('You’ve sent many messages in a few minutes. Please wait a little.', 429);
    let t;
    if (action === 'message.send') {
      t = await one(env, 'SELECT * FROM room_threads WHERE id = ? AND (from_user = ? OR to_user = ?)', line(p.id, 60), user.id, user.id);
      if (!t) return bad('That conversation no longer exists.', 404);
    } else {
      const kind = p.kind === 'mate' ? 'mate' : 'home', ref = line(p.ref, 20);
      const target = kind === 'mate' ? await one(env, `SELECT s.* FROM room_seekers s WHERE s.id = ? AND s.status = 'Live' AND s.confirmed_at >= ? AND ${NOT_BANNED}s.user_id)`, ref, freshCut()) : await one(env, LIVE_HOMES + ' AND h.id = ?', freshCut(), ref);
      if (!target) return bad('That post is no longer available.', 404);
      if (target.user_id === user.id) return bad('This is your own post.');
      t = await one(env, 'SELECT * FROM room_threads WHERE kind = ? AND ref_id = ? AND from_user = ?', kind, ref, user.id);
      if (!t) {
        if ((await one(env, 'SELECT COUNT(*) AS n FROM room_threads WHERE from_user = ? AND created_at >= ?', user.id, since(1440))).n >= 15) return bad('You can start 15 new conversations a day. Please try again tomorrow.', 429);
        t = { id: 'RT-' + crypto.randomUUID(), kind, ref_id: ref, about: kind === 'mate' ? 'Roommate: ' + target.name : target.title, from_user: user.id, to_user: target.user_id };
        t.fresh = true;
      }
    }
    const other = t.from_user === user.id ? t.to_user : t.from_user;
    if (await one(env, 'SELECT 1 AS x FROM room_blocks WHERE (by_user = ? AND user_id = ?) OR (by_user = ? AND user_id = ?) OR (by_user = 0 AND user_id = ?)', user.id, other, other, user.id, other)) return bad('You can’t message this person.', 403);
    // Email only the first unread message in a conversation, so a quick chat is not ten emails.
    const waiting = t.fresh ? 0 : (await one(env, 'SELECT COUNT(*) AS n FROM room_messages WHERE thread_id = ? AND sender = ? AND read_at IS NULL', t.id, user.id)).n;
    const st = [];
    if (t.fresh) st.push(env.DB.prepare('INSERT INTO room_threads (id, kind, ref_id, about, from_user, to_user, created_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(t.id, t.kind, t.ref_id, t.about, t.from_user, t.to_user, now, now));
    else st.push(env.DB.prepare('UPDATE room_threads SET last_at = ? WHERE id = ?').bind(now, t.id));
    st.push(env.DB.prepare('INSERT INTO room_messages (id, thread_id, sender, body, created_at) VALUES (?, ?, ?, ?, ?)').bind('RX-' + crypto.randomUUID(), t.id, user.id, body, now));
    await env.DB.batch(st);
    if (!waiting) { const o = await one(env, `SELECT email FROM ${PEOPLE} WHERE id = ?`, other); if (o) await email(env, o.email, 'New message about ' + t.about, [`${first(user.name)} sent you a message about “${t.about}”.`, 'Read it and reply on the website. Never send money before you have seen the home and signed an agreement.'], origin + '/rooms#messages', 'Read the message'); }
    return json({ ok: true, thread: t.id });
  }
  if (action === 'message.block') {
    const t = await one(env, 'SELECT * FROM room_threads WHERE id = ? AND (from_user = ? OR to_user = ?)', line(p.id, 60), user.id, user.id);
    if (!t) return bad('That conversation no longer exists.', 404);
    await run(env, 'INSERT OR IGNORE INTO room_blocks (by_user, user_id, created_at) VALUES (?, ?, ?)', user.id, t.from_user === user.id ? t.to_user : t.from_user, now);
    return json({ ok: true });
  }
  if (action === 'report') {
    const kind = ['home', 'mate', 'thread'].includes(p.kind) ? p.kind : '', ref = line(p.ref, 60), reason = pick('report', p.reason);
    if (!reason) return bad('Choose a reason.');
    const found = kind === 'home' ? await one(env, 'SELECT id FROM room_homes WHERE id = ?', ref) : kind === 'mate' ? await one(env, 'SELECT id FROM room_seekers WHERE id = ?', ref)
      : kind === 'thread' ? await one(env, 'SELECT id FROM room_threads WHERE id = ? AND (from_user = ? OR to_user = ?)', ref, user.id, user.id) : null;
    if (!found) return bad('That post no longer exists.', 404);
    if (await one(env, "SELECT 1 AS x FROM room_reports WHERE kind = ? AND ref_id = ? AND user_id = ? AND status = 'Open'", kind, ref, user.id)) return json({ ok: true });
    await run(env, 'INSERT INTO room_reports (id, kind, ref_id, user_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', 'RP-' + crypto.randomUUID(), kind, ref, user.id, reason, text(p.details, 1000), now);
    await tellAdmins(env, origin, 'Rooms report: ' + reason, `A ${kind === 'thread' ? 'conversation' : kind === 'mate' ? 'roommate profile' : 'room post'} was reported.`);
    return json({ ok: true });
  }
  return bad('Unknown action.');
}

/* ---------- Photos ---------- */
async function addPhoto(env, user, request, homeId) {
  if (!env.BACKUPS) return bad('Photo storage is not connected yet. You can post without photos.', 503);
  if (!user.email_verified || await one(env, 'SELECT 1 AS x FROM room_blocks WHERE by_user = 0 AND user_id = ?', user.id)) return bad('Your account can’t add photos.', 403);
  if (request.headers.get('content-type') !== 'image/jpeg') return bad('Photos must be JPEG.');
  if (Number(request.headers.get('content-length')) > MAX.photoBytes) return bad('That photo is too large.');
  const home = await one(env, 'SELECT id, status FROM room_homes WHERE id = ? AND user_id = ?', homeId, user.id);
  if (!home) return bad('That post is not yours or no longer exists.', 404);
  const n = (await one(env, 'SELECT COUNT(*) AS n FROM room_photos WHERE home_id = ?', homeId)).n;
  if (n >= MAX.photos) return bad('Add at most ' + MAX.photos + ' photos.');
  const data = new Uint8Array(await request.arrayBuffer());
  if (data.length > MAX.photoBytes) return bad('That photo is too large.');
  if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) return bad('That file is not a photo.');
  const id = crypto.randomUUID(), now = new Date().toISOString();
  await env.BACKUPS.put(PHOTO_PREFIX + id, data, { httpMetadata: { contentType: 'image/jpeg' } });
  await env.DB.batch([
    env.DB.prepare('INSERT INTO room_photos (id, home_id, user_id, sort, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, homeId, user.id, n, now),
    // A new photo is reviewed like any other edit.
    env.DB.prepare("UPDATE room_homes SET status = 'Pending', updated_at = ? WHERE id = ?").bind(now, homeId)]);
  return json({ ok: true, id });
}
async function photo(env, user, id) {
  const p = /^[0-9a-f-]{36}$/.test(id) ? await one(env, 'SELECT p.home_id, h.user_id, h.status FROM room_photos p JOIN room_homes h ON h.id = p.home_id WHERE p.id = ?', id) : null;
  const mine = user && p && (user.role === 'admin' || user.id === p.user_id);
  if (!p || (p.status !== 'Live' && !mine) || !env.BACKUPS) return new Response('Not found', { status: 404 });
  const o = await env.BACKUPS.get(PHOTO_PREFIX + id);
  if (!o) return new Response('Not found', { status: 404 });
  return new Response(o.body, { headers: { 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': p.status === 'Live' ? 'public, max-age=3600' : 'private, no-store' } });
}

/* ---------- Reads ---------- */
async function reads(env, user, admin, path, url) {
  if (path === '') {
    const homes = await withParts(env, await all(env, LIVE_HOMES + ' ORDER BY h.confirmed_at DESC LIMIT 500', freshCut()));
    const unread = user ? (await one(env, 'SELECT COUNT(*) AS n FROM room_messages m JOIN room_threads t ON t.id = m.thread_id WHERE (t.from_user = ? OR t.to_user = ?) AND m.sender != ? AND m.read_at IS NULL', user.id, user.id, user.id)).n : 0;
    const waiting = admin ? (await one(env, "SELECT (SELECT COUNT(*) FROM room_homes WHERE status = 'Pending') + (SELECT COUNT(*) FROM room_seekers WHERE status = 'Pending') + (SELECT COUNT(*) FROM room_reports WHERE status = 'Open') AS n")).n : 0;
    return json({ ok: true, user: user ? { name: first(user.name), verified: !!user.email_verified, admin, guest: user.role === 'guest' } : null, choices: CHOICES, homes: homes.filter(h => h.rooms.some(r => r.status === 'Available')), unread, waiting, photos: !!env.BACKUPS });
  }
  if (!user) return bad('Confirm your email first.', 401);
  if (path === '/mine') {
    const homes = await withParts(env, await all(env, `SELECT h.*, u.name AS user_name FROM room_homes h JOIN ${PEOPLE} u ON u.id = h.user_id WHERE h.user_id = ? ORDER BY h.created_at DESC`, user.id), true);
    const me = await one(env, 'SELECT * FROM room_seekers WHERE user_id = ?', user.id);
    return json({ ok: true, homes, profile: me ? seekerOut(me, true) : null });
  }
  if (path === '/mates') {
    const me = await one(env, 'SELECT * FROM room_seekers WHERE user_id = ?', user.id), mine = me ? seekerOut(me, true) : null;
    const rows = await all(env, `SELECT s.* FROM room_seekers s JOIN ${PEOPLE} u ON u.id = s.user_id WHERE s.status = 'Live' AND s.confirmed_at >= ? AND s.user_id != ? AND ${NOT_BANNED}s.user_id)
      AND NOT EXISTS (SELECT 1 FROM room_blocks x WHERE (x.by_user = ? AND x.user_id = s.user_id) OR (x.by_user = s.user_id AND x.user_id = ?)) ORDER BY s.confirmed_at DESC LIMIT 500`, freshCut(), user.id, user.id, user.id);
    const mates = rows.map(r => { const s = seekerOut(r); return mine ? { ...s, match: matchScore(mine, s) } : s; });
    if (mine) mates.sort((a, b) => b.match.score - a.match.score);
    return json({ ok: true, profile: mine, mates });
  }
  if (path === '/threads') {
    const rows = await all(env, `SELECT t.*, a.name AS from_name, b.name AS to_name,
        (SELECT body FROM room_messages m WHERE m.thread_id = t.id ORDER BY m.created_at DESC LIMIT 1) AS last,
        (SELECT COUNT(*) FROM room_messages m WHERE m.thread_id = t.id AND m.sender != ? AND m.read_at IS NULL) AS unread
      FROM room_threads t JOIN ${PEOPLE} a ON a.id = t.from_user JOIN ${PEOPLE} b ON b.id = t.to_user
      WHERE (t.from_user = ? OR t.to_user = ?) AND NOT EXISTS (SELECT 1 FROM room_blocks x WHERE x.by_user = ? AND x.user_id = CASE WHEN t.from_user = ? THEN t.to_user ELSE t.from_user END)
      ORDER BY t.last_at DESC LIMIT 200`, user.id, user.id, user.id, user.id, user.id);
    return json({ ok: true, threads: rows.map(t => ({ id: t.id, about: t.about, name: first(t.from_user === user.id ? t.to_name : t.from_name), last: String(t.last || '').slice(0, 120), lastAt: t.last_at, unread: t.unread })) });
  }
  if (path === '/thread') {
    const t = await one(env, `SELECT t.*, a.name AS from_name, b.name AS to_name FROM room_threads t JOIN ${PEOPLE} a ON a.id = t.from_user JOIN ${PEOPLE} b ON b.id = t.to_user WHERE t.id = ?`, url.searchParams.get('id') || '');
    const mine = t && (t.from_user === user.id || t.to_user === user.id);
    // An admin can read a conversation only after one of the two people reported it.
    const reported = t && !mine && admin && await one(env, "SELECT 1 AS x FROM room_reports WHERE kind = 'thread' AND ref_id = ?", t.id);
    if (!mine && !reported) return bad('That conversation no longer exists.', 404);
    if (mine) await run(env, 'UPDATE room_messages SET read_at = ? WHERE thread_id = ? AND sender != ? AND read_at IS NULL', new Date().toISOString(), t.id, user.id);
    const msgs = await all(env, 'SELECT sender, body, created_at FROM room_messages WHERE thread_id = ? ORDER BY created_at LIMIT 1000', t.id);
    return json({ ok: true, id: t.id, about: t.about, readOnly: !mine, name: first(t.from_user === user.id ? t.to_name : t.from_name),
      messages: msgs.map(m => ({ mine: m.sender === user.id, name: first(m.sender === t.from_user ? t.from_name : t.to_name), body: m.body, at: m.created_at })) });
  }
  if (path === '/admin') {
    if (!admin) return bad('Admins only.', 403);
    const rows = await all(env, `SELECT h.*, u.name AS user_name, u.email, u.phone FROM room_homes h JOIN ${PEOPLE} u ON u.id = h.user_id ORDER BY (h.status = 'Pending') DESC, h.updated_at DESC LIMIT 500`);
    const homes = (await withParts(env, rows, true)).map((h, i) => ({ ...h, seen: rows[i].updated_at, flags: list(rows[i].flags), user: { id: rows[i].user_id, name: rows[i].user_name, email: rows[i].email, phone: rows[i].phone || '' } }));
    const mates = (await all(env, `SELECT s.*, u.name AS user_name, u.email FROM room_seekers s JOIN ${PEOPLE} u ON u.id = s.user_id ORDER BY (s.status = 'Pending') DESC, s.updated_at DESC LIMIT 500`))
      .map(s => ({ ...seekerOut(s, true), seen: s.updated_at, flags: list(s.flags), user: { id: s.user_id, name: s.user_name, email: s.email } }));
    const reports = await all(env, `SELECT r.id, r.kind, r.ref_id AS ref, r.reason, r.details, r.created_at AS at, u.name AS byName FROM room_reports r LEFT JOIN ${PEOPLE} u ON u.id = r.user_id WHERE r.status = 'Open' ORDER BY r.created_at DESC`);
    const banned = await all(env, `SELECT b.user_id AS id, u.name, u.email FROM room_blocks b JOIN ${PEOPLE} u ON u.id = b.user_id WHERE b.by_user = 0`);
    return json({ ok: true, homes, mates, reports, banned });
  }
  return bad('Not found.', 404);
}

/* ---------- Using Rooms without an account ---------- */
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const KEY_DAYS = 180, KEY_RE = /(?:^|;\s*)rooms_key=([0-9a-f]{64})/;
const keyCookie = (url, value, age) => `rooms_key=${value}; Path=/api/rooms; HttpOnly; SameSite=Lax; Max-Age=${age}${url.protocol === 'https:' ? '; Secure' : ''}`;
/** The person behind the rooms_key cookie. Always role "guest", even when the email has a site account: the key opens Rooms only. */
async function guestOf(env, request) {
  const m = KEY_RE.exec(request.headers.get('cookie') || '');
  if (!m) return null;
  const p = await one(env, `SELECT p.id, p.name, p.email FROM room_keys k JOIN ${PEOPLE} p ON p.id = k.uid WHERE k.hash = ? AND k.created_at >= ?`, await sha(m[1]), new Date(Date.now() - KEY_DAYS * 864e5).toISOString());
  return p ? { ...p, role: 'guest', email_verified: 1 } : null;
}
/** Someone who used Rooms as a guest and later has a site account with that verified email keeps their posts and messages (and any block). */
async function adoptGuest(env, uid, mail) {
  const g = await one(env, 'SELECT id FROM room_guests WHERE email = ?', String(mail || '').toLowerCase());
  if (!g) return;
  const move = (t, c) => env.DB.prepare(`UPDATE OR IGNORE ${t} SET ${c} = ? WHERE ${c} = ?`).bind(uid, -g.id);
  await env.DB.batch([move('room_homes', 'user_id'), move('room_photos', 'user_id'), move('room_seekers', 'user_id'), move('room_threads', 'from_user'), move('room_threads', 'to_user'), move('room_messages', 'sender'),
    move('room_reports', 'user_id'), move('room_blocks', 'by_user'), move('room_blocks', 'user_id'), move('room_keys', 'uid')]);
  await roomsForgetUser(env, -g.id);   // only what could not move, such as a second roommate profile
  await run(env, 'DELETE FROM room_guests WHERE id = ?', g.id);
}
async function guestAction(env, request, url, action, p) {
  const now = new Date().toISOString(), ago = m => new Date(Date.now() - m * 60000).toISOString();
  if (action === 'guest.leave') {
    const m = KEY_RE.exec(request.headers.get('cookie') || '');
    if (m) await run(env, 'DELETE FROM room_keys WHERE hash = ?', await sha(m[1]));
    const r = json({ ok: true }); r.headers.append('set-cookie', keyCookie(url, '', 0)); return r;
  }
  if (action === 'guest.code') {
    const name = line(p.name, 80), to = line(p.email, 200).toLowerCase();
    if (!name) return bad('Enter your first name.');
    if (!EMAIL_RE.test(to)) return bad('Enter a real email address.');
    await run(env, 'DELETE FROM room_codes WHERE created_at < ?', ago(1440));
    const ip = await sha('rooms ' + (request.headers.get('cf-connecting-ip') || '')), hour = ago(60);
    const n = await one(env, 'SELECT SUM(email = ?) AS e, SUM(ip_hash = ?) AS i, COUNT(*) AS t FROM room_codes WHERE created_at >= ?', to, ip, hour);
    if (n && (n.e >= 4 || n.i >= 10 || n.t >= 200)) return bad('Too many codes were sent. Please try again in an hour.', 429);
    const id = crypto.randomUUID(), code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    await run(env, 'INSERT INTO room_codes (id, email, name, code_hash, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, to, name, await sha(id + code), ip, now);
    try {
      await sendCloudflareOtpEmail(env, await readFlags(env), { to, subject: code + ' is your Rooms & Roommates code', text: `Your code is ${code}\n\nType it on the page you came from. It works for 15 minutes. If you did not ask for it, ignore this email.\n\nCherish Homes Realty · Rooms & Roommates`,
        html: `<div style="font:15px/1.6 Arial,sans-serif;color:#0a1830;max-width:560px"><p>Your code is</p><p style="font-size:30px;font-weight:bold;letter-spacing:4px;margin:8px 0">${code}</p><p>Type it on the page you came from. It works for 15 minutes. If you did not ask for it, ignore this email.</p><p style="color:#6b7280;font-size:13px">Cherish Homes Realty · Rooms & Roommates</p></div>` });
    } catch (e) { console.log('rooms code', e && e.message); await run(env, 'DELETE FROM room_codes WHERE id = ?', id); return bad('We could not send the email. Check the address and try again.', 502); }
    return json({ ok: true, id });
  }
  // guest.confirm. The try is counted before the check, so guesses sent together cannot share one.
  const id = line(p.id, 40), hit = await env.DB.prepare('UPDATE room_codes SET tries = tries + 1 WHERE id = ? AND tries < 5 AND created_at >= ?').bind(id, ago(15)).run();
  if (!hit.meta.changes) return bad('That code has expired. Ask for a new one.');
  const c = await one(env, 'SELECT * FROM room_codes WHERE id = ?', id);
  if (!c || await sha(id + String(p.code || '').replace(/\D/g, '')) !== c.code_hash) return bad('That code is not right. Check the email and try again.');
  if (!(await run(env, 'DELETE FROM room_codes WHERE id = ?', id)).meta.changes) return bad('That code was already used.');
  const account = await one(env, 'SELECT id FROM users WHERE lower(email) = ?', c.email);
  if (!account) await run(env, 'INSERT INTO room_guests (name, email, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET name = excluded.name', c.name, c.email, now);
  if (account) await adoptGuest(env, account.id, c.email);
  const uid = account ? account.id : -(await one(env, 'SELECT id FROM room_guests WHERE email = ?', c.email)).id;
  const key = [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('');
  await run(env, 'INSERT INTO room_keys (hash, uid, created_at) VALUES (?, ?, ?)', await sha(key), uid, now);
  const r = json({ ok: true }); r.headers.append('set-cookie', keyCookie(url, key, KEY_DAYS * 86400)); return r;
}

/** /api/rooms… : the one entry point the Worker calls. */
export async function roomsApi(env, request, url, user) {
  if (!user) user = await guestOf(env, request);
  else if (user.email_verified) await adoptGuest(env, user.id, user.email);
  const path = url.pathname.slice('/api/rooms'.length), admin = !!user && user.role === 'admin';
  if (request.method === 'GET') {
    if (path.startsWith('/photo/')) return photo(env, user, path.slice(7));
    return reads(env, user, admin, path, url);
  }
  if (request.method !== 'POST') return bad('Not allowed.', 405);
  if (path === '/photo' && !user) return bad('Confirm your email first.', 401);
  if (path === '/photo') return addPhoto(env, user, request, url.searchParams.get('home') || '');
  // Only JSON sent by our own page: another website cannot send this content type without permission.
  if (path !== '' || !/^application\/json/.test(request.headers.get('content-type') || '')) return bad('Not found.', 404);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return bad('The request was not sent correctly.');
  const action = String(body.action || ''), payload = body.payload && typeof body.payload === 'object' ? body.payload : {};
  if (['guest.code', 'guest.confirm', 'guest.leave'].includes(action)) return guestAction(env, request, url, action, payload);
  if (!user) return bad('Confirm your email first.', 401);
  return act(env, { user, admin, origin: url.origin }, action, payload);
}

/** The page itself (/rooms). rooms-ui.js draws everything inside it. */
export function roomsPage(url, indexable) {
  const title = 'Rooms for Rent and Roommates in Las Vegas | Cherish Homes Realty';
  const desc = 'Free room rentals and roommate search in the Las Vegas Valley: Las Vegas, Henderson, North Las Vegas and Boulder City. Post a room, find a room or find a roommate.';
  const qa = /^qa\.|^sos-realty-qa\.|^(localhost|127\.0\.0\.1)$/.test(url.hostname);
  const html = `<!DOCTYPE html>
<html lang="en"${qa ? ' class="env-qa"' : ''}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0a1830">
<title>${qa ? '[QA] ' : ''}${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta name="robots" content="${indexable ? 'index, follow' : 'noindex, nofollow'}"><link rel="canonical" href="${esc((indexable ? 'https://cherishhomesrealty.com' : url.origin) + '/rooms')}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:image" content="/assets/app/icon-512.png">
<link rel="icon" href="/favicon.ico?v=1"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600&display=swap" rel="stylesheet">
<link href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" rel="stylesheet"><link href="/rooms.css?v=3" rel="stylesheet"></head>
<body><header class="rm-top"><a class="rm-brand" href="/"><img src="/assets/sos-logo-white.webp" alt="SOS Realty Group" width="52" height="44"><span>Janardhan Vangala<small>SOS Realty Group LLC</small></span></a><nav id="rmNav" aria-label="Rooms menu"></nav></header>
<main id="rm"><h1>Rooms for rent and roommates in the Las Vegas Valley</h1><p>${esc(desc)}</p><noscript>Turn on JavaScript to search rooms.</noscript></main>
<footer class="rm-foot"><p><b>Stay safe.</b> See the home and sign a written agreement before you pay anything. We never collect rent or deposits.</p>
<p>Posts are written by their owners and tenants. SOS Realty Group LLC does not represent them and does not guarantee what they say. Equal Housing Opportunity.</p>
<p><a href="/">Homes for sale</a> · <a href="/contact">Contact</a> · <a href="/terms.html">Terms</a> · <a href="/privacy.html">Privacy</a></p></footer>
${qa ? '<div class="rm-qa" role="note">QA test site · not the live website</div>' : ''}
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" defer></script><script src="/rooms-ui.js?v=2" defer></script></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...(indexable ? {} : { 'X-Robots-Tag': 'noindex, nofollow' }) } });
}
