import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import {
  maskEmail,
  openEncryptedToken,
  sealEncryptedToken,
  sha256HexSync,
  signHmacToken,
  verifyHmacToken,
} from '@/lib/email-verification';
import { reportSystemError } from '@/lib/error-monitor';
import { sendTransactionalEmail } from '@/lib/mailer';
import { getFirstPasswordError } from '@/lib/password';
import { checkPortalRoleMismatch, isInternalParentEmail } from '@/lib/parent-auth';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { getSupabaseEnv, isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const ForgotPasswordSchema = z.object({
  action: z.enum(['request', 'check_otp', 'verify']),
  channel: z.enum(['email', 'phone']).optional(),
  identifier: z.string().max(160).optional(),
  portal: z.enum(['tutor', 'parent']).optional(),
  resetToken: z.string().max(1024).optional(),
  verifiedResetToken: z.string().max(4096).optional(),
  email: z.string().max(160).optional(),
  otp: z.string().max(16).optional(),
  newPassword: z.string().max(128).optional(),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

interface VerifiedResetPayload {
  email: string;
  userId?: string;
  recoveryAccessToken?: string;
  nonce?: string;
  purpose: 'pwd_reset_verified';
  exp: number;
}

function sha256(val: string): string {
  return sha256HexSync(val);
}

function signResetToken(payload: { email: string; exp: number }): string {
  return signHmacToken(payload);
}

function verifyResetToken(token?: string): { email: string } | null {
  const parsed = verifyHmacToken<{ email?: string; exp?: number }>(token);
  if (!parsed?.email) return null;
  return { email: parsed.email };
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
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; border: 1px solid #F3DCE0; border-radius: 16px; overflow: hidden; color: #1D0B12;">
      <div style="background: linear-gradient(96deg, #BE123C 0%, #E11D48 100%); color: #FFFFFF; padding: 20px 24px;">
        <div style="font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; font-weight: 700; opacity: 0.9;">BatchFlow Security</div>
        <div style="font-size: 19px; font-weight: 700; margin-top: 4px;">Password Reset OTP</div>
      </div>
      <div style="padding: 26px 24px; background: #FFFFFF;">
        <p style="font-size: 14px; color: #5C3A45; margin: 0 0 18px; line-height: 1.55;">Enter this 6-digit verification code to reset your ${roleLabel} password:</p>
        <div style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.3em; background: #FFF1F2; border: 1px solid #FECDD3; color: #BE123C; border-radius: 14px; padding: 16px 20px; text-align: center;">
          ${otpCode}
        </div>
        <p style="font-size: 12px; color: #8C5B68; margin: 18px 0 0;">Valid for 10 minutes. If you didn&apos;t request this, ignore this email.</p>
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

    if (!supabaseConfigured && !isLocalDemoAllowed()) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: 'Database authentication required in production.' },
          { status: 503 }
        ),
        rl
      );
    }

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
        const rpcClient = adminClient ?? supabase;
        const { data: lookup, error: lookupErr } = await rpcClient.rpc('lookup_reset_account_by_phone', {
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

      if (isInternalParentEmail(targetEmail)) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'Phone-only Parent Portal accounts use a tutor-issued 6-digit passcode instead of email OTP. Ask your coaching tutor to reset your Parent Passcode.',
          },
          { status: 400 }
        );
      }

      if (adminClient) {
        const { data: profRow } = await adminClient
          .from('profiles')
          .select('role')
          .eq('email', targetEmail)
          .maybeSingle();
        if (profRow?.role) {
          // Enforce role isolation unconditionally even if `portal` was omitted (blocks admin resets)
          const roleMismatch = checkPortalRoleMismatch(
            (roleFilter || 'tutor') as 'tutor' | 'parent',
            profRow.role
          );
          if (roleMismatch) {
            return NextResponse.json({ ok: false, error: roleMismatch }, { status: 403 });
          }
        }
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
      const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
      const safeOrigin = (() => {
        if (configuredSiteUrl) {
          try {
            return new URL(configuredSiteUrl).origin;
          } catch {
            // fallback below
          }
        }
        return req.nextUrl.origin;
      })();
      const anonClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: recErr } = await anonClient.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: `${safeOrigin}/reset-password`,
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

    // Action: Step 2 — Check 6-digit OTP first before showing New Password card
    if (body.action === 'check_otp') {
      const otp = (body.otp ?? '').trim();
      if (!/^\d{4,10}$/.test(otp)) {
        return NextResponse.json(
          { ok: false, error: 'Please enter the 6-digit OTP code sent to your email.' },
          { status: 400 }
        );
      }

      if (!supabaseConfigured) {
        if (otp !== '482910') {
          return NextResponse.json(
            { ok: false, error: 'Incorrect 6-digit OTP code. In local mode, enter 482910.' },
            { status: 400 }
          );
        }
        return NextResponse.json({
          ok: true,
          mode: 'local',
          verifiedResetToken: sealEncryptedToken<VerifiedResetPayload>({
            email: (body.email || 'local@batchflow.in').trim().toLowerCase(),
            purpose: 'pwd_reset_verified',
            exp: Date.now() + 10 * 60 * 1000,
          }),
        });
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
          .neq('channel', 'tutor_signup_email')
          .is('used_at', null)
          .order('created_at', { ascending: false })
          .limit(1);

        const latestOtp = otpRows?.[0] as
          | { id: string; otp_hash: string; expires_at: string; attempts: number }
          | undefined;

        if (latestOtp) {
          if (new Date(latestOtp.expires_at).getTime() < Date.now()) {
            return NextResponse.json(
              { ok: false, error: 'This OTP has expired. Tap Resend code to get a new one.' },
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
            return NextResponse.json(
              { ok: false, error: 'Incorrect 6-digit OTP code. Please try again.' },
              { status: 400 }
            );
          }

          const { data: consumedOtp } = await adminClient
            .from('password_reset_otps')
            .update({ used_at: new Date().toISOString() })
            .eq('id', latestOtp.id)
            .is('used_at', null)
            .select('id')
            .maybeSingle();

          if (!consumedOtp?.id) {
            return NextResponse.json(
              { ok: false, error: 'This OTP was already used. Request a fresh one.' },
              { status: 409 }
            );
          }

          return NextResponse.json({
            ok: true,
            verifiedResetToken: sealEncryptedToken<VerifiedResetPayload>({
              email: targetEmail,
              nonce: crypto.randomBytes(12).toString('hex'),
              purpose: 'pwd_reset_verified',
              exp: Date.now() + 10 * 60 * 1000,
            }),
          });
        }
      }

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
              'Invalid or expired verification code. Check your email or resend a fresh code.',
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        verifiedResetToken: sealEncryptedToken<VerifiedResetPayload>({
          email: targetEmail,
          userId: verifyData.user?.id,
          recoveryAccessToken: verifyData.session.access_token,
          nonce: crypto.randomBytes(12).toString('hex'),
          purpose: 'pwd_reset_verified',
          exp: Date.now() + 10 * 60 * 1000,
        }),
      });
    }

    // Action: Verify OTP (or verifiedResetToken) & set new strong password
    if (body.action === 'verify') {
      const newPassword = body.newPassword ?? '';
      const pwdErr = getFirstPasswordError(newPassword);
      if (pwdErr) {
        return NextResponse.json({ ok: false, error: pwdErr }, { status: 400 });
      }

      // 2-step flow: user already passed OTP popup and holds sealed verifiedResetToken
      if (body.verifiedResetToken) {
        const sealed = openEncryptedToken<VerifiedResetPayload>(body.verifiedResetToken);
        if (!sealed || sealed.purpose !== 'pwd_reset_verified' || !sealed.email) {
          return NextResponse.json(
            { ok: false, error: 'Verification session expired. Please request a fresh OTP.' },
            { status: 400 }
          );
        }
        if (sealed.nonce) {
          const onceReset = await checkDistributedRateLimit(`once:pwd_reset:${sealed.nonce}`, {
            name: 'once_pwd_reset',
            maxRequests: 1,
            windowSeconds: 610,
          });
          if (!onceReset.allowed) {
            return NextResponse.json(
              { ok: false, error: 'Reset token already used. Request a fresh OTP.' },
              { status: 409 }
            );
          }
        }
        if (!supabaseConfigured) {
          return NextResponse.json({ ok: true, mode: 'local' });
        }
        const targetEmail = sealed.email.trim().toLowerCase();
        if (adminClient) {
          let userId = sealed.userId;
          if (!userId) {
            const { data: profRow } = await adminClient
              .from('profiles')
              .select('id, role')
              .eq('email', targetEmail)
              .maybeSingle();
            if (profRow?.role === 'super_admin' || profRow?.role === 'admin') {
              return NextResponse.json(
                { ok: false, error: 'Administrator password resets are blocked here.' },
                { status: 403 }
              );
            }
            userId = profRow?.id as string | undefined;
          }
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
          return NextResponse.json({ ok: true });
        }

        if (sealed.recoveryAccessToken) {
          const recoveryClient = createClient(url, anonKey, {
            auth: { autoRefreshToken: false, persistSession: false },
            global: { headers: { Authorization: `Bearer ${sealed.recoveryAccessToken}` } },
          });
          const { error: passErr } = await recoveryClient.auth.updateUser({ password: newPassword });
          if (passErr) {
            return NextResponse.json({ ok: false, error: passErr.message }, { status: 400 });
          }
          return NextResponse.json({ ok: true });
        }

        return NextResponse.json(
          { ok: false, error: 'Recovery session unavailable. Please request a fresh OTP.' },
          { status: 400 }
        );
      }

      const otp = (body.otp ?? '').trim();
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
          .neq('channel', 'tutor_signup_email')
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
            .select('id, role')
            .eq('email', targetEmail)
            .maybeSingle();

          if (profRow?.role === 'super_admin' || profRow?.role === 'admin') {
            return NextResponse.json(
              { ok: false, error: 'Administrator password resets are blocked here.' },
              { status: 403 }
            );
          }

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

          const { data: consumedOtp } = await adminClient
            .from('password_reset_otps')
            .update({ used_at: new Date().toISOString() })
            .eq('id', latestOtp.id)
            .is('used_at', null)
            .select('id')
            .maybeSingle();

          if (!consumedOtp?.id) {
            return NextResponse.json(
              { ok: false, error: 'This OTP was already used.' },
              { status: 409 }
            );
          }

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
