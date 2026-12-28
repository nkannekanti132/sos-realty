/* ARM records (Dec 27, 2026): adjustable-rate loan terms from recorded documents, admins only (Admin → Data → ARM Records).
   In Nevada the promissory note is not recorded; the Deed of Trust is, with an Adjustable Rate Rider for an ARM that
   states the initial rate, index, margin, first change date and caps. The Clark County Recorder shows only an index
   summary online (no images), so the admin uploads a purchased copy (PDF or page photos). Workers AI turns it into text
   (env.AI.toMarkdown) and a text model reads the terms; the admin checks them and saves. A weekly bulk source (the
   Recorder's image/index subscription or a data vendor) can later add rows to the same table with source='bulk'.
   Files are kept in R2 (BACKUPS bucket, arm-records/...). Nothing here is shown to visitors or buyers. */
import { DEFAULT_AI_MODELS, aiText } from './rentals.js';

export const ARM_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS arm_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT, address TEXT, city TEXT, parcel TEXT, instrument TEXT, recorded_date TEXT,
    borrower TEXT, lender TEXT, loan_amount REAL, loan_type TEXT, initial_rate REAL, index_name TEXT, margin REAL,
    first_change_date TEXT, adjust_months INTEGER, first_cap REAL, periodic_cap REAL, lifetime_cap REAL, max_rate REAL, min_rate REAL,
    term_months INTEGER, notes TEXT, source TEXT, file_key TEXT, file_name TEXT, ai_text TEXT,
    created_at TEXT, updated_at TEXT, created_by TEXT)`,
  'CREATE INDEX IF NOT EXISTS arm_records_change ON arm_records(first_change_date)'
];
export const ARM_RESET_TABLES = ['arm_records'];
const COLS = ['address', 'city', 'parcel', 'instrument', 'recorded_date', 'borrower', 'lender', 'loan_amount', 'loan_type', 'initial_rate', 'index_name', 'margin',
  'first_change_date', 'adjust_months', 'first_cap', 'periodic_cap', 'lifetime_cap', 'max_rate', 'min_rate', 'term_months', 'notes'];
const NUM = new Set(['loan_amount', 'initial_rate', 'margin', 'adjust_months', 'first_cap', 'periodic_cap', 'lifetime_cap', 'max_rate', 'min_rate', 'term_months']);

let migrated = false;
export async function armMigrate(env) {
  if (migrated) return; migrated = true;
  await env.DB.batch(ARM_SCHEMA.map(q => env.DB.prepare(q))).catch(e => { migrated = false; console.log('armMigrate', e && e.message); });
}

const clean = (k, v) => {
  if (v == null || v === '') return null;
  if (NUM.has(k)) { const n = Number(String(v).replace(/[$,%\s]/g, '')); return isFinite(n) ? n : null; }
  if (/date$/.test(k)) { const s = String(v).trim(); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/) || null; if (m) return m[0];
    const u = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return u ? `${u[3]}-${u[1].padStart(2, '0')}-${u[2].padStart(2, '0')}` : s.slice(0, 40); }
  return String(v).trim().slice(0, 500);
};

const AI_SYSTEM = `You read recorded US mortgage documents (Deed of Trust, Adjustable Rate Rider, Fixed/Adjustable Rate Rider, Note allonge).
Return ONLY a JSON object with these keys (null when the document doesn't say): address, city, parcel (APN), instrument (recording/instrument number),
recorded_date (YYYY-MM-DD), borrower, lender, loan_amount (number), loan_type (e.g. Conventional, FHA, VA, if stated), initial_rate (percent number, e.g. 6.125),
index_name (e.g. 30-day Average SOFR, 1-Year CMT), margin (percent number), first_change_date (YYYY-MM-DD; use the 1st of the month if only month/year),
adjust_months (months between later changes, e.g. 6 or 12), first_cap, periodic_cap, lifetime_cap (percent numbers),
max_rate, min_rate (percent numbers), term_months (number), is_arm (true/false), notes (one short sentence on anything unusual).
Never guess numbers that are not written in the document.`;

async function readTerms(env, text) {
  const models = [...DEFAULT_AI_MODELS];
  let last;
  for (const m of models) {
    try {
      const res = await env.AI.run(m, { messages: [{ role: 'system', content: AI_SYSTEM }, { role: 'user', content: 'DOCUMENT TEXT:\n' + text.slice(0, 60000) }], max_tokens: 900, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
      const raw = aiText(res), j = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
      return JSON.parse(j);
    } catch (err) { last = err; }
  }
  throw new Error('AI could not read the document: ' + (last && last.message ? last.message : String(last)));
}

const b64 = s => Uint8Array.from(atob(String(s).replace(/^data:[^,]*,/, '')), c => c.charCodeAt(0));

/* Upload: files = [{name, type, data(base64)}] (one document, possibly several page images). Returns the found terms for review. */
async function extract(env, files, user) {
  if (!(env.AI && env.AI.toMarkdown && env.AI.run)) return { ok: false, error: 'Workers AI is not available on this site.' };
  const list = (files || []).slice(0, 12);
  if (!list.length) return { ok: false, error: 'Choose a PDF or page photos of the Deed of Trust and its Adjustable Rate Rider.' };
  const docs = [], keys = [];
  let total = 0;
  for (const f of list) {
    const bytes = b64(f.data); total += bytes.length;
    if (total > 15 * 1024 * 1024) return { ok: false, error: 'The files are larger than 15 MB in all. Upload fewer pages.' };
    const type = /pdf/i.test(f.type || f.name) ? 'application/pdf' : /png/i.test(f.type || f.name) ? 'image/png' : /webp/i.test(f.type || f.name) ? 'image/webp' : 'image/jpeg';
    const name = String(f.name || 'page').replace(/[^\w.-]+/g, '_').slice(0, 80);
    docs.push({ name, blob: new Blob([bytes], { type }) });
    if (env.BACKUPS) { const key = `arm-records/${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${name}`; await env.BACKUPS.put(key, bytes, { httpMetadata: { contentType: type } }).catch(() => {}); keys.push(key); }
  }
  const md = await env.AI.toMarkdown(docs);
  const text = (Array.isArray(md) ? md : [md]).map(r => (r && (r.data || r.markdown)) || '').join('\n\n').trim();
  if (text.replace(/\s+/g, '').length < 200) return { ok: false, error: 'Could not read text from these files. If the PDF is a scan, upload photos or screenshots of the rider pages instead (JPG or PNG).', fileKeys: keys };
  const terms = await readTerms(env, text);
  const row = {}; for (const k of COLS) row[k] = clean(k, terms[k]);
  return { ok: true, terms: row, isArm: terms.is_arm !== false, fileKey: keys.join(','), fileName: list.map(f => f.name).join(', '), textChars: text.length, aiText: text.slice(0, 20000) };
}

export async function armList(env) {
  const r = await env.DB.prepare('SELECT * FROM arm_records ORDER BY COALESCE(first_change_date, \'9999\') ASC, id DESC LIMIT 2000').all().catch(() => ({ results: [] }));
  return (r.results || []).map(({ ai_text, ...x }) => x);
}

export async function armAction(env, { user, admin }, action, payload) {
  if (!/^arm\./.test(action)) return null;
  const json = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  if (!admin) return json({ ok: false, error: 'Admins only.' }, 403);
  await armMigrate(env);
  const now = new Date().toISOString();
  if (action === 'arm.list') return json({ ok: true, rows: await armList(env) });
  if (action === 'arm.extract') { try { return json(await extract(env, payload.files, user)); } catch (e) { return json({ ok: false, error: e.message || String(e) }); } }
  if (action === 'arm.save') {
    const p = payload || {}, vals = COLS.map(k => clean(k, p[k]));
    if (!vals[0] && !vals[3]) return json({ ok: false, error: 'Enter the address or the instrument number.' });
    if (p.id) {
      await env.DB.prepare(`UPDATE arm_records SET ${COLS.map(c => c + '=?').join(',')}, updated_at=? WHERE id=?`).bind(...vals, now, Number(p.id)).run();
    } else {
      await env.DB.prepare(`INSERT INTO arm_records (${COLS.join(',')}, source, file_key, file_name, ai_text, created_at, updated_at, created_by) VALUES (${COLS.map(() => '?').join(',')},?,?,?,?,?,?,?)`)
        .bind(...vals, p.source === 'bulk' ? 'bulk' : p.fileKey ? 'upload' : 'manual', clean('notes', p.fileKey), clean('notes', p.fileName), p.aiText ? String(p.aiText).slice(0, 20000) : null, now, now, user && user.email ? 'admin' : null).run();
    }
    return json({ ok: true, rows: await armList(env) });
  }
  if (action === 'arm.delete') {
    const row = await env.DB.prepare('SELECT file_key FROM arm_records WHERE id=?').bind(Number(payload.id)).first();
    await env.DB.prepare('DELETE FROM arm_records WHERE id=?').bind(Number(payload.id)).run();
    if (row && row.file_key && env.BACKUPS) for (const k of String(row.file_key).split(',')) if (k.startsWith('arm-records/')) await env.BACKUPS.delete(k).catch(() => {});
    return json({ ok: true, rows: await armList(env) });
  }
  if (action === 'arm.file') {
    const row = await env.DB.prepare('SELECT file_key FROM arm_records WHERE id=?').bind(Number(payload.id)).first();
    const key = row && String(row.file_key || '').split(',')[Number(payload.n) || 0];
    if (!key || !env.BACKUPS) return json({ ok: false, error: 'No file saved for this record.' });
    const obj = await env.BACKUPS.get(key);
    if (!obj) return json({ ok: false, error: 'The file is no longer stored.' });
    const buf = new Uint8Array(await obj.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return json({ ok: true, name: key.split('-').slice(2).join('-'), type: (obj.httpMetadata && obj.httpMetadata.contentType) || 'application/octet-stream', data: btoa(s) });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
