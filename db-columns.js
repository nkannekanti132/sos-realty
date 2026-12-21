/* Add a column to an existing table, safely. The first requests after a deploy arrive together and can all see the
   column missing; the first one adds it and the rest get "duplicate column name", which means it is already there.
   Any other database error is still thrown. */
export async function addColumn(env, sql) {
  try { await env.DB.prepare(sql).run(); }
  catch (e) { if (!/duplicate column name/i.test(String(e && e.message))) throw e; }
}
