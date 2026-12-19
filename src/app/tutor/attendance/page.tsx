'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Calendar,
  CalendarOff,
  CheckCheck,
  Clock,
  Lock,
  QrCode,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import {
  AlphabetJumpBar,
  AlphabetSectionHeader,
} from '@/components/tutor/AlphabetJumpBar';
import { QrCheckInModal } from '@/components/tutor/QrCheckInModal';
import { ClickSpark } from '@/components/reactbits';
import { CorrectionRequestModal } from '@/components/ui/CorrectionRequestModal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import {
  formatJoinDateShort,
  getStudentAlphabetLetter,
  groupStudentsByAlphabet,
  isStudentJoinedOnDate,
  sortStudentsAlphabetically,
} from '@/lib/alphabet';
import { AUTO_ABSENT_NOTE, isHolidayOrWeeklyOffDate } from '@/lib/attendance-eod';
import { useClassora } from '@/lib/data-provider';
import { detectActiveSession, getTodayISO } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { Attendance, AttendanceStatus } from '@/types/database';

function isAutoEodRecord(rec?: Attendance): boolean {
  return Boolean(
    rec &&
      (rec.is_auto_eod === true ||
        (rec.is_auto_eod === undefined &&
          rec.status === 'absent' &&
          rec.notes === AUTO_ABSENT_NOTE))
  );
}

function AnimatedCheckIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
      <motion.path
        d="M3.5 8.5L6.5 11.5L12.5 4.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={false}
        animate={{ pathLength: active ? 1 : 0.99, opacity: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
      />
    </svg>
  );
}

export default function TutorAttendancePage() {
  const {
    currentUser,
    activeTuition,
    students,
    attendance,
    holidays,
    correctionRequests,
    canAccess,
    markAttendance,
    markAllRegularsPresent,
    checkInStudentByQr,
    submitCorrectionRequest,
    consumeUnlockedEdit,
    refreshCorrectionRequests,
  } = useClassora();

  React.useEffect(() => {
    void refreshCorrectionRequests();
    const onFocus = () => void refreshCorrectionRequests();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshCorrectionRequests]);

  const canManageAttendance = canAccess('attendance');
  const sessions = activeTuition?.sessions_offered ?? ['Morning', 'Evening'];
  const levels = activeTuition?.levels_offered ?? [];

  const todayRef = useRef(getTodayISO());
  const todayIst = getTodayISO();
  const [selectedDate, setSelectedDate] = useState(todayRef.current);
  const isTodaySelected = selectedDate === todayIst;
  const [attCorrectionTarget, setAttCorrectionTarget] = useState<{
    studentId: string;
    studentName: string;
    currentStatus: AttendanceStatus | null;
    isAutoEod: boolean;
  } | null>(null);
  const [reqAttStatus, setReqAttStatus] = useState<AttendanceStatus | 'clear'>('present');
  const [activeSession, setActiveSession] = useState(() => detectActiveSession(sessions));
  const [qrOpen, setQrOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('qr') === '1' && canManageAttendance) {
      setQrOpen(true);
    }
  }, [canManageAttendance]);

  // Keep selectedDate rolled forward when a kept-open PWA tab wakes up on a new IST day
  useEffect(() => {
    const syncDateRollover = () => {
      const liveToday = getTodayISO();
      if (liveToday !== todayRef.current) {
        const prevToday = todayRef.current;
        todayRef.current = liveToday;
        setSelectedDate((curr) => (curr === prevToday ? liveToday : curr));
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') syncDateRollover();
    };
    window.addEventListener('focus', syncDateRollover);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', syncDateRollover);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);
  const [levelFilter, setLevelFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLetter, setSelectedLetter] = useState('All');

  const effectiveSession = sessions.includes(activeSession)
    ? activeSession
    : sessions[0] ?? 'Morning';

  const allActiveStudents = useMemo(() => students.filter((s) => s.is_active), [students]);

  const activeStudents = useMemo(
    () => allActiveStudents.filter((s) => isStudentJoinedOnDate(s, selectedDate)),
    [allActiveStudents, selectedDate]
  );

  const hiddenFutureJoinCount = allActiveStudents.length - activeStudents.length;

  const baseFilteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = activeStudents.filter((s) => {
      if (levelFilter !== 'All' && s.level !== levelFilter) return false;
      if (q) {
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.level.toLowerCase().includes(q) ||
          s.student_code.toLowerCase().includes(q)
        );
      }
      return true;
    });
    return sortStudentsAlphabetically(matched);
  }, [activeStudents, levelFilter, searchQuery]);

  const sortedAndFiltered = useMemo(() => {
    if (selectedLetter === 'All') return baseFilteredStudents;
    return baseFilteredStudents.filter(
      (s) => getStudentAlphabetLetter(s.full_name) === selectedLetter
    );
  }, [baseFilteredStudents, selectedLetter]);

  const groupedAttendanceStudents = useMemo(
    () => groupStudentsByAlphabet(sortedAndFiltered),
    [sortedAndFiltered]
  );

  const getRecordFor = (studentId: string, sessionName: string) =>
    attendance.find(
      (a) =>
        a.student_id === studentId &&
        a.attendance_date === selectedDate &&
        a.session === sessionName
    );

  const getStatusFor = (studentId: string, sessionName: string): AttendanceStatus | null => {
    return getRecordFor(studentId, sessionName)?.status ?? null;
  };

  const handleMark = async (studentId: string, status: AttendanceStatus) => {
    const targetDate = selectedDate;
    const targetSession = effectiveSession;
    const previousRecord = getRecordFor(studentId, targetSession);
    const stu = students.find((s) => s.id === studentId);

    if (targetDate !== getTodayISO()) {
      toast.error('Past dates are locked. Request Super Admin correction to mark or edit past attendance.');
      return;
    }

    if (previousRecord) {
      toast.error(
        `Attendance for ${stu?.full_name ?? 'Student'} (${targetSession}) is locked once marked. Request Super Admin to edit.`
      );
      return;
    }

    const ok = await markAttendance({
      studentId,
      date: targetDate,
      session: targetSession,
      status,
    });
    if (!ok) return;

    toast.success(
      `${stu?.full_name ?? 'Student'} marked ${status.toUpperCase()} (${targetSession}) — Locked ✓`
    );
  };

  const handleMarkAllRegulars = async () => {
    const count = await markAllRegularsPresent({
      date: selectedDate,
      session: effectiveSession,
    });
    if (count > 0) {
      toast.success(`Marked ${count} ${effectiveSession} regular students Present!`);
    }
  };

  const sessionCounts = useMemo(() => {
    const eligibleIds = new Set(activeStudents.map((s) => s.id));
    const dayRows = attendance.filter(
      (a) =>
        a.attendance_date === selectedDate &&
        a.session === effectiveSession &&
        eligibleIds.has(a.student_id)
    );
    return {
      present: dayRows.filter((r) => r.status === 'present').length,
      late: dayRows.filter((r) => r.status === 'late').length,
      absent: dayRows.filter((r) => r.status === 'absent').length,
    };
  }, [attendance, activeStudents, selectedDate, effectiveSession]);

  const selectedOffStatus = useMemo(
    () =>
      isHolidayOrWeeklyOffDate({
        dateStr: selectedDate,
        weeklyOffDays: activeTuition?.weekly_off_days,
        holidays,
      }),
    [selectedDate, activeTuition?.weekly_off_days, holidays]
  );

  if (!canManageAttendance) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] mx-auto" />
          <h1 className="text-xl font-bold text-[#09090B] dark:text-white">Attendance Access Restricted</h1>
          <p className="text-sm text-[#52525B] dark:text-zinc-400">
            Your Co-Teacher role does not include Attendance &amp; QR Check-In permissions.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      role="tutor"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
    >
      <div className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
              Flexible Session Attendance
            </h1>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
              Handles Morning, Evening, drop-in batches &amp; 1-second QR check-in. Unmarked students auto-mark Absent at midnight unless a Holiday / Weekly Off applies.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-2">
              <Calendar className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-medium outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setQrOpen(true)}
              disabled={activeStudents.length === 0 || !isTodaySelected}
              title={
                !isTodaySelected
                  ? 'Live 20s QR check-in works for Today only'
                  : 'Scan Live 20s Student QR Pass'
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm disabled:opacity-50 cursor-pointer"
            >
              <QrCode className="h-4 w-4" />
              Live QR Check-In
            </button>

            <ClickSpark shape="star" sparkColor={['#059669', '#34D399', '#10B981']} sparkCount={10}>
              <motion.button
                whileTap={{ scale: 0.96 }}
                type="button"
                onClick={handleMarkAllRegulars}
                disabled={activeStudents.length === 0 || !isTodaySelected}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="h-4 w-4" />
                Mark Unmarked Regulars Present
              </motion.button>
            </ClickSpark>
          </div>
        </div>

        {!isTodaySelected && (
          <div className="rounded-2xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#92400E] dark:text-amber-200">
            <span className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-[#B45309]" />
              <strong>Viewing Locked Date ({selectedDate}):</strong> Tutors can only mark Today ({todayIst} IST). Use <strong>Request Admin Edit</strong> on any student to adjust past attendance.
            </span>
          </div>
        )}

        {selectedOffStatus.isOff && (
          <div className="rounded-2xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#0369A1] dark:text-sky-200">
            <div className="flex items-center gap-2">
              <CalendarOff className="h-4 w-4 shrink-0" />
              <span>
                <strong>{selectedDate} is marked Off ({selectedOffStatus.reason})</strong> — Midnight EOD Auto-Absent automatically skips this date. You can still manually mark an extra class if needed.
              </span>
            </div>
            <Link href="/tutor/schedule" className="font-semibold underline">
              Holiday Calendar →
            </Link>
          </div>
        )}

        {/* Shared-Element Spring Session Toggle + Summary */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-3.5 shadow-editorial">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-[#52525B] dark:text-zinc-400 mr-1.5">
              Active Session:
            </span>
            {sessions.map((slot) => {
              const isSelected = effectiveSession === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setActiveSession(slot)}
                  className={`relative rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    isSelected
                      ? 'text-white'
                      : 'text-[#52525B] dark:text-zinc-300 hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800'
                  }`}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="attendanceSessionPill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6]"
                    />
                  )}
                  <span className="relative z-10">{slot}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-xs font-semibold font-mono-num">
            <span className="text-[#059669]">Present: {sessionCounts.present}</span>
            <span className="text-[#B45309]">Late: {sessionCounts.late}</span>
            <span className="text-[#BE123C]">Absent: {sessionCounts.absent}</span>
          </div>
        </div>

        {/* Search & Dynamic Level Filter Pills */}
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2.5 md:max-w-sm">
            <Search className="h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search any student or drop-in by name / ID..."
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {['All', ...levels].map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                  levelFilter === lvl
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] dark:bg-[#3B82F6] text-white'
                    : 'border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] text-[#52525B] dark:text-zinc-300 hover:bg-[#F0F9FF]/60'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        {/* Students List */}
        {hiddenFutureJoinCount > 0 && (
          <div className="rounded-xl border border-[#BAE6FD] dark:border-sky-800/60 bg-[#F0F9FF]/70 dark:bg-sky-950/30 px-3.5 py-2 text-xs text-[#0369A1] dark:text-sky-300">
            {hiddenFutureJoinCount} student{hiddenFutureJoinCount === 1 ? '' : 's'} joined after{' '}
            <strong>{formatJoinDateShort(selectedDate)}</strong> and{' '}
            {hiddenFutureJoinCount === 1 ? 'is' : 'are'} excluded for this date.
          </div>
        )}

        {activeStudents.length > 0 && (
          <AlphabetJumpBar
            students={baseFilteredStudents}
            selectedLetter={selectedLetter}
            onSelectLetter={setSelectedLetter}
          />
        )}

        {activeStudents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E4E4E7] dark:border-white/10 p-10 text-center space-y-3 bg-white dark:bg-[#121215]">
            <p className="text-sm font-semibold text-[#09090B] dark:text-zinc-200">
              {allActiveStudents.length > 0
                ? `No enrolled students had joined on or before ${formatJoinDateShort(selectedDate)}.`
                : 'No students enrolled yet.'}
            </p>
            {allActiveStudents.length === 0 && (
              <Link
                href="/tutor/students"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6] px-4 py-2 text-xs font-semibold text-white"
              >
                <UserPlus className="h-4 w-4" /> Add Your First Student
              </Link>
            )}
          </div>
        ) : sortedAndFiltered.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B] space-y-2.5">
            <p>No students match this filter.</p>
            {selectedLetter !== 'All' && (
              <button
                type="button"
                onClick={() => setSelectedLetter('All')}
                className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3.5 py-1.5 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Show All Letters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {groupedAttendanceStudents.map((group) => (
              <div key={`att-grp-${group.letter}`} className="space-y-2.5">
                <AlphabetSectionHeader letter={group.letter} count={group.items.length} />
                {group.items.map((stu, idx) => {
                  const activeRecord = getRecordFor(stu.id, effectiveSession);
                  const currentStatus = activeRecord?.status ?? null;
                  const isAutoEodAbsent = isAutoEodRecord(activeRecord);
                  const isRegular =
                    stu.usual_slot.toLowerCase() === effectiveSession.toLowerCase() ||
                    stu.usual_slot.toLowerCase() === 'both';

                  return (
                    <motion.div
                      key={stu.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.2, delay: Math.min(idx * 0.025, 0.2) }}
                      className="w-full rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-editorial"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-semibold text-[#09090B] dark:text-white">
                            {stu.full_name}
                          </span>
                          <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 px-2 py-0.5 text-[11px] font-semibold text-[#1D4ED8] dark:text-sky-300">
                            {stu.level}
                          </span>
                          {!isRegular && (
                            <span className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-[#52525B] dark:text-zinc-300">
                              Drop-In ({stu.usual_slot})
                            </span>
                          )}
                          {isAutoEodAbsent && (
                            <span
                              title="Automatically marked absent at end of day"
                              className="rounded-lg bg-[#FFF1F2] dark:bg-rose-950/50 border border-[#FECDD3] dark:border-rose-800 px-2 py-0.5 text-[10px] font-semibold text-[#BE123C] dark:text-rose-300"
                            >
                              Auto-Absent (EOD)
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          {sessions.map((slot) => {
                            const slotStatus = getStatusFor(stu.id, slot);
                            const badgeEmoji =
                          slotStatus === 'present'
                            ? '✅'
                            : slotStatus === 'late'
                              ? '🕒'
                              : slotStatus === 'absent'
                                ? '❌'
                                : '⏳';
                        return (
                          <span
                            key={slot}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium border ${
                              slot === effectiveSession
                                ? 'border-[#BAE6FD] dark:border-sky-700 bg-[#F0F9FF] dark:bg-sky-950/40 text-[#1D4ED8] dark:text-sky-200'
                                : 'border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 text-[#52525B] dark:text-zinc-400'
                            }`}
                          >
                            {slot} {badgeEmoji}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(() => {
                      const attRecordId = `${stu.id}|${selectedDate}|${effectiveSession}`;
                      const activeUnlock = correctionRequests.find(
                        (r) =>
                          r.record_type === 'attendance' &&
                          r.record_id === attRecordId &&
                          r.status === 'approved'
                      );
                      const pendingReq = correctionRequests.find(
                        (r) =>
                          r.record_type === 'attendance' &&
                          r.record_id === attRecordId &&
                          r.status === 'pending'
                      );

                      if (activeUnlock) {
                        const handleUnlockedAtt = async (
                          nextStatus: AttendanceStatus | 'clear'
                        ) => {
                          const res = await consumeUnlockedEdit({
                            requestId: activeUnlock.id,
                            recordType: 'attendance',
                            recordId: attRecordId,
                            editPayload: {
                              studentId: stu.id,
                              date: selectedDate,
                              session: effectiveSession,
                              status: nextStatus,
                            },
                          });
                          if (!res.ok) {
                            toast.error(res.error || 'Could not apply unlocked edit.');
                            return;
                          }
                          toast.success(
                            `Updated ${stu.full_name} (${effectiveSession}) -> ${nextStatus.toUpperCase()} & relocked!`
                          );
                        };

                        return (
                          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#A7F3D0] dark:border-emerald-700/70 bg-[#ECFDF5]/80 dark:bg-emerald-950/30 p-1.5">
                            <span className="inline-flex items-center gap-1 px-2 text-[11px] font-bold text-[#059669] dark:text-emerald-300">
                              <Lock className="h-3 w-3" />
                              Admin Unlocked (1 Edit):
                            </span>
                            {(['present', 'late', 'absent'] as AttendanceStatus[]).map((stOpt) => (
                              <button
                                key={stOpt}
                                type="button"
                                onClick={() => void handleUnlockedAtt(stOpt)}
                                className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize cursor-pointer ${
                                  currentStatus === stOpt
                                    ? 'bg-[#059669] text-white'
                                    : 'bg-white dark:bg-zinc-900 border border-[#E4E4E7] dark:border-white/10 hover:border-[#059669]'
                                }`}
                              >
                                {stOpt}
                              </button>
                            ))}
                            {currentStatus !== null && (
                              <button
                                type="button"
                                onClick={() => void handleUnlockedAtt('clear')}
                                className="rounded-lg bg-white dark:bg-zinc-900 border border-[#FECDD3] px-2.5 py-1 text-xs font-semibold text-[#BE123C] cursor-pointer"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        );
                      }

                      const isRowLocked = currentStatus !== null || !isTodaySelected;
                      if (isRowLocked) {
                        return (
                          <>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                                currentStatus === 'present'
                                  ? 'bg-[#059669] text-white'
                                  : currentStatus === 'late'
                                    ? 'bg-[#D97706] text-white'
                                    : currentStatus === 'absent'
                                      ? 'bg-[#BE123C] text-white'
                                      : 'border border-[#E4E4E7] dark:border-white/10 bg-zinc-100 dark:bg-zinc-900 text-[#52525B] dark:text-zinc-300'
                              }`}
                            >
                              <Lock className="h-3.5 w-3.5" />
                              {currentStatus
                                ? `${currentStatus.toUpperCase()} · Locked`
                                : 'Past Date · Locked'}
                            </span>
                            {pendingReq ? (
                              <span className="inline-flex items-center gap-1 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/30 px-3 py-2 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                                Pending Admin Approval
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setAttCorrectionTarget({
                                    studentId: stu.id,
                                    studentName: stu.full_name,
                                    currentStatus,
                                    isAutoEod: isAutoEodAbsent,
                                  });
                                  setReqAttStatus(currentStatus === 'absent' || !currentStatus ? 'present' : 'absent');
                                }}
                                className="inline-flex items-center gap-1 rounded-xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 px-3 py-2 text-xs font-semibold text-[#B45309] dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                              >
                                Request Admin Edit
                              </button>
                            )}
                          </>
                        );
                      }

                      return (
                        <>
                          <ClickSpark shape="star" sparkColor={['#059669', '#34D399', '#10B981']} sparkCount={10}>
                            <motion.button
                              whileTap={{ scale: 0.94 }}
                              type="button"
                              onClick={() => handleMark(stu.id, 'present')}
                              className="inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-[#09090B] dark:text-zinc-200 hover:bg-[#ECFDF5] hover:text-[#059669] transition-colors cursor-pointer"
                            >
                              <AnimatedCheckIcon active={false} />
                              Present
                            </motion.button>
                          </ClickSpark>

                          <motion.button
                            whileTap={{ scale: 0.94 }}
                            type="button"
                            onClick={() => handleMark(stu.id, 'late')}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs font-semibold text-[#09090B] dark:text-zinc-200 hover:bg-[#FFFBEB] hover:text-[#B45309] transition-colors cursor-pointer"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            Late
                          </motion.button>

                          <motion.button
                            whileTap={{ scale: 0.94 }}
                            type="button"
                            onClick={() => handleMark(stu.id, 'absent')}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs font-semibold text-[#09090B] dark:text-zinc-200 hover:bg-[#FFF1F2] hover:text-[#BE123C] transition-colors cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                            Absent
                          </motion.button>
                        </>
                      );
                    })()}

                    {currentStatus === 'absent' && activeTuition && (
                      <motion.button
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        whileTap={{ scale: 0.95 }}
                        type="button"
                        onClick={() =>
                          sendWhatsAppNotification({
                            tuition: activeTuition,
                            recipientPhone: stu.parent_phone,
                            fallbackStudentPhone: stu.student_phone,
                            type: 'absent_alert',
                            data: {
                              studentName: stu.full_name,
                              level: stu.level,
                              date: selectedDate,
                              session: effectiveSession,
                            },
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-3 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        Alert on WhatsApp
                      </motion.button>
                    )}
                  </div>
                </motion.div>
              );
            })}
              </div>
            ))}
          </div>
        )}
      </div>

      <QrCheckInModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        sessionName={effectiveSession}
        dateStr={selectedDate}
        onScanCode={(rawToken) =>
          checkInStudentByQr({
            rawToken,
            session: effectiveSession,
            date: selectedDate,
          })
        }
      />

      <CorrectionRequestModal
        open={Boolean(attCorrectionTarget && activeTuition)}
        onClose={() => setAttCorrectionTarget(null)}
        title="Request Attendance Correction"
        summaryText={
          attCorrectionTarget
            ? `${attCorrectionTarget.studentName} (${effectiveSession} · ${selectedDate}) is currently ${attCorrectionTarget.currentStatus ? attCorrectionTarget.currentStatus.toUpperCase() : 'UNMARKED (Past Date)'}${attCorrectionTarget.isAutoEod ? ' · Auto-Absent EOD' : ''}.`
            : ''
        }
        onSubmitReason={async (reason) => {
          if (!attCorrectionTarget || !activeTuition) {
            return { ok: false, error: 'Missing attendance target.' };
          }
          return submitCorrectionRequest({
            tuitionId: activeTuition.id,
            recordType: 'attendance',
            recordId: `${attCorrectionTarget.studentId}|${selectedDate}|${effectiveSession}`,
            studentId: attCorrectionTarget.studentId,
            studentName: attCorrectionTarget.studentName,
            summaryTitle: `Attendance (${selectedDate} · ${effectiveSession}) — ${attCorrectionTarget.studentName}`,
            currentValue: {
              status: attCorrectionTarget.currentStatus ?? 'unmarked',
              isAutoEod: attCorrectionTarget.isAutoEod,
              date: selectedDate,
              session: effectiveSession,
            },
            requestedValue: {
              studentId: attCorrectionTarget.studentId,
              date: selectedDate,
              session: effectiveSession,
              status: reqAttStatus,
            },
            reason,
            requestedByRole: 'tutor',
            requestedByName: currentUser?.full_name || 'Tutor',
            requestedById: currentUser?.id ?? null,
          });
        }}
      >
        <div>
          <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
            Requested New Attendance Status *
          </label>
          <select
            value={reqAttStatus}
            onChange={(e) => setReqAttStatus(e.target.value as AttendanceStatus | 'clear')}
            className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs font-semibold outline-none focus:border-[#1D4ED8]"
          >
            <option value="present">Present</option>
            <option value="late">Late</option>
            <option value="absent">Absent</option>
            <option value="clear">Clear / Remove Mark</option>
          </select>
        </div>
      </CorrectionRequestModal>
    </DashboardShell>
  );
}
