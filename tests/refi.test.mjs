import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { payment, balanceAfter, paymentsMade, firstPayment, addMonths, evaluate, currentRates, REFI_DEFAULTS, sheetYears } from '../refi.js';

/* Minimal Cloudflare D1 adapter on in-memory SQLite (same as auth.test.mjs). */
function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  const wrap = (sql, params = []) => ({
    bind: (...args) => wrap(sql, args),
    async first(col) { const row = sqlite.prepare(sql).get(...params); return row ? (col ? row[col] : row) : null; },
    async all() { return { results: sqlite.prepare(sql).all(...params), success: true, meta: {} }; },
    async run() { const i = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes || 0) } }; }
  });
  return {
    sqlite, prepare: sql => wrap(sql),
    async batch(stmts) { const out = []; sqlite.exec('BEGIN'); try { for (const s of stmts) out.push(await s.run()); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } return out; }
  };
}
const env = { DB: createD1(), ASSETS: { fetch: async () => new Response('ok') } };
async function api(path, body, method = 'POST') {
  const res = await worker.fetch(new Request('https://qa.cherishhomesrealty.com' + path, { method, headers: { 'content-type': 'application/json', cookie: 'sos_session=sess-admin' }, body: body ? JSON.stringify(body) : undefined }), env);
  return res.json();
}
const mutate = (action, payload) => api('/api/mutate', { action, payload });
const state = () => api('/api/state', null, 'GET');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());

test('loan math', () => {
  assert.equal(Math.round(payment(400000, 6, 30)), 2398);
  assert.equal(Math.round(payment(120000, 0, 10)), 1000);
  assert.equal(Math.round(balanceAfter(400000, 6, 30, 0)), 400000);
  assert.equal(Math.round(balanceAfter(400000, 6, 30, 360)), 0);
  assert.ok(Math.abs(balanceAfter(400000, 6, 30, 60) - 372217) < 5);
  assert.equal(firstPayment('2026-03-15'), '2026-05-01');
  assert.equal(firstPayment('2026-11-20'), '2027-01-01');
  assert.equal(paymentsMade('2026-03-15', '2026-04-30'), 0);
  assert.equal(paymentsMade('2026-03-15', '2026-05-01'), 1);
  assert.equal(paymentsMade('2026-03-15', '2027-04-10'), 12);
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.deepEqual(sheetYears({ noteRate: 6.25, buydown: '3-2-1', year1: null, year2: null, year3: 5.5, year4: null }), [3.25, 4.25, 5.5, 6.25]);
});

test('evaluate: hot, buydown step-up, FHA MI, seasoning', () => {
  const s = { ...REFI_DEFAULTS };
  const hist = [{ id: 'a', loanType: 'Conventional', term: 30, noteRate: 6.25, points: 0, buydown: '', years: [6.25, 6.25, 6.25, 6.25], effectiveDate: '2026-12-01', createdAt: '1' },
    { id: 'b', loanType: 'Conventional', term: 30, noteRate: 9, points: 0, buydown: '', years: [9, 9, 9, 9], effectiveDate: '2027-02-01', createdAt: '2' },
    { id: 'c', loanType: 'FHA', term: 30, noteRate: 5.75, points: 0.5, buydown: '', years: [5.75, 5.75, 5.75, 5.75], effectiveDate: '2026-12-01', createdAt: '3' }];
  const cur = currentRates(hist, '2026-12-16');
  assert.equal(cur.get('Conventional 30').id, 'a', 'a future rate is not current yet');
  const hot = evaluate({ refId: 'M-1', loanType: 'Conventional', term: 30, noteRate: 7.5, loanAmount: 400000, balance: null, closeDate: '2024-06-01' }, cur, s, '2026-12-16');
  assert.equal(hot.status, 'Hot');
  assert.ok(hot.balanceEstimated && hot.balance < 400000 && hot.balance > 380000);
  assert.ok(hot.savings > 300 && hot.breakeven < 24, JSON.stringify(hot));
  const bd = evaluate({ refId: 'M-2', loanType: 'Conventional', term: 30, noteRate: 6.5, buydown: '2-1', loanAmount: 300000, closeDate: '2025-11-20' }, cur, s, '2026-12-16');
  assert.equal(bd.currentRate, 4.5, 'still year 1 of a 2-1 (12 payments made)');
  assert.equal(bd.stepUp.date, '2027-01-01');
  assert.ok(bd.flags.some(f => f.kind === 'stepup'));
  const fha = evaluate({ refId: 'M-3', loanType: 'FHA', term: 30, noteRate: 6, loanAmount: 300000, balance: 280000, currentValue: 400000, miPayment: 150, closeDate: '2026-10-01' }, cur, s, '2026-12-16');
  assert.ok(fha.flags.some(f => f.kind === 'mi'));
  assert.ok(fha.flags.some(f => f.kind === 'season' && /Streamline/.test(f.text)));
  assert.equal(evaluate({ refId: 'X-1', noteRate: null }, cur, s, '2026-12-16').status, 'Rate unknown');
  assert.equal(evaluate({ refId: 'X-2', loanType: 'VA', term: 30, noteRate: 7, loanAmount: 1 }, cur, s, '2026-12-16').status, 'No rate on sheet');
  assert.equal(evaluate({ refId: 'M-4', loanType: 'Conventional', term: 30, noteRate: 5, loanAmount: 300000, closeDate: '2021-01-01' }, cur, s, '2026-12-16').status, 'Not in range');
});

test('end to end through the worker', async () => {
  await state();
  env.DB.sqlite.prepare("INSERT INTO sessions (id, user_id, created_at) VALUES ('sess-admin', 1, ?)").run(new Date().toISOString());
  let st = await state();
  assert.ok(st.refi && Array.isArray(st.refi.rows), 'admin state has refi');
  assert.deepEqual(st.lostLoans, []);

  // A closed loan, a closed home with a loan, and a lost client.
  let r = await mutate('closedloan.save', { firstName: 'Ana', lastName: 'Loan', address: '1 Main St', zip: '89138', loanType: 'Conventional', structure: 'Single Family', interestRate: '7.875', loanTerm: '30', loanAmount: '420000', closingDate: '2024-05-10' });
  assert.equal(r.ok, true, r.error);
  r = await mutate('closed.save', { firstName: 'Hal', lastName: 'Home', address: '2 Oak Ave', salePrice: '500000', closeDate: '2024-08-01', financing: 'Loan', noteRate: '7.125', loanTerm: '30', loanType: 'FHA', estBalance: '' });
  assert.equal(r.ok, true, r.error);
  const homeId = r.id;
  r = await mutate('lostloan.save', { firstName: 'Liz', lastName: 'Lost', lender: 'Other Bank', interestRate: '7.875', loanType: 'Conventional', loanTerm: '30', loanAmount: '350000', closingDate: '2024-09-15', lostReason: 'Rate' });
  assert.equal(r.ok, true, r.error);
  assert.match(r.id, /^X-0001$/);
  r = await mutate('lostloan.save', { firstName: 'Ned', lastName: 'Norate', lender: 'Bank B' });
  assert.equal(r.ok, true, 'every loan field is optional');
  r = await mutate('lostloan.save', { firstName: 'Bad', interestRate: '45' });
  assert.equal(r.ok, false);

  st = await state();
  assert.equal(st.lostLoans.length, 2);
  assert.equal(st.lostLoans.find(x => x.lender === 'Other Bank').leadStatus, 'Lost');
  assert.equal(st.closedHomes.find(h => h.id === homeId).loanType, 'FHA');
  const byRef = id => st.refi.rows.find(x => x.refId === id);
  assert.equal(byRef('X-0002').status, 'Rate unknown');
  assert.equal(st.refi.rows.filter(x => x.status === 'No rate on sheet').length, 3, 'no rates yet');

  // Today's rates: saving makes clients Hot and reports them for bulk tasks.
  r = await mutate('refi.rate.save', { loanType: 'Conventional', term: '30', noteRate: '6.25', points: '0.5', buydown: '2-1', effectiveDate: today });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.newHot.length, 2, JSON.stringify(r));
  r = await mutate('refi.rate.save', { loanType: 'FHA', term: '30', noteRate: '5.75', effectiveDate: today });
  assert.equal(r.ok, true);
  assert.equal(r.newHot.length, 1);
  assert.equal((await mutate('refi.rate.save', { loanType: 'FHA', term: '30', noteRate: 'abc' })).ok, false);
  st = await state();
  assert.equal(st.refi.summary.hot, 3);
  assert.deepEqual(st.refi.rates.find(x => x.loanType === 'Conventional').years, [4.25, 5.25, 6.25, 6.25]);
  const home = st.refi.rows.find(x => x.refId === homeId);
  assert.equal(home.source, 'Closed home');
  assert.equal(home.loanAmount, 450000, 'sale price less the default 10% down');

  // Tasks: one per client, then skipped when one is already open.
  r = await mutate('refi.tasks', { refIds: st.refi.rows.filter(x => x.status === 'Hot').map(x => x.refId) });
  assert.equal(r.made.length, 3);
  r = await mutate('refi.tasks', { refId: 'X-0001' });
  assert.equal(r.made.length, 0);
  assert.equal(r.skipped[0].why, 'already has an open refi task');
  st = await state();
  const task = st.tasks.find(t => /^Refi: Liz Lost/.test(t.task));
  assert.ok(task, 'task made');
  assert.equal(task.priority, '1');
  assert.equal(task.dueDate, today);
  assert.equal(task.runningNotes.length, 1);
  assert.match(task.runningNotes[0].text, /7\.875% → 6\.25%/);
  assert.ok(st.refi.rows.find(x => x.refId === 'X-0001').openTaskId);

  // Contacted hides the row; clearing brings it back. Not interested hides until the rate drops 0.25 more.
  assert.equal((await mutate('refi.track', { refId: 'X-0001', status: 'Contacted' })).ok, true);
  st = await state();
  assert.match(st.refi.rows.find(x => x.refId === 'X-0001').hidden, /^Contacted/);
  assert.equal(st.refi.summary.hot, 2);
  await mutate('refi.track', { refId: 'X-0001', status: 'Not interested' });
  st = await state();
  assert.match(st.refi.rows.find(x => x.refId === 'X-0001').hidden, /Not interested/);
  await mutate('refi.rate.save', { loanType: 'Conventional', term: '30', noteRate: '5.875', effectiveDate: today });
  st = await state();
  assert.equal(st.refi.rows.find(x => x.refId === 'X-0001').hidden, '', 'back after a further 0.375 drop');
  assert.ok(st.refi.history.length >= 3, 'history kept');

  // Do not contact (a contact tag) greys the row out and blocks tasks.
  const lid = st.lostLoans.find(x => x.id === 'X-0001').leadId;
  env.DB.sqlite.prepare('UPDATE leads SET tags = ? WHERE id = ?').run('["Do not contact"]', lid);
  await env.DB.sqlite.prepare("UPDATE tasks SET status = 'Done' WHERE lead_id = ?").run(lid);
  r = await mutate('refi.tasks', { refId: 'X-0001' });
  assert.equal(r.skipped[0].why, 'do not contact');

  // Settings.
  assert.equal((await mutate('refi.settings.save', { hotDrop: '1', closingCostMode: 'flat', closingCostFlat: '4000' })).ok, true);
  assert.equal((await mutate('refi.settings.save', { warmDrop: '2' })).ok, false, 'warm above hot');
  st = await state();
  assert.equal(st.refi.settings.closingCostMode, 'flat');
  assert.equal(st.refi.rows.find(x => x.refId === 'M-0001').closingCost, 4000 + Math.round(st.refi.rows.find(x => x.refId === 'M-0001').balance * 0 / 100));

  // A lead with a lost loan cannot be deleted.
  r = await mutate('lead.delete', { id: lid });
  assert.equal(r.ok, false);
  assert.match(r.error, /Lost Clients/);
  // Deleting the lost loan removes its tracking.
  assert.equal((await mutate('lostloan.delete', { id: 'X-0001' })).ok, true);
  st = await state();
  assert.ok(!st.refi.rows.some(x => x.refId === 'X-0001'));
});
