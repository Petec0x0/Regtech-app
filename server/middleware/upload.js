'use strict';

const multer = require('multer');
const { config } = require('../config/env');
const { isAllowedMime } = require('../lib/storage');

/**
 * Upload handling for the onboarding form.
 *
 * The original `multer({ storage })` call set neither `limits` nor `fileFilter`:
 * any file type was accepted with no size ceiling and written to a
 * browser-reachable directory. Files are now buffered, bounded, cheaply filtered
 * here, and byte-verified before they are written anywhere durable.
 */

const FIELDS = Object.freeze([
  { name: 'document', maxCount: 1 },
  { name: 'video', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 },
]);

// Generous enough for a real scan and a short clip, small enough to be safe.
const PER_FILE_LIMIT = Math.min(config.MAX_UPLOAD_BYTES, 25 * 1024 * 1024);
const TOTAL_LIMIT = PER_FILE_LIMIT * 3;

const cheapFilter = (_req, file, cb) => {
  // Extension is not authoritative, but rejecting obviously wrong names early
  // avoids buffering uploads that can never be accepted.
  if (!isAllowedMime(file.mimetype)) {
    return cb(Object.assign(new Error('Unsupported file type'), { status: 415, expose: true }));
  }
  cb(null, true);
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 3,
    fileSize: PER_FILE_LIMIT,
    fields: 40,
    fieldSize: 64 * 1024,
  },
  fileFilter: cheapFilter,
});

const kycUpload = upload.fields(FIELDS);

/** Aggregate size guard across all accepted parts. */
function enforceTotalSize(req, _res, next) {
  const files = Object.values(req.files || {});
  const total = files.reduce((sum, list) => sum + (list?.[0]?.size || 0), 0);
  if (total > TOTAL_LIMIT) {
    return next(Object.assign(new Error('Combined upload size exceeds the limit'), { status: 413, expose: true }));
  }
  next();
}

module.exports = { kycUpload, enforceTotalSize, PER_FILE_LIMIT, TOTAL_LIMIT };
