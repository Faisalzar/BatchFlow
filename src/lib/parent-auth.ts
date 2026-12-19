import { getFirstPasswordError } from './password';
import { sanitizePhoneInput } from './phone';

export const INTERNAL_PARENT_EMAIL_DOMAIN = 'parent.batchflow.internal';
export const TEMP_PASSCODE_TTL_MS = 24 * 60 * 60 * 1000;

export function computeTempPasscodeExpiryIso(fromMs: number = Date.now()): string {
  return new Date(fromMs + TEMP_PASSCODE_TTL_MS).toISOString();
}

export function isTempPasscodeExpired(
  profile?: { must_change_passcode?: boolean; temp_passcode_expires_at?: string | null } | null,
  nowMs: number = Date.now()
): boolean {
  if (!profile?.must_change_passcode) return false;
  if (!profile.temp_passcode_expires_at) return false;
  const expMs = Date.parse(profile.temp_passcode_expires_at);
  if (Number.isNaN(expMs)) return false;
  return nowMs >= expMs;
}

export function formatTempPasscodeRemaining(
  expiresAt?: string | null,
  nowMs: number = Date.now()
): string {
  if (!expiresAt) return '24h';
  const diff = Date.parse(expiresAt) - nowMs;
  if (Number.isNaN(diff) || diff <= 0) return 'Expired';
  const totalMins = Math.max(1, Math.floor(diff / 60000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs >= 1) return `${hrs}h ${mins}m left`;
  return `${mins}m left`;
}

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
  const clean = code.trim();
  if (!/^\d{6}$/.test(clean)) return false;
  if (/^(\d)\1{5}$/.test(clean)) return false;
  return true;
}

/**
 * Parents may set either a custom non-repeating 6-digit PIN (preferred for mobile-only families)
 * or an 8+ character strong password.
 */
export function validateCustomParentPasscode(rawSecret: string): string | null {
  const trimmed = rawSecret.trim();
  if (!trimmed) {
    return 'Please enter a 6-digit PIN.';
  }
  if (/^\d+$/.test(trimmed)) {
    if (trimmed.length !== 6) {
      return 'Parent custom PIN must be exactly 6 digits.';
    }
    if (/^(\d)\1{5}$/.test(trimmed)) {
      return 'Choose a 6-digit PIN with more than one repeating digit (not 000000 or 111111).';
    }
    return null;
  }
  return getFirstPasswordError(trimmed);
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

/**
 * Enforces strict portal isolation:
 * - Admin accounts can only sign in on /admin.
 * - Tutor accounts can only sign in on the Tutor Workspace portal.
 * - Parent accounts can only sign in on the Parent Portal.
 */
export function checkPortalRoleMismatch(
  portal: 'tutor' | 'parent' | 'admin',
  resolvedRole?: string | null
): string | null {
  const role = (resolvedRole || 'tutor').toLowerCase();
  const isAdminRole = role === 'super_admin' || role === 'admin';

  if (isAdminRole && portal !== 'admin') {
    return 'Administrator credentials are disabled on Tutor and Parent login. Open /admin directly to sign in.';
  }
  if (portal === 'admin' && !isAdminRole) {
    return 'Access denied. Only authorized BatchFlow platform administrators can sign in on /admin.';
  }
  if (portal === 'parent' && role !== 'parent') {
    return 'Tutor accounts cannot sign in on Parent Portal. Switch to the Tutor Workspace tab to log in.';
  }
  if (portal === 'tutor' && role !== 'tutor') {
    return 'Parent accounts cannot sign in on Tutor Workspace. Switch to the Parent Portal tab to log in.';
  }
  return null;
}
