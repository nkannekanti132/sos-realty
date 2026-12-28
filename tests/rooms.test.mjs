import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker.js';
import { matchScore, wordingFlags, valleyZip, PHOTO_PREFIX } from '../rooms.js';
import { listBackups } from '../backups.js';

function createD1() {
  const db = new DatabaseSync(':memory:');
  const st = (sql, p = []) => ({ bind: (...a) => st(sql, a), async first() { return db.prepare(sql).get(...p) || null; }, async all() { return { results: db.prepare(sql).all(...p) }; },
    async run() { const i = db.prepare(sql).run(...p); return { meta: { changes: Number(i.changes) } }; } });
  return { db, prepare: s => st(s), async batch(l) { db.exec('BEGIN'); try { for (const s of l) await s.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return []; } };
}
function bucket() {
  const m = new Map();
  return { m, async put(k, v) { m.set(k, v); }, async get(k) { return m.has(k) ? { body: m.get(k) } : null; }, async delete(k) { [].concat(k).forEach(x => m.delete(x)); },
    async list() { return { objects: [...m.keys()].map(key => ({ key, size: 1, uploaded: new Date('2020-01-01') })), truncated: false }; } };
}
async function site() {
  const mail = [], env = { DB: createD1(), BACKUPS: bucket(), EMAIL: { async send(m) { mail.push(m); return {}; } }, OTP_FROM_EMAIL: 'noreply@site.test', ASSETS: { fetch: async () => new Response('ok') } };
  const call = async (who, path, action, payload) => {
    const r = await worker.fetch(new Request('https://site.test/api/rooms' + path, { method: action ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie: 'sos_session=s' + who }, body: action ? JSON.stringify({ action, payload }) : undefined }), env);
    return { status: r.status, ...(await r.json()) };
  };
  await call(0, '');
  // Seeded accounts: 1 is the admin, 2 and up are visitors.
  for (const id of [1, 2, 3, 4]) await env.DB.prepare('INSERT INTO sessions (id, user_id, created_at) VALUES (?, ?, ?)').bind('s' + id, id, 'x').run();
  return { env, mail, call };
}
const HOME = { poster: 'Owner', allowed: true, title: 'Two rooms in Henderson', address: '12 Private Way', city: 'Henderson', zip: '89052', lat: 36.01234, lng: -115.09876, minMonths: 3, rooms: [{ name: 'Front', rent: '$850' }, { name: 'Back', rent: 700, status: 'Rented' }] };

test('a post waits for review, never shows the address, and an edit is reviewed again', async () => {
  const { call, mail } = await site();
  assert.equal((await call(0, '', 'home.save', HOME)).status, 401);
  const { id, ok } = await call(2, '', 'home.save', HOME);
  assert.ok(ok); assert.equal((await call(0, '')).homes.length, 0);
  assert.equal((await call(2, '', 'admin.review', { id, op: 'approve' })).status, 403);
  assert.equal((await call(1, '', 'admin.review', { id, op: 'approve', seen: 'older' })).status, 409);
  assert.ok((await call(1, '', 'admin.review', { id, op: 'approve' })).ok);
  const pub = await call(0, '');
  assert.equal(pub.homes.length, 1); assert.equal(pub.homes[0].lat, 36.01); assert.equal(pub.homes[0].rooms[0].rent, 850);
  assert.ok(!/Private Way|@|user_id/.test(JSON.stringify(pub.homes)), 'no address, email or account id');
  assert.equal((await call(3, '', 'home.save', { ...HOME, id })).status, 404, 'only the poster can edit');
  await call(2, '', 'home.save', { ...HOME, id, title: 'Changed title' });
  assert.equal((await call(0, '')).homes.length, 0);
  assert.ok(mail.length >= 2);
});

test('checks: valley only, permission, real rent; reworded posts are flagged', async () => {
  const { call } = await site();
  for (const bad of [{ zip: '89501' }, { zip: '89061' }, { allowed: false }, { rooms: [] }, { rooms: [{ rent: 'x' }] }, { rooms: [{ rent: 800, available: '2027-02-31' }] }, { lat: 34, lng: -118 }]) assert.equal((await call(2, '', 'home.save', { ...HOME, ...bad })).ok, false, JSON.stringify(bad));
  assert.ok(valleyZip('89148') && !valleyZip('90210'));
  assert.equal(wordingFlags('Ladies only, no kids. Call 702-555-0100').length, 3);
  assert.deepEqual(wordingFlags('Quiet room with a private bath'), []);
});

test('messages stay between two people; an admin reads one only after a report; blocking works', async () => {
  const { call, mail } = await site();
  const { id } = await call(2, '', 'home.save', HOME); await call(1, '', 'admin.review', { id, op: 'approve' });
  mail.length = 0;
  const { thread } = await call(3, '', 'message.start', { kind: 'home', ref: id, body: 'Still open?' });
  assert.ok(thread); assert.equal(mail.length, 1); assert.ok(!mail[0].text.includes('Still open?'));
  await call(3, '', 'message.send', { id: thread, body: 'Hello?' }); assert.equal(mail.length, 1, 'one email until it is read');
  assert.equal((await call(4, '/thread?id=' + thread)).status, 404);
  assert.equal((await call(1, '/thread?id=' + thread)).status, 404);
  assert.equal((await call(4, '', 'message.send', { id: thread, body: 'x' })).status, 404);
  assert.equal((await call(2, '')).unread, 2);
  assert.equal((await call(2, '/thread?id=' + thread)).messages.length, 2); assert.equal((await call(2, '')).unread, 0);
  assert.ok((await call(2, '', 'report', { kind: 'thread', ref: thread, reason: 'Scam or fake' })).ok);
  assert.equal((await call(1, '/thread?id=' + thread)).readOnly, true);
  await call(2, '', 'message.block', { id: thread });
  assert.equal((await call(3, '', 'message.send', { id: thread, body: 'x' })).status, 403);
});

test('roommates: signed-in only, live only, sorted by fit', async () => {
  const { call } = await site(), base = { adult: true, budget: 900, areas: ['Summerlin'], moveIn: '2027-02-01', sleep: 'Early to bed', tidy: 'Very tidy' };
  assert.equal((await call(0, '/mates')).status, 401);
  assert.equal((await call(2, '', 'mate.save', { ...base, adult: false })).ok, false);
  for (const [u, p] of [[2, base], [3, base], [4, { ...base, budget: 2500, areas: ['Downtown'], sleep: 'Night owl' }]]) assert.ok((await call(u, '', 'mate.save', p)).ok);
  assert.equal((await call(2, '/mates')).mates.length, 0);
  for (const m of (await call(1, '/admin')).mates) await call(1, '', 'admin.review', { kind: 'mate', id: m.id, op: 'approve', seen: m.seen });
  const { mates } = await call(2, '/mates');
  assert.equal(mates.length, 2); assert.equal(mates[0].match.score, 100); assert.ok(mates[1].match.score < 50);
  await call(1, '', 'admin.ban', { userId: 3, on: true });
  assert.equal((await call(2, '/mates')).mates.length, 1); assert.equal((await call(3, '', 'mate.save', base)).status, 403);
});

test('photos: owner only, private until live, kept out of the backup clean-up, removed with the post', async () => {
  const { env, call } = await site(), { id } = await call(2, '', 'home.save', HOME);
  const up = (who, bytes) => worker.fetch(new Request('https://site.test/api/rooms/photo?home=' + id, { method: 'POST', headers: { 'content-type': 'image/jpeg', cookie: 'sos_session=s' + who }, body: new Uint8Array(bytes) }), env).then(r => r.json());
  assert.equal((await up(3, [255, 216, 255, 1])).ok, false); assert.equal((await up(2, [60, 104, 116])).ok, false);
  const ph = await up(2, [255, 216, 255, 1]); assert.ok(ph.ok);
  const see = who => worker.fetch(new Request('https://site.test/api/rooms/photo/' + ph.id, { headers: { cookie: 'sos_session=s' + who } }), env).then(r => r.status);
  assert.equal(await see(0), 404); assert.equal(await see(2), 200); assert.equal(await see(1), 200);
  await call(1, '', 'admin.review', { id, op: 'approve' }); assert.equal(await see(0), 200);
  assert.ok(env.BACKUPS.m.has(PHOTO_PREFIX + ph.id)); assert.equal((await listBackups(env)).length, 0);
  await call(2, '', 'home.delete', { id }); assert.equal(env.BACKUPS.m.size, 0);
});

test('old posts are hidden until confirmed; deleting an account removes its posts', async () => {
  const { env, call } = await site(), { id } = await call(2, '', 'home.save', HOME); await call(1, '', 'admin.review', { id, op: 'approve' });
  await env.DB.prepare("UPDATE room_homes SET confirmed_at = '2026-01-01'").run();
  assert.equal((await call(0, '')).homes.length, 0);
  await call(2, '', 'home.status', { id, op: 'confirm' }); assert.equal((await call(0, '')).homes.length, 1);
  await worker.fetch(new Request('https://site.test/api/mutate', { method: 'POST', headers: { cookie: 'sos_session=s1' }, body: JSON.stringify({ action: 'user.delete', payload: { id: 2 } }) }), env);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM room_units').first()).n, 0);
});

test('the page is served at /rooms and QA is not indexed', async () => {
  const { env } = await site(), get = h => worker.fetch(new Request(`https://${h}/rooms`), env);
  assert.match(await (await get('cherishhomesrealty.com')).text(), /index, follow/);
  assert.equal((await get('qa.cherishhomesrealty.com')).headers.get('X-Robots-Tag'), 'noindex, nofollow');
});

/* A visitor with no account: remembers the rooms_key cookie like a browser does. */
function visitor(env, mail, ip) {
  let jar = '';
  const call = async (path, action, payload) => {
    const r = await worker.fetch(new Request('https://site.test/api/rooms' + path, { method: action ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie: jar, 'cf-connecting-ip': ip || '1.1.1.1' }, body: action ? JSON.stringify({ action, payload }) : undefined }), env);
    const c = r.headers.get('set-cookie'); if (c) jar = c.split(';')[0];
    return { status: r.status, cookie: c || '', ...(await r.json()) };
  };
  const join = async (name, email) => { const { id } = await call('', 'guest.code', { name, email }); const code = mail.at(-1).subject.slice(0, 6); return call('', 'guest.confirm', { id, code }); };
  return { call, join, get jar() { return jar; } };
}

test('no account needed: a guest posts, another writes, and both keep it in their browser', async () => {
  const { env, mail, call } = await site(), a = visitor(env, mail), b = visitor(env, mail);
  assert.equal((await a.call('', 'home.save', HOME)).status, 401);
  const j = await a.join('Ana Lopez', 'Ana@Example.com'); assert.ok(j.ok); assert.match(j.cookie, /HttpOnly; SameSite=Lax/); assert.match(j.cookie, /Secure/);
  const { id } = await a.call('', 'home.save', { ...HOME, rooms: [{ name: 'Front', rent: 200, period: 'week', deposit: 0 }] }); assert.ok(id);
  const adm = (await call(1, '/admin')).homes[0]; assert.equal(adm.user.email, 'ana@example.com'); assert.equal(adm.rooms[0].period, 'week');
  await call(1, '', 'admin.review', { id, op: 'approve' });
  assert.equal((await call(0, '')).homes[0].posterName, 'Ana'); assert.ok(!/example\.com/.test(JSON.stringify((await call(0, '')).homes)));
  await b.join('Ben', 'ben@example.com');
  const { thread } = await b.call('', 'message.start', { kind: 'home', ref: id, body: 'Still open?' }); assert.ok(thread); assert.equal(mail.at(-1).to, 'ana@example.com');
  assert.ok((await a.call('', 'message.send', { id: thread, body: 'Yes' })).ok); assert.equal((await b.call('/thread?id=' + thread)).messages.length, 2);
  assert.equal((await b.call('', 'home.delete', { id })).status, 404);
  await call(1, '', 'admin.ban', { userId: adm.user.id, on: true }); assert.equal((await call(0, '')).homes.length, 0); assert.equal((await a.call('', 'home.save', HOME)).status, 403);
  await b.call('', 'guest.leave', {}); assert.equal((await b.call('/threads')).status, 401);
});

test('codes: limited guesses, used once, limited sends; a guest is never an admin', async () => {
  const { env, mail } = await site(), v = visitor(env, mail);
  const { id } = await v.call('', 'guest.code', { name: 'V', email: 'v@example.com' }), code = mail.at(-1).subject.slice(0, 6), wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.equal((await v.call('', 'guest.confirm', { id, code: wrong })).ok, false);
  assert.equal((await v.call('', 'guest.confirm', { id, code })).ok, false, 'locked after five wrong guesses');
  for (let i = 0; i < 3; i++) await v.call('', 'guest.code', { name: 'V', email: 'v@example.com' });
  assert.equal((await v.call('', 'guest.code', { name: 'V', email: 'v@example.com' })).status, 429);
  const w = visitor(env, mail, '2.2.2.2'), adminEmail = (await env.DB.prepare('SELECT email FROM users WHERE id = 1').first()).email;
  assert.ok((await w.join('Boss', adminEmail)).ok); assert.equal((await w.call('/admin')).status, 403); assert.equal((await w.call('')).user.admin, false);
  const st = await (await worker.fetch(new Request('https://site.test/api/state', { headers: { cookie: w.jar } }), env)).json(); assert.ok(!st.user && !(st.session && st.session.user), 'the key opens Rooms only');
});

test('a guest who later has a site account keeps their posts', async () => {
  const { env, mail, call } = await site(), g = visitor(env, mail), email = 'later@example.com';
  await g.join('Lee', email); const { id } = await g.call('', 'home.save', HOME);
  await env.DB.prepare('UPDATE users SET email = ?, email_verified = 1 WHERE id = 3').bind(email).run();
  assert.equal((await call(3, '/mine')).homes[0].id, id); assert.equal((await g.call('/mine')).homes.length, 1);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM room_guests').first()).n, 0);
});

test('Rooms is added to a saved top menu once, and an admin can remove it', async () => {
  const { validateMenu, withRooms, menuState } = await import('../site-menu.js');
  const m = (id, label) => ({ id, label, link: { type: 'page', page: 'search' }, items: [] }), old = { version: 4, menus: [m('a', 'Buy'), m('b', 'About')] };
  const got = withRooms(old); assert.deepEqual(got.menus.map(x => x.label), ['Buy', 'Rooms', 'About']);
  const saved = validateMenu(got).menu; assert.equal(saved.menus.length, 3); assert.equal(withRooms({ ...saved, menus: [m('a', 'Buy')] }).menus.length, 1);
  const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ value: JSON.stringify(old) }) }) }) } };
  assert.equal((await menuState(env, 'https://qa.cherishhomesrealty.com')).siteMenu.menus[1].items[0].link.url, 'https://qa.cherishhomesrealty.com/rooms#find');
});
