'use strict';

const { User } = require('../models');
const { verifyToken, COOKIE_NAME } = require('../lib/tokens');
const { HttpError } = require('../lib/errors');

/**
 * Authentication middleware.
 *
 * Adds two things the original lacked: the token's `tokenVersion` is compared
 * against the stored user's, so revocation is possible, and a disabled account is
 * rejected even while holding a technically valid token.
 */
async function requireAuth(req, _res, next) {
  try {
    const token = req.cookies?.[COOKIE_NAME];
    if (!token) throw HttpError.unauthorized('Authentication required');

    const payload = verifyToken(token);
    if (!payload.sub) throw HttpError.unauthorized('Session invalid');

    const user = await User.findById(payload.sub);
    if (!user || user.disabled) throw HttpError.unauthorized('Session invalid');
    if ((user.tokenVersion || 0) !== (payload.tv || 0)) {
      throw HttpError.unauthorized('Session revoked');
    }

    // req.user, not res.locals: res.locals is response rendering state and is
    // invisible to anything that reads the request.
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { requireAuth };
