import { NextRequest, NextResponse } from 'next/server';
import { listSecurityAuditLogs } from '@/lib/audit-log';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function authorizeSuperAdmin() {
  if (!isSupabaseConfigured()) {
    if (!isLocalDemoAllowed()) {
      return { ok: false as const, status: 503, error: 'Database authentication required in production.' };
    }
    return { ok: true as const, mode: 'local' as const };
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { ok: false as const, status: 500, error: 'Supabase client unavailable.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false as const, status: 401, error: 'Unauthorized' };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.role !== 'super_admin') {
    return { ok: false as const, status: 403, error: 'Forbidden — Admin access only' };
  }

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel !== 'aal2') {
    return {
      ok: false as const,
      status: 403,
      error: 'Authenticator MFA verification required.',
    };
  }

  return { ok: true as const, mode: 'supabase' as const };
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:admin_audit_logs:${ip}`,
    RATE_LIMIT_POLICIES.admin_alerts
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  const auth = await authorizeSuperAdmin();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      rl
    );
  }

  const logs = await listSecurityAuditLogs(250);
  return attachRateLimitHeaders(
    NextResponse.json({
      ok: true,
      mode: auth.mode,
      logs,
    }),
    rl
  );
}
