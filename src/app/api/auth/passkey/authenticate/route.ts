import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { recordSecurityAuditLog } from '@/lib/audit-log';
import { verifyBotAndCsrf, verifySameOriginRequest } from '@/lib/bot-protection';
import { signHmacToken, verifyHmacToken } from '@/lib/email-verification';
import { reportSystemError } from '@/lib/error-monitor';
import {
  checkPortalRoleMismatch,
  formatAccountIdentifier,
  isTempPasscodeExpired,
} from '@/lib/parent-auth';
import { getMobilePhoneError, normalizePhone10, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import {
  fromBase64Url,
  resolveWebAuthnRpAndOrigins,
  toBase64Url,
  verifyClientDataAndRp,
  verifyPasskeyAssertionSignature,
} from '@/lib/webauthn-server';
import type { Profile } from '@/types/database';

export const runtime = 'nodejs';

interface PasskeyAuthChallengePayload {
  kind: 'passkey_auth';
  challenge: string;
  rpId: string;
  userIds: string[];
  nonce: string;
  exp: number;
}

const AuthOptionsSchema = z.object({
  action: z.literal('options'),
  phone: z.string().trim().min(10, 'Enter your 10-digit parent mobile first.').max(20),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
});

const AuthVerifySchema = z.object({
  action: z.literal('verify'),
  challengeToken: z.string().min(10),
  credentialId: z.string().min(6).max(512),
  clientDataJSON: z.string().min(10),
  authenticatorData: z.string().min(10),
  signature: z.string().min(10),
});

const PasskeyAuthSchema = z.discriminatedUnion('action', [
  AuthOptionsSchema,
  AuthVerifySchema,
]);

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:passkey_auth:${ip}`,
    RATE_LIMIT_POLICIES.auth_login
  );
  if (!rl.allowed) {
    return createRateLimitResponse(rl, 'Too many biometric login attempts. Wait a minute.');
  }

  try {
    if (!isSupabaseConfigured()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Passkey server verification runs in Supabase mode.' },
          { status: 503 }
        ),
        rl
      );
    }

    const raw = await req.json().catch(() => null);
    const parsed = PasskeyAuthSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Invalid fingerprint payload.' },
          { status: 400 }
        ),
        rl
      );
    }

    const admin = getSupabaseAdminClient();
    if (!admin) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Server configuration unavailable.' }, { status: 503 }),
        rl
      );
    }

    const { rpId, allowedOrigins } = resolveWebAuthnRpAndOrigins(req);

    if (parsed.data.action === 'options') {
      const botCheck = await verifyBotAndCsrf({
        req,
        honeypot: parsed.data.honeypot,
        botToken: parsed.data.botToken,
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

      const phoneErr = getMobilePhoneError(parsed.data.phone, {
        required: true,
        label: 'Registered parent mobile number',
      });
      if (phoneErr) {
        return attachRateLimitHeaders(
          NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
          rl
        );
      }

      const clean10 = normalizePhone10(sanitizePhoneInput(parsed.data.phone));
      const { data: parentRows } = await admin
        .from('profiles')
        .select('*')
        .eq('role', 'parent')
        .not('tuition_id', 'is', null);

      const matchedParents = ((parentRows as Profile[] | null) ?? []).filter(
        (p) => normalizePhone10(p.phone) === clean10 && Boolean(p.tuition_id)
      );

      if (matchedParents.length === 0) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'No active Parent Portal account found with that mobile number.' },
            { status: 404 }
          ),
          rl
        );
      }

      if (matchedParents.every((p) => isTempPasscodeExpired(p))) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              code: 'TEMP_PASSCODE_EXPIRED',
              error:
                'Your 24-hour temporary passcode has expired. Ask your Primary Tutor for a reset.',
            },
            { status: 403 }
          ),
          rl
        );
      }

      const userIds = matchedParents.map((p) => p.id);
      const { data: passkeys } = await admin
        .from('parent_passkeys')
        .select('credential_id')
        .in('user_id', userIds);

      if (!passkeys || passkeys.length === 0) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              error:
                'Fingerprint unlock is not enabled on this phone yet. Sign in with your 6-digit PIN first and tap "Enable Fingerprint Login" inside Parent Portal.',
            },
            { status: 404 }
          ),
          rl
        );
      }

      const challenge = toBase64Url(crypto.randomBytes(32));
      const nonce = crypto.randomBytes(16).toString('hex');
      const challengeToken = signHmacToken<PasskeyAuthChallengePayload>({
        kind: 'passkey_auth',
        challenge,
        rpId,
        userIds,
        nonce,
        exp: Date.now() + 5 * 60 * 1000,
      });

      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          challenge,
          rpId,
          allowCredentialIds: passkeys.map((k) => k.credential_id as string),
          challengeToken,
        }),
        rl
      );
    }

    const verifyCsrf = verifySameOriginRequest(req);
    if (!verifyCsrf.ok) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: verifyCsrf.error }, { status: 403 }),
        rl
      );
    }

    // Action: verify assertion and issue Supabase session
    const { challengeToken, credentialId, clientDataJSON, authenticatorData, signature } = parsed.data;
    const challengeData = verifyHmacToken<PasskeyAuthChallengePayload>(challengeToken);
    if (!challengeData || challengeData.kind !== 'passkey_auth' || !challengeData.nonce) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Biometric prompt expired. Please try again.' }, { status: 400 }),
        rl
      );
    }

    const onceChallenge = await checkDistributedRateLimit(`once:passkey_auth:${challengeData.nonce}`, {
      name: 'once_passkey_auth',
      maxRequests: 1,
      windowSeconds: 310,
    });
    if (!onceChallenge.allowed) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Biometric challenge already used. Please tap Fingerprint again.' },
          { status: 409 }
        ),
        rl
      );
    }

    const normalizedCredId = toBase64Url(fromBase64Url(credentialId));
    const { data: passkeyRow } = await admin
      .from('parent_passkeys')
      .select('*')
      .eq('credential_id', normalizedCredId)
      .maybeSingle();

    if (!passkeyRow || !challengeData.userIds.includes(passkeyRow.user_id as string)) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Passkey did not match this mobile account.' }, { status: 401 }),
        rl
      );
    }

    const authDataBuf = fromBase64Url(authenticatorData);
    const { counter } = verifyClientDataAndRp({
      clientDataJSONB64Url: clientDataJSON,
      authData: authDataBuf,
      expectedType: 'webauthn.get',
      expectedChallenge: challengeData.challenge,
      rpId: challengeData.rpId,
      allowedOrigins,
    });

    const sigValid = verifyPasskeyAssertionSignature({
      spkiPublicKeyBase64: passkeyRow.public_key_spki as string,
      authenticatorDataB64Url: authenticatorData,
      clientDataJSONB64Url: clientDataJSON,
      signatureB64Url: signature,
    });

    if (!sigValid) {
      await recordSecurityAuditLog(
        {
          eventType: 'login_failed',
          severity: 'alert',
          actorRole: 'parent',
          actorId: passkeyRow.user_id as string,
          portal: 'parent',
          details: 'Invalid WebAuthn fingerprint assertion signature',
        },
        req
      );
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Fingerprint signature verification failed.' }, { status: 401 }),
        rl
      );
    }

    const prevCounter = Number(passkeyRow.counter ?? 0);
    if (counter > 0 && prevCounter > 0 && counter <= prevCounter) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Passkey counter anomaly detected.' }, { status: 401 }),
        rl
      );
    }

    const { data: profData } = await admin
      .from('profiles')
      .select('*')
      .eq('id', passkeyRow.user_id)
      .maybeSingle();
    const profile = (profData as Profile | null) ?? null;

    if (!profile || !profile.tuition_id) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'This Parent Portal account is no longer linked to an active class.' },
          { status: 403 }
        ),
        rl
      );
    }

    const roleErr = checkPortalRoleMismatch('parent', profile.role);
    if (roleErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: roleErr }, { status: 403 }),
        rl
      );
    }

    if (isTempPasscodeExpired(profile)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            code: 'TEMP_PASSCODE_EXPIRED',
            error: 'Your 24-hour temporary passcode has expired. Contact your Primary Tutor.',
          },
          { status: 403 }
        ),
        rl
      );
    }

    const { data: tuitionRow } = await admin
      .from('tuitions')
      .select('name, is_active')
      .eq('id', profile.tuition_id)
      .maybeSingle();

    const { url, anonKey } = getSupabaseEnv();
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: profile.email,
    });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkErr || !tokenHash) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Could not open biometric session. Sign in with your 6-digit PIN.' },
          { status: 500 }
        ),
        rl
      );
    }

    const anonClient = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: otpData, error: otpErr } = await anonClient.auth.verifyOtp({
      token_hash: tokenHash,
      type: 'magiclink',
    });

    if (otpErr || !otpData.session) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Could not issue Parent Portal session.' },
          { status: 500 }
        ),
        rl
      );
    }

    await admin
      .from('parent_passkeys')
      .update({
        counter: Math.max(counter, prevCounter),
        last_used_at: new Date().toISOString(),
      })
      .eq('id', passkeyRow.id);

    await recordSecurityAuditLog(
      {
        eventType: 'parent_passkey_login',
        severity: 'info',
        actorRole: 'parent',
        actorId: profile.id,
        actorName: profile.full_name,
        actorIdentifier: formatAccountIdentifier(profile),
        tuitionId: profile.tuition_id,
        tuitionName: (tuitionRow?.name as string) || '',
        portal: 'parent',
        details: `Parent signed in via Fingerprint / Face Passkey (${passkeyRow.device_label || 'Biometric'})`,
      },
      req
    );

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        role: 'parent',
        mustChangePasscode: Boolean(profile.must_change_passcode),
        tempPasscodeExpiresAt: profile.temp_passcode_expires_at ?? null,
        session: {
          access_token: otpData.session.access_token,
          refresh_token: otpData.session.refresh_token,
        },
      }),
      rl
    );
  } catch (err) {
    await reportSystemError({
      severity: 'warning',
      source: 'api_route',
      route: '/api/auth/passkey/authenticate',
      message: err instanceof Error ? err.message : 'Passkey authentication error',
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : 'Fingerprint login failed.' },
        { status: 400 }
      ),
      rl
    );
  }
}
