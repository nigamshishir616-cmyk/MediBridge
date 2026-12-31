import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
// Fast, exact, free-tier multimodal model (~3-5s latency vs 50-140s on gemini-helium)
const GEMINI_MODEL = 'gemini-3.5-flash-lite';
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const GEMINI_NATIVE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

const VALID_FORMS = [
  'Tablets',
  'Capsules',
  'Liquid Bottle',
  'Inhaler',
  'Injection Vial',
  'Saline Bag',
  'Test Strips Box',
] as const;

const VALID_CATEGORIES = [
  'Antibiotics',
  'Chronic Care',
  'Pain & Fever',
  'Respiratory',
  'Diabetes',
  'IV & Hydration',
  'Vitamins & Recovery',
] as const;

const VALID_STORAGE = [
  'Room Temperature (15–25°C)',
  'Cool & Dry (<25°C)',
  'Refrigerated (2–8°C)',
] as const;

const VALID_CONFIDENCE = ['high', 'medium', 'low'] as const;
const VALID_RX_VERDICTS = [
  'Match Verified',
  'Needs Pharmacist Review',
  'Rejected / Mismatch',
] as const;
const VALID_RISK_LEVELS = ['low', 'moderate', 'high'] as const;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractInteractionText(interaction: {
  output_text?: string;
  steps?: unknown[];
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim().length > 0) {
    return interaction.output_text.trim();
  }
  if (Array.isArray(interaction.steps)) {
    const parts: string[] = [];
    for (const step of interaction.steps) {
      if (!step || typeof step !== 'object') continue;
      const s = step as { type?: string; content?: unknown; text?: unknown };
      if (s.type === 'model_output') {
        if (typeof s.text === 'string') {
          parts.push(s.text);
        } else if (Array.isArray(s.content)) {
          for (const block of s.content) {
            if (
              block &&
              typeof block === 'object' &&
              (block as { type?: string }).type === 'text' &&
              typeof (block as { text?: unknown }).text === 'string'
            ) {
              parts.push((block as { text: string }).text);
            }
          }
        }
      }
    }
    return parts.join('').trim();
  }
  return '';
}

function parseJsonResponse<T>(rawText: string, fallbackMsg: string): T {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error(fallbackMsg);
  }
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(stripped) as T;
  } catch {
    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(stripped.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error(fallbackMsg);
  }
}

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
}

function oneOf<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  return typeof val === 'string' && (allowed as readonly string[]).includes(val)
    ? (val as T)
    : fallback;
}

function normalizeExpiryIso(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const clean = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const ym = clean.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ym) {
    const y = Number(ym[1]);
    const m = Number(ym[2]);
    if (m >= 1 && m <= 12) {
      const lastDay = new Date(y, m, 0).getDate();
      return `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    }
  }
  return '';
}

function detectMimeFromBuffer(buf: Buffer, declaredMime?: string): string {
  if (buf.length >= 4) {
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    const header6 = buf.subarray(0, 6).toString('ascii');
    if (header6 === 'GIF87a' || header6 === 'GIF89a') return 'image/gif';
    if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
    if (
      (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) ||
      (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a)
    ) {
      return 'image/tiff';
    }
    if (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return 'image/webp';
    }
    if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
      const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
      if (brand === 'avif' || brand === 'avis') return 'image/avif';
      if (
        ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heim', 'heis', 'hevm', 'hevs'].includes(
          brand
        )
      ) {
        return 'image/heic';
      }
    }
  }
  const cleanDeclared = typeof declaredMime === 'string' ? declaredMime.toLowerCase().trim() : '';
  if (cleanDeclared === 'image/jpg' || cleanDeclared === 'image/pjpeg') return 'image/jpeg';
  if (cleanDeclared === 'image/haik') return 'image/heic';
  if (cleanDeclared.startsWith('image/') || cleanDeclared === 'application/pdf') {
    return cleanDeclared;
  }
  return 'application/octet-stream';
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case 'image/heic':
    case 'image/heif':
      return '.heic';
    case 'image/avif':
      return '.avif';
    case 'image/tiff':
      return '.tiff';
    case 'image/bmp':
      return '.bmp';
    case 'image/gif':
      return '.gif';
    case 'image/svg+xml':
      return '.svg';
    case 'image/x-icon':
      return '.ico';
    case 'image/webp':
      return '.webp';
    case 'image/png':
      return '.png';
    case 'image/jpeg':
      return '.jpg';
    case 'application/pdf':
      return '.pdf';
    default:
      return '.img';
  }
}

async function normalizeMediaForGemini(
  base64: string,
  declaredMime?: string
): Promise<{
  base64: string;
  mimeType: string;
  normalizedPreviewUrl?: string;
}> {
  const cleanB64 = base64.replace(/^data:[^;]+;base64,/, '').trim();
  const rawBuffer = Buffer.from(cleanB64, 'base64');
  if (rawBuffer.length === 0) {
    throw new Error('The uploaded file is empty.');
  }
  if (rawBuffer.length > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds the 20 MB upload limit.');
  }

  const detectedMime = detectMimeFromBuffer(rawBuffer, declaredMime);
  if (GEMINI_NATIVE_MIMES.has(detectedMime)) {
    return {
      base64: rawBuffer.toString('base64'),
      mimeType: detectedMime,
    };
  }

  // Convert HEIC / HAIK / HEIF / AVIF / TIFF / BMP / GIF / ICO / SVG to oriented JPEG via ImageMagick
  const tmpId = crypto.randomUUID();
  const tmpDir = os.tmpdir();
  const inputPath = path.join(tmpDir, `medibridge-in-${tmpId}${extensionForMime(detectedMime)}`);
  const outputPath = path.join(tmpDir, `medibridge-out-${tmpId}.jpg`);

  try {
    await fs.promises.writeFile(inputPath, rawBuffer);
    await execFileAsync(
      'convert',
      [
        `${inputPath}[0]`,
        '-auto-orient',
        '-background',
        'white',
        '-alpha',
        'remove',
        '-alpha',
        'off',
        '-resize',
        '2000x2000>',
        '-quality',
        '92',
        outputPath,
      ],
      { timeout: 15000 }
    );
    const outBuffer = await fs.promises.readFile(outputPath);
    const outBase64 = outBuffer.toString('base64');
    return {
      base64: outBase64,
      mimeType: 'image/jpeg',
      normalizedPreviewUrl: `data:image/jpeg;base64,${outBase64}`,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'conversion failed';
    throw new Error(
      `Could not convert uploaded ${detectedMime} image for scanning (${detail}). Try saving it as JPG or PNG.`
    );
  } finally {
    await fs.promises.unlink(inputPath).catch(() => {});
    await fs.promises.unlink(outputPath).catch(() => {});
  }
}

async function runWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isTransient = /\b(503|504|ECONNRESET|ETIMEDOUT|fetch failed)\b/i.test(msg);
    if (!isTransient) throw err;
    await new Promise((resolve) => setTimeout(resolve, 600));
    return await fn();
  }
}

function classifyErrorStatus(message: string): number {
  if (message.includes('GEMINI_API_KEY')) return 500;
  if (/\b(429|RESOURCE_EXHAUSTED)\b/i.test(message)) return 429;
  if (/\b(403|PERMISSION_DENIED)\b/i.test(message)) return 403;
  if (
    message.includes('convert') ||
    message.includes('upload limit') ||
    message.includes('empty') ||
    message.includes('invalid')
  ) {
    return 400;
  }
  return 502;
}

const app = express();
app.use(express.json({ limit: '28mb' }));

app.get(['/api/health', '/api/status'], (_req, res) => {
  res.json({ ok: true, model: GEMINI_MODEL });
});

// Medicine Box / Blister Strip OCR using fast, exact, free-tier gemini-3.5-flash-lite
app.post(
  [
    '/api/ocr-medicine',
    '/api/ocr/medicine',
    '/api/ocr',
    '/api/scan-medicine',
    '/api/ocr-scan',
    '/api/ai/scan-medicine',
    '/api/ai/ocr-medicine',
    '/api/ai/ocr',
  ],
  async (req, res) => {
  try {
    const { base64, imageBase64, image, mimeType } = req.body as {
      base64?: string;
      imageBase64?: string;
      image?: string;
      mimeType?: string;
    };
    const rawData = base64 || imageBase64 || image;
    if (!rawData || typeof rawData !== 'string' || rawData.length < 32) {
      res.status(400).json({ error: 'Valid base64 image or PDF data is required.' });
      return;
    }

    const normalized = await normalizeMediaForGemini(rawData, mimeType);
    const inputBlock =
      normalized.mimeType === 'application/pdf'
        ? { type: 'document' as const, mime_type: 'application/pdf' as const, data: normalized.base64 }
        : { type: 'image' as const, mime_type: normalized.mimeType, data: normalized.base64 };

    const ai = getAiClient();
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction:
          'You are an exact pharmacy label OCR assistant. Extract ONLY text clearly visible on the medicine box, blister foil, bottle label, or PDF. Never invent expiry dates or lot numbers. Always read expiry (EXP, USE BY, BEST BEFORE) carefully—never confuse MFG/MFD manufacturing date with expiry. If only MM/YYYY or Month YYYY is printed, convert expiryDate to the last calendar day of that month (YYYY-MM-DD). If a field is unreadable or missing, return an empty string and include its name in unreadableFields.',
        input: [
          inputBlock,
          {
            type: 'text',
            text: 'Extract exact medicine details as structured JSON. Copy medicineName, genericSalts, strength, lotNumber, rawLotText, rawExpiryText, and manufacturer verbatim from the packaging. Flag controlledSubstanceRisk=true for opioids, benzodiazepines, stimulants, or Schedule II controlled substances. Report any visible broken seals, tears, opened strips, or moisture damage in tamperOrDamageSignals.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              medicineName: { type: 'string' },
              genericSalts: { type: 'array', items: { type: 'string' } },
              strength: { type: 'string' },
              dosageForm: { type: 'string', enum: [...VALID_FORMS] },
              category: { type: 'string', enum: [...VALID_CATEGORIES] },
              expiryDate: { type: 'string' },
              rawExpiryText: { type: 'string' },
              lotNumber: { type: 'string' },
              rawLotText: { type: 'string' },
              manufacturer: { type: 'string' },
              storageInstruction: { type: 'string', enum: [...VALID_STORAGE] },
              prescriptionRequired: { type: 'boolean' },
              controlledSubstanceRisk: { type: 'boolean' },
              tamperOrDamageSignals: { type: 'array', items: { type: 'string' } },
              unreadableFields: { type: 'array', items: { type: 'string' } },
              confidence: { type: 'string', enum: [...VALID_CONFIDENCE] },
              summary: { type: 'string' },
            },
            required: [
              'medicineName',
              'genericSalts',
              'strength',
              'dosageForm',
              'category',
              'expiryDate',
              'lotNumber',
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
      })
    );

    const rawText = extractInteractionText(interaction);
    const parsed = parseJsonResponse<Record<string, unknown>>(
      rawText,
      'Could not extract valid medicine details from the image. Try a clearer, well-lit photo.'
    );

    const result = {
      medicineName: typeof parsed.medicineName === 'string' ? parsed.medicineName.trim() : '',
      genericSalts: toStringArray(parsed.genericSalts),
      strength: typeof parsed.strength === 'string' ? parsed.strength.trim() : '',
      dosageForm: oneOf(parsed.dosageForm, VALID_FORMS, 'Tablets'),
      category: oneOf(parsed.category, VALID_CATEGORIES, 'Pain & Fever'),
      expiryDate: normalizeExpiryIso(parsed.expiryDate),
      rawExpiryText: typeof parsed.rawExpiryText === 'string' ? parsed.rawExpiryText.trim() : '',
      lotNumber:
        typeof parsed.lotNumber === 'string' ? parsed.lotNumber.trim().toUpperCase() : '',
      rawLotText: typeof parsed.rawLotText === 'string' ? parsed.rawLotText.trim() : '',
      manufacturer: typeof parsed.manufacturer === 'string' ? parsed.manufacturer.trim() : '',
      storageInstruction: oneOf(
        parsed.storageInstruction,
        VALID_STORAGE,
        'Room Temperature (15–25°C)'
      ),
      prescriptionRequired: Boolean(parsed.prescriptionRequired),
      controlledSubstanceRisk: Boolean(parsed.controlledSubstanceRisk),
      tamperOrDamageSignals: toStringArray(parsed.tamperOrDamageSignals),
      unreadableFields: toStringArray(parsed.unreadableFields),
      confidence: oneOf(parsed.confidence, VALID_CONFIDENCE, 'medium'),
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : 'Scanned packaging label successfully.',
      ...(normalized.normalizedPreviewUrl
        ? { normalizedPreviewUrl: normalized.normalizedPreviewUrl }
        : {}),
    };

    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to scan medicine packaging.';
    res.status(classifyErrorStatus(message)).json({ error: message });
  }
});

// Prescription Verification using fast, exact, free-tier gemini-3.5-flash-lite
app.post(
  [
    '/api/verify-rx',
    '/api/verify-prescription',
    '/api/rx-verify',
    '/api/ocr-rx',
    '/api/ai/verify-rx',
    '/api/ai/verify-prescription',
  ],
  async (req, res) => {
  try {
    const {
      base64,
      imageBase64,
      image,
      mimeType,
      requestedMedicineName,
      requestedGenericName,
      requestedStrength,
    } = req.body as {
      base64?: string;
      imageBase64?: string;
      image?: string;
      mimeType?: string;
      requestedMedicineName?: string;
      requestedGenericName?: string;
      requestedStrength?: string;
    };

    const rawData = base64 || imageBase64 || image;
    if (!rawData || typeof rawData !== 'string' || rawData.length < 32) {
      res.status(400).json({ error: 'Valid base64 prescription image or PDF is required.' });
      return;
    }

    const normalized = await normalizeMediaForGemini(rawData, mimeType);
    const inputBlock =
      normalized.mimeType === 'application/pdf'
        ? { type: 'document' as const, mime_type: 'application/pdf' as const, data: normalized.base64 }
        : { type: 'image' as const, mime_type: normalized.mimeType, data: normalized.base64 };

    const ai = getAiClient();
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction:
          'You are an exact prescription verification assistant supporting a licensed pharmacist. Never fabricate patient or prescriber details. If handwriting is unclear or any field is missing, choose "Needs Pharmacist Review" and list the issues in anomalyFlags and unreadableFields.',
        input: [
          inputBlock,
          {
            type: 'text',
            text: `Compare this prescription against the requested medicine:
- Requested name: ${String(requestedMedicineName ?? '').slice(0, 140)}
- Generic / salts: ${String(requestedGenericName ?? '').slice(0, 260)}
- Strength: ${String(requestedStrength ?? '').slice(0, 60)}
Today's date is ${new Date().toISOString().slice(0, 10)}. A prescription dated within the last 180 days is recent.`,
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              verified: { type: 'boolean' },
              verdict: { type: 'string', enum: [...VALID_RX_VERDICTS] },
              patientName: { type: 'string' },
              prescriberName: { type: 'string' },
              prescriptionDate: { type: 'string' },
              rawRxDateText: { type: 'string' },
              medicationsDetected: { type: 'array', items: { type: 'string' } },
              matchesRequestedMedicine: { type: 'boolean' },
              matchesStrength: { type: 'boolean' },
              isDateRecent: { type: 'boolean' },
              hasPrescriberDetails: { type: 'boolean' },
              anomalyFlags: { type: 'array', items: { type: 'string' } },
              unreadableFields: { type: 'array', items: { type: 'string' } },
              explanation: { type: 'string' },
            },
            required: [
              'verified',
              'verdict',
              'patientName',
              'prescriberName',
              'prescriptionDate',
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
      })
    );

    const rawText = extractInteractionText(interaction);
    const parsed = parseJsonResponse<Record<string, unknown>>(
      rawText,
      'Could not extract valid prescription verification details. Please upload a clearer photo.'
    );

    const verdict = oneOf(parsed.verdict, VALID_RX_VERDICTS, 'Needs Pharmacist Review');
    const result = {
      verified: Boolean(parsed.verified) && verdict === 'Match Verified',
      verdict,
      patientName: typeof parsed.patientName === 'string' ? parsed.patientName.trim() : '',
      prescriberName: typeof parsed.prescriberName === 'string' ? parsed.prescriberName.trim() : '',
      prescriptionDate: normalizeExpiryIso(parsed.prescriptionDate),
      rawRxDateText: typeof parsed.rawRxDateText === 'string' ? parsed.rawRxDateText.trim() : '',
      medicationsDetected: toStringArray(parsed.medicationsDetected),
      matchesRequestedMedicine: Boolean(parsed.matchesRequestedMedicine),
      matchesStrength: Boolean(parsed.matchesStrength),
      isDateRecent: Boolean(parsed.isDateRecent),
      hasPrescriberDetails: Boolean(parsed.hasPrescriberDetails),
      anomalyFlags: toStringArray(parsed.anomalyFlags),
      unreadableFields: toStringArray(parsed.unreadableFields),
      explanation:
        typeof parsed.explanation === 'string' && parsed.explanation.trim()
          ? parsed.explanation.trim()
          : 'Prescription scan completed. Please verify seals and details during physical handoff.',
      ...(normalized.normalizedPreviewUrl
        ? { normalizedPreviewUrl: normalized.normalizedPreviewUrl }
        : {}),
    };

    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to verify prescription.';
    res.status(classifyErrorStatus(message)).json({ error: message });
  }
});

// Anomaly Audit using fast, exact, free-tier gemini-3.5-flash-lite
app.post(
  [
    '/api/audit-anomaly',
    '/api/audit',
    '/api/anomaly-audit',
    '/api/ai/audit-anomaly',
    '/api/ai/audit',
  ],
  async (req, res) => {
  try {
    const { itemType, record, existingFlags } = req.body as {
      itemType?: 'listing' | 'request';
      record?: Record<string, unknown>;
      existingFlags?: string[];
    };

    if (!itemType || !record || typeof record !== 'object') {
      res.status(400).json({ error: 'itemType and record are required.' });
      return;
    }

    const ai = getAiClient();
    const interaction = await runWithRetry(() =>
      ai.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction:
          'You are a medicine donation safety and abuse-prevention reviewer. Assess shelf-life, packaging integrity, controlled-substance risk, quantity anomalies, and prescription completeness. Be concise and practical.',
        input: `Audit this medicine donation ${itemType} record:
Record: ${JSON.stringify(record).slice(0, 3000)}
Existing rule flags: ${JSON.stringify(Array.isArray(existingFlags) ? existingFlags.slice(0, 12) : [])}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              riskLevel: { type: 'string', enum: [...VALID_RISK_LEVELS] },
              findings: { type: 'array', items: { type: 'string' } },
              recommendedAction: { type: 'string' },
            },
            required: ['riskLevel', 'findings', 'recommendedAction'],
          },
        },
      })
    );

    const rawText = extractInteractionText(interaction);
    const parsed = parseJsonResponse<Record<string, unknown>>(
      rawText,
      'Could not complete anomaly audit response.'
    );

    res.json({
      riskLevel: oneOf(parsed.riskLevel, VALID_RISK_LEVELS, 'moderate'),
      findings: toStringArray(parsed.findings),
      recommendedAction:
        typeof parsed.recommendedAction === 'string' && parsed.recommendedAction.trim()
          ? parsed.recommendedAction.trim()
          : 'Verify seals, expiry date, and documentation visually before approving.',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to run anomaly audit.';
    res.status(classifyErrorStatus(message)).json({ error: message });
  }
});

// Consistent JSON 404 for unknown /api/* routes in both dev and production
app.use('/api', (req, res) => {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    availableEndpoints: [
      'GET /api/health',
      'POST /api/ocr-medicine',
      'POST /api/verify-rx',
      'POST /api/audit-anomaly',
    ],
  });
});

// JSON error handler for body-parser / Express errors (e.g. 413 Payload Too Large)
app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (!req.path.startsWith('/api/')) {
    next(err);
    return;
  }
  const status =
    err && typeof err === 'object' && 'status' in err && typeof err.status === 'number'
      ? err.status
      : 500;
  const message =
    status === 413
      ? 'Uploaded file is too large. Please upload a photo or PDF under 20 MB.'
      : err instanceof Error
        ? err.message
        : 'Unexpected server error.';
  res.status(status).json({ error: message });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.use((_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediBridge server listening on http://localhost:${PORT} (${GEMINI_MODEL})`);
  });
}

void startServer();
