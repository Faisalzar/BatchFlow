'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Lock,
  Mail,
  Phone,
  Sparkles,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { OtpVerificationModal } from '@/components/auth/OtpVerificationModal';
import { ClassoraLogo } from '@/components/brand/Logo';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BatchFlowLoader } from '@/components/ui/BatchFlowLoader';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { Modal } from '@/components/ui/Modal';
import { StrongPasswordField } from '@/components/ui/StrongPasswordField';
import { getDashboardPathForRole } from '@/lib/auth-routes';
import { useClassora } from '@/lib/data-provider';
import { getFirstPasswordError } from '@/lib/password';
import { sanitizePhoneInput } from '@/lib/phone';
import { submitStudentPortalLogin } from '@/lib/student-auth-client';
import { assertBrowserPasskeyCredential, isWebAuthnSupported } from '@/lib/webauthn-client';
import './login-keylight.css';

type PortalTab = 'tutor' | 'parent' | 'student';

const REMEMBER_EMAIL_KEY = 'batchflow_remembered_login_email';
const REMEMBER_PARENT_KEY = 'batchflow_remembered_parent_id';

const KEYLIGHT_TESTIMONIALS = [
  {
    quote:
      'Parents verify monthly UPI receipts in seconds, and EOD attendance saves me an hour every evening.',
    author: 'Prof. Rajeshwari Nair',
    role: 'Horizon Science Academy · Thane',
  },
  {
    quote:
      'Having separate Tutor, Parent, and Student PIN logins kept our test scores private and boosted discipline.',
    author: 'Vikramaditya Deshmukh',
    role: 'Sankalp JEE & MHT-CET · Pune',
  },
  {
    quote:
      'I see my daughter’s attendance streak, homework pages, and fee clearance on one clean mobile screen.',
    author: 'Farida Khan',
    role: 'Parent Portal Member · Mumbai',
  },
  {
    quote:
      'Zero transaction fees on parent UPI transfers paid for our entire coaching desk setup in week one.',
    author: 'CA Sameer Joshi',
    role: 'BrightMinds Commerce · Nashik',
  },
];

const ACADEMY_MARKS = [
  { name: 'Horizon Prep', shape: 'diamond' },
  { name: 'Vidyapeeth', shape: 'bars' },
  { name: 'Apex Scholars', shape: 'rings' },
  { name: 'Sankalp JEE', shape: 'Hex' },
  { name: 'BrightMinds', shape: 'grid' },
  { name: 'Foundation', shape: 'arc' },
] as const;

function AcademyLogoMark({ shape }: { shape: string }) {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" aria-hidden="true">
      {shape === 'diamond' ? (
        <path d="M10 2L18 10L10 18L2 10L10 2Z" stroke="currentColor" strokeWidth="1.7" />
      ) : shape === 'bars' ? (
        <path d="M4 15V9M10 15V4M16 15V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      ) : shape === 'rings' ? (
        <>
          <circle cx="8" cy="10" r="4.5" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="13" cy="10" r="4.5" stroke="currentColor" strokeWidth="1.6" strokeOpacity="0.55" />
        </>
      ) : shape === 'Hex' ? (
        <polygon points="10,2 17,6 17,14 10,18 3,14 3,6" stroke="currentColor" strokeWidth="1.6" />
      ) : shape === 'grid' ? (
        <path d="M4 4H9V9H4V4ZM11 4H16V9H11V4ZM4 11H9V16H4V11Z" fill="currentColor" fillOpacity="0.82" />
      ) : (
        <path d="M4 14C4 8.5 7 5 15 5M7 15C7 11 9.5 8.5 15 8.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      )}
    </svg>
  );
}

function MarqueeCards() {
  const doubled = [...KEYLIGHT_TESTIMONIALS, ...KEYLIGHT_TESTIMONIALS];
  return (
    <div className="kl-marquee-wrap" aria-label="Customer testimonials">
      <div className="kl-marquee-track">
        {doubled.map((item, idx) => (
          <article key={`${item.author}-${idx}`} className="kl-quote-card">
            <p className="kl-quote-text">&ldquo;{item.quote}&rdquo;</p>
            <div>
              <p className="kl-quote-author">{item.author}</p>
              <p className="kl-quote-meta">{item.role}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

function AcademyTrustStrip() {
  return (
    <div className="space-y-3">
      <p
        style={{
          fontSize: 'calc(11.5 * var(--u))',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: 'var(--hero-faint)',
        }}
      >
        Relied on by coaching academies that teach
      </p>
      <div className="kl-logos-row">
        {ACADEMY_MARKS.map((mark) => (
          <div
            key={mark.name}
            className="inline-flex items-center gap-1.5 min-w-0"
            style={{ fontSize: 'calc(12.5 * var(--u))', fontWeight: 500 }}
          >
            <AcademyLogoMark shape={mark.shape} />
            <span className="truncate">{mark.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LoginHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const {
    loginAccount,
    completeSessionWithTokens,
    requestParentPasscodeReset,
    supabaseEnabled,
  } = useClassora();
  const pageRef = useRef<HTMLDivElement | null>(null);

  const initialPortalParam = searchParams.get('portal');
  const initialEmailParam = searchParams.get('email') ?? '';
  const [portal, setPortal] = useState<PortalTab>(
    initialPortalParam === 'parent'
      ? 'parent'
      : initialPortalParam === 'student'
        ? 'student'
        : 'tutor'
  );
  const [email, setEmail] = useState(initialEmailParam);
  const [rememberMe, setRememberMe] = useState(true);

  const handleSwitchPortal = (nextPortal: PortalTab) => {
    setPortal(nextPortal);
    setPassword('');
    if (typeof window !== 'undefined' && !initialEmailParam) {
      if (nextPortal === 'parent') {
        setEmail(window.localStorage.getItem(REMEMBER_PARENT_KEY) ?? '');
      } else if (nextPortal === 'tutor') {
        setEmail(window.localStorage.getItem(REMEMBER_EMAIL_KEY) ?? '');
      }
    }
  };

  useEffect(() => {
    if (
      initialPortalParam === 'tutor' ||
      initialPortalParam === 'parent' ||
      initialPortalParam === 'student'
    ) {
      setPortal(initialPortalParam);
    }
    if (initialEmailParam) {
      setEmail(initialEmailParam);
    } else if (typeof window !== 'undefined') {
      const targetPortal =
        initialPortalParam === 'parent'
          ? 'parent'
          : initialPortalParam === 'student'
            ? 'student'
            : 'tutor';
      const saved = window.localStorage.getItem(
        targetPortal === 'parent' ? REMEMBER_PARENT_KEY : REMEMBER_EMAIL_KEY
      );
      if (saved) setEmail(saved);
    }
  }, [initialPortalParam, initialEmailParam]);

  // Subtle Keylight-style entrance choreography using safe WAAPI
  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const animatables = root.querySelectorAll<HTMLElement>('[data-kl-anim]');
    animatables.forEach((el, idx) => {
      const kind = el.dataset.klAnim;
      const delay = Math.min(idx * 55, 360);
      if (kind === 'line') {
        el.animate(
          [
            { opacity: 0, transform: 'translate3d(0, 105%, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: 720,
            delay,
            easing: 'cubic-bezier(0.22, 0.7, 0.2, 1)',
            fill: 'backwards',
          }
        );
      } else if (kind === 'rule') {
        el.animate(
          [
            { opacity: 0.2, transform: 'scaleX(0)' },
            { opacity: 1, transform: 'scaleX(1)' },
          ],
          {
            duration: 680,
            delay: delay + 120,
            easing: 'cubic-bezier(0.22, 0.7, 0.2, 1)',
            fill: 'backwards',
          }
        );
      } else {
        el.animate(
          [
            { opacity: 0, transform: 'translate3d(0, 14px, 0)' },
            { opacity: 1, transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: 580,
            delay,
            easing: 'cubic-bezier(0.22, 0.7, 0.2, 1)',
            fill: 'backwards',
          }
        );
      }
    });
  }, []);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [studentCode, setStudentCode] = useState('');
  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [webAuthnReady, setWebAuthnReady] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');
  const [legalTab, setLegalTab] = useState<'privacy' | 'terms' | null>(null);

  useEffect(() => {
    setWebAuthnReady(isWebAuthnSupported());
  }, []);

  // Forgot Password OTP Modal State
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotChannel, setForgotChannel] = useState<'email' | 'phone'>('email');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotStep, setForgotStep] = useState<'request' | 'otp' | 'password' | 'parent_notified'>('request');
  const [forgotParentNotifiedMsg, setForgotParentNotifiedMsg] = useState('');
  const [forgotResetToken, setForgotResetToken] = useState('');
  const [forgotVerifiedToken, setForgotVerifiedToken] = useState('');
  const pendingForgotVerifiedTokenRef = useRef('');
  const [forgotMaskedEmail, setForgotMaskedEmail] = useState('');
  const [forgotModeInfo, setForgotModeInfo] = useState<
    'custom_otp' | 'supabase_recovery' | 'local' | null
  >(null);
  const [forgotLocalHint, setForgotLocalHint] = useState<string | null>(null);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  const openForgotModal = () => {
    const isParentMode = portal === 'parent';
    setForgotChannel(isParentMode ? 'phone' : 'email');
    setForgotIdentifier(
      isParentMode ? sanitizePhoneInput(email.trim()) : email.trim()
    );
    setForgotStep('request');
    setForgotParentNotifiedMsg('');
    setForgotResetToken('');
    setForgotVerifiedToken('');
    pendingForgotVerifiedTokenRef.current = '';
    setForgotMaskedEmail('');
    setForgotModeInfo(null);
    setForgotLocalHint(null);
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setForgotOpen(true);
  };

  const dispatchForgotOtp = async (): Promise<{
    ok: boolean;
    error?: string;
    localHintOtp?: string | null;
  }> => {
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request',
          channel: forgotChannel,
          identifier: forgotIdentifier,
          portal: portal === 'parent' ? 'parent' : 'tutor',
          ...(honeypot ? { honeypot } : {}),
          ...(botToken ? { botToken } : {}),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        mode?: 'custom_otp' | 'supabase_recovery' | 'local';
        maskedEmail?: string;
        resetToken?: string;
        deliveryChannel?: string;
        localHintOtp?: string;
      };
      if (!res.ok || !data.ok) {
        return { ok: false, error: data.error || 'Could not initiate password reset.' };
      }

      setForgotModeInfo(data.mode ?? 'supabase_recovery');
      setForgotMaskedEmail(data.maskedEmail ?? '');
      setForgotResetToken(data.resetToken ?? '');
      setForgotLocalHint(data.mode === 'local' ? data.localHintOtp ?? '482910' : null);

      if (data.mode === 'local') {
        toast.info(`Local mode test OTP: ${data.localHintOtp ?? '482910'}`);
      } else if (data.deliveryChannel === 'email_via_phone') {
        toast.success(`Found account! Sent OTP to ${data.maskedEmail}`);
      } else {
        toast.success(`6-digit reset OTP sent to ${data.maskedEmail}`);
      }
      return {
        ok: true,
        localHintOtp: data.mode === 'local' ? data.localHintOtp ?? '482910' : null,
      };
    } catch {
      return { ok: false, error: 'Network error while requesting password reset.' };
    }
  };

  const handleRequestResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawId = forgotIdentifier.trim();
    if (!rawId) {
      toast.error(
        `Please enter your registered ${forgotChannel === 'phone' ? '10-digit mobile number' : 'email address'}.`
      );
      return;
    }
    if (forgotChannel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawId)) {
      toast.error('Please enter a valid email address.');
      return;
    }
    if (forgotChannel === 'phone' && sanitizePhoneInput(rawId).length !== 10) {
      toast.error('Please enter a valid 10-digit mobile number.');
      return;
    }

    // Phone-first Parent Forgot Passcode flow: alerts Primary Tutor & records Admin audit log
    if (portal === 'parent' && forgotChannel === 'phone') {
      setForgotBusy(true);
      const clean10 = sanitizePhoneInput(rawId);
      const res = await requestParentPasscodeReset({
        phone: clean10,
        honeypot,
        botToken,
      });
      setForgotBusy(false);
      if (!res.ok) {
        toast.error(res.error || 'Could not submit reset request.');
        return;
      }
      setForgotParentNotifiedMsg(
        res.message ||
          `Primary Tutor notified for mobile ${clean10}. Please ask your Primary Tutor for a new 24-hour temporary passcode.`
      );
      setForgotStep('parent_notified');
      toast.success('Passcode reset request sent to your Primary Tutor!');
      return;
    }

    // Open the 6-digit OTP card immediately so UX feels instant while SMTP dispatches
    setForgotLocalHint(null);
    setForgotMaskedEmail(forgotChannel === 'email' ? rawId : `linked to ${rawId}`);
    setForgotBusy(true);
    setForgotStep('otp');

    const res = await dispatchForgotOtp();
    setForgotBusy(false);
    if (!res.ok) {
      setForgotStep('request');
      toast.error(res.error || 'Could not initiate password reset.');
      return;
    }
  };

  const handleCheckForgotOtp = async (code: string): Promise<{ ok: boolean; error?: string }> => {
    const res = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'check_otp',
        email: forgotChannel === 'email' ? forgotIdentifier.trim() : undefined,
        resetToken: forgotResetToken || undefined,
        otp: code,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      verifiedResetToken?: string;
    } | null;

    if (!res.ok || !data?.ok || !data.verifiedResetToken) {
      return { ok: false, error: data?.error || 'Incorrect 6-digit OTP code.' };
    }
    pendingForgotVerifiedTokenRef.current = data.verifiedResetToken;
    return { ok: true };
  };

  const handleForgotOtpVerifiedComplete = () => {
    setForgotVerifiedToken(pendingForgotVerifiedTokenRef.current);
    setForgotStep('password');
  };

  const handleVerifyResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const pwdErr = getFirstPasswordError(forgotNewPassword);
    if (pwdErr) {
      toast.error(pwdErr);
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      toast.error('Confirm password does not match your new password.');
      return;
    }

    if (forgotModeInfo === 'local') {
      toast.success('Local workspace password reset complete! Sign in now.');
      setForgotOpen(false);
      setForgotStep('request');
      return;
    }

    setForgotBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          verifiedResetToken: forgotVerifiedToken,
          newPassword: forgotNewPassword,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        toast.error(data.error || 'Verification failed.');
        setForgotBusy(false);
        return;
      }
      if (forgotChannel === 'email' && forgotIdentifier.trim()) {
        setEmail(forgotIdentifier.trim());
      }
      toast.success('Password reset complete! Please sign in with your new password.');
      setForgotOpen(false);
    } catch {
      toast.error('Network error verifying OTP.');
    }
    setForgotBusy(false);
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    if (typeof window !== 'undefined') {
      const storeKey = portal === 'parent' ? REMEMBER_PARENT_KEY : REMEMBER_EMAIL_KEY;
      if (rememberMe && email.trim()) {
        window.localStorage.setItem(storeKey, email.trim());
      } else {
        window.localStorage.removeItem(storeKey);
      }
    }
    const res = await loginAccount({
      email,
      password,
      portal: portal === 'parent' ? 'parent' : 'tutor',
      honeypot,
      botToken,
    });
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error || 'Login failed.');
      return;
    }
    toast.success('Signed in to BatchFlow!');
    router.replace(getDashboardPathForRole(res.role));
  };

  const handlePasskeySignIn = async () => {
    const clean10 = sanitizePhoneInput(email.trim());
    if (clean10.length !== 10) {
      toast.error('Enter your registered 10-digit parent mobile number first.');
      return;
    }
    if (!webAuthnReady) {
      toast.error('Fingerprint / Face Unlock is not supported on this device/browser.');
      return;
    }

    setPasskeyLoading(true);
    try {
      if (!supabaseEnabled) {
        toast.info(
          'Biometric Passkey sign-in requires cloud Supabase mode. Sign in with your 6-digit PIN in local mode.'
        );
        return;
      }

      const optRes = await fetch('/api/auth/passkey/authenticate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'options',
          phone: clean10,
          honeypot,
          botToken,
        }),
      });
      const optJson = (await optRes.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        challenge?: string;
        rpId?: string;
        allowCredentialIds?: string[];
        challengeToken?: string;
      } | null;

      if (
        !optRes.ok ||
        !optJson?.ok ||
        !optJson.challenge ||
        !optJson.challengeToken ||
        !optJson.allowCredentialIds?.length
      ) {
        toast.error(
          optJson?.error ||
            'Fingerprint login is not enabled for this number yet. Sign in with your 6-digit PIN first.'
        );
        return;
      }

      const assertion = await assertBrowserPasskeyCredential({
        challenge: optJson.challenge,
        rpId: optJson.rpId || window.location.hostname,
        allowCredentialIds: optJson.allowCredentialIds,
      });

      const verifyRes = await fetch('/api/auth/passkey/authenticate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          challengeToken: optJson.challengeToken,
          ...assertion,
        }),
      });
      const verifyJson = (await verifyRes.json().catch(() => null)) as {
        ok?: boolean;
        role?: string;
        error?: string;
        session?: { access_token: string; refresh_token: string };
      } | null;

      if (!verifyRes.ok || !verifyJson?.ok || !verifyJson.session) {
        toast.error(verifyJson?.error || 'Fingerprint verification failed.');
        return;
      }

      const sessRes = await completeSessionWithTokens(verifyJson.session);
      if (!sessRes.ok) {
        toast.error(sessRes.error || 'Could not start Parent Portal session.');
        return;
      }

      toast.success('Unlocked with Fingerprint / Face ID!');
      router.replace(getDashboardPathForRole(sessRes.role || 'parent'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Fingerprint login cancelled.');
    } finally {
      setPasskeyLoading(false);
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const res = await submitStudentPortalLogin(studentCode, pin, { honeypot, botToken });
    setLoading(false);
    if (!res.ok) {
      toast.error(res.error || 'Invalid Student ID or PIN.');
      return;
    }
    toast.success(`Welcome back, ${res.fullName ?? 'Scholar'}!`);
    router.replace('/student');
  };

  return (
    <AuthRedirectGuard checkStudent={portal === 'student'}>
      <StudioCursor isDark={isDark} accent="ruby" />
      <div ref={pageRef} className="login-kl-root">
        <div className="kl-shell">
          {/* ==============================================================
              PHONE TOP STILL BAND (< 740px ONLY)
              ============================================================== */}
          <section className="kl-still kl-mobile-top" aria-label="BatchFlow welcome">
            <div className="relative z-10 flex items-center justify-between gap-3">
              <Link href="/" className="inline-flex items-center">
                <ClassoraLogo variant="ruby" onDark showWordmark />
              </Link>
              <ThemeToggle variant="ruby" />
            </div>
            <div className="relative z-10 mt-6">
              <h2 className="kl-display text-3xl font-semibold tracking-tight leading-[1.06] text-white">
                Unlock calmly.
                <br />
                Teach without <span className="kl-serif-italic text-[#FDA4AF]">worry.</span>
              </h2>
              <p className="mt-2.5 text-[13px] leading-relaxed text-rose-100/70 max-w-sm">
                Attendance registers, parent messages, homework feedback, and ₹0-fee UPI ledgers in one private workspace.
              </p>
            </div>
          </section>

          {/* ==============================================================
              DESKTOP + TABLET LEFT BRAND PANEL (>= 740px)
              ============================================================== */}
          <aside className="kl-still hidden min-[740px]:block" aria-label="BatchFlow showcase">
            <div className="kl-light-bloom" aria-hidden="true" />
            <div className="kl-light-drift" aria-hidden="true" />

            <div className="kl-brand-desktop">
              <div>
                <Link href="/" className="inline-flex items-center" data-cursor="cta">
                  <ClassoraLogo variant="ruby" onDark showWordmark />
                </Link>

                <div style={{ marginTop: 'calc(44 * var(--u))' }}>
                  <h2 className="kl-hero-title">
                    <span className="kl-line-mask">
                      <span data-kl-anim="line" className="block">
                        Unlock calmly.
                      </span>
                    </span>
                    <span className="kl-line-mask">
                      <span data-kl-anim="line" className="block">
                        Teach without{' '}
                        <span className="kl-serif-italic text-[#FDA4AF]">worry.</span>
                      </span>
                    </span>
                  </h2>
                  <p className="kl-hero-sub" data-kl-anim="fade">
                    One isolated space for tutors, verified parents, and PIN-protected students — built for daily Indian coaching speed.
                  </p>
                </div>
              </div>

              <div className="space-y-5" style={{ gap: 'calc(20 * var(--u))' }}>
                <MarqueeCards />
                <div className="kl-rule" data-kl-anim="rule" />
                <AcademyTrustStrip />
                <div className="kl-rule" data-kl-anim="rule" />
                <p
                  data-kl-anim="fade"
                  style={{ fontSize: 'calc(11.5 * var(--u))', color: 'var(--hero-faint)' }}
                >
                  &copy; 2026 BatchFlow &middot; Zariwala Coaching Operating System
                </p>
              </div>
            </div>
          </aside>

          {/* ==============================================================
              RIGHT SIGN-IN COLUMN (ADAPTIVE LIGHT / DARK RUBY)
              ============================================================== */}
          <main className="kl-auth-col" id="main">
            {/* Top Utility Row */}
            <div className="flex items-center justify-between gap-3">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] transition-colors"
                data-cursor="cta"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
              </Link>
              <div className="hidden min-[740px]:flex items-center gap-3">
                <ThemeToggle variant="ruby" />
              </div>
            </div>

            {/* Auth Form Container */}
            <div className="kl-auth-card py-6">
              <div data-kl-anim="fade">
                <h1 className="kl-heading">
                  {portal === 'student'
                    ? 'Student PIN Vault'
                    : portal === 'parent'
                      ? 'Parent Space!'
                      : 'Hello again!'}
                </h1>
                <p className="mt-1.5 text-sm text-[var(--muted)]">
                  {portal === 'student'
                    ? 'Enter your Tutor-issued Student ID & 4-digit PIN (zero fees shown).'
                    : portal === 'parent'
                      ? 'Sign in with your registered mobile & 6-digit passcode issued by your tutor.'
                      : 'Sign in to carry on with your tuition batches.'}
                </p>
              </div>

              {/* Quick Portal Switcher for Tutor / Parent only — never shown in Student PIN mode */}
              {portal !== 'student' && (
                <div className="mt-5" data-kl-anim="fade">
                  <div
                    role="tablist"
                    aria-label="Choose BatchFlow portal"
                    className="kl-btn-featured-dark"
                  >
                    {(
                      [
                        { id: 'tutor', label: 'Tutor Workspace', icon: LayoutDashboard, badge: 'Faculty' },
                        { id: 'parent', label: 'Parent Portal', icon: Users, badge: 'Family' },
                      ] as const
                    ).map(({ id, label, icon: Icon, badge }) => {
                      const active = portal === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleSwitchPortal(id)}
                          data-cursor="cta"
                          className={`flex-1 inline-flex items-center justify-center gap-2 rounded-[10px] py-2 px-2.5 text-xs font-semibold transition-all cursor-pointer ${
                            active
                              ? 'bg-gradient-to-r from-[#BE123C] to-[#E11D48] text-white shadow-sm'
                              : 'text-rose-100/70 hover:text-white'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{label}</span>
                          {active && (
                            <span className="hidden sm:inline-flex rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-medium">
                              {badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="kl-divider my-5" data-kl-anim="fade">
                <span className="kl-divider-line" />
                <span>
                  {portal === 'student'
                    ? 'Unlock Student PIN Access'
                    : portal === 'parent'
                      ? 'Tutor-issued Mobile & Passcode'
                      : 'Or use your password'}
                </span>
                <span className="kl-divider-line" />
              </div>

              {portal !== 'student' ? (
                <form onSubmit={handleAccountSubmit} className="space-y-4" data-kl-anim="fade">
                  <BotProtectionFields
                    honeypot={honeypot}
                    onHoneypotChange={setHoneypot}
                    onBotTokenReady={setBotToken}
                  />

                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-xs font-semibold text-[var(--ink)] mb-1.5"
                    >
                      {portal === 'parent'
                        ? 'Registered Parent Mobile (or Email)'
                        : 'Email address'}
                    </label>
                    <div className="kl-input-shell">
                      {portal === 'parent' ? (
                        <Phone className="h-4 w-4 text-[var(--icon)] shrink-0" />
                      ) : (
                        <Mail className="h-4 w-4 text-[var(--icon)] shrink-0" />
                      )}
                      <input
                        id="login-email"
                        type={portal === 'parent' ? 'text' : 'email'}
                        inputMode={portal === 'parent' ? 'tel' : 'email'}
                        required
                        autoComplete={portal === 'parent' ? 'tel' : 'email'}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={
                          portal === 'parent'
                            ? '10-digit mobile (e.g. 9876543210)'
                            : 'tutor@coachingclass.in'
                        }
                        className="w-full bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-semibold text-[var(--ink)] mb-1.5"
                    >
                      {portal === 'parent' ? '6-Digit Passcode (or Password)' : 'Password'}
                    </label>
                    <div className="kl-input-shell">
                      <Lock className="h-4 w-4 text-[var(--icon)] shrink-0" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        inputMode={portal === 'parent' && /^\d*$/.test(password) ? 'numeric' : undefined}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          portal === 'parent' ? '6-digit passcode' : '••••••••'
                        }
                        className="w-full bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="text-[var(--icon)] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] cursor-pointer shrink-0 p-1"
                      >
                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[var(--muted)]">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={rememberMe}
                        onClick={() => setRememberMe((prev) => !prev)}
                        className={`h-4 w-4 rounded-[5px] border flex items-center justify-center transition-colors ${
                          rememberMe
                            ? 'border-[#BE123C] bg-[#BE123C] text-white'
                            : 'border-[var(--line-strong)] bg-[var(--input-bg)]'
                        }`}
                      >
                        {rememberMe && <Check className="h-3 w-3" strokeWidth={2.75} />}
                      </button>
                      <span>{portal === 'parent' ? 'Remember mobile' : 'Remember email'}</span>
                    </label>

                    <button
                      type="button"
                      onClick={openForgotModal}
                      data-cursor="cta"
                      className="font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline cursor-pointer"
                    >
                      {portal === 'parent' ? 'Forgot passcode?' : 'Forgot password?'}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    data-cursor="cta"
                    className="kl-btn-primary disabled:opacity-60 cursor-pointer"
                  >
                    {loading
                      ? 'Unlocking portal...'
                      : portal === 'tutor'
                        ? 'Sign In to Tutor Workspace'
                        : 'Sign In to Parent Portal'}
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  {portal === 'parent' && webAuthnReady && (
                    <button
                      type="button"
                      disabled={passkeyLoading || loading}
                      onClick={handlePasskeySignIn}
                      data-cursor="cta"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--paper-card)] px-4 py-2.5 text-xs font-semibold text-[var(--ink)] hover:border-[#BE123C]/60 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Fingerprint className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                      <span>
                        {passkeyLoading
                          ? 'Waiting for fingerprint / Face ID...'
                          : 'Unlock with Phone Fingerprint / Face ID'}
                      </span>
                    </button>
                  )}
                </form>
              ) : (
                <form onSubmit={handleStudentSubmit} className="space-y-4" data-kl-anim="fade">
                  <BotProtectionFields
                    honeypot={honeypot}
                    onHoneypotChange={setHoneypot}
                    onBotTokenReady={setBotToken}
                  />

                  <div>
                    <label
                      htmlFor="student-code"
                      className="block text-xs font-semibold text-[var(--ink)] mb-1.5"
                    >
                      Student ID
                    </label>
                    <div className="kl-input-shell">
                      <GraduationCap className="h-4 w-4 text-[var(--icon)] shrink-0" />
                      <input
                        id="student-code"
                        type="text"
                        required
                        value={studentCode}
                        onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                        placeholder="e.g., CLS-101"
                        className="w-full bg-transparent text-sm font-mono-num uppercase tracking-wider text-[var(--ink)] placeholder:text-[var(--muted-soft)] outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="student-pin"
                      className="block text-xs font-semibold text-[var(--ink)] mb-1.5"
                    >
                      4-Digit Secret PIN
                    </label>
                    <div className="kl-input-shell">
                      <KeyRound className="h-4 w-4 text-[var(--icon)] shrink-0" />
                      <input
                        id="student-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        pattern="\d{4}"
                        required
                        value={pin}
                        onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="••••"
                        className="w-full bg-transparent text-base font-mono-num tracking-[0.42em] text-[var(--ink)] outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    data-cursor="cta"
                    className="kl-btn-primary disabled:opacity-60 cursor-pointer"
                  >
                    {loading ? 'Unlocking student space...' : 'Enter Student Portal'}
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <p className="text-center text-xs text-[var(--muted)]">
                    Need help getting your PIN?{' '}
                    <Link
                      href="/student-login?tab=access"
                      className="font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline"
                    >
                      Ask your tutor or view guide →
                    </Link>
                  </p>
                </form>
              )}

              {portal !== 'student' ? (
                <>
                  <div className="kl-divider my-5" data-kl-anim="fade">
                    <span className="kl-divider-line" />
                    <span>Quick portal links</span>
                    <span className="kl-divider-line" />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5" data-kl-anim="fade">
                    <button
                      type="button"
                      onClick={() => handleSwitchPortal(portal === 'parent' ? 'tutor' : 'parent')}
                      data-cursor="cta"
                      className="inline-flex items-center justify-center gap-2 rounded-[13px] border border-[var(--line)] bg-[var(--paper-card)] px-3 py-2.5 text-xs font-semibold text-[var(--ink)] shadow-xs hover:border-[#BE123C]/45 transition-colors cursor-pointer"
                    >
                      <Users className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                      <span>{portal === 'parent' ? 'Tutor Sign In' : 'Parent Login'}</span>
                    </button>
                    <Link
                      href="/student-login"
                      data-cursor="cta"
                      className="inline-flex items-center justify-center gap-2 rounded-[13px] border border-[var(--line)] bg-[var(--paper-card)] px-3 py-2.5 text-xs font-semibold text-[var(--ink)] shadow-xs hover:border-[#BE123C]/45 transition-colors"
                    >
                      <GraduationCap className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                      <span>Student PIN</span>
                    </Link>
                  </div>

                  <div className="mt-5 text-center text-xs text-[var(--muted)]" data-kl-anim="fade">
                    No BatchFlow class yet?{' '}
                    <Link
                      href="/register"
                      data-cursor="cta"
                      className="inline-flex items-center gap-1 font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline"
                    >
                      <Sparkles className="h-3 w-3" /> Open a free space
                    </Link>
                  </div>
                </>
              ) : (
                <div
                  className="mt-5 rounded-2xl border border-[var(--line)] bg-[var(--paper-card)] p-3.5 text-xs text-[var(--muted)] leading-relaxed"
                  data-kl-anim="fade"
                >
                  <p className="font-semibold text-[var(--ink)]">Academic Study Access Only</p>
                  <p className="mt-1">
                    Use the Student ID (like <span className="font-mono-num font-semibold">CLS-101</span>) and 4-digit PIN given by your tutor to view homework, quizzes, notes, and certificates.
                  </p>
                </div>
              )}
            </div>

            {/* Bottom Legal Links */}
            <footer className="text-center text-xs text-[var(--muted-soft)] flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLegalTab('terms')}
                className="hover:text-[#BE123C] dark:hover:text-[#FDA4AF] cursor-pointer"
              >
                Terms
              </button>
              <span>&middot;</span>
              <button
                type="button"
                onClick={() => setLegalTab('privacy')}
                className="hover:text-[#BE123C] dark:hover:text-[#FDA4AF] cursor-pointer"
              >
                Privacy
              </button>
              <span>&middot;</span>
              <Link href="/contact" className="hover:text-[#BE123C] dark:hover:text-[#FDA4AF]">
                Support
              </Link>
            </footer>
          </main>

          {/* ==============================================================
              PHONE BOTTOM TESTIMONIALS & TRUST BAND (< 740px ONLY)
              ============================================================== */}
          <section className="kl-still kl-mobile-bottom space-y-5" aria-label="Academy trust band">
            <div className="relative z-10 space-y-5">
              <MarqueeCards />
              <div className="kl-rule" />
              <AcademyTrustStrip />
              <div className="kl-rule" />
              <p style={{ fontSize: '11.5px', color: 'var(--hero-faint)' }}>
                &copy; 2026 BatchFlow &middot; Zariwala Coaching Operating System
              </p>
            </div>
          </section>
        </div>

        {/* Forgot Password Step 1 (Request) & Step 3 (New Strong Password) */}
        <Modal
          open={forgotOpen && forgotStep !== 'otp'}
          onClose={() => {
            setForgotOpen(false);
            setForgotStep('request');
          }}
          title={
            forgotStep === 'password'
              ? 'Create New Password'
              : forgotStep === 'parent_notified'
                ? 'Primary Tutor Notified'
                : `Reset ${portal === 'parent' ? 'Parent' : 'Tutor'} ${portal === 'parent' ? 'Passcode' : 'Password'}`
          }
          subtitle={
            forgotStep === 'password'
              ? `OTP verified for ${forgotMaskedEmail || forgotIdentifier.trim()}. Choose a strong new password.`
              : forgotStep === 'parent_notified'
                ? 'Your passcode reset request has been logged and sent to your class owner.'
                : portal === 'parent'
                  ? 'Enter your registered 10-digit parent mobile number to alert your Primary Tutor'
                  : 'Verify via Email or your registered 10-digit Mobile Number'
          }
          maxWidthClass="max-w-md"
        >
          {forgotStep === 'parent_notified' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#A7F3D0] dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/35 p-3.5 text-xs text-[#065F46] dark:text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">Reset Alert Sent!</p>
                  <p className="leading-relaxed">{forgotParentNotifiedMsg}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setForgotOpen(false);
                  setForgotStep('request');
                }}
                className="w-full rounded-full bg-gradient-to-r from-[#BE123C] to-[#E11D48] py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                Back to Parent Sign In
              </button>
            </div>
          ) : forgotStep === 'request' ? (
            <form onSubmit={handleRequestResetOtp} className="space-y-4">
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF7F6] dark:bg-[#15050B] p-1">
                {portal === 'parent' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotChannel('phone');
                        setForgotIdentifier(sanitizePhoneInput(email.trim()));
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors ${
                        forgotChannel === 'phone'
                          ? 'bg-[#BE123C] text-white shadow-xs'
                          : 'text-[#5C3A45] dark:text-rose-200/70'
                      }`}
                    >
                      <Phone className="h-3.5 w-3.5" /> Mobile Reset Request
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotChannel('email');
                        setForgotIdentifier(email.includes('@') ? email.trim() : '');
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors ${
                        forgotChannel === 'email'
                          ? 'bg-[#BE123C] text-white shadow-xs'
                          : 'text-[#5C3A45] dark:text-rose-200/70'
                      }`}
                    >
                      <Mail className="h-3.5 w-3.5" /> Backup Email OTP
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotChannel('email');
                        setForgotIdentifier(email.trim());
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors ${
                        forgotChannel === 'email'
                          ? 'bg-[#BE123C] text-white shadow-xs'
                          : 'text-[#5C3A45] dark:text-rose-200/70'
                      }`}
                    >
                      <Mail className="h-3.5 w-3.5" /> Email OTP
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotChannel('phone');
                        setForgotIdentifier('');
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold cursor-pointer transition-colors ${
                        forgotChannel === 'phone'
                          ? 'bg-[#BE123C] text-white shadow-xs'
                          : 'text-[#5C3A45] dark:text-rose-200/70'
                      }`}
                    >
                      <Phone className="h-3.5 w-3.5" /> Phone Lookup
                    </button>
                  </>
                )}
              </div>

              {forgotChannel === 'email' ? (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Registered Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF7F6] dark:bg-[#15050B] px-3.5 py-2.5 text-sm outline-none focus:border-[#BE123C]"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Registered 10-Digit Mobile Number *
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={forgotIdentifier}
                    onChange={(e) => setForgotIdentifier(sanitizePhoneInput(e.target.value))}
                    placeholder="10-digit mobile number"
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF7F6] dark:bg-[#15050B] px-3.5 py-2.5 text-sm font-mono-num outline-none focus:border-[#BE123C]"
                  />
                  <p className="text-[11px] text-[#5C3A45] dark:text-rose-200/65 mt-1">
                    {portal === 'parent'
                      ? 'Submits your mobile number to your Primary Tutor & platform audit log so your tutor can issue a fresh 24-hour temporary passcode.'
                      : 'Looks up your account by mobile number and sends your 6-digit OTP directly to the linked email.'}
                  </p>
                </div>
              )}

              <button
                type="submit"
                disabled={forgotBusy}
                className="w-full rounded-full bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-110 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {forgotBusy
                  ? portal === 'parent' && forgotChannel === 'phone'
                    ? 'Notifying Primary Tutor...'
                    : 'Sending OTP...'
                  : portal === 'parent' && forgotChannel === 'phone'
                    ? 'Request Passcode Reset from Tutor'
                    : 'Send Verification OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyResetOtp} className="space-y-4">
              <div className="rounded-xl border border-[#A7F3D0] dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/30 p-3 text-xs text-[#065F46] dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0" />
                <span className="font-semibold">
                  OTP Verified! Create or generate your new strong password below.
                </span>
              </div>

              <StrongPasswordField
                label="New Strong Password *"
                value={forgotNewPassword}
                onChange={setForgotNewPassword}
                placeholder="Create a strong new password"
                variant="ruby"
              />

              <div>
                <label className="block text-xs font-semibold mb-1">Confirm New Password *</label>
                <input
                  type="password"
                  required
                  value={forgotConfirmPassword}
                  onChange={(e) => setForgotConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF7F6] dark:bg-[#15050B] px-3.5 py-2.5 text-sm outline-none focus:border-[#BE123C]"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setForgotStep('request')}
                  className="rounded-full border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Restart
                </button>
                <button
                  type="submit"
                  disabled={forgotBusy}
                  className="flex-1 rounded-full bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-105 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  {forgotBusy ? 'Updating Password...' : 'Save New Password'}
                </button>
              </div>
            </form>
          )}
        </Modal>

        {/* Forgot Password Step 2 — Reusable Ruby 6-Digit OTP Verification Popup */}
        <OtpVerificationModal
          open={forgotOpen && forgotStep === 'otp'}
          onClose={() => setForgotStep('request')}
          titlePrefix="Enter reset"
          titleAccent="code"
          subtitle="We sent a 6-digit password reset code to"
          maskedTarget={forgotMaskedEmail || forgotIdentifier.trim()}
          sending={forgotBusy}
          localHintOtp={forgotLocalHint}
          submitLabel="Verify Code"
          verifiedLabel="Code Verified!"
          onVerify={handleCheckForgotOtp}
          onVerifiedComplete={handleForgotOtpVerifiedComplete}
          onResend={dispatchForgotOtp}
        />

        {/* Privacy / Terms Info Modal */}
        <Modal
          open={Boolean(legalTab)}
          onClose={() => setLegalTab(null)}
          title={legalTab === 'privacy' ? 'Privacy & Data Isolation' : 'Terms of Workspace Use'}
          subtitle="BatchFlow Coaching Management OS"
          maxWidthClass="max-w-md"
        >
          <p className="text-sm leading-relaxed text-[#5C3A45] dark:text-rose-100/80">
            {legalTab === 'privacy'
              ? 'Each tuition workspace isolates student rosters, attendance logs, parent chat history, and fee ledgers using PostgreSQL Row Level Security. Platform administrator sign-in is disabled on public Tutor & Parent login endpoints.'
              : 'Coaching centers retain ownership of all student records, direct UPI QR endpoints, and study vaults. Free workspaces include up to 20 active student slots with instant upgrades available.'}
          </p>
        </Modal>
      </div>
    </AuthRedirectGuard>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<BatchFlowLoader label="Preparing login portal..." />}>
      <LoginHubContent />
    </Suspense>
  );
}
