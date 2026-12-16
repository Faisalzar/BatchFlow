import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getFirstPasswordError } from '@/lib/password';
import { getMobilePhoneError } from '@/lib/phone';
import { getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { StaffPermissions } from '@/types/database';

export const runtime = 'nodejs';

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
  const auth = await verifyPrimaryTuitionOwner();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error, needsMigration: 'needsMigration' in auth && auth.needsMigration },
      { status: auth.status }
    );
  }

  const body = (await req.json().catch(() => null)) as {
    mode?: 'direct_account' | 'invite_link';
    fullName?: string;
    email?: string;
    phone?: string;
    password?: string;
    staffTitle?: string;
    permissions?: Partial<StaffPermissions>;
  } | null;

  if (!body?.mode) {
    return NextResponse.json({ ok: false, error: 'Missing creation mode.' }, { status: 400 });
  }

  const fullName = (body.fullName ?? '').trim();
  const email = (body.email ?? '').trim().toLowerCase();
  const phone = (body.phone ?? '').trim();
  const staffTitle = (body.staffTitle ?? 'Co-Teacher').trim() || 'Co-Teacher';
  const permissions = (body.permissions ?? {}) as StaffPermissions;

  if (phone) {
    const phoneErr = getMobilePhoneError(phone, { required: false, label: 'Co-Teacher mobile' });
    if (phoneErr) {
      return NextResponse.json({ ok: false, error: phoneErr }, { status: 400 });
    }
  }

  if (body.mode === 'invite_link') {
    const inviteToken = `STF-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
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
      .select('*')
      .single();

    if (error) {
      if (isMissingStaffSchemaError(error)) {
        return NextResponse.json(
          {
            ok: false,
            needsMigration: true,
            error: 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.',
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true, invite: data });
  }

  // direct_account mode requires Service Role Admin client
  if (!fullName || !email || !body.password) {
    return NextResponse.json(
      { ok: false, error: 'Name, email, and strong password are required.' },
      { status: 400 }
    );
  }

  const pwErr = getFirstPasswordError(body.password);
  if (pwErr) {
    return NextResponse.json({ ok: false, error: pwErr }, { status: 400 });
  }

  const admin = getSupabaseAdminClient();
  if (!admin) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Instant password creation requires SUPABASE_SERVICE_ROLE_KEY on the server. Use "Generate Invite Link" instead.',
      },
      { status: 503 }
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
      return NextResponse.json(
        {
          ok: false,
          error:
            'An account with this email already exists. Use an Invite Link or a different email address.',
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ ok: false, error: msg }, { status: 400 });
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
    .select('*')
    .single();

  if (insertProfErr) {
    await admin.auth.admin.deleteUser(createdAuth.user.id).catch(() => null);
    if (isMissingStaffSchemaError(insertProfErr)) {
      return NextResponse.json(
        {
          ok: false,
          needsMigration: true,
          error: 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.',
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ ok: false, error: insertProfErr.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, profile: insertedProfile });
}

export async function PATCH(req: NextRequest) {
  const auth = await verifyPrimaryTuitionOwner();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const body = (await req.json().catch(() => null)) as {
    staffId?: string;
    staffTitle?: string;
    staffActive?: boolean;
    permissions?: Partial<StaffPermissions>;
  } | null;

  if (!body?.staffId || body.staffId === auth.userId) {
    return NextResponse.json({ ok: false, error: 'Valid staff member ID is required.' }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (body.staffTitle !== undefined) patch.staff_title = body.staffTitle.trim() || 'Co-Teacher';
  if (body.staffActive !== undefined) patch.staff_active = Boolean(body.staffActive);
  if (body.permissions !== undefined) patch.staff_permissions = body.permissions;

  const writer = getSupabaseAdminClient() ?? auth.supabase;
  const { data, error } = await writer
    .from('profiles')
    .update(patch)
    .eq('id', body.staffId)
    .eq('tuition_id', auth.tuitionId)
    .eq('is_staff', true)
    .select('*')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
  }
  if (!data) {
    return NextResponse.json({ ok: false, error: 'Staff member not found in your class.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, profile: data });
}

export async function DELETE(req: NextRequest) {
  const auth = await verifyPrimaryTuitionOwner();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(req.url);
  const staffId = searchParams.get('staffId');
  const inviteId = searchParams.get('inviteId');
  const writer = getSupabaseAdminClient() ?? auth.supabase;

  if (inviteId) {
    const { error } = await writer
      .from('staff_invites')
      .update({ is_revoked: true })
      .eq('id', inviteId)
      .eq('tuition_id', auth.tuitionId);

    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (staffId && staffId !== auth.userId) {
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

    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, error: 'Missing staffId or inviteId.' }, { status: 400 });
}
