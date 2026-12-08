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

// Tunable so an operator can tighten or relax a limit without a deploy, and so
// automated tests can raise them. Defaults are the strict, production values.
const limit = (name, fallback) => {
  const value = Number.parseInt(process.env[name], 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

/** Credential endpoints: strict, and counted separately per IP. */
const authLimiter = rateLimit({
  ...base,
  windowMs: limit('AUTH_RATE_WINDOW_MS', 15 * 60 * 1000),
  limit: limit('AUTH_RATE_LIMIT', 10),
});

/** Stricter still on login, to blunt password spraying. */
const loginLimiter = rateLimit({
  ...base,
  windowMs: limit('LOGIN_RATE_WINDOW_MS', 15 * 60 * 1000),
  limit: limit('LOGIN_RATE_LIMIT', 5),
});

/** Self-service onboarding link is unauthenticated, so it needs a tight ceiling. */
const onboardingLimiter = rateLimit({
  ...base,
  windowMs: limit('ONBOARDING_RATE_WINDOW_MS', 60 * 60 * 1000),
  limit: limit('ONBOARDING_RATE_LIMIT', 10),
});

/** Modest global ceiling for everything else. */
const generalLimiter = rateLimit({
  ...base,
  windowMs: limit('GENERAL_RATE_WINDOW_MS', 60 * 1000),
  limit: limit('GENERAL_RATE_LIMIT', 120),
});

module.exports = { authLimiter, loginLimiter, onboardingLimiter, generalLimiter };
