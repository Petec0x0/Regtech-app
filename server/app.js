'use strict';

const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const { config } = require('./config/env');
const storage = require('./lib/storage');
const { requireSameOrigin } = require('./middleware/csrf');
const { generalLimiter } = require('./middleware/rateLimit');
const { errorHandler, notFound } = require('./middleware/errorHandler');

const AuthRoute = require('./routes/auth');
const CustomerRoute = require('./routes/customer');
const CustomerOnboardingRoute = require('./routes/customerOnboarding');

const app = express();

// Behind a load balancer or reverse proxy, set this to the number of hops so that
// rate limiting and logs see the real client address instead of the proxy's.
// Left disabled by default: trusting an unvalidated X-Forwarded-For lets any client
// spoof its way past the IP-based limits.
// app.set('trust proxy', 1);

app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        // No unsafe-inline for scripts. The old app served user uploads from this
        // same origin, which is what made an uploaded file executable here.
        scriptSrc: ["'self'"],
        // Bootstrap and React inline style attributes require this.
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        // face-api.js and tesseract.js load wasm and workers.
        connectSrc: ["'self'", 'blob:', 'data:'],
        workerSrc: ["'self'", 'blob:'],
        childSrc: ["'self'", 'blob:'],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: 'same-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: config.isProduction ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
  })
);

// Minimal, explicit CORS. Replaces the commented-out block that either allowed
// nothing or, when uncommented carelessly, credentialed requests from anywhere.
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && origin.replace(/\/+$/, '') === config.APP_ORIGIN) {
    res.set('Access-Control-Allow-Origin', config.APP_ORIGIN);
    res.set('Access-Control-Allow-Credentials', 'true');
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    if (req.method === 'OPTIONS') return res.status(204).end();
  }
  next();
});

// Documents and videos arrive as multipart, handled by multer with its own limits.
// JSON bodies have no reason to be large, so this drops from the previous 50mb.
app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));
app.use(cookieParser());

app.use(generalLimiter);
app.use('/api', requireSameOrigin);

app.use('/api/auth', AuthRoute);
app.use('/api/customer', CustomerRoute);
app.use('/api/onboarding', CustomerOnboardingRoute);

// Public, non-personal assets only (logo, default avatar).
app.use('/assets', express.static(path.resolve(__dirname, 'assets'), { maxAge: '1h', index: false }));

// Built SPA. NOTE: there is deliberately no mount for the KYC storage directory.
// Artifacts are reachable only via /api/customer/:linkId/artifact/:kind, which
// checks the session and ownership, and is served with Content-Disposition:
// attachment so nothing can render in this origin.
const clientBuild = path.resolve(__dirname, '../client/build');
app.use(express.static(clientBuild, { index: false, maxAge: '1h' }));

app.get('/api/health', (_req, res) => res.json({ error: false, status: 'ok' }));

app.use(notFound);

// SPA deep-link fallback. Express 5 rejects the bare '*' pattern that path-to-regexp
// v8 no longer supports, so this is a terminal middleware rather than a route.
// Anything carrying a file extension is a missing asset, not a client-side route:
// returning index.html there would mask 404s and make removed mounts look alive.
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
  if (path.extname(req.path)) return res.status(404).json({ error: true, message: 'Not found' });

  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(clientBuild, 'index.html'), (err) => {
    // No build present (API-only or dev with Vite): serve a plain notice rather
    // than throwing ENOENT on every unknown path.
    if (err) res.status(200).type('txt').send('Client build not found. Run `npm run build` in client/.');
  });
});

app.use(errorHandler);

storage.ensureDirs();

module.exports = app;
