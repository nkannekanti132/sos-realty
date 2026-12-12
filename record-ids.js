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

/* Order used to number records. Closed loans: by funding date (closing date when there is no funding
   date; loans with neither go last), then the order they were added. Closed homes: the order they were added. */
const ORDER = {
  closed_loans: "ORDER BY COALESCE(NULLIF(funding_date, ''), NULLIF(closing_date, '')) IS NULL, COALESCE(NULLIF(funding_date, ''), NULLIF(closing_date, '')), created_at, rowid",
  closed_homes: 'ORDER BY created_at, rowid'
};

/* Give every record of a table the ID for its place in ORDER, and move every link to it in the same
   transaction: payment records, and the greeting log (so an anniversary email that was already sent is
   not sent again). Returns a Map of old ID -> new ID for the IDs that changed. */
export async function renumberRecords(env, table) {
  const k = ID_KINDS[table];
  if (!(await columns(env, table)).length) return new Map();
  const rows = (await env.DB.prepare(`SELECT id FROM ${table} ${ORDER[table]}`).all()).results;
  const map = rows.map((r, i) => [r.id, k.prefix + '-' + String(i + 1).padStart(4, '0')]).filter(([a, b]) => a !== b);
  if (!map.length) return new Map();
  const stmts = [env.DB.prepare('CREATE TABLE IF NOT EXISTS record_id_map (old TEXT PRIMARY KEY, new TEXT NOT NULL)'), env.DB.prepare('DELETE FROM record_id_map')];
  for (const [a, b] of map) stmts.push(env.DB.prepare('INSERT INTO record_id_map (old, new) VALUES (?, ?)').bind(a, b));
  for (const [t, c] of k.refs) {
    if ((await columns(env, t)).includes(c)) stmts.push(env.DB.prepare(`UPDATE ${t} SET ${c} = (SELECT new FROM record_id_map m WHERE m.old = ${t}.${c}) WHERE ${c} IN (SELECT old FROM record_id_map)`));
  }
  if ((await columns(env, 'greeting_log')).includes('ref_id')) {
    stmts.push(env.DB.prepare('UPDATE greeting_log SET ref_id = (SELECT new FROM record_id_map m WHERE m.old = greeting_log.ref_id) WHERE kind = ? AND ref_id IN (SELECT old FROM record_id_map)').bind(k.greeting));
  }
  // Two steps so a new ID never clashes with an old one that has not moved yet.
  stmts.push(env.DB.prepare(`UPDATE ${table} SET id = '~' || (SELECT new FROM record_id_map m WHERE m.old = ${table}.id) WHERE id IN (SELECT old FROM record_id_map)`));
  stmts.push(env.DB.prepare(`UPDATE ${table} SET id = SUBSTR(id, 2) WHERE id LIKE '~%'`));
  stmts.push(env.DB.prepare('DROP TABLE record_id_map'));
  await env.DB.batch(stmts);
  return new Map(map);
}

/* One time each (Dec 12, 2026, at the owner's request): readable IDs for existing records, closed loans in
   funding-date order. A marker in settings stops each from running again. */
async function renumberOnce(env, table, marker, note) {
  const done = await env.DB.prepare('SELECT key FROM settings WHERE key = ?').bind(marker).first().catch(() => null);
  if (done) return;
  const n = (await renumberRecords(env, table)).size;
  await env.DB.prepare('INSERT INTO settings (key, value, updated_by, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO NOTHING')
    .bind(marker, String(n), note, new Date().toISOString()).run();
}

export async function recordIdsMigrate(env) {
  await renumberOnce(env, 'closed_loans', 'once_closed_loan_ids_by_funding_2026_12_12', 'One-time update: closed loan IDs M-0001… by funding date');
  // Again after closed loans started re-sorting themselves (loans imported in between were numbered in file order).
  await renumberOnce(env, 'closed_loans', 'once_closed_loan_ids_by_funding_v2_2026_12_12', 'One-time update: closed loan IDs re-sorted by funding date');
  await renumberOnce(env, 'closed_homes', ID_KINDS.closed_homes.once, 'One-time update: closed home IDs H-0001…');
}
