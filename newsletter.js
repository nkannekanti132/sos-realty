/**
 * Newsletter (Dec 24, 2026): daily and weekly emails with new assumable-loan homes and turnkey rentals.
 *
 *  - Visitors sign up on the site (footer, Assumable and Turnkey rentals pages, or a box when they create an account)
 *    and pick Daily or Weekly. A visitor who is not signed in gets a confirmation email first (double opt-in);
 *    a signed-in user's email is already verified, so they are subscribed straight away.
 *  - Daily: 7 AM Las Vegas time, the deals posted since the last daily edition (no email when nothing is new).
 *    Weekly: Monday 7 AM, the week's new deals plus the best current ones.
 *  - Investor access: a subscriber who has signed the current Investor Access Agreement gets full details (address,
 *    MLS #, photo, link). Everyone else gets the same anonymous teasers as the website and a button to sign.
 *  - Every email has an unsubscribe link (a page with one button) and List-Unsubscribe / one-click headers.
 *  - Sent through Resend (env.RESEND_API_KEY, a Cloudflare secret): Cloudflare Email Service is for transactional
 *    mail only. Confirmation emails may use Cloudflare Email Service when Resend is not set up.
 *  - Send to subscribers = No (the default) is test mode: editions go only to the test addresses, both versions.
 */
import { labelMessage } from './email-label.js';
import { readFlags, audit, catalogIndex, DEFAULT_AGREEMENT } from './assumable-automation.js';
import { newsletterDeals, agreementVersion } from './investor.js';
import { sendCloudflareOtpEmail } from './auth.js';

export const NEWSLETTER_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS nl_subscribers (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT, frequency TEXT NOT NULL DEFAULT 'weekly', status TEXT NOT NULL DEFAULT 'Pending',
    token TEXT NOT NULL UNIQUE, confirm_token TEXT, confirm_sent_at TEXT, source TEXT, user_id INTEGER,
    consent_text TEXT, consent_ip TEXT, consent_at TEXT, confirmed_at TEXT, unsubscribed_at TEXT, unsub_how TEXT,
    last_sent_at TEXT, sends INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS nl_issues (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, edition_date TEXT NOT NULL, subject TEXT, since TEXT, assumable_new INTEGER, rentals_new INTEGER,
    recipients INTEGER, sent INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, error TEXT, test INTEGER NOT NULL DEFAULT 0,
    created_by TEXT, created_at TEXT NOT NULL, finished_at TEXT, UNIQUE (kind, edition_date, test))`,
  `CREATE TABLE IF NOT EXISTS nl_sends (
    issue_id TEXT NOT NULL, subscriber_id TEXT NOT NULL, version TEXT, status TEXT NOT NULL, error TEXT, message_id TEXT, sent_at TEXT NOT NULL,
    PRIMARY KEY (issue_id, subscriber_id))`
];
export const NEWSLETTER_RESET_TABLES = ['nl_subscribers', 'nl_issues', 'nl_sends'];

export const CONSENT_TEXT = 'I want to receive the SOS Realty newsletter of assumable-loan homes and turnkey rentals by email. I can unsubscribe at any time.';
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/i;
const FOR_SALE = /^(Active|Coming Soon|Active Under Contract)$/i;
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = (v, n = 200) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const usd = n => n == null || !Number.isFinite(Number(n)) ? '' : '$' + Math.round(Number(n)).toLocaleString('en-US');
const pct = (n, d = 2) => n == null || !Number.isFinite(Number(n)) ? '' : d === 3 ? (+Number(n).toFixed(3)) + '%' : (Math.round(Number(n) * 10 ** d) / 10 ** d) + '%';   // rates: up to 3 decimals, no trailing zeros
const token = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');
const freqName = f => f === 'daily' ? 'Daily' : 'Weekly';

/* Las Vegas local date, time and weekday. */
export function lvNow(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour}:${p.minute}`, weekday: p.weekday };
}
const longDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

export function siteUrl(env, flags, origin) {
  return String(flags.nl_site_url || env.SITE_URL || origin || 'https://cherishhomesrealty.com').replace(/\/+$/, '');
}
export const resendReady = env => !!env.RESEND_API_KEY;

/* ---------- Sending ---------- */
async function resend(env, path, body) {
  body = Array.isArray(body) ? body.map(m => labelMessage(env, m)) : labelMessage(env, body);
  const res = await fetch('https://api.resend.com' + path, { method: 'POST', headers: { authorization: 'Bearer ' + env.RESEND_API_KEY, 'content-type': 'application/json' }, body: env.__brandJson ? env.__brandJson(JSON.stringify(body)) : JSON.stringify(body) });
  const text = await res.text();
  let j = null; try { j = JSON.parse(text); } catch { /* not JSON */ }
  if (!res.ok) throw new Error('Resend answered ' + res.status + ': ' + t((j && (j.message || j.error)) || text, 300));
  return j;
}
const fromLine = flags => `${String(flags.nl_from_name || 'SOS Realty').replace(/[<>"]/g, '')} <${flags.nl_from_email}>`;
const replyTo = flags => String(flags.nl_reply_to || '').split(/[\s,;]+/).filter(x => EMAIL_RE.test(x));

/* A newsletter email to one person. Headers give one-click unsubscribe (Gmail and Yahoo require it). */
function message(flags, base, sub, subject, html, text) {
  const u = `${base}/nl/u?t=${sub.token}`;
  const m = { from: fromLine(flags), to: [sub.email], subject, html, text,
    headers: { 'List-Unsubscribe': `<${u}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
  const r = replyTo(flags); if (r.length) m.reply_to = r;
  return m;
}
/* Transactional (confirm your subscription): Resend when set up, else Cloudflare Email Service. */
async function sendTransactional(env, flags, { to, subject, html, text }) {
  if (resendReady(env) && flags.nl_from_email) {
    const m = { from: fromLine(flags), to: [to], subject, html, text };
    const r = replyTo(flags); if (r.length) m.reply_to = r;
    return resend(env, '/emails', m);
  }
  return sendCloudflareOtpEmail(env, flags, { to, subject, text, html });
}

/* ---------- Content ---------- */
/* The deals for one edition: new ones since `since`, and (weekly) the best current ones. Only homes still for sale. */
export async function editionContent(env, kind, since) {
  const [deals, idx] = await Promise.all([newsletterDeals(env), catalogIndex(env)]);
  const live = d => { if (!idx) return true; const c = idx.get(d.key); return !!(c && FOR_SALE.test(c.status)); };
  const add = d => { const c = idx && idx.get(d.key); return { ...d, photo: c ? c.photo : '', office: c ? c.office : '', mlsId: (c && c.mls) || d.full.mls || '',
    full: { ...d.full, beds: d.full.beds ?? (c && c.beds), baths: d.full.baths ?? (c && c.baths), sqft: d.full.sqft ?? (c && c.sqft), price: d.full.price ?? (c && c.price) } }; };
  const isNew = d => !!d.postedAt && d.postedAt > since;
  const A = deals.assumable.filter(live).map(add), R = deals.rentals.filter(live).map(add);
  const newA = A.filter(isNew).sort((a, b) => (a.full.rate ?? 99) - (b.full.rate ?? 99));
  const newR = R.filter(isNew).sort((a, b) => (b.full.grossYield ?? -1) - (a.full.grossYield ?? -1));
  let bestA = [], bestR = [];
  if (kind === 'weekly') {
    bestA = A.filter(d => !isNew(d) && d.full.rate != null).sort((a, b) => a.full.rate - b.full.rate).slice(0, 5);
    bestR = R.filter(d => !isNew(d) && d.full.grossYield != null).sort((a, b) => b.full.grossYield - a.full.grossYield).slice(0, 5);
  }
  return { newA: newA.slice(0, 25), newR: newR.slice(0, 25), bestA, bestR, totalA: A.length, totalR: R.length, moreA: Math.max(0, newA.length - 25), moreR: Math.max(0, newR.length - 25) };
}

const BTN = 'display:inline-block;background:#1f2a44;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:8px;font-size:14px';
const CARD = 'border:1px solid #e8dfcc;border-radius:10px;background:#ffffff';
function aCard(d, full, base) {
  const f = full ? d.full : d.teaser;
  const where = full ? [f.address, f.city].filter(Boolean).join(', ') : `${f.city || 'Las Vegas Valley'}${f.zip ? ' ' + f.zip : ''} · Deal ${f.deal}`;
  const link = full && d.mlsId ? `${base}/#studio/property-detail/${encodeURIComponent(d.mlsId)}` : `${base}/#studio/assumable-loans`;
  const facts = [f.rate != null ? `<b style="font-size:20px;color:#1f2a44">${pct(f.rate, 3)}</b> ${esc(f.program || '')} rate` : '', f.balance != null ? `${usd(f.balance)} balance` : '',
    f.payment ? `${usd(f.payment)}/mo principal &amp; interest` : '', f.downPayment != null ? `${usd(f.downPayment)} down${f.downEstimated ? ' (est.)' : ''}` : '',
    f.months ? `${Math.round(f.months / 12)} yrs left` : '', f.nonVaBuyers && f.nonVaBuyers !== 'Not known' ? `Non-VA buyers: ${esc(f.nonVaBuyers)}` : ''].filter(Boolean);
  return `<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${CARD}"><tr>
    ${full && d.photo ? `<td width="150" valign="top" style="padding:0"><a href="${esc(link)}"><img src="${esc(d.photo)}" width="150" alt="" style="display:block;width:150px;height:112px;object-fit:cover;border-radius:10px 0 0 10px"></a></td>` : ''}
    <td valign="top" style="padding:12px 14px;font:14px/1.45 Arial,Helvetica,sans-serif;color:#33302a">
      <div style="font-size:17px;font-weight:700;color:#1f2a44">${f.price != null ? usd(f.price) : ''}${f.verified ? ' <span style="font-size:11px;background:#eef6ee;color:#2f5b33;padding:2px 6px;border-radius:4px;font-weight:600">Loan verified</span>' : ''}</div>
      <div><a href="${esc(link)}" style="color:#1f2a44;font-weight:600">${esc(where)}</a></div>
      <div style="margin-top:4px">${facts.join(' &nbsp;·&nbsp; ')}</div>
      ${full && d.office ? `<div style="margin-top:4px;font-size:11px;color:#8b857a">Listed by ${esc(d.office)}${d.mlsId ? ' · MLS #' + esc(d.mlsId) : ''}</div>` : ''}
    </td></tr></table></td></tr>`;
}
function rCard(d, full, base) {
  const f = full ? d.full : d.teaser;
  const where = full ? [f.address, f.city].filter(Boolean).join(', ') : `${f.city || 'Las Vegas Valley'}${f.zip ? ' ' + f.zip : ''} · Deal ${f.deal}`;
  const link = full && d.mlsId ? `${base}/#studio/property-detail/${encodeURIComponent(d.mlsId)}` : `${base}/#studio/rentals`;
  const size = [f.beds != null ? f.beds + ' bd' : '', f.baths != null ? f.baths + ' ba' : '', f.sqft ? Math.round(f.sqft).toLocaleString('en-US') + ' sq ft' : ''].filter(Boolean).join(' · ');
  const facts = [f.rent ? `<b style="font-size:20px;color:#1f2a44">${usd(f.rent)}</b>/mo rent` : '', f.grossYield != null ? `${pct(f.grossYield, 1)} gross yield` : '', f.netYield != null ? `${pct(f.netYield, 1)} net` : '',
    f.leaseEnds ? `lease to ${esc(f.leaseEnds)}` : '', f.tenantPays ? `tenant pays ${esc(f.tenantPays)}` : ''].filter(Boolean);
  return `<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${CARD}"><tr>
    ${full && d.photo ? `<td width="150" valign="top" style="padding:0"><a href="${esc(link)}"><img src="${esc(d.photo)}" width="150" alt="" style="display:block;width:150px;height:112px;object-fit:cover;border-radius:10px 0 0 10px"></a></td>` : ''}
    <td valign="top" style="padding:12px 14px;font:14px/1.45 Arial,Helvetica,sans-serif;color:#33302a">
      <div style="font-size:17px;font-weight:700;color:#1f2a44">${full && f.price != null ? usd(f.price) : ''}</div>
      <div><a href="${esc(link)}" style="color:#1f2a44;font-weight:600">${esc(where)}</a>${size ? ` <span style="color:#8b857a">· ${esc(size)}</span>` : ''}</div>
      <div style="margin-top:4px">${facts.join(' &nbsp;·&nbsp; ')}</div>
      ${full && d.office ? `<div style="margin-top:4px;font-size:11px;color:#8b857a">Listed by ${esc(d.office)}${d.mlsId ? ' · MLS #' + esc(d.mlsId) : ''}</div>` : ''}
    </td></tr></table></td></tr>`;
}
const head = (title, note) => `<tr><td style="padding:18px 0 10px;font:700 18px Georgia,'Times New Roman',serif;color:#1f2a44">${esc(title)}${note ? `<div style="font:13px Arial,Helvetica,sans-serif;color:#8b857a;margin-top:2px">${note}</div>` : ''}</td></tr>`;

/* One email (HTML and plain text) for one subscriber. full = signed the Investor Access Agreement. */
export function renderEdition({ flags, base, kind, day, content: c, sub, full, test }) {
  const any = c.newA.length + c.newR.length + c.bestA.length + c.bestR.length;
  const title = kind === 'daily' ? 'New assumable homes and turnkey rentals' : 'This week in assumable homes and turnkey rentals';
  const counts = [c.newA.length ? `${c.newA.length + c.moreA} new assumable` : '', c.newR.length ? `${c.newR.length + c.moreR} new rental${c.newR.length + c.moreR === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
  const subject = (test ? `[TEST · ${full ? 'signer' : 'teaser'} version] ` : '') + (kind === 'daily' ? `${counts || 'No new deals'} · ${longDay(day)}` : `Weekly: ${counts || 'the best current deals'} · week of ${longDay(day)}`);
  const u = `${base}/nl/u?t=${sub.token}`, manage = `${base}/nl/m?t=${sub.token}`, sign = `${base}/#studio/assumable-loans`;
  const hello = sub.name ? `Hi ${esc(String(sub.name).split(' ')[0])},` : 'Hello,';
  const intro = esc(flags.nl_intro || '').replace(/\n/g, '<br>');
  const rows = [];
  if (c.newA.length) { rows.push(head(kind === 'daily' ? 'New assumable-loan homes' : 'New this week: assumable-loan homes', 'Take over the seller’s low-rate loan. Figures are estimates; confirm before you offer.')); c.newA.forEach(d => rows.push(aCard(d, full, base))); if (c.moreA) rows.push(`<tr><td style="padding:0 0 12px;font:13px Arial,sans-serif"><a href="${base}/#studio/assumable-loans" style="color:#1f2a44">See ${c.moreA} more on the website</a></td></tr>`); }
  if (c.newR.length) { rows.push(head(kind === 'daily' ? 'New turnkey rentals' : 'New this week: turnkey rentals', 'Homes for sale with a tenant and lease in place.')); c.newR.forEach(d => rows.push(rCard(d, full, base))); if (c.moreR) rows.push(`<tr><td style="padding:0 0 12px;font:13px Arial,sans-serif"><a href="${base}/#studio/rentals" style="color:#1f2a44">See ${c.moreR} more on the website</a></td></tr>`); }
  if (c.bestA.length) { rows.push(head('Lowest assumable rates now')); c.bestA.forEach(d => rows.push(aCard(d, full, base))); }
  if (c.bestR.length) { rows.push(head('Highest-yield turnkey rentals now')); c.bestR.forEach(d => rows.push(rCard(d, full, base))); }
  if (!any) rows.push(`<tr><td style="padding:16px 0;font:14px Arial,sans-serif;color:#5b564c">No new deals this time. ${c.totalA + c.totalR} are on the website now.</td></tr>`);
  const unlock = full ? '' : `<tr><td style="padding:14px 16px;background:#fbf3df;border-radius:10px;font:14px/1.5 Arial,Helvetica,sans-serif;color:#5b4a1f">
      <b>Want the addresses, photos and full details?</b> Sign in and sign the free Investor Access Agreement on the website. Your next newsletters will then include them.<div style="margin-top:10px"><a href="${sign}" style="${BTN}">Unlock full details</a></div></td></tr>`;
  const addr = esc(flags.nl_address || '').replace(/\n/g, '<br>');
  const footer = esc(flags.nl_footer || '').replace(/\n/g, '<br>');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4efe4"><div style="display:none;max-height:0;overflow:hidden">${esc(counts ? counts + ' in the Las Vegas Valley.' : 'The best current assumable homes and turnkey rentals.')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe4"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%">
<tr><td style="background:#1f2a44;border-radius:12px 12px 0 0;padding:18px 22px;font:700 20px Georgia,'Times New Roman',serif;color:#ffffff">SOS Realty <span style="color:#e8c77a">·</span> ${esc(title)}<div style="font:13px Arial,Helvetica,sans-serif;color:#cfd4e2;margin-top:4px">${esc(freqName(kind))} newsletter · ${esc(longDay(day))}</div></td></tr>
<tr><td style="background:#fffdf8;border-radius:0 0 12px 12px;padding:18px 22px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="font:14px/1.5 Arial,Helvetica,sans-serif;color:#33302a">${hello}${intro ? '<br>' + intro : ''}</td></tr>
${rows.join('\n')}
${unlock}
<tr><td style="padding:18px 0 0;font:14px/1.5 Arial,Helvetica,sans-serif;color:#33302a">Questions about a home, or want to see one? Just reply to this email.<div style="margin-top:12px"><a href="${base}/#studio/assumable-loans" style="${BTN}">See all assumable homes</a> &nbsp; <a href="${base}/#studio/rentals" style="${BTN};background:#8a6d2b">See all turnkey rentals</a></div></td></tr>
</table></td></tr>
<tr><td style="padding:16px 22px;font:11px/1.5 Arial,Helvetica,sans-serif;color:#8b857a">
${footer ? footer + '<br>' : ''}${addr ? addr + '<br>' : ''}
Listing information is from the MLS and other sources, is deemed reliable but not guaranteed, and may change. Loan figures, rents and yields are estimates. Homes may have sold. Not a loan offer or commitment.<br><br>
You get this ${esc(kind)} email because you signed up at ${esc(base.replace(/^https?:\/\//, ''))} as ${esc(sub.email)}.
<a href="${esc(manage)}" style="color:#8b857a">Change to ${kind === 'daily' ? 'weekly' : 'daily'}</a> · <a href="${esc(u)}" style="color:#8b857a">Unsubscribe</a>
</td></tr></table></td></tr></table></body></html>`;
  const tl = [];
  const aLine = (d, full) => { const f = full ? d.full : d.teaser; return `- ${f.price != null ? usd(f.price) + ' ' : ''}${full ? [f.address, f.city].filter(Boolean).join(', ') : `${f.city} ${f.zip} (Deal ${f.deal})`}: ${f.rate != null ? pct(f.rate, 3) + ' ' + (f.program || '') + ' rate' : ''}${f.balance != null ? ', ' + usd(f.balance) + ' balance' : ''}${f.payment ? ', ' + usd(f.payment) + '/mo P&I' : ''}${full && d.mlsId ? ` ${base}/#studio/property-detail/${d.mlsId}` : ''}`; };
  const rLine = (d, full) => { const f = full ? d.full : d.teaser; return `- ${full ? [f.address, f.city].filter(Boolean).join(', ') : `${f.city} ${f.zip} (Deal ${f.deal})`}: ${f.rent ? usd(f.rent) + '/mo rent' : ''}${f.grossYield != null ? ', ' + pct(f.grossYield, 1) + ' gross yield' : ''}${f.leaseEnds ? ', lease to ' + f.leaseEnds : ''}${full && d.mlsId ? ` ${base}/#studio/property-detail/${d.mlsId}` : ''}`; };
  tl.push(`SOS Realty · ${title}`, `${freqName(kind)} newsletter · ${longDay(day)}`, '', sub.name ? `Hi ${String(sub.name).split(' ')[0]},` : 'Hello,', flags.nl_intro || '', '');
  if (c.newA.length) { tl.push('NEW ASSUMABLE-LOAN HOMES'); c.newA.forEach(d => tl.push(aLine(d, full))); tl.push(''); }
  if (c.newR.length) { tl.push('NEW TURNKEY RENTALS'); c.newR.forEach(d => tl.push(rLine(d, full))); tl.push(''); }
  if (c.bestA.length) { tl.push('LOWEST ASSUMABLE RATES NOW'); c.bestA.forEach(d => tl.push(aLine(d, full))); tl.push(''); }
  if (c.bestR.length) { tl.push('HIGHEST-YIELD TURNKEY RENTALS NOW'); c.bestR.forEach(d => tl.push(rLine(d, full))); tl.push(''); }
  if (!full) tl.push('Want addresses and full details? Sign the free Investor Access Agreement: ' + sign, '');
  tl.push(`All assumable homes: ${base}/#studio/assumable-loans`, `All turnkey rentals: ${base}/#studio/rentals`, '', flags.nl_footer || '', flags.nl_address || '',
    'Listing information is deemed reliable but not guaranteed. Loan figures, rents and yields are estimates.', '', `Change to ${kind === 'daily' ? 'weekly' : 'daily'}: ${manage}`, `Unsubscribe: ${u}`);
  return { subject, html, text: tl.join('\n'), empty: !c.newA.length && !c.newR.length };
}

/* Does this subscriber see full details? (signed the current agreement, by their account or the same email) */
async function signers(env, flags) {
  if (flags.investor_gate === 'No') return { all: true, ids: new Set(), emails: new Set() };
  const version = await agreementVersion(flags.investor_agreement || DEFAULT_AGREEMENT);
  const rows = (await env.DB.prepare('SELECT user_id, lower(email) AS email FROM investor_agreements WHERE revoked_at IS NULL AND version = ?').bind(version).all().catch(() => ({ results: [] }))).results || [];
  return { all: false, ids: new Set(rows.map(r => String(r.user_id))), emails: new Set(rows.map(r => r.email).filter(Boolean)) };
}
const isFull = (S, sub) => S.all || (sub.user_id != null && S.ids.has(String(sub.user_id))) || S.emails.has(String(sub.email).toLowerCase());

/* What is missing before editions can go out. */
export function sendProblems(env, flags) {
  const p = [];
  if (!resendReady(env)) p.push('Resend is not set up: add the RESEND_API_KEY secret in Cloudflare.');
  if (!EMAIL_RE.test(String(flags.nl_from_email || ''))) p.push('Set the From email (Configurations → Newsletter), on the domain you verified in Resend.');
  if (!String(flags.nl_address || '').trim()) p.push('Set the Mailing address (Configurations → Newsletter). US law (CAN-SPAM) requires a postal address in every marketing email.');
  return p;
}
function testTargets(flags) {
  return [...new Set(String(flags.nl_test_emails || flags.to_email || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(x => EMAIL_RE.test(x)))];
}

/* ---------- Editions ---------- */
/* Start (or continue) the edition of `kind` for Las Vegas day `day`. test = only to the test addresses. */
export async function sendEdition(env, kind, { day = lvNow().day, by = 'Schedule', test = null, origin = '', limit = 400, force = false } = {}) {
  const flags = await readFlags(env);
  if (test == null) test = flags.nl_send !== 'Yes';
  const problems = sendProblems(env, flags);
  if (problems.length) return { ok: false, error: problems.join(' ') };
  const base = siteUrl(env, flags, origin), now = new Date().toISOString();
  let issue = await env.DB.prepare('SELECT * FROM nl_issues WHERE kind = ? AND edition_date = ? AND test = ?').bind(kind, day, test ? 1 : 0).first();
  if (issue && issue.status !== 'Sending') return { ok: true, already: true, issue };
  let since;
  if (issue) since = issue.since;
  else {
    const last = await env.DB.prepare("SELECT created_at FROM nl_issues WHERE kind = ? AND test = ? AND status IN ('Sent', 'Nothing new') ORDER BY created_at DESC LIMIT 1").bind(kind, test ? 1 : 0).first();
    const fallback = new Date(Date.now() - (kind === 'daily' ? 1 : 7) * 86400e3).toISOString();
    since = last && last.created_at > fallback ? last.created_at : fallback;
  }
  const content = await editionContent(env, kind, since);
  const nothingNew = !content.newA.length && !content.newR.length;
  if (!issue) {
    const id = 'NL-' + day.replace(/-/g, '') + '-' + kind.slice(0, 1).toUpperCase() + (test ? 'T' : '');
    const status = kind === 'daily' && nothingNew && !force ? 'Nothing new' : 'Sending';
    const r = await env.DB.prepare(`INSERT OR IGNORE INTO nl_issues (id, kind, edition_date, since, assumable_new, rentals_new, status, test, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, kind, day, since, content.newA.length + content.moreA, content.newR.length + content.moreR, status, test ? 1 : 0, by, now).run();
    issue = await env.DB.prepare('SELECT * FROM nl_issues WHERE kind = ? AND edition_date = ? AND test = ?').bind(kind, day, test ? 1 : 0).first();
    if (!(r.meta && r.meta.changes) && issue.status !== 'Sending') return { ok: true, already: true, issue };
    if (status === 'Nothing new') { await env.DB.prepare('UPDATE nl_issues SET recipients = 0, finished_at = ? WHERE id = ?').bind(now, issue.id).run(); return { ok: true, nothingNew: true, issue }; }
  }
  const S = await signers(env, flags);
  let list;
  if (test) {
    // Test: each test address gets the signer and the teaser version.
    list = testTargets(flags).flatMap(e => [{ id: 'test-full:' + e, email: e, name: '', token: 'test', full: true }, { id: 'test-teaser:' + e, email: e, name: '', token: 'test', full: false }]);
    if (!list.length) return { ok: false, error: 'Add a test address (Configurations → Newsletter → Test emails).' };
  } else {
    list = ((await env.DB.prepare("SELECT * FROM nl_subscribers WHERE status = 'Active' AND frequency = ? ORDER BY created_at").bind(kind).all()).results || []).map(s => ({ ...s, full: isFull(S, s) }));
  }
  const done = new Set(((await env.DB.prepare('SELECT subscriber_id FROM nl_sends WHERE issue_id = ?').bind(issue.id).all()).results || []).map(r => r.subscriber_id));
  const todo = list.filter(s => !done.has(s.id)).slice(0, limit);
  let sent = 0, failed = 0, subject = issue.subject || '', lastError = '';
  for (let i = 0; i < todo.length; i += 100) {
    const batch = todo.slice(i, i + 100);
    const msgs = batch.map(s => { const r = renderEdition({ flags, base, kind, day, content, sub: s, full: s.full, test }); subject = subject || r.subject.replace(/^\[TEST[^\]]*\]\s*/, ''); return message(flags, base, s, r.subject, r.html, r.text); });
    const stamp = new Date().toISOString();
    try {
      const res = await resend(env, '/emails/batch', msgs);
      const ids = (res && res.data) || [];
      await env.DB.batch(batch.map((s, k) => env.DB.prepare('INSERT OR REPLACE INTO nl_sends (issue_id, subscriber_id, version, status, message_id, sent_at) VALUES (?, ?, ?, ?, ?, ?)').bind(issue.id, s.id, s.full ? 'full' : 'teaser', 'Sent', (ids[k] && ids[k].id) || null, stamp)));
      if (!test) await env.DB.batch(batch.map(s => env.DB.prepare('UPDATE nl_subscribers SET last_sent_at = ?, sends = sends + 1 WHERE id = ?').bind(stamp, s.id)));
      sent += batch.length;
    } catch (err) {
      lastError = String(err && err.message || err).slice(0, 400); failed += batch.length;
      await env.DB.batch(batch.map(s => env.DB.prepare('INSERT OR REPLACE INTO nl_sends (issue_id, subscriber_id, version, status, error, sent_at) VALUES (?, ?, ?, ?, ?, ?)').bind(issue.id, s.id, s.full ? 'full' : 'teaser', 'Failed', lastError, stamp)));
      if (/40[13]|domain|not verified|api key/i.test(lastError)) break;   // the setup is wrong: stop, don't fail everyone
    }
  }
  const left = list.filter(s => !done.has(s.id)).length - todo.length;
  const finished = left <= 0;
  await env.DB.prepare(`UPDATE nl_issues SET subject = ?, recipients = ?, sent = sent + ?, failed = failed + ?, status = ?, error = ?, finished_at = ? WHERE id = ?`)
    .bind(subject, list.length, sent, failed, finished ? (sent || !failed ? 'Sent' : 'Failed') : 'Sending', lastError || issue.error || null, finished ? new Date().toISOString() : null, issue.id).run();
  await audit(env, by, 'newsletter.' + (test ? 'test' : 'sent'), issue.id, null, `${kind}: ${sent} sent, ${failed} failed${left > 0 ? ', ' + left + ' left' : ''}`).catch(() => {});
  return { ok: !failed || !!sent, issue: issue.id, sent, failed, left: Math.max(0, left), error: lastError || undefined, test };
}

/* Every 15 minutes: from 7 AM Las Vegas time, the daily edition (and on Mondays the weekly one); also finishes an edition that was cut short. */
export async function runNewsletterTick(env) {
  const flags = await readFlags(env), now = lvNow();
  if (sendProblems(env, flags).length) return { skipped: 'not set up' };
  const out = [];
  const open = (await env.DB.prepare("SELECT kind, edition_date, test FROM nl_issues WHERE status = 'Sending'").all().catch(() => ({ results: [] }))).results || [];
  for (const o of open) out.push(await sendEdition(env, o.kind, { day: o.edition_date, test: !!o.test }));
  const at = String(flags.nl_time || '07:00');
  if (now.hm < at || now.hm >= String(Math.min(23, Number(at.slice(0, 2)) + 3)).padStart(2, '0') + at.slice(2)) return out;   // within 3 hours of the send time
  if (flags.nl_daily !== 'No') out.push(await sendEdition(env, 'daily', { day: now.day }));
  if (flags.nl_weekly !== 'No' && now.weekday === (flags.nl_weekday || 'Mon')) out.push(await sendEdition(env, 'weekly', { day: now.day }));
  return out;
}

/* ---------- Subscribing ---------- */
function page(title, body, base) {
  return new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)} · SOS Realty</title>
<style>body{margin:0;background:#f4efe4;font:16px/1.5 Arial,Helvetica,sans-serif;color:#33302a}.b{max-width:520px;margin:40px auto;background:#fffdf8;border:1px solid #e8dfcc;border-radius:14px;padding:28px}
h1{font:700 24px Georgia,serif;color:#1f2a44;margin:0 0 10px}button,.btn{display:inline-block;background:#1f2a44;color:#fff;border:0;border-radius:8px;padding:12px 20px;font:600 15px Arial,sans-serif;cursor:pointer;text-decoration:none;margin:6px 6px 0 0}
.ghost{background:#fff;color:#1f2a44;border:1px solid #c9bfa8}p{margin:8px 0}.m{color:#8b857a;font-size:13px}</style></head><body><div class="b">${body}<p class="m" style="margin-top:22px"><a href="${esc(base)}/" style="color:#8b857a">SOS Realty · ${esc(base.replace(/^https?:\/\//, ''))}</a></p></div></body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}
const form = (action, label, extra = '', cls = '') => `<form method="post" action="${esc(action)}" style="display:inline">${extra}<button class="${cls}">${esc(label)}</button></form>`;

export async function subscribe(env, { email, name, frequency, source, user, ip, origin }) {
  const flags = await readFlags(env), now = new Date().toISOString();
  email = String(email || '').trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 200) return json({ ok: false, error: 'Enter a valid email address.' }, 400);
  const freq = frequency === 'daily' ? 'daily' : 'weekly';
  const verified = !!(user && String(user.email || '').toLowerCase() === email);
  // Abuse guard: at most 8 sign-ups an hour from one address.
  if (ip) { const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM nl_subscribers WHERE consent_ip = ? AND consent_at > ?').bind(ip, new Date(Date.now() - 3600e3).toISOString()).first(); if (n && n.n >= 8) return json({ ok: false, error: 'Too many sign-ups from here. Try again later.' }, 429); }
  let s = await env.DB.prepare('SELECT * FROM nl_subscribers WHERE email = ?').bind(email).first();
  if (!s) {
    s = { id: 'NS-' + crypto.randomUUID().slice(0, 8), token: token() };
    await env.DB.prepare(`INSERT INTO nl_subscribers (id, email, name, frequency, status, token, source, user_id, consent_text, consent_ip, consent_at, created_at, updated_at) VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(s.id, email, t(name, 80), freq, s.token, t(source, 40) || 'Website', user ? user.id : null, CONSENT_TEXT, ip || '', now, now, now).run();
    s = await env.DB.prepare('SELECT * FROM nl_subscribers WHERE id = ?').bind(s.id).first();
  } else {
    await env.DB.prepare('UPDATE nl_subscribers SET frequency = ?, name = COALESCE(NULLIF(?, \'\'), name), user_id = COALESCE(user_id, ?), consent_text = ?, consent_ip = ?, consent_at = ?, updated_at = ? WHERE id = ?')
      .bind(freq, t(name, 80), user ? user.id : null, CONSENT_TEXT, ip || '', now, now, s.id).run();
  }
  if (s.status === 'Active') return json({ ok: true, status: 'Active', message: `You are subscribed (${freqName(freq).toLowerCase()}).` });
  if (verified) {
    await env.DB.prepare("UPDATE nl_subscribers SET status = 'Active', confirmed_at = ?, unsubscribed_at = NULL, unsub_how = NULL, updated_at = ? WHERE id = ?").bind(now, now, s.id).run();
    await audit(env, user.name || email, 'newsletter.subscribed', s.id, null, freq).catch(() => {});
    return json({ ok: true, status: 'Active', message: `You are subscribed to the ${freqName(freq).toLowerCase()} newsletter.` });
  }
  // Double opt-in: a confirmation email (at most one every 10 minutes per address).
  if (s.confirm_sent_at && s.confirm_sent_at > new Date(Date.now() - 600e3).toISOString()) return json({ ok: true, status: 'Pending', message: 'Check your email and click Confirm to start the newsletter.' });
  const ct = token(), base = siteUrl(env, flags, origin), link = `${base}/nl/c?t=${ct}`;
  await env.DB.prepare("UPDATE nl_subscribers SET status = 'Pending', confirm_token = ?, confirm_sent_at = ?, updated_at = ? WHERE id = ?").bind(ct, now, now, s.id).run();
  try {
    await sendTransactional(env, flags, { to: email, subject: 'Confirm your SOS Realty newsletter',
      text: `Please confirm that you want the ${freqName(freq).toLowerCase()} SOS Realty newsletter of assumable-loan homes and turnkey rentals:\n${link}\n\nIf you did not sign up, ignore this email and you will not get anything.\n\n${flags.nl_address || ''}`,
      html: `<div style="font:15px/1.5 Arial,Helvetica,sans-serif;color:#33302a;max-width:520px"><h2 style="font:700 22px Georgia,serif;color:#1f2a44">Confirm your newsletter</h2><p>Please confirm that you want the <b>${esc(freqName(freq).toLowerCase())}</b> SOS Realty newsletter of assumable-loan homes and turnkey rentals.</p>
        <p><a href="${esc(link)}" style="${BTN}">Confirm my subscription</a></p><p style="color:#8b857a;font-size:13px">If you did not sign up, ignore this email and you will not get anything.<br>${esc(flags.nl_address || '').replace(/\n/g, '<br>')}</p></div>` });
  } catch (err) {
    return json({ ok: false, error: 'We could not send the confirmation email right now. Please try again later.' }, 502);
  }
  return json({ ok: true, status: 'Pending', message: 'Check your email and click Confirm to start the newsletter.' });
}

/* /nl/c (confirm), /nl/u (unsubscribe, also one-click), /nl/m (manage: daily or weekly). GET shows a page with a button,
   so email link scanners that open links cannot confirm or unsubscribe anyone. Returns a Response or null. */
export async function newsletterRoute(env, request, url) {
  if (!/^\/nl\/[cum]$/.test(url.pathname)) return null;
  const flags = await readFlags(env), base = siteUrl(env, flags, url.origin), tk = String(url.searchParams.get('t') || '').slice(0, 80), now = new Date().toISOString();
  const kind = url.pathname.slice(-1);
  const post = request.method === 'POST';
  if (!/^[a-f0-9]{48}$/.test(tk)) return page('Link not valid', '<h1>This link is not valid</h1><p>It may be cut off. Use the link in your most recent newsletter email.</p>', base);
  if (kind === 'c') {
    const s = await env.DB.prepare('SELECT * FROM nl_subscribers WHERE confirm_token = ?').bind(tk).first();
    if (!s) return page('Already confirmed', '<h1>This link was already used</h1><p>If you confirmed, you are subscribed. Each newsletter has a link to unsubscribe.</p>', base);
    if (!post) return page('Confirm', `<h1>Confirm your newsletter</h1><p>Send the <b>${esc(freqName(s.frequency).toLowerCase())}</b> newsletter of assumable-loan homes and turnkey rentals to <b>${esc(s.email)}</b>?</p>${form(url.pathname + url.search, 'Yes, confirm')}`, base);
    await env.DB.prepare("UPDATE nl_subscribers SET status = 'Active', confirmed_at = ?, confirm_token = NULL, unsubscribed_at = NULL, unsub_how = NULL, updated_at = ? WHERE id = ?").bind(now, now, s.id).run();
    await audit(env, s.email, 'newsletter.confirmed', s.id, null, s.frequency).catch(() => {});
    return page('Confirmed', `<h1>You're subscribed</h1><p>The ${esc(freqName(s.frequency).toLowerCase())} newsletter goes to <b>${esc(s.email)}</b>${s.frequency === 'daily' ? ' at 7 AM on days with new deals' : ' every Monday at 7 AM'}. Every email has a link to unsubscribe.</p><a class="btn" href="${esc(base)}/#studio/assumable-loans">See assumable homes</a>`, base);
  }
  const s = await env.DB.prepare('SELECT * FROM nl_subscribers WHERE token = ?').bind(tk).first();
  if (!s) return page('Not found', '<h1>Subscription not found</h1><p>This email address is not on the list, so you will not get the newsletter.</p>', base);
  const self = url.pathname + url.search;
  if (kind === 'u') {
    if (!post) return s.status === 'Unsubscribed'
      ? page('Unsubscribed', `<h1>You're unsubscribed</h1><p><b>${esc(s.email)}</b> does not get the newsletter.</p>${form(base + '/nl/m' + url.search, 'Subscribe again (weekly)', '<input type="hidden" name="f" value="weekly">', 'ghost')}`, base)
      : page('Unsubscribe', `<h1>Unsubscribe?</h1><p>Stop the SOS Realty newsletter to <b>${esc(s.email)}</b>.</p>${form(self, 'Unsubscribe')}${s.frequency === 'daily' ? form(base + '/nl/m' + url.search, 'Get weekly instead', '<input type="hidden" name="f" value="weekly">', 'ghost') : ''}`, base);
    const body = await request.text().catch(() => '');
    const oneClick = /List-Unsubscribe=One-Click/i.test(body);
    if (s.status !== 'Unsubscribed') {
      await env.DB.prepare("UPDATE nl_subscribers SET status = 'Unsubscribed', unsubscribed_at = ?, unsub_how = ?, updated_at = ? WHERE id = ?").bind(now, oneClick ? 'One-click (email app)' : 'Unsubscribe page', now, s.id).run();
      await audit(env, s.email, 'newsletter.unsubscribed', s.id, s.status, oneClick ? 'one-click' : 'page').catch(() => {});
    }
    if (oneClick) return new Response('Unsubscribed', { headers: { 'content-type': 'text/plain' } });
    return page('Unsubscribed', `<h1>You're unsubscribed</h1><p><b>${esc(s.email)}</b> will not get the newsletter any more.</p>${form(base + '/nl/m' + url.search, 'Changed your mind? Subscribe again', '<input type="hidden" name="f" value="weekly">', 'ghost')}`, base);
  }
  // m: manage frequency (and subscribe again)
  if (!post) return page('Newsletter', `<h1>Your newsletter</h1><p><b>${esc(s.email)}</b>: ${s.status === 'Active' ? esc(freqName(s.frequency)) : 'not subscribed'}.</p>
    ${form(self, 'Daily', '<input type="hidden" name="f" value="daily">', s.status === 'Active' && s.frequency === 'daily' ? 'ghost' : '')}${form(self, 'Weekly', '<input type="hidden" name="f" value="weekly">', s.status === 'Active' && s.frequency === 'weekly' ? 'ghost' : '')}
    ${s.status === 'Active' ? form(base + '/nl/u' + url.search, 'Unsubscribe', '', 'ghost') : ''}`, base);
  const fd = await request.formData().catch(() => null), f = fd && fd.get('f') === 'daily' ? 'daily' : 'weekly';
  await env.DB.prepare("UPDATE nl_subscribers SET frequency = ?, status = 'Active', unsubscribed_at = NULL, unsub_how = NULL, confirmed_at = COALESCE(confirmed_at, ?), updated_at = ? WHERE id = ?").bind(f, now, now, s.id).run();
  await audit(env, s.email, 'newsletter.frequency', s.id, s.status + ' ' + s.frequency, f).catch(() => {});
  return page('Saved', `<h1>Saved</h1><p><b>${esc(s.email)}</b> gets the <b>${esc(freqName(f).toLowerCase())}</b> newsletter${f === 'daily' ? ' (7 AM on days with new deals)' : ' (Mondays at 7 AM)'}.</p>${form(base + '/nl/u' + url.search, 'Unsubscribe', '', 'ghost')}`, base);
}

/* ---------- Actions ---------- */
const subOut = r => ({ id: r.id, email: r.email, name: r.name || '', frequency: r.frequency, status: r.status, source: r.source || '', userId: r.user_id, consentAt: r.consent_at, confirmedAt: r.confirmed_at,
  unsubscribedAt: r.unsubscribed_at, unsubHow: r.unsub_how || '', lastSentAt: r.last_sent_at, sends: r.sends || 0, createdAt: r.created_at });

export async function newsletterAction(env, ctx, action, payload, request) {
  if (!/^nl\./.test(action)) return null;
  const p = payload || {}, ip = request ? request.headers.get('cf-connecting-ip') || '' : '', origin = request ? new URL(request.url).origin : '';
  if (action === 'nl.subscribe') return subscribe(env, { email: p.email || (ctx.user && ctx.user.email), name: p.name || (ctx.user && ctx.user.name), frequency: p.frequency, source: p.source, user: ctx.user, ip, origin });
  if (action === 'nl.me') {
    if (!ctx.user) return json({ ok: false, error: 'Sign in first.' }, 401);
    const s = await env.DB.prepare('SELECT * FROM nl_subscribers WHERE email = ?').bind(String(ctx.user.email || '').toLowerCase()).first();
    if (p.set === 'off' && s) { await env.DB.prepare("UPDATE nl_subscribers SET status = 'Unsubscribed', unsubscribed_at = ?, unsub_how = 'Account settings', updated_at = ? WHERE id = ?").bind(new Date().toISOString(), new Date().toISOString(), s.id).run(); return json({ ok: true, status: 'Unsubscribed' }); }
    if (p.set === 'daily' || p.set === 'weekly') return subscribe(env, { email: ctx.user.email, name: ctx.user.name, frequency: p.set, source: 'Account settings', user: ctx.user, ip, origin });
    return json({ ok: true, status: s ? s.status : 'None', frequency: s ? s.frequency : '' });
  }
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const flags = await readFlags(env), by = ctx.user ? ctx.user.name : 'Admin';
  if (action === 'nl.state') {
    const [subs, issues] = await Promise.all([
      env.DB.prepare('SELECT * FROM nl_subscribers ORDER BY created_at DESC LIMIT 5000').all().then(r => r.results || []),
      env.DB.prepare('SELECT * FROM nl_issues ORDER BY created_at DESC LIMIT 60').all().then(r => r.results || [])]);
    const S = await signers(env, flags);
    return json({ ok: true, subscribers: subs.map(r => ({ ...subOut(r), full: isFull(S, r) })), issues, problems: sendProblems(env, flags), live: flags.nl_send === 'Yes', testTo: testTargets(flags),
      time: flags.nl_time || '07:00', weekday: flags.nl_weekday || 'Mon', daily: flags.nl_daily !== 'No', weekly: flags.nl_weekly !== 'No', resend: resendReady(env), base: siteUrl(env, flags, origin) });
  }
  if (action === 'nl.preview') {
    const kind = p.kind === 'daily' ? 'daily' : 'weekly', base = siteUrl(env, flags, origin), day = lvNow().day;
    const since = new Date(Date.now() - (kind === 'daily' ? Number(p.days) || 1 : 7) * 86400e3).toISOString();
    const content = await editionContent(env, kind, since);
    const r = renderEdition({ flags, base, kind, day, content, sub: { email: (ctx.user && ctx.user.email) || 'subscriber@example.com', name: (ctx.user && ctx.user.name) || '', token: 'preview' }, full: p.version !== 'teaser', test: false });
    return json({ ok: true, ...r, counts: { newA: content.newA.length, newR: content.newR.length, bestA: content.bestA.length, bestR: content.bestR.length } });
  }
  if (action === 'nl.test') {
    // Send this edition now, to the test addresses only (both versions). Can be repeated.
    const kind = p.kind === 'daily' ? 'daily' : 'weekly';
    await env.DB.prepare('DELETE FROM nl_sends WHERE issue_id IN (SELECT id FROM nl_issues WHERE kind = ? AND edition_date = ? AND test = 1)').bind(kind, lvNow().day).run();
    await env.DB.prepare('DELETE FROM nl_issues WHERE kind = ? AND edition_date = ? AND test = 1').bind(kind, lvNow().day).run();
    return json(await sendEdition(env, kind, { by, test: true, origin, force: true }));
  }
  if (action === 'nl.send') {
    if (flags.nl_send !== 'Yes') return json({ ok: false, error: 'Send to subscribers is No (test mode). Turn it on in Configurations → Newsletter, or use Send test.' }, 400);
    const kind = p.kind === 'daily' ? 'daily' : 'weekly';
    const res = await sendEdition(env, kind, { by, test: false, origin });
    if (res.already) return json({ ok: false, error: `Today’s ${kind} edition was already ${res.issue.status === 'Nothing new' ? 'skipped (nothing new)' : 'sent'}.` }, 409);
    return json(res);
  }
  if (action === 'nl.sub.update') {
    const s = await env.DB.prepare('SELECT * FROM nl_subscribers WHERE id = ?').bind(String(p.id || '')).first();
    if (!s) return json({ ok: false, error: 'Subscriber not found.' }, 404);
    const now = new Date().toISOString(), freq = p.frequency === 'daily' ? 'daily' : p.frequency === 'weekly' ? 'weekly' : s.frequency;
    // Admins can unsubscribe someone, but cannot make a person Active: only the person can confirm.
    const status = p.status === 'Unsubscribed' ? 'Unsubscribed' : s.status;
    await env.DB.prepare('UPDATE nl_subscribers SET frequency = ?, status = ?, unsubscribed_at = CASE WHEN ? = \'Unsubscribed\' AND status <> \'Unsubscribed\' THEN ? ELSE unsubscribed_at END, unsub_how = CASE WHEN ? = \'Unsubscribed\' AND status <> \'Unsubscribed\' THEN ? ELSE unsub_how END, updated_at = ? WHERE id = ?')
      .bind(freq, status, status, now, status, 'By admin (' + by + ')', now, s.id).run();
    await audit(env, by, 'newsletter.subscriber', s.id, s.status + ' ' + s.frequency, status + ' ' + freq).catch(() => {});
    return json({ ok: true });
  }
  if (action === 'nl.sub.delete') {
    const id = String(p.id || '');
    await env.DB.prepare('DELETE FROM nl_subscribers WHERE id = ?').bind(id).run();
    await audit(env, by, 'newsletter.subscriber.deleted', id, null, null).catch(() => {});
    return json({ ok: true });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
