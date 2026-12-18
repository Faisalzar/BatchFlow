import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import { reportSystemError } from '@/lib/error-monitor';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const LoginPayloadSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  password: z.string().min(1, 'Password is required.').max(256),
  portal: z.enum(['tutor', 'parent', 'admin']).optional().default('tutor'),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const ipLimit = await checkDistributedRateLimit(
    `api:auth_login:${ip}`,
    RATE_LIMIT_POLICIES.auth_login
  );
  if (!ipLimit.allowed) {
    return createRateLimitResponse(
      ipLimit,
      'Too many login attempts from your IP. Please wait a few minutes before retrying.'
    );
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = LoginPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Invalid login credentials.' },
          { status: 400 }
        ),
        ipLimit
      );
    }

    const { password, portal, honeypot, botToken, turnstileToken } = parsed.data;
    const cleanEmail = parsed.data.email.trim().toLowerCase();

    const botCheck = await verifyBotAndCsrf({
      req,
      honeypot,
      botToken,
      turnstileToken,
    });
    if (!botCheck.ok) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, code: botCheck.code, error: botCheck.error },
          { status: botCheck.status }
        ),
        ipLimit
      );
    }

    // Per-email credential stuffing protection across distributed IPs (max 5 failed attempts / 10 mins)
    const acctLimit = await checkDistributedRateLimit(
      `api:auth_login_acct:${cleanEmail}`,
      RATE_LIMIT_POLICIES.auth_login_account
    );
    if (!acctLimit.allowed) {
      return createRateLimitResponse(
        acctLimit,
        'Too many login attempts for this account. Wait a few minutes or use Forgot Password.'
      );
    }

    if (!isSupabaseConfigured()) {
      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          mode: 'local',
        }),
        ipLimit
      );
    }

    const { url, anonKey } = getSupabaseEnv();
    const anonClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await anonClient.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.user || !data.session) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Invalid email or password.' },
          { status: 401 }
        ),
        ipLimit
      );
    }

    const admin = getSupabaseAdminClient();
    const authedClient =
      admin ||
      createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
      });

    const { data: prof } = await authedClient
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .maybeSingle();

    const resolvedRole = (prof?.role as string) ?? 'tutor';
    const isAdminRole = resolvedRole === 'super_admin' || resolvedRole === 'admin';

    if (isAdminRole && portal !== 'admin') {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error:
              'Administrator credentials are disabled on Tutor and Parent login. Open /admin directly to sign in.',
          },
          { status: 403 }
        ),
        ipLimit
      );
    }

    if (portal === 'admin' && !isAdminRole) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error:
              'Access denied. Only authorized BatchFlow platform administrators can sign in on /admin.',
          },
          { status: 403 }
        ),
        ipLimit
      );
    }

    let mfaStatus: 'none' | 'challenge_required' | 'enroll_required' = 'none';
    let factorId: string | null = null;

    if (portal === 'admin' && isAdminRole) {
      try {
        if (admin) {
          const { data: factorsData } = await admin.auth.admin.mfa.listFactors({
            userId: data.user.id,
          });
          const verifiedTotp = factorsData?.factors?.find(
            (f) => f.factor_type === 'totp' && f.status === 'verified'
          );
          if (verifiedTotp?.id) {
            mfaStatus = 'challenge_required';
            factorId = verifiedTotp.id;
          } else {
            mfaStatus = 'enroll_required';
          }
        } else {
          const userClient = createClient(url, anonKey, {
            auth: { autoRefreshToken: false, persistSession: false },
            global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
          });
          const { data: factorsData } = await userClient.auth.mfa.listFactors();
          const verifiedTotp = factorsData?.totp?.find((f) => f.status === 'verified');
          if (verifiedTotp?.id) {
            mfaStatus = 'challenge_required';
            factorId = verifiedTotp.id;
          } else {
            mfaStatus = 'enroll_required';
          }
        }
      } catch {
        mfaStatus = 'enroll_required';
      }
    }

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        mode: 'supabase',
        role: resolvedRole,
        mfaStatus,
        factorId,
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        },
      }),
      ipLimit
    );
  } catch (err) {
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/auth/login',
      message: err instanceof Error ? err.message : 'Unexpected login error',
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Unable to sign in right now.' },
        { status: 500 }
      ),
      ipLimit
    );
  }
}
