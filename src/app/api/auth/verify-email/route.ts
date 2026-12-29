import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import {
  maskEmail,
  openEncryptedToken,
  sealEncryptedToken,
  sha256HexSync,
  signHmacToken,
  signTutorEmailVerificationProof,
  verifyHmacToken,
} from '@/lib/email-verification';
import { reportSystemError } from '@/lib/error-monitor';
import { sendTransactionalEmail } from '@/lib/mailer';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const SIGNUP_CHANNEL = 'tutor_signup_email';
const LOCAL_TEST_OTP = '482910';

const VerifyEmailSchema = z.object({
  action: z.enum(['send', 'check']),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  otp: z.string().trim().max(12).optional(),
  challengeToken: z.string().max(1024).optional(),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

interface DbEmailChallengePayload {
  email: string;
  challengeId: string;
  mode: 'db';
  purpose: 'tutor_email_challenge';
  exp: number;
}

interface SealedLocalEmailChallengePayload {
  email: string;
  otpHash: string;
  nonce: string;
  mode: 'local';
  purpose: 'tutor_email_challenge';
  exp: number;
}

function safeHexEqual(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'utf8');
  const b = Buffer.from(bHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function sendSignupOtpEmail(toEmail: string, otpCode: string): Promise<boolean> {
  const subject = `BatchFlow Verification Code: ${otpCode}`;
  const textBody = [
    `Welcome to BatchFlow,`,
    ``,
    `Your 6-digit email verification code to launch your coaching workspace is: ${otpCode}`,
    ``,
    `This code expires in 10 minutes. If you did not request this, you can safely ignore this email.`,
    ``,
    `— BatchFlow Coaching OS`,
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #F3DCE0; border-radius: 16px; overflow: hidden; color: #1D0B12;">
      <div style="background: linear-gradient(96deg, #BE123C 0%, #E11D48 100%); color: #FFFFFF; padding: 20px 24px;">
        <div style="font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; font-weight: 700; opacity: 0.9;">BatchFlow Coaching OS</div>
        <div style="font-size: 19px; font-weight: 700; margin-top: 4px;">Verify Your Email Address</div>
      </div>
      <div style="padding: 26px 24px; background: #FFFFFF;">
        <p style="font-size: 14px; color: #5C3A45; margin: 0 0 18px; line-height: 1.55;">
          Enter this 6-digit verification code in your registration popup to confirm your email and finish setting up your workspace:
        </p>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.3em; background: #FFF1F2; border: 1px solid #FECDD3; color: #BE123C; border-radius: 14px; padding: 16px 20px; text-align: center;">
          ${otpCode}
        </div>
        <p style="font-size: 12px; color: #8C5B68; margin: 18px 0 0;">
          Valid for 10 minutes. Never share this code with anyone.
        </p>
      </div>
    </div>
  `;

  const res = await sendTransactionalEmail({
    to: toEmail,
    fromName: 'BatchFlow Verification',
    subject,
    text: textBody,
    html: htmlBody,
  });
  return res.delivered;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:verify_email:${ip}`,
    RATE_LIMIT_POLICIES.verify_email
  );
  if (!rl.allowed) {
    return createRateLimitResponse(
      rl,
      'Too many verification attempts. Please wait a few minutes before retrying.'
    );
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = VerifyEmailSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Please enter a valid email address.' },
          { status: 400 }
        ),
        rl
      );
    }

    const body = parsed.data;
    const cleanEmail = body.email.trim().toLowerCase();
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

    const supabaseConfigured = isSupabaseConfigured();
    const adminClient = getSupabaseAdminClient();

    if (!supabaseConfigured && !isLocalDemoAllowed()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Database authentication required in production.' },
          { status: 503 }
        ),
        rl
      );
    }

    if (body.action === 'send') {
      if (!supabaseConfigured) {
        const challengeToken = sealEncryptedToken<SealedLocalEmailChallengePayload>({
          email: cleanEmail,
          otpHash: sha256HexSync(LOCAL_TEST_OTP),
          nonce: crypto.randomBytes(12).toString('hex'),
          mode: 'local',
          purpose: 'tutor_email_challenge',
          exp: Date.now() + 10 * 60 * 1000,
        });
        return attachRateLimitHeaders(
          NextResponse.json({
            ok: true,
            mode: 'local',
            maskedEmail: maskEmail(cleanEmail),
            challengeToken,
            localHintOtp: LOCAL_TEST_OTP,
          }),
          rl
        );
      }

      if (!adminClient) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Server verification storage unavailable.' },
            { status: 503 }
          ),
          rl
        );
      }

      // Strict exact normalized equality (prevents PostgREST % / _ wildcard abuse)
      const { data: existingProf } = await adminClient
        .from('profiles')
        .select('id')
        .eq('email', cleanEmail)
        .maybeSingle();

      if (existingProf?.id) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              code: 'EMAIL_EXISTS',
              error: 'An account with this email already exists. Please sign in instead.',
            },
            { status: 409 }
          ),
          rl
        );
      }

      const otpCode = String(crypto.randomInt(100000, 999999));
      const otpHash = sha256HexSync(otpCode);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const { data: storedOtp, error: storeErr } = await adminClient
        .from('password_reset_otps')
        .insert({
          email: cleanEmail,
          otp_hash: otpHash,
          channel: SIGNUP_CHANNEL,
          expires_at: expiresAt,
        })
        .select('id')
        .single();

      if (storeErr || !storedOtp?.id) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Could not store verification challenge. Please retry.' },
            { status: 503 }
          ),
          rl
        );
      }

      const delivered = await sendSignupOtpEmail(cleanEmail, otpCode);
      if (!delivered) {
        await adminClient.from('password_reset_otps').delete().eq('id', storedOtp.id);
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              error:
                'Could not send the verification email right now. Please check your email address or configure SMTP/Resend in server settings.',
            },
            { status: 503 }
          ),
          rl
        );
      }

      // Challenge token embeds ONLY opaque DB row pointer — never otpHash
      const challengeToken = signHmacToken<DbEmailChallengePayload>({
        email: cleanEmail,
        challengeId: String(storedOtp.id),
        mode: 'db',
        purpose: 'tutor_email_challenge',
        exp: Date.now() + 10 * 60 * 1000,
      });

      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          mode: 'email_otp',
          maskedEmail: maskEmail(cleanEmail),
          challengeToken,
        }),
        rl
      );
    }

    // action === 'check'
    const otp = (body.otp ?? '').trim();
    if (!/^\d{6}$/.test(otp)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Please enter the complete 6-digit verification code.' },
          { status: 400 }
        ),
        rl
      );
    }

    if (!supabaseConfigured) {
      const challenge = openEncryptedToken<SealedLocalEmailChallengePayload>(body.challengeToken);
      if (
        !challenge ||
        challenge.purpose !== 'tutor_email_challenge' ||
        challenge.mode !== 'local' ||
        challenge.email !== cleanEmail ||
        !safeHexEqual(challenge.otpHash, sha256HexSync(otp))
      ) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: `Incorrect 6-digit code. In local mode, enter ${LOCAL_TEST_OTP}.` },
            { status: 400 }
          ),
          rl
        );
      }
      const onceLocal = await checkDistributedRateLimit(`once:local_email_otp:${challenge.nonce}`, {
        name: 'once_local_email_otp',
        maxRequests: 1,
        windowSeconds: 610,
      });
      if (!onceLocal.allowed) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: 'Verification code already used. Request a fresh OTP.' },
            { status: 409 }
          ),
          rl
        );
      }
      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          mode: 'local',
          emailVerificationToken: signTutorEmailVerificationProof(cleanEmail),
        }),
        rl
      );
    }

    // Supabase DB-backed OTP verification with atomic single-use claim (never falls back to client token hash)
    const challenge = verifyHmacToken<DbEmailChallengePayload>(body.challengeToken);
    if (
      !challenge ||
      challenge.purpose !== 'tutor_email_challenge' ||
      challenge.mode !== 'db' ||
      challenge.email !== cleanEmail ||
      !challenge.challengeId ||
      !adminClient
    ) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Verification session expired. Please resend a fresh code.' },
          { status: 400 }
        ),
        rl
      );
    }

    const { data: latestOtp } = await adminClient
      .from('password_reset_otps')
      .select('id, otp_hash, expires_at, attempts, used_at')
      .eq('id', challenge.challengeId)
      .eq('email', cleanEmail)
      .eq('channel', SIGNUP_CHANNEL)
      .maybeSingle();

    if (!latestOtp || latestOtp.used_at) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'This code was already used or expired. Tap Resend code.' },
          { status: 400 }
        ),
        rl
      );
    }

    if (new Date(latestOtp.expires_at as string).getTime() < Date.now()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'This code has expired. Tap Resend code for a fresh OTP.' },
          { status: 400 }
        ),
        rl
      );
    }
    if (Number(latestOtp.attempts ?? 0) >= 5) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Too many wrong attempts. Please resend a new code.' },
          { status: 429 }
        ),
        rl
      );
    }
    if (!safeHexEqual(String(latestOtp.otp_hash ?? ''), sha256HexSync(otp))) {
      await adminClient
        .from('password_reset_otps')
        .update({ attempts: Number(latestOtp.attempts ?? 0) + 1 })
        .eq('id', latestOtp.id)
        .is('used_at', null);
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Incorrect 6-digit verification code. Please try again.' },
          { status: 400 }
        ),
        rl
      );
    }

    const { data: consumedRow } = await adminClient
      .from('password_reset_otps')
      .update({ used_at: new Date().toISOString() })
      .eq('id', latestOtp.id)
      .is('used_at', null)
      .select('id')
      .maybeSingle();

    if (!consumedRow?.id) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'This code was already used. Tap Resend code for a fresh OTP.' },
          { status: 409 }
        ),
        rl
      );
    }

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        emailVerificationToken: signTutorEmailVerificationProof(cleanEmail),
      }),
      rl
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Email verification error.';
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/auth/verify-email',
      message: msg,
      stack: err instanceof Error ? err.stack : '',
    });
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
