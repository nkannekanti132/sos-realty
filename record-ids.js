/**
 * Readable record IDs: closed loans M-0001, M-0002, …; closed homes H-0001, H-0002, ….
 * A new record gets one more than the highest number in use.
 */

export const ID_KINDS = {
  closed_loans: { prefix: 'M', refs: [['closed_loan_payments', 'closed_loan_id']], greeting: 'Loan anniversary',
    once: 'once_closed_loan_ids_M_2026_12_12' },
  closed_homes: { prefix: 'H', refs: [['closed_home_payments', 'closed_home_id']], greeting: 'Home anniversary',
    once: 'once_closed_home_ids_H_2026_12_12' }
};

export async function nextRecordId(env, table) {
  const p = ID_KINDS[table].prefix;
  const r = await env.DB.prepare(`SELECT MAX(CAST(SUBSTR(id, 3) AS INTEGER)) AS n FROM ${table} WHERE id GLOB '${p}-[0-9]*' AND SUBSTR(id, 3) NOT GLOB '*[^0-9]*'`).first();
  return p + '-' + String((Number(r && r.n) || 0) + 1).padStart(4, '0');
}

const columns = async (env, t) => (await env.DB.prepare(`PRAGMA table_info(${t})`).all()).results.map(x => x.name);

/* One time (Dec 12, 2026, at the owner's request): give every existing record a readable ID in the order it
   was added, and move every link to it in the same transaction: payment records, and the greeting log (so an
   anniversary email that was already sent is not sent again). A marker in settings stops it running again. */
async function renumberOnce(env, table) {
  const k = ID_KINDS[table];
  const done = await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(k.once).first().catch(() => null);
  if (done) return;
  if (!(await columns(env, table)).length) return;
  const rows = (await env.DB.prepare(`SELECT id FROM ${table} ORDER BY created_at, rowid`).all()).results;
  const map = rows.map((r, i) => [r.id, k.prefix + '-' + String(i + 1).padStart(4, '0')]).filter(([a, b]) => a !== b);
  const stmts = [env.DB.prepare('CREATE TABLE IF NOT EXISTS record_id_map (old TEXT PRIMARY KEY, new TEXT NOT NULL)'), env.DB.prepare('DELETE FROM record_id_map')];
  for (const [a, b] of map) stmts.push(env.DB.prepare('INSERT INTO record_id_map (old, new) VALUES (?, ?)').bind(a, b));
  if (map.length) {
    for (const [t, c] of k.refs) {
      if ((await columns(env, t)).includes(c)) stmts.push(env.DB.prepare(`UPDATE ${t} SET ${c} = (SELECT new FROM record_id_map m WHERE m.old = ${t}.${c}) WHERE ${c} IN (SELECT old FROM record_id_map)`));
    }
    if ((await columns(env, 'greeting_log')).includes('ref_id')) {
      stmts.push(env.DB.prepare(`UPDATE greeting_log SET ref_id = (SELECT new FROM record_id_map m WHERE m.old = greeting_log.ref_id) WHERE kind = ? AND ref_id IN (SELECT old FROM record_id_map)`).bind(k.greeting));
    }
    // Two steps so a new ID never clashes with an old one that has not moved yet.
    stmts.push(env.DB.prepare(`UPDATE ${table} SET id = '~' || (SELECT new FROM record_id_map m WHERE m.old = ${table}.id) WHERE id IN (SELECT old FROM record_id_map)`));
    stmts.push(env.DB.prepare(`UPDATE ${table} SET id = SUBSTR(id, 2) WHERE id LIKE '~%'`));
  }
  stmts.push(env.DB.prepare('DROP TABLE record_id_map'));
  stmts.push(env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
    .bind(k.once, String(map.length), `One-time update: ${table} IDs renumbered ${k.prefix}-0001…`, new Date().toISOString()));
  await env.DB.batch(stmts);
}

export async function recordIdsMigrate(env) {
  await renumberOnce(env, 'closed_loans');
  await renumberOnce(env, 'closed_homes');
}
