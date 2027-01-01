'use client';

import React, { useEffect, useState } from 'react';
import { Bell, BellRing, CheckCircle2, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { useClassora } from '@/lib/data-provider';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectMobileBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent || '';
  const uaMobile =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile/i.test(ua);
  const iPadOS = window.navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua);
  const coarseSmallViewport =
    Boolean(window.matchMedia?.('(pointer: coarse)').matches) && window.innerWidth <= 1024;
  return uaMobile || iPadOS || coarseSmallViewport;
}

export function PushNotificationBanner() {
  const { currentUser, activeTuition } = useClassora();
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [supported, setSupported] = useState(false);
  const [vapidConfigured, setVapidConfigured] = useState<boolean | null>(null);
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [isIosUninstalled, setIsIosUninstalled] = useState(false);

  useEffect(() => {
    let active = true;
    async function init() {
      const mobile = detectMobileBrowser();
      if (active) setIsMobileDevice(mobile);
      if (!mobile) {
        return;
      }

      const hasPush =
        typeof window !== 'undefined' &&
        'serviceWorker' in navigator &&
        'PushManager' in window &&
        'Notification' in window;

      if (typeof window !== 'undefined') {
        const ua = window.navigator.userAgent || '';
        const isIos = /iPhone|iPad|iPod/i.test(ua);
        const isStandalone =
          window.matchMedia?.('(display-mode: standalone)').matches ||
          Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
        if (isIos && !isStandalone) {
          if (active) setIsIosUninstalled(true);
        }
      }

      if (!hasPush) {
        if (active) {
          setSupported(false);
          setPermission('unsupported');
        }
        return;
      }

      if (active) {
        setSupported(true);
        setPermission(Notification.permission);
      }

      try {
        const res = await fetch('/api/push/subscribe');
        const json = (await res.json()) as { configured?: boolean; publicKey?: string | null };
        if (active) {
          setVapidConfigured(Boolean(json.configured));
          setPublicKey(json.publicKey ?? null);
        }

        const reg = await navigator.serviceWorker.register('/sw.js');
        const sub = await reg.pushManager.getSubscription();
        if (active && sub && currentUser?.id) {
          const rawSub = sub.toJSON() as {
            endpoint?: string;
            keys?: { p256dh?: string; auth?: string };
          };
          if (rawSub.endpoint && rawSub.keys?.p256dh && rawSub.keys?.auth) {
            const syncRes = await fetch('/api/push/subscribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                endpoint: rawSub.endpoint,
                keys: rawSub.keys,
                userAgent: navigator.userAgent,
              }),
            }).catch(() => null);
            if (active && syncRes?.ok) {
              setSubscribed(true);
            }
          }
        }
      } catch {
        if (active) setVapidConfigured(false);
      }
    }

    init();
    return () => {
      active = false;
    };
  }, [currentUser?.id]);

  const handleEnablePush = async () => {
    if (!supported || !publicKey) return;
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        toast.error('Notification permission denied in browser settings.');
        setBusy(false);
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));

      const rawSub = sub.toJSON() as {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };

      const saveRes = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: rawSub.endpoint,
          keys: rawSub.keys,
          tuitionId: activeTuition?.id ?? currentUser?.tuition_id ?? null,
          role: currentUser?.role ?? 'parent',
          userAgent: navigator.userAgent,
        }),
      });

      if (!saveRes.ok) {
        toast.error('Could not register push device.');
      } else {
        setSubscribed(true);
        toast.success('Phone Push Notifications enabled! You will get alerts on your device.');
      }
    } catch {
      toast.error('Could not enable Web Push on this device.');
    }
    setBusy(false);
  };

  if (!isMobileDevice) {
    return null;
  }

  if (isIosUninstalled) {
    return (
      <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/20 bg-[#FFF1F2]/75 dark:bg-[#260912]/70 p-3.5 text-xs flex items-start gap-2.5">
        <Smartphone className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF] shrink-0 mt-0.5" />
        <p className="text-[#1B0D11] dark:text-[#FDF2F4]">
          <strong>iPhone Tip:</strong> Tap <strong>Share → Add to Home Screen</strong> first, then open BatchFlow from your home screen icon to enable lock-screen push notifications.
        </p>
      </div>
    );
  }

  if (!supported) {
    return null;
  }

  if (vapidConfigured === false) {
    return (
      <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-3.5 text-xs flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-[#5E454C] dark:text-rose-200/75">
          <Bell className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
          In-app message inbox &amp; unread alerts are active. Connect VAPID push keys in Vercel for lock-screen phone popups.
        </span>
      </div>
    );
  }

  if (subscribed && permission === 'granted') {
    return (
      <div className="rounded-2xl border border-[#A7F3D0] dark:border-emerald-800/70 bg-[#ECFDF5] dark:bg-emerald-950/30 p-3.5 text-xs flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-semibold text-[#065F46] dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 text-[#059669]" />
          Phone Push Notifications Active — new &amp; ! Important messages will pop up on your device.
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/20 bg-[#FFF1F2]/80 dark:bg-[#260912]/70 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-2.5 text-xs">
        <BellRing className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF] shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
            Get Message Popups on Your Phone
          </p>
          <p className="text-[#5E454C] dark:text-rose-200/75">
            Turn on push alerts so fee reminders and <strong>! Important</strong> notices appear in your phone notification panel. Tapping opens straight to the message.
          </p>
        </div>
      </div>

      <button
        type="button"
        disabled={busy || permission === 'denied'}
        onClick={handleEnablePush}
        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs font-semibold text-white shrink-0 disabled:opacity-60 cursor-pointer transition-colors"
      >
        <Bell className="h-3.5 w-3.5" />
        {permission === 'denied'
          ? 'Blocked in Browser'
          : busy
            ? 'Enabling...'
            : 'Enable Phone Alerts'}
      </button>
    </div>
  );
}
