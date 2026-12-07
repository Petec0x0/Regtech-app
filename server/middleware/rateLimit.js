'use strict';

const rateLimit = require('express-rate-limit');

/**
 * Rate limits.
 *
 * None existed before, so credential guessing and disk-filling uploads were
 * unthrottled. Limits key on client IP; when running behind a load balancer,
 * set `trust proxy` in app.js to the hop count, otherwise every request looks
 * like it comes from the proxy.
 */

const base = {
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Never let the limiter's own failure become an open bypass.
  passOnStoreError: false,
  message: { error: true, message: 'Too many requests, please slow down' },
};

/** Credential endpoints: strict, and counted separately per IP. */
const authLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 10,
});

/** Stricter still on login, to blunt password spraying. */
const loginLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 5,
});

/** Self-service onboarding link is unauthenticated, so it needs a tight ceiling. */
const onboardingLimiter = rateLimit({
  ...base,
  windowMs: 60 * 60 * 1000,
  limit: 10,
});

/** Modest global ceiling for everything else. */
const generalLimiter = rateLimit({
  ...base,
  windowMs: 60 * 1000,
  limit: 120,
});

module.exports = { authLimiter, loginLimiter, onboardingLimiter, generalLimiter };
