'use client';

import React, { useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  evaluatePasswordStrength,
  generateUniqueStrongPassword,
} from '@/lib/password';

interface StrongPasswordFieldProps {
  value: string;
  onChange: (next: string) => void;
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  onGenerated?: (generated: string) => void;
  variant?: 'default' | 'ruby';
}

export function StrongPasswordField({
  value,
  onChange,
  label = 'Create Strong Password *',
  placeholder = 'Min 8 chars, A-Z, a-z, 0-9 & !@#$',
  disabled = false,
  onGenerated,
  variant = 'default',
}: StrongPasswordFieldProps) {
  const isRuby = variant === 'ruby';
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);

  const strength = evaluatePasswordStrength(value);

  const handleGenerate = () => {
    const generated = generateUniqueStrongPassword(12);
    onChange(generated);
    onGenerated?.(generated);
    setShowPassword(true);
    setCopied(false);
    toast.success('Generated a unique strong password — copy and save it safely!');
  };

  const handleCopy = async () => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success('Password copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.info('Please copy the password manually.');
    }
  };

  return (
    <div
      className={
        isRuby
          ? 'rounded-2xl border border-rose-950/15 dark:border-rose-200/16 bg-[#FAF5F5] dark:bg-[#14050B]/85 p-4 space-y-3'
          : 'rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/70 p-4 space-y-3'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          className={
            isRuby
              ? 'text-xs font-semibold text-[#1D0B12] dark:text-rose-100 flex items-center gap-1.5'
              : 'text-xs font-semibold text-[#09090B] dark:text-zinc-200 flex items-center gap-1.5'
          }
        >
          <ShieldCheck
            className={
              isRuby
                ? 'h-3.5 w-3.5 text-[#BE123C] dark:text-[#FB7185]'
                : 'h-3.5 w-3.5 text-[#1D4ED8] dark:text-[#3B82F6]'
            }
          />
          {label}
        </label>
        <button
          type="button"
          disabled={disabled}
          onClick={handleGenerate}
          className={
            isRuby
              ? 'inline-flex items-center gap-1.5 rounded-full border border-[#BE123C]/25 dark:border-rose-300/25 bg-[#FFF1F2] dark:bg-[#BE123C]/25 px-3 py-1 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-[#FFE4E6] dark:hover:bg-[#BE123C]/40 transition-colors disabled:opacity-50 cursor-pointer'
              : 'inline-flex items-center gap-1.5 rounded-lg border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-2.5 py-1 text-[11px] font-semibold text-[#1D4ED8] dark:text-sky-300 hover:bg-[#E0F2FE] dark:hover:bg-sky-900/60 transition-colors disabled:opacity-50 cursor-pointer'
          }
        >
          <RefreshCw className="h-3 w-3" />
          Generate Strong Password
        </button>
      </div>

      <div
        className={
          isRuby
            ? 'relative flex items-center rounded-xl border border-rose-950/15 dark:border-rose-200/16 bg-white dark:bg-[#0E0307] focus-within:border-[#E11D48] focus-within:ring-2 focus-within:ring-[#E11D48]/15 transition-all'
            : 'relative flex items-center rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] focus-within:border-[#1D4ED8] focus-within:ring-2 focus-within:ring-[#1D4ED8]/15 transition-all'
        }
      >
        <KeyRound className="ml-3 h-4 w-4 text-zinc-400 shrink-0" />
        <input
          type={showPassword ? 'text' : 'password'}
          required
          disabled={disabled}
          minLength={8}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-transparent pl-2.5 pr-20 py-2.5 text-sm font-mono-num outline-none disabled:opacity-50"
        />
        <div className="absolute right-2 flex items-center gap-1">
          {value && !disabled && (
            <button
              type="button"
              onClick={handleCopy}
              title="Copy password"
              aria-label="Copy password"
              className="rounded-lg p-1.5 text-[#52525B] dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-[#09090B] cursor-pointer"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#059669]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setShowPassword((prev) => !prev)}
            title={showPassword ? 'Hide password' : 'Show password'}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="rounded-lg p-1.5 text-[#52525B] dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-[#09090B] disabled:opacity-50 cursor-pointer"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Live Strength Meter & Rule Checklist */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-[#52525B] dark:text-zinc-400">Password strength</span>
          <span
            className={`font-semibold ${
              strength.label === 'Strong'
                ? 'text-[#059669]'
                : strength.label === 'Good'
                  ? 'text-[#1D4ED8] dark:text-sky-400'
                  : strength.label === 'Fair'
                    ? 'text-[#B45309]'
                    : strength.label === 'Weak'
                      ? 'text-[#BE123C]'
                      : 'text-[#52525B]'
            }`}
          >
            {value ? `${strength.label} (${strength.metCount}/${strength.requiredCount})` : 'Not set'}
          </span>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div
            className={`h-full transition-all duration-300 ${
              strength.label === 'Strong'
                ? 'bg-[#059669]'
                : strength.label === 'Good'
                  ? 'bg-[#1D4ED8] dark:bg-[#3B82F6]'
                  : strength.label === 'Fair'
                    ? 'bg-[#B45309]'
                    : 'bg-[#BE123C]'
            }`}
            style={{ width: `${strength.scorePercent}%` }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
          {strength.checks.map((rule) => (
            <div
              key={rule.id}
              className={`flex items-center gap-1.5 text-[11px] font-medium ${
                rule.met
                  ? 'text-[#059669] dark:text-emerald-400'
                  : rule.id === 'noSpaces'
                    ? 'text-[#BE123C] dark:text-rose-400'
                    : 'text-[#52525B] dark:text-zinc-400'
              }`}
            >
              <span
                className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  rule.met
                    ? 'border-[#059669] bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669]'
                    : 'border-[#E4E4E7] dark:border-white/15 bg-white dark:bg-[#121215]'
                }`}
              >
                {rule.met ? (
                  <Check className="h-2.5 w-2.5" />
                ) : (
                  <span className="h-1 w-1 rounded-full bg-zinc-400" />
                )}
              </span>
              <span>{rule.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
