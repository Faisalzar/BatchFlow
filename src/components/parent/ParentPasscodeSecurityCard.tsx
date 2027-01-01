'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { DeleteHoldButton } from '@/components/ui/DeleteHoldButton';
import { useClassora } from '@/lib/data-provider';
import {
  formatAccountIdentifier,
  formatTempPasscodeRemaining,
  validateCustomParentPasscode,
} from '@/lib/parent-auth';
import {
  createBrowserPasskeyCredential,
  isWebAuthnSupported,
} from '@/lib/webauthn-client';
import type { ParentPasskeySummary } from '@/types/database';

const LOCAL_PASSKEYS_KEY = 'batchflow_local_parent_passkeys_v1';

export function ParentPasscodeSecurityCard() {
  const { currentUser, mode, supabaseEnabled, updateParentCustomPasscode } = useClassora();

  const mustChange = Boolean(currentUser?.must_change_passcode);
  const expiresAt = currentUser?.temp_passcode_expires_at ?? null;

  const [expanded, setExpanded] = useState(mustChange);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPins, setShowPins] = useState(false);
  const [savingPin, setSavingPin] = useState(false);

  const [remainingText, setRemainingText] = useState(() =>
    formatTempPasscodeRemaining(expiresAt)
  );
  const [webAuthnReady, setWebAuthnReady] = useState(false);
  const [passkeys, setPasskeys] = useState<ParentPasskeySummary[]>([]);
  const [registeringPasskey, setRegisteringPasskey] = useState(false);

  useEffect(() => {
    setExpanded(mustChange);
  }, [mustChange]);

  useEffect(() => {
    setWebAuthnReady(isWebAuthnSupported());
  }, []);

  useEffect(() => {
    if (!mustChange || !expiresAt) return;
    setRemainingText(formatTempPasscodeRemaining(expiresAt));
    const id = window.setInterval(() => {
      setRemainingText(formatTempPasscodeRemaining(expiresAt));
    }, 30_000);
    return () => window.clearInterval(id);
  }, [mustChange, expiresAt]);

  const loadPasskeys = useCallback(async () => {
    if (!currentUser || currentUser.role !== 'parent') return;
    if (mode === 'supabase' && supabaseEnabled) {
      const res = await fetch('/api/auth/passkey/register', { cache: 'no-store' }).catch(
        () => null
      );
      const data = (await res?.json().catch(() => null)) as {
        ok?: boolean;
        passkeys?: ParentPasskeySummary[];
      } | null;
      if (res?.ok && data?.ok && Array.isArray(data.passkeys)) {
        setPasskeys(data.passkeys);
      }
      return;
    }

    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage.getItem(LOCAL_PASSKEYS_KEY);
        const all = raw ? (JSON.parse(raw) as ParentPasskeySummary[]) : [];
        setPasskeys(all.filter((p) => p.user_id === currentUser.id));
      } catch {
        setPasskeys([]);
      }
    }
  }, [currentUser, mode, supabaseEnabled]);

  useEffect(() => {
    void loadPasskeys();
  }, [loadPasskeys]);

  if (!currentUser || currentUser.role !== 'parent') return null;

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateCustomParentPasscode(newPin);
    if (err) {
      toast.error(err);
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      toast.error('Confirm PIN does not match your new 6-digit PIN.');
      return;
    }
    if (!mustChange && !currentPin.trim()) {
      toast.error('Please enter your current PIN first.');
      return;
    }

    setSavingPin(true);
    const res = await updateParentCustomPasscode({
      currentPasscode: mustChange ? undefined : currentPin,
      newPasscode: newPin,
    });
    setSavingPin(false);

    if (!res.ok) {
      toast.error(res.error || 'Could not update your PIN.');
      return;
    }

    toast.success('Private 6-digit PIN saved! Even your tutor cannot see or use it now.');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setShowPins(false);
  };

  const handleEnableFingerprint = async () => {
    if (mustChange) {
      toast.error('Please set your own 6-digit PIN first before enabling Fingerprint unlock.');
      return;
    }
    if (!webAuthnReady) {
      toast.error('Fingerprint / Face Unlock is not supported on this browser.');
      return;
    }

    setRegisteringPasskey(true);
    try {
      if (mode === 'supabase' && supabaseEnabled) {
        const optRes = await fetch('/api/auth/passkey/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'options' }),
        });
        const optJson = (await optRes.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          challenge?: string;
          rpId?: string;
          rpName?: string;
          userId?: string;
          userName?: string;
          userDisplayName?: string;
          excludeCredentialIds?: string[];
          challengeToken?: string;
        } | null;

        if (!optRes.ok || !optJson?.ok || !optJson.challenge || !optJson.challengeToken) {
          toast.error(optJson?.error || 'Could not start biometric setup.');
          return;
        }

        const credPayload = await createBrowserPasskeyCredential({
          challenge: optJson.challenge,
          rpId: optJson.rpId || window.location.hostname,
          rpName: optJson.rpName || 'BatchFlow Parent Portal',
          userId: optJson.userId || currentUser.id,
          userName: optJson.userName || formatAccountIdentifier(currentUser),
          userDisplayName: optJson.userDisplayName || currentUser.full_name,
          excludeCredentialIds: optJson.excludeCredentialIds ?? [],
        });

        const verifyRes = await fetch('/api/auth/passkey/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verify',
            challengeToken: optJson.challengeToken,
            ...credPayload,
          }),
        });
        const verifyJson = (await verifyRes.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
        } | null;

        if (!verifyRes.ok || !verifyJson?.ok) {
          toast.error(verifyJson?.error || 'Could not verify fingerprint registration.');
          return;
        }

        toast.success('Fingerprint / Face Unlock enabled on this device!');
        await loadPasskeys();
        return;
      }

      // Local demo mode fallback: exercise real WebAuthn prompt cleanly when available
      const challengeBytes = new Uint8Array(32);
      window.crypto.getRandomValues(challengeBytes);
      const challengeB64Url = btoa(String.fromCharCode(...challengeBytes))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');

      const cred = await createBrowserPasskeyCredential({
        challenge: challengeB64Url,
        rpId: window.location.hostname,
        rpName: 'BatchFlow Parent Portal (Local)',
        userId: currentUser.id,
        userName: formatAccountIdentifier(currentUser),
        userDisplayName: currentUser.full_name,
      });

      const entry: ParentPasskeySummary = {
        id: window.crypto.randomUUID(),
        user_id: currentUser.id,
        credential_id: cred.credentialId,
        device_label: cred.deviceLabel,
        last_used_at: null,
        created_at: new Date().toISOString(),
      };
      const raw = window.localStorage.getItem(LOCAL_PASSKEYS_KEY);
      const all = raw ? (JSON.parse(raw) as ParentPasskeySummary[]) : [];
      window.localStorage.setItem(LOCAL_PASSKEYS_KEY, JSON.stringify([entry, ...all]));
      setPasskeys((prev) => [entry, ...prev]);
      toast.success(`Fingerprint / Passkey enabled (${cred.deviceLabel})!`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Fingerprint / Face Unlock setup cancelled.'
      );
    } finally {
      setRegisteringPasskey(false);
    }
  };

  const handleRemovePasskey = async (passkeyId: string) => {
    if (mode === 'supabase' && supabaseEnabled) {
      const res = await fetch('/api/auth/passkey/register', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: passkeyId }),
      }).catch(() => null);
      if (!res?.ok) {
        toast.error('Could not remove passkey.');
        return;
      }
      setPasskeys((prev) => prev.filter((p) => p.id !== passkeyId));
      toast.info('Removed device biometric unlock.');
      return;
    }

    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(LOCAL_PASSKEYS_KEY);
      const all = raw ? (JSON.parse(raw) as ParentPasskeySummary[]) : [];
      window.localStorage.setItem(
        LOCAL_PASSKEYS_KEY,
        JSON.stringify(all.filter((p) => p.id !== passkeyId))
      );
      setPasskeys((prev) => prev.filter((p) => p.id !== passkeyId));
      toast.info('Removed device biometric unlock.');
    }
  };

  return (
    <div
      className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors ${
        mustChange
          ? 'border-[#F59E0B] bg-[#FFFBEB]/85 dark:border-amber-700 dark:bg-amber-950/35 shadow-sm'
          : 'border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] shadow-editorial'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                mustChange
                  ? 'bg-[#B45309] text-white'
                  : 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300'
              }`}
            >
              {mustChange ? (
                <>
                  <Clock className="h-3 w-3" /> Action Required · {remainingText}
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3 w-3" /> Private PIN Protected
                </>
              )}
            </span>
            {passkeys.length > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                <Fingerprint className="h-3.5 w-3.5" /> Biometric Active ({passkeys.length})
              </span>
            )}
          </div>
          <h2 className="text-sm sm:text-base font-bold text-[#1B0D11] dark:text-white">
            {mustChange
              ? 'Change Your Temporary Passcode Within 24 Hours'
              : 'Parent PIN & Phone Fingerprint Security'}
          </h2>
          <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
            {mustChange
              ? 'Your tutor issued a temporary passcode. Set your own private 6-digit PIN within 24 hours—otherwise your session logs out automatically.'
              : 'Manage your private 6-digit login PIN or unlock instantly with your phone fingerprint / Face ID.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!mustChange && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-3 py-2 text-xs font-semibold hover:border-[#BE123C] cursor-pointer transition-colors"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
              {expanded ? 'Hide Security Options' : 'Change PIN / Biometric'}
            </button>
          )}
          {webAuthnReady && !mustChange && (
            <button
              type="button"
              disabled={registeringPasskey}
              onClick={handleEnableFingerprint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer transition-colors"
            >
              <Fingerprint className="h-3.5 w-3.5" />
              {registeringPasskey ? 'Scanning...' : 'Add Phone Fingerprint'}
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="pt-2 border-t border-rose-950/10 dark:border-rose-200/10 space-y-4">
          <form onSubmit={handleSavePin} className="grid gap-3 sm:grid-cols-4 items-end">
            {!mustChange && (
              <div>
                <label className="block text-[11px] font-semibold mb-1">Current PIN *</label>
                <div className="flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 focus-within:border-[#BE123C]">
                  <Lock className="h-3.5 w-3.5 text-[#8C6D75] shrink-0" />
                  <input
                    type={showPins ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={64}
                    required
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    placeholder="Current PIN"
                    className="w-full bg-transparent text-sm font-mono-num outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold mb-1">
                New Custom 6-Digit PIN *
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 focus-within:border-[#BE123C]">
                <KeyRound className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF] shrink-0" />
                <input
                  type={showPins ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6 digits (e.g. 492815)"
                  className="w-full bg-transparent text-sm font-mono-num tracking-widest outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold mb-1">Confirm 6-Digit PIN *</label>
              <div className="flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 focus-within:border-[#BE123C]">
                <Check className="h-3.5 w-3.5 text-[#059669] shrink-0" />
                <input
                  type={showPins ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Re-enter 6 digits"
                  className="w-full bg-transparent text-sm font-mono-num tracking-widest outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPins((v) => !v)}
                  aria-label={showPins ? 'Hide PIN' : 'Show PIN'}
                  className="text-[#8C6D75] hover:text-[#BE123C] dark:hover:text-[#FDA4AF] cursor-pointer"
                >
                  {showPins ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPin}
              className={`rounded-xl px-4 py-2.5 text-xs font-semibold text-white shadow-xs disabled:opacity-60 cursor-pointer transition-colors ${
                mustChange ? 'bg-[#B45309] hover:bg-amber-800 sm:col-span-2' : 'bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C]'
              }`}
            >
              {savingPin ? 'Saving PIN...' : 'Save Private 6-Digit PIN'}
            </button>
          </form>

          {passkeys.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-[#5E454C] dark:text-rose-200/75 uppercase tracking-wider">
                Registered Biometric Devices
              </p>
              <div className="flex flex-wrap gap-2">
                {passkeys.map((pk) => (
                  <div
                    key={pk.id}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-1.5 text-xs"
                  >
                    <Fingerprint className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                    <span className="font-semibold">{pk.device_label}</span>
                    <DeleteHoldButton
                      size="xs"
                      label="Remove"
                      doneLabel="Removed"
                      title="Hold to remove device fingerprint"
                      onConfirmDelete={() => handleRemovePasskey(pk.id)}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
