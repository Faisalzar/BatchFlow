import { NextRequest, NextResponse } from 'next/server';
import {
  attachRateLimitHeaders,
  checkMemoryRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
  type RateLimitPolicy,
} from '@/lib/rate-limit';

function pickEdgePolicy(pathname: string): RateLimitPolicy | null {
  // Cron endpoint uses strict CRON_SECRET bearer authentication instead of IP throttling
  if (pathname.startsWith('/api/cron/')) return null;

  if (pathname.startsWith('/api/student/login')) return RATE_LIMIT_POLICIES.student_login;
  if (pathname.startsWith('/api/auth/forgot-password')) return RATE_LIMIT_POLICIES.forgot_password;
  if (pathname.startsWith('/api/auth/register')) return RATE_LIMIT_POLICIES.auth_register;
  if (pathname.startsWith('/api/contact')) return RATE_LIMIT_POLICIES.contact;
  if (pathname.startsWith('/api/inquiries')) return RATE_LIMIT_POLICIES.inquiries;
  if (pathname.startsWith('/api/tutor/join-staff') || pathname.startsWith('/api/tutor/staff')) {
    return RATE_LIMIT_POLICIES.staff_invite;
  }
  if (pathname.startsWith('/api/student/upload') || pathname.startsWith('/api/student/action')) {
    return RATE_LIMIT_POLICIES.student_upload;
  }
  if (pathname.startsWith('/api/push/')) return RATE_LIMIT_POLICIES.push;
  if (pathname.startsWith('/api/client-error')) return RATE_LIMIT_POLICIES.client_error;
  if (pathname.startsWith('/api/admin/')) return RATE_LIMIT_POLICIES.admin_alerts;
  if (pathname.startsWith('/api/health')) return RATE_LIMIT_POLICIES.health;
  return RATE_LIMIT_POLICIES.api_global;
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const policy = pickEdgePolicy(pathname);

  if (!policy) {
    return NextResponse.next();
  }

  const ip = getClientIp(req);
  const decision = checkMemoryRateLimit(`edge:${policy.name}:${ip}`, policy);

  if (!decision.allowed) {
    return createRateLimitResponse(decision);
  }

  const res = NextResponse.next();
  return attachRateLimitHeaders(res, decision);
}

export const config = {
  matcher: ['/api/:path*'],
};
