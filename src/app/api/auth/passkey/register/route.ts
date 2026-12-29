import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifySameOriginRequest } from '@/lib/bot-protection';
import { signHmacToken, verifyHmacToken } from '@/lib/email-verification';
import { reportSystemError } from '@/lib/error-monitor';
import { formatAccountIdentifier, isTempPasscodeExpired } from '@/lib/parent-auth';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import {
  extractSpkiPublicKeyFromAttestation,
  resolveWebAuthnRpAndOrigins,
  toBase64Url,
  verifyClientDataAndRp,
} from '@/lib/webauthn-server';
import type { Profile } from '@/types/database';

export const runtime = 'nodejs';

interface PasskeyRegisterChallengePayload {
  kind: 'passkey_register';
  userId: string;
  challenge: string;
  rpId: string;
  nonce: string;
  exp: number;
}

const VerifyRegisterSchema = z.object({
  action: z.literal('verify'),
  challengeToken: z.string().min(10),
  credentialId: z.string().min(6).max(512),
  clientDataJSON: z.string().min(10),
  attestationObject: z.string().min(10),
  spkiPublicKey: z.string().optional(),
  transports: z.array(z.string().max(40)).optional().default([]),
  deviceLabel: z.string().trim().max(80).optional().default('Phone Biometric'),
});

const OptionsRegisterSchema = z.object({
  action: z.literal('options'),
});

const RegisterPayloadSchema = z.discriminatedUnion('action', [
  OptionsRegisterSchema,
  VerifyRegisterSchema,
]);

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, mode: 'local', passkeys: [] });
  }
  const supabase = await getSupabaseServerClient();
  const admin = getSupabaseAdminClient();
  if (!supabase || !admin) {
    return NextResponse.json({ ok: false, error: 'Server unavailable.' }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const { data } = await admin
    .from('parent_passkeys')
    .select('id, user_id, credential_id, device_label, last_used_at, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  return NextResponse.json({ ok: true, mode: 'supabase', passkeys: data ?? [] });
}

export async function DELETE(req: NextRequest) {
  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return NextResponse.json({ ok: false, error: csrf.error }, { status: 403 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, mode: 'local' });
  }

  const supabase = await getSupabaseServerClient();
  const admin = getSupabaseAdminClient();
  if (!supabase || !admin) {
    return NextResponse.json({ ok: false, error: 'Server unavailable.' }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { id?: string } | null;
  if (!body?.id) {
    return NextResponse.json({ ok: false, error: 'Passkey ID required.' }, { status: 400 });
  }

  await admin.from('parent_passkeys').delete().eq('id', body.id).eq('user_id', user.id);
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return NextResponse.json({ ok: false, error: csrf.error }, { status: 403 });
  }

  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:passkey_reg:${ip}`,
    RATE_LIMIT_POLICIES.auth_login
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl);
  }

  try {
    if (!isSupabaseConfigured()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Passkey enrollment endpoint requires Supabase mode.' },
          { status: 503 }
        ),
        rl
      );
    }

    const supabase = await getSupabaseServerClient();
    const admin = getSupabaseAdminClient();
    if (!supabase || !admin) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Server configuration unavailable.' }, { status: 503 }),
        rl
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Sign in required.' }, { status: 401 }),
        rl
      );
    }

    const { data: profData } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();
    const profile = (profData as Profile | null) ?? null;

    if (!profile || profile.role !== 'parent') {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Only Parent accounts can register biometric login here.' }, { status: 403 }),
        rl
      );
    }

    if (profile.must_change_passcode || isTempPasscodeExpired(profile)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error: 'Set your own private 6-digit PIN first before enabling Fingerprint / Face Unlock.',
          },
          { status: 403 }
        ),
        rl
      );
    }

    const raw = await req.json().catch(() => null);
    const parsed = RegisterPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Invalid passkey payload.' },
          { status: 400 }
        ),
        rl
      );
    }

    const { rpId, rpName, allowedOrigins } = resolveWebAuthnRpAndOrigins(req);

    if (parsed.data.action === 'options') {
      const challenge = toBase64Url(crypto.randomBytes(32));
      const nonce = crypto.randomBytes(16).toString('hex');
      const { data: existingKeys } = await admin
        .from('parent_passkeys')
        .select('credential_id')
        .eq('user_id', profile.id);

      const challengeToken = signHmacToken<PasskeyRegisterChallengePayload>({
        kind: 'passkey_register',
        userId: profile.id,
        challenge,
        rpId,
        nonce,
        exp: Date.now() + 5 * 60 * 1000,
      });

      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          challenge,
          rpId,
          rpName,
          userId: profile.id,
          userName: profile.phone || formatAccountIdentifier(profile),
          userDisplayName: `${profile.full_name} (Parent)`,
          excludeCredentialIds: (existingKeys ?? []).map((k) => k.credential_id as string),
          challengeToken,
        }),
        rl
      );
    }

    const { challengeToken, credentialId, clientDataJSON, attestationObject, spkiPublicKey, transports, deviceLabel } =
      parsed.data;

    const challengeData = verifyHmacToken<PasskeyRegisterChallengePayload>(challengeToken);
    if (
      !challengeData ||
      challengeData.kind !== 'passkey_register' ||
      challengeData.userId !== profile.id ||
      !challengeData.nonce
    ) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Passkey setup challenge expired. Try again.' }, { status: 400 }),
        rl
      );
    }

    const onceChallenge = await checkDistributedRateLimit(`once:passkey_reg:${challengeData.nonce}`, {
      name: 'once_passkey_reg',
      maxRequests: 1,
      windowSeconds: 310,
    });
    if (!onceChallenge.allowed) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Passkey challenge already used. Try again.' }, { status: 409 }),
        rl
      );
    }

    const extracted = extractSpkiPublicKeyFromAttestation({
      spkiPublicKeyB64Url: spkiPublicKey,
      attestationObjectB64Url: attestationObject,
      expectedCredentialIdB64Url: credentialId,
    });

    verifyClientDataAndRp({
      clientDataJSONB64Url: clientDataJSON,
      authData: extracted.authData,
      expectedType: 'webauthn.create',
      expectedChallenge: challengeData.challenge,
      rpId: challengeData.rpId,
      allowedOrigins,
    });

    // Normalize credentialId from verified authData bytes (never blind trust)
    const normalizedCredId = toBase64Url(extracted.credentialIdBytes);

    const { data: inserted, error: insErr } = await admin
      .from('parent_passkeys')
      .insert({
        user_id: profile.id,
        credential_id: normalizedCredId,
        public_key_spki: extracted.spkiBase64,
        counter: extracted.counter,
        device_label: deviceLabel || 'Phone Biometric',
        transports: transports ?? [],
        created_at: new Date().toISOString(),
      })
      .select('id, user_id, credential_id, device_label, last_used_at, created_at')
      .single();

    if (insErr || !inserted) {
      const isConflict = insErr?.code === '23505';
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error: isConflict
              ? 'This biometric credential is already registered on another account.'
              : insErr?.message || 'Could not save passkey.',
          },
          { status: isConflict ? 409 : 400 }
        ),
        rl
      );
    }

    await recordSecurityAuditLog(
      {
        eventType: 'parent_passkey_registered',
        severity: 'info',
        actorRole: 'parent',
        actorId: profile.id,
        actorName: profile.full_name,
        actorIdentifier: formatAccountIdentifier(profile),
        tuitionId: profile.tuition_id,
        portal: 'parent',
        details: `Registered phone biometric passkey (${deviceLabel || 'Phone Biometric'})`,
      },
      req
    );

    return attachRateLimitHeaders(
      NextResponse.json({ ok: true, passkey: inserted }, { status: 201 }),
      rl
    );
  } catch (err) {
    await reportSystemError({
      severity: 'warning',
      source: 'api_route',
      route: '/api/auth/passkey/register',
      message: err instanceof Error ? err.message : 'Passkey registration error',
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Could not enable fingerprint passkey.' },
        { status: 400 }
      ),
      rl
    );
  }
}
