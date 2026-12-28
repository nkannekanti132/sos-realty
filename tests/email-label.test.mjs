import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isQaEnv, labelTitle, labelName, labelHtml, labelText, labelMessage } from '../email-label.js';
import { sendCloudflareOtpEmail } from '../auth.js';
const QA = { SITE_URL: 'https://qa.cherishhomesrealty.com' }, LIVE = { SITE_URL: 'https://cherishhomesrealty.com' };

test('QA is labelled, the live site is not', async () => {
  assert.ok(isQaEnv(QA)); assert.ok(!isQaEnv(LIVE)); assert.ok(!isQaEnv({}));
  for (const [site, subject, name, bar] of [[QA, '[QA] Hello', 'Cherish Homes QA', true], [LIVE, 'Hello', 'Cherish Homes', false]]) {
    const sent = [], env = { ...site, OTP_FROM_EMAIL: 'noreply@site.test', OTP_FROM_NAME: 'Cherish Homes', EMAIL: { async send(m) { sent.push(m); return {}; } } };
    await sendCloudflareOtpEmail(env, {}, { to: 'a@b.co', subject: 'Hello', text: 'Hi', html: '<p>Hi</p>' });
    assert.equal(sent[0].subject, subject); assert.equal(sent[0].from.name, name); assert.equal(/QA TEST SITE/.test(sent[0].html), bar); assert.equal(/QA TEST SITE/.test(sent[0].text), bar);
  }
  const m = { from: 'SOS Realty <n@x.co>', subject: 'New homes', html: '<html><body style="x"><p>a</p></body></html>', text: 'a', headers: { a: 1 } }, q = labelMessage(QA, m);
  assert.equal(q.from, 'SOS Realty QA <n@x.co>'); assert.match(q.html, /<body style="x"><div[^>]*>QA TEST SITE/); assert.deepEqual(q.headers, m.headers); assert.deepEqual(labelMessage(LIVE, m), m);
});
test('labels are added once, and the config marks each site correctly', () => {
  assert.equal(labelTitle(QA, labelTitle(QA, 'x')), '[QA] x'); assert.equal(labelName(QA, labelName(QA, 'x')), 'x QA'); assert.equal(labelHtml(QA, labelHtml(QA, '<p>')), labelHtml(QA, '<p>')); assert.equal(labelText(QA, labelText(QA, 'x')), labelText(QA, 'x'));
  const urls = [...readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').matchAll(/"SITE_URL": "([^"]+)"/g)].map(x => x[1]);
  assert.equal(urls.filter(u => isQaEnv({ SITE_URL: u })).length, 1); assert.ok(urls.includes('https://cherishhomesrealty.com'));
});
test('no email leaves without passing through the label', () => {
  for (const [file, send] of [['auth.js', /subject: labelTitle\(env, subject\)/], ['newsletter.js', /labelMessage\(env, body\)/], ['assumable-automation.js', /subject: labelTitle\(env, subject\)/], ['push.js', /title: labelTitle\(env, msg\.title\)/]]) assert.match(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), send, file);
});
