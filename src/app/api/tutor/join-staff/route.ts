import { NextRequest, NextResponse } from 'next/server';
import { reportSystemError } from '@/lib/error-monitor';
import { getFirstPasswordError } from '@/lib/password';
import { getMobilePhoneError } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: 'Supabase not configured.' }, { status: 503 });
  }
  const token = req.nextUrl.searchParams.get('token')?.trim();
  if (!token) {
    return NextResponse.json({ ok: false, error: 'Missing invite token.' }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      { ok: false, error: 'Invite verification requires server admin client.' },
      { status: 503 }
    );
  }

  const { data: invite, error } = await admin
    .from('staff_invites')
    .select('id, tuition_id, email, full_name, staff_title, permissions, is_revoked, accepted_at, created_at')
    .eq('invite_token', token)
    .maybeSingle();

  if (error || !invite) {
    return NextResponse.json({ ok: false, error: 'Invalid or expired staff invite link.' }, { status: 404 });
  }

  const { data: tuition } = await admin
    .from('tuitions')
    .select('id, name, slug, tagline')
    .eq('id', invite.tuition_id)
    .maybeSingle();

  return NextResponse.json({
    ok: true,
    invite: {
      ...invite,
      tuitionName: tuition?.name ?? 'BatchFlow Tuition',
      tuitionSlug: tuition?.slug ?? '',
      tuitionTagline: tuition?.tagline ?? '',
    },
  });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:staff_invite:${ip}`,
    RATE_LIMIT_POLICIES.staff_invite
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl, 'Too many staff invite attempts. Please wait a minute.');
  }

  try {
    if (!isSupabaseConfigured()) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Supabase not configured.' }, { status: 503 }),
        rl
      );
    }

    const admin = getSupabaseAdminClient();
    if (!admin) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Server service role key unavailable for staff onboarding.' },
          { status: 503 }
        ),
        rl
      );
    }

  const body = (await req.json().catch(() => null)) as {
    token?: string;
    mode?: 'signup' | 'link_current';
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string;
  } | null;

  const token = body?.token?.trim();
  if (!token) {
    return NextResponse.json({ ok: false, error: 'Missing invite token.' }, { status: 400 });
  }

  const { data: invite, error: invErr } = await admin
    .from('staff_invites')
    .select('*')
    .eq('invite_token', token)
    .maybeSingle();

  if (invErr || !invite) {
    return NextResponse.json({ ok: false, error: 'Invite link not found.' }, { status: 404 });
  }
  if (invite.is_revoked) {
    return NextResponse.json({ ok: false, error: 'This staff invite has been revoked by the owner.' }, { status: 410 });
  }
  if (invite.accepted_at) {
    return NextResponse.json({ ok: false, error: 'This staff invite has already been claimed. Please sign in on Login.' }, { status: 409 });
  }

  if (body?.mode === 'link_current') {
    const supabase = await getSupabaseServerClient();
    const userRes = supabase ? await supabase.auth.getUser() : { data: { user: null } };
    const user = userRes.data.user;
    if (!user) {
      return NextResponse.json({ ok: false, error: 'Please sign in first to accept this invite.' }, { status: 401 });
    }

    if (invite.email && (user.email ?? '').toLowerCase() !== String(invite.email).toLowerCase()) {
      return NextResponse.json(
        { ok: false, error: `This invite is reserved for ${invite.email}.` },
        { status: 403 }
      );
    }

    const { data: existingProf } = await admin
      .from('profiles')
      .select('id, role, tuition_id, is_staff')
      .eq('id', user.id)
      .maybeSingle();

    if (
      existingProf &&
      (existingProf.role === 'super_admin' ||
        (existingProf.tuition_id &&
          existingProf.tuition_id !== invite.tuition_id &&
          existingProf.is_staff === false))
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            'Your account already owns a separate BatchFlow workspace. Use a separate Co-Teacher email address.',
        },
        { status: 409 }
      );
    }

    const { data: claimedInvite } = await admin
      .from('staff_invites')
      .update({ accepted_by: user.id, accepted_at: new Date().toISOString() })
      .eq('id', invite.id)
      .is('accepted_at', null)
      .eq('is_revoked', false)
      .select('id')
      .maybeSingle();

    if (!claimedInvite) {
      return NextResponse.json(
        { ok: false, error: 'This staff invite was just claimed or revoked.' },
        { status: 409 }
      );
    }

    const { error: upErr } = await admin.from('profiles').upsert(
      {
        id: user.id,
        tuition_id: invite.tuition_id,
        role: 'tutor',
        full_name: body.fullName?.trim() || invite.full_name || user.user_metadata?.full_name || 'Co-Teacher',
        phone: body.phone?.trim() || '',
        email: (user.email ?? invite.email ?? '').trim(),
        avatar_url: '',
        is_staff: true,
        staff_title: invite.staff_title || 'Co-Teacher',
        staff_active: true,
        staff_permissions: invite.permissions || {},
        created_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );

    if (upErr) {
      await admin
        .from('staff_invites')
        .update({ accepted_by: null, accepted_at: null })
        .eq('id', invite.id);
      return NextResponse.json({ ok: false, error: upErr.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  }

  // New staff signup mode
  const fullName = (body?.fullName || invite.full_name || '').trim();
  const email = (body?.email || invite.email || '').trim().toLowerCase();
  const phone = (body?.phone || '').trim();
  const password = body?.password || '';

  if (!fullName || !email || !password) {
    return NextResponse.json(
      { ok: false, error: 'Name, email, and password are required.' },
      { status: 400 }
    );
  }
  if (invite.email && email !== String(invite.email).toLowerCase()) {
    return NextResponse.json(
      { ok: false, error: `Please sign up with the invited email address: ${invite.email}` },
      { status: 403 }
    );
  }
  if (phone) {
    const phoneErr = getMobilePhoneError(phone, { required: false, label: 'Mobile number' });
    if (phoneErr) return NextResponse.json({ ok: false, error: phoneErr }, { status: 400 });
  }
  const pwErr = getFirstPasswordError(password);
  if (pwErr) {
    return NextResponse.json({ ok: false, error: pwErr }, { status: 400 });
  }

  // Atomic invite lock before creating Auth user so concurrent requests cannot double-claim
  const { data: claimedNewInvite } = await admin
    .from('staff_invites')
    .update({ accepted_at: new Date().toISOString() })
    .eq('id', invite.id)
    .is('accepted_at', null)
    .eq('is_revoked', false)
    .select('id')
    .maybeSingle();

  if (!claimedNewInvite) {
    return NextResponse.json(
      { ok: false, error: 'This staff invite has already been claimed or revoked.' },
      { status: 409 }
    );
  }

  const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      role: 'tutor',
      is_staff: true,
      tuition_id: invite.tuition_id,
    },
  });

  if (authErr || !createdAuth.user) {
    await admin
      .from('staff_invites')
      .update({ accepted_by: null, accepted_at: null })
      .eq('id', invite.id);
    const msg = authErr?.message ?? 'Could not create staff login.';
    if (/already|registered|exists/i.test(msg)) {
      return NextResponse.json(
        {
          ok: false,
          alreadyExists: true,
          error: 'An account with this email already exists. Click "Sign In & Accept Invite" instead.',
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
  }

  const { error: profErr } = await admin.from('profiles').upsert(
    {
      id: createdAuth.user.id,
      tuition_id: invite.tuition_id,
      role: 'tutor',
      full_name: fullName,
      phone,
      email,
      avatar_url: '',
      is_staff: true,
      staff_title: invite.staff_title || 'Co-Teacher',
      staff_active: true,
      staff_permissions: invite.permissions || {},
      created_at: new Date().toISOString(),
    },
    { onConflict: 'id' }
  );

  if (profErr) {
    await admin.auth.admin.deleteUser(createdAuth.user.id).catch(() => null);
    await admin
      .from('staff_invites')
      .update({ accepted_by: null, accepted_at: null })
      .eq('id', invite.id);
    return NextResponse.json({ ok: false, error: profErr.message }, { status: 400 });
  }

  await admin
    .from('staff_invites')
    .update({ accepted_by: createdAuth.user.id })
    .eq('id', invite.id);

  return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
  } catch (err) {
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/tutor/join-staff',
      message: err instanceof Error ? err.message : 'Unexpected staff onboarding error',
      stack: err instanceof Error ? err.stack : '',
    });
    return NextResponse.json(
      { ok: false, error: 'Unable to complete staff onboarding right now.' },
      { status: 500 }
    );
  }
}
