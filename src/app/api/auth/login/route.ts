import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import { reportSystemError } from '@/lib/error-monitor';
import { buildParentPasswordCandidates, checkPortalRoleMismatch } from '@/lib/parent-auth';
import { normalizePhone10, sanitizePhoneInput } from '@/lib/phone';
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
  email: z
    .string()
    .trim()
    .min(3, 'Enter your email address or 10-digit parent mobile.')
    .max(160),
  password: z.string().min(1, 'Password or passcode is required.').max(256),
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
    const rawIdentifier = parsed.data.email.trim();
    const isEmailIdentifier = rawIdentifier.includes('@');
    const cleanPhone10 =
      portal === 'parent' && !isEmailIdentifier
        ? normalizePhone10(sanitizePhoneInput(rawIdentifier))
        : '';

    if ((portal !== 'parent' || isEmailIdentifier) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error:
              portal === 'parent'
                ? 'Enter a valid 10-digit parent mobile number or email address.'
                : 'Please enter a valid email address.',
          },
          { status: 400 }
        ),
        ipLimit
      );
    }

    if (portal === 'parent' && !isEmailIdentifier && cleanPhone10.length !== 10) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error: 'Enter your registered 10-digit parent mobile number (or email).',
          },
          { status: 400 }
        ),
        ipLimit
      );
    }

    const cleanEmail = isEmailIdentifier ? rawIdentifier.toLowerCase() : '';
    const cleanIdentifierKey = cleanPhone10 ? `phone:${cleanPhone10}` : cleanEmail;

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
      `api:auth_login_acct:${cleanIdentifierKey}`,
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

    let data: Awaited<ReturnType<typeof anonClient.auth.signInWithPassword>>['data'] | null = null;
    let error: Awaited<ReturnType<typeof anonClient.auth.signInWithPassword>>['error'] | null = null;

    if (portal === 'parent' && cleanPhone10) {
      const adminLookup = getSupabaseAdminClient();
      if (!adminLookup) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              error:
                'Mobile login requires server admin configuration (SUPABASE_SERVICE_ROLE_KEY).',
            },
            { status: 503 }
          ),
          ipLimit
        );
      }

      const { data: parentMatches } = await adminLookup
        .from('profiles')
        .select('id, email, phone, tuition_id, role')
        .eq('role', 'parent');

      const allPhoneMatches = (parentMatches ?? []).filter(
        (p) => normalizePhone10(p.phone) === cleanPhone10 && Boolean(p.email)
      );
      const candidates = allPhoneMatches.filter((p) => Boolean(p.tuition_id));

      if (candidates.length === 0 && allPhoneMatches.length > 0) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              error:
                'This Parent Portal account is no longer linked to an active class. Contact your coaching tutor.',
            },
            { status: 403 }
          ),
          ipLimit
        );
      }

      const passwordCandidates = buildParentPasswordCandidates(password);
      for (const candidateProfile of candidates) {
        for (const candidateSecret of passwordCandidates) {
          const attempt = await anonClient.auth.signInWithPassword({
            email: candidateProfile.email,
            password: candidateSecret,
          });
          if (!attempt.error && attempt.data.user && attempt.data.session) {
            data = attempt.data;
            error = null;
            break;
          }
          error = attempt.error;
        }
        if (data?.user && data?.session) break;
      }

      if (!data?.user && candidates.length === 0) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              error: 'No Parent Portal account found with that mobile number. Ask your tutor to verify your enrolled phone & 6-digit passcode.',
            },
            { status: 401 }
          ),
          ipLimit
        );
      }
    } else {
      const passwordCandidates =
        portal === 'parent' ? buildParentPasswordCandidates(password) : [password];
      for (const candidateSecret of passwordCandidates) {
        const attempt = await anonClient.auth.signInWithPassword({
          email: cleanEmail,
          password: candidateSecret,
        });
        data = attempt.data;
        error = attempt.error;
        if (!attempt.error && attempt.data.user && attempt.data.session) {
          break;
        }
      }
    }

    if (error || !data?.user || !data?.session) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error:
              portal === 'parent'
                ? 'Invalid parent mobile/email or 6-digit passcode.'
                : 'Invalid email or password.',
          },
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

    const roleError = checkPortalRoleMismatch(portal, resolvedRole);
    if (roleError) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error: roleError,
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
