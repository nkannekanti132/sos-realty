/* Backups of the database.
   - "Backup now" downloads every table as one JSON file.
   - Every morning (the 6 AM Pacific scheduled job) a full copy is saved to Cloudflare R2 when the BACKUPS
     bucket is connected, and copies older than 90 days are removed.
   - A copy is also saved right before risky changes (merging duplicates, restoring), labelled with the reason.
   - A table, or chosen records of a table, can be restored from any backup.
   Short-lived sign-in records and the Gmail connection tokens are not backed up (they are re-created by
   signing in or reconnecting Gmail). */

export const BACKUP_SKIP = new Set(['sessions', 'ended_sessions', 'login_codes', 'otp_sends', 'gmail_auth', 'twofa_tickets', 'twofa_trusted', 'push_keys', 'push_subs', 'push_sent']);
const KEEP_DAYS = 90;
const PAGE = 5000;

async function tableNames(env) {
  const rows = (await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE 'd1_%' ORDER BY name").all()).results;
  return rows.map(r => r.name).filter(n => !BACKUP_SKIP.has(n));
}
async function tableInfo(env, t) {
  const cols = (await env.DB.prepare(`PRAGMA table_info("${t}")`).all()).results;
  return { columns: cols.map(c => c.name), key: cols.filter(c => c.pk).sort((a, b) => a.pk - b.pk).map(c => c.name) };
}

export async function buildBackup(env, label = 'Backup now', by = '', only = null) {
  const out = { app: 'sos-realty', version: 1, label, createdBy: by, createdAt: new Date().toISOString(), tables: {} };
  for (const t of (await tableNames(env)).filter(n => !only || n === only)) {
    const info = await tableInfo(env, t), rows = [];
    for (let off = 0; ; off += PAGE) {
      const page = (await env.DB.prepare(`SELECT * FROM "${t}" ORDER BY rowid LIMIT ? OFFSET ?`).bind(PAGE, off).all()
        .catch(() => env.DB.prepare(`SELECT * FROM "${t}" LIMIT ? OFFSET ?`).bind(PAGE, off).all())).results;
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    out.tables[t] = { ...info, count: rows.length, rows };
  }
  return out;
}
export const backupSummary = b => Object.fromEntries(Object.entries(b.tables).map(([t, v]) => [t, v.count]));

const gzip = async text => new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
const stamp = iso => iso.replace(/[:.]/g, '-').replace(/-\d{3}Z$/, 'Z');
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

async function setLast(env, value) {
  await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('backup_last', ?, 'Backups', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(JSON.stringify(value), new Date().toISOString()).run().catch(() => {});
}

/* Save a full copy to R2. kind: 'daily' or 'snapshots'. Returns { ok, key } or { ok:false, error }. */
export async function saveBackup(env, { kind = 'snapshots', label = 'Snapshot', by = '' } = {}) {
  if (!env.BACKUPS) return { ok: false, configured: false, error: 'The backup storage (R2 bucket) is not connected yet.' };
  const b = await buildBackup(env, label, by);
  const key = kind === 'daily' ? `daily/${b.createdAt.slice(0, 10)}.json.gz` : `snapshots/${stamp(b.createdAt)}-${slug(label) || 'snapshot'}.json.gz`;
  const rows = Object.values(b.tables).reduce((n, t) => n + t.count, 0);
  await env.BACKUPS.put(key, await gzip(JSON.stringify(b)), {
    httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' },
    customMetadata: { label, by, createdAt: b.createdAt, tables: String(Object.keys(b.tables).length), rows: String(rows) }
  });
  await setLast(env, { ok: true, at: b.createdAt, key, label, rows });
  return { ok: true, key, rows, createdAt: b.createdAt };
}

/* Room photos (rooms.js) share this bucket. They are not backups: never listed here, so never cleared after 90 days. */
export async function listBackups(env) {
  if (!env.BACKUPS) return [];
  const items = [];
  let cursor;
  do {
    const page = await env.BACKUPS.list({ cursor, include: ['customMetadata'] });
    items.push(...page.objects.filter(o => !o.key.startsWith('room-photos/')).map(o => ({ key: o.key, size: o.size, uploaded: o.uploaded.toISOString(), label: (o.customMetadata || {}).label || '', by: (o.customMetadata || {}).by || '', rows: +((o.customMetadata || {}).rows || 0) })));
    cursor = page.truncated ? page.cursor : null;
  } while (cursor);
  return items.sort((a, b) => b.uploaded.localeCompare(a.uploaded));
}

/* The scheduled job: one copy a day, then remove copies older than 90 days. */
export async function runBackups(env, recordErrors) {
  if (!env.BACKUPS) return;
  try {
    await saveBackup(env, { kind: 'daily', label: 'Daily backup', by: 'Scheduled' });
    const cutoff = Date.now() - KEEP_DAYS * 86400000;
    const old = (await listBackups(env)).filter(x => Date.parse(x.uploaded) < cutoff).map(x => x.key);
    for (let i = 0; i < old.length; i += 500) await env.BACKUPS.delete(old.slice(i, i + 500));
  } catch (e) {
    await setLast(env, { ok: false, at: new Date().toISOString(), error: e.message || String(e) });
    if (recordErrors) await recordErrors(env, null, [{ automation: 'Daily backup', listing: null, message: e.message || String(e) }]).catch(() => {});
  }
}

/* Restore rows of one table from a backup.
   mode 'records': put back just these rows (a row that exists now is replaced, a deleted one is added back).
   mode 'table': make the whole table exactly as it was in the backup. A full copy is saved first when R2 is
   connected; the replaced records also go to the audit log. */
export async function restoreRows(env, { table, rows, mode, source }, by) {
  const names = await tableNames(env);
  if (!names.includes(table)) return { ok: false, error: `The table "${table}" can't be restored.` };
  if (!Array.isArray(rows) || (mode === 'records' && !rows.length)) return { ok: false, error: 'Nothing to restore.' };
  const { columns, key } = await tableInfo(env, table);
  if (!key.length) return { ok: false, error: `The table "${table}" has no key, so its records can't be matched.` };
  const now = new Date().toISOString();
  let snapshot = null;
  if (mode === 'table' && env.BACKUPS) snapshot = (await saveBackup(env, { label: `Before restoring ${table}`, by })).key;
  const keyOf = r => key.map(k => r[k]);
  const where = key.map(k => `"${k}" = ?`).join(' AND ');
  // What is there now for these records (kept in the audit log, so the restore can be undone).
  const before = [];
  if (mode === 'records') for (const r of rows) { const cur = await env.DB.prepare(`SELECT * FROM "${table}" WHERE ${where}`).bind(...keyOf(r)).first(); if (cur) before.push(cur); }
  const stmts = [];
  if (mode === 'table') stmts.push(env.DB.prepare(`DELETE FROM "${table}"`));
  for (const r of rows) {
    const cols = columns.filter(c => c in r);
    if (!key.every(k => k in r)) continue;
    stmts.push(env.DB.prepare(`INSERT OR REPLACE INTO "${table}" (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).bind(...cols.map(c => r[c] === undefined ? null : r[c])));
  }
  // A restored task is no longer in "Recently deleted".
  if (table === 'tasks' && mode === 'records') for (const r of rows) stmts.push(env.DB.prepare('DELETE FROM task_trash WHERE id = ?').bind(r.id));
  // One transaction when it fits; very large tables go in parts (the copy saved first covers that case).
  const PART = 900;
  for (let i = 0; i < stmts.length; i += PART) await env.DB.batch(stmts.slice(i, i + PART));
  await env.DB.prepare('INSERT INTO audit_log (actor, action, target, old_value, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(by, 'backup.restore', table, mode === 'records' ? JSON.stringify(before) : JSON.stringify({ snapshot }), JSON.stringify({ mode, source: source || '', rows: rows.length, keys: mode === 'records' ? rows.map(keyOf) : undefined }), now).run().catch(() => {});
  return { ok: true, table, mode, restored: rows.length, snapshot };
}
