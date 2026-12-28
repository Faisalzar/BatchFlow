import crypto from 'node:crypto';
import { resolveServerSecret } from '@/lib/crypto';

export function getAuthOtpSigningSecret(): string {
  return resolveServerSecret(['STUDENT_SESSION_SECRET', 'SUPABASE_SERVICE_ROLE_KEY']);
}

export function sha256HexSync(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const shown = local.slice(0, Math.min(2, local.length));
  return `${shown}${'*'.repeat(Math.max(2, local.length - shown.length))}@${domain}`;
}

export function signHmacToken<T extends { exp: number }>(payload: T): string {
  const raw = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthOtpSigningSecret())
    .update(raw)
    .digest('base64url');
  return `${raw}.${sig}`;
}

export function verifyHmacToken<T extends { exp?: number }>(token?: string | null): T | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [raw, sig] = parts;
  if (!raw || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getAuthOtpSigningSecret())
    .update(raw)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as T;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function getAesKey(): Buffer {
  return crypto.createHash('sha256').update(getAuthOtpSigningSecret()).digest();
}

export function sealEncryptedToken<T extends { exp: number }>(payload: T): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getAesKey(), iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(payload), 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${data.toString('base64url')}`;
}

export function openEncryptedToken<T extends { exp?: number }>(token?: string | null): T | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) return null;
  try {
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getAesKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as T;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface VerifiedEmailProof {
  email: string;
  purpose: 'tutor_email_verify';
  exp: number;
}

export function signTutorEmailVerificationProof(email: string): string {
  return signHmacToken<VerifiedEmailProof>({
    email: email.trim().toLowerCase(),
    purpose: 'tutor_email_verify',
    exp: Date.now() + 60 * 60 * 1000, // 1 hour to match the 1h verified email lock on /register
  });
}

export function verifyTutorEmailVerificationProof(
  token: string | undefined | null,
  expectedEmail: string
): boolean {
  const verified = verifyHmacToken<VerifiedEmailProof>(token);
  if (!verified || verified.purpose !== 'tutor_email_verify') return false;
  return verified.email === expectedEmail.trim().toLowerCase();
}

export interface VerifiedPhoneProof {
  phone: string;
  purpose: 'tutor_whatsapp_verify';
  exp: number;
}

export function signTutorPhoneVerificationProof(phone10: string): string {
  return signHmacToken<VerifiedPhoneProof>({
    phone: phone10.trim(),
    purpose: 'tutor_whatsapp_verify',
    exp: Date.now() + 60 * 60 * 1000,
  });
}

export function verifyTutorPhoneVerificationProof(
  token: string | undefined | null,
  expectedPhone10: string
): boolean {
  const verified = verifyHmacToken<VerifiedPhoneProof>(token);
  if (!verified || verified.purpose !== 'tutor_whatsapp_verify') return false;
  return verified.phone === expectedPhone10.trim();
}
