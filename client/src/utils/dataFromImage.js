/**
 * Passport MRZ extraction.
 *
 * This used to be unconditional and unguarded: `parser.parse(lines[n-3], lines[n-2])`
 * threw whenever the OCR produced fewer than three lines or mrz-parser-js could not
 * make sense of what it got, and the exception propagated out of the upload handler
 * so step 1 of onboarding simply died with no message. Extraction is now best-effort:
 * on any failure it returns null and the applicant types the details themselves.
 *
 * Note on asset hosting: tesseract.js pulls its worker script, WASM core and English
 * language data from a CDN unless you point it elsewhere. The server's
 * Content-Security-Policy only permits 'self', so to enable OCR in production, host
 * those three assets under client/public/tesseract/ and set VITE_TESSERACT_BASE_URL
 * accordingly (or add the CDN origin to the CSP in server/app.js, which is weaker).
 */

const DEFAULT_TIMEOUT_MS = 45000;
const CDN_BASE = 'https://cdn.jsdelivr.net/npm';

const tesseralBaseUrl = () => import.meta.env.VITE_TESSERACT_BASE_URL || `${CDN_BASE}/tesseract.js`;

/**
 * @param {File|string} image
 * @returns {Promise<{name?: string, dateOfBirth?: string, passportNo?: string, nationality?: string}|null>}
 */
export const dataFromImage = async (image) => {
  let worker;
  try {
    const { createWorker } = await import('tesseract.js');

    worker = await createWorker('eng', 1, {
      workerPath: `${tesseralBaseUrl()}/dist/worker.min.js`,
      corePath: `${CDN_BASE}/tesseract.js-core`,
      langPath: `${CDN_BASE}/tesseract-lang`,
      logger: () => {},
      errorHandler: () => {},
    });

    const { data } = await withTimeout(worker.recognize(image), DEFAULT_TIMEOUT_MS, 'OCR timed out');
    const text = data?.text;
    if (!text) return null;

    // The MRZ is the last two lines of the read-out; anything shorter means the
    // camera caught the page but not the code band.
    const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
    if (lines.length < 2) return null;

    // mrz-parser-js is CommonJS, so the named export may arrive on default.
    const module = await import('mrz-parser-js');
    const parse = module.parse || module.default?.parse;
    if (typeof parse !== 'function') return null;

    const parsed = parse(lines[lines.length - 2], lines[lines.length - 1]);
    if (!parsed) return null;

    return normalise(parsed);
  } catch (err) {
    console.warn('MRZ extraction skipped:', err.message);
    return null;
  } finally {
    // Without this the worker keeps a live WASM instance on a low-end phone.
    try {
      await worker?.terminate();
    } catch {
      /* nothing useful to do while unloading */
    }
  }
};

function withTimeout(promise, ms, message) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms)),
  ]);
}

/**
 * Converts the MRZ fields into form values without inventing data the document did
 * not contain. The previous version built a date out of '0000' placeholders, which
 * prefilled the form with a meaningless birthday the applicant might never notice.
 */
function normalise(parsed) {
  const result = {};

  if (parsed.names) result.name = String(parsed.names).replace(/</g, ' ').trim();

  const rawNumber = parsed.number ? String(parsed.number).replace(/<+$/g, '').trim() : '';
  if (rawNumber) result.passportNo = rawNumber;

  if (parsed.country) result.nationality = String(parsed.country).trim();

  const dob = String(parsed.date_of_birth || '');
  if (/^\d{6}$/.test(dob) && dob !== '000000') {
    const year = 2000 + Number(dob.slice(0, 2));
    const month = Number(dob.slice(2, 4));
    const day = Number(dob.slice(4, 6));
    // A passport DOB is always in the past; treat implausible values as absent.
    const date = new Date(Date.UTC(year, month - 1, day));
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && date < new Date()) {
      result.dateOfBirth = date.toISOString().slice(0, 10);
    }
  }

  return result;
}
