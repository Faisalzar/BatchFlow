import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifySameOriginRequest } from '@/lib/bot-protection';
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
import { StaffPermissions } from '@/types/database';

export const runtime = 'nodejs';

const SAFE_STAFF_PROFILE_COLUMNS =
  'id, tuition_id, role, full_name, phone, email, avatar_url, is_staff, staff_title, staff_active, staff_permissions, created_at';

const SAFE_STAFF_INVITE_COLUMNS =
  'id, tuition_id, email, full_name, staff_title, permissions, invite_token, accepted_by, accepted_at, is_revoked, created_at';

const StaffPermissionsSchema = z
  .object({
    attendance: z.boolean().optional(),
    homework: z.boolean().optional(),
    materials: z.boolean().optional(),
    tests: z.boolean().optional(),
    schedule: z.boolean().optional(),
    holidays: z.boolean().optional(),
    messages: z.boolean().optional(),
    achievements: z.boolean().optional(),
    students_edit: z.boolean().optional(),
    parents: z.boolean().optional(),
    fees: z.boolean().optional(),
    expenses: z.boolean().optional(),
    settings: z.boolean().optional(),
  })
  .strict();

const StaffCreateSchema = z.object({
  mode: z.enum(['direct_account', 'invite_link']),
  fullName: z.string().trim().max(120).optional().default(''),
  email: z.string().trim().email('Enter a valid email address.').max(160).or(z.literal('')).optional().default(''),
  phone: z.string().trim().max(20).optional().default(''),
  password: z.string().max(128).optional().default(''),
  staffTitle: z.string().trim().max(60).optional().default('Co-Teacher'),
  permissions: StaffPermissionsSchema.optional(),
});

const StaffPatchSchema = z.object({
  staffId: z.string().uuid('Valid staff member ID is required.'),
  staffTitle: z.string().trim().max(60).optional(),
  staffActive: z.boolean().optional(),
  permissions: StaffPermissionsSchema.optional(),
});

function isMissingStaffSchemaError(err?: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('staff_invites') ||
    msg.includes('is_staff') ||
    msg.includes('staff_permissions')
  );
}

async function verifyPrimaryTuitionOwner() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, status: 503, error: 'Supabase is not configured.' };
  }
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { ok: false as const, status: 500, error: 'Supabase unavailable.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false as const, status: 401, error: 'Authentication required.' };
  }

  const { data: profile, error: profErr } = await supabase
    .from('profiles')
    .select('id, tuition_id, role, is_staff, staff_active')
    .eq('id', user.id)
    .maybeSingle();

  if (profErr) {
    if (isMissingStaffSchemaError(profErr)) {
      return {
        ok: false as const,
        status: 503,
        needsMigration: true,
        error: 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.',
      };
    }
    return { ok: false as const, status: 403, error: profErr.message };
  }

  if (!profile || profile.role !== 'tutor' || !profile.tuition_id) {
    return { ok: false as const, status: 403, error: 'Tutor workspace access required.' };
  }

  const { data: tuition } = await supabase
    .from('tuitions')
    .select('id, name, owner_id')
    .eq('id', profile.tuition_id)
    .maybeSingle();

  const isOwner =
    profile.staff_active !== false &&
    (profile.is_staff !== true || tuition?.owner_id === user.id);

  if (!isOwner) {
    return {
      ok: false as const,
      status: 403,
      error: 'Only the Primary Tuition Owner can manage Co-Teachers & Assistants.',
    };
  }

  return {
    ok: true as const,
    supabase,
    userId: user.id,
    tuitionId: profile.tuition_id as string,
    tuitionName: (tuition?.name as string) || 'BatchFlow Class',
  };
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:tutor_staff:${ip}`,
    RATE_LIMIT_POLICIES.staff_invite
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const auth = await verifyPrimaryTuitionOwner();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: auth.error, needsMigration: 'needsMigration' in auth && auth.needsMigration },
        { status: auth.status }
      ),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = StaffCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: parsed.error.issues[0]?.message || 'Invalid staff request payload.' },
        { status: 400 }
      ),
      rl
    );
  }

  const body = parsed.data;
  const fullName = stripControlChars(body.fullName);
  const email = body.email.trim().toLowerCase();
  const phone = body.phone ? sanitizePhoneInput(body.phone) : '';
  const staffTitle = stripControlChars(body.staffTitle) || 'Co-Teacher';
  const permissions = (body.permissions ?? {}) as StaffPermissions;

  if (phone) {
    const phoneErr = getMobilePhoneError(phone, { required: false, label: 'Co-Teacher mobile' });
    if (phoneErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
        rl
      );
    }
  }

  if (body.mode === 'invite_link') {
    const inviteToken = `STF-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
    const writer = getSupabaseAdminClient() ?? auth.supabase;
    const { data, error } = await writer
      .from('staff_invites')
      .insert({
        tuition_id: auth.tuitionId,
        email,
        full_name: fullName,
        staff_title: staffTitle,
        permissions,
        invite_token: inviteToken,
        created_by: auth.userId,
      })
      .select(SAFE_STAFF_INVITE_COLUMNS)
      .single();

    if (error) {
      if (isMissingStaffSchemaError(error)) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              needsMigration: true,
              error: 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.',
            },
            { status: 503 }
          ),
          rl
        );
      }
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
        rl
      );
    }

    return attachRateLimitHeaders(NextResponse.json({ ok: true, invite: data }), rl);
  }

  if (!fullName || !email || !body.password) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Name, email, and strong password are required.' },
        { status: 400 }
      ),
      rl
    );
  }

  const pwErr = getFirstPasswordError(body.password);
  if (pwErr) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: pwErr }, { status: 400 }),
      rl
    );
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return attachRateLimitHeaders(
      NextResponse.json(
        {
          ok: false,
          error:
            'Instant password creation requires SUPABASE_SERVICE_ROLE_KEY on the server. Use "Generate Invite Link" instead.',
        },
        { status: 503 }
      ),
      rl
    );
  }

  const { data: createdAuth, error: createErr } = await admin.auth.admin.createUser({
    email,
    password: body.password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      role: 'tutor',
      is_staff: true,
      tuition_id: auth.tuitionId,
    },
  });

  if (createErr || !createdAuth.user) {
    const msg = createErr?.message ?? 'Unable to create auth account.';
    if (/already|registered|exists/i.test(msg)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error:
              'An account with this email already exists. Use an Invite Link or a different email address.',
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

  const newProfile = {
    id: createdAuth.user.id,
    tuition_id: auth.tuitionId,
    role: 'tutor',
    full_name: fullName,
    phone,
    email,
    avatar_url: '',
    is_staff: true,
    staff_title: staffTitle,
    staff_active: true,
    staff_permissions: permissions,
    created_at: new Date().toISOString(),
  };

  const { data: insertedProfile, error: insertProfErr } = await admin
    .from('profiles')
    .upsert(newProfile, { onConflict: 'id' })
    .select(SAFE_STAFF_PROFILE_COLUMNS)
    .single();

  if (insertProfErr) {
    await admin.auth.admin.deleteUser(createdAuth.user.id).catch(() => null);
    if (isMissingStaffSchemaError(insertProfErr)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            needsMigration: true,
            error: 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.',
          },
          { status: 503 }
        ),
        rl
      );
    }
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: insertProfErr.message }, { status: 400 }),
      rl
    );
  }

  return attachRateLimitHeaders(NextResponse.json({ ok: true, profile: insertedProfile }), rl);
}

export async function PATCH(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:tutor_staff:${ip}`,
    RATE_LIMIT_POLICIES.staff_invite
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const auth = await verifyPrimaryTuitionOwner();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      rl
    );
  }

  const raw = await req.json().catch(() => null);
  const parsed = StaffPatchSchema.safeParse(raw);
  if (!parsed.success || parsed.data.staffId === auth.userId) {
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: parsed.success ? 'Cannot modify primary owner record.' : parsed.error.issues[0]?.message || 'Valid staff member ID is required.' },
        { status: 400 }
      ),
      rl
    );
  }

  const body = parsed.data;
  const patch: Record<string, unknown> = {};
  if (body.staffTitle !== undefined) patch.staff_title = stripControlChars(body.staffTitle) || 'Co-Teacher';
  if (body.staffActive !== undefined) patch.staff_active = Boolean(body.staffActive);
  if (body.permissions !== undefined) patch.staff_permissions = body.permissions;

  const writer = getSupabaseAdminClient() ?? auth.supabase;
  const { data, error } = await writer
    .from('profiles')
    .update(patch)
    .eq('id', body.staffId)
    .eq('tuition_id', auth.tuitionId)
    .eq('is_staff', true)
    .select(SAFE_STAFF_PROFILE_COLUMNS)
    .maybeSingle();

  if (error) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
      rl
    );
  }
  if (!data) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Staff member not found in your class.' }, { status: 404 }),
      rl
    );
  }

  return attachRateLimitHeaders(NextResponse.json({ ok: true, profile: data }), rl);
}

export async function DELETE(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:tutor_staff:${ip}`,
    RATE_LIMIT_POLICIES.staff_invite
  );
  if (!rl.allowed) return createRateLimitResponse(rl);

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: csrf.error }, { status: 403 }),
      rl
    );
  }

  const auth = await verifyPrimaryTuitionOwner();
  if (!auth.ok) {
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
      rl
    );
  }

  const { searchParams } = new URL(req.url);
  const staffId = searchParams.get('staffId');
  const inviteId = searchParams.get('inviteId');
  const writer = getSupabaseAdminClient() ?? auth.supabase;

  if (inviteId && z.string().uuid().safeParse(inviteId).success) {
    const { error } = await writer
      .from('staff_invites')
      .update({ is_revoked: true })
      .eq('id', inviteId)
      .eq('tuition_id', auth.tuitionId);

    if (error) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
        rl
      );
    }
    return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
  }

  if (staffId && z.string().uuid().safeParse(staffId).success && staffId !== auth.userId) {
    const { error } = await writer
      .from('profiles')
      .update({
        tuition_id: null,
        staff_active: false,
        staff_permissions: null,
      })
      .eq('id', staffId)
      .eq('tuition_id', auth.tuitionId)
      .eq('is_staff', true);

    if (error) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
        rl
      );
    }
    return attachRateLimitHeaders(NextResponse.json({ ok: true }), rl);
  }

  return attachRateLimitHeaders(
    NextResponse.json({ ok: false, error: 'Missing valid staffId or inviteId.' }, { status: 400 }),
    rl
  );
}
