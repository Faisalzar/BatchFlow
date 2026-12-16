import crypto from 'node:crypto';
import { isSupabaseConfigured } from '@/lib/supabase/config';

const EPHEMERAL_KEY = '__batchflowEphemeralServerSecret';

function getOrGenerateEphemeralSecret(): string {
  const g = globalThis as Record<string, unknown>;
  if (typeof g[EPHEMERAL_KEY] !== 'string' || !(g[EPHEMERAL_KEY] as string).length) {
    g[EPHEMERAL_KEY] = crypto.randomBytes(32).toString('hex');
  }
  return g[EPHEMERAL_KEY] as string;
}

/**
 * Resolves a server signing/encryption secret strictly in Node runtime.
 * Never falls back to a static hardcoded literal in source code.
 */
export function resolveServerSecret(
  envVarNames: string[] = ['DATA_ENCRYPTION_KEY', 'STUDENT_SESSION_SECRET', 'SUPABASE_SERVICE_ROLE_KEY']
): string {
  if (typeof window !== 'undefined') {
    throw new Error('Security violation: resolveServerSecret is server-only.');
  }
  for (const name of envVarNames) {
    const val = process.env[name]?.trim();
    if (val && val.length >= 16) {
      return val;
    }
  }
  if (process.env.VERCEL === '1' && isSupabaseConfigured()) {
    throw new Error(`Missing required server secret (${envVarNames.join(' or ')}) in production.`);
  }
  return getOrGenerateEphemeralSecret();
}

function deriveAes256Key(contextInfo: string): Buffer {
  const master = resolveServerSecret(['DATA_ENCRYPTION_KEY', 'STUDENT_SESSION_SECRET', 'SUPABASE_SERVICE_ROLE_KEY']);
  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(master, 'utf8'),
      Buffer.from('batchflow-v1-salt', 'utf8'),
      Buffer.from(contextInfo, 'utf8'),
      32
    )
  );
}

/**
 * Authenticated symmetric encryption (AES-256-GCM) for sensitive values (PII, PINs, tokens).
 */
export function encryptSensitiveValue(plaintext: string, contextInfo = 'batchflow-pii-v1'): string {
  const key = deriveAes256Key(contextInfo);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${authTag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

/**
 * Decrypts AES-256-GCM ciphertext created by encryptSensitiveValue().
 */
export function decryptSensitiveValue(payload: string, contextInfo = 'batchflow-pii-v1'): string | null {
  if (!payload || !payload.startsWith('v1.')) return null;
  const parts = payload.split('.');
  if (parts.length !== 4) return null;
  const [, ivB64, tagB64, cipherB64] = parts;
  try {
    const key = deriveAes256Key(contextInfo);
    const iv = Buffer.from(ivB64, 'base64url');
    const authTag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(cipherB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Per-record salted scrypt password/PIN hash (N=16384, r=8, p=1, keylen=32).
 */
export function hashSaltedSecret(secret: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret.trim(), salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

/**
 * Constant-time verification supporting salted scrypt$ hashes and legacy hex digests.
 */
export function verifySaltedSecret(candidate: string, storedHash: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed || !storedHash) return false;

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hexDigest] = parts;
    const derived = crypto.scryptSync(trimmed, salt, 32, { N: 16384, r: 8, p: 1 });
    const expected = Buffer.from(hexDigest, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  }

  // Legacy SHA-256 hex digest constant-time comparison
  const sha = crypto.createHash('sha256').update(trimmed).digest('hex');
  if (sha.length !== storedHash.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sha, 'utf8'), Buffer.from(storedHash, 'utf8'));
}
