'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BellRing,
  Building2,
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  Eye,
  FileDown,
  HardDrive,
  Inbox,
  IndianRupee,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { AdminLoginGate } from '@/components/auth/AdminLoginGate';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { PortalHandwritingWelcome } from '@/components/portal/PortalHandwritingWelcome';
import { ChangePasswordCard } from '@/components/settings/ChangePasswordCard';
import { ExpandableSearch } from '@/components/ui/ExpandableSearch';
import { PortalWorkspaceSkeleton, SkeletonHandoff } from '@/components/ui/SkeletonHandoff';
import { DeleteHoldButton } from '@/components/ui/DeleteHoldButton';
import { useTheme } from '@/components/providers/ThemeProvider';
import { Counter, SpotlightCard } from '@/components/reactbits';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import {
  downloadAdminPlatformReportPDF,
  downloadAdminTenantAuditPDF,
} from '@/lib/pdf-generator';
import { sanitizePhoneInput } from '@/lib/phone';
import { escapeCsvFormulaCell } from '@/lib/sanitize';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { formatINR, getTodayISO } from '@/lib/upi';
import { ContactMessage, CorrectionRequest, PlanTier, SecurityAuditLog, Tuition } from '@/types/database';

const PLAN_PRICES: Record<PlanTier, number> = {
  free: 0,
  pro: 399,
  center: 999,
};

const SUSPEND_REASON_PRESETS = [
  'Plan / Trial Renewal Overdue',
  'Identity & Class Verification Pending',
  'Policy / Spam Review',
  'Requested Pause by Institute Owner',
];

function escapeCsvCell(val: string | number | boolean): string {
  return escapeCsvFormulaCell(val);
}

export default function SuperAdminPage() {
  const { theme } = useTheme();
  const {
    ready,
    mode,
    supabaseEnabled,
    currentUser,
    adminMfaVerified,
    completeAdminMfa,
    allTuitions,
    allProfiles,
    allStudentsCountByTuition,
    allFeesSummaryByTuition,
    allInquiriesCountByTuition,
    loginAccount,
    logout,
    adminUpdateTuition,
    adminDeleteTuition,
    applyAdminCorrectionLocal,
  } = useClassora();

  // Feature 1: Search, Filters & Sort
  const [searchQuery, setSearchQuery] = useState('');
  const [planFilter, setPlanFilter] = useState<'all' | PlanTier>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [focusFilter, setFocusFilter] = useState<'all' | 'near_limit' | 'missing_upi'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'most_students' | 'name'>('newest');

  // Feature 4: Tenant Inspector & Custom Quota Drawer
  const [inspectTuitionId, setInspectTuitionId] = useState<string | null>(null);
  const [customLimitInput, setCustomLimitInput] = useState('20');
  const [customTierInput, setCustomTierInput] = useState<PlanTier>('free');

  // Suspend Workflow Modal
  const [suspendTarget, setSuspendTarget] = useState<Tuition | null>(null);
  const [suspendReason, setSuspendReason] = useState(SUSPEND_REASON_PRESETS[0]);
  const [suspendStrict, setSuspendStrict] = useState(false);

  // Feature 6: Safe Delete Test Class Confirmation Modal
  const [deleteTarget, setDeleteTarget] = useState<Tuition | null>(null);
  const [deleteSlugConfirm, setDeleteSlugConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Feature 7: Platform Contact Us Inbox
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([]);
  const [loadingInbox, setLoadingInbox] = useState(false);

  useEffect(() => {
    if (mode !== 'supabase' || currentUser?.role !== 'super_admin' || !adminMfaVerified) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    let active = true;
    setLoadingInbox(true);
    supabase
      .from('contact_messages')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40)
      .then(({ data, error }) => {
        if (!active) return;
        setLoadingInbox(false);
        if (!error && Array.isArray(data)) {
          setContactMessages(data as ContactMessage[]);
        }
      });
    return () => {
      active = false;
    };
  }, [mode, currentUser?.role, adminMfaVerified]);

  const [storageStats, setStorageStats] = useState<{
    provider: string;
    quotaBytes: number;
    dbQuotaBytes: number;
    egressQuotaBytes: number;
    usedBytes: number;
    totalFiles: number;
    buckets: Array<{ bucketId: string; fileCount: number; bytes: number }>;
  } | null>(null);
  const [loadingStorage, setLoadingStorage] = useState(false);

  // Feature 8: Real-Time System Health & Incident Alerts
  const [incidentAlerts, setIncidentAlerts] = useState<
    Array<{
      id: string;
      severity: 'warning' | 'error' | 'critical';
      source: string;
      route: string;
      message: string;
      occurrences: number;
      resolved: boolean;
      last_seen_at: string;
    }>
  >([]);
  const [alertChannels, setAlertChannels] = useState<{
    emailConfigured: boolean;
    pushConfigured: boolean;
    webhookConfigured: boolean;
    cronSecretConfigured: boolean;
    serviceRoleConfigured: boolean;
  } | null>(null);
  const [loadingAlerts, setLoadingAlerts] = useState(false);
  const [sendingTestAlert, setSendingTestAlert] = useState(false);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditLog[]>([]);
  const [loadingAuditLogs, setLoadingAuditLogs] = useState(false);
  const [auditFilter, setAuditFilter] = useState<'all' | 'logins' | 'failed' | 'forgot' | 'resets'>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [correctionQueue, setCorrectionQueue] = useState<CorrectionRequest[]>([]);
  const [loadingCorrections, setLoadingCorrections] = useState(false);
  const [correctionFilter, setCorrectionFilter] = useState<'pending' | 'all'>('pending');
  const [busyCorrectionId, setBusyCorrectionId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<CorrectionRequest | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  const loadCorrectionQueue = React.useCallback(async () => {
    if (currentUser?.role !== 'super_admin' || !adminMfaVerified) return;
    setLoadingCorrections(true);
    try {
      const res = await fetch('/api/admin/corrections', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        requests?: CorrectionRequest[];
      } | null;
      if (res.ok && data?.ok && Array.isArray(data.requests)) {
        setCorrectionQueue(data.requests);
      }
    } finally {
      setLoadingCorrections(false);
    }
  }, [currentUser?.role, adminMfaVerified]);

  const loadAuditLogs = React.useCallback(async () => {
    if (currentUser?.role !== 'super_admin' || !adminMfaVerified) return;
    setLoadingAuditLogs(true);
    try {
      const res = await fetch('/api/admin/audit-logs', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        logs?: SecurityAuditLog[];
      } | null;
      if (res.ok && data?.ok && Array.isArray(data.logs)) {
        setAuditLogs(data.logs);
      }
    } finally {
      setLoadingAuditLogs(false);
    }
  }, [currentUser?.role, adminMfaVerified]);

  const loadIncidentAlerts = React.useCallback(async () => {
    if (currentUser?.role !== 'super_admin' || !adminMfaVerified) return;
    setLoadingAlerts(true);
    try {
      const res = await fetch('/api/admin/alerts', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        channels?: typeof alertChannels;
        alerts?: typeof incidentAlerts;
      } | null;
      if (res.ok && data?.ok) {
        if (data.channels) setAlertChannels(data.channels);
        if (Array.isArray(data.alerts)) setIncidentAlerts(data.alerts);
      }
    } finally {
      setLoadingAlerts(false);
    }
  }, [currentUser?.role, adminMfaVerified]);

  const handleResolveAlert = async (alertId: string) => {
    setIncidentAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, resolved: true } : a))
    );
    const res = await fetch('/api/admin/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'resolve', alertId }),
    }).catch(() => null);
    if (res?.ok) {
      toast.success('Incident marked resolved.');
    }
  };

  const handleSendTestAlert = async () => {
    setSendingTestAlert(true);
    try {
      const res = await fetch('/api/admin/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send_test_alert' }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        result?: {
          channels?: { email?: boolean; push?: number; webhook?: boolean };
        };
      } | null;
      if (res.ok && data?.ok) {
        const ch = data.result?.channels;
        toast.success(
          `Test alert triggered (Email: ${ch?.email ? 'Sent' : 'Not configured'}, Push: ${ch?.push ?? 0})`
        );
        await loadIncidentAlerts();
      } else {
        toast.error('Could not trigger test alert.');
      }
    } finally {
      setSendingTestAlert(false);
    }
  };

  const lastStorageFetchRef = React.useRef<number>(0);

  const loadStorageStats = React.useCallback(async (forceRefresh?: unknown) => {
    if (currentUser?.role !== 'super_admin' || !adminMfaVerified) return;
    const isForced = Boolean(forceRefresh);
    if (
      !isForced &&
      lastStorageFetchRef.current > 0 &&
      Date.now() - lastStorageFetchRef.current < 60_000
    ) {
      return;
    }
    setLoadingStorage(true);
    try {
      const res = await fetch('/api/admin/storage', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        provider?: string;
        quotaBytes?: number;
        dbQuotaBytes?: number;
        egressQuotaBytes?: number;
        usedBytes?: number;
        totalFiles?: number;
        buckets?: Array<{ bucketId: string; fileCount: number; bytes: number }>;
      } | null;
      if (res.ok && data?.ok) {
        lastStorageFetchRef.current = Date.now();
        setStorageStats({
          provider: data.provider ?? 'Supabase Storage (Vercel Hosting)',
          quotaBytes: data.quotaBytes ?? 1024 * 1024 * 1024,
          dbQuotaBytes: data.dbQuotaBytes ?? 500 * 1024 * 1024,
          egressQuotaBytes: data.egressQuotaBytes ?? 5 * 1024 * 1024 * 1024,
          usedBytes: data.usedBytes ?? 0,
          totalFiles: data.totalFiles ?? 0,
          buckets: data.buckets ?? [],
        });
      }
    } finally {
      setLoadingStorage(false);
    }
  }, [currentUser?.role, adminMfaVerified]);

  useEffect(() => {
    loadStorageStats();
    loadIncidentAlerts();
    loadAuditLogs();
    loadCorrectionQueue();
  }, [loadStorageStats, loadIncidentAlerts, loadAuditLogs, loadCorrectionQueue, mode]);

  const handleAdminCorrectionAction = async (
    reqRow: CorrectionRequest,
    action: 'approve' | 'reject',
    adminNote?: string,
    modeOverride: 'unlock' | 'apply_now' = 'unlock'
  ) => {
    setBusyCorrectionId(reqRow.id);
    try {
      const res = await fetch('/api/admin/corrections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          requestId: reqRow.id,
          ...(action === 'approve' ? { mode: modeOverride } : {}),
          ...(adminNote ? { adminNote } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        mode?: 'local' | 'supabase';
        request?: CorrectionRequest;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        toast.error(json?.error || 'Could not process correction request.');
        return;
      }

      if (json.mode === 'local') {
        applyAdminCorrectionLocal({
          request: reqRow,
          action,
          mode: modeOverride,
          adminNote,
        });
      }

      const nextStatus: CorrectionRequest['status'] =
        action === 'reject' ? 'rejected' : modeOverride === 'apply_now' ? 'consumed' : 'approved';
      setCorrectionQueue((prev) =>
        prev.map((r) =>
          r.id === reqRow.id
            ? {
                ...r,
                status: nextStatus,
                admin_note: adminNote || null,
                reviewed_at: new Date().toISOString(),
              }
            : r
        )
      );
      toast.success(
        action === 'reject'
          ? `Rejected request for ${reqRow.summary_title}.`
          : modeOverride === 'apply_now'
            ? `Applied & relocked ${reqRow.summary_title}!`
            : reqRow.record_type === 'homework_reopen'
              ? `Reopened homework for ${reqRow.student_name} (1 resubmission allowed)!`
              : `Granted 1-time edit permission for ${reqRow.summary_title} — only that card is now unlocked!`
      );
      void loadAuditLogs();
    } finally {
      setBusyCorrectionId(null);
    }
  };

  const auditSummary = useMemo(() => {
    const forgotCount = auditLogs.filter(
      (l) => l.event_type === 'parent_forgot_passcode_request'
    ).length;
    const failedCount = auditLogs.filter(
      (l) =>
        l.severity === 'alert' ||
        l.event_type.includes('failed') ||
        l.event_type.includes('expired') ||
        l.event_type.includes('mismatch')
    ).length;
    const passcodeChanges = auditLogs.filter(
      (l) => l.event_type.includes('passcode') || l.event_type.includes('passkey')
    ).length;
    return { total: auditLogs.length, forgotCount, failedCount, passcodeChanges };
  }, [auditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((entry) => {
      if (auditFilter === 'logins') {
        if (
          !entry.event_type.includes('login_success') &&
          !entry.event_type.includes('passkey_login')
        ) {
          return false;
        }
      } else if (auditFilter === 'failed') {
        if (
          entry.severity !== 'alert' &&
          !entry.event_type.includes('failed') &&
          !entry.event_type.includes('expired') &&
          !entry.event_type.includes('mismatch')
        ) {
          return false;
        }
      } else if (auditFilter === 'forgot') {
        if (entry.event_type !== 'parent_forgot_passcode_request') return false;
      } else if (auditFilter === 'resets') {
        if (
          !entry.event_type.includes('passcode') &&
          !entry.event_type.includes('passkey')
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        entry.event_type.toLowerCase().includes(q) ||
        entry.actor_name.toLowerCase().includes(q) ||
        entry.actor_identifier.toLowerCase().includes(q) ||
        entry.actor_role.toLowerCase().includes(q) ||
        entry.tuition_name.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q) ||
        entry.ip_address.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditFilter, auditSearch]);

  const handleExportAuditLogsCsv = () => {
    const headers = [
      'Timestamp_IST',
      'Event',
      'Severity',
      'Role',
      'Name',
      'Identifier',
      'Portal',
      'Tuition',
      'Details',
      'IP_Address',
    ];
    const rows = filteredAuditLogs.map((l) => [
      escapeCsvCell(
        new Date(l.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })
      ),
      escapeCsvCell(l.event_type),
      escapeCsvCell(l.severity),
      escapeCsvCell(l.actor_role),
      escapeCsvCell(l.actor_name),
      escapeCsvCell(l.actor_identifier),
      escapeCsvCell(l.portal),
      escapeCsvCell(l.tuition_name),
      escapeCsvCell(l.details),
      escapeCsvCell(l.ip_address),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `batchflow_security_audit_logs_${getTodayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredAuditLogs.length} security audit records.`);
  };

  const handleUpdateContactStatus = async (
    msgId: string,
    status: ContactMessage['status']
  ) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    let prevStatus: ContactMessage['status'] | undefined;
    setContactMessages((prev) =>
      prev.map((m) => {
        if (m.id === msgId) {
          prevStatus = m.status;
          return { ...m, status };
        }
        return m;
      })
    );
    const { error } = await supabase
      .from('contact_messages')
      .update({ status })
      .eq('id', msgId);
    if (error) {
      if (prevStatus !== undefined) {
        setContactMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, status: prevStatus! } : m))
        );
      }
      toast.error('Could not update message status.');
      return;
    }
    toast.success(`Inquiry marked ${status}.`);
  };

  const ownerByTuition = useMemo(() => {
    const map: Record<
      string,
      { full_name: string; email: string; phone: string }
    > = {};
    for (const p of allProfiles) {
      if (p.role === 'tutor' && p.tuition_id && !map[p.tuition_id]) {
        map[p.tuition_id] = {
          full_name: p.full_name,
          email: p.email,
          phone: p.phone,
        };
      }
    }
    return map;
  }, [allProfiles]);

  const metrics = useMemo(() => {
    let activeCount = 0;
    let suspendedCount = 0;
    let totalStudents = 0;
    let estimatedMrr = 0;
    let upiConfiguredCount = 0;
    let nearLimitCount = 0;
    let totalPlatformFeeVolume = 0;

    const categoryMap: Record<string, number> = {};
    const planMap: Record<PlanTier, number> = { free: 0, pro: 0, center: 0 };

    for (const t of allTuitions) {
      if (t.is_active) {
        activeCount += 1;
        estimatedMrr += PLAN_PRICES[t.plan_tier] ?? 0;
      } else {
        suspendedCount += 1;
      }

      const stuCount = allStudentsCountByTuition[t.id] ?? 0;
      totalStudents += stuCount;
      if (t.max_students > 0 && stuCount / t.max_students >= 0.8) {
        nearLimitCount += 1;
      }
      if (t.upi_id?.trim()) {
        upiConfiguredCount += 1;
      }
      const feeSummary = allFeesSummaryByTuition[t.id];
      if (feeSummary) {
        totalPlatformFeeVolume += feeSummary.collectedUpi + feeSummary.collectedCash;
      }

      planMap[t.plan_tier] = (planMap[t.plan_tier] ?? 0) + 1;
      const catLabel = t.category.replace(/_/g, ' ');
      categoryMap[catLabel] = (categoryMap[catLabel] ?? 0) + 1;
    }

    const planChartData = [
      { name: 'Free (₹0)', count: planMap.free },
      { name: 'Pro (₹399)', count: planMap.pro },
      { name: 'Center (₹999)', count: planMap.center },
    ];

    const categoryChartData = Object.entries(categoryMap).map(([name, count]) => ({
      name: name.replace(/\b\w/g, (c) => c.toUpperCase()),
      count,
    }));

    return {
      activeCount,
      suspendedCount,
      totalStudents,
      estimatedMrr,
      upiConfiguredCount,
      nearLimitCount,
      totalPlatformFeeVolume,
      planChartData,
      categoryChartData,
    };
  }, [allTuitions, allStudentsCountByTuition, allFeesSummaryByTuition]);

  const filteredTuitions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTuitions
      .filter((t) => {
        if (planFilter !== 'all' && t.plan_tier !== planFilter) return false;
        if (statusFilter === 'active' && !t.is_active) return false;
        if (statusFilter === 'suspended' && t.is_active) return false;

        const stuCount = allStudentsCountByTuition[t.id] ?? 0;
        if (focusFilter === 'near_limit' && !(t.max_students > 0 && stuCount / t.max_students >= 0.8)) {
          return false;
        }
        if (focusFilter === 'missing_upi' && Boolean(t.upi_id?.trim())) {
          return false;
        }

        if (!q) return true;
        const owner = ownerByTuition[t.id];
        return (
          t.name.toLowerCase().includes(q) ||
          t.slug.toLowerCase().includes(q) ||
          t.invite_code.toLowerCase().includes(q) ||
          t.phone.toLowerCase().includes(q) ||
          Boolean(owner?.full_name.toLowerCase().includes(q)) ||
          Boolean(owner?.email.toLowerCase().includes(q)) ||
          Boolean(owner?.phone.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'most_students') {
          return (allStudentsCountByTuition[b.id] ?? 0) - (allStudentsCountByTuition[a.id] ?? 0);
        }
        if (sortBy === 'name') {
          return a.name.localeCompare(b.name);
        }
        return (b.created_at || '').localeCompare(a.created_at || '');
      });
  }, [
    allTuitions,
    searchQuery,
    planFilter,
    statusFilter,
    focusFilter,
    sortBy,
    allStudentsCountByTuition,
    ownerByTuition,
  ]);

  const inspectTuition = useMemo(
    () => allTuitions.find((t) => t.id === inspectTuitionId) ?? null,
    [allTuitions, inspectTuitionId]
  );

  const openInspector = (t: Tuition) => {
    setInspectTuitionId(t.id);
    setCustomTierInput(t.plan_tier);
    setCustomLimitInput(String(t.max_students));
  };

  const openSuspendModal = (t: Tuition) => {
    setSuspendTarget(t);
    setSuspendReason(t.suspension_reason?.trim() || SUSPEND_REASON_PRESETS[0]);
    setSuspendStrict(Boolean(t.suspended_strict));
  };

  const handleConfirmSuspend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!suspendTarget) return;
    await adminUpdateTuition(suspendTarget.id, {
      is_active: false,
      suspension_reason: suspendReason.trim() || 'Paused by BatchFlow Admin',
      suspended_strict: suspendStrict,
    });
    toast.success(
      `${suspendTarget.name} suspended (${
        suspendStrict ? 'Strict Lock' : 'Standard Pause — Parent Receipts Safe'
      }).`
    );
    setSuspendTarget(null);
  };

  const handleReactivate = async (t: Tuition) => {
    await adminUpdateTuition(t.id, {
      is_active: true,
      suspension_reason: '',
      suspended_strict: false,
    });
    toast.success(`${t.name} reactivated cleanly!`);
  };

  const handleSaveCustomQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectTuition) return;
    const parsedMax = Math.max(1, Number(customLimitInput) || 20);
    await adminUpdateTuition(inspectTuition.id, {
      plan_tier: customTierInput,
      max_students: parsedMax,
    });
    toast.success(
      `Updated ${inspectTuition.name} to ${customTierInput.toUpperCase()} (${parsedMax} max students)`
    );
  };

  const handleConfirmDelete = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!deleteTarget) return;
    if (deleteSlugConfirm.trim() !== deleteTarget.slug) {
      toast.error(`Type "${deleteTarget.slug}" to confirm permanent deletion.`);
      return;
    }
    setDeleting(true);
    const res = await adminDeleteTuition(deleteTarget.id);
    setDeleting(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not delete class.');
      return;
    }
    toast.success(`Deleted "${deleteTarget.name}" workspace.`);
    if (inspectTuitionId === deleteTarget.id) setInspectTuitionId(null);
    setDeleteTarget(null);
    setDeleteSlugConfirm('');
  };

  // Feature 5: 1-Click Tenants CSV Export
  const handleExportCsv = () => {
    const headers = [
      'Class Name',
      'Slug',
      'Owner Name',
      'Owner Email',
      'Owner Phone',
      'Category',
      'Plan Tier',
      'Active Students',
      'Max Students',
      'Status',
      'Suspension Policy',
      'UPI Configured',
      'Invite Code',
      'Created Date',
    ];
    const rows = filteredTuitions.map((t) => {
      const owner = ownerByTuition[t.id];
      const stuCount = allStudentsCountByTuition[t.id] ?? 0;
      const suspensionPolicy = t.is_active
        ? 'Active'
        : t.suspended_strict
          ? 'Suspended (Strict)'
          : 'Suspended (Receipt-Safe)';
      return [
        t.name,
        t.slug,
        owner?.full_name ?? '',
        owner?.email ?? '',
        owner?.phone || t.phone || '',
        t.category,
        t.plan_tier,
        stuCount,
        t.max_students,
        t.is_active ? 'Active' : 'Suspended',
        suspensionPolicy,
        t.upi_id?.trim() ? 'Yes' : 'No',
        t.invite_code,
        t.created_at?.slice(0, 10) ?? '',
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `batchflow-tenants-${getTodayISO()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filteredTuitions.length} classes to CSV.`);
  };

  const buildTutorOutreachUrl = (t: Tuition) => {
    const owner = ownerByTuition[t.id];
    const phoneDigits = sanitizePhoneInput(owner?.phone || t.phone || '');
    if (phoneDigits.length !== 10) return null;

    const stuCount = allStudentsCountByTuition[t.id] ?? 0;
    const ownerFirst = owner?.full_name?.split(' ')[0] || 'Sir/Ma’am';
    let text = `Hi ${ownerFirst}, this is BatchFlow Support checking in on *${t.name}*! Let us know if you need help adding students or sharing your Parent Invite Code (${t.invite_code}).`;

    if (!t.is_active) {
      text = `Hi ${ownerFirst}, your BatchFlow workspace *${t.name}* is currently paused (${
        t.suspension_reason || 'Admin review'
      }). Reply here anytime so we can reactivate your classes cleanly.`;
    } else if (t.max_students > 0 && stuCount / t.max_students >= 0.8) {
      text = `Hi ${ownerFirst}, great progress — *${t.name}* has reached ${stuCount}/${t.max_students} students on BatchFlow! Reply if you want us to unlock Pro/Center capacity for your upcoming batches.`;
    } else if (!t.upi_id?.trim()) {
      text = `Hi ${ownerFirst}, quick tip for *${t.name}* on BatchFlow: add your UPI ID in Settings to auto-generate ₹0-fee dynamic QR codes for parents!`;
    }

    return `https://wa.me/91${phoneDigits}?text=${encodeURIComponent(text)}`;
  };

  if (!ready) {
    return <PortalWorkspaceSkeleton />;
  }

  if (!currentUser || currentUser.role !== 'super_admin' || !adminMfaVerified) {
    return (
      <SkeletonHandoff loading={false} contentKey="admin-gate">
        <AdminLoginGate
          currentUser={currentUser}
          supabaseEnabled={supabaseEnabled}
          onLogout={logout}
          onCompleteAdminMfa={completeAdminMfa}
          onLoginAdmin={loginAccount}
        />
      </SkeletonHandoff>
    );
  }

  return (
    <DashboardShell role="admin">
      <div className="space-y-6">
        {/* Header + Export CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 text-[#BE123C] dark:text-[#FDA4AF]">
                <Shield className="h-3.5 w-3.5" /> BatchFlow Founder Console
              </span>
              <span className="text-rose-950/25 dark:text-rose-200/25">·</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" /> Authenticator Active
              </span>
            </div>
            <PortalHandwritingWelcome
              greeting="Welcome,"
              name={currentUser?.full_name?.trim() || 'Founder'}
              accentClassName="text-[#BE123C] dark:text-[#FB7185]"
              className="mt-2"
            />
            <h2 className="text-lg sm:text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4] mt-1.5">
              Multi-Tenant Platform Overview
            </h2>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              Monitor registered classes, SaaS MRR, seat quotas, UPI readiness, and enforce suspension policies safely.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const filterParts = [
                  planFilter === 'all' ? 'All Plans' : `${planFilter.toUpperCase()} Plan`,
                  statusFilter === 'all' ? 'All Statuses' : statusFilter,
                  focusFilter === 'near_limit'
                    ? 'Near Capacity (>=80%)'
                    : focusFilter === 'missing_upi'
                      ? 'Missing UPI'
                      : 'All Health',
                ];
                if (searchQuery.trim()) filterParts.push(`Search: "${searchQuery.trim()}"`);

                const planDist = [
                  {
                    label: 'Free Plan (Rs. 0/mo)',
                    count: allTuitions.filter((t) => t.plan_tier === 'free').length,
                    tone: 'neutral' as const,
                  },
                  {
                    label: 'Pro Plan (Rs. 399/mo)',
                    count: allTuitions.filter((t) => t.plan_tier === 'pro').length,
                    tone: 'sky' as const,
                  },
                  {
                    label: 'Center Plan (Rs. 999/mo)',
                    count: allTuitions.filter((t) => t.plan_tier === 'center').length,
                    tone: 'cobalt' as const,
                  },
                ];

                const storageSummary = storageStats
                  ? {
                      provider: storageStats.provider,
                      usedLabel: `${(storageStats.usedBytes / (1024 * 1024)).toFixed(2)} MB`,
                      totalFiles: storageStats.totalFiles,
                      quotaLabel: `${Math.round(storageStats.quotaBytes / (1024 * 1024))} MB`,
                    }
                  : null;

                const file = downloadAdminPlatformReportPDF({
                  filterLabel: filterParts.join(' · '),
                  summary: {
                    totalClasses: allTuitions.length,
                    activeCount: metrics.activeCount,
                    suspendedCount: metrics.suspendedCount,
                    totalStudents: metrics.totalStudents,
                    nearLimitCount: metrics.nearLimitCount,
                    estimatedMrr: metrics.estimatedMrr,
                    upiConfiguredCount: metrics.upiConfiguredCount,
                    totalPlatformFeeVolume: metrics.totalPlatformFeeVolume,
                  },
                  planDistribution: planDist,
                  categoryDistribution: metrics.categoryChartData.map((c) => ({
                    label: c.name,
                    count: c.count,
                  })),
                  storageSummary,
                  rows: filteredTuitions.map((t) => {
                    const owner = ownerByTuition[t.id];
                    const feeSum = allFeesSummaryByTuition[t.id];
                    const leadsSum = allInquiriesCountByTuition[t.id];
                    return {
                      name: t.name,
                      slug: t.slug,
                      ownerName: owner?.full_name || 'Registered Tutor',
                      ownerPhone: owner?.phone || t.phone || '-',
                      planTier: t.plan_tier,
                      studentCount: allStudentsCountByTuition[t.id] ?? 0,
                      maxStudents: t.max_students,
                      isActive: t.is_active,
                      suspendedStrict: Boolean(t.suspended_strict),
                      upiReady: Boolean(t.upi_id?.trim()),
                      leadsTotal: leadsSum?.total ?? 0,
                      feesCollected: (feeSum?.collectedUpi ?? 0) + (feeSum?.collectedCash ?? 0),
                      feesPending: feeSum?.pending ?? 0,
                    };
                  }),
                });
                toast.success(`Downloaded ${file}`);
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              <FileDown className="h-4 w-4" />
              Platform PDF Report
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] shadow-xs cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
              Export Tenants CSV
            </button>
          </div>
        </div>

        {/* 4 Founder KPI Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(190, 18, 60, 0.12)"
            className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
              <span>Registered Tuition Classes</span>
              <Building2 className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              <Counter value={allTuitions.length} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
            <p className="mt-1 text-[11px] text-[#5E454C] dark:text-rose-200/75">
              <span className="text-[#059669] font-semibold">{metrics.activeCount} Active</span> ·{' '}
              <span className="text-[#BE123C] font-semibold">{metrics.suspendedCount} Suspended</span>
            </p>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(5, 150, 105, 0.1)"
            className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
              <span>Total Platform Students</span>
              <Users className="h-4 w-4 text-[#059669]" />
            </div>
            <div className="mt-2 font-mono-num text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              <Counter value={metrics.totalStudents} locale="en-IN" motionBlur={true} fontSize={30} fontWeight={700} />
            </div>
            <p className="mt-1 text-[11px] text-[#5E454C] dark:text-rose-200/75">
              <span className="font-semibold text-[#B45309]">{metrics.nearLimitCount}</span> classes ≥80% full
            </p>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(190, 18, 60, 0.12)"
            className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
              <span>Estimated Monthly MRR</span>
              <IndianRupee className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
            </div>
            <div className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              {formatINR(metrics.estimatedMrr)}
            </div>
            <p className="mt-1 text-[11px] text-[#5E454C] dark:text-rose-200/75">
              Pro ₹399/mo · Center ₹999/mo
            </p>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(5, 150, 105, 0.1)"
            className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
              <span>UPI Ready &amp; Fee Tracked</span>
              <BarChart3 className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
            </div>
            <div className="mt-2 font-mono-num text-2xl sm:text-3xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              {metrics.upiConfiguredCount}/{allTuitions.length}
            </div>
            <p className="mt-1 text-[11px] text-[#5E454C] dark:text-rose-200/75 font-mono-num">
              Fees tracked: {formatINR(metrics.totalPlatformFeeVolume)}
            </p>
          </SpotlightCard>
        </div>

        {/* Cloud Storage & Infrastructure Monitor */}
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-2 text-[#1B0D11] dark:text-[#FDF2F4]">
                <Cloud className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                Cloud Hosting &amp; Storage Usage
              </h2>
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                App hosted on <strong>Vercel (Free Tier)</strong> · Database &amp; Images stored on{' '}
                <strong>Supabase Free Plan</strong> (1 GB File Storage · 500 MB Database · 5 GB Egress)
              </p>
            </div>
            <button
              type="button"
              disabled={loadingStorage}
              onClick={loadStorageStats}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingStorage ? 'animate-spin' : ''}`} />
              {loadingStorage ? 'Checking...' : 'Refresh Storage'}
            </button>
          </div>

          {(() => {
            const quotaBytes = storageStats?.quotaBytes ?? 1024 * 1024 * 1024;
            const usedBytes = storageStats?.usedBytes ?? 0;
            const usedMB = (usedBytes / (1024 * 1024)).toFixed(2);
            const quotaMB = Math.round(quotaBytes / (1024 * 1024));
            const remainingMB = Math.max(0, (quotaBytes - usedBytes) / (1024 * 1024)).toFixed(1);
            const pct = Math.min(100, Math.round((usedBytes / quotaBytes) * 1000) / 10);
            const isWarning = pct >= 75;
            const isCritical = pct >= 90;

            return (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                    <HardDrive className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                    Used: {usedMB} MB / {quotaMB} MB (1 GB) — {pct}%
                  </span>
                  <span className="text-[#5E454C] dark:text-rose-200/75">
                    Remaining: <strong className="text-[#059669] dark:text-emerald-400">{remainingMB} MB</strong> ·{' '}
                    {storageStats?.totalFiles ?? 0} uploaded files
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-rose-950/10 dark:bg-rose-200/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isCritical
                        ? 'bg-[#BE123C]'
                        : isWarning
                          ? 'bg-[#F59E0B]'
                          : 'bg-[#BE123C] dark:bg-[#E11D48]'
                    }`}
                    style={{ width: `${Math.max(usedBytes > 0 ? 2 : 0, pct)}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5E454C] dark:text-rose-200/75">
                  <div className="flex flex-wrap gap-3 font-mono-num">
                    {(storageStats?.buckets ?? []).map((b) => (
                      <span key={b.bucketId}>
                        <strong>{b.bucketId}:</strong> {b.fileCount} files ({(b.bytes / (1024 * 1024)).toFixed(2)} MB)
                      </span>
                    ))}
                  </div>
                  <span>
                    Images auto-compress to ~150 KB (~6,500+ homework photos fit in 1 GB). If full, old photos can be deleted or upgraded to Supabase Pro (100 GB).
                  </span>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Real-Time System Health & Incident Alerts */}
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold flex items-center gap-2 text-[#1B0D11] dark:text-[#FDF2F4]">
                <Activity className="h-4 w-4 text-[#BE123C]" />
                Real-Time System Health &amp; Incident Alerts
              </h2>
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                Catches server crashes, browser errors, failed cron jobs &amp; DB timeouts automatically before users report them.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={sendingTestAlert}
                onClick={handleSendTestAlert}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <BellRing className="h-3.5 w-3.5" />
                {sendingTestAlert ? 'Sending...' : 'Send Test Alert'}
              </button>
              <button
                type="button"
                disabled={loadingAlerts}
                onClick={loadIncidentAlerts}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAlerts ? 'animate-spin' : ''}`} />
                Refresh Alerts
              </button>
            </div>
          </div>

          {alertChannels && (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  alertChannels.emailConfigured
                    ? 'text-[#059669] dark:text-emerald-300'
                    : 'text-[#B45309] dark:text-amber-300'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${alertChannels.emailConfigured ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                Email Alerts: {alertChannels.emailConfigured ? 'Active' : 'SMTP/Resend Not Set'}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  alertChannels.pushConfigured
                    ? 'text-[#059669] dark:text-emerald-300'
                    : 'text-[#5E454C] dark:text-rose-200/70'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${alertChannels.pushConfigured ? 'bg-emerald-500' : 'bg-[#98737D]'}`} />
                Web Push: {alertChannels.pushConfigured ? 'Active' : 'Disabled'}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  alertChannels.webhookConfigured
                    ? 'text-[#059669] dark:text-emerald-300'
                    : 'text-[#5E454C] dark:text-rose-200/70'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${alertChannels.webhookConfigured ? 'bg-emerald-500' : 'bg-[#98737D]'}`} />
                Webhook: {alertChannels.webhookConfigured ? 'Connected' : 'Optional'}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  alertChannels.cronSecretConfigured
                    ? 'text-[#059669] dark:text-emerald-300'
                    : 'text-[#BE123C] dark:text-rose-300'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${alertChannels.cronSecretConfigured ? 'bg-emerald-500' : 'bg-[#E11D48]'}`} />
                Cron Guard: {alertChannels.cronSecretConfigured ? 'Armed' : 'Missing CRON_SECRET'}
              </span>
            </div>
          )}

          {incidentAlerts.filter((a) => !a.resolved).length === 0 ? (
            <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3.5 text-xs text-[#059669] flex items-center gap-2 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              All systems operational — zero unresolved breakage incidents right now.
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {incidentAlerts.slice(0, 15).map((alert) => (
                <div
                  key={alert.id}
                  className={`rounded-xl border p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    alert.resolved
                      ? 'border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5]/70 dark:bg-[#140409]/50 opacity-65'
                      : 'border-[#FECDD3] bg-[#FFF1F2]/60 dark:border-rose-500/30 dark:bg-rose-950/20'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          alert.severity === 'critical'
                            ? 'bg-[#BE123C] text-white'
                            : alert.severity === 'error'
                              ? 'bg-[#FFF1F2] text-[#BE123C]'
                              : 'bg-[#FFFBEB] text-[#B45309]'
                        }`}
                      >
                        {alert.severity}
                      </span>
                      <span className="font-mono-num font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                        {alert.route || '/'}
                      </span>
                      <span className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                        {alert.source} · {alert.occurrences}x · {new Date(alert.last_seen_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 font-medium text-[#1B0D11] dark:text-rose-100 break-words">
                      {alert.message}
                    </p>
                  </div>
                  {!alert.resolved && (
                    <button
                      type="button"
                      onClick={() => handleResolveAlert(alert.id)}
                      className="shrink-0 rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-2.5 py-1 text-[11px] font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer self-start sm:self-center"
                    >
                      Mark Resolved
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Admin-Only Corrections & Homework Reopen Queue */}
        <div
          id="admin-correction-queue"
          className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#B45309]" />
                Admin Corrections &amp; Homework Reopen Queue
              </h2>
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                Tutors &amp; students cannot edit locked Attendance, Auto-Absent EOD, Homework, Marks, Paid Fees, or Certificates. Review and approve requests here.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-0.5 text-xs">
                {(['pending', 'all'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setCorrectionFilter(k)}
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                      correctionFilter === k
                        ? 'bg-[#B45309] text-white'
                        : 'text-[#5E454C] dark:text-rose-200/80'
                    }`}
                  >
                    {k === 'pending'
                      ? `Pending (${correctionQueue.filter((c) => c.status === 'pending').length})`
                      : `All (${correctionQueue.length})`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={loadingCorrections}
                onClick={loadCorrectionQueue}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingCorrections ? 'animate-spin' : ''}`} />
                Refresh Queue
              </button>
            </div>
          </div>

          {(() => {
            const visibleReqs = correctionQueue.filter((r) =>
              correctionFilter === 'pending' ? r.status === 'pending' : true
            );
            if (visibleReqs.length === 0) {
              return (
                <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 text-xs text-[#059669] flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  No pending correction or reopen requests right now.
                </div>
              );
            }

            return (
              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                {visibleReqs.map((reqRow) => (
                  <div
                    key={reqRow.id}
                    className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#FFFBEB] dark:bg-amber-950/60 px-2 py-0.5 text-[10px] font-bold uppercase text-[#B45309] dark:text-amber-300">
                          {reqRow.record_type.replace(/_/g, ' ')}
                        </span>
                        <span className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                          {reqRow.summary_title}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                            reqRow.status === 'approved'
                              ? 'bg-[#ECFDF5] text-[#059669]'
                              : reqRow.status === 'consumed'
                                ? 'bg-rose-950/10 text-[#5E454C] dark:bg-rose-200/10 dark:text-rose-200'
                                : reqRow.status === 'rejected'
                                  ? 'bg-[#FFF1F2] text-[#BE123C]'
                                  : 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {reqRow.status === 'approved'
                            ? 'unlocked (1 edit)'
                            : reqRow.status === 'consumed'
                              ? 'edited & relocked'
                              : reqRow.status}
                        </span>
                      </div>
                      <p className="text-[#5E454C] dark:text-rose-200/80">
                        Requested by <strong>{reqRow.requested_by_name}</strong> ({reqRow.requested_by_role})
                        {' · '}
                        {new Date(reqRow.created_at).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                      <p className="text-[#1B0D11] dark:text-rose-100 font-medium">
                        Reason: &ldquo;{reqRow.reason}&rdquo;
                      </p>
                      <p className="font-mono-num text-[11px] text-[#5E454C] dark:text-rose-200/70">
                        Requested change: {JSON.stringify(reqRow.requested_value)}
                      </p>
                    </div>

                    {reqRow.status === 'pending' && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyCorrectionId === reqRow.id}
                          onClick={() => void handleAdminCorrectionAction(reqRow, 'approve', undefined, 'unlock')}
                          className="rounded-xl bg-[#059669] hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                        >
                          {busyCorrectionId === reqRow.id
                            ? 'Saving...'
                            : reqRow.record_type === 'homework_reopen'
                              ? 'Allow 1 Resubmit'
                              : 'Allow 1-Time Edit'}
                        </button>
                        {reqRow.record_type !== 'homework_reopen' && (
                          <button
                            type="button"
                            disabled={busyCorrectionId === reqRow.id}
                            onClick={() => void handleAdminCorrectionAction(reqRow, 'approve', undefined, 'apply_now')}
                            className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] hover:bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-[#059669] disabled:opacity-50 cursor-pointer"
                          >
                            Apply Now
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyCorrectionId === reqRow.id}
                          onClick={() => {
                            setRejectTarget(reqRow);
                            setRejectNote('');
                          }}
                          className="rounded-xl border border-[#FECDD3] bg-[#FFF1F2] hover:bg-rose-100 px-3 py-1.5 text-xs font-semibold text-[#BE123C] disabled:opacity-50 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}
        </div>

        {/* Security & Auth Audit Logs (Super Admin Only — never exposed to tutors, parents, or students) */}
        <div
          id="security-audit-logs"
          className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                Security &amp; Auth Audit Logs (Admin-Only)
              </h2>
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                Immutable log of every portal sign-in, failed attempt, 24h temporary passcode issue/expiry, biometric passkey change, and parent forgot-passcode request.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportAuditLogsCsv}
                disabled={filteredAuditLogs.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] disabled:opacity-50 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5 text-[#059669]" /> Export CSV
              </button>
              <button
                type="button"
                disabled={loadingAuditLogs}
                onClick={loadAuditLogs}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAuditLogs ? 'animate-spin' : ''}`} />
                Refresh Logs
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-mono-num">
            <span className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
              Total Logged: {auditSummary.total}
            </span>
            <span className="font-semibold text-[#B45309] dark:text-amber-300">
              Forgot Passcode: {auditSummary.forgotCount}
            </span>
            <span className="font-semibold text-[#BE123C] dark:text-rose-300">
              Failed / Expired: {auditSummary.failedCount}
            </span>
            <span className="font-semibold text-[#059669] dark:text-emerald-300">
              PIN &amp; Passkeys: {auditSummary.passcodeChanges}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {[
                { key: 'all' as const, label: 'All Events' },
                { key: 'forgot' as const, label: 'Forgot Passcode' },
                { key: 'logins' as const, label: 'Logins' },
                { key: 'failed' as const, label: 'Failed / Expired' },
                { key: 'resets' as const, label: 'PIN & Passkeys' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setAuditFilter(tab.key)}
                  className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                    auditFilter === tab.key
                      ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white'
                      : 'bg-[#FAF5F5] dark:bg-[#260912] text-[#5E454C] dark:text-rose-200/80'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <ExpandableSearch
              value={auditSearch}
              onChange={setAuditSearch}
              placeholder="Search mobile, email, actor, IP"
              expandedWidthClass="w-full sm:w-72"
            />
          </div>

          {filteredAuditLogs.length === 0 ? (
            <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 text-xs text-[#5E454C] dark:text-rose-200/75">
              {loadingAuditLogs
                ? 'Loading admin security audit stream...'
                : 'No matching authentication or passcode events recorded yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto rounded-xl border border-rose-950/15 dark:border-rose-200/15">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#FAF5F5] dark:bg-[#140409] border-b border-rose-950/15 dark:border-rose-200/15 text-[11px] font-semibold text-[#5E454C] dark:text-rose-200/75">
                  <tr>
                    <th className="py-2.5 px-3">Time (IST)</th>
                    <th className="py-2.5 px-3">Event</th>
                    <th className="py-2.5 px-3">Actor &amp; Identifier</th>
                    <th className="py-2.5 px-3">Class / Portal</th>
                    <th className="py-2.5 px-3">Details &amp; IP</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rose-950/10 dark:divide-rose-200/10">
                  {filteredAuditLogs.map((entry) => {
                    const badgeClass =
                      entry.severity === 'alert'
                        ? 'bg-[#FFF1F2] text-[#BE123C] dark:bg-rose-950/60 dark:text-rose-300'
                        : entry.severity === 'warning'
                          ? 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300';
                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-[#FFF1F2]/40 dark:hover:bg-[#260912]/60 align-top"
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono-num text-[11px] text-[#5E454C] dark:text-rose-200/75">
                          {new Date(entry.created_at).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold ${badgeClass}`}>
                            {entry.event_type.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                            {entry.actor_name || entry.actor_role || 'User'}
                            {entry.actor_role && (
                              <span className="ml-1.5 rounded bg-rose-950/10 dark:bg-rose-200/10 px-1.5 py-0.5 text-[10px] font-medium text-[#5E454C] dark:text-rose-200">
                                {entry.actor_role}
                              </span>
                            )}
                          </p>
                          {entry.actor_identifier && (
                            <p className="font-mono-num text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                              {entry.actor_identifier}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-medium text-[#1B0D11] dark:text-[#FDF2F4]">
                            {entry.tuition_name || '—'}
                          </p>
                          {entry.portal && (
                            <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                              Portal: {entry.portal}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 max-w-xs">
                          <p className="text-[#1B0D11] dark:text-rose-100 break-words">
                            {entry.details || '—'}
                          </p>
                          {(entry.ip_address || entry.user_agent) && (
                            <p
                              title={entry.user_agent || undefined}
                              className="font-mono-num text-[10px] text-[#765F66] dark:text-rose-200/60 mt-0.5 truncate"
                            >
                              IP: {entry.ip_address || 'unknown'}
                              {entry.user_agent ? ` · ${entry.user_agent}` : ''}
                            </p>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Feature 2: Analytics Charts */}
        {allTuitions.length > 0 && (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial">
              <h2 className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-3">
                Tenants by Plan Tier
              </h2>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.planChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#3d1522' : '#ebd9dc'} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Classes" fill="#BE123C" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial">
              <h2 className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-3">
                Active Institute Categories
              </h2>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.categoryChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={theme === 'dark' ? '#3d1522' : '#ebd9dc'} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Classes" fill="#059669" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* Feature 1: Search, Filters & Tenant Directory */}
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
              All Registered Tenants ({filteredTuitions.length})
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <ExpandableSearch
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search class, owner, email, phone"
                expandedWidthClass="w-full sm:w-64"
              />

              <select
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value as 'all' | PlanTier)}
                aria-label="Filter by plan tier"
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              >
                <option value="all">All Plans</option>
                <option value="free">Free</option>
                <option value="pro">Pro</option>
                <option value="center">Center</option>
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
                aria-label="Filter by status"
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              >
                <option value="all">All Status</option>
                <option value="active">Active Only</option>
                <option value="suspended">Suspended Only</option>
              </select>

              <select
                value={focusFilter}
                onChange={(e) => setFocusFilter(e.target.value as 'all' | 'near_limit' | 'missing_upi')}
                aria-label="Filter by onboarding or capacity"
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              >
                <option value="all">All Alerts</option>
                <option value="near_limit">≥80% Student Cap</option>
                <option value="missing_upi">Missing UPI ID</option>
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'newest' | 'most_students' | 'name')}
                aria-label="Sort classes"
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              >
                <option value="newest">Newest First</option>
                <option value="most_students">Most Students</option>
                <option value="name">Name (A–Z)</option>
              </select>
            </div>
          </div>

          {filteredTuitions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-rose-950/15 dark:border-rose-200/15 p-8 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
              No tuition workspaces matched the active filters.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTuitions.map((t) => {
                const stuCount = allStudentsCountByTuition[t.id] ?? 0;
                const capPct = t.max_students > 0 ? Math.min(100, Math.round((stuCount / t.max_students) * 100)) : 0;
                const owner = ownerByTuition[t.id];
                const outreachUrl = buildTutorOutreachUrl(t);
                const feeSummary = allFeesSummaryByTuition[t.id];
                const inqSummary = allInquiriesCountByTuition[t.id];

                return (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-[#FAF5F5]/65 dark:bg-[#140409]"
                  >
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                          {t.name}
                        </h3>
                        <span className="rounded-lg bg-rose-950/10 dark:bg-rose-200/10 px-2 py-0.5 text-[11px] font-medium capitalize text-[#1B0D11] dark:text-[#FDF2F4]">
                          {t.category.replace(/_/g, ' ')}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                            t.is_active
                              ? 'text-[#059669] dark:text-emerald-300'
                              : 'text-[#BE123C] dark:text-rose-300'
                          }`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${t.is_active ? 'bg-emerald-500' : 'bg-[#E11D48]'}`} />
                          {t.is_active
                            ? 'Active'
                            : t.suspended_strict
                              ? 'Suspended (Strict)'
                              : 'Suspended (Receipt-Safe)'}
                        </span>
                        <span
                          className={`text-[11px] font-medium ${
                            t.upi_id?.trim()
                              ? 'text-[#059669] dark:text-emerald-300'
                              : 'text-[#B45309] dark:text-amber-300'
                          }`}
                        >
                          · {t.upi_id?.trim() ? 'UPI Ready' : 'No UPI Yet'}
                        </span>
                      </div>

                      {/* Owner Contact Strip (Feature 3) */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5E454C] dark:text-rose-200/75">
                        <span className="font-medium text-[#1B0D11] dark:text-[#FDF2F4]">
                          Owner: {owner?.full_name || 'Registered Tutor'}
                        </span>
                        {owner?.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3 w-3" /> {owner.email}
                          </span>
                        )}
                        {(owner?.phone || t.phone) && (
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <Phone className="h-3 w-3" /> {owner?.phone || t.phone}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5E454C] dark:text-rose-200/75 font-mono-num">
                        <span>/t/{t.slug}</span>
                        <span>Invite: {t.invite_code}</span>
                        <span>
                          Students: <strong>{stuCount}/{t.max_students}</strong> ({capPct}%)
                        </span>
                        {feeSummary && (
                          <span>
                            Fees: {formatINR(feeSummary.collectedUpi + feeSummary.collectedCash)}
                          </span>
                        )}
                        {inqSummary && <span>Leads: {inqSummary.total}</span>}
                      </div>

                      {/* Capacity Progress Bar */}
                      <div className="max-w-xs h-1.5 w-full rounded-full bg-rose-950/10 dark:bg-rose-200/10 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            capPct >= 95
                              ? 'bg-[#BE123C]'
                              : capPct >= 80
                                ? 'bg-[#B45309]'
                                : 'bg-[#BE123C] dark:bg-[#E11D48]'
                          }`}
                          style={{ width: `${capPct}%` }}
                        />
                      </div>

                      {!t.is_active && t.suspension_reason && (
                        <p className="text-[11px] font-medium text-[#BE123C] dark:text-rose-300 flex items-center gap-1">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          Reason: {t.suspension_reason}
                        </p>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={t.plan_tier}
                        onChange={async (e) => {
                          const tier = e.target.value as PlanTier;
                          const maxStudents = tier === 'free' ? 20 : tier === 'pro' ? 150 : 1000;
                          await adminUpdateTuition(t.id, {
                            plan_tier: tier,
                            max_students: maxStudents,
                          });
                          toast.success(`${t.name} updated to ${tier.toUpperCase()} tier (${maxStudents} seats)`);
                        }}
                        className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold uppercase text-[#1B0D11] dark:text-[#FDF2F4] outline-none"
                      >
                        <option value="free">Free (20)</option>
                        <option value="pro">Pro (150)</option>
                        <option value="center">Center (1000)</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => openInspector(t)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" /> Inspect
                      </button>

                      {outreachUrl && (
                        <a
                          href={outreachUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white shadow-xs"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      )}

                      {t.is_active ? (
                        <button
                          type="button"
                          onClick={() => openSuspendModal(t)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-white dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer"
                        >
                          <Lock className="h-3.5 w-3.5" /> Suspend
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleReactivate(t)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3 py-1.5 text-xs font-semibold text-[#059669] hover:bg-emerald-100 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Activate
                        </button>
                      )}

                      {t.is_active && (
                        <Link
                          href={`/t/${t.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Mini-Site
                        </Link>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget(t);
                          setDeleteSlugConfirm('');
                        }}
                        title="Delete test workspace"
                        aria-label={`Delete ${t.name}`}
                        className="inline-flex items-center justify-center rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] p-1.5 text-[#765F66] dark:text-rose-200/70 hover:border-[#FECDD3] hover:text-[#BE123C] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Contact Us Platform Inbox */}
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold flex items-center gap-2 text-[#1B0D11] dark:text-[#FDF2F4]">
                <Inbox className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" /> Contact Us Inquiries
                {contactMessages.filter((m) => m.status === 'new').length > 0 && (
                  <span className="rounded-md bg-[#BE123C] dark:bg-[#E11D48] px-1.5 py-0.5 text-[10px] font-bold font-mono-num text-white">
                    {contactMessages.filter((m) => m.status === 'new').length} new
                  </span>
                )}
              </h2>
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                Messages submitted from the public <code className="font-mono-num">/contact</code> page.
              </p>
            </div>
          </div>

          {mode !== 'supabase' ? (
            <div className="rounded-xl border border-dashed border-rose-950/15 dark:border-rose-200/15 p-5 text-center text-xs text-[#5E454C] dark:text-rose-200/75">
              Connect live Supabase in environment settings to view <code className="font-mono-num">/contact</code> visitor inquiries.
            </div>
          ) : loadingInbox ? (
            <p className="text-xs text-[#5E454C] dark:text-rose-200/75">Loading contact messages...</p>
          ) : contactMessages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-rose-950/15 dark:border-rose-200/15 p-5 text-center text-xs text-[#5E454C] dark:text-rose-200/75">
              No platform contact messages yet (ensure <code className="font-mono-num">003_contact_messages.sql</code> is executed in Supabase SQL Editor).
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {contactMessages.map((m) => {
                const digits = sanitizePhoneInput(m.phone);
                return (
                  <div
                    key={m.id}
                    className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num text-[11px] font-bold text-[#BE123C] dark:text-[#FDA4AF]">
                            {m.ticket_code}
                          </span>
                          <span className="text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                            {m.name}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold capitalize ${
                              m.status === 'resolved'
                                ? 'text-[#059669]'
                                : m.status === 'replied'
                                  ? 'text-[#BE123C] dark:text-[#FDA4AF]'
                                  : 'text-[#B45309]'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                m.status === 'resolved' ? 'bg-emerald-500' : m.status === 'replied' ? 'bg-[#BE123C]' : 'bg-amber-500'
                              }`}
                            />
                            {m.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                          {m.topic}
                          {m.institute_name ? ` · ${m.institute_name}` : ''}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-medium ${
                          m.email_delivered
                            ? 'text-[#059669]'
                            : 'text-[#5E454C] dark:text-rose-200/75'
                        }`}
                      >
                        {m.email_delivered ? 'Emailed' : 'Inbox Only'}
                      </span>
                    </div>

                    <p className="text-xs text-[#1B0D11] dark:text-rose-100 whitespace-pre-wrap leading-relaxed">
                      {m.message}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                      <div className="flex flex-wrap items-center gap-3">
                        <a
                          href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: [${m.ticket_code}] ${m.topic}`)}`}
                          className="inline-flex items-center gap-1 font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline"
                        >
                          <Mail className="h-3 w-3" /> {m.email}
                        </a>
                        {digits.length === 10 && (
                          <a
                            href={`https://wa.me/91${digits}?text=${encodeURIComponent(
                              `Hi ${m.name}, replying regarding your BatchFlow inquiry (${m.ticket_code}):`
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[#16A34A] hover:underline"
                          >
                            <WhatsAppIcon className="h-3 w-3" /> +91 {digits}
                          </a>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {m.status === 'new' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateContactStatus(m.id, 'replied')}
                            className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-2 py-1 font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] cursor-pointer"
                          >
                            Mark Replied
                          </button>
                        )}
                        {m.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateContactStatus(m.id, 'resolved')}
                            className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-1 font-semibold text-[#059669] hover:bg-emerald-100 cursor-pointer"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Super Admin Account Security & Change Password */}
        <ChangePasswordCard />
      </div>

      {/* Feature 4: Tenant Inspector & Custom Quota Drawer */}
      <Modal
        open={Boolean(inspectTuition)}
        onClose={() => setInspectTuitionId(null)}
        drawer
        title={inspectTuition ? inspectTuition.name : 'Tenant Inspector'}
        subtitle={inspectTuition ? `/t/${inspectTuition.slug} · Invite: ${inspectTuition.invite_code}` : undefined}
      >
        {inspectTuition && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">
                Download complete compliance, fee &amp; seat audit
              </p>
              <button
                type="button"
                onClick={() => {
                  const file = downloadAdminTenantAuditPDF({
                    tuition: inspectTuition,
                    owner: ownerByTuition[inspectTuition.id] ?? null,
                    studentCount: allStudentsCountByTuition[inspectTuition.id] ?? 0,
                    leadsCount: allInquiriesCountByTuition[inspectTuition.id]?.total ?? 0,
                    enrolledLeadsCount:
                      allInquiriesCountByTuition[inspectTuition.id]?.enrolledCount ?? 0,
                    feesSummary: allFeesSummaryByTuition[inspectTuition.id] ?? {
                      collectedUpi: 0,
                      collectedCash: 0,
                      pending: 0,
                    },
                  });
                  toast.success(`Downloaded ${file}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-rose-100 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" />
                Download Audit PDF
              </button>
            </div>

            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-4 space-y-2 text-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75">
                Owner &amp; Contact
              </p>
              <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                {ownerByTuition[inspectTuition.id]?.full_name || 'Registered Tutor'}
              </p>
              <p className="text-[#5E454C] dark:text-rose-200/75">
                Email: {ownerByTuition[inspectTuition.id]?.email || '—'}
              </p>
              <p className="text-[#5E454C] dark:text-rose-200/75 font-mono-num">
                Phone: {ownerByTuition[inspectTuition.id]?.phone || inspectTuition.phone || '—'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-3">
                <p className="text-[#5E454C] dark:text-rose-200/75">Students Enrolled</p>
                <p className="font-mono-num text-lg font-bold mt-0.5 text-[#1B0D11] dark:text-[#FDF2F4]">
                  {allStudentsCountByTuition[inspectTuition.id] ?? 0} / {inspectTuition.max_students}
                </p>
              </div>
              <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-3">
                <p className="text-[#5E454C] dark:text-rose-200/75">Admission Leads</p>
                <p className="font-mono-num text-lg font-bold mt-0.5 text-[#1B0D11] dark:text-[#FDF2F4]">
                  {allInquiriesCountByTuition[inspectTuition.id]?.total ?? 0}{' '}
                  <span className="text-xs font-normal text-[#059669]">
                    ({allInquiriesCountByTuition[inspectTuition.id]?.enrolledCount ?? 0} enrolled)
                  </span>
                </p>
              </div>
              <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-3">
                <p className="text-[#5E454C] dark:text-rose-200/75">UPI Collected</p>
                <p className="font-mono-num text-base font-bold text-[#BE123C] dark:text-[#FDA4AF] mt-0.5">
                  {formatINR(allFeesSummaryByTuition[inspectTuition.id]?.collectedUpi ?? 0)}
                </p>
              </div>
              <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-3">
                <p className="text-[#5E454C] dark:text-rose-200/75">Cash Collected</p>
                <p className="font-mono-num text-base font-bold text-[#B45309] mt-0.5">
                  {formatINR(allFeesSummaryByTuition[inspectTuition.id]?.collectedCash ?? 0)}
                </p>
              </div>
            </div>

            <form
              onSubmit={handleSaveCustomQuota}
              className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 p-4 space-y-3"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75 flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" /> Plan &amp; Custom Seat Quota
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Plan Tier</label>
                  <select
                    value={customTierInput}
                    onChange={(e) => setCustomTierInput(e.target.value as PlanTier)}
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold uppercase outline-none"
                  >
                    <option value="free">Free</option>
                    <option value="pro">Pro</option>
                    <option value="center">Center</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold mb-1">Max Students Override</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={customLimitInput}
                    onChange={(e) => setCustomLimitInput(e.target.value)}
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-mono-num font-bold outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                Save Plan &amp; Custom Seat Limit
              </button>
            </form>

            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 p-4 space-y-2 text-xs">
              <p className="font-semibold">Levels Offered ({inspectTuition.levels_offered.length})</p>
              <div className="flex flex-wrap gap-1.5">
                {inspectTuition.levels_offered.map((lvl) => (
                  <span
                    key={lvl}
                    className="rounded-md bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2 py-0.5 text-[11px] font-medium text-[#BE123C] dark:text-[#FDA4AF]"
                  >
                    {lvl}
                  </span>
                ))}
              </div>
              <p className="pt-2 text-[#5E454C] dark:text-rose-200/75 font-mono-num">
                UPI ID: {inspectTuition.upi_id?.trim() || 'Not configured'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Gold-Standard Suspend Policy Modal */}
      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title={`Suspend ${suspendTarget?.name ?? 'Workspace'}`}
        subtitle="Non-destructive pause — 1-click reactivation restores all data instantly."
      >
        {suspendTarget && (
          <form onSubmit={handleConfirmSuspend} className="space-y-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold">Suspension Reason</label>
              <div className="flex flex-wrap gap-1.5">
                {SUSPEND_REASON_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSuspendReason(preset)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                      suspendReason === preset
                        ? 'border-[#BE123C] bg-[#FFF1F2] text-[#BE123C] dark:border-[#E11D48] dark:bg-[#BE123C]/20 dark:text-[#FDA4AF]'
                        : 'border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/75'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Reason shown on the Tutor’s lock screen"
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-xs outline-none focus:border-[#BE123C]"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold">Access Policy While Suspended</label>
              <label
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs cursor-pointer ${
                  !suspendStrict
                    ? 'border-[#BE123C] bg-[#FFF1F2] dark:border-[#E11D48] dark:bg-[#BE123C]/20'
                    : 'border-rose-950/15 dark:border-rose-200/15'
                }`}
              >
                <input
                  type="radio"
                  name="suspendMode"
                  checked={!suspendStrict}
                  onChange={() => setSuspendStrict(false)}
                  className="mt-0.5 accent-[#BE123C]"
                />
                <div>
                  <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                    Standard Pause — Parent Receipt-Safe (Recommended)
                  </p>
                  <p className="text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                    Locks Tutor dashboard, pauses Mini-Site, blocks new `/join` signups, locks Student Portal, and freezes Parent UPI/homework — while allowing existing Parents to download historical PDF Fee Receipts.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs cursor-pointer ${
                  suspendStrict
                    ? 'border-[#BE123C] bg-[#FFF1F2] dark:bg-rose-950/40'
                    : 'border-rose-950/15 dark:border-rose-200/15'
                }`}
              >
                <input
                  type="radio"
                  name="suspendMode"
                  checked={suspendStrict}
                  onChange={() => setSuspendStrict(true)}
                  className="mt-0.5 accent-[#BE123C]"
                />
                <div>
                  <p className="font-semibold text-[#BE123C] dark:text-rose-300">
                    Strict Lock (Fraud / Spam / Policy Takedown)
                  </p>
                  <p className="text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                    Locks Tutor, Parents, Students, and Public Mini-Site completely with zero dashboard access.
                  </p>
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSuspendTarget(null)}
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-rose-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <ShieldAlert className="h-3.5 w-3.5" /> Confirm Suspension
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Feature 6: Safe Delete Test Class Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name ?? ''}"?`}
        subtitle="Permanently deletes this workspace and its students, attendance, homework & fee records."
      >
        {deleteTarget && (
          <form onSubmit={handleConfirmDelete} className="space-y-4">
            <div className="rounded-xl border border-[#FECDD3] bg-[#FFF1F2] dark:bg-rose-950/40 p-3 text-xs text-[#BE123C] dark:text-rose-200">
              Type <strong className="font-mono-num">{deleteTarget.slug}</strong> below to confirm permanent removal. Use <strong>Suspend</strong> instead if you only want to pause access temporarily.
            </div>
            <input
              type="text"
              required
              value={deleteSlugConfirm}
              onChange={(e) => setDeleteSlugConfirm(e.target.value)}
              placeholder={deleteTarget.slug}
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2.5 text-sm font-mono-num outline-none focus:border-[#BE123C]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <DeleteHoldButton
                solid
                size="sm"
                label={deleting ? 'Deleting...' : 'Hold to Delete Permanently'}
                doneLabel="Deleted"
                disabled={deleting || deleteSlugConfirm.trim() !== deleteTarget.slug}
                onConfirmDelete={() => handleConfirmDelete()}
              />
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Reject Correction Request"
        subtitle={rejectTarget?.summary_title}
        maxWidthClass="max-w-md"
      >
        {rejectTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (rejectNote.trim().length < 3) {
                toast.error('Please enter a short reason for rejecting.');
                return;
              }
              const target = rejectTarget;
              setRejectTarget(null);
              await handleAdminCorrectionAction(target, 'reject', rejectNote.trim());
            }}
            className="space-y-4"
          >
            <textarea
              rows={3}
              required
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              placeholder="Explain why this correction request was rejected..."
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#BE123C] hover:bg-rose-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
