/* 100 Day Plan (Jan 1, 2027): /plan and /api/plan, admins only.
   - Goals (how many per day, week, month or in total) and entries: planned ahead, ticked off, or added afterwards.
   - An entry can point at a record (ref): a contact L-, Realtor partner RP-, vendor CPA-/ATT-/RS-/CON-/INS-, an idea or a loan
     officer. Results uses the contact's existing "Referred by" (leads.referred_by_ref) to connect people reached with
     closed loans and closed homes, so there is one referral record, not two.
   - Ideas list, and recruited loan officers with their closed loans and the fee owed on each (typed by hand). */
import { crmAction, matchReferrer, referralSource } from './crm.js';
import { partnersAction } from './partners.js';
import { vendorsAction, VENDOR_KINDS } from './vendors.js';
import { isDate, addDays, planEnd, period, CADENCES, isWeekend } from './plan-core.js';

export const PLAN_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS plan_settings (id INTEGER PRIMARY KEY CHECK (id = 1), start TEXT NOT NULL, days INTEGER NOT NULL, lo_fee REAL NOT NULL, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS plan_goals (id TEXT PRIMARY KEY, sort INTEGER NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL, purpose TEXT NOT NULL,
    cadence TEXT NOT NULL, target INTEGER NOT NULL, weekdays_only INTEGER NOT NULL DEFAULT 0, due_on TEXT, active INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS plan_entries (id TEXT PRIMARY KEY, goal_id TEXT NOT NULL, day TEXT NOT NULL, status TEXT NOT NULL, title TEXT NOT NULL,
    ref TEXT, topic TEXT, new_leads INTEGER, notes TEXT, follow_up TEXT, created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS plan_entries_day ON plan_entries (day)',
  `CREATE TABLE IF NOT EXISTS plan_ideas (id TEXT PRIMARY KEY, title TEXT NOT NULL, details TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS plan_los (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT, email TEXT, state TEXT, status TEXT NOT NULL, joined_on TEXT,
    fee REAL NOT NULL, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS plan_lo_loans (id TEXT PRIMARY KEY, lo_id TEXT NOT NULL, label TEXT NOT NULL, closed_on TEXT NOT NULL, loan_amount REAL,
    fee REAL NOT NULL, paid_on TEXT, notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
];
export const PLAN_RESET_TABLES = ['plan_settings', 'plan_goals', 'plan_entries', 'plan_ideas', 'plan_los', 'plan_lo_loans'];

export const KINDS = ['realtor', 'friend', 'vendor', 'client', 'idea', 'website', 'lo', 'assumable', 'product', 'landlord', 'other'];
export const PURPOSES = { referral: 'Referrals for loans and homes', clients: 'New clients', recruiting: 'Loan officer income', product: 'Website as a product', rooms: 'Rooms income', ideas: 'Ideas', other: 'Other' };
export const IDEA_STATUS = ['New', 'Working on it', 'Done', 'Parked'], LO_STATUS = ['Reached out', 'Talking', 'Joined', 'Not now'];
const START = '2027-01-01', DAYS = 100, LO_FEE = 100;
/* [title, kind, purpose, cadence, target, months until due]: the owner's list. All editable on the Settings tab. */
const GOALS = [
  ['Realtor: existing or new', 'realtor', 'referral', 'day', 1], ['Reach out to a friend', 'friend', 'referral', 'day', 1],
  ['Vendor', 'vendor', 'referral', 'week', 1], ['Idea', 'idea', 'ideas', 'week', 1], ['Old clients', 'client', 'referral', 'week', 3],
  ['Website presentation', 'website', 'clients', 'week', 2], ['Non-Desi friend', 'friend', 'referral', 'week', 1],
  ['Recruit a loan officer', 'lo', 'recruiting', 'week', 1], ['Assumable partner in another city', 'assumable', 'product', 'month', 1],
  ['Product sale', 'product', 'product', 'once', 1, 6], ['Landlord for Rooms and Roommates', 'landlord', 'rooms', 'once', 1]
];

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const bad = (error, status = 400) => json({ ok: false, error }, status);
const text = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const all = async (env, sql, ...b) => (await env.DB.prepare(sql).bind(...b).all()).results || [];
const one = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).first();
const run = (env, sql, ...b) => env.DB.prepare(sql).bind(...b).run();
const pacificToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const newId = p => p + '-' + crypto.randomUUID().slice(0, 13);
const money = (v, max = 1e8) => { const n = Number(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : null; };

async function seed(env) {
  const now = new Date().toISOString(), made = await one(env, 'SELECT updated_at FROM plan_settings WHERE id = 1');
  // Plans made before Jan 1, 2027, 2:30 PM had one website presentation in total. Moved once to 2 per week; the new date stops it running again.
  if (made && made.updated_at < '2027-01-01T22:30') await env.DB.batch([env.DB.prepare("UPDATE plan_goals SET cadence = 'week', target = 2 WHERE id = 'G-6' AND cadence = 'once' AND target = 1"), env.DB.prepare('UPDATE plan_settings SET updated_at = ? WHERE id = 1').bind(now)]);
  if (made) return;
  // Fixed ids and OR IGNORE: two first visits at once make one plan.
  await env.DB.batch([...GOALS.map(([title, kind, purpose, cadence, target], i) => env.DB.prepare('INSERT OR IGNORE INTO plan_goals (id, sort, title, kind, purpose, cadence, target, due_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind('G-' + (i + 1), i + 1, title, kind, purpose, cadence, target, kind === 'product' ? '2027-06-30' : null)),
  env.DB.prepare('INSERT OR IGNORE INTO plan_settings (id, start, days, lo_fee, updated_at) VALUES (1, ?, ?, ?, ?)').bind(START, DAYS, LO_FEE, now)]);
}
const getPlan = async env => { const r = await one(env, 'SELECT * FROM plan_settings WHERE id = 1'); return { start: r.start, days: r.days, loFee: r.lo_fee }; };
const goalOut = r => ({ id: r.id, sort: r.sort, title: r.title, kind: r.kind, purpose: r.purpose, cadence: r.cadence, target: r.target, weekdaysOnly: !!r.weekdays_only, dueOn: r.due_on || '', active: !!r.active });
const entryOut = r => ({ id: r.id, goalId: r.goal_id, day: r.day, status: r.status, title: r.title, ref: r.ref || '', topic: r.topic || '', newLeads: r.new_leads, notes: r.notes || '', followUp: r.follow_up || '' });

const PERSON = "COALESCE(NULLIF(trim(COALESCE(first_name,'') || ' ' || COALESCE(last_name,'')), ''), name)";
/** People reached, and the closings that came from them. A closing counts once, for the person who referred the client
    (Referred by) or for the client themselves when they were the one reached. */
async function results(env, plan, goals, entries) {
  const people = new Map();
  for (const e of entries) {
    if (e.status !== 'done' || !/^(L|RP|CPA|ATT|RS|CON|INS)-/.test(e.ref)) continue;
    const p = people.get(e.ref) || { ref: e.ref, name: e.title, goals: [], times: 0, first: e.day, last: e.day, referred: 0, loans: 0, homes: 0, volume: 0 };
    p.times++; if (e.day < p.first) p.first = e.day; if (e.day > p.last) { p.last = e.day; p.name = e.title; }
    if (!p.goals.includes(e.goalId)) p.goals.push(e.goalId);
    people.set(e.ref, p);
  }
  const rows = [
    ...(await all(env, `SELECT 'loan' AS type, c.id, c.lead_id, COALESCE(NULLIF(c.closing_date, ''), c.funding_date) AS day, c.loan_amount AS amount, ${PERSON} AS client, l.referred_by, l.referred_by_ref FROM closed_loans c JOIN leads l ON l.id = c.lead_id`)),
    ...(await all(env, `SELECT 'home' AS type, c.id, c.lead_id, c.close_date AS day, c.sale_price AS amount, ${PERSON} AS client, l.referred_by, l.referred_by_ref FROM closed_homes c JOIN leads l ON l.id = c.lead_id`))
  ];
  const sources = new Map(), closings = [];
  for (const r of rows) {
    if (r.referred_by_ref) {
      const s = sources.get(r.referred_by_ref) || { ref: r.referred_by_ref, name: r.referred_by || r.referred_by_ref, loans: 0, homes: 0, volume: 0, last: '' };
      s[r.type === 'loan' ? 'loans' : 'homes']++; s.volume += r.amount || 0; if ((r.day || '') > s.last) s.last = r.day;
      sources.set(s.ref, s);
    }
    if (!r.day || r.day < plan.start) continue;
    const by = [r.referred_by_ref, r.lead_id].map(x => people.get(x)).find(p => p && p.first <= r.day);
    if (by) { by[r.type === 'loan' ? 'loans' : 'homes']++; by.volume += r.amount || 0; }
    closings.push({ type: r.type, id: r.id, leadId: r.lead_id, client: r.client, day: r.day, amount: r.amount, sourceRef: r.referred_by_ref || '', source: r.referred_by || '', planRef: by ? by.ref : '' });
  }
  for (const r of await all(env, "SELECT referred_by_ref AS ref, COUNT(*) AS n FROM leads WHERE referred_by_ref IS NOT NULL AND referred_by_ref <> '' AND substr(submitted_at, 1, 10) >= ? GROUP BY referred_by_ref", plan.start)) {
    const p = people.get(r.ref); if (p) p.referred = r.n;
  }
  return {
    people: [...people.values()].sort((a, b) => (b.loans + b.homes) - (a.loans + a.homes) || b.referred - a.referred || (a.last < b.last ? 1 : -1)),
    closings: closings.sort((a, b) => a.day < b.day ? 1 : -1),
    sources: [...sources.values()].sort((a, b) => (b.loans + b.homes) - (a.loans + a.homes) || b.volume - a.volume).slice(0, 25).map(s => ({ ...s, reached: people.has(s.ref) ? people.get(s.ref).last : '' }))
  };
}

async function state(env) {
  await seed(env);
  const plan = await getPlan(env), goals = (await all(env, 'SELECT * FROM plan_goals ORDER BY sort, id')).map(goalOut), entries = (await all(env, 'SELECT * FROM plan_entries ORDER BY day, created_at, rowid')).map(entryOut);
  return json({
    ok: true, today: pacificToday(), plan, goals, entries, purposes: PURPOSES, kinds: KINDS, ideaStatus: IDEA_STATUS, loStatus: LO_STATUS,
    vendorKinds: Object.entries(VENDOR_KINDS).map(([k, v]) => [k, v.label]),
    ideas: (await all(env, 'SELECT * FROM plan_ideas ORDER BY created_at, rowid')).map(r => ({ id: r.id, title: r.title, details: r.details || '', status: r.status })),
    los: (await all(env, 'SELECT * FROM plan_los ORDER BY name')).map(r => ({ id: r.id, name: r.name, phone: r.phone || '', email: r.email || '', state: r.state || '', status: r.status, joinedOn: r.joined_on || '', fee: r.fee, notes: r.notes || '' })),
    loLoans: (await all(env, 'SELECT * FROM plan_lo_loans ORDER BY closed_on DESC, created_at DESC')).map(r => ({ id: r.id, loId: r.lo_id, label: r.label, closedOn: r.closed_on, loanAmount: r.loan_amount, fee: r.fee, paidOn: r.paid_on || '', notes: r.notes || '' })),
    results: await results(env, plan, goals, entries)
  });
}

/** Search for a person. With nothing typed: who to reach next (not reached in this plan yet; longest since last contact or closing first). */
async function people(env, kind, q) {
  const like = '%' + text(q, 60).toLowerCase().replace(/[%_\\]/g, '') + '%', blank = like === '%%', fresh = blank ? "AND id NOT IN (SELECT ref FROM plan_entries WHERE ref IS NOT NULL)" : '';
  const out = [], take = rows => out.push(...rows);
  const partners = () => all(env, `SELECT id AS ref, name, 'Realtor partner' AS what, last_contacted AS last FROM realtor_partners WHERE lower(name) LIKE ? ${fresh} ORDER BY active DESC, COALESCE(last_contacted, ''), name LIMIT 12`, like);
  const vendors = () => all(env, `SELECT id AS ref, name, kind AS what, last_contacted AS last FROM vendor_contacts WHERE lower(name || ' ' || COALESCE(firm, '')) LIKE ? ${fresh} ORDER BY active DESC, COALESCE(last_contacted, ''), name LIMIT 12`, like);
  // Anyone on the do-not-contact list is never suggested; they can still be found by name.
  const contacts = only => all(env, `SELECT id AS ref, ${PERSON} AS name, CASE WHEN contact_type = 'Client' THEN 'Client' ELSE 'Contact' END AS what,
      (SELECT MAX(d) FROM (SELECT closing_date AS d FROM closed_loans WHERE lead_id = leads.id UNION ALL SELECT close_date FROM closed_homes WHERE lead_id = leads.id)) AS last
    FROM leads WHERE archived IS NOT 1 ${only ? "AND contact_type = 'Client'" : ''} ${blank ? "AND COALESCE(lower(email), '') NOT IN (SELECT lower(email) FROM do_not_contact WHERE email IS NOT NULL)" : ''} AND lower(${PERSON}) LIKE ? ${fresh} ORDER BY last IS NULL, last, name LIMIT 12`, like);
  if (kind === 'realtor') take(await partners());
  else if (kind === 'vendor') take(await vendors());
  else if (kind === 'client') take(await contacts(true));
  else if (kind === 'lo') take(await all(env, "SELECT id AS ref, name, status AS what, '' AS last FROM plan_los WHERE lower(name) LIKE ? ORDER BY name LIMIT 12", like));
  else if (kind === 'idea') take(await all(env, `SELECT id AS ref, title AS name, status AS what, '' AS last FROM plan_ideas WHERE lower(title) LIKE ? ${blank ? "AND status IN ('New', 'Working on it')" : ''} ORDER BY created_at LIMIT 20`, like));
  else if (!blank) take([...(await contacts(false)), ...(await partners()), ...(await vendors())]);
  return json({ ok: true, people: out.slice(0, 24).map(p => ({ ...p, what: VENDOR_KINDS[p.what] ? VENDOR_KINDS[p.what].label : p.what, last: p.last || '' })) });
}

const REFS = { IDEA: 'plan_ideas', LO: 'plan_los' };
async function checkRef(env, ref) {
  ref = text(ref, 60); if (!ref) return { ref: '' };
  const t = REFS[ref.split('-')[0]];
  if (t) { const r = await one(env, `SELECT ${t === 'plan_los' ? 'name' : 'title'} AS name FROM ${t} WHERE id = ?`, ref); return r ? { ref, name: r.name } : { error: 'That record no longer exists.' }; }
  const r = await referralSource(env, ref); return r.error ? { error: 'Pick the person from the list again.' } : r;
}
/** Make a record for a new name, or use the one that already has exactly this name. */
async function addRecord(env, ctx, kind, title, vendorKind) {
  const now = new Date().toISOString();
  if (kind === 'idea') {
    const had = await one(env, 'SELECT id FROM plan_ideas WHERE lower(title) = lower(?)', title); if (had) return { ref: had.id };
    const id = newId('IDEA'); await run(env, "INSERT INTO plan_ideas (id, title, details, status, created_at, updated_at) VALUES (?, ?, '', 'New', ?, ?)", id, title, now, now); return { ref: id };
  }
  if (kind === 'lo') {
    const had = await one(env, 'SELECT id FROM plan_los WHERE lower(name) = lower(?)', title); if (had) return { ref: had.id };
    const id = newId('LO'), plan = await getPlan(env); await run(env, "INSERT INTO plan_los (id, name, status, fee, created_at, updated_at) VALUES (?, ?, 'Reached out', ?, ?, ?)", id, title, plan.loFee, now, now); return { ref: id };
  }
  const table = kind === 'realtor' ? 'realtor_partners' : 'vendor_contacts', find = () => one(env, `SELECT id FROM ${table} WHERE lower(trim(name)) = lower(?) ORDER BY created_at DESC`, title);
  let had = await find(); if (had) return { ref: had.id };
  const words = title.split(/\s+/), person = { name: title, firstName: words[0], lastName: words.slice(1).join(' '), active: true };
  const r = kind === 'realtor' ? await partnersAction(env, ctx, 'partner.save', person) : await vendorsAction(env, ctx, 'vendor.save', { ...person, kind: VENDOR_KINDS[vendorKind] ? vendorKind : 'referrer' });
  const j = await r.json(); if (!j.ok) return { error: j.error };
  had = await find(); return had ? { ref: had.id } : { error: 'The new record could not be saved.' };
}
/** What being done changes elsewhere: Last contacted on a partner or vendor (never moved back), and an idea's status. */
async function afterDone(env, e) {
  const table = /^RP-/.test(e.ref) ? 'realtor_partners' : /^(CPA|ATT|RS|CON|INS)-/.test(e.ref) ? 'vendor_contacts' : '';
  if (table) await run(env, `UPDATE ${table} SET last_contacted = ? WHERE id = ? AND COALESCE(last_contacted, '') < ?`, e.day, e.ref, e.day);
  if (/^IDEA-/.test(e.ref)) await run(env, "UPDATE plan_ideas SET status = 'Done', updated_at = ? WHERE id = ?", new Date().toISOString(), e.ref);
}

async function act(env, ctx, action, p) {
  const now = new Date().toISOString(), today = pacificToday(), by = ctx.user.name || 'Admin';
  const goal = async id => { const r = await one(env, 'SELECT * FROM plan_goals WHERE id = ?', text(id, 40)); return r && goalOut(r); };
  if (action === 'entry.save') {
    const g = await goal(p.goalId); if (!g) return bad('Pick a goal.');
    let title = text(p.title, 200); const status = p.status === 'done' ? 'done' : 'planned', day = text(p.day, 10), followUp = text(p.followUp, 10);
    if (!isDate(day)) return bad('Pick a date.');
    if (status === 'done' && day > today) return bad('Something in the future can’t be done yet. Save it as planned, or change the date.');
    if (followUp && !isDate(followUp)) return bad('Enter a real follow-up date.');
    const leads = p.newLeads === '' || p.newLeads == null ? null : Number(p.newLeads);
    if (leads != null && !(Number.isInteger(leads) && leads >= 0 && leads <= 10000)) return bad('New contacts must be a whole number.');
    let r = await checkRef(env, p.ref); if (r.error) return bad(r.error);
    if (r.ref) title = r.name; else if (!title) return bad(g.kind === 'idea' ? 'Type the idea.' : 'Type a name, or what it is.');
    if (!r.ref) {
      if (g.kind === 'idea' || g.kind === 'lo') r = await addRecord(env, ctx, g.kind, title);
      else if (p.addNew && ['realtor', 'vendor', 'friend'].includes(g.kind)) r = await addRecord(env, ctx, g.kind, title, g.kind === 'vendor' ? p.vendorKind : 'referrer');
      if (r.error) return bad(r.error);
    }
    const old = p.id ? await one(env, 'SELECT * FROM plan_entries WHERE id = ?', text(p.id, 60)) : null;
    if (p.id && !old) return bad('That entry was deleted. Refresh the page.', 404);
    const id = old ? old.id : newId('E'), vals = [g.id, day, status, title, r.ref || null, text(p.topic, 120) || null, leads, text(p.notes, 4000) || null, followUp || null];
    if (old) await run(env, 'UPDATE plan_entries SET goal_id = ?, day = ?, status = ?, title = ?, ref = ?, topic = ?, new_leads = ?, notes = ?, follow_up = ?, updated_at = ? WHERE id = ?', ...vals, now, id);
    else await run(env, 'INSERT INTO plan_entries (goal_id, day, status, title, ref, topic, new_leads, notes, follow_up, id, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...vals, id, by, now, now);
    if (status === 'done') await afterDone(env, { ref: r.ref || '', day });
    return json({ ok: true, id });
  }
  if (action === 'entry.bulk') {
    const g = await goal(p.goalId); if (!g) return bad('Pick a goal.');
    const plan = await getPlan(env), lines = text(p.lines, 20000).split(/\n/).map(x => x.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, '').trim().slice(0, 200)).filter(Boolean).slice(0, 200);
    if (!lines.length) return bad('Type at least one line.');
    let day = text(p.day, 10); if (!isDate(day)) return bad('Pick the first date.');
    // Fill each day, week or month up to its target, after what is already there, then move to the next one.
    const taken = new Map(), have = await all(env, "SELECT day FROM plan_entries WHERE goal_id = ?", g.id), key = d => period(g, plan, d).from;
    for (const h of have) taken.set(key(h.day), (taken.get(key(h.day)) || 0) + 1);
    const stmts = [];
    for (const line of lines) {
      for (let i = 0; i < 1000 && g.cadence !== 'once' && ((g.cadence === 'day' && g.weekdaysOnly && isWeekend(day)) || (taken.get(key(day)) || 0) >= g.target); i++) day = addDays(period(g, plan, day).to, 1);
      taken.set(key(day), (taken.get(key(day)) || 0) + 1);
      const r = ['idea', 'lo'].includes(g.kind) ? await addRecord(env, ctx, g.kind, line) : { ref: await matchReferrer(env, line) };
      stmts.push(env.DB.prepare("INSERT INTO plan_entries (id, goal_id, day, status, title, ref, created_by, created_at, updated_at) VALUES (?, ?, ?, 'planned', ?, ?, ?, ?, ?)").bind(newId('E'), g.id, day, line, r.ref || null, by, now, now));
    }
    await env.DB.batch(stmts);
    return json({ ok: true, added: stmts.length, last: day });
  }
  if (action === 'entry.done') {
    const e = await one(env, 'SELECT * FROM plan_entries WHERE id = ?', text(p.id, 60)); if (!e) return bad('That entry was deleted. Refresh the page.', 404);
    // Ticked early: it counts today. Ticked late: it keeps its own day, unless p.day says otherwise.
    const day = p.done && isDate(p.day) && p.day <= today ? p.day : p.done && e.day > today ? today : e.day;
    await run(env, 'UPDATE plan_entries SET status = ?, day = ?, updated_at = ? WHERE id = ?', p.done ? 'done' : 'planned', day, now, e.id);
    if (p.done) await afterDone(env, { ref: e.ref || '', day });
    return json({ ok: true });
  }
  if (action === 'entry.move') {
    if (!isDate(p.day)) return bad('Pick a date.');
    await run(env, "UPDATE plan_entries SET day = ?, updated_at = ? WHERE id = ? AND status = 'planned'", p.day, now, text(p.id, 60)); return json({ ok: true });
  }
  if (action === 'entry.delete') { await run(env, 'DELETE FROM plan_entries WHERE id = ?', text(p.id, 60)); return json({ ok: true }); }
  if (action === 'idea.add') {
    const lines = text(p.lines, 20000).split(/\n/).map(x => x.replace(/^\s*(?:[-*•·]|\d+[.)])\s*/, '').trim().slice(0, 200)).filter(Boolean).slice(0, 200);
    if (!lines.length) return bad('Type at least one idea.');
    for (const l of lines) await addRecord(env, ctx, 'idea', l);
    return json({ ok: true });
  }
  if (action === 'idea.save') {
    const title = text(p.title, 200); if (!title) return bad('Type the idea.');
    if (!IDEA_STATUS.includes(p.status)) return bad('Pick a status.');
    await run(env, 'UPDATE plan_ideas SET title = ?, details = ?, status = ?, updated_at = ? WHERE id = ?', title, text(p.details, 4000), p.status, now, text(p.id, 60));
    await run(env, 'UPDATE plan_entries SET title = ? WHERE ref = ?', title, text(p.id, 60)); return json({ ok: true });
  }
  if (action === 'idea.delete' || action === 'lo.delete') {
    const id = text(p.id, 60);
    if (action === 'lo.delete' && await one(env, 'SELECT id FROM plan_lo_loans WHERE lo_id = ? LIMIT 1', id)) return bad('This loan officer has loans. Delete the loans first, or set the status to Not now.');
    await run(env, `DELETE FROM ${action === 'lo.delete' ? 'plan_los' : 'plan_ideas'} WHERE id = ?`, id);
    await run(env, 'UPDATE plan_entries SET ref = NULL WHERE ref = ?', id); return json({ ok: true });
  }
  if (action === 'lo.save') {
    const name = text(p.name, 120), fee = money(p.fee, 1e5), joined = text(p.joinedOn, 10), email = text(p.email, 200);
    if (!name) return bad('Type the loan officer’s name.');
    if (fee == null) return bad('Enter the amount you earn per loan, like 100.');
    if (!LO_STATUS.includes(p.status)) return bad('Pick a status.');
    if (joined && !isDate(joined)) return bad('Enter a real joined date.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return bad('Enter a valid email address.');
    const vals = [name, text(p.phone, 40), email, text(p.state, 30), p.status, joined || null, fee, text(p.notes, 4000), now], id = p.id ? text(p.id, 60) : newId('LO');
    if (p.id) await run(env, 'UPDATE plan_los SET name = ?, phone = ?, email = ?, state = ?, status = ?, joined_on = ?, fee = ?, notes = ?, updated_at = ? WHERE id = ?', ...vals, id);
    else await run(env, 'INSERT INTO plan_los (name, phone, email, state, status, joined_on, fee, notes, updated_at, id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...vals, id, now);
    await run(env, 'UPDATE plan_entries SET title = ? WHERE ref = ?', name, id);
    return json({ ok: true, id });
  }
  if (action === 'loan.save') {
    const lo = await one(env, 'SELECT * FROM plan_los WHERE id = ?', text(p.loId, 60)); if (!lo) return bad('Pick the loan officer.');
    const label = text(p.label, 160), fee = p.fee === '' || p.fee == null ? lo.fee : money(p.fee, 1e5), amount = p.loanAmount === '' || p.loanAmount == null ? null : money(p.loanAmount), paid = text(p.paidOn, 10);
    if (!label) return bad('Type a loan number or borrower.');
    if (!isDate(p.closedOn)) return bad('Enter the closing date.');
    if (fee == null || (p.loanAmount && amount == null)) return bad('Enter amounts as numbers.');
    if (paid && !isDate(paid)) return bad('Enter a real paid date.');
    const vals = [lo.id, label, p.closedOn, amount, fee, paid || null, text(p.notes, 2000), now], id = p.id ? text(p.id, 60) : newId('LL');
    if (p.id) await run(env, 'UPDATE plan_lo_loans SET lo_id = ?, label = ?, closed_on = ?, loan_amount = ?, fee = ?, paid_on = ?, notes = ?, updated_at = ? WHERE id = ?', ...vals, id);
    else await run(env, 'INSERT INTO plan_lo_loans (lo_id, label, closed_on, loan_amount, fee, paid_on, notes, updated_at, id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...vals, id, now);
    return json({ ok: true, id });
  }
  if (action === 'loan.paid') { await run(env, 'UPDATE plan_lo_loans SET paid_on = ?, updated_at = ? WHERE id = ?', p.paid ? (isDate(p.day) ? p.day : today) : null, now, text(p.id, 60)); return json({ ok: true }); }
  if (action === 'loan.delete') { await run(env, 'DELETE FROM plan_lo_loans WHERE id = ?', text(p.id, 60)); return json({ ok: true }); }
  // "Came from" on a closing: the client's own Referred by, saved the same way the contact screen saves it.
  if (action === 'source.set') return crmAction(env, ctx, 'lead.update', { id: text(p.leadId, 60), referredByRef: text(p.ref, 60), referredBy: '' });
  if (action === 'settings.save') {
    const days = Number(p.days), fee = money(p.loFee, 1e5);
    if (!isDate(p.start)) return bad('Pick the start date.');
    if (!Number.isInteger(days) || days < 7 || days > 366) return bad('The plan can be 7 to 366 days.');
    if (fee == null) return bad('Enter the amount per loan, like 100.');
    await run(env, 'UPDATE plan_settings SET start = ?, days = ?, lo_fee = ?, updated_at = ? WHERE id = 1', p.start, days, fee, now); return json({ ok: true });
  }
  if (action === 'goal.save') {
    const title = text(p.title, 120), target = Number(p.target), due = p.cadence === 'once' ? text(p.dueOn, 10) : '';
    if (!title) return bad('Type a name for the goal.');
    if (!CADENCES[p.cadence] || !KINDS.includes(p.kind) || !PURPOSES[p.purpose]) return bad('Pick from the lists.');
    if (!Number.isInteger(target) || target < 1 || target > 100) return bad('How many must be a whole number from 1 to 100.');
    if (due && !isDate(due)) return bad('Enter a real due date.');
    const vals = [title, p.kind, p.purpose, p.cadence, target, p.weekdaysOnly ? 1 : 0, due || null, p.active === false ? 0 : 1];
    if (p.id) await run(env, 'UPDATE plan_goals SET title = ?, kind = ?, purpose = ?, cadence = ?, target = ?, weekdays_only = ?, due_on = ?, active = ? WHERE id = ?', ...vals, text(p.id, 40));
    else { const m = await one(env, 'SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM plan_goals'); await run(env, 'INSERT INTO plan_goals (title, kind, purpose, cadence, target, weekdays_only, due_on, active, id, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', ...vals, newId('G'), m.n); }
    return json({ ok: true });
  }
  return bad('Unknown action.');
}

/** /api/plan: the one entry point the Worker calls. */
export async function planApi(env, request, url, user) {
  if (!user || user.role !== 'admin') return bad('Admins only.', 403);
  const path = url.pathname.slice('/api/plan'.length);
  if (request.method === 'GET' && path === '') return state(env);
  if (request.method === 'GET' && path === '/people') return people(env, url.searchParams.get('kind') || '', url.searchParams.get('q') || '');
  // Only JSON sent by our own page: another website cannot send this content type without permission.
  if (request.method !== 'POST' || path !== '' || !/^application\/json/.test(request.headers.get('content-type') || '')) return bad('Not found.', 404);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return bad('The request was not sent correctly.');
  await seed(env);
  return act(env, { user, admin: true, client: null }, String(body.action || ''), body.payload && typeof body.payload === 'object' ? body.payload : {});
}

/** The page at /plan. plan-ui.js draws everything inside it. Never indexed, admins only. */
export function planPage(url, user) {
  const qa = /^qa\.|^sos-realty-qa\.|^(localhost|127\.0\.0\.1)$/.test(url.hostname), admin = !!user && user.role === 'admin';
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0a1830">
<title>${qa ? '[QA] ' : ''}100 Day Plan</title><meta name="robots" content="noindex, nofollow"><link rel="icon" href="/favicon.ico?v=1">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Playfair+Display:wght@500;600&display=swap" rel="stylesheet"><link href="/plan.css?v=2" rel="stylesheet"></head>
<body>${qa ? '<div class="pl-qa" role="note">QA test site · not the live website</div>' : ''}<header class="pl-top"><a href="/#studio/admin">← Admin</a><nav id="plNav" aria-label="Plan menu"></nav></header>
<main id="plan">${admin ? '<p>Loading your plan…</p>' : '<h1>Admins only</h1><p>Sign in with your admin account, then open this page again.</p><p><a class="pl-btn" href="/#studio/admin">Sign in</a></p>'}</main>
<dialog id="plDialog"></dialog><div id="plToast" role="status" aria-live="polite"></div>${admin ? '<script type="module" src="/plan-ui.js?v=2"></script>' : ''}</body></html>`;
  return new Response(html, { status: admin ? 200 : 403, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });
}
