import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';
import { getClientIp } from '@/lib/rate-limit';
import { stripControlChars } from '@/lib/sanitize';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import type { SecurityAuditLog } from '@/types/database';

export type SecurityAuditSeverity = 'info' | 'warning' | 'alert';

export interface RecordSecurityAuditInput {
  eventType: string;
  severity?: SecurityAuditSeverity;
  actorRole?: string;
  actorId?: string | null;
  actorName?: string | null;
  actorIdentifier?: string | null;
  tuitionId?: string | null;
  tuitionName?: string | null;
  portal?: string | null;
  details?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const MAX_LOCAL_AUDIT_LOGS = 500;

declare global {
  var __batchflowSecurityAuditLogs: SecurityAuditLog[] | undefined;
}

function getLocalAuditStore(): SecurityAuditLog[] {
  if (!globalThis.__batchflowSecurityAuditLogs) {
    globalThis.__batchflowSecurityAuditLogs = [];
  }
  return globalThis.__batchflowSecurityAuditLogs;
}

export function extractAuditRequestMeta(req?: NextRequest | null): {
  ipAddress: string;
  userAgent: string;
} {
  if (!req) {
    return { ipAddress: '', userAgent: '' };
  }
  const ipAddress = getClientIp(req);
  const rawUa = req.headers.get('user-agent') || '';
  const userAgent = stripControlChars(rawUa).trim().slice(0, 220);
  return { ipAddress, userAgent };
}

/**
 * Records an immutable security/auth audit event for Super Admin review.
 * Never throws so authentication or enrollment never breaks if logging hits a transient issue.
 */
export async function recordSecurityAuditLog(
  input: RecordSecurityAuditInput,
  req?: NextRequest | null
): Promise<void> {
  try {
    const reqMeta = extractAuditRequestMeta(req);
    const nowIso = new Date().toISOString();
    const record: SecurityAuditLog = {
      id: crypto.randomUUID(),
      event_type: stripControlChars(input.eventType).trim().slice(0, 80) || 'unknown_event',
      severity: input.severity ?? 'info',
      actor_role: stripControlChars(input.actorRole || 'unknown').trim().slice(0, 40),
      actor_id: input.actorId || null,
      actor_name: stripControlChars(input.actorName || '').trim().slice(0, 120),
      actor_identifier: stripControlChars(input.actorIdentifier || '').trim().slice(0, 160),
      tuition_id: input.tuitionId || null,
      tuition_name: stripControlChars(input.tuitionName || '').trim().slice(0, 160),
      portal: stripControlChars(input.portal || '').trim().slice(0, 32),
      details: stripControlChars(input.details || '').trim().slice(0, 500),
      ip_address: stripControlChars(input.ipAddress || reqMeta.ipAddress).trim().slice(0, 64),
      user_agent: stripControlChars(input.userAgent || reqMeta.userAgent).trim().slice(0, 220),
      created_at: nowIso,
    };

    const store = getLocalAuditStore();
    store.unshift(record);
    if (store.length > MAX_LOCAL_AUDIT_LOGS) {
      store.length = MAX_LOCAL_AUDIT_LOGS;
    }

    if (isSupabaseConfigured()) {
      const admin = getSupabaseAdminClient();
      if (admin) {
        await admin.from('security_audit_logs').insert({
          id: record.id,
          event_type: record.event_type,
          severity: record.severity,
          actor_role: record.actor_role,
          actor_id: record.actor_id,
          actor_name: record.actor_name,
          actor_identifier: record.actor_identifier,
          tuition_id: record.tuition_id,
          tuition_name: record.tuition_name,
          portal: record.portal,
          details: record.details,
          ip_address: record.ip_address,
          user_agent: record.user_agent,
          created_at: record.created_at,
        });
      }
    }
  } catch {
    // Non-fatal: audit log insert should never interrupt user auth response
  }
}

export async function listSecurityAuditLogs(limit: number = 200): Promise<SecurityAuditLog[]> {
  const safeLimit = Math.min(Math.max(limit, 1), 500);
  if (isSupabaseConfigured()) {
    const admin = getSupabaseAdminClient();
    if (admin) {
      const { data, error } = await admin
        .from('security_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(safeLimit);
      if (!error && Array.isArray(data)) {
        return data as SecurityAuditLog[];
      }
    }
  }
  return getLocalAuditStore().slice(0, safeLimit);
}
