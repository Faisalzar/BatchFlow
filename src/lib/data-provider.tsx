'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import {
  Attendance,
  AttendanceStatus,
  ClassoraDataset,
  ClassScheduleUpdate,
  CorrectionRequest,
  CorrectionRequestRecordType,
  ExpenseCategory,
  Fee,
  FeeInstallment,
  FeePlan,
  FeeStatus,
  Homework,
  HomeworkStatus,
  HomeworkStatusType,
  HomeworkTargetType,
  Inquiry,
  InquiryStatus,
  ParentResetRequest,
  PaymentMode,
  PaymentPref,
  PortalMessage,
  Profile,
  Quiz,
  QuizAttempt,
  QuizAnswerRecord,
  QuizQuestion,
  ScheduleUpdateType,
  StaffInvite,
  StaffPermissionKey,
  StaffPermissions,
  Student,
  StudentCertificate,
  StudyMaterial,
  StudyMaterialCategory,
  Test,
  TestScore,
  TimetableSlot,
  Tuition,
  TuitionCategory,
  TuitionExpense,
  TuitionHoliday,
} from '@/types/database';
import { getSupabaseBrowserClient } from './supabase/client';
import { isSupabaseConfigured } from './supabase/config';
import { getFirstPasswordError } from './password';
import {
  buildInternalParentEmail,
  buildParentPasswordCandidates,
  checkPortalRoleMismatch,
  computeTempPasscodeExpiryIso,
  formatAccountIdentifier,
  generateParentPasscode,
  isTempPasscodeExpired,
  isValidParentPasscode,
  validateCustomParentPasscode,
} from './parent-auth';
import { getMobilePhoneError, sanitizePhoneInput } from './phone';
import { validateUploadedFileBytes } from './file-validation';
import {
  computeNetMonthlyFee,
  formatBillingMonthLabel,
  generateReceiptNumber,
  getTodayISO,
  isValidUpiId,
  UnpaidMonthItem,
} from './upi';
import { sanitizeMediaUrlList, sanitizeSafeUrl, stripControlChars } from './sanitize';
import { isStudentEligibleForBillingMonth, isStudentJoinedOnDate } from './alphabet';
import {
  addDaysISO,
  AUTO_ABSENT_NOTE,
  buildMissingEndOfDayAbsentRows,
  getLocalISODate,
  pruneEodExclusionKeys,
  WORKSPACE_TIMEZONE,
} from './attendance-eod';
import {
  createUuid,
  generateInviteCode,
  generateRandomPin,
  generateStudentCode,
  hashPinSHA256,
  slugify,
} from './utils';
import {
  compressImageFile,
  compressImageToDataUrl,
  computeHomeworkApprovalStars,
  computeQuizAttemptRawStars,
  computeTestScoreStars,
  normalizeMediaUrls,
} from './media';
import {
  hasStaffPermission,
  isPrimaryTuitionOwner,
  normalizeDoorQrToken,
} from './staff-permissions';

export type WorkspaceMode = 'local' | 'supabase';

interface SessionState {
  mode: WorkspaceMode | null;
  currentUserId: string | null;
  activeTuitionId: string | null;
  activeChildId: string | null;
}

const SESSION_STORAGE_KEY = 'classora_session_state_v1';
const LOCAL_DB_KEY = 'classora_local_db_v1';
const LOCAL_PARENT_PASSCODE_KEY = 'batchflow_local_parent_passcodes_v1';

function readLocalParentPasscodes(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_PARENT_PASSCODE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

async function writeLocalParentPasscode(parentId: string, passcode: string) {
  if (typeof window === 'undefined') return;
  try {
    const map = readLocalParentPasscodes();
    const digest = await hashPinSHA256(`${parentId}:${passcode.trim()}`);
    map[parentId] = `sha256:${digest}`;
    window.localStorage.setItem(LOCAL_PARENT_PASSCODE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

async function matchesLocalParentPasscode(
  parentId: string,
  candidate: string,
  storedValue?: string
): Promise<boolean> {
  if (!storedValue) return false;
  const trimmed = candidate.trim();
  if (storedValue.startsWith('sha256:')) {
    const digest = await hashPinSHA256(`${parentId}:${trimmed}`);
    return storedValue.slice(7) === digest;
  }
  return storedValue === trimmed;
}

function emitAuditEventBestEffort(payload: {
  eventType:
    | 'login_success'
    | 'login_failed'
    | 'parent_temp_passcode_issued'
    | 'parent_temp_passcode_reset'
    | 'parent_passcode_changed'
    | 'parent_temp_passcode_expired_logout'
    | 'parent_passkey_registered'
    | 'parent_passkey_login'
    | 'parent_forgot_passcode_request';
  severity?: 'info' | 'warning' | 'alert';
  actorRole?: string;
  actorId?: string | null;
  actorName?: string;
  actorIdentifier?: string;
  tuitionId?: string | null;
  tuitionName?: string;
  portal?: string;
  details?: string;
}) {
  if (typeof window === 'undefined') return;
  fetch('/api/auth/audit-event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).catch(() => {});
}
const PENDING_TUTOR_SETUP_KEY = 'batchflow_pending_tutor_setup_v1';
const REF_SNAPSHOT_PREFIX = 'batchflow_ref_swr_v1_';
const PUBLIC_CACHE_TTL_MS = 3 * 60 * 1000;
const REF_CACHE_TTL_MS = 10 * 60 * 1000;

interface WorkspaceRefSnapshot {
  cachedAt: number;
  tuition: Tuition | null;
  holidays: TuitionHoliday[];
  study_materials: StudyMaterial[];
  timetable_slots: TimetableSlot[];
  schedule_updates: ClassScheduleUpdate[];
  quizzes: Quiz[];
}

function getRefSnapshotKey(userId: string, tuitionId: string, role: string): string {
  return `${REF_SNAPSHOT_PREFIX}${userId}_${tuitionId}_${role}`;
}

function readWorkspaceRefSnapshot(
  userId: string,
  tuitionId: string,
  role: string
): WorkspaceRefSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(getRefSnapshotKey(userId, tuitionId, role));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceRefSnapshot;
    if (!parsed?.cachedAt || Date.now() - parsed.cachedAt > REF_CACHE_TTL_MS) {
      window.sessionStorage.removeItem(getRefSnapshotKey(userId, tuitionId, role));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeWorkspaceRefSnapshot(
  userId: string,
  tuitionId: string,
  role: string,
  snap: Omit<WorkspaceRefSnapshot, 'cachedAt'>
) {
  if (typeof window === 'undefined') return;
  try {
    const payload: WorkspaceRefSnapshot = { ...snap, cachedAt: Date.now() };
    window.sessionStorage.setItem(getRefSnapshotKey(userId, tuitionId, role), JSON.stringify(payload));
  } catch {
    // Ignore sessionStorage quota or private mode errors
  }
}

function clearWorkspaceRefSnapshots() {
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(REF_SNAPSHOT_PREFIX)) toRemove.push(k);
    }
    for (const k of toRemove) window.sessionStorage.removeItem(k);
  } catch {
    // Ignore storage access errors
  }
}

type PendingTutorSetup = Omit<RegisterTutorInput, 'password'>;

async function provisionSupabaseTutorWorkspace(
  supabase: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>,
  user: { id: string; email?: string | null },
  setup: PendingTutorSetup
): Promise<{ ok: boolean; error?: string }> {
  const cleanSlug = slugify(setup.slug || setup.className) || `class-${Date.now()}`;
  const cleanInvite = (setup.inviteCode || generateInviteCode(setup.className)).toUpperCase();
  const cleanLevels = setup.levelsOffered.length ? setup.levelsOffered : ['General Batch'];
  const cleanSessions = setup.sessionsOffered.length
    ? setup.sessionsOffered
    : ['Morning', 'Evening'];
  const cleanSubjects = setup.subjects.length
    ? setup.subjects
    : ['Mathematics', 'Science', 'English'];
  const cleanTimings = setup.sessionsOffered.join(' & ') + ' Batches';
  const cleanTagline = setup.tagline?.trim() || `Quality mentorship at ${setup.className.trim()}`;
  const cleanPayee = setup.upiPayeeName?.trim() || setup.className.trim();

  // Primary path: atomic Postgres RPC (Migration 014) retrying invite_code collisions inside one transaction
  const { data: rpcRes, error: rpcErr } = await supabase.rpc('provision_tutor_workspace_atomic', {
    p_user_id: user.id,
    p_owner_name: setup.ownerName.trim(),
    p_email: (setup.email || user.email || '').trim(),
    p_phone: setup.phone.trim(),
    p_class_name: setup.className.trim(),
    p_slug: cleanSlug,
    p_invite_code: cleanInvite,
    p_category: setup.category,
    p_levels_offered: cleanLevels,
    p_sessions_offered: cleanSessions,
    p_subjects: cleanSubjects,
    p_accepts_cash: setup.acceptsCash,
    p_accepts_upi: setup.acceptsUpi,
    p_upi_id: setup.upiId?.trim() || '',
    p_upi_qr_url: setup.upiQrUrl || '',
    p_upi_payee_name: cleanPayee,
    p_tagline: cleanTagline,
    p_address: setup.address?.trim() || '',
    p_timings_text: cleanTimings,
  });

  if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
    const resObj = rpcRes as { ok?: boolean; error?: string };
    return { ok: Boolean(resObj.ok), error: resObj.error };
  }

  // Fallback path when Migration 014 hasn't been applied yet: retry invite_code collisions & rollback partial rows
  const nowIso = new Date().toISOString();
  let createdTuitionId: string | null = null;
  let lastError: string | null = null;

  for (let attempt = 0; attempt < 6; attempt++) {
    const tuitionId = createUuid();
    const attemptInvite =
      attempt === 0 ? cleanInvite : generateInviteCode(setup.className);
    const newTuition: Tuition = {
      id: tuitionId,
      name: setup.className.trim(),
      slug: cleanSlug,
      owner_id: user.id,
      category: setup.category,
      tagline: cleanTagline,
      address: setup.address?.trim() || '',
      phone: setup.phone.trim(),
      logo_url: '',
      upi_id: setup.upiId?.trim() || '',
      upi_qr_url: setup.upiQrUrl || '',
      upi_payee_name: cleanPayee,
      accepts_cash: setup.acceptsCash,
      accepts_upi: setup.acceptsUpi,
      levels_offered: cleanLevels,
      sessions_offered: cleanSessions,
      subjects: cleanSubjects,
      timings_text: cleanTimings,
      invite_code: attemptInvite,
      plan_tier: 'free',
      max_students: 20,
      whatsapp_mode: 'free_wame',
      is_active: true,
      created_at: nowIso,
    };

    const { error: tErr } = await supabase.from('tuitions').insert(newTuition);
    if (!tErr) {
      createdTuitionId = tuitionId;
      break;
    }
    if (tErr.code === '23505' && /invite_code/i.test(tErr.message)) {
      lastError = tErr.message;
      continue;
    }
    if (tErr.code === '23505' && /slug/i.test(tErr.message)) {
      return { ok: false, error: 'This class website URL is already taken. Please try another.' };
    }
    return { ok: false, error: tErr.message };
  }

  if (!createdTuitionId) {
    return { ok: false, error: lastError || 'Could not generate a unique class invite code.' };
  }

  const newProfile: Profile = {
    id: user.id,
    tuition_id: createdTuitionId,
    role: 'tutor',
    full_name: setup.ownerName.trim(),
    phone: setup.phone.trim(),
    email: (setup.email || user.email || '').trim(),
    avatar_url: '',
    created_at: nowIso,
  };

  const { error: pErr } = await supabase.from('profiles').insert(newProfile);
  if (pErr) {
    await supabase.from('tuitions').delete().eq('id', createdTuitionId);
    return { ok: false, error: pErr.message };
  }

  return { ok: true };
}

function emptyDataset(): ClassoraDataset {
  return {
    tuitions: [],
    profiles: [],
    students: [],
    attendance: [],
    homework: [],
    homework_status: [],
    fees: [],
    tests: [],
    test_scores: [],
    quizzes: [],
    quiz_attempts: [],
    certificates: [],
    inquiries: [],
    portal_messages: [],
    eod_exclusions: [],
    holidays: [],
    study_materials: [],
    fee_plans: [],
    fee_installments: [],
    tuition_expenses: [],
    timetable_slots: [],
    schedule_updates: [],
    staff_invites: [],
    parent_reset_requests: [],
    correction_requests: [],
  };
}

function normalizePhone10(phone?: string | null): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

type PendingAttIntent =
  | {
      opId: number;
      type: 'mark';
      session: string;
      status: AttendanceStatus;
      markedAt: string;
      notes?: string;
      rowId: string;
      tuitionId: string;
      studentId: string;
      date: string;
    }
  | {
      opId: number;
      type: 'clear';
      session: string;
    };

function isAutoEodAttendanceRow(row: Attendance): boolean {
  return Boolean(
    row.is_auto_eod === true ||
      (row.is_auto_eod === undefined &&
        row.status === 'absent' &&
        row.notes === AUTO_ABSENT_NOTE)
  );
}

function resolveManualAttendanceNotes(
  existing: Attendance | undefined,
  requestedNotes: string | undefined
): string {
  if (requestedNotes !== undefined) return requestedNotes;
  if (!existing) return '';
  return existing.notes === AUTO_ABSENT_NOTE ? '' : existing.notes;
}

function applySingleAttendanceIntent(
  rows: Attendance[],
  intent: PendingAttIntent,
  removeCrossSessionAuto = true
): Attendance[] {
  if (intent.type === 'clear') {
    return rows.filter((a) => a.session !== intent.session);
  }
  const existing = rows.find((a) => a.session === intent.session);
  const resolvedNotes = resolveManualAttendanceNotes(existing, intent.notes);
  const nextRow: Attendance = existing
    ? {
        ...existing,
        status: intent.status,
        marked_at: intent.markedAt,
        notes: resolvedNotes,
        is_auto_eod: false,
      }
    : {
        id: intent.rowId,
        tuition_id: intent.tuitionId,
        student_id: intent.studentId,
        attendance_date: intent.date,
        session: intent.session,
        status: intent.status,
        marked_at: intent.markedAt,
        notes: resolvedNotes,
        is_auto_eod: false,
      };
  const filtered = rows.filter((a) => {
    if (a.session === intent.session) return false;
    if (removeCrossSessionAuto && isAutoEodAttendanceRow(a)) return false;
    return true;
  });
  return [nextRow, ...filtered];
}

function replayStudentDayIntents(
  confirmedRows: Attendance[],
  intents: PendingAttIntent[]
): Attendance[] {
  let acc = confirmedRows;
  for (const intent of intents) {
    acc = applySingleAttendanceIntent(acc, intent, true);
  }
  return acc;
}

function replayStudentDayExclusion(
  confirmedExcl: boolean,
  intents: PendingAttIntent[]
): boolean {
  let acc = confirmedExcl;
  for (const intent of intents) {
    acc = intent.type === 'clear';
  }
  return acc;
}

function readLocalStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalStorage<T>(key: string, value: T) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors
  }
}

export interface RegisterTutorInput {
  ownerName: string;
  email: string;
  password: string;
  phone: string;
  className: string;
  slug: string;
  inviteCode: string;
  category: TuitionCategory;
  levelsOffered: string[];
  sessionsOffered: string[];
  subjects: string[];
  acceptsCash: boolean;
  acceptsUpi: boolean;
  upiId?: string;
  upiPayeeName?: string;
  upiQrUrl?: string;
  tagline?: string;
  address?: string;
  emailVerificationToken?: string;
  honeypot?: string;
  botToken?: string;
}

export interface AddStudentInput {
  full_name: string;
  level: string;
  stream_or_board?: string;
  usual_slot: string;
  monthly_fee: number;
  sibling_discount?: number;
  preferred_payment_mode: PaymentPref;
  parent_name?: string;
  parent_phone?: string;
  student_phone?: string;
  student_portal_enabled: boolean;
  portal_shared_with_parent?: boolean;
  joined_at?: string;
  pin?: string;
}

function isMissingPortalShareColumnError(
  err?: { message?: string; code?: string } | null
): boolean {
  const msg = (err?.message ?? '').toLowerCase();
  return (
    err?.code === '42703' ||
    err?.code === 'PGRST204' ||
    msg.includes('student_portal_pin') ||
    msg.includes('portal_shared_with_parent')
  );
}

function isMissingHomeworkMultiColError(
  err?: { message?: string; code?: string } | null
): boolean {
  const msg = (err?.message ?? '').toLowerCase();
  return (
    err?.code === '42703' ||
    err?.code === 'PGRST204' ||
    msg.includes('attachment_urls') ||
    msg.includes('submission_photo_urls') ||
    msg.includes('star_awarded') ||
    msg.includes('last_streak_date') ||
    msg.includes('student_note')
  );
}

function isMissingRpcFunctionError(
  err?: { message?: string; code?: string } | null
): boolean {
  const msg = (err?.message ?? '').toLowerCase();
  return (
    err?.code === '42883' ||
    err?.code === 'PGRST202' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the function')
  );
}

function isMissingRelationOrColumnError(
  err?: { message?: string; code?: string } | null
): boolean {
  if (!err) return false;
  const msg = (err.message ?? '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

async function fetchTuitionProfilesSafe(
  supabase: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>,
  tid: string
): Promise<Profile[]> {
  const full = await supabase
    .from('profiles')
    .select(
      'id, tuition_id, role, full_name, phone, email, avatar_url, is_staff, staff_title, staff_active, staff_permissions, created_at'
    )
    .eq('tuition_id', tid);
  if (!full.error && Array.isArray(full.data)) {
    return full.data as Profile[];
  }
  const legacy = await supabase
    .from('profiles')
    .select('id, tuition_id, role, full_name, phone, email, avatar_url, created_at')
    .eq('tuition_id', tid);
  return (legacy.data as Profile[]) ?? [];
}

function maskStudentFinancialsForRestrictedStaff(rows: Student[]): Student[] {
  return rows.map((s) => ({
    ...s,
    monthly_fee: 0,
    sibling_discount: 0,
  }));
}

const SAFE_STUDENT_PUBLIC_COLS = [
  'id',
  'tuition_id',
  'parent_id',
  'parent_name',
  'parent_phone',
  'student_phone',
  'full_name',
  'level',
  'stream_or_board',
  'usual_slot',
  'preferred_payment_mode',
  'student_code',
  'student_portal_enabled',
  'portal_shared_with_parent',
  'streak_days',
  'stars_count',
  'last_streak_date',
  'is_active',
  'joined_at',
  'unlinked_by_parent_at',
  'unlinked_by_parent_name',
  'unlinked_phone_snapshot',
  'created_at',
] as const;

const SAFE_STUDENT_LEGACY_COLS =
  'id, tuition_id, parent_id, parent_name, parent_phone, student_phone, full_name, level, stream_or_board, usual_slot, preferred_payment_mode, student_code, student_portal_enabled, streak_days, stars_count, is_active, joined_at, created_at';

async function fetchStudentsForSession(
  supabase: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>,
  tid: string,
  includeFinancials: boolean,
  includePins = false,
  role: string = 'tutor'
): Promise<Student[]> {
  const cols = [
    ...SAFE_STUDENT_PUBLIC_COLS,
    ...(includeFinancials ? ['monthly_fee', 'sibling_discount'] : []),
    ...(includePins ? ['student_portal_pin'] : []),
  ].join(', ');

  const scopedRes = await supabase
    .from('students')
    .select(cols)
    .eq('tuition_id', tid)
    .order('created_at', { ascending: true });

  const normalizeRow = (s: Student): Student => {
    const canSeePin =
      includePins &&
      (role !== 'parent' || Boolean(s.student_portal_enabled && s.portal_shared_with_parent));
    return {
      ...s,
      student_pin_hash: null,
      student_portal_pin: canSeePin ? (s.student_portal_pin ?? null) : null,
      monthly_fee: includeFinancials ? Number(s.monthly_fee ?? 0) : 0,
      sibling_discount: includeFinancials ? Number(s.sibling_discount ?? 0) : 0,
    };
  };

  if (!scopedRes.error && Array.isArray(scopedRes.data)) {
    return (scopedRes.data as unknown as Student[]).map(normalizeRow);
  }

  const fallback = await supabase
    .from('students')
    .select(SAFE_STUDENT_LEGACY_COLS)
    .eq('tuition_id', tid)
    .order('created_at', { ascending: true });

  return ((fallback.data as unknown as Student[]) ?? []).map((s) =>
    normalizeRow({ ...s, student_portal_pin: null })
  );
}

interface DataContextValue {
  ready: boolean;
  mode: WorkspaceMode | null;
  supabaseEnabled: boolean;
  currentUser: Profile | null;
  activeTuition: Tuition | null;
  allTuitions: Tuition[];
  allProfiles: Profile[];
  allStudentsCountByTuition: Record<string, number>;
  allFeesSummaryByTuition: Record<string, { collectedUpi: number; collectedCash: number; pending: number }>;
  allInquiriesCountByTuition: Record<string, { total: number; newCount: number; enrolledCount: number }>;
  // Strictly tenant-scoped data for activeTuition
  students: Student[];
  attendance: Attendance[];
  homework: Homework[];
  homeworkStatus: HomeworkStatus[];
  fees: Fee[];
  tests: Test[];
  testScores: TestScore[];
  quizzes: Quiz[];
  quizAttempts: QuizAttempt[];
  certificates: StudentCertificate[];
  inquiries: Inquiry[];
  portalMessages: PortalMessage[];
  holidays: TuitionHoliday[];
  studyMaterials: StudyMaterial[];
  feePlans: FeePlan[];
  feeInstallments: FeeInstallment[];
  tuitionExpenses: TuitionExpense[];
  timetableSlots: TimetableSlot[];
  scheduleUpdates: ClassScheduleUpdate[];
  staffMembers: Profile[];
  staffInvites: StaffInvite[];
  parentResetRequests: ParentResetRequest[];
  correctionRequests: CorrectionRequest[];
  canAccess: (permission: StaffPermissionKey) => boolean;
  submitCorrectionRequest: (input: {
    tuitionId?: string;
    recordType: CorrectionRequestRecordType;
    recordId: string;
    studentId?: string | null;
    studentName?: string;
    summaryTitle: string;
    currentValue?: Record<string, unknown>;
    requestedValue?: Record<string, unknown>;
    reason: string;
    requestedByRole?: 'tutor' | 'student' | 'parent';
    requestedByName?: string;
    requestedById?: string | null;
  }) => Promise<{ ok: boolean; request?: CorrectionRequest; error?: string }>;
  applyAdminCorrectionLocal: (input: {
    request: CorrectionRequest;
    action: 'approve' | 'reject';
    mode?: 'unlock' | 'apply_now';
    adminNote?: string;
    overridePayload?: Record<string, unknown>;
  }) => void;
  consumeUnlockedEdit: (input: {
    requestId?: string;
    recordType: CorrectionRequestRecordType;
    recordId: string;
    editPayload: Record<string, unknown>;
  }) => Promise<{ ok: boolean; error?: string }>;
  refreshCorrectionRequests: () => Promise<void>;
  // Parent multi-child & Tutor-registered parent roster
  tuitionParents: Profile[];
  parentChildren: Student[];
  activeChild: Student | null;
  setActiveChildId: (id: string) => void;
  refreshWorkspace: () => Promise<void>;
  adminMfaVerified: boolean;
  completeAdminMfa: () => Promise<void>;
  // Auth & Navigation actions
  logout: () => Promise<void>;
  checkSlugAvailable: (slug: string) => Promise<boolean>;
  registerTutorWorkspace: (
    input: RegisterTutorInput
  ) => Promise<{ ok: boolean; error?: string; needsEmailConfirm?: boolean }>;
  loginAccount: (input: {
    email: string;
    password: string;
    portal?: 'tutor' | 'parent' | 'admin';
    honeypot?: string;
    botToken?: string;
  }) => Promise<{
    ok: boolean;
    role?: string;
    error?: string;
    mfaStatus?: 'none' | 'challenge_required' | 'enroll_required';
    factorId?: string | null;
  }>;
  registerParentAccount: (input: {
    fullName: string;
    phone: string;
    email: string;
    password: string;
    inviteCode: string;
    honeypot?: string;
    botToken?: string;
  }) => Promise<{
    ok: boolean;
    error?: string;
    needsEmailConfirm?: boolean;
    alreadyRegistered?: boolean;
  }>;
  updateAccountPassword: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  completeSessionWithTokens: (sessionTokens: {
    access_token: string;
    refresh_token: string;
  }) => Promise<{ ok: boolean; role?: string; error?: string }>;
  updateParentCustomPasscode: (input: {
    currentPasscode?: string;
    newPasscode: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  requestParentPasscodeReset: (input: {
    phone: string;
    honeypot?: string;
    botToken?: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  dismissParentResetRequest: (requestId: string) => Promise<{ ok: boolean; error?: string }>;
  createOrLinkParentForTutor: (input: {
    parentName: string;
    parentPhone: string;
    parentEmail?: string;
    passcode?: string;
    studentId?: string;
  }) => Promise<{
    ok: boolean;
    createdNew?: boolean;
    parentProfile?: Profile;
    passcodeUsed?: string;
    error?: string;
  }>;
  resetParentPasscodeForTutor: (input: {
    parentId: string;
    passcode?: string;
  }) => Promise<{
    ok: boolean;
    passcodeUsed?: string;
    error?: string;
  }>;
  // Tenant operations
  updateTuitionSettings: (patch: Partial<Tuition>) => Promise<void>;
  addStudent: (input: AddStudentInput) => Promise<Student | null>;
  updateStudent: (
    id: string,
    patch: Partial<Student> & { newPin?: string }
  ) => Promise<{ ok: boolean; error?: string; needsSchemaMigration?: boolean }>;
  removeStudentFromClass: (
    studentId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  removeStudentsFromClass: (
    studentIds: string[]
  ) => Promise<{ ok: boolean; removedCount?: number; error?: string }>;
  removeParentFromClass: (
    parentId: string,
    options?: { removeStudents?: boolean }
  ) => Promise<{ ok: boolean; removedStudentsCount?: number; error?: string }>;
  shareStudentLoginToParent: (params: {
    studentId: string;
    shareWithParent: boolean;
    enablePortal?: boolean;
    pin?: string;
  }) => Promise<{ ok: boolean; error?: string; needsSchemaMigration?: boolean; pinUsed?: string }>;
  linkStudentToParentAccount: (
    studentId: string,
    parentProfileId: string | null
  ) => Promise<{ ok: boolean; error?: string }>;
  updateParentPhoneAndRelink: (
    phone: string
  ) => Promise<{ ok: boolean; linkedCount: number; error?: string }>;
  linkChildWithStudentCode: (params: {
    studentCode: string;
    pin: string;
  }) => Promise<{ ok: boolean; studentName?: string; error?: string }>;
  unlinkWrongChildFromParent: (
    studentId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  markAttendance: (params: {
    studentId: string;
    date: string;
    session: string;
    status: AttendanceStatus;
    notes?: string;
  }) => Promise<boolean>;
  clearAttendance: (params: {
    studentId: string;
    date: string;
    session: string;
  }) => Promise<boolean>;
  markAllRegularsPresent: (params: { date: string; session: string }) => Promise<number>;
  remindedFeeIdsToday: string[];
  markFeeReminded: (feeId: string) => void;
  getStudentArrearsBreakdown: (
    studentId: string,
    billingMonth: string
  ) => {
    previousArrears: number;
    unpaidMonthsCount: number;
    previousUnpaidItems: UnpaidMonthItem[];
    unpaidItems: UnpaidMonthItem[];
    currentMonthDue: number;
    currentMonthPaid: number;
    currentMonthBalance: number;
    totalDueWithArrears: number;
  };
  createHomework: (input: {
    title: string;
    description: string;
    subject: string;
    target_type: HomeworkTargetType;
    target_level?: string | null;
    target_student_ids?: string[] | null;
    attachment_url?: string | null;
    attachment_urls?: string[] | null;
    due_date: string;
  }) => Promise<void>;
  updateHomework: (
    homeworkId: string,
    input: {
      title: string;
      description: string;
      subject: string;
      target_type: HomeworkTargetType;
      target_level?: string | null;
      target_student_ids?: string[] | null;
      attachment_url?: string | null;
      attachment_urls?: string[] | null;
      due_date: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  updateHomeworkStatus: (params: {
    homeworkId: string;
    studentId: string;
    status: HomeworkStatusType;
    submissionPhotoUrl?: string | null;
    submissionPhotoUrls?: string[] | null;
    studentNote?: string | null;
    tutorFeedback?: string | null;
    tuitionIdOverride?: string;
  }) => Promise<{ starsAwarded: number }>;
  createCertificate: (input: {
    studentId: string;
    title: string;
    category: string;
    description: string;
    issuedDate: string;
    photoUrl?: string | null;
    photoUrls?: string[] | null;
  }) => Promise<{ ok: boolean; certificate?: StudentCertificate; error?: string; needsMigration?: boolean }>;
  updateCertificate: (
    certId: string,
    input: {
      studentId: string;
      title: string;
      category: string;
      description: string;
      issuedDate: string;
      photoUrl?: string | null;
      photoUrls?: string[] | null;
    }
  ) => Promise<{ ok: boolean; certificate?: StudentCertificate; error?: string }>;
  deleteCertificate: (certId: string) => Promise<{ ok: boolean; error?: string }>;
  generateMonthlyFees: (billingMonth: string) => Promise<number>;
  recordFeePayment: (params: {
    feeId: string;
    amountPaid: number;
    paymentMode: PaymentMode;
    utrLast4?: string;
    paymentNote?: string;
    paidAt?: string;
    expectedStatus?: FeeStatus;
    expectedAmountPaid?: number;
  }) => Promise<Fee | null>;
  switchFeePaymentMode: (feeId: string, mode: PaymentMode) => Promise<void>;
  submitParentFeeReport: (params: {
    feeId: string;
    paymentMode: PaymentMode;
    utrLast4?: string;
    paymentNote?: string;
    paymentProofUrl?: string | null;
  }) => Promise<void>;
  createTest: (input: {
    title: string;
    subject: string;
    level: string;
    max_marks: number;
    test_date: string;
  }) => Promise<Test | null>;
  updateTest: (
    testId: string,
    input: {
      title: string;
      subject: string;
      level: string;
      max_marks: number;
      test_date: string;
    }
  ) => Promise<Test | null>;
  upsertTestScore: (params: {
    testId: string;
    studentId: string;
    marksObtained: number;
    remarks?: string;
  }) => Promise<void>;
  createQuiz: (input: {
    title: string;
    subject: string;
    level: string;
    questions_json: QuizQuestion[];
    max_attempts?: number;
    time_limit_minutes?: number | null;
  }) => Promise<Quiz | null>;
  updateQuiz: (
    quizId: string,
    input: {
      title: string;
      subject: string;
      level: string;
      questions_json: QuizQuestion[];
      max_attempts?: number;
      time_limit_minutes?: number | null;
    }
  ) => Promise<Quiz | null>;
  toggleQuizActive: (quizId: string) => Promise<void>;
  startQuizAttemptLocal: (params: {
    quizId: string;
    studentId: string;
    tuitionIdOverride?: string;
  }) => { ok: boolean; error?: string; resumed?: boolean; attempt?: QuizAttempt };
  saveQuizAnswerLocal: (params: {
    attemptId: string;
    studentId: string;
    questionIndex: number;
    selectedIndex: number;
    tuitionIdOverride?: string;
  }) => {
    ok: boolean;
    timedOut?: boolean;
    alreadyFinalized?: boolean;
    isCorrect?: boolean;
    correctIndex?: number;
    explanation?: string;
    attempt?: QuizAttempt;
    error?: string;
  };
  finishQuizAttemptLocal: (params: {
    attemptId: string;
    studentId: string;
    reason?: 'completed' | 'timed_out';
    tuitionIdOverride?: string;
  }) => { ok: boolean; attempt?: QuizAttempt; error?: string };
  recordQuizAttempt: (params: {
    quizId: string;
    studentId: string;
    score: number;
    totalQuestions: number;
    tuitionIdOverride?: string;
  }) => Promise<void>;
  submitPublicInquiry: (input: {
    tuitionId: string;
    contactName: string;
    phone: string;
    studentName: string;
    level: string;
    preferredSlot: string;
    message: string;
    honeypot?: string;
    botToken?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  updateInquiryStatus: (inquiryId: string, status: InquiryStatus) => Promise<void>;
  convertInquiryToStudent: (
    inquiry: Inquiry,
    monthlyFee: number
  ) => Promise<Student | null>;
  sendPortalMessage: (params: {
    parentIds: string[];
    studentId?: string | null;
    title?: string;
    body: string;
    isImportant: boolean;
  }) => Promise<{ ok: boolean; sentCount: number; error?: string; needsSchemaMigration?: boolean }>;
  markPortalMessagesRead: (params?: {
    parentId?: string | null;
    includeSystem?: boolean;
  }) => Promise<void>;
  adminUpdateTuition: (tuitionId: string, patch: Partial<Tuition>) => Promise<void>;
  adminDeleteTuition: (tuitionId: string) => Promise<{ ok: boolean; error?: string }>;
  getPublicTuitionBySlug: (slug: string) => Promise<Tuition | null>;
  getPublicTuitionByInviteCode: (code: string) => Promise<Tuition | null>;
  uploadMediaFile: (file: File, bucket: 'tuition-assets' | 'homework-media') => Promise<string | null>;
  getDatasetForStudentPortal: (tuitionId: string) => ClassoraDataset;
  // 1. Holidays & Weekly Offs
  createHoliday: (input: {
    holidayDate: string;
    title: string;
    levels?: string[];
    notifyParents?: boolean;
  }) => Promise<{ ok: boolean; holiday?: TuitionHoliday; error?: string; needsMigration?: boolean }>;
  deleteHoliday: (holidayId: string) => Promise<{ ok: boolean; error?: string }>;
  // 2. Permanent Notes Vault
  createStudyMaterial: (input: {
    title: string;
    description: string;
    subject: string;
    level: string;
    category: StudyMaterialCategory;
    fileUrls?: string[];
    externalUrl?: string;
    isPinned?: boolean;
  }) => Promise<{ ok: boolean; material?: StudyMaterial; error?: string; needsMigration?: boolean }>;
  updateStudyMaterial: (
    id: string,
    input: {
      title: string;
      description: string;
      subject: string;
      level: string;
      category: StudyMaterialCategory;
      fileUrls?: string[];
      externalUrl?: string;
      isPinned?: boolean;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleStudyMaterialPin: (id: string) => Promise<void>;
  deleteStudyMaterial: (id: string) => Promise<{ ok: boolean; error?: string }>;
  // 3. 1-Second QR Door Check-In
  checkInStudentByQr: (params: {
    rawToken: string;
    session: string;
    date?: string;
  }) => Promise<{
    ok: boolean;
    student?: Student;
    alreadyPresent?: boolean;
    error?: string;
  }>;
  // 4. Installment Fee Plans & Expense Book
  createFeePlanWithInstallments: (input: {
    studentId: string;
    planName: string;
    totalAmount: number;
    discountAmount?: number;
    notes?: string;
    installments: Array<{ title: string; dueDate: string; amountDue: number }>;
  }) => Promise<{ ok: boolean; plan?: FeePlan; error?: string; needsMigration?: boolean }>;
  deleteFeePlan: (planId: string) => Promise<{ ok: boolean; error?: string }>;
  recordInstallmentPayment: (params: {
    installmentId: string;
    amountPaid: number;
    paymentMode: PaymentMode;
    utrLast4?: string;
    paymentNote?: string;
    paidAt?: string;
  }) => Promise<FeeInstallment | null>;
  switchInstallmentPaymentMode: (installmentId: string, mode: PaymentMode) => Promise<void>;
  submitParentInstallmentReport: (params: {
    installmentId: string;
    paymentMode: PaymentMode;
    utrLast4?: string;
    paymentNote?: string;
    paymentProofUrl?: string | null;
  }) => Promise<void>;
  createExpense: (input: {
    title: string;
    category: ExpenseCategory;
    amount: number;
    paymentMode: PaymentMode;
    expenseDate: string;
    notes?: string;
  }) => Promise<{ ok: boolean; expense?: TuitionExpense; error?: string; needsMigration?: boolean }>;
  deleteExpense: (expenseId: string) => Promise<{ ok: boolean; error?: string }>;
  // 5. Timetable & Extra Class Alerts
  createTimetableSlot: (input: {
    level: string;
    subject: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    sessionLabel: string;
    teacherName?: string;
    roomOrMode?: string;
  }) => Promise<{ ok: boolean; slot?: TimetableSlot; error?: string; needsMigration?: boolean }>;
  deleteTimetableSlot: (slotId: string) => Promise<{ ok: boolean; error?: string }>;
  createScheduleUpdate: (input: {
    updateType: ScheduleUpdateType;
    title: string;
    level: string;
    subject?: string;
    eventDate: string;
    startTime?: string;
    endTime?: string;
    originalTime?: string;
    notes?: string;
    sendParentAlert?: boolean;
  }) => Promise<{ ok: boolean; update?: ClassScheduleUpdate; error?: string; needsMigration?: boolean }>;
  deleteScheduleUpdate: (updateId: string) => Promise<{ ok: boolean; error?: string }>;
  // 6. Co-Teacher / Assistant Staff Accounts
  createStaffMember: (input: {
    mode: 'direct_account' | 'invite_link';
    fullName: string;
    email: string;
    phone?: string;
    password?: string;
    staffTitle: string;
    permissions: StaffPermissions;
  }) => Promise<{
    ok: boolean;
    profile?: Profile;
    invite?: StaffInvite;
    error?: string;
    needsMigration?: boolean;
  }>;
  updateStaffMember: (input: {
    staffId: string;
    staffTitle?: string;
    staffActive?: boolean;
    permissions?: StaffPermissions;
  }) => Promise<{ ok: boolean; error?: string }>;
  removeStaffOrInvite: (params: {
    staffId?: string;
    inviteId?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const supabaseEnabled = isSupabaseConfigured();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<SessionState>({
    mode: null,
    currentUserId: null,
    activeTuitionId: null,
    activeChildId: null,
  });

  const [localDb, setLocalDb] = useState<ClassoraDataset>(() => emptyDataset());
  const [supabaseDb, setSupabaseDb] = useState<ClassoraDataset>(() => emptyDataset());
  const [supabaseProfile, setSupabaseProfile] = useState<Profile | null>(null);
  const [adminMfaVerified, setAdminMfaVerified] = useState(false);
  const publicSlugCacheRef = useRef<Map<string, { ts: number; data: Tuition | null }>>(new Map());
  const publicInviteCacheRef = useRef<Map<string, { ts: number; data: Tuition | null }>>(new Map());

  const persistSession = useCallback((next: SessionState) => {
    setSession(next);
    writeLocalStorage(SESSION_STORAGE_KEY, next);
  }, []);

  const persistLocalDb = useCallback((updater: (prev: ClassoraDataset) => ClassoraDataset) => {
    setLocalDb((prev) => {
      const next = updater(prev);
      writeLocalStorage(LOCAL_DB_KEY, next);
      return next;
    });
  }, []);

  // Load Supabase tenant data if signed in
  const loadSupabaseSession = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return false;
    const { data: userRes } = await supabase.auth.getUser();
    const user = userRes.user;
    if (!user) return false;

    let { data: profileRow } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (!profileRow) {
      const metaPendingParent = user.user_metadata?.pending_parent as
        | { tuition_id?: string; full_name?: string; phone?: string; email?: string }
        | undefined;

      if (metaPendingParent?.tuition_id) {
        const { data: validTuition } = await supabase
          .from('public_tuitions')
          .select('id')
          .eq('id', metaPendingParent.tuition_id)
          .maybeSingle();

        if (validTuition) {
          const parentProfile: Profile = {
            id: user.id,
            tuition_id: validTuition.id,
            role: 'parent',
            full_name: metaPendingParent.full_name?.trim() || 'Parent',
            phone: metaPendingParent.phone?.trim() || '',
            email: (metaPendingParent.email || user.email || '').trim(),
            avatar_url: '',
            created_at: new Date().toISOString(),
          };
          const { error: parentInsertErr } = await supabase
            .from('profiles')
            .upsert(parentProfile, { onConflict: 'id' });
          if (!parentInsertErr) {
            const { data: createdProf } = await supabase
              .from('profiles')
              .select('*')
              .eq('id', user.id)
              .maybeSingle();
            profileRow = createdProf;
          }
        }
      }
    }

    if (!profileRow) {
      const localPending = readLocalStorage<PendingTutorSetup | null>(PENDING_TUTOR_SETUP_KEY, null);
      const metaPending = user.user_metadata?.pending_tuition as PendingTutorSetup | undefined;
      const pendingSetup =
        localPending && localPending.email.trim().toLowerCase() === (user.email ?? '').trim().toLowerCase()
          ? localPending
          : metaPending;

      if (pendingSetup?.className) {
        const prov = await provisionSupabaseTutorWorkspace(supabase, user, pendingSetup);
        if (prov.ok) {
          if (typeof window !== 'undefined') window.localStorage.removeItem(PENDING_TUTOR_SETUP_KEY);
          const { data: createdProf } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle();
          profileRow = createdProf;
        }
      }
    }

    if (!profileRow) return false;
    const profile = profileRow as Profile;
    setSupabaseProfile(profile);

    if (profile.role === 'super_admin') {
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      const isAal2 = aalData?.currentLevel === 'aal2';
      setAdminMfaVerified(isAal2);

      // Zero tenant data is fetched until Google Authenticator TOTP upgrades session to AAL2
      if (!isAal2) {
        setSupabaseDb({
          ...emptyDataset(),
          profiles: [profile],
        });
        setSession({
          mode: 'supabase',
          currentUserId: profile.id,
          activeTuitionId: null,
          activeChildId: null,
        });
        return true;
      }

      const [
        { data: tuitionsData },
        { data: studentsData },
        { data: profilesData },
        { data: feesData },
        { data: inquiriesData },
      ] = await Promise.all([
        supabase.from('tuitions').select('*').order('created_at', { ascending: false }),
        supabase.from('students').select('id, tuition_id, is_active'),
        supabase
          .from('profiles')
          .select('id, tuition_id, role, full_name, phone, email, avatar_url, created_at'),
        supabase.from('fees').select('id, tuition_id, amount_due, amount_paid, status, payment_mode'),
        supabase.from('inquiries').select('id, tuition_id, status'),
      ]);
      setSupabaseDb({
        ...emptyDataset(),
        tuitions: (tuitionsData as Tuition[]) ?? [],
        profiles: (profilesData as Profile[])?.length ? (profilesData as Profile[]) : [profile],
        students: (studentsData as Student[]) ?? [],
        fees: (feesData as Fee[]) ?? [],
        inquiries: (inquiriesData as Inquiry[]) ?? [],
      });
      setSession({
        mode: 'supabase',
        currentUserId: profile.id,
        activeTuitionId: null,
        activeChildId: null,
      });
      return true;
    }

    if (!profile.tuition_id) {
      setSupabaseDb({
        ...emptyDataset(),
        profiles: [profile],
      });
      setSession({
        mode: 'supabase',
        currentUserId: profile.id,
        activeTuitionId: null,
        activeChildId: null,
      });
      return true;
    }
    const tid = profile.tuition_id;

    // Paused Co-Teacher / Assistant accounts get immediate lockout before loading tenant records
    if (profile.role === 'tutor' && profile.is_staff && profile.staff_active === false) {
      clearWorkspaceRefSnapshots();
      const { data: minTuition } = await supabase
        .from('tuitions')
        .select('id, name, slug, is_active, suspension_reason, suspended_strict')
        .eq('id', tid)
        .maybeSingle();
      setSupabaseDb({
        ...emptyDataset(),
        tuitions: minTuition ? [minTuition as Tuition] : [],
        profiles: [profile],
      });
      setSession({
        mode: 'supabase',
        currentUserId: profile.id,
        activeTuitionId: tid,
        activeChildId: null,
      });
      return true;
    }

    // Warm-start non-sensitive reference metadata cleanly from an empty dataset
    const warmRef = readWorkspaceRefSnapshot(profile.id, tid, profile.role);
    if (warmRef) {
      setSupabaseDb({
        ...emptyDataset(),
        tuitions: warmRef.tuition ? [warmRef.tuition] : [],
        profiles: [profile],
        holidays: warmRef.holidays,
        study_materials: warmRef.study_materials,
        timetable_slots: warmRef.timetable_slots,
        schedule_updates: warmRef.schedule_updates,
        quizzes: warmRef.quizzes,
      });
      setSession((prev) =>
        prev.activeTuitionId === tid
          ? prev
          : {
              mode: 'supabase',
              currentUserId: profile.id,
              activeTuitionId: tid,
              activeChildId: prev.activeChildId,
            }
      );
    }

    const canViewFees =
      profile.role === 'parent' || hasStaffPermission(profile, 'fees');
    const canViewStudentPins =
      profile.role === 'parent' || hasStaffPermission(profile, 'students_edit');
    const canViewExpenses =
      profile.role === 'tutor' &&
      (hasStaffPermission(profile, 'expenses') || hasStaffPermission(profile, 'fees'));
    const canViewLeads =
      profile.role === 'tutor' &&
      (isPrimaryTuitionOwner(profile) || hasStaffPermission(profile, 'settings'));

    const [
      tuitionRes,
      studentsList,
      attRes,
      hwRes,
      hwsRes,
      feesRes,
      testsRes,
      scoresRes,
      quizzesRes,
      attemptsRes,
      inqRes,
      loadedProfiles,
      messagesRes,
      certsRes,
      holidaysRes,
      materialsRes,
      feePlansRes,
      feeInstallmentsRes,
      expensesRes,
      timetableRes,
      scheduleUpdatesRes,
      staffInvitesRes,
      parentResetRes,
      correctionReqRes,
    ] = await Promise.all([
      supabase.from('tuitions').select('*').eq('id', tid).single(),
      fetchStudentsForSession(
        supabase,
        tid,
        canViewFees,
        canViewStudentPins,
        profile.role
      ),
      supabase.from('attendance').select('*').eq('tuition_id', tid).order('attendance_date', { ascending: false }),
      supabase.from('homework').select('*').eq('tuition_id', tid).order('created_at', { ascending: false }),
      supabase.from('homework_status').select('*').eq('tuition_id', tid),
      canViewFees
        ? supabase.from('fees').select('*').eq('tuition_id', tid).order('billing_month', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      supabase.from('tests').select('*').eq('tuition_id', tid).order('test_date', { ascending: false }),
      supabase.from('test_scores').select('*').eq('tuition_id', tid),
      supabase.from('quizzes').select('*').eq('tuition_id', tid).order('created_at', { ascending: false }),
      supabase.from('quiz_attempts').select('*').eq('tuition_id', tid),
      canViewLeads
        ? supabase.from('inquiries').select('*').eq('tuition_id', tid).order('created_at', { ascending: false })
        : Promise.resolve({ data: [] }),
      profile.role === 'tutor'
        ? fetchTuitionProfilesSafe(supabase, tid)
        : Promise.resolve([] as Profile[]),
      supabase
        .from('portal_messages')
        .select('*')
        .eq('tuition_id', tid)
        .order('created_at', { ascending: false }),
      supabase
        .from('student_certificates')
        .select('*')
        .eq('tuition_id', tid)
        .order('issued_date', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('tuition_holidays').select('*').eq('tuition_id', tid).order('holiday_date', { ascending: true }),
      supabase
        .from('study_materials')
        .select('*')
        .eq('tuition_id', tid)
        .order('is_pinned', { ascending: false })
        .order('created_at', { ascending: false }),
      canViewFees
        ? supabase.from('fee_plans').select('*').eq('tuition_id', tid).order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      canViewFees
        ? supabase.from('fee_installments').select('*').eq('tuition_id', tid).order('due_date', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
      canViewExpenses
        ? supabase.from('tuition_expenses').select('*').eq('tuition_id', tid).order('expense_date', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from('timetable_slots')
        .select('*')
        .eq('tuition_id', tid)
        .order('day_of_week', { ascending: true })
        .order('start_time', { ascending: true }),
      supabase
        .from('class_schedule_updates')
        .select('*')
        .eq('tuition_id', tid)
        .order('event_date', { ascending: true }),
      profile.role === 'tutor' && isPrimaryTuitionOwner(profile)
        ? supabase.from('staff_invites').select('*').eq('tuition_id', tid).order('created_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      profile.role === 'tutor' && isPrimaryTuitionOwner(profile)
        ? supabase
            .from('parent_reset_requests')
            .select('*')
            .eq('tuition_id', tid)
            .eq('status', 'pending')
            .order('requested_at', { ascending: false })
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from('correction_requests')
        .select('*')
        .eq('tuition_id', tid)
        .order('created_at', { ascending: false })
        .limit(250),
    ]);

    const loadedTuition = tuitionRes.data ? (tuitionRes.data as Tuition) : null;
    if (
      loadedTuition &&
      loadedTuition.is_active === false &&
      (profile.role === 'tutor' || Boolean(loadedTuition.suspended_strict))
    ) {
      clearWorkspaceRefSnapshots();
      setSupabaseDb({
        ...emptyDataset(),
        tuitions: [loadedTuition],
        profiles: [profile],
      });
      setSession({
        mode: 'supabase',
        currentUserId: profile.id,
        activeTuitionId: tid,
        activeChildId: null,
      });
      return true;
    }

    const nextDataset: ClassoraDataset = {
      tuitions: tuitionRes.data ? [tuitionRes.data as Tuition] : [],
      profiles: loadedProfiles.length ? loadedProfiles : [profile],
      students: studentsList,
      attendance: (attRes.data as Attendance[]) ?? [],
      homework: (hwRes.data as Homework[]) ?? [],
      homework_status: (hwsRes.data as HomeworkStatus[]) ?? [],
      fees: !feesRes.error && Array.isArray(feesRes.data) ? (feesRes.data as Fee[]) : [],
      tests: (testsRes.data as Test[]) ?? [],
      test_scores: (scoresRes.data as TestScore[]) ?? [],
      quizzes: (quizzesRes.data as Quiz[]) ?? [],
      quiz_attempts: (attemptsRes.data as QuizAttempt[]) ?? [],
      certificates: !certsRes.error && Array.isArray(certsRes.data) ? (certsRes.data as StudentCertificate[]) : [],
      inquiries: (inqRes.data as Inquiry[]) ?? [],
      portal_messages: (messagesRes.data as PortalMessage[]) ?? [],
      holidays: !holidaysRes.error && Array.isArray(holidaysRes.data) ? (holidaysRes.data as TuitionHoliday[]) : [],
      study_materials:
        !materialsRes.error && Array.isArray(materialsRes.data) ? (materialsRes.data as StudyMaterial[]) : [],
      fee_plans: !feePlansRes.error && Array.isArray(feePlansRes.data) ? (feePlansRes.data as FeePlan[]) : [],
      fee_installments:
        !feeInstallmentsRes.error && Array.isArray(feeInstallmentsRes.data)
          ? (feeInstallmentsRes.data as FeeInstallment[])
          : [],
      tuition_expenses:
        !expensesRes.error && Array.isArray(expensesRes.data) ? (expensesRes.data as TuitionExpense[]) : [],
      timetable_slots:
        !timetableRes.error && Array.isArray(timetableRes.data) ? (timetableRes.data as TimetableSlot[]) : [],
      schedule_updates:
        !scheduleUpdatesRes.error && Array.isArray(scheduleUpdatesRes.data)
          ? (scheduleUpdatesRes.data as ClassScheduleUpdate[])
          : [],
      staff_invites:
        !staffInvitesRes.error && Array.isArray(staffInvitesRes.data)
          ? (staffInvitesRes.data as StaffInvite[])
          : [],
      parent_reset_requests:
        !parentResetRes.error && Array.isArray(parentResetRes.data)
          ? (parentResetRes.data as ParentResetRequest[])
          : [],
      correction_requests:
        !correctionReqRes.error && Array.isArray(correctionReqRes.data)
          ? (correctionReqRes.data as CorrectionRequest[])
          : [],
    };
    setSupabaseDb(nextDataset);

    if (nextDataset.tuitions[0]?.is_active !== false) {
      writeWorkspaceRefSnapshot(profile.id, tid, profile.role, {
        tuition: nextDataset.tuitions[0] ?? null,
        holidays: nextDataset.holidays ?? [],
        study_materials: nextDataset.study_materials ?? [],
        timetable_slots: nextDataset.timetable_slots ?? [],
        schedule_updates: nextDataset.schedule_updates ?? [],
        quizzes: nextDataset.quizzes ?? [],
      });
    } else {
      clearWorkspaceRefSnapshots();
    }

    setSession({
      mode: 'supabase',
      currentUserId: profile.id,
      activeTuitionId: tid,
      activeChildId: studentsList[0]?.id ?? null,
    });
    return true;
  }, []);

  useEffect(() => {
    let mounted = true;
    async function hydrate() {
      const storedLocal = readLocalStorage<ClassoraDataset>(LOCAL_DB_KEY, emptyDataset());
      setLocalDb(storedLocal);

      const savedSession = readLocalStorage<SessionState>(SESSION_STORAGE_KEY, {
        mode: null,
        currentUserId: null,
        activeTuitionId: null,
        activeChildId: null,
      });

      if (savedSession.mode === 'local' && !supabaseEnabled) {
        if (mounted) {
          setSession(savedSession);
          setReady(true);
        }
        return;
      }

      if (supabaseEnabled) {
        const loaded = await loadSupabaseSession();
        if (loaded && mounted) {
          setReady(true);
          return;
        }
      }

      if (mounted) {
        setSession(
          savedSession.mode === 'local' && !supabaseEnabled
            ? savedSession
            : { mode: null, currentUserId: null, activeTuitionId: null, activeChildId: null }
        );
        setReady(true);
      }
    }

    hydrate();
    return () => {
      mounted = false;
    };
  }, [supabaseEnabled, loadSupabaseSession]);

  // Track seen message IDs so live incoming messages trigger instant alerts without duplicate toasts
  const knownMessageIdsRef = useRef<Set<string>>(new Set());
  const seededKnownMessagesRef = useRef<string | null>(null);

  useEffect(() => {
    if (!ready || !session.currentUserId) {
      knownMessageIdsRef.current.clear();
      seededKnownMessagesRef.current = null;
      return;
    }
    const msgs = session.mode === 'supabase' ? supabaseDb.portal_messages : localDb.portal_messages;
    if (seededKnownMessagesRef.current !== session.currentUserId) {
      knownMessageIdsRef.current = new Set((msgs ?? []).map((m) => m.id));
      seededKnownMessagesRef.current = session.currentUserId;
    }
  }, [ready, session.mode, session.currentUserId, supabaseDb.portal_messages, localDb.portal_messages]);

  const notifyIncomingLiveMessage = useCallback(
    (msg: PortalMessage, userId: string, userRole: string) => {
      if (knownMessageIdsRef.current.has(msg.id)) return;
      knownMessageIdsRef.current.add(msg.id);
      if (msg.sender_id === userId) return;
      if (userRole === 'parent' && msg.parent_id !== userId) return;

      const preview = msg.body.length > 90 ? `${msg.body.slice(0, 90)}...` : msg.body;
      if (msg.is_important) {
        toast.error(`! IMPORTANT · ${msg.sender_name || 'BatchFlow'}: ${preview}`);
      } else {
        toast.info(`${msg.sender_name || 'New Message'}: ${preview}`);
      }
    },
    []
  );

  // Live Real-Time Sync (Supabase Realtime WebSocket + lightweight visible-tab fallback + SW Push wake + Local cross-tab sync)
  const portalMessagesLatestRef = useRef<PortalMessage[]>(supabaseDb.portal_messages);
  useEffect(() => {
    portalMessagesLatestRef.current = supabaseDb.portal_messages;
  }, [supabaseDb.portal_messages]);

  useEffect(() => {
    if (!ready || !session.currentUserId || !session.activeTuitionId) return;
    const activeTid = session.activeTuitionId;
    const activeUid = session.currentUserId;

    // 1. Local Mode Cross-Tab Sync (instant updates across 2 tabs without refreshing)
    if (session.mode === 'local') {
      const userProfile = localDb.profiles.find((p) => p.id === activeUid);
      const userRole = userProfile?.role ?? 'parent';

      const handleStorage = (e: StorageEvent) => {
        if (e.key !== LOCAL_DB_KEY || !e.newValue) return;
        try {
          const parsed = JSON.parse(e.newValue) as ClassoraDataset;
          for (const m of parsed.portal_messages ?? []) {
            if (m.tuition_id === activeTid) {
              notifyIncomingLiveMessage(m, activeUid, userRole);
            }
          }
          setLocalDb(parsed);
        } catch {
          // Ignore malformed storage snapshot
        }
      };

      const handleLocalFocus = () => {
        const latest = readLocalStorage<ClassoraDataset>(LOCAL_DB_KEY, emptyDataset());
        for (const m of latest.portal_messages ?? []) {
          if (m.tuition_id === activeTid) {
            notifyIncomingLiveMessage(m, activeUid, userRole);
          }
        }
        setLocalDb(latest);
      };

      window.addEventListener('storage', handleStorage);
      window.addEventListener('focus', handleLocalFocus);
      const timer = window.setInterval(handleLocalFocus, 3000);
      return () => {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener('focus', handleLocalFocus);
        window.clearInterval(timer);
      };
    }

    // 2. Live Supabase Mode: Realtime WebSocket + lightweight visible sync
    if (session.mode !== 'supabase' || !supabaseEnabled || !supabaseProfile) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const userRole = supabaseProfile.role;
    let disposed = false;

    const syncLiveMessages = async () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

      const pollStartedAt = Date.now();
      const { data: latestMsgs, error } = await supabase
        .from('portal_messages')
        .select('*')
        .eq('tuition_id', activeTid)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(latestMsgs) && !disposed) {
        const incoming = latestMsgs as PortalMessage[];
        for (const m of incoming) {
          notifyIncomingLiveMessage(m, activeUid, userRole);
        }
        setSupabaseDb((prev) => {
          const prevList = prev.portal_messages ?? [];
          const incomingIds = new Set(incoming.map((m) => m.id));
          const oldestBoundary =
            incoming.length >= 100 ? incoming[incoming.length - 1] : null;
          const byId = new Map<string, PortalMessage>();

          // Preserve older loaded history outside the 100-row poll window AND newer Realtime mutations
          for (const existing of prevList) {
            const mutatedAt = realtimeMsgTouchRef.current.get(existing.id) ?? 0;
            const deletedAt = realtimeMsgDeleteRef.current.get(existing.id) ?? 0;
            if (deletedAt >= mutatedAt && deletedAt > 0) continue;

            const isOlderHistory =
              oldestBoundary !== null &&
              !incomingIds.has(existing.id) &&
              (existing.created_at < oldestBoundary.created_at ||
                (existing.created_at === oldestBoundary.created_at &&
                  existing.id < oldestBoundary.id));
            const isNewerLocalOrRealtime = mutatedAt >= pollStartedAt;
            if (isOlderHistory || isNewerLocalOrRealtime) {
              byId.set(existing.id, existing);
            }
          }

          for (const row of incoming) {
            const mutatedAt = realtimeMsgTouchRef.current.get(row.id) ?? 0;
            const deletedAt = realtimeMsgDeleteRef.current.get(row.id) ?? 0;
            if (deletedAt >= pollStartedAt) continue;
            if (mutatedAt >= pollStartedAt && byId.has(row.id)) continue;
            byId.set(row.id, row);
          }

          return {
            ...prev,
            portal_messages: Array.from(byId.values()).sort(
              (a, b) =>
                b.created_at.localeCompare(a.created_at) ||
                b.id.localeCompare(a.id)
            ),
          };
        });
      }
    };

    const syncLiveWorkspace = async () => {
      if (disposed) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      await syncLiveMessages();

      // [7] Refresh retained messages older than the 100-item poll window in parallel chunks
      const currentMsgs = portalMessagesLatestRef.current ?? [];
      if (currentMsgs.length > 100 && !disposed) {
        const olderMsgs = currentMsgs.slice(100);
        const olderSyncStartedAt = Date.now();
        const chunks: string[][] = [];
        for (let i = 0; i < olderMsgs.length; i += 150) {
          chunks.push(olderMsgs.slice(i, i + 150).map((m) => m.id));
        }
        const chunkResults = await Promise.all(
          chunks.map((chunk) =>
            supabase
              .from('portal_messages')
              .select('*')
              .eq('tuition_id', activeTid)
              .in('id', chunk)
          )
        );
        const refreshedOlderMap = new Map<string, PortalMessage>();
        let olderCheckOk = true;
        for (const { data: foundRows, error: checkErr } of chunkResults) {
          if (checkErr) {
            olderCheckOk = false;
            break;
          }
          for (const row of (foundRows as PortalMessage[]) ?? []) {
            refreshedOlderMap.set(row.id, row);
          }
        }
        if (olderCheckOk && !disposed) {
          const checkedSet = new Set(olderMsgs.map((m) => m.id));
          setSupabaseDb((prev) => ({
            ...prev,
            portal_messages: (prev.portal_messages ?? [])
              .filter((m) => {
                if (!checkedSet.has(m.id)) return true;
                const deletedAt = realtimeMsgDeleteRef.current.get(m.id) ?? 0;
                if (deletedAt >= olderSyncStartedAt) return false;
                return refreshedOlderMap.has(m.id);
              })
              .map((m) => {
                const fresh = refreshedOlderMap.get(m.id);
                if (!fresh) return m;
                const mutatedAt = realtimeMsgTouchRef.current.get(m.id) ?? 0;
                return mutatedAt >= olderSyncStartedAt ? m : fresh;
              }),
          }));
        }
      }

      const canSyncFeeCols =
        supabaseProfile.role === 'parent' || hasStaffPermission(supabaseProfile, 'fees');
      const [studentsList, profilesData, attemptsRes, homeworkRes, hwStatusRes] = await Promise.all([
        fetchStudentsForSession(supabase, activeTid, canSyncFeeCols),
        userRole === 'tutor'
          ? fetchTuitionProfilesSafe(supabase, activeTid)
          : Promise.resolve([] as Profile[]),
        userRole === 'tutor'
          ? supabase.from('quiz_attempts').select('*').eq('tuition_id', activeTid)
          : Promise.resolve({ data: null }),
        supabase
          .from('homework')
          .select('*')
          .eq('tuition_id', activeTid)
          .order('created_at', { ascending: false }),
        supabase.from('homework_status').select('*').eq('tuition_id', activeTid),
      ]);

      if (!disposed) {
        setSupabaseDb((prev) => ({
          ...prev,
          students: studentsList.length || prev.students.length === 0 ? studentsList : prev.students,
          profiles: profilesData.length > 0 ? profilesData : prev.profiles,
          quiz_attempts: Array.isArray(attemptsRes.data)
            ? (attemptsRes.data as QuizAttempt[])
            : prev.quiz_attempts,
          homework: Array.isArray(homeworkRes.data)
            ? (homeworkRes.data as Homework[])
            : prev.homework,
          homework_status: Array.isArray(hwStatusRes.data)
            ? (hwStatusRes.data as HomeworkStatus[])
            : prev.homework_status,
        }));
      }
    };

    const channel = supabase
      .channel(`batchflow-live-${activeTid}-${activeUid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'portal_messages',
          filter: `tuition_id=eq.${activeTid}`,
        },
        (payload) => {
          if (disposed) return;
          if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
            const row = payload.new as PortalMessage;
            if (userRole === 'parent' && row.parent_id !== activeUid) return;
            realtimeMsgTouchRef.current.set(row.id, Date.now());
            realtimeMsgDeleteRef.current.delete(row.id);
            if (payload.eventType === 'INSERT') {
              notifyIncomingLiveMessage(row, activeUid, userRole);
            }
            setSupabaseDb((prev) => {
              const existingList = prev.portal_messages ?? [];
              const exists = existingList.some((m) => m.id === row.id);
              const next = exists
                ? existingList.map((m) => (m.id === row.id ? row : m))
                : [row, ...existingList];
              return {
                ...prev,
                portal_messages: next.sort((a, b) => b.created_at.localeCompare(a.created_at)),
              };
            });
          } else if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as { id?: string } | null)?.id;
            if (oldId) {
              realtimeMsgDeleteRef.current.set(oldId, Date.now());
              setSupabaseDb((prev) => ({
                ...prev,
                portal_messages: (prev.portal_messages ?? []).filter((m) => m.id !== oldId),
              }));
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'students',
          filter: `tuition_id=eq.${activeTid}`,
        },
        () => {
          syncLiveWorkspace();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'homework',
          filter: `tuition_id=eq.${activeTid}`,
        },
        () => {
          syncLiveWorkspace();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'homework_status',
          filter: `tuition_id=eq.${activeTid}`,
        },
        () => {
          syncLiveWorkspace();
        }
      )
      .subscribe();

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncLiveWorkspace();
      }
    };

    const handleSwMessage = (ev: MessageEvent) => {
      if (ev.data?.type === 'BATCHFLOW_PUSH_RECEIVED') {
        syncLiveMessages();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    navigator.serviceWorker?.addEventListener('message', handleSwMessage);

    // Lightweight fallback sync every 4s on visible tabs in case Realtime isn't enabled on table yet
    const msgPollTimer = window.setInterval(syncLiveMessages, 4000);
    // Sync students/parents cleanly every 16s on visible tabs (unlink tags / new parents)
    const rosterPollTimer = window.setInterval(syncLiveWorkspace, 16000);

    return () => {
      disposed = true;
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      navigator.serviceWorker?.removeEventListener('message', handleSwMessage);
      window.clearInterval(msgPollTimer);
      window.clearInterval(rosterPollTimer);
      supabase.removeChannel(channel);
    };
  }, [
    ready,
    session.mode,
    session.currentUserId,
    session.activeTuitionId,
    supabaseEnabled,
    supabaseProfile,
    localDb.profiles,
    notifyIncomingLiveMessage,
  ]);

  const activeDb = useMemo(() => {
    if (session.mode === 'supabase') return supabaseDb;
    return localDb;
  }, [session.mode, supabaseDb, localDb]);

  const updateActiveDb = useCallback(
    (updater: (prev: ClassoraDataset) => ClassoraDataset) => {
      if (session.mode === 'supabase') {
        setSupabaseDb(updater);
      } else {
        persistLocalDb(updater);
      }
    },
    [session.mode, persistLocalDb]
  );

  const runOptimisticSlice = useCallback(
    async <K extends keyof ClassoraDataset>(
      sliceKey: K,
      optimisticUpdate: (list: NonNullable<ClassoraDataset[K]>) => NonNullable<ClassoraDataset[K]>,
      rollbackUpdate: (list: NonNullable<ClassoraDataset[K]>) => NonNullable<ClassoraDataset[K]>,
      remoteCall: () => Promise<{
        ok: boolean;
        error?: string;
        needsMigration?: boolean;
        reconcileList?: (list: NonNullable<ClassoraDataset[K]>) => NonNullable<ClassoraDataset[K]>;
      }>
    ): Promise<{ ok: boolean; error?: string; needsMigration?: boolean }> => {
      updateActiveDb((prev) => ({
        ...prev,
        [sliceKey]: optimisticUpdate((prev[sliceKey] ?? []) as NonNullable<ClassoraDataset[K]>),
      }));
      if (session.mode !== 'supabase' || !supabaseEnabled) {
        return { ok: true };
      }
      const res = await remoteCall();
      if (!res.ok) {
        updateActiveDb((prev) => ({
          ...prev,
          [sliceKey]: rollbackUpdate((prev[sliceKey] ?? []) as NonNullable<ClassoraDataset[K]>),
        }));
        return { ok: false, error: res.error, needsMigration: res.needsMigration };
      }
      if (res.reconcileList) {
        const reconcile = res.reconcileList;
        updateActiveDb((prev) => ({
          ...prev,
          [sliceKey]: reconcile((prev[sliceKey] ?? []) as NonNullable<ClassoraDataset[K]>),
        }));
      }
      return { ok: true };
    },
    [session.mode, supabaseEnabled, updateActiveDb]
  );

  const currentUser = useMemo(() => {
    if (session.mode === 'supabase' && supabaseProfile) return supabaseProfile;
    if (!session.currentUserId) return null;
    return activeDb.profiles.find((p) => p.id === session.currentUserId) ?? null;
  }, [session.mode, session.currentUserId, supabaseProfile, activeDb.profiles]);

  const activeTuition = useMemo(() => {
    if (!session.activeTuitionId) return null;
    return activeDb.tuitions.find((t) => t.id === session.activeTuitionId) ?? null;
  }, [session.activeTuitionId, activeDb.tuitions]);

  // Strict tenant isolation: EVERY operational slice filters by activeTuition.id
  const tid = activeTuition?.id ?? '';

  const students = useMemo(
    () => (tid ? activeDb.students.filter((s) => s.tuition_id === tid) : []),
    [activeDb.students, tid]
  );
  const attendance = useMemo(
    () => (tid ? activeDb.attendance.filter((a) => a.tuition_id === tid) : []),
    [activeDb.attendance, tid]
  );
  const homework = useMemo(
    () => (tid ? activeDb.homework.filter((h) => h.tuition_id === tid) : []),
    [activeDb.homework, tid]
  );
  const homeworkStatus = useMemo(
    () => (tid ? activeDb.homework_status.filter((hs) => hs.tuition_id === tid) : []),
    [activeDb.homework_status, tid]
  );
  const fees = useMemo(
    () => (tid ? activeDb.fees.filter((f) => f.tuition_id === tid) : []),
    [activeDb.fees, tid]
  );
  const tests = useMemo(
    () => (tid ? activeDb.tests.filter((t) => t.tuition_id === tid) : []),
    [activeDb.tests, tid]
  );
  const testScores = useMemo(
    () => (tid ? activeDb.test_scores.filter((ts) => ts.tuition_id === tid) : []),
    [activeDb.test_scores, tid]
  );
  const quizzes = useMemo(
    () => (tid ? activeDb.quizzes.filter((q) => q.tuition_id === tid) : []),
    [activeDb.quizzes, tid]
  );
  const quizAttempts = useMemo(
    () => (tid ? activeDb.quiz_attempts.filter((qa) => qa.tuition_id === tid) : []),
    [activeDb.quiz_attempts, tid]
  );
  const certificates = useMemo(
    () => (tid ? (activeDb.certificates ?? []).filter((c) => c.tuition_id === tid) : []),
    [activeDb.certificates, tid]
  );
  const inquiries = useMemo(
    () => (tid ? activeDb.inquiries.filter((i) => i.tuition_id === tid) : []),
    [activeDb.inquiries, tid]
  );
  const portalMessages = useMemo(
    () => (tid ? (activeDb.portal_messages ?? []).filter((m) => m.tuition_id === tid) : []),
    [activeDb.portal_messages, tid]
  );
  const holidays = useMemo(
    () =>
      tid
        ? (activeDb.holidays ?? [])
            .filter((h) => h.tuition_id === tid)
            .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
        : [],
    [activeDb.holidays, tid]
  );
  const studyMaterials = useMemo(
    () =>
      tid
        ? (activeDb.study_materials ?? []).filter((m) => m.tuition_id === tid)
        : [],
    [activeDb.study_materials, tid]
  );
  const feePlans = useMemo(
    () => (tid ? (activeDb.fee_plans ?? []).filter((p) => p.tuition_id === tid) : []),
    [activeDb.fee_plans, tid]
  );
  const feeInstallments = useMemo(
    () =>
      tid
        ? (activeDb.fee_installments ?? []).filter((fi) => fi.tuition_id === tid)
        : [],
    [activeDb.fee_installments, tid]
  );
  const tuitionExpenses = useMemo(
    () =>
      tid
        ? (activeDb.tuition_expenses ?? []).filter((e) => e.tuition_id === tid)
        : [],
    [activeDb.tuition_expenses, tid]
  );
  const timetableSlots = useMemo(
    () =>
      tid
        ? (activeDb.timetable_slots ?? []).filter((t) => t.tuition_id === tid)
        : [],
    [activeDb.timetable_slots, tid]
  );
  const scheduleUpdates = useMemo(
    () =>
      tid
        ? (activeDb.schedule_updates ?? []).filter((u) => u.tuition_id === tid)
        : [],
    [activeDb.schedule_updates, tid]
  );
  const staffMembers = useMemo(
    () =>
      tid
        ? activeDb.profiles.filter(
            (p) => p.tuition_id === tid && p.role === 'tutor' && p.is_staff === true
          )
        : [],
    [activeDb.profiles, tid]
  );
  const staffInvites = useMemo(
    () =>
      tid
        ? (activeDb.staff_invites ?? []).filter(
            (inv) => inv.tuition_id === tid && !inv.is_revoked
          )
        : [],
    [activeDb.staff_invites, tid]
  );
  const parentResetRequests = useMemo(
    () =>
      tid
        ? (activeDb.parent_reset_requests ?? []).filter(
            (r) => r.tuition_id === tid && r.status === 'pending'
          )
        : [],
    [activeDb.parent_reset_requests, tid]
  );
  const correctionRequests = useMemo(
    () =>
      tid
        ? (activeDb.correction_requests ?? []).filter((r) => r.tuition_id === tid)
        : [],
    [activeDb.correction_requests, tid]
  );
  const canAccess = useCallback(
    (permission: StaffPermissionKey) =>
      hasStaffPermission(currentUser, permission, activeTuition),
    [currentUser, activeTuition]
  );

  // WhatsApp "Reminded Today ✓" persistence scoped per tenant + calendar day
  const [remindedFeeIdsToday, setRemindedFeeIdsToday] = useState<string[]>([]);

  useEffect(() => {
    if (!tid) {
      setRemindedFeeIdsToday([]);
      return;
    }
    const key = `batchflow_reminded_${tid}_${getTodayISO()}`;
    setRemindedFeeIdsToday(readLocalStorage<string[]>(key, []));
  }, [tid]);

  const markFeeReminded = useCallback(
    (feeId: string) => {
      if (!tid) return;
      setRemindedFeeIdsToday((prev) => {
        if (prev.includes(feeId)) return prev;
        const next = [...prev, feeId];
        writeLocalStorage(`batchflow_reminded_${tid}_${getTodayISO()}`, next);
        return next;
      });
    },
    [tid]
  );

  const getStudentArrearsBreakdown = useCallback(
    (studentId: string, billingMonth: string) => {
      const stuFees = fees.filter((f) => f.student_id === studentId);
      const previousUnpaidItems: UnpaidMonthItem[] = stuFees
        .filter((f) => f.billing_month < billingMonth && f.status !== 'paid')
        .map((f) => ({
          feeId: f.id,
          billingMonth: f.billing_month,
          monthLabel: formatBillingMonthLabel(f.billing_month),
          balance: Math.max(0, Number(f.amount_due || 0) - Number(f.amount_paid || 0)),
        }))
        .filter((item) => item.balance > 0)
        .sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));

      const previousArrears = previousUnpaidItems.reduce(
        (sum, item) => sum + item.balance,
        0
      );
      const currRow = stuFees.find((f) => f.billing_month === billingMonth);
      const currentMonthDue = currRow ? Number(currRow.amount_due || 0) : 0;
      const currentMonthPaid = currRow ? Number(currRow.amount_paid || 0) : 0;
      const currentMonthBalance = Math.max(0, currentMonthDue - currentMonthPaid);
      const unpaidItems: UnpaidMonthItem[] = [
        ...previousUnpaidItems,
        ...(currRow && currRow.status !== 'paid' && currentMonthBalance > 0
          ? [
              {
                feeId: currRow.id,
                billingMonth: currRow.billing_month,
                monthLabel: formatBillingMonthLabel(currRow.billing_month),
                balance: currentMonthBalance,
              },
            ]
          : []),
      ];

      return {
        previousArrears,
        unpaidMonthsCount: previousUnpaidItems.length,
        previousUnpaidItems,
        unpaidItems,
        currentMonthDue,
        currentMonthPaid,
        currentMonthBalance,
        totalDueWithArrears: previousArrears + currentMonthBalance,
      };
    },
    [fees]
  );

  // Automatic End-of-Day Absent Finalizer (fixed IST calendar, serialized per-student-day queue & baseline replay)
  const realtimeMsgTouchRef = useRef<Map<string, number>>(new Map());
  const realtimeMsgDeleteRef = useRef<Map<string, number>>(new Map());
  const latestActiveDbRef = useRef<ClassoraDataset>(activeDb);
  useEffect(() => {
    latestActiveDbRef.current = activeDb;
  }, [activeDb]);
  const attSdQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const attSdConfirmedRef = useRef<Map<string, Attendance[]>>(new Map());
  const attSdConfirmedExclRef = useRef<Map<string, boolean>>(new Map());
  const attSdPendingRef = useRef<Map<string, PendingAttIntent[]>>(new Map());
  const attNextOpIdRef = useRef<number>(1);
  const sdTouchTimeRef = useRef<Map<string, number>>(new Map());
  const sessionClearedExclRef = useRef<Set<string>>(new Set());
  const workspaceGenRef = useRef(0);
  const eodSweepInFlightRef = useRef(false);
  const lastRemoteAttemptAtRef = useRef<number>(0);
  const lastAttemptedMissingKeySetRef = useRef<string>('');

  useEffect(() => {
    workspaceGenRef.current += 1;
    attSdQueueRef.current.clear();
    attSdConfirmedRef.current.clear();
    attSdConfirmedExclRef.current.clear();
    attSdPendingRef.current.clear();
    sdTouchTimeRef.current.clear();
    sessionClearedExclRef.current.clear();
    eodSweepInFlightRef.current = false;
    lastRemoteAttemptAtRef.current = 0;
    lastAttemptedMissingKeySetRef.current = '';
  }, [session.currentUserId, session.activeTuitionId, session.mode]);

  const runEndOfDayAttendanceSweep = useCallback(
    async (opts?: { forceRemoteSync?: boolean }) => {
      if (!ready || !activeTuition || !activeTuition.is_active) return;
      if (eodSweepInFlightRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

      const sweepGen = workspaceGenRef.current;
      const tidLocal = activeTuition.id;
      const dataset = session.mode === 'supabase' ? supabaseDb : localDb;
      const tuitionStudents = dataset.students.filter((s) => s.tuition_id === tidLocal);
      const tuitionAtt = dataset.attendance.filter((a) => a.tuition_id === tidLocal);

      const excludedForTuition = new Set<string>(
        session.mode === 'local'
          ? (localDb.eod_exclusions ?? [])
          : Array.from(sessionClearedExclRef.current)
              .filter((k) => k.startsWith(`${tidLocal}::`))
              .map((k) => k.slice(`${tidLocal}::`.length))
      );

      const missing = buildMissingEndOfDayAbsentRows({
        tuition: activeTuition,
        students: tuitionStudents,
        attendance: tuitionAtt,
        holidays: (dataset.holidays ?? []).filter((h) => h.tuition_id === tidLocal),
        excludedStudentDates: excludedForTuition,
        timeZone: WORKSPACE_TIMEZONE,
      });

      if (session.mode === 'local') {
        if (!missing.length) return;
        const createdRows: Attendance[] = missing.map((row) => ({
          id: createUuid(),
          ...row,
        }));
        persistLocalDb((prev) => {
          const existingKeys = new Set(
            prev.attendance.map(
              (a) => `${a.student_id}::${a.attendance_date}::${a.session}`
            )
          );
          const uniqueAdditions = createdRows.filter(
            (r) => !existingKeys.has(`${r.student_id}::${r.attendance_date}::${r.session}`)
          );
          if (!uniqueAdditions.length) return prev;
          return {
            ...prev,
            attendance: [...uniqueAdditions, ...prev.attendance],
          };
        });
        return;
      }

      if (session.mode !== 'supabase' || !supabaseEnabled) return;

      const missingCandidatePairs = Array.from(
        new Set(missing.map((m) => `${m.student_id}::${m.attendance_date}`))
      ).sort();
      const missingCandidateSig = missingCandidatePairs.join('|');
      const nowMs = Date.now();
      const cooldownElapsed = nowMs - lastRemoteAttemptAtRef.current >= 45_000;
      const prevAttemptedSet = new Set(
        lastAttemptedMissingKeySetRef.current
          ? lastAttemptedMissingKeySetRef.current.split('|')
          : []
      );
      const hasNewCandidates =
        missingCandidatePairs.length > 0 &&
        missingCandidatePairs.some((pair) => !prevAttemptedSet.has(pair));

      if (!cooldownElapsed && !hasNewCandidates) {
        return;
      }
      if (!missing.length && !opts?.forceRemoteSync) {
        return;
      }

      lastRemoteAttemptAtRef.current = nowMs;
      if (missingCandidateSig) {
        lastAttemptedMissingKeySetRef.current = missingCandidateSig;
      }

      eodSweepInFlightRef.current = true;
      const sweepStartedAt = Date.now();
      const abortController = new AbortController();
      const abortTimer = window.setTimeout(() => abortController.abort(), 25_000);
      try {
        const res = await fetch('/api/attendance/auto-absent', {
          method: 'POST',
          signal: abortController.signal,
        }).catch(() => null);
        if (workspaceGenRef.current !== sweepGen) return;

        const json = res?.ok
          ? ((await res.json().catch(() => null)) as {
              ok?: boolean;
              windowStart?: string;
              inserted?: Attendance[];
              recentAttendance?: Attendance[];
            } | null)
          : null;
        if (workspaceGenRef.current !== sweepGen) return;

        if (res?.ok && json?.ok && Array.isArray(json.recentAttendance)) {
          const todayStr = getLocalISODate(new Date(), WORKSPACE_TIMEZONE);
          const floorDay = json.windowStart || addDaysISO(todayStr, -31);
          const authoritativeWindow = json.recentAttendance;

          setSupabaseDb((prev) => {
            const bySdKey = new Map<string, Attendance[]>();
            const authBySdKey = new Map<string, Attendance[]>();
            const olderRows: Attendance[] = [];

            for (const row of prev.attendance) {
              if (row.attendance_date < floorDay) {
                olderRows.push(row);
                continue;
              }
              const sdKey = `${tidLocal}::${row.student_id}::${row.attendance_date}`;
              const list = bySdKey.get(sdKey) ?? [];
              list.push(row);
              bySdKey.set(sdKey, list);
            }

            for (const row of authoritativeWindow) {
              const sdKey = `${tidLocal}::${row.student_id}::${row.attendance_date}`;
              const list = authBySdKey.get(sdKey) ?? [];
              list.push(row);
              authBySdKey.set(sdKey, list);
            }

            const mergedWindow: Attendance[] = [];
            const allSdKeys = new Set<string>([
              ...Array.from(bySdKey.keys()),
              ...Array.from(authBySdKey.keys()),
            ]);

            for (const sdKey of allSdKeys) {
              const hasPending = (attSdPendingRef.current.get(sdKey)?.length ?? 0) > 0;
              const touchedAt = sdTouchTimeRef.current.get(sdKey) ?? 0;
              if (hasPending || touchedAt >= sweepStartedAt) {
                const kept = bySdKey.get(sdKey);
                if (kept) mergedWindow.push(...kept);
              } else {
                const auth = authBySdKey.get(sdKey);
                if (auth) mergedWindow.push(...auth);
              }
            }

            return {
              ...prev,
              attendance: [...olderRows, ...mergedWindow].sort((a, b) =>
                b.attendance_date.localeCompare(a.attendance_date)
              ),
            };
          });
        }
      } finally {
        window.clearTimeout(abortTimer);
        if (workspaceGenRef.current === sweepGen) {
          eodSweepInFlightRef.current = false;
        }
      }
    },
    [
      ready,
      activeTuition,
      session.mode,
      supabaseDb,
      localDb,
      supabaseEnabled,
      persistLocalDb,
    ]
  );

  const eodSweepRef = useRef(runEndOfDayAttendanceSweep);
  useEffect(() => {
    eodSweepRef.current = runEndOfDayAttendanceSweep;
    void runEndOfDayAttendanceSweep();
  }, [runEndOfDayAttendanceSweep]);

  useEffect(() => {
    if (!ready || !activeTuition?.id) return;
    lastRemoteAttemptAtRef.current = 0;
    lastAttemptedMissingKeySetRef.current = '';
    void eodSweepRef.current({ forceRemoteSync: true });
    const timer = window.setInterval(() => {
      void eodSweepRef.current({ forceRemoteSync: true });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [ready, activeTuition?.id]);

  // Parent multi-child matching
  const parentChildren = useMemo(() => {
    if (!currentUser || currentUser.role !== 'parent') return [];
    const userPhone = normalizePhone10(currentUser.phone);
    return students.filter(
      (s) =>
        s.is_active &&
        (s.parent_id === currentUser.id ||
          (userPhone !== '' && normalizePhone10(s.parent_phone) === userPhone))
    );
  }, [currentUser, students]);

  const activeChild = useMemo(() => {
    if (!parentChildren.length) return null;
    return parentChildren.find((c) => c.id === session.activeChildId) ?? parentChildren[0];
  }, [parentChildren, session.activeChildId]);

  const setActiveChildId = useCallback(
    (id: string) => {
      persistSession({ ...session, activeChildId: id });
    },
    [session, persistSession]
  );

  const tuitionParents = useMemo(() => {
    if (!tid) return [];
    return activeDb.profiles.filter((p) => p.tuition_id === tid && p.role === 'parent');
  }, [activeDb.profiles, tid]);

  const refreshWorkspace = useCallback(async () => {
    if (session.mode === 'supabase' && supabaseEnabled) {
      await loadSupabaseSession();
      return;
    }
    const storedLocal = readLocalStorage<ClassoraDataset>(LOCAL_DB_KEY, emptyDataset());
    setLocalDb(storedLocal);
  }, [session.mode, supabaseEnabled, loadSupabaseSession]);

  const completeAdminMfa = useCallback(async () => {
    if (supabaseEnabled) {
      await loadSupabaseSession();
    } else {
      setAdminMfaVerified(true);
    }
  }, [supabaseEnabled, loadSupabaseSession]);

  const allTuitions = useMemo(() => {
    if (session.mode === 'supabase') return supabaseDb.tuitions;
    return localDb.tuitions;
  }, [session.mode, supabaseDb.tuitions, localDb.tuitions]);

  const allProfiles = useMemo(() => {
    if (session.mode === 'supabase') return supabaseDb.profiles;
    return localDb.profiles;
  }, [session.mode, supabaseDb.profiles, localDb.profiles]);

  const allStudentsCountByTuition = useMemo(() => {
    const counts: Record<string, number> = {};
    const list = session.mode === 'supabase' ? supabaseDb.students : localDb.students;
    for (const s of list) {
      counts[s.tuition_id] = (counts[s.tuition_id] ?? 0) + 1;
    }
    return counts;
  }, [session.mode, supabaseDb.students, localDb.students]);

  const allFeesSummaryByTuition = useMemo(() => {
    const map: Record<string, { collectedUpi: number; collectedCash: number; pending: number }> = {};
    const list = session.mode === 'supabase' ? supabaseDb.fees : localDb.fees;
    for (const f of list) {
      if (!map[f.tuition_id]) {
        map[f.tuition_id] = { collectedUpi: 0, collectedCash: 0, pending: 0 };
      }
      const paid = Number(f.amount_paid) || 0;
      const due = Number(f.amount_due) || 0;
      if (paid > 0) {
        if (f.payment_mode === 'cash') map[f.tuition_id].collectedCash += paid;
        else map[f.tuition_id].collectedUpi += paid;
      }
      if (f.status !== 'paid') {
        map[f.tuition_id].pending += Math.max(0, due - paid);
      }
    }
    return map;
  }, [session.mode, supabaseDb.fees, localDb.fees]);

  const allInquiriesCountByTuition = useMemo(() => {
    const map: Record<string, { total: number; newCount: number; enrolledCount: number }> = {};
    const list = session.mode === 'supabase' ? supabaseDb.inquiries : localDb.inquiries;
    for (const inq of list) {
      if (!map[inq.tuition_id]) {
        map[inq.tuition_id] = { total: 0, newCount: 0, enrolledCount: 0 };
      }
      map[inq.tuition_id].total += 1;
      if (inq.status === 'new') map[inq.tuition_id].newCount += 1;
      if (inq.status === 'enrolled') map[inq.tuition_id].enrolledCount += 1;
    }
    return map;
  }, [session.mode, supabaseDb.inquiries, localDb.inquiries]);

  const logout = useCallback(async () => {
    clearWorkspaceRefSnapshots();
    publicSlugCacheRef.current.clear();
    publicInviteCacheRef.current.clear();
    knownMessageIdsRef.current.clear();
    seededKnownMessagesRef.current = null;

    if (typeof window !== 'undefined') {
      try {
        // Unbind Web Push endpoint on logout so shared devices never receive notifications for the prior user
        if ('serviceWorker' in navigator && 'PushManager' in window) {
          const reg = await navigator.serviceWorker.getRegistration('/sw.js');
          const sub = await reg?.pushManager.getSubscription();
          if (sub) {
            await fetch('/api/push/subscribe', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ endpoint: sub.endpoint }),
            }).catch(() => null);
            await sub.unsubscribe().catch(() => null);
          }
        }
      } catch {
        // Best-effort push unsubscribe
      }
      await fetch('/api/student/logout', { method: 'POST' }).catch(() => null);

      try {
        window.localStorage.removeItem(PENDING_TUTOR_SETUP_KEY);
        window.localStorage.removeItem('bf_reg_pending_otp_v1');
        window.localStorage.removeItem('bf_reg_verified_email_v1');
        window.sessionStorage.removeItem('bf_reg_pending_otp_v1');
        window.sessionStorage.removeItem('bf_reg_verified_email_v1');
        const keysToDelete: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith('batchflow_reminded_')) keysToDelete.push(k);
        }
        keysToDelete.forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // Ignore storage errors
      }
    }

    if (supabaseEnabled) {
      const supabase = getSupabaseBrowserClient();
      await supabase?.auth.signOut();
    }
    setSupabaseProfile(null);
    setSupabaseDb(emptyDataset());
    setAdminMfaVerified(false);
    persistSession({
      mode: null,
      currentUserId: null,
      activeTuitionId: null,
      activeChildId: null,
    });
  }, [supabaseEnabled, persistSession]);

  // Enforce 24-hour temporary passcode expiry automatically for logged-in Parents
  const tempExpiryLockRef = useRef(false);
  useEffect(() => {
    if (!ready || !currentUser || currentUser.role !== 'parent') {
      tempExpiryLockRef.current = false;
      return;
    }

    const checkExpiry = async () => {
      if (tempExpiryLockRef.current) return;
      if (!isTempPasscodeExpired(currentUser)) return;
      tempExpiryLockRef.current = true;
      emitAuditEventBestEffort({
        eventType: 'parent_temp_passcode_expired_logout',
        severity: 'warning',
        actorRole: 'parent',
        actorId: currentUser.id,
        actorName: currentUser.full_name,
        actorIdentifier: formatAccountIdentifier(currentUser),
        tuitionId: currentUser.tuition_id,
        tuitionName: activeTuition?.name ?? '',
        portal: 'parent',
        details: 'Auto-logged out Parent Portal session after 24h temporary passcode expired',
      });
      await logout();
      toast.error(
        'Your 24-hour temporary passcode expired. Ask your Primary Tutor for a fresh temporary passcode.'
      );
      if (typeof window !== 'undefined') {
        window.location.replace('/login?portal=parent');
      }
    };

    void checkExpiry();
    if (!currentUser.must_change_passcode) return;
    const timer = window.setInterval(() => {
      void checkExpiry();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [ready, currentUser, activeTuition?.name, logout]);

  const checkSlugAvailable = useCallback(
    async (rawSlug: string): Promise<boolean> => {
      const s = slugify(rawSlug);
      if (!s) return false;
      const takenLocal = localDb.tuitions.some((t) => t.slug === s);
      if (takenLocal) return false;

      if (supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { data } = await supabase
            .from('public_tuitions')
            .select('id')
            .eq('slug', s)
            .maybeSingle();
          if (data) return false;
        }
      }
      return true;
    },
    [localDb.tuitions, supabaseEnabled]
  );

  const registerTutorWorkspace = useCallback(
    async (
      input: RegisterTutorInput
    ): Promise<{ ok: boolean; error?: string; needsEmailConfirm?: boolean }> => {
      const phoneErr = getMobilePhoneError(input.phone, {
        required: true,
        label: 'Mobile / WhatsApp number',
      });
      if (phoneErr) return { ok: false, error: phoneErr };

      const normalizedInput: RegisterTutorInput = {
        ...input,
        phone: sanitizePhoneInput(input.phone),
      };
      const cleanSlug =
        slugify(normalizedInput.slug || normalizedInput.className) || `class-${Date.now()}`;
      const cleanInvite = (
        normalizedInput.inviteCode || generateInviteCode(normalizedInput.className)
      ).toUpperCase();
      const nowIso = new Date().toISOString();

      if (supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return { ok: false, error: 'Supabase client unavailable.' };

        const apiRes = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'tutor',
            ...normalizedInput,
            slug: cleanSlug,
            inviteCode: cleanInvite,
          }),
        }).catch(() => null);

        if (apiRes) {
          const payload = (await apiRes.json().catch(() => null)) as {
            ok?: boolean;
            error?: string;
            needsEmailConfirm?: boolean;
            tuitionId?: string;
            session?: { access_token: string; refresh_token: string } | null;
          } | null;

          if (!apiRes.ok || !payload?.ok) {
            return {
              ok: false,
              error: payload?.error || 'Unable to register tuition workspace.',
            };
          }

          if (payload.session?.access_token && payload.session?.refresh_token) {
            await supabase.auth.setSession({
              access_token: payload.session.access_token,
              refresh_token: payload.session.refresh_token,
            });
            if (typeof window !== 'undefined') window.localStorage.removeItem(PENDING_TUTOR_SETUP_KEY);
            await loadSupabaseSession();
            return { ok: true };
          }

          const { password: _ignoredPwd, ...pendingSetup } = normalizedInput;
          void _ignoredPwd;
          writeLocalStorage(PENDING_TUTOR_SETUP_KEY, {
            ...pendingSetup,
            slug: cleanSlug,
            inviteCode: cleanInvite,
          });
          return {
            ok: true,
            needsEmailConfirm: true,
            error: 'Account created! Please confirm your email from your inbox and then sign in.',
          };
        }

        // Network fallback to direct browser signup if route was temporarily unreachable
        const {
          password: rawPassword,
          honeypot: _dropHp,
          botToken: _dropBt,
          ...pendingSetupWithoutPassword
        } = normalizedInput;
        void _dropHp;
        void _dropBt;
        const compactMetaSetup: PendingTutorSetup = {
          ...pendingSetupWithoutPassword,
          slug: cleanSlug,
          inviteCode: cleanInvite,
          upiQrUrl: undefined,
        };

        const { data: authData, error: authErr } = await supabase.auth.signUp({
          email: input.email.trim(),
          password: rawPassword,
          options: {
            data: {
              full_name: input.ownerName.trim(),
              phone: normalizedInput.phone,
              role: 'tutor',
              pending_tuition: compactMetaSetup,
            },
          },
        });

        if (authErr || !authData.user) {
          return { ok: false, error: authErr?.message || 'Unable to register account.' };
        }

        if (Array.isArray(authData.user.identities) && authData.user.identities.length === 0) {
          return {
            ok: false,
            error: 'An account with this email already exists. Please login instead.',
          };
        }

        const fullSetup: PendingTutorSetup = {
          ...pendingSetupWithoutPassword,
          slug: cleanSlug,
          inviteCode: cleanInvite,
        };

        if (!authData.session) {
          writeLocalStorage(PENDING_TUTOR_SETUP_KEY, fullSetup);
          return {
            ok: true,
            needsEmailConfirm: true,
            error:
              'Account created! Please confirm your email from your inbox and then sign in.',
          };
        }

        const prov = await provisionSupabaseTutorWorkspace(supabase, authData.user, fullSetup);
        if (!prov.ok) return { ok: false, error: prov.error || 'Failed to provision workspace.' };

        if (typeof window !== 'undefined') window.localStorage.removeItem(PENDING_TUTOR_SETUP_KEY);
        await loadSupabaseSession();
        return { ok: true };
      }

      // Local Workspace Fallback (when Supabase env vars are not configured yet):
      // Strictly isolated in LOCAL_DB_KEY with ZERO demo students!
      const alreadyExists =
        localDb.profiles.some((p) => p.email.toLowerCase() === input.email.trim().toLowerCase()) ||
        localDb.tuitions.some((t) => t.slug === cleanSlug);
      if (alreadyExists) {
        return {
          ok: false,
          error: 'A class with that URL slug or email already exists locally. Try another name.',
        };
      }

      let resolvedInvite = cleanInvite;
      const localRegRes = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'tutor',
          ...normalizedInput,
          slug: cleanSlug,
          inviteCode: cleanInvite,
        }),
      }).catch(() => null);
      if (localRegRes) {
        const localRegJson = (await localRegRes.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          inviteCode?: string;
        } | null;
        if (!localRegRes.ok && localRegRes.status === 429) {
          return { ok: false, error: localRegJson?.error || 'Too many signup requests.' };
        }
        if (localRegJson?.inviteCode) {
          resolvedInvite = localRegJson.inviteCode;
        }
      }

      const ownerId = createUuid();
      const tuitionId = createUuid();

      const newTuition: Tuition = {
        id: tuitionId,
        name: input.className.trim(),
        slug: cleanSlug,
        owner_id: ownerId,
        category: input.category,
        tagline: input.tagline?.trim() || `Personalised Coaching at ${input.className.trim()}`,
        address: input.address?.trim() || '',
        phone: input.phone.trim(),
        logo_url: '',
        upi_id: input.upiId?.trim() || '',
        upi_qr_url: input.upiQrUrl || '',
        upi_payee_name: input.upiPayeeName?.trim() || input.className.trim(),
        accepts_cash: input.acceptsCash,
        accepts_upi: input.acceptsUpi,
        levels_offered: input.levelsOffered.length ? input.levelsOffered : ['General Batch'],
        sessions_offered: input.sessionsOffered.length ? input.sessionsOffered : ['Morning', 'Evening'],
        subjects: input.subjects.length ? input.subjects : ['Mathematics', 'Science'],
        timings_text: `${input.sessionsOffered.join(' & ')} Sessions`,
        invite_code: resolvedInvite,
        plan_tier: 'free',
        max_students: 20,
        whatsapp_mode: 'free_wame',
        is_active: true,
        created_at: nowIso,
      };

      const newProfile: Profile = {
        id: ownerId,
        tuition_id: tuitionId,
        role: 'tutor',
        full_name: input.ownerName.trim(),
        phone: input.phone.trim(),
        email: input.email.trim(),
        avatar_url: '',
        created_at: nowIso,
      };

      persistLocalDb((prev) => ({
        ...prev,
        tuitions: [...prev.tuitions, newTuition],
        profiles: [...prev.profiles, newProfile],
      }));

      persistSession({
        mode: 'local',
        currentUserId: ownerId,
        activeTuitionId: tuitionId,
        activeChildId: null,
      });

      return { ok: true };
    },
    [supabaseEnabled, localDb, persistLocalDb, persistSession, loadSupabaseSession]
  );

  const loginAccount = useCallback(
    async ({
      email,
      password,
      portal = 'tutor',
      honeypot,
      botToken,
    }: {
      email: string;
      password: string;
      portal?: 'tutor' | 'parent' | 'admin';
      honeypot?: string;
      botToken?: string;
    }): Promise<{
      ok: boolean;
      role?: string;
      error?: string;
      mfaStatus?: 'none' | 'challenge_required' | 'enroll_required';
      factorId?: string | null;
    }> => {
      const cleanEmail = email.trim().toLowerCase();

      const apiRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          password,
          portal,
          ...(honeypot ? { honeypot } : {}),
          ...(botToken ? { botToken } : {}),
        }),
      }).catch(() => null);

      if (apiRes) {
        const json = (await apiRes.json().catch(() => null)) as {
          ok?: boolean;
          mode?: 'supabase' | 'local';
          role?: string;
          mfaStatus?: 'none' | 'challenge_required' | 'enroll_required';
          factorId?: string | null;
          error?: string;
          session?: { access_token: string; refresh_token: string };
        } | null;

        if (!apiRes.ok || !json?.ok) {
          return { ok: false, error: json?.error || 'Invalid email or password.' };
        }

        if (supabaseEnabled && json.session?.access_token && json.session?.refresh_token) {
          const roleMismatch = checkPortalRoleMismatch(portal, json.role ?? 'tutor');
          if (roleMismatch) {
            return { ok: false, error: roleMismatch };
          }
          const isAdminRole = json.role === 'super_admin' || json.role === 'admin';
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          await supabase.auth.setSession({
            access_token: json.session.access_token,
            refresh_token: json.session.refresh_token,
          });
          if (portal === 'admin' && isAdminRole) {
            setAdminMfaVerified(false);
            await loadSupabaseSession();
            return {
              ok: true,
              role: json.role ?? 'super_admin',
              mfaStatus: json.mfaStatus ?? 'enroll_required',
              factorId: json.factorId ?? null,
            };
          }
          await loadSupabaseSession();
          return { ok: true, role: json.role ?? 'tutor' };
        }
      }

      if (supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
        if (!cleanEmail.includes('@')) {
          return {
            ok: false,
            error:
              portal === 'parent'
                ? 'Invalid parent mobile number or 6-digit passcode.'
                : 'Enter a valid email address.',
          };
        }
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error || !data.user) {
          return { ok: false, error: error?.message || 'Invalid email or password.' };
        }
        const { data: prof } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', data.user.id)
          .maybeSingle();
        const resolvedRole = (prof?.role as string) ?? 'tutor';
        const isAdminRole = resolvedRole === 'super_admin' || resolvedRole === 'admin';
        const roleMismatch = checkPortalRoleMismatch(portal, resolvedRole);
        if (roleMismatch) {
          await supabase.auth.signOut();
          return { ok: false, error: roleMismatch };
        }
        if (portal === 'admin' && isAdminRole) {
          setAdminMfaVerified(false);
          const { data: factorsData } = await supabase.auth.mfa.listFactors();
          const verifiedTotp = factorsData?.totp?.find((f) => f.status === 'verified');
          await loadSupabaseSession();
          return {
            ok: true,
            role: resolvedRole,
            mfaStatus: verifiedTotp?.id ? 'challenge_required' : 'enroll_required',
            factorId: verifiedTotp?.id ?? null,
          };
        }
        await loadSupabaseSession();
        return { ok: true, role: resolvedRole };
      }

      const cleanPhoneInput = normalizePhone10(sanitizePhoneInput(cleanEmail));
      const allLocalMatches = localDb.profiles.filter((p) => {
        if (p.email.toLowerCase() === cleanEmail) return true;
        if (
          portal === 'parent' &&
          p.role === 'parent' &&
          cleanPhoneInput.length === 10 &&
          normalizePhone10(p.phone) === cleanPhoneInput
        ) {
          return true;
        }
        return false;
      });
      const roleMatchingLocal = allLocalMatches.filter(
        (p) => !checkPortalRoleMismatch(portal, p.role)
      );
      const wrongRoleLocal =
        roleMatchingLocal.length === 0 ? allLocalMatches[0] ?? null : null;

      if (wrongRoleLocal) {
        const mismatchMsg = checkPortalRoleMismatch(portal, wrongRoleLocal.role);
        if (mismatchMsg) {
          emitAuditEventBestEffort({
            eventType: 'login_failed',
            severity: 'alert',
            actorRole: wrongRoleLocal.role,
            actorId: wrongRoleLocal.id,
            actorName: wrongRoleLocal.full_name,
            actorIdentifier: formatAccountIdentifier(wrongRoleLocal) || cleanEmail,
            tuitionId: wrongRoleLocal.tuition_id,
            portal,
            details: `Blocked cross-portal login in local mode (${wrongRoleLocal.role} on ${portal})`,
          });
          return { ok: false, error: mismatchMsg };
        }
      }

      const activeRoleMatches = roleMatchingLocal.filter(
        (p) => Boolean(p.tuition_id) || p.role === 'super_admin'
      );

      if (
        activeRoleMatches.length === 0 &&
        roleMatchingLocal.length > 0 &&
        portal === 'parent'
      ) {
        return {
          ok: false,
          error:
            'This Parent Portal account is no longer enrolled in an active class. Contact your coaching tutor.',
        };
      }

      const candidateProfiles =
        activeRoleMatches.length > 0 ? activeRoleMatches : roleMatchingLocal;

      let localProfile: Profile | undefined = candidateProfiles[0];
      if (portal === 'parent' && candidateProfiles.length > 0) {
        const passcodes = readLocalParentPasscodes();
        let exactPasscodeMatch: Profile | undefined;
        for (const p of candidateProfiles) {
          if (await matchesLocalParentPasscode(p.id, password, passcodes[p.id])) {
            exactPasscodeMatch = p;
            break;
          }
        }
        const noPasscodeSeedMatch = candidateProfiles.find((p) => !passcodes[p.id]);
        localProfile = exactPasscodeMatch ?? noPasscodeSeedMatch ?? candidateProfiles[0];
        const expectedPasscode = passcodes[localProfile.id];
        if (expectedPasscode && !(await matchesLocalParentPasscode(localProfile.id, password, expectedPasscode))) {
          emitAuditEventBestEffort({
            eventType: 'login_failed',
            severity: 'warning',
            actorRole: 'parent',
            actorId: localProfile.id,
            actorName: localProfile.full_name,
            actorIdentifier: formatAccountIdentifier(localProfile) || cleanEmail,
            tuitionId: localProfile.tuition_id,
            portal: 'parent',
            details: 'Incorrect 6-digit Parent Passcode entered (local mode)',
          });
          return {
            ok: false,
            error:
              'Incorrect 6-digit Parent Passcode. Ask your tutor or check your WhatsApp details.',
          };
        }
      }

      if (localProfile) {
        const roleMismatch = checkPortalRoleMismatch(portal, localProfile.role);
        if (roleMismatch) {
          return { ok: false, error: roleMismatch };
        }
        if (localProfile.role === 'parent' && isTempPasscodeExpired(localProfile)) {
          emitAuditEventBestEffort({
            eventType: 'parent_temp_passcode_expired_logout',
            severity: 'warning',
            actorRole: 'parent',
            actorId: localProfile.id,
            actorName: localProfile.full_name,
            actorIdentifier: formatAccountIdentifier(localProfile) || cleanEmail,
            tuitionId: localProfile.tuition_id,
            portal: 'parent',
            details: 'Blocked expired 24-hour temporary passcode login (local mode)',
          });
          return {
            ok: false,
            error:
              'Your 24-hour temporary passcode has expired. Request a reset or talk to your Primary Tutor to get a new temporary passcode.',
          };
        }
        const isAdminLocal = localProfile.role === 'super_admin';
        const firstChild =
          localProfile.role === 'parent'
            ? localDb.students.find(
                (s) =>
                  s.tuition_id === localProfile.tuition_id &&
                  (s.parent_id === localProfile.id ||
                    normalizePhone10(s.parent_phone) === normalizePhone10(localProfile.phone))
              )
            : null;
        persistSession({
          mode: 'local',
          currentUserId: localProfile.id,
          activeTuitionId: localProfile.tuition_id,
          activeChildId: firstChild?.id ?? null,
        });
        const matchedTuitionName =
          localDb.tuitions.find((t) => t.id === localProfile.tuition_id)?.name ?? '';
        emitAuditEventBestEffort({
          eventType: 'login_success',
          severity: 'info',
          actorRole: localProfile.role,
          actorId: localProfile.id,
          actorName: localProfile.full_name,
          actorIdentifier: formatAccountIdentifier(localProfile) || cleanEmail,
          tuitionId: localProfile.tuition_id,
          tuitionName: matchedTuitionName,
          portal,
          details:
            localProfile.role === 'parent' && localProfile.must_change_passcode
              ? 'Parent signed in with 24h temporary passcode (local mode)'
              : `Signed into ${portal} portal (local mode)`,
        });
        if (portal === 'admin' && isAdminLocal) {
          setAdminMfaVerified(false);
          return {
            ok: true,
            role: localProfile.role,
            mfaStatus: 'challenge_required',
            factorId: 'local-totp',
          };
        }
        return { ok: true, role: localProfile.role };
      }

      emitAuditEventBestEffort({
        eventType: 'login_failed',
        severity: 'warning',
        actorRole: portal,
        actorIdentifier: cleanEmail,
        portal,
        details: 'Account not found during login attempt (local mode)',
      });
      return {
        ok: false,
        error:
          'Account not found. Connect Supabase in .env.local for cloud accounts or register a new workspace.',
      };
    },
    [supabaseEnabled, localDb, loadSupabaseSession, persistSession]
  );

  const updateAccountPassword = useCallback(
    async ({
      currentPassword,
      newPassword,
    }: {
      currentPassword: string;
      newPassword: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!currentPassword.trim()) {
        return { ok: false, error: 'Please enter your current password.' };
      }
      const pwdErr = getFirstPasswordError(newPassword);
      if (pwdErr) {
        return { ok: false, error: pwdErr };
      }
      if (currentPassword === newPassword) {
        return {
          ok: false,
          error: 'New password must be different from your current password.',
        };
      }

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase || !currentUser?.email) {
          return { ok: false, error: 'Unable to verify active account session.' };
        }

        let verifiedCurrent = false;
        for (const candidatePwd of buildParentPasswordCandidates(currentPassword)) {
          const { error: verifyErr } = await supabase.auth.signInWithPassword({
            email: currentUser.email,
            password: candidatePwd,
          });
          if (!verifyErr) {
            verifiedCurrent = true;
            break;
          }
        }
        if (!verifiedCurrent) {
          return { ok: false, error: 'Current password is incorrect.' };
        }

        const { error: updateErr } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (updateErr) {
          return { ok: false, error: updateErr.message || 'Could not update password.' };
        }
        return { ok: true };
      }

      return { ok: true };
    },
    [session.mode, supabaseEnabled, currentUser]
  );

  const getPublicTuitionByInviteCode = useCallback(
    async (code: string): Promise<Tuition | null> => {
      const clean = code.trim().toUpperCase();
      if (!clean) return null;

      const cached = publicInviteCacheRef.current.get(clean);
      if (cached && Date.now() - cached.ts < PUBLIC_CACHE_TTL_MS) {
        return cached.data;
      }

      if (supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { data } = await supabase
            .from('public_tuitions')
            .select('*')
            .ilike('invite_code', clean)
            .maybeSingle();
          const result = (data as Tuition) ?? null;
          publicInviteCacheRef.current.set(clean, { ts: Date.now(), data: result });
          if (result) return result;
        }
      }

      const fromLocal = localDb.tuitions.find(
        (t) => t.invite_code.toUpperCase() === clean && t.is_active !== false
      );
      if (fromLocal) return fromLocal;
      return null;
    },
    [localDb.tuitions, supabaseEnabled]
  );

  const getPublicTuitionBySlug = useCallback(
    async (slug: string): Promise<Tuition | null> => {
      const clean = slug.trim().toLowerCase();
      if (!clean) return null;

      const cached = publicSlugCacheRef.current.get(clean);
      if (cached && Date.now() - cached.ts < PUBLIC_CACHE_TTL_MS) {
        return cached.data;
      }

      if (supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { data } = await supabase
            .from('public_tuitions')
            .select('*')
            .eq('slug', clean)
            .maybeSingle();
          const result = (data as Tuition) ?? null;
          publicSlugCacheRef.current.set(clean, { ts: Date.now(), data: result });
          if (result) return result;
        }
      }

      const fromLocal = localDb.tuitions.find(
        (t) => t.slug.toLowerCase() === clean && t.is_active !== false
      );
      if (fromLocal) return fromLocal;
      return null;
    },
    [localDb.tuitions, supabaseEnabled]
  );

  const registerParentAccount = useCallback(
    async (_input: {
      fullName: string;
      phone: string;
      email: string;
      password: string;
      inviteCode: string;
      honeypot?: string;
      botToken?: string;
    }): Promise<{
      ok: boolean;
      error?: string;
      needsEmailConfirm?: boolean;
      alreadyRegistered?: boolean;
    }> => {
      void _input;
      return {
        ok: false,
        error:
          'Parent self-registration is disabled. Your coaching tutor creates your Parent Login and shares your mobile number + 6-digit passcode.',
      };
    },
    []
  );

  // ---------------- TUTOR / TENANT MUTATIONS ----------------

  const invalidatePublicTuitionCaches = useCallback(() => {
    publicSlugCacheRef.current.clear();
    publicInviteCacheRef.current.clear();
  }, []);

  const updateTuitionSettings = useCallback(
    async (patch: Partial<Tuition>) => {
      if (!activeTuition) return;
      const sanitizedPatch: Partial<Tuition> = { ...patch };
      if (sanitizedPatch.upi_id !== undefined) {
        const cleanVpa = sanitizedPatch.upi_id.trim();
        if (cleanVpa && !isValidUpiId(cleanVpa)) {
          toast.error('Enter a valid UPI ID (e.g., class@okaxis).');
          return;
        }
        sanitizedPatch.upi_id = cleanVpa;
      }
      if (sanitizedPatch.logo_url !== undefined) {
        sanitizedPatch.logo_url = sanitizeSafeUrl(sanitizedPatch.logo_url, {
          allowDataImage: true,
          allowRelative: true,
        });
      }
      if (sanitizedPatch.upi_qr_url !== undefined) {
        sanitizedPatch.upi_qr_url = sanitizeSafeUrl(sanitizedPatch.upi_qr_url, {
          allowDataImage: true,
          allowRelative: true,
        });
      }
      let prevTuitionSnapshot: Tuition | null = null;
      invalidatePublicTuitionCaches();
      updateActiveDb((prev) => {
        prevTuitionSnapshot = prev.tuitions.find((t) => t.id === activeTuition.id) ?? null;
        return {
          ...prev,
          tuitions: prev.tuitions.map((t) =>
            t.id === activeTuition.id ? { ...t, ...sanitizedPatch } : t
          ),
        };
      });
      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { error } = await supabase
            .from('tuitions')
            .update(sanitizedPatch)
            .eq('id', activeTuition.id);
          if (error) {
            if (prevTuitionSnapshot) {
              updateActiveDb((prev) => ({
                ...prev,
                tuitions: prev.tuitions.map((t) =>
                  t.id === activeTuition.id ? prevTuitionSnapshot! : t
                ),
              }));
            }
            if (isMissingRelationOrColumnError(error)) {
              toast.error('Please run SQL migration 012 in Supabase SQL Editor to save Weekly Offs.');
            } else {
              toast.error(error.message || 'Could not update settings.');
            }
            return;
          }
        }
      }
    },
    [activeTuition, invalidatePublicTuitionCaches, session.mode, supabaseEnabled, updateActiveDb]
  );

  const addStudent = useCallback(
    async (input: AddStudentInput): Promise<Student | null> => {
      if (!activeTuition) return null;
      const nowIso = new Date().toISOString();
      const rawPin = input.pin?.trim() || generateRandomPin();
      const pinHash = await hashPinSHA256(rawPin);
      const studentCode = generateStudentCode(activeTuition.name, students.length);
      const cleanParentPhone = normalizePhone10(input.parent_phone);
      const shareWithParent = Boolean(
        input.student_portal_enabled && (input.portal_shared_with_parent ?? true)
      );

      // Auto-link parent if profile exists in activeDb
      const matchedParent = activeDb.profiles.find(
        (p) =>
          p.tuition_id === activeTuition.id &&
          p.role === 'parent' &&
          cleanParentPhone !== '' &&
          normalizePhone10(p.phone) === cleanParentPhone
      );

      const newStudent: Student = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        parent_id: matchedParent?.id ?? null,
        parent_name: input.parent_name?.trim() || null,
        parent_phone: input.parent_phone?.trim() || null,
        student_phone: input.student_phone?.trim() || null,
        full_name: input.full_name.trim(),
        level: input.level.trim(),
        stream_or_board: input.stream_or_board?.trim() || null,
        usual_slot: input.usual_slot,
        monthly_fee: Number(input.monthly_fee) || 0,
        sibling_discount: Number(input.sibling_discount) || 0,
        preferred_payment_mode: input.preferred_payment_mode,
        student_code: studentCode,
        student_pin_hash: pinHash,
        student_portal_pin: input.student_portal_enabled ? rawPin : null,
        portal_shared_with_parent: shareWithParent,
        portal_pin_display: rawPin,
        student_portal_enabled: input.student_portal_enabled,
        streak_days: 0,
        stars_count: 0,
        is_active: true,
        joined_at:
          input.joined_at && /^\d{4}-\d{2}-\d{2}$/.test(input.joined_at.trim())
            ? input.joined_at.trim()
            : getTodayISO(),
        created_at: nowIso,
      };

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          let insertedData: Student | null = null;
          let lastErr: { code?: string; message: string } | null = null;

          // Retry cleanly on concurrent student_code collisions (23505)
          for (let attempt = 0; attempt < 5; attempt++) {
            const candidateCode =
              attempt === 0
                ? studentCode
                : generateStudentCode(activeTuition.name, students.length + attempt, 4);
            const attemptRow = { ...newStudent, student_code: candidateCode };
            const { portal_pin_display: _ignored, ...dbPayload } = attemptRow;
            void _ignored;

            const insertCols = [
              ...SAFE_STUDENT_PUBLIC_COLS,
              'monthly_fee',
              'sibling_discount',
              'student_portal_pin',
            ].join(', ');

            let { data, error } = (await supabase
              .from('students')
              .insert(dbPayload)
              .select(insertCols)
              .single()) as unknown as { data: Student | null; error: { code?: string; message: string } | null };

            if (error && isMissingPortalShareColumnError(error)) {
              const {
                student_portal_pin: _dropPin,
                portal_shared_with_parent: _dropShared,
                ...legacyPayload
              } = dbPayload;
              void _dropPin;
              void _dropShared;
              const retry = (await supabase
                .from('students')
                .insert(legacyPayload)
                .select(SAFE_STUDENT_LEGACY_COLS)
                .single()) as unknown as { data: Student | null; error: { code?: string; message: string } | null };
              data = retry.data;
              error = retry.error;
            }

            if (!error && data) {
              insertedData = data;
              break;
            }

            if (error?.code === '23505' && /student_code/i.test(error.message)) {
              lastErr = error;
              continue;
            }
            lastErr = error;
            break;
          }

          if (!insertedData) {
            toast.error(lastErr?.message || 'Unable to add student.');
            return null;
          }

          const created = {
            ...insertedData,
            student_portal_pin:
              insertedData.student_portal_pin ?? (input.student_portal_enabled ? rawPin : null),
            portal_shared_with_parent:
              insertedData.portal_shared_with_parent ?? shareWithParent,
            portal_pin_display: rawPin,
          };
          updateActiveDb((prev) => ({ ...prev, students: [...prev.students, created] }));
          return created;
        }
      }

      updateActiveDb((prev) => ({
        ...prev,
        students: [...prev.students, newStudent],
      }));
      return newStudent;
    },
    [activeTuition, students.length, activeDb.profiles, session.mode, supabaseEnabled, updateActiveDb]
  );

  const updateStudent = useCallback(
    async (
      id: string,
      patch: Partial<Student> & { newPin?: string }
    ): Promise<{ ok: boolean; error?: string; needsSchemaMigration?: boolean }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const { newPin, ...rest } = patch;
      const finalPatch: Partial<Student> = { ...rest };
      if (newPin && /^\d{4}$/.test(newPin.trim())) {
        const cleanPin = newPin.trim();
        finalPatch.student_pin_hash = await hashPinSHA256(cleanPin);
        finalPatch.student_portal_pin = cleanPin;
        finalPatch.portal_pin_display = cleanPin;
      }

      if (finalPatch.parent_phone !== undefined && finalPatch.parent_id === undefined) {
        const cleanPhone = normalizePhone10(finalPatch.parent_phone);
        const matched = activeDb.profiles.find(
          (p) =>
            p.tuition_id === activeTuition.id &&
            p.role === 'parent' &&
            cleanPhone !== '' &&
            normalizePhone10(p.phone) === cleanPhone
        );
        finalPatch.parent_id = matched?.id ?? null;
      }

      if (finalPatch.parent_id || (finalPatch.parent_phone && finalPatch.parent_phone.trim())) {
        finalPatch.unlinked_by_parent_at = null;
        finalPatch.unlinked_by_parent_name = null;
        finalPatch.unlinked_phone_snapshot = null;
      }

      let prevStudentSnapshot: Student | null = null;
      updateActiveDb((prev) => {
        prevStudentSnapshot =
          prev.students.find((s) => s.id === id && s.tuition_id === activeTuition.id) ?? null;
        return {
          ...prev,
          students: prev.students.map((s) =>
            s.id === id && s.tuition_id === activeTuition.id ? { ...s, ...finalPatch } : s
          ),
        };
      });

      let needsSchemaMigration = false;
      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { portal_pin_display: _ignored, ...dbPatch } = finalPatch;
          void _ignored;
          const { error } = await supabase
            .from('students')
            .update(dbPatch)
            .eq('id', id)
            .eq('tuition_id', activeTuition.id);

          if (error) {
            if (isMissingPortalShareColumnError(error)) {
              needsSchemaMigration = true;
              const {
                student_portal_pin: _dropPin,
                portal_shared_with_parent: _dropShared,
                ...legacyPatch
              } = dbPatch;
              void _dropPin;
              void _dropShared;
              if (Object.keys(legacyPatch).length > 0) {
                const { error: retryErr } = await supabase
                  .from('students')
                  .update(legacyPatch)
                  .eq('id', id)
                  .eq('tuition_id', activeTuition.id);
                if (retryErr) {
                  if (prevStudentSnapshot) {
                    updateActiveDb((prev) => ({
                      ...prev,
                      students: prev.students.map((s) =>
                        s.id === id ? prevStudentSnapshot! : s
                      ),
                    }));
                  }
                  return { ok: false, error: retryErr.message };
                }
              }
            } else {
              if (prevStudentSnapshot) {
                updateActiveDb((prev) => ({
                  ...prev,
                  students: prev.students.map((s) =>
                    s.id === id ? prevStudentSnapshot! : s
                  ),
                }));
              }
              return { ok: false, error: error.message };
            }
          }
        }
      }

      return { ok: true, needsSchemaMigration };
    },
    [activeTuition, activeDb.profiles, session.mode, supabaseEnabled, updateActiveDb]
  );

  const shareStudentLoginToParent = useCallback(
    async ({
      studentId,
      shareWithParent,
      enablePortal = true,
      pin,
    }: {
      studentId: string;
      shareWithParent: boolean;
      enablePortal?: boolean;
      pin?: string;
    }): Promise<{ ok: boolean; error?: string; needsSchemaMigration?: boolean; pinUsed?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const stu = students.find((s) => s.id === studentId);
      if (!stu) return { ok: false, error: 'Student not found.' };

      const cleanPin = pin?.trim();
      const existingPin = (stu.student_portal_pin ?? stu.portal_pin_display ?? '').trim();
      let resolvedPin = cleanPin && /^\d{4}$/.test(cleanPin) ? cleanPin : existingPin;

      if (enablePortal && !/^\d{4}$/.test(resolvedPin) && !stu.student_pin_hash) {
        resolvedPin = generateRandomPin();
      }

      const patch: Partial<Student> & { newPin?: string } = {
        student_portal_enabled: enablePortal,
        portal_shared_with_parent: enablePortal ? shareWithParent : false,
      };
      if (/^\d{4}$/.test(resolvedPin)) {
        patch.newPin = resolvedPin;
      }

      const res = await updateStudent(studentId, patch);
      return {
        ...res,
        pinUsed: /^\d{4}$/.test(resolvedPin) ? resolvedPin : undefined,
      };
    },
    [activeTuition, students, updateStudent]
  );

  const linkStudentToParentAccount = useCallback(
    async (studentId: string, parentProfileId: string | null): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      if (!parentProfileId) {
        const res = await updateStudent(studentId, { parent_id: null });
        return { ok: res.ok, error: res.error };
      }
      const parentProf = activeDb.profiles.find(
        (p) => p.id === parentProfileId && p.tuition_id === activeTuition.id && p.role === 'parent'
      );
      if (!parentProf) return { ok: false, error: 'Parent profile not found in this tuition.' };

      const stu = students.find((s) => s.id === studentId);
      const res = await updateStudent(studentId, {
        parent_id: parentProf.id,
        parent_name: stu?.parent_name?.trim() ? stu.parent_name : parentProf.full_name,
        parent_phone: stu?.parent_phone?.trim() ? stu.parent_phone : parentProf.phone,
      });
      return { ok: res.ok, error: res.error };
    },
    [activeTuition, activeDb.profiles, students, updateStudent]
  );

  const createOrLinkParentForTutor = useCallback(
    async (input: {
      parentName: string;
      parentPhone: string;
      parentEmail?: string;
      passcode?: string;
      studentId?: string;
    }): Promise<{
      ok: boolean;
      createdNew?: boolean;
      parentProfile?: Profile;
      passcodeUsed?: string;
      error?: string;
    }> => {
      if (!activeTuition) return { ok: false, error: 'No active coaching workspace.' };
      const phoneErr = getMobilePhoneError(input.parentPhone, {
        required: true,
        label: 'Parent mobile number',
      });
      if (phoneErr) return { ok: false, error: phoneErr };

      const cleanName = input.parentName.trim() || 'Parent / Guardian';
      const cleanPhone = sanitizePhoneInput(input.parentPhone);
      const clean10 = normalizePhone10(cleanPhone);
      const cleanEmail = (input.parentEmail ?? '').trim().toLowerCase();
      const requestedPasscode = (input.passcode ?? '').trim();
      if (requestedPasscode && !isValidParentPasscode(requestedPasscode)) {
        return { ok: false, error: 'Parent Passcode must be exactly 6 digits.' };
      }

      if (session.mode === 'supabase' && supabaseEnabled) {
        const res = await fetch('/api/tutor/parents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'create_or_link',
            parentName: cleanName,
            parentPhone: clean10,
            parentEmail: cleanEmail,
            passcode: requestedPasscode,
            ...(input.studentId ? { studentId: input.studentId } : {}),
          }),
        }).catch(() => null);

        const json = (await res?.json().catch(() => null)) as {
          ok?: boolean;
          createdNew?: boolean;
          parentProfile?: Profile;
          passcodeUsed?: string;
          error?: string;
        } | null;

        if (!res || !res.ok || !json?.ok || !json.parentProfile) {
          return { ok: false, error: json?.error || 'Could not create parent portal login.' };
        }

        const savedProf = json.parentProfile;
        updateActiveDb((prev) => {
          const exists = prev.profiles.some((p) => p.id === savedProf.id);
          const nextProfiles = exists
            ? prev.profiles.map((p) => (p.id === savedProf.id ? savedProf : p))
            : [...prev.profiles, savedProf];
          const nextStudents = prev.students.map((s) =>
            s.tuition_id === activeTuition.id &&
            ((input.studentId && s.id === input.studentId) ||
              normalizePhone10(s.parent_phone) === clean10)
              ? {
                  ...s,
                  parent_id: savedProf.id,
                  parent_name: s.parent_name || savedProf.full_name,
                  parent_phone: s.parent_phone || savedProf.phone,
                  unlinked_by_parent_at: null,
                  unlinked_by_parent_name: null,
                  unlinked_phone_snapshot: null,
                }
              : s
          );
          return { ...prev, profiles: nextProfiles, students: nextStudents };
        });

        return {
          ok: true,
          createdNew: Boolean(json.createdNew),
          parentProfile: savedProf,
          passcodeUsed: json.passcodeUsed,
        };
      }

      // Local demo mode fallback: reuse existing parent on same mobile or create cleanly
      const existingParent = activeDb.profiles.find(
        (p) =>
          p.tuition_id === activeTuition.id &&
          p.role === 'parent' &&
          normalizePhone10(p.phone) === clean10
      );

      if (existingParent) {
        if (input.studentId) {
          updateActiveDb((prev) => ({
            ...prev,
            students: prev.students.map((s) =>
              s.id === input.studentId
                ? {
                    ...s,
                    parent_id: existingParent.id,
                    parent_name: s.parent_name || existingParent.full_name,
                    parent_phone: s.parent_phone || existingParent.phone,
                    unlinked_by_parent_at: null,
                    unlinked_by_parent_name: null,
                    unlinked_phone_snapshot: null,
                  }
                : s
            ),
          }));
        }
        return { ok: true, createdNew: false, parentProfile: existingParent };
      }

      const finalPasscode = requestedPasscode || generateParentPasscode();
      const tempExpiresIso = computeTempPasscodeExpiryIso();
      if (!isPrimaryTuitionOwner(currentUser, activeTuition)) {
        return {
          ok: false,
          error: 'Only the Primary Coaching Owner can issue new Parent Portal credentials.',
        };
      }
      const createdProf: Profile = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        role: 'parent',
        full_name: cleanName,
        phone: clean10,
        email: cleanEmail || buildInternalParentEmail(clean10, activeTuition.id),
        avatar_url: '',
        must_change_passcode: true,
        temp_passcode_expires_at: tempExpiresIso,
        created_at: new Date().toISOString(),
      };
      await writeLocalParentPasscode(createdProf.id, finalPasscode);

      updateActiveDb((prev) => ({
        ...prev,
        profiles: [...prev.profiles, createdProf],
        students: prev.students.map((s) =>
          s.tuition_id === activeTuition.id &&
          ((input.studentId && s.id === input.studentId) ||
            normalizePhone10(s.parent_phone) === clean10)
            ? {
                ...s,
                parent_id: createdProf.id,
                parent_name: s.parent_name || createdProf.full_name,
                parent_phone: s.parent_phone || createdProf.phone,
                unlinked_by_parent_at: null,
                unlinked_by_parent_name: null,
                unlinked_phone_snapshot: null,
              }
            : s
        ),
      }));

      emitAuditEventBestEffort({
        eventType: 'parent_temp_passcode_issued',
        severity: 'info',
        actorRole: 'tutor',
        actorId: currentUser?.id ?? null,
        actorName: currentUser?.full_name ?? '',
        actorIdentifier: formatAccountIdentifier(currentUser),
        tuitionId: activeTuition.id,
        tuitionName: activeTuition.name,
        portal: 'tutor',
        details: `Issued 24h temporary Parent Passcode for ${cleanName} (${clean10})`,
      });

      return {
        ok: true,
        createdNew: true,
        parentProfile: createdProf,
        passcodeUsed: finalPasscode,
      };
    },
    [activeTuition, currentUser, session.mode, supabaseEnabled, activeDb.profiles, updateActiveDb]
  );

  const resetParentPasscodeForTutor = useCallback(
    async (input: {
      parentId: string;
      passcode?: string;
    }): Promise<{ ok: boolean; passcodeUsed?: string; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active coaching workspace.' };
      if (!isPrimaryTuitionOwner(currentUser, activeTuition)) {
        return {
          ok: false,
          error: 'Only the Primary Coaching Owner can reset Parent Portal passcodes.',
        };
      }
      const requestedPasscode = (input.passcode ?? '').trim();
      if (requestedPasscode && !isValidParentPasscode(requestedPasscode)) {
        return { ok: false, error: 'Parent Passcode must be a non-repeating 6-digit number.' };
      }

      if (session.mode === 'supabase' && supabaseEnabled) {
        const res = await fetch('/api/tutor/parents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'reset_passcode',
            parentId: input.parentId,
            passcode: requestedPasscode,
          }),
        }).catch(() => null);

        const json = (await res?.json().catch(() => null)) as {
          ok?: boolean;
          passcodeUsed?: string;
          tempPasscodeExpiresAt?: string;
          error?: string;
        } | null;

        if (!res || !res.ok || !json?.ok || !json.passcodeUsed) {
          return { ok: false, error: json?.error || 'Could not reset parent passcode.' };
        }
        const expiresAt = json.tempPasscodeExpiresAt || computeTempPasscodeExpiryIso();
        updateActiveDb((prev) => ({
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.id === input.parentId
              ? { ...p, must_change_passcode: true, temp_passcode_expires_at: expiresAt }
              : p
          ),
          parent_reset_requests: (prev.parent_reset_requests ?? []).filter(
            (r) => !(r.tuition_id === activeTuition.id && r.parent_id === input.parentId)
          ),
        }));
        return { ok: true, passcodeUsed: json.passcodeUsed };
      }

      const targetParent = activeDb.profiles.find(
        (p) => p.id === input.parentId && p.tuition_id === activeTuition.id && p.role === 'parent'
      );
      if (!targetParent) return { ok: false, error: 'Parent account not found in this class.' };

      const finalPasscode = requestedPasscode || generateParentPasscode();
      const expiresAtIso = computeTempPasscodeExpiryIso();
      await writeLocalParentPasscode(targetParent.id, finalPasscode);
      updateActiveDb((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === targetParent.id
            ? { ...p, must_change_passcode: true, temp_passcode_expires_at: expiresAtIso }
            : p
        ),
        parent_reset_requests: (prev.parent_reset_requests ?? []).filter(
          (r) => !(r.tuition_id === activeTuition.id && r.parent_id === targetParent.id)
        ),
      }));
      emitAuditEventBestEffort({
        eventType: 'parent_temp_passcode_reset',
        severity: 'info',
        actorRole: 'tutor',
        actorId: currentUser?.id ?? null,
        actorName: currentUser?.full_name ?? '',
        actorIdentifier: formatAccountIdentifier(currentUser),
        tuitionId: activeTuition.id,
        tuitionName: activeTuition.name,
        portal: 'tutor',
        details: `Primary Tutor reset 24h temporary passcode for ${targetParent.full_name} (${targetParent.phone})`,
      });
      return { ok: true, passcodeUsed: finalPasscode };
    },
    [activeTuition, currentUser, session.mode, supabaseEnabled, activeDb.profiles, updateActiveDb]
  );

  const completeSessionWithTokens = useCallback(
    async (sessionTokens: {
      access_token: string;
      refresh_token: string;
    }): Promise<{ ok: boolean; role?: string; error?: string }> => {
      if (!supabaseEnabled) {
        return { ok: false, error: 'Supabase unavailable.' };
      }
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return { ok: false, error: 'Supabase unavailable.' };

      const { error } = await supabase.auth.setSession({
        access_token: sessionTokens.access_token,
        refresh_token: sessionTokens.refresh_token,
      });
      if (error) {
        return { ok: false, error: error.message || 'Could not establish session.' };
      }
      await loadSupabaseSession();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const { data: prof } = user
        ? await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
        : { data: null };
      return { ok: true, role: (prof?.role as string) || 'parent' };
    },
    [supabaseEnabled, loadSupabaseSession]
  );

  const updateParentCustomPasscode = useCallback(
    async ({
      currentPasscode,
      newPasscode,
    }: {
      currentPasscode?: string;
      newPasscode: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!currentUser || currentUser.role !== 'parent') {
        return { ok: false, error: 'Parent account required.' };
      }
      const validationErr = validateCustomParentPasscode(newPasscode);
      if (validationErr) return { ok: false, error: validationErr };

      if (session.mode === 'supabase' && supabaseEnabled) {
        const res = await fetch('/api/auth/parent-passcode', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            currentPasscode: (currentPasscode ?? '').trim(),
            newPasscode: newPasscode.trim(),
          }),
        }).catch(() => null);
        const json = (await res?.json().catch(() => null)) as {
          ok?: boolean;
          code?: string;
          error?: string;
          passcodeChangedAt?: string;
        } | null;

        if (!res || !res.ok || !json?.ok) {
          if (json?.code === 'TEMP_PASSCODE_EXPIRED') {
            await logout();
          }
          return { ok: false, error: json?.error || 'Could not update your 6-digit PIN.' };
        }
        setSupabaseProfile((prev) =>
          prev
            ? {
                ...prev,
                must_change_passcode: false,
                temp_passcode_expires_at: null,
                passcode_changed_at: json.passcodeChangedAt ?? new Date().toISOString(),
              }
            : prev
        );
        updateActiveDb((prev) => ({
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.id === currentUser.id
              ? {
                  ...p,
                  must_change_passcode: false,
                  temp_passcode_expires_at: null,
                  passcode_changed_at: json.passcodeChangedAt ?? new Date().toISOString(),
                }
              : p
          ),
        }));
        return { ok: true };
      }

      if (isTempPasscodeExpired(currentUser)) {
        await logout();
        return {
          ok: false,
          error: 'Your 24-hour temporary passcode expired. Ask your Primary Tutor for a reset.',
        };
      }

      const passcodes = readLocalParentPasscodes();
      const expected = passcodes[currentUser.id];
      if (!currentUser.must_change_passcode || (currentPasscode ?? '').trim().length > 0) {
        if (expected && !(await matchesLocalParentPasscode(currentUser.id, currentPasscode ?? '', expected))) {
          return { ok: false, error: 'Current PIN / passcode is incorrect.' };
        }
      }

      const nowIso = new Date().toISOString();
      await writeLocalParentPasscode(currentUser.id, newPasscode.trim());
      updateActiveDb((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === currentUser.id
            ? {
                ...p,
                must_change_passcode: false,
                temp_passcode_expires_at: null,
                passcode_changed_at: nowIso,
              }
            : p
        ),
      }));
      emitAuditEventBestEffort({
        eventType: 'parent_passcode_changed',
        severity: 'info',
        actorRole: 'parent',
        actorId: currentUser.id,
        actorName: currentUser.full_name,
        actorIdentifier: formatAccountIdentifier(currentUser),
        tuitionId: currentUser.tuition_id,
        tuitionName: activeTuition?.name ?? '',
        portal: 'parent',
        details: currentUser.must_change_passcode
          ? 'Parent set personal 6-digit PIN within 24h window (local mode)'
          : 'Parent updated custom 6-digit PIN (local mode)',
      });
      return { ok: true };
    },
    [currentUser, activeTuition?.name, session.mode, supabaseEnabled, logout, updateActiveDb]
  );

  const requestParentPasscodeReset = useCallback(
    async ({
      phone,
      honeypot,
      botToken,
    }: {
      phone: string;
      honeypot?: string;
      botToken?: string;
    }): Promise<{ ok: boolean; message?: string; error?: string }> => {
      const phoneErr = getMobilePhoneError(phone, {
        required: true,
        label: 'Registered parent mobile number',
      });
      if (phoneErr) return { ok: false, error: phoneErr };

      const clean10 = normalizePhone10(sanitizePhoneInput(phone));
      const res = await fetch('/api/auth/parent-reset-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: clean10,
          ...(honeypot ? { honeypot } : {}),
          ...(botToken ? { botToken } : {}),
        }),
      }).catch(() => null);

      const json = (await res?.json().catch(() => null)) as {
        ok?: boolean;
        mode?: 'local' | 'supabase';
        message?: string;
        error?: string;
      } | null;

      if (!res || !res.ok || !json?.ok) {
        return { ok: false, error: json?.error || 'Could not submit reset request.' };
      }

      if (json.mode === 'local' || !supabaseEnabled) {
        const nowIso = new Date().toISOString();
        const matchingParents = localDb.profiles.filter(
          (p) =>
            p.role === 'parent' &&
            Boolean(p.tuition_id) &&
            normalizePhone10(p.phone) === clean10
        );
        if (matchingParents.length > 0) {
          persistLocalDb((prev) => {
            const existingList = prev.parent_reset_requests ?? [];
            let nextList = [...existingList];
            for (const par of matchingParents) {
              if (!par.tuition_id) continue;
              const idx = nextList.findIndex(
                (r) =>
                  r.tuition_id === par.tuition_id &&
                  r.parent_id === par.id &&
                  r.status === 'pending'
              );
              if (idx >= 0) {
                nextList[idx] = { ...nextList[idx], requested_at: nowIso, parent_phone: clean10 };
              } else {
                nextList = [
                  {
                    id: createUuid(),
                    tuition_id: par.tuition_id,
                    parent_id: par.id,
                    parent_name: par.full_name,
                    parent_phone: clean10,
                    status: 'pending',
                    resolved_by: null,
                    resolved_at: null,
                    requested_at: nowIso,
                  },
                  ...nextList,
                ];
              }
            }
            return { ...prev, parent_reset_requests: nextList };
          });
        }
      }

      return { ok: true, message: json.message };
    },
    [supabaseEnabled, localDb.profiles, persistLocalDb]
  );

  const dismissParentResetRequest = useCallback(
    async (requestId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      if (!isPrimaryTuitionOwner(currentUser, activeTuition)) {
        return { ok: false, error: 'Only the Primary Coaching Owner can manage reset requests.' };
      }

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
        const { error } = await supabase
          .from('parent_reset_requests')
          .update({
            status: 'dismissed',
            resolved_by: currentUser?.id ?? null,
            resolved_at: new Date().toISOString(),
          })
          .eq('id', requestId)
          .eq('tuition_id', activeTuition.id);
        if (error) return { ok: false, error: error.message };
      }

      updateActiveDb((prev) => ({
        ...prev,
        parent_reset_requests: (prev.parent_reset_requests ?? []).filter(
          (r) => r.id !== requestId
        ),
      }));
      return { ok: true };
    },
    [activeTuition, currentUser, session.mode, supabaseEnabled, updateActiveDb]
  );

  const updateParentPhoneAndRelink = useCallback(
    async (_phone: string): Promise<{ ok: boolean; linkedCount: number; error?: string }> => {
      void _phone;
      return {
        ok: false,
        linkedCount: 0,
        error:
          'Parent phone linking is managed by your Coaching Tutor for child safety. Contact your tutor via WhatsApp below or enter Student ID & PIN.',
      };
    },
    []
  );

  const linkChildWithStudentCode = useCallback(
    async ({
      studentCode,
      pin,
    }: {
      studentCode: string;
      pin: string;
    }): Promise<{ ok: boolean; studentName?: string; error?: string }> => {
      if (!currentUser || currentUser.role !== 'parent') {
        return { ok: false, error: 'Parent account required.' };
      }
      const cleanCode = studentCode.trim().toUpperCase();
      const cleanPin = pin.trim();
      if (!cleanCode || !/^\d{4}$/.test(cleanPin)) {
        return { ok: false, error: 'Enter a valid Student ID and 4-digit PIN.' };
      }
      const pinHash = await hashPinSHA256(cleanPin);

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return { ok: false, error: 'Supabase unavailable.' };

        const { data, error } = await supabase.rpc('link_parent_to_student_by_code', {
          p_student_code: cleanCode,
          p_pin_hash: pinHash,
        });

        if (error) {
          const msg = error.message.toLowerCase();
          if (msg.includes('link_parent_to_student_by_code')) {
            return {
              ok: false,
              error:
                'Database setup incomplete: please ask your coaching owner to run migration 003 in Supabase, or have your tutor match your parent phone number.',
            };
          }
          return { ok: false, error: error.message };
        }

        const result = data as { ok?: boolean; error?: string; student_name?: string } | null;
        if (!result?.ok) {
          return {
            ok: false,
            error: result?.error || 'Could not link student with that ID and PIN.',
          };
        }

        await loadSupabaseSession();
        return { ok: true, studentName: result.student_name };
      }

      const target = students.find(
        (s) =>
          s.is_active &&
          s.student_code.toUpperCase() === cleanCode &&
          s.student_portal_enabled &&
          s.student_pin_hash === pinHash
      );
      if (!target) {
        return { ok: false, error: 'Invalid Student ID, PIN, or Student Portal not enabled yet.' };
      }
      updateActiveDb((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === target.id
            ? {
                ...s,
                parent_id: currentUser.id,
                parent_phone: s.parent_phone?.trim() ? s.parent_phone : currentUser.phone,
                parent_name: s.parent_name?.trim() ? s.parent_name : currentUser.full_name,
              }
            : s
        ),
      }));
      return { ok: true, studentName: target.full_name };
    },
    [currentUser, session.mode, supabaseEnabled, loadSupabaseSession, students, updateActiveDb]
  );

  const unlinkWrongChildFromParent = useCallback(
    async (studentId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!currentUser || currentUser.role !== 'parent') {
        return { ok: false, error: 'Parent account required.' };
      }

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return { ok: false, error: 'Supabase unavailable.' };

        const { data, error } = await supabase.rpc('unlink_wrong_student_from_parent', {
          p_student_id: studentId,
        });

        if (error) {
          return { ok: false, error: error.message };
        }
        const res = data as { ok?: boolean; error?: string; student_name?: string; tuition_id?: string } | null;
        if (!res?.ok) {
          return { ok: false, error: res?.error || 'Could not unlink student.' };
        }

        // Notify tutor via Web Push (best-effort)
        if (res.tuition_id) {
          fetch('/api/push/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              tuitionId: res.tuition_id,
              targetRole: 'tutor',
              title: 'Wrong-Parent Unlink Alert',
              messageBody: `${currentUser.full_name} marked ${res.student_name || 'a student'} as "Not my child" and unlinked.`,
              url: '/tutor/messages',
              isImportant: true,
            }),
          }).catch(() => {});
        }

        await loadSupabaseSession();
        return { ok: true };
      }

      const nowIso = new Date().toISOString();
      const userPhone = normalizePhone10(currentUser.phone);
      const targetStu = students.find(
        (s) =>
          s.id === studentId &&
          (s.parent_id === currentUser.id ||
            (userPhone !== '' && normalizePhone10(s.parent_phone) === userPhone))
      );

      if (!targetStu) {
        return { ok: false, error: 'Student not linked to your account.' };
      }

      const alertMsg: PortalMessage = {
        id: createUuid(),
        tuition_id: targetStu.tuition_id,
        parent_id: null,
        student_id: targetStu.id,
        sender_id: currentUser.id,
        sender_role: 'system',
        sender_name: currentUser.full_name,
        title: 'Wrong-Parent Unlink Alert',
        body: `${currentUser.full_name} marked "${targetStu.full_name}" (${targetStu.student_code}) as "Not my child" and unlinked from their Parent Portal. Mistaken phone (${targetStu.parent_phone || 'N/A'}) was cleared — please enter the real parent phone.`,
        is_important: true,
        is_read_by_tutor: false,
        is_read_by_parent: true,
        created_at: nowIso,
      };

      updateActiveDb((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          s.id === studentId
            ? {
                ...s,
                parent_id: null,
                parent_phone: null,
                unlinked_by_parent_at: nowIso,
                unlinked_by_parent_name: currentUser.full_name,
                unlinked_phone_snapshot: s.parent_phone,
              }
            : s
        ),
        portal_messages: [alertMsg, ...(prev.portal_messages ?? [])],
      }));
      return { ok: true };
    },
    [currentUser, session.mode, supabaseEnabled, loadSupabaseSession, students, updateActiveDb]
  );

  const removeStudentsFromClass = useCallback(
    async (studentIds: string[]): Promise<{ ok: boolean; removedCount?: number; error?: string }> => {
      if (!activeTuition || currentUser?.role !== 'tutor') {
        return { ok: false, error: 'Tutor authorization required.' };
      }
      const uniqueIds = Array.from(new Set(studentIds.filter(Boolean)));
      if (!uniqueIds.length) return { ok: true, removedCount: 0 };
      const idSet = new Set(uniqueIds);

      // Optimistic removal with full snapshot rollback on failure
      let snapshotDb: ClassoraDataset | null = null;
      updateActiveDb((prev) => {
        snapshotDb = prev;
        return {
          ...prev,
          students: prev.students.filter(
            (s) => !(s.tuition_id === activeTuition.id && idSet.has(s.id))
          ),
          attendance: prev.attendance.filter((a) => !idSet.has(a.student_id)),
          homework: prev.homework.map((h) =>
            h.target_student_ids?.some((id) => idSet.has(id))
              ? {
                  ...h,
                  target_student_ids: h.target_student_ids.filter((id) => !idSet.has(id)),
                }
              : h
          ),
          homework_status: prev.homework_status.filter((hs) => !idSet.has(hs.student_id)),
          fees: prev.fees.filter((f) => !idSet.has(f.student_id)),
          fee_plans: (prev.fee_plans ?? []).filter((fp) => !idSet.has(fp.student_id)),
          fee_installments: (prev.fee_installments ?? []).filter(
            (fi) => !idSet.has(fi.student_id)
          ),
          certificates: (prev.certificates ?? []).filter((c) => !idSet.has(c.student_id)),
          test_scores: prev.test_scores.filter((ts) => !idSet.has(ts.student_id)),
          quiz_attempts: prev.quiz_attempts.filter((qa) => !idSet.has(qa.student_id)),
        };
      });

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) {
          if (snapshotDb) updateActiveDb(() => snapshotDb!);
          return { ok: false, error: 'Supabase unavailable.' };
        }

        const batchRes = await supabase.rpc('tutor_remove_students_batch', {
          p_tuition_id: activeTuition.id,
          p_student_ids: uniqueIds,
        });

        if (batchRes.error && isMissingRpcFunctionError(batchRes.error)) {
          const { error: delErr } = await supabase
            .from('students')
            .delete()
            .in('id', uniqueIds)
            .eq('tuition_id', activeTuition.id);
          if (delErr) {
            if (snapshotDb) updateActiveDb(() => snapshotDb!);
            return { ok: false, error: delErr.message };
          }
        } else if (batchRes.error) {
          if (snapshotDb) updateActiveDb(() => snapshotDb!);
          return { ok: false, error: batchRes.error.message };
        } else {
          const res = batchRes.data as { ok?: boolean; removed_count?: number; error?: string } | null;
          if (res && res.ok === false) {
            if (snapshotDb) updateActiveDb(() => snapshotDb!);
            return { ok: false, error: res.error || 'Could not remove student(s).' };
          }
          return { ok: true, removedCount: res?.removed_count ?? uniqueIds.length };
        }
      }

      return { ok: true, removedCount: uniqueIds.length };
    },
    [activeTuition, currentUser, session.mode, supabaseEnabled, updateActiveDb]
  );

  const removeStudentFromClass = useCallback(
    async (studentId: string): Promise<{ ok: boolean; error?: string }> => {
      const res = await removeStudentsFromClass([studentId]);
      return { ok: res.ok, error: res.error };
    },
    [removeStudentsFromClass]
  );

  const removeParentFromClass = useCallback(
    async (
      parentId: string,
      options?: { removeStudents?: boolean }
    ): Promise<{ ok: boolean; removedStudentsCount?: number; error?: string }> => {
      if (!activeTuition || currentUser?.role !== 'tutor') {
        return { ok: false, error: 'Tutor authorization required.' };
      }

      const removeStudents = Boolean(options?.removeStudents);
      let removedStudentsCount = 0;

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return { ok: false, error: 'Supabase unavailable.' };

        const { data, error } = await supabase.rpc('tutor_remove_parent_from_class', {
          p_tuition_id: activeTuition.id,
          p_parent_id: parentId,
          p_remove_students: removeStudents,
        });

        if (error) {
          if (isMissingRpcFunctionError(error)) {
            return {
              ok: false,
              error:
                'Please run migration 008 in Supabase SQL Editor to enable removing parent accounts.',
            };
          }
          return { ok: false, error: error.message };
        }

        const res = data as {
          ok?: boolean;
          error?: string;
          removed_students_count?: number;
        } | null;
        if (!res?.ok) {
          return { ok: false, error: res?.error || 'Could not remove parent from class.' };
        }
        removedStudentsCount = res.removed_students_count ?? 0;
      }

      updateActiveDb((prev) => {
        const linkedIds = new Set(
          prev.students
            .filter((s) => s.tuition_id === activeTuition.id && s.parent_id === parentId)
            .map((s) => s.id)
        );
        if (!supabaseEnabled || session.mode !== 'supabase') {
          removedStudentsCount = removeStudents ? linkedIds.size : 0;
        }
        return {
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.id === parentId && p.tuition_id === activeTuition.id
              ? { ...p, tuition_id: null }
              : p
          ),
          students: removeStudents
            ? prev.students.filter((s) => !linkedIds.has(s.id))
            : prev.students.map((s) =>
                linkedIds.has(s.id) ? { ...s, parent_id: null } : s
              ),
          attendance: removeStudents
            ? prev.attendance.filter((a) => !linkedIds.has(a.student_id))
            : prev.attendance,
          homework_status: removeStudents
            ? prev.homework_status.filter((hs) => !linkedIds.has(hs.student_id))
            : prev.homework_status,
          fees: removeStudents
            ? prev.fees.filter((f) => !linkedIds.has(f.student_id))
            : prev.fees,
          test_scores: removeStudents
            ? prev.test_scores.filter((ts) => !linkedIds.has(ts.student_id))
            : prev.test_scores,
          quiz_attempts: removeStudents
            ? prev.quiz_attempts.filter((qa) => !linkedIds.has(qa.student_id))
            : prev.quiz_attempts,
          portal_messages: (prev.portal_messages ?? []).filter(
            (m) => !(m.tuition_id === activeTuition.id && m.parent_id === parentId)
          ),
        };
      });

      return { ok: true, removedStudentsCount };
    },
    [activeTuition, currentUser, session.mode, supabaseEnabled, updateActiveDb]
  );

  const sendPortalMessage = useCallback(
    async ({
      parentIds,
      studentId,
      title,
      body,
      isImportant,
    }: {
      parentIds: string[];
      studentId?: string | null;
      title?: string;
      body: string;
      isImportant: boolean;
    }): Promise<{ ok: boolean; sentCount: number; error?: string; needsSchemaMigration?: boolean }> => {
      if (!activeTuition || !currentUser) {
        return { ok: false, sentCount: 0, error: 'Active session required.' };
      }
      const cleanBody = body.trim();
      if (!cleanBody) {
        return { ok: false, sentCount: 0, error: 'Please write a message first.' };
      }
      const cleanTitle = title?.trim() || (isImportant ? 'Important Notice' : 'Class Update');
      const nowIso = new Date().toISOString();

      const recipientIds =
        currentUser.role === 'parent'
          ? [currentUser.id]
          : Array.from(new Set(parentIds.filter(Boolean)));

      if (recipientIds.length === 0) {
        return { ok: false, sentCount: 0, error: 'No registered Parent Portal recipient selected.' };
      }

      const newRows: PortalMessage[] = recipientIds.map((pid) => ({
        id: createUuid(),
        tuition_id: activeTuition.id,
        parent_id: pid,
        student_id: studentId ?? null,
        sender_id: currentUser.id,
        sender_role: currentUser.role === 'tutor' ? 'tutor' : 'parent',
        sender_name: currentUser.full_name,
        title: cleanTitle,
        body: cleanBody,
        is_important: isImportant,
        is_read_by_tutor: currentUser.role === 'tutor',
        is_read_by_parent: currentUser.role === 'parent',
        created_at: nowIso,
      }));

      const newIds = new Set(newRows.map((r) => r.id));
      const nowTs = Date.now();
      for (const r of newRows) {
        if (!realtimeMsgTouchRef.current.has(r.id)) {
          realtimeMsgTouchRef.current.set(r.id, nowTs);
        }
      }

      // Optimistic message insert so chat UI updates before server confirms
      updateActiveDb((prev) => {
        const byId = new Map<string, PortalMessage>();
        for (const m of prev.portal_messages ?? []) byId.set(m.id, m);
        for (const r of newRows) {
          if (!byId.has(r.id)) {
            byId.set(r.id, r);
          }
        }
        return {
          ...prev,
          portal_messages: Array.from(byId.values()).sort(
            (a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id)
          ),
        };
      });

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { error } = await supabase.from('portal_messages').insert(newRows);
          if (error) {
            updateActiveDb((prev) => ({
              ...prev,
              portal_messages: (prev.portal_messages ?? []).filter((m) => !newIds.has(m.id)),
            }));
            const msg = error.message.toLowerCase();
            if (msg.includes('portal_messages') || error.code === '42P01') {
              return {
                ok: false,
                sentCount: 0,
                needsSchemaMigration: true,
                error: 'Database table portal_messages missing — please run SQL migration 004 in Supabase.',
              };
            }
            return { ok: false, sentCount: 0, error: error.message };
          }

          // Trigger Web Push notifications (best-effort)
          if (currentUser.role === 'tutor') {
            if (recipientIds.length === 1) {
              fetch('/api/push/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  tuitionId: activeTuition.id,
                  targetUserId: recipientIds[0],
                  targetRole: 'parent',
                  title: `${activeTuition.name}: ${cleanTitle}`,
                  messageBody: cleanBody,
                  url: '/parent/messages',
                  isImportant,
                }),
              }).catch(() => {});
            } else {
              fetch('/api/push/send', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  tuitionId: activeTuition.id,
                  targetRole: 'parent',
                  title: `${activeTuition.name}: ${cleanTitle}`,
                  messageBody: cleanBody,
                  url: '/parent/messages',
                  isImportant,
                }),
              }).catch(() => {});
            }
          } else {
            fetch('/api/push/send', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                tuitionId: activeTuition.id,
                targetRole: 'tutor',
                title: `Message from ${currentUser.full_name}`,
                messageBody: cleanBody,
                url: '/tutor/messages',
                isImportant,
              }),
            }).catch(() => {});
          }
        }
      }

      return { ok: true, sentCount: newRows.length };
    },
    [activeTuition, currentUser, session.mode, supabaseEnabled, updateActiveDb]
  );

  const markPortalMessagesRead = useCallback(
    async (params?: { parentId?: string | null; includeSystem?: boolean }) => {
      if (!activeTuition || !currentUser) return;
      const isTutor = currentUser.role === 'tutor';
      const touchedIds = new Set<string>();

      // Clear unread indicators immediately
      updateActiveDb((prev) => ({
        ...prev,
        portal_messages: (prev.portal_messages ?? []).map((m) => {
          if (m.tuition_id !== activeTuition.id) return m;
          if (isTutor && !m.is_read_by_tutor) {
            const matchThread =
              (!params?.parentId && !params?.includeSystem) ||
              (params?.parentId && m.parent_id === params.parentId) ||
              (params?.includeSystem && m.parent_id === null);
            if (matchThread) {
              touchedIds.add(m.id);
              return { ...m, is_read_by_tutor: true };
            }
          }
          if (currentUser.role === 'parent' && m.parent_id === currentUser.id && !m.is_read_by_parent) {
            touchedIds.add(m.id);
            return { ...m, is_read_by_parent: true };
          }
          return m;
        }),
      }));

      if (session.mode === 'supabase' && supabaseEnabled && touchedIds.size > 0) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          let writeErr: { message?: string } | null = null;
          if (isTutor) {
            let query = supabase
              .from('portal_messages')
              .update({ is_read_by_tutor: true })
              .eq('tuition_id', activeTuition.id)
              .eq('is_read_by_tutor', false);

            if (params?.parentId) {
              query = query.eq('parent_id', params.parentId);
            } else if (params?.includeSystem) {
              query = query.is('parent_id', null);
            }
            const res = await query;
            writeErr = res.error;
          } else if (currentUser.role === 'parent') {
            const res = await supabase
              .from('portal_messages')
              .update({ is_read_by_parent: true })
              .eq('tuition_id', activeTuition.id)
              .eq('parent_id', currentUser.id)
              .eq('is_read_by_parent', false);
            writeErr = res.error;
          }
          if (writeErr) {
            updateActiveDb((prev) => ({
              ...prev,
              portal_messages: (prev.portal_messages ?? []).map((m) =>
                touchedIds.has(m.id)
                  ? isTutor
                    ? { ...m, is_read_by_tutor: false }
                    : { ...m, is_read_by_parent: false }
                  : m
              ),
            }));
          }
        }
      }
    },
    [activeTuition, currentUser, session.mode, supabaseEnabled, updateActiveDb]
  );

  const ensureStudentDayBaseline = useCallback(
    (tuitionId: string, studentId: string, date: string) => {
      const sdKey = `${tuitionId}::${studentId}::${date}`;
      const exclKey = `${studentId}::${date}`;
      if (!attSdConfirmedRef.current.has(sdKey)) {
        const snapshot = latestActiveDbRef.current;
        const confirmedRows = snapshot.attendance.filter(
          (a) =>
            a.tuition_id === tuitionId &&
            a.student_id === studentId &&
            a.attendance_date === date
        );
        attSdConfirmedRef.current.set(sdKey, confirmedRows);
        const confirmedExcl =
          sessionClearedExclRef.current.has(sdKey) ||
          (snapshot.eod_exclusions ?? []).includes(exclKey);
        attSdConfirmedExclRef.current.set(sdKey, confirmedExcl);
      }
      return sdKey;
    },
    []
  );

  const syncStudentDayState = useCallback(
    (
      tuitionId: string,
      entries: Array<{ studentId: string; date: string }>,
      floorDay: string
    ) => {
      if (!entries.length) return;
      const bySd = new Map<
        string,
        { studentId: string; date: string; exclKey: string; rows: Attendance[]; excl: boolean }
      >();

      for (const { studentId, date } of entries) {
        const sdKey = `${tuitionId}::${studentId}::${date}`;
        const exclKey = `${studentId}::${date}`;
        const confirmed = attSdConfirmedRef.current.get(sdKey) ?? [];
        const pending = attSdPendingRef.current.get(sdKey) ?? [];
        const confirmedExcl = attSdConfirmedExclRef.current.get(sdKey) ?? false;
        const rows = replayStudentDayIntents(confirmed, pending);
        const excl = replayStudentDayExclusion(confirmedExcl, pending);

        if (excl) {
          sessionClearedExclRef.current.add(sdKey);
        } else {
          sessionClearedExclRef.current.delete(sdKey);
        }
        if (pending.length === 0) {
          attSdPendingRef.current.delete(sdKey);
          attSdConfirmedRef.current.delete(sdKey);
          attSdConfirmedExclRef.current.delete(sdKey);
        }
        bySd.set(`${studentId}::${date}`, { studentId, date, exclKey, rows, excl });
      }

      updateActiveDb((prev) => {
        const kept = prev.attendance.filter(
          (a) => !(a.tuition_id === tuitionId && bySd.has(`${a.student_id}::${a.attendance_date}`))
        );
        const replacedRows: Attendance[] = [];
        const addExcl: string[] = [];
        const removeExcl = new Set<string>();
        for (const item of bySd.values()) {
          replacedRows.push(...item.rows);
          if (item.excl) addExcl.push(item.exclKey);
          else removeExcl.add(item.exclKey);
        }
        const mergedExcl = pruneEodExclusionKeys(
          Array.from(
            new Set([
              ...(prev.eod_exclusions ?? []).filter((ek) => !removeExcl.has(ek)),
              ...addExcl,
            ])
          ),
          floorDay
        );

        let nextStudents = prev.students;
        if (session.mode !== 'supabase') {
          const starDeltaByStudent = new Map<string, number>();
          for (const item of bySd.values()) {
            const hadPresentBefore = prev.attendance.some(
              (a) =>
                a.tuition_id === tuitionId &&
                a.student_id === item.studentId &&
                a.attendance_date === item.date &&
                a.status === 'present'
            );
            const hasPresentNow = item.rows.some((a) => a.status === 'present');
            if (!hadPresentBefore && hasPresentNow) {
              starDeltaByStudent.set(
                item.studentId,
                (starDeltaByStudent.get(item.studentId) ?? 0) + 1
              );
            } else if (hadPresentBefore && !hasPresentNow) {
              starDeltaByStudent.set(
                item.studentId,
                (starDeltaByStudent.get(item.studentId) ?? 0) - 1
              );
            }
          }
          if (starDeltaByStudent.size > 0) {
            nextStudents = prev.students.map((s) => {
              const delta = starDeltaByStudent.get(s.id);
              return delta
                ? { ...s, stars_count: Math.max(0, s.stars_count + delta) }
                : s;
            });
          }
        }

        return {
          ...prev,
          attendance: [...replacedRows, ...kept],
          eod_exclusions: mergedExcl,
          students: nextStudents,
        };
      });
    },
    [session.mode, updateActiveDb]
  );

  const syncStudentStarsFromServer = useCallback(
    async (tuitionId: string, studentIds: string[]) => {
      if (session.mode !== 'supabase' || !supabaseEnabled || studentIds.length === 0) return;
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;
      const uniqueIds = Array.from(new Set(studentIds));
      const { data, error } = await supabase
        .from('students')
        .select('id, stars_count')
        .eq('tuition_id', tuitionId)
        .in('id', uniqueIds);
      if (error || !Array.isArray(data) || data.length === 0) return;
      const starMap = new Map<string, number>();
      for (const row of data as Array<{ id: string; stars_count: number }>) {
        starMap.set(row.id, row.stars_count);
      }
      setSupabaseDb((prev) => ({
        ...prev,
        students: prev.students.map((s) =>
          starMap.has(s.id) ? { ...s, stars_count: starMap.get(s.id)! } : s
        ),
      }));
    },
    [session.mode, supabaseEnabled]
  );

  const markAttendance = useCallback(
    async (params: {
      studentId: string;
      date: string;
      session: string;
      status: AttendanceStatus;
      notes?: string;
    }): Promise<boolean> => {
      if (!activeTuition) return false;
      const todayIst = getTodayISO();
      if (params.date !== todayIst) {
        toast.error(
          `Tutors can only mark attendance for Today (${todayIst} IST). Request Super Admin approval for past dates.`
        );
        return false;
      }

      const existingAtt = activeDb.attendance.find(
        (a) =>
          a.tuition_id === activeTuition.id &&
          a.student_id === params.studentId &&
          a.attendance_date === params.date &&
          a.session === params.session
      );
      if (existingAtt) {
        toast.error(
          'Attendance is locked once marked (including Auto-Absent EOD). Submit a Super Admin correction request to edit it.'
        );
        return false;
      }

      const opGen = workspaceGenRef.current;
      const tidNow = activeTuition.id;
      const nowIso = new Date().toISOString();
      const opId = attNextOpIdRef.current++;
      const floorDay = addDaysISO(getLocalISODate(new Date(), WORKSPACE_TIMEZONE), -31);
      const sdKey = ensureStudentDayBaseline(tidNow, params.studentId, params.date);

      const intent: PendingAttIntent = {
        opId,
        type: 'mark',
        session: params.session,
        status: params.status,
        markedAt: nowIso,
        notes: params.notes,
        rowId: createUuid(),
        tuitionId: tidNow,
        studentId: params.studentId,
        date: params.date,
      };

      const currPending = attSdPendingRef.current.get(sdKey) ?? [];
      attSdPendingRef.current.set(sdKey, [...currPending, intent]);
      sdTouchTimeRef.current.set(sdKey, Date.now());
      syncStudentDayState(tidNow, [{ studentId: params.studentId, date: params.date }], floorDay);

      const prevTail = attSdQueueRef.current.get(sdKey) ?? Promise.resolve();
      let succeeded = false;

      const taskPromise = prevTail
        .catch(() => undefined)
        .then(async () => {
          if (workspaceGenRef.current !== opGen) return;

          const confirmedBefore = attSdConfirmedRef.current.get(sdKey) ?? [];
          const existingConfirmed = confirmedBefore.find((a) => a.session === params.session);
          const resolvedNotes = resolveManualAttendanceNotes(existingConfirmed, params.notes);

          let commitSuccess = false;
          let cleanCrossSession = true;
          let freshConfirmedFromServer: Attendance[] | null = null;

          if (session.mode === 'supabase' && supabaseEnabled) {
            const supabase = getSupabaseBrowserClient();
            if (!supabase) {
              toast.error('Supabase client is unavailable. Please retry.');
            } else {
              const rpcPayload = [
                {
                  student_id: params.studentId,
                  attendance_date: params.date,
                  session: params.session,
                  status: params.status,
                  marked_at: nowIso,
                  notes: resolvedNotes,
                },
              ];
              const rpcRes = await supabase.rpc('tutor_mark_attendance_batch', {
                p_tuition_id: tidNow,
                p_rows: rpcPayload,
              });
              if (
                rpcRes.error &&
                (rpcRes.error.code === '42883' || rpcRes.error.code === 'PGRST202')
              ) {
                const { error: upsertErr } = await supabase.from('attendance').upsert(
                  {
                    tuition_id: tidNow,
                    ...rpcPayload[0],
                  },
                  { onConflict: 'student_id,attendance_date,session' }
                );
                if (upsertErr) {
                  toast.error(upsertErr.message || 'Could not update attendance. Please retry.');
                } else {
                  commitSuccess = true;
                  const runCleanup = async () =>
                    supabase
                      .from('attendance')
                      .delete()
                      .eq('tuition_id', tidNow)
                      .eq('student_id', params.studentId)
                      .eq('attendance_date', params.date)
                      .neq('session', params.session)
                      .eq('status', 'absent')
                      .eq('notes', AUTO_ABSENT_NOTE);

                  let { error: cleanupErr } = await runCleanup();
                  if (cleanupErr) {
                    ({ error: cleanupErr } = await runCleanup());
                  }
                  if (cleanupErr) {
                    cleanCrossSession = false;
                    toast.error(
                      'Marked attendance, but failed to remove an earlier auto-absence on another session. Please refresh or clear it.'
                    );
                  }
                }
              } else if (rpcRes.error) {
                toast.error(rpcRes.error.message || 'Could not update attendance. Please retry.');
              } else {
                commitSuccess = true;
                const savedRpcRows = Array.isArray(rpcRes.data)
                  ? (rpcRes.data as Attendance[])
                  : [];
                if (savedRpcRows.length > 0) {
                  const baseRows = confirmedBefore.filter(
                    (a) =>
                      a.session !== params.session &&
                      !isAutoEodAttendanceRow(a)
                  );
                  freshConfirmedFromServer = [...savedRpcRows, ...baseRows];
                }
              }

              if (commitSuccess) {
                if (!freshConfirmedFromServer) {
                  const { data: sdRows, error: sdReadErr } = await supabase
                    .from('attendance')
                    .select('*')
                    .eq('tuition_id', tidNow)
                    .eq('student_id', params.studentId)
                    .eq('attendance_date', params.date);
                  if (!sdReadErr && Array.isArray(sdRows)) {
                    freshConfirmedFromServer = sdRows as Attendance[];
                  }
                }
                await syncStudentStarsFromServer(tidNow, [params.studentId]);
              }
            }
          } else {
            commitSuccess = true;
          }

          if (workspaceGenRef.current !== opGen) return;
          sdTouchTimeRef.current.set(sdKey, Date.now());

          if (commitSuccess) {
            const nextConfirmed =
              freshConfirmedFromServer ??
              applySingleAttendanceIntent(confirmedBefore, intent, cleanCrossSession);
            attSdConfirmedRef.current.set(sdKey, nextConfirmed);
            attSdConfirmedExclRef.current.set(sdKey, false);
          }

          const remaining = (attSdPendingRef.current.get(sdKey) ?? []).filter(
            (it) => it.opId !== opId
          );
          if (remaining.length) {
            attSdPendingRef.current.set(sdKey, remaining);
          } else {
            attSdPendingRef.current.delete(sdKey);
          }
          syncStudentDayState(tidNow, [{ studentId: params.studentId, date: params.date }], floorDay);
          succeeded = commitSuccess;
        });

      attSdQueueRef.current.set(sdKey, taskPromise);
      await taskPromise;
      if (attSdQueueRef.current.get(sdKey) === taskPromise) {
        attSdQueueRef.current.delete(sdKey);
      }
      return succeeded;
    },
    [
      activeTuition,
      activeDb.attendance,
      session.mode,
      supabaseEnabled,
      ensureStudentDayBaseline,
      syncStudentDayState,
      syncStudentStarsFromServer,
    ]
  );

  const clearAttendance = useCallback(
    async (_params: { studentId: string; date: string; session: string }): Promise<boolean> => {
      toast.error(
        'Marked attendance cannot be cleared by a tutor. Submit a Super Admin correction request to edit it.'
      );
      return false;
    },
    []
  );

  const markAllRegularsPresent = useCallback(
    async ({ date, session: slot }: { date: string; session: string }): Promise<number> => {
      if (!activeTuition) return 0;
      const todayIst = getTodayISO();
      if (date !== todayIst) {
        toast.error(
          `Tutors can only mark attendance for Today (${todayIst} IST). Past dates require Super Admin approval.`
        );
        return 0;
      }

      const alreadyMarkedIds = new Set(
        activeDb.attendance
          .filter(
            (a) =>
              a.tuition_id === activeTuition.id &&
              a.attendance_date === date &&
              a.session === slot
          )
          .map((a) => a.student_id)
      );

      const regulars = students.filter(
        (s) =>
          s.is_active &&
          isStudentJoinedOnDate(s, date) &&
          !alreadyMarkedIds.has(s.id) &&
          (s.usual_slot.toLowerCase() === slot.toLowerCase() || s.usual_slot.toLowerCase() === 'both')
      );
      if (!regulars.length) return 0;

      const opGen = workspaceGenRef.current;
      const tidNow = activeTuition.id;
      const floorDay = addDaysISO(getLocalISODate(new Date(), WORKSPACE_TIMEZONE), -31);
      const nowIso = new Date().toISOString();
      const nowMarkTs = Date.now();

      const entries = regulars.map((s) => {
        const sdKey = ensureStudentDayBaseline(tidNow, s.id, date);
        const opId = attNextOpIdRef.current++;
        const intent: PendingAttIntent = {
          opId,
          type: 'mark',
          session: slot,
          status: 'present',
          markedAt: nowIso,
          rowId: createUuid(),
          tuitionId: tidNow,
          studentId: s.id,
          date,
        };
        const currPending = attSdPendingRef.current.get(sdKey) ?? [];
        attSdPendingRef.current.set(sdKey, [...currPending, intent]);
        sdTouchTimeRef.current.set(sdKey, nowMarkTs);
        return { student: s, sdKey, opId, intent };
      });

      syncStudentDayState(
        tidNow,
        entries.map((e) => ({ studentId: e.student.id, date })),
        floorDay
      );

      const prevBarrier = Promise.all(
        entries.map((e) => (attSdQueueRef.current.get(e.sdKey) ?? Promise.resolve()).catch(() => undefined))
      ).then(() => undefined);

      let committedCount = 0;

      const batchPromise = prevBarrier.then(async () => {
        if (workspaceGenRef.current !== opGen) return;

        const batchRows = entries.map((e) => {
          const confirmedBefore = attSdConfirmedRef.current.get(e.sdKey) ?? [];
          const existingConfirmed = confirmedBefore.find((a) => a.session === slot);
          const resolvedNotes = resolveManualAttendanceNotes(existingConfirmed, undefined);
          const hasAutoToClean = confirmedBefore.some(
            (a) => a.session !== slot && isAutoEodAttendanceRow(a)
          );
          return {
            ...e,
            confirmedBefore,
            hasAutoToClean,
            rpcRow: {
              student_id: e.student.id,
              attendance_date: date,
              session: slot,
              status: 'present' as AttendanceStatus,
              marked_at: nowIso,
              notes: resolvedNotes,
            },
          };
        });

        let commitSuccess = false;
        let cleanCrossSession = true;
        let freshConfirmedByStudent: Map<string, Attendance[]> | null = null;

        if (session.mode === 'supabase' && supabaseEnabled) {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) {
            toast.error('Supabase client is unavailable. Please retry.');
          } else {
            const rpcRes = await supabase.rpc('tutor_mark_attendance_batch', {
              p_tuition_id: tidNow,
              p_rows: batchRows.map((b) => b.rpcRow),
            });
            if (
              rpcRes.error &&
              (rpcRes.error.code === '42883' || rpcRes.error.code === 'PGRST202')
            ) {
              const { error: upsertErr } = await supabase.from('attendance').upsert(
                batchRows.map((b) => ({
                  tuition_id: tidNow,
                  ...b.rpcRow,
                })),
                { onConflict: 'student_id,attendance_date,session' }
              );
              if (upsertErr) {
                toast.error(upsertErr.message || 'Could not mark regulars present. Please retry.');
              } else {
                commitSuccess = true;
                const targetStudentIds = batchRows.map((b) => b.student.id);
                const runCleanup = async () =>
                  supabase
                    .from('attendance')
                    .delete()
                    .eq('tuition_id', tidNow)
                    .in('student_id', targetStudentIds)
                    .eq('attendance_date', date)
                    .neq('session', slot)
                    .eq('status', 'absent')
                    .eq('notes', AUTO_ABSENT_NOTE);

                let { error: cleanupErr } = await runCleanup();
                if (cleanupErr) {
                  ({ error: cleanupErr } = await runCleanup());
                }
                if (cleanupErr) {
                  cleanCrossSession = false;
                  toast.error(
                    'Marked regulars present, but failed to remove earlier cross-session auto-absences. Please refresh or clear them.'
                  );
                }
              }
            } else if (rpcRes.error) {
              toast.error(rpcRes.error.message || 'Could not mark regulars present. Please retry.');
            } else {
              commitSuccess = true;
              const savedRpcRows = Array.isArray(rpcRes.data)
                ? (rpcRes.data as Attendance[])
                : [];
              if (savedRpcRows.length > 0) {
                const rpcByStudent = new Map<string, Attendance[]>();
                for (const r of savedRpcRows) {
                  const arr = rpcByStudent.get(r.student_id) ?? [];
                  arr.push(r);
                  rpcByStudent.set(r.student_id, arr);
                }
                freshConfirmedByStudent = new Map<string, Attendance[]>();
                for (const item of batchRows) {
                  const savedForStu = rpcByStudent.get(item.student.id) ?? [];
                  const baseRows = item.confirmedBefore.filter(
                    (a) => a.session !== slot && !isAutoEodAttendanceRow(a)
                  );
                  freshConfirmedByStudent.set(item.student.id, [...savedForStu, ...baseRows]);
                }
              }
            }

            if (commitSuccess) {
              const targetIds = batchRows.map((b) => b.student.id);
              if (!freshConfirmedByStudent) {
                const { data: sdRows, error: sdReadErr } = await supabase
                  .from('attendance')
                  .select('*')
                  .eq('tuition_id', tidNow)
                  .in('student_id', targetIds)
                  .eq('attendance_date', date);
                if (!sdReadErr && Array.isArray(sdRows)) {
                  freshConfirmedByStudent = new Map<string, Attendance[]>();
                  for (const id of targetIds) freshConfirmedByStudent.set(id, []);
                  for (const row of sdRows as Attendance[]) {
                    const list = freshConfirmedByStudent.get(row.student_id) ?? [];
                    list.push(row);
                    freshConfirmedByStudent.set(row.student_id, list);
                  }
                }
              }
              await syncStudentStarsFromServer(tidNow, targetIds);
            }
          }
        } else {
          commitSuccess = true;
        }

        if (workspaceGenRef.current !== opGen) return;
        const settleTs = Date.now();

        for (const item of batchRows) {
          sdTouchTimeRef.current.set(item.sdKey, settleTs);
          if (commitSuccess) {
            const nextConfirmed =
              freshConfirmedByStudent?.get(item.student.id) ??
              applySingleAttendanceIntent(
                item.confirmedBefore,
                item.intent,
                cleanCrossSession
              );
            attSdConfirmedRef.current.set(item.sdKey, nextConfirmed);
            attSdConfirmedExclRef.current.set(item.sdKey, false);
          }
          const remaining = (attSdPendingRef.current.get(item.sdKey) ?? []).filter(
            (it) => it.opId !== item.opId
          );
          if (remaining.length) {
            attSdPendingRef.current.set(item.sdKey, remaining);
          } else {
            attSdPendingRef.current.delete(item.sdKey);
          }
        }

        syncStudentDayState(
          tidNow,
          batchRows.map((b) => ({ studentId: b.student.id, date })),
          floorDay
        );
        committedCount = commitSuccess ? regulars.length : 0;
      });

      for (const e of entries) {
        attSdQueueRef.current.set(e.sdKey, batchPromise);
      }
      await batchPromise;
      for (const e of entries) {
        if (attSdQueueRef.current.get(e.sdKey) === batchPromise) {
          attSdQueueRef.current.delete(e.sdKey);
        }
      }
      return committedCount;
    },
    [
      activeTuition,
      students,
      session.mode,
      supabaseEnabled,
      ensureStudentDayBaseline,
      syncStudentDayState,
      syncStudentStarsFromServer,
    ]
  );

  const createHomework = useCallback(
    async (input: {
      title: string;
      description: string;
      subject: string;
      target_type: HomeworkTargetType;
      target_level?: string | null;
      target_student_ids?: string[] | null;
      attachment_url?: string | null;
      attachment_urls?: string[] | null;
      due_date: string;
    }) => {
      if (!activeTuition) return;
      const urls = normalizeMediaUrls(input.attachment_urls, input.attachment_url);
      const newHw: Homework = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        title: input.title.trim(),
        description: input.description.trim(),
        subject: input.subject.trim(),
        target_type: input.target_type,
        target_level: input.target_type === 'level' ? input.target_level ?? null : null,
        target_student_ids:
          input.target_type === 'specific_students' ? input.target_student_ids ?? [] : null,
        attachment_url: urls[0] ?? null,
        attachment_urls: urls,
        due_date: input.due_date,
        created_at: new Date().toISOString(),
      };

      updateActiveDb((prev) => ({
        ...prev,
        homework: [newHw, ...prev.homework],
      }));

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          let insertRes = await supabase
            .from('homework')
            .insert(newHw)
            .select('*')
            .single();

          if (insertRes.error && isMissingHomeworkMultiColError(insertRes.error)) {
            const { attachment_urls: _drop, ...legacyHw } = newHw;
            void _drop;
            insertRes = await supabase
              .from('homework')
              .insert(legacyHw)
              .select('*')
              .single();
          }

          if (insertRes.error) {
            updateActiveDb((prev) => ({
              ...prev,
              homework: prev.homework.filter((h) => h.id !== newHw.id),
            }));
            toast.error(insertRes.error.message || 'Could not publish homework.');
            return;
          }

          if (insertRes.data) {
            const saved = insertRes.data as Homework;
            updateActiveDb((prev) => ({
              ...prev,
              homework: prev.homework.map((h) =>
                h.id === newHw.id
                  ? {
                      ...saved,
                      attachment_urls: normalizeMediaUrls(saved.attachment_urls, saved.attachment_url),
                    }
                  : h
              ),
            }));
          }
        }
      }
    },
    [activeTuition, session.mode, supabaseEnabled, updateActiveDb]
  );

  const updateHomework = useCallback(
    async (
      homeworkId: string,
      input: {
        title: string;
        description: string;
        subject: string;
        target_type: HomeworkTargetType;
        target_level?: string | null;
        target_student_ids?: string[] | null;
        attachment_url?: string | null;
        attachment_urls?: string[] | null;
        due_date: string;
      }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition || currentUser?.role !== 'tutor') {
        return { ok: false, error: 'Tutor authorization required.' };
      }
      const urls = normalizeMediaUrls(input.attachment_urls, input.attachment_url);
      const patch = {
        title: input.title.trim(),
        description: input.description.trim(),
        subject: input.subject.trim(),
        target_type: input.target_type,
        target_level: input.target_type === 'level' ? input.target_level ?? null : null,
        target_student_ids:
          input.target_type === 'specific_students' ? input.target_student_ids ?? [] : null,
        attachment_url: urls[0] ?? null,
        attachment_urls: urls,
        due_date: input.due_date,
      };

      let prevHwSnapshot: Homework | null = null;
      updateActiveDb((prev) => {
        prevHwSnapshot =
          prev.homework.find((h) => h.id === homeworkId && h.tuition_id === activeTuition.id) ??
          null;
        return {
          ...prev,
          homework: prev.homework.map((h) =>
            h.id === homeworkId && h.tuition_id === activeTuition.id ? { ...h, ...patch } : h
          ),
        };
      });

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          let { error } = await supabase
            .from('homework')
            .update(patch)
            .eq('id', homeworkId)
            .eq('tuition_id', activeTuition.id);

          if (error && isMissingHomeworkMultiColError(error)) {
            const { attachment_urls: _drop, ...legacyPatch } = patch;
            void _drop;
            const retry = await supabase
              .from('homework')
              .update(legacyPatch)
              .eq('id', homeworkId)
              .eq('tuition_id', activeTuition.id);
            error = retry.error;
          }

          if (error) {
            if (prevHwSnapshot) {
              updateActiveDb((prev) => ({
                ...prev,
                homework: prev.homework.map((h) =>
                  h.id === homeworkId ? prevHwSnapshot! : h
                ),
              }));
            }
            return { ok: false, error: error.message };
          }
        }
      }

      return { ok: true };
    },
    [activeTuition, currentUser, session.mode, supabaseEnabled, updateActiveDb]
  );

  const updateHomeworkStatus = useCallback(
    async (params: {
      homeworkId: string;
      studentId: string;
      status: HomeworkStatusType;
      submissionPhotoUrl?: string | null;
      submissionPhotoUrls?: string[] | null;
      studentNote?: string | null;
      tutorFeedback?: string | null;
      tuitionIdOverride?: string;
    }) => {
      const targetTuitionId = params.tuitionIdOverride ?? activeTuition?.id;
      if (!targetTuitionId) return { starsAwarded: 0 };
      const nowIso = new Date().toISOString();

      const hsPool = params.tuitionIdOverride ? localDb.homework_status : homeworkStatus;
      const currentExisting = hsPool.find(
        (hs) =>
          hs.tuition_id === targetTuitionId &&
          hs.homework_id === params.homeworkId &&
          hs.student_id === params.studentId
      );

      if (
        (params.status === 'checked' || params.status === 'needs_revision') &&
        (currentExisting?.status === 'checked' || currentExisting?.status === 'needs_revision')
      ) {
        toast.error(
          'Homework review is already locked. Submit a Super Admin correction request to update review or reopen.'
        );
        return { starsAwarded: 0 };
      }

      if (
        params.status === 'submitted' &&
        (currentExisting?.status === 'submitted' ||
          currentExisting?.status === 'checked' ||
          currentExisting?.status === 'needs_revision')
      ) {
        toast.error(
          'Homework submission is locked once submitted. Request Super Admin to reopen this assignment.'
        );
        return { starsAwarded: 0 };
      }

      let resolvedUrls: string[] = [];
      if (params.submissionPhotoUrls !== undefined) {
        resolvedUrls = normalizeMediaUrls(
          params.submissionPhotoUrls,
          params.submissionPhotoUrl ?? null
        );
      } else if (params.submissionPhotoUrl !== undefined) {
        resolvedUrls = params.submissionPhotoUrl
          ? normalizeMediaUrls(undefined, params.submissionPhotoUrl)
          : [];
      } else {
        resolvedUrls = normalizeMediaUrls(
          currentExisting?.submission_photo_urls,
          currentExisting?.submission_photo_url
        );
      }

      const resolvedPrimaryUrl = resolvedUrls[0] ?? null;
      const resolvedFeedback =
        params.tutorFeedback !== undefined
          ? params.tutorFeedback
          : currentExisting?.tutor_feedback ?? null;
      const resolvedStudentNote =
        params.studentNote !== undefined
          ? params.studentNote?.trim() || null
          : currentExisting?.student_note ?? null;

      const todayIst = getTodayISO();
      const yesterdayIst = addDaysISO(todayIst, -1);
      const targetHwObj = homework.find(
        (h) => h.id === params.homeworkId && h.tuition_id === targetTuitionId
      );
      const computedHwStars = computeHomeworkApprovalStars(targetHwObj?.due_date, todayIst);
      const isTutorReviewAction =
        currentUser?.role === 'tutor' &&
        (params.status === 'checked' || params.status === 'needs_revision') &&
        !params.tuitionIdOverride;

      const grantStarOpt =
        params.status === 'checked' &&
        !(currentExisting?.star_awarded ?? currentExisting?.status === 'checked');
      const optStarsAmount = grantStarOpt ? computedHwStars : 0;

      let prevHwStatusSnap: HomeworkStatus | undefined;
      let prevStuSnap: Student | undefined;

      const applyOpt = (prev: ClassoraDataset): ClassoraDataset => {
        const existing = prev.homework_status.find(
          (hs) =>
            hs.tuition_id === targetTuitionId &&
            hs.homework_id === params.homeworkId &&
            hs.student_id === params.studentId
        );
        prevHwStatusSnap = existing;
        let rowUrls = resolvedUrls;
        if (
          params.submissionPhotoUrls === undefined &&
          params.submissionPhotoUrl === undefined
        ) {
          rowUrls = normalizeMediaUrls(
            existing?.submission_photo_urls,
            existing?.submission_photo_url
          );
        }
        const optRow: HomeworkStatus = {
          id: existing?.id ?? createUuid(),
          tuition_id: targetTuitionId,
          homework_id: params.homeworkId,
          student_id: params.studentId,
          status: params.status,
          submission_photo_url: rowUrls[0] ?? null,
          submission_photo_urls: rowUrls,
          student_note: resolvedStudentNote,
          tutor_feedback: resolvedFeedback,
          star_awarded:
            params.status === 'checked' ? true : existing?.star_awarded ?? false,
          stars_awarded: grantStarOpt ? optStarsAmount : existing?.stars_awarded ?? 0,
          updated_at: nowIso,
        };
        const consumedReopenRequests =
          params.status === 'submitted'
            ? (prev.correction_requests ?? []).map((cr) =>
                cr.tuition_id === targetTuitionId &&
                cr.record_type === 'homework_reopen' &&
                cr.record_id === `${params.homeworkId}|${params.studentId}` &&
                cr.status === 'approved'
                  ? { ...cr, status: 'consumed' as const, consumed_at: nowIso }
                  : cr
              )
            : prev.correction_requests;
        return {
          ...prev,
          correction_requests: consumedReopenRequests,
          homework_status: [
            optRow,
            ...prev.homework_status.filter(
              (hs) =>
                !(
                  hs.tuition_id === targetTuitionId &&
                  hs.homework_id === params.homeworkId &&
                  hs.student_id === params.studentId
                )
            ),
          ],
          students: grantStarOpt
            ? prev.students.map((s) => {
                if (s.id !== params.studentId) return s;
                prevStuSnap = s;
                const nextStreak =
                  s.last_streak_date === todayIst
                    ? Math.max(s.streak_days, 1)
                    : s.last_streak_date === yesterdayIst
                      ? s.streak_days + 1
                      : 1;
                return {
                  ...s,
                  stars_count: s.stars_count + optStarsAmount,
                  streak_days: nextStreak,
                  last_streak_date: todayIst,
                };
              })
            : prev.students,
        };
      };

      const rollbackOpt = (prev: ClassoraDataset): ClassoraDataset => ({
        ...prev,
        homework_status: prevHwStatusSnap
          ? [
              prevHwStatusSnap,
              ...prev.homework_status.filter(
                (hs) =>
                  !(
                    hs.tuition_id === targetTuitionId &&
                    hs.homework_id === params.homeworkId &&
                    hs.student_id === params.studentId
                  )
              ),
            ]
          : prev.homework_status.filter(
              (hs) =>
                !(
                  hs.tuition_id === targetTuitionId &&
                  hs.homework_id === params.homeworkId &&
                  hs.student_id === params.studentId
                )
            ),
        students: prevStuSnap
          ? prev.students.map((s) => (s.id === params.studentId ? prevStuSnap! : s))
          : prev.students,
      });

      // Apply optimistic UI immediately before server round-trip
      if (params.tuitionIdOverride) {
        persistLocalDb(applyOpt);
      } else {
        updateActiveDb(applyOpt);
      }

      let supabaseReviewResult: {
        star_awarded_now?: boolean;
        stars_awarded_now?: number;
        stars_count?: number;
        streak_days?: number;
        last_streak_date?: string | null;
      } | null = null;

      let awardedStarsNow = grantStarOpt ? computedHwStars : 0;

      if (session.mode === 'supabase' && supabaseEnabled && activeTuition) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          let handledByRpc = false;
          if (isTutorReviewAction) {
            const { data: rpcData, error: rpcErr } = await supabase.rpc(
              'tutor_review_homework',
              {
                p_tuition_id: targetTuitionId,
                p_homework_id: params.homeworkId,
                p_student_id: params.studentId,
                p_status: params.status,
                p_tutor_feedback: resolvedFeedback,
              }
            );
            if (!rpcErr && (rpcData as { ok?: boolean } | null)?.ok) {
              handledByRpc = true;
              supabaseReviewResult = rpcData as {
                star_awarded_now?: boolean;
                stars_awarded_now?: number;
                stars_count?: number;
                streak_days?: number;
                last_streak_date?: string | null;
              };
              awardedStarsNow =
                supabaseReviewResult.stars_awarded_now ??
                (supabaseReviewResult.star_awarded_now ? computedHwStars : 0);
            } else if (rpcErr && !isMissingRpcFunctionError(rpcErr)) {
              if (params.tuitionIdOverride) persistLocalDb(rollbackOpt);
              else updateActiveDb(rollbackOpt);
              toast.error(rpcErr.message || 'Could not update homework review.');
              return { starsAwarded: 0 };
            }
          }

          if (!handledByRpc) {
            const shouldGrantFallback =
              params.status === 'checked' && !currentExisting?.star_awarded;
            const fallbackGrantAmount = shouldGrantFallback ? computedHwStars : 0;
            const payload = {
              tuition_id: targetTuitionId,
              homework_id: params.homeworkId,
              student_id: params.studentId,
              status: params.status,
              submission_photo_url: resolvedPrimaryUrl,
              submission_photo_urls: resolvedUrls,
              student_note: resolvedStudentNote,
              tutor_feedback: resolvedFeedback,
              star_awarded:
                params.status === 'checked'
                  ? true
                  : currentExisting?.star_awarded ?? false,
              stars_awarded:
                shouldGrantFallback
                  ? fallbackGrantAmount
                  : currentExisting?.stars_awarded ?? 0,
              updated_at: nowIso,
            };
            const { error } = await supabase
              .from('homework_status')
              .upsert(payload, { onConflict: 'homework_id,student_id' });

            if (error && isMissingHomeworkMultiColError(error)) {
              const {
                submission_photo_urls: _dropUrls,
                star_awarded: _dropStar,
                stars_awarded: _dropStarsNum,
                student_note: _dropNote,
                ...legacyPayload
              } = payload;
              void _dropUrls;
              void _dropStar;
              void _dropStarsNum;
              void _dropNote;
              await supabase
                .from('homework_status')
                .upsert(legacyPayload, { onConflict: 'homework_id,student_id' });
            } else if (error) {
              if (params.tuitionIdOverride) persistLocalDb(rollbackOpt);
              else updateActiveDb(rollbackOpt);
              toast.error(error.message || 'Could not update homework status.');
              return { starsAwarded: 0 };
            }

            if (shouldGrantFallback) {
              awardedStarsNow = fallbackGrantAmount;
              const targetStu = students.find((s) => s.id === params.studentId);
              if (targetStu) {
                const nextStreak =
                  targetStu.last_streak_date === todayIst
                    ? Math.max(targetStu.streak_days, 1)
                    : targetStu.last_streak_date === yesterdayIst
                      ? targetStu.streak_days + 1
                      : 1;
                await supabase
                  .from('students')
                  .update({
                    stars_count: targetStu.stars_count + fallbackGrantAmount,
                    streak_days: nextStreak,
                    last_streak_date: todayIst,
                  })
                  .eq('id', params.studentId)
                  .eq('tuition_id', targetTuitionId);
              }
            }
          }

          if (supabaseReviewResult) {
            const sr = supabaseReviewResult;
            updateActiveDb((prev) => ({
              ...prev,
              students: prev.students.map((s) =>
                s.id === params.studentId
                  ? {
                      ...s,
                      stars_count: sr.stars_count ?? s.stars_count,
                      streak_days: sr.streak_days ?? s.streak_days,
                      last_streak_date: sr.last_streak_date ?? s.last_streak_date,
                    }
                  : s
              ),
            }));
          }
        }
      }
      return { starsAwarded: awardedStarsNow };
    },
    [
      activeTuition,
      currentUser?.role,
      homework,
      homeworkStatus,
      session.mode,
      students,
      supabaseEnabled,
      updateActiveDb,
      persistLocalDb,
    ]
  );

  const generateMonthlyFees = useCallback(
    async (billingMonth: string): Promise<number> => {
      if (!activeTuition) return 0;
      const existingStudentIds = new Set(
        fees.filter((f) => f.billing_month === billingMonth).map((f) => f.student_id)
      );
      const activeList = students.filter(
        (s) =>
          s.is_active &&
          !existingStudentIds.has(s.id) &&
          isStudentEligibleForBillingMonth(s, billingMonth)
      );
      if (!activeList.length) return 0;

      const nowIso = new Date().toISOString();
      const newRows: Fee[] = activeList.map((s) => {
        const net = computeNetMonthlyFee(s.monthly_fee, s.sibling_discount);
        return {
          id: createUuid(),
          tuition_id: activeTuition.id,
          student_id: s.id,
          billing_month: billingMonth,
          amount_due: net,
          amount_paid: 0,
          status: 'unpaid',
          payment_mode: null,
          utr_last4: null,
          payment_note: null,
          payment_proof_url: null,
          receipt_number: null,
          paid_at: null,
          created_at: nowIso,
        };
      });

      const generatedIds = new Set(newRows.map((r) => r.id));
      updateActiveDb((prev) => ({ ...prev, fees: [...newRows, ...prev.fees] }));

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        const upsertRes = await supabase
          ?.from('fees')
          .upsert(newRows, { onConflict: 'student_id,billing_month' });
        if (upsertRes?.error) {
          updateActiveDb((prev) => ({
            ...prev,
            fees: prev.fees.filter((f) => !generatedIds.has(f.id)),
          }));
          toast.error(upsertRes.error.message || 'Could not generate monthly fees.');
          return 0;
        }
      }

      return newRows.length;
    },
    [activeTuition, fees, students, session.mode, supabaseEnabled, updateActiveDb]
  );

  const recordFeePayment = useCallback(
    async (params: {
      feeId: string;
      amountPaid: number;
      paymentMode: PaymentMode;
      utrLast4?: string;
      paymentNote?: string;
      paidAt?: string;
      expectedStatus?: FeeStatus;
      expectedAmountPaid?: number;
    }): Promise<Fee | null> => {
      if (!activeTuition) return null;
      const existing = fees.find((f) => f.id === params.feeId);
      if (!existing) {
        toast.error('This fee record is no longer available.');
        return null;
      }
      if (existing.status === 'paid') {
        toast.error('This billing month is already marked Paid.');
        return null;
      }

      const expectedStatus = params.expectedStatus ?? existing.status;
      const expectedAmountPaid = params.expectedAmountPaid ?? existing.amount_paid;
      const totalPaid = Math.max(0, Number(params.amountPaid));
      const newStatus = totalPaid >= existing.amount_due ? 'paid' : 'partial';
      const receiptNumber =
        existing.receipt_number || generateReceiptNumber(activeTuition.name);
      const paidIso = params.paidAt
        ? new Date(params.paidAt).toISOString()
        : new Date().toISOString();

      const updated: Fee = {
        ...existing,
        amount_paid: totalPaid,
        status: newStatus,
        payment_mode: params.paymentMode,
        utr_last4: params.paymentMode === 'upi' ? params.utrLast4?.trim() || null : null,
        payment_note: params.paymentNote?.trim() || null,
        receipt_number: receiptNumber,
        paid_at: paidIso,
      };

      let committed = updated;
      // Show paid/partial badge immediately, rolling back cleanly if DB or concurrency check fails
      updateActiveDb((prev) => ({
        ...prev,
        fees: prev.fees.map((f) => (f.id === existing.id ? updated : f)),
      }));

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { data: savedRow, error: updateErr } = await supabase
            .from('fees')
            .update({
              amount_paid: updated.amount_paid,
              status: updated.status,
              payment_mode: updated.payment_mode,
              utr_last4: updated.utr_last4,
              payment_note: updated.payment_note,
              receipt_number: updated.receipt_number,
              paid_at: updated.paid_at,
            })
            .eq('id', existing.id)
            .eq('tuition_id', activeTuition.id)
            .eq('status', expectedStatus)
            .eq('amount_paid', expectedAmountPaid)
            .select('*')
            .maybeSingle();

          if (updateErr) {
            updateActiveDb((prev) => ({
              ...prev,
              fees: prev.fees.map((f) => (f.id === existing.id ? existing : f)),
            }));
            toast.error(updateErr.message || 'Could not record payment. Please retry.');
            return null;
          }
          if (!savedRow) {
            updateActiveDb((prev) => ({
              ...prev,
              fees: prev.fees.map((f) => (f.id === existing.id ? existing : f)),
            }));
            const { data: liveFee } = await supabase
              .from('fees')
              .select('id, status, amount_paid')
              .eq('id', existing.id)
              .eq('tuition_id', activeTuition.id)
              .maybeSingle();

            if (!liveFee) {
              toast.error('This fee record was deleted or is no longer available.');
            } else if (liveFee.status === 'paid') {
              toast.error('This billing month was already marked Paid in another session.');
            } else {
              toast.error(
                'This fee was updated in another session. Reloaded the latest balance — please review and retry.'
              );
            }
            await loadSupabaseSession();
            return null;
          }
          committed = savedRow as Fee;
          updateActiveDb((prev) => ({
            ...prev,
            fees: prev.fees.map((f) => (f.id === existing.id ? committed : f)),
          }));
        }
      }

      return committed;
    },
    [activeTuition, fees, session.mode, supabaseEnabled, updateActiveDb, loadSupabaseSession]
  );

  const switchFeePaymentMode = useCallback(
    async (feeId: string, newMode: PaymentMode) => {
      if (!activeTuition) return;
      const target = fees.find((f) => f.id === feeId && f.tuition_id === activeTuition.id);
      if (target && (target.amount_paid > 0 || target.status === 'paid' || target.status === 'partial')) {
        toast.error(
          'Payment mode is locked after receipt recording. Request Super Admin approval to modify.'
        );
        return;
      }
      let prevFee: Fee | null = null;
      updateActiveDb((prev) => {
        prevFee = prev.fees.find((f) => f.id === feeId && f.tuition_id === activeTuition.id) ?? null;
        return {
          ...prev,
          fees: prev.fees.map((f) =>
            f.id === feeId && f.tuition_id === activeTuition.id
              ? {
                  ...f,
                  payment_mode: newMode,
                  utr_last4: newMode === 'cash' ? null : f.utr_last4,
                }
              : f
          ),
        };
      });
      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        const res = await supabase
          ?.from('fees')
          .update({
            payment_mode: newMode,
            utr_last4: newMode === 'cash' ? null : undefined,
          })
          .eq('id', feeId)
          .eq('tuition_id', activeTuition.id);
        if (res?.error && prevFee) {
          updateActiveDb((prev) => ({
            ...prev,
            fees: prev.fees.map((f) => (f.id === feeId ? prevFee! : f)),
          }));
          toast.error(res.error.message || 'Could not update payment mode.');
        }
      }
    },
    [activeTuition, session.mode, supabaseEnabled, updateActiveDb]
  );

  const submitParentFeeReport = useCallback(
    async (params: {
      feeId: string;
      paymentMode: PaymentMode;
      utrLast4?: string;
      paymentNote?: string;
      paymentProofUrl?: string | null;
    }) => {
      if (!activeTuition) return;
      const cleanUtr = params.utrLast4?.replace(/\D/g, '').slice(-4) || '';
      const safeProof = sanitizeSafeUrl(params.paymentProofUrl, {
        allowDataImage: true,
        allowRelative: true,
      });
      const patch = {
        status: 'verification_pending' as const,
        payment_mode: params.paymentMode,
        utr_last4: params.paymentMode === 'upi' ? (cleanUtr.length === 4 ? cleanUtr : null) : null,
        payment_note: stripControlChars(params.paymentNote) || null,
        payment_proof_url: safeProof || null,
      };
      let prevFee: Fee | null = null;
      updateActiveDb((prev) => {
        prevFee =
          prev.fees.find((f) => f.id === params.feeId && f.tuition_id === activeTuition.id) ?? null;
        return {
          ...prev,
          fees: prev.fees.map((f) =>
            f.id === params.feeId && f.tuition_id === activeTuition.id ? { ...f, ...patch } : f
          ),
        };
      });

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        const res = await supabase
          ?.from('fees')
          .update(patch)
          .eq('id', params.feeId)
          .eq('tuition_id', activeTuition.id);
        if (res?.error && prevFee) {
          updateActiveDb((prev) => ({
            ...prev,
            fees: prev.fees.map((f) => (f.id === params.feeId ? prevFee! : f)),
          }));
          toast.error(res.error.message || 'Could not submit payment report.');
        }
      }
    },
    [activeTuition, session.mode, supabaseEnabled, updateActiveDb]
  );

  const createTest = useCallback(
    async (input: {
      title: string;
      subject: string;
      level: string;
      max_marks: number;
      test_date: string;
    }): Promise<Test | null> => {
      if (!activeTuition) return null;
      const newTest: Test = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        title: input.title.trim(),
        subject: input.subject.trim(),
        level: input.level,
        max_marks: Math.max(1, Number(input.max_marks) || 50),
        test_date: input.test_date,
        created_at: new Date().toISOString(),
      };

      let committed: Test = newTest;
      const res = await runOptimisticSlice(
        'tests',
        (list) => [newTest, ...list],
        (list) => list.filter((t) => t.id !== newTest.id),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('tests')
            .insert(newTest)
            .select('*')
            .single();
          if (error) {
            toast.error(error.message || 'Could not create test.');
            return { ok: false, error: error.message };
          }
          if (data) {
            committed = data as Test;
            return {
              ok: true,
              reconcileList: (list) => list.map((t) => (t.id === newTest.id ? committed : t)),
            };
          }
          return { ok: true };
        }
      );

      return res.ok ? committed : null;
    },
    [activeTuition, runOptimisticSlice]
  );

  const updateTest = useCallback(
    async (
      testId: string,
      input: {
        title: string;
        subject: string;
        level: string;
        max_marks: number;
        test_date: string;
      }
    ): Promise<Test | null> => {
      if (!activeTuition) return null;
      const existing = tests.find((t) => t.id === testId);
      if (!existing) return null;

      const updated: Test = {
        ...existing,
        title: input.title.trim(),
        subject: input.subject.trim(),
        level: input.level,
        max_marks: Math.max(1, Number(input.max_marks) || 50),
        test_date: input.test_date,
      };

      let committed: Test = updated;
      const res = await runOptimisticSlice(
        'tests',
        (list) => list.map((t) => (t.id === testId ? updated : t)),
        (list) => list.map((t) => (t.id === testId ? existing : t)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('tests')
            .update({
              title: updated.title,
              subject: updated.subject,
              level: updated.level,
              max_marks: updated.max_marks,
              test_date: updated.test_date,
            })
            .eq('id', testId)
            .eq('tuition_id', activeTuition.id)
            .select('*')
            .maybeSingle();

          if (error) {
            toast.error(error.message || 'Could not update test.');
            return { ok: false, error: error.message };
          }
          if (data) {
            committed = data as Test;
            return {
              ok: true,
              reconcileList: (list) => list.map((t) => (t.id === testId ? committed : t)),
            };
          }
          return { ok: true };
        }
      );

      return res.ok ? committed : null;
    },
    [activeTuition, tests, runOptimisticSlice]
  );

  const upsertTestScore = useCallback(
    async (params: {
      testId: string;
      studentId: string;
      marksObtained: number;
      remarks?: string;
    }) => {
      if (!activeTuition) return;
      const existing = testScores.find(
        (ts) => ts.test_id === params.testId && ts.student_id === params.studentId
      );
      if (existing) {
        toast.error(
          'Saved test marks are locked and cannot be overwritten by a tutor. Submit a Super Admin correction request.'
        );
        return;
      }
      const targetTest = tests.find((t) => t.id === params.testId);
      const cleanMarks = Number(params.marksObtained) || 0;
      const computedStars = computeTestScoreStars(cleanMarks, targetTest?.max_marks ?? 100);
      const starDelta = computedStars;

      const optRow: TestScore = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        test_id: params.testId,
        student_id: params.studentId,
        marks_obtained: cleanMarks,
        remarks: params.remarks?.trim() ?? '',
        stars_awarded: computedStars,
        created_at: new Date().toISOString(),
      };

      const isMatch = (ts: TestScore) =>
        ts.test_id === params.testId && ts.student_id === params.studentId;

      updateActiveDb((prev) => ({
        ...prev,
        test_scores: [optRow, ...prev.test_scores.filter((ts) => !isMatch(ts))],
        students:
          starDelta !== 0
            ? prev.students.map((s) =>
                s.id === params.studentId
                  ? { ...s, stars_count: Math.max(0, s.stars_count + starDelta) }
                  : s
              )
            : prev.students,
      }));

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { data: upsertedRow, error } = await supabase
            .from('test_scores')
            .upsert(
              {
                tuition_id: activeTuition.id,
                test_id: params.testId,
                student_id: params.studentId,
                marks_obtained: optRow.marks_obtained,
                remarks: optRow.remarks,
              },
              { onConflict: 'test_id,student_id' }
            )
            .select('*')
            .maybeSingle();

          if (error) {
            updateActiveDb((prev) => ({
              ...prev,
              test_scores: existing
                ? [existing, ...prev.test_scores.filter((ts) => !isMatch(ts))]
                : prev.test_scores.filter((ts) => !isMatch(ts)),
              students:
                starDelta !== 0
                  ? prev.students.map((s) =>
                      s.id === params.studentId
                        ? { ...s, stars_count: Math.max(0, s.stars_count - starDelta) }
                        : s
                    )
                  : prev.students,
            }));
            toast.error(error.message || 'Could not save test score.');
            return;
          }

          if (upsertedRow) {
            const committed = upsertedRow as TestScore;
            updateActiveDb((prev) => ({
              ...prev,
              test_scores: [committed, ...prev.test_scores.filter((ts) => !isMatch(ts))],
            }));
          }
          await syncStudentStarsFromServer(activeTuition.id, [params.studentId]);
        }
      }
    },
    [
      activeTuition,
      testScores,
      tests,
      session.mode,
      supabaseEnabled,
      updateActiveDb,
      syncStudentStarsFromServer,
    ]
  );

  const createQuiz = useCallback(
    async (input: {
      title: string;
      subject: string;
      level: string;
      questions_json: QuizQuestion[];
      max_attempts?: number;
      time_limit_minutes?: number | null;
    }): Promise<Quiz | null> => {
      if (!activeTuition) return null;
      const maxAttempts = Math.min(50, Math.max(1, Number(input.max_attempts) || 1));
      const timeLimit =
        input.time_limit_minutes && Number(input.time_limit_minutes) > 0
          ? Math.min(360, Math.round(Number(input.time_limit_minutes)))
          : null;

      const newQuiz: Quiz = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        title: input.title.trim(),
        subject: input.subject.trim(),
        level: input.level,
        questions_json: input.questions_json,
        is_active: true,
        max_attempts: maxAttempts,
        time_limit_minutes: timeLimit,
        created_at: new Date().toISOString(),
      };

      let committed = newQuiz;
      const res = await runOptimisticSlice(
        'quizzes',
        (list) => [newQuiz, ...list],
        (list) => list.filter((q) => q.id !== newQuiz.id),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const ins = await supabase.from('quizzes').insert(newQuiz).select('*').maybeSingle();

          if (ins.error) {
            if (ins.error.code === '42703' || ins.error.code === 'PGRST204') {
              const { max_attempts: _ma, time_limit_minutes: _tl, ...legacyQuiz } = newQuiz;
              void _ma;
              void _tl;
              const fallback = await supabase
                .from('quizzes')
                .insert(legacyQuiz)
                .select('*')
                .maybeSingle();
              if (fallback.error) {
                toast.error(fallback.error.message || 'Could not publish quiz.');
                return { ok: false, error: fallback.error.message };
              }
              toast.warning(
                'Quiz saved, but run migration 007_quiz_attempts_timer_and_edit.sql to enable Attempts & Timer limits.'
              );
              committed = (fallback.data as Quiz) ?? newQuiz;
              return {
                ok: true,
                reconcileList: (list) => list.map((q) => (q.id === newQuiz.id ? committed : q)),
              };
            }
            toast.error(ins.error.message || 'Could not publish quiz.');
            return { ok: false, error: ins.error.message };
          }
          committed = (ins.data as Quiz) ?? newQuiz;
          return {
            ok: true,
            reconcileList: (list) => list.map((q) => (q.id === newQuiz.id ? committed : q)),
          };
        }
      );

      return res.ok ? committed : null;
    },
    [activeTuition, runOptimisticSlice]
  );

  const updateQuiz = useCallback(
    async (
      quizId: string,
      input: {
        title: string;
        subject: string;
        level: string;
        questions_json: QuizQuestion[];
        max_attempts?: number;
        time_limit_minutes?: number | null;
      }
    ): Promise<Quiz | null> => {
      if (!activeTuition) return null;
      const existing = quizzes.find((q) => q.id === quizId);
      if (!existing) return null;

      const maxAttempts = Math.min(50, Math.max(1, Number(input.max_attempts) || 1));
      const timeLimit =
        input.time_limit_minutes && Number(input.time_limit_minutes) > 0
          ? Math.min(360, Math.round(Number(input.time_limit_minutes)))
          : null;

      const updated: Quiz = {
        ...existing,
        title: input.title.trim(),
        subject: input.subject.trim(),
        level: input.level,
        questions_json: input.questions_json,
        max_attempts: maxAttempts,
        time_limit_minutes: timeLimit,
      };

      let committed = updated;
      const res = await runOptimisticSlice(
        'quizzes',
        (list) => list.map((q) => (q.id === quizId ? updated : q)),
        (list) => list.map((q) => (q.id === quizId ? existing : q)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const upd = await supabase
            .from('quizzes')
            .update({
              title: updated.title,
              subject: updated.subject,
              level: updated.level,
              questions_json: updated.questions_json,
              max_attempts: updated.max_attempts,
              time_limit_minutes: updated.time_limit_minutes,
            })
            .eq('id', quizId)
            .eq('tuition_id', activeTuition.id)
            .select('*')
            .maybeSingle();

          if (upd.error) {
            if (upd.error.code === '42703' || upd.error.code === 'PGRST204') {
              const fallback = await supabase
                .from('quizzes')
                .update({
                  title: updated.title,
                  subject: updated.subject,
                  level: updated.level,
                  questions_json: updated.questions_json,
                })
                .eq('id', quizId)
                .eq('tuition_id', activeTuition.id)
                .select('*')
                .maybeSingle();
              if (fallback.error) {
                toast.error(fallback.error.message || 'Could not update quiz.');
                return { ok: false, error: fallback.error.message };
              }
              toast.warning(
                'Quiz updated, but run migration 007_quiz_attempts_timer_and_edit.sql to save Attempts & Timer limits.'
              );
              committed = (fallback.data as Quiz) ?? updated;
              return {
                ok: true,
                reconcileList: (list) => list.map((q) => (q.id === quizId ? committed : q)),
              };
            }
            toast.error(upd.error.message || 'Could not update quiz.');
            return { ok: false, error: upd.error.message };
          }
          committed = (upd.data as Quiz) ?? updated;
          return {
            ok: true,
            reconcileList: (list) => list.map((q) => (q.id === quizId ? committed : q)),
          };
        }
      );

      return res.ok ? committed : null;
    },
    [activeTuition, quizzes, runOptimisticSlice]
  );

  const toggleQuizActive = useCallback(
    async (quizId: string) => {
      if (!activeTuition) return;
      const target = quizzes.find((q) => q.id === quizId);
      if (!target) return;
      const nextActive = !target.is_active;
      const res = await runOptimisticSlice(
        'quizzes',
        (list) => list.map((q) => (q.id === quizId ? { ...q, is_active: nextActive } : q)),
        (list) => list.map((q) => (q.id === quizId ? target : q)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('quizzes')
            .update({ is_active: nextActive })
            .eq('id', quizId)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
      if (!res.ok) toast.error(res.error || 'Could not toggle quiz visibility.');
    },
    [activeTuition, quizzes, runOptimisticSlice]
  );

  const startQuizAttemptLocal = useCallback(
    (params: { quizId: string; studentId: string; tuitionIdOverride?: string }) => {
      const targetTuitionId = params.tuitionIdOverride ?? activeTuition?.id;
      if (!targetTuitionId) return { ok: false, error: 'Workspace unavailable.' };

      const stored = readLocalStorage<ClassoraDataset>(LOCAL_DB_KEY, emptyDataset());
      const quiz = stored.quizzes.find(
        (q) => q.id === params.quizId && q.tuition_id === targetTuitionId
      );
      if (!quiz) return { ok: false, error: 'Quiz not found.' };

      const nowMs = Date.now();
      let existingInProgress = stored.quiz_attempts.find(
        (qa) =>
          qa.quiz_id === params.quizId &&
          qa.student_id === params.studentId &&
          qa.status === 'in_progress'
      );

      // Finalize expired in-progress attempt if deadline elapsed
      if (
        existingInProgress &&
        existingInProgress.expires_at &&
        nowMs >= new Date(existingInProgress.expires_at).getTime()
      ) {
        const expAnswers = existingInProgress.answers_json ?? [];
        const expScore = expAnswers.filter((a) => a.isCorrect).length;
        const expRawStars = computeQuizAttemptRawStars(expScore, quiz.questions_json.length, true);
        const expPrevAwarded = stored.quiz_attempts
          .filter(
            (qa) =>
              qa.quiz_id === params.quizId &&
              qa.student_id === params.studentId &&
              qa.id !== existingInProgress!.id &&
              qa.status !== 'in_progress'
          )
          .reduce(
            (sum, qa) =>
              sum +
              (qa.stars_awarded ??
                computeQuizAttemptRawStars(
                  qa.score,
                  qa.total_questions,
                  qa.status === 'timed_out'
                )),
            0
          );
        const expBonus = Math.max(0, expRawStars - expPrevAwarded);
        const finalizedExp: QuizAttempt = {
          ...existingInProgress,
          status: 'timed_out',
          score: expScore,
          stars_awarded: expBonus,
          completed_at: existingInProgress.expires_at,
        };
        const expUpdater = (prev: ClassoraDataset): ClassoraDataset => ({
          ...prev,
          quiz_attempts: prev.quiz_attempts.map((qa) =>
            qa.id === finalizedExp.id ? finalizedExp : qa
          ),
          students:
            expBonus > 0
              ? prev.students.map((s) =>
                  s.id === params.studentId
                    ? { ...s, stars_count: s.stars_count + expBonus }
                    : s
                )
              : prev.students,
        });
        writeLocalStorage(LOCAL_DB_KEY, expUpdater(stored));
        persistLocalDb(expUpdater);
        existingInProgress = undefined;
      }

      if (existingInProgress) {
        return { ok: true, resumed: true, attempt: existingInProgress };
      }

      const freshStored = readLocalStorage<ClassoraDataset>(LOCAL_DB_KEY, stored);
      const maxAttempts = quiz.max_attempts ?? 1;
      const doneAttempts = freshStored.quiz_attempts.filter(
        (qa) =>
          qa.quiz_id === params.quizId &&
          qa.student_id === params.studentId &&
          qa.status !== 'in_progress'
      );

      if (doneAttempts.length >= maxAttempts) {
        return {
          ok: false,
          error: `Maximum attempts reached (${doneAttempts.length} of ${maxAttempts}).`,
        };
      }

      const startedIso = new Date(nowMs).toISOString();
      const expiresIso =
        quiz.time_limit_minutes && quiz.time_limit_minutes > 0
          ? new Date(nowMs + quiz.time_limit_minutes * 60_000).toISOString()
          : null;

      const created: QuizAttempt = {
        id: createUuid(),
        tuition_id: targetTuitionId,
        quiz_id: params.quizId,
        student_id: params.studentId,
        score: 0,
        total_questions: quiz.questions_json.length,
        attempt_number: doneAttempts.length + 1,
        status: 'in_progress',
        started_at: startedIso,
        expires_at: expiresIso,
        completed_at: null,
        answers_json: [],
      };

      const startUpdater = (prev: ClassoraDataset): ClassoraDataset => ({
        ...prev,
        quiz_attempts: [created, ...prev.quiz_attempts],
      });
      writeLocalStorage(LOCAL_DB_KEY, startUpdater(freshStored));
      persistLocalDb(startUpdater);

      return { ok: true, resumed: false, attempt: created };
    },
    [activeTuition?.id, persistLocalDb]
  );

  const saveQuizAnswerLocal = useCallback(
    (params: {
      attemptId: string;
      studentId: string;
      questionIndex: number;
      selectedIndex: number;
    }) => {
      const stored = readLocalStorage<ClassoraDataset>(LOCAL_DB_KEY, emptyDataset());
      const attempt = stored.quiz_attempts.find(
        (qa) => qa.id === params.attemptId && qa.student_id === params.studentId
      );
      if (!attempt) return { ok: false, error: 'Quiz attempt not found.' };

      const quiz = stored.quizzes.find((q) => q.id === attempt.quiz_id);
      if (!quiz) return { ok: false, error: 'Quiz not found.' };

      if (attempt.status && attempt.status !== 'in_progress') {
        return {
          ok: true,
          alreadyFinalized: true,
          timedOut: attempt.status === 'timed_out',
          attempt,
        };
      }

      const nowMs = Date.now();
      if (attempt.expires_at && nowMs > new Date(attempt.expires_at).getTime()) {
        const expAnswers = attempt.answers_json ?? [];
        const expScore = expAnswers.filter((a) => a.isCorrect).length;
        const expRawStars = computeQuizAttemptRawStars(expScore, quiz.questions_json.length, true);
        const expPrevAwarded = stored.quiz_attempts
          .filter(
            (qa) =>
              qa.quiz_id === attempt.quiz_id &&
              qa.student_id === params.studentId &&
              qa.id !== attempt.id &&
              qa.status !== 'in_progress'
          )
          .reduce(
            (sum, qa) =>
              sum +
              (qa.stars_awarded ??
                computeQuizAttemptRawStars(
                  qa.score,
                  qa.total_questions,
                  qa.status === 'timed_out'
                )),
            0
          );
        const expBonus = Math.max(0, expRawStars - expPrevAwarded);
        const finalized: QuizAttempt = {
          ...attempt,
          status: 'timed_out',
          score: expScore,
          stars_awarded: expBonus,
          completed_at: attempt.expires_at,
        };
        const expUpdater = (prev: ClassoraDataset): ClassoraDataset => ({
          ...prev,
          quiz_attempts: prev.quiz_attempts.map((qa) =>
            qa.id === finalized.id ? finalized : qa
          ),
          students:
            expBonus > 0
              ? prev.students.map((s) =>
                  s.id === params.studentId
                    ? { ...s, stars_count: s.stars_count + expBonus }
                    : s
                )
              : prev.students,
        });
        writeLocalStorage(LOCAL_DB_KEY, expUpdater(stored));
        persistLocalDb(expUpdater);
        return { ok: true, timedOut: true, attempt: finalized };
      }

      const q = quiz.questions_json[params.questionIndex];
      if (!q) return { ok: false, error: 'Invalid question.' };

      const prevAnswers = attempt.answers_json ?? [];
      const already = prevAnswers.find((a) => a.questionIndex === params.questionIndex);
      if (already) {
        return {
          ok: true,
          timedOut: false,
          isCorrect: already.isCorrect,
          correctIndex: q.correctIndex,
          explanation: q.explanation,
          attempt,
        };
      }

      const isCorrect = params.selectedIndex === q.correctIndex;
      const newAns: QuizAnswerRecord = {
        questionIndex: params.questionIndex,
        selectedIndex: params.selectedIndex,
        isCorrect,
        answeredAt: new Date(nowMs).toISOString(),
      };
      const nextAnswers = [...prevAnswers, newAns];
      const nextScore = nextAnswers.filter((a) => a.isCorrect).length;
      const updatedAttempt: QuizAttempt = {
        ...attempt,
        answers_json: nextAnswers,
        score: nextScore,
      };

      const ansUpdater = (prev: ClassoraDataset): ClassoraDataset => ({
        ...prev,
        quiz_attempts: prev.quiz_attempts.map((qa) =>
          qa.id === updatedAttempt.id ? updatedAttempt : qa
        ),
      });
      writeLocalStorage(LOCAL_DB_KEY, ansUpdater(stored));
      persistLocalDb(ansUpdater);

      return {
        ok: true,
        timedOut: false,
        isCorrect,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        attempt: updatedAttempt,
      };
    },
    [persistLocalDb]
  );

  const finishQuizAttemptLocal = useCallback(
    (params: {
      attemptId: string;
      studentId: string;
      reason?: 'completed' | 'timed_out';
    }) => {
      const stored = readLocalStorage<ClassoraDataset>(LOCAL_DB_KEY, emptyDataset());
      const attempt = stored.quiz_attempts.find(
        (qa) => qa.id === params.attemptId && qa.student_id === params.studentId
      );
      if (!attempt) return { ok: false, error: 'Attempt not found.' };
      if (attempt.status && attempt.status !== 'in_progress') {
        return { ok: true, attempt };
      }

      const nowMs = Date.now();
      const timedOut =
        params.reason === 'timed_out' ||
        Boolean(attempt.expires_at && nowMs >= new Date(attempt.expires_at).getTime());
      const answers = attempt.answers_json ?? [];
      const finalScore = answers.filter((a) => a.isCorrect).length;
      const quizObj = stored.quizzes.find((q) => q.id === attempt.quiz_id);
      const totalQ = quizObj?.questions_json.length ?? attempt.total_questions ?? 0;
      const rawStars = computeQuizAttemptRawStars(finalScore, totalQ, timedOut);
      const prevAwarded = stored.quiz_attempts
        .filter(
          (qa) =>
            qa.quiz_id === attempt.quiz_id &&
            qa.student_id === params.studentId &&
            qa.id !== attempt.id &&
            qa.status !== 'in_progress'
        )
        .reduce(
          (sum, qa) =>
            sum +
            (qa.stars_awarded ??
              computeQuizAttemptRawStars(
                qa.score,
                qa.total_questions,
                qa.status === 'timed_out'
              )),
          0
        );
      const bonus = Math.max(0, rawStars - prevAwarded);

      const finalized: QuizAttempt = {
        ...attempt,
        status: timedOut ? 'timed_out' : 'completed',
        score: finalScore,
        stars_awarded: bonus,
        completed_at:
          timedOut && attempt.expires_at
            ? new Date(Math.min(nowMs, new Date(attempt.expires_at).getTime())).toISOString()
            : new Date(nowMs).toISOString(),
      };

      const finUpdater = (prev: ClassoraDataset): ClassoraDataset => ({
        ...prev,
        quiz_attempts: prev.quiz_attempts.map((qa) =>
          qa.id === finalized.id ? finalized : qa
        ),
        students:
          bonus > 0
            ? prev.students.map((s) =>
                s.id === params.studentId
                  ? { ...s, stars_count: s.stars_count + bonus }
                  : s
              )
            : prev.students,
      });
      writeLocalStorage(LOCAL_DB_KEY, finUpdater(stored));
      persistLocalDb(finUpdater);

      return { ok: true, attempt: finalized };
    },
    [persistLocalDb]
  );

  const recordQuizAttempt = useCallback(
    async (params: {
      quizId: string;
      studentId: string;
      score: number;
      totalQuestions: number;
      tuitionIdOverride?: string;
    }) => {
      const targetTuitionId = params.tuitionIdOverride ?? activeTuition?.id;
      if (!targetTuitionId) return;
      const attempt: QuizAttempt = {
        id: createUuid(),
        tuition_id: targetTuitionId,
        quiz_id: params.quizId,
        student_id: params.studentId,
        score: params.score,
        total_questions: params.totalQuestions,
        attempt_number: 1,
        status: 'completed',
        started_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
        answers_json: [],
      };
      const starsBonus = Math.max(1, params.score);

      const updater = (prev: ClassoraDataset): ClassoraDataset => ({
        ...prev,
        quiz_attempts: [attempt, ...prev.quiz_attempts],
        students: prev.students.map((s) =>
          s.id === params.studentId
            ? { ...s, stars_count: s.stars_count + starsBonus }
            : s
        ),
      });

      if (params.tuitionIdOverride) {
        persistLocalDb(updater);
      } else {
        updateActiveDb(updater);
      }
    },
    [activeTuition, persistLocalDb, updateActiveDb]
  );

  const submitPublicInquiry = useCallback(
    async (input: {
      tuitionId: string;
      contactName: string;
      phone: string;
      studentName: string;
      level: string;
      preferredSlot: string;
      message: string;
      honeypot?: string;
      botToken?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      const phoneErr = getMobilePhoneError(input.phone, {
        required: true,
        label: 'WhatsApp / Phone number',
      });
      if (phoneErr) return { ok: false, error: phoneErr };

      const cleanPhoneDigits = sanitizePhoneInput(input.phone);
      const newInquiry: Inquiry = {
        id: createUuid(),
        tuition_id: input.tuitionId,
        contact_name: input.contactName.trim(),
        phone: cleanPhoneDigits,
        student_name: input.studentName.trim(),
        level: input.level,
        preferred_slot: input.preferredSlot,
        message: input.message.trim(),
        status: 'new',
        created_at: new Date().toISOString(),
      };

      const inLocal = localDb.tuitions.find((t) => t.id === input.tuitionId);
      if (inLocal && !inLocal.is_active) {
        return { ok: false, error: 'Admissions are currently paused for this class.' };
      }

      // Route public inquiries through rate-limited API endpoint
      const apiRes = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tuitionId: input.tuitionId,
          contactName: input.contactName,
          phone: cleanPhoneDigits,
          studentName: input.studentName,
          level: input.level,
          preferredSlot: input.preferredSlot,
          message: input.message,
          ...(input.honeypot ? { honeypot: input.honeypot } : {}),
          ...(input.botToken ? { botToken: input.botToken } : {}),
        }),
      }).catch(() => null);

      if (apiRes) {
        const payload = (await apiRes.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
          inquiry?: Inquiry;
        } | null;

        if (!apiRes.ok || !payload?.ok) {
          return { ok: false, error: payload?.error || 'Could not submit inquiry.' };
        }

        if (inLocal) {
          persistLocalDb((prev) => ({
            ...prev,
            inquiries: [payload.inquiry || newInquiry, ...prev.inquiries],
          }));
        }
        return { ok: true };
      }

      if (inLocal) {
        persistLocalDb((prev) => ({
          ...prev,
          inquiries: [newInquiry, ...prev.inquiries],
        }));
        return { ok: true };
      }

      if (supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const { error } = await supabase.from('inquiries').insert(newInquiry);
          if (error) return { ok: false, error: error.message };
          return { ok: true };
        }
      }

      return { ok: false, error: 'Class not found.' };
    },
    [localDb.tuitions, persistLocalDb, supabaseEnabled]
  );

  const updateInquiryStatus = useCallback(
    async (inquiryId: string, status: InquiryStatus) => {
      if (!activeTuition) return;
      const prevInq = inquiries.find((i) => i.id === inquiryId && i.tuition_id === activeTuition.id);
      if (!prevInq) return;
      const res = await runOptimisticSlice(
        'inquiries',
        (list) =>
          list.map((i) =>
            i.id === inquiryId && i.tuition_id === activeTuition.id ? { ...i, status } : i
          ),
        (list) => list.map((i) => (i.id === inquiryId ? prevInq : i)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('inquiries')
            .update({ status })
            .eq('id', inquiryId)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
      if (!res.ok) toast.error(res.error || 'Could not update inquiry status.');
    },
    [activeTuition, inquiries, runOptimisticSlice]
  );

  const convertInquiryToStudent = useCallback(
    async (inquiry: Inquiry, monthlyFee: number): Promise<Student | null> => {
      const created = await addStudent({
        full_name: inquiry.student_name,
        level: inquiry.level,
        usual_slot: inquiry.preferred_slot || 'Morning',
        monthly_fee: monthlyFee,
        preferred_payment_mode: 'any',
        parent_name: inquiry.contact_name,
        parent_phone: inquiry.phone,
        student_portal_enabled: false,
      });
      if (created) {
        await updateInquiryStatus(inquiry.id, 'enrolled');
      }
      return created;
    },
    [addStudent, updateInquiryStatus]
  );

  const adminUpdateTuition = useCallback(
    async (tuitionId: string, patch: Partial<Tuition>) => {
      invalidatePublicTuitionCaches();
      if (session.mode === 'supabase' && supabaseEnabled) {
        let prevTuitionSnap: Tuition | null = null;
        setSupabaseDb((prev) => {
          prevTuitionSnap = prev.tuitions.find((t) => t.id === tuitionId) ?? null;
          return {
            ...prev,
            tuitions: prev.tuitions.map((t) => (t.id === tuitionId ? { ...t, ...patch } : t)),
          };
        });
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          let { error } = await supabase.from('tuitions').update(patch).eq('id', tuitionId);
          if (
            error &&
            (error.code === 'PGRST204' ||
              error.message?.includes('suspension_reason') ||
              error.message?.includes('suspended_strict'))
          ) {
            const corePatch = { ...patch };
            delete corePatch.suspension_reason;
            delete corePatch.suspended_strict;
            if (Object.keys(corePatch).length > 0) {
              const retry = await supabase.from('tuitions').update(corePatch).eq('id', tuitionId);
              error = retry.error;
            } else {
              error = null;
            }
          }
          if (error) {
            if (prevTuitionSnap) {
              setSupabaseDb((prev) => ({
                ...prev,
                tuitions: prev.tuitions.map((t) =>
                  t.id === tuitionId ? prevTuitionSnap! : t
                ),
              }));
            }
            toast.error(error.message || 'Could not update institute.');
          }
        }
        return;
      }

      if (localDb.tuitions.some((t) => t.id === tuitionId)) {
        persistLocalDb((prev) => ({
          ...prev,
          tuitions: prev.tuitions.map((t) => (t.id === tuitionId ? { ...t, ...patch } : t)),
        }));
      }
    },
    [invalidatePublicTuitionCaches, session.mode, supabaseEnabled, localDb.tuitions, persistLocalDb]
  );

  const adminDeleteTuition = useCallback(
    async (tuitionId: string): Promise<{ ok: boolean; error?: string }> => {
      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
        const { error } = await supabase.from('tuitions').delete().eq('id', tuitionId);
        if (error) return { ok: false, error: error.message };
        setSupabaseDb((prev) => ({
          ...prev,
          tuitions: prev.tuitions.filter((t) => t.id !== tuitionId),
          students: prev.students.filter((s) => s.tuition_id !== tuitionId),
          fees: prev.fees.filter((f) => f.tuition_id !== tuitionId),
          inquiries: prev.inquiries.filter((i) => i.tuition_id !== tuitionId),
        }));
        return { ok: true };
      }

      if (localDb.tuitions.some((t) => t.id === tuitionId)) {
        persistLocalDb((prev) => ({
          ...prev,
          tuitions: prev.tuitions.filter((t) => t.id !== tuitionId),
          students: prev.students.filter((s) => s.tuition_id !== tuitionId),
          fees: prev.fees.filter((f) => f.tuition_id !== tuitionId),
          inquiries: prev.inquiries.filter((i) => i.tuition_id !== tuitionId),
        }));
      }
      return { ok: true };
    },
    [session.mode, supabaseEnabled, localDb.tuitions, persistLocalDb]
  );

  const createCertificate = useCallback(
    async (input: {
      studentId: string;
      title: string;
      category: string;
      description: string;
      issuedDate: string;
      photoUrl?: string | null;
      photoUrls?: string[] | null;
    }): Promise<{
      ok: boolean;
      certificate?: StudentCertificate;
      error?: string;
      needsMigration?: boolean;
    }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const urls = normalizeMediaUrls(input.photoUrls, input.photoUrl);
      const newCert: StudentCertificate = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        student_id: input.studentId,
        title: input.title.trim(),
        category: input.category.trim() || 'Academic Excellence',
        description: input.description.trim(),
        issued_date: input.issuedDate || getTodayISO(),
        photo_url: urls[0] ?? null,
        photo_urls: urls,
        created_by: currentUser?.id ?? null,
        created_at: new Date().toISOString(),
      };

      let committed = newCert;
      const res = await runOptimisticSlice(
        'certificates',
        (list) => [newCert, ...list],
        (list) => list.filter((c) => c.id !== newCert.id),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('student_certificates')
            .insert({
              tuition_id: newCert.tuition_id,
              student_id: newCert.student_id,
              title: newCert.title,
              category: newCert.category,
              description: newCert.description,
              issued_date: newCert.issued_date,
              photo_url: newCert.photo_url,
              photo_urls: newCert.photo_urls,
              created_by: newCert.created_by,
            })
            .select('*')
            .single();

          if (error) {
            const msg = error.message || '';
            const missingTable =
              error.code === '42P01' ||
              error.code === 'PGRST205' ||
              /student_certificates/i.test(msg);
            return {
              ok: false,
              needsMigration: missingTable,
              error: missingTable
                ? 'Database migration 011_stars_xp_and_certificates.sql is required in Supabase SQL Editor.'
                : msg,
            };
          }
          committed = (data as StudentCertificate) ?? newCert;
          return {
            ok: true,
            reconcileList: (list) => list.map((c) => (c.id === newCert.id ? committed : c)),
          };
        }
      );

      return res.ok ? { ok: true, certificate: committed } : res;
    },
    [activeTuition, currentUser?.id, runOptimisticSlice]
  );

  const updateCertificate = useCallback(
    async (
      _certId: string,
      _input: {
        studentId: string;
        title: string;
        category: string;
        description: string;
        issuedDate: string;
        photoUrl?: string | null;
        photoUrls?: string[] | null;
      }
    ): Promise<{ ok: boolean; certificate?: StudentCertificate; error?: string }> => {
      return {
        ok: false,
        error:
          'Issued certificates and star awards are locked. Submit a Super Admin correction request to edit.',
      };
    },
    []
  );

  const deleteCertificate = useCallback(
    async (_certId: string): Promise<{ ok: boolean; error?: string }> => {
      return {
        ok: false,
        error:
          'Issued certificates and star awards are locked. Submit a Super Admin correction request to remove.',
      };
    },
    []
  );

  const uploadMediaFile = useCallback(
    async (file: File, bucket: 'tuition-assets' | 'homework-media'): Promise<string | null> => {
      const allowPdf = bucket === 'homework-media';
      if (file.size > 10 * 1024 * 1024) {
        toast.error('Uploaded files must be under 10 MB.');
        return null;
      }

      const rawBytes = new Uint8Array(await file.arrayBuffer());
      const validation = validateUploadedFileBytes(rawBytes, {
        allowPdf,
        declaredMime: file.type,
        fileName: file.name,
        maxBytes: 10 * 1024 * 1024,
      });
      if (!validation.ok) {
        toast.error(validation.error);
        return null;
      }

      const prepared =
        validation.mimeType !== 'application/pdf'
          ? await compressImageFile(
              file,
              bucket === 'tuition-assets' ? 1400 : 1280,
              bucket === 'tuition-assets' ? 0.84 : 0.72
            )
          : file;

      if (session.mode === 'supabase' && supabaseEnabled && activeTuition) {
        const supabase = getSupabaseBrowserClient();
        if (supabase) {
          const safeExt = validation.mimeType === 'application/pdf' ? 'pdf' : 'jpg';
          const path = `${activeTuition.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${safeExt}`;
          const { error } = await supabase.storage.from(bucket).upload(path, prepared, {
            contentType:
              validation.mimeType === 'application/pdf' ? 'application/pdf' : prepared.type || 'image/jpeg',
            upsert: false,
          });
          if (!error) {
            const { data } = supabase.storage.from(bucket).getPublicUrl(path);
            return data.publicUrl;
          }
          toast.error(error.message || 'Storage upload failed.');
          return null;
        }
      }

      // Local fallback compressed data-URL conversion
      return compressImageToDataUrl(prepared, 1280, 0.72);
    },
    [session.mode, supabaseEnabled, activeTuition]
  );

  // ---------------- HOLIDAYS, VAULT, QR CHECK-IN, INSTALLMENTS, EXPENSES, SCHEDULE & STAFF ----------------

  const createHoliday = useCallback(
    async (input: {
      holidayDate: string;
      title: string;
      levels?: string[];
      notifyParents?: boolean;
    }): Promise<{ ok: boolean; holiday?: TuitionHoliday; error?: string; needsMigration?: boolean }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const cleanDate = input.holidayDate.trim().slice(0, 10);
      const cleanTitle = input.title.trim();
      if (!cleanDate || !cleanTitle) return { ok: false, error: 'Date and holiday name are required.' };

      const newHoliday: TuitionHoliday = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        holiday_date: cleanDate,
        title: cleanTitle,
        levels: input.levels ?? [],
        notify_parents: Boolean(input.notifyParents),
        created_at: new Date().toISOString(),
      };

      const prevOnSameDate = holidays.find((h) => h.holiday_date === cleanDate) ?? null;
      let committed = newHoliday;
      const res = await runOptimisticSlice(
        'holidays',
        (list) =>
          [
            newHoliday,
            ...list.filter((h) => h.holiday_date !== cleanDate),
          ].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)),
        (list) => {
          const withoutTemp = list.filter((h) => h.id !== newHoliday.id);
          return prevOnSameDate
            ? [prevOnSameDate, ...withoutTemp].sort((a, b) =>
                a.holiday_date.localeCompare(b.holiday_date)
              )
            : withoutTemp;
        },
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('tuition_holidays')
            .upsert(
              {
                tuition_id: newHoliday.tuition_id,
                holiday_date: newHoliday.holiday_date,
                title: newHoliday.title,
                levels: newHoliday.levels,
                notify_parents: newHoliday.notify_parents,
              },
              { onConflict: 'tuition_id,holiday_date' }
            )
            .select('*')
            .single();

          if (error) {
            const needsMigration = isMissingRelationOrColumnError(error);
            return {
              ok: false,
              needsMigration,
              error: needsMigration
                ? 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.'
                : error.message,
            };
          }
          committed = (data as TuitionHoliday) ?? newHoliday;
          return {
            ok: true,
            reconcileList: (list) =>
              list
                .map((h) => (h.id === newHoliday.id ? committed : h))
                .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date)),
          };
        }
      );

      return res.ok ? { ok: true, holiday: committed } : res;
    },
    [activeTuition, holidays, runOptimisticSlice]
  );

  const deleteHoliday = useCallback(
    async (holidayId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const existing = holidays.find((h) => h.id === holidayId);
      return runOptimisticSlice(
        'holidays',
        (list) => list.filter((h) => h.id !== holidayId),
        (list) =>
          existing
            ? [...list, existing].sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
            : list,
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('tuition_holidays')
            .delete()
            .eq('id', holidayId)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
    },
    [activeTuition, holidays, runOptimisticSlice]
  );

  const createStudyMaterial = useCallback(
    async (input: {
      title: string;
      description: string;
      subject: string;
      level: string;
      category: StudyMaterialCategory;
      fileUrls?: string[];
      externalUrl?: string;
      isPinned?: boolean;
    }): Promise<{ ok: boolean; material?: StudyMaterial; error?: string; needsMigration?: boolean }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const newRow: StudyMaterial = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        title: stripControlChars(input.title),
        description: stripControlChars(input.description),
        subject: stripControlChars(input.subject) || 'General',
        level: stripControlChars(input.level) || 'All Levels',
        category: input.category,
        file_urls: sanitizeMediaUrlList(input.fileUrls ?? [], { allowDataImage: true }),
        external_url: sanitizeSafeUrl(input.externalUrl, {
          allowDataImage: false,
          allowRelative: false,
        }),
        is_pinned: Boolean(input.isPinned),
        created_by: currentUser?.id ?? null,
        created_at: new Date().toISOString(),
      };

      let committed = newRow;
      const res = await runOptimisticSlice(
        'study_materials',
        (list) => [newRow, ...list],
        (list) => list.filter((m) => m.id !== newRow.id),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('study_materials')
            .insert({
              tuition_id: newRow.tuition_id,
              title: newRow.title,
              description: newRow.description,
              subject: newRow.subject,
              level: newRow.level,
              category: newRow.category,
              file_urls: newRow.file_urls,
              external_url: newRow.external_url,
              is_pinned: newRow.is_pinned,
              created_by: newRow.created_by,
            })
            .select('*')
            .single();

          if (error) {
            const needsMigration = isMissingRelationOrColumnError(error);
            return {
              ok: false,
              needsMigration,
              error: needsMigration
                ? 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.'
                : error.message,
            };
          }
          committed = (data as StudyMaterial) ?? newRow;
          return {
            ok: true,
            reconcileList: (list) => list.map((m) => (m.id === newRow.id ? committed : m)),
          };
        }
      );

      return res.ok ? { ok: true, material: committed } : res;
    },
    [activeTuition, currentUser?.id, runOptimisticSlice]
  );

  const updateStudyMaterial = useCallback(
    async (
      id: string,
      input: {
        title: string;
        description: string;
        subject: string;
        level: string;
        category: StudyMaterialCategory;
        fileUrls?: string[];
        externalUrl?: string;
        isPinned?: boolean;
      }
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const existing = studyMaterials.find((m) => m.id === id);
      if (!existing) return { ok: false, error: 'Material not found.' };

      const patch = {
        title: stripControlChars(input.title),
        description: stripControlChars(input.description),
        subject: stripControlChars(input.subject) || 'General',
        level: stripControlChars(input.level) || 'All Levels',
        category: input.category,
        file_urls:
          input.fileUrls !== undefined
            ? sanitizeMediaUrlList(input.fileUrls, { allowDataImage: true })
            : existing.file_urls,
        external_url:
          input.externalUrl !== undefined
            ? sanitizeSafeUrl(input.externalUrl, { allowDataImage: false, allowRelative: false })
            : existing.external_url,
        is_pinned: input.isPinned !== undefined ? input.isPinned : existing.is_pinned,
      };

      return runOptimisticSlice(
        'study_materials',
        (list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        (list) => list.map((m) => (m.id === id ? existing : m)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('study_materials')
            .update(patch)
            .eq('id', id)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
    },
    [activeTuition, studyMaterials, runOptimisticSlice]
  );

  const toggleStudyMaterialPin = useCallback(
    async (id: string) => {
      if (!activeTuition) return;
      const target = studyMaterials.find((m) => m.id === id);
      if (!target) return;
      const nextPinned = !target.is_pinned;
      const res = await runOptimisticSlice(
        'study_materials',
        (list) => list.map((m) => (m.id === id ? { ...m, is_pinned: nextPinned } : m)),
        (list) => list.map((m) => (m.id === id ? target : m)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('study_materials')
            .update({ is_pinned: nextPinned })
            .eq('id', id)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
      if (!res.ok) toast.error(res.error || 'Could not toggle pin.');
    },
    [activeTuition, studyMaterials, runOptimisticSlice]
  );

  const deleteStudyMaterial = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const existing = studyMaterials.find((m) => m.id === id);
      return runOptimisticSlice(
        'study_materials',
        (list) => list.filter((m) => m.id !== id),
        (list) => (existing ? [existing, ...list] : list),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('study_materials')
            .delete()
            .eq('id', id)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
    },
    [activeTuition, studyMaterials, runOptimisticSlice]
  );

  const checkInStudentByQr = useCallback(
    async (params: {
      rawToken: string;
      session: string;
      date?: string;
    }): Promise<{
      ok: boolean;
      student?: Student;
      alreadyPresent?: boolean;
      error?: string;
    }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const targetDate = params.date || getTodayISO();
      if (targetDate !== getTodayISO()) {
        return {
          ok: false,
          error: `Tutors can only scan QR check-ins for Today (${getTodayISO()} IST). Past dates require Super Admin.`,
        };
      }

      const res = await fetch('/api/tutor/qr-checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawToken: params.rawToken,
          session: params.session,
          date: targetDate,
          tuitionId: activeTuition.id,
        }),
      }).catch(() => null);

      if (!res) {
        return { ok: false, error: 'Network error while verifying live QR ticket.' };
      }

      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        mode?: 'local' | 'supabase';
        studentId?: string;
        studentCode?: string;
        student?: Student;
        record?: Attendance;
        alreadyPresent?: boolean;
        error?: string;
      } | null;

      if (!res.ok || !json?.ok) {
        return {
          ok: false,
          error: json?.error || 'QR pass expired or rejected.',
        };
      }

      if (json.mode === 'supabase' && json.student) {
        const stu = json.student;
        if (json.record) {
          const rec = json.record;
          const sdKey = `${activeTuition.id}:${stu.id}:${rec.attendance_date}`;
          const prevConfirmed = attSdConfirmedRef.current.get(sdKey) ?? [];
          if (!prevConfirmed.some((a) => a.id === rec.id)) {
            attSdConfirmedRef.current.set(sdKey, [rec, ...prevConfirmed]);
          }
          updateActiveDb((prev) => ({
            ...prev,
            attendance: [
              rec,
              ...prev.attendance.filter(
                (a) =>
                  !(
                    a.student_id === rec.student_id &&
                    a.attendance_date === rec.attendance_date &&
                    a.session === rec.session
                  )
              ),
            ],
          }));
          await syncStudentStarsFromServer(activeTuition.id, [stu.id]);
        }
        return {
          ok: true,
          student: stu,
          alreadyPresent: Boolean(json.alreadyPresent),
        };
      }

      // Local workspace mode after server verified HMAC + 20s TTL + single-use jti
      const student = students.find(
        (s) =>
          s.is_active &&
          (s.id === json.studentId ||
            s.student_code.trim().toUpperCase() === (json.studentCode ?? '').toUpperCase())
      );
      if (!student) {
        return {
          ok: false,
          error: `No active student found for code "${json.studentCode || ''}".`,
        };
      }

      const existing = activeDb.attendance.find(
        (a) =>
          a.tuition_id === activeTuition.id &&
          a.student_id === student.id &&
          a.attendance_date === targetDate &&
          a.session === params.session
      );
      if (existing) {
        if (existing.status === 'present' || existing.status === 'late') {
          return { ok: true, student, alreadyPresent: true };
        }
        return {
          ok: false,
          student,
          error: `Attendance for ${student.full_name} (${params.session}) is already marked "${existing.status}" and locked. Request Admin correction.`,
        };
      }

      const savedOk = await markAttendance({
        studentId: student.id,
        date: targetDate,
        session: params.session,
        status: 'present',
        notes: 'Live 20s QR Door Check-In',
      });
      if (!savedOk) {
        return { ok: false, student, error: 'Could not save QR check-in.' };
      }
      return { ok: true, student, alreadyPresent: false };
    },
    [
      activeTuition,
      activeDb.attendance,
      markAttendance,
      students,
      syncStudentStarsFromServer,
      updateActiveDb,
    ]
  );

  const submitCorrectionRequest = useCallback(
    async (input: {
      tuitionId?: string;
      recordType: CorrectionRequestRecordType;
      recordId: string;
      studentId?: string | null;
      studentName?: string;
      summaryTitle: string;
      currentValue?: Record<string, unknown>;
      requestedValue?: Record<string, unknown>;
      reason: string;
      requestedByRole?: 'tutor' | 'student' | 'parent';
      requestedByName?: string;
      requestedById?: string | null;
    }): Promise<{ ok: boolean; request?: CorrectionRequest; error?: string }> => {
      const targetTid = input.tuitionId || activeTuition?.id;
      if (!targetTid) {
        return { ok: false, error: 'Active coaching workspace required.' };
      }
      const res = await fetch('/api/correction-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...input,
          tuitionId: targetTid,
          requestedByRole:
            input.requestedByRole ??
            (currentUser?.role === 'parent' ? 'parent' : 'tutor'),
          requestedByName: input.requestedByName ?? currentUser?.full_name ?? 'User',
          requestedById: input.requestedById ?? currentUser?.id ?? null,
        }),
      }).catch(() => null);

      const json = (await res?.json().catch(() => null)) as {
        ok?: boolean;
        request?: CorrectionRequest;
        error?: string;
      } | null;

      if (!res?.ok || !json?.ok || !json.request) {
        return { ok: false, error: json?.error || 'Could not submit correction request.' };
      }

      const saved = json.request;
      if (session.mode === 'local' || !supabaseEnabled) {
        persistLocalDb((prev) => ({
          ...prev,
          correction_requests: [saved, ...(prev.correction_requests ?? [])],
        }));
      } else {
        setSupabaseDb((prev) => ({
          ...prev,
          correction_requests: [saved, ...(prev.correction_requests ?? [])],
        }));
      }

      return { ok: true, request: saved };
    },
    [
      activeTuition?.id,
      currentUser?.full_name,
      currentUser?.id,
      currentUser?.role,
      persistLocalDb,
      session.mode,
      supabaseEnabled,
    ]
  );

  const refreshCorrectionRequests = useCallback(async () => {
    if (!activeTuition?.id) return;
    const res = await fetch(`/api/correction-requests?tuitionId=${encodeURIComponent(activeTuition.id)}`, {
      cache: 'no-store',
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as {
      ok?: boolean;
      requests?: CorrectionRequest[];
    } | null;
    if (res?.ok && json?.ok && Array.isArray(json.requests)) {
      if (session.mode === 'supabase' && supabaseEnabled) {
        setSupabaseDb((prev) => ({ ...prev, correction_requests: json.requests }));
      } else {
        persistLocalDb((prev) => ({ ...prev, correction_requests: json.requests }));
      }
    }
  }, [activeTuition?.id, persistLocalDb, session.mode, supabaseEnabled]);

  const applyRecordMutationToDataset = useCallback(
    (
      prev: ClassoraDataset,
      params: {
        tuitionId: string;
        recordType: CorrectionRequestRecordType;
        recordId: string;
        studentId?: string | null;
        reason?: string;
        payload: Record<string, unknown>;
        nowIso: string;
      }
    ): ClassoraDataset => {
      const { tuitionId, recordType, recordId, studentId: hintedStu, reason, payload: target, nowIso } = params;
      if (recordType === 'attendance') {
        const [parsedStu, parsedDate, parsedSess] = recordId.split('|');
        const studentId = (target.studentId as string) || hintedStu || parsedStu;
        const date = (target.date as string) || parsedDate;
        const sess = (target.session as string) || parsedSess || 'Morning';
        const status = String(target.status || 'present').toLowerCase();

        const filtered = prev.attendance.filter(
          (a) =>
            !(
              a.tuition_id === tuitionId &&
              a.student_id === studentId &&
              a.attendance_date === date &&
              a.session === sess
            )
        );

        const hadPresentBefore = prev.attendance.some(
          (a) =>
            a.tuition_id === tuitionId &&
            a.student_id === studentId &&
            a.attendance_date === date &&
            a.status === 'present'
        );

        const nextAttendance =
          status === 'clear'
            ? filtered
            : [
                {
                  id: createUuid(),
                  tuition_id: tuitionId,
                  student_id: studentId,
                  attendance_date: date,
                  session: sess,
                  status: status as AttendanceStatus,
                  marked_at: nowIso,
                  notes: reason ? `Edited with Admin unlock (${reason.slice(0, 90)})` : 'Edited with Admin unlock',
                  is_auto_eod: false,
                },
                ...filtered,
              ];

        const hasPresentAfter = nextAttendance.some(
          (a) =>
            a.tuition_id === tuitionId &&
            a.student_id === studentId &&
            a.attendance_date === date &&
            a.status === 'present'
        );
        const starDelta = (hasPresentAfter ? 1 : 0) - (hadPresentBefore ? 1 : 0);

        return {
          ...prev,
          attendance: nextAttendance,
          eod_exclusions:
            status === 'clear'
              ? Array.from(new Set([...(prev.eod_exclusions ?? []), `${tuitionId}|${studentId}|${date}`]))
              : prev.eod_exclusions,
          students:
            starDelta !== 0
              ? prev.students.map((s) =>
                  s.id === studentId ? { ...s, stars_count: Math.max(0, s.stars_count + starDelta) } : s
                )
              : prev.students,
        };
      }

      if (recordType === 'homework_reopen') {
        const [parsedHwId, parsedStuId] = recordId.split('|');
        const homeworkId = (target.homeworkId as string) || parsedHwId;
        const studentId = (target.studentId as string) || hintedStu || parsedStuId;
        return {
          ...prev,
          homework_status: prev.homework_status.map((hs) =>
            hs.tuition_id === tuitionId &&
            hs.homework_id === homeworkId &&
            hs.student_id === studentId
              ? {
                  ...hs,
                  status: 'pending' as HomeworkStatusType,
                  tutor_feedback: reason
                    ? `Reopened by Super Admin (${reason.slice(0, 100)})`
                    : 'Reopened by Super Admin',
                  updated_at: nowIso,
                }
              : hs
          ),
        };
      }

      if (recordType === 'homework_review') {
        const [parsedHwId, parsedStuId] = recordId.split('|');
        const homeworkId = (target.homeworkId as string) || parsedHwId;
        const studentId = (target.studentId as string) || hintedStu || parsedStuId;
        const nextStatus = String(target.status || 'needs_revision') as HomeworkStatusType;
        const nextFeedback = String(target.tutorFeedback ?? '').trim() || reason || 'Updated review';
        const hwObj = prev.homework.find((h) => h.id === homeworkId);
        const existingHs = prev.homework_status.find(
          (hs) => hs.tuition_id === tuitionId && hs.homework_id === homeworkId && hs.student_id === studentId
        );
        const shouldAward = nextStatus === 'checked' && !(existingHs?.star_awarded ?? false);
        const awardAmount = shouldAward ? computeHomeworkApprovalStars(hwObj?.due_date, getTodayISO()) : 0;

        return {
          ...prev,
          homework_status: prev.homework_status.map((hs) =>
            hs.tuition_id === tuitionId &&
            hs.homework_id === homeworkId &&
            hs.student_id === studentId
              ? {
                  ...hs,
                  status: nextStatus,
                  tutor_feedback: nextFeedback,
                  star_awarded: nextStatus === 'checked' ? true : hs.star_awarded,
                  stars_awarded: shouldAward ? awardAmount : hs.stars_awarded,
                  updated_at: nowIso,
                }
              : hs
          ),
          students:
            shouldAward && awardAmount > 0
              ? prev.students.map((s) =>
                  s.id === studentId ? { ...s, stars_count: s.stars_count + awardAmount } : s
                )
              : prev.students,
        };
      }

      if (recordType === 'test_score') {
        const [parsedTestId, parsedStuId] = recordId.split('|');
        const testId = (target.testId as string) || parsedTestId;
        const studentId = (target.studentId as string) || hintedStu || parsedStuId;
        const marksObtained = Number(target.marksObtained) || 0;
        const remarks = String(target.remarks ?? '').trim();
        const tObj = prev.tests.find((t) => t.id === testId);
        const existingTs = prev.test_scores.find(
          (ts) => ts.test_id === testId && ts.student_id === studentId
        );
        const nextStars = computeTestScoreStars(marksObtained, tObj?.max_marks ?? 100);
        const delta = nextStars - (existingTs?.stars_awarded ?? 0);

        return {
          ...prev,
          test_scores: existingTs
            ? prev.test_scores.map((ts) =>
                ts.id === existingTs.id
                  ? { ...ts, marks_obtained: marksObtained, remarks, stars_awarded: nextStars }
                  : ts
              )
            : [
                {
                  id: createUuid(),
                  tuition_id: tuitionId,
                  test_id: testId,
                  student_id: studentId,
                  marks_obtained: marksObtained,
                  remarks,
                  stars_awarded: nextStars,
                  created_at: nowIso,
                },
                ...prev.test_scores,
              ],
          students:
            delta !== 0
              ? prev.students.map((s) =>
                  s.id === studentId ? { ...s, stars_count: Math.max(0, s.stars_count + delta) } : s
                )
              : prev.students,
        };
      }

      if (recordType === 'fee') {
        return {
          ...prev,
          fees: prev.fees.map((f) => {
            if (f.id !== recordId) return f;
            const nextPaid =
              target.amountPaid !== undefined ? Math.max(0, Number(target.amountPaid)) : f.amount_paid;
            const nextDue =
              target.amountDue !== undefined ? Math.max(0, Number(target.amountDue)) : f.amount_due;
            const nextMode =
              target.paymentMode === 'upi' || target.paymentMode === 'cash'
                ? (target.paymentMode as PaymentMode)
                : target.paymentMode === null
                  ? null
                  : f.payment_mode;
            const nextStatus =
              nextPaid === 0
                ? ('unpaid' as FeeStatus)
                : typeof target.status === 'string'
                  ? (target.status as FeeStatus)
                  : nextPaid >= nextDue
                    ? ('paid' as FeeStatus)
                    : ('partial' as FeeStatus);
            return {
              ...f,
              amount_paid: nextPaid,
              amount_due: nextDue,
              payment_mode: nextPaid === 0 ? null : nextMode,
              status: nextStatus,
              paid_at: nextPaid === 0 ? null : f.paid_at,
              receipt_number: nextPaid === 0 ? null : f.receipt_number,
            };
          }),
        };
      }

      if (recordType === 'fee_installment') {
        if (target.operation === 'delete_plan') {
          const planId = String(target.planId || recordId);
          return {
            ...prev,
            fee_plans: (prev.fee_plans ?? []).filter((p) => p.id !== planId),
            fee_installments: (prev.fee_installments ?? []).filter((fi) => fi.plan_id !== planId),
          };
        }
        return {
          ...prev,
          fee_installments: (prev.fee_installments ?? []).map((fi) => {
            if (fi.id !== recordId) return fi;
            const nextPaid =
              target.amountPaid !== undefined ? Math.max(0, Number(target.amountPaid)) : fi.amount_paid;
            return {
              ...fi,
              amount_paid: nextPaid,
              payment_mode:
                target.paymentMode === 'upi' || target.paymentMode === 'cash'
                  ? (target.paymentMode as PaymentMode)
                  : fi.payment_mode,
              status:
                nextPaid === 0
                  ? 'unpaid'
                  : typeof target.status === 'string'
                    ? (target.status as FeeStatus)
                    : fi.status,
            };
          }),
        };
      }

      if (recordType === 'certificate') {
        if (target.operation === 'delete') {
          return {
            ...prev,
            certificates: (prev.certificates ?? []).filter((c) => c.id !== recordId),
          };
        }
        return {
          ...prev,
          certificates: (prev.certificates ?? []).map((c) =>
            c.id === recordId
              ? {
                  ...c,
                  title:
                    typeof target.title === 'string' && target.title.trim() ? target.title.trim() : c.title,
                  category:
                    typeof target.category === 'string' && target.category.trim()
                      ? target.category.trim()
                      : c.category,
                  description:
                    typeof target.description === 'string' ? target.description.trim() : c.description,
                  issued_date:
                    typeof target.issuedDate === 'string' && target.issuedDate.trim()
                      ? target.issuedDate.trim()
                      : c.issued_date,
                }
              : c
          ),
        };
      }

      return prev;
    },
    []
  );

  const applyAdminCorrectionLocal = useCallback(
    (input: {
      request: CorrectionRequest;
      action: 'approve' | 'reject';
      mode?: 'unlock' | 'apply_now';
      adminNote?: string;
      overridePayload?: Record<string, unknown>;
    }) => {
      const { request: reqRow, action, mode = 'unlock', adminNote, overridePayload } = input;
      const nowIso = new Date().toISOString();
      const target = { ...reqRow.requested_value, ...(overridePayload ?? {}) };

      persistLocalDb((prev) => {
        const nextStatus =
          action === 'reject' ? 'rejected' : mode === 'apply_now' ? 'consumed' : 'approved';
        const nextCorrections = (prev.correction_requests ?? []).map((r) =>
          r.id === reqRow.id
            ? {
                ...r,
                status: nextStatus as CorrectionRequest['status'],
                reviewed_by: currentUser?.id ?? 'local-super-admin',
                admin_note: adminNote || null,
                reviewed_at: nowIso,
                ...(nextStatus === 'consumed' ? { consumed_at: nowIso } : {}),
              }
            : r
        );

        const baseNext: ClassoraDataset = { ...prev, correction_requests: nextCorrections };
        if (action === 'reject') return baseNext;
        if (mode === 'unlock' && reqRow.record_type !== 'homework_reopen') {
          // Leave record intact until tutor performs their 1-time edit on the unlocked card!
          return baseNext;
        }

        return applyRecordMutationToDataset(baseNext, {
          tuitionId: reqRow.tuition_id,
          recordType: reqRow.record_type,
          recordId: reqRow.record_id,
          studentId: reqRow.student_id,
          reason: reqRow.reason,
          payload: target,
          nowIso,
        });
      });
    },
    [applyRecordMutationToDataset, currentUser?.id, persistLocalDb]
  );

  const consumeUnlockedEdit = useCallback(
    async (input: {
      requestId?: string;
      recordType: CorrectionRequestRecordType;
      recordId: string;
      editPayload: Record<string, unknown>;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const res = await fetch('/api/corrections/consume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requestId: input.requestId,
          tuitionId: activeTuition.id,
          recordType: input.recordType,
          recordId: input.recordId,
          editPayload: input.editPayload,
        }),
      }).catch(() => null);

      const json = (await res?.json().catch(() => null)) as {
        ok?: boolean;
        consumedRequestId?: string | null;
        request?: CorrectionRequest | null;
        error?: string;
      } | null;

      if (!res?.ok || !json?.ok) {
        return { ok: false, error: json?.error || 'Could not apply unlocked edit.' };
      }

      const nowIso = new Date().toISOString();
      const applyToDataset = (prev: ClassoraDataset): ClassoraDataset => {
        const consumedId = json.request?.id || json.consumedRequestId || input.requestId;
        const matchedReq = (prev.correction_requests ?? []).find(
          (r) =>
            r.id === consumedId ||
            (r.tuition_id === activeTuition.id &&
              r.record_type === input.recordType &&
              r.record_id === input.recordId &&
              r.status === 'approved')
        );
        const nextReqs = (prev.correction_requests ?? []).map((r) =>
          (matchedReq && r.id === matchedReq.id) || (consumedId && r.id === consumedId)
            ? {
                ...r,
                ...(json.request ?? {}),
                status: 'consumed' as const,
                consumed_at: json.request?.consumed_at ?? nowIso,
              }
            : r
        );
        const mutated = applyRecordMutationToDataset(
          { ...prev, correction_requests: nextReqs },
          {
            tuitionId: activeTuition.id,
            recordType: input.recordType,
            recordId: input.recordId,
            studentId: matchedReq?.student_id ?? null,
            reason: matchedReq?.reason,
            payload: input.editPayload,
            nowIso,
          }
        );
        return mutated;
      };

      if (session.mode === 'supabase' && supabaseEnabled) {
        setSupabaseDb(applyToDataset);
      } else {
        persistLocalDb(applyToDataset);
      }

      return { ok: true };
    },
    [
      activeTuition,
      applyRecordMutationToDataset,
      persistLocalDb,
      session.mode,
      supabaseEnabled,
    ]
  );

  const createFeePlanWithInstallments = useCallback(
    async (input: {
      studentId: string;
      planName: string;
      totalAmount: number;
      discountAmount?: number;
      notes?: string;
      installments: Array<{ title: string; dueDate: string; amountDue: number }>;
    }): Promise<{ ok: boolean; plan?: FeePlan; error?: string; needsMigration?: boolean }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      if (!input.studentId || !input.planName.trim() || !input.installments.length) {
        return { ok: false, error: 'Student, package name, and at least 1 installment are required.' };
      }

      const nowIso = new Date().toISOString();
      const newPlan: FeePlan = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        student_id: input.studentId,
        plan_name: input.planName.trim(),
        total_amount: Math.max(0, Number(input.totalAmount) || 0),
        discount_amount: Math.max(0, Number(input.discountAmount) || 0),
        notes: (input.notes ?? '').trim(),
        created_at: nowIso,
      };

      const newInstRows: FeeInstallment[] = input.installments.map((row, idx) => ({
        id: createUuid(),
        tuition_id: activeTuition.id,
        plan_id: newPlan.id,
        student_id: input.studentId,
        installment_no: idx + 1,
        title: row.title.trim() || `Installment ${idx + 1}`,
        due_date: row.dueDate || getTodayISO(),
        amount_due: Math.max(0, Number(row.amountDue) || 0),
        amount_paid: 0,
        status: 'unpaid',
        payment_mode: null,
        utr_last4: null,
        payment_note: null,
        payment_proof_url: null,
        receipt_number: null,
        paid_at: null,
        created_at: nowIso,
      }));

      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return { ok: false, error: 'Supabase unavailable.' };

        const { data: savedPlanData, error: planErr } = await supabase
          .from('fee_plans')
          .insert({
            id: newPlan.id,
            tuition_id: newPlan.tuition_id,
            student_id: newPlan.student_id,
            plan_name: newPlan.plan_name,
            total_amount: newPlan.total_amount,
            discount_amount: newPlan.discount_amount,
            notes: newPlan.notes,
          })
          .select('*')
          .single();

        if (planErr) {
          const needsMigration = isMissingRelationOrColumnError(planErr);
          return {
            ok: false,
            needsMigration,
            error: needsMigration
              ? 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.'
              : planErr.message,
          };
        }

        const savedPlan = (savedPlanData as FeePlan) ?? newPlan;
        const { data: savedInstData, error: instErr } = await supabase
          .from('fee_installments')
          .insert(
            newInstRows.map((inst) => ({
              tuition_id: inst.tuition_id,
              plan_id: savedPlan.id,
              student_id: inst.student_id,
              installment_no: inst.installment_no,
              title: inst.title,
              due_date: inst.due_date,
              amount_due: inst.amount_due,
              amount_paid: 0,
              status: 'unpaid',
            }))
          )
          .select('*');

        if (instErr) {
          return { ok: false, error: instErr.message };
        }

        const savedInstallments = (savedInstData as FeeInstallment[]) ?? newInstRows;
        updateActiveDb((prev) => ({
          ...prev,
          fee_plans: [savedPlan, ...(prev.fee_plans ?? [])],
          fee_installments: [...(prev.fee_installments ?? []), ...savedInstallments],
        }));
        return { ok: true, plan: savedPlan };
      }

      updateActiveDb((prev) => ({
        ...prev,
        fee_plans: [newPlan, ...(prev.fee_plans ?? [])],
        fee_installments: [...(prev.fee_installments ?? []), ...newInstRows],
      }));
      return { ok: true, plan: newPlan };
    },
    [activeTuition, session.mode, supabaseEnabled, updateActiveDb]
  );

  const deleteFeePlan = useCallback(
    async (planId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const prevPlan = (feePlans ?? []).find((p) => p.id === planId);
      const prevInsts = (feeInstallments ?? []).filter((fi) => fi.plan_id === planId);
      if (
        prevInsts.some(
          (fi) =>
            Number(fi.amount_paid || 0) > 0 ||
            fi.status === 'paid' ||
            fi.status === 'partial' ||
            fi.status === 'verification_pending'
        )
      ) {
        return {
          ok: false,
          error:
            'This installment plan has recorded or submitted payments and is locked. Request Super Admin approval to remove it.',
        };
      }
      updateActiveDb((prev) => ({
        ...prev,
        fee_plans: (prev.fee_plans ?? []).filter((p) => p.id !== planId),
        fee_installments: (prev.fee_installments ?? []).filter((fi) => fi.plan_id !== planId),
      }));
      if (session.mode === 'supabase' && supabaseEnabled) {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) {
          updateActiveDb((prev) => ({
            ...prev,
            fee_plans: prevPlan ? [prevPlan, ...(prev.fee_plans ?? [])] : prev.fee_plans,
            fee_installments: [...(prev.fee_installments ?? []), ...prevInsts],
          }));
          return { ok: false, error: 'Supabase unavailable.' };
        }
        const { error } = await supabase
          .from('fee_plans')
          .delete()
          .eq('id', planId)
          .eq('tuition_id', activeTuition.id);
        if (error) {
          updateActiveDb((prev) => ({
            ...prev,
            fee_plans: prevPlan ? [prevPlan, ...(prev.fee_plans ?? [])] : prev.fee_plans,
            fee_installments: [...(prev.fee_installments ?? []), ...prevInsts],
          }));
          return { ok: false, error: error.message };
        }
      }
      return { ok: true };
    },
    [activeTuition, feePlans, feeInstallments, session.mode, supabaseEnabled, updateActiveDb]
  );

  const recordInstallmentPayment = useCallback(
    async (params: {
      installmentId: string;
      amountPaid: number;
      paymentMode: PaymentMode;
      utrLast4?: string;
      paymentNote?: string;
      paidAt?: string;
    }): Promise<FeeInstallment | null> => {
      if (!activeTuition) return null;
      const target = feeInstallments.find((fi) => fi.id === params.installmentId);
      if (!target) {
        toast.error('Installment record is no longer available.');
        return null;
      }
      if (target.status === 'paid') {
        toast.error('This installment is already marked Paid and locked. Contact Super Admin.');
        return null;
      }

      const nextStatus: FeeStatus =
        params.amountPaid >= Number(target.amount_due) ? 'paid' : 'partial';
      const paidIso = params.paidAt
        ? `${params.paidAt.slice(0, 10)}T12:00:00.000Z`
        : new Date().toISOString();
      const receipt =
        target.receipt_number || generateReceiptNumber(activeTuition.name.slice(0, 4));

      const updated: FeeInstallment = {
        ...target,
        amount_paid: params.amountPaid,
        status: nextStatus,
        payment_mode: params.paymentMode,
        utr_last4: params.paymentMode === 'upi' ? (params.utrLast4?.trim() || null) : null,
        payment_note: params.paymentNote?.trim() || null,
        receipt_number: receipt,
        paid_at: paidIso,
      };

      let committed = updated;
      const res = await runOptimisticSlice(
        'fee_installments',
        (list) => list.map((fi) => (fi.id === target.id ? updated : fi)),
        (list) => list.map((fi) => (fi.id === target.id ? target : fi)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('fee_installments')
            .update({
              amount_paid: updated.amount_paid,
              status: updated.status,
              payment_mode: updated.payment_mode,
              utr_last4: updated.utr_last4,
              payment_note: updated.payment_note,
              receipt_number: updated.receipt_number,
              paid_at: updated.paid_at,
            })
            .eq('id', target.id)
            .eq('tuition_id', activeTuition.id)
            .eq('status', target.status)
            .eq('amount_paid', target.amount_paid)
            .select('*')
            .maybeSingle();

          if (error) {
            toast.error(error.message || 'Could not update installment.');
            return { ok: false, error: error.message };
          }
          if (!data) {
            toast.error('This installment changed concurrently or is locked. Refreshed latest state.');
            return { ok: false, error: 'Concurrent installment update' };
          }
          committed = data as FeeInstallment;
          return {
            ok: true,
            reconcileList: (list) => list.map((fi) => (fi.id === target.id ? committed : fi)),
          };
        }
      );

      return res.ok ? committed : null;
    },
    [activeTuition, feeInstallments, runOptimisticSlice]
  );

  const switchInstallmentPaymentMode = useCallback(
    async (installmentId: string, mode: PaymentMode) => {
      if (!activeTuition) return;
      const target = feeInstallments.find((fi) => fi.id === installmentId);
      if (!target) return;
      if (Number(target.amount_paid || 0) > 0 || target.status === 'paid' || target.status === 'partial') {
        toast.error(
          'Installment payment mode is locked after receipt recording. Request Super Admin approval.'
        );
        return;
      }
      const res = await runOptimisticSlice(
        'fee_installments',
        (list) => list.map((fi) => (fi.id === installmentId ? { ...fi, payment_mode: mode } : fi)),
        (list) => list.map((fi) => (fi.id === installmentId ? target : fi)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('fee_installments')
            .update({ payment_mode: mode })
            .eq('id', installmentId)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
      if (!res.ok) toast.error(res.error || 'Could not update payment mode.');
    },
    [activeTuition, feeInstallments, runOptimisticSlice]
  );

  const submitParentInstallmentReport = useCallback(
    async (params: {
      installmentId: string;
      paymentMode: PaymentMode;
      utrLast4?: string;
      paymentNote?: string;
      paymentProofUrl?: string | null;
    }) => {
      if (!activeTuition) return;
      const target = feeInstallments.find((fi) => fi.id === params.installmentId);
      if (!target) return;
      const cleanUtr = params.utrLast4?.replace(/\D/g, '').slice(-4) || '';
      const safeProof = sanitizeSafeUrl(params.paymentProofUrl, {
        allowDataImage: true,
        allowRelative: true,
      });
      const patch = {
        status: 'verification_pending' as const,
        payment_mode: params.paymentMode,
        utr_last4: params.paymentMode === 'upi' ? (cleanUtr.length === 4 ? cleanUtr : null) : null,
        payment_note: stripControlChars(params.paymentNote) || null,
        payment_proof_url: safeProof || null,
      };
      const res = await runOptimisticSlice(
        'fee_installments',
        (list) => list.map((fi) => (fi.id === params.installmentId ? { ...fi, ...patch } : fi)),
        (list) => list.map((fi) => (fi.id === params.installmentId ? target : fi)),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('fee_installments')
            .update(patch)
            .eq('id', params.installmentId)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
      if (!res.ok) toast.error(res.error || 'Could not submit installment confirmation.');
    },
    [activeTuition, feeInstallments, runOptimisticSlice]
  );

  const createExpense = useCallback(
    async (input: {
      title: string;
      category: ExpenseCategory;
      amount: number;
      paymentMode: PaymentMode;
      expenseDate: string;
      notes?: string;
    }): Promise<{ ok: boolean; expense?: TuitionExpense; error?: string; needsMigration?: boolean }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const cleanDate = (input.expenseDate || getTodayISO()).slice(0, 10);
      const newExpense: TuitionExpense = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        title: input.title.trim(),
        category: input.category,
        amount: Math.max(0, Number(input.amount) || 0),
        payment_mode: input.paymentMode,
        expense_date: cleanDate,
        month_key: cleanDate.slice(0, 7),
        notes: (input.notes ?? '').trim(),
        created_by: currentUser?.id ?? null,
        created_at: new Date().toISOString(),
      };

      let committed = newExpense;
      const res = await runOptimisticSlice(
        'tuition_expenses',
        (list) => [newExpense, ...list],
        (list) => list.filter((e) => e.id !== newExpense.id),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('tuition_expenses')
            .insert({
              tuition_id: newExpense.tuition_id,
              title: newExpense.title,
              category: newExpense.category,
              amount: newExpense.amount,
              payment_mode: newExpense.payment_mode,
              expense_date: newExpense.expense_date,
              month_key: newExpense.month_key,
              notes: newExpense.notes,
              created_by: newExpense.created_by,
            })
            .select('*')
            .single();

          if (error) {
            const needsMigration = isMissingRelationOrColumnError(error);
            return {
              ok: false,
              needsMigration,
              error: needsMigration
                ? 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.'
                : error.message,
            };
          }
          committed = (data as TuitionExpense) ?? newExpense;
          return {
            ok: true,
            reconcileList: (list) => list.map((e) => (e.id === newExpense.id ? committed : e)),
          };
        }
      );

      return res.ok ? { ok: true, expense: committed } : res;
    },
    [activeTuition, currentUser?.id, runOptimisticSlice]
  );

  const deleteExpense = useCallback(
    async (expenseId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const existing = tuitionExpenses.find((e) => e.id === expenseId);
      return runOptimisticSlice(
        'tuition_expenses',
        (list) => list.filter((e) => e.id !== expenseId),
        (list) => (existing ? [existing, ...list] : list),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('tuition_expenses')
            .delete()
            .eq('id', expenseId)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
    },
    [activeTuition, tuitionExpenses, runOptimisticSlice]
  );

  const createTimetableSlot = useCallback(
    async (input: {
      level: string;
      subject: string;
      dayOfWeek: number;
      startTime: string;
      endTime: string;
      sessionLabel: string;
      teacherName?: string;
      roomOrMode?: string;
    }): Promise<{ ok: boolean; slot?: TimetableSlot; error?: string; needsMigration?: boolean }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const newSlot: TimetableSlot = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        level: input.level.trim() || 'All Levels',
        subject: input.subject.trim(),
        day_of_week: Math.max(0, Math.min(6, Number(input.dayOfWeek) || 0)),
        start_time: input.startTime.trim(),
        end_time: input.endTime.trim(),
        session_label: input.sessionLabel.trim() || 'Morning',
        teacher_name: (input.teacherName ?? '').trim(),
        room_or_mode: (input.roomOrMode ?? '').trim(),
        created_at: new Date().toISOString(),
      };

      const sortSlots = (list: TimetableSlot[]) =>
        [...list].sort((a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time));

      let committed = newSlot;
      const res = await runOptimisticSlice(
        'timetable_slots',
        (list) => sortSlots([...list, newSlot]),
        (list) => list.filter((s) => s.id !== newSlot.id),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('timetable_slots')
            .insert({
              tuition_id: newSlot.tuition_id,
              level: newSlot.level,
              subject: newSlot.subject,
              day_of_week: newSlot.day_of_week,
              start_time: newSlot.start_time,
              end_time: newSlot.end_time,
              session_label: newSlot.session_label,
              teacher_name: newSlot.teacher_name,
              room_or_mode: newSlot.room_or_mode,
            })
            .select('*')
            .single();

          if (error) {
            const needsMigration = isMissingRelationOrColumnError(error);
            return {
              ok: false,
              needsMigration,
              error: needsMigration
                ? 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.'
                : error.message,
            };
          }
          committed = (data as TimetableSlot) ?? newSlot;
          return {
            ok: true,
            reconcileList: (list) =>
              sortSlots(list.map((s) => (s.id === newSlot.id ? committed : s))),
          };
        }
      );

      return res.ok ? { ok: true, slot: committed } : res;
    },
    [activeTuition, runOptimisticSlice]
  );

  const deleteTimetableSlot = useCallback(
    async (slotId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const existing = timetableSlots.find((s) => s.id === slotId);
      return runOptimisticSlice(
        'timetable_slots',
        (list) => list.filter((s) => s.id !== slotId),
        (list) =>
          existing
            ? [...list, existing].sort(
                (a, b) => a.day_of_week - b.day_of_week || a.start_time.localeCompare(b.start_time)
              )
            : list,
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('timetable_slots')
            .delete()
            .eq('id', slotId)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
    },
    [activeTuition, timetableSlots, runOptimisticSlice]
  );

  const createScheduleUpdate = useCallback(
    async (input: {
      updateType: ScheduleUpdateType;
      title: string;
      level: string;
      subject?: string;
      eventDate: string;
      startTime?: string;
      endTime?: string;
      originalTime?: string;
      notes?: string;
      sendParentAlert?: boolean;
    }): Promise<{ ok: boolean; update?: ClassScheduleUpdate; error?: string; needsMigration?: boolean }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const newUpd: ClassScheduleUpdate = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        update_type: input.updateType,
        title: input.title.trim(),
        level: input.level.trim() || 'All Levels',
        subject: (input.subject ?? '').trim(),
        event_date: (input.eventDate || getTodayISO()).slice(0, 10),
        start_time: (input.startTime ?? '').trim(),
        end_time: (input.endTime ?? '').trim(),
        original_time: (input.originalTime ?? '').trim(),
        notes: (input.notes ?? '').trim(),
        created_at: new Date().toISOString(),
      };

      let savedUpd = newUpd;
      const res = await runOptimisticSlice(
        'schedule_updates',
        (list) => [...list, newUpd].sort((a, b) => a.event_date.localeCompare(b.event_date)),
        (list) => list.filter((u) => u.id !== newUpd.id),
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { data, error } = await supabase
            .from('class_schedule_updates')
            .insert({
              tuition_id: newUpd.tuition_id,
              update_type: newUpd.update_type,
              title: newUpd.title,
              level: newUpd.level,
              subject: newUpd.subject,
              event_date: newUpd.event_date,
              start_time: newUpd.start_time,
              end_time: newUpd.end_time,
              original_time: newUpd.original_time,
              notes: newUpd.notes,
            })
            .select('*')
            .single();

          if (error) {
            const needsMigration = isMissingRelationOrColumnError(error);
            return {
              ok: false,
              needsMigration,
              error: needsMigration
                ? 'Run SQL migration 012_holidays_vault_staff_installments_schedule.sql in Supabase first.'
                : error.message,
            };
          }
          savedUpd = (data as ClassScheduleUpdate) ?? newUpd;
          return {
            ok: true,
            reconcileList: (list) =>
              list
                .map((u) => (u.id === newUpd.id ? savedUpd : u))
                .sort((a, b) => a.event_date.localeCompare(b.event_date)),
          };
        }
      );

      if (!res.ok) return res;

      if (input.sendParentAlert) {
        const matchedParents =
          newUpd.level === 'All Levels'
            ? tuitionParents
            : tuitionParents.filter((par) =>
                students.some(
                  (s) => s.is_active && s.parent_id === par.id && s.level === newUpd.level
                )
              );
        const parentIds = Array.from(new Set(matchedParents.map((p) => p.id)));
        if (parentIds.length > 0) {
          const typeLabel =
            newUpd.update_type === 'extra_class'
              ? 'Extra Class Scheduled'
              : newUpd.update_type === 'rescheduled'
                ? 'Class Rescheduled'
                : 'Class Cancelled';
          await sendPortalMessage({
            parentIds,
            title: `${typeLabel}: ${newUpd.title}`,
            body: `${newUpd.level}${newUpd.subject ? ` (${newUpd.subject})` : ''} on ${newUpd.event_date}${
              newUpd.start_time ? ` at ${newUpd.start_time}${newUpd.end_time ? `–${newUpd.end_time}` : ''}` : ''
            }.${newUpd.notes ? ` ${newUpd.notes}` : ''}`,
            isImportant: true,
          });
        }
      }

      return { ok: true, update: savedUpd };
    },
    [activeTuition, runOptimisticSlice, sendPortalMessage, students, tuitionParents]
  );

  const deleteScheduleUpdate = useCallback(
    async (updateId: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      const existing = scheduleUpdates.find((u) => u.id === updateId);
      return runOptimisticSlice(
        'schedule_updates',
        (list) => list.filter((u) => u.id !== updateId),
        (list) =>
          existing
            ? [...list, existing].sort((a, b) => a.event_date.localeCompare(b.event_date))
            : list,
        async () => {
          const supabase = getSupabaseBrowserClient();
          if (!supabase) return { ok: false, error: 'Supabase unavailable.' };
          const { error } = await supabase
            .from('class_schedule_updates')
            .delete()
            .eq('id', updateId)
            .eq('tuition_id', activeTuition.id);
          return error ? { ok: false, error: error.message } : { ok: true };
        }
      );
    },
    [activeTuition, scheduleUpdates, runOptimisticSlice]
  );

  const createStaffMember = useCallback(
    async (input: {
      mode: 'direct_account' | 'invite_link';
      fullName: string;
      email: string;
      phone?: string;
      password?: string;
      staffTitle: string;
      permissions: StaffPermissions;
    }): Promise<{
      ok: boolean;
      profile?: Profile;
      invite?: StaffInvite;
      error?: string;
      needsMigration?: boolean;
    }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      if (session.mode === 'supabase' && supabaseEnabled) {
        const res = await fetch('/api/tutor/staff', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          profile?: Profile;
          invite?: StaffInvite;
          error?: string;
          needsMigration?: boolean;
        } | null;

        if (!res.ok || !json?.ok) {
          return {
            ok: false,
            error: json?.error || 'Could not add co-teacher.',
            needsMigration: json?.needsMigration,
          };
        }
        if (json.profile) {
          updateActiveDb((prev) => ({
            ...prev,
            profiles: [...prev.profiles, json.profile as Profile],
          }));
        }
        if (json.invite) {
          updateActiveDb((prev) => ({
            ...prev,
            staff_invites: [json.invite as StaffInvite, ...(prev.staff_invites ?? [])],
          }));
        }
        return { ok: true, profile: json.profile, invite: json.invite };
      }

      if (input.mode === 'invite_link') {
        const inv: StaffInvite = {
          id: createUuid(),
          tuition_id: activeTuition.id,
          email: input.email.trim().toLowerCase(),
          full_name: input.fullName.trim(),
          staff_title: input.staffTitle.trim() || 'Co-Teacher',
          permissions: input.permissions,
          invite_token: `STF-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
          accepted_by: null,
          accepted_at: null,
          is_revoked: false,
          created_by: currentUser?.id ?? null,
          created_at: new Date().toISOString(),
        };
        updateActiveDb((prev) => ({
          ...prev,
          staff_invites: [inv, ...(prev.staff_invites ?? [])],
        }));
        return { ok: true, invite: inv };
      }

      const newProf: Profile = {
        id: createUuid(),
        tuition_id: activeTuition.id,
        role: 'tutor',
        full_name: input.fullName.trim(),
        phone: (input.phone ?? '').trim(),
        email: input.email.trim().toLowerCase(),
        avatar_url: '',
        is_staff: true,
        staff_title: input.staffTitle.trim() || 'Co-Teacher',
        staff_active: true,
        staff_permissions: input.permissions,
        created_at: new Date().toISOString(),
      };
      updateActiveDb((prev) => ({
        ...prev,
        profiles: [...prev.profiles, newProf],
      }));
      return { ok: true, profile: newProf };
    },
    [activeTuition, currentUser?.id, session.mode, supabaseEnabled, updateActiveDb]
  );

  const updateStaffMember = useCallback(
    async (input: {
      staffId: string;
      staffTitle?: string;
      staffActive?: boolean;
      permissions?: StaffPermissions;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      let prevStaffSnap: Profile | null = null;
      updateActiveDb((prev) => {
        prevStaffSnap = prev.profiles.find((p) => p.id === input.staffId) ?? null;
        return {
          ...prev,
          profiles: prev.profiles.map((p) =>
            p.id === input.staffId
              ? {
                  ...p,
                  staff_title: input.staffTitle ?? p.staff_title,
                  staff_active: input.staffActive ?? p.staff_active,
                  staff_permissions: input.permissions ?? p.staff_permissions,
                }
              : p
          ),
        };
      });
      if (session.mode === 'supabase' && supabaseEnabled) {
        const res = await fetch('/api/tutor/staff', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          profile?: Profile;
          error?: string;
        } | null;
        if (!res.ok || !json?.ok) {
          if (prevStaffSnap) {
            updateActiveDb((prev) => ({
              ...prev,
              profiles: prev.profiles.map((p) =>
                p.id === input.staffId ? prevStaffSnap! : p
              ),
            }));
          }
          return { ok: false, error: json?.error || 'Could not update staff access.' };
        }
      }
      return { ok: true };
    },
    [activeTuition, session.mode, supabaseEnabled, updateActiveDb]
  );

  const removeStaffOrInvite = useCallback(
    async (params: {
      staffId?: string;
      inviteId?: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      if (!activeTuition) return { ok: false, error: 'No active workspace.' };
      let prevStaffSnap: Profile | null = null;
      let prevInviteSnap: StaffInvite | null = null;
      updateActiveDb((prev) => {
        prevStaffSnap = params.staffId
          ? prev.profiles.find((p) => p.id === params.staffId) ?? null
          : null;
        prevInviteSnap = params.inviteId
          ? (prev.staff_invites ?? []).find((inv) => inv.id === params.inviteId) ?? null
          : null;
        return {
          ...prev,
          profiles: params.staffId
            ? prev.profiles.filter((p) => p.id !== params.staffId)
            : prev.profiles,
          staff_invites: params.inviteId
            ? (prev.staff_invites ?? []).filter((inv) => inv.id !== params.inviteId)
            : prev.staff_invites,
        };
      });
      if (session.mode === 'supabase' && supabaseEnabled) {
        const q = params.inviteId
          ? `inviteId=${encodeURIComponent(params.inviteId)}`
          : `staffId=${encodeURIComponent(params.staffId ?? '')}`;
        const res = await fetch(`/api/tutor/staff?${q}`, { method: 'DELETE' });
        const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!res.ok || !json?.ok) {
          updateActiveDb((prev) => ({
            ...prev,
            profiles: prevStaffSnap ? [...prev.profiles, prevStaffSnap] : prev.profiles,
            staff_invites: prevInviteSnap
              ? [prevInviteSnap, ...(prev.staff_invites ?? [])]
              : prev.staff_invites,
          }));
          return { ok: false, error: json?.error || 'Could not remove access.' };
        }
      }
      return { ok: true };
    },
    [activeTuition, session.mode, supabaseEnabled, updateActiveDb]
  );

  const getDatasetForStudentPortal = useCallback(
    (tuitionId: string): ClassoraDataset => {
      if (localDb.tuitions.some((t) => t.id === tuitionId)) return localDb;
      return emptyDataset();
    },
    [localDb]
  );

  const value: DataContextValue = {
    ready,
    mode: session.mode,
    supabaseEnabled,
    currentUser,
    activeTuition,
    allTuitions,
    allProfiles,
    allStudentsCountByTuition,
    allFeesSummaryByTuition,
    allInquiriesCountByTuition,
    students,
    attendance,
    homework,
    homeworkStatus,
    fees,
    tests,
    testScores,
    quizzes,
    quizAttempts,
    certificates,
    inquiries,
    portalMessages,
    holidays,
    studyMaterials,
    feePlans,
    feeInstallments,
    tuitionExpenses,
    timetableSlots,
    scheduleUpdates,
    staffMembers,
    staffInvites,
    parentResetRequests,
    correctionRequests,
    canAccess,
    submitCorrectionRequest,
    applyAdminCorrectionLocal,
    consumeUnlockedEdit,
    refreshCorrectionRequests,
    tuitionParents,
    parentChildren,
    activeChild,
    setActiveChildId,
    refreshWorkspace,
    adminMfaVerified,
    completeAdminMfa,
    logout,
    checkSlugAvailable,
    registerTutorWorkspace,
    loginAccount,
    registerParentAccount,
    createOrLinkParentForTutor,
    resetParentPasscodeForTutor,
    updateAccountPassword,
    completeSessionWithTokens,
    updateParentCustomPasscode,
    requestParentPasscodeReset,
    dismissParentResetRequest,
    updateTuitionSettings,
    addStudent,
    updateStudent,
    removeStudentFromClass,
    removeStudentsFromClass,
    removeParentFromClass,
    shareStudentLoginToParent,
    linkStudentToParentAccount,
    updateParentPhoneAndRelink,
    linkChildWithStudentCode,
    unlinkWrongChildFromParent,
    markAttendance,
    clearAttendance,
    markAllRegularsPresent,
    remindedFeeIdsToday,
    markFeeReminded,
    getStudentArrearsBreakdown,
    createHomework,
    updateHomework,
    updateHomeworkStatus,
    createCertificate,
    updateCertificate,
    deleteCertificate,
    generateMonthlyFees,
    recordFeePayment,
    switchFeePaymentMode,
    submitParentFeeReport,
    createTest,
    updateTest,
    upsertTestScore,
    createQuiz,
    updateQuiz,
    toggleQuizActive,
    startQuizAttemptLocal,
    saveQuizAnswerLocal,
    finishQuizAttemptLocal,
    recordQuizAttempt,
    submitPublicInquiry,
    updateInquiryStatus,
    convertInquiryToStudent,
    sendPortalMessage,
    markPortalMessagesRead,
    adminUpdateTuition,
    adminDeleteTuition,
    getPublicTuitionBySlug,
    getPublicTuitionByInviteCode,
    uploadMediaFile,
    getDatasetForStudentPortal,
    createHoliday,
    deleteHoliday,
    createStudyMaterial,
    updateStudyMaterial,
    toggleStudyMaterialPin,
    deleteStudyMaterial,
    checkInStudentByQr,
    createFeePlanWithInstallments,
    deleteFeePlan,
    recordInstallmentPayment,
    switchInstallmentPaymentMode,
    submitParentInstallmentReport,
    createExpense,
    deleteExpense,
    createTimetableSlot,
    deleteTimetableSlot,
    createScheduleUpdate,
    deleteScheduleUpdate,
    createStaffMember,
    updateStaffMember,
    removeStaffOrInvite,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useClassora() {
  const ctx = useContext(DataContext);
  if (!ctx) {
    throw new Error('useClassora must be used inside DataProvider');
  }
  return ctx;
}
