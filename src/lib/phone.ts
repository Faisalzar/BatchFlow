/**
 * Sanitizes Indian mobile/WhatsApp inputs to at most 10 digits.
 * Handles pasted +91 / 0 prefixes cleanly.
 */
export function sanitizePhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.slice(0, 10);
}

/**
 * Extracts normalized 10-digit Indian mobile number from nullable DB/user input.
 */
export function normalizePhone10(raw?: string | null): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Validates that a phone number (when required or non-empty) has exactly 10 digits
 * and is not a trivial repeated-digit placeholder like 0000000000.
 */
export function getMobilePhoneError(
  raw: string | null | undefined,
  options?: { required?: boolean; label?: string }
): string | null {
  const required = options?.required ?? false;
  const label = options?.label ?? 'Mobile / WhatsApp number';
  const trimmed = (raw ?? '').trim();

  if (!trimmed) {
    return required ? `${label} is required (enter 10 digits).` : null;
  }

  const digits = sanitizePhoneInput(trimmed);
  if (digits.length !== 10 || !/^\d{10}$/.test(digits)) {
    return `${label} must be exactly 10 digits.`;
  }

  if (/^(\d)\1{9}$/.test(digits)) {
    return `Please enter a valid 10-digit ${label.toLowerCase()}.`;
  }

  return null;
}
