/* Work Hours (Dec 29, 2026), Admin → Settings → Work Hours, admins only.
   - Development log: docs/work-log.json, built from the git history by tools/work-log.mjs (passive build time and
     estimated active time per day for Janardhan and Nikhil). Served admins-only by the Worker.
   - Corrections: an admin can replace any day's estimate with real minutes (table work_hours).
   - Site activity (live): per admin and day, sign-ins and admin actions (audit_log), with active minutes estimated from
     the actions' times (actions under 15 minutes apart are one sitting, each sitting counted from 5 minutes before). */

export const WORK_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS work_hours (day TEXT NOT NULL, person TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'active',
    minutes INTEGER, note TEXT, updated_by TEXT, updated_at TEXT, PRIMARY KEY (day, person, kind))`
];
let ready = false;
async function migrate(env) { if (ready) return; await env.DB.batch(WORK_SCHEMA.map(q => env.DB.prepare(q))); ready = true; }

const pacificDay = iso => new Date(new Date(iso).getTime() - 8 * 3600e3).toISOString().slice(0, 10);

async function siteActivity(env) {
  const out = {};
  const add = (d, who, k, v) => { const p = ((out[d] ||= {})[who] ||= { signIns: 0, actions: 0, activeMin: 0, times: [] }); if (k === 'time') p.times.push(v); else p[k] += v; };
  const since = new Date(Date.now() - 120 * 86400e3).toISOString();
  const [audit, sess] = await Promise.all([
    env.DB.prepare('SELECT actor, created_at FROM audit_log WHERE created_at >= ? ORDER BY created_at').bind(since).all().catch(() => ({ results: [] })),
    env.DB.prepare("SELECT u.name AS name, s.created_at AS created_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE u.role = 'admin' AND s.created_at >= ?").bind(since).all().catch(() => ({ results: [] }))
  ]);
  for (const r of audit.results || []) { const who = String(r.actor || 'System').slice(0, 60); const d = pacificDay(r.created_at); add(d, who, 'actions', 1); add(d, who, 'time', Date.parse(r.created_at)); }
  for (const r of sess.results || []) { const who = String(r.name || 'Admin').slice(0, 60); const d = pacificDay(r.created_at); add(d, who, 'signIns', 1); add(d, who, 'time', Date.parse(r.created_at)); }
  for (const d of Object.values(out)) for (const p of Object.values(d)) {
    const t = p.times.filter(Number.isFinite).sort((a, b) => a - b); let mins = 0, start = null, last = null;
    for (const x of t) { if (last != null && x - last <= 15 * 60e3) { last = x; continue; } if (start != null) mins += (last - start) / 60e3 + 5; start = last = x; }
    if (start != null) mins += (last - start) / 60e3 + 5;
    p.activeMin = Math.round(mins); delete p.times;
  }
  return out;
}

export async function workAction(env, { admin, user }, action, payload) {
  if (!/^work\./.test(action)) return null;
  const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
  await migrate(env);
  if (action === 'work.set') {
    const day = String(payload.day || ''), person = String(payload.person || ''), kind = payload.kind === 'passive' ? 'passive' : 'active';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^(janardhan|nikhil|claude)$/.test(person)) return json({ ok: false, error: 'Pick a day and a person.' }, 400);
    if (payload.minutes === '' || payload.minutes == null) await env.DB.prepare('DELETE FROM work_hours WHERE day = ? AND person = ? AND kind = ?').bind(day, person, kind).run();
    else {
      const m = Math.round(Number(payload.minutes));
      if (!Number.isFinite(m) || m < 0 || m > 24 * 60) return json({ ok: false, error: 'Enter minutes between 0 and 1440.' }, 400);
      await env.DB.prepare('INSERT INTO work_hours (day, person, kind, minutes, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day, person, kind) DO UPDATE SET minutes = excluded.minutes, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at')
        .bind(day, person, kind, m, String(payload.note || '').slice(0, 300), (user && user.name) || 'admin', new Date().toISOString()).run();
    }
  }
  if (action === 'work.get' || action === 'work.set') {
    const rows = (await env.DB.prepare('SELECT day, person, kind, minutes, note, updated_by, updated_at FROM work_hours').all()).results || [];
    return json({ ok: true, overrides: rows, site: await siteActivity(env) });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
