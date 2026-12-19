'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RotateCcw } from 'lucide-react';
import { ClassoraLogo } from '@/components/brand/Logo';
import {
  isChunkLoadError,
  isChunkRecoveryInFlight,
  tryRecoverFromChunkError,
} from '@/lib/chunk-recovery';

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const reportedRef = useRef(false);
  const chunkMismatch = isChunkLoadError(error.message);

  useEffect(() => {
    if (reportedRef.current) return;
    reportedRef.current = true;

    if (chunkMismatch && (tryRecoverFromChunkError() || isChunkRecoveryInFlight())) {
      return;
    }

    fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        severity: 'critical',
        source: 'client_error',
        route: typeof window !== 'undefined' ? window.location.pathname : '/',
        message: error.message || 'Unhandled React route error boundary triggered',
        stack: error.stack || '',
        context: { digest: error.digest || '' },
      }),
      keepalive: true,
    }).catch(() => null);
  }, [error, chunkMismatch]);

  return (
    <div className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 shadow-editorial text-center space-y-4">
        <div className="flex justify-center">
          <ClassoraLogo />
        </div>
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF1F2] text-[#BE123C]">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-[#09090B] dark:text-white">
            {chunkMismatch ? 'New BatchFlow update ready' : 'Something hit an unexpected snag'}
          </h1>
          <p className="mt-1.5 text-sm text-[#52525B] dark:text-zinc-400">
            {chunkMismatch
              ? 'A newer version of BatchFlow was just deployed. Reload to load the latest screen.'
              : 'Our monitoring team has been alerted automatically. You can retry loading this screen or return home.'}
          </p>
          {error.digest && (
            <p className="mt-2 font-mono-num text-[11px] text-[#71717A]">
              Incident Ref: {error.digest}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => {
              if (chunkMismatch) {
                window.location.reload();
              } else {
                reset();
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-sm font-semibold text-[#09090B] dark:text-white hover:bg-zinc-50 dark:hover:bg-zinc-800"
          >
            <Home className="h-4 w-4" />
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
