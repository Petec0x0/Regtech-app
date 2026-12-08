'use strict';

/**
 * Content-type sniffing by magic bytes.
 *
 * `file.mimetype` comes from the client's multipart headers and is trivially
 * forged. The original app trusted it and then served whatever arrived from a
 * static mount, so an `<input>` named `document` carrying a `.html` file came
 * back as `text/html` and executed in the application's origin. The actual bytes
 * now decide.
 */

const startsWith = (buffer, bytes, offset = 0) =>
  buffer.length >= offset + bytes.length && bytes.every((b, i) => buffer[offset + i] === b);

const ascii = (buffer, offset, length) =>
  buffer.length >= offset + length ? String.fromCharCode(...buffer.subarray(offset, offset + length)) : '';

/** @returns {string|null} the MIME type the bytes actually represent */
function sniffMime(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';

  if (ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 4) === 'WEBP') return 'image/webp';

  // Matroska / WebM container.
  if (startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3])) return 'video/webm';

  // ISO-BMFF family (mp4 / mov) — distinguished by major brand.
  if (ascii(buffer, 4, 4) === 'ftyp') {
    const brand = ascii(buffer, 8, 4);
    return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  }

  return null;
}

/**
 * True when the declared type and the real bytes agree and the type is one we
 * are willing to store. Rejects SVG and HTML outright: both can carry script and
 * neither is ever a legitimate passport scan or liveness video.
 */
function isAcceptedUpload(buffer, declaredMimetype) {
  const real = sniffMime(buffer);
  if (!real) return { ok: false, reason: 'Unrecognised file content' };
  if (real !== declaredMimetype) {
    return { ok: false, reason: 'File content does not match its declared type' };
  }
  return { ok: true, mimetype: real };
}

module.exports = { sniffMime, isAcceptedUpload };
