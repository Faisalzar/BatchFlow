'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  IndianRupee,
  KeyRound,
  MessageSquare,
  Star,
  Unlink,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SiblingSwitcher } from '@/components/parent/SiblingSwitcher';
import { UnlinkedParentConnectCard } from '@/components/parent/UnlinkedParentConnectCard';
import { PushNotificationBanner } from '@/components/pwa/PushNotificationBanner';
import { useTheme } from '@/components/providers/ThemeProvider';
import { AnimatedList, BlurText, Magnet, SpotlightCard } from '@/components/reactbits';
import { computeStudentAttendanceStats } from '@/lib/alphabet';
import { useClassora } from '@/lib/data-provider';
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
    portalMessages,
    updateHomeworkStatus,
    uploadMediaFile,
    unlinkWrongChildFromParent,
  } = useClassora();

  const [uploadingHwId, setUploadingHwId] = useState<string | null>(null);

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
    return homework.filter(
      (h) =>
        (h.target_type === 'level' && h.target_level === activeChild.level) ||
        (h.target_type === 'specific_students' &&
          h.target_student_ids?.includes(activeChild.id))
    );
  }, [activeChild, homework]);

  const childPendingFeeAmount = useMemo(() => {
    if (!activeChild) return 0;
    return fees
      .filter((f) => f.student_id === activeChild.id && f.status !== 'paid')
      .reduce((s, f) => s + Math.max(0, Number(f.amount_due) - Number(f.amount_paid)), 0);
  }, [activeChild, fees]);

  const handleMarkHwDone = async (homeworkId: string, photoUrl?: string | null) => {
    if (!activeChild) return;
    await updateHomeworkStatus({
      homeworkId,
      studentId: activeChild.id,
      status: 'submitted',
      submissionPhotoUrl: photoUrl ?? undefined,
    });
    toast.success(`Marked homework done for ${activeChild.full_name}!`);
  };

  const handleNotebookUpload = async (
    homeworkId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingHwId(homeworkId);
    const url = await uploadMediaFile(file, 'homework-media');
    setUploadingHwId(null);
    if (url) {
      await handleMarkHwDone(homeworkId, url);
    }
  };

  return (
    <DashboardShell role="parent">
      <div className="space-y-6">
        <SiblingSwitcher />

        {!activeChild ? (
          <UnlinkedParentConnectCard />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <BlurText
                  as="h1"
                  text={`${activeChild.full_name}'s Daily Feed`}
                  className="text-2xl sm:text-3xl font-bold text-[#09090B] dark:text-white"
                />
                <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400 mt-1">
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
                        className="font-semibold text-[#52525B] hover:underline cursor-pointer"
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

              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-xl bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] dark:border-amber-800 px-3 py-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300 font-mono-num">
                  <Flame className="h-3.5 w-3.5" /> {activeChild.streak_days}d Streak
                </span>
                <span className="inline-flex items-center gap-1 rounded-xl bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-3 py-1.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300 font-mono-num">
                  <Star className="h-3.5 w-3.5" /> {activeChild.stars_count} Stars
                </span>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <SpotlightCard
                theme={theme === 'dark' ? 'dark' : 'light'}
                proximity={80}
                ambient={true}
                spotlightColor="rgba(5, 150, 105, 0.1)"
                className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold flex items-center gap-2">
                    <CalendarCheck2 className="h-4 w-4 text-[#059669]" />
                    Today&apos;s Attendance (<span className="font-mono-num">{today}</span>)
                  </h2>
                  {childAttendanceStats && (
                    <span className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-[11px] font-mono-num font-semibold text-[#09090B] dark:text-zinc-200">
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
                              : 'border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 text-[#52525B] dark:text-zinc-400'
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
                spotlightColor="rgba(29, 78, 216, 0.1)"
                className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs font-medium text-[#52525B] dark:text-zinc-400">
                    Pending Fee Balance
                  </p>
                  <p className="font-mono-num text-2xl font-bold text-[#09090B] dark:text-white mt-1">
                    {formatINR(childPendingFeeAmount)}
                  </p>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-0.5">
                    Pay via Direct UPI QR or report Cash payment
                  </p>
                </div>
                <Magnet>
                    <Link
                      href="/parent/fees"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm shrink-0"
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
                    : 'border-[#BAE6FD] bg-[#F0F9FF] dark:border-sky-800 dark:bg-sky-950/40'
                }`}
              >
                <div className="flex items-center gap-2.5 text-xs">
                  <MessageSquare
                    className={`h-4 w-4 shrink-0 ${
                      unreadTutorMessages.some((m) => m.is_important)
                        ? 'text-[#BE123C]'
                        : 'text-[#1D4ED8]'
                    }`}
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      {unreadTutorMessages.some((m) => m.is_important) && (
                        <span className="rounded-full bg-[#BE123C] px-2 py-0.5 text-[10px] font-bold text-white">
                          ! IMPORTANT
                        </span>
                      )}
                      <span className="font-bold text-[#09090B] dark:text-white">
                        {unreadTutorMessages.length} new message{unreadTutorMessages.length > 1 ? 's' : ''} from tutor
                      </span>
                    </div>
                    <p className="text-[#52525B] dark:text-zinc-300 mt-0.5 line-clamp-1">
                      {unreadTutorMessages[0]?.body}
                    </p>
                  </div>
                </div>
                <span className="rounded-xl bg-white dark:bg-[#121215] border border-[#E4E4E7] dark:border-white/10 px-3 py-1.5 text-xs font-semibold shrink-0">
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
                <div className="rounded-2xl border border-[#BAE6FD] dark:border-sky-800/70 bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F0F9FF] dark:bg-sky-950 text-[#1D4ED8]">
                        <KeyRound className="h-4 w-4" />
                      </span>
                      <div>
                        <h2 className="text-sm sm:text-base font-bold text-[#09090B] dark:text-white">
                          {activeChild.full_name}&apos;s Student Portal Login
                        </h2>
                        <p className="text-xs text-[#52525B] dark:text-zinc-400">
                          For homework, practice quizzes &amp; attendance only (fees are never shown in Student Portal)
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold w-fit ${
                        isShared
                          ? 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669]'
                          : activeChild.student_portal_enabled
                            ? 'bg-[#FFFBEB] border border-[#FDE68A] text-[#B45309]'
                            : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {isShared
                        ? 'Shared by Tutor ✓'
                        : activeChild.student_portal_enabled
                          ? 'Active · PIN Not Shared Yet'
                          : 'Portal Disabled'}
                    </span>
                  </div>

                  {isShared ? (
                    <div className="grid gap-3 sm:grid-cols-3 pt-1">
                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                            Student ID
                          </p>
                          <p className="font-mono-num text-sm font-bold text-[#09090B] dark:text-white mt-0.5">
                            {activeChild.student_code}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(activeChild.student_code, 'id')}
                          className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-1.5 text-xs font-semibold hover:border-[#1D4ED8] cursor-pointer"
                          title="Copy Student ID"
                        >
                          {copiedCred === 'id' ? (
                            <Check className="h-3.5 w-3.5 text-[#059669]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-[#52525B]" />
                          )}
                        </button>
                      </div>

                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                            4-Digit PIN
                          </p>
                          {sharedPin ? (
                            <p className="font-mono-num text-sm font-bold tracking-widest text-[#09090B] dark:text-white mt-0.5">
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
                              className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-1.5 text-xs hover:border-[#1D4ED8] cursor-pointer"
                              aria-label={revealStudentPin ? 'Hide PIN' : 'Show PIN'}
                            >
                              {revealStudentPin ? (
                                <EyeOff className="h-3.5 w-3.5 text-[#52525B]" />
                              ) : (
                                <Eye className="h-3.5 w-3.5 text-[#52525B]" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyText(sharedPin, 'pin')}
                              className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-1.5 text-xs hover:border-[#1D4ED8] cursor-pointer"
                              title="Copy PIN"
                            >
                              {copiedCred === 'pin' ? (
                                <Check className="h-3.5 w-3.5 text-[#059669]" />
                              ) : (
                                <Copy className="h-3.5 w-3.5 text-[#52525B]" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                            Student Login Link
                          </p>
                          <Link
                            href="/student-login"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline mt-0.5"
                          >
                            Open Portal <ExternalLink className="h-3 w-3" />
                          </Link>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyText(studentPortalUrl, 'url')}
                          className="rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-1.5 text-xs hover:border-[#1D4ED8] cursor-pointer"
                          title="Copy Student Portal Link"
                        >
                          {copiedCred === 'url' ? (
                            <Check className="h-3.5 w-3.5 text-[#059669]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-[#52525B]" />
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-[#52525B] dark:text-zinc-400">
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
              <h2 className="text-lg font-bold flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-[#1D4ED8] dark:text-[#3B82F6]" />
                Homework &amp; Notebook Tasks ({childHomework.length})
              </h2>

              {childHomework.length === 0 ? (
                <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
                  No homework posted for {activeChild.level} yet!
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
                  accentColor="#1D4ED8"
                  gap={12}
                  itemClassName="!p-0 !bg-transparent !shadow-none !cursor-default"
                  items={childHomework.map((h) => ({ id: h.id, title: h.title }))}
                  renderItem={(_, idx) => {
                    const hw = childHomework[idx];
                    if (!hw) return null;
                    const st = homeworkStatus.find(
                      (hs) => hs.homework_id === hw.id && hs.student_id === activeChild.id
                    );
                    const done = st && (st.status === 'submitted' || st.status === 'checked');

                    return (
                      <div className="w-full rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 space-y-3 shadow-editorial">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 px-2.5 py-0.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                                {hw.subject}
                              </span>
                              <span className="text-xs text-[#52525B] dark:text-zinc-400">
                                Due: {hw.due_date}
                              </span>
                              {st?.status === 'checked' && (
                                <span className="rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] px-2.5 py-0.5 text-xs font-semibold">
                                  Checked by Tutor ⭐
                                </span>
                              )}
                            </div>
                            <h3 className="text-base font-semibold text-[#09090B] dark:text-white">
                              {hw.title}
                            </h3>
                            {hw.description && (
                              <p className="text-sm text-[#52525B] dark:text-zinc-300">
                                {hw.description}
                              </p>
                            )}
                            {hw.attachment_url && (
                              <img
                                src={hw.attachment_url}
                                alt="Tutor attachment"
                                className="mt-2 h-32 rounded-xl border border-[#E4E4E7] object-cover"
                              />
                            )}
                            {st?.tutor_feedback && (
                              <p className="text-xs text-[#059669] dark:text-emerald-300 font-medium pt-1">
                                Tutor Feedback: &ldquo;{st.tutor_feedback}&rdquo;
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
                                  Mark Homework Done
                                </button>
                                <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800">
                                  <Upload className="h-3.5 w-3.5 text-[#1D4ED8]" />
                                  <span>
                                    {uploadingHwId === hw.id ? 'Uploading...' : 'Upload Notebook Photo'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => handleNotebookUpload(hw.id, e)}
                                    className="hidden"
                                  />
                                </label>
                              </>
                            ) : (
                              <>
                                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-3 py-2 text-xs font-semibold text-[#059669] dark:text-emerald-300">
                                  <CheckCircle2 className="h-4 w-4" />
                                  {st?.status === 'checked' ? 'Checked' : 'Submitted'}
                                </span>
                                <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800">
                                  <Upload className="h-3.5 w-3.5 text-[#1D4ED8]" />
                                  <span>
                                    {uploadingHwId === hw.id ? 'Uploading...' : 'Upload Notebook Photo'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => handleNotebookUpload(hw.id, e)}
                                    className="hidden"
                                  />
                                </label>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
