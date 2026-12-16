import { NextRequest, NextResponse } from 'next/server';
import { isSecureCookieContext, STUDENT_COOKIE_NAME } from '@/lib/student-session';

export async function POST(req: NextRequest) {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(STUDENT_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureCookieContext(req),
    priority: 'high',
    path: '/',
    maxAge: 0,
  });
  return res;
}
