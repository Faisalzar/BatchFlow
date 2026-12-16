export interface ValidatedUploadSpec {
  ok: true;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | 'application/pdf';
  extension: 'jpg' | 'png' | 'webp' | 'gif' | 'pdf';
}

export interface RejectedUploadSpec {
  ok: false;
  error: string;
}

const DEFAULT_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_PDF_BYTES = 10 * 1024 * 1024;

function looksLikeTextMarkup(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 512);
  let text = '';
  for (let i = 0; i < sampleLen; i += 1) {
    text += String.fromCharCode(bytes[i]);
  }
  const lower = text.trimStart().toLowerCase();
  return (
    lower.startsWith('<svg') ||
    lower.startsWith('<?xml') ||
    lower.startsWith('<!doctype') ||
    lower.startsWith('<html') ||
    lower.startsWith('<script') ||
    lower.includes('<svg') ||
    lower.includes('<script')
  );
}

export function detectBinaryFileType(
  bytes: Uint8Array
): ValidatedUploadSpec | null {
  if (!bytes || bytes.length < 4) return null;
  if (looksLikeTextMarkup(bytes)) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ok: true, mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ok: true, mimeType: 'image/png', extension: 'png' };
  }

  // GIF: GIF87a / GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { ok: true, mimeType: 'image/gif', extension: 'gif' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ok: true, mimeType: 'image/webp', extension: 'webp' };
  }

  // PDF: %PDF-
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { ok: true, mimeType: 'application/pdf', extension: 'pdf' };
  }

  return null;
}

export function validateUploadedFileBytes(
  bytes: Uint8Array,
  options: {
    allowPdf?: boolean;
    declaredMime?: string;
    fileName?: string;
    maxBytes?: number;
  } = {}
): ValidatedUploadSpec | RejectedUploadSpec {
  const allowPdf = Boolean(options.allowPdf);
  const declared = (options.declaredMime || '').toLowerCase();

  if (declared.includes('svg') || /\.svg$/i.test(options.fileName || '')) {
    return {
      ok: false,
      error: 'SVG files are blocked for security. Upload PNG, JPG, WebP, or GIF images.',
    };
  }

  const detected = detectBinaryFileType(bytes);
  if (!detected) {
    return {
      ok: false,
      error: allowPdf
        ? 'Unsupported or invalid file content. Only real PNG, JPG, WebP, GIF images or PDF documents are allowed.'
        : 'Unsupported or invalid image file. Only real PNG, JPG, WebP, or GIF images are allowed.',
    };
  }

  if (detected.mimeType === 'application/pdf' && !allowPdf) {
    return {
      ok: false,
      error: 'PDF uploads are not supported here. Upload a PNG, JPG, WebP, or GIF image.',
    };
  }

  const limit =
    options.maxBytes ??
    (detected.mimeType === 'application/pdf' ? DEFAULT_MAX_PDF_BYTES : DEFAULT_MAX_IMAGE_BYTES);
  if (bytes.byteLength > limit) {
    const mb = Math.round((limit / (1024 * 1024)) * 10) / 10;
    return {
      ok: false,
      error: `File exceeds the ${mb} MB upload limit.`,
    };
  }

  return detected;
}
