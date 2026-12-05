'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../functions/auth-core');

test('NIS normalization and validation reject malformed identifiers', () => {
  assert.equal(auth.normalizeNis(' 2026001 '), '2026001');
  assert.equal(auth.validNis('2026001'), true);
  assert.equal(auth.validNis(' 2026001 '), true);
  assert.equal(auth.validNis(''), false);
  assert.equal(auth.validNis('nis wali/../../other'), false);
  assert.equal(auth.validNis(2026001), false);
});

test('teacher code normalization and validation are strict', () => {\n  assert.equal(auth.normalizeTeacherCode(' gr01 '), 'GR01');\n  assert.equal(auth.validTeacherCode('GR01'), true);\n  assert.equal(auth.validTeacherCode('GR-02'), true);\n  assert.equal(auth.validTeacherCode(''), false);\n  assert.equal(auth.validTeacherCode('GR 01'), false);\n  assert.equal(auth.validTeacherCode('../GR01'), false);\n});\n\ntest('PIN validation accepts legacy four-digit PINs and bounded numeric PINs', () => {
  assert.equal(auth.validPin('1122'), true);
  assert.equal(auth.validPin('123456'), true);
  assert.equal(auth.validPin('123456789012'), true);
  assert.equal(auth.validPin('123'), false);
  assert.equal(auth.validPin('1234567890123'), false);
  assert.equal(auth.validPin('12ab'), false);
  assert.equal(auth.validPin(1122), false);
});

test('PIN hash uses per-record salt and verifies with timing-safe hex comparison', async () => {
  const first = await auth.derivePinHash('1122', 'salt-for-student-a');
  const same = await auth.derivePinHash('1122', 'salt-for-student-a');
  const otherSalt = await auth.derivePinHash('1122', 'salt-for-student-b');
  assert.equal(first, same);
  assert.notEqual(first, otherSalt);
  assert.equal(auth.safeEqualHex(first, same), true);
  assert.equal(auth.safeEqualHex(first, otherSalt), false);
  assert.equal(auth.safeEqualHex('not-hex', first), false);
});

test('rate-limit key is deterministic but secret-dependent and does not expose raw NIS', () => {
  const a = auth.rateLimitKey('2026001', '127.0.0.1', 'test-secret-a');
  const same = auth.rateLimitKey(' 2026001 ', '127.0.0.1', 'test-secret-a');
  const otherSecret = auth.rateLimitKey('2026001', '127.0.0.1', 'test-secret-b');
  assert.equal(a, same);
  assert.notEqual(a, otherSecret);
  assert.equal(a.includes('2026001'), false);
  assert.throws(() => auth.rateLimitKey('2026001', '127.0.0.1', ''), /not configured/);
});

test('failed login counter blocks at threshold and resets after its window', () => {
  const now = 100000;
  let state = null;
  for (let i = 0; i < auth.MAX_FAILURES; i++) {
    state = auth.nextRateLimitState(state, now);
  }
  assert.equal(state.failures, 8);
  assert.equal(auth.isBlocked(state, now), true);
  assert.equal(auth.isBlocked(state, now + auth.WINDOW_MS), false);
  const reset = auth.nextRateLimitState(state, now + auth.WINDOW_MS);
  assert.equal(reset.failures, 1);
  assert.equal(reset.blockedUntil, 0);
});
