import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import {
  findLocalApprovedUnlock,
  updateLocalCorrectionStatus,
} from '@/lib/corrections-store';
import { computeHomeworkApprovalStars, computeTestScoreStars } from '@/lib/media';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { hasStaffPermission } from '@/lib/staff-permissions';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { getTodayISO } from '@/lib/upi';
import type { CorrectionRequest, Profile, Tuition } from '@/types/database';

export const runtime = 'nodejs';

const ConsumeUnlockSchema = z.object({
  requestId: z.string().uuid().optional(),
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
  editPayload: z.record(z.string(), z.unknown()).default({}),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:correction_consume:${ip}`,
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
  const parsed = ConsumeUnlockSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || 'Invalid edit payload.' },
        { status: 400 }
      ),
      rl
    );
  }

  const body = parsed.data;

  if (!isSupabaseConfigured()) {
    if (!isLocalDemoAllowed()) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Database required in production.' }, { status: 503 }),
        rl
      );
    }
    const unlocked = body.tuitionId
      ? findLocalApprovedUnlock({
          tuitionId: body.tuitionId,
          recordType: body.recordType,
          recordId: body.recordId,
        })
      : null;

    if (!unlocked) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error: 'No active 1-time Admin edit unlock found for this record. It may already be relocked.',
          },
          { status: 409 }
        ),
        rl
      );
    }

    const updated = await updateLocalCorrectionStatus({
      requestId: unlocked.id,
      status: 'consumed',
    });

    await recordSecurityAuditLog(
      {
        eventType: 'correction_edit_consumed',
        severity: 'info',
        actorRole: 'tutor',
        tuitionId: body.tuitionId ?? unlocked.tuition_id ?? null,
        portal: 'tutor',
        details: `[${body.recordType}] ${body.recordId}: One-time Admin edit saved & record relocked (${JSON.stringify(body.editPayload).slice(0, 220)})`,
      },
      req
    );

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        mode: 'local',
        consumedRequestId: unlocked.id,
        request: updated,
      }),
      rl
    );
  }

  const supabase = await getSupabaseServerClient();
  const admin = getSupabaseAdminClient();
  if (!supabase || !admin) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Database unavailable.' }, { status: 500 }),
      rl
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }),
      rl
    );
  }

  const { data: profData } = await admin
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();
  const profile = profData as Profile | null;
  if (!profile || profile.role !== 'tutor' || !profile.tuition_id) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Tutor authorization required.' }, { status: 403 }),
      rl
    );
  }
  if (profile.staff_active === false) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Paused staff accounts cannot execute unlocked edits.' }, { status: 403 }),
      rl
    );
  }

  const { data: tuitionData } = await admin
    .from('tuitions')
    .select('*')
    .eq('id', profile.tuition_id)
    .maybeSingle();
  const tuition = tuitionData as Tuition | null;
  if (!tuition) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Tuition workspace not found.' }, { status: 403 }),
      rl
    );
  }

  // Enforce Co-Teacher role permission across ALL correction record types
  const permNeeded =
    body.recordType === 'attendance'
      ? 'attendance'
      : body.recordType === 'homework_review' || body.recordType === 'homework_reopen'
        ? 'homework'
        : body.recordType === 'fee' || body.recordType === 'fee_installment'
          ? 'fees'
          : body.recordType === 'test_score'
            ? 'tests'
            : body.recordType === 'certificate'
              ? 'achievements'
              : undefined;
  if (!permNeeded || !hasStaffPermission(profile, permNeeded, tuition)) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'You do not have permission for this module.' }, { status: 403 }),
      rl
    );
  }

  // Atomically verify & lock an active Admin unlock for THIS exact record only
  let query = admin
    .from('correction_requests')
    .select('*')
    .eq('tuition_id', tuition.id)
    .eq('record_type', body.recordType)
    .eq('record_id', body.recordId)
    .eq('status', 'approved')
    .order('reviewed_at', { ascending: false })
    .limit(1);

  if (body.requestId) {
    query = query.eq('id', body.requestId);
  }

  const { data: reqMatches } = await query;
  const unlockReq = (reqMatches as CorrectionRequest[] | null)?.[0] ?? null;
  if (!unlockReq) {
    return attachRateLimitHeaders(
      NextResponse.json(
        {
          ok: false,
          error:
            'No active Admin edit permission found for this record. Submit a new request to Super Admin.',
        },
        { status: 403 }
      ),
      rl
    );
  }

  // Atomically claim the 1-time unlock BEFORE applying target DB mutations (eliminates TOCTOU double-consume race)
  const nowIso = new Date().toISOString();
  const { data: claimedUnlock } = await admin
    .from('correction_requests')
    .update({
      status: 'consumed',
      consumed_at: nowIso,
    })
    .eq('id', unlockReq.id)
    .eq('tuition_id', tuition.id)
    .eq('status', 'approved')
    .select('*')
    .maybeSingle();

  if (!claimedUnlock) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'This 1-time edit permission was already used. Submit a new request if needed.' },
        { status: 409 }
      ),
      rl
    );
  }

  const rollbackClaim = async () => {
    await admin
      .from('correction_requests')
      .update({ status: 'approved', consumed_at: null })
      .eq('id', unlockReq.id)
      .eq('status', 'consumed');
  };

  const p = body.editPayload;
  let auditSummary = '';
  let updatedRecord: unknown = null;

  if (body.recordType === 'attendance') {
    const [parsedStudentId, parsedDate, parsedSession] = unlockReq.record_id.split('|');
    const studentId = unlockReq.student_id || parsedStudentId;
    const attendanceDate = parsedDate;
    const session = parsedSession || 'Morning';
    const nextStatus = String(p.status || '').toLowerCase();

    if (!['present', 'late', 'absent', 'clear'].includes(nextStatus)) {
      await rollbackClaim();
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Invalid attendance status.' }, { status: 400 }),
        rl
      );
    }

    if (nextStatus === 'clear') {
      const { error } = await admin
        .from('attendance')
        .delete()
        .eq('tuition_id', tuition.id)
        .eq('student_id', studentId)
        .eq('attendance_date', attendanceDate)
        .eq('session', session);
      if (error) {
        await rollbackClaim();
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
          rl
        );
      }
      await admin
        .from('attendance_eod_exclusions')
        .upsert(
          { tuition_id: tuition.id, student_id: studentId, attendance_date: attendanceDate },
          { onConflict: 'student_id,attendance_date' }
        );
      auditSummary = `Cleared ${session} attendance (${attendanceDate}) via 1-time Admin unlock`;
    } else {
      const { data: savedAtt, error } = await admin
        .from('attendance')
        .upsert(
          {
            tuition_id: tuition.id,
            student_id: studentId,
            attendance_date: attendanceDate,
            session,
            status: nextStatus,
            marked_at: new Date().toISOString(),
            notes: `Edited with Admin unlock (${unlockReq.reason.slice(0, 90)})`,
            is_auto_eod: false,
          },
          { onConflict: 'student_id,attendance_date,session' }
        )
        .select('*')
        .single();
      if (error) {
        await rollbackClaim();
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
          rl
        );
      }
      updatedRecord = savedAtt;
      auditSummary = `Updated ${session} attendance (${attendanceDate}) -> ${nextStatus.toUpperCase()} & relocked`;
    }
  } else if (body.recordType === 'homework_review') {
    const [homeworkId, studentId] = unlockReq.record_id.split('|');
    const nextStatus = String(p.status || '');
    const tutorFeedback = String(p.tutorFeedback ?? '').trim();
    if (!['checked', 'needs_revision'].includes(nextStatus)) {
      await rollbackClaim();
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Invalid homework review status.' }, { status: 400 }),
        rl
      );
    }

    const { data: prevHs } = await admin
      .from('homework_status')
      .select('star_awarded, stars_awarded')
      .eq('tuition_id', tuition.id)
      .eq('homework_id', homeworkId)
      .eq('student_id', studentId)
      .maybeSingle();

    const { data: hwRow } = await admin
      .from('homework')
      .select('due_date')
      .eq('id', homeworkId)
      .maybeSingle();

    const shouldAward =
      nextStatus === 'checked' && !(prevHs as { star_awarded?: boolean } | null)?.star_awarded;
    const awardAmount = shouldAward
      ? computeHomeworkApprovalStars((hwRow as { due_date?: string } | null)?.due_date, getTodayISO())
      : 0;

    const { data: savedHs, error } = await admin
      .from('homework_status')
      .update({
        status: nextStatus,
        tutor_feedback: tutorFeedback || (nextStatus === 'checked' ? 'Checked ⭐' : null),
        star_awarded:
          nextStatus === 'checked'
            ? true
            : Boolean((prevHs as { star_awarded?: boolean } | null)?.star_awarded),
        stars_awarded: shouldAward
          ? awardAmount
          : ((prevHs as { stars_awarded?: number } | null)?.stars_awarded ?? 0),
        updated_at: new Date().toISOString(),
      })
      .eq('tuition_id', tuition.id)
      .eq('homework_id', homeworkId)
      .eq('student_id', studentId)
      .select('*')
      .single();

    if (error) {
      await rollbackClaim();
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
        rl
      );
    }
    if (shouldAward && awardAmount > 0) {
      const { data: stuRow } = await admin
        .from('students')
        .select('stars_count')
        .eq('id', studentId)
        .maybeSingle();
      if (stuRow) {
        await admin
          .from('students')
          .update({ stars_count: Number((stuRow as { stars_count: number }).stars_count || 0) + awardAmount })
          .eq('id', studentId)
          .eq('tuition_id', tuition.id);
      }
    }
    updatedRecord = savedHs;
    auditSummary = `Updated homework review -> ${nextStatus} & relocked`;
  } else if (body.recordType === 'test_score') {
    const [testId, studentId] = unlockReq.record_id.split('|');
    const marksObtained = Number(p.marksObtained);
    const remarks = String(p.remarks ?? '').trim();
    if (!Number.isFinite(marksObtained) || marksObtained < 0) {
      await rollbackClaim();
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Invalid test marks value.' }, { status: 400 }),
        rl
      );
    }

    const { data: tRow } = await admin
      .from('tests')
      .select('max_marks')
      .eq('id', testId)
      .eq('tuition_id', tuition.id)
      .maybeSingle();
    const maxMarks = Number((tRow as { max_marks?: number } | null)?.max_marks ?? 100);
    if (marksObtained > maxMarks) {
      await rollbackClaim();
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: `Marks cannot exceed max marks (${maxMarks}).` }, { status: 400 }),
        rl
      );
    }
    const nextStars = computeTestScoreStars(marksObtained, maxMarks);

    const { data: savedScore, error } = await admin
      .from('test_scores')
      .upsert(
        {
          tuition_id: tuition.id,
          test_id: testId,
          student_id: studentId,
          marks_obtained: marksObtained,
          remarks,
          stars_awarded: nextStars,
        },
        { onConflict: 'test_id,student_id' }
      )
      .select('*')
      .single();

    if (error) {
      await rollbackClaim();
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
        rl
      );
    }
    updatedRecord = savedScore;
    auditSummary = `Updated test score -> ${marksObtained}/${maxMarks} & relocked`;
  } else if (body.recordType === 'fee') {
    const feeId = unlockReq.record_id;
    const rawAmountPaid =
      p.amountPaid === undefined || p.amountPaid === null || p.amountPaid === ''
        ? 0
        : Number(p.amountPaid);
    const rawAmountDue =
      p.amountDue === undefined || p.amountDue === null || p.amountDue === ''
        ? 0
        : Number(p.amountDue);
    if (
      !Number.isFinite(rawAmountPaid) ||
      rawAmountPaid < 0 ||
      rawAmountPaid > 10000000 ||
      !Number.isFinite(rawAmountDue) ||
      rawAmountDue < 0 ||
      rawAmountDue > 10000000
    ) {
      await rollbackClaim();
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Invalid fee amount values.' }, { status: 400 }),
        rl
      );
    }
    const amountPaid = rawAmountPaid;
    const amountDue = rawAmountDue;
    const paymentMode =
      p.paymentMode === 'upi' || p.paymentMode === 'cash'
        ? p.paymentMode
        : p.paymentMode === null
          ? null
          : undefined;
    const nextStatus =
      amountPaid === 0
        ? 'unpaid'
        : typeof p.status === 'string' && ['unpaid', 'partial', 'paid'].includes(p.status)
          ? p.status
          : amountPaid >= amountDue
            ? 'paid'
            : 'partial';

    const patch: Record<string, unknown> = {
      amount_paid: amountPaid,
      amount_due: amountDue,
      status: nextStatus,
    };
    if (paymentMode !== undefined) patch.payment_mode = amountPaid === 0 ? null : paymentMode;
    if (amountPaid === 0) {
      patch.paid_at = null;
      patch.receipt_number = null;
    }

    const { data: savedFee, error } = await admin
      .from('fees')
      .update(patch)
      .eq('id', feeId)
      .eq('tuition_id', tuition.id)
      .select('*')
      .single();
    if (error) {
      await rollbackClaim();
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
        rl
      );
    }
    updatedRecord = savedFee;
    auditSummary = `Updated fee record -> Paid ₹${amountPaid} / Due ₹${amountDue} (${nextStatus}) & relocked`;
  } else if (body.recordType === 'fee_installment') {
    const op = String(p.operation || 'adjust_installment');
    if (op === 'delete_plan') {
      const { error } = await admin
        .from('fee_plans')
        .delete()
        .eq('id', unlockReq.record_id)
        .eq('tuition_id', tuition.id);
      if (error) {
        await rollbackClaim();
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
          rl
        );
      }
      auditSummary = 'Deleted unlocked installment plan & relocked';
    } else {
      const patch: Record<string, unknown> = {};
      if (p.paymentMode === 'upi' || p.paymentMode === 'cash') patch.payment_mode = p.paymentMode;
      if (p.amountPaid !== undefined) {
        const instPaid = Number(p.amountPaid);
        if (!Number.isFinite(instPaid) || instPaid < 0 || instPaid > 10000000) {
          await rollbackClaim();
          return attachRateLimitHeaders(
            NextResponse.json({ ok: false, error: 'Invalid installment payment amount.' }, { status: 400 }),
            rl
          );
        }
        patch.amount_paid = instPaid;
      }
      if (typeof p.status === 'string' && ['unpaid', 'partial', 'paid'].includes(p.status)) {
        patch.status = p.status;
      }
      const { data: savedInst, error } = await admin
        .from('fee_installments')
        .update(patch)
        .eq('id', unlockReq.record_id)
        .eq('tuition_id', tuition.id)
        .select('*')
        .single();
      if (error) {
        await rollbackClaim();
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
          rl
        );
      }
      updatedRecord = savedInst;
      auditSummary = 'Updated unlocked fee installment & relocked';
    }
  } else if (body.recordType === 'certificate') {
    const op = String(p.operation || 'update');
    if (op === 'delete') {
      const { error } = await admin
        .from('student_certificates')
        .delete()
        .eq('id', unlockReq.record_id)
        .eq('tuition_id', tuition.id);
      if (error) {
        await rollbackClaim();
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
          rl
        );
      }
      auditSummary = 'Deleted unlocked certificate & relocked';
    } else {
      const patch: Record<string, unknown> = {};
      if (typeof p.title === 'string' && p.title.trim()) patch.title = p.title.trim();
      if (typeof p.category === 'string' && p.category.trim()) patch.category = p.category.trim();
      if (typeof p.description === 'string') patch.description = p.description.trim();
      if (typeof p.issuedDate === 'string' && p.issuedDate.trim()) patch.issued_date = p.issuedDate.trim();
      const { data: savedCert, error } = await admin
        .from('student_certificates')
        .update(patch)
        .eq('id', unlockReq.record_id)
        .eq('tuition_id', tuition.id)
        .select('*')
        .single();
      if (error) {
        await rollbackClaim();
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
          rl
        );
      }
      updatedRecord = savedCert;
      auditSummary = 'Updated unlocked certificate & relocked';
    }
  } else {
    await rollbackClaim();
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Unsupported unlock record type.' }, { status: 400 }),
      rl
    );
  }

  await recordSecurityAuditLog(
    {
      eventType: 'correction_edit_consumed',
      severity: 'info',
      actorRole: profile.role,
      actorId: profile.id,
      actorName: profile.full_name,
      actorIdentifier: profile.email,
      tuitionId: tuition.id,
      tuitionName: tuition.name,
      portal: 'tutor',
      details: `[${body.recordType}] ${unlockReq.student_name || unlockReq.record_id}: ${auditSummary}`,
    },
    req
  );

  return attachRateLimitHeaders(
    NextResponse.json({
      ok: true,
      mode: 'supabase',
      request: claimedUnlock,
      record: updatedRecord,
    }),
    rl
  );
}
