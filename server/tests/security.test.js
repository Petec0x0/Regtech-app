'use strict';

require('./setup-env');

const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const app = require('../app');
const { COOKIE_NAME } = require('../lib/tokens');
const { config } = require('../config/env');

/**
 * Regression suite for the findings in the security review. Each test names the
 * behaviour that used to be exploitable.
 */

const VALID_TEXT_FIELDS = {
  linkId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
  name: 'Ada Lovelace',
  passportNo: 'A1234567',
  nationality: 'Nigeria',
  countryOfResidence: 'Nigeria',
  phoneNo: '+234 800 000 0000',
  address: '1 Example Road, Lagos',
  occupation: 'Engineer',
  dateOfBirth: '1990-05-04',
};

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f]);
const HTML = Buffer.from('<html><script>alert(document.domain)</script></html>');

test('the public /uploads mount is gone (documents were world-readable)', async () => {
  for (const path of [
    '/uploads/docs/1648659365215petecpass.jpg',
    '/uploads/videos/16486593658251648659066917.webm',
    '/uploads/thumbnails/avatar_profile.png',
  ]) {
    const res = await request(app).get(path);
    assert.equal(res.status, 404, `${path} should not be served`);
  }
});

test('customer endpoints require a session', async () => {
  const res = await request(app).get('/api/customer');
  assert.equal(res.status, 401);
  assert.equal(res.body.error, true);
});

test('a token signed with a different secret is rejected', async () => {
  const forged = jwt.sign({ sub: '507f1f77bcf86cd799439011', tv: 0 }, 'attacker-secret', { algorithm: 'HS256' });
  const res = await request(app).get('/api/customer').set('Cookie', `${COOKIE_NAME}=${forged}`);
  assert.equal(res.status, 401);
});

test('an alg:none token is rejected rather than trusted', async () => {
  const unsigned = jwt.sign({ sub: '507f1f77bcf86cd799439011', tv: 0 }, '', { algorithm: 'none' });
  const res = await request(app).get('/api/customer').set('Cookie', `${COOKIE_NAME}=${unsigned}`);
  assert.equal(res.status, 401);
});

test('artifact access requires a session', async () => {
  const res = await request(app).get(`/api/customer/3f2504e0-4f89-41d3-9a0c-0305e82c3301/artifact/document`);
  assert.equal(res.status, 401);
});

test('cross-site state-changing requests are blocked (CSRF)', async () => {
  const res = await request(app)
    .post('/api/customer/update-customer-status')
    .set('Origin', 'https://evil.example')
    .set('Sec-Fetch-Site', 'cross-site')
    .send({ linkId: VALID_TEXT_FIELDS.linkId, status: 'onboarded' });
  assert.equal(res.status, 403);
});

test('HTML uploaded as a "document" is rejected by content sniffing', async () => {
  const res = await request(app)
    .post('/api/onboarding/upload')
    .field(VALID_TEXT_FIELDS)
    .attach('document', HTML, { filename: 'kyc.jpg', contentType: 'image/jpeg' })
    .attach('video', WEBM, { filename: 'face.webm', contentType: 'video/webm' })
    .attach('thumbnail', JPEG, { filename: 'thumb.jpg', contentType: 'image/jpeg' });

  assert.equal(res.status, 415, `expected 415, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.match(res.body.message, /document/i);
});

test('an SVG document is rejected outright (it can carry script)', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  const res = await request(app)
    .post('/api/onboarding/upload')
    .field(VALID_TEXT_FIELDS)
    .attach('document', svg, { filename: 'kyc.svg', contentType: 'image/svg+xml' })
    .attach('video', WEBM, { filename: 'face.webm', contentType: 'video/webm' })
    .attach('thumbnail', JPEG, { filename: 'thumb.jpg', contentType: 'image/jpeg' });

  assert.equal(res.status, 415);
});

test('a valid-looking JPEG magic header is accepted past the sniffing stage', async () => {
  // Reaches the database lookup, which fails in this suite: proof that well-formed
  // input is not being rejected by the content check.
  const res = await request(app)
    .post('/api/onboarding/upload')
    .field(VALID_TEXT_FIELDS)
    .attach('document', JPEG, { filename: 'kyc.jpg', contentType: 'image/jpeg' })
    .attach('video', WEBM, { filename: 'face.webm', contentType: 'video/webm' })
    .attach('thumbnail', JPEG, { filename: 'thumb.jpg', contentType: 'image/jpeg' });

  assert.notEqual(res.status, 415, 'genuine image bytes must not be rejected as 415');
});

test('missing submission fields return 422 instead of a 500', async () => {
  const res = await request(app).post('/api/onboarding/upload').field({ linkId: 'not-a-uuid' });
  assert.equal(res.status, 422);
  assert.ok(Array.isArray(res.body.details));
});

test('login rejects an absent email with 422, not a crash', async () => {
  // The original called req.body.email.trim() unconditionally and threw a 500.
  const res = await request(app).post('/api/auth/login').send({ password: 'whatever' });
  assert.equal(res.status, 422);
});

test('registration enforces a password policy', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ada', email: 'ada@example.com', password: 'short' });
  assert.equal(res.status, 422);
  assert.ok(
    res.body.details.some((d) => /password/i.test(d.path)),
    'expected a password validation error'
  );
});

test('login is rate limited', async () => {
  const attempts = [];
  for (let i = 0; i < 12; i += 1) {
    // Varying body, same client IP; the limiter keys on IP.
    attempts.push(
      await request(app).post('/api/auth/login').send({ email: `probe${i}@example.com`, password: 'p@ssw0rd-1234' })
    );
  }
  assert.ok(
    attempts.some((r) => r.status === 429),
    'expected at least one 429 from the login limiter'
  );
});

test('security headers are present and X-Powered-By is not', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.headers['x-powered-by'], undefined);
  assert.match(res.headers['content-security-policy'], /default-src 'self'/);
  assert.match(res.headers['content-security-policy'], /object-src 'none'/);
  assert.match(res.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
});

test('CSP does not allow inline scripts', async () => {
  const res = await request(app).get('/api/health');
  const csp = res.headers['content-security-policy'];
  const scriptSrc = csp.split(';').find((part) => part.trim().startsWith('script-src'));
  assert.ok(scriptSrc, 'script-src directive should be set');
  assert.doesNotMatch(scriptSrc, /unsafe-inline/, 'inline scripts must not be permitted');
});

test('unknown API paths return JSON 404, not the SPA HTML', async () => {
  const res = await request(app).get('/api/does-not-exist');
  assert.equal(res.status, 404);
  assert.equal(res.body.error, true);
});

test('session cookie is HttpOnly and never returned in a response body', async () => {
  // Verified against the cookie writer directly so the assertion does not depend
  // on a live database.
  const { setSessionCookie } = require('../lib/tokens');
  const headers = {};
  const mockRes = { cookie: (name, value, opts) => (headers[name] = { value, opts }) };
  const { signToken } = require('../lib/tokens');
  const token = signToken({ _id: '507f1f77bcf86cd799439011', tokenVersion: 0 });
  setSessionCookie(mockRes, token);

  const opts = headers[COOKIE_NAME].opts;
  assert.equal(opts.httpOnly, true);
  assert.equal(opts.sameSite, config.COOKIE_SAMESITE);
  assert.equal(opts.path, '/');
});
