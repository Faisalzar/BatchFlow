import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { reportSystemError } from '@/lib/error-monitor';
import { validateUploadedFileBytes } from '@/lib/file-validation';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB per page

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:student_upload:${ip}`,
    RATE_LIMIT_POLICIES.student_upload
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl, 'Too many file uploads. Please wait a minute.');
  }

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const token = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const session = await verifyStudentSession(token);
  if (!session) {
    return attachRateLimitHeaders(
      NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
      rl
    );
  }

  if (session.mode !== 'supabase' || !isSupabaseConfigured()) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { error: 'Direct storage upload unavailable in local mode' },
        { status: 400 }
      ),
      rl
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { error: 'Storage service unavailable' },
        { status: 503 }
      ),
      rl
    );
  }

  const { data: stuRow } = await admin
    .from('students')
    .select('id, is_active, student_portal_enabled, tuitions(is_active)')
    .eq('id', session.studentId)
    .eq('tuition_id', session.tuitionId)
    .maybeSingle();

  const joinedTuition = Array.isArray(stuRow?.tuitions)
    ? (stuRow.tuitions[0] as { is_active?: boolean } | undefined)
    : (stuRow?.tuitions as { is_active?: boolean } | null | undefined);

  if (
    !stuRow ||
    stuRow.is_active === false ||
    stuRow.student_portal_enabled === false ||
    joinedTuition?.is_active === false
  ) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { error: 'Student Portal access is disabled or paused.' },
        { status: 403 }
      ),
      rl
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return attachRateLimitHeaders(
      NextResponse.json({ error: 'Invalid upload payload' }, { status: 400 }),
      rl
    );
  }

  const files = formData
    .getAll('files')
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  if (files.length === 0) {
    return attachRateLimitHeaders(
      NextResponse.json({ error: 'No files provided' }, { status: 400 }),
      rl
    );
  }

  try {
    const selected = files.slice(0, 15);
    const preparedBuffers: Array<{
      buffer: Buffer;
      mimeType: string;
      extension: string;
    }> = [];

    // Inspect binary magic bytes on every file (rejects SVG XSS, HTML, scripts & spoofed MIMEs)
    for (const file of selected) {
      if (file.size > MAX_BYTES) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { error: `Image "${file.name.slice(0, 60)}" exceeds 8 MB limit.` },
            { status: 400 }
          ),
          rl
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const check = validateUploadedFileBytes(buffer, {
        allowPdf: false,
        declaredMime: file.type,
        fileName: file.name,
        maxBytes: MAX_BYTES,
      });
      if (!check.ok) {
        return attachRateLimitHeaders(
          NextResponse.json({ error: check.error }, { status: 400 }),
          rl
        );
      }
      preparedBuffers.push({
        buffer,
        mimeType: check.mimeType,
        extension: check.extension,
      });
    }

    const uploaded = await Promise.all(
      preparedBuffers.map(async (item, idx) => {
        const randHex = crypto.randomBytes(6).toString('hex');
        const path = `${session.tuitionId}/student-${session.studentId}-${Date.now()}-${idx}-${randHex}.${item.extension}`;

        const { error } = await admin.storage
          .from('homework-media')
          .upload(path, item.buffer, { contentType: item.mimeType, upsert: false });

        if (error) {
          throw new Error(error.message);
        }

        const { data } = admin.storage.from('homework-media').getPublicUrl(path);
        return data?.publicUrl ?? null;
      })
    );

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        urls: uploaded.filter((u): u is string => Boolean(u)),
      }),
      rl
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    await reportSystemError({
      severity: 'error',
      source: 'api_route',
      route: '/api/student/upload',
      message: msg,
    });
    return attachRateLimitHeaders(
      NextResponse.json({ error: msg }, { status: 400 }),
      rl
    );
  }
}
