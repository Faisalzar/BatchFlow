import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { reportSystemError } from '@/lib/error-monitor';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { createUuid } from '@/lib/utils';

export const runtime = 'nodejs';

const InquiryPayloadSchema = z.object({
  tuitionId: z.string().trim().min(1, 'Missing class identifier.').max(100),
  contactName: z.string().trim().min(2, 'Please enter parent or student name.').max(120),
  phone: z.string().trim().min(10).max(20),
  studentName: z.string().trim().min(1, 'Please enter student name.').max(120),
  level: z.string().trim().min(1, 'Please select a batch / standard.').max(80),
  preferredSlot: z.string().trim().min(1).max(60),
  message: z.string().trim().max(1500).optional().default(''),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:inquiries:${ip}`,
    RATE_LIMIT_POLICIES.inquiries
  );
  if (!rl.allowed) {
    return createRateLimitResponse(
      rl,
      'Too many admission inquiries submitted. Please wait a few minutes before retrying.'
    );
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = InquiryPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, error: parsed.error.issues[0]?.message || 'Invalid inquiry fields.' },
          { status: 400 }
        ),
        rl
      );
    }

    const body = parsed.data;
    const phoneErr = getMobilePhoneError(body.phone, {
      required: true,
      label: 'WhatsApp / Phone number',
    });
    if (phoneErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
        rl
      );
    }

    const cleanPhone = sanitizePhoneInput(body.phone);
    const inquiryRow = {
      id: createUuid(),
      tuition_id: body.tuitionId,
      contact_name: body.contactName,
      phone: cleanPhone,
      student_name: body.studentName,
      level: body.level,
      preferred_slot: body.preferredSlot,
      message: body.message,
      status: 'new' as const,
      created_at: new Date().toISOString(),
    };

    if (!isSupabaseConfigured()) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: true, mode: 'local', inquiry: inquiryRow }, { status: 201 }),
        rl
      );
    }

    const client = getSupabaseAdminClient() || (await getSupabaseServerClient());
    if (!client) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: 'Database unavailable.' }, { status: 503 }),
        rl
      );
    }

    const { error } = await client.from('inquiries').insert(inquiryRow);
    if (error) {
      // Fallback to local if local-only class UUID was previewed
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: error.message }, { status: 400 }),
        rl
      );
    }

    return attachRateLimitHeaders(
      NextResponse.json({ ok: true, mode: 'supabase', inquiry: inquiryRow }, { status: 201 }),
      rl
    );
  } catch (err) {
    await reportSystemError({
      severity: 'error',
      source: 'api_route',
      route: '/api/inquiries',
      message: err instanceof Error ? err.message : 'Unexpected error submitting inquiry',
      stack: err instanceof Error ? err.stack : '',
    });
    return attachRateLimitHeaders(
      NextResponse.json(
        { ok: false, error: 'Unable to send admission inquiry right now.' },
        { status: 500 }
      ),
      rl
    );
  }
}
