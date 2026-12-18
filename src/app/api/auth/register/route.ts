import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import { verifyTutorEmailVerificationProof } from '@/lib/email-verification';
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
import { sanitizeSafeUrl, stripControlChars } from '@/lib/sanitize';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import { createUuid, generateInviteCode, slugify } from '@/lib/utils';

export const runtime = 'nodejs';

const TutorRegisterSchema = z.object({
  mode: z.literal('tutor'),
  ownerName: z.string().trim().min(2, 'Please enter your full name.').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(10).max(20),
  className: z.string().trim().min(2, 'Please enter your class or institute name.').max(160),
  slug: z.string().trim().max(120).optional().default(''),
  inviteCode: z.string().trim().max(32).optional().default(''),
  category: z.string().trim().max(60).optional().default('school_tuition'),
  levelsOffered: z.array(z.string().trim().max(80)).max(60).optional().default(['General Batch']),
  sessionsOffered: z.array(z.string().trim().max(40)).max(20).optional().default(['Morning', 'Evening']),
  subjects: z.array(z.string().trim().max(60)).max(40).optional().default(['Mathematics', 'Science', 'English']),
  acceptsCash: z.boolean().optional().default(true),
  acceptsUpi: z.boolean().optional().default(true),
  upiId: z.string().trim().max(120).optional().default(''),
  upiPayeeName: z.string().trim().max(120).optional().default(''),
  upiQrUrl: z.string().trim().max(600_000).optional().default(''),
  tagline: z.string().trim().max(240).optional().default(''),
  address: z.string().trim().max(320).optional().default(''),
  emailVerificationToken: z.string().max(1024).optional(),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

const ParentRegisterSchema = z.object({
  mode: z.literal('parent'),
  fullName: z.string().trim().min(2, 'Please enter your full name.').max(120),
  phone: z.string().trim().min(10).max(20),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  password: z.string().min(8).max(128),
  inviteCode: z.string().trim().min(3, 'Please enter your class invite code.').max(32),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

const RegisterSchema = z.discriminatedUnion('mode', [
  TutorRegisterSchema,
  ParentRegisterSchema,
]);

// Short-lived concurrency guard (15s TTL) for local-mode same-second stress testing
interface LocalBurstEntry {
  expiresAt: number;
}
const LOCAL_BURST_TTL_MS = 15_000;
const localBurstSlugs = new Map<string, LocalBurstEntry>();
const localBurstEmails = new Map<string, LocalBurstEntry>();
const localBurstInvites = new Set<string>();

function cleanupLocalBurstMaps(now: number) {
  for (const [k, v] of localBurstSlugs) {
    if (v.expiresAt <= now) localBurstSlugs.delete(k);
  }
  for (const [k, v] of localBurstEmails) {
    if (v.expiresAt <= now) localBurstEmails.delete(k);
  }
  if (localBurstInvites.size > 5000) {
    localBurstInvites.clear();
  }
}

function isMissingRpcError(err?: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === '42883' ||
    err.code === 'PGRST202' ||
    /does not exist|could not find the function/i.test(err.message ?? '')
  );
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:auth_register:${ip}`,
    RATE_LIMIT_POLICIES.auth_register
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl, 'Too many signup attempts. Please wait a moment before trying again.');
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = RegisterSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error: parsed.error.issues[0]?.message || 'Invalid registration fields.',
          },
          { status: 400 }
        ),
        rl
      );
    }

    const data = parsed.data;
    const botCheck = await verifyBotAndCsrf({
      req,
      honeypot: data.honeypot,
      botToken: data.botToken,
      turnstileToken: data.turnstileToken,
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

    const supabaseConfigured = isSupabaseConfigured();
    const { url, anonKey } = getSupabaseEnv();
    const admin = getSupabaseAdminClient();

    if (data.mode === 'tutor') {
      data.ownerName = stripControlChars(data.ownerName);
      data.className = stripControlChars(data.className);
      data.upiQrUrl = sanitizeSafeUrl(data.upiQrUrl, { allowDataImage: true, allowRelative: false });
      data.tagline = stripControlChars(data.tagline);
      data.address = stripControlChars(data.address);
      const phoneErr = getMobilePhoneError(data.phone, {
        required: true,
        label: 'Mobile / WhatsApp number',
      });
      if (phoneErr) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
          rl
        );
      }

      const pwdErr = getFirstPasswordError(data.password);
      if (pwdErr) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: pwdErr }, { status: 400 }),
          rl
        );
      }

      const cleanEmail = data.email.trim().toLowerCase();
      const emailProofValid = verifyTutorEmailVerificationProof(
        data.emailVerificationToken,
        cleanEmail
      );
      if (supabaseConfigured && !emailProofValid) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              code: 'EMAIL_NOT_VERIFIED',
              error: 'Please verify your email address with the 6-digit OTP before creating your workspace.',
            },
            { status: 400 }
          ),
          rl
        );
      }
      if (!supabaseConfigured && data.emailVerificationToken && !emailProofValid) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              code: 'EMAIL_NOT_VERIFIED',
              error: 'Your email verification session expired. Please verify your email again.',
            },
            { status: 400 }
          ),
          rl
        );
      }
      const cleanPhone = sanitizePhoneInput(data.phone);
      const cleanSlug =
        slugify(data.slug || data.className) || `class-${createUuid().slice(0, 8)}`;
      const candidateInvite = (
        data.inviteCode.trim() || generateInviteCode(data.className)
      ).toUpperCase();

      if (!supabaseConfigured) {
        const now = Date.now();
        cleanupLocalBurstMaps(now);

        if (localBurstSlugs.has(cleanSlug)) {
          return attachRateLimitHeaders(
            NextResponse.json(
              { ok: false, code: 'SLUG_TAKEN', error: 'This class website URL is already taken.' },
              { status: 409 }
            ),
            rl
          );
        }
        if (localBurstEmails.has(cleanEmail)) {
          return attachRateLimitHeaders(
            NextResponse.json(
              { ok: false, code: 'EMAIL_EXISTS', error: 'An account with this email already exists.' },
              { status: 409 }
            ),
            rl
          );
        }

        let uniqueInvite = candidateInvite;
        for (let attempt = 0; attempt < 8 && localBurstInvites.has(uniqueInvite); attempt++) {
          uniqueInvite = generateInviteCode(data.className);
        }
        localBurstSlugs.set(cleanSlug, { expiresAt: now + LOCAL_BURST_TTL_MS });
        localBurstEmails.set(cleanEmail, { expiresAt: now + LOCAL_BURST_TTL_MS });
        localBurstInvites.add(uniqueInvite);

        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: true,
              mode: 'local',
              slug: cleanSlug,
              inviteCode: uniqueInvite,
              tuitionId: createUuid(),
            },
            { status: 201 }
          ),
          rl
        );
      }

      const anonClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });

      // Pre-check slug BEFORE creating an auth user to eliminate avoidable orphans
      const slugLookup = admin
        ? await admin.from('tuitions').select('id').eq('slug', cleanSlug).maybeSingle()
        : await anonClient.from('public_tuitions').select('id').eq('slug', cleanSlug).maybeSingle();

      if (slugLookup.data?.id) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, code: 'SLUG_TAKEN', error: 'This class website URL is already taken. Try another.' },
            { status: 409 }
          ),
          rl
        );
      }

      const compactMetaSetup = {
        ownerName: data.ownerName.trim(),
        email: cleanEmail,
        phone: cleanPhone,
        className: data.className.trim(),
        slug: cleanSlug,
        inviteCode: candidateInvite,
        category: data.category,
        levelsOffered: data.levelsOffered.length ? data.levelsOffered : ['General Batch'],
        sessionsOffered: data.sessionsOffered.length ? data.sessionsOffered : ['Morning', 'Evening'],
        subjects: data.subjects.length ? data.subjects : ['Mathematics', 'Science', 'English'],
        acceptsCash: data.acceptsCash,
        acceptsUpi: data.acceptsUpi,
        upiId: data.upiId.trim(),
        upiPayeeName: data.upiPayeeName.trim() || data.className.trim(),
        tagline: data.tagline.trim(),
        address: data.address.trim(),
      };

      let authData: {
        user: { id: string; identities?: unknown[] } | null;
        session: { access_token: string; refresh_token: string } | null;
      } = { user: null, session: null };
      let authErr: { message?: string } | null = null;

      if (admin && emailProofValid) {
        const created = await admin.auth.admin.createUser({
          email: cleanEmail,
          password: data.password,
          email_confirm: true,
          user_metadata: {
            full_name: data.ownerName.trim(),
            phone: cleanPhone,
            role: 'tutor',
            pending_tuition: compactMetaSetup,
          },
        });
        if (created.error || !created.data.user) {
          authErr = created.error || { message: 'Unable to register account.' };
        } else {
          const signedIn = await anonClient.auth.signInWithPassword({
            email: cleanEmail,
            password: data.password,
          });
          authData = {
            user: created.data.user,
            session: signedIn.data?.session ?? null,
          };
        }
      } else {
        const signedUp = await anonClient.auth.signUp({
          email: cleanEmail,
          password: data.password,
          options: {
            data: {
              full_name: data.ownerName.trim(),
              phone: cleanPhone,
              role: 'tutor',
              pending_tuition: compactMetaSetup,
            },
          },
        });
        authData = {
          user: signedUp.data?.user ?? null,
          session: signedUp.data?.session ?? null,
        };
        authErr = signedUp.error;
      }

      if (authErr || !authData.user) {
        const msg = authErr?.message || 'Unable to register account.';
        const status = /already registered|already exists/i.test(msg) ? 409 : 400;
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: msg }, { status }),
          rl
        );
      }

      if (Array.isArray(authData.user.identities) && authData.user.identities.length === 0) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              code: 'EMAIL_EXISTS',
              error: 'An account with this email already exists. Please login instead.',
            },
            { status: 409 }
          ),
          rl
        );
      }

      const authedClient =
        admin ||
        (authData.session
          ? createClient(url, anonKey, {
              auth: { autoRefreshToken: false, persistSession: false },
              global: {
                headers: {
                  Authorization: `Bearer ${authData.session.access_token}`,
                },
              },
            })
          : null);

      let provisionedTuitionId: string | undefined;
      let finalSlug = cleanSlug;
      let finalInvite = candidateInvite;

      if (authedClient) {
        const { data: rpcRes, error: rpcErr } = await authedClient.rpc(
          'provision_tutor_workspace_atomic',
          {
            p_user_id: authData.user.id,
            p_owner_name: data.ownerName.trim(),
            p_email: cleanEmail,
            p_phone: cleanPhone,
            p_class_name: data.className.trim(),
            p_slug: cleanSlug,
            p_invite_code: candidateInvite,
            p_category: data.category,
            p_levels_offered: compactMetaSetup.levelsOffered,
            p_sessions_offered: compactMetaSetup.sessionsOffered,
            p_subjects: compactMetaSetup.subjects,
            p_accepts_cash: data.acceptsCash,
            p_accepts_upi: data.acceptsUpi,
            p_upi_id: data.upiId.trim(),
            p_upi_qr_url: data.upiQrUrl.trim(),
            p_upi_payee_name: compactMetaSetup.upiPayeeName,
            p_tagline: compactMetaSetup.tagline || `Quality mentorship at ${data.className.trim()}`,
            p_address: compactMetaSetup.address,
            p_timings_text: `${compactMetaSetup.sessionsOffered.join(' & ')} Batches`,
          }
        );

        if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
          const parsedRpc = rpcRes as {
            ok?: boolean;
            code?: string;
            error?: string;
            tuition_id?: string;
            slug?: string;
            invite_code?: string;
          };
          if (!parsedRpc.ok) {
            if (admin) {
              await admin.auth.admin.deleteUser(authData.user.id).catch(() => null);
            }
            return attachRateLimitHeaders(
              NextResponse.json(
                {
                  ok: false,
                  code: parsedRpc.code || 'PROVISION_FAILED',
                  error: parsedRpc.error || 'Could not provision tuition workspace.',
                },
                { status: parsedRpc.code === 'SLUG_TAKEN' ? 409 : 400 }
              ),
              rl
            );
          }
          provisionedTuitionId = parsedRpc.tuition_id;
          finalSlug = parsedRpc.slug || cleanSlug;
          finalInvite = parsedRpc.invite_code || candidateInvite;
        } else if (isMissingRpcError(rpcErr)) {
          // Graceful retry fallback when Migration 014 hasn't been applied yet
          let insertedTuitionId: string | null = null;
          let lastError: string | null = null;
          for (let attempt = 0; attempt < 6; attempt++) {
            const tryInvite =
              attempt === 0 ? candidateInvite : generateInviteCode(data.className);
            const tryTuitionId = createUuid();
            const nowIso = new Date().toISOString();
            const { error: tErr } = await authedClient.from('tuitions').insert({
              id: tryTuitionId,
              name: data.className.trim(),
              slug: cleanSlug,
              owner_id: authData.user.id,
              category: data.category,
              tagline: compactMetaSetup.tagline || `Quality mentorship at ${data.className.trim()}`,
              address: compactMetaSetup.address,
              phone: cleanPhone,
              logo_url: '',
              upi_id: data.upiId.trim(),
              upi_qr_url: data.upiQrUrl.trim(),
              upi_payee_name: compactMetaSetup.upiPayeeName,
              accepts_cash: data.acceptsCash,
              accepts_upi: data.acceptsUpi,
              levels_offered: compactMetaSetup.levelsOffered,
              sessions_offered: compactMetaSetup.sessionsOffered,
              subjects: compactMetaSetup.subjects,
              timings_text: `${compactMetaSetup.sessionsOffered.join(' & ')} Batches`,
              invite_code: tryInvite,
              plan_tier: 'free',
              max_students: 20,
              whatsapp_mode: 'free_wame',
              is_active: true,
              created_at: nowIso,
            });
            if (!tErr) {
              insertedTuitionId = tryTuitionId;
              finalInvite = tryInvite;
              break;
            }
            if (tErr.code === '23505' && /invite_code/i.test(tErr.message)) {
              lastError = tErr.message;
              continue;
            }
            if (tErr.code === '23505' && /slug/i.test(tErr.message)) {
              if (admin) await admin.auth.admin.deleteUser(authData.user.id).catch(() => null);
              return attachRateLimitHeaders(
                NextResponse.json(
                  {
                    ok: false,
                    code: 'SLUG_TAKEN',
                    error: 'This class website URL is already taken. Try another.',
                  },
                  { status: 409 }
                ),
                rl
              );
            }
            lastError = tErr.message;
            break;
          }

          if (!insertedTuitionId) {
            if (admin) await admin.auth.admin.deleteUser(authData.user.id).catch(() => null);
            return attachRateLimitHeaders(
              NextResponse.json(
                { ok: false, error: lastError || 'Could not provision tuition workspace.' },
                { status: 400 }
              ),
              rl
            );
          }

          const { error: pErr } = await authedClient.from('profiles').insert({
            id: authData.user.id,
            tuition_id: insertedTuitionId,
            role: 'tutor',
            full_name: data.ownerName.trim(),
            phone: cleanPhone,
            email: cleanEmail,
            avatar_url: '',
            created_at: new Date().toISOString(),
          });

          if (pErr) {
            await authedClient.from('tuitions').delete().eq('id', insertedTuitionId);
            if (admin) await admin.auth.admin.deleteUser(authData.user.id).catch(() => null);
            return attachRateLimitHeaders(
              NextResponse.json({ ok: false, error: pErr.message }, { status: 400 }),
              rl
            );
          }
          provisionedTuitionId = insertedTuitionId;
        }
      }

      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: true,
            mode: 'supabase',
            tuitionId: provisionedTuitionId,
            slug: finalSlug,
            inviteCode: finalInvite,
            needsEmailConfirm: !authData.session,
            session: authData.session
              ? {
                  access_token: authData.session.access_token,
                  refresh_token: authData.session.refresh_token,
                }
              : null,
          },
          { status: 201 }
        ),
        rl
      );
    }

    // Parent registration mode
    const phoneErr = getMobilePhoneError(data.phone, {
      required: true,
      label: 'Registered parent mobile number',
    });
    if (phoneErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
        rl
      );
    }

    const pwdErr = getFirstPasswordError(data.password);
    if (pwdErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: pwdErr }, { status: 400 }),
        rl
      );
    }

    const cleanEmail = data.email.trim().toLowerCase();
    const cleanPhone = sanitizePhoneInput(data.phone);
    const cleanInvite = data.inviteCode.trim().toUpperCase();

    if (!supabaseConfigured) {
      const now = Date.now();
      cleanupLocalBurstMaps(now);
      if (localBurstEmails.has(cleanEmail)) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              alreadyRegistered: true,
              error: 'You have already registered with this email! Please sign in on Parent Login.',
            },
            { status: 409 }
          ),
          rl
        );
      }
      localBurstEmails.set(cleanEmail, { expiresAt: now + LOCAL_BURST_TTL_MS });
      return attachRateLimitHeaders(
        NextResponse.json({ ok: true, mode: 'local' }, { status: 201 }),
        rl
      );
    }

    const anonClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: tuitionRow } = await (admin
      ? admin.from('tuitions').select('id, is_active').eq('invite_code', cleanInvite).maybeSingle()
      : anonClient
          .from('public_tuitions')
          .select('id, is_active')
          .eq('invite_code', cleanInvite)
          .maybeSingle());

    if (!tuitionRow?.id) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Class invite code not found.' },
          { status: 404 }
        ),
        rl
      );
    }
    if (tuitionRow.is_active === false) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'This tuition institute is currently paused by its owner.' },
          { status: 403 }
        ),
        rl
      );
    }

    const pendingParentMeta = {
      tuition_id: tuitionRow.id,
      full_name: data.fullName.trim(),
      phone: cleanPhone,
      email: cleanEmail,
    };

    const { data: authData, error: authErr } = await anonClient.auth.signUp({
      email: cleanEmail,
      password: data.password,
      options: {
        data: {
          full_name: data.fullName.trim(),
          phone: cleanPhone,
          role: 'parent',
          pending_parent: pendingParentMeta,
        },
      },
    });

    const isAlreadyRegistered =
      (authErr && /already registered|already exists/i.test(authErr.message)) ||
      (authData?.user &&
        Array.isArray(authData.user.identities) &&
        authData.user.identities.length === 0);

    if (isAlreadyRegistered) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            alreadyRegistered: true,
            error: 'You have already registered with this email! Please sign in on the Parent Login page.',
          },
          { status: 409 }
        ),
        rl
      );
    }

    if (authErr || !authData.user) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: authErr?.message || 'Unable to sign up.' },
          { status: 400 }
        ),
        rl
      );
    }

    const profileWriter =
      admin ||
      (authData.session
        ? createClient(url, anonKey, {
            auth: { autoRefreshToken: false, persistSession: false },
            global: {
              headers: {
                Authorization: `Bearer ${authData.session.access_token}`,
              },
            },
          })
        : null);

    if (profileWriter) {
      const { error: pErr } = await profileWriter.from('profiles').upsert(
        {
          id: authData.user.id,
          tuition_id: tuitionRow.id,
          role: 'parent',
          full_name: data.fullName.trim(),
          phone: cleanPhone,
          email: cleanEmail,
          avatar_url: '',
          created_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (pErr) {
        if (admin) await admin.auth.admin.deleteUser(authData.user.id).catch(() => null);
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: pErr.message }, { status: 400 }),
          rl
        );
      }
    }

    return attachRateLimitHeaders(
      NextResponse.json(
        {
          ok: true,
          mode: 'supabase',
          needsEmailConfirm: !authData.session,
          session: authData.session
            ? {
                access_token: authData.session.access_token,
                refresh_token: authData.session.refresh_token,
              }
            : null,
        },
        { status: 201 }
      ),
      rl
    );
  } catch (err) {
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/auth/register',
      message: err instanceof Error ? err.message : 'Unexpected registration error',
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Unable to process registration right now.' },
        { status: 500 }
      ),
      rl
    );
  }
}
