'use strict';

/**
 * Request validation.
 *
 * The original code performed none: `req.body.email.trim()` threw a TypeError
 * whenever email was absent, producing an unhandled 500, and every other field
 * was written straight into Mongoose documents.
 */

const { HttpError } = require('./errors');

/**
 * @param {{ body?: import('zod').ZodTypeAny, query?: import('zod').ZodTypeAny, params?: import('zod').ZodTypeAny }} schemas
 *
 * Validated body replaces req.body. Validated query/params are placed on
 * req.validated, because req.query is a read-only getter in Express 5.
 */
function validate(schemas) {
  return function validateMiddleware(req, _res, next) {
    const issues = [];

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body ?? {});
      if (result.success) {
        req.body = result.data;
      } else {
        issues.push(...result.error.issues.map((i) => ({ in: 'body', path: i.path.join('.'), message: i.message })));
      }
    }

    for (const location of ['query', 'params']) {
      if (!schemas[location]) continue;
      const result = schemas[location].safeParse(req[location] ?? {});
      if (result.success) {
        req.validated = { ...(req.validated || {}), [location]: result.data };
      } else {
        issues.push(...result.error.issues.map((i) => ({ in: location, path: i.path.join('.'), message: i.message })));
      }
    }

    if (issues.length) {
      return next(HttpError.unprocessable('Validation failed', { details: issues }));
    }
    next();
  };
}

module.exports = { validate };
