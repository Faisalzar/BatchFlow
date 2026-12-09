import { NextResponse } from 'next/server';
import { STUDENT_COOKIE_NAME } from '@/lib/student-session';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(STUDENT_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}
