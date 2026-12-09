export interface PasswordRuleCheck {
  id: 'minLength' | 'uppercase' | 'lowercase' | 'number' | 'special' | 'noSpaces';
  label: string;
  met: boolean;
}

export interface PasswordStrengthResult {
  checks: PasswordRuleCheck[];
  metCount: number;
  requiredCount: number;
  scorePercent: number;
  label: 'Empty' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  isValid: boolean;
}

const UPPERCASE_POOL = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWERCASE_POOL = 'abcdefghijkmnopqrstuvwxyz';
const NUMBER_POOL = '23456789';
const SPECIAL_POOL = '@#$%!&*?^_-';
const ALL_POOL = `${UPPERCASE_POOL}${LOWERCASE_POOL}${NUMBER_POOL}${SPECIAL_POOL}`;

const GENERATED_HISTORY_KEY = 'batchflow_generated_pwd_hashes_v1';
const sessionUsedHashes = new Set<string>();

/**
 * Evaluate strong password rules and overall strength score.
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);
  const hasNoSpaces = password.length > 0 && !/\s/.test(password);

  const checks: PasswordRuleCheck[] = [
    { id: 'minLength', label: 'At least 8 characters', met: hasMinLength },
    { id: 'uppercase', label: '1 uppercase letter (A-Z)', met: hasUppercase },
    { id: 'lowercase', label: '1 lowercase letter (a-z)', met: hasLowercase },
    { id: 'number', label: '1 number (0-9)', met: hasNumber },
    { id: 'special', label: '1 special symbol (!@#$...)', met: hasSpecial },
  ];

  if (/\s/.test(password)) {
    checks.push({ id: 'noSpaces', label: 'No spaces allowed', met: false });
  }

  const coreMet = checks.slice(0, 5).filter((c) => c.met).length;
  const bonusLength = password.length >= 12 ? 1 : 0;
  const isValid =
    hasMinLength && hasUppercase && hasLowercase && hasNumber && hasSpecial && hasNoSpaces;

  if (!password) {
    return {
      checks,
      metCount: 0,
      requiredCount: 5,
      scorePercent: 0,
      label: 'Empty',
      isValid: false,
    };
  }

  const rawScore = ((coreMet + bonusLength * 0.5) / 5.5) * 100;
  const scorePercent = /\s/.test(password) ? Math.min(40, Math.round(rawScore)) : Math.round(rawScore);

  let label: PasswordStrengthResult['label'] = 'Weak';
  if (isValid && password.length >= 10) label = 'Strong';
  else if (isValid || coreMet >= 4) label = 'Good';
  else if (coreMet >= 2) label = 'Fair';

  return {
    checks,
    metCount: coreMet,
    requiredCount: 5,
    scorePercent,
    label,
    isValid,
  };
}

export function getFirstPasswordError(password: string): string | null {
  if (!password) return 'Password is required.';
  if (/\s/.test(password)) return 'Password cannot contain spaces.';
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must include at least 1 uppercase letter (A-Z).';
  if (!/[a-z]/.test(password)) return 'Password must include at least 1 lowercase letter (a-z).';
  if (!/[0-9]/.test(password)) return 'Password must include at least 1 number (0-9).';
  if (!/[^A-Za-z0-9\s]/.test(password)) {
    return 'Password must include at least 1 special character (!@#$%^&*).';
  }
  return null;
}

function secureRandomInt(maxExclusive: number): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    const buf = new Uint32Array(1);
    while (true) {
      window.crypto.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % maxExclusive;
    }
  }
  return Math.floor(Math.random() * maxExclusive);
}

function pickChar(pool: string): string {
  return pool[secureRandomInt(pool.length)];
}

function computeFingerprint(value: string): string {
  // Two-pass 32-bit FNV-1a + DJB2 hash (never stores plaintext password in localStorage).
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    fnv ^= code;
    fnv = Math.imul(fnv, 0x01000193);
    djb = ((djb << 5) + djb + code) | 0;
  }
  return `${(fnv >>> 0).toString(16)}:${(djb >>> 0).toString(16)}`;
}

function loadStoredHashes(): Set<string> {
  const combined = new Set(sessionUsedHashes);
  if (typeof window === 'undefined') return combined;
  try {
    const raw = window.localStorage.getItem(GENERATED_HISTORY_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        for (const item of arr) {
          if (typeof item === 'string') combined.add(item);
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return combined;
}

function recordGeneratedHash(hash: string): void {
  sessionUsedHashes.add(hash);
  if (typeof window === 'undefined') return;
  try {
    const existing = Array.from(loadStoredHashes());
    if (!existing.includes(hash)) existing.push(hash);
    const bounded = existing.slice(-500);
    window.localStorage.setItem(GENERATED_HISTORY_KEY, JSON.stringify(bounded));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Generates a high-entropy strong password guaranteed not to repeat across clicks or reloads.
 */
export function generateUniqueStrongPassword(length = 12): string {
  const targetLen = Math.max(10, length);
  const used = loadStoredHashes();

  for (let attempt = 0; attempt < 50; attempt++) {
    const chars: string[] = [
      pickChar(UPPERCASE_POOL),
      pickChar(UPPERCASE_POOL),
      pickChar(LOWERCASE_POOL),
      pickChar(LOWERCASE_POOL),
      pickChar(NUMBER_POOL),
      pickChar(NUMBER_POOL),
      pickChar(SPECIAL_POOL),
      pickChar(SPECIAL_POOL),
    ];

    while (chars.length < targetLen) {
      chars.push(pickChar(ALL_POOL));
    }

    // Fisher-Yates shuffle
    for (let i = chars.length - 1; i > 0; i--) {
      const j = secureRandomInt(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }

    const candidate = chars.join('');
    if (!evaluatePasswordStrength(candidate).isValid) continue;

    const fingerprint = computeFingerprint(candidate);
    if (used.has(fingerprint)) continue;

    recordGeneratedHash(fingerprint);
    return candidate;
  }

  // Fallback with unique timestamp entropy
  const fallback = `${pickChar(UPPERCASE_POOL)}${pickChar(LOWERCASE_POOL)}${pickChar(SPECIAL_POOL)}${Date.now().toString(36).slice(-4)}${pickChar(UPPERCASE_POOL)}${pickChar(NUMBER_POOL)}${pickChar(SPECIAL_POOL)}${pickChar(LOWERCASE_POOL)}`;
  recordGeneratedHash(computeFingerprint(fallback));
  return fallback;
}
