import crypto from 'node:crypto';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const DOOR_QR_TTL_MS = 20_000;

export interface DoorQrTokenPayload {
  v: 2;
  tid: string;
  sid: string;
  code: string;
  jti: string;
  iat: number;
  exp: number;
}

declare global {
  var __batchflowDoorQrSecret: string | undefined;
  var __batchflowUsedQrJtis: Map<string, number> | undefined;
}

function getDoorQrSecret(): string {
  const envSecret = process.env.STUDENT_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return `${envSecret}:door_qr_v2`;
  }
  if (process.env.VERCEL === '1' && isSupabaseConfigured()) {
    throw new Error('STUDENT_SESSION_SECRET is required in production for Door QR signing.');
  }
  if (!globalThis.__batchflowDoorQrSecret) {
    globalThis.__batchflowDoorQrSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalThis.__batchflowDoorQrSecret;
}

function getUsedJtiStore(): Map<string, number> {
  if (!globalThis.__batchflowUsedQrJtis) {
    globalThis.__batchflowUsedQrJtis = new Map();
  }
  return globalThis.__batchflowUsedQrJtis;
}

function toB64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromB64Url(val: string): Buffer {
  const padded = val.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

function signPayload(dataB64: string): string {
  return toB64Url(
    crypto.createHmac('sha256', getDoorQrSecret()).update(dataB64).digest()
  );
}

/**
 * Generates an ephemeral, single-use, 20-second signed Door Check-In QR token
 * exclusively for an authenticated Student Portal session.
 */
export function mintDoorQrToken(params: {
  tuitionId: string;
  studentId: string;
  studentCode: string;
  nowMs?: number;
}): {
  token: string;
  jti: string;
  issuedAt: number;
  expiresAt: number;
  ttlSeconds: number;
} {
  const iat = params.nowMs ?? Date.now();
  const exp = iat + DOOR_QR_TTL_MS;
  const jti = crypto.randomBytes(8).toString('hex');

  const payload: DoorQrTokenPayload = {
    v: 2,
    tid: params.tuitionId,
    sid: params.studentId,
    code: params.studentCode.trim().toUpperCase(),
    jti,
    iat,
    exp,
  };

  const dataB64 = toB64Url(Buffer.from(JSON.stringify(payload), 'utf8'));
  const sigB64 = signPayload(dataB64);

  return {
    token: `BFQR2:${dataB64}.${sigB64}`,
    jti,
    issuedAt: iat,
    expiresAt: exp,
    ttlSeconds: Math.round(DOOR_QR_TTL_MS / 1000),
  };
}

/**
 * Pure cryptographic + expiry check without consuming the single-use `jti`.
 */
export function parseAndVerifyDoorQrTokenSignature(
  rawToken: string,
  nowMs: number = Date.now()
):
  | { ok: true; payload: DoorQrTokenPayload }
  | { ok: false; reason: 'invalid' | 'static_disabled' | 'expired'; error: string } {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return { ok: false, reason: 'invalid', error: 'Empty QR token.' };
  }

  if (!trimmed.startsWith('BFQR2:')) {
    return {
      ok: false,
      reason: 'static_disabled',
      error:
        'Static or printed QR codes are disabled to prevent proxy attendance. Ask the student to open their live 20-second QR Pass inside the Student Portal.',
    };
  }

  const body = trimmed.slice(6);
  const dotIdx = body.indexOf('.');
  if (dotIdx <= 0) {
    return { ok: false, reason: 'invalid', error: 'Malformed live QR pass.' };
  }

  const dataB64 = body.slice(0, dotIdx);
  const sigB64 = body.slice(dotIdx + 1);
  if (!dataB64 || !sigB64) {
    return { ok: false, reason: 'invalid', error: 'Incomplete live QR signature.' };
  }

  const expectedSig = signPayload(dataB64);
  const actualBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    actualBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return { ok: false, reason: 'invalid', error: 'Invalid or tampered QR signature.' };
  }

  let parsed: DoorQrTokenPayload;
  try {
    parsed = JSON.parse(fromB64Url(dataB64).toString('utf8')) as DoorQrTokenPayload;
  } catch {
    return { ok: false, reason: 'invalid', error: 'Unreadable QR payload.' };
  }

  if (
    parsed.v !== 2 ||
    !parsed.tid ||
    !parsed.sid ||
    !parsed.code ||
    !parsed.jti ||
    typeof parsed.exp !== 'number'
  ) {
    return { ok: false, reason: 'invalid', error: 'Invalid live QR claims.' };
  }

  if (nowMs > parsed.exp) {
    return {
      ok: false,
      reason: 'expired',
      error:
        'QR expired (20-second limit). Screenshots cannot be used — ask the student to show the live refreshing QR screen.',
    };
  }

  return { ok: true, payload: parsed };
}

/**
 * Verifies AND permanently burns the single-use `jti` so a forwarded screenshot
 * cannot be scanned even if sent within the 20-second window.
 */
export async function verifyAndConsumeDoorQrToken(params: {
  rawToken: string;
  expectedTuitionId: string;
  nowMs?: number;
}): Promise<
  | { ok: true; payload: DoorQrTokenPayload }
  | { ok: false; error: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  const sigRes = parseAndVerifyDoorQrTokenSignature(params.rawToken, nowMs);
  if (!sigRes.ok) {
    return { ok: false, error: sigRes.error };
  }

  const { payload } = sigRes;
  if (payload.tid !== params.expectedTuitionId) {
    return {
      ok: false,
      error: 'This live QR Pass belongs to a different BatchFlow tuition workspace.',
    };
  }

  // Cleanup stale in-memory JTIs (> 2 minutes old)
  const store = getUsedJtiStore();
  for (const [k, expAt] of store.entries()) {
    if (nowMs > expAt + 120_000) {
      store.delete(k);
    }
  }

  if (store.has(payload.jti)) {
    return {
      ok: false,
      error:
        'This single-use QR ticket was already scanned once. Wait a few seconds for the next live QR refresh.',
    };
  }

  if (isSupabaseConfigured()) {
    const admin = getSupabaseAdminClient();
    if (admin) {
      const { error: insertErr } = await admin.from('qr_token_uses').insert({
        jti: payload.jti,
        tuition_id: payload.tid,
        student_id: payload.sid,
        used_at: new Date(nowMs).toISOString(),
      });
      if (insertErr) {
        if (insertErr.code === '23505') {
          return {
            ok: false,
            error:
              'This single-use QR ticket was already scanned once. Wait a few seconds for the next live QR refresh.',
          };
        }
        // If migration 017 hasn't run yet, still enforce in-memory single-use on the instance
        if (insertErr.code !== '42P01' && insertErr.code !== 'PGRST205') {
          return { ok: false, error: 'Could not verify single-use QR ticket.' };
        }
      }
    }
  }

  store.set(payload.jti, payload.exp);
  return { ok: true, payload };
}
