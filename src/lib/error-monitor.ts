import crypto from 'node:crypto';
import * as webpush from 'web-push';
import { getEmailProviderConfig, sendTransactionalEmail } from '@/lib/mailer';
import { getSupabaseAdminClient } from '@/lib/supabase/server';

export type AlertSeverity = 'warning' | 'error' | 'critical';
export type AlertSource =
  | 'server_request'
  | 'client_error'
  | 'cron'
  | 'health_probe'
  | 'api_route';

export interface ReportErrorInput {
  severity?: AlertSeverity;
  source: AlertSource;
  route?: string;
  message: string;
  stack?: string;
  context?: Record<string, unknown>;
  forceNotify?: boolean;
}

export interface IncidentAlertRecord {
  id: string;
  fingerprint: string;
  severity: AlertSeverity;
  source: AlertSource;
  route: string;
  message: string;
  stack: string;
  context: Record<string, unknown>;
  occurrences: number;
  resolved: boolean;
  last_notified_at: string | null;
  last_seen_at: string;
  created_at: string;
}

export interface ReportErrorResult {
  alertId: string;
  fingerprint: string;
  notified: boolean;
  skippedCooldown: boolean;
  occurrences: number;
  channels: {
    db: boolean;
    email: boolean;
    push: number;
    webhook: boolean;
  };
}

const COOLDOWN_MS = 5 * 60 * 1000;
const MAX_LOCAL_INCIDENTS = 50;
const localIncidents = new Map<string, IncidentAlertRecord>();
const lastNotifiedByFingerprint = new Map<string, number>();

function redactSensitiveText(raw: string): string {
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/(sb_secret_|sk_live_|re_|eyJhbGci)[A-Za-z0-9._-]+/g, '[REDACTED_TOKEN]')
    .trim();
}

function sanitizeContext(ctx?: Record<string, unknown>): Record<string, unknown> {
  if (!ctx || typeof ctx !== 'object') return {};
  const clean: Record<string, unknown> = {};
  const blockedKeys = new Set([
    'password',
    'newpassword',
    'pin',
    'token',
    'secret',
    'authorization',
    'cookie',
    'service_role',
  ]);
  for (const [k, v] of Object.entries(ctx).slice(0, 16)) {
    if (blockedKeys.has(k.toLowerCase())) {
      clean[k] = '[REDACTED]';
    } else if (typeof v === 'string') {
      clean[k] = redactSensitiveText(v).slice(0, 400);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      clean[k] = v;
    } else {
      clean[k] = String(v).slice(0, 200);
    }
  }
  return clean;
}

function computeFingerprint(source: string, route: string, message: string): string {
  const normalizedMsg = redactSensitiveText(message)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/\b\d{4,}\b/g, '<num>')
    .slice(0, 180);
  return crypto
    .createHash('sha256')
    .update(`${source}|${route}|${normalizedMsg}`)
    .digest('hex')
    .slice(0, 24);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function upsertLocalIncident(params: {
  fingerprint: string;
  severity: AlertSeverity;
  source: AlertSource;
  route: string;
  message: string;
  stack: string;
  context: Record<string, unknown>;
  forceNotify?: boolean;
}): { record: IncidentAlertRecord; shouldNotify: boolean } {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const existing = localIncidents.get(params.fingerprint);
  const lastNotified = lastNotifiedByFingerprint.get(params.fingerprint) ?? 0;
  const shouldNotify = Boolean(params.forceNotify) || nowMs - lastNotified >= COOLDOWN_MS;

  if (shouldNotify) {
    lastNotifiedByFingerprint.set(params.fingerprint, nowMs);
  }

  const updated: IncidentAlertRecord = existing
    ? {
        ...existing,
        severity: params.severity === 'critical' ? 'critical' : existing.severity,
        message: params.message,
        stack: params.stack || existing.stack,
        context: params.context,
        occurrences: existing.occurrences + 1,
        resolved: false,
        last_seen_at: nowIso,
        last_notified_at: shouldNotify ? nowIso : existing.last_notified_at,
      }
    : {
        id: crypto.randomUUID(),
        fingerprint: params.fingerprint,
        severity: params.severity,
        source: params.source,
        route: params.route,
        message: params.message,
        stack: params.stack,
        context: params.context,
        occurrences: 1,
        resolved: false,
        last_seen_at: nowIso,
        last_notified_at: shouldNotify ? nowIso : null,
        created_at: nowIso,
      };

  localIncidents.delete(params.fingerprint);
  localIncidents.set(params.fingerprint, updated);
  while (localIncidents.size > MAX_LOCAL_INCIDENTS) {
    const oldest = localIncidents.keys().next().value;
    if (!oldest) break;
    localIncidents.delete(oldest);
  }

  return { record: updated, shouldNotify };
}

export function getLocalIncidentAlerts(): IncidentAlertRecord[] {
  return Array.from(localIncidents.values()).sort(
    (a, b) => new Date(b.last_seen_at).getTime() - new Date(a.last_seen_at).getTime()
  );
}

export function resolveLocalIncidentAlert(id: string): boolean {
  for (const [fp, item] of localIncidents.entries()) {
    if (item.id === id || fp === id) {
      localIncidents.set(fp, { ...item, resolved: true });
      return true;
    }
  }
  return false;
}

/**
 * Proactive founder breakage monitor.
 * Records error in DB + local ring buffer, deduplicates alert storms (5m cooldown per fingerprint),
 * and alerts founder via Email, Super Admin Web Push, and optional ALERT_WEBHOOK_URL.
 */
export async function reportSystemError(input: ReportErrorInput): Promise<ReportErrorResult> {
  const severity: AlertSeverity = input.severity ?? 'critical';
  const source: AlertSource = input.source;
  const route = (input.route || '/').slice(0, 180);
  const message = redactSensitiveText(input.message || 'Unhandled application error').slice(0, 2000);
  const stack = redactSensitiveText(input.stack || '').slice(0, 4000);
  const context = sanitizeContext(input.context);
  const fingerprint = computeFingerprint(source, route, message);

  const localRes = upsertLocalIncident({
    fingerprint,
    severity,
    source,
    route,
    message,
    stack,
    context,
    forceNotify: input.forceNotify,
  });

  let alertId = localRes.record.id;
  let shouldNotify = localRes.shouldNotify;
  let occurrences = localRes.record.occurrences;
  let dbSaved = false;

  const admin = getSupabaseAdminClient();
  if (admin) {
    try {
      const { data, error } = await admin.rpc('record_system_error_alert', {
        p_fingerprint: fingerprint,
        p_severity: severity,
        p_source: source,
        p_route: route,
        p_message: message,
        p_stack: stack,
        p_context: context,
        p_cooldown_seconds: Math.round(COOLDOWN_MS / 1000),
      });
      const row = Array.isArray(data) ? data[0] : null;
      if (!error && row) {
        dbSaved = true;
        alertId = row.alert_id || alertId;
        occurrences = row.total_occurrences ?? occurrences;
        shouldNotify = Boolean(input.forceNotify) || Boolean(row.should_notify);
      }
    } catch {
      // Migration 014 may not be applied yet; continue gracefully with local alert + notifications
    }
  }

  let emailSent = false;
  let pushSent = 0;
  let webhookSent = false;

  if (shouldNotify) {
    const siteUrl =
      process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://batchflow-app.vercel.app';
    const timestamp = new Date().toISOString();
    const sevBadge = severity.toUpperCase();
    const cfg = getEmailProviderConfig();

    const textBody = [
      `BATCHFLOW INCIDENT ALERT [${sevBadge}]`,
      `-----------------------------------------`,
      `Source: ${source}`,
      `Route: ${route}`,
      `Message: ${message}`,
      `Occurrences: ${occurrences}`,
      `Fingerprint: ${fingerprint}`,
      `Time: ${timestamp}`,
      Object.keys(context).length ? `Context: ${JSON.stringify(context)}` : null,
      stack ? `\nStack:\n${stack.slice(0, 1500)}` : null,
      `\nInspect in Admin Console: ${siteUrl}/admin`,
    ]
      .filter((line) => line !== null)
      .join('\n');

    const htmlBody = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #FECDD3; border-radius: 14px; overflow: hidden; color: #1B0D11;">
        <div style="background: ${severity === 'critical' ? '#BE123C' : '#B45309'}; color: #FFFFFF; padding: 18px 24px;">
          <div style="font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; font-weight: 700;">BatchFlow Real-Time Incident Alert · ${escapeHtml(sevBadge)}</div>
          <div style="font-size: 17px; font-weight: 700; margin-top: 4px;">${escapeHtml(route)} (${escapeHtml(source)})</div>
        </div>
        <div style="padding: 20px 24px; background: #FFFFFF;">
          <p style="font-size: 14px; font-weight: 600; color: #1B0D11; margin: 0 0 12px;">${escapeHtml(message)}</p>
          <table style="width: 100%; border-collapse: collapse; font-size: 12px; color: #5E454C;">
            <tr><td style="padding: 4px 0; width: 130px;"><strong>Occurrences</strong></td><td>${occurrences}</td></tr>
            <tr><td style="padding: 4px 0;"><strong>Fingerprint</strong></td><td style="font-family: monospace;">${escapeHtml(fingerprint)}</td></tr>
            <tr><td style="padding: 4px 0;"><strong>Timestamp</strong></td><td>${escapeHtml(timestamp)}</td></tr>
          </table>
          ${
            stack
              ? `<pre style="margin-top: 14px; padding: 12px; background: #FAF5F5; border: 1px solid #ECE0E3; border-radius: 8px; font-size: 11px; overflow-x: auto; white-space: pre-wrap; color: #1B0D11;">${escapeHtml(stack.slice(0, 1500))}</pre>`
              : ''
          }
          <div style="margin-top: 18px;">
            <a href="${escapeHtml(siteUrl)}/admin" style="display: inline-block; background: #BE123C; color: #FFFFFF; padding: 10px 16px; border-radius: 8px; text-decoration: none; font-size: 13px; font-weight: 600;">Open BatchFlow Admin Console</a>
          </div>
        </div>
      </div>
    `;

    const jobs: Promise<void>[] = [];

    if (cfg.emailConfigured) {
      jobs.push(
        sendTransactionalEmail({
          to: cfg.receiverEmail,
          fromName: 'BatchFlow Alert Monitor',
          subject: `[BatchFlow ${sevBadge}] Breakage on ${route}: ${message.slice(0, 64)}`,
          text: textBody,
          html: htmlBody,
        }).then((res) => {
          emailSent = res.delivered;
        })
      );
    }

    const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '').trim();
    const privateKey = (process.env.VAPID_PRIVATE_KEY ?? '').trim();
    const subject =
      (process.env.VAPID_SUBJECT ?? '').trim() || `mailto:${cfg.receiverEmail}`;

    if (admin && publicKey && privateKey) {
      jobs.push(
        (async () => {
          try {
            const { data: subs } = await admin
              .from('push_subscriptions')
              .select('endpoint, p256dh, auth_key')
              .eq('role', 'super_admin')
              .limit(10);
            if (!subs?.length) return;
            webpush.setVapidDetails(subject, publicKey, privateKey);
            const payload = JSON.stringify({
              title: `[${sevBadge}] Breakage: ${route}`,
              body: message.slice(0, 160),
              url: '/admin',
              isImportant: true,
              tag: `batchflow-alert-${fingerprint}`,
            });
            const pushRes = await Promise.allSettled(
              subs.map((sub) =>
                webpush.sendNotification(
                  {
                    endpoint: sub.endpoint as string,
                    keys: { p256dh: sub.p256dh as string, auth: sub.auth_key as string },
                  },
                  payload
                )
              )
            );
            pushSent = pushRes.filter((r) => r.status === 'fulfilled').length;
          } catch {
            // Non-blocking
          }
        })()
      );
    }

    const webhookUrl = (process.env.ALERT_WEBHOOK_URL ?? '').trim();
    if (webhookUrl) {
      const headline = `*[BatchFlow ${sevBadge}]* ${source} on \`${route}\`: ${message.slice(0, 260)} (x${occurrences})`;
      jobs.push(
        fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: headline,
            content: headline,
            severity,
            source,
            route,
            message,
            occurrences,
            fingerprint,
            timestamp,
          }),
          signal: AbortSignal.timeout(4000),
        })
          .then((res) => {
            webhookSent = res.ok;
          })
          .catch(() => {
            webhookSent = false;
          })
      );
    }

    await Promise.allSettled(jobs);
  }

  return {
    alertId,
    fingerprint,
    notified: shouldNotify,
    skippedCooldown: !shouldNotify,
    occurrences,
    channels: {
      db: dbSaved,
      email: emailSent,
      push: pushSent,
      webhook: webhookSent,
    },
  };
}
