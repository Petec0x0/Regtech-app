'use strict';

/**
 * KYC artifact storage.
 *
 * Replaces `app.use('/uploads', express.static('uploads'))`, which served every
 * identity document and biometric video over an unauthenticated static mount with
 * clock-derived, enumerable filenames.
 *
 * Files are written under STORAGE_DIR (outside any static root) with a random
 * UUID name that contains no user-supplied text. Callers pass around opaque keys
 * of the form `<category>/<uuid>.<ext>`; a key is only ever turned into a path by
 * `resolveKey`, which re-validates containment.
 */

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { STORAGE_DIR } = require('../config/env');

const CATEGORIES = Object.freeze({
  documents: 'documents',
  videos: 'videos',
  thumbnails: 'thumbnails',
});

/** Extension only ever comes from our own allowlist, never from the client. */
const EXTENSION_BY_MIME = Object.freeze({
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/webm': '.webm',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
});

/** MIME types we are willing to accept, mapped to what the browser gets back. */
const SAFE_RESPONSE_TYPE = Object.freeze({
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
});

const KEY_PATTERN = /^(documents|videos|thumbnails)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([a-z0-9]{1,5})$/;

function ensureDirs() {
  for (const category of Object.keys(CATEGORIES)) {
    fs.mkdirSync(path.join(STORAGE_DIR, category), { recursive: true });
  }
}

function isAllowedMime(mimetype) {
  return Object.prototype.hasOwnProperty.call(EXTENSION_BY_MIME, mimetype);
}

/**
 * Stores a multer file buffer under a random name.
 * @returns {Promise<string>} opaque key, e.g. "documents/9f1c...-b2.jpg"
 */
async function saveBuffer(category, buffer, mimetype) {
  if (!CATEGORIES[category]) throw new Error(`Unknown storage category: ${category}`);
  if (!isAllowedMime(mimetype)) throw new Error(`Refusing to store unsupported type: ${mimetype}`);

  const key = `${category}/${crypto.randomUUID()}${EXTENSION_BY_MIME[mimetype]}`;
  const absolute = resolveKey(key);
  await fsp.mkdir(path.dirname(absolute), { recursive: true });
  // 0600: only the service account can read the artifact.
  await fsp.writeFile(absolute, buffer, { mode: 0o600 });
  return key;
}

/**
 * Turns an opaque key into an absolute path, refusing anything that would escape
 * STORAGE_DIR. Defence in depth: keys are minted here, but every read re-checks.
 */
function resolveKey(key) {
  if (typeof key !== 'string') throw new Error('Invalid artifact key');
  const match = KEY_PATTERN.exec(key);
  if (!match) throw new Error('Malformed artifact key');

  // The extension must be one this module would actually mint. Without this, a
  // key ending .html or .svg would pass the UUID shape check and could later be
  // served with a scriptable content type.
  const extension = `.${match[3]}`;
  if (!Object.prototype.hasOwnProperty.call(SAFE_RESPONSE_TYPE, extension)) {
    throw new Error('Artifact key has a disallowed extension');
  }

  const absolute = path.resolve(STORAGE_DIR, key);
  const root = path.resolve(STORAGE_DIR) + path.sep;
  if (!absolute.startsWith(root)) throw new Error('Artifact key escapes storage root');

  return absolute;
}

/**
 * Response headers for an artifact.
 *
 * Inline is safe here precisely because the store can only ever contain types
 * resolved by magic-byte sniffing (JPEG, PNG, WebP, WebM, MP4, MOV) — SVG and
 * HTML are refused on upload, so nothing scriptable can render in this origin.
 * `?download=1` switches to attachment for an explicit save.
 */
function responseHeaders(key, { download = false } = {}) {
  const ext = path.extname(resolveKey(key)).toLowerCase();
  const type = SAFE_RESPONSE_TYPE[ext];
  if (!type) throw new Error('No safe content type for artifact');
  return {
    'Content-Type': type,
    // no-store: KYC material must not land in browser or proxy caches.
    'Cache-Control': 'private, no-store, max-age=0, must-revalidate',
    'Content-Disposition': download ? 'attachment' : 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
}

async function removeKey(key) {
  if (!key) return;
  try {
    await fsp.unlink(resolveKey(key));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

module.exports = {
  CATEGORIES,
  ensureDirs,
  isAllowedMime,
  saveBuffer,
  resolveKey,
  responseHeaders,
  removeKey,
  STORAGE_DIR,
};
