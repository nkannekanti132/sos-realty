import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { period, targetFor, progress, standing, addMonths, planEnd } from '../plan-core.js';

/* 100 Day Plan (/plan), end to end through the worker on in-memory SQLite. Made-up people only. */
const db = new DatabaseSync(':memory:'), now = new Date().toISOString();
const st = (sql, p = []) => ({ bind: (...a) => st(sql, a), async first(c) { const r = db.prepare(sql).get(...p); return r ? (c ? r[c] : r) : null; }, async all() { return { results: db.prepare(sql).all(...p), success: true, meta: {} }; },
  async run() { const i = db.prepare(sql).run(...p); return { success: true, meta: { changes: Number(i.changes || 0) } }; } });
const env = { DB: { prepare: s => st(s), async batch(l) { const o = []; for (const s of l) o.push(await s.run()); return o; } }, ASSETS: { fetch: async () => new Response('file') } };
const req = (path, body, who = 'A') => worker.fetch(new Request('https://qa.cherishhomesrealty.com' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie: who ? 'sos_session=' + who : '' }, body: body ? JSON.stringify(body) : undefined }), env);
const act = async (action, payload, who) => { const r = await req('/api/plan', { action, payload }, who); return { status: r.status, ...(await r.json()) }; };
const ok = async (action, payload) => { const r = await act(action, payload); assert.ok(r.ok, action + ': ' + r.error); return r; };
const state = async () => (await req('/api/plan')).json();
const plan = { start: '2027-01-01', days: 100 };
const lead = (id, first, last, ref) => db.prepare("INSERT INTO leads (id, name, first_name, last_name, email, phone, intent, source, home, message, status, submitted_at, sample, referred_by_ref, referred_by) VALUES (?, ?, ?, ?, '', '', 'info', 'test', '', '', 'Closed', ?, 0, ?, ?)").run(id, first + ' ' + last, first, last, now, ref || null, ref ? 'x' : null);
const closing = (table, id, leadId, col, day, money, amount) => db.prepare(`INSERT INTO ${table} (id, lead_id, ${col}, ${money}, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`).run(id, leadId, day, amount, now, now);

test('dates, periods and targets', () => {
  assert.equal(planEnd(plan), '2027-04-10');
  assert.deepEqual(period({ cadence: 'week' }, plan, '2027-01-08'), { from: '2027-01-08', to: '2027-01-14', no: 2 });
  assert.equal(period({ cadence: 'month' }, plan, '2027-02-28').from, '2027-02-01');
  assert.equal(period({ cadence: 'month' }, { start: '2027-01-31', days: 100 }, '2027-02-27').from, '2027-01-31');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  const t = (cadence, target, x) => targetFor({ cadence, target, ...x }, plan, 100);
  assert.deepEqual([t('day', 1), t('week', 1), t('week', 3), t('month', 1), t('once', 1)], [100, 14, 43, 3, 1]);
  assert.equal(t('day', 1, { weekdaysOnly: true }), 71);
  const p = (g, done, today) => progress(g, plan, done, today).behind;
  assert.equal(p({ cadence: 'day', target: 1 }, 2, '2027-01-04'), 1, 'today is not counted as missed yet');
  assert.equal(p({ cadence: 'week', target: 3 }, 0, '2027-01-07'), 0); assert.equal(p({ cadence: 'week', target: 3 }, 1, '2027-01-08'), 2);
  assert.equal(p({ cadence: 'once', target: 1, dueOn: '2027-06-30' }, 0, '2027-04-11'), 0);
});

test('catch up on missed days and carry extras forward', () => {
  const g = { cadence: 'day', target: 1 }, f = (days, today, x) => standing({ ...g, ...x }, plan, days.map(d => '2027-01-' + d), '2027-01-' + today), at = (r, d) => { const x = r.slots.get('2027-01-' + d); return [x.own, x.extra]; };
  let r = f(['01', '01'], '02'); assert.deepEqual([r.behind, r.ahead], [0, 1]); assert.deepEqual(at(r, '02'), [0, 1], 'two on one day cover the next');
  r = f(['01', '01', '02'], '02'); assert.deepEqual(at(r, '02'), [1, 0]); assert.deepEqual(at(r, '03'), [0, 1], 'the extra moves on');
  r = f(['01'], '03'); assert.deepEqual([r.behind, r.ahead], [1, 0], 'today is not missed yet');
  r = f(['01', '03'], '03'); assert.equal(r.behind, 1, 'today counts for today first');
  r = f(['01', '03', '03'], '03'); assert.deepEqual([r.behind, r.ahead], [0, 0]); assert.deepEqual(at(r, '02'), [0, 1], 'the extra makes up the missed day');
  r = f(['02'], '04', { weekdaysOnly: true }); assert.deepEqual([r.behind, r.ahead], [0, 0], 'a weekend extra makes up a missed weekday');
  r = f(['01', '02', '03', '04'], '08', { cadence: 'week', target: 3 }); assert.deepEqual([r.behind, r.ahead], [0, 1]);
  for (const [c, t] of [['day', 1], ['week', 1], ['week', 2], ['week', 3], ['month', 1]]) assert.equal([...standing({ cadence: c, target: t }, plan, [], '2027-01-01').slots.values()].reduce((a, x) => a + x.due, 0), targetFor({ cadence: c, target: t }, plan, 100), 'due amounts add up to the plan total');
});

test('admins only', async () => {
  await req('/api/session');
  for (const [s, u] of [['A', 1], ['B', 2]]) db.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').run(s, u, now);
  for (const who of ['', 'B']) {
    assert.equal((await req('/plan', null, who)).status, 403); assert.equal((await req('/api/plan', null, who)).status, 403);
    assert.equal((await req('/api/plan/people?kind=client', null, who)).status, 403); assert.equal((await act('idea.add', { lines: 'x' }, who)).status, 403);
  }
  const page = await req('/plan'); assert.equal(page.status, 200); assert.match(page.headers.get('x-robots-tag'), /noindex/);
});

test('the eleven goals are there, once', async () => {
  const s = await state(); await state();
  assert.equal(s.goals.length, 11); assert.equal((await state()).goals.length, 11); assert.equal(s.plan.start, '2027-01-01');
  assert.deepEqual(s.goals.map(g => g.target + g.cadence), ['1day', '1day', '1week', '1week', '3week', '2week', '1week', '1week', '1month', '1once', '1once']);
  const six = async () => { const g = (await state()).goals[5]; return g.target + g.cadence; };
  db.exec("UPDATE plan_goals SET cadence = 'once', target = 1 WHERE id = 'G-6'; UPDATE plan_settings SET updated_at = '2027-01-01T21:40:00.000Z'");
  assert.equal(await six(), '2week', 'a plan made earlier moves to two a week');
  db.exec("UPDATE plan_goals SET cadence = 'once', target = 1 WHERE id = 'G-6'; UPDATE plan_settings SET updated_at = '2027-01-02T00:00:00.000Z'");
  assert.equal(await six(), '1once', 'a later choice in Settings is kept');
});

test('plan ahead, tick off, and add after the fact', async () => {
  await ok('settings.save', { start: '2026-01-01', days: 100, loFee: 100 });
  await ok('entry.bulk', { goalId: 'G-5', day: '2026-01-02', lines: '1. Ana One\n- Ben Two\n\nCy Three\nDi Four' });
  let e = (await state()).entries; assert.deepEqual(e.map(x => [x.title, x.day]), [['Ana One', '2026-01-02'], ['Ben Two', '2026-01-02'], ['Cy Three', '2026-01-02'], ['Di Four', '2026-01-08']], 'three a week');
  await ok('entry.done', { id: e[0].id, done: true }); e = (await state()).entries; assert.equal(e[0].status, 'done'); assert.equal(e[0].day, '2026-01-02');
  assert.match((await act('entry.save', { goalId: 'G-2', title: 'Later', day: '2099-01-01', status: 'done' })).error, /future/);
  const late = await ok('entry.save', { goalId: 'G-2', title: 'Later', day: '2099-01-01', status: 'planned' });
  await ok('entry.done', { id: late.id, done: true }); assert.ok((await state()).entries.find(x => x.id === late.id).day < '2099', 'ticked early counts today');
  await ok('entry.delete', { id: late.id });
  assert.ok(!(await act('entry.save', { goalId: 'G-2', title: '', day: '2026-01-03' })).ok);
});

test('people reached are connected to closed loans and homes', async () => {
  const r = await ok('entry.save', { goalId: 'G-1', title: 'Rita Realtor', day: '2026-02-01', status: 'done', addNew: true });
  const rp = db.prepare("SELECT * FROM realtor_partners WHERE name = 'Rita Realtor'").get(); assert.match(rp.id, /^RP-/); assert.equal(rp.last_contacted, '2026-02-01');
  await ok('entry.save', { goalId: 'G-1', title: 'rita realtor', day: '2026-01-15', status: 'done', addNew: true });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM realtor_partners WHERE lower(name) = ?').get('rita realtor').n, 1, 'no second record');
  assert.equal(db.prepare('SELECT last_contacted d FROM realtor_partners WHERE id = ?').get(rp.id).d, '2026-02-01', 'never moved back');
  lead('L-8001', 'Cal', 'Client', rp.id); lead('L-8002', 'Old', 'Client'); lead('L-8003', 'No', 'Source');
  closing('closed_loans', 'CL-1', 'L-8001', 'closing_date', '2026-03-01', 'loan_amount', 400000);
  closing('closed_homes', 'CH-1', 'L-8001', 'close_date', '2026-03-01', 'sale_price', 500000);
  closing('closed_loans', 'CL-0', 'L-8001', 'closing_date', '2026-01-05', 'loan_amount', 1);
  await ok('entry.save', { goalId: 'G-5', title: 'Old Client', ref: 'L-8002', day: '2026-02-10', status: 'done' });
  closing('closed_loans', 'CL-2', 'L-8002', 'closing_date', '2026-03-05', 'loan_amount', 300000);
  closing('closed_loans', 'CL-3', 'L-8003', 'closing_date', '2026-03-06', 'loan_amount', 200000);
  let R = (await state()).results, rita = R.people.find(p => p.ref === rp.id), old = R.people.find(p => p.ref === 'L-8002');
  assert.deepEqual([rita.times, rita.loans, rita.homes], [2, 1, 1], 'not the loan that closed before she was reached'); assert.equal(old.loans, 1);
  assert.equal(R.closings.find(c => c.id === 'CL-3').planRef, ''); assert.equal(R.sources[0].ref, rp.id); assert.equal(R.sources[0].loans, 2);
  await ok('source.set', { leadId: 'L-8003', ref: rp.id });
  assert.equal(db.prepare("SELECT referred_by n FROM leads WHERE id = 'L-8003'").get().n, 'Rita Realtor', 'saved as the contact’s own Referred by');
  R = (await state()).results; assert.equal(R.people.find(p => p.ref === rp.id).loans, 2);
  assert.ok(r.id);
});

test('suggestions leave out people already reached and the do-not-contact list', async () => {
  db.prepare("UPDATE leads SET contact_type = 'Client', email = 'stop@example.com' WHERE id = 'L-8003'").run(); db.prepare("UPDATE leads SET contact_type = 'Client' WHERE id IN ('L-8001', 'L-8002')").run();
  const cols = db.prepare('PRAGMA table_info(do_not_contact)').all().filter(c => c.name === 'email' || (c.notnull && c.dflt_value == null));
  db.prepare(`INSERT INTO do_not_contact (${cols.map(c => c.name)}) VALUES (${cols.map(() => '?')})`).run(...cols.map(c => c.name === 'email' ? 'Stop@example.com' : now));
  const refs = async q => (await (await req('/api/plan/people?kind=client&q=' + q)).json()).people.map(p => p.ref);
  const s = await refs(''); assert.ok(s.includes('L-8001')); assert.ok(!s.includes('L-8002')); assert.ok(!s.includes('L-8003')); assert.ok((await refs('source')).includes('L-8003'), 'still found by name');
});

test('ideas and loan officers', async () => {
  await ok('idea.add', { lines: '• Host a class\nMail past clients\nhost a class' });
  let s = await state(); assert.equal(s.ideas.length, 2);
  const e = await ok('entry.save', { goalId: 'G-4', title: 'Host a class', ref: s.ideas[0].id, day: '2026-01-03', status: 'planned' });
  await ok('entry.done', { id: e.id, done: true }); assert.equal((await state()).ideas.find(i => i.title === 'Host a class').status, 'Done');
  await ok('entry.save', { goalId: 'G-8', title: 'Lee Officer', day: '2026-01-04', status: 'done' });
  s = await state(); const lo = s.los[0]; assert.deepEqual([lo.name, lo.fee, lo.status], ['Lee Officer', 100, 'Reached out']);
  const l = await ok('loan.save', { loId: lo.id, label: 'Loan 1', closedOn: '2026-02-02', loanAmount: '$350,000', fee: '' });
  await ok('loan.save', { loId: lo.id, label: 'Loan 2', closedOn: '2026-02-03', fee: '150' }); await ok('loan.paid', { id: l.id, paid: true });
  s = await state(); assert.deepEqual(s.loLoans.map(x => [x.label, x.fee, !!x.paidOn]), [['Loan 2', 150, false], ['Loan 1', 100, true]]); assert.equal(s.loLoans[1].loanAmount, 350000);
  assert.match((await act('lo.delete', { id: lo.id })).error, /has loans/);
  assert.ok(!(await act('loan.save', { loId: lo.id, label: 'x', closedOn: '2026-02-31' })).ok);
});
