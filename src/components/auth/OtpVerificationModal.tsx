'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';

export interface OtpVerificationModalProps {
  open: boolean;
  onClose: () => void;
  onCancelAction?: () => void;
  lockDismiss?: boolean;
  channelType?: 'email' | 'whatsapp';
  titlePrefix?: string;
  titleAccent?: string;
  subtitle?: string;
  maskedTarget: string;
  sending?: boolean;
  localHintOtp?: string | null;
  submitLabel?: string;
  verifiedLabel?: string;
  cancelLabel?: string;
  resendCooldownSeconds?: number;
  onVerify: (code: string) => Promise<{ ok: boolean; error?: string }>;
  onVerifiedComplete: () => void;
  onResend?: () => Promise<{ ok: boolean; error?: string; localHintOtp?: string | null }>;
}

const CODE_LENGTH = 6;

export function OtpVerificationModal({
  open,
  onClose,
  onCancelAction,
  lockDismiss = false,
  channelType = 'email',
  titlePrefix = 'Verify your',
  titleAccent = 'email',
  subtitle = 'Enter the 6-digit code we sent to',
  maskedTarget,
  sending = false,
  localHintOtp = null,
  submitLabel = 'Verify Code',
  verifiedLabel = 'Verified!',
  cancelLabel = 'Change email',
  resendCooldownSeconds = 30,
  onVerify,
  onVerifiedComplete,
  onResend,
}: OtpVerificationModalProps) {
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeTick, setShakeTick] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(resendCooldownSeconds);
  const [hintCode, setHintCode] = useState<string | null>(localHintOtp);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setHintCode(localHintOtp);
  }, [localHintOtp]);

  useEffect(() => {
    if (open) {
      setDigits(Array(CODE_LENGTH).fill(''));
      setErrorMsg(null);
      setVerifying(false);
      setVerified(false);
      setResending(false);
      setCooldown(resendCooldownSeconds);
      const focusTimer = setTimeout(() => {
        inputRefs.current[0]?.focus();
      }, 140);
      return () => clearTimeout(focusTimer);
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, [open, resendCooldownSeconds]);

  useEffect(() => {
    if (!open || cooldown <= 0 || verified || sending) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [open, cooldown, verified, sending]);

  useEffect(() => {
    if (!open || lockDismiss) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !verifying && !verified) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, lockDismiss, verifying, verified, onClose]);

  const code = digits.join('');

  const handleSubmit = async (explicitCode?: string) => {
    const finalCode = (explicitCode ?? code).trim();
    if (verifying || verified || sending) return;
    if (!/^\d{6}$/.test(finalCode)) {
      setErrorMsg('Please enter all 6 digits of your verification code.');
      setShakeTick((n) => n + 1);
      const firstEmpty = digits.findIndex((d) => !d);
      inputRefs.current[firstEmpty >= 0 ? firstEmpty : 0]?.focus();
      return;
    }

    setErrorMsg(null);
    setVerifying(true);
    try {
      const res = await onVerify(finalCode);
      if (!res.ok) {
        setErrorMsg(res.error || 'Incorrect verification code. Please try again.');
        setShakeTick((n) => n + 1);
        setVerifying(false);
        inputRefs.current[CODE_LENGTH - 1]?.focus();
        inputRefs.current[CODE_LENGTH - 1]?.select();
        return;
      }

      setVerifying(false);
      setVerified(true);
      closeTimerRef.current = setTimeout(() => {
        onVerifiedComplete();
      }, 720);
    } catch {
      setErrorMsg('Network error verifying your code. Please try again.');
      setShakeTick((n) => n + 1);
      setVerifying(false);
    }
  };

  const handleDigitChange = (index: number, raw: string) => {
    if (verified || verifying) return;
    const cleaned = raw.replace(/\D/g, '');
    if (errorMsg) setErrorMsg(null);

    if (!cleaned) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }

    // Handle multi-digit typing / mobile OTP autofill inside a single cell
    if (cleaned.length > 1) {
      const chars = cleaned.slice(0, CODE_LENGTH).split('');
      const next = Array(CODE_LENGTH).fill('');
      chars.forEach((ch, idx) => {
        next[idx] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(chars.length, CODE_LENGTH - 1);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = cleaned;
      return next;
    });
    if (index < CODE_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (!digits[index] && index > 0) {
        e.preventDefault();
        setDigits((prev) => {
          const next = [...prev];
          next[index - 1] = '';
          return next;
        });
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    } else if (e.key === 'Enter' && code.length === CODE_LENGTH) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, CODE_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    if (errorMsg) setErrorMsg(null);
    const next = Array(CODE_LENGTH).fill('');
    pasted.split('').forEach((ch, i) => {
      next[i] = ch;
    });
    setDigits(next);
    const focusIdx = Math.min(pasted.length - 1, CODE_LENGTH - 1);
    inputRefs.current[focusIdx]?.focus();
  };

  const handleResend = async () => {
    if (!onResend || cooldown > 0 || resending || verified) return;
    setErrorMsg(null);
    setResending(true);
    try {
      const res = await onResend();
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not resend code right now.');
      } else {
        if (res.localHintOtp) setHintCode(res.localHintOtp);
        setDigits(Array(CODE_LENGTH).fill(''));
        setCooldown(resendCooldownSeconds);
        setTimeout(() => inputRefs.current[0]?.focus(), 80);
      }
    } catch {
      setErrorMsg('Network error resending verification code.');
    }
    setResending(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          {/* Blurred Scrim Backdrop (keeps underlying page visible behind blur) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={() => {
              if (!lockDismiss && !verifying && !verified) onClose();
            }}
            className="fixed inset-0 bg-[#0E0307]/60 backdrop-blur-md"
          />

          {/* Compact Ruby Editorial 6-Digit Auth Card */}
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`${titlePrefix} ${titleAccent}`}
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            style={{
              fontFamily: 'var(--font-body), ui-sans-serif, system-ui, sans-serif',
            }}
            className="relative z-10 w-full max-w-[420px] rounded-[26px] border border-rose-950/15 dark:border-rose-200/20 bg-white/95 dark:bg-[#17060C]/95 backdrop-blur-2xl p-6 sm:p-7 shadow-[0_32px_90px_-18px_rgba(14,3,7,0.65),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_36px_95px_-16px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.14)] text-[#1D0B12] dark:text-[#FAF2F3] overflow-hidden"
          >
            {/* Subtle top crimson light rim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-[300px] h-[140px] rounded-full blur-3xl opacity-30 dark:opacity-45"
              style={{
                background: 'radial-gradient(circle, #e11d48 0%, rgba(190,18,60,0) 70%)',
              }}
            />

            {!verified && (
              <button
                type="button"
                onClick={onClose}
                disabled={verifying}
                aria-label="Close verification popup"
                className="absolute right-4 top-4 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border border-rose-950/10 dark:border-rose-200/15 bg-white/80 dark:bg-white/5 text-[#5C3A45] dark:text-rose-200/70 hover:text-[#BE123C] dark:hover:text-white transition-colors disabled:opacity-40 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}

            <AnimatePresence mode="wait">
              {verified ? (
                <motion.div
                  key="otp-verified"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  className="py-8 flex flex-col items-center text-center gap-3"
                >
                  <motion.div
                    initial={{ scale: 0.4, rotate: -12 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 18 }}
                    className="h-16 w-16 rounded-full bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/35 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shadow-[0_0_32px_rgba(16,185,129,0.28)]"
                  >
                    <Check className="h-8 w-8" strokeWidth={2.8} />
                  </motion.div>
                  <h2
                    style={{ fontFamily: 'var(--font-display), var(--font-body), sans-serif' }}
                    className="text-2xl font-bold tracking-tight text-[#1D0B12] dark:text-white"
                  >
                    {verifiedLabel}
                  </h2>
                  <p className="text-xs text-[#5C3A45] dark:text-rose-200/75">
                    {maskedTarget} confirmed securely.
                  </p>
                </motion.div>
              ) : (
                <motion.div
                  key="otp-entry"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="relative z-10 space-y-5"
                >
                  {/* Header Icon + Copy */}
                  <div className="text-center space-y-2 pt-1">
                    <div
                      className={`mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl text-white ${
                        channelType === 'whatsapp'
                          ? 'bg-gradient-to-br from-[#059669] to-[#10B981] shadow-[0_12px_28px_-6px_rgba(16,185,129,0.45)]'
                          : 'bg-gradient-to-br from-[#BE123C] to-[#E11D48] shadow-[0_12px_28px_-6px_rgba(190,18,60,0.45)]'
                      }`}
                    >
                      {channelType === 'whatsapp' ? (
                        <WhatsAppIcon className="h-6 w-6" />
                      ) : (
                        <MailCheck className="h-6 w-6" />
                      )}
                    </div>
                    <h2
                      style={{ fontFamily: 'var(--font-display), var(--font-body), sans-serif' }}
                      className="text-2xl font-bold tracking-tight leading-tight"
                    >
                      {titlePrefix}{' '}
                      <span
                        style={{ fontFamily: 'var(--font-instrument-italic), Georgia, serif' }}
                        className={`italic font-normal ${
                          channelType === 'whatsapp'
                            ? 'text-[#059669] dark:text-emerald-400'
                            : 'text-[#BE123C] dark:text-[#FB7185]'
                        }`}
                      >
                        {titleAccent}
                      </span>
                    </h2>
                    <p className="text-xs sm:text-[13px] text-[#5C3A45] dark:text-rose-200/72 leading-relaxed">
                      {subtitle}{' '}
                      <span className="font-semibold text-[#1D0B12] dark:text-white break-all">
                        {maskedTarget}
                      </span>
                    </p>

                    {sending && (
                      <div
                        aria-live="polite"
                        className="inline-flex items-center gap-2 rounded-lg border border-[#BE123C]/25 dark:border-rose-300/25 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3 py-1 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]"
                      >
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>
                          {channelType === 'whatsapp'
                            ? 'Sending 6-digit code via WhatsApp...'
                            : 'Sending 6-digit code to your inbox...'}
                        </span>
                      </div>
                    )}

                    {!sending && hintCode && (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-200">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>
                          Local mode test code:{' '}
                          <span className="font-mono font-bold tracking-widest">{hintCode}</span>
                        </span>
                      </div>
                    )}
                  </div>

                  {/* 6-Digit Auth-6 Input Grid with Error Shake */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSubmit();
                    }}
                    className="space-y-4"
                  >
                    <motion.div
                      key={shakeTick}
                      animate={
                        shakeTick > 0
                          ? { x: [0, -8, 8, -6, 6, -3, 3, 0] }
                          : { x: 0 }
                      }
                      transition={{ duration: 0.36 }}
                      className="grid grid-cols-6 gap-2 sm:gap-2.5"
                    >
                      {digits.map((digit, idx) => {
                        const hasErr = Boolean(errorMsg);
                        return (
                          <input
                            key={idx}
                            ref={(el) => {
                              inputRefs.current[idx] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                            maxLength={idx === 0 ? CODE_LENGTH : 1}
                            value={digit}
                            disabled={verifying}
                            onChange={(e) => handleDigitChange(idx, e.target.value)}
                            onKeyDown={(e) => handleKeyDown(idx, e)}
                            onPaste={handlePaste}
                            aria-label={`Verification digit ${idx + 1}`}
                            className={`h-13 sm:h-14 w-full rounded-xl border text-center text-xl font-bold font-mono transition-all outline-none ${
                              hasErr
                                ? 'border-[#E11D48] bg-[#FFF1F2] dark:bg-rose-950/60 text-[#BE123C] dark:text-rose-200 ring-2 ring-[#E11D48]/20'
                                : digit
                                  ? 'border-[#BE123C]/55 dark:border-[#FB7185]/60 bg-[#FFF8F8] dark:bg-[#230913] text-[#1D0B12] dark:text-white shadow-sm'
                                  : 'border-rose-950/15 dark:border-rose-200/18 bg-[#FAF7F6] dark:bg-[#0E0307] text-[#1D0B12] dark:text-white'
                            } focus:border-[#E11D48] focus:ring-3 focus:ring-[#E11D48]/20 disabled:opacity-60`}
                          />
                        );
                      })}
                    </motion.div>

                    {/* Inline Popup Error Banner */}
                    <AnimatePresence>
                      {errorMsg && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          role="alert"
                          className="rounded-xl border border-[#FECDD3] dark:border-rose-700/70 bg-[#FFF1F2] dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-[#BE123C] dark:text-rose-200 flex items-start gap-2"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{errorMsg}</span>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <button
                      type="submit"
                      disabled={verifying || sending || code.length !== CODE_LENGTH}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#BE123C] to-[#E11D48] hover:brightness-105 py-3 text-sm font-semibold text-white shadow-[0_14px_32px_rgba(190,18,60,0.34)] transition-all disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {sending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Sending code...</span>
                        </>
                      ) : verifying ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Verifying code...</span>
                        </>
                      ) : (
                        <>
                          <span>{submitLabel}</span>
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </form>

                  {/* Footer Actions: Resend Countdown & Change Email */}
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs text-[#5C3A45] dark:text-rose-200/70">
                    {onResend ? (
                      <button
                        type="button"
                        disabled={cooldown > 0 || resending || verifying || sending}
                        onClick={() => void handleResend()}
                        className="inline-flex items-center gap-1.5 font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer disabled:cursor-default"
                      >
                        <RefreshCw className={`h-3 w-3 ${resending ? 'animate-spin' : ''}`} />
                        <span>
                          {resending
                            ? 'Sending...'
                            : cooldown > 0
                              ? `Resend in ${cooldown}s`
                              : 'Resend code'}
                        </span>
                      </button>
                    ) : (
                      <span />
                    )}

                    <button
                      type="button"
                      disabled={verifying}
                      onClick={() => {
                        if (onCancelAction) {
                          onCancelAction();
                        } else {
                          onClose();
                        }
                      }}
                      className="font-semibold hover:text-[#1D0B12] dark:hover:text-white transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      {cancelLabel}
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
