import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import {
  listCorrectionRequestsForScope,
  updateLocalCorrectionStatus,
} from '@/lib/corrections-store';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import type { CorrectionRequest } from '@/types/database';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const AdminCorrectionActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('approve'),
    requestId: z.string().uuid(),
    mode: z.enum(['unlock', 'apply_now']).optional().default('unlock'),
    adminNote: z.string().trim().max(400).optional().default(''),
    overridePayload: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    action: z.literal('reject'),
    requestId: z.string().uuid(),
    adminNote: z.string().trim().min(3, 'Enter a short reason when rejecting.').max(400),
  }),
]);

async function authorizeSuperAdmin() {
  if (!isSupabaseConfigured()) {
    if (!isLocalDemoAllowed()) {
      return { ok: false as const, status: 503, error: 'Database authentication required in production.' };
    }
    return {
      ok: true as const,
      mode: 'local' as const,
      adminId: 'local-super-admin',
      adminEmail: 'batchflowofficial@gmail.com',
    };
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
    .select('role, email')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.role !== 'super_admin') {
    return { ok: false as const, status: 403, error: 'Forbidden — Super Admin only' };
  }

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel !== 'aal2') {
    return {
      ok: false as const,
      status: 403,
      error: 'Authenticator MFA verification required.',
    };
  }

  return {
    ok: true as const,
    mode: 'supabase' as const,
    adminId: user.id,
    adminEmail: profile.email || user.email || '',
  };
}

async function applySupabaseCorrection(
  reqRow: CorrectionRequest,
  overridePayload?: Record<string, unknown>
): Promise<{ ok: boolean; error?: string; appliedSummary: string }> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return { ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY is required.', appliedSummary: '' };
  }

  const target = { ...reqRow.requested_value, ...(overridePayload ?? {}) };

  if (reqRow.record_type === 'attendance') {
    const [parsedStudentId, parsedDate, parsedSession] = reqRow.record_id.split('|');
    const studentId = (target.studentId as string) || reqRow.student_id || parsedStudentId;
    const attendanceDate = (target.date as string) || parsedDate;
    const session = (target.session as string) || parsedSession || 'Morning';
    const nextStatus = String(target.status || 'present').toLowerCase();

    if (!studentId || !attendanceDate) {
      return { ok: false, error: 'Missing studentId or attendance date.', appliedSummary: '' };
    }

    if (nextStatus === 'clear') {
      const { error } = await admin
        .from('attendance')
        .delete()
        .eq('tuition_id', reqRow.tuition_id)
        .eq('student_id', studentId)
        .eq('attendance_date', attendanceDate)
        .eq('session', session);
      if (error) return { ok: false, error: error.message, appliedSummary: '' };

      // Ensure midnight EOD won't re-mark cleared manual override as absent automatically
      await admin
        .from('attendance_eod_exclusions')
        .upsert(
          {
            tuition_id: reqRow.tuition_id,
            student_id: studentId,
            attendance_date: attendanceDate,
          },
          { onConflict: 'student_id,attendance_date' }
        );
      return {
        ok: true,
        appliedSummary: `Cleared ${session} attendance on ${attendanceDate} by Admin`,
      };
    }

    if (!['present', 'late', 'absent'].includes(nextStatus)) {
      return { ok: false, error: 'Invalid requested attendance status.', appliedSummary: '' };
    }

    const { error } = await admin
      .from('attendance')
      .upsert(
        {
          tuition_id: reqRow.tuition_id,
          student_id: studentId,
          attendance_date: attendanceDate,
          session,
          status: nextStatus,
          marked_at: new Date().toISOString(),
          notes: `Admin override: ${reqRow.reason.slice(0, 120)}`,
          is_auto_eod: false,
        },
        { onConflict: 'student_id,attendance_date,session' }
      );
    if (error) return { ok: false, error: error.message, appliedSummary: '' };

    return {
      ok: true,
      appliedSummary: `Set ${session} attendance on ${attendanceDate} -> ${nextStatus.toUpperCase()}`,
    };
  }

  if (reqRow.record_type === 'homework_reopen') {
    const [parsedHwId, parsedStuId] = reqRow.record_id.split('|');
    const homeworkId = (target.homeworkId as string) || parsedHwId;
    const studentId = (target.studentId as string) || reqRow.student_id || parsedStuId;
    if (!homeworkId || !studentId) {
      return { ok: false, error: 'Missing homeworkId or studentId.', appliedSummary: '' };
    }
    const { error } = await admin
      .from('homework_status')
      .update({
        status: 'pending',
        tutor_feedback: `Reopened by Super Admin (${reqRow.reason.slice(0, 100)})`,
        updated_at: new Date().toISOString(),
      })
      .eq('tuition_id', reqRow.tuition_id)
      .eq('homework_id', homeworkId)
      .eq('student_id', studentId);
    if (error) return { ok: false, error: error.message, appliedSummary: '' };
    return { ok: true, appliedSummary: 'Homework submission reopened for student' };
  }

  if (reqRow.record_type === 'homework_review') {
    const [parsedHwId, parsedStuId] = reqRow.record_id.split('|');
    const homeworkId = (target.homeworkId as string) || parsedHwId;
    const studentId = (target.studentId as string) || reqRow.student_id || parsedStuId;
    const nextStatus = String(target.status || 'needs_revision');
    const nextFeedback = String(target.tutorFeedback ?? '').trim() || reqRow.reason;

    if (!homeworkId || !studentId || !['checked', 'needs_revision', 'pending'].includes(nextStatus)) {
      return { ok: false, error: 'Invalid homework review correction payload.', appliedSummary: '' };
    }

    const { error } = await admin
      .from('homework_status')
      .update({
        status: nextStatus,
        tutor_feedback: nextFeedback,
        updated_at: new Date().toISOString(),
      })
      .eq('tuition_id', reqRow.tuition_id)
      .eq('homework_id', homeworkId)
      .eq('student_id', studentId);
    if (error) return { ok: false, error: error.message, appliedSummary: '' };
    return { ok: true, appliedSummary: `Homework review updated to "${nextStatus}"` };
  }

  if (reqRow.record_type === 'test_score') {
    const [parsedTestId, parsedStuId] = reqRow.record_id.split('|');
    const testId = (target.testId as string) || parsedTestId;
    const studentId = (target.studentId as string) || reqRow.student_id || parsedStuId;
    const marksObtained = Number(target.marksObtained);
    const remarks = String(target.remarks ?? '').trim();

    if (!testId || !studentId || Number.isNaN(marksObtained) || marksObtained < 0) {
      return { ok: false, error: 'Invalid marks correction payload.', appliedSummary: '' };
    }

    const { error } = await admin
      .from('test_scores')
      .upsert(
        {
          tuition_id: reqRow.tuition_id,
          test_id: testId,
          student_id: studentId,
          marks_obtained: marksObtained,
          remarks,
        },
        { onConflict: 'test_id,student_id' }
      );
    if (error) return { ok: false, error: error.message, appliedSummary: '' };
    return { ok: true, appliedSummary: `Updated marks to ${marksObtained}` };
  }

  if (reqRow.record_type === 'fee') {
    const feeId = reqRow.record_id;
    const amountPaid = target.amountPaid !== undefined ? Number(target.amountPaid) : undefined;
    const amountDue = target.amountDue !== undefined ? Number(target.amountDue) : undefined;
    const paymentMode =
      target.paymentMode === 'upi' || target.paymentMode === 'cash'
        ? target.paymentMode
        : target.paymentMode === null
          ? null
          : undefined;
    const status =
      typeof target.status === 'string' &&
      ['unpaid', 'partial', 'verification_pending', 'paid'].includes(target.status)
        ? target.status
        : undefined;

    const patch: Record<string, unknown> = {};
    if (amountPaid !== undefined && !Number.isNaN(amountPaid)) patch.amount_paid = Math.max(0, amountPaid);
    if (amountDue !== undefined && !Number.isNaN(amountDue)) patch.amount_due = Math.max(0, amountDue);
    if (paymentMode !== undefined) patch.payment_mode = paymentMode;
    if (status !== undefined) patch.status = status;
    if (status === 'unpaid' || amountPaid === 0) {
      patch.status = 'unpaid';
      patch.amount_paid = 0;
      patch.paid_at = null;
      patch.receipt_number = null;
    }

    const { error } = await admin
      .from('fees')
      .update(patch)
      .eq('id', feeId)
      .eq('tuition_id', reqRow.tuition_id);
    if (error) return { ok: false, error: error.message, appliedSummary: '' };
    return { ok: true, appliedSummary: 'Fee ledger entry updated by Admin' };
  }

  if (reqRow.record_type === 'fee_installment') {
    const op = String(target.operation || 'adjust_installment');
    if (op === 'delete_plan') {
      const planId = String(target.planId || reqRow.record_id);
      const { error } = await admin
        .from('fee_plans')
        .delete()
        .eq('id', planId)
        .eq('tuition_id', reqRow.tuition_id);
      if (error) return { ok: false, error: error.message, appliedSummary: '' };
      return { ok: true, appliedSummary: 'Installment plan deleted by Admin' };
    }

    const instId = reqRow.record_id;
    const patch: Record<string, unknown> = {};
    if (target.amountPaid !== undefined) patch.amount_paid = Math.max(0, Number(target.amountPaid) || 0);
    if (target.paymentMode === 'upi' || target.paymentMode === 'cash') {
      patch.payment_mode = target.paymentMode;
    }
    if (
      typeof target.status === 'string' &&
      ['unpaid', 'partial', 'verification_pending', 'paid'].includes(target.status)
    ) {
      patch.status = target.status;
    }
    const { error } = await admin
      .from('fee_installments')
      .update(patch)
      .eq('id', instId)
      .eq('tuition_id', reqRow.tuition_id);
    if (error) return { ok: false, error: error.message, appliedSummary: '' };
    return { ok: true, appliedSummary: 'Installment entry updated by Admin' };
  }

  if (reqRow.record_type === 'certificate') {
    const certId = reqRow.record_id;
    const op = String(target.operation || 'delete');
    if (op === 'delete') {
      const { error } = await admin
        .from('student_certificates')
        .delete()
        .eq('id', certId)
        .eq('tuition_id', reqRow.tuition_id);
      if (error) return { ok: false, error: error.message, appliedSummary: '' };
      return { ok: true, appliedSummary: 'Issued certificate removed by Admin' };
    }
    const patch: Record<string, unknown> = {};
    if (typeof target.title === 'string' && target.title.trim()) patch.title = target.title.trim();
    if (typeof target.category === 'string' && target.category.trim()) patch.category = target.category.trim();
    if (typeof target.description === 'string') patch.description = target.description.trim();
    const { error } = await admin
      .from('student_certificates')
      .update(patch)
      .eq('id', certId)
      .eq('tuition_id', reqRow.tuition_id);
    if (error) return { ok: false, error: error.message, appliedSummary: '' };
    return { ok: true, appliedSummary: 'Certificate updated by Admin' };
  }

  return { ok: false, error: 'Unsupported correction record type.', appliedSummary: '' };
}

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:admin_corrections_get:${ip}`,
    RATE_LIMIT_POLICIES.admin_alerts
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const auth = await authorizeSuperAdmin();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      rl
    );
  }

  const requests = await listCorrectionRequestsForScope({ limit: 300 });
  return attachRateLimitHeaders(
    NextResponse.json({ ok: true, mode: auth.mode, requests }),
    rl
  );
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:admin_corrections_post:${ip}`,
    RATE_LIMIT_POLICIES.admin_alerts
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const auth = await authorizeSuperAdmin();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = AdminCorrectionActionSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || 'Invalid admin correction payload.' },
        { status: 400 }
      ),
      rl
    );
  }

  const body = parsed.data;

  if (!isSupabaseConfigured()) {
    const targetStatus =
      body.action === 'reject'
        ? 'rejected'
        : body.mode === 'apply_now'
          ? 'consumed'
          : 'approved';

    const updated = await updateLocalCorrectionStatus({
      requestId: body.requestId,
      status: targetStatus,
      reviewedBy: auth.adminId,
      adminNote: body.adminNote || null,
    });

    await recordSecurityAuditLog(
      {
        eventType:
          body.action === 'reject'
            ? 'admin_correction_rejected'
            : body.mode === 'apply_now'
              ? 'admin_correction_applied'
              : 'admin_unlock_granted',
        severity: 'warning',
        actorRole: 'super_admin',
        actorId: auth.adminId,
        actorIdentifier: auth.adminEmail,
        tuitionId: updated?.tuition_id ?? null,
        portal: 'admin',
        details: `${
          body.action === 'reject'
            ? 'Rejected'
            : body.mode === 'apply_now'
              ? 'Applied directly'
              : 'Granted 1-time edit permission for'
        } request ${body.requestId}${body.adminNote ? ` (${body.adminNote})` : ''}`,
      },
      req
    );

    return attachRateLimitHeaders(
      NextResponse.json({ ok: true, mode: 'local', request: updated }),
      rl
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Database admin client unavailable.' }, { status: 500 }),
      rl
    );
  }

  const { data: existingData, error: fetchErr } = await admin
    .from('correction_requests')
    .select('*')
    .eq('id', body.requestId)
    .maybeSingle();

  const existing = existingData as CorrectionRequest | null;
  if (fetchErr || !existing) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Correction request not found.' }, { status: 404 }),
      rl
    );
  }

  if (existing.status !== 'pending') {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: `Request is already ${existing.status}.` }, { status: 409 }),
      rl
    );
  }

  let appliedSummary = body.action === 'reject' ? 'Rejected by Admin' : '';
  let nextStatus: 'approved' | 'consumed' | 'rejected' =
    body.action === 'reject' ? 'rejected' : 'approved';

  if (body.action === 'approve') {
    if (existing.record_type === 'homework_reopen' || body.mode === 'apply_now') {
      const applied = await applySupabaseCorrection(existing, body.overridePayload);
      if (!applied.ok) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: applied.error || 'Could not apply correction.' }, { status: 400 }),
          rl
        );
      }
      appliedSummary = applied.appliedSummary;
      nextStatus = body.mode === 'apply_now' ? 'consumed' : 'approved';
    } else {
      appliedSummary = 'Granted 1-time edit permission to Tutor (specific record card unlocked)';
      nextStatus = 'approved';
    }
  }

  const nowIso = new Date().toISOString();
  const { data: updatedRow, error: updErr } = await admin
    .from('correction_requests')
    .update({
      status: nextStatus,
      reviewed_by: auth.adminId,
      admin_note: body.adminNote || null,
      reviewed_at: nowIso,
      ...(nextStatus === 'consumed' ? { consumed_at: nowIso } : {}),
    })
    .eq('id', existing.id)
    .select('*')
    .single();

  if (updErr) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: updErr.message || 'Could not finalize request status.' }, { status: 500 }),
      rl
    );
  }

  await recordSecurityAuditLog(
    {
      eventType:
        body.action === 'reject'
          ? 'admin_correction_rejected'
          : nextStatus === 'consumed'
            ? 'admin_correction_applied'
            : 'admin_unlock_granted',
      severity: 'warning',
      actorRole: 'super_admin',
      actorId: auth.adminId,
      actorIdentifier: auth.adminEmail,
      tuitionId: existing.tuition_id,
      portal: 'admin',
      details: `[${existing.record_type}] ${existing.student_name || existing.record_id}: ${appliedSummary} (Requester reason: ${existing.reason})${body.adminNote ? ` · Admin note: ${body.adminNote}` : ''}`,
    },
    req
  );

  return attachRateLimitHeaders(
    NextResponse.json({ ok: true, mode: 'supabase', request: updatedRow }),
    rl
  );
}
