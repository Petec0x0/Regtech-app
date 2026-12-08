'use strict';

const { Customer } = require('../models');
const storage = require('../lib/storage');
const { isAcceptedUpload } = require('../lib/fileType');
const { verify } = require('../services/faceVerification');
const { HttpError } = require('../lib/errors');

/**
 * Self-service onboarding submission.
 *
 * Reached from an emailed link, so it cannot require a session — but it is now
 * scoped, validated, byte-checked and audited, and the biometric claim the browser
 * makes has no authority over the outcome.
 *
 * Previously this route was mounted with no middleware at all, accepted any file
 * type with no size limit, wrote files to a world-readable directory, and stored
 * the applicant's self-computed face-match number as the verification result.
 */
async function submitOnboarding(req, res) {
  // validate() replaces req.body with the parsed result; req.validated carries only
  // query and params, which are read-only in Express 5.
  const linkId = req.body.linkId;

  const files = req.files || {};
  const document = files.document?.[0];
  const video = files.video?.[0];
  const thumbnail = files.thumbnail?.[0];

  if (!document || !video || !thumbnail) {
    throw HttpError.badRequest('A document, a video and a face capture are all required');
  }

  // Trust the bytes, not the multipart headers. An HTML or SVG file used to be
  // accepted here and was later served back as text/html from the app's origin.
  // This runs before any database access so malformed input is rejected as cheaply
  // as possible and never reaches the persistence layer.
  const checked = [];
  for (const [label, file] of [['document', document], ['video', video], ['thumbnail', thumbnail]]) {
    const result = isAcceptedUpload(file.buffer, file.mimetype);
    if (!result.ok) {
      throw HttpError.unsupportedMediaType(`${label}: ${result.reason}`);
    }
    checked.push({ label, file, mimetype: result.mimetype });
  }

  const customer = await Customer.findOne({ linkId });
  if (!customer) throw HttpError.unauthorized('This onboarding link is not valid');
  if (customer.status === 'rejected') throw HttpError.forbidden('This onboarding request was declined');

  // Write outside the web root, under names we mint. Any prior attempt's files
  // are replaced rather than accumulating.
  const previous = [customer.documentKey, customer.videoKey, customer.thumbnailKey];
  // One entry per artifact, in the same order as `checked`. A duplicated videos
  // entry used to sit here, so `savedThumb` received a second copy of the video and
  // the face capture was written and then orphaned: the list thumbnail rendered the
  // WEBM and the browser showed nothing.
  const [savedDoc, savedVideo, savedThumb] = await Promise.all([
    storage.saveBuffer(storage.CATEGORIES.documents, document.buffer, checked[0].mimetype),
    storage.saveBuffer(storage.CATEGORIES.videos, video.buffer, checked[1].mimetype),
    storage.saveBuffer(storage.CATEGORIES.thumbnails, thumbnail.buffer, checked[2].mimetype),
  ]);

  // Server-side verification. Returns `unverified` until a model provider is
  // configured; that is deliberate, and it is what the agent UI must show.
  const verification = await verify({ documentBuffer: document.buffer, videoFrameBuffer: thumbnail.buffer });

  customer.documentKey = savedDoc;
  customer.videoKey = savedVideo;
  customer.thumbnailKey = savedThumb;
  customer.documentType = checked[0].mimetype;
  customer.videoType = checked[1].mimetype;

  customer.passportNo = req.body.passportNo;
  customer.nationality = req.body.nationality;
  customer.countryOfResidence = req.body.countryOfResidence;
  customer.phoneNo = req.body.phoneNo;
  customer.address = req.body.address;
  customer.occupation = req.body.occupation;
  customer.dateOfBirth = req.body.dateOfBirth;
  customer.name = req.body.name;

  // Kept for audit only. Note the deliberate absence of any write to
  // verification.status from this request body.
  customer.clientReported = req.body.clientMatchPercentage ?? null;

  customer.verification = {
    status: verification.status,
    distance: verification.distance,
    matchPercentage: verification.matchPercentage,
    method: verification.method,
    checkedAt: new Date(),
  };

  customer.submittedAt = new Date();
  // Status stays 'pending': submitting is not the same as being approved.
  customer.audit.push({ action: 'submitted', note: verification.reason || null });

  await customer.save();

  await Promise.all(previous.map((key) => storage.removeKey(key)));

  res.status(201).json({
    error: false,
    message: 'Details submitted. Your application is now under review.',
    data: { status: customer.status, verification: customer.verification.status },
  });
}

module.exports = { submitOnboarding };
