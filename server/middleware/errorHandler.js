'use strict';

const { HttpError } = require('../lib/errors');

/** 404 for API paths; the SPA fallback is registered separately. */
function notFound(req, res, next) {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: true, message: 'Resource not found' });
  }
  next();
}

function isProd() {
  return process.env.NODE_ENV === 'production';
}

/**
 * Terminal error handler.
 *
 * Previously controllers caught everything and replied "An error occured" while
 * writing the raw error to the console, and any throw outside a try/catch became
 * an unhandled rejection. Here errors are classified, and internal failures never
 * leak their message or stack to the client.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = err instanceof HttpError ? err.status : Number(err.status || err.statusCode) || 500;
  let message = err.message || 'Something went wrong';
  let details = err.details;

  // Multer
  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      status = 413;
      message = 'File exceeds the allowed size limit';
    } else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      status = 400;
      message = 'Unexpected or too many uploaded files';
    } else {
      status = 400;
      message = 'Upload failed';
    }
  }

  // body-parser / express
  if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body too large';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Request body is not valid JSON';
  }

  // Mongoose
  if (err.name === 'ValidationError') {
    status = 422;
    details = Object.values(err.errors || {}).map((e) => ({ path: e.path, message: e.message }));
    message = 'Validation failed';
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid identifier format';
  } else if (err.code === 11000) {
    status = 409;
    message = 'That record already exists';
  }

  if (status >= 500) {
    // Log the detail for operators, return a generic message to the client.
    console.error(`[${req.method} ${req.originalUrl}] ${err.stack || err}`);
    message = isProd() ? 'Internal server error' : message;
    details = isProd() ? undefined : details;
  }

  res.status(status).json({
    error: true,
    message,
    ...(details ? { details } : {}),
  });
}

module.exports = { errorHandler, notFound };
