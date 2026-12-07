'use strict';

/** Application error carrying an HTTP status; anything else is a 500. */
class HttpError extends Error {
  constructor(status, message, options = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = options.code || undefined;
    this.details = options.details;
    this.expose = options.expose !== false;
  }

  static badRequest(message = 'Bad request', options) {
    return new HttpError(400, message, options);
  }
  static unauthorized(message = 'Authentication required', options) {
    return new HttpError(401, message, options);
  }
  static forbidden(message = 'Not permitted', options) {
    return new HttpError(403, message, options);
  }
  static notFound(message = 'Not found', options) {
    return new HttpError(404, message, options);
  }
  static conflict(message = 'Conflict', options) {
    return new HttpError(409, message, options);
  }
  static tooLarge(message = 'Payload too large', options) {
    return new HttpError(413, message, options);
  }
  static unsupportedMediaType(message = 'Unsupported media type', options) {
    return new HttpError(415, message, options);
  }
  static unprocessable(message = 'Unprocessable entity', options) {
    return new HttpError(422, message, options);
  }
}

module.exports = { HttpError };
