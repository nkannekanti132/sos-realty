/**
 * Automatic client greetings: birthday wishes (from the lead's Date of Birth),
 * loan anniversaries (from Closed Loans' Closing/Signing Date) and home closing
 * anniversaries (from Closed Homes' Close Date).
 *
 * Runs on the daily schedule, and from Admin → Greetings. Dates are checked in Pacific time.
 * Each greeting goes out at most once per person, occasion and year.
 * Production = No: every email goes from the Email in Configuration to the To Email in
 * Configuration, with [TEST] in the subject. Production = Yes: it goes to the lead's email.
 */
import { readFlags, deliver, audit, recordErrors, EMAIL_RE, withDisclaimer, bccList, composeAgentEmail, agentVars, loanFacts } from './assumable-automation.js';

export const GREETINGS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS greeting_log (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, lead_id TEXT NOT NULL, ref_id TEXT NOT NULL DEFAULT '',
    occasion TEXT NOT NULL, mode TEXT NOT NULL, trigger TEXT, to_email TEXT, intended_email TEXT,
    subject TEXT, status TEXT NOT NULL, error TEXT, message_id TEXT, created_at TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS greeting_log_once ON greeting_log (kind, lead_id, ref_id, occasion, mode)'
];
export const GREETINGS_RESET_TABLES = ['greeting_log'];

const ZONE = 'America/Los_Angeles';
const MAX_PER_RUN = 100;
const UPCOMING_DAYS = 30;
const DONE = ['Sent', 'Draft created', 'Test sent', 'Test draft created'];
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

/** Today's date in Pacific time, as YYYY-MM-DD. */
export function pacificToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** This year's date for a yearly occasion; Feb 29 falls on Feb 28 in other years. */
function occasionIn(year, isoDate) {
  let md = String(isoDate).slice(5, 10);
  if (md === '02-29' && !leap(year)) md = '02-28';
  return `${year}-${md}`;
}
const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const validIso = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'));
const fill = (t, v) => String(t).replace(/\{(\w+)\}/g, (all, k) => v[k] != null ? String(v[k]) : all);
const longDate = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* Everyone who could get a greeting, with their next occasion on or after `from`. */
async function candidates(env, from) {
  const year = Number(from.slice(0, 4));
  const next = d => { const t = occasionIn(year, d); return t >= from ? t : occasionIn(year + 1, d); };
  const [leads, loans, homes, dnc] = await Promise.all([
    env.DB.prepare("SELECT id, first_name, last_name, name, email, date_of_birth FROM leads WHERE archived = 0 AND date_of_birth IS NOT NULL AND date_of_birth <> ''").all(),
    env.DB.prepare(`SELECT c.id, c.lead_id, c.closing_date, c.address, c.lender, c.interest_rate, c.loan_type, c.loan_amount,
        l.first_name, l.last_name, l.name, l.email FROM closed_loans c JOIN leads l ON l.id = c.lead_id
        WHERE l.archived = 0 AND c.closing_date IS NOT NULL AND c.closing_date <> ''`).all(),
    env.DB.prepare(`SELECT h.id, h.lead_id, h.close_date, h.address, h.sale_price,
        l.first_name, l.last_name, l.name, l.email FROM closed_homes h JOIN leads l ON l.id = h.lead_id
        WHERE l.archived = 0 AND h.close_date IS NOT NULL AND h.close_date <> ''`).all(),
    env.DB.prepare('SELECT email FROM do_not_contact').all()
  ]);
  const blocked = new Set(dnc.results.map(r => String(r.email).toLowerCase()));
  const first = r => r.first_name || String(r.name || '').split(/\s+/)[0] || '';
  const base = r => ({ leadId: r.lead_id || r.id, firstName: first(r), lastName: r.last_name || '', email: String(r.email || '').trim().toLowerCase() });
  const out = [];
  for (const r of leads.results) {
    if (!validIso(r.date_of_birth)) continue;
    const date = next(r.date_of_birth);
    out.push({ kind: 'Birthday', refId: '', ...base(r), date, detail: '' });
  }
  for (const r of loans.results) {
    if (!validIso(r.closing_date)) continue;
    let date = next(r.closing_date);
    const years = Number(date.slice(0, 4)) - Number(r.closing_date.slice(0, 4));
    if (years < 1) { date = occasionIn(Number(r.closing_date.slice(0, 4)) + 1, r.closing_date); }
    const y = Number(date.slice(0, 4)) - Number(r.closing_date.slice(0, 4));
    out.push({ kind: 'Loan anniversary', refId: r.id, ...base(r), date, years: y, closeDate: r.closing_date, address: r.address || '',
      lender: r.lender || '', interestRate: r.interest_rate, loanType: r.loan_type || '', loanAmount: r.loan_amount,
      detail: `${plural(y, 'year')} · ${r.address || ''}` });
  }
  for (const r of homes.results) {
    if (!validIso(r.close_date)) continue;
    let date = next(r.close_date);
    if (Number(date.slice(0, 4)) - Number(r.close_date.slice(0, 4)) < 1) date = occasionIn(Number(r.close_date.slice(0, 4)) + 1, r.close_date);
    const y = Number(date.slice(0, 4)) - Number(r.close_date.slice(0, 4));
    out.push({ kind: 'Home anniversary', refId: r.id, ...base(r), date, years: y, closeDate: r.close_date, address: r.address || '',
      salePrice: r.sale_price, detail: `${plural(y, 'year')} · ${r.address || ''}` });
  }
  out.forEach(c => { c.blocked = !!c.email && blocked.has(c.email); });
  return out;
}

/* Which Configuration settings each kind of greeting uses. */
const TEMPLATES = {
  'Birthday': { on: 'birthday_emails', subject: 'birthday_subject', body: 'birthday_body', label: 'Birthday wish', off: 'Birthday wishes' },
  'Loan anniversary': { on: 'anniversary_emails', subject: 'anniversary_subject', body: 'anniversary_body', label: 'Loan anniversary', off: 'Loan anniversaries' },
  'Home anniversary': { on: 'home_anniversary_emails', subject: 'home_anniversary_subject', body: 'home_anniversary_body', label: 'Home closing anniversary', off: 'Home closing anniversaries' }
};

/* Subject and text of one greeting, from the Configuration templates. */
export function composeGreeting(flags, c, testNote) {
  const tpl = TEMPLATES[c.kind] || TEMPLATES.Birthday;
  const vars = {
    FirstName: c.firstName || 'there', LastName: c.lastName,
    Years: c.years, YearsText: c.years != null ? plural(c.years, 'year') : '', Address: c.address, CloseDate: c.closeDate ? longDate(c.closeDate) : '',
    Lender: c.lender, InterestRate: c.interestRate != null ? (+Number(c.interestRate).toFixed(3)) + '%' : '', LoanType: c.loanType,
    LoanAmount: c.loanAmount != null ? '$' + Number(c.loanAmount).toLocaleString('en-US') : '',
    SalePrice: c.salePrice != null ? '$' + Number(c.salePrice).toLocaleString('en-US') : '',
    SenderName: flags.sender_name, SenderPhone: flags.sender_phone, SenderEmail: flags.outreach_email
  };
  const subject = (testNote ? '[TEST] ' : '') + fill(flags[tpl.subject], vars);
  const body = (testNote ? testNote + '\n\n' : '') + fill(flags[tpl.body], vars)
    + withDisclaimer(flags[c.kind === 'Loan anniversary' ? 'loan_anniversary_disclaimer' : 'greetings_disclaimer'], vars);
  return { subject, body };
}

/* Configuration → "Send a test email": one email of the chosen kind, built from the current templates
   with sample details (or a real detected listing for the agent email), sent to the address given. */
export async function sendTestEmail(env, user, payload) {
  const flags = await readFlags(env);
  const kind = String(payload.kind || '');
  const to = String(payload.to || '').trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return { ok: false, error: 'Enter a valid email address to send the test to.' };
  const bcc = payload.bcc ? bccList(flags) : [];
  if (payload.bcc && !bcc.length) return { ok: false, error: 'There are no BCC emails in Configuration yet. Add them under Agent Emails → BCC emails, or untick "Also send to the BCC addresses".' };
  const note = 'TEST EMAIL sent from Configuration → Send a test email' + (bcc.length ? ', with a BCC copy to ' + bcc.join(', ') : '') + '. ';
  let msg;
  if (kind === 'Agent email') {
    const mls = String(payload.mls || '').trim();
    let row = null;
    if (mls) {
      row = await env.DB.prepare('SELECT * FROM assumable_review WHERE mls_number = ? OR listing_key = ?').bind(mls, mls).first();
      if (!row) return { ok: false, error: 'No detected assumable listing has MLS # ' + mls + '. Leave it empty to use sample details.' };
    }
    const facts = row ? await loanFacts(env, row) : { loanType: 'VA', rate: '4.75%', payment: '$3,836.87', paymentNote: 'PITI' };
    const sample = row || { listing_key: 'SAMPLE', agent_first_name: 'Stephen', address: '8123 Silver Peak Ave, Las Vegas, NV 89123', mls_number: '2731455', list_price: 615000 };
    msg = composeAgentEmail(flags, agentVars(flags, sample), facts,
      note + (row ? 'Built for the listing at ' + (row.address || mls) + '; in production it goes to the listing agent' + (row.agent_email ? ', ' + row.agent_email : '') + '.' : 'Uses sample listing details; real emails use each listing\'s details.'));
  } else if (TEMPLATES[kind]) {
    const y = Number(pacificToday().slice(0, 4));
    const c = { kind, firstName: 'Maria', lastName: 'Lopez', email: 'maria@example.com', years: kind === 'Birthday' ? null : 3,
      closeDate: kind === 'Birthday' ? null : (y - 3) + pacificToday().slice(4), address: '8123 Silver Peak Ave, Las Vegas, NV 89123',
      salePrice: 525000, loanAmount: 420000, interestRate: 6.125, lender: 'Tri Valley Home Loans', loanType: 'Conventional' };
    msg = composeGreeting(flags, c, note + 'Uses a sample client (Maria Lopez); real emails use each client\'s details.');
  } else return { ok: false, error: 'Choose which email to test.' };
  try {
    await deliver(env, flags, { to, subject: msg.subject, body: msg.body, html: msg.html, draft: false, bcc });
    await audit(env, user.name, 'test.email', kind, null, to + (bcc.length ? ' (bcc: ' + bcc.join(', ') + ')' : ''));
    return { ok: true, to, bcc };
  } catch (err) {
    return { ok: false, error: 'The test email could not be sent: ' + (err.message || String(err)) };
  }
}

/* Send (or skip) one greeting and log it. */
async function sendOne(env, flags, c, trigger) {
  const production = flags.production === 'Yes', mode = production ? 'live' : 'test';
  const now = new Date().toISOString();
  const log = (status, extra = {}) => env.DB.prepare(`INSERT INTO greeting_log (id, kind, lead_id, ref_id, occasion, mode, trigger, to_email, intended_email, subject, status, error, message_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind('G-' + crypto.randomUUID(), c.kind, c.leadId, c.refId || '', c.date, mode, trigger, extra.to || null, c.email || null, extra.subject || null, status, extra.error || null, extra.id || null, now).run();
  if (!c.email || !EMAIL_RE.test(c.email)) { await log('Skipped: no email on the lead'); return { skipped: true }; }
  if (c.blocked) { await log('Skipped: do not contact'); return { skipped: true }; }
  const to = production ? c.email : String(flags.to_email || '').trim();
  if (!EMAIL_RE.test(to)) {
    const error = 'Production is set to No, but To Email in Configuration is not a valid address.';
    await log('Failed', { error });
    return { error };
  }
  const testNote = production ? '' : `TEST MODE: Production is set to No in Configuration. In production this ${c.kind.toLowerCase()} email goes to ${c.firstName} ${c.lastName} (${c.email}).`;
  const { subject, body } = composeGreeting(flags, c, testNote);
  const draft = flags.greetings_review === 'Yes';
  try {
    const res = await deliver(env, flags, { to, subject, body, draft, bcc: production ? bccList(flags) : [] });
    const status = (production ? '' : 'Test ') + (draft ? 'draft created' : 'sent');
    await log(status.charAt(0).toUpperCase() + status.slice(1), { to, subject, id: res.id });
    await audit(env, trigger, (production ? '' : 'test.') + 'greeting.' + (draft ? 'draft' : 'sent'), c.leadId, c.kind, production ? to : to + ' (client: ' + c.email + ')');
    return { sent: true };
  } catch (err) {
    const error = (draft ? 'Could not create the Gmail draft to ' : 'Could not send the email to ') + to + ': ' + (err.message || String(err));
    await log('Failed', { to, subject, error });
    return { error };
  }
}

async function alreadyDone(env, c, mode) {
  const row = await env.DB.prepare(`SELECT id FROM greeting_log WHERE kind = ? AND lead_id = ? AND ref_id = ? AND occasion = ? AND mode = ?
      AND (status IN ('Sent', 'Draft created', 'Test sent', 'Test draft created') OR status LIKE 'Skipped%') LIMIT 1`)
    .bind(c.kind, c.leadId, c.refId || '', c.date, mode).first();
  return !!row;
}

/** Sends today's birthday wishes and loan anniversaries. Called by the daily schedule and by "Run now". */
export async function runGreetings(env, trigger = 'Daily schedule') {
  const summary = { date: pacificToday(), birthdays: 0, anniversaries: 0, homeAnniversaries: 0, sent: 0, skipped: 0, already: 0, failed: 0, off: [] };
  const errors = [];
  let flags;
  try {
    flags = await readFlags(env);
    const mode = flags.production === 'Yes' ? 'live' : 'test';
    const on = {};
    for (const [kind, t] of Object.entries(TEMPLATES)) { on[kind] = flags[t.on] === 'Yes'; if (!on[kind]) summary.off.push(t.off); }
    const today = summary.date;
    const due = (await candidates(env, today)).filter(c => c.date === today && on[c.kind]);
    for (const c of due.slice(0, MAX_PER_RUN)) {
      if (c.kind === 'Birthday') summary.birthdays++; else if (c.kind === 'Home anniversary') summary.homeAnniversaries++; else summary.anniversaries++;
      if (await alreadyDone(env, c, mode)) { summary.already++; continue; }
      const res = await sendOne(env, flags, c, trigger);
      if (res.sent) summary.sent++;
      else if (res.skipped) summary.skipped++;
      else { summary.failed++; errors.push({ automation: TEMPLATES[c.kind].label, listing: c.leadId, message: res.error }); }
    }
  } catch (err) {
    errors.push({ automation: 'Client greetings', listing: null, message: err.message || String(err) });
    summary.error = err.message || String(err);
  }
  await env.DB.prepare("INSERT INTO settings (key, value, updated_by, updated_at) VALUES ('_greetings_last_run', ?, 'System', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(JSON.stringify({ at: new Date().toISOString(), trigger, ...summary }), new Date().toISOString()).run().catch(() => {});
  if (errors.length) await recordErrors(env, flags, errors);
  return summary;
}

/** Admin state: who is coming up in the next 30 days, recent greetings, and the last run. */
export async function greetingsState(env, isAdmin) {
  if (!isAdmin) return null;
  const today = pacificToday();
  const flags = await readFlags(env);
  const mode = flags.production === 'Yes' ? 'live' : 'test';
  const until = addDays(today, UPCOMING_DAYS);
  const list = (await candidates(env, today)).filter(c => c.date <= until);
  const logs = (await env.DB.prepare('SELECT * FROM greeting_log ORDER BY created_at DESC LIMIT 300').all()).results;
  const latest = new Map();
  for (const r of logs) { const k = [r.kind, r.lead_id, r.ref_id, r.occasion, r.mode].join('|'); if (!latest.has(k)) latest.set(k, r); }
  const upcoming = list.map(c => {
    const hit = latest.get([c.kind, c.leadId, c.refId || '', c.date, mode].join('|'));
    return { kind: c.kind, leadId: c.leadId, refId: c.refId, firstName: c.firstName, lastName: c.lastName, email: c.email, blocked: c.blocked,
      date: c.date, inDays: daysBetween(today, c.date), years: c.years ?? null, address: c.address || '', status: hit ? hit.status : '', statusAt: hit ? hit.created_at : null };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
  const names = new Map((await env.DB.prepare('SELECT id, first_name, last_name, name FROM leads').all()).results.map(l => [l.id, [l.first_name, l.last_name].filter(Boolean).join(' ') || l.name || '']));
  const last = await env.DB.prepare("SELECT value FROM settings WHERE key = '_greetings_last_run'").first();
  let lastRun = null;
  try { lastRun = last && last.value ? JSON.parse(last.value) : null; } catch { lastRun = null; }
  return {
    today, mode, toEmail: flags.to_email, fromEmail: flags.outreach_email, review: flags.greetings_review === 'Yes',
    birthdaysOn: flags.birthday_emails === 'Yes', anniversariesOn: flags.anniversary_emails === 'Yes', homeAnniversariesOn: flags.home_anniversary_emails === 'Yes',
    schedule: 'Every day at 6:00 AM Pacific (7:00 AM during daylight saving time)', lastRun, upcoming,
    log: logs.slice(0, 100).map(r => ({ id: r.id, kind: r.kind, leadId: r.lead_id, name: names.get(r.lead_id) || '', occasion: r.occasion, mode: r.mode, trigger: r.trigger,
      to: r.to_email, intended: r.intended_email, subject: r.subject, status: r.status, error: r.error, at: r.created_at }))
  };
}

/* greeting.run (today's greetings now) and greeting.send (one person now, whatever the date). */
export async function greetingsAction(env, ctx, action, payload) {
  if (!/^greeting\./.test(action)) return null;
  if (!ctx.admin) return json({ ok: false, error: 'Admins only.' }, 403);
  const who = ctx.user ? ctx.user.name : 'Admin';
  if (action === 'greeting.run') {
    const summary = await runGreetings(env, who + ' (Run now)');
    if (summary.error) return json({ ok: false, error: 'The greetings run failed: ' + summary.error }, 500);
    return json({ ok: true, summary });
  }
  if (action === 'greeting.send') {
    const kind = TEMPLATES[payload.kind] ? payload.kind : 'Birthday';
    const today = pacificToday();
    const c = (await candidates(env, today)).find(x => x.kind === kind && x.leadId === String(payload.leadId || '') && (x.refId || '') === String(payload.refId || ''));
    if (!c) return json({ ok: false, error: kind === 'Birthday' ? 'That lead has no date of birth, or is archived.' : kind === 'Home anniversary' ? 'That closed home has no close date, or its lead is archived.' : 'That closed loan has no closing date, or its lead is archived.' }, 400);
    const flags = await readFlags(env);
    const res = await sendOne(env, flags, c, who + ' (Send now)');
    if (res.error) { await recordErrors(env, flags, [{ automation: TEMPLATES[kind].label, listing: c.leadId, message: res.error }]); return json({ ok: false, error: res.error }, 502); }
    if (res.skipped) return json({ ok: false, error: c.blocked ? 'That email is on the do-not-contact list.' : 'That lead has no email address.' }, 400);
    return json({ ok: true, to: flags.production === 'Yes' ? c.email : flags.to_email });
  }
  return json({ ok: false, error: 'Unknown action.' }, 400);
}
