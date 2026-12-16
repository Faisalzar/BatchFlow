import { isSupabaseConfigured } from '@/lib/supabase/config';

export const STUDENT_COOKIE_NAME = 'classora_student_session';

export interface StudentSessionPayload {
  studentId: string;
  tuitionId: string;
  studentCode: string;
  mode: 'supabase' | 'local';
  exp: number;
}

const RUNTIME_SESSION_KEY = '__batchflowStudentSessionRuntimeSecret';

function getSecret(): string {
  const envSecret = process.env.STUDENT_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  if (process.env.VERCEL === '1' && isSupabaseConfigured()) {
    throw new Error('STUDENT_SESSION_SECRET is required in production.');
  }

  // Ephemeral runtime secret avoids static hardcoded credentials in source code
  const g = globalThis as Record<string, unknown>;
  if (typeof g[RUNTIME_SESSION_KEY] !== 'string' || !(g[RUNTIME_SESSION_KEY] as string).length) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    g[RUNTIME_SESSION_KEY] = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return g[RUNTIME_SESSION_KEY] as string;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getHmacKey(usage: 'sign' | 'verify'): Promise<CryptoKey> {
  const secretBytes = new TextEncoder().encode(getSecret());
  return crypto.subtle.importKey(
    'raw',
    secretBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage]
  );
}

export async function signStudentSession(payload: Omit<StudentSessionPayload, 'exp'>): Promise<string> {
  const fullPayload: StudentSessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const dataBytes = new TextEncoder().encode(JSON.stringify(fullPayload));
  const dataB64 = toBase64Url(dataBytes);
  const key = await getHmacKey('sign');
  const sigBuffer = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(dataB64));
  const sigB64 = toBase64Url(new Uint8Array(sigBuffer));
  return `${dataB64}.${sigB64}`;
}

export async function verifyStudentSession(token?: string | null): Promise<StudentSessionPayload | null> {
  if (!token || !token.includes('.')) return null;
  const [dataB64, sigB64] = token.split('.');
  if (!dataB64 || !sigB64) return null;
  try {
    const key = await getHmacKey('verify');
    const sigBytes = fromBase64Url(sigB64);
    const sigBuffer = sigBytes.buffer.slice(
      sigBytes.byteOffset,
      sigBytes.byteOffset + sigBytes.byteLength
    ) as ArrayBuffer;
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBuffer,
      new TextEncoder().encode(dataB64)
    );
    if (!ok) return null;
    const jsonStr = new TextDecoder().decode(fromBase64Url(dataB64));
    const parsed = JSON.parse(jsonStr) as StudentSessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value.trim());
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isSecureCookieContext(req: {
  headers: { get(name: string): string | null };
  nextUrl?: { protocol?: string };
}): boolean {
  if (process.env.VERCEL === '1') return true;
  if (req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() === 'https') return true;
  return req.nextUrl?.protocol === 'https:';
}
