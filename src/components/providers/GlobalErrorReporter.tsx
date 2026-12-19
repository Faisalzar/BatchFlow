'use client';

import { useEffect, useRef } from 'react';
import {
  isChunkLoadError,
  isChunkRecoveryInFlight,
  tryRecoverFromChunkError,
} from '@/lib/chunk-recovery';

const CLIENT_DEDUPE_MS = 30_000;

export function GlobalErrorReporter() {
  const recentFingerprintsRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const sendCrashReport = (payload: {
      message: string;
      stack?: string;
      route?: string;
    }) => {
      const msg = (payload.message || '').trim();
      if (!msg) return;
      // Ignore benign browser cancellation noise
      if (/ResizeObserver loop|AbortError|cancelled/i.test(msg)) return;
      // After a fresh deploy, an open old tab can hit stale chunk URLs; auto-reload once before alerting
      if (isChunkLoadError(msg) && (tryRecoverFromChunkError() || isChunkRecoveryInFlight())) return;

      const key = msg.slice(0, 140);
      const now = Date.now();
      const prev = recentFingerprintsRef.current.get(key) ?? 0;
      if (now - prev < CLIENT_DEDUPE_MS) return;
      recentFingerprintsRef.current.set(key, now);

      const body = JSON.stringify({
        severity: 'error',
        source: 'client_error',
        route: payload.route || (typeof window !== 'undefined' ? window.location.pathname : '/'),
        message: msg.slice(0, 1400),
        stack: (payload.stack || '').slice(0, 3500),
      });

      try {
        if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          const blob = new Blob([body], { type: 'application/json' });
          navigator.sendBeacon('/api/client-error', blob);
          return;
        }
      } catch {
        // Fall through to fetch
      }

      fetch('/api/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => null);
    };

    const onError = (event: ErrorEvent) => {
      sendCrashReport({
        message: event.message || event.error?.message || 'Uncaught browser script error',
        stack: event.error?.stack || `${event.filename || ''}:${event.lineno || 0}`,
        route: window.location.pathname,
      });
    };

    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : 'Unhandled promise rejection';
      const stack = reason instanceof Error ? reason.stack : '';
      sendCrashReport({
        message: msg,
        stack,
        route: window.location.pathname,
      });
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
    };
  }, []);

  return null;
}
