# Regtech

A KYC (know-your-customer) onboarding tool: an organisation invites a customer by
email, the customer submits an identity document and a short liveness video, and an
agent reviews and approves or rejects them.

## Requirements

- Node.js 20.19+ (or 22.12+)
- MongoDB 6+

## Running it locally

Copy the example configuration and fill it in:

```bash
cd server
cp .env.example .env
```

Generate a session secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Paste it as `JWT_SECRET`. For local development also set `COOKIE_SECURE=false`
(cookies marked Secure are refused over plain HTTP) and leave `MAIL_DRY_RUN=true`
so invitation links are logged instead of emailed.

Install both workspaces and start the API and the SPA:

```bash
npm --prefix server install
npm --prefix client install
npm --prefix server run dev     # API on http://localhost:8080
npm --prefix client run dev     # SPA on http://localhost:5173
```

Open **http://localhost:5173**. The Vite dev server proxies `/api` to the API.

| Script | Location | Purpose |
| --- | --- | --- |
| `npm run dev` | server | API with `node --watch` |
| `npm test` | server | 47 unit, security and integration tests |
| `npm run build` | client | Production bundle into `client/build` |
| `npm run vendor:tesseract` | client | Copy the OCR worker and WASM core into `public/tesseract/` (see Security notes) |
| `npm start` | server | Serve the API and `client/build` together |

To run the whole app from one origin, build the client and then start the server;
the server serves `client/build` and the API on port 8080.

## How the pieces fit

```
server/
  config/env.js      validated configuration; the app refuses to boot without it
  lib/storage.js     KYC artifacts: opaque keys, written outside the web root
  lib/fileType.js    upload content-type decided by magic bytes, not headers
  lib/tokens.js      HS256 sessions, revocation via tokenVersion
  middleware/        auth, CSRF origin check, rate limits, upload limits, errors
  services/          mailer, face-verification decision logic
  views/             invitation email (escaping substitutions)
client/src/
  api.js             the only place that calls the API
  auth.jsx           session state and protected routes
```

Uploaded documents and videos live in `server/storage/` (git-ignored, outside any
statically served directory) under random UUID names. They are reachable only
through `GET /api/customer/:linkId/artifact/:kind`, which requires an authenticated
session belonging to the customer's owner.

### Verification

The face comparison that runs in the applicant's browser is **not** a verification
result — the applicant controls that code. It is stored as `clientReported` for
audit only. `verification.status` is written exclusively by
`services/faceVerification.js`, and while `REQUIRE_SERVER_SIDE_VERIFICATION=true`
an applicant whose status is `unverified` cannot be approved.

To make verification authoritative, point `FACE_VERIFY_URL` at a service that
accepts two images and returns `{ "distance": <number> }`. Distances at or below
`FACE_MATCH_MAX_DISTANCE` become `verified`. Running the embedding model inside the
API process is not viable: `@tensorflow/tfjs-node` has no prebuilt binary for
current Node and its native build fails, so the model belongs in a worker the API
calls over HTTP.

## Tests

```bash
npm test
```

Integration tests spin up an in-memory MongoDB (downloaded on first run). To use a
real one instead, set `TEST_DB_URL`. They never target `DB_HOST`, because they
delete documents.

## Security notes

- The server sets a Content-Security-Policy permitting `'self'` only, and the app
  loads nothing from a third-party origin — nothing needs to. Montserrat is
  self-hosted in `client/public/fonts/`; it used to be a blocked
  `fonts.googleapis.com` `@import`, which meant the app never rendered in its own
  font.
- **This also affects OCR.** Run `npm run vendor:tesseract` in `client/` to copy
  tesseract.js's worker and WASM core from `node_modules` into
  `public/tesseract/`, which the policy permits. Language data is not a dependable
  npm package, so `eng.traineddata.gz` must be placed there once by an operator —
  the script prints the exact command. Until it is present OCR stays off and the
  applicant types their details; that path is deliberate, not an error.
  `VITE_TESSERACT_BASE_URL` overrides the `/tesseract` prefix.
- Rate limits are keyed on client IP. Behind a load balancer or reverse proxy, set
  `trust proxy` in `server/app.js` to the hop count, or every request appears to
  come from the proxy and the limits collapse together.
- `COOKIE_SECURE` must be true in production; the server refuses to start in
  production with it disabled.
