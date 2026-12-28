'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import confetti from 'canvas-confetti';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Loader2,
  Lock,
  MapPin,
  Plus,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { AuthRedirectGuard } from '@/components/auth/AuthRedirectGuard';
import { OtpVerificationModal } from '@/components/auth/OtpVerificationModal';
import { ClassoraLogo } from '@/components/brand/Logo';
import { StudioCursor } from '@/components/contact/StudioCursor';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BotProtectionFields } from '@/components/ui/BotProtectionFields';
import { StrongPasswordField } from '@/components/ui/StrongPasswordField';
import { useClassora } from '@/lib/data-provider';
import { getFirstPasswordError } from '@/lib/password';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { buildUpiPayLink } from '@/lib/upi';
import { generateInviteCode, slugify } from '@/lib/utils';
import { TuitionCategory } from '@/types/database';
import './register-studio.css';

const LEVEL_PRESETS: {
  id: string;
  label: string;
  category: TuitionCategory;
  levels: string[];
  subjects: string[];
}[] = [
  {
    id: 'school',
    label: 'School KG–10th',
    category: 'school_tuition',
    levels: [
      'KG',
      '1st Std',
      '2nd Std',
      '3rd Std',
      '4th Std',
      '5th Std',
      '6th Std',
      '7th Std',
      '8th Std',
      '9th Std',
      '10th Std',
    ],
    subjects: ['Mathematics', 'Science', 'English', 'Hindi', 'Social Studies'],
  },
  {
    id: 'jr_college',
    label: '11th & 12th Jr. College',
    category: 'junior_college',
    levels: [
      '11th Science',
      '12th Science',
      '11th Commerce',
      '12th Commerce',
      '11th Arts',
      '12th Arts',
    ],
    subjects: ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'Accountancy', 'Economics'],
  },
  {
    id: 'competitive',
    label: 'JEE / NEET / CET',
    category: 'competitive_exams',
    levels: ['JEE Main & Adv', 'NEET UG', 'MHT-CET', 'Foundation 9th-10th'],
    subjects: ['Physics', 'Chemistry', 'Mathematics', 'Biology'],
  },
  {
    id: 'college',
    label: 'College / Degree',
    category: 'college_and_skills',
    levels: ['FY BCom', 'SY BCom', 'TY BCom', 'FY BSc IT', 'BBA / BMS'],
    subjects: ['Financial Accounting', 'Economics', 'Data Structures', 'Business Law'],
  },
  {
    id: 'skills',
    label: 'Skill / Hobby',
    category: 'college_and_skills',
    levels: ['Spoken English', 'Phonics & Reading', 'Vedic Maths', 'Coding & Robotics'],
    subjects: ['Communication', 'Mental Maths', 'Logic Building'],
  },
];

const STEP_META = [
  { num: 1, title: 'Class Identity', short: 'Identity' },
  { num: 2, title: 'Standards & Subjects', short: 'Curriculum' },
  { num: 3, title: 'Sessions & ₹0 UPI', short: 'Fees & Launch' },
] as const;

const REG_PENDING_OTP_KEY = 'bf_reg_pending_otp_v1';
const REG_VERIFIED_EMAIL_KEY = 'bf_reg_verified_email_v1';
const OTP_PENDING_TTL_MS = 10 * 60 * 1000;
const VERIFIED_EMAIL_LOCK_MS = 60 * 60 * 1000;

interface StoredPendingOtpState {
  email: string;
  maskedTarget: string;
  challengeToken: string;
  localHintOtp: string | null;
  expiresAt: number;
}

interface StoredVerifiedEmailState {
  email: string;
  emailVerificationToken: string;
  verifiedAt: number;
  expiresAt: number;
}

function removeRegStorageKey(key: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage quota / private mode failures
  }
}

function writeRegStorageJson(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage failures
  }
}

function readRegStorageJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export default function RegisterPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const { registerTutorWorkspace, checkSlugAvailable, supabaseEnabled } = useClassora();

  const [step, setStep] = useState(1);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [step1Error, setStep1Error] = useState<string | null>(null);
  const [step2Error, setStep2Error] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [honeypot, setHoneypot] = useState('');
  const [botToken, setBotToken] = useState('');

  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');

  // Email OTP Verification State
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const [emailInlineErr, setEmailInlineErr] = useState<string | null>(null);
  const [emailSendingOtp, setEmailSendingOtp] = useState(false);
  const [emailOtpOpen, setEmailOtpOpen] = useState(false);
  const [emailChallengeToken, setEmailChallengeToken] = useState('');
  const [emailMaskedTarget, setEmailMaskedTarget] = useState('');
  const [emailLocalHint, setEmailLocalHint] = useState<string | null>(null);
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [emailVerificationToken, setEmailVerificationToken] = useState('');
  const [verifiedExpiresAt, setVerifiedExpiresAt] = useState<number | null>(null);
  const [lockClockMs, setLockClockMs] = useState<number>(() => Date.now());
  const pendingVerificationTokenRef = useRef('');
  const otpRequestSeqRef = useRef(0);

  // Optional WhatsApp OTP Verification State (powered by OpenWA / Meta Cloud API)
  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const [waInlineErr, setWaInlineErr] = useState<string | null>(null);
  const [waSendingOtp, setWaSendingOtp] = useState(false);
  const [waOtpOpen, setWaOtpOpen] = useState(false);
  const [waChallengeToken, setWaChallengeToken] = useState('');
  const [waMaskedTarget, setWaMaskedTarget] = useState('');
  const [waLocalHint, setWaLocalHint] = useState<string | null>(null);
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [phoneVerificationToken, setPhoneVerificationToken] = useState('');
  const pendingPhoneTokenRef = useRef('');
  const waRequestSeqRef = useRef(0);

  const phoneIsVerified =
    Boolean(phoneVerificationToken) &&
    verifiedPhone === phone.trim() &&
    phone.trim().length === 10;

  const emailIsVerified =
    Boolean(emailVerificationToken) &&
    verifiedEmail === email.trim().toLowerCase() &&
    email.trim().length > 0 &&
    (!verifiedExpiresAt || lockClockMs < verifiedExpiresAt);

  const emailOtpPending = !emailIsVerified && (emailOtpOpen || Boolean(emailChallengeToken));
  const verifiedMinutesLeft =
    emailIsVerified && verifiedExpiresAt
      ? Math.max(1, Math.ceil((verifiedExpiresAt - lockClockMs) / 60_000))
      : 60;
  const [className, setClassName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [tagline, setTagline] = useState('');
  const [address, setAddress] = useState('');

  const [category, setCategory] = useState<TuitionCategory>('school_tuition');
  const [levelsOffered, setLevelsOffered] = useState<string[]>([
    'KG',
    '1st Std',
    '2nd Std',
    '3rd Std',
    '4th Std',
    '5th Std',
    '6th Std',
    '7th Std',
    '8th Std',
    '9th Std',
    '10th Std',
  ]);
  const [customLevelInput, setCustomLevelInput] = useState('');
  const [subjects, setSubjects] = useState<string[]>(['Mathematics', 'Science', 'English']);
  const [customSubjectInput, setCustomSubjectInput] = useState('');

  const [sessionsOffered, setSessionsOffered] = useState<string[]>(['Morning', 'Evening']);
  const [customSessionInput, setCustomSessionInput] = useState('');
  const [acceptsCash, setAcceptsCash] = useState(true);
  const [acceptsUpi, setAcceptsUpi] = useState(true);
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [upiQrUrl, setUpiQrUrl] = useState('');

  useEffect(() => {
    if (!slugEdited) setSlug(slugify(className));
    if (className && !inviteCode) setInviteCode(generateInviteCode(className));
    if (className && !upiPayeeName) setUpiPayeeName(className);
  }, [className, slugEdited, inviteCode, upiPayeeName]);

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (!slug.trim()) {
        setSlugAvailable(null);
        return;
      }
      const ok = await checkSlugAvailable(slug);
      if (active) setSlugAvailable(ok);
    };
    const timer = setTimeout(check, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [slug, checkSlugAvailable]);

  // Restore active OTP challenge OR active 1-hour verified email lock across page reloads
  useEffect(() => {
    const now = Date.now();
    const storedVerified = readRegStorageJson<StoredVerifiedEmailState>(REG_VERIFIED_EMAIL_KEY);
    if (
      storedVerified &&
      typeof storedVerified.email === 'string' &&
      typeof storedVerified.emailVerificationToken === 'string' &&
      typeof storedVerified.expiresAt === 'number' &&
      storedVerified.email &&
      storedVerified.emailVerificationToken &&
      storedVerified.expiresAt > now
    ) {
      setEmail(storedVerified.email);
      setVerifiedEmail(storedVerified.email.trim().toLowerCase());
      setEmailVerificationToken(storedVerified.emailVerificationToken);
      setVerifiedExpiresAt(storedVerified.expiresAt);
      setLockClockMs(now);
      removeRegStorageKey(REG_PENDING_OTP_KEY);
      return;
    }
    if (storedVerified) {
      removeRegStorageKey(REG_VERIFIED_EMAIL_KEY);
    }

    const storedPending = readRegStorageJson<StoredPendingOtpState>(REG_PENDING_OTP_KEY);
    if (
      storedPending &&
      typeof storedPending.email === 'string' &&
      typeof storedPending.challengeToken === 'string' &&
      typeof storedPending.expiresAt === 'number' &&
      storedPending.email &&
      storedPending.challengeToken &&
      storedPending.expiresAt > now
    ) {
      setEmail(storedPending.email);
      setEmailMaskedTarget(storedPending.maskedTarget || storedPending.email);
      setEmailChallengeToken(storedPending.challengeToken);
      setEmailLocalHint(storedPending.localHintOtp ?? null);
      setEmailOtpOpen(true);
    } else if (storedPending) {
      removeRegStorageKey(REG_PENDING_OTP_KEY);
    }
  }, []);

  // Automatically release the email input disable after 1 hour
  useEffect(() => {
    if (!verifiedExpiresAt) return;
    const now = Date.now();
    const remainingMs = verifiedExpiresAt - now;
    if (remainingMs <= 0) {
      removeRegStorageKey(REG_VERIFIED_EMAIL_KEY);
      setVerifiedEmail('');
      setEmailVerificationToken('');
      setVerifiedExpiresAt(null);
      pendingVerificationTokenRef.current = '';
      toast.info('Your 1-hour email verification lock has ended. You can now edit or re-verify your email.');
      return;
    }

    const unlockTimer = setTimeout(() => {
      removeRegStorageKey(REG_VERIFIED_EMAIL_KEY);
      setVerifiedEmail('');
      setEmailVerificationToken('');
      setVerifiedExpiresAt(null);
      pendingVerificationTokenRef.current = '';
      toast.info('Your 1-hour email verification lock has ended. You can now edit or re-verify your email.');
    }, Math.min(remainingMs, 2_147_483_647));

    const minuteTicker = setInterval(() => {
      setLockClockMs(Date.now());
    }, 30_000);

    return () => {
      clearTimeout(unlockTimer);
      clearInterval(minuteTicker);
    };
  }, [verifiedExpiresAt]);

  const applyPreset = (presetId: string) => {
    const found = LEVEL_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setCategory(found.category);
    setLevelsOffered((prev) => Array.from(new Set([...prev, ...found.levels])));
    setSubjects((prev) => Array.from(new Set([...prev, ...found.subjects])));
  };

  const replaceWithPreset = (presetId: string) => {
    const found = LEVEL_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setCategory(found.category);
    setLevelsOffered(found.levels);
    setSubjects(found.subjects);
  };

  const addCustomLevel = () => {
    const val = customLevelInput.trim();
    if (!val) return;
    if (!levelsOffered.includes(val)) setLevelsOffered([...levelsOffered, val]);
    setCustomLevelInput('');
  };

  const addCustomSubject = () => {
    const val = customSubjectInput.trim();
    if (!val) return;
    if (!subjects.includes(val)) setSubjects([...subjects, val]);
    setCustomSubjectInput('');
  };

  const addCustomSession = () => {
    const val = customSessionInput.trim();
    if (!val) return;
    if (!sessionsOffered.includes(val)) setSessionsOffered([...sessionsOffered, val]);
    setCustomSessionInput('');
  };

  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setUpiQrUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const sendEmailVerificationOtp = async (
    targetEmail: string
  ): Promise<{ ok: boolean; error?: string; localHintOtp?: string | null; cancelled?: boolean }> => {
    const clean = targetEmail.trim().toLowerCase();
    const requestSeq = ++otpRequestSeqRef.current;
    try {
      const res = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          email: clean,
          ...(honeypot ? { honeypot } : {}),
          ...(botToken ? { botToken } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        maskedEmail?: string;
        challengeToken?: string;
        localHintOtp?: string;
        mode?: string;
      } | null;

      if (otpRequestSeqRef.current !== requestSeq) {
        return { ok: false, cancelled: true };
      }

      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || 'Could not send verification code.' };
      }

      const masked = data.maskedEmail || clean;
      const challenge = data.challengeToken || '';
      const hintOtp = data.mode === 'local' ? data.localHintOtp || '482910' : null;
      setEmailMaskedTarget(masked);
      setEmailChallengeToken(challenge);
      setEmailLocalHint(hintOtp);
      writeRegStorageJson(REG_PENDING_OTP_KEY, {
        email: clean,
        maskedTarget: masked,
        challengeToken: challenge,
        localHintOtp: hintOtp,
        expiresAt: Date.now() + OTP_PENDING_TTL_MS,
      } satisfies StoredPendingOtpState);
      return {
        ok: true,
        localHintOtp: hintOtp,
      };
    } catch {
      return { ok: false, error: 'Network error while sending verification code.' };
    }
  };

  const handleOpenEmailVerify = async () => {
    const clean = email.trim();
    if (!clean) {
      const msg = 'Please enter your email address first before clicking Verify.';
      setEmailInlineErr(msg);
      toast.error(msg);
      emailInputRef.current?.focus();
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      const msg = 'Please enter a valid email address (e.g., tutor@example.com).';
      setEmailInlineErr(msg);
      toast.error(msg);
      emailInputRef.current?.focus();
      return;
    }

    setEmailInlineErr(null);
    setEmailLocalHint(null);
    setEmailMaskedTarget(clean);
    setEmailOtpOpen(true);
    setEmailSendingOtp(true);

    const res = await sendEmailVerificationOtp(clean);
    setEmailSendingOtp(false);

    if (res.cancelled) return;
    if (!res.ok) {
      const msg = res.error || 'Could not send verification code.';
      removeRegStorageKey(REG_PENDING_OTP_KEY);
      setEmailChallengeToken('');
      setEmailMaskedTarget('');
      setEmailLocalHint(null);
      setEmailOtpOpen(false);
      setEmailInlineErr(msg);
      toast.error(msg);
      emailInputRef.current?.focus();
      return;
    }

    if (res.localHintOtp) {
      toast.info(`Verification code ready! Local mode test code: ${res.localHintOtp}`);
    } else {
      toast.success(`6-digit verification code sent to ${clean}`);
    }
  };

  const handleCheckEmailOtp = async (code: string): Promise<{ ok: boolean; error?: string }> => {
    const clean = email.trim().toLowerCase();
    const res = await fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'check',
        email: clean,
        otp: code,
        challengeToken: emailChallengeToken || undefined,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      emailVerificationToken?: string;
    } | null;

    if (!res.ok || !data?.ok || !data.emailVerificationToken) {
      return { ok: false, error: data?.error || 'Incorrect 6-digit verification code.' };
    }

    pendingVerificationTokenRef.current = data.emailVerificationToken;
    return { ok: true };
  };

  const handleChangeEmailFromOtp = () => {
    otpRequestSeqRef.current += 1;
    removeRegStorageKey(REG_PENDING_OTP_KEY);
    setEmailOtpOpen(false);
    setEmailSendingOtp(false);
    setEmailChallengeToken('');
    setEmailMaskedTarget('');
    setEmailLocalHint(null);
    setEmailInlineErr(null);
    setTimeout(() => {
      emailInputRef.current?.focus();
      emailInputRef.current?.select();
    }, 60);
  };

  const handleEmailVerifiedComplete = () => {
    const clean = email.trim().toLowerCase();
    const token = pendingVerificationTokenRef.current;
    const verifiedAt = Date.now();
    const expiresAt = verifiedAt + VERIFIED_EMAIL_LOCK_MS;
    removeRegStorageKey(REG_PENDING_OTP_KEY);
    writeRegStorageJson(REG_VERIFIED_EMAIL_KEY, {
      email: clean,
      emailVerificationToken: token,
      verifiedAt,
      expiresAt,
    } satisfies StoredVerifiedEmailState);
    setVerifiedEmail(clean);
    setEmailVerificationToken(token);
    setVerifiedExpiresAt(expiresAt);
    setLockClockMs(verifiedAt);
    setEmailChallengeToken('');
    setEmailLocalHint(null);
    setEmailInlineErr(null);
    setEmailOtpOpen(false);
    toast.success('Email verified and locked for 1 hour! Continue setting up your workspace.');
  };

  const sendWhatsAppVerificationOtp = async (
    targetPhone10: string
  ): Promise<{ ok: boolean; error?: string; localHintOtp?: string | null; cancelled?: boolean }> => {
    const clean10 = sanitizePhoneInput(targetPhone10);
    const seq = ++waRequestSeqRef.current;
    try {
      const res = await fetch('/api/auth/verify-whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          phone: clean10,
          ...(honeypot ? { honeypot } : {}),
          ...(botToken ? { botToken } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        maskedPhone?: string;
        challengeToken?: string;
        localHintOtp?: string;
        mode?: string;
      } | null;

      if (waRequestSeqRef.current !== seq) {
        return { ok: false, cancelled: true };
      }

      if (!res.ok || !data?.ok) {
        return { ok: false, error: data?.error || 'Could not send WhatsApp OTP.' };
      }

      const masked = data.maskedPhone || `+91 ${clean10}`;
      setWaMaskedTarget(masked);
      setWaChallengeToken(data.challengeToken || '');
      setWaLocalHint(data.mode === 'local' ? data.localHintOtp || '482910' : null);
      return {
        ok: true,
        localHintOtp: data.mode === 'local' ? data.localHintOtp || '482910' : null,
      };
    } catch {
      return { ok: false, error: 'Network error while sending WhatsApp verification code.' };
    }
  };

  const handleOpenWhatsAppVerify = async () => {
    const clean10 = sanitizePhoneInput(phone);
    const phoneErr = getMobilePhoneError(clean10, {
      required: true,
      label: 'Mobile / WhatsApp number',
    });
    if (phoneErr) {
      setWaInlineErr(phoneErr);
      toast.error(phoneErr);
      phoneInputRef.current?.focus();
      return;
    }

    setWaInlineErr(null);
    setWaLocalHint(null);
    setWaMaskedTarget(`+91 ${clean10}`);
    setWaOtpOpen(true);
    setWaSendingOtp(true);

    const res = await sendWhatsAppVerificationOtp(clean10);
    setWaSendingOtp(false);

    if (res.cancelled) return;
    if (!res.ok) {
      const msg = res.error || 'Could not send WhatsApp OTP.';
      setWaChallengeToken('');
      setWaMaskedTarget('');
      setWaLocalHint(null);
      setWaOtpOpen(false);
      setWaInlineErr(msg);
      toast.error(msg);
      return;
    }

    if (res.localHintOtp) {
      toast.info(`WhatsApp OTP ready! Local mode test code: ${res.localHintOtp}`);
    } else {
      toast.success(`6-digit OTP sent on WhatsApp to +91 ******${clean10.slice(-4)}`);
    }
  };

  const handleCheckWhatsAppOtp = async (code: string): Promise<{ ok: boolean; error?: string }> => {
    const clean10 = sanitizePhoneInput(phone);
    const res = await fetch('/api/auth/verify-whatsapp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'check',
        phone: clean10,
        otp: code,
        challengeToken: waChallengeToken || undefined,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
      phoneVerificationToken?: string;
    } | null;

    if (!res.ok || !data?.ok || !data.phoneVerificationToken) {
      return { ok: false, error: data?.error || 'Incorrect 6-digit WhatsApp code.' };
    }

    pendingPhoneTokenRef.current = data.phoneVerificationToken;
    return { ok: true };
  };

  const handleChangePhoneFromOtp = () => {
    waRequestSeqRef.current += 1;
    setWaOtpOpen(false);
    setWaSendingOtp(false);
    setWaChallengeToken('');
    setWaMaskedTarget('');
    setWaLocalHint(null);
    setWaInlineErr(null);
    setTimeout(() => {
      phoneInputRef.current?.focus();
    }, 60);
  };

  const handleWhatsAppVerifiedComplete = () => {
    const clean10 = sanitizePhoneInput(phone);
    setVerifiedPhone(clean10);
    setPhoneVerificationToken(pendingPhoneTokenRef.current);
    setWaChallengeToken('');
    setWaLocalHint(null);
    setWaInlineErr(null);
    setWaOtpOpen(false);
    toast.success('WhatsApp number verified!');
  };

  const getStep1Error = (): string | null => {
    if (!ownerName.trim()) return 'Full Name is required.';
    const phoneErr = getMobilePhoneError(phone, {
      required: true,
      label: 'Mobile / WhatsApp number',
    });
    if (phoneErr) return phoneErr;
    if (!email.trim()) return 'Email address is required.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return 'Please enter a valid email address.';
    }
    if (!emailIsVerified) {
      return 'Please click Verify next to your email address and confirm the 6-digit OTP.';
    }
    const pwdErr = getFirstPasswordError(password);
    if (pwdErr) return pwdErr;
    if (!className.trim()) return 'Tuition / Coaching Class Name is required.';
    if (slugAvailable === false) {
      return 'That class URL slug is already taken. Please choose another.';
    }
    return null;
  };

  const getStep2Error = (): string | null => {
    if (!levelsOffered.length) {
      return 'Add at least one standard, batch, or course you teach.';
    }
    return null;
  };

  const liveStep1Error = getStep1Error();
  const liveStep2Error = getStep2Error();

  useEffect(() => {
    if (completedSteps.includes(1) && liveStep1Error) {
      setCompletedSteps((prev) => prev.filter((s) => s !== 1));
      setStep1Error(liveStep1Error);
    } else if (!liveStep1Error && step1Error) {
      setStep1Error(null);
    }
  }, [completedSteps, liveStep1Error, step1Error]);

  useEffect(() => {
    if (completedSteps.includes(2) && liveStep2Error) {
      setCompletedSteps((prev) => prev.filter((s) => s !== 2));
      setStep2Error(liveStep2Error);
    } else if (!liveStep2Error && step2Error) {
      setStep2Error(null);
    }
  }, [completedSteps, liveStep2Error, step2Error]);

  const validateStep1 = () => {
    const err = getStep1Error();
    if (err) {
      setStep1Error(err);
      setCompletedSteps((prev) => prev.filter((s) => s !== 1));
      toast.error(err);
      return false;
    }
    setStep1Error(null);
    setCompletedSteps((prev) => (prev.includes(1) ? prev : [...prev, 1]));
    return true;
  };

  const validateStep2 = () => {
    const err = getStep2Error();
    if (err) {
      setStep2Error(err);
      setCompletedSteps((prev) => prev.filter((s) => s !== 2));
      toast.error(err);
      return false;
    }
    setStep2Error(null);
    setCompletedSteps((prev) => (prev.includes(2) ? prev : [...prev, 2]));
    return true;
  };

  const goToStep = (targetStep: number) => {
    if (targetStep === step) return;
    if (targetStep < step) {
      setStep(targetStep);
      return;
    }
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (targetStep >= 3 && !validateStep2()) {
      setStep(2);
      return;
    }
    setStep(targetStep);
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (!sessionsOffered.length) {
      toast.error('Select at least one class session.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const res = await registerTutorWorkspace({
        ownerName,
        email,
        password,
        phone,
        className,
        slug: slug || slugify(className),
        inviteCode: inviteCode || generateInviteCode(className),
        category,
        levelsOffered,
        sessionsOffered,
        subjects,
        acceptsCash,
        acceptsUpi,
        upiId,
        upiPayeeName: upiPayeeName || className,
        upiQrUrl,
        tagline,
        address,
        emailVerificationToken: emailVerificationToken || undefined,
        honeypot,
        botToken,
      });

      if (!res.ok) {
        toast.error(res.error || 'Registration failed.');
        return;
      }
      removeRegStorageKey(REG_PENDING_OTP_KEY);
      removeRegStorageKey(REG_VERIFIED_EMAIL_KEY);
      if (res.needsEmailConfirm) {
        toast.success(res.error || 'Check your email to confirm and sign in!');
        router.replace('/login');
        return;
      }

      try {
        confetti({ particleCount: 70, spread: 60, origin: { y: 0.7 } });
      } catch {
        // Ignore
      }
      toast.success(`Welcome to BatchFlow! ${className} workspace is ready.`);
      router.replace('/tutor');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const previewUpiUri = upiId.trim()
    ? buildUpiPayLink({
        upiId,
        payeeName: upiPayeeName || className || 'Tuition Class',
        amount: 1000,
        note: 'Sample Tuition Fee',
      })
    : '';

  const previewSlug = slug.trim() || slugify(className) || 'your-class';
  const previewClass = className.trim() || 'Apex Coaching Classes';
  const previewInvite = inviteCode.trim() || 'APEX-26';

  return (
    <AuthRedirectGuard>
      <StudioCursor isDark={isDark} accent="ruby" />
      <div className="reg-studio-root reg-dot-bg flex flex-col justify-between">
        {/* Sticky Ruby Editorial Header Bar */}
        <header className="sticky top-0 z-40 border-b border-rose-950/10 dark:border-rose-200/10 bg-[#EBE3E2]/88 dark:bg-[#0E0307]/88 backdrop-blur-xl">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
            <Link href="/" data-cursor="cta" className="inline-flex items-center shrink-0">
              <ClassoraLogo variant="ruby" subtitle="Class Launchpad" hideSubtitleOnMobile />
            </Link>

            {/* Center Horizontal Step Switcher */}
            <nav
              aria-label="Registration steps"
              className="hidden md:flex items-center gap-1 rounded-xl border border-rose-950/12 dark:border-rose-200/14 bg-white/75 dark:bg-[#19060D]/80 p-1"
            >
              {STEP_META.map((item) => {
                const isActive = step === item.num;
                const isDone = completedSteps.includes(item.num);
                return (
                  <button
                    key={item.num}
                    type="button"
                    onClick={() => goToStep(item.num)}
                    data-cursor="cta"
                    className={`inline-flex items-center gap-2 rounded-[9px] px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-r from-[#BE123C] to-[#E11D48] text-white shadow-sm'
                        : isDone
                          ? 'text-[#059669] dark:text-emerald-400 hover:bg-emerald-500/10'
                          : 'text-[#5C3A45] dark:text-rose-200/70 hover:text-[#1D0B12] dark:hover:text-white'
                    }`}
                  >
                    <span className="font-mono-num text-[11px] opacity-80">0{item.num}</span>
                    <span>{item.short}</span>
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              <ThemeToggle variant="ruby" className="origin-right scale-[0.9] sm:scale-100" />
              <Link
                href="/login"
                data-cursor="cta"
                className="inline-flex items-center rounded-[10px] border border-rose-950/15 dark:border-rose-200/20 bg-white/85 dark:bg-[#19060D]/85 px-3 sm:px-3.5 py-2 min-h-[40px] text-xs font-semibold text-[#1D0B12] dark:text-rose-100 hover:border-[#BE123C]/50 transition-colors whitespace-nowrap"
              >
                <span className="sm:hidden">Sign in</span>
                <span className="hidden sm:inline">Sign in instead</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Main Asymmetric Onboarding Studio */}
        <main className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-7 sm:py-10 flex-1">
          {!supabaseEnabled && (
            <div className="mb-6 rounded-2xl border border-[#BE123C]/20 dark:border-rose-400/20 bg-white/75 dark:bg-[#1A070F]/80 backdrop-blur-md px-4 py-3 text-xs sm:text-sm text-[#6E172E] dark:text-rose-200 flex items-center gap-2.5">
              <Sparkles className="h-4 w-4 shrink-0 text-[#BE123C] dark:text-[#FB7185]" />
              <span>
                <strong>Local Workspace Mode:</strong> Supabase keys are not connected yet, so your new coaching workspace is created in local storage with <strong>0 students</strong> for instant exploration.
              </span>
            </div>
          )}

          {/* Compact Mobile Stepper (< md) */}
          <div className="flex md:hidden items-center justify-between gap-2 mb-5">
            {STEP_META.map((item) => {
              const active = step === item.num;
              const done = completedSteps.includes(item.num);
              return (
                <button
                  key={item.num}
                  type="button"
                  onClick={() => goToStep(item.num)}
                  className={`flex-1 rounded-[10px] py-2 px-2.5 text-[11px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#BE123C] border-[#BE123C] text-white shadow-sm'
                      : done
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : 'bg-white/80 dark:bg-[#17060C]/80 border-rose-950/12 dark:border-rose-200/14 text-[#5C3A45] dark:text-rose-200/70'
                  }`}
                >
                  0{item.num} · {item.short}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-start">
            {/* LEFT COLUMN: 7 cols Interactive Studio Form */}
            <div className="lg:col-span-7">
              <form
                onSubmit={handleFinish}
                className="reg-liquid-card rounded-[26px] p-5 sm:p-8"
              >
                <BotProtectionFields
                  honeypot={honeypot}
                  onHoneypotChange={setHoneypot}
                  onBotTokenReady={setBotToken}
                />

                <AnimatePresence mode="wait">
                  {step === 1 && (
                    <motion.div
                      key="reg-step-1"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.24 }}
                      className="space-y-5"
                    >
                      <div className="space-y-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#BE123C] dark:text-[#FDA4AF]">
                          Step 01 &middot; Owner &amp; Workspace
                        </span>
                        <h1 className="reg-display text-2xl sm:text-[32px] font-bold tracking-tight leading-[1.1] text-[#1D0B12] dark:text-white">
                          Open your coaching{' '}
                          <span className="reg-italic font-normal text-[#BE123C] dark:text-[#FB7185]">
                            studio
                          </span>{' '}
                          in 60 seconds.
                        </h1>
                        <p className="text-xs sm:text-sm text-[#5C3A45] dark:text-rose-200/70">
                          Everything updates live in the right-hand workspace preview — free up to 20 active students.
                        </p>
                      </div>

                      {step1Error && (
                        <div
                          role="alert"
                          className="rounded-xl border border-[#FECDD3] dark:border-rose-800/70 bg-[#FFF1F2] dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-[#BE123C] dark:text-rose-200 flex items-center gap-2"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0" />
                          <span>{step1Error}</span>
                        </div>
                      )}

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reg-owner-name" className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-1.5">
                            Your Full Name *
                          </label>
                          <input
                            id="reg-owner-name"
                            type="text"
                            required
                            value={ownerName}
                            onChange={(e) => setOwnerName(e.target.value)}
                            placeholder="e.g., Sunita Sharma"
                            className="reg-input"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label htmlFor="reg-phone" className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90">
                              Mobile / WhatsApp *
                            </label>
                            <span
                              className={`text-[10px] font-mono-num font-semibold ${
                                phone.length === 10
                                  ? 'text-[#059669]'
                                  : phone.length > 0
                                    ? 'text-[#B45309]'
                                    : 'text-[#8C5B68] dark:text-rose-200/60'
                              }`}
                            >
                              {phone.length}/10 digits
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              ref={phoneInputRef}
                              id="reg-phone"
                              type="tel"
                              inputMode="numeric"
                              maxLength={10}
                              required
                              disabled={phoneIsVerified}
                              value={phone}
                              onChange={(e) => {
                                if (phoneIsVerified) return;
                                setPhone(sanitizePhoneInput(e.target.value));
                                if (waInlineErr) setWaInlineErr(null);
                              }}
                              placeholder="10-digit mobile e.g., 9820012345"
                              className={`reg-input font-mono-num flex-1 min-w-0 ${
                                waInlineErr
                                  ? '!border-[#E11D48] !ring-2 !ring-[#E11D48]/15'
                                  : phoneIsVerified
                                    ? '!border-emerald-500/50 dark:!border-emerald-400/50'
                                    : ''
                              }`}
                            />
                            <AnimatePresence mode="wait" initial={false}>
                              {phoneIsVerified ? (
                                <motion.span
                                  key="btn-wa-verified"
                                  initial={{ scale: 0.72, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0.85, opacity: 0 }}
                                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                                  aria-live="polite"
                                  className="inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-[13px] border border-emerald-500/40 bg-emerald-500/12 dark:bg-emerald-500/20 px-3 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                                >
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                  <span>WA Verified</span>
                                </motion.span>
                              ) : (
                                <motion.button
                                  key="btn-wa-verify"
                                  type="button"
                                  initial={{ scale: 0.92, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0.85, opacity: 0 }}
                                  whileTap={{ scale: 0.95 }}
                                  disabled={waSendingOtp}
                                  onClick={() => void handleOpenWhatsAppVerify()}
                                  data-cursor="cta"
                                  className="inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-[13px] border border-rose-950/15 dark:border-rose-200/20 bg-white/90 dark:bg-[#19060D]/90 hover:border-[#BE123C]/50 px-3 text-xs font-semibold text-[#1D0B12] dark:text-rose-100 transition-all disabled:opacity-60 cursor-pointer"
                                >
                                  {waSendingOtp ? (
                                    <>
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      <span>Sending</span>
                                    </>
                                  ) : (
                                    <span>Verify WA</span>
                                  )}
                                </motion.button>
                              )}
                            </AnimatePresence>
                          </div>
                          {waInlineErr ? (
                            <p role="alert" className="text-[11px] font-medium text-[#BE123C] dark:text-rose-300 mt-1">
                              {waInlineErr}
                            </p>
                          ) : (
                            <p className="text-[11px] text-[#8C5B68] dark:text-rose-200/60 mt-1">
                              Required for WhatsApp recovery &amp; instant parent alerts.
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <label htmlFor="reg-email" className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90">
                              Email Address *
                            </label>
                            {emailIsVerified ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#059669] dark:text-emerald-400">
                                <Lock className="h-3 w-3" />
                                Locked for {verifiedMinutesLeft}m
                              </span>
                            ) : emailOtpPending ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#BE123C] dark:text-rose-300">
                                <Lock className="h-3 w-3" />
                                Use Change email in OTP popup
                              </span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2">
                            <input
                              ref={emailInputRef}
                              id="reg-email"
                              type="email"
                              required
                              disabled={emailIsVerified || emailOtpPending}
                              value={email}
                              onChange={(e) => {
                                if (emailIsVerified || emailOtpPending) return;
                                const next = e.target.value;
                                setEmail(next);
                                if (emailInlineErr) setEmailInlineErr(null);
                              }}
                              placeholder="tutor@example.com"
                              className={`reg-input flex-1 min-w-0 ${
                                emailInlineErr
                                  ? '!border-[#E11D48] !ring-2 !ring-[#E11D48]/15'
                                  : emailIsVerified
                                    ? '!border-emerald-500/50 dark:!border-emerald-400/50'
                                    : ''
                              }`}
                            />
                            <AnimatePresence mode="wait" initial={false}>
                              {emailIsVerified ? (
                                <motion.span
                                  key="btn-email-verified"
                                  initial={{ scale: 0.72, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0.85, opacity: 0 }}
                                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                                  aria-live="polite"
                                  className="inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-[13px] border border-emerald-500/40 bg-emerald-500/12 dark:bg-emerald-500/20 px-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                                >
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                  <span>Verified</span>
                                </motion.span>
                              ) : emailOtpPending ? (
                                <motion.button
                                  key="btn-email-resume-otp"
                                  type="button"
                                  initial={{ scale: 0.92, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0.85, opacity: 0 }}
                                  whileTap={{ scale: 0.95 }}
                                  onClick={() => setEmailOtpOpen(true)}
                                  data-cursor="cta"
                                  className="inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-[13px] bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-105 px-4 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(190,18,60,0.45)] transition-all cursor-pointer"
                                >
                                  <span>Enter OTP</span>
                                </motion.button>
                              ) : (
                                <motion.button
                                  key="btn-email-verify"
                                  type="button"
                                  initial={{ scale: 0.92, opacity: 0 }}
                                  animate={{ scale: 1, opacity: 1 }}
                                  exit={{ scale: 0.85, opacity: 0 }}
                                  whileTap={{ scale: 0.95 }}
                                  disabled={emailSendingOtp}
                                  onClick={() => void handleOpenEmailVerify()}
                                  data-cursor="cta"
                                  className="inline-flex h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-[13px] bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-105 px-4 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(190,18,60,0.45)] transition-all disabled:opacity-60 cursor-pointer"
                                >
                                  {emailSendingOtp ? (
                                    <>
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                      <span>Sending</span>
                                    </>
                                  ) : (
                                    <span>Verify</span>
                                  )}
                                </motion.button>
                              )}
                            </AnimatePresence>
                          </div>
                          {emailInlineErr && (
                            <p role="alert" className="text-[11px] font-medium text-[#BE123C] dark:text-rose-300 mt-1">
                              {emailInlineErr}
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor="reg-class-name" className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-1.5">
                            Coaching / Class Name *
                          </label>
                          <input
                            id="reg-class-name"
                            type="text"
                            required
                            value={className}
                            onChange={(e) => setClassName(e.target.value)}
                            placeholder="e.g., Apex Tutorial Classes"
                            className="reg-input"
                          />
                        </div>
                      </div>

                      <StrongPasswordField
                        value={password}
                        onChange={setPassword}
                        label="Create Strong Password *"
                        variant="ruby"
                      />

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reg-slug" className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-1.5">
                            Public Mini-Website URL Slug
                          </label>
                          <div className="flex items-center reg-input !py-2.5">
                            <span className="text-[#8C5B68] dark:text-rose-300/60 text-xs mr-1 shrink-0">
                              batchflow.in/t/
                            </span>
                            <input
                              id="reg-slug"
                              type="text"
                              value={slug}
                              onChange={(e) => {
                                setSlugEdited(true);
                                setSlug(slugify(e.target.value));
                              }}
                              className="w-full bg-transparent outline-none font-mono-num text-xs"
                            />
                          </div>
                          {slug && slugAvailable !== null && (
                            <p
                              className={`text-[11px] mt-1 font-semibold ${
                                slugAvailable ? 'text-[#059669]' : 'text-[#BE123C]'
                              }`}
                            >
                              {slugAvailable ? '✓ Available for your class' : '✗ Already taken'}
                            </p>
                          )}
                        </div>
                        <div>
                          <label htmlFor="reg-invite" className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-1.5">
                            Class Workspace Code
                          </label>
                          <input
                            id="reg-invite"
                            type="text"
                            value={inviteCode}
                            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                            placeholder="AUTO-GENERATED"
                            className="reg-input font-mono-num uppercase"
                          />
                        </div>
                      </div>

                      <div className="grid gap-4 sm:grid-cols-2">
                        <div>
                          <label htmlFor="reg-tagline" className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-1.5">
                            Tagline (Optional)
                          </label>
                          <input
                            id="reg-tagline"
                            type="text"
                            value={tagline}
                            onChange={(e) => setTagline(e.target.value)}
                            placeholder="e.g., Concept clarity & weekly test series"
                            className="reg-input"
                          />
                        </div>
                        <div>
                          <label htmlFor="reg-address" className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-1.5">
                            Area / Address (Optional)
                          </label>
                          <input
                            id="reg-address"
                            type="text"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            placeholder="e.g., Near Station Road, Thane"
                            className="reg-input"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end pt-2">
                        <button
                          type="button"
                          onClick={() => goToStep(2)}
                          data-cursor="cta"
                          className="reg-pill-cta !rounded-xl px-6 py-3 cursor-pointer"
                        >
                          <span>Next: Curriculum &amp; Batches</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {step === 2 && (
                    <motion.div
                      key="reg-step-2"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.24 }}
                      className="space-y-5"
                    >
                      <div className="space-y-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#BE123C] dark:text-[#FDA4AF]">
                          Step 02 &middot; Curriculum &amp; Standards
                        </span>
                        <h2 className="reg-display text-2xl sm:text-[30px] font-bold tracking-tight text-[#1D0B12] dark:text-white">
                          What do you{' '}
                          <span className="reg-italic font-normal text-[#BE123C] dark:text-[#FB7185]">
                            teach?
                          </span>
                        </h2>
                        <p className="text-xs sm:text-sm text-[#5C3A45] dark:text-rose-200/70">
                          Click any preset to replace or combine courses, or type your own batches.
                        </p>
                      </div>

                      {step2Error && (
                        <div
                          role="alert"
                          className="rounded-xl border border-[#FECDD3] dark:border-rose-800/70 bg-[#FFF1F2] dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-medium text-[#BE123C] dark:text-rose-200 flex items-center gap-2"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0" />
                          <span>{step2Error}</span>
                        </div>
                      )}

                      <div>
                        <p className="text-xs font-semibold text-[#5C3A45] dark:text-rose-200/70 mb-2">
                          1-Click Presets (Replace or + Combine):
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {LEVEL_PRESETS.map((preset) => (
                            <div
                              key={preset.id}
                              className="inline-flex rounded-[10px] border border-rose-950/15 dark:border-rose-200/18 overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() => replaceWithPreset(preset.id)}
                                className={`px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                  category === preset.category &&
                                  levelsOffered.some((l) => preset.levels.includes(l))
                                    ? 'bg-[#BE123C] text-white'
                                    : 'bg-white/80 dark:bg-[#15050B] text-[#1D0B12] dark:text-rose-100 hover:bg-[#FFF1F2]'
                                }`}
                              >
                                {preset.label}
                              </button>
                              <button
                                type="button"
                                title={`Combine ${preset.label}`}
                                onClick={() => applyPreset(preset.id)}
                                className="bg-white/95 dark:bg-[#1E0710] px-2.5 py-1.5 text-xs font-bold text-[#BE123C] dark:text-[#FDA4AF] border-l border-rose-950/12 dark:border-rose-200/14 hover:bg-[#FFE4E6] dark:hover:bg-[#BE123C]/30 cursor-pointer"
                              >
                                +
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-2">
                          Standards / Batches Offered ({levelsOffered.length})
                        </label>
                        <div className="flex flex-wrap gap-2 mb-3">
                          {levelsOffered.map((lvl) => (
                            <span
                              key={lvl}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FFF1F2] dark:bg-[#BE123C]/22 border border-[#BE123C]/20 dark:border-rose-300/25 px-3 py-1 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]"
                            >
                              {lvl}
                              <button
                                type="button"
                                onClick={() =>
                                  setLevelsOffered(levelsOffered.filter((item) => item !== lvl))
                                }
                                aria-label={`Remove ${lvl}`}
                                className="hover:text-[#1D0B12] dark:hover:text-white cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customLevelInput}
                            onChange={(e) => setCustomLevelInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addCustomLevel();
                              }
                            }}
                            placeholder="Add custom batch e.g., 12th Commerce, MHT-CET..."
                            className="reg-input flex-1"
                          />
                          <button
                            type="button"
                            onClick={addCustomLevel}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/18 bg-white/90 dark:bg-[#17060C] px-4 py-2 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-[#FFF1F2] cursor-pointer"
                          >
                            <Plus className="h-4 w-4" /> Add
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-2">
                          Subjects Taught
                        </label>
                        <div className="flex flex-wrap gap-2 mb-2.5">
                          {subjects.map((sub) => (
                            <span
                              key={sub}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-950/5 dark:bg-white/10 px-3 py-1 text-xs font-medium text-[#1D0B12] dark:text-rose-100"
                            >
                              {sub}
                              <button
                                type="button"
                                onClick={() => setSubjects(subjects.filter((s) => s !== sub))}
                                aria-label={`Remove ${sub}`}
                                className="hover:text-[#BE123C] cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </span>
                          ))}
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customSubjectInput}
                            onChange={(e) => setCustomSubjectInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addCustomSubject();
                              }
                            }}
                            placeholder="Add subject e.g., Accountancy, Organic Chemistry..."
                            className="reg-input flex-1"
                          />
                          <button
                            type="button"
                            onClick={addCustomSubject}
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/18 bg-white/90 dark:bg-[#17060C] px-4 py-2 text-xs font-semibold hover:bg-[#FFF1F2] cursor-pointer"
                          >
                            <Plus className="h-4 w-4" /> Add
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3">
                        <button
                          type="button"
                          onClick={() => setStep(1)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/18 px-4 py-2.5 text-sm font-semibold hover:bg-white/70 dark:hover:bg-white/5 cursor-pointer"
                        >
                          <ArrowLeft className="h-4 w-4" /> Back
                        </button>
                        <button
                          type="button"
                          onClick={() => goToStep(3)}
                          data-cursor="cta"
                          className="reg-pill-cta !rounded-xl px-6 py-3 cursor-pointer"
                        >
                          <span>Next: Sessions &amp; Payments</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {step === 3 && (
                    <motion.div
                      key="reg-step-3"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.24 }}
                      className="space-y-5"
                    >
                      <div className="space-y-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#BE123C] dark:text-[#FDA4AF]">
                          Step 03 &middot; Slots &amp; Zero-Cut Fees
                        </span>
                        <h2 className="reg-display text-2xl sm:text-[30px] font-bold tracking-tight text-[#1D0B12] dark:text-white">
                          Sessions &amp; Direct{' '}
                          <span className="reg-italic font-normal text-[#BE123C] dark:text-[#FB7185]">
                            UPI
                          </span>
                        </h2>
                        <p className="text-xs sm:text-sm text-[#5C3A45] dark:text-rose-200/70">
                          Configure Morning/Evening batches and keep 100% of your fee settlements.
                        </p>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#3A1B24] dark:text-rose-100/90 mb-2">
                          Class Sessions Offered
                        </label>
                        <div className="flex flex-wrap gap-2 mb-2.5">
                          {['Morning', 'Afternoon', 'Evening'].map((slot) => {
                            const active = sessionsOffered.includes(slot);
                            return (
                              <button
                                key={slot}
                                type="button"
                                onClick={() =>
                                  setSessionsOffered((prev) =>
                                    active ? prev.filter((s) => s !== slot) : [...prev, slot]
                                  )
                                }
                                className={`rounded-[10px] px-4 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? 'border-[#BE123C] bg-[#BE123C] text-white'
                                    : 'border-rose-950/15 dark:border-rose-200/16 bg-white/80 dark:bg-[#14050B] text-[#1D0B12] dark:text-rose-100'
                                }`}
                              >
                                {active ? `✓ ${slot}` : slot}
                              </button>
                            );
                          })}
                          {sessionsOffered
                            .filter((s) => !['Morning', 'Afternoon', 'Evening'].includes(s))
                            .map((custom) => (
                              <span
                                key={custom}
                                className="inline-flex items-center gap-1 rounded-[10px] bg-[#BE123C] px-3.5 py-2 text-xs font-semibold text-white"
                              >
                                {custom}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSessionsOffered((prev) => prev.filter((x) => x !== custom))
                                  }
                                  className="cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            ))}
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={customSessionInput}
                            onChange={(e) => setCustomSessionInput(e.target.value)}
                            placeholder="Add custom batch slot e.g., Weekend Special"
                            className="reg-input flex-1"
                          />
                          <button
                            type="button"
                            onClick={addCustomSession}
                            className="rounded-xl border border-rose-950/15 dark:border-rose-200/16 px-4 py-2 text-xs font-semibold hover:bg-[#FFF1F2] cursor-pointer"
                          >
                            + Add Slot
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={() => setAcceptsCash(!acceptsCash)}
                          className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                            acceptsCash
                              ? 'border-[#FDE68A] bg-[#FFFBEB] dark:border-amber-700/60 dark:bg-amber-950/30'
                              : 'border-rose-950/12 dark:border-rose-200/14 opacity-65'
                          }`}
                        >
                          <Banknote className="h-5 w-5 text-[#B45309] dark:text-amber-400 shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-[#1D0B12] dark:text-white">
                              Accept Cash {acceptsCash ? '✓' : ''}
                            </p>
                            <p className="text-xs text-[#5C3A45] dark:text-rose-200/70">
                              Instant cash receipts &amp; register logs
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => setAcceptsUpi(!acceptsUpi)}
                          className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                            acceptsUpi
                              ? 'border-[#BE123C]/30 bg-[#FFF1F2] dark:border-rose-500/40 dark:bg-[#BE123C]/20'
                              : 'border-rose-950/12 dark:border-rose-200/14 opacity-65'
                          }`}
                        >
                          <Smartphone className="h-5 w-5 text-[#BE123C] dark:text-[#FB7185] shrink-0 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-[#1D0B12] dark:text-white">
                              Accept Direct UPI {acceptsUpi ? '✓' : ''}
                            </p>
                            <p className="text-xs text-[#5C3A45] dark:text-rose-200/70">
                              0% cut — directly to your bank
                            </p>
                          </div>
                        </button>
                      </div>

                      {acceptsUpi && (
                        <div className="rounded-2xl border border-rose-950/12 dark:border-rose-200/14 bg-[#FAF5F5] dark:bg-[#14050B]/85 p-4 space-y-4">
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div>
                              <label className="block text-xs font-semibold mb-1.5">
                                Your UPI ID (Optional — can add later)
                              </label>
                              <input
                                type="text"
                                value={upiId}
                                onChange={(e) => setUpiId(e.target.value)}
                                placeholder="e.g., yourname@okicici"
                                className="reg-input font-mono-num"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold mb-1.5">
                                Payee Display Name
                              </label>
                              <input
                                type="text"
                                value={upiPayeeName}
                                onChange={(e) => setUpiPayeeName(e.target.value)}
                                placeholder="e.g., Apex Tutorial Classes"
                                className="reg-input"
                              />
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                            <div>
                              <label className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/18 bg-white dark:bg-[#1B070E] px-4 py-2 text-xs font-semibold cursor-pointer hover:border-[#BE123C]/50">
                                <Upload className="h-4 w-4 text-[#BE123C] dark:text-[#FB7185]" />
                                <span>
                                  {upiQrUrl
                                    ? 'Change Static QR Image'
                                    : 'Upload Static UPI QR (Optional)'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={handleQrUpload}
                                  className="hidden"
                                />
                              </label>
                              <p className="text-[11px] text-[#5C3A45] dark:text-rose-200/65 mt-1.5">
                                Enter your UPI ID above to auto-generate dynamic fee QR codes.
                              </p>
                            </div>
                            {previewUpiUri && (
                              <div className="rounded-xl bg-white p-2 border border-rose-950/15 shadow-sm shrink-0">
                                <QRCodeSVG value={previewUpiUri} size={74} />
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-3 pt-3">
                        <button
                          type="button"
                          onClick={() => setStep(2)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/18 px-4 py-2.5 text-sm font-semibold hover:bg-white/70 dark:hover:bg-white/5 cursor-pointer"
                        >
                          <ArrowLeft className="h-4 w-4" /> Back
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          data-cursor="cta"
                          className="reg-pill-cta !rounded-xl px-6 py-3 disabled:opacity-60 cursor-pointer"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>
                            {submitting ? 'Launching Workspace...' : 'Launch My Tuition Workspace'}
                          </span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </form>
            </div>

            {/* RIGHT COLUMN: 5 cols Live Sticky Coaching Prospectus Preview */}
            <aside className="lg:col-span-5 lg:sticky lg:top-24">
              <div className="rounded-[24px] border border-rose-950/15 dark:border-rose-200/18 bg-[#FFFDFC] dark:bg-[#16050B] shadow-[0_24px_56px_-26px_rgba(38,9,18,0.2)] dark:shadow-[0_28px_64px_-22px_rgba(0,0,0,0.85)] overflow-hidden">
                {/* Browser / Domain Top Chrome */}
                <div className="flex items-center justify-between gap-3 border-b border-rose-950/10 dark:border-rose-200/12 bg-[#F8F1F1] dark:bg-[#210912] px-5 py-3">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-950/20 dark:bg-rose-200/20" />
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-950/20 dark:bg-rose-200/20" />
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-950/20 dark:bg-rose-200/20" />
                  </div>
                  <div className="min-w-0 truncate rounded-md border border-rose-950/10 dark:border-rose-200/15 bg-white dark:bg-[#110308] px-3 py-1 text-[11px] font-mono-num text-[#5C3A45] dark:text-rose-200/80">
                    batchflow.in/t/{previewSlug}
                  </div>
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#BE123C] dark:text-[#FDA4AF]">
                    Draft
                  </span>
                </div>

                {/* Prospectus Masthead */}
                <div className="p-6 sm:p-7 space-y-5">
                  <div className="space-y-2 border-b border-rose-950/10 dark:border-rose-200/12 pb-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                      <span>
                        {category === 'school_tuition'
                          ? 'School Coaching'
                          : category === 'junior_college'
                            ? 'Junior College'
                            : category === 'competitive_exams'
                              ? 'Competitive Prep'
                              : 'Academy & Skills'}
                      </span>
                      <span className="text-[#6B4753] dark:text-rose-200/65 font-medium truncate max-w-[200px]">
                        Lead Tutor: {ownerName.trim() || 'Your Name'}
                      </span>
                    </div>

                    <h2
                      style={{ fontFamily: 'var(--font-display), var(--font-body), sans-serif' }}
                      className="text-2xl sm:text-[26px] font-bold tracking-tight text-[#1D0B12] dark:text-white leading-snug break-words"
                    >
                      {previewClass}
                    </h2>

                    <p className="text-xs sm:text-[13px] text-[#5C3A45] dark:text-rose-200/75 leading-relaxed">
                      {tagline.trim() ||
                        'Concept clarity, weekly test analytics, and instant parent fee updates.'}
                    </p>

                    {address.trim() && (
                      <p className="inline-flex items-center gap-1.5 text-[11px] text-[#6B4753] dark:text-rose-200/65 pt-0.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#BE123C] dark:text-[#FDA4AF]" />
                        <span>{address.trim()}</span>
                      </p>
                    )}
                  </div>

                  {/* Clean Ledger Specification Rows */}
                  <dl className="divide-y divide-rose-950/10 dark:divide-rose-200/10 text-xs">
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#6B4753] dark:text-rose-200/60 shrink-0">Class Code</dt>
                      <dd className="font-mono-num font-bold text-[#1D0B12] dark:text-white truncate">
                        {previewInvite}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#6B4753] dark:text-rose-200/60 shrink-0">Batches</dt>
                      <dd className="font-medium text-[#1D0B12] dark:text-white text-right">
                        {levelsOffered.length} active
                        {levelsOffered.length > 0 ? ` (${levelsOffered.slice(0, 2).join(', ')}${levelsOffered.length > 2 ? '…' : ''})` : ''}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#6B4753] dark:text-rose-200/60 shrink-0">Subjects</dt>
                      <dd className="font-medium text-[#1D0B12] dark:text-white text-right truncate">
                        {subjects.length > 0
                          ? `${subjects.slice(0, 3).join(', ')}${subjects.length > 3 ? ` +${subjects.length - 3}` : ''}`
                          : 'None added'}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#6B4753] dark:text-rose-200/60 shrink-0">Sessions</dt>
                      <dd className="font-medium text-[#1D0B12] dark:text-white text-right truncate">
                        {sessionsOffered.length > 0 ? sessionsOffered.join(' · ') : 'Select timings'}
                      </dd>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <dt className="text-[#6B4753] dark:text-rose-200/60 shrink-0">Fee Collection</dt>
                      <dd className="font-medium text-[#1D0B12] dark:text-white text-right truncate">
                        {[
                          acceptsUpi
                            ? upiId.trim()
                              ? `Direct UPI (${upiId.trim()})`
                              : 'Direct UPI (₹0 fee)'
                            : null,
                          acceptsCash ? 'Cash Register' : null,
                        ]
                          .filter(Boolean)
                          .join(' + ') || 'Not configured'}
                      </dd>
                    </div>
                  </dl>

                  {/* Grounded Portal Readiness Footer Strip */}
                  <div className="grid grid-cols-2 gap-3 border-t border-rose-950/10 dark:border-rose-200/12 pt-4">
                    <div>
                      <p className="text-[11px] font-semibold text-[#1D0B12] dark:text-white">
                        Parent Portal
                      </p>
                      <p className="text-[11px] text-[#6B4753] dark:text-rose-200/65 mt-0.5">
                        Mobile + 6-digit PIN
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold text-[#1D0B12] dark:text-white">
                        Student Portal
                      </p>
                      <p className="text-[11px] text-[#6B4753] dark:text-rose-200/65 mt-0.5">
                        4-digit PIN + 20s Door QR
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </main>

        {/* Minimal Grounded Footer */}
        <footer className="border-t border-rose-950/10 dark:border-rose-200/10 py-5 px-4 sm:px-6">
          <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#6B4753] dark:text-rose-200/55">
            <span>&copy; 2026 BatchFlow &middot; Zero-Commission Coaching OS</span>
            <div className="flex flex-wrap items-center justify-center gap-4">
              <Link href="/login" className="py-1 hover:text-[#BE123C] dark:hover:text-[#FDA4AF]">
                Tutor &amp; Parent Login
              </Link>
              <Link href="/privacy" className="py-1 hover:text-[#BE123C] dark:hover:text-[#FDA4AF]">
                Privacy
              </Link>
              <Link href="/terms" className="py-1 hover:text-[#BE123C] dark:hover:text-[#FDA4AF]">
                Terms
              </Link>
              <Link href="/refund-policy" className="py-1 hover:text-[#BE123C] dark:hover:text-[#FDA4AF]">
                Refund Policy
              </Link>
              <Link href="/contact" className="py-1 hover:text-[#BE123C] dark:hover:text-[#FDA4AF]">
                Need Migration Help?
              </Link>
            </div>
          </div>
        </footer>

        <OtpVerificationModal
          open={emailOtpOpen}
          lockDismiss
          onClose={() => setEmailOtpOpen(false)}
          onCancelAction={handleChangeEmailFromOtp}
          titlePrefix="Verify your"
          titleAccent="email"
          subtitle="Enter the 6-digit verification code we sent to"
          maskedTarget={emailMaskedTarget || email.trim()}
          sending={emailSendingOtp}
          localHintOtp={emailLocalHint}
          submitLabel="Verify & Continue"
          verifiedLabel="Email Verified!"
          cancelLabel="Change email"
          onVerify={handleCheckEmailOtp}
          onVerifiedComplete={handleEmailVerifiedComplete}
          onResend={() => sendEmailVerificationOtp(email)}
        />

        <OtpVerificationModal
          open={waOtpOpen}
          onClose={() => setWaOtpOpen(false)}
          onCancelAction={handleChangePhoneFromOtp}
          channelType="whatsapp"
          titlePrefix="Verify via"
          titleAccent="WhatsApp"
          subtitle="Enter the 6-digit OTP sent on WhatsApp to"
          maskedTarget={waMaskedTarget || `+91 ${phone}`}
          sending={waSendingOtp}
          localHintOtp={waLocalHint}
          submitLabel="Verify WhatsApp"
          verifiedLabel="WhatsApp Verified!"
          cancelLabel="Change number"
          onVerify={handleCheckWhatsAppOtp}
          onVerifiedComplete={handleWhatsAppVerifiedComplete}
          onResend={() => sendWhatsAppVerificationOtp(phone)}
        />
      </div>
    </AuthRedirectGuard>
  );
}
