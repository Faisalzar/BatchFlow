import { NextRequest, NextResponse } from 'next/server';
import {
  attachRateLimitHeaders,
  checkMemoryRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
  type RateLimitPolicy,
} from '@/lib/rate-limit';

const SCANNER_UA_RE =
  /(sqlmap|nikto|nessus|masscan|zgrab|gobuster|dirbuster|nuclei|acunetix|wpscan|havij|ffuf|feroxbuster|metasploit|hydra)/i;

const BLOCKED_PROBE_PATH_RE =
  /^\/(\.env|\.git|wp-admin|wp-login|phpmyadmin|phpinfo|\.DS_Store|\.htaccess|xmlrpc\.php)/i;

function pickEdgePolicy(pathname: string): RateLimitPolicy | null {
  if (pathname.startsWith('/api/cron/')) return null;

  if (pathname.startsWith('/api/auth/login')) return RATE_LIMIT_POLICIES.auth_login;
  if (pathname.startsWith('/api/auth/passkey/')) return RATE_LIMIT_POLICIES.auth_login;
  if (pathname.startsWith('/api/auth/parent-passcode')) return RATE_LIMIT_POLICIES.auth_login;
  if (pathname.startsWith('/api/student/login')) return RATE_LIMIT_POLICIES.student_login;
  if (pathname.startsWith('/api/auth/forgot-password')) return RATE_LIMIT_POLICIES.forgot_password;
  if (pathname.startsWith('/api/auth/parent-reset-request')) return RATE_LIMIT_POLICIES.forgot_password;
  if (pathname.startsWith('/api/auth/verify-email')) return RATE_LIMIT_POLICIES.verify_email;
  if (pathname.startsWith('/api/auth/register')) return RATE_LIMIT_POLICIES.auth_register;
  if (pathname.startsWith('/api/auth/audit-event')) return RATE_LIMIT_POLICIES.client_error;
  if (pathname.startsWith('/api/contact')) return RATE_LIMIT_POLICIES.contact;
  if (pathname.startsWith('/api/inquiries')) return RATE_LIMIT_POLICIES.inquiries;
  if (
    pathname.startsWith('/api/tutor/join-staff') ||
    pathname.startsWith('/api/tutor/staff') ||
    pathname.startsWith('/api/tutor/parents')
  ) {
    return RATE_LIMIT_POLICIES.staff_invite;
  }
  if (pathname.startsWith('/api/student/upload') || pathname.startsWith('/api/student/action')) {
    return RATE_LIMIT_POLICIES.student_upload;
  }
  if (pathname.startsWith('/api/push/')) return RATE_LIMIT_POLICIES.push;
  if (pathname.startsWith('/api/client-error')) return RATE_LIMIT_POLICIES.client_error;
  if (pathname.startsWith('/api/admin/')) return RATE_LIMIT_POLICIES.admin_alerts;
  if (pathname.startsWith('/api/health') || pathname.startsWith('/api/bot-challenge')) {
    return RATE_LIMIT_POLICIES.health;
  }
  return RATE_LIMIT_POLICIES.api_global;
}

function isLocalHostname(hostHeader: string): boolean {
  const host = hostHeader.split(':')[0]?.toLowerCase() ?? '';
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function applyEdgeSecurityHeaders(res: NextResponse): NextResponse {
  res.headers.set('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.headers.set(
    'Permissions-Policy',
    'camera=(self), microphone=(self), geolocation=(), payment=(), usb=(), interest-cohort=()'
  );
  res.headers.set('X-DNS-Prefetch-Control', 'off');
  res.headers.set('X-Permitted-Cross-Domain-Policies', 'none');
  res.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  return res;
}

function isAllowedUpgradeHost(hostHeader: string): string | null {
  const bare = hostHeader.split(':')[0].trim().toLowerCase();
  if (!bare || isLocalHostname(bare)) return null;
  const configuredSite = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configuredSite) {
    try {
      const siteUrl = new URL(configuredSite);
      if (bare === siteUrl.hostname.toLowerCase()) {
        return siteUrl.host;
      }
    } catch {
      // ignore invalid env
    }
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app$/i.test(bare) || bare === 'batchflow-app.vercel.app') {
    return bare;
  }
  if (configuredSite) {
    try {
      return new URL(configuredSite).host;
    } catch {
      return null;
    }
  }
  return null;
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const rawHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim() || req.headers.get('host') || '';
  const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();

  // 1. Force HTTPS on trusted hosted domains without trusting arbitrary Host / X-Forwarded-Host headers
  if (proto === 'http' && rawHost && !isLocalHostname(rawHost)) {
    const safeHost = isAllowedUpgradeHost(rawHost);
    if (safeHost) {
      const httpsUrl = new URL(`https://${safeHost}${pathname}${search}`);
      return applyEdgeSecurityHeaders(NextResponse.redirect(httpsUrl, 308));
    }
  }

  // 2. Block common secret-file / CMS exploit scanners immediately
  if (BLOCKED_PROBE_PATH_RE.test(pathname)) {
    return applyEdgeSecurityHeaders(new NextResponse('Not Found', { status: 404 }));
  }

  // 3. Block known automated vulnerability scanner User-Agents
  const ua = req.headers.get('user-agent') || '';
  if (SCANNER_UA_RE.test(ua)) {
    return applyEdgeSecurityHeaders(
      NextResponse.json(
        { ok: false, code: 'BOT_BLOCKED', error: 'Automated scanner requests are not permitted.' },
        { status: 403 }
      )
    );
  }

  // 4. API Route Rate Limiting
  if (pathname.startsWith('/api/')) {
    const policy = pickEdgePolicy(pathname);
    if (!policy) {
      return applyEdgeSecurityHeaders(NextResponse.next());
    }

    const ip = getClientIp(req);
    const decision = checkMemoryRateLimit(`edge:${policy.name}:${ip}`, policy);

    if (!decision.allowed) {
      return applyEdgeSecurityHeaders(createRateLimitResponse(decision));
    }

    const res = NextResponse.next();
    return applyEdgeSecurityHeaders(attachRateLimitHeaders(res, decision));
  }

  return applyEdgeSecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
