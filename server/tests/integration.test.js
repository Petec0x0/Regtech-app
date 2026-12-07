'use strict';

require('./setup-env');

// This suite authenticates repeatedly, and every request appears to come from one
// IP under supertest, so the production login ceiling (5 per 15 minutes) would
// exhaust partway through and produce confusing failures. security.test.js keeps
// the real defaults and asserts that the limiter actually fires.
process.env.LOGIN_RATE_LIMIT = '1000';
process.env.AUTH_RATE_LIMIT = '1000';
process.env.ONBOARDING_RATE_LIMIT = '200';
process.env.GENERAL_RATE_LIMIT = '2000';

const test = require('node:test');
const { after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const mongoose = require('mongoose');

const { User, Customer } = require('../models');

/**
 * End-to-end tests against a real MongoDB.
 *
 * These cover the behaviour that only exists once the database is involved:
 * ownership scoping, the unique-email index that replaces the racy registration
 * check, token revocation, and the rule that an unverified applicant cannot be
 * approved. Every test skips itself with a reason if the in-memory MongoDB
 * binary is unavailable, so the suite still passes on a machine that cannot
 * download it. Set DB_HOST to a real server to run them there instead.
 */

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const WEBM = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f]);

let database = null;
let memoryServer = null;
let skipReason = null;

async function startDatabase() {
  if (database) return database;
  if (skipReason) return null;
  try {
    // Deliberately NOT DB_HOST. These tests delete documents, so they must never
    // run against the application database by accident; they use an explicit
    // TEST_DB_URL or the in-memory server.
    const configured = process.env.TEST_DB_URL;
    if (configured && configured === process.env.DB_HOST) {
      throw new Error('TEST_DB_URL must not point at the application database');
    }

    const uri = configured || (await createMemoryServer());
    mongoose.set('bufferCommands', true);
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });

    await Customer.deleteMany({});
    await User.deleteMany({});
    // Indexes (including the unique one on email) must exist before the tests that
    // depend on them.
    await Promise.all([User.createIndexes(), Customer.createIndexes()]);

    database = mongoose.connection;
    return database;
  } catch (err) {
    skipReason = `no MongoDB available (${err.message})`;
    return null;
  }
}

async function createMemoryServer() {
  const { MongoMemoryServer } = require('mongodb-memory-server');
  memoryServer = await MongoMemoryServer.create({ binary: { version: '7.0.14' } });
  return memoryServer.getUri('regtech-test');
}

async function authenticatedAgent({ email = 'agent@example.com', name = 'Test Agent' } = {}) {
  const app = require('../app');
  await request(app).post('/api/auth/register').send({ name, email, password: 'correct-horse-battery' });
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password: 'correct-horse-battery' });
  return agent;
}

const onboardingFields = (linkId) => ({
  linkId,
  name: 'Ada Lovelace',
  passportNo: 'A1234567',
  nationality: 'Nigeria',
  countryOfResidence: 'Nigeria',
  phoneNo: '+2348000000000',
  address: '1 Example Road, Lagos',
  occupation: 'Engineer',
  dateOfBirth: '1990-05-04',
});

test('duplicate email is refused by the unique index', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');

  const first = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ada', email: 'dup@example.com', password: 'correct-horse-battery' });
  assert.equal(first.status, 201);

  const second = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ada Again', email: 'dup@example.com', password: 'correct-horse-battery' });
  assert.equal(second.status, 409);
});

test('concurrent signups for one email cannot both succeed', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');

  // The original did findOne then create, so two simultaneous requests could both
  // pass the existence check and produce two accounts for one address.
  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      request(app).post('/api/auth/register').send({ name: 'Race', email: 'race@example.com', password: 'correct-horse-battery' })
    )
  );

  const created = responses.filter((r) => r.status === 201).length;
  assert.equal(created, 1, `expected exactly one account, got ${created}`);
  assert.equal(await User.countDocuments({ email: 'race@example.com' }), 1);
});

test('a login response never contains the session token', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');

  await request(app).post('/api/auth/register').send({ name: 'Ada', email: 'token@example.com', password: 'correct-horse-battery' });
  const res = await request(app).post('/api/auth/login').send({ email: 'token@example.com', password: 'correct-horse-battery' });

  assert.equal(res.status, 200);
  assert.equal(res.body.token, undefined, 'the token must not be returned in the body');
  assert.ok(res.headers['set-cookie']?.[0].includes('HttpOnly'), 'session cookie must be HttpOnly');
  assert.ok(!JSON.stringify(res.body).includes(res.headers['set-cookie'][0].split('=')[1]));
});

test('one agent cannot read another agent’s customers', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');

  const alice = await authenticatedAgent({ email: 'alice@example.com', name: 'Alice' });
  const bob = await authenticatedAgent({ email: 'bob@example.com', name: 'Bob' });

  const invite = await alice.post('/api/customer/onboard-customer').send({ name: 'Customer A', email: 'a@customer.example' });
  assert.equal(invite.status, 201);
  const { linkId } = invite.body.data;

  const aliceList = await alice.get('/api/customer');
  assert.equal(aliceList.body.data.length, 1);

  // Bob's list must not contain Alice's applicant.
  const bobList = await bob.get('/api/customer');
  assert.equal(bobList.body.data.length, 0);

  // And direct access by linkId must 404 rather than leak the record.
  const bobDirect = await bob.get(`/api/customer/${linkId}`);
  assert.equal(bobDirect.status, 404);

  const aliceDirect = await alice.get(`/api/customer/${linkId}`);
  assert.equal(aliceDirect.status, 200);
});

test('the invitation link is an opaque UUID pointing at APP_ORIGIN', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');
  const agent = await authenticatedAgent({ email: 'link@example.com' });

  const res = await agent.post('/api/customer/onboard-customer').send({ name: 'C', email: 'c@customer.example' });
  const { linkId, onboardingUrl } = res.body.data;

  assert.match(linkId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, 'must be a v4 UUID');
  assert.ok(!String(linkId).includes(String(Date.now()).slice(0, 8)), 'must not embed the current clock');
  assert.ok(onboardingUrl.startsWith('http://localhost:5173'), 'link must use the configured APP_ORIGIN');
  assert.ok(!onboardingUrl.includes('127.0.0.1'), 'link must not be hardcoded to localhost');
});

test('artifacts cannot be read anonymously or by a non-owner', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');

  const owner = await authenticatedAgent({ email: 'owner@example.com' });
  const other = await authenticatedAgent({ email: 'other@example.com' });

  const invite = await owner.post('/api/customer/onboard-customer').send({ name: 'C', email: 'd@customer.example' });
  const { linkId } = invite.body.data;

  const anonymous = await request(app).get(`/api/customer/${linkId}/artifact/document`);
  assert.equal(anonymous.status, 401);

  const crossTenant = await other.get(`/api/customer/${linkId}/artifact/document`);
  assert.equal(crossTenant.status, 404);

  // Nothing uploaded yet, so even the owner gets a 404 rather than a server error.
  const missing = await owner.get(`/api/customer/${linkId}/artifact/document`);
  assert.equal(missing.status, 404);
});

test('a self-reported match score cannot make an applicant verified or onboardable', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');

  const owner = await authenticatedAgent({ email: 'gate@example.com' });
  const invite = await owner.post('/api/customer/onboard-customer').send({ name: 'C', email: 'e@customer.example' });
  const { linkId } = invite.body.data;

  // The attack from the review: submit a perfect score from the browser.
  const submit = await request(app)
    .post('/api/onboarding/upload')
    .field(onboardingFields(linkId))
    .field('clientMatchPercentage', '100')
    .attach('document', JPEG, { filename: 'kyc.jpg', contentType: 'image/jpeg' })
    .attach('video', WEBM, { filename: 'face.webm', contentType: 'video/webm' })
    .attach('thumbnail', JPEG, { filename: 'thumb.jpg', contentType: 'image/jpeg' });

  assert.equal(submit.status, 201, JSON.stringify(submit.body));
  assert.equal(submit.body.data.verification, 'unverified');

  const record = await Customer.findOne({ linkId });
  assert.equal(record.verification.status, 'unverified');
  assert.equal(record.clientReported, 100, 'the claim is retained for audit only');

  // So approval must be refused.
  const approve = await owner.post('/api/customer/update-customer-status').send({ linkId, status: 'onboarded' });
  assert.equal(approve.status, 422);
  assert.match(approve.body.message, /not passed server-side verification/i);

  // Rejection is still permitted, which is the safe direction.
  const reject = await owner.post('/api/customer/update-customer-status').send({ linkId, status: 'rejected' });
  assert.equal(reject.status, 200);
  assert.equal(reject.body.data.status, 'rejected');
});

test('status values outside the allowlist are refused', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');
  const owner = await authenticatedAgent({ email: 'allow@example.com' });
  const invite = await owner.post('/api/customer/onboard-customer').send({ name: 'C', email: 'f@customer.example' });

  const res = await owner
    .post('/api/customer/update-customer-status')
    .send({ linkId: invite.body.data.linkId, status: 'superuser' });

  assert.equal(res.status, 422);
});

test('bumping tokenVersion invalidates an issued session', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');

  const agent = await authenticatedAgent({ email: 'revoke@example.com' });
  assert.equal((await agent.get('/api/auth/me')).status, 200);

  await User.updateOne({ email: 'revoke@example.com' }, { $inc: { tokenVersion: 1 } });

  const after = await agent.get('/api/auth/me');
  assert.equal(after.status, 401);
  assert.match(after.body.message, /revoked/i);
});

test('uploaded artifacts are stored outside the web root under a random key', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');
  const storage = require('../lib/storage');
  const fs = require('node:fs');

  const owner = await authenticatedAgent({ email: 'store@example.com' });
  const invite = await owner.post('/api/customer/onboard-customer').send({ name: 'C', email: 'g@customer.example' });
  const { linkId } = invite.body.data;

  const countStored = () =>
    Object.values(storage.CATEGORIES).reduce((total, category) => {
      try {
        return total + fs.readdirSync(require('node:path').join(storage.STORAGE_DIR, category)).length;
      } catch {
        return total;
      }
    }, 0);

  const before = countStored();
  await request(app)
    .post('/api/onboarding/upload')
    .field(onboardingFields(linkId))
    .attach('document', JPEG, { filename: '../../evil.jpg', contentType: 'image/jpeg' })
    .attach('video', WEBM, { filename: 'face.webm', contentType: 'video/webm' })
    .attach('thumbnail', PNG, { filename: 'thumb.png', contentType: 'image/png' });

  const record = await Customer.findOne({ linkId });
  assert.match(record.documentKey, /^documents\/[0-9a-f-]{36}\.jpg$/);

  const absolute = storage.resolveKey(record.documentKey);
  assert.ok(absolute.startsWith(storage.STORAGE_DIR));
  assert.ok(fs.existsSync(absolute));
  assert.ok(!absolute.includes('evil'), 'the client filename must not reach disk');

  // Exactly three files appear: a submission must not orphan copies of its own input.
  assert.equal(countStored() - before, 3, 'a submission must write exactly three artifacts');
});

/**
 * Each stored key must point at the bytes that were uploaded for it. A duplicated
 * `videos` entry in the controller's Promise.all silently made `thumbnailKey` refer
 * to the liveness video, so the agent list served `video/webm` into an `<img>` and
 * rendered nothing. Asserting only `documentKey` let it ship.
 */
test('each artifact key holds its own file, category and extension', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');
  const storage = require('../lib/storage');
  const fs = require('node:fs');

  const owner = await authenticatedAgent({ email: 'keying@example.com' });
  const invite = await owner.post('/api/customer/onboard-customer').send({ name: 'K', email: 'k@customer.example' });
  const { linkId } = invite.body.data;

  const res = await request(app)
    .post('/api/onboarding/upload')
    .field(onboardingFields(linkId))
    .attach('document', JPEG, { filename: 'passport.jpg', contentType: 'image/jpeg' })
    .attach('video', WEBM, { filename: 'face.webm', contentType: 'video/webm' })
    .attach('thumbnail', PNG, { filename: 'face.png', contentType: 'image/png' });
  assert.equal(res.status, 201);

  const record = await Customer.findOne({ linkId });
  const keys = [record.documentKey, record.videoKey, record.thumbnailKey];
  assert.equal(new Set(keys).size, 3, `artifact keys must be distinct, got ${keys.join(', ')}`);

  const expected = [
    ['documents', '.jpg', JPEG],
    ['videos', '.webm', WEBM],
    ['thumbnails', '.png', PNG],
  ];
  for (const [index, [category, extension, source]] of expected.entries()) {
    const key = keys[index];
    assert.ok(key.startsWith(`${category}/`), `${key} must live under ${category}/`);
    assert.ok(key.endsWith(extension), `${key} must carry the ${extension} extension`);
    assert.ok(Buffer.compare(fs.readFileSync(storage.resolveKey(key)), source) === 0, `${key} must hold the ${category} bytes`);
  }

  // And the artifact route agrees, on the wire, with what the model says.
  for (const [kind, type] of [['document', 'image/jpeg'], ['video', 'video/webm'], ['thumbnail', 'image/png']]) {
    const art = await owner.get(`/api/customer/${linkId}/artifact/${kind}`);
    assert.equal(art.status, 200);
    assert.equal(art.headers['content-type'], type);
  }
});

test('the owning agent can stream a stored artifact', async (t) => {
  if (!(await startDatabase())) return t.skip(skipReason);
  const app = require('../app');

  const owner = await authenticatedAgent({ email: 'stream@example.com' });
  const invite = await owner.post('/api/customer/onboard-customer').send({ name: 'C', email: 'h@customer.example' });
  const { linkId } = invite.body.data;

  await request(app)
    .post('/api/onboarding/upload')
    .field(onboardingFields(linkId))
    .attach('document', JPEG, { filename: 'kyc.jpg', contentType: 'image/jpeg' })
    .attach('video', WEBM, { filename: 'face.webm', contentType: 'video/webm' })
    .attach('thumbnail', JPEG, { filename: 'thumb.jpg', contentType: 'image/jpeg' });

  const res = await owner.get(`/api/customer/${linkId}/artifact/document`);
  assert.equal(res.status, 200);
  assert.equal(res.headers['content-type'], 'image/jpeg');
  assert.match(res.headers['cache-control'], /no-store/);
  assert.equal(res.body.length, JPEG.length);
});

after(async () => {
  if (mongoose.connection.readyState === 1) await mongoose.connection.close();
  if (memoryServer) await memoryServer.stop();
});
