import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import {
  createCorrectionRequestRecord,
  listCorrectionRequestsForScope,
} from '@/lib/corrections-store';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import type { Profile, Student, Tuition } from '@/types/database';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CreateCorrectionSchema = z.object({
  tuitionId: z.string().uuid().optional(),
  recordType: z.enum([
    'attendance',
    'homework_reopen',
    'homework_review',
    'fee',
    'fee_installment',
    'test_score',
    'certificate',
  ]),
  recordId: z.string().trim().min(1).max(200),
  studentId: z.string().uuid().nullable().optional(),
  studentName: z.string().trim().max(120).optional().default(''),
  summaryTitle: z.string().trim().min(2).max(200),
  currentValue: z.record(z.string(), z.unknown()).optional().default({}),
  requestedValue: z.record(z.string(), z.unknown()).optional().default({}),
  reason: z.string().trim().min(5, 'Please provide a clear reason (at least 5 characters).').max(600),
  requestedByName: z.string().trim().max(120).optional(),
  requestedByRole: z.enum(['tutor', 'student', 'parent']).optional(),
  requestedById: z.string().uuid().nullable().optional(),
});

async function resolveCallerIdentity(req: NextRequest): Promise<{
  ok: boolean;
  role?: 'tutor' | 'student' | 'parent' | 'super_admin';
  id?: string | null;
  name?: string;
  identifier?: string;
  tuitionId?: string | null;
  tuitionName?: string;
}> {
  const studentCookie = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const studentSession = await verifyStudentSession(studentCookie);

  if (isSupabaseConfigured()) {
    const supabase = await getSupabaseServerClient();
    const admin = getSupabaseAdminClient();
    if (supabase && admin) {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data: profData } = await admin
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        const prof = profData as Profile | null;
        if (prof && (prof.role === 'tutor' || prof.role === 'parent' || prof.role === 'super_admin')) {
          let tName = '';
          if (prof.tuition_id) {
            const { data: t } = await admin
              .from('tuitions')
              .select('name')
              .eq('id', prof.tuition_id)
              .maybeSingle();
            tName = (t as Pick<Tuition, 'name'> | null)?.name ?? '';
          }
          return {
            ok: true,
            role: prof.role,
            id: prof.id,
            name: prof.full_name,
            identifier: prof.email,
            tuitionId: prof.tuition_id,
            tuitionName: tName,
          };
        }
      }
    }

    if (studentSession) {
      const admin = getSupabaseAdminClient();
      let sName = studentSession.studentCode;
      let tName = '';
      if (admin) {
        const { data: sData } = await admin
          .from('students')
          .select('full_name')
          .eq('id', studentSession.studentId)
          .maybeSingle();
        sName = (sData as Pick<Student, 'full_name'> | null)?.full_name ?? sName;
        const { data: tData } = await admin
          .from('tuitions')
          .select('name')
          .eq('id', studentSession.tuitionId)
          .maybeSingle();
        tName = (tData as Pick<Tuition, 'name'> | null)?.name ?? '';
      }
      return {
        ok: true,
        role: 'student',
        id: studentSession.studentId,
        name: sName,
        identifier: studentSession.studentCode,
        tuitionId: studentSession.tuitionId,
        tuitionName: tName,
      };
    }

    return { ok: false };
  }

  // Local mode
  if (studentSession) {
    return {
      ok: true,
      role: 'student',
      id: studentSession.studentId,
      name: studentSession.studentCode,
      identifier: studentSession.studentCode,
      tuitionId: studentSession.tuitionId,
    };
  }
  return { ok: true };
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:correction_requests_get:${ip}`,
    RATE_LIMIT_POLICIES.student_upload
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const caller = await resolveCallerIdentity(req);
  if (!caller.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }),
      rl
    );
  }

  const sp = req.nextUrl.searchParams;
  const localTuitionId = !isSupabaseConfigured() ? sp.get('tuitionId') : null;
  const effectiveTuitionId = caller.tuitionId || localTuitionId;

  if (caller.role === 'super_admin') {
    const requests = await listCorrectionRequestsForScope({ limit: 250 });
    return attachRateLimitHeaders(NextResponse.json({ ok: true, requests }), rl);
  }

  if (!effectiveTuitionId) {
    return attachRateLimitHeaders(NextResponse.json({ ok: true, requests: [] }), rl);
  }

  const requests = await listCorrectionRequestsForScope({
    tuitionId: effectiveTuitionId,
    studentId: caller.role === 'student' ? caller.id : undefined,
    limit: 200,
  });

  return attachRateLimitHeaders(NextResponse.json({ ok: true, requests }), rl);
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:correction_requests_post:${ip}`,
    RATE_LIMIT_POLICIES.student_upload
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = CreateCorrectionSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || 'Invalid correction request.' },
        { status: 400 }
      ),
      rl
    );
  }

  const caller = await resolveCallerIdentity(req);
  if (!caller.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }),
      rl
    );
  }

  const body = parsed.data;
  const resolvedRole: 'tutor' | 'student' | 'parent' =
    caller.role && caller.role !== 'super_admin'
      ? caller.role
      : body.requestedByRole ?? 'tutor';
  const resolvedTuitionId = caller.tuitionId || (!isSupabaseConfigured() ? body.tuitionId : null);
  if (!resolvedTuitionId) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Active coaching workspace required.' }, { status: 400 }),
      rl
    );
  }

  const resolvedName = caller.name || body.requestedByName || 'Workspace User';
  const resolvedId = caller.id ?? body.requestedById ?? null;

  const created = await createCorrectionRequestRecord({
    tuitionId: resolvedTuitionId,
    requestedById: resolvedId,
    requestedByRole: resolvedRole,
    requestedByName: resolvedName,
    recordType: body.recordType,
    recordId: body.recordId,
    studentId: body.studentId ?? null,
    studentName: body.studentName,
    summaryTitle: body.summaryTitle,
    currentValue: body.currentValue,
    requestedValue: body.requestedValue,
    reason: body.reason,
  });

  if (!created.ok || !created.request) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: created.error || 'Could not save request.' }, { status: 500 }),
      rl
    );
  }

  await recordSecurityAuditLog(
    {
      eventType: 'correction_requested',
      severity: 'warning',
      actorRole: resolvedRole,
      actorId: resolvedId,
      actorName: resolvedName,
      actorIdentifier: caller.identifier || body.studentName || body.recordId,
      tuitionId: resolvedTuitionId,
      tuitionName: caller.tuitionName || '',
      portal: resolvedRole,
      details: `[${body.recordType}] ${body.summaryTitle} — Reason: ${body.reason}`,
    },
    req
  );

  return attachRateLimitHeaders(
    NextResponse.json({ ok: true, request: created.request }),
    rl
  );
}
