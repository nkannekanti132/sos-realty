/* Calculator PDFs (Dec 30, 2026): every Mortgage Calculator page has a "Download PDF" button.
   The page sends only plain data (the calculator's title, its inputs and its results as text), never HTML.
   The Worker builds the page here from that data (everything escaped), with the brand from Admin → Branding,
   and Cloudflare Browser Run (the BROWSER binding) prints it to a real PDF. JavaScript is off and the page loads
   nothing from the network, so the PDF can only ever show the numbers that were sent. */
import { loadBrand } from './brand.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, n = 400) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const CLS = new Set(['good', 'bad', '']);

/* Clean what the page sent: limited sizes, text only. */
export function cleanDoc(body) {
  const b = body && typeof body === 'object' ? body : {};
  const doc = { title: str(b.title, 120) || 'Mortgage calculator', intro: str(b.intro, 600), inputs: [], blocks: [] };
  (Array.isArray(b.inputs) ? b.inputs : []).slice(0, 40).forEach(p => { if (Array.isArray(p) && str(p[0], 80)) doc.inputs.push([str(p[0], 80), str(p[1], 160)]); });
  let rows = 0;
  for (const x of (Array.isArray(b.blocks) ? b.blocks : []).slice(0, 30)) {
    if (!x || typeof x !== 'object') continue;
    if (x.type === 'big') doc.blocks.push({ type: 'big', small: str(x.small, 120), b: str(x.b, 60), em: str(x.em, 300) });
    else if (x.type === 'note') { const t = str(x.t, 1200); if (t) doc.blocks.push({ type: 'note', t, strong: !!x.strong }); }
    else if (x.type === 'stats' || x.type === 'parts') doc.blocks.push({ type: x.type, items: (Array.isArray(x.items) ? x.items : []).slice(0, 12).map(i => [str(i && i[0], 120), str(i && i[1], 120), str(i && i[2], 200)]) });
    else if (x.type === 'table') {
      const head = (Array.isArray(x.head) ? x.head : []).slice(0, 10).map(h => str(h, 60));
      const body = [];
      for (const r of (Array.isArray(x.rows) ? x.rows : [])) {
        if (rows >= 500) break;
        if (!Array.isArray(r)) continue;
        body.push(r.slice(0, 10).map(c => ({ t: str(c && c.t, 200), c: CLS.has(c && c.c) ? c.c : '' }))); rows++;
      }
      if (body.length) doc.blocks.push({ type: 'table', head, rows: body });
    }
  }
  return doc;
}

export function pdfHtml(doc, brand, when) {
  const B = brand || {}, main = /^#[0-9a-f]{3,8}$/i.test(B.mainColor || '') ? B.mainColor : '#0a1830', accent = /^#[0-9a-f]{3,8}$/i.test(B.accentColor || '') ? B.accentColor : '#c9a24e';
  const block = x => {
    if (x.type === 'big') return `<div class="big"><small>${esc(x.small)}</small><b>${esc(x.b)}</b>${x.em ? `<em>${esc(x.em)}</em>` : ''}</div>`;
    if (x.type === 'note') return `<p class="note${x.strong ? ' strong' : ''}">${esc(x.t)}</p>`;
    if (x.type === 'stats') return `<div class="stats">${x.items.map(i => `<div><small>${esc(i[0])}</small><b>${esc(i[1])}</b>${i[2] ? `<em>${esc(i[2])}</em>` : ''}</div>`).join('')}</div>`;
    if (x.type === 'parts') return `<table class="kv">${x.items.map(i => `<tr><td>${esc(i[0])}</td><td>${esc(i[1])}</td></tr>`).join('')}</table>`;
    if (x.type === 'table') return `<table class="${x.head.length ? 'grid' : 'kv'}">${x.head.length ? `<thead><tr>${x.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead>` : ''}<tbody>${x.rows.map(r => `<tr>${r.map(c => `<td class="${c.c}">${esc(c.t)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    return '';
  };
  const agent = [B.agentName, B.agentTitle, B.agentLicense ? 'Lic. ' + B.agentLicense : ''].filter(Boolean).join(' · ');
  const brokerage = [B.brokerageName, B.brokerageLicense ? 'Lic. ' + B.brokerageLicense : '', [B.brokerageStreet, B.brokerageCityLine].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(doc.title)}</title><style>
  @page{size:Letter;margin:0.55in 0.6in 0.7in}
  *{box-sizing:border-box}body{font:11px/1.45 Helvetica,Arial,sans-serif;color:#1d2a3a;margin:0}
  header{background:${main};color:#fff;padding:14px 18px;border-radius:6px;display:flex;justify-content:space-between;align-items:flex-end;gap:12px}
  header .co{font-size:15px;font-weight:700;letter-spacing:.2px}header .tag{color:${accent};font-size:9px;letter-spacing:1.5px;text-transform:uppercase;margin-top:2px}
  header .who{text-align:right;font-size:9.5px;line-height:1.5;opacity:.95}
  h1{font-size:20px;margin:18px 0 4px;color:${main}}.intro{color:#556;margin:0 0 12px}.kicker{color:${accent};font-size:9px;letter-spacing:1.6px;font-weight:700;margin-top:16px}
  h2{font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:${main};border-bottom:2px solid ${accent};padding-bottom:3px;margin:16px 0 8px}
  .inputs{display:grid;grid-template-columns:1fr 1fr;gap:4px 18px}.inputs div{display:flex;justify-content:space-between;border-bottom:1px dotted #ccd;padding:3px 0}.inputs span{color:#556}.inputs b{font-weight:600}
  .big{background:#f6f3ea;border-left:4px solid ${accent};padding:10px 14px;margin:0 0 10px}.big small{display:block;font-size:9px;letter-spacing:1.2px;text-transform:uppercase;color:#667}.big b{font-size:22px;color:${main}}.big em{display:block;font-style:normal;color:#445;margin-top:2px}
  table{width:100%;border-collapse:collapse;margin:6px 0 10px;page-break-inside:auto}tr{page-break-inside:avoid}
  .grid th{background:${main};color:#fff;font-size:9.5px;text-align:left;padding:5px 6px}.grid td{padding:4px 6px;border-bottom:1px solid #e3e1da}.grid tbody tr:nth-child(even) td{background:#faf9f5}
  .kv td{padding:4px 6px;border-bottom:1px solid #e3e1da}.kv td:last-child{text-align:right;font-weight:600}
  .good{color:#2f6b3f}.bad{color:#a3402c}
  .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:6px 0 10px}.stats div{border:1px solid #e3e1da;border-radius:5px;padding:7px 9px}.stats small{display:block;font-size:9px;color:#667;text-transform:uppercase;letter-spacing:.8px}.stats b{font-size:14px;color:${main}}.stats em{display:block;font-style:normal;font-size:9.5px;color:#556}
  .note{color:#445;font-size:10px;margin:6px 0}.note.strong{font-weight:700;color:${main};font-size:11px}
  footer{margin-top:18px;border-top:1px solid #ccd;padding-top:8px;font-size:9px;color:#667}
  </style></head><body>
  <header><div><div class="co">${esc(B.companyName || B.brokerageShort || '')}</div><div class="tag">${esc(B.brokerageShort || '')}</div></div>
  <div class="who">${esc(agent)}${B.agentPhone ? '<br>' + esc(B.agentPhone) : ''}${B.siteDomain ? '<br>' + esc(B.siteDomain) : ''}</div></header>
  <div class="kicker">MORTGAGE CALCULATOR</div><h1>${esc(doc.title)}</h1>${doc.intro ? `<p class="intro">${esc(doc.intro)}</p>` : ''}
  ${doc.inputs.length ? `<h2>Your numbers</h2><div class="inputs">${doc.inputs.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
  <h2>Results</h2>${doc.blocks.map(block).join('')}
  <footer>Prepared ${esc(when)} at ${esc(B.siteDomain || '')}. Estimates only, not a loan offer, rate quote or commitment to lend. Your actual rate, payment and costs depend on your credit, the loan program and the property.<br>${esc(brokerage)}</footer>
  </body></html>`;
}

/* A few PDFs per visitor per 10 minutes (per Worker instance), so the browser service is not run up. */
const hits = new Map();
function allowed(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 600000);
  if (list.length >= 15) return false;
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return true;
}

async function toBytes(out) {
  if (!out) return null;
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  if (ArrayBuffer.isView(out)) return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
  if (typeof out.arrayBuffer === 'function') { if (out.ok === false) throw new Error(`The PDF service answered ${out.status}.`); return new Uint8Array(await out.arrayBuffer()); }
  if (typeof out === 'object' && typeof out.result === 'string') { const bin = atob(out.result); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  return null;
}

export async function calcPdfRoute(env, request) {
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
  if (!env.BROWSER || typeof env.BROWSER.quickAction !== 'function') return json({ ok: false, error: 'PDFs are not set up on this site.' }, 501);
  const ip = request.headers.get('cf-connecting-ip') || 'x';
  if (!allowed(ip)) return json({ ok: false, error: 'Too many PDFs in a few minutes. Please wait a little and try again.' }, 429);
  const text = await request.text();
  if (text.length > 250000) return json({ ok: false, error: 'That is too much to put in one PDF.' }, 413);
  let body; try { body = JSON.parse(text); } catch { return json({ ok: false, error: 'Bad request.' }, 400); }
  const doc = cleanDoc(body), brand = await loadBrand(env).catch(() => ({}));
  const when = new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short' });
  const html = pdfHtml(doc, brand, when);
  try {
    const out = await env.BROWSER.quickAction('pdf', { html, setJavaScriptEnabled: false, rejectRequestPattern: ['.*'], pdfOptions: { format: 'letter', printBackground: true, margin: { top: '0.5in', bottom: '0.6in', left: '0.55in', right: '0.55in' } } });
    const bytes = await toBytes(out);
    if (!bytes || bytes.length < 100 || String.fromCharCode(...bytes.slice(0, 4)) !== '%PDF') throw new Error('The PDF service did not send a PDF.');
    return new Response(bytes, { headers: { 'content-type': 'application/pdf', 'cache-control': 'no-store', 'content-disposition': 'attachment; filename="calculator.pdf"' } });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err).slice(0, 200) }, 502);
  }
}
