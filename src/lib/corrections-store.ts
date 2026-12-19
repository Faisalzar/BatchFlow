import crypto from 'node:crypto';
import { stripControlChars } from '@/lib/sanitize';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { getSupabaseAdminClient } from '@/lib/supabase/server';
import type {
  CorrectionRequest,
  CorrectionRequestRecordType,
  CorrectionRequestStatus,
} from '@/types/database';

declare global {
  var __batchflowCorrectionRequests: CorrectionRequest[] | undefined;
}

function getLocalCorrectionStore(): CorrectionRequest[] {
  if (!globalThis.__batchflowCorrectionRequests) {
    globalThis.__batchflowCorrectionRequests = [];
  }
  return globalThis.__batchflowCorrectionRequests;
}

export async function createCorrectionRequestRecord(input: {
  tuitionId: string;
  requestedById?: string | null;
  requestedByRole: 'tutor' | 'student' | 'parent';
  requestedByName: string;
  recordType: CorrectionRequestRecordType;
  recordId: string;
  studentId?: string | null;
  studentName?: string;
  summaryTitle: string;
  currentValue?: Record<string, unknown>;
  requestedValue?: Record<string, unknown>;
  reason: string;
}): Promise<{ ok: boolean; request?: CorrectionRequest; error?: string }> {
  const nowIso = new Date().toISOString();
  const row: CorrectionRequest = {
    id: crypto.randomUUID(),
    tuition_id: input.tuitionId,
    requested_by_id: input.requestedById ?? null,
    requested_by_role: input.requestedByRole,
    requested_by_name: stripControlChars(input.requestedByName).trim().slice(0, 120),
    record_type: input.recordType,
    record_id: stripControlChars(input.recordId).trim().slice(0, 200),
    student_id: input.studentId ?? null,
    student_name: stripControlChars(input.studentName ?? '').trim().slice(0, 120),
    summary_title: stripControlChars(input.summaryTitle).trim().slice(0, 200),
    current_value: input.currentValue ?? {},
    requested_value: input.requestedValue ?? {},
    reason: stripControlChars(input.reason).trim().slice(0, 600),
    status: 'pending',
    reviewed_by: null,
    admin_note: null,
    reviewed_at: null,
    created_at: nowIso,
  };

  const store = getLocalCorrectionStore();
  store.unshift(row);
  if (store.length > 500) store.length = 500;

  if (isSupabaseConfigured()) {
    const admin = getSupabaseAdminClient();
    if (!admin) {
      return { ok: false, error: 'Database admin client unavailable.' };
    }
    const { data, error } = await admin
      .from('correction_requests')
      .insert({
        id: row.id,
        tuition_id: row.tuition_id,
        requested_by_id: row.requested_by_id,
        requested_by_role: row.requested_by_role,
        requested_by_name: row.requested_by_name,
        record_type: row.record_type,
        record_id: row.record_id,
        student_id: row.student_id,
        student_name: row.student_name,
        summary_title: row.summary_title,
        current_value: row.current_value,
        requested_value: row.requested_value,
        reason: row.reason,
        status: 'pending',
        created_at: row.created_at,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return {
          ok: false,
          error:
            'Run supabase/migrations/017_anti_corruption_locks_and_correction_requests.sql in Supabase SQL Editor first.',
        };
      }
      return { ok: false, error: error.message || 'Could not submit correction request.' };
    }

    return { ok: true, request: data as CorrectionRequest };
  }

  return { ok: true, request: row };
}

export async function listCorrectionRequestsForScope(params: {
  tuitionId?: string | null;
  studentId?: string | null;
  status?: CorrectionRequestStatus | 'all';
  limit?: number;
}): Promise<CorrectionRequest[]> {
  const limit = Math.min(Math.max(params.limit ?? 200, 1), 500);

  if (isSupabaseConfigured()) {
    const admin = getSupabaseAdminClient();
    if (admin) {
      let query = admin
        .from('correction_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (params.tuitionId) query = query.eq('tuition_id', params.tuitionId);
      if (params.studentId) query = query.eq('student_id', params.studentId);
      if (params.status && params.status !== 'all') query = query.eq('status', params.status);

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        return data as CorrectionRequest[];
      }
    }
  }

  return getLocalCorrectionStore()
    .filter((r) => {
      if (params.tuitionId && r.tuition_id !== params.tuitionId) return false;
      if (params.studentId && r.student_id !== params.studentId) return false;
      if (params.status && params.status !== 'all' && r.status !== params.status) return false;
      return true;
    })
    .slice(0, limit);
}

export async function updateLocalCorrectionStatus(params: {
  requestId: string;
  status: 'approved' | 'consumed' | 'rejected';
  reviewedBy?: string | null;
  adminNote?: string | null;
}): Promise<CorrectionRequest | null> {
  const store = getLocalCorrectionStore();
  const idx = store.findIndex((r) => r.id === params.requestId);
  if (idx === -1) return null;
  const nowIso = new Date().toISOString();
  const existing = store[idx];
  const updated: CorrectionRequest = {
    ...existing,
    status: params.status,
    reviewed_by: params.reviewedBy !== undefined ? params.reviewedBy : existing.reviewed_by,
    admin_note: params.adminNote !== undefined ? params.adminNote : existing.admin_note,
    reviewed_at: params.status === 'consumed' ? existing.reviewed_at : nowIso,
    consumed_at: params.status === 'consumed' ? nowIso : existing.consumed_at ?? null,
  };
  store[idx] = updated;
  return updated;
}

export function findLocalApprovedUnlock(params: {
  tuitionId: string;
  recordType: CorrectionRequestRecordType;
  recordId: string;
}): CorrectionRequest | null {
  return (
    getLocalCorrectionStore().find(
      (r) =>
        r.tuition_id === params.tuitionId &&
        r.record_type === params.recordType &&
        r.record_id === params.recordId &&
        r.status === 'approved'
    ) ?? null
  );
}
