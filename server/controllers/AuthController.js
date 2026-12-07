'use strict';

const { User } = require('../models');
const bcrypt = require('bcryptjs');
const { signToken, setSessionCookie, clearSessionCookie } = require('../lib/tokens');
const { HttpError } = require('../lib/errors');

// Constant work factor for the "no such user" path, so response time does not
// reveal whether an email is registered.
const DUMMY_HASH = '$2a$12$' + 'x'.repeat(53);

async function register(req, res) {
  const { name, email, password } = req.body;

  const user = new User({ name, email });
  await user.setPassword(password);

  try {
    // No find-then-create. The unique index on email is the authority, so two
    // simultaneous signups cannot both succeed as they could before.
    await user.save();
  } catch (err) {
    if (err?.code === 11000) {
      throw HttpError.conflict('That email address is already registered');
    }
    throw err;
  }

  // Deliberately does not sign the new user in or return a token: registration
  // alone should not establish a session.
  res.status(201).json({ error: false, message: 'Account created. You can now sign in.' });
}

async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');

  if (!user) {
    await bcrypt.compare('not-a-real-password', DUMMY_HASH);
    throw HttpError.unauthorized('Invalid email or password');
  }

  const matched = await user.verifyPassword(password);
  if (!matched) throw HttpError.unauthorized('Invalid email or password');

  if (user.disabled) throw HttpError.forbidden('This account has been disabled');

  const token = signToken(user);
  setSessionCookie(res, token);

  // The token is intentionally absent from this body. It lives only in the
  // HttpOnly cookie, where scripts cannot read it.
  res.json({
    error: false,
    message: 'Signed in',
    user: { id: String(user._id), name: user.name, email: user.email },
  });
}

async function logout(req, res) {
  clearSessionCookie(res);
  res.json({ error: false, message: 'Signed out' });
}

async function me(req, res) {
  res.json({ error: false, data: { id: String(req.user._id), name: req.user.name, email: req.user.email } });
}

module.exports = { register, login, logout, me };
