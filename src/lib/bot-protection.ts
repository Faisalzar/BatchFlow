import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { resolveServerSecret } from '@/lib/crypto';
import { checkDistributedRateLimit } from '@/lib/rate-limit';

const SCANNER_UA_RE =
  /(sqlmap|nikto|nessus|masscan|zgrab|gobuster|dirbuster|nuclei|acunetix|wpscan|havij|ffuf|feroxbuster|metasploit|hydra)/i;

const BOT_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const MIN_HUMAN_SUBMIT_MS = 350;

export function isKnownScannerUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  return SCANNER_UA_RE.test(userAgent);
}

/**
 * Verifies same-origin for browser state-changing requests (CSRF defense).
 */
export function verifySameOriginRequest(req: NextRequest): { ok: true } | { ok: false; error: string } {
  const origin = req.headers.get('origin')?.trim();
  const referer = req.headers.get('referer')?.trim();
  const secFetchSite = req.headers.get('sec-fetch-site')?.trim();

  if (secFetchSite && secFetchSite === 'cross-site') {
    return { ok: false, error: 'Cross-site state mutation blocked.' };
  }

  const requestHost = (
    req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    req.headers.get('host') ||
    ''
  ).toLowerCase();

  const allowedHosts = new Set<string>();
  if (requestHost) allowedHosts.add(requestHost);
  const configuredSite = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredSite) {
    try {
      allowedHosts.add(new URL(configuredSite).host.toLowerCase());
    } catch {
      // Ignore invalid NEXT_PUBLIC_SITE_URL
    }
  }

  const headerToValidate = origin || referer;
  if (!headerToValidate) {
    if (secFetchSite === 'same-origin') {
      return { ok: true };
    }
    const isProd = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
    if (isProd) {
      return { ok: false, error: 'Missing Origin header rejected by CSRF protection.' };
    }
    return { ok: true };
  }

  try {
    const sourceHost = new URL(headerToValidate).host.toLowerCase();
    if (allowedHosts.size > 0 && !allowedHosts.has(sourceHost)) {
      return { ok: false, error: 'Origin mismatch rejected by CSRF protection.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Malformed Origin header.' };
  }
}

export function issueBotChallengeToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      iat: Date.now(),
      nonce: crypto.randomBytes(8).toString('hex'),
    }),
    'utf8'
  ).toString('base64url');
  const secret = resolveServerSecret(['STUDENT_SESSION_SECRET', 'SUPABASE_SERVICE_ROLE_KEY']);
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyBotChallengeToken(
  token: string,
  minDelayMs = MIN_HUMAN_SUBMIT_MS
): { ok: true; nonce: string } | { ok: false; error: string } {
  if (!token || !token.includes('.')) {
    return { ok: false, error: 'Invalid bot verification token.' };
  }
  const [payload, sig] = token.split('.');
  if (!payload || !sig) {
    return { ok: false, error: 'Malformed bot verification token.' };
  }

  const secret = resolveServerSecret(['STUDENT_SESSION_SECRET', 'SUPABASE_SERVICE_ROLE_KEY']);
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (sig.length !== expectedSig.length) {
    return { ok: false, error: 'Bot verification signature mismatch.' };
  }
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return { ok: false, error: 'Bot verification signature invalid.' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      iat?: number;
      nonce?: string;
    };
    const ageMs = Date.now() - Number(parsed.iat ?? 0);
    if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > BOT_TOKEN_TTL_MS) {
      return { ok: false, error: 'Security check expired. Please refresh the form.' };
    }
    if (ageMs < minDelayMs) {
      return { ok: false, error: 'Submission rejected by automated bot speed check.' };
    }
    const nonce = typeof parsed.nonce === 'string' && parsed.nonce.length >= 8 ? parsed.nonce : payload.slice(0, 16);
    return { ok: true, nonce };
  } catch {
    return { ok: false, error: 'Invalid bot verification payload.' };
  }
}

export async function verifyBotAndCsrf(params: {
  req: NextRequest;
  honeypot?: string | null;
  botToken?: string | null;
  turnstileToken?: string | null;
  requireBotToken?: boolean;
}): Promise<{ ok: true } | { ok: false; status: number; code: string; error: string }> {
  const { req, honeypot, botToken, turnstileToken, requireBotToken = true } = params;

  const ua = req.headers.get('user-agent');
  if (isKnownScannerUserAgent(ua)) {
    return {
      ok: false,
      status: 403,
      code: 'BOT_SCANNER_BLOCKED',
      error: 'Automated security scanner traffic is blocked.',
    };
  }

  const csrf = verifySameOriginRequest(req);
  if (!csrf.ok) {
    return {
      ok: false,
      status: 403,
      code: 'CSRF_BLOCKED',
      error: csrf.error,
    };
  }

  if (typeof honeypot === 'string' && honeypot.trim().length > 0) {
    return {
      ok: false,
      status: 403,
      code: 'BOT_HONEYPOT',
      error: 'Automated form submission rejected.',
    };
  }

  const isProd = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
  if (requireBotToken && isProd && !botToken?.trim()) {
    return {
      ok: false,
      status: 403,
      code: 'BOT_TOKEN_REQUIRED',
      error: 'Security check token missing. Please wait a second or refresh the page.',
    };
  }

  if (botToken) {
    const tokenRes = verifyBotChallengeToken(botToken);
    if (!tokenRes.ok) {
      return {
        ok: false,
        status: 403,
        code: 'BOT_CHALLENGE_FAILED',
        error: tokenRes.error,
      };
    }

    const reuseDecision = await checkDistributedRateLimit(`api:bot_nonce:${tokenRes.nonce}`, {
      name: 'bot_nonce',
      maxRequests: 6,
      windowSeconds: Math.floor(BOT_TOKEN_TTL_MS / 1000),
    });
    if (!reuseDecision.allowed) {
      return {
        ok: false,
        status: 403,
        code: 'BOT_CHALLENGE_REPLAYED',
        error: 'Security check expired. Please refresh the page and submit again.',
      };
    }
  }

  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (turnstileSecret) {
    if (!turnstileToken?.trim()) {
      return {
        ok: false,
        status: 403,
        code: 'TURNSTILE_REQUIRED',
        error: 'Bot verification challenge is required.',
      };
    }
    try {
      const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: turnstileSecret,
          response: turnstileToken.trim(),
        }),
        signal: AbortSignal.timeout(3000),
      });
      const json = (await verifyRes.json().catch(() => null)) as { success?: boolean } | null;
      if (!verifyRes.ok || !json?.success) {
        return {
          ok: false,
          status: 403,
          code: 'TURNSTILE_FAILED',
          error: 'Human verification failed. Please retry.',
        };
      }
    } catch {
      return {
        ok: false,
        status: 503,
        code: 'TURNSTILE_UNAVAILABLE',
        error: 'Human verification temporarily unavailable.',
      };
    }
  }

  return { ok: true };
}
