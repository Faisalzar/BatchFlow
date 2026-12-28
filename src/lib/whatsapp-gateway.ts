import { normalizeIndianPhone } from '@/lib/whatsapp';

export type WhatsAppGatewayProvider = 'openwa' | 'meta_cloud';
export type WhatsAppGatewayPreference = 'auto' | 'openwa' | 'meta' | 'disabled';

export interface WhatsAppGatewayConfig {
  preference: WhatsAppGatewayPreference;
  openwaBaseUrl: string;
  openwaApiKey: string;
  openwaSessionId: string;
  openwaConfigured: boolean;
  metaToken: string;
  metaPhoneId: string;
  metaApiVersion: string;
  metaOtpTemplateName: string;
  metaOtpTemplateLang: string;
  metaConfigured: boolean;
}

export interface WhatsAppGatewayStatus {
  configured: boolean;
  preference: WhatsAppGatewayPreference;
  activeProvider: WhatsAppGatewayProvider | null;
  openwaConfigured: boolean;
  metaConfigured: boolean;
  sessionId: string | null;
}

export interface SendWhatsAppOtpInput {
  phone10: string;
  otpCode: string;
  purpose?: 'password_reset' | 'tutor_signup_verify' | 'login_verify';
  accountLabel?: string;
}

export interface SendWhatsAppOtpResult {
  delivered: boolean;
  provider: WhatsAppGatewayProvider | 'none';
  messageId: string | null;
  error: string | null;
  unregisteredNumber?: boolean;
}

/**
 * Strips trailing `/api` or `/` and enforces HTTP/HTTPS protocol on gateway base URLs.
 */
export function normalizeOpenWaBaseUrl(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    let cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (cleanPath.endsWith('/api')) {
      cleanPath = cleanPath.slice(0, -4);
    }
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function maskIndianPhone(phone?: string | null): string {
  const digits = normalizeIndianPhone(phone);
  if (!digits) return '+91 ******';
  const last4 = digits.slice(-4);
  return `+91 ******${last4}`;
}

export function toOpenWaChatId(phone?: string | null): string {
  const e164Digits = normalizeIndianPhone(phone);
  if (!e164Digits || e164Digits.length < 10 || e164Digits.length > 15) {
    return '';
  }
  return `${e164Digits}@c.us`;
}

export function formatWhatsAppOtpText(input: {
  otpCode: string;
  purpose?: 'password_reset' | 'tutor_signup_verify' | 'login_verify';
  accountLabel?: string;
}): string {
  const label = input.accountLabel?.trim() || 'BatchFlow';
  const actionLine =
    input.purpose === 'password_reset'
      ? `Your *${label}* password reset OTP is:`
      : `Your *${label}* verification code is:`;

  return [
    `🔐 *BatchFlow Verification Code*`,
    ``,
    actionLine,
    `*${input.otpCode}*`,
    ``,
    `Valid for 10 minutes. Never share this code with anyone.`,
  ].join('\n');
}

export function getWhatsAppGatewayConfig(
  env: Record<string, string | undefined> = process.env
): WhatsAppGatewayConfig {
  const rawPref = (env.WHATSAPP_GATEWAY_PROVIDER ?? 'auto').trim().toLowerCase();
  const preference: WhatsAppGatewayPreference =
    rawPref === 'openwa' || rawPref === 'meta' || rawPref === 'disabled'
      ? rawPref
      : 'auto';

  const openwaBaseUrl = normalizeOpenWaBaseUrl(env.OPENWA_BASE_URL);
  const openwaApiKey = (env.OPENWA_API_KEY ?? '').trim();
  const openwaSessionId = (env.OPENWA_SESSION_ID ?? 'default').trim() || 'default';
  const openwaConfigured = Boolean(openwaBaseUrl && openwaApiKey);

  const metaToken = (env.META_WHATSAPP_TOKEN || env.META_ACCESS_TOKEN || '').trim();
  const metaPhoneId = (env.META_WHATSAPP_PHONE_ID || env.META_PHONE_NUMBER_ID || '').trim();
  const rawVersion = (env.META_API_VERSION ?? 'v21.0').trim();
  const metaApiVersion = /^v\d+\.\d+$/.test(rawVersion) ? rawVersion : 'v21.0';
  const metaOtpTemplateName = (env.META_OTP_TEMPLATE_NAME ?? '').trim();
  const metaOtpTemplateLang = (env.META_OTP_TEMPLATE_LANG ?? 'en').trim() || 'en';
  const metaConfigured = Boolean(metaToken && metaPhoneId);

  return {
    preference,
    openwaBaseUrl,
    openwaApiKey,
    openwaSessionId,
    openwaConfigured,
    metaToken,
    metaPhoneId,
    metaApiVersion,
    metaOtpTemplateName,
    metaOtpTemplateLang,
    metaConfigured,
  };
}

export function getWhatsAppGatewayStatus(
  env: Record<string, string | undefined> = process.env
): WhatsAppGatewayStatus {
  const cfg = getWhatsAppGatewayConfig(env);
  if (cfg.preference === 'disabled') {
    return {
      configured: false,
      preference: cfg.preference,
      activeProvider: null,
      openwaConfigured: cfg.openwaConfigured,
      metaConfigured: cfg.metaConfigured,
      sessionId: null,
    };
  }

  let activeProvider: WhatsAppGatewayProvider | null = null;
  if (cfg.preference === 'meta') {
    activeProvider = cfg.metaConfigured ? 'meta_cloud' : null;
  } else if (cfg.preference === 'openwa') {
    activeProvider = cfg.openwaConfigured ? 'openwa' : null;
  } else {
    activeProvider = cfg.openwaConfigured
      ? 'openwa'
      : cfg.metaConfigured
        ? 'meta_cloud'
        : null;
  }

  return {
    configured: Boolean(activeProvider),
    preference: cfg.preference,
    activeProvider,
    openwaConfigured: cfg.openwaConfigured,
    metaConfigured: cfg.metaConfigured,
    sessionId: activeProvider === 'openwa' ? cfg.openwaSessionId : null,
  };
}

const OPENWA_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const openWaSessionIdCache = new Map<string, { resolvedId: string; expiresAt: number }>();

/**
 * Resolves human-friendly OpenWA session names (like `default`) to the UUID expected by
 * `/api/sessions/{sessionId}/messages/send-text`, with a short 60s cache.
 */
export function pickOpenWaSessionIdFromList(
  rows: Array<{ id?: string; name?: string; status?: string }> | null | undefined,
  configuredId: string
): string | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const wanted = configuredId.trim().toLowerCase();
  const matched =
    rows.find((r) => typeof r.id === 'string' && r.id.toLowerCase() === wanted) ??
    rows.find(
      (r) =>
        typeof r.name === 'string' &&
        r.name.trim().toLowerCase() === wanted &&
        r.status === 'ready'
    ) ??
    rows.find((r) => typeof r.name === 'string' && r.name.trim().toLowerCase() === wanted) ??
    (wanted === 'default' ? rows.find((r) => r.status === 'ready') ?? rows[0] : undefined);
  return typeof matched?.id === 'string' && matched.id ? matched.id : null;
}

async function resolveOpenWaSessionId(
  cfg: WhatsAppGatewayConfig,
  bypassCache = false
): Promise<string> {
  if (OPENWA_UUID_RE.test(cfg.openwaSessionId)) {
    return cfg.openwaSessionId;
  }

  const cacheKey = `${cfg.openwaBaseUrl}|${cfg.openwaSessionId}`;
  const cached = !bypassCache ? openWaSessionIdCache.get(cacheKey) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.resolvedId;
  }

  try {
    const res = await fetch(`${cfg.openwaBaseUrl}/api/sessions`, {
      method: 'GET',
      headers: { 'X-API-Key': cfg.openwaApiKey },
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const rows = (await res.json().catch(() => null)) as Array<{
        id?: string;
        name?: string;
        status?: string;
      }> | null;
      const picked = pickOpenWaSessionIdFromList(rows, cfg.openwaSessionId);
      if (picked) {
        openWaSessionIdCache.set(cacheKey, {
          resolvedId: picked,
          expiresAt: Date.now() + 60_000,
        });
        return picked;
      }
    }
  } catch {
    // Fall back to configured ID if discovery temporarily fails
  }

  return cfg.openwaSessionId;
}

async function postOpenWaSendText(
  cfg: WhatsAppGatewayConfig,
  sessionId: string,
  chatId: string,
  text: string
): Promise<{ status: number; ok: boolean; data: { messageId?: string; message?: string; error?: string } | null }> {
  const endpoint = `${cfg.openwaBaseUrl}/api/sessions/${encodeURIComponent(sessionId)}/messages/send-text`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': cfg.openwaApiKey,
    },
    body: JSON.stringify({
      chatId,
      text,
      linkPreview: false,
    }),
    signal: AbortSignal.timeout(8000),
  });

  const data = (await res.json().catch(() => null)) as {
    messageId?: string;
    message?: string;
    error?: string;
  } | null;

  return { status: res.status, ok: res.ok, data };
}

async function sendWhatsAppViaOpenWA(
  cfg: WhatsAppGatewayConfig,
  chatId: string,
  text: string
): Promise<SendWhatsAppOtpResult> {
  try {
    let targetSessionId = await resolveOpenWaSessionId(cfg);
    let response = await postOpenWaSendText(cfg, targetSessionId, chatId, text);

    if (response.status === 404 && !OPENWA_UUID_RE.test(cfg.openwaSessionId)) {
      const refreshedId = await resolveOpenWaSessionId(cfg, true);
      if (refreshedId && refreshedId !== targetSessionId) {
        targetSessionId = refreshedId;
        response = await postOpenWaSendText(cfg, targetSessionId, chatId, text);
      }
    }

    if (response.ok) {
      return {
        delivered: true,
        provider: 'openwa',
        messageId: typeof response.data?.messageId === 'string' ? response.data.messageId : null,
        error: null,
      };
    }

    const rawErr =
      response.data?.message || response.data?.error || `OpenWA HTTP ${response.status}`;
    return {
      delivered: false,
      provider: 'openwa',
      messageId: null,
      error: rawErr,
      unregisteredNumber: response.status === 400,
    };
  } catch (err) {
    return {
      delivered: false,
      provider: 'openwa',
      messageId: null,
      error: err instanceof Error ? err.message : 'OpenWA gateway unreachable',
    };
  }
}

async function sendWhatsAppViaMetaCloud(
  cfg: WhatsAppGatewayConfig,
  e164Digits: string,
  otpCode: string,
  text: string
): Promise<SendWhatsAppOtpResult> {
  const endpoint = `https://graph.facebook.com/${cfg.metaApiVersion}/${encodeURIComponent(cfg.metaPhoneId)}/messages`;

  const payload = cfg.metaOtpTemplateName
    ? {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: e164Digits,
        type: 'template',
        template: {
          name: cfg.metaOtpTemplateName,
          language: { code: cfg.metaOtpTemplateLang },
          components: [
            {
              type: 'body',
              parameters: [{ type: 'text', text: otpCode }],
            },
            {
              type: 'button',
              sub_type: 'url',
              index: '0',
              parameters: [{ type: 'text', text: otpCode }],
            },
          ],
        },
      }
    : {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: e164Digits,
        type: 'text',
        text: {
          preview_url: false,
          body: text,
        },
      };

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.metaToken}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });

    const data = (await res.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    } | null;

    if (res.ok) {
      return {
        delivered: true,
        provider: 'meta_cloud',
        messageId: data?.messages?.[0]?.id ?? null,
        error: null,
      };
    }

    return {
      delivered: false,
      provider: 'meta_cloud',
      messageId: null,
      error: data?.error?.message || `Meta Cloud API HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      delivered: false,
      provider: 'meta_cloud',
      messageId: null,
      error: err instanceof Error ? err.message : 'Meta Cloud API request failed',
    };
  }
}

/**
 * Dispatches a 6-digit OTP over WhatsApp via OpenWA (self-hosted REST gateway)
 * or Meta's official WhatsApp Cloud API depending on environment configuration.
 */
export async function sendWhatsAppOtp(
  input: SendWhatsAppOtpInput
): Promise<SendWhatsAppOtpResult> {
  const cfg = getWhatsAppGatewayConfig();
  if (cfg.preference === 'disabled') {
    return {
      delivered: false,
      provider: 'none',
      messageId: null,
      error: 'WhatsApp gateway is disabled.',
    };
  }

  const e164Digits = normalizeIndianPhone(input.phone10);
  const chatId = toOpenWaChatId(input.phone10);
  if (!e164Digits || !chatId) {
    return {
      delivered: false,
      provider: 'none',
      messageId: null,
      error: 'Invalid 10-digit WhatsApp mobile number.',
    };
  }

  const text = formatWhatsAppOtpText({
    otpCode: input.otpCode,
    purpose: input.purpose,
    accountLabel: input.accountLabel,
  });

  const tryOpenWa =
    (cfg.preference === 'auto' || cfg.preference === 'openwa') && cfg.openwaConfigured;
  const tryMeta =
    (cfg.preference === 'auto' || cfg.preference === 'meta') && cfg.metaConfigured;

  if (!tryOpenWa && !tryMeta) {
    return {
      delivered: false,
      provider: 'none',
      messageId: null,
      error: 'No WhatsApp gateway configured (set OPENWA_BASE_URL + OPENWA_API_KEY or Meta Cloud tokens).',
    };
  }

  let lastResult: SendWhatsAppOtpResult = {
    delivered: false,
    provider: 'none',
    messageId: null,
    error: 'WhatsApp delivery did not complete.',
  };

  if (tryOpenWa) {
    lastResult = await sendWhatsAppViaOpenWA(cfg, chatId, text);
    if (lastResult.delivered) return lastResult;
  }

  if (tryMeta) {
    const metaResult = await sendWhatsAppViaMetaCloud(cfg, e164Digits, input.otpCode, text);
    if (metaResult.delivered) return metaResult;
    lastResult = metaResult;
  }

  return lastResult;
}
