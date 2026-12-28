/**
 * Marks everything the QA test site sends, so it is never mistaken for the live site (Dec 28, 2026).
 * QA emails get "[QA]" at the start of the subject, "QA" after the sender's name, and an orange bar at the top.
 * Phone alerts get "[QA]" in the title. The live site sends no label: visitors and clients read those emails.
 * Every sender uses this: auth.js (Cloudflare), newsletter.js (Resend), assumable-automation.js (Gmail), push.js (phones).
 */
export const isQaEnv = env => /^https?:\/\/(?:[^/]*\.)?qa\.|^https?:\/\/sos-realty-qa\.|^https?:\/\/(?:localhost|127\.0\.0\.1)(?::|\/|$)/i.test(String((env && env.SITE_URL) || ''));
const NOTE = 'QA TEST SITE. This email is from qa.cherishhomesrealty.com, not the live website.';
const BAR = `<div style="background:#e8590c;color:#ffffff;font:bold 14px/1.4 Arial,sans-serif;padding:10px 14px;margin:0 0 16px">${NOTE}</div>`;
export const labelTitle = (env, s) => isQaEnv(env) && !/^\[QA\]/.test(String(s || '')) ? '[QA] ' + String(s || '') : s;
export const labelName = (env, s) => isQaEnv(env) && !/\bQA$/.test(String(s || '')) ? (String(s || '') + ' QA').trim() : s;
export const labelText = (env, s) => isQaEnv(env) && s != null && !String(s).startsWith(NOTE) ? NOTE + '\n\n' + s : s;
export function labelHtml(env, s) {
  if (!isQaEnv(env) || !s || String(s).includes(BAR)) return s;
  const html = String(s), at = /<body[^>]*>/i.exec(html);
  return at ? html.slice(0, at.index + at[0].length) + BAR + html.slice(at.index + at[0].length) : BAR + html;
}
/** One Resend message: { from: 'Name <address>', subject, html, text, … }. */
export function labelMessage(env, m) {
  if (!isQaEnv(env)) return m;
  return { ...m, from: String(m.from || '').replace(/^(.*?)\s*<([^>]+)>$/, (_, n, a) => `${labelName(env, n)} <${a}>`), subject: labelTitle(env, m.subject), html: labelHtml(env, m.html), text: labelText(env, m.text) };
}
