'use strict';

/**
 * Environment configuration.
 *
 * Every value the server depends on is declared here and validated at boot.
 * Previously the app read process.env values ad hoc, so a missing JWT_SECRET
 * produced an opaque failure deep inside a request handler and a missing
 * DB_HOST produced a rejected promise nobody awaited. Configuration errors are
 * now fatal, immediate, and named.
 */

const path = require('node:path');
const crypto = require('node:crypto');
const dotenv = require('dotenv');

dotenv.config();

const { z } = require('zod');

const bool = (defaultValue) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? defaultValue : /^(1|true|yes|on)$/i.test(v)));

const int = (defaultValue) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? defaultValue : Number.parseInt(v, 10)));

const origin = z
  .string()
  .url()
  .transform((v) => v.replace(/\/+$/, ''));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: int(8080),

  DB_HOST: z.string().min(1, 'DB_HOST is required'),

  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET must be at least 32 bytes; generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"')
    .refine((v) => !/^(change_?me|secret|placeholder|your_?secret|xxx+)$/i.test(v), 'JWT_SECRET is a placeholder value'),

  JWT_EXPIRES_IN: z.string().default('15m'),

  COOKIE_SECURE: bool(true),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_DOMAIN: z.string().optional(),

  APP_ORIGIN: origin.default('http://localhost:5173'),

  STORAGE_DIR: z.string().default('./storage'),
  MAX_UPLOAD_BYTES: int(25 * 1024 * 1024),

  FACE_MATCH_MAX_DISTANCE: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? 0.5 : Number.parseFloat(v))),
  REQUIRE_SERVER_SIDE_VERIFICATION: bool(true),

  MAIL_HOST: z.string().default('smtp.gmail.com'),
  MAIL_PORT: int(465),
  MAIL_SECURE: bool(true),
  MAIL_USER: z.string().optional(),
  MAIL_PASS: z.string().optional(),
  MAIL_CLIENT_ID: z.string().optional(),
  MAIL_CLIENT_SECRET: z.string().optional(),
  MAIL_REFRESH_TOKEN: z.string().optional(),
  MAIL_ACCESS_TOKEN: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  MAIL_DRY_RUN: bool(false),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  // Deliberately does not echo values, only names and reasons.
  throw new Error(`Invalid environment configuration:\n${details}\n\nCopy server/.env.example to server/.env and fill it in.`);
}

const raw = parsed.data;

const STORAGE_DIR = path.resolve(process.cwd(), raw.STORAGE_DIR);

// KYC artifacts must never sit inside a directory that could be served as a
// static asset. Fail loudly at boot rather than silently exposing documents.
const PUBLIC_DIRS = ['public', 'build', 'dist', 'static', 'assets', 'client'].map((d) => path.resolve(process.cwd(), d));
if (PUBLIC_DIRS.some((pub) => STORAGE_DIR === pub || STORAGE_DIR.startsWith(pub + path.sep))) {
  throw new Error(
    `STORAGE_DIR (${STORAGE_DIR}) resolves inside a web-served directory. ` +
      'KYC documents and biometric videos must be stored outside any static root.'
  );
}

const config = Object.freeze({
  ...raw,
  STORAGE_DIR,
  isProduction: raw.NODE_ENV === 'production',
  // 'none' is only meaningful with Secure; browsers reject the pair otherwise.
  cookieSecure: raw.COOKIE_SAMESITE === 'none' ? true : raw.COOKIE_SECURE,
});

if (config.isProduction && !config.cookieSecure) {
  throw new Error('COOKIE_SECURE must be true in production');
}

// Exported so request code never touches process.env directly.
module.exports = { config, STORAGE_DIR, newOpaqueId };

/** Cryptographically strong identifier for storage keys and onboarding links. */
function newOpaqueId() {
  return crypto.randomUUID();
}
