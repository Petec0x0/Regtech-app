'use strict';

require('./setup-env');

const test = require('node:test');
const assert = require('node:assert/strict');

const { sniffMime, isAcceptedUpload } = require('../lib/fileType');
const storage = require('../lib/storage');
const { evaluateDistance, verify, MAX_DISTANCE } = require('../services/faceVerification');
const onboardEmail = require('../views/onboardEmail');
const { signToken, verifyToken } = require('../lib/tokens');

// --- Content sniffing ------------------------------------------------------

test('sniffMime identifies real file signatures', () => {
  assert.equal(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 0, 0, 0, 0, 0, 0, 0])), 'image/jpeg');
  assert.equal(sniffMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])), 'image/png');
  assert.equal(sniffMime(Buffer.from('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ', 'binary')), 'image/webp');
  assert.equal(sniffMime(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])), 'video/webm');
  assert.equal(sniffMime(Buffer.from('\0\0\0 ftypisom\u0000\u0000\u0002\u0000', 'binary')), 'video/mp4');
});

test('sniffMime returns null for executable or markup payloads', () => {
  assert.equal(sniffMime(Buffer.from('<html><script>alert(1)</script></html>')), null);
  assert.equal(sniffMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')), null);
  assert.equal(sniffMime(Buffer.from('#!/bin/sh\nrm -rf /\n')), null);
});

test('isAcceptedUpload rejects a type mismatch between header and bytes', () => {
  const html = Buffer.from('<html></html>');
  const result = isAcceptedUpload(html, 'image/jpeg');
  assert.equal(result.ok, false);
  assert.match(result.reason, /Unrecognised/);
});

test('isAcceptedUpload accepts matching bytes and header', () => {
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const result = isAcceptedUpload(jpeg, 'image/jpeg');
  assert.equal(result.ok, true);
  assert.equal(result.mimetype, 'image/jpeg');
});

// --- Storage keys ----------------------------------------------------------

test('resolveKey rejects traversal and malformed keys', () => {
  const bad = [
    '../../../etc/passwd',
    '../../package.json',
    'documents/../../server.js',
    'documents/../videos/x.jpg',
    'secrets/00000000-0000-4000-8000-000000000000.jpg',
    'documents/not-a-uuid.jpg',
    'documents/00000000-0000-4000-8000-000000000000.html',
    'documents/00000000-0000-4000-8000-000000000000.jpg/../../etc/passwd',
    '',
    null,
    42,
  ];
  for (const key of bad) {
    assert.throws(() => storage.resolveKey(key), `should have rejected ${JSON.stringify(key)}`);
  }
});

test('resolveKey accepts a well-formed key and stays inside the storage root', () => {
  const key = 'documents/00000000-0000-4000-8000-000000000000.jpg';
  const absolute = storage.resolveKey(key);
  assert.ok(absolute.startsWith(storage.STORAGE_DIR));
});

test('artifact responses forbid caching and re-sniffing', () => {
  const key = 'documents/00000000-0000-4000-8000-000000000000.jpg';

  const inline = storage.responseHeaders(key);
  assert.equal(inline['Content-Type'], 'image/jpeg');
  assert.equal(inline['Content-Disposition'], 'inline');
  assert.match(inline['Cache-Control'], /no-store/);
  assert.equal(inline['X-Content-Type-Options'], 'nosniff');
  assert.equal(inline['Cross-Origin-Resource-Policy'], 'same-origin');

  assert.equal(storage.responseHeaders(key, { download: true })['Content-Disposition'], 'attachment');
});

test('a scriptable extension can never produce response headers', () => {
  // The key shape check rejects .html/.svg, so nothing renderable can be stored
  // even if a record were tampered with directly in the database.
  assert.throws(() => storage.responseHeaders('documents/00000000-0000-4000-8000-000000000000.html'));
  assert.throws(() => storage.responseHeaders('documents/00000000-0000-4000-8000-000000000000.svg'));
});

// --- Face verification -----------------------------------------------------

test('the match decision uses the server threshold, not a client number', () => {
  assert.equal(evaluateDistance(0.2).status, 'verified');
  assert.equal(evaluateDistance(MAX_DISTANCE).status, 'verified');
  assert.equal(evaluateDistance(MAX_DISTANCE + 0.01).status, 'failed');
  assert.equal(evaluateDistance(1.4).status, 'failed');
});

test('a non-numeric distance can never produce a verified status', () => {
  for (const value of [undefined, null, NaN, '100', {}, true]) {
    assert.notEqual(evaluateDistance(value).status, 'verified');
  }
});

test('with no provider configured, verification is unverified — never a pass', async () => {
  // This is the core regression: an applicant used to POST a percentage and have
  // it stored as the verification result.
  const result = await verify({ documentBuffer: Buffer.from('x'), videoFrameBuffer: Buffer.from('y') });
  assert.equal(result.status, 'unverified');
  assert.equal(result.matchPercentage, null);
  assert.match(result.reason, /manual review required|not configured/i);
});

test('a failing provider does not silently become a pass', async () => {
  const result = await verify({
    documentBuffer: Buffer.from('x'),
    videoFrameBuffer: Buffer.from('y'),
    provider: { isConfigured: () => true, getDistance: async () => { throw new Error('provider down'); } },
  });
  assert.equal(result.status, 'unverified');
  assert.match(result.reason, /provider error/);
});

test('a configured provider producing a small distance verifies the applicant', async () => {
  const result = await verify({
    documentBuffer: Buffer.from('x'),
    videoFrameBuffer: Buffer.from('y'),
    provider: { isConfigured: () => true, getDistance: async () => 0.1 },
  });
  assert.equal(result.status, 'verified');
  assert.equal(result.matchPercentage, 90);
});

// --- Email rendering -------------------------------------------------------

test('a hostile display name cannot inject HTML into the invitation', () => {
  const html = onboardEmail({
    clientName: '<img src=x onerror=alert(document.cookie)>',
    onboardingUrl: 'http://localhost:5173/live-onboarding/3f2504e0-4f89-41d3-9a0c-0305e82c3301',
  });
  assert.ok(!html.includes('<img src=x onerror'), 'raw injection must be escaped');
  assert.ok(html.includes('&lt;img src=x onerror'), 'expected escaped output');
});

test('a javascript: onboarding URL is not turned into a link', () => {
  const html = onboardEmail({ clientName: 'Ada', onboardingUrl: 'javascript:alert(1)' });
  assert.ok(!html.includes('href=" javascript:'), 'javascript: URL must be neutralised');
  assert.ok(!/href="\s*javascript:/i.test(html));
});

// --- Tokens ----------------------------------------------------------------

test('a signed token round-trips', () => {
  const token = signToken({ _id: '507f1f77bcf86cd799439011', tokenVersion: 3 });
  const payload = verifyToken(token);
  assert.equal(payload.sub, '507f1f77bcf86cd799439011');
  assert.equal(payload.tv, 3);
});

test('a token tampered with in transit is rejected', () => {
  const token = signToken({ _id: '507f1f77bcf86cd799439011', tokenVersion: 0 });
  const [header, body, sig] = token.split('.');
  const tampered = `${header}.${Buffer.from(JSON.stringify({ sub: 'admin', tv: 0 })).toString('base64url')}.${sig}`;
  assert.throws(() => verifyToken(tampered));
});

test('an expired token is rejected with a clear error', () => {
  const jwt = require('jsonwebtoken');
  const { config } = require('../config/env');
  const expired = jwt.sign({ sub: 'x', tv: 0 }, config.JWT_SECRET, { algorithm: 'HS256', expiresIn: '-1s', issuer: 'regtech' });
  assert.throws(() => verifyToken(expired), /expired/i);
});
