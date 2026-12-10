import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';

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
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getEmailProviderConfig() {
  const receiverEmail =
    process.env.CONTACT_RECEIVER_EMAIL?.trim() || 'zariwalafaisal@gmail.com';
  const smtpPass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').trim();
  const smtpUser = (
    process.env.SMTP_USER ||
    process.env.GMAIL_USER ||
    receiverEmail
  ).trim();
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const web3formsKey = (process.env.WEB3FORMS_ACCESS_KEY || '').trim();

  return {
    receiverEmail,
    smtpUser,
    smtpPass,
    resendKey,
    web3formsKey,
    emailConfigured: Boolean((smtpPass && smtpUser) || resendKey || web3formsKey),
  };
}

export async function GET() {
  const cfg = getEmailProviderConfig();
  return NextResponse.json({
    emailConfigured: cfg.emailConfigured,
    recipientEmail: cfg.receiverEmail,
  });
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.json().catch(() => null);
    const parsed = ContactPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          error: parsed.error.issues[0]?.message || 'Invalid contact inquiry fields.',
        },
        { status: 400 }
      );
    }

    const { name, email, topic, instituteName, message } = parsed.data;
    const cleanPhone = sanitizePhoneInput(parsed.data.phone);
    const phoneErr = getMobilePhoneError(cleanPhone, {
      required: true,
      label: 'WhatsApp / Mobile number',
    });
    if (phoneErr) {
      return NextResponse.json({ ok: false, error: phoneErr }, { status: 400 });
    }

    const ticketId = `BF-MSG-${Math.floor(1000 + Math.random() * 9000)}`;
    const cfg = getEmailProviderConfig();

    let emailDelivered = false;
    let deliveryProvider: 'smtp' | 'resend' | 'web3forms' | 'none' = 'none';
    let emailError: string | null = null;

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

    // 1. Gmail / SMTP via Nodemailer
    if (cfg.smtpPass && cfg.smtpUser) {
      try {
        const port = Number(process.env.SMTP_PORT || 465);
        const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
        const transporter = nodemailer.createTransport({
          host,
          port,
          secure: port === 465,
          auth: {
            user: cfg.smtpUser,
            pass: cfg.smtpPass,
          },
        });

        await transporter.sendMail({
          from: `"BatchFlow Contact" <${cfg.smtpUser}>`,
          to: cfg.receiverEmail,
          replyTo: `"${name}" <${email}>`,
          subject,
          text: plainBody,
          html: htmlBody,
        });

        emailDelivered = true;
        deliveryProvider = 'smtp';
      } catch (err) {
        emailError = err instanceof Error ? err.message : 'SMTP delivery failed.';
      }
    }

    // 2. Resend fallback (if configured and SMTP didn't deliver)
    if (!emailDelivered && cfg.resendKey) {
      try {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL?.trim() || 'BatchFlow Contact <onboarding@resend.dev>',
            to: [cfg.receiverEmail],
            reply_to: email,
            subject,
            text: plainBody,
            html: htmlBody,
          }),
        });
        if (res.ok) {
          emailDelivered = true;
          deliveryProvider = 'resend';
        } else {
          const errText = await res.text().catch(() => 'Resend API rejected request');
          emailError = errText;
        }
      } catch (err) {
        emailError = err instanceof Error ? err.message : 'Resend delivery failed.';
      }
    }

    // 3. Web3Forms fallback (if configured)
    if (!emailDelivered && cfg.web3formsKey) {
      try {
        const res = await fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            access_key: cfg.web3formsKey,
            subject,
            from_name: `${name} via BatchFlow`,
            email,
            message: plainBody,
          }),
        });
        const json = (await res.json().catch(() => null)) as { success?: boolean } | null;
        if (res.ok && json?.success) {
          emailDelivered = true;
          deliveryProvider = 'web3forms';
        } else {
          emailError = 'Web3Forms rejected request.';
        }
      } catch (err) {
        emailError = err instanceof Error ? err.message : 'Web3Forms delivery failed.';
      }
    }

    // 4. Persist inquiry cleanly in Supabase contact_messages table (viewable in /admin)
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

    return NextResponse.json({
      ok: true,
      ticketId,
      emailDelivered,
      savedToDb,
      deliveryProvider,
      recipientEmail: cfg.receiverEmail,
      emailConfigured: cfg.emailConfigured,
      ...(emailError ? { emailError } : {}),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to process contact inquiry right now.' },
      { status: 500 }
    );
  }
}
