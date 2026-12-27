/**
 * Website messages: "Send a message", the home page contact and home value forms, and the tour / question form
 * on a property. Each one is saved as a lead (or logged on the existing lead with that email), then
 *   1. a notification is emailed to the address in Configuration → Website Messages (Janardhan by default), and
 *   2. the visitor gets a short confirmation (switchable in Configuration). It does not repeat their message.
 * Email goes through Cloudflare Email Service (the same sender as sign-in codes). If it cannot be sent, the
 * message is still saved and the problem shows under automation errors.
 */
import { readFlags, recordErrors, EMAIL_RE } from './assumable-automation.js';
import { sendCloudflareOtpEmail } from './auth.js';
import { captureLead } from './crm.js';

const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (v, n) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim().slice(0, n);
const INTENT = { buy: 'Buying a home', sell: 'Selling a home', tour: 'Tour request', info: 'Question', valuation: 'Home value request', other: 'Just exploring' };

export async function submitInquiry(env, request, payload, user, client) {
  const p = payload || {};
  const name = clip(p.name || [p.firstName, p.lastName].filter(Boolean).join(' '), 120);
  const email = clip(p.email, 200).toLowerCase();
  const phone = clip(p.phone, 40), message = clip(p.message, 2000), home = clip(p.home && p.home !== '—' ? p.home : p.address, 200);
  if (!name) return { ok: false, error: 'Enter your name.' };
  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Enter a valid email address, like you@example.com.' };
  if (phone && phone.replace(/\D/g, '').length < 10) return { ok: false, error: 'Enter a phone number with area code, or leave it blank.' };
  // Dec 26, 2026: the Contact and home-valuation forms need the "may contact me by phone, text or email" box ticked.
  const consentForm = ['contact', 'valuation'].includes(String(p.source || '')) || 'contactConsent' in p;
  const consented = /^(on|true|yes|1)$/i.test(String(p.contactConsent || ''));
  if (consentForm && !consented) return { ok: false, error: 'Tick the box to agree that Janardhan Vangala and SOS Realty Group LLC may contact you about your inquiry.' };
  // At most 5 messages from one email or one browser in 10 minutes.
  const since = new Date(Date.now() - 10 * 60000).toISOString();
  const recent = await env.DB.prepare(`SELECT
      (SELECT COUNT(*) FROM leads WHERE submitted_at >= ? AND (lower(email) = ? OR (client_id IS NOT NULL AND client_id = ?))) +
      (SELECT COUNT(*) FROM lead_notes n JOIN leads l ON l.id = n.lead_id WHERE n.kind = 'inquiry' AND n.created_at >= ? AND (lower(l.email) = ? OR (l.client_id IS NOT NULL AND l.client_id = ?))) AS n`)
    .bind(since, email, client || '\u0000', since, email, client || '\u0000').first().catch(() => ({ n: 0 }));
  if (Number(recent && recent.n) >= 5) return { ok: false, error: 'You have sent several messages in the last few minutes. Please wait a little, or call (702) 215-1838.' };

  const lead = await captureLead(env, { ...p, name, email, phone, message, home: home || '—' }, user, client);
  if (consented) {   // a record of the consent on the lead: when, from where, and on which form
    const ip = request.headers.get('cf-connecting-ip') || '', at = new Date().toISOString();
    await env.DB.prepare('INSERT INTO lead_notes (id, lead_id, kind, body, outcome, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind('N-' + crypto.randomUUID(), lead.id, 'note', `Agreed to be contacted by phone, text or email about this inquiry (${p.source === 'valuation' ? 'home valuation' : 'contact'} form, ${at}${ip ? ', IP ' + ip : ''}).`, '', 'Website', at).run().catch(() => {});
  }
  const flags = await readFlags(env);
  const kind = INTENT[p.intent] || 'Website message';
  const host = new URL(request.url).origin;
  const errors = [];
  let notified = false, confirmed = false;

  const to = String(flags.inquiry_notify_email || '').trim();
  if (EMAIL_RE.test(to)) {
    const rows = [['Name', name], ['Email', email], ['Phone', phone || '—'], ['Interested in', kind], ['Property', home || '—'], ['Sent from', p.source || 'website'],
      ['Signed in', user ? 'Yes, as ' + user.email : 'No'], ['Agreed to be contacted', consented ? 'Yes' : consentForm ? 'No' : '—'], ['Lead', lead.id + (lead.merged ? ' (existing lead; logged as a new inquiry)' : ' (new lead)')]];
    const subject = `${kind}: ${name}${home ? ' · ' + home : ''}`;
    const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\nMessage:\n${message || '(no message)'}\n\nOpen the CRM: ${host}/#studio/admin\nReply to the visitor at ${email}.`;
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0a1830;line-height:1.5"><h2 style="font-size:18px;margin:0 0 12px">${esc(kind)} from ${esc(name)}</h2>
      <table style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:4px 14px 4px 0;color:#6b6457">${esc(k)}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`).join('')}</table>
      <p style="margin:16px 0 6px;color:#6b6457">Message</p><div style="white-space:pre-wrap;border-left:3px solid #c9a557;padding:8px 12px;background:#faf7f0">${esc(message || '(no message)')}</div>
      <p style="margin-top:16px"><a href="${esc(host)}/#studio/admin">Open the CRM</a> · Reply to <a href="mailto:${esc(email)}">${esc(email)}</a></p></div>`;
    try { await sendCloudflareOtpEmail(env, flags, { to, subject, text, html }); notified = true; }
    catch (err) { errors.push({ automation: 'Website message', listing: lead.id, message: 'The notification email to ' + to + ' could not be sent: ' + (err.message || err) }); }
  }
  if (flags.inquiry_confirmation !== 'No') {
    const first = name.split(/\s+/)[0];
    const subject = 'We received your message · SOS Realty Group';
    const text = `Hi ${first},\n\nThank you for reaching out. Janardhan Vangala has your message and will get back to you soon, usually within one business day.\n\nIf it is urgent, call or text (702) 215-1838.\n\nJanardhan Vangala\nSOS Realty Group LLC · License S.0199103\n3450 E Russell Rd, Suite 209, Las Vegas, NV 89120`;
    const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#0a1830;line-height:1.6"><p>Hi ${esc(first)},</p><p>Thank you for reaching out. Janardhan Vangala has your message and will get back to you soon, usually within one business day.</p><p>If it is urgent, call or text <a href="tel:+17022151838">(702) 215-1838</a>.</p><p style="color:#6b6457">Janardhan Vangala<br>SOS Realty Group LLC · License S.0199103<br>3450 E Russell Rd, Suite 209, Las Vegas, NV 89120</p></div>`;
    try { await sendCloudflareOtpEmail(env, flags, { to: email, subject, text, html }); confirmed = true; }
    catch (err) { errors.push({ automation: 'Website message', listing: lead.id, message: 'The confirmation email to the visitor could not be sent: ' + (err.message || err) }); }
  }
  if (errors.length) await recordErrors(env, flags, errors).catch(() => {});
  return { ok: true, id: lead.id, merged: lead.merged, notified, confirmed };
}
