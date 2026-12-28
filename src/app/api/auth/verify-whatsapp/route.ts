import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import {
  openEncryptedToken,
  sealEncryptedToken,
  sha256HexSync,
  signTutorPhoneVerificationProof,
} from '@/lib/email-verification';
import { reportSystemError } from '@/lib/error-monitor';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import {
  getWhatsAppGatewayStatus,
  maskIndianPhone,
  sendWhatsAppOtp,
} from '@/lib/whatsapp-gateway';

export const runtime = 'nodejs';

const LOCAL_TEST_OTP = '482910';

const VerifyWhatsAppSchema = z.object({
  action: z.enum(['send', 'check']),
  phone: z.string().trim().min(10, 'Enter a valid 10-digit Indian mobile number.').max(20),
  otp: z.string().trim().max(12).optional(),
  challengeToken: z.string().max(2048).optional(),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

interface WhatsAppChallengePayload {
  phone: string;
  otpHash: string;
  purpose: 'tutor_whatsapp_challenge';
  exp: number;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:verify_whatsapp:${ip}`,
    RATE_LIMIT_POLICIES.verify_whatsapp
  );
  if (!rl.allowed) {
    return createRateLimitResponse(
      rl,
      'Too many WhatsApp verification attempts. Please wait a few minutes before retrying.'
    );
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = VerifyWhatsAppSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error: parsed.error.issues[0]?.message || 'Please enter a valid 10-digit mobile number.',
          },
          { status: 400 }
        ),
        rl
      );
    }

    const body = parsed.data;
    const clean10 = sanitizePhoneInput(body.phone);
    const phoneErr = getMobilePhoneError(clean10, {
      required: true,
      label: 'WhatsApp / Mobile number',
    });
    if (phoneErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
        rl
      );
    }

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
    const gwStatus = getWhatsAppGatewayStatus();
    const maskedPhone = maskIndianPhone(clean10);

    if (body.action === 'send') {
      if (!gwStatus.configured) {
        if (!supabaseConfigured) {
          const challengeToken = sealEncryptedToken<WhatsAppChallengePayload>({
            phone: clean10,
            otpHash: sha256HexSync(LOCAL_TEST_OTP),
            purpose: 'tutor_whatsapp_challenge',
            exp: Date.now() + 10 * 60 * 1000,
          });
          return attachRateLimitHeaders(
            NextResponse.json({
              ok: true,
              mode: 'local',
              maskedPhone,
              challengeToken,
              localHintOtp: LOCAL_TEST_OTP,
            }),
            rl
          );
        }

        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              code: 'WHATSAPP_GATEWAY_UNAVAILABLE',
              error:
                'WhatsApp OTP gateway (OpenWA / Meta) is not connected yet. Your number is saved — verify your Email below to launch your workspace.',
            },
            { status: 503 }
          ),
          rl
        );
      }

      const otpCode = String(crypto.randomInt(100000, 999999));
      const waResult = await sendWhatsAppOtp({
        phone10: clean10,
        otpCode,
        purpose: 'tutor_signup_verify',
        accountLabel: 'BatchFlow Tutor Workspace',
      });

      if (!waResult.delivered) {
        return attachRateLimitHeaders(
          NextResponse.json(
            {
              ok: false,
              code: waResult.unregisteredNumber
                ? 'WHATSAPP_NUMBER_UNREGISTERED'
                : 'WHATSAPP_GATEWAY_UNAVAILABLE',
              error: waResult.unregisteredNumber
                ? `WhatsApp did not recognize +91 ${clean10}. Check the digits or continue with Email verification.`
                : 'Could not reach the WhatsApp OTP gateway right now. Verify your Email below to continue registration.',
            },
            { status: waResult.unregisteredNumber ? 400 : 503 }
          ),
          rl
        );
      }

      const challengeToken = sealEncryptedToken<WhatsAppChallengePayload>({
        phone: clean10,
        otpHash: sha256HexSync(otpCode),
        purpose: 'tutor_whatsapp_challenge',
        exp: Date.now() + 10 * 60 * 1000,
      });

      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          mode: 'whatsapp',
          provider: waResult.provider,
          maskedPhone,
          challengeToken,
        }),
        rl
      );
    }

    // Action: check
    const otp = (body.otp ?? '').trim();
    if (!/^\d{6}$/.test(otp)) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Please enter the 6-digit WhatsApp OTP.' },
          { status: 400 }
        ),
        rl
      );
    }

    if (!supabaseConfigured && !gwStatus.configured) {
      if (otp !== LOCAL_TEST_OTP) {
        return attachRateLimitHeaders(
          NextResponse.json(
            { ok: false, error: `Incorrect 6-digit code. In local mode, enter ${LOCAL_TEST_OTP}.` },
            { status: 400 }
          ),
          rl
        );
      }
      return attachRateLimitHeaders(
        NextResponse.json({
          ok: true,
          mode: 'local',
          phoneVerificationToken: signTutorPhoneVerificationProof(clean10),
        }),
        rl
      );
    }

    const challenge = openEncryptedToken<WhatsAppChallengePayload>(body.challengeToken);
    if (
      !challenge ||
      challenge.purpose !== 'tutor_whatsapp_challenge' ||
      challenge.phone !== clean10
    ) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'WhatsApp verification session expired. Please request a fresh OTP.' },
          { status: 400 }
        ),
        rl
      );
    }

    const submittedBuf = Buffer.from(sha256HexSync(otp), 'hex');
    const expectedBuf = Buffer.from(challenge.otpHash, 'hex');
    if (
      submittedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(submittedBuf, expectedBuf)
    ) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Incorrect 6-digit WhatsApp verification code. Please try again.' },
          { status: 400 }
        ),
        rl
      );
    }

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        mode: 'whatsapp',
        phoneVerificationToken: signTutorPhoneVerificationProof(clean10),
      }),
      rl
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'WhatsApp verification failed.';
    await reportSystemError({
      severity: 'warning',
      source: 'api_route',
      route: '/api/auth/verify-whatsapp',
      message: msg,
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: msg }, { status: 500 }),
      rl
    );
  }
}
