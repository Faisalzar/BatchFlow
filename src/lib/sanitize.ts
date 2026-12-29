const BIDI_OR_CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

export function stripControlChars(raw: string | null | undefined): string {
  return String(raw ?? '').replace(BIDI_OR_CTRL_RE, '').trim();
}

export function escapeHtml(raw: string | null | undefined): string {
  return stripControlChars(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Prevents Excel / Google Sheets CSV formula injection (=, +, -, @, tab, CR) and quotes RFC-4180 safely.
 */
export function escapeCsvFormulaCell(val: string | number | boolean | null | undefined): string {
  let s = String(val ?? '');
  const trimmedLeading = s.trimStart();
  if (/^[=+\-@\t\r]/.test(s) || /^[=+\-@\t\r]/.test(trimmedLeading)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Validates URLs rendered in links, homework attachments, or uploaded receipts.
 * Strictly blocks javascript:, vbscript:, data:text/html, data:image/svg+xml, backslash bypasses, and malformed schemes.
 */
export function sanitizeSafeUrl(
  raw: string | null | undefined,
  options?: { allowDataImage?: boolean; allowRelative?: boolean }
): string {
  const value = stripControlChars(raw);
  if (!value) return '';

  const allowDataImage = options?.allowDataImage ?? false;
  const allowRelative = options?.allowRelative ?? true;

  if (allowRelative && value.startsWith('/')) {
    if (value.startsWith('//') || value.includes('\\')) {
      return '';
    }
    return value;
  }

  if (allowDataImage && SAFE_RASTER_DATA_URI_RE.test(value)) {
    return value;
  }

  try {
    const schemeEnd = value.indexOf('://');
    if (schemeEnd > 0) {
      const rest = value.slice(schemeEnd + 3);
      if (rest.startsWith('/') || rest.startsWith('\\') || rest.slice(0, 64).includes('\\')) {
        return '';
      }
    }
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Restricts navigation URLs (e.g., Web Push notification click targets) strictly to same-origin paths.
 */
export function sanitizeSameOriginPath(raw: string | null | undefined, fallback = '/'): string {
  const value = stripControlChars(raw);
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return fallback;
  }
  return value;
}

export function sanitizeMediaUrlList(
  urls: Array<string | null | undefined> | null | undefined,
  options?: { allowDataImage?: boolean }
): string[] {
  if (!Array.isArray(urls)) return [];
  return urls
    .map((u) => sanitizeSafeUrl(u, { allowDataImage: options?.allowDataImage ?? true, allowRelative: true }))
    .filter(Boolean);
}
