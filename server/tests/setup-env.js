'use strict';

/**
 * Must be imported before anything that reads configuration.
 * config/env.js validates at require time and throws on bad input, so the test
 * environment is established first. STORAGE_DIR points at a throwaway directory
 * outside the repository so tests never touch real artifacts.
 */

const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.DB_HOST = 'mongodb://127.0.0.1:27017/regtech-test-unused';
process.env.JWT_SECRET = 'unit-test-secret-value-that-is-long-enough-to-pass-64-bytes-check!!';
process.env.JWT_EXPIRES_IN = '15m';
process.env.COOKIE_SECURE = 'false';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.STORAGE_DIR = path.join(os.tmpdir(), `regtech-test-storage-${process.pid}`);
process.env.MAIL_DRY_RUN = 'true';
process.env.FACE_MATCH_MAX_DISTANCE = '0.5';
process.env.REQUIRE_SERVER_SIDE_VERIFICATION = 'true';
delete process.env.FACE_VERIFY_URL;

// These tests deliberately run without a database to prove that authentication,
// validation and content checks reject bad input before anything reaches storage.
// Disabling buffering makes those calls fail immediately instead of hanging for
// ten seconds each, so the suite stays fast and the console stays readable.
const mongoose = require('mongoose');
mongoose.set('bufferCommands', false);
mongoose.set('strictQuery', true);
