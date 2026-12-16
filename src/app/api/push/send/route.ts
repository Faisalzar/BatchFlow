import { NextRequest, NextResponse } from 'next/server';
import * as webpush from 'web-push';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? '').trim();
  const subject =
    (process.env.VAPID_SUBJECT ?? '').trim() ||
    `mailto:${process.env.CONTACT_RECEIVER_EMAIL?.trim() || 'support@batchflow.in'}`;

  if (!publicKey || !privateKey) {
    return NextResponse.json({
      ok: true,
      configured: false,
      sent: 0,
    });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, configured: true, sent: 0 });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ ok: false, error: 'Supabase unavailable.' }, { status: 500 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as {
    tuitionId?: string;
    targetUserId?: string | null;
    targetRole?: 'tutor' | 'parent' | null;
    title?: string;
    messageBody?: string;
    url?: string;
    isImportant?: boolean;
  } | null;

  if (!body?.tuitionId || !body?.title || !body?.messageBody) {
    return NextResponse.json({ ok: false, error: 'Missing notification fields.' }, { status: 400 });
  }

  const { data: targets, error } = await supabase.rpc('get_push_targets_for_tuition_message', {
    p_tuition_id: body.tuitionId,
    p_target_user_id: body.targetUserId ?? null,
    p_target_role: body.targetRole ?? null,
  });

  if (error) {
    return NextResponse.json({ ok: true, configured: true, sent: 0, note: error.message });
  }

  const rows = (targets as { endpoint: string; p256dh: string; auth_key: string }[]) ?? [];
  if (!rows.length) {
    return NextResponse.json({ ok: true, configured: true, sent: 0 });
  }

  webpush.setVapidDetails(subject, publicKey, privateKey);

  const payload = JSON.stringify({
    title: body.title.slice(0, 80),
    body: body.messageBody.slice(0, 200),
    url: body.url || '/',
    isImportant: Boolean(body.isImportant),
    tag: `batchflow-${body.isImportant ? 'important-' : ''}${Date.now()}`,
  });

  const results = await Promise.allSettled(
    rows.map((sub) =>
      webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth_key },
        },
        payload
      )
    )
  );

  const sent = results.filter((r) => r.status === 'fulfilled').length;
  return NextResponse.json({ ok: true, configured: true, sent, total: rows.length });
}
