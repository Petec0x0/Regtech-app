'use strict';

const mongoose = require('mongoose');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');

const BCRYPT_ROUNDS = 12;

// bcrypt silently truncates input at 72 bytes, which quietly shortens very long
// passwords. Hashing the password with SHA-256 first gives bcrypt a fixed-length
// ASCII input and removes the truncation entirely.
function prehash(plain) {
  return crypto.createHash('sha256').update(String(plain), 'utf8').digest('base64');
}

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'name is required'],
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    // `unique` creates a real unique index, so the "does this email already
    // exist" check is enforced by the database rather than by a racy
    // find-then-create pair that two concurrent requests could both pass.
    email: {
      type: String,
      required: [true, 'email is required'],
      unique: true,
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@,;]+\.[^\s@,;]{2,}$/, 'email is not valid'],
      maxlength: 320,
    },
    password: {
      type: String,
      required: [true, 'password is required'],
      select: false,
    },
    // Incremented whenever every outstanding session must die (password change,
    // administrative disable). JWTs carrying an older version are rejected.
    tokenVersion: {
      type: Number,
      default: 0,
    },
    disabled: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    // Never let a query leak the password hash, even if a caller forgets.
    toJSON: {
      virtuals: false,
      transform(_doc, ret) {
        delete ret.password;
        delete ret.tokenVersion;
        return ret;
      },
    },
  }
);

userSchema.methods.setPassword = async function setPassword(plain) {
  this.password = await bcrypt.hash(prehash(plain), BCRYPT_ROUNDS);
  return this;
};

userSchema.methods.verifyPassword = async function verifyPassword(plain) {
  // If the row somehow has no hash, still burn comparable time.
  if (!this.password) {
    await bcrypt.compare(prehash(plain), '$2a$12$' + 'x'.repeat(53));
    return false;
  }
  return bcrypt.compare(prehash(plain), this.password);
};

userSchema.statics.BCRYPT_ROUNDS = BCRYPT_ROUNDS;

module.exports = mongoose.model('User', userSchema);
