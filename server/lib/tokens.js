'use strict';

/**
 * Session tokens.
 *
 * Differences from the original: the algorithm is pinned (the old code relied on
 * defaults from a jsonwebtoken version vulnerable to algorithm confusion), the
 * secret is required, tokens carry the subject id and a token version so
 * outstanding sessions can actually be revoked, and the token is delivered *only*
 * as an HttpOnly cookie instead of also being handed back in the JSON body where
 * it would leak into logs, browser extensions and history.
 */

const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const { config } = require('../config/env');
const { HttpError } = require('./errors');

const COOKIE_NAME = 'regtech_session';
const ALGORITHMS = ['HS256'];

/** Timing-safe compare for secrets. */
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      // Bumping the user's tokenVersion invalidates every token already issued.
      tv: user.tokenVersion || 0,
    },
    config.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: config.JWT_EXPIRES_IN, issuer: 'regtech' }
  );
}

function verifyToken(token) {
  try {
    // Explicit algorithms: never let the token choose how it is verified.
    return jwt.verify(token, config.JWT_SECRET, { algorithms: ALGORITHMS, issuer: 'regtech' });
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw HttpError.unauthorized('Session expired');
    throw HttpError.unauthorized('Session invalid');
  }
}

function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.COOKIE_SAMESITE,
    domain: config.COOKIE_DOMAIN || undefined,
    path: '/',
    // Align cookie lifetime with the token so the browser cannot hold a dead one.
    maxAge: jwt.decode(token)?.exp ? (jwt.decode(token).exp * 1000) - Date.now() : undefined,
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.COOKIE_SAMESITE,
    domain: config.COOKIE_DOMAIN || undefined,
    path: '/',
  });
}

module.exports = { signToken, verifyToken, setSessionCookie, clearSessionCookie, COOKIE_NAME, safeEqual };
