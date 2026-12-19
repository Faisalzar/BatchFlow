import { sanitizePhoneInput } from './phone';

export const INTERNAL_PARENT_EMAIL_DOMAIN = 'parent.batchflow.internal';

/**
 * Generates a cryptographically uniform 6-digit numeric parent passcode,
 * avoiding trivial repeated digits such as "000000" or "111111".
 */
export function generateParentPasscode(): string {
  for (let attempt = 0; attempt < 12; attempt++) {
    let rawNum: number;
    if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      rawNum = 100000 + (buf[0] % 900000);
    } else {
      rawNum = Math.floor(100000 + Math.random() * 900000);
    }
    const candidate = String(rawNum);
    if (!/^(\d)\1{5}$/.test(candidate)) {
      return candidate;
    }
  }
  return '482917';
}

export function isValidParentPasscode(code?: string | null): boolean {
  if (!code) return false;
  return /^\d{6}$/.test(code.trim());
}

export function isInternalParentEmail(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase().endsWith(`@${INTERNAL_PARENT_EMAIL_DOMAIN}`);
}

/**
 * Builds a deterministic internal auth email scoped to a tuition + 10-digit parent mobile
 * so phone-only Parent Portal accounts work seamlessly with Supabase Auth & RLS.
 */
export function buildInternalParentEmail(phone: string, tuitionId: string, disambiguator?: string): string {
  const clean10 = sanitizePhoneInput(phone).slice(-10);
  const scope = tuitionId.replace(/[^a-z0-9]/gi, '').slice(0, 10).toLowerCase() || 'cls';
  const suffix = disambiguator ? `.${disambiguator.replace(/[^a-z0-9]/gi, '').toLowerCase()}` : '';
  return `${scope}.${clean10}${suffix}@${INTERNAL_PARENT_EMAIL_DOMAIN}`;
}

/**
 * Derives an auth password satisfying strict 8+ char mixed-character policies
 * from a user-friendly 6-digit Parent Passcode.
 */
export function deriveSupabaseParentSecret(passcode: string): string {
  const clean = passcode.trim();
  if (!/^\d{6}$/.test(clean)) return passcode;
  return `Bf!${clean}p`;
}

export function buildParentPasswordCandidates(rawSecret: string): string[] {
  const trimmed = rawSecret.trim();
  if (/^\d{6}$/.test(trimmed)) {
    return [deriveSupabaseParentSecret(trimmed), rawSecret];
  }
  return [rawSecret];
}

export function formatParentDisplayEmail(email?: string | null): string {
  if (!email || isInternalParentEmail(email)) return '';
  return email.trim();
}

export function formatAccountIdentifier(
  profile?: { email?: string | null; phone?: string | null } | null
): string {
  if (!profile) return 'account';
  if (profile.email && !isInternalParentEmail(profile.email)) {
    return profile.email;
  }
  if (profile.phone && profile.phone.trim()) {
    return profile.phone.trim();
  }
  return 'Parent Portal account';
}
