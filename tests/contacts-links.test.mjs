import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { totpAt } from '../twofa.js';

/* Features released Dec 21, 2026, end to end through the worker on in-memory SQLite. */
function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  const wrap = (sql, params = []) => ({
    bind: (...args) => wrap(sql, args),
    async first(col) { const row = sqlite.prepare(sql).get(...params); return row ? (col ? row[col] : row) : null; },
    async all() { return { results: sqlite.prepare(sql).all(...params), success: true, meta: {} }; },
    async run() { const i = sqlite.prepare(sql).run(...params); return { success: true, meta: { changes: Number(i.changes || 0) } }; }
  });
  return { sqlite, prepare: sql => wrap(sql),
    async batch(stmts) { const out = []; sqlite.exec('BEGIN'); try { for (const s of stmts) out.push(await s.run()); sqlite.exec('COMMIT'); } catch (e) { sqlite.exec('ROLLBACK'); throw e; } return out; } };
}
const env = { DB: createD1(), ASSETS: { fetch: async () => new Response('ok') } };
const db = env.DB.sqlite;
const call = (path, body, cookie = 'sos_session=sess-admin') => worker.fetch(new Request('https://qa.cherishhomesrealty.com' + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined }), env);
const mutate = async (action, payload, cookie) => (await call('/api/mutate', { action, payload }, cookie)).json();
const ok = async (action, payload) => { const r = await mutate(action, payload); assert.ok(r.ok, action + ': ' + JSON.stringify(r)); return r; };
const lead = id => db.prepare('SELECT * FROM leads WHERE id = ?').get(id);
const link = (a, b) => db.prepare('SELECT * FROM lead_links WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)').all(a, b, b, a);
const [A, B, C, D] = ['L-9001', 'L-9002', 'L-9003', 'L-9004'];

test('set up', async () => {
  await call('/api/session');
  db.prepare("INSERT INTO sessions (id, user_id, created_at) VALUES ('sess-admin', 1, ?)").run(new Date().toISOString());
  for (const [id, f] of [[A, 'Asha'], [B, 'Ben'], [C, 'Cara'], [D, 'Dev']])
    db.prepare("INSERT INTO leads (id, name, first_name, last_name, email, phone, intent, source, home, message, status, submitted_at, sample) VALUES (?, ?, ?, 'Testcase', '', '', 'info', 'test', '', '', 'New', ?, 0)").run(id, f + ' Testcase', f, new Date().toISOString());
});

test('visitors who are not admins cannot use them', async () => {
  for (const [a, p] of [['lead.link', { id: A, otherId: B, relationship: 'Friend' }], ['partner.save', { name: 'X Y' }], ['vendor.save', { kind: 'cpa', name: 'X Y' }]])
    assert.ok(!(await mutate(a, p, '')).ok, a);
});

test('spouse and relationship links show on both contacts and can be removed', async () => {
  await ok('lead.update', { id: A, spouseId: B });
  assert.equal(lead(A).spouse_id, B); assert.equal(lead(B).spouse_id, A);
  await ok('lead.link', { id: A, otherId: C, relationship: 'Parent' });
  assert.equal(link(A, C).length, 1);
  await ok('lead.link', { id: A, otherId: C, relationship: 'Friend' });
  assert.deepEqual(link(A, C).map(x => x.relationship), ['Friend'], 'changing a relationship replaces it');
  assert.ok(!(await mutate('lead.link', { id: A, otherId: A, relationship: 'Friend' })).ok, 'not to themselves');
  await ok('lead.unlink', { linkId: link(A, C)[0].id });
  assert.equal(link(A, C).length, 0);
  await ok('lead.update', { id: A, spouseId: '' });
  assert.equal(lead(A).spouse_id || '', ''); assert.equal(lead(B).spouse_id || '', '');
});

test('co-borrowers on a closed loan', async () => {
  const loan = { leadId: A, address: '1 Test St', loanAmount: 300000, interestRate: 6.5, closingDate: '2026-11-02', loanType: 'Conventional', loanPurpose: 'Purchase', occupancy: 'Primary Residence', structure: 'Single Family', loanTerm: '30', rateType: 'Fixed', newConstruction: 'No', appraisalWaiver: 'No', channel: 'Broker', compPaid: 'Lender Comp', creditScoreAtClose: 740, company: 'Test Co', lender: 'Test Bank', loanOfficer: 'Janardhan Vangala', county: 'Clark', appraisedValue: 375000, downPayment: 75000, state: 'NV', zip: '89138', city: 'Las Vegas', salePrice: 375000 };
  const r = await ok('closedloan.save', { ...loan, coBorrowers: [{ leadId: B, relationship: 'Spouse' }, { leadId: C, relationship: 'Friend' }, { leadId: A, relationship: 'Other' }] });
  assert.deepEqual(db.prepare('SELECT lead_id, relationship FROM loan_borrowers WHERE loan_id = ? ORDER BY lead_id').all(r.id).map(x => [x.lead_id, x.relationship]), [[B, 'Spouse'], [C, 'Friend']], 'the main borrower is not added twice');
  assert.equal(lead(A).spouse_id, B); assert.equal(lead(B).spouse_id, A);
  assert.equal(link(A, C)[0].relationship, 'Friend');
  const clash = await ok('closedloan.save', { ...loan, address: '2 Test St', coBorrowers: [{ leadId: D, relationship: 'Spouse' }] });
  assert.match(clash.spouseNote, /already linked to a different spouse/);
  assert.equal(lead(A).spouse_id, B, 'an existing marriage is not changed');
  assert.ok(!(await mutate('closedloan.save', { ...loan, address: '3 Test St', coBorrowers: [{ leadId: 'L-0000', relationship: 'Friend' }] })).ok);
  await ok('closedloan.delete', { id: r.id });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM loan_borrowers WHERE loan_id = ?').get(r.id).n, 0);
});

test('partners and referral sources: numbered IDs, checks, and links from contacts', async () => {
  await ok('partner.save', { firstName: 'Pat', lastName: 'Agent', email: 'pat@example.com', phone: '702-555-0100' });
  const rp = db.prepare("SELECT * FROM realtor_partners WHERE name = 'Pat Agent'").get();
  assert.match(rp.id, /^RP-\d{4}$/);
  assert.ok(!(await mutate('partner.save', { firstName: 'Bad', email: 'nope' })).ok);
  await ok('vendor.save', { kind: 'referrer', firstName: 'Rae', lastName: 'Source' });
  const rs = db.prepare("SELECT * FROM vendor_contacts WHERE name = 'Rae Source'").get();
  assert.match(rs.id, /^RS-\d{4}$/);
  await ok('lead.update', { id: C, referredByRef: rp.id });
  assert.equal(lead(C).referred_by, 'Pat Agent'); assert.equal(lead(C).referred_by_ref, rp.id);
  await ok('lead.update', { id: D, referredBy: 'rae source' });
  assert.equal(lead(D).referred_by_ref, rs.id, 'a typed name links to its one match');
  await ok('partner.delete', { id: rp.id });
  assert.equal(lead(C).referred_by_ref, null); assert.equal(lead(C).referred_by, 'Pat Agent', 'the name is kept as text');
});

test('two-step sign-in: app code, no reuse, backup code, and no way round it', async () => {
  const user = db.prepare("SELECT * FROM users WHERE role = 'user' ORDER BY id").get();
  db.prepare("INSERT INTO sessions (id, user_id, created_at) VALUES ('sess-user', ?, ?)").run(user.id, new Date().toISOString());
  const mine = 'sos_session=sess-user';
  const s = await mutate('twofa.start', { method: 'app' }, mine);
  assert.ok(s.ok && s.secret);
  const step = Math.floor(Date.now() / 30000);
  assert.ok(!(await mutate('twofa.confirm', { ticket: s.ticket, code: '000' }, mine)).ok);
  const on = await mutate('twofa.confirm', { ticket: s.ticket, code: await totpAt(s.secret, step) }, mine);
  assert.ok(on.ok, JSON.stringify(on)); assert.equal(on.backupCodes.length, 10);
  assert.ok(!/totp_secret|twofa_backup/.test(JSON.stringify(on)), 'the secret is not sent back');
  const src = (await import('node:fs')).readFileSync(new URL('../worker.js', import.meta.url), 'utf8');
  const password = src.match(new RegExp("'" + user.email.replace(/\./g, '\\.') + "','([^']+)'"))[1];
  const signIn = async () => (await call('/api/auth/sign-in', { email: user.email, password }, '')).json();
  const first = await signIn();
  assert.equal(first.code, 'TWOFA_REQUIRED'); assert.ok(first.ticket);
  const used = await (await call('/api/auth/2fa', { ticket: first.ticket, backupCode: on.backupCodes[0] }, '')).json();
  assert.ok(used.ok); assert.equal(used.backupLeft, 9);
  const second = await signIn();
  assert.ok(!(await (await call('/api/auth/2fa', { ticket: second.ticket, backupCode: on.backupCodes[0] }, '')).json()).ok, 'a backup code works once');
  for (let i = 0; i < 4; i++) await call('/api/auth/2fa', { ticket: second.ticket, code: '000000' }, '');
  assert.equal((await call('/api/auth/2fa', { ticket: second.ticket, backupCode: on.backupCodes[1] }, '')).status, 429, 'five tries, then sign in again');
  assert.ok((await mutate('twofa.disable', { backupCode: on.backupCodes[2] }, mine)).ok);
  assert.ok((await signIn()).ok);
});
