import { isSupabaseConfigured } from './supabase/config';

export async function submitStudentPortalLogin(
  studentCode: string,
  pin: string,
  botProtection?: { honeypot?: string; botToken?: string }
): Promise<{ ok: boolean; fullName?: string; error?: string }> {
  try {
    let localCandidate = null;
    if (!isSupabaseConfigured() && typeof window !== 'undefined') {
      try {
        const rawLocal = window.localStorage.getItem('classora_local_db_v1');
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal) as {
            students?: Array<{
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
            }>;
            tuitions?: Array<{ id: string; name: string; slug: string; is_active?: boolean }>;
          };
          const found = parsed.students?.find(
            (s) => s.student_code.toUpperCase() === studentCode.trim().toUpperCase()
          );
          if (found) {
            const t = parsed.tuitions?.find((x) => x.id === found.tuition_id);
            localCandidate = {
              ...found,
              tuition_name: t?.name ?? 'BatchFlow Tuition',
              tuition_slug: t?.slug ?? '',
              tuition_is_active: t?.is_active !== false,
            };
          }
        }
      } catch {
        // Ignore storage read errors
      }
    }

    const res = await fetch('/api/student/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        studentCode: studentCode.trim().toUpperCase(),
        pin: pin.trim(),
        ...(botProtection?.honeypot ? { honeypot: botProtection.honeypot } : {}),
        ...(botProtection?.botToken ? { botToken: botProtection.botToken } : {}),
        localCandidate,
      }),
    });
    const json = (await res.json()) as { error?: string; student?: { full_name: string } };
    if (!res.ok) {
      return { ok: false, error: json.error || 'Invalid Student ID or PIN.' };
    }
    return { ok: true, fullName: json.student?.full_name };
  } catch {
    return { ok: false, error: 'Unable to log in right now.' };
  }
}
