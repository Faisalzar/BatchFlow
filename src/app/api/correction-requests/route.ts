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
import { hasStaffPermission } from '@/lib/staff-permissions';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import type { CorrectionRequestRecordType, Profile, StaffPermissionKey, Student, Tuition } from '@/types/database';

function requiredPermForCorrectionType(recordType: CorrectionRequestRecordType): StaffPermissionKey {
  switch (recordType) {
    case 'attendance':
      return 'attendance';
    case 'homework_reopen':
    case 'homework_review':
      return 'homework';
    case 'fee':
    case 'fee_installment':
      return 'fees';
    case 'test_score':
      return 'tests';
    case 'certificate':
      return 'achievements';
  }
}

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
  status?: number;
  error?: string;
  role?: 'tutor' | 'student' | 'parent' | 'super_admin';
  id?: string | null;
  name?: string;
  identifier?: string;
  tuitionId?: string | null;
  tuitionName?: string;
  profile?: Profile | null;
  tuition?: Tuition | null;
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
          if (prof.role === 'tutor' && prof.staff_active === false) {
            return { ok: false, status: 403, error: 'Paused staff account cannot access corrections.' };
          }
          let tRow: Tuition | null = null;
          if (prof.tuition_id) {
            const { data: t } = await admin
              .from('tuitions')
              .select('*')
              .eq('id', prof.tuition_id)
              .maybeSingle();
            tRow = (t as Tuition | null) ?? null;
          }
          return {
            ok: true,
            role: prof.role,
            id: prof.id,
            name: prof.full_name,
            identifier: prof.email,
            tuitionId: prof.tuition_id,
            tuitionName: tRow?.name ?? '',
            profile: prof,
            tuition: tRow,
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
          .select('full_name, is_active, student_portal_enabled')
          .eq('id', studentSession.studentId)
          .eq('tuition_id', studentSession.tuitionId)
          .maybeSingle();
        const stuRow = sData as Pick<Student, 'full_name' | 'is_active' | 'student_portal_enabled'> | null;
        if (!stuRow || stuRow.is_active === false || stuRow.student_portal_enabled === false) {
          return { ok: false, status: 403, error: 'Student portal access disabled.' };
        }
        sName = stuRow.full_name ?? sName;
        const { data: tData } = await admin
          .from('tuitions')
          .select('name, is_active')
          .eq('id', studentSession.tuitionId)
          .maybeSingle();
        const tMeta = tData as Pick<Tuition, 'name' | 'is_active'> | null;
        if (tMeta?.is_active === false) {
          return { ok: false, status: 403, error: 'Workspace paused.' };
        }
        tName = tMeta?.name ?? '';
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

  if (!isLocalDemoAllowed()) {
    return { ok: false, status: 503, error: 'Database authentication required in production.' };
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
      NextResponse.json(
        { ok: false, error: caller.error || 'Unauthorized' },
        { status: caller.status ?? 401 }
      ),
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

  if (isSupabaseConfigured() && caller.role === 'parent') {
    const admin = getSupabaseAdminClient();
    const { data: parentKids } = admin
      ? await admin
          .from('students')
          .select('id')
          .eq('tuition_id', effectiveTuitionId)
          .eq('parent_id', caller.id ?? '')
      : { data: [] };
    const allowedStudentIds = new Set(((parentKids ?? []) as Array<{ id: string }>).map((k) => k.id));
    if (allowedStudentIds.size === 0) {
      return attachRateLimitHeaders(NextResponse.json({ ok: true, requests: [] }), rl);
    }
    const allInTuition = await listCorrectionRequestsForScope({
      tuitionId: effectiveTuitionId,
      limit: 200,
    });
    const scoped = allInTuition.filter((r) => r.student_id && allowedStudentIds.has(r.student_id));
    return attachRateLimitHeaders(NextResponse.json({ ok: true, requests: scoped }), rl);
  }

  const rawRequests = await listCorrectionRequestsForScope({
    tuitionId: effectiveTuitionId,
    studentId: caller.role === 'student' ? caller.id : undefined,
    limit: 200,
  });

  const filteredRequests =
    isSupabaseConfigured() && caller.role === 'tutor' && caller.profile
      ? rawRequests.filter((r) =>
          hasStaffPermission(
            caller.profile!,
            requiredPermForCorrectionType(r.record_type),
            caller.tuition
          )
        )
      : rawRequests;

  return attachRateLimitHeaders(NextResponse.json({ ok: true, requests: filteredRequests }), rl);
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
      NextResponse.json(
        { ok: false, error: caller.error || 'Unauthorized' },
        { status: caller.status ?? 401 }
      ),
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
  let validatedStudentId = body.studentId ?? null;
  let validatedStudentName = body.studentName;

  if (isSupabaseConfigured()) {
    const admin = getSupabaseAdminClient();
    if (!admin) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Server storage unavailable.' }, { status: 503 }),
        rl
      );
    }

    if (caller.role === 'student') {
      if (body.recordType !== 'homework_reopen') {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: 'Students can only request homework reopen.' }, { status: 403 }),
          rl
        );
      }
      const [hwId, recStudentId] = body.recordId.split('|');
      if (!hwId || recStudentId !== caller.id) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: 'Students can only request reopen for their own submissions.' }, { status: 403 }),
          rl
        );
      }
      const { data: hwRow } = await admin
        .from('homework')
        .select('id')
        .eq('id', hwId)
        .eq('tuition_id', resolvedTuitionId)
        .maybeSingle();
      if (!hwRow?.id) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: 'Assignment not found in your class.' }, { status: 404 }),
          rl
        );
      }
      validatedStudentId = caller.id ?? null;
      validatedStudentName = resolvedName;
    } else if (caller.role === 'parent') {
      if (!['homework_reopen', 'fee', 'fee_installment'].includes(body.recordType)) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: 'Parents can only request homework or fee reviews.' }, { status: 403 }),
          rl
        );
      }
      if (!validatedStudentId) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: 'Child student ID is required.' }, { status: 400 }),
          rl
        );
      }
      const { data: childRow } = await admin
        .from('students')
        .select('id, full_name')
        .eq('id', validatedStudentId)
        .eq('tuition_id', resolvedTuitionId)
        .eq('parent_id', caller.id ?? '')
        .maybeSingle();
      if (!childRow?.id) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: 'Child profile does not belong to your account.' }, { status: 403 }),
          rl
        );
      }
      validatedStudentName = childRow.full_name;
      if (body.recordType === 'homework_reopen') {
        const [, recStudentId] = body.recordId.split('|');
        if (recStudentId !== childRow.id) {
          return attachRateLimitHeaders(
            NextResponse.json({ ok: false, error: 'Record does not match selected child.' }, { status: 403 }),
            rl
          );
        }
      }
    } else if (caller.role === 'tutor' && caller.profile) {
      const needed = requiredPermForCorrectionType(body.recordType);
      if (!hasStaffPermission(caller.profile, needed, caller.tuition)) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: 'You do not have permission for this module.' }, { status: 403 }),
          rl
        );
      }
      if (validatedStudentId) {
        const { data: sRow } = await admin
          .from('students')
          .select('id, full_name')
          .eq('id', validatedStudentId)
          .eq('tuition_id', resolvedTuitionId)
          .maybeSingle();
        if (!sRow?.id) {
          return attachRateLimitHeaders(
            NextResponse.json({ ok: false, error: 'Student not found in your class.' }, { status: 403 }),
            rl
          );
        }
        validatedStudentName = sRow.full_name;
      }
    }
  }

  const created = await createCorrectionRequestRecord({
    tuitionId: resolvedTuitionId,
    requestedById: resolvedId,
    requestedByRole: resolvedRole,
    requestedByName: resolvedName,
    recordType: body.recordType,
    recordId: body.recordId,
    studentId: validatedStudentId,
    studentName: validatedStudentName,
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
