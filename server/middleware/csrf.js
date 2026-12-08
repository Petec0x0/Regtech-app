'use strict';

const { config } = require('../config/env');
const { HttpError } = require('../lib/errors');

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function originOf(value) {
  if (!value) return null;
  try {
    return new URL(value).origin.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * CSRF defence for cookie-authenticated, state-changing requests.
 *
 * The original app had none: a third-party page could submit a form to
 * /api/customer/update-customer-status and the browser would attach the session
 * cookie. Primary protection is SameSite on the cookie; this adds an explicit
 * origin check so the protection does not depend on one setting alone.
 */
function requireSameOrigin(req, _res, next) {
  if (!UNSAFE.has(req.method)) return next();

  // Modern browsers send this unconditionally and it is not attacker-settable.
  const secFetchSite = req.get('sec-fetch-site');
  if (secFetchSite) {
    if (secFetchSite === 'cross-site') return next(HttpError.forbidden('Cross-site request blocked'));
    return next();
  }

  const sourceOrigin = originOf(req.get('origin')) || originOf(req.get('referer'));
  const allowed = new Set([config.APP_ORIGIN, originOf(`${req.protocol}://${req.get('host')}`)]);

  if (sourceOrigin && !allowed.has(sourceOrigin)) {
    return next(HttpError.forbidden('Cross-origin request blocked'));
  }
  next();
}

module.exports = { requireSameOrigin };
