import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import { reportSystemError } from '@/lib/error-monitor';
import { getFirstPasswordError } from '@/lib/password';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { stripControlChars } from '@/lib/sanitize';
import { getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const JoinStaffSchema = z.object({
  token: z.string().trim().min(6, 'Missing invite token.').max(120),
  mode: z.enum(['signup', 'link_current']).optional().default('signup'),
  fullName: z.string().trim().max(120).optional(),
  email: z.string().trim().email('Invalid email address.').max(160).or(z.literal('')).optional(),
  phone: z.string().trim().max(20).optional(),
  password: z.string().max(128).optional(),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:staff_invite_get:${ip}`,
    RATE_LIMIT_POLICIES.staff_invite
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  if (!isSupabaseConfigured()) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Supabase not configured.' }, { status: 503 }),
      rl
    );
  }
  const token = req.nextUrl.searchParams.get('token')?.trim();
  if (!token || token.length > 120) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Missing invite token.' }, { status: 400 }),
      rl
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Invite verification requires server admin client.' },
        { status: 503 }
      ),
      rl
    );
  }

  const { data: invite, error } = await admin
    .from('staff_invites')
    .select('id, tuition_id, email, full_name, staff_title, permissions, is_revoked, accepted_at, created_at')
    .eq('invite_token', token)
    .maybeSingle();

  if (error || !invite) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Invalid or expired staff invite link.' }, { status: 404 }),
      rl
    );
  }

  const { data: tuition } = await admin
    .from('tuitions')
    .select('id, name, slug, tagline')
    .eq('id', invite.tuition_id)
    .maybeSingle();

  const isExpired =
    Boolean((invite as { expires_at?: string | null }).expires_at && Date.parse(String((invite as { expires_at?: string | null }).expires_at)) < Date.now()) ||
    Date.now() - Date.parse(String(invite.created_at)) > 7 * 24 * 60 * 60 * 1000;

  // Hide PII fields once invite is revoked, expired, or already claimed
  const isClosed = Boolean(invite.is_revoked || invite.accepted_at || isExpired);

  return attachRateLimitHeaders(
    NextResponse.json({
      ok: true,
      invite: {
        id: invite.id,
        tuition_id: invite.tuition_id,
        email: isClosed ? '' : invite.email,
        full_name: isClosed ? '' : invite.full_name,
        staff_title: invite.staff_title,
        permissions: isClosed ? {} : invite.permissions,
        is_revoked: invite.is_revoked,
        accepted_at: invite.accepted_at,
        created_at: invite.created_at,
        tuitionName: tuition?.name ?? 'BatchFlow Tuition',
        tuitionSlug: tuition?.slug ?? '',
        tuitionTagline: tuition?.tagline ?? '',
      },
    }),
    rl
  );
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

    const raw = await req.json().catch(() => null);
    const parsed = JoinStaffSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Invalid staff invite payload.' },
          { status: 400 }
        ),
        rl
      );
    }

    const body = parsed.data;
    const botCheck = await verifyBotAndCsrf({
      req,
      honeypot: body.honeypot,
      botToken: body.botToken,
      turnstileToken: body.turnstileToken,
    });
    if (!botCheck.ok) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, code: botCheck.code, error: botCheck.error },
          { status: botCheck.status }
        ),
        rl
      );
    }

    const token = body.token.trim();

    const { data: invite, error: invErr } = await admin
      .from('staff_invites')
      .select('id, tuition_id, email, full_name, staff_title, permissions, is_revoked, accepted_at, created_at')
      .eq('invite_token', token)
      .maybeSingle();

    if (invErr || !invite) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Invite link not found.' }, { status: 404 }),
        rl
      );
    }
    if (invite.is_revoked) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'This staff invite has been revoked by the owner.' }, { status: 410 }),
        rl
      );
    }
    if (invite.accepted_at) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'This staff invite has already been claimed. Please sign in on Login.' }, { status: 409 }),
        rl
      );
    }
    const createdMs = Date.parse(String(invite.created_at || ''));
    if (!Number.isNaN(createdMs) && Date.now() - createdMs > 7 * 24 * 60 * 60 * 1000) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'This Co-Teacher invite link has expired (7-day limit). Ask the Tuition Owner for a new invite.' },
          { status: 410 }
        ),
        rl
      );
    }

    if (body.mode === 'link_current') {
      const supabase = await getSupabaseServerClient();
      const userRes = supabase ? await supabase.auth.getUser() : { data: { user: null } };
      const user = userRes.data.user;
      if (!user) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: 'Please sign in first to accept this invite.' }, { status: 401 }),
          rl
        );
      }

      if (invite.email && (user.email ?? '').toLowerCase() !== String(invite.email).toLowerCase()) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: `This invite is reserved for ${invite.email}.` },
            { status: 403 }
          ),
          rl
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
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              error:
                'Your account already owns a separate BatchFlow workspace. Use a separate Co-Teacher email address.',
            },
            { status: 409 }
          ),
          rl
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
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'This staff invite was just claimed or revoked.' },
            { status: 409 }
          ),
          rl
        );
      }

      const cleanPhone = body.phone ? sanitizePhoneInput(body.phone) : '';
      const { error: upErr } = await admin.from('profiles').upsert(
        {
          id: user.id,
          tuition_id: invite.tuition_id,
          role: 'tutor',
          full_name:
            stripControlChars(body.fullName) ||
            stripControlChars(invite.full_name) ||
            stripControlChars(user.user_metadata?.full_name) ||
            'Co-Teacher',
          phone: cleanPhone,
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
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: upErr.message }, { status: 400 }),
          rl
        );
      }

      return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
    }

    // New staff signup mode
    const fullName = stripControlChars(body.fullName || invite.full_name || '');
    const email = (body.email || invite.email || '').trim().toLowerCase();
    const rawPhone = (body.phone || '').trim();
    const password = body.password || '';

    if (!fullName || !email || !password) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Name, email, and password are required.' },
          { status: 400 }
        ),
        rl
      );
    }
    if (invite.email && email !== String(invite.email).toLowerCase()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: `Please sign up with the invited email address: ${invite.email}` },
          { status: 403 }
        ),
        rl
      );
    }
    const phoneErr = getMobilePhoneError(rawPhone, {
      required: true,
      label: '10-digit mobile number',
    });
    if (phoneErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
        rl
      );
    }
    const cleanPhone = sanitizePhoneInput(rawPhone);
    const pwErr = getFirstPasswordError(password);
    if (pwErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: pwErr }, { status: 400 }),
        rl
      );
    }

    const { data: claimedNewInvite } = await admin
      .from('staff_invites')
      .update({ accepted_at: new Date().toISOString() })
      .eq('id', invite.id)
      .is('accepted_at', null)
      .eq('is_revoked', false)
      .select('id')
      .maybeSingle();

    if (!claimedNewInvite) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'This staff invite has already been claimed or revoked.' },
          { status: 409 }
        ),
        rl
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
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              alreadyExists: true,
              error: 'An account with this email already exists. Click "Sign In & Accept Invite" instead.',
            },
            { status: 409 }
          ),
          rl
        );
      }
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: msg }, { status: 400 }),
        rl
      );
    }

    const { error: profErr } = await admin.from('profiles').upsert(
      {
        id: createdAuth.user.id,
        tuition_id: invite.tuition_id,
        role: 'tutor',
        full_name: fullName,
        phone: cleanPhone,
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
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: profErr.message }, { status: 400 }),
        rl
      );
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
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Unable to complete staff onboarding right now.' },
        { status: 500 }
      ),
      rl
    );
  }
}
