import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { verifyAndConsumeDoorQrToken } from '@/lib/qr-token';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { stripControlChars } from '@/lib/sanitize';
import { hasStaffPermission } from '@/lib/staff-permissions';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { getTodayISO } from '@/lib/upi';
import type { Profile, Student, Tuition } from '@/types/database';

export const runtime = 'nodejs';

const QrCheckInSchema = z.object({
  rawToken: z.string().trim().min(4, 'QR code is required.').max(2048),
  session: z.string().trim().min(1).max(60),
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  tuitionId: z.string().uuid().optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:tutor_qr_checkin:${ip}`,
    RATE_LIMIT_POLICIES.student_upload
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl, 'Too many QR scans. Please pause briefly.');
  }

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = QrCheckInSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || 'Invalid QR check-in payload.' },
        { status: 400 }
      ),
      rl
    );
  }

  const todayIst = getTodayISO();
  const requestedDate = parsed.data.date || todayIst;
  if (requestedDate !== todayIst) {
    return attachRateLimitHeaders(
      NextResponse.json(
        {
          ok: false,
          error: `Tutors can only scan QR check-ins for Today (${todayIst} IST). Past dates are locked to Super Admin.`,
        },
        { status: 403 }
      ),
      rl
    );
  }

  const cleanSession = stripControlChars(parsed.data.session).trim() || 'Morning';

  if (!isSupabaseConfigured()) {
    if (!isLocalDemoAllowed()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Database authentication required in production.' },
          { status: 503 }
        ),
        rl
      );
    }
    if (!parsed.data.tuitionId) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Active coaching workspace required for local QR verification.' },
          { status: 400 }
        ),
        rl
      );
    }

    const check = await verifyAndConsumeDoorQrToken({
      rawToken: parsed.data.rawToken,
      expectedTuitionId: parsed.data.tuitionId,
    });
    if (!check.ok) {
      await recordSecurityAuditLog(
        {
          eventType: 'qr_checkin_rejected',
          severity: 'warning',
          actorRole: 'tutor',
          tuitionId: parsed.data.tuitionId,
          portal: 'tutor',
          details: check.error,
        },
        req
      );
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: check.error }, { status: 400 }),
        rl
      );
    }

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        mode: 'local',
        studentId: check.payload.sid,
        studentCode: check.payload.code,
        tuitionId: check.payload.tid,
        date: todayIst,
        session: cleanSession,
      }),
      rl
    );
  }

  const supabase = await getSupabaseServerClient();
  const admin = getSupabaseAdminClient();
  if (!supabase || !admin) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Server auth unavailable.' }, { status: 500 }),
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

  const { data: profileData } = await admin
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();
  const profile = profileData as Profile | null;
  if (!profile || !profile.tuition_id) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 }),
      rl
    );
  }

  const { data: tuitionData } = await admin
    .from('tuitions')
    .select('*')
    .eq('id', profile.tuition_id)
    .maybeSingle();
  const tuition = tuitionData as Tuition | null;
  if (!tuition || !hasStaffPermission(profile, 'attendance', tuition)) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'You do not have Attendance QR Check-In permission.' },
        { status: 403 }
      ),
      rl
    );
  }

  const verifiedQr = await verifyAndConsumeDoorQrToken({
    rawToken: parsed.data.rawToken,
    expectedTuitionId: tuition.id,
  });

  if (!verifiedQr.ok) {
    await recordSecurityAuditLog(
      {
        eventType: 'qr_checkin_rejected',
        severity: 'warning',
        actorRole: profile.role,
        actorId: profile.id,
        actorName: profile.full_name,
        actorIdentifier: profile.email,
        tuitionId: tuition.id,
        tuitionName: tuition.name,
        portal: 'tutor',
        details: verifiedQr.error,
      },
      req
    );
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: verifiedQr.error }, { status: 400 }),
      rl
    );
  }

  const { data: studentData } = await admin
    .from('students')
    .select('*')
    .eq('id', verifiedQr.payload.sid)
    .eq('tuition_id', tuition.id)
    .eq('is_active', true)
    .maybeSingle();
  const student = studentData as Student | null;

  if (!student) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Student is not active in this coaching class.' },
        { status: 404 }
      ),
      rl
    );
  }

  const { data: existingAtt } = await admin
    .from('attendance')
    .select('*')
    .eq('tuition_id', tuition.id)
    .eq('student_id', student.id)
    .eq('attendance_date', todayIst)
    .eq('session', cleanSession)
    .maybeSingle();

  if (existingAtt) {
    const existingRow = existingAtt as { status: string };
    if (existingRow.status === 'present' || existingRow.status === 'late') {
      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          mode: 'supabase',
          alreadyPresent: true,
          student,
          record: existingAtt,
        }),
        rl
      );
    }
    return attachRateLimitHeaders(
      NextResponse.json(
        {
          ok: false,
          error: `Attendance for ${student.full_name} (${cleanSession}) is already marked "${existingRow.status}" and locked. Contact Super Admin to change it.`,
        },
        { status: 409 }
      ),
      rl
    );
  }

  const nowIso = new Date().toISOString();
  const { data: insertedRow, error: insertErr } = await admin
    .from('attendance')
    .insert({
      tuition_id: tuition.id,
      student_id: student.id,
      attendance_date: todayIst,
      session: cleanSession,
      status: 'present',
      marked_at: nowIso,
      notes: 'Live 20s QR Door Check-In',
      is_auto_eod: false,
    })
    .select('*')
    .single();

  if (insertErr) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: insertErr.message || 'Could not save QR attendance.' },
        { status: 500 }
      ),
      rl
    );
  }

  await recordSecurityAuditLog(
    {
      eventType: 'qr_checkin_present',
      severity: 'info',
      actorRole: profile.role,
      actorId: profile.id,
      actorName: profile.full_name,
      actorIdentifier: `${student.full_name} (${student.student_code})`,
      tuitionId: tuition.id,
      tuitionName: tuition.name,
      portal: 'tutor',
      details: `Live 20s QR door check-in marked Present for ${student.full_name} (${cleanSession}, ${todayIst})`,
    },
    req
  );

  return attachRateLimitHeaders(
    NextResponse.json({
      ok: true,
      mode: 'supabase',
      alreadyPresent: false,
      student,
      record: insertedRow,
    }),
    rl
  );
}
