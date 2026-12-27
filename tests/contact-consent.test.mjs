import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* The server refuses contact messages without the consent box (Dec 26, 2026), so the home page form must have it. */
test('the home page contact form has the required consent box', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const form = (html.match(/<form[^>]*id="contactForm"[\s\S]*?<\/form>/) || [])[0];
  assert.ok(form, 'the form is on the page');
  const box = (form.match(/<input[^>]*name="contactConsent"[^>]*>/) || [])[0] || '';
  assert.match(box, /type="checkbox"/); assert.match(box, /required/); assert.doesNotMatch(box, /checked/, 'never ticked in advance');
  assert.doesNotMatch(form, /no message is sent/i);
});
