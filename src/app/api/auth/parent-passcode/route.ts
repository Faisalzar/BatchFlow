import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { reportSystemError } from '@/lib/error-monitor';
import {
  buildParentPasswordCandidates,
  deriveSupabaseParentSecret,
  formatAccountIdentifier,
  isTempPasscodeExpired,
  validateCustomParentPasscode,
} from '@/lib/parent-auth';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import type { Profile } from '@/types/database';

export const runtime = 'nodejs';

const UpdateParentPasscodeSchema = z.object({
  currentPasscode: z.string().trim().max(128).optional().default(''),
  newPasscode: z.string().trim().min(6, 'Enter your new 6-digit PIN.').max(128),
});

export async function POST(req: NextRequest) {
  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return NextResponse.json({ ok: false, error: csrf.error }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:parent_passcode:${ip}`,
    RATE_LIMIT_POLICIES.auth_login
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl, 'Too many passcode change attempts. Wait a minute.');
  }

  try {
    if (!isSupabaseConfigured()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Passcode endpoint requires Supabase mode.' },
          { status: 503 }
        ),
        rl
      );
    }

    const supabase = await getSupabaseServerClient();
    const admin = getSupabaseAdminClient();
    if (!supabase || !admin) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Server configuration unavailable.' },
          { status: 503 }
        ),
        rl
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 }),
        rl
      );
    }

    const { data: profileData } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    const profile = (profileData as Profile | null) ?? null;
    if (!profile || profile.role !== 'parent') {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Parent account required.' }, { status: 403 }),
        rl
      );
    }

    if (isTempPasscodeExpired(profile)) {
      await recordSecurityAuditLog(
        {
          eventType: 'parent_temp_passcode_expired_logout',
          severity: 'warning',
          actorRole: 'parent',
          actorId: profile.id,
          actorName: profile.full_name,
          actorIdentifier: formatAccountIdentifier(profile),
          tuitionId: profile.tuition_id,
          portal: 'parent',
          details: '24-hour temporary passcode expired before parent updated PIN',
        },
        req
      );
      await supabase.auth.signOut().catch(() => null);
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            code: 'TEMP_PASSCODE_EXPIRED',
            error:
              'Your 24-hour temporary passcode has expired. Please ask your Primary Tutor to reset it again.',
          },
          { status: 403 }
        ),
        rl
      );
    }

    const raw = await req.json().catch(() => null);
    const parsed = UpdateParentPasscodeSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Invalid passcode format.' },
          { status: 400 }
        ),
        rl
      );
    }

    const { currentPasscode, newPasscode } = parsed.data;
    const validationErr = validateCustomParentPasscode(newPasscode);
    if (validationErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: validationErr }, { status: 400 }),
        rl
      );
    }

    // Require current passcode unless this is a mandatory first-time/reset change right after login
    if (!profile.must_change_passcode || currentPasscode.trim().length > 0) {
      if (!currentPasscode.trim()) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Enter your current PIN / passcode first.' },
            { status: 400 }
          ),
          rl
        );
      }

      const { url, anonKey } = getSupabaseEnv();
      const anonClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      let verified = false;
      for (const candidate of buildParentPasswordCandidates(currentPasscode)) {
        const check = await anonClient.auth.signInWithPassword({
          email: profile.email,
          password: candidate,
        });
        if (!check.error && check.data.user) {
          verified = true;
          break;
        }
      }

      if (!verified) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Current PIN / passcode is incorrect.' },
            { status: 401 }
          ),
          rl
        );
      }
    }

    const nextAuthSecret = deriveSupabaseParentSecret(newPasscode.trim());
    const { error: updAuthErr } = await admin.auth.admin.updateUserById(profile.id, {
      password: nextAuthSecret,
    });

    if (updAuthErr) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: updAuthErr.message || 'Could not update your PIN.' },
          { status: 400 }
        ),
        rl
      );
    }

    const nowIso = new Date().toISOString();
    await admin
      .from('profiles')
      .update({
        must_change_passcode: false,
        temp_passcode_expires_at: null,
        passcode_changed_at: nowIso,
      })
      .eq('id', profile.id);

    await recordSecurityAuditLog(
      {
        eventType: 'parent_passcode_changed',
        severity: 'info',
        actorRole: 'parent',
        actorId: profile.id,
        actorName: profile.full_name,
        actorIdentifier: formatAccountIdentifier(profile),
        tuitionId: profile.tuition_id,
        portal: 'parent',
        details: profile.must_change_passcode
          ? 'Parent replaced 24h temporary passcode with custom private PIN'
          : 'Parent updated custom PIN inside Parent Portal',
      },
      req
    );

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        passcodeChangedAt: nowIso,
      }),
      rl
    );
  } catch (err) {
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/auth/parent-passcode',
      message: err instanceof Error ? err.message : 'Unexpected parent passcode update error',
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Unable to update your PIN right now.' },
        { status: 500 }
      ),
      rl
    );
  }
}
