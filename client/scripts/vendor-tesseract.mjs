#!/usr/bin/env node
/**
 * Copies tesseract.js's worker, WASM core and (optionally) English language data
 * out of node_modules into client/public/tesseract so that onboarding's passport
 * OCR loads entirely from this origin.
 *
 * Why this exists: the server sends `Content-Security-Policy: script-src 'self'
 * worker-src 'self' blob:`, which blocks the jsDelivr CDN that tesseract.js uses by
 * default. Without these files the worker fetch is refused and MRZ extraction is
 * silently skipped — the form still works, the applicant just types the details.
 *
 * Usage:  npm run vendor:tesseract
 *
 * The output directory is gitignored: it is ~13 MB of build input, not source.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(here, '..');
const require = createRequire(import.meta.url);

const dest = path.join(clientRoot, 'public', 'tesseract');

/**
 * tesseract.js is created with oem 1 (LSTM only), so it resolves one of these two
 * cores depending on whether the device has SIMD. The full core package is ~35 MB;
 * these two variants are ~13 MB.
 */
const CORE_VARIANTS = ['tesseract-core-simd-lstm', 'tesseract-core-lstm'];

async function resolvePackageRoot(name) {
  const pkgJson = require.resolve(`${name}/package.json`);
  return path.dirname(pkgJson);
}

async function copyFile(from, to) {
  await fs.copyFile(from, path.join(dest, to));
  const { size } = await fs.stat(from);
  console.log(`  + ${to}  (${Math.round(size / 1024)} KB)`);
}

async function main() {
  await fs.mkdir(dest, { recursive: true });
  console.log(`vendoring tesseract assets into ${path.relative(process.cwd(), dest) || dest}`);

  const tesseractRoot = await resolvePackageRoot('tesseract.js');
  await copyFile(path.join(tesseractRoot, 'dist', 'worker.min.js'), 'worker.min.js');

  const coreRoot = await resolvePackageRoot('tesseract.js-core');
  for (const variant of CORE_VARIANTS) {
    for (const ext of ['.wasm.js', '.wasm']) {
      const file = path.join(coreRoot, variant + ext);
      try {
        await copyFile(file, variant + ext);
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
        console.warn(`  ! ${variant}${ext} not present in tesseract.js-core`);
      }
    }
  }

  // Language data is not published as a dependable npm package, so an operator has
  // to place it here once. Until then OCR stays off and onboarding degrades to
  // manual entry, which is a supported path, not an error.
  const lang = path.join(dest, 'eng.traineddata.gz');
  try {
    const { size } = await fs.stat(lang);
    console.log(`  = eng.traineddata.gz already present (${Math.round(size / 1024)} KB)`);
  } catch {
    console.warn(
      [
        '',
        '  eng.traineddata.gz is missing, so OCR will remain disabled.',
        '  Fetch it once from a networked machine and drop it in place:',
        '',
        `    curl -L https://tessdata.projectnaptha.com/4.0.0/eng.traineddata.gz \\`,
        `      -o ${lang}`,
        '',
    ].join('\n')
    );
  }
}

main().catch((err) => {
  console.error('vendor:tesseract failed:', err.message);
  process.exitCode = 1;
});
