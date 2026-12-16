'use client';

import React, { useEffect } from 'react';

interface BotProtectionFieldsProps {
  honeypot: string;
  onHoneypotChange: (val: string) => void;
  onBotTokenReady: (token: string) => void;
}

/**
 * Invisible anti-bot honeypot + server-signed timing token for public auth/contact forms.
 */
export function BotProtectionFields({
  honeypot,
  onHoneypotChange,
  onBotTokenReady,
}: BotProtectionFieldsProps) {
  useEffect(() => {
    let active = true;
    fetch('/api/bot-challenge', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; botToken?: string } | null) => {
        if (active && data?.ok && data.botToken) {
          onBotTokenReady(data.botToken);
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [onBotTokenReady]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed -left-[9999px] top-0 h-0 w-0 overflow-hidden opacity-0"
    >
      <label htmlFor="bf_company_website">Website</label>
      <input
        id="bf_company_website"
        name="website_url"
        type="text"
        tabIndex={-1}
        autoComplete="off"
        value={honeypot}
        onChange={(e) => onHoneypotChange(e.target.value)}
      />
    </div>
  );
}
