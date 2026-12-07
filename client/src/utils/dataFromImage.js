/**
 * Passport MRZ extraction.
 *
 * This used to be unconditional and unguarded: `parser.parse(lines[n-3], lines[n-2])`
 * threw whenever the OCR produced fewer than three lines or mrz-parser-js could not
 * make sense of what it got, and the exception propagated out of the upload handler
 * so step 1 of onboarding simply died with no message. Extraction is now best-effort:
 * on any failure it returns null and the applicant types the details themselves.
 *
 * Assets are loaded from this origin, never a CDN. The server sends
 * `script-src 'self'; worker-src 'self' blob:`, which refuses the jsDelivr worker
 * tesseract.js reaches for by default, so `npm run vendor:tesseract` copies the
 * worker and WASM core into `public/tesseract/`. English language data has to be
 * placed there by an operator (the script prints the command). If any of it is
 * absent, this function fails and onboarding falls back to manual entry.
 *
 * Nothing here is a security control: MRZ output only prefills a form the applicant
 * confirms, and the server re-validates every field.
 */

const DEFAULT_TIMEOUT_MS = 45000;

/** Directory produced by `npm run vendor:tesseract`. */
const TESSERACT_BASE = '/tesseract';

const tesseractPaths = () => {
  const base = (import.meta.env.VITE_TESSERACT_BASE_URL || TESSERACT_BASE).replace(/\/+$/, '');
  return { workerPath: `${base}/worker.min.js`, corePath: base, langPath: base };
};

/**
 * @param {File|string} image
 * @returns {Promise<{name?: string, dateOfBirth?: string, passportNo?: string, nationality?: string}|null>}
 */
export const dataFromImage = async (image) => {
  let worker;
  try {
    const { createWorker } = await import('tesseract.js');

    worker = await createWorker('eng', 1, {
      ...tesseractPaths(),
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
    // tesseract.js rejects with plain objects on some failure paths, so `err.message`
    // can be undefined — which made this impossible to diagnose from the console.
    const detail = err instanceof Error ? err.message : safeStringify(err);
    console.warn(
      `MRZ extraction skipped (${detail}). If tesseract assets have not been installed yet, run \`npm run vendor:tesseract\`.`
    );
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

function safeStringify(value) {
  try {
    return typeof value === 'string' ? value : JSON.stringify(value) || String(value);
  } catch {
    return String(value);
  }
}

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
