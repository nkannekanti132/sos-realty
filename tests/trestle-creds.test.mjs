import test from 'node:test';
import assert from 'node:assert/strict';
import { feedConfigured, scanConfigured, scanCreds } from '../assumable-automation.js';

test('scan uses the VOW pair when both VOW secrets are set, otherwise IDX', () => {
  const idx = { TRESTLE_CLIENT_ID: 'idx-id', TRESTLE_CLIENT_SECRET: 'idx-secret' };
  assert.equal(feedConfigured(idx), true);
  assert.equal(scanConfigured(idx), true);
  assert.equal(scanCreds(idx).source, 'idx');
  assert.equal(scanCreds(idx).clientId, 'idx-id');

  const both = { ...idx, TRESTLE_VOW_CLIENT_ID: 'vow-id', TRESTLE_VOW_CLIENT_SECRET: 'vow-secret' };
  assert.equal(feedConfigured(both), true);
  assert.equal(scanCreds(both).source, 'vow');
  assert.equal(scanCreds(both).clientId, 'vow-id');
  assert.equal(scanCreds(both).clientSecret, 'vow-secret');

  const vowOnly = { TRESTLE_VOW_CLIENT_ID: 'vow-id', TRESTLE_VOW_CLIENT_SECRET: 'vow-secret' };
  assert.equal(feedConfigured(vowOnly), false);
  assert.equal(scanConfigured(vowOnly), true);
  assert.equal(scanCreds(vowOnly).source, 'vow');

  const incompleteVow = { ...idx, TRESTLE_VOW_CLIENT_ID: 'vow-id' };
  assert.equal(scanCreds(incompleteVow).source, 'idx');
});
