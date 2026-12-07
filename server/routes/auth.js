'use strict';

const express = require('express');
const { z } = require('zod');
const AuthController = require('../controllers/AuthController');
const { requireAuth } = require('../middleware/auth');
const { validate } = require('../lib/validate');
const { authLimiter, loginLimiter } = require('../middleware/rateLimit');

const router = express.Router();

// There was no password policy at all. Minimum length follows NIST SP 800-63B;
// the upper bound exists because hashing unbounded input is a denial-of-service
// vector, not because long passphrases are discouraged.
const password = z
  .string()
  .min(10, 'Password must be at least 10 characters')
  .max(200, 'Password must be at most 200 characters')
  .refine((v) => !/^(.)\1+$/.test(v), 'Password must not be a single repeated character');

const email = z.string().trim().toLowerCase().email('Email is not valid').max(320);

const registerSchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(200),
  email,
  password,
});

const loginSchema = z.object({
  email,
  password: z.string().min(1, 'password is required').max(200),
});

router.post('/register', authLimiter, validate({ body: registerSchema }), AuthController.register);
router.post('/login', loginLimiter, validate({ body: loginSchema }), AuthController.login);

// Logout clears the cookie unconditionally; requiring a valid session first would
// make it impossible to sign out of a stale one.
router.post('/logout', AuthController.logout);

router.get('/me', requireAuth, AuthController.me);

module.exports = router;
