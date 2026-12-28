import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';

export interface RateLimitPolicy {
  name: string;
  maxRequests: number;
  windowSeconds: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtUnix: number;
  retryAfterSeconds: number;
  source: 'memory' | 'postgres';
}

export const RATE_LIMIT_POLICIES: Record<string, RateLimitPolicy> = {
  auth_login: { name: 'auth_login', maxRequests: 8, windowSeconds: 300 },
  auth_login_account: { name: 'auth_login_account', maxRequests: 5, windowSeconds: 600 },
  student_login: { name: 'student_login', maxRequests: 10, windowSeconds: 60 },
  student_pin_account: { name: 'student_pin_account', maxRequests: 6, windowSeconds: 300 },
  forgot_password: { name: 'forgot_password', maxRequests: 6, windowSeconds: 300 },
  verify_email: { name: 'verify_email', maxRequests: 10, windowSeconds: 300 },
  verify_whatsapp: { name: 'verify_whatsapp', maxRequests: 8, windowSeconds: 300 },
  auth_register: { name: 'auth_register', maxRequests: 8, windowSeconds: 60 },
  contact: { name: 'contact', maxRequests: 5, windowSeconds: 300 },
  inquiries: { name: 'inquiries', maxRequests: 6, windowSeconds: 300 },
  staff_invite: { name: 'staff_invite', maxRequests: 12, windowSeconds: 60 },
  student_upload: { name: 'student_upload', maxRequests: 30, windowSeconds: 60 },
  student_qr: { name: 'student_qr', maxRequests: 60, windowSeconds: 300 },
  push: { name: 'push', maxRequests: 30, windowSeconds: 60 },
  client_error: { name: 'client_error', maxRequests: 15, windowSeconds: 60 },
  admin_alerts: { name: 'admin_alerts', maxRequests: 30, windowSeconds: 60 },
  health: { name: 'health', maxRequests: 60, windowSeconds: 60 },
  api_global: { name: 'api_global', maxRequests: 120, windowSeconds: 60 },
};

interface MemoryBucket {
  timestamps: number[];
  windowMs: number;
  expiresAt: number;
}

const MAX_MEMORY_BUCKETS = 10_000;
const memoryBuckets = new Map<string, MemoryBucket>();

export function getClientIp(req: NextRequest): string {
  const realIp = req.headers.get('x-real-ip')?.trim();
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  const candidate = realIp || forwarded || cfIp || '127.0.0.1';
  // Keep key bounded and safe against header stuffing attacks
  return candidate.replace(/[^a-zA-Z0-9:._-]/g, '').slice(0, 64) || 'unknown';
}

function pruneMemoryBuckets(now: number) {
  if (memoryBuckets.size < MAX_MEMORY_BUCKETS) return;
  for (const [key, bucket] of memoryBuckets) {
    if (bucket.expiresAt <= now) {
      memoryBuckets.delete(key);
    }
    if (memoryBuckets.size < MAX_MEMORY_BUCKETS * 0.85) return;
  }
  while (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (!oldestKey) break;
    memoryBuckets.delete(oldestKey);
  }
}

export function checkMemoryRateLimit(
  bucketKey: string,
  policy: RateLimitPolicy
): RateLimitDecision {
  const now = Date.now();
  const windowMs = Math.max(1000, policy.windowSeconds * 1000);
  const cutoff = now - windowMs;

  pruneMemoryBuckets(now);

  const existing = memoryBuckets.get(bucketKey);
  const timestamps = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  if (timestamps.length >= policy.maxRequests) {
    const oldestInWindow = timestamps[0] ?? now;
    const retryAfterMs = Math.max(1000, oldestInWindow + windowMs - now);
    const retryAfterSeconds = Math.ceil(retryAfterMs / 1000);
    // Refresh insertion order for LRU behavior
    memoryBuckets.delete(bucketKey);
    memoryBuckets.set(bucketKey, {
      timestamps,
      windowMs,
      expiresAt: now + windowMs,
    });
    return {
      allowed: false,
      limit: policy.maxRequests,
      remaining: 0,
      resetAtUnix: Math.ceil((oldestInWindow + windowMs) / 1000),
      retryAfterSeconds,
      source: 'memory',
    };
  }

  timestamps.push(now);
  memoryBuckets.delete(bucketKey);
  memoryBuckets.set(bucketKey, {
    timestamps,
    windowMs,
    expiresAt: now + windowMs,
  });

  const remaining = Math.max(0, policy.maxRequests - timestamps.length);
  const oldestTs = timestamps[0] ?? now;
  return {
    allowed: true,
    limit: policy.maxRequests,
    remaining,
    resetAtUnix: Math.ceil((oldestTs + windowMs) / 1000),
    retryAfterSeconds: 0,
    source: 'memory',
  };
}

/**
 * Distributed Postgres rate limiter with Edge/memory fallback.
 * Uses plain fetch() against Supabase PostgREST RPC so this helper works in BOTH Edge & Node runtimes.
 */
export async function checkDistributedRateLimit(
  bucketKey: string,
  policy: RateLimitPolicy
): Promise<RateLimitDecision> {
  // Always guard fast locally in memory too so flood bursts never hammer Postgres unnecessarily
  const localCheck = checkMemoryRateLimit(`local:${bucketKey}`, policy);
  if (!localCheck.allowed) {
    return localCheck;
  }

  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!isSupabaseConfigured() || !serviceRoleKey) {
    return localCheck;
  }

  const { url } = getSupabaseEnv();
  if (!url) return localCheck;

  try {
    const res = await fetch(`${url}/rest/v1/rpc/check_rate_limit`, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_bucket_key: bucketKey,
        p_max_requests: policy.maxRequests,
        p_window_seconds: policy.windowSeconds,
      }),
      signal: AbortSignal.timeout(2500),
    });

    if (!res.ok) return localCheck;

    const rows = (await res.json().catch(() => null)) as
      | {
          allowed: boolean;
          remaining: number;
          retry_after_seconds: number;
          current_count: number;
        }[]
      | null;
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || typeof row.allowed !== 'boolean') return localCheck;

    const resetAtUnix = Math.ceil(Date.now() / 1000) + Math.max(1, row.retry_after_seconds || policy.windowSeconds);
    return {
      allowed: row.allowed,
      limit: policy.maxRequests,
      remaining: Math.max(0, row.remaining ?? 0),
      resetAtUnix,
      retryAfterSeconds: Math.max(0, row.retry_after_seconds ?? 0),
      source: 'postgres',
    };
  } catch {
    return localCheck;
  }
}

export function buildRateLimitHeaders(decision: RateLimitDecision): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(decision.limit),
    'X-RateLimit-Remaining': String(decision.remaining),
    'X-RateLimit-Reset': String(decision.resetAtUnix),
    'X-RateLimit-Policy': `${decision.limit};w=${Math.max(1, decision.resetAtUnix - Math.floor(Date.now() / 1000))}`,
  };
  if (!decision.allowed) {
    headers['Retry-After'] = String(Math.max(1, decision.retryAfterSeconds));
  }
  return headers;
}

export function createRateLimitResponse(
  decision: RateLimitDecision,
  customMessage?: string
): NextResponse {
  const waitSec = Math.max(1, decision.retryAfterSeconds);
  return NextResponse.json(
    {
      ok: false,
      code: 'RATE_LIMITED',
      error:
        customMessage ||
        `Too many requests from your connection. Please wait ${waitSec}s before trying again.`,
      retryAfterSeconds: waitSec,
    },
    {
      status: 429,
      headers: buildRateLimitHeaders(decision),
    }
  );
}

export function attachRateLimitHeaders(
  response: NextResponse,
  decision: RateLimitDecision
): NextResponse {
  const headers = buildRateLimitHeaders(decision);
  for (const [k, v] of Object.entries(headers)) {
    response.headers.set(k, v);
  }
  return response;
}
