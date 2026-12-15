import { NextRequest, NextResponse } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { STUDENT_COOKIE_NAME, verifyStudentSession } from '@/lib/student-session';

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB per page

export async function POST(req: NextRequest) {
  const token = req.cookies.get(STUDENT_COOKIE_NAME)?.value;
  const session = await verifyStudentSession(token);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (session.mode !== 'supabase' || !isSupabaseConfigured()) {
    return NextResponse.json(
      { error: 'Direct storage upload unavailable in local mode' },
      { status: 400 }
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: 'Storage service unavailable' },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid upload payload' }, { status: 400 });
  }

  const files = formData
    .getAll('files')
    .filter((entry): entry is File => entry instanceof File && entry.size > 0);

  if (files.length === 0) {
    return NextResponse.json({ error: 'No files provided' }, { status: 400 });
  }

  const selected = files.slice(0, 15);
  for (const file of selected) {
    if (!file.type.startsWith('image/')) {
      return NextResponse.json(
        { error: 'Only image files are supported for notebook submissions.' },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: `Image "${file.name}" exceeds 8 MB limit.` },
        { status: 400 }
      );
    }
  }

  const uploaded = await Promise.all(
    selected.map(async (file, idx) => {
      const ext = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'jpg';
      const path = `${session.tuitionId}/student-${session.studentId}-${Date.now()}-${idx}-${Math.random()
        .toString(36)
        .slice(2)}.${ext}`;
      const buffer = Buffer.from(await file.arrayBuffer());

      const { error } = await admin.storage
        .from('homework-media')
        .upload(path, buffer, { contentType: file.type || 'image/jpeg', upsert: true });

      if (error) {
        throw new Error(error.message);
      }

      const { data } = admin.storage.from('homework-media').getPublicUrl(path);
      return data?.publicUrl ?? null;
    })
  ).catch((err: unknown) => {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    return msg;
  });

  if (typeof uploaded === 'string') {
    return NextResponse.json({ error: uploaded }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    urls: uploaded.filter((u): u is string => Boolean(u)),
  });
}
