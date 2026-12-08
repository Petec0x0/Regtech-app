'use strict';

const mongoose = require('mongoose');

/**
 * A KYC applicant.
 *
 * Two things changed structurally from the original schema:
 *
 * 1. Storage references are opaque *keys* rather than filesystem paths. The old
 *    schema stored `uploads/docs/<timestamp><originalname>` and mounted that
 *    directory statically, which made every document world-readable. Keys carry
 *    no path information and are resolved only by the storage layer.
 *
 * 2. `validaition` (sic) was a number the applicant's own browser computed and
 *    sent, and the reviewing agent's UI turned green above 50. It is now split
 *    in two: `clientReported` is kept purely for audit/diagnostics and is never
 *    allowed to mark a record verified, while `verification` is written only by
 *    the server-side check.
 */

const CUSTOMER_STATUSES = ['pending', 'onboarded', 'rejected'];
const VERIFICATION_STATUSES = ['unverified', 'verified', 'failed'];

const verificationSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: VERIFICATION_STATUSES,
      default: 'unverified',
    },
    // Euclidean distance between the document face and the liveness face.
    distance: { type: Number, default: null },
    matchPercentage: { type: Number, default: null },
    // Which method produced the result, so a client-claimed score is visibly
    // distinguishable from an authoritative one.
    method: { type: String, default: null },
    checkedAt: { type: Date, default: null },
  },
  { _id: false }
);

const auditEntrySchema = new mongoose.Schema(
  {
    at: { type: Date, default: Date.now },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    action: { type: String, required: true },
    note: { type: String, default: null },
  },
  { _id: false }
);

const customerSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 200 },
    email: { type: String, trim: true, lowercase: true, maxlength: 320 },

    linkId: {
      type: String,
      required: true,
      unique: true,
      // crypto.randomUUID() value; never derived from Math.random() or a clock.
      match: /^[0-9a-f-]{36}$/,
    },

    client: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },

    status: {
      type: String,
      enum: CUSTOMER_STATUSES,
      default: 'pending',
    },

    // --- Personal data -----------------------------------------------------
    passportNo: { type: String, trim: true, maxlength: 64 },
    nationality: { type: String, trim: true, maxlength: 100 },
    countryOfResidence: { type: String, trim: true, maxlength: 100 },
    phoneNo: { type: String, trim: true, maxlength: 32 },
    address: { type: String, trim: true, maxlength: 500 },
    occupation: { type: String, trim: true, maxlength: 200 },
    dateOfBirth: { type: Date, default: null },

    // --- Storage keys (opaque; never served directly to a browser) ---------
    documentKey: { type: String, default: null },
    videoKey: { type: String, default: null },
    thumbnailKey: { type: String, default: null },
    // Content types recorded at upload time so the streaming route can set a
    // safe, correct header instead of trusting the client's.
    documentType: { type: String, default: null },
    videoType: { type: String, default: null },

    submittedAt: { type: Date, default: null },

    // --- Verification ------------------------------------------------------
    verification: { type: verificationSchema, default: () => ({}) },
    // What the applicant's browser claimed. Audit only; never authoritative.
    clientReported: { type: Number, default: null },

    audit: { type: [auditEntrySchema], default: [] },

    // Soft retention deadline for personal data.
    retentionDueAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        // Keys are internal identifiers; the browser uses the /artifact route.
        // Booleans replace them so the UI can tell "nothing uploaded yet" from a
        // request that would 404.
        ret.hasThumbnail = Boolean(ret.thumbnailKey);
        ret.hasDocument = Boolean(ret.documentKey);
        ret.hasVideo = Boolean(ret.videoKey);
        delete ret.documentKey;
        delete ret.videoKey;
        delete ret.thumbnailKey;
        delete ret.client;
        return ret;
      },
    },
  }
);

module.exports = mongoose.model('Customer', customerSchema);
module.exports.CUSTOMER_STATUSES = CUSTOMER_STATUSES;
module.exports.VERIFICATION_STATUSES = VERIFICATION_STATUSES;
