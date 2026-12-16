import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import { resolveServerSecret } from '@/lib/crypto';
import { reportSystemError } from '@/lib/error-monitor';
import { sendTransactionalEmail } from '@/lib/mailer';
import { getFirstPasswordError } from '@/lib/password';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseEnv, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const ForgotPasswordSchema = z.object({
  action: z.enum(['request', 'verify']),
  channel: z.enum(['email', 'phone']).optional(),
  identifier: z.string().max(160).optional(),
  portal: z.enum(['tutor', 'parent']).optional(),
  resetToken: z.string().max(1024).optional(),
  email: z.string().max(160).optional(),
  otp: z.string().max(16).optional(),
  newPassword: z.string().max(128).optional(),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

function getSigningSecret(): string {
  return resolveServerSecret(['STUDENT_SESSION_SECRET', 'SUPABASE_SERVICE_ROLE_KEY']);
}

function sha256(val: string): string {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const shown = local.slice(0, Math.min(2, local.length));
  return `${shown}${'*'.repeat(Math.max(2, local.length - shown.length))}@${domain}`;
}

function signResetToken(payload: { email: string; exp: number }): string {
  const raw = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(raw).digest('base64url');
  return `${raw}.${sig}`;
}

function verifyResetToken(token?: string): { email: string } | null {
  if (!token || !token.includes('.')) return null;
  const [raw, sig] = token.split('.');
  if (!raw || !sig) return null;
  const expected = crypto.createHmac('sha256', getSigningSecret()).update(raw).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      email?: string;
      exp?: number;
    };
    if (!parsed.email || !parsed.exp || Date.now() > parsed.exp) return null;
    return { email: parsed.email };
  } catch {
    return null;
  }
}

async function sendOtpEmail(toEmail: string, otpCode: string, roleLabel: string): Promise<boolean> {
  const subject = `BatchFlow Password Reset OTP: ${otpCode}`;
  const textBody = [
    `Hello,`,
    ``,
    `Your 6-digit BatchFlow password reset OTP (${roleLabel}) is: ${otpCode}`,
    ``,
    `This code expires in 10 minutes. If you did not request a password reset, you can safely ignore this email.`,
    ``,
    `— BatchFlow Security`,
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #E4E4E7; border-radius: 14px; overflow: hidden; color: #09090B;">
      <div style="background: #1D4ED8; color: #FFFFFF; padding: 18px 24px;">
        <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; font-weight: 700; opacity: 0.9;">BatchFlow Security</div>
        <div style="font-size: 18px; font-weight: 700; margin-top: 4px;">Password Reset OTP</div>
      </div>
      <div style="padding: 24px; background: #FFFFFF;">
        <p style="font-size: 14px; color: #52525B; margin: 0 0 16px;">Enter this 6-digit verification code to reset your ${roleLabel} password:</p>
        <div style="font-family: monospace; font-size: 30px; font-weight: 700; letter-spacing: 0.25em; background: #F0F9FF; border: 1px solid #BAE6FD; color: #1D4ED8; border-radius: 12px; padding: 14px 20px; text-align: center;">
          ${otpCode}
        </div>
        <p style="font-size: 12px; color: #71717A; margin: 16px 0 0;">Valid for 10 minutes. If you didn&apos;t request this, ignore this email.</p>
      </div>
    </div>
  `;

  const res = await sendTransactionalEmail({
    to: toEmail,
    fromName: 'BatchFlow Security',
    subject,
    text: textBody,
    html: htmlBody,
  });
  return res.delivered;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:forgot_password:${ip}`,
    RATE_LIMIT_POLICIES.forgot_password
  );
  if (!rl.allowed) {
    return createRateLimitResponse(
      rl,
      'Too many password reset requests. Please wait a few minutes before retrying.'
    );
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = ForgotPasswordSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Missing or invalid parameters.' },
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

    const supabaseConfigured = isSupabaseConfigured();
    const { url, anonKey } = getSupabaseEnv();
    const adminClient = getSupabaseAdminClient();

    if (body.action === 'request') {
      const channel = body.channel === 'phone' ? 'phone' : 'email';
      const rawId = (body.identifier ?? '').trim();
      const roleFilter = body.portal === 'parent' ? 'parent' : body.portal === 'tutor' ? 'tutor' : '';

      if (!rawId) {
        return NextResponse.json(
          { ok: false, error: `Please enter your registered ${channel === 'phone' ? '10-digit mobile number' : 'email address'}.` },
          { status: 400 }
        );
      }

      if (channel === 'phone') {
        const phoneErr = getMobilePhoneError(rawId, {
          required: true,
          label: 'Mobile number',
        });
        if (phoneErr) {
          return NextResponse.json({ ok: false, error: phoneErr }, { status: 400 });
        }
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawId)) {
        return NextResponse.json(
          { ok: false, error: 'Please enter a valid email address.' },
          { status: 400 }
        );
      }

      if (!supabaseConfigured) {
        return NextResponse.json({
          ok: true,
          mode: 'local',
          maskedEmail: channel === 'email' ? maskEmail(rawId.toLowerCase()) : 'local workspace',
          localHintOtp: '482910',
        });
      }

      const supabase = await getSupabaseServerClient();
      if (!supabase) {
        return NextResponse.json({ ok: false, error: 'Supabase client unavailable.' }, { status: 500 });
      }

      let targetEmail = rawId.toLowerCase();
      let matchedRoleLabel = roleFilter === 'parent' ? 'Parent Portal' : 'Tutor Workspace';

      if (channel === 'phone') {
        const cleanPhone = sanitizePhoneInput(rawId);
        const { data: lookup, error: lookupErr } = await supabase.rpc('lookup_reset_account_by_phone', {
          p_phone: cleanPhone,
          p_role: roleFilter || null,
        });

        if (lookupErr) {
          return NextResponse.json(
            {
              ok: false,
              error:
                'Phone lookup requires migration 004 in Supabase, or switch to the Email OTP option above.',
            },
            { status: 400 }
          );
        }

        const resObj = lookup as { found?: boolean; email?: string; role?: string } | null;
        if (!resObj?.found || !resObj.email) {
          return NextResponse.json(
            {
              ok: false,
              error: `No ${matchedRoleLabel} account matched mobile ${cleanPhone}. Try switching Tutor/Parent tab or enter your Email.`,
            },
            { status: 404 }
          );
        }
        targetEmail = resObj.email.toLowerCase();
        if (resObj.role === 'parent') matchedRoleLabel = 'Parent Portal';
      }

      const resetToken = signResetToken({
        email: targetEmail,
        exp: Date.now() + 15 * 60 * 1000,
      });
      const masked = maskEmail(targetEmail);

      // Path A: Instant 6-digit Email OTP via Nodemailer SMTP / Resend + Admin Update
      if (adminClient) {
        const otpCode = String(crypto.randomInt(100000, 999999));
        const otpHash = sha256(otpCode);
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        const { error: storeErr } = await adminClient.from('password_reset_otps').insert({
          email: targetEmail,
          otp_hash: otpHash,
          channel,
          expires_at: expiresAt,
        });

        if (!storeErr) {
          const emailed = await sendOtpEmail(targetEmail, otpCode, matchedRoleLabel);
          if (emailed) {
            return NextResponse.json({
              ok: true,
              mode: 'custom_otp',
              deliveryChannel: channel === 'phone' ? 'email_via_phone' : 'email',
              maskedEmail: masked,
              resetToken,
            });
          }
        }
      }

      // Path B: Zero-extra-key Supabase built-in Recovery Email + /reset-password link + OTP verification
      const origin =
        req.headers.get('origin') ||
        process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
        'https://batchflow-app.vercel.app';
      const anonClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: recErr } = await anonClient.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${origin}/reset-password`,
      });

      if (recErr) {
        return NextResponse.json(
          { ok: false, error: recErr.message || 'Could not send reset email. Try again in a minute.' },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        mode: 'supabase_recovery',
        deliveryChannel: channel === 'phone' ? 'email_via_phone' : 'email',
        maskedEmail: masked,
        resetToken,
      });
    }

    // Action: Verify OTP & set new strong password
    if (body.action === 'verify') {
      const otp = (body.otp ?? '').trim();
      const newPassword = body.newPassword ?? '';
      const pwdErr = getFirstPasswordError(newPassword);
      if (pwdErr) {
        return NextResponse.json({ ok: false, error: pwdErr }, { status: 400 });
      }
      if (!otp || otp.length < 4) {
        return NextResponse.json({ ok: false, error: 'Please enter the OTP code sent to your email.' }, { status: 400 });
      }

      if (!supabaseConfigured) {
        return NextResponse.json({ ok: true, mode: 'local' });
      }

      const verifiedToken = verifyResetToken(body.resetToken);
      const targetEmail = (verifiedToken?.email || body.email || '').trim().toLowerCase();
      if (!targetEmail) {
        return NextResponse.json(
          { ok: false, error: 'Reset session expired. Please request a fresh OTP.' },
          { status: 400 }
        );
      }

      if (adminClient) {
        const { data: otpRows } = await adminClient
          .from('password_reset_otps')
          .select('*')
          .eq('email', targetEmail)
          .is('used_at', null)
          .order('created_at', { ascending: false })
          .limit(1);

        const latestOtp = otpRows?.[0] as
          | { id: string; otp_hash: string; expires_at: string; attempts: number }
          | undefined;

        if (latestOtp) {
          if (new Date(latestOtp.expires_at).getTime() < Date.now()) {
            return NextResponse.json(
              { ok: false, error: 'This OTP has expired. Please request a new one.' },
              { status: 400 }
            );
          }
          if (latestOtp.attempts >= 5) {
            return NextResponse.json(
              { ok: false, error: 'Too many invalid attempts. Please request a new OTP.' },
              { status: 429 }
            );
          }
          if (latestOtp.otp_hash !== sha256(otp)) {
            await adminClient
              .from('password_reset_otps')
              .update({ attempts: latestOtp.attempts + 1 })
              .eq('id', latestOtp.id);
            return NextResponse.json({ ok: false, error: 'Incorrect 6-digit OTP code.' }, { status: 400 });
          }

          const { data: profRow } = await adminClient
            .from('profiles')
            .select('id')
            .ilike('email', targetEmail)
            .maybeSingle();

          let userId = profRow?.id as string | undefined;
          if (!userId) {
            const perPage = 200;
            for (let page = 1; page <= 50; page += 1) {
              const { data: usersList } = await adminClient.auth.admin.listUsers({
                page,
                perPage,
              });
              const users = usersList?.users ?? [];
              const found = users.find((u) => (u.email ?? '').toLowerCase() === targetEmail);
              if (found) {
                userId = found.id;
                break;
              }
              if (users.length < perPage) break;
            }
          }

          if (!userId) {
            return NextResponse.json(
              { ok: false, error: 'User account not found in authentication records.' },
              { status: 404 }
            );
          }

          const { error: updErr } = await adminClient.auth.admin.updateUserById(userId, {
            password: newPassword,
          });
          if (updErr) {
            return NextResponse.json({ ok: false, error: updErr.message }, { status: 400 });
          }

          await adminClient
            .from('password_reset_otps')
            .update({ used_at: new Date().toISOString() })
            .eq('id', latestOtp.id);

          return NextResponse.json({ ok: true });
        }
      }

      // Standard Supabase recovery OTP verification
      const supabase = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: verifyData, error: verifyErr } = await supabase.auth.verifyOtp({
        email: targetEmail,
        token: otp,
        type: 'recovery',
      });

      if (verifyErr || !verifyData.session) {
        return NextResponse.json(
          {
            ok: false,
            error:
              verifyErr?.message ||
              'Invalid or expired verification code. Check your email or click the direct Reset Link sent to your inbox.',
          },
          { status: 400 }
        );
      }

      const { error: passErr } = await supabase.auth.updateUser({ password: newPassword });
      if (passErr) {
        return NextResponse.json({ ok: false, error: passErr.message }, { status: 400 });
      }

      return NextResponse.json({ ok: true });
    }

    return attachRateLimitHeaders(
      NextResponse.json({ ok: false, error: 'Unsupported action.' }, { status: 400 }),
      rl
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Password reset failed.';
    await reportSystemError({
      severity: 'critical',
      source: 'api_route',
      route: '/api/auth/forgot-password',
      message: msg,
      stack: err instanceof Error ? err.stack : '',
    });
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
