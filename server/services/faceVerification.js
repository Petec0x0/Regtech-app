'use strict';

const { config } = require('../config/env');

/**
 * Face verification.
 *
 * The original flow compared the document face against the liveness face *in the
 * applicant's browser*, turned that into a percentage, POSTed it as `validaition`,
 * and stored whatever arrived. The reviewing agent's table then rendered it green
 * above 50. A applicant could submit `validaition=100` without uploading anything
 * resembling their own face and be walked past the human check.
 *
 * The fix separates two concerns:
 *
 *   - the *decision* (what distance counts as a match, what status a record gets)
 *     now lives entirely here, on the server, and is unit-testable; and
 *   - the *embedding extraction* that produces a distance requires a model
 *     runtime, which is a pluggable provider.
 *
 * `verify()` returns `unverified` unless a server-side provider actually produced
 * a distance. When no provider is configured, records stay unverified and the UI
 * says so — a claimed score can no longer be mistaken for a passed check.
 *
 * To make verification authoritative, implement a provider that returns a
 * euclidean distance for two images (see HttpFaceVerifyProvider). Running the
 * embedding model in-process was not possible here: @tensorflow/tfjs-node has no
 * prebuilt binary for this Node version and its native build fails, so the model
 * belongs in a separate worker the API calls over HTTP or a job queue.
 */

const MAX_DISTANCE = config.FACE_MATCH_MAX_DISTANCE;

/** Pure decision logic: distance in, verdict out. */
function evaluateDistance(distance) {
  if (typeof distance !== 'number' || Number.isNaN(distance)) {
    return { status: 'unverified', distance: null, matchPercentage: null, method: null };
  }
  const matched = distance <= MAX_DISTANCE;
  return {
    status: matched ? 'verified' : 'failed',
    distance,
    matchPercentage: Math.max(0, Math.min(100, Math.round(100 - distance * 100))),
    method: 'server:face-embeddings',
  };
}

/**
 * Provider that delegates to an external verification service.
 * Configured via FACE_VERIFY_URL; the API token via FACE_VERIFY_TOKEN.
 */
const HttpFaceVerifyProvider = {
  isConfigured() {
    return Boolean(process.env.FACE_VERIFY_URL);
  },
  async getDistance({ documentBuffer, videoFrameBuffer }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const form = new FormData();
      form.append('document', new Blob([documentBuffer]), 'document');
      form.append('frame', new Blob([videoFrameBuffer]), 'frame');
      const res = await fetch(process.env.FACE_VERIFY_URL, {
        method: 'POST',
        body: form,
        headers: process.env.FACE_VERIFY_TOKEN ? { Authorization: `Bearer ${process.env.FACE_VERIFY_TOKEN}` } : {},
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Verification provider responded ${res.status}`);
      const json = await res.json();
      if (typeof json.distance !== 'number') throw new Error('Verification provider returned no distance');
      return json.distance;
    } finally {
      clearTimeout(timer);
    }
  },
};

/**
 * Runs the server-side verification for a submission.
 * Never throws for "no provider" — that is an ordinary, expected state.
 */
async function verify({ documentBuffer, videoFrameBuffer, provider = HttpFaceVerifyProvider } = {}) {
  if (!provider.isConfigured()) {
    return {
      status: 'unverified',
      distance: null,
      matchPercentage: null,
      method: null,
      reason: config.REQUIRE_SERVER_SIDE_VERIFICATION
        ? 'No server-side verification provider configured; manual review required'
        : 'Verification disabled',
    };
  }

  if (!documentBuffer || !videoFrameBuffer) {
    return { status: 'unverified', distance: null, matchPercentage: null, method: null, reason: 'Missing artifacts to compare' };
  }

  try {
    const distance = await provider.getDistance({ documentBuffer, videoFrameBuffer });
    return { ...evaluateDistance(distance), reason: null };
  } catch (err) {
    // A provider failure must not silently become a pass.
    console.error(`face verification failed: ${err.message}`);
    return {
      status: 'unverified',
      distance: null,
      matchPercentage: null,
      method: null,
      reason: `Verification provider error: ${err.message}`,
    };
  }
}

module.exports = { verify, evaluateDistance, HttpFaceVerifyProvider, MAX_DISTANCE };
