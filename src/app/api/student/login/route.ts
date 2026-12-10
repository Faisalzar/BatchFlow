import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { createDemoDataset } from '@/lib/demo-data';
import {
  sha256Hex,
  signStudentSession,
  STUDENT_COOKIE_NAME,
} from '@/lib/student-session';
import { StudentPortalIdentity } from '@/types/database';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      studentCode?: string;
      pin?: string;
      localCandidate?: {
        id: string;
        tuition_id: string;
        full_name: string;
        level: string;
        stream_or_board: string | null;
        usual_slot: string;
        student_code: string;
        student_pin_hash: string | null;
        student_portal_enabled: boolean;
        streak_days: number;
        stars_count: number;
        tuition_name: string;
        tuition_slug: string;
        tuition_is_active?: boolean;
      } | null;
    };

    const studentCode = (body.studentCode ?? '').trim().toUpperCase();
    const pin = (body.pin ?? '').trim();

    if (!studentCode || !/^\d{4}$/.test(pin)) {
      return NextResponse.json(
        { error: 'Please enter a valid Student ID and 4-digit PIN.' },
        { status: 400 }
      );
    }

    const pinHash = await sha256Hex(pin);

    // 1. Live Supabase Auth Lookup via SECURITY DEFINER RPC (zero fees exposed)
    if (isSupabaseConfigured()) {
      const supabase = await getSupabaseServerClient();
      if (supabase) {
        const { data, error } = await supabase.rpc('verify_student_portal_login', {
          p_student_code: studentCode,
          p_pin_hash: pinHash,
        });

        if (!error && data) {
          const identity = data as StudentPortalIdentity;
          const token = await signStudentSession({
            studentId: identity.id,
            tuitionId: identity.tuition_id,
            studentCode: identity.student_code,
            mode: 'supabase',
          });
          const res = NextResponse.json({ student: identity, mode: 'supabase' });
          res.cookies.set(STUDENT_COOKIE_NAME, token, {
            httpOnly: true,
            sameSite: 'lax',
            path: '/',
            maxAge: 60 * 60 * 24 * 7,
          });
          return res;
        }
      }
    }

    // 2. Demo Sandbox lookup (strictly fictional demo students)
    const demo = createDemoDataset();
    const demoStudent = demo.students.find(
      (s) =>
        s.student_code.toUpperCase() === studentCode &&
        s.student_portal_enabled &&
        s.is_active &&
        s.student_pin_hash === pinHash
    );
    if (demoStudent) {
      const tuition = demo.tuitions.find((t) => t.id === demoStudent.tuition_id);
      const identity: StudentPortalIdentity = {
        id: demoStudent.id,
        tuition_id: demoStudent.tuition_id,
        full_name: demoStudent.full_name,
        level: demoStudent.level,
        stream_or_board: demoStudent.stream_or_board,
        usual_slot: demoStudent.usual_slot,
        student_code: demoStudent.student_code,
        streak_days: demoStudent.streak_days,
        stars_count: demoStudent.stars_count,
        tuition_name: tuition?.name ?? 'BatchFlow Demo',
        tuition_slug: tuition?.slug ?? 'brightspark-demo',
      };
      const token = await signStudentSession({
        studentId: identity.id,
        tuitionId: identity.tuition_id,
        studentCode: identity.student_code,
        mode: 'demo',
      });
      const res = NextResponse.json({ student: identity, mode: 'demo' });
      res.cookies.set(STUDENT_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 7,
      });
      return res;
    }

    // 3. Local Preview Workspace candidate (only when Supabase is NOT configured)
    if (!isSupabaseConfigured() && body.localCandidate) {
      const cand = body.localCandidate;
      if (cand.tuition_is_active === false) {
        return NextResponse.json(
          { error: 'Your coaching institute’s Student Portal is currently paused. Contact your tutor.' },
          { status: 403 }
        );
      }
      if (
        cand.student_code.toUpperCase() === studentCode &&
        cand.student_portal_enabled &&
        cand.student_pin_hash === pinHash
      ) {
        const identity: StudentPortalIdentity = {
          id: cand.id,
          tuition_id: cand.tuition_id,
          full_name: cand.full_name,
          level: cand.level,
          stream_or_board: cand.stream_or_board,
          usual_slot: cand.usual_slot,
          student_code: cand.student_code,
          streak_days: cand.streak_days,
          stars_count: cand.stars_count,
          tuition_name: cand.tuition_name,
          tuition_slug: cand.tuition_slug,
        };
        const token = await signStudentSession({
          studentId: identity.id,
          tuitionId: identity.tuition_id,
          studentCode: identity.student_code,
          mode: 'local',
        });
        const res = NextResponse.json({ student: identity, mode: 'local' });
        res.cookies.set(STUDENT_COOKIE_NAME, token, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: 60 * 60 * 24 * 7,
        });
        return res;
      }
    }

    return NextResponse.json(
      { error: 'Invalid Student ID or 4-digit PIN, or Student Portal is disabled.' },
      { status: 401 }
    );
  } catch {
    return NextResponse.json({ error: 'Unable to sign in right now.' }, { status: 500 });
  }
}
