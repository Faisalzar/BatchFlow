import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { reportSystemError } from '@/lib/error-monitor';
import {
  buildInternalParentEmail,
  computeTempPasscodeExpiryIso,
  deriveSupabaseParentSecret,
  generateParentPasscode,
  isInternalParentEmail,
  isValidParentPasscode,
} from '@/lib/parent-auth';
import { getMobilePhoneError, normalizePhone10, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { stripControlChars } from '@/lib/sanitize';
import { hasStaffPermission, isPrimaryTuitionOwner } from '@/lib/staff-permissions';
import { getSupabaseAdminClient } from '@/lib/supabase/auto-absent-server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import type { Profile, Tuition } from '@/types/database';

export const runtime = 'nodejs';

const CreateOrLinkParentSchema = z.object({
  action: z.literal('create_or_link'),
  parentName: z.string().trim().min(2, 'Enter parent name (at least 2 characters).').max(120),
  parentPhone: z.string().trim().min(10, 'Enter a valid 10-digit parent mobile number.').max(20),
  parentEmail: z
    .string()
    .trim()
    .email('Enter a valid parent email address.')
    .max(160)
    .or(z.literal(''))
    .optional()
    .default(''),
  passcode: z.string().trim().max(16).optional().default(''),
  studentId: z.string().uuid('Valid student ID required.').optional(),
});

const ResetParentPasscodeSchema = z.object({
  action: z.literal('reset_passcode'),
  parentId: z.string().uuid('Valid parent account ID required.'),
  passcode: z.string().trim().max(16).optional().default(''),
});

const TutorParentsPayloadSchema = z.discriminatedUnion('action', [
  CreateOrLinkParentSchema,
  ResetParentPasscodeSchema,
]);

async function verifyAuthorizedTutor() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, status: 503, error: 'Supabase is not configured.' };
  }
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return { ok: false as const, status: 500, error: 'Supabase client unavailable.' };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false as const, status: 401, error: 'Authentication required.' };
  }

  const { data: profileData, error: profErr } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const profile = (profileData as Profile | null) ?? null;
  if (profErr || !profile || profile.role !== 'tutor' || !profile.tuition_id) {
    return { ok: false as const, status: 403, error: 'Active tutor workspace required.' };
  }

  const { data: tuitionData } = await supabase
    .from('tuitions')
    .select('id, name, owner_id, is_active')
    .eq('id', profile.tuition_id)
    .maybeSingle();

  const tuition = (tuitionData as Tuition | null) ?? null;
  if (!tuition || tuition.is_active === false) {
    return { ok: false as const, status: 403, error: 'This tuition workspace is paused.' };
  }

  const allowed =
    hasStaffPermission(profile, 'students_edit', tuition) ||
    hasStaffPermission(profile, 'parents', tuition);

  if (!allowed) {
    return {
      ok: false as const,
      status: 403,
      error: 'You do not have permission to manage parent logins.',
    };
  }

  return {
    ok: true as const,
    userId: profile.id,
    actorName: profile.full_name,
    actorIdentifier: profile.email || profile.phone,
    isOwner: isPrimaryTuitionOwner(profile, tuition),
    tuitionId: profile.tuition_id,
    tuitionName: tuition.name || 'BatchFlow Class',
  };
}

export async function POST(req: NextRequest) {
  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return NextResponse.json({ ok: false, error: csrf.error }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:tutor_parents:${ip}`,
    RATE_LIMIT_POLICIES.staff_invite
  );
  if (!rl.allowed) {
    return createRateLimitResponse(
      rl,
      'Too many parent login requests. Wait a minute and try again.'
    );
  }

  try {
    const auth = await verifyAuthorizedTutor();
    if (!auth.ok) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: auth.error }, { status: auth.status }),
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
              'Server service role key (SUPABASE_SERVICE_ROLE_KEY) is required to issue parent credentials.',
          },
          { status: 503 }
        ),
        rl
      );
    }

    const raw = await req.json().catch(() => null);
    const parsed = TutorParentsPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Invalid request payload.' },
          { status: 400 }
        ),
        rl
      );
    }

    const body = parsed.data;

    if (body.action === 'reset_passcode') {
      if (!auth.isOwner) {
        await recordSecurityAuditLog(
          {
            eventType: 'unauthorized_passcode_reset_blocked',
            severity: 'alert',
            actorRole: 'tutor',
            actorId: auth.userId,
            actorName: auth.actorName,
            actorIdentifier: auth.actorIdentifier,
            tuitionId: auth.tuitionId,
            tuitionName: auth.tuitionName,
            portal: 'tutor',
            details: 'Blocked non-owner staff attempt to reset Parent Passcode',
          },
          req
        );
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              error: 'Only the Primary Coaching Owner can reset Parent Portal passcodes.',
            },
            { status: 403 }
          ),
          rl
        );
      }

      const requestedCode = body.passcode.trim();
      if (requestedCode && !isValidParentPasscode(requestedCode)) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Parent Passcode must be a non-repeating 6-digit number.' },
            { status: 400 }
          ),
          rl
        );
      }

      const finalPasscode = requestedCode || generateParentPasscode();
      const { data: targetParent, error: fetchErr } = await admin
        .from('profiles')
        .select('id, tuition_id, role, full_name, phone, email')
        .eq('id', body.parentId)
        .eq('tuition_id', auth.tuitionId)
        .eq('role', 'parent')
        .maybeSingle();

      if (fetchErr || !targetParent) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Parent account not found in your class.' },
            { status: 404 }
          ),
          rl
        );
      }

      const { error: updateAuthErr } = await admin.auth.admin.updateUserById(targetParent.id, {
        password: deriveSupabaseParentSecret(finalPasscode),
        email_confirm: true,
      });

      if (updateAuthErr) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: updateAuthErr.message || 'Could not update parent passcode.' },
            { status: 400 }
          ),
          rl
        );
      }

      const expiresAtIso = computeTempPasscodeExpiryIso();
      const nowIso = new Date().toISOString();
      await admin
        .from('profiles')
        .update({
          must_change_passcode: true,
          temp_passcode_expires_at: expiresAtIso,
        })
        .eq('id', targetParent.id);

      await admin
        .from('parent_reset_requests')
        .update({
          status: 'resolved',
          resolved_by: auth.userId,
          resolved_at: nowIso,
        })
        .eq('tuition_id', auth.tuitionId)
        .eq('parent_id', targetParent.id)
        .eq('status', 'pending');

      await recordSecurityAuditLog(
        {
          eventType: 'parent_temp_passcode_reset',
          severity: 'info',
          actorRole: 'tutor',
          actorId: auth.userId,
          actorName: auth.actorName,
          actorIdentifier: auth.actorIdentifier,
          tuitionId: auth.tuitionId,
          tuitionName: auth.tuitionName,
          portal: 'tutor',
          details: `Primary Tutor reset 24h temporary passcode for parent ${targetParent.full_name} (${targetParent.phone || ''})`,
        },
        req
      );

      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          parentId: targetParent.id,
          passcodeUsed: finalPasscode,
          mustChangePasscode: true,
          tempPasscodeExpiresAt: expiresAtIso,
        }),
        rl
      );
    }

    // Action: create_or_link
    const cleanName = stripControlChars(body.parentName).trim();
    const phoneErr = getMobilePhoneError(body.parentPhone, {
      required: true,
      label: 'Parent mobile number',
    });
    if (phoneErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
        rl
      );
    }

    const cleanPhone10 = normalizePhone10(sanitizePhoneInput(body.parentPhone));
    const optionalEmail = body.parentEmail.trim().toLowerCase();
    const requestedCode = body.passcode.trim();
    if (requestedCode && !isValidParentPasscode(requestedCode)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Parent Passcode must be exactly 6 digits.' },
          { status: 400 }
        ),
        rl
      );
    }

    // 1. Reuse existing Parent account in THIS coaching class matching this 10-digit mobile
    const { data: tuitionParentsList } = await admin
      .from('profiles')
      .select('*')
      .eq('tuition_id', auth.tuitionId)
      .eq('role', 'parent');

    const existingSameTuition = ((tuitionParentsList as Profile[] | null) ?? []).find(
      (p) => normalizePhone10(p.phone) === cleanPhone10
    );

    if (existingSameTuition) {
      if (body.studentId) {
        await admin
          .from('students')
          .update({
            parent_id: existingSameTuition.id,
            parent_name: existingSameTuition.full_name || cleanName,
            parent_phone: cleanPhone10,
            unlinked_by_parent_at: null,
            unlinked_by_parent_name: null,
            unlinked_phone_snapshot: null,
          })
          .eq('id', body.studentId)
          .eq('tuition_id', auth.tuitionId);
      }

      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          createdNew: false,
          parentProfile: existingSameTuition,
        }),
        rl
      );
    }

    if (!auth.isOwner) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error:
              'Only the Primary Coaching Owner can issue new Parent Portal credentials.',
          },
          { status: 403 }
        ),
        rl
      );
    }

    const finalPasscode = requestedCode || generateParentPasscode();
    const authSecret = deriveSupabaseParentSecret(finalPasscode);
    const nowIso = new Date().toISOString();
    const tempExpiresIso = computeTempPasscodeExpiryIso();

    // 2. Check email availability before creation
    let targetEmail = optionalEmail || buildInternalParentEmail(cleanPhone10, auth.tuitionId);
    const { data: existingByEmail } = await admin
      .from('profiles')
      .select('*')
      .eq('email', targetEmail)
      .maybeSingle();

    if (existingByEmail) {
      const existingProf = existingByEmail as Profile;
      // Re-attach safely if a previously removed phone-only parent re-enrolls in this class
      if (
        existingProf.role === 'parent' &&
        existingProf.tuition_id === null &&
        isInternalParentEmail(existingProf.email)
      ) {
        const { error: updAuthErr } = await admin.auth.admin.updateUserById(existingProf.id, {
          password: authSecret,
          email_confirm: true,
          user_metadata: {
            full_name: cleanName,
            phone: cleanPhone10,
            role: 'parent',
            tuition_id: auth.tuitionId,
          },
        });
        if (!updAuthErr) {
          const { data: updatedProf, error: updProfErr } = await admin
            .from('profiles')
            .update({
              tuition_id: auth.tuitionId,
              role: 'parent',
              full_name: cleanName,
              phone: cleanPhone10,
              must_change_passcode: true,
              temp_passcode_expires_at: tempExpiresIso,
            })
            .eq('id', existingProf.id)
            .select('*')
            .single();

          if (!updProfErr && updatedProf) {
            if (body.studentId) {
              await admin
                .from('students')
                .update({
                  parent_id: updatedProf.id,
                  parent_name: cleanName,
                  parent_phone: cleanPhone10,
                  unlinked_by_parent_at: null,
                  unlinked_by_parent_name: null,
                  unlinked_phone_snapshot: null,
                })
                .eq('id', body.studentId)
                .eq('tuition_id', auth.tuitionId);
            }
            await recordSecurityAuditLog(
              {
                eventType: 'parent_temp_passcode_issued',
                severity: 'info',
                actorRole: 'tutor',
                actorId: auth.userId,
                actorName: auth.actorName,
                actorIdentifier: auth.actorIdentifier,
                tuitionId: auth.tuitionId,
                tuitionName: auth.tuitionName,
                portal: 'tutor',
                details: `Primary Tutor re-issued 24h temporary passcode for parent ${cleanName} (${cleanPhone10})`,
              },
              req
            );
            return attachRateLimitHeaders(
              NextResponse.json({
                ok: true,
                createdNew: true,
                parentProfile: updatedProf,
                passcodeUsed: finalPasscode,
                mustChangePasscode: true,
                tempPasscodeExpiresAt: tempExpiresIso,
              }),
              rl
            );
          }
        }
      }

      if (optionalEmail) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              error:
                'That email address is already registered on BatchFlow. Clear Optional Parent Email so a mobile-only Parent Login is created.',
            },
            { status: 409 }
          ),
          rl
        );
      }

      targetEmail = buildInternalParentEmail(
        cleanPhone10,
        auth.tuitionId,
        crypto.randomInt(100, 999).toString()
      );
    }

    // 3. Provision verified Supabase Auth user (no email confirmation wait needed)
    let authResult = await admin.auth.admin.createUser({
      email: targetEmail,
      password: authSecret,
      email_confirm: true,
      user_metadata: {
        full_name: cleanName,
        phone: cleanPhone10,
        role: 'parent',
        tuition_id: auth.tuitionId,
      },
    });

    // If orphaned auth user held an internal synthetic email, retry once with unique suffix
    if (
      authResult.error &&
      /already registered|already exists/i.test(authResult.error.message) &&
      !optionalEmail
    ) {
      targetEmail = buildInternalParentEmail(
        cleanPhone10,
        auth.tuitionId,
        crypto.randomInt(1000, 9999).toString()
      );
      authResult = await admin.auth.admin.createUser({
        email: targetEmail,
        password: authSecret,
        email_confirm: true,
        user_metadata: {
          full_name: cleanName,
          phone: cleanPhone10,
          role: 'parent',
          tuition_id: auth.tuitionId,
        },
      });
    }

    if (authResult.error || !authResult.data?.user) {
      const msg = authResult.error?.message || 'Unable to create parent login.';
      const status = /already registered|already exists/i.test(msg) ? 409 : 400;
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error:
              status === 409 && optionalEmail
                ? 'That email is already in use. Leave Parent Email empty to create a mobile-only login.'
                : msg,
          },
          { status }
        ),
        rl
      );
    }

    const createdUserId = authResult.data.user.id;
    const { data: insertedProfile, error: profInsertErr } = await admin
      .from('profiles')
      .upsert(
        {
          id: createdUserId,
          tuition_id: auth.tuitionId,
          role: 'parent',
          full_name: cleanName,
          phone: cleanPhone10,
          email: targetEmail,
          avatar_url: '',
          must_change_passcode: true,
          temp_passcode_expires_at: tempExpiresIso,
          created_at: nowIso,
        },
        { onConflict: 'id' }
      )
      .select('*')
      .single();

    if (profInsertErr || !insertedProfile) {
      await admin.auth.admin.deleteUser(createdUserId).catch(() => null);
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: profInsertErr?.message || 'Could not save parent profile.' },
          { status: 400 }
        ),
        rl
      );
    }

    if (body.studentId) {
      await admin
        .from('students')
        .update({
          parent_id: insertedProfile.id,
          parent_name: cleanName,
          parent_phone: cleanPhone10,
          unlinked_by_parent_at: null,
          unlinked_by_parent_name: null,
          unlinked_phone_snapshot: null,
        })
        .eq('id', body.studentId)
        .eq('tuition_id', auth.tuitionId);
    }

    await recordSecurityAuditLog(
      {
        eventType: 'parent_temp_passcode_issued',
        severity: 'info',
        actorRole: 'tutor',
        actorId: auth.userId,
        actorName: auth.actorName,
        actorIdentifier: auth.actorIdentifier,
        tuitionId: auth.tuitionId,
        tuitionName: auth.tuitionName,
        portal: 'tutor',
        details: `Primary Tutor created Parent Login with 24h temporary passcode for ${cleanName} (${cleanPhone10})`,
      },
      req
    );

    return attachRateLimitHeaders(
      NextResponse.json(
        {
          ok: true,
          createdNew: true,
          parentProfile: insertedProfile,
          passcodeUsed: finalPasscode,
          mustChangePasscode: true,
          tempPasscodeExpiresAt: tempExpiresIso,
        },
        { status: 201 }
      ),
      rl
    );
  } catch (err) {
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/tutor/parents',
      message: err instanceof Error ? err.message : 'Unexpected tutor parent management error',
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Unable to manage parent login right now.' },
        { status: 500 }
      ),
      rl
    );
  }
}
