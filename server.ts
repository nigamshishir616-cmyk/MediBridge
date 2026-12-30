import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import crypto from 'node:crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portArgIndex = process.argv.indexOf('--port');
  if (portArgIndex !== -1 && process.argv[portArgIndex + 1]) {
    const val = Number(process.argv[portArgIndex + 1]);
    if (!Number.isNaN(val) && val > 0) return val;
  }
  if (process.env.NODE_ENV === 'production') {
    return Number(process.env.PORT) || 8080;
  }
  return 3000;
}

const PORT = resolvePort();
const app = express();

// 28 MB JSON limit accommodates up to 20 MB raw photo/PDF base64 payloads.
app.use(express.json({ limit: '28mb' }));

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const DIRECT_SEND_MAX_BYTES = 7 * 1024 * 1024;

class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function cleanBase64(raw: string): string {
  const commaIdx = raw.indexOf(',');
  return (commaIdx !== -1 ? raw.slice(commaIdx + 1) : raw).replace(/\s+/g, '');
}

function normalizeDeclaredMime(mime: unknown): string {
  if (typeof mime !== 'string') return '';
  const m = mime.toLowerCase().trim().split(';')[0].trim();
  if (m === 'image/jpg' || m === 'image/pjpeg') return 'image/jpeg';
  if (m === 'image/tif') return 'image/tiff';
  if (m === 'image/x-ms-bmp') return 'image/bmp';
  return m;
}

function sniffMimeType(buf: Buffer, fallbackMime: string): string {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 4 &&
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38
  ) {
    return 'image/gif';
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.length >= 2 && buf[0] === 0x42 && buf[1] === 0x4d) {
    return 'image/bmp';
  }
  if (
    buf.length >= 4 &&
    ((buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
      (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a))
  ) {
    return 'image/tiff';
  }
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') {
    return 'application/pdf';
  }
  if (
    buf.length >= 4 &&
    buf[0] === 0x00 &&
    buf[1] === 0x00 &&
    buf[2] === 0x01 &&
    buf[3] === 0x00
  ) {
    return 'image/x-icon';
  }
  if (buf.length >= 12 && buf.toString('ascii', 4, 8) === 'ftyp') {
    const brandWindow = buf.toString('ascii', 8, Math.min(buf.length, 48)).toLowerCase();
    if (brandWindow.includes('avif') || brandWindow.includes('avis')) {
      return 'image/avif';
    }
    if (
      brandWindow.includes('heic') ||
      brandWindow.includes('heix') ||
      brandWindow.includes('hevc') ||
      brandWindow.includes('hevx') ||
      brandWindow.includes('heif') ||
      brandWindow.includes('mif1') ||
      brandWindow.includes('msf1')
    ) {
      return 'image/heic';
    }
  }
  const headText = buf.subarray(0, Math.min(buf.length, 512)).toString('utf8').trim().toLowerCase();
  if (headText.startsWith('<svg') || (headText.startsWith('<?xml') && headText.includes('<svg'))) {
    return 'image/svg+xml';
  }
  return fallbackMime;
}

function extForMime(mime: string): string {
  switch (mime) {
    case 'image/jpeg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'image/bmp':
      return 'bmp';
    case 'image/tiff':
      return 'tiff';
    case 'image/avif':
      return 'avif';
    case 'image/heic':
      return 'heic';
    case 'image/heif':
      return 'heif';
    case 'image/x-icon':
      return 'ico';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'bin';
  }
}

type GeminiMediaBlock =
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string };

interface NormalizedMedia {
  contentBlock: GeminiMediaBlock;
  mimeType: string;
  normalizedPreviewUrl?: string;
}

async function safeUnlink(filePath: string): Promise<void> {
  try {
    await fs.unlink(filePath);
  } catch {
    // ignore cleanup failures
  }
}

/**
 * Normalizes any uploaded photo format (JPEG, PNG, WebP, HEIC, HEIF, AVIF, BMP, TIFF, GIF, ICO)
 * or PDF into a crisp, high-resolution, Gemini-compatible input block, plus a browser-renderable
 * preview URL when the source format is not natively displayable in all browsers.
 */
async function normalizeMediaForGemini(
  rawBase64: string,
  declaredMime: unknown
): Promise<NormalizedMedia> {
  const cleaned = cleanBase64(rawBase64);
  if (!cleaned || cleaned.length < 24) {
    throw new HttpError(400, 'Please upload a valid photo or PDF document.');
  }

  const buf = Buffer.from(cleaned, 'base64');
  if (buf.length < 16) {
    throw new HttpError(400, 'The uploaded file appears to be empty or corrupted.');
  }
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new HttpError(400, 'File exceeds the 20 MB limit. Please upload a smaller photo or PDF.');
  }

  const fallbackMime = normalizeDeclaredMime(declaredMime);
  const detectedMime = sniffMimeType(buf, fallbackMime);

  if (detectedMime === 'image/svg+xml') {
    throw new HttpError(
      400,
      'SVG vector files cannot be OCR scanned directly. Please upload a PNG, JPG, WebP, HEIC, TIFF, BMP, GIF, AVIF, or PDF.'
    );
  }

  // Handle PDF natively via Gemini document input + best-effort page-1 JPEG preview
  if (detectedMime === 'application/pdf') {
    const id = crypto.randomUUID();
    const inPdf = path.join(os.tmpdir(), `medibridge-${id}.pdf`);
    const previewJpg = path.join(os.tmpdir(), `medibridge-${id}-preview.jpg`);
    let normalizedPreviewUrl: string | undefined;

    try {
      await fs.writeFile(inPdf, buf);
      await execFileAsync(
        'convert',
        [
          '-density',
          '150',
          `${inPdf}[0]`,
          '-background',
          'white',
          '-alpha',
          'remove',
          '-alpha',
          'off',
          '-resize',
          '1000x1000>',
          '-quality',
          '82',
          previewJpg,
        ],
        { timeout: 12000, maxBuffer: 1024 * 1024 }
      );
      const previewBuf = await fs.readFile(previewJpg);
      if (previewBuf.length > 0) {
        normalizedPreviewUrl = `data:image/jpeg;base64,${previewBuf.toString('base64')}`;
      }
    } catch {
      // Best-effort preview only; PDF bytes are still sent cleanly to Gemini.
    } finally {
      await Promise.allSettled([safeUnlink(inPdf), safeUnlink(previewJpg)]);
    }

    return {
      contentBlock: {
        type: 'document',
        mime_type: 'application/pdf',
        data: cleaned,
      },
      mimeType: 'application/pdf',
      normalizedPreviewUrl,
    };
  }

  // Reject clearly unsupported non-image formats (e.g. random text/binary payloads)
  const supportedImageMimes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'image/avif',
    'image/tiff',
    'image/bmp',
    'image/gif',
    'image/x-icon',
  ]);
  if (!supportedImageMimes.has(detectedMime)) {
    throw new HttpError(
      400,
      'Unsupported file format. Please upload a JPG, PNG, WebP, HEIC, HEIF, AVIF, BMP, TIFF, GIF photo, or a PDF.'
    );
  }

  // Native lossless passthrough for compact JPEG/PNG/WebP (best possible OCR clarity)
  if (
    (detectedMime === 'image/jpeg' ||
      detectedMime === 'image/png' ||
      detectedMime === 'image/webp') &&
    buf.length <= DIRECT_SEND_MAX_BYTES
  ) {
    return {
      contentBlock: {
        type: 'image',
        mime_type: detectedMime,
        data: cleaned,
      },
      mimeType: detectedMime,
    };
  }

  // Convert exotic formats (HEIC/HEIF/AVIF/TIFF/BMP/GIF/ICO) or oversized images via ImageMagick
  const id = crypto.randomUUID();
  const inPath = path.join(os.tmpdir(), `medibridge-${id}.${extForMime(detectedMime)}`);
  const outPng = path.join(os.tmpdir(), `medibridge-${id}-ocr.png`);
  const outJpg = path.join(os.tmpdir(), `medibridge-${id}-ocr.jpg`);
  const previewJpg = path.join(os.tmpdir(), `medibridge-${id}-preview.jpg`);

  try {
    await fs.writeFile(inPath, buf);

    // For oversized JPEG/PNG/WebP, re-encode high-quality oriented JPEG directly
    if (
      detectedMime === 'image/jpeg' ||
      detectedMime === 'image/png' ||
      detectedMime === 'image/webp'
    ) {
      await execFileAsync(
        'convert',
        [
          `${inPath}[0]`,
          '-auto-orient',
          '-background',
          'white',
          '-alpha',
          'remove',
          '-alpha',
          'off',
          '-resize',
          '2600x2600>',
          '-quality',
          '94',
          outJpg,
        ],
        { timeout: 15000, maxBuffer: 1024 * 1024 }
      );
      const jpgBuf = await fs.readFile(outJpg);
      return {
        contentBlock: {
          type: 'image',
          mime_type: 'image/jpeg',
          data: jpgBuf.toString('base64'),
        },
        mimeType: 'image/jpeg',
      };
    }

    // For HEIC/HEIF/AVIF/TIFF/BMP/GIF/ICO, convert to crisp lossless PNG for OCR
    await execFileAsync(
      'convert',
      [
        `${inPath}[0]`,
        '-auto-orient',
        '-background',
        'white',
        '-alpha',
        'remove',
        '-alpha',
        'off',
        '-resize',
        '2600x2600>',
        `PNG24:${outPng}`,
      ],
      { timeout: 15000, maxBuffer: 1024 * 1024 }
    );

    let ocrBuf = await fs.readFile(outPng);
    let ocrMime = 'image/png';

    // If lossless PNG is larger than 7 MB, re-encode to high-quality JPEG so API payload stays lean
    if (ocrBuf.length > DIRECT_SEND_MAX_BYTES) {
      await execFileAsync(
        'convert',
        [outPng, '-quality', '94', outJpg],
        { timeout: 15000, maxBuffer: 1024 * 1024 }
      );
      ocrBuf = await fs.readFile(outJpg);
      ocrMime = 'image/jpeg';
    }

    // Build a compact JPEG preview so browsers can display HEIC/HEIF/TIFF/AVIF/BMP cleanly
    let normalizedPreviewUrl: string | undefined;
    try {
      await execFileAsync(
        'convert',
        [
          `${inPath}[0]`,
          '-auto-orient',
          '-background',
          'white',
          '-alpha',
          'remove',
          '-alpha',
          'off',
          '-resize',
          '1000x1000>',
          '-quality',
          '82',
          previewJpg,
        ],
        { timeout: 12000, maxBuffer: 1024 * 1024 }
      );
      const prevBuf = await fs.readFile(previewJpg);
      if (prevBuf.length > 0) {
        normalizedPreviewUrl = `data:image/jpeg;base64,${prevBuf.toString('base64')}`;
      }
    } catch {
      // Non-fatal; fallback to no preview
    }

    return {
      contentBlock: {
        type: 'image',
        mime_type: ocrMime,
        data: ocrBuf.toString('base64'),
      },
      mimeType: ocrMime,
      normalizedPreviewUrl,
    };
  } catch (err) {
    // Graceful fallback: Gemini natively accepts HEIC/HEIF bytes directly
    if (detectedMime === 'image/heic' || detectedMime === 'image/heif') {
      return {
        contentBlock: {
          type: 'image',
          mime_type: detectedMime,
          data: cleaned,
        },
        mimeType: detectedMime,
      };
    }
    console.error('ImageMagick conversion failed:', err);
    throw new HttpError(
      400,
      'Could not decode this image file. Please try re-saving it as JPG, PNG, WebP, or PDF and upload again.'
    );
  } finally {
    await Promise.allSettled([
      safeUnlink(inPath),
      safeUnlink(outPng),
      safeUnlink(outJpg),
      safeUnlink(previewJpg),
    ]);
  }
}

function isTransientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: number; statusCode?: number }).status ??
    (err as { status?: number; statusCode?: number }).statusCode;
  if (status && [429, 500, 502, 503, 504].includes(status)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|ECONNRESET|ETIMEDOUT|fetch failed|rate limit/i.test(
    msg
  );
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (i === attempts - 1 || !isTransientError(err)) {
        throw err;
      }
      const delayMs = Math.round(600 * Math.pow(2, i) + Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

// Executes an interaction with gemini-3.5-flash and automatically falls back to
// gemini-3.5-flash-lite if any rate limits or quota boundaries are encountered.
async function executeWithModelFallback(
  ai: GoogleGenAI,
  interactionConfig: Record<string, unknown>
) {
  try {
    return await withRetry(() =>
      ai.interactions.create({
        ...interactionConfig,
        model: (interactionConfig.model as string) || 'gemini-3.5-flash',
      } as any)
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/429|RESOURCE_EXHAUSTED|rate limit|quota|limit exceeded/i.test(msg)) {
      console.warn(
        'Primary model rate limit encountered. Auto-fallback to gemini-3.5-flash-lite...'
      );
      return await withRetry(() =>
        ai.interactions.create({
          ...interactionConfig,
          model: 'gemini-3.5-flash-lite',
        } as any)
      );
    }
    throw err;
  }
}

function parseJsonResponse<T>(text: string | undefined, fallbackMsg: string): T {
  if (!text || !text.trim()) {
    throw new Error(fallbackMsg);
  }
  const trimmed = text.trim();
  const unfenced = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  return JSON.parse(unfenced) as T;
}

function sendRouteError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : String(err);
  if (/429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(msg)) {
    res.status(429).json({
      error: 'AI rate limit exceeded (429). Please wait 10–20 seconds and try scanning again.',
    });
    return;
  }
  console.error(fallbackMessage, err);
  const message = err instanceof Error ? err.message : fallbackMessage;
  res.status(500).json({ error: message });
}

// ---------------------------------------------------------------------------
// 1. Medicine Packaging OCR Scan Agent
// ---------------------------------------------------------------------------
app.post('/api/ai/scan-medicine', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType } = req.body ?? {};
    if (typeof imageBase64 !== 'string' || imageBase64.length < 24) {
      res.status(400).json({ error: 'Please upload a valid photo or PDF of the medicine packaging.' });
      return;
    }

    const media = await normalizeMediaForGemini(imageBase64, mimeType);
    const ai = getGeminiClient();

    const interaction = await executeWithModelFallback(ai, {
      model: 'gemini-3.5-flash',
      store: false,
        system_instruction:
          'You are MediBridge OCR Agent, a precision clinical pharmaceutical packaging inspector. ' +
          'Read every printed, embossed, dot-matrix, stamped, foil, curved, or rotated character carefully before returning JSON. ' +
          'STRICT ACCURACY RULES:\n' +
          '1. Never guess or hallucinate unreadable characters. Do not confuse 0/O, 1/I/l, 5/S, 8/B, 6/G. If a field is blurry, cut off, glared, or obscured, leave it as "" and list its human-readable name in unreadableFields (e.g. "Expiry date", "Lot number", "Strength").\n' +
          '2. STRICT MFG vs EXP DISAMBIGUATION: Never mistake MFG / MFD / PKD / PROD / DOM (manufacturing date) for EXP / EXPY / USE BY / USE BEFORE / BEST BEFORE / BB / E: (expiry date). Always copy the exact printed expiry label characters into rawExpiryText.\n' +
          '3. DATE NORMALIZATION: Convert expiryDate to YYYY-MM-DD. If only month and year are printed (e.g. "08/2028", "AUG 28", "08-2028", "2028.08"), convert to the LAST calendar day of that month (e.g. "2028-08-31"; leap-year February "02/2028" -> "2028-02-29").\n' +
          '4. Copy the exact printed lot/batch characters (excluding the label prefix like "LOT" or "B.No.") into lotNumber AND copy the verbatim label + value into rawLotText.\n' +
          '5. Preserve exact active salts/chemical ingredients with their printed strength units (e.g. "Amoxicillin 500 mg", "Clavulanic Acid 125 mg").\n' +
          '6. Check carefully for controlled substances (opioids, narcotics, benzodiazepines, sedatives, stimulants) and any visual tampering (broken seals, cut blisters, overwritten/altered expiry ink, peeling labels).',
        input: [
          media.contentBlock,
          {
            type: 'text',
            text: 'Perform an exact character-by-character OCR scan of this medicine packaging. Extract medicineName, genericSalts, strength, dosageForm, category, expiryDate (YYYY-MM-DD), rawExpiryText (verbatim printed expiry string), lotNumber, rawLotText (verbatim printed lot/batch string), manufacturer, storageInstruction, prescriptionRequired, controlledSubstanceRisk, tamperOrDamageSignals, unreadableFields, confidence, and a concise clinical summary.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              medicineName: { type: 'string' },
              genericSalts: {
                type: 'array',
                items: { type: 'string' },
                description: 'Exact active salts, chemical compounds, or drug names with strengths and units if visible.',
              },
              strength: { type: 'string' },
              dosageForm: {
                type: 'string',
                enum: [
                  'Tablets',
                  'Capsules',
                  'Liquid Bottle',
                  'Inhaler',
                  'Injection Vial',
                  'Saline Bag',
                  'Test Strips Box',
                ],
              },
              category: {
                type: 'string',
                enum: [
                  'Antibiotics',
                  'Chronic Care',
                  'Pain & Fever',
                  'Respiratory',
                  'Diabetes',
                  'IV & Hydration',
                  'Vitamins & Recovery',
                ],
              },
              expiryDate: {
                type: 'string',
                description: 'Normalized YYYY-MM-DD expiry date, or empty string if not legible.',
              },
              rawExpiryText: {
                type: 'string',
                description: 'Exact verbatim printed expiry characters seen on the packaging (e.g. "EXP 08/2028").',
              },
              lotNumber: { type: 'string' },
              rawLotText: {
                type: 'string',
                description: 'Exact verbatim printed lot/batch characters seen on the packaging (e.g. "B.No. AB4021").',
              },
              manufacturer: { type: 'string' },
              storageInstruction: {
                type: 'string',
                enum: [
                  'Room Temperature (15–25°C)',
                  'Cool & Dry (<25°C)',
                  'Refrigerated (2–8°C)',
                ],
              },
              prescriptionRequired: { type: 'boolean' },
              controlledSubstanceRisk: { type: 'boolean' },
              tamperOrDamageSignals: {
                type: 'array',
                items: { type: 'string' },
              },
              unreadableFields: {
                type: 'array',
                items: { type: 'string' },
                description: 'Fields that could not be clearly or confidently read from the image.',
              },
              confidence: {
                type: 'string',
                enum: ['high', 'medium', 'low'],
              },
              summary: { type: 'string' },
            },
            required: [
              'medicineName',
              'genericSalts',
              'strength',
              'dosageForm',
              'category',
              'expiryDate',
              'rawExpiryText',
              'lotNumber',
              'rawLotText',
              'manufacturer',
              'storageInstruction',
              'prescriptionRequired',
              'controlledSubstanceRisk',
              'tamperOrDamageSignals',
              'unreadableFields',
              'confidence',
              'summary',
            ],
          },
        },
      }
    );

    const parsed = parseJsonResponse<Record<string, unknown>>(
      interaction.output_text,
      'OCR scan returned an empty response.'
    );
    if (media.normalizedPreviewUrl) {
      parsed.normalizedPreviewUrl = media.normalizedPreviewUrl;
    }
    res.json(parsed);
  } catch (err) {
    sendRouteError(res, err, 'Failed to scan medicine packaging.');
  }
});

// ---------------------------------------------------------------------------
// 2. AI Prescription OCR Verification
// ---------------------------------------------------------------------------
app.post('/api/ai/verify-prescription', async (req: Request, res: Response) => {
  try {
    const {
      imageBase64,
      mimeType,
      requestedMedicineName,
      requestedGenericName,
      requestedStrength,
      requestedQuantity,
    } = req.body ?? {};

    if (typeof imageBase64 !== 'string' || imageBase64.length < 24) {
      res.status(400).json({ error: 'Please upload a valid prescription photo or PDF.' });
      return;
    }

    const media = await normalizeMediaForGemini(imageBase64, mimeType);
    const todayIso = new Date().toISOString().slice(0, 10);
    const ai = getGeminiClient();

    const interaction = await executeWithModelFallback(ai, {
      model: 'gemini-3.5-flash',
      store: false,
        system_instruction:
          'You are MediBridge Prescription Verification OCR Agent. Today is ' +
          todayIso +
          '. Carefully read both printed and handwritten prescription text character by character (supporting photos, scans, screenshots, rotated images, and PDFs). ' +
          'STRICT ACCURACY RULES:\n' +
          '1. Copy the exact verbatim printed/written prescription date text into rawRxDateText and normalize prescriptionDate to YYYY-MM-DD (or "" if unreadable).\n' +
          '2. Never guess illegible handwritten names, doses, or dates — leave unreadable strings empty and list them in unreadableFields (e.g. "Prescription date", "Prescriber signature", "Medication strength").\n' +
          '3. Match against the requested medicine by either brand name OR generic/active salt name AND check exact strength/units (e.g. 500 mg vs 250 mg is a mismatch).\n' +
          '4. Verify recency (within 12 months of ' + todayIso + '), prescriber/clinic header, and signature/stamp.\n' +
          '5. Flag anomalies: blurry/cut-off text, altered/crossed-out drug names or quantities, expired dates, missing doctor header/signature, controlled substance indicators, or dosage/quantity mismatches.\n' +
          '6. Be conservative: only return "Match Verified" (verified: true) when the drug/salt, strength, recency, and prescriber details are all clearly legible and match.',
        input: [
          media.contentBlock,
          {
            type: 'text',
            text:
              `Verify this prescription against the requested medicine donation:\n` +
              `- Requested Medicine: ${String(requestedMedicineName ?? '')}\n` +
              `- Generic / Active Salts: ${String(requestedGenericName ?? '')}\n` +
              `- Requested Strength: ${String(requestedStrength ?? '')}\n` +
              `- Requested Quantity: ${String(requestedQuantity ?? '')}\n` +
              `Return a strict, exact structured verification assessment including rawRxDateText and unreadableFields.`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verified: { type: 'boolean' },
              verdict: {
                type: 'string',
                enum: ['Match Verified', 'Needs Pharmacist Review', 'Rejected / Mismatch'],
              },
              patientName: { type: 'string' },
              prescriberName: { type: 'string' },
              prescriptionDate: { type: 'string' },
              rawRxDateText: {
                type: 'string',
                description: 'Exact verbatim date text printed or written on the prescription.',
              },
              medicationsDetected: {
                type: 'array',
                items: { type: 'string' },
              },
              matchesRequestedMedicine: { type: 'boolean' },
              matchesStrength: { type: 'boolean' },
              isDateRecent: { type: 'boolean' },
              hasPrescriberDetails: { type: 'boolean' },
              anomalyFlags: {
                type: 'array',
                items: { type: 'string' },
              },
              unreadableFields: {
                type: 'array',
                items: { type: 'string' },
                description: 'Fields that were blurry, obscured, handwritten illegibly, or missing.',
              },
              explanation: { type: 'string' },
            },
            required: [
              'verified',
              'verdict',
              'patientName',
              'prescriberName',
              'prescriptionDate',
              'rawRxDateText',
              'medicationsDetected',
              'matchesRequestedMedicine',
              'matchesStrength',
              'isDateRecent',
              'hasPrescriberDetails',
              'anomalyFlags',
              'unreadableFields',
              'explanation',
            ],
          },
        },
      }
    );

    const parsed = parseJsonResponse<Record<string, unknown>>(
      interaction.output_text,
      'Prescription verification returned an empty response.'
    );
    if (media.normalizedPreviewUrl) {
      parsed.normalizedPreviewUrl = media.normalizedPreviewUrl;
    }
    res.json(parsed);
  } catch (err) {
    sendRouteError(res, err, 'Failed to verify prescription.');
  }
});

// ---------------------------------------------------------------------------
// 3. AI Anomaly & Abuse Audit Assistant
// ---------------------------------------------------------------------------
app.post('/api/ai/audit-anomaly', async (req: Request, res: Response) => {
  try {
    const { itemType, record, existingFlags } = req.body ?? {};
    if (!record || typeof record !== 'object') {
      res.status(400).json({ error: 'Missing record payload to audit.' });
      return;
    }

    const ai = getGeminiClient();
    const interaction = await executeWithModelFallback(ai, {
      model: 'gemini-3.5-flash',
      store: false,
        system_instruction:
          'You are MediBridge Risk & Integrity Auditor. Review a medicine donation listing or allocation request for potential safety risks, fraud, hoarding, duplicate lots, controlled substance diversion, or OCR tampering. Return a concise, objective risk assessment and recommended action for a pharmacist/moderator.',
        input:
          `Audit this ${itemType === 'request' ? 'donation request' : 'medicine listing'}:\n` +
          `${JSON.stringify(record)}\n` +
          `Automated rule flags already detected: ${JSON.stringify(existingFlags ?? [])}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              riskLevel: { type: 'string', enum: ['low', 'moderate', 'high'] },
              findings: { type: 'array', items: { type: 'string' } },
              recommendedAction: { type: 'string' },
            },
            required: ['riskLevel', 'findings', 'recommendedAction'],
          },
        },
      }
    );

    const parsed = parseJsonResponse<Record<string, unknown>>(
      interaction.output_text,
      'Audit returned an empty response.'
    );
    res.json(parsed);
  } catch (err) {
    sendRouteError(res, err, 'Failed to run anomaly audit.');
  }
});

// Mount Vite in dev or serve built assets in production
const isProd = process.env.NODE_ENV === 'production';
if (!isProd) {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({
    server: {
      middlewareMode: true,
      hmr: false,
      ws: false,
    },
    appType: 'spa',
  });
  // Vite 8 injects /@vite/client and unconditionally calls transport.connect()
  // even when hmr: false & ws: false, causing "WebSocket closed without opened."
  // behind HTTPS dev proxies where no HMR WebSocket port is exposed.
  app.get('/@vite/client', async (_req, res, next) => {
    try {
      const transformed = await vite.transformRequest('/@vite/client');
      if (!transformed?.code) {
        next();
        return;
      }
      let patched = transformed.code.replace(
        'transport.connect(createHMRHandler(handleMessage));',
        '/* HMR WebSocket disabled in proxy dev mode */'
      );
      patched = patched.replace(
        /else throw new SendBeforeConnectError\([^)]*\);/g,
        'else return;'
      );
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(patched);
    } catch (err) {
      next(err);
    }
  });

  // Stub out dev PWA virtual modules so no HMR dev messages are triggered
  app.get('/@vite-plugin-pwa/*', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.send('export default function() {}; export function registerSW() { return async () => {}; };');
  });

  app.use(vite.middlewares);
} else {
  const distPath = path.resolve(__dirname, 'dist');
  app.use(express.static(distPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`MediBridge server listening on http://localhost:${PORT}`);
});
