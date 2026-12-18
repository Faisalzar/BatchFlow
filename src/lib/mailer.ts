import nodemailer, { type Transporter } from 'nodemailer';

export interface EmailProviderConfig {
  receiverEmail: string;
  smtpUser: string;
  smtpPass: string;
  resendKey: string;
  web3formsKey: string;
  emailConfigured: boolean;
}

export function getEmailProviderConfig(): EmailProviderConfig {
  const receiverEmail =
    process.env.ALERT_EMAIL?.trim() ||
    process.env.CONTACT_RECEIVER_EMAIL?.trim() ||
    'zariwalafaisal@gmail.com';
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

export interface SendTransactionalEmailInput {
  to?: string;
  fromName?: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  enableWeb3FormsFallback?: boolean;
  web3FormsFromName?: string;
  web3FormsEmail?: string;
}

export interface SendTransactionalEmailResult {
  delivered: boolean;
  provider: 'smtp' | 'resend' | 'web3forms' | 'none';
  error: string | null;
}

const smtpPoolCache = new Map<string, Transporter>();

function getPooledTransporter(host: string, port: number, user: string, pass: string): Transporter {
  const key = `${host}:${port}:${user}:${pass.length}:${pass.slice(-4)}`;
  const existing = smtpPoolCache.get(key);
  if (existing) return existing;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    pool: true,
    maxConnections: 3,
    maxMessages: 50,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: { user, pass },
  });
  if (smtpPoolCache.size >= 4) smtpPoolCache.clear();
  smtpPoolCache.set(key, transporter);
  return transporter;
}

/** Shared server-side transactional mailer (Pooled SMTP primary, Resend fallback, optional Web3Forms). */
export async function sendTransactionalEmail(
  input: SendTransactionalEmailInput
): Promise<SendTransactionalEmailResult> {
  const cfg = getEmailProviderConfig();
  const toEmail = (input.to || cfg.receiverEmail).trim();
  const fromLabel = input.fromName?.trim() || 'BatchFlow';
  let error: string | null = null;

  if (cfg.smtpPass && cfg.smtpUser) {
    try {
      const port = Number(process.env.SMTP_PORT || 465);
      const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
      const transporter = getPooledTransporter(host, port, cfg.smtpUser, cfg.smtpPass);

      await transporter.sendMail({
        from: `"${fromLabel}" <${cfg.smtpUser}>`,
        to: toEmail,
        ...(input.replyTo ? { replyTo: input.replyTo } : {}),
        subject: input.subject,
        text: input.text,
        html: input.html,
      });

      return { delivered: true, provider: 'smtp', error: null };
    } catch (err) {
      error = err instanceof Error ? err.message : 'SMTP delivery failed.';
    }
  }

  if (cfg.resendKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL?.trim() || `${fromLabel} <onboarding@resend.dev>`,
          to: [toEmail],
          ...(input.replyTo ? { reply_to: input.replyTo } : {}),
          subject: input.subject,
          text: input.text,
          html: input.html,
        }),
      });

      if (res.ok) {
        return { delivered: true, provider: 'resend', error: null };
      }
      error = await res.text().catch(() => 'Resend API rejected request');
    } catch (err) {
      error = err instanceof Error ? err.message : 'Resend delivery failed.';
    }
  }

  if (input.enableWeb3FormsFallback && cfg.web3formsKey) {
    try {
      const res = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: cfg.web3formsKey,
          subject: input.subject,
          from_name: input.web3FormsFromName || fromLabel,
          email: input.web3FormsEmail || cfg.receiverEmail,
          message: input.text,
        }),
      });
      const json = (await res.json().catch(() => null)) as { success?: boolean } | null;
      if (res.ok && json?.success) {
        return { delivered: true, provider: 'web3forms', error: null };
      }
      error = 'Web3Forms rejected request.';
    } catch (err) {
      error = err instanceof Error ? err.message : 'Web3Forms delivery failed.';
    }
  }

  return { delivered: false, provider: 'none', error };
}
