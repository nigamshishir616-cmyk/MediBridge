export const OCR_ACCEPT_ATTRIBUTE =
  'image/*,.heic,.haik,.heif,.hif,.avif,.bmp,.dib,.tif,.tiff,.jfif,.pjpeg,.webp,.png,.jpg,.jpeg,.gif,.svg,.ico,.pdf,application/pdf';

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  jfif: 'image/jpeg',
  pjpeg: 'image/jpeg',
  pjp: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  dib: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  haik: 'image/heic',
  heif: 'image/heif',
  hif: 'image/heif',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
};

const DIRECT_LOSSLESS_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SERVER_CONVERT_MIMES = new Set([
  'image/heic',
  'image/heif',
  'image/tiff',
  'image/bmp',
  'image/gif',
  'image/avif',
  'image/svg+xml',
  'image/x-icon',
  'application/pdf',
]);

export interface PreparedOcrMedia {
  base64: string;
  mimeType: string;
  previewUrl: string | null;
  fileName: string;
  isPdf: boolean;
}

export function detectFileMimeType(file: File): string {
  const declared = (file.type || '').toLowerCase().trim();
  if (declared === 'image/jpg' || declared === 'image/pjpeg') return 'image/jpeg';
  if (declared === 'image/haik') return 'image/heic';
  if (declared.startsWith('image/') || declared === 'application/pdf') return declared;

  const dotIdx = file.name.lastIndexOf('.');
  if (dotIdx !== -1) {
    const ext = file.name.slice(dotIdx + 1).toLowerCase();
    if (EXT_TO_MIME[ext]) return EXT_TO_MIME[ext];
  }
  return '';
}

export function isSupportedOcrFile(file: File): boolean {
  const mime = detectFileMimeType(file);
  if (mime.startsWith('image/') || mime === 'application/pdf') return true;
  // Last resort: allow unknown extension so the server can sniff magic bytes
  return file.size > 0 && file.size <= 20 * 1024 * 1024;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function extractBase64(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

/**
 * Prepares any photo format (JPEG, PNG, WebP, HEIC, HEIF, AVIF, BMP, TIFF, GIF, SVG)
 * or PDF prescription for high-precision server OCR without rejecting mobile formats
 * or losing small embossed batch/expiry text to aggressive compression.
 */
export async function compressImageForOcr(
  file: File,
  maxDimension = 2400
): Promise<PreparedOcrMedia> {
  if (file.size === 0) {
    throw new Error('The selected file appears to be empty.');
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('File is larger than 20 MB. Please choose a smaller photo or PDF.');
  }

  const mimeType = detectFileMimeType(file) || 'application/octet-stream';
  const isPdf = mimeType === 'application/pdf';
  const dataUrl = await readAsDataUrl(file);
  const rawBase64 = extractBase64(dataUrl);

  // Rasterize SVG vector images client-side to PNG so OCR works even without server rsvg-convert.
  if (mimeType === 'image/svg+xml') {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Could not decode SVG image.'));
        el.src = dataUrl;
      });
      const rawW = img.naturalWidth || img.width || 1200;
      const rawH = img.naturalHeight || img.height || 1200;
      const scale = Math.min(2, maxDimension / Math.max(rawW, rawH));
      const width = Math.max(1, Math.round(rawW * scale));
      const height = Math.max(1, Math.round(rawH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const pngDataUrl = canvas.toDataURL('image/png');
        return {
          base64: extractBase64(pngDataUrl),
          mimeType: 'image/png',
          previewUrl: pngDataUrl,
          fileName: file.name,
          isPdf: false,
        };
      }
    } catch {
      // Fall through so server returns a clear 400 message if SVG cannot be decoded
    }
  }

  // Send PDFs, HEIC/HEIF, TIFF, BMP, GIF, AVIF, ICO, or unrecognized files directly
  // so the server handles lossless conversion with ImageMagick + magic-byte sniffing.
  if (SERVER_CONVERT_MIMES.has(mimeType) || !DIRECT_LOSSLESS_MIMES.has(mimeType)) {
    return {
      base64: rawBase64,
      mimeType,
      previewUrl: mimeType.startsWith('image/') && !['image/heic', 'image/heif', 'image/tiff', 'image/bmp'].includes(mimeType)
        ? dataUrl
        : null,
      fileName: file.name,
      isPdf,
    };
  }

  // If JPEG/PNG/WebP is already <= 3.5 MB, pass original untouched bytes for maximum OCR exactness.
  if (file.size <= 3.5 * 1024 * 1024) {
    return {
      base64: rawBase64,
      mimeType,
      previewUrl: dataUrl,
      fileName: file.name,
      isPdf: false,
    };
  }

  // Otherwise downscale gently with EXIF orientation honored and a white backdrop (no black transparency).
  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource | null = null;

    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
    } else {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode-failed'));
        el.src = dataUrl;
      });
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx || !drawSource) {
      return {
        base64: rawBase64,
        mimeType,
        previewUrl: dataUrl,
        fileName: file.name,
        isPdf: false,
      };
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(drawSource, 0, 0, width, height);
    const outDataUrl = canvas.toDataURL('image/jpeg', 0.94);

    if (typeof ImageBitmap !== 'undefined' && drawSource instanceof ImageBitmap) {
      drawSource.close();
    }

    return {
      base64: extractBase64(outDataUrl),
      mimeType: 'image/jpeg',
      previewUrl: outDataUrl,
      fileName: file.name,
      isPdf: false,
    };
  } catch {
    // Graceful fallback: send original bytes to server for ImageMagick normalization
    return {
      base64: rawBase64,
      mimeType,
      previewUrl: null,
      fileName: file.name,
      isPdf: false,
    };
  }
}
