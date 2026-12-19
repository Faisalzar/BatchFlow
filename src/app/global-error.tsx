'use client';

import React, { useEffect, useRef } from 'react';
import {
  isChunkLoadError,
  isChunkRecoveryInFlight,
  tryRecoverFromChunkError,
} from '@/lib/chunk-recovery';

export default function GlobalError({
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
        message: error.message || 'Critical global root error boundary triggered',
        stack: error.stack || '',
        context: { digest: error.digest || '' },
      }),
      keepalive: true,
    }).catch(() => null);
  }, [error, chunkMismatch]);

  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F9F9FB] text-[#09090B] flex items-center justify-center p-6 font-sans">
        <div className="max-w-md w-full rounded-2xl border border-[#E4E4E7] bg-white p-6 shadow-sm text-center space-y-4">
          <h1 className="text-lg font-bold">BatchFlow encountered a critical error</h1>
          <p className="text-sm text-[#52525B]">
            An instant alert has been sent to support. Click below to reload safely.
          </p>
          <button
            type="button"
            onClick={() => {
              if (chunkMismatch) {
                window.location.reload();
              } else {
                reset();
              }
            }}
            className="rounded-xl bg-[#1D4ED8] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1E40AF] cursor-pointer"
          >
            Reload Application
          </button>
        </div>
      </body>
    </html>
  );
}
