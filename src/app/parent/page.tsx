'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BellRing,
  BookOpen,
  CalendarCheck2,
  CalendarOff,
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  FolderOpen,
  IndianRupee,
  KeyRound,
  Lock,
  MessageSquare,
  RotateCcw,
  Star,
  Trophy,
  Unlink,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { ParentPasscodeSecurityCard } from '@/components/parent/ParentPasscodeSecurityCard';
import { SiblingSwitcher } from '@/components/parent/SiblingSwitcher';
import { UnlinkedParentConnectCard } from '@/components/parent/UnlinkedParentConnectCard';
import { PortalHandwritingWelcome } from '@/components/portal/PortalHandwritingWelcome';
import { PushNotificationBanner } from '@/components/pwa/PushNotificationBanner';
import { useTheme } from '@/components/providers/ThemeProvider';
import { AnimatedList, BlurText, Magnet, SpotlightCard } from '@/components/reactbits';
import { CorrectionRequestModal } from '@/components/ui/CorrectionRequestModal';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { Modal } from '@/components/ui/Modal';
import { computeStudentAttendanceStats } from '@/lib/alphabet';
import { isHolidayOrWeeklyOffDate } from '@/lib/attendance-eod';
import { useClassora } from '@/lib/data-provider';
import {
  getStudentXpSummary,
  isHomeworkOverdue,
  normalizeMediaUrls,
  sortHomeworkNewestFirst,
} from '@/lib/media';
import { formatINR, getTodayISO } from '@/lib/upi';

export default function ParentDailyFeedPage() {
  const { theme } = useTheme();
  const {
    activeTuition,
    currentUser,
    activeChild,
    attendance,
    homework,
    homeworkStatus,
    fees,
    feeInstallments,
    holidays,
    scheduleUpdates,
    studyMaterials,
    certificates,
    portalMessages,
    updateHomeworkStatus,
    submitCorrectionRequest,
    uploadMediaFile,
    unlinkWrongChildFromParent,
  } = useClassora();

  const [reopenHwTarget, setReopenHwTarget] = useState<{
    id: string;
    title: string;
    status: string;
  } | null>(null);

  const [uploadingHwId, setUploadingHwId] = useState<string | null>(null);
  const [hwFilter, setHwFilter] = useState<'all' | 'done' | 'not_done'>('all');
  const [noteDraftByHw, setNoteDraftByHw] = useState<Record<string, string>>({});
  const [editingHwId, setEditingHwId] = useState<string | null>(null);
  const [editDraftUrls, setEditDraftUrls] = useState<string[]>([]);
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const unreadTutorMessages = useMemo(() => {
    if (!currentUser) return [];
    return portalMessages.filter((m) => m.parent_id === currentUser.id && !m.is_read_by_parent);
  }, [portalMessages, currentUser]);
  const [revealStudentPin, setRevealStudentPin] = useState(false);
  const [confirmUnlinkId, setConfirmUnlinkId] = useState<string | null>(null);
  const [unlinking, setUnlinking] = useState(false);
  const [copiedCred, setCopiedCred] = useState<'id' | 'pin' | 'url' | null>(null);
  const today = getTodayISO();

  const copyText = async (value: string, field: 'id' | 'pin' | 'url') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCred(field);
      setTimeout(() => setCopiedCred(null), 1600);
      toast.success('Copied!');
    } catch {
      toast.error('Unable to copy.');
    }
  };
  const isTuitionPaused = Boolean(activeTuition && !activeTuition.is_active);

  const sessions = useMemo(
    () => activeTuition?.sessions_offered ?? ['Morning', 'Evening'],
    [activeTuition?.sessions_offered]
  );

  const todaySessionStatus = useMemo(() => {
    if (!activeChild) return [];
    return sessions.map((slot) => {
      const rec = attendance.find(
        (a) =>
          a.student_id === activeChild.id &&
          a.attendance_date === today &&
          a.session === slot
      );
      return { slot, status: rec?.status ?? null };
    });
  }, [activeChild, sessions, attendance, today]);

  const childAttendanceStats = useMemo(() => {
    if (!activeChild) return null;
    return computeStudentAttendanceStats(activeChild, attendance);
  }, [activeChild, attendance]);

  const childHomework = useMemo(() => {
    if (!activeChild) return [];
    const matching = homework.filter(
      (h) =>
        (h.target_type === 'level' && h.target_level === activeChild.level) ||
        (h.target_type === 'specific_students' &&
          h.target_student_ids?.includes(activeChild.id))
    );
    return sortHomeworkNewestFirst(matching);
  }, [activeChild, homework]);

  const parentDoneHwList = useMemo(() => {
    if (!activeChild) return [];
    return childHomework.filter(
      (hw) =>
        homeworkStatus.find(
          (hs) => hs.homework_id === hw.id && hs.student_id === activeChild.id
        )?.status === 'checked'
    );
  }, [childHomework, homeworkStatus, activeChild]);

  const parentNotDoneHwList = useMemo(() => {
    if (!activeChild) return [];
    return childHomework.filter(
      (hw) =>
        homeworkStatus.find(
          (hs) => hs.homework_id === hw.id && hs.student_id === activeChild.id
        )?.status !== 'checked'
    );
  }, [childHomework, homeworkStatus, activeChild]);

  const visibleParentHomework =
    hwFilter === 'done'
      ? parentDoneHwList
      : hwFilter === 'not_done'
        ? parentNotDoneHwList
        : childHomework;

  const childPendingFeeAmount = useMemo(() => {
    if (!activeChild) return 0;
    const monthlyDue = fees
      .filter((f) => f.student_id === activeChild.id && f.status !== 'paid')
      .reduce((s, f) => s + Math.max(0, Number(f.amount_due) - Number(f.amount_paid)), 0);
    const instDue = feeInstallments
      .filter((fi) => fi.student_id === activeChild.id && fi.status !== 'paid')
      .reduce((s, fi) => s + Math.max(0, Number(fi.amount_due) - Number(fi.amount_paid)), 0);
    return monthlyDue + instDue;
  }, [activeChild, fees, feeInstallments]);

  const upcomingChildSchedule = useMemo(() => {
    if (!activeChild) return [];
    return scheduleUpdates
      .filter(
        (u) =>
          u.event_date >= today &&
          (u.level === 'All Levels' || u.level === activeChild.level)
      )
      .slice(0, 2);
  }, [activeChild, scheduleUpdates, today]);

  const childOffToday = useMemo(
    () =>
      activeChild
        ? isHolidayOrWeeklyOffDate({
            dateStr: today,
            studentLevel: activeChild.level,
            weeklyOffDays: activeTuition?.weekly_off_days,
            holidays,
          })
        : { isOff: false, reason: null },
    [activeChild, today, activeTuition?.weekly_off_days, holidays]
  );

  const childMaterialsCount = useMemo(() => {
    if (!activeChild) return 0;
    return studyMaterials.filter(
      (m) => m.level === 'All Levels' || m.level === activeChild.level
    ).length;
  }, [activeChild, studyMaterials]);

  const handleMarkHwDone = async (
    homeworkId: string,
    photoUrls?: string[],
    noteOverride?: string
  ) => {
    if (!activeChild) return;
    const st = homeworkStatus.find(
      (hs) => hs.homework_id === homeworkId && hs.student_id === activeChild.id
    );
    const resolvedUrls =
      photoUrls ??
      normalizeMediaUrls(st?.submission_photo_urls, st?.submission_photo_url);
    const noteText =
      noteOverride !== undefined
        ? noteOverride.trim()
        : (noteDraftByHw[homeworkId] ?? st?.student_note ?? '').trim();

    await updateHomeworkStatus({
      homeworkId,
      studentId: activeChild.id,
      status: 'submitted',
      submissionPhotoUrl: resolvedUrls[0] ?? null,
      submissionPhotoUrls: resolvedUrls,
      studentNote: noteText,
    });
    toast.success(`Submitted homework for ${activeChild.full_name}!`);
  };

  const handleNotebookUpload = async (
    homeworkId: string,
    e: React.ChangeEvent<HTMLInputElement>,
    appendToExisting = true
  ) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length || !activeChild) return;
    setUploadingHwId(homeworkId);
    const uploaded = await Promise.all(
      files.map((file) => uploadMediaFile(file, 'homework-media'))
    );
    const urls = uploaded.filter((u): u is string => Boolean(u));
    setUploadingHwId(null);
    if (urls.length === 0) {
      toast.error('Could not upload selected image(s).');
      return;
    }
    const st = homeworkStatus.find(
      (hs) => hs.homework_id === homeworkId && hs.student_id === activeChild.id
    );
    const existing = appendToExisting
      ? normalizeMediaUrls(st?.submission_photo_urls, st?.submission_photo_url)
      : [];
    const nextUrls = Array.from(new Set([...existing, ...urls]));
    await handleMarkHwDone(homeworkId, nextUrls);
  };

  return (
    <DashboardShell role="parent">
      <div className="space-y-6">
        <PortalHandwritingWelcome
          greeting="Welcome,"
          name={
            currentUser?.full_name?.trim() ||
            (activeChild ? `${activeChild.full_name}'s Parent` : 'Parent')
          }
          accentClassName="text-[#BE123C] dark:text-[#FDA4AF]"
          inkTipClassName="from-[#FDA4AF] via-[#E11D48] to-transparent"
        />
        <ParentPasscodeSecurityCard />
        <SiblingSwitcher />

        {!activeChild ? (
          <UnlinkedParentConnectCard />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <BlurText
                  as="h2"
                  text={`${activeChild.full_name}'s Daily Feed`}
                  className="text-xl sm:text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]"
                />
                <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75 mt-1">
                  {activeChild.level}
                  {activeChild.stream_or_board ? ` (${activeChild.stream_or_board})` : ''} · Usual:{' '}
                  {activeChild.usual_slot} · ID:{' '}
                  <span className="font-mono-num">{activeChild.student_code}</span>
                  {' · '}
                  {confirmUnlinkId === activeChild.id ? (
                    <span className="inline-flex items-center gap-1.5 ml-1">
                      <button
                        type="button"
                        disabled={unlinking}
                        onClick={async () => {
                          setUnlinking(true);
                          const res = await unlinkWrongChildFromParent(activeChild.id);
                          setUnlinking(false);
                          setConfirmUnlinkId(null);
                          if (res.ok) {
                            toast.info('Removed from your account. Connect your child or contact your tutor.');
                          } else {
                            toast.error(res.error || 'Could not unlink.');
                          }
                        }}
                        className="font-semibold text-[#BE123C] hover:underline cursor-pointer"
                      >
                        {unlinking ? 'Unlinking...' : 'Confirm Unlink'}
                      </button>
                      <span>/</span>
                      <button
                        type="button"
                        onClick={() => setConfirmUnlinkId(null)}
                        className="font-semibold text-[#5E454C] dark:text-rose-200/75 hover:underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmUnlinkId(activeChild.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#BE123C] hover:underline ml-1 cursor-pointer"
                    >
                      <Unlink className="h-3 w-3" /> Not your child?
                    </button>
                  )}
                </p>
              </div>

              {(() => {
                const xp = getStudentXpSummary(activeChild.stars_count);
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-xl bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] dark:border-amber-800 px-3 py-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300 font-mono-num">
                      <Flame className="h-3.5 w-3.5" /> {activeChild.streak_days} Day Streak
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-3 py-1.5 text-xs font-semibold text-[#059669] dark:text-emerald-300 font-mono-num">
                      <CheckCircle2 className="h-3.5 w-3.5" /> {parentDoneHwList.length} HW Done
                    </span>
                    <Link
                      href="/parent/achievements"
                      className="inline-flex items-center gap-1 rounded-xl bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] font-mono-num hover:border-[#BE123C]"
                    >
                      <Star className="h-3.5 w-3.5" /> {xp.stars} Stars · Lv {xp.level} ({xp.rankTitle})
                    </Link>
                    <Link
                      href="/parent/achievements"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#FDE68A] dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300 font-mono-num hover:border-amber-500"
                    >
                      <Trophy className="h-3.5 w-3.5" />{' '}
                      {certificates.filter((c) => c.student_id === activeChild.id).length} Award
                      {certificates.filter((c) => c.student_id === activeChild.id).length === 1
                        ? ''
                        : 's'}
                    </Link>
                    <Link
                      href="/parent/resources"
                      className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#19050B] border border-rose-950/15 dark:border-rose-200/15 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:border-[#BE123C]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" /> Notes &amp; Timetable ({childMaterialsCount})
                    </Link>
                  </div>
                );
              })()}
            </div>

            {(childOffToday.isOff || upcomingChildSchedule.length > 0) && (
              <div className="grid gap-3 md:grid-cols-2">
                {childOffToday.isOff && (
                  <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] dark:bg-[#BE123C]/15 dark:border-rose-300/20 px-4 py-3 flex items-center gap-2.5 text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                    <CalendarOff className="h-4 w-4 shrink-0" />
                    <span>
                      <strong>Class Off Today ({today}):</strong> {childOffToday.reason}
                    </span>
                  </div>
                )}
                {upcomingChildSchedule.map((upd) => (
                  <Link
                    key={upd.id}
                    href="/parent/resources"
                    className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB]/80 dark:bg-amber-950/30 dark:border-amber-800 px-4 py-3 flex items-center justify-between gap-2 text-xs text-[#B45309] dark:text-amber-200"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <BellRing className="h-4 w-4 shrink-0" />
                      <strong className="uppercase">{upd.update_type.replace('_', ' ')}:</strong>{' '}
                      <span className="truncate">{upd.title} ({upd.event_date}{upd.start_time ? ` · ${upd.start_time}` : ''})</span>
                    </span>
                    <span className="font-semibold shrink-0">View →</span>
                  </Link>
                ))}
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <SpotlightCard
                theme={theme === 'dark' ? 'dark' : 'light'}
                proximity={80}
                ambient={true}
                spotlightColor="rgba(5, 150, 105, 0.1)"
                className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold flex items-center gap-2 min-w-0">
                    <CalendarCheck2 className="h-4 w-4 text-[#059669] shrink-0" />
                    <span>
                      Today&apos;s Attendance{' '}
                      <span className="font-mono-num whitespace-nowrap">({today})</span>
                    </span>
                  </h2>
                  {childAttendanceStats && (
                    <span className="rounded-lg bg-[#FAF5F5] dark:bg-[#260912] px-2.5 py-0.5 text-[11px] font-mono-num font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                      {childAttendanceStats.totalCount === 0
                        ? 'Rate: 0% (0 marked)'
                        : `Rate: ${childAttendanceStats.percent}% (${childAttendanceStats.presentCount}/${childAttendanceStats.totalCount})`}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {todaySessionStatus.map((s) => (
                    <div
                      key={s.slot}
                      className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                        s.status === 'present'
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/50 dark:text-emerald-300'
                          : s.status === 'late'
                            ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/50 dark:text-amber-300'
                            : s.status === 'absent'
                              ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C] dark:bg-rose-950/50 dark:text-rose-300'
                              : 'border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] text-[#5E454C] dark:text-rose-200/75'
                      }`}
                    >
                      {s.slot}: {s.status ? s.status.toUpperCase() : 'Not Marked Yet'}
                    </div>
                  ))}
                </div>
              </SpotlightCard>

              <SpotlightCard
                theme={theme === 'dark' ? 'dark' : 'light'}
                proximity={80}
                ambient={true}
                spotlightColor="rgba(190, 18, 60, 0.12)"
                className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                    Pending Fee Balance
                  </p>
                  <p className="font-mono-num text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4] mt-1">
                    {formatINR(childPendingFeeAmount)}
                  </p>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                    Pay via Direct UPI QR or report Cash payment
                  </p>
                </div>
                <Magnet>
                    <Link
                      href="/parent/fees"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm shrink-0"
                    >
                      <IndianRupee className="h-4 w-4" />
                      {isTuitionPaused
                        ? 'View Past Receipts'
                        : childPendingFeeAmount > 0
                          ? 'Pay / Report Fee'
                          : 'View Receipts'}
                    </Link>
                </Magnet>
              </SpotlightCard>
            </div>

            {/* PWA Notification Opt-in & Unread Tutor Messages Notice */}
            <PushNotificationBanner />

            {unreadTutorMessages.length > 0 && (
              <Link
                href="/parent/messages"
                className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                  unreadTutorMessages.some((m) => m.is_important)
                    ? 'border-[#FECDD3] bg-[#FFF1F2] dark:border-rose-800 dark:bg-rose-950/40'
                    : 'border-[#FECDD3] bg-[#FFF1F2]/70 dark:border-rose-300/20 dark:bg-[#BE123C]/15'
                }`}
              >
                <div className="flex items-center gap-2.5 text-xs">
                  <MessageSquare
                    className={`h-4 w-4 shrink-0 ${
                      unreadTutorMessages.some((m) => m.is_important)
                        ? 'text-[#BE123C]'
                        : 'text-[#BE123C] dark:text-[#FDA4AF]'
                    }`}
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      {unreadTutorMessages.some((m) => m.is_important) && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#BE123C] dark:text-rose-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#E11D48]" />
                          Important:
                        </span>
                      )}
                      <span className="font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                        {unreadTutorMessages.length} new message{unreadTutorMessages.length > 1 ? 's' : ''} from tutor
                      </span>
                    </div>
                    <p className="text-[#5E454C] dark:text-rose-200/80 mt-0.5 line-clamp-1">
                      {unreadTutorMessages[0]?.body}
                    </p>
                  </div>
                </div>
                <span className="rounded-xl bg-white dark:bg-[#19050B] border border-rose-950/15 dark:border-rose-200/15 px-3 py-1.5 text-xs font-semibold shrink-0">
                  Open Inbox →
                </span>
              </Link>
            )}

            {/* Student Portal Credentials Card (Shared by Tutor) */}
            {(() => {
              const sharedPin = (
                activeChild.student_portal_pin ||
                activeChild.portal_pin_display ||
                ''
              ).trim();
              const isShared = Boolean(
                activeChild.student_portal_enabled && activeChild.portal_shared_with_parent
              );
              const studentPortalUrl =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/student-login`
                  : 'https://batchflow-app.vercel.app/student-login';

              return (
                <div className="rounded-2xl border border-[#FECDD3] dark:border-rose-300/20 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#FFF1F2] dark:bg-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF]">
                        <KeyRound className="h-4 w-4" />
                      </span>
                      <div>
                        <h2 className="text-sm sm:text-base font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                          {activeChild.full_name}&apos;s Student Portal Login
                        </h2>
                        <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                          For homework, practice quizzes &amp; attendance only (fees are never shown in Student Portal)
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold w-fit ${
                        isShared
                          ? 'text-[#059669] dark:text-emerald-300'
                          : activeChild.student_portal_enabled
                            ? 'text-[#B45309] dark:text-amber-300'
                            : 'text-[#765F66] dark:text-rose-200/60'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          isShared ? 'bg-emerald-500' : activeChild.student_portal_enabled ? 'bg-amber-500' : 'bg-[#98737D]'
                        }`}
                      />
                      {isShared
                        ? 'Shared by Tutor'
                        : activeChild.student_portal_enabled
                          ? 'Active · PIN Not Shared Yet'
                          : 'Portal Disabled'}
                    </span>
                  </div>

                  {isShared ? (
                    <div className="grid gap-3 sm:grid-cols-3 pt-1">
                      <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75">
                            Student ID
                          </p>
                          <p className="font-mono-num text-sm font-bold text-[#1B0D11] dark:text-[#FDF2F4] mt-0.5">
                            {activeChild.student_code}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(activeChild.student_code, 'id')}
                          className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] p-1.5 text-xs font-semibold hover:border-[#BE123C] cursor-pointer"
                          title="Copy Student ID"
                        >
                          {copiedCred === 'id' ? (
                            <Check className="h-3.5 w-3.5 text-[#059669]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-[#5E454C] dark:text-rose-200/75" />
                          )}
                        </button>
                      </div>

                      <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75">
                            4-Digit PIN
                          </p>
                          {sharedPin ? (
                            <p className="font-mono-num text-sm font-bold tracking-widest text-[#1B0D11] dark:text-[#FDF2F4] mt-0.5">
                              {revealStudentPin ? sharedPin : '••••'}
                            </p>
                          ) : (
                            <p className="text-xs text-[#B45309] mt-0.5">
                              Ask tutor to click Share Login once
                            </p>
                          )}
                        </div>
                        {sharedPin && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setRevealStudentPin(!revealStudentPin)}
                              className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] p-1.5 text-xs hover:border-[#BE123C] cursor-pointer"
                              aria-label={revealStudentPin ? 'Hide PIN' : 'Show PIN'}
                            >
                              {revealStudentPin ? (
                                <EyeOff className="h-3.5 w-3.5 text-[#5E454C] dark:text-rose-200/75" />
                              ) : (
                                <Eye className="h-3.5 w-3.5 text-[#5E454C] dark:text-rose-200/75" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyText(sharedPin, 'pin')}
                              className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] p-1.5 text-xs hover:border-[#BE123C] cursor-pointer"
                              title="Copy PIN"
                            >
                              {copiedCred === 'pin' ? (
                                <Check className="h-3.5 w-3.5 text-[#059669]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5 text-[#5E454C] dark:text-rose-200/75" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75">
                            Student Login Link
                          </p>
                          <Link
                            href="/student-login"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline mt-0.5"
                          >
                            Open Portal <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(studentPortalUrl, 'url')}
                          className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] p-1.5 text-xs hover:border-[#BE123C] cursor-pointer"
                          title="Copy Student Portal Link"
                        >
                          {copiedCred === 'url' ? (
                            <Check className="h-3.5 w-3.5 text-[#059669]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-[#5E454C] dark:text-rose-200/75" />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                      Student ID: <strong className="font-mono-num">{activeChild.student_code}</strong> ·{' '}
                      {activeChild.student_portal_enabled
                        ? 'Your tutor has not shared the 4-digit PIN to the Parent Portal yet. Ask them to click "Share Login" in Students.'
                        : 'Student Portal login is currently disabled by your tutor.'}
                    </p>
                  )}
                </div>
              );
            })()}

            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <BookOpen className="h-5 w-5 text-[#BE123C] dark:text-[#FDA4AF]" />
                  Homework &amp; Notebook Tasks ({childHomework.length})
                </h2>

                {childHomework.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${childHomework.length})` },
                        { id: 'not_done', label: `Not Done (${parentNotDoneHwList.length})` },
                        { id: 'done', label: `Done (${parentDoneHwList.length})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setHwFilter(f.id)}
                        className={`rounded-xl px-3 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                          hwFilter === f.id
                            ? 'border-[#BE123C] bg-[#BE123C] text-white dark:border-[#E11D48] dark:bg-[#E11D48]'
                            : 'border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] text-[#5E454C] dark:text-rose-200/80'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {visibleParentHomework.length === 0 ? (
                <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-8 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
                  {childHomework.length === 0
                    ? `No homework posted for ${activeChild.level} yet!`
                    : hwFilter === 'done'
                      ? 'No tutor-approved homework yet.'
                      : 'All homework approved & done!'}
                </div>
              ) : (
                <AnimatedList
                  theme={theme === 'dark' ? 'dark' : 'light'}
                  frame={false}
                  width="100%"
                  maxHeight="none"
                  showGradients={false}
                  selectOnHover={false}
                  enableArrowNavigation={false}
                  accentColor="#BE123C"
                  gap={12}
                  itemClassName="!p-0 !bg-transparent !shadow-none !cursor-default"
                  items={visibleParentHomework.map((h) => ({ id: h.id, title: h.title }))}
                  renderItem={(_, idx) => {
                    const hw = visibleParentHomework[idx];
                    if (!hw) return null;
                    const st = homeworkStatus.find(
                      (hs) => hs.homework_id === hw.id && hs.student_id === activeChild.id
                    );
                    const statusVal = st?.status ?? 'pending';
                    const done =
                      statusVal === 'submitted' ||
                      statusVal === 'checked' ||
                      statusVal === 'needs_revision';
                    const isChecked = statusVal === 'checked';
                    const needsRevision = statusVal === 'needs_revision';
                    const isOverdue = isHomeworkOverdue(hw.due_date, statusVal, today);
                    const hwImages = normalizeMediaUrls(hw.attachment_urls, hw.attachment_url);
                    const subImages = normalizeMediaUrls(
                      st?.submission_photo_urls,
                      st?.submission_photo_url
                    );
                    const isEditingThis = editingHwId === hw.id;

                    return (
                      <div
                        className={`w-full rounded-2xl border p-5 space-y-3 shadow-editorial transition-colors ${
                          isChecked
                            ? 'border-[#6EE7B7] bg-[#ECFDF5]/85 dark:border-emerald-700/70 dark:bg-emerald-950/30'
                            : needsRevision
                              ? 'border-[#FDBA74] bg-[#FFFBEB]/90 dark:border-amber-700/80 dark:bg-amber-950/30'
                              : isOverdue
                                ? 'border-[#FDA4AF] bg-[#FFF1F2]/85 dark:border-rose-800/80 dark:bg-rose-950/30'
                                : 'border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B]'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2.5 py-0.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                                {hw.subject}
                              </span>
                              <span className="text-xs font-mono-num text-[#5E454C] dark:text-rose-200/75">
                                Due: {hw.due_date}
                              </span>
                              {isChecked && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] dark:text-emerald-300">
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Done (+1 ⭐)
                                </span>
                              )}
                              {needsRevision && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B45309] dark:text-amber-300">
                                  <RotateCcw className="h-3.5 w-3.5" /> Resubmit
                                </span>
                              )}
                              {!needsRevision && isOverdue && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#BE123C] dark:text-rose-300">
                                  <AlertTriangle className="h-3.5 w-3.5" /> Overdue
                                </span>
                              )}
                              {statusVal === 'submitted' && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#E11D48]" />
                                  Submitted · Awaiting Tutor Review
                                </span>
                              )}
                            </div>
                            <h3 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                              {hw.title}
                            </h3>
                            {hw.description && (
                              <p className="text-sm text-[#5E454C] dark:text-rose-200/80">
                                {hw.description}
                              </p>
                            )}
                            {hwImages.length > 0 && (
                              <div className="pt-2 flex flex-wrap gap-2">
                                {hwImages.map((src, imgIdx) => (
                                  <button
                                    key={`${hw.id}-pimg-${imgIdx}`}
                                    type="button"
                                    onClick={() =>
                                      setLightbox({
                                        images: hwImages,
                                        index: imgIdx,
                                        title: hw.title,
                                      })
                                    }
                                    className="group relative h-24 w-24 sm:h-28 sm:w-28 overflow-hidden rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] cursor-zoom-in"
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={src}
                                      alt={`${hw.title} page ${imgIdx + 1}`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                                    />
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors">
                                      <ZoomIn className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                            {!isEditingThis && subImages.length > 0 && (
                              <div className="pt-2 space-y-1">
                                <p className="text-[11px] font-semibold text-[#059669]">
                                  Uploaded Notebook Pages ({subImages.length})
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {subImages.map((src, sIdx) => (
                                    <button
                                      key={`${hw.id}-psub-${sIdx}`}
                                      type="button"
                                      onClick={() =>
                                        setLightbox({
                                          images: subImages,
                                          index: sIdx,
                                          title: `${activeChild.full_name} — ${hw.title}`,
                                        })
                                      }
                                      className="group relative h-20 w-20 overflow-hidden rounded-xl border border-[#A7F3D0] bg-[#FAF5F5] cursor-zoom-in"
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={src}
                                        alt={`Submitted page ${sIdx + 1}`}
                                        loading="lazy"
                                        decoding="async"
                                        className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                                      />
                                      <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors">
                                        <ZoomIn className="h-4 w-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                            {st?.student_note && !isEditingThis && (
                              <p className="text-xs text-[#1B0D11] dark:text-rose-100 pt-1">
                                <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                                  Note to Tutor:
                                </span>{' '}
                                &ldquo;{st.student_note}&rdquo;
                              </p>
                            )}
                            {!done && !isTuitionPaused && (
                              <div className="pt-2">
                                <input
                                  type="text"
                                  value={noteDraftByHw[hw.id] ?? st?.student_note ?? ''}
                                  onChange={(e) =>
                                    setNoteDraftByHw((prev) => ({
                                      ...prev,
                                      [hw.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Optional note to tutor (e.g., Please check Q3)"
                                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                                />
                              </div>
                            )}
                            {st?.tutor_feedback && (
                              <p
                                className={`text-xs font-medium pt-1 ${
                                  needsRevision
                                    ? 'text-[#BE123C] dark:text-rose-300'
                                    : 'text-[#059669] dark:text-emerald-300'
                                }`}
                              >
                                {needsRevision ? 'Tutor Remark (Fix Required): ' : 'Tutor Feedback: '}
                                &ldquo;{st.tutor_feedback}&rdquo;
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isTuitionPaused ? (
                              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFBEB] dark:bg-amber-950/50 border border-[#FDE68A] dark:border-amber-800 px-3 py-2 text-xs font-semibold text-[#B45309] dark:text-amber-300">
                                Submissions Paused
                              </span>
                            ) : !done ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleMarkHwDone(hw.id)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow cursor-pointer"
                                >
                                  <CheckCircle2 className="h-4 w-4" />
                                  {needsRevision ? 'Re-Submit Homework' : 'Submit Homework'}
                                </button>
                                {needsRevision && subImages.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingHwId(isEditingThis ? null : hw.id);
                                      setEditDraftUrls(subImages);
                                    }}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A]"
                                  >
                                    <Edit2 className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                                    {isEditingThis ? 'Close Edit' : 'Edit Pages'}
                                  </button>
                                ) : (
                                  <label className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A]">
                                    <Upload className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                                    <span>
                                      {uploadingHwId === hw.id ? 'Uploading...' : 'Upload Notebook Pages'}
                                    </span>
                                    <input
                                      type="file"
                                      accept="image/*"
                                      multiple
                                      onChange={(e) => handleNotebookUpload(hw.id, e)}
                                      className="hidden"
                                    />
                                  </label>
                                )}
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setReopenHwTarget({
                                    id: hw.id,
                                    title: hw.title,
                                    status: statusVal,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 px-3 py-2 text-xs font-semibold text-[#B45309] dark:text-amber-300 cursor-pointer hover:bg-amber-100"
                              >
                                <Lock className="h-3.5 w-3.5" />
                                Locked · Request Reopen
                              </button>
                            )}
                          </div>
                        </div>

                        {isEditingThis && !isTuitionPaused && (
                          <div className="rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/70 dark:bg-[#BE123C]/15 p-3.5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                                Edit Notebook Pages ({editDraftUrls.length})
                              </p>
                              <label className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] dark:border-rose-300/20 bg-white dark:bg-[#260912] px-2.5 py-1 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] cursor-pointer">
                                <Upload className="h-3 w-3" /> Add Pages
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  onChange={async (e) => {
                                    const picked = Array.from(e.target.files ?? []);
                                    e.target.value = '';
                                    if (!picked.length) return;
                                    setUploadingHwId(hw.id);
                                    const urls: string[] = [];
                                    for (const f of picked) {
                                      const u = await uploadMediaFile(f, 'homework-media');
                                      if (u) urls.push(u);
                                    }
                                    setUploadingHwId(null);
                                    if (urls.length) {
                                      setEditDraftUrls((prev) => Array.from(new Set([...prev, ...urls])));
                                    }
                                  }}
                                  className="hidden"
                                />
                              </label>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {editDraftUrls.map((src, dIdx) => (
                                <div
                                  key={`p-edit-${hw.id}-${dIdx}`}
                                  className="relative h-20 w-20 overflow-hidden rounded-xl border border-rose-950/15 bg-[#FAF5F5]"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={src}
                                    alt={`Page ${dIdx + 1}`}
                                    loading="lazy"
                                    decoding="async"
                                    onClick={() =>
                                      setLightbox({
                                        images: editDraftUrls,
                                        index: dIdx,
                                        title: `${activeChild.full_name} — ${hw.title}`,
                                      })
                                    }
                                    className="h-full w-full object-cover cursor-zoom-in"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditDraftUrls((prev) => prev.filter((_, i) => i !== dIdx))
                                    }
                                    className="absolute top-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-rose-600 cursor-pointer"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                            <div className="space-y-2">
                              <input
                                type="text"
                                value={noteDraftByHw[hw.id] ?? st?.student_note ?? ''}
                                onChange={(e) =>
                                  setNoteDraftByHw((prev) => ({
                                    ...prev,
                                    [hw.id]: e.target.value,
                                  }))
                                }
                                placeholder="Optional note to tutor (e.g., Please check Q3)"
                                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingHwId(null)}
                                className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await handleMarkHwDone(
                                    hw.id,
                                    editDraftUrls,
                                    noteDraftByHw[hw.id] ?? st?.student_note ?? ''
                                  );
                                  setEditingHwId(null);
                                }}
                                className="rounded-lg bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                              >
                                Save Changes
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>

      <ImageLightboxModal
        open={Boolean(lightbox)}
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? 0}
        title={lightbox?.title}
        onClose={() => setLightbox(null)}
      />

      <CorrectionRequestModal
        open={Boolean(reopenHwTarget && activeChild && activeTuition)}
        onClose={() => setReopenHwTarget(null)}
        title="Request Homework Reopen"
        summaryText={
          reopenHwTarget && activeChild
            ? `${activeChild.full_name}'s submission for "${reopenHwTarget.title}" is locked (${reopenHwTarget.status}). Only Super Admin can reopen it.`
            : ''
        }
        submitLabel="Request Admin Reopen"
        onSubmitReason={async (reason) => {
          if (!reopenHwTarget || !activeChild || !activeTuition) {
            return { ok: false, error: 'Missing active child.' };
          }
          return submitCorrectionRequest({
            tuitionId: activeTuition.id,
            recordType: 'homework_reopen',
            recordId: `${reopenHwTarget.id}|${activeChild.id}`,
            studentId: activeChild.id,
            studentName: activeChild.full_name,
            summaryTitle: `Reopen Homework: ${reopenHwTarget.title}`,
            currentValue: { status: reopenHwTarget.status },
            requestedValue: { homeworkId: reopenHwTarget.id, studentId: activeChild.id, status: 'pending' },
            reason,
            requestedByRole: 'parent',
            requestedByName: currentUser?.full_name || 'Parent',
            requestedById: currentUser?.id ?? null,
          });
        }}
      />
    </DashboardShell>
  );
}
