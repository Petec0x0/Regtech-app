'use strict';

const crypto = require('node:crypto');
const { Customer } = require('../models');
const { sendMail } = require('../services/mailer');
const storage = require('../lib/storage');
const { config } = require('../config/env');
const { HttpError } = require('../lib/errors');
const onboardEmail = require('../views/onboardEmail');

const ARTIFACT_FIELD = {
  document: 'documentKey',
  video: 'videoKey',
  thumbnail: 'thumbnailKey',
};

/**
 * Invites a customer by emailing a single-use onboarding link.
 *
 * The link id is now `crypto.randomUUID()`. It used to be a hand-rolled UUID
 * built from Math.random() — not cryptographically secure — concatenated with
 * Date.now(), which narrowed the search space to anyone who could guess roughly
 * when the invite went out.
 */
async function onboardCustomer(req, res) {
  const { name, email } = req.body;

  const linkId = crypto.randomUUID();

  const customer = await Customer.create({
    name,
    email,
    linkId,
    client: req.user._id,
    audit: [{ by: req.user._id, action: 'invited' }],
  });

  const onboardingUrl = new URL(`/live-onboarding/${linkId}`, config.APP_ORIGIN).toString();

  // A mail failure must not destroy the invitation, and must not be silently
  // swallowed either — the old code logged to the console and replied "success".
  let emailResult;
  try {
    emailResult = await sendMail({
      to: email,
      subject: `Onboarding request from ${req.user.name}`,
      html: onboardEmail({
        clientName: req.user.name,
        onboardingUrl,
        // Absolute URL: an email client cannot resolve a relative path.
        logoUrl: new URL('/assets/logo.png', config.APP_ORIGIN).toString(),
      }),
    });
  } catch (err) {
    console.error(`onboarding email failed for ${linkId}: ${err.message}`);
    emailResult = { sent: false, reason: err.message };
  }

  await Customer.updateOne(
    { _id: customer._id },
    { $push: { audit: { at: new Date(), by: req.user._id, action: emailResult.sent ? 'email_sent' : 'email_failed', note: emailResult.reason || null } } }
  );

  res.status(201).json({
    error: false,
    message: emailResult.sent ? 'Onboarding link sent' : 'Customer created, but the email could not be delivered',
    data: {
      linkId,
      // Only ever returned to the authenticated inviter, never stored in cleartext
      // anywhere the applicant can read.
      onboardingUrl,
      emailSent: emailResult.sent,
      emailReason: emailResult.reason || null,
    },
  });
}

/**
 * Lists the calling user's customers.
 *
 * Adds pagination and search: the original loaded every row, which for a KYC
 * table holding identity documents is both a performance and an exfiltration
 * surface.
 */
async function getCustomers(req, res) {
  const { status, q, page, limit } = req.validated.query;

  const filter = { client: req.user._id };
  if (status) filter.status = status;
  if (q) {
    // Anchored, escaped regex — an unescaped user string here would allow
    // regex-injection blowup and partial field probing.
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [{ name: new RegExp(safe, 'i') }, { email: new RegExp(safe, 'i') }];
  }

  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Customer.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Customer.countDocuments(filter),
  ]);

  res.json({
    error: false,
    data: items,
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  });
}

async function getOneCustomer(req, res) {
  const { linkId } = req.validated.params;
  const customer = await Customer.findOne({ client: req.user._id, linkId });
  if (!customer) throw HttpError.notFound('Customer not found');
  res.json({ error: false, data: customer });
}

/** Approves or rejects an applicant, with an audit entry naming the approver. */
async function updateCustomerStatus(req, res) {
  const { linkId, status, note } = req.body;

  // The original read `customer.status` on a possibly-null document, so an
  // unknown linkId produced a 500 instead of a 404, and any string at all was
  // accepted as a status.
  const customer = await Customer.findOne({ client: req.user._id, linkId });
  if (!customer) throw HttpError.notFound('Customer not found');

  // An applicant whose identity was never verified server-side must not be
  // markable as onboarded while that requirement is on.
  if (status === 'onboarded' && config.REQUIRE_SERVER_SIDE_VERIFICATION && customer.verification?.status !== 'verified') {
    throw HttpError.unprocessable(
      'This applicant has not passed server-side verification and cannot be onboarded',
      { details: [{ verification: customer.verification?.status || 'unverified' }] }
    );
  }

  customer.status = status;
  customer.audit.push({ at: new Date(), by: req.user._id, action: `status_${status}`, note: note || null });
  await customer.save();

  res.json({ error: false, data: customer });
}

/**
 * Streams a KYC artifact to its owning agent.
 *
 * This replaces the public static mount that previously served every document and
 * biometric video to anyone with a URL. Access requires an authenticated session
 * AND ownership of the customer record.
 */
async function getArtifact(req, res) {
  const { linkId, kind } = req.validated.params;

  const customer = await Customer.findOne({ client: req.user._id, linkId });
  if (!customer) throw HttpError.notFound('Customer not found');

  const key = customer[ARTIFACT_FIELD[kind]];
  if (!key) throw HttpError.notFound('No artifact stored for this field');

  let absolute;
  try {
    absolute = storage.resolveKey(key);
  } catch {
    throw HttpError.notFound('Artifact unavailable');
  }

  res.set(storage.responseHeaders(key, { download: req.query.download === '1' }));

  const { createReadStream } = require('node:fs');
  const stream = createReadStream(absolute);
  stream.on('error', (err) => {
    console.error(`artifact stream failed (${linkId}/${kind}): ${err.message}`);
    if (!res.headersSent) res.status(404).json({ error: true, message: 'Artifact unavailable' });
    else res.destroy();
  });
  stream.pipe(res);
}

module.exports = { onboardCustomer, getCustomers, getOneCustomer, updateCustomerStatus, getArtifact };
