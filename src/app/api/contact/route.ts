import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyBotAndCsrf } from '@/lib/bot-protection';
import { reportSystemError } from '@/lib/error-monitor';
import { getEmailProviderConfig, sendTransactionalEmail } from '@/lib/mailer';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import {
  attachRateLimitHeaders,
  checkDistributedRateLimit,
  createRateLimitResponse,
  getClientIp,
  RATE_LIMIT_POLICIES,
} from '@/lib/rate-limit';
import { escapeHtml, stripControlChars } from '@/lib/sanitize';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

const ContactPayloadSchema = z.object({
  name: z.string().trim().min(1, 'Please enter your full name.').max(120),
  phone: z.string().trim().min(1, 'Please enter your 10-digit WhatsApp / Mobile number.'),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  topic: z.string().trim().min(1).max(120),
  instituteName: z.string().trim().max(160).optional().default(''),
  message: z
    .string()
    .trim()
    .min(8, 'Please enter a short message (at least 8 characters).')
    .max(3000),
  honeypot: z.string().max(120).optional(),
  botToken: z.string().max(512).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

export async function GET() {
  const cfg = getEmailProviderConfig();
  return NextResponse.json({
    emailConfigured: cfg.emailConfigured,
  });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkDistributedRateLimit(
    `api:contact:${ip}`,
    RATE_LIMIT_POLICIES.contact
  );
  if (!rl.allowed) {
    return createRateLimitResponse(
      rl,
      'Too many contact messages sent from your connection. Please wait a few minutes.'
    );
  }

  try {
    const raw = await req.json().catch(() => null);
    const parsed = ContactPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return attachRateLimitHeaders(
        NextResponse.json(
          {
            ok: false,
            error: parsed.error.issues[0]?.message || 'Invalid contact inquiry fields.',
          },
          { status: 400 }
        ),
        rl
      );
    }

    const botCheck = await verifyBotAndCsrf({
      req,
      honeypot: parsed.data.honeypot,
      botToken: parsed.data.botToken,
      turnstileToken: parsed.data.turnstileToken,
    });
    if (!botCheck.ok) {
      return attachRateLimitHeaders(
        NextResponse.json(
          { ok: false, code: botCheck.code, error: botCheck.error },
          { status: botCheck.status }
        ),
        rl
      );
    }

    const name = stripControlChars(parsed.data.name);
    const email = parsed.data.email.trim().toLowerCase();
    const topic = stripControlChars(parsed.data.topic);
    const instituteName = stripControlChars(parsed.data.instituteName);
    const message = stripControlChars(parsed.data.message);
    const cleanPhone = sanitizePhoneInput(parsed.data.phone);
    const phoneErr = getMobilePhoneError(cleanPhone, {
      required: true,
      label: 'WhatsApp / Mobile number',
    });
    if (phoneErr) {
      return attachRateLimitHeaders(
        NextResponse.json({ ok: false, error: phoneErr }, { status: 400 }),
        rl
      );
    }

    const ticketId = `BF-MSG-${Math.floor(1000 + Math.random() * 9000)}`;
    const cfg = getEmailProviderConfig();

    const subject = `[BatchFlow Contact ${ticketId}] ${topic} — ${name}`;
    const plainBody = [
      `New BatchFlow Contact Inquiry (${ticketId})`,
      `-----------------------------------------`,
      `Name: ${name}`,
      `WhatsApp / Mobile: +91 ${cleanPhone}`,
      `Email: ${email}`,
      `Topic: ${topic}`,
      instituteName ? `Tuition / Institute: ${instituteName}` : null,
      ``,
      `Message:`,
      message,
      ``,
      `Reply to this email directly to respond to ${name}.`,
    ]
      .filter((line) => line !== null)
      .join('\n');

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #E4E4E7; border-radius: 14px; overflow: hidden; color: #09090B;">
        <div style="background: #09090B; color: #FFFFFF; padding: 18px 24px;">
          <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #93C5FD; font-weight: 700;">BatchFlow Contact Inquiry</div>
          <div style="font-size: 18px; font-weight: 700; margin-top: 4px;">${escapeHtml(topic)}</div>
          <div style="font-size: 12px; color: #D4D4D8; margin-top: 2px;">Ticket ${escapeHtml(ticketId)}</div>
        </div>
        <div style="padding: 20px 24px; background: #FFFFFF;">
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <tr><td style="padding: 6px 0; color: #52525B; width: 140px;"><strong>Sender</strong></td><td style="padding: 6px 0;">${escapeHtml(name)}</td></tr>
            <tr><td style="padding: 6px 0; color: #52525B;"><strong>WhatsApp / Mobile</strong></td><td style="padding: 6px 0;"><a href="https://wa.me/91${cleanPhone}" style="color: #16A34A; font-weight: 600; text-decoration: none;">+91 ${cleanPhone}</a></td></tr>
            <tr><td style="padding: 6px 0; color: #52525B;"><strong>Email</strong></td><td style="padding: 6px 0;"><a href="mailto:${escapeHtml(email)}" style="color: #1D4ED8; text-decoration: none;">${escapeHtml(email)}</a></td></tr>
            ${
              instituteName
                ? `<tr><td style="padding: 6px 0; color: #52525B;"><strong>Class / Institute</strong></td><td style="padding: 6px 0;">${escapeHtml(instituteName)}</td></tr>`
                : ''
            }
          </table>
          <div style="margin-top: 16px; padding: 14px 16px; background: #F9F9FB; border: 1px solid #E4E4E7; border-radius: 10px; font-size: 13px; line-height: 1.55; white-space: pre-wrap;">${escapeHtml(message)}</div>
        </div>
        <div style="padding: 12px 24px; background: #F9F9FB; border-top: 1px solid #E4E4E7; font-size: 11px; color: #52525B;">
          Hit Reply to email ${escapeHtml(name)} directly, or message +91 ${cleanPhone} on WhatsApp.
        </div>
      </div>
    `;

    const mailRes = await sendTransactionalEmail({
      to: cfg.receiverEmail,
      fromName: 'BatchFlow Contact',
      replyTo: `"${name.replace(/[\r\n"]/g, '')}" <${email}>`,
      subject,
      text: plainBody,
      html: htmlBody,
      enableWeb3FormsFallback: true,
      web3FormsFromName: `${name} via BatchFlow`,
      web3FormsEmail: email,
    });
    const emailDelivered = mailRes.delivered;

    let savedToDb = false;
    if (isSupabaseConfigured()) {
      try {
        const supabase = await getSupabaseServerClient();
        if (supabase) {
          const { error: dbError } = await supabase.from('contact_messages').insert({
            ticket_code: ticketId,
            name,
            phone: cleanPhone,
            email,
            topic,
            institute_name: instituteName,
            message,
            email_delivered: emailDelivered,
            status: 'new',
          });
          if (!dbError) {
            savedToDb = true;
          }
        }
      } catch {
        // Ignore if 003_contact_messages.sql has not been applied yet
      }
    }

    return attachRateLimitHeaders(
      NextResponse.json({
        ok: true,
        ticketId,
        emailDelivered,
        savedToDb,
        emailConfigured: cfg.emailConfigured,
      }),
      rl
    );
  } catch (err) {
    await reportSystemError({
      severity: 'error',
      source: 'api_route',
      route: '/api/contact',
      message: err instanceof Error ? err.message : 'Unable to process contact inquiry right now.',
      stack: err instanceof Error ? err.stack : '',
    });
    return NextResponse.json(
      { ok: false, error: 'Unable to process contact inquiry right now.' },
      { status: 500 }
    );
  }
}
