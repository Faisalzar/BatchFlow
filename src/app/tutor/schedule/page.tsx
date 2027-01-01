'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  BellRing,
  CalendarDays,
  CalendarOff,
  Clock,
  Lock,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { DeleteHoldButton } from '@/components/ui/DeleteHoldButton';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { getTodayISO } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { ScheduleUpdateType } from '@/types/database';

const WEEKDAYS_ORDERED: Array<{ dow: number; label: string; short: string }> = [
  { dow: 1, label: 'Monday', short: 'Mon' },
  { dow: 2, label: 'Tuesday', short: 'Tue' },
  { dow: 3, label: 'Wednesday', short: 'Wed' },
  { dow: 4, label: 'Thursday', short: 'Thu' },
  { dow: 5, label: 'Friday', short: 'Fri' },
  { dow: 6, label: 'Saturday', short: 'Sat' },
  { dow: 0, label: 'Sunday', short: 'Sun' },
];

export default function TutorScheduleAndHolidaysPage() {
  const {
    activeTuition,
    students,
    tuitionParents,
    timetableSlots,
    scheduleUpdates,
    holidays,
    canAccess,
    updateTuitionSettings,
    createTimetableSlot,
    deleteTimetableSlot,
    createScheduleUpdate,
    deleteScheduleUpdate,
    createHoliday,
    deleteHoliday,
    sendPortalMessage,
  } = useClassora();

  const canSchedule = canAccess('schedule');
  const canHolidays = canAccess('holidays');

  const [activeTab, setActiveTab] = useState<'timetable' | 'updates' | 'holidays'>(
    canSchedule ? 'timetable' : 'holidays'
  );
  const [levelFilter, setLevelFilter] = useState('All');

  // Timetable modal
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [slotDay, setSlotDay] = useState<number>(1);
  const [slotLevel, setSlotLevel] = useState(activeTuition?.levels_offered[0] ?? 'All Levels');
  const [slotSubject, setSlotSubject] = useState(activeTuition?.subjects[0] ?? 'Mathematics');
  const [slotSession, setSlotSession] = useState(activeTuition?.sessions_offered[0] ?? 'Morning');
  const [slotStart, setSlotStart] = useState('16:00');
  const [slotEnd, setSlotEnd] = useState('17:15');
  const [slotTeacher, setSlotTeacher] = useState('');
  const [slotRoom, setSlotRoom] = useState('');

  // Extra class / reschedule modal
  const [updModalOpen, setUpdModalOpen] = useState(false);
  const [updType, setUpdType] = useState<ScheduleUpdateType>('extra_class');
  const [updTitle, setUpdTitle] = useState('');
  const [updLevel, setUpdLevel] = useState('All Levels');
  const [updSubject, setUpdSubject] = useState('');
  const [updDate, setUpdDate] = useState(getTodayISO());
  const [updStart, setUpdStart] = useState('10:00');
  const [updEnd, setUpdEnd] = useState('11:30');
  const [updOrigTime, setUpdOrigTime] = useState('');
  const [updNotes, setUpdNotes] = useState('');
  const [updNotify, setUpdNotify] = useState(true);

  // Holiday form
  const [holDate, setHolDate] = useState(getTodayISO());
  const [holTitle, setHolTitle] = useState('');
  const [holScope, setHolScope] = useState<'all' | 'specific'>('all');
  const [holSelectedLevels, setHolSelectedLevels] = useState<string[]>([]);
  const [holNotify, setHolNotify] = useState(true);
  const [savingHol, setSavingHol] = useState(false);

  const weeklyOffDays = activeTuition?.weekly_off_days ?? [];
  const levelsList = useMemo(
    () => ['All Levels', ...(activeTuition?.levels_offered ?? [])],
    [activeTuition?.levels_offered]
  );

  const filteredSlots = useMemo(
    () =>
      timetableSlots.filter(
        (s) => levelFilter === 'All' || s.level === levelFilter
      ),
    [timetableSlots, levelFilter]
  );

  const filteredUpdates = useMemo(
    () =>
      scheduleUpdates
        .filter((u) => levelFilter === 'All' || u.level === levelFilter || u.level === 'All Levels')
        .sort((a, b) => b.event_date.localeCompare(a.event_date)),
    [scheduleUpdates, levelFilter]
  );

  const handleToggleWeeklyOff = async (dow: number) => {
    if (!canHolidays) return;
    const next = weeklyOffDays.includes(dow)
      ? weeklyOffDays.filter((d) => d !== dow)
      : [...weeklyOffDays, dow];
    await updateTuitionSettings({ weekly_off_days: next });
    const dayName = WEEKDAYS_ORDERED.find((w) => w.dow === dow)?.label ?? 'Day';
    toast.success(
      next.includes(dow)
        ? `${dayName} set as Weekly Off — EOD Auto-Absent will automatically skip every ${dayName}.`
        : `Removed ${dayName} from Weekly Offs.`
    );
  };

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createTimetableSlot({
      level: slotLevel,
      subject: slotSubject,
      dayOfWeek: slotDay,
      startTime: slotStart,
      endTime: slotEnd,
      sessionLabel: slotSession,
      teacherName: slotTeacher,
      roomOrMode: slotRoom,
    });
    if (!res.ok) {
      toast.error(res.error || 'Could not add timetable slot.');
      return;
    }
    toast.success('Class slot added to Weekly Timetable!');
    setSlotModalOpen(false);
  };

  const handleCreateScheduleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createScheduleUpdate({
      updateType: updType,
      title: updTitle,
      level: updLevel,
      subject: updSubject,
      eventDate: updDate,
      startTime: updStart,
      endTime: updEnd,
      originalTime: updOrigTime,
      notes: updNotes,
      sendParentAlert: updNotify,
    });
    if (!res.ok) {
      toast.error(res.error || 'Could not publish schedule update.');
      return;
    }
    toast.success(
      updNotify
        ? 'Schedule update published & alerted matching Parent Portals!'
        : 'Schedule update published!'
    );
    setUpdModalOpen(false);
    setUpdTitle('');
    setUpdNotes('');
  };

  const handleCreateHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holDate || !holTitle.trim()) {
      toast.error('Please enter a holiday date and title.');
      return;
    }
    const targetLevels = holScope === 'all' ? [] : holSelectedLevels;
    if (holScope === 'specific' && targetLevels.length === 0) {
      toast.error('Select at least one batch or switch to "All Batches".');
      return;
    }
    setSavingHol(true);
    const res = await createHoliday({
      holidayDate: holDate,
      title: holTitle,
      levels: targetLevels,
      notifyParents: holNotify,
    });
    if (!res.ok) {
      setSavingHol(false);
      toast.error(res.error || 'Could not save holiday.');
      return;
    }

    if (holNotify) {
      const targetParentIds =
        targetLevels.length === 0
          ? tuitionParents.map((p) => p.id)
          : Array.from(
              new Set(
                students
                  .filter((s) => s.is_active && s.parent_id && targetLevels.includes(s.level))
                  .map((s) => s.parent_id as string)
              )
            );
      if (targetParentIds.length > 0) {
        await sendPortalMessage({
          parentIds: targetParentIds,
          title: `Class Holiday: ${holTitle.trim()} (${holDate})`,
          body: `No regular class on ${holDate} (${
            targetLevels.length ? targetLevels.join(', ') : 'All Batches'
          }) due to ${holTitle.trim()}. Attendance Auto-Absent is paused.`,
          isImportant: true,
        });
      }
    }

    setSavingHol(false);
    toast.success(`Holiday "${holTitle.trim()}" saved — EOD Auto-Absent will skip ${holDate}!`);
    setHolTitle('');
  };

  if (!canSchedule && !canHolidays) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] mx-auto" />
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
            Schedule &amp; Holiday Access Restricted
          </h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            Ask your Primary Tuition Owner to enable Schedule or Holiday permissions for your account.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role="tutor">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              Timetable, Extra Classes &amp; Holiday Calendar
            </h1>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              Manage batch schedules, post instant extra class / reschedule alerts, and mark Weekly Offs or Holidays so EOD Auto-Absent never fires on closed days.
            </p>
          </div>
          {activeTab === 'timetable' && canSchedule && (
            <button
              type="button"
              onClick={() => setSlotModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer w-fit"
            >
              <Plus className="h-4 w-4" /> Add Class Slot
            </button>
          )}
          {activeTab === 'updates' && canSchedule && (
            <button
              type="button"
              onClick={() => setUpdModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer w-fit"
            >
              <BellRing className="h-4 w-4" /> Post Extra Class / Change
            </button>
          )}
        </div>

        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-1.5 shadow-editorial">
            {canSchedule && (
              <button
                type="button"
                onClick={() => setActiveTab('timetable')}
                className={`relative rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                  activeTab === 'timetable' ? 'text-white' : 'text-[#5E454C] dark:text-rose-200/80'
                }`}
              >
                {activeTab === 'timetable' && (
                  <motion.span
                    layoutId="scheduleTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-[#BE123C] dark:bg-[#E11D48]"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" /> Weekly Timetable
                </span>
              </button>
            )}
            {canSchedule && (
              <button
                type="button"
                onClick={() => setActiveTab('updates')}
                className={`relative rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                  activeTab === 'updates' ? 'text-white' : 'text-[#5E454C] dark:text-rose-200/80'
                }`}
              >
                {activeTab === 'updates' && (
                  <motion.span
                    layoutId="scheduleTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-[#BE123C] dark:bg-[#E11D48]"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <BellRing className="h-4 w-4" /> Extra Classes &amp; Changes ({scheduleUpdates.length})
                </span>
              </button>
            )}
            {canHolidays && (
              <button
                type="button"
                onClick={() => setActiveTab('holidays')}
                className={`relative rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                  activeTab === 'holidays' ? 'text-white' : 'text-[#5E454C] dark:text-rose-200/80'
                }`}
              >
                {activeTab === 'holidays' && (
                  <motion.span
                    layoutId="scheduleTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-[#BE123C] dark:bg-[#E11D48]"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <CalendarOff className="h-4 w-4" /> Holidays &amp; Weekly Offs ({holidays.length})
                </span>
              </button>
            )}
          </div>

          {activeTab !== 'holidays' && (
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2 text-xs font-semibold outline-none focus:border-[#BE123C]"
            >
              <option value="All">All Batches &amp; Levels</option>
              {levelsList.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* TAB 1: WEEKLY TIMETABLE */}
        {activeTab === 'timetable' && canSchedule && (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {WEEKDAYS_ORDERED.map((day) => {
              const isWeeklyOff = weeklyOffDays.includes(day.dow);
              const daySlots = filteredSlots.filter((s) => s.day_of_week === day.dow);
              return (
                <div
                  key={day.dow}
                  className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 space-y-3 shadow-editorial"
                >
                  <div className="flex items-center justify-between border-b border-rose-950/10 dark:border-rose-200/10 pb-2">
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">
                        {day.label}
                      </h2>
                      {isWeeklyOff && (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C] dark:bg-[#E11D48]" />
                          Weekly Off
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSlotDay(day.dow);
                        setSlotModalOpen(true);
                      }}
                      className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>

                  {daySlots.length === 0 ? (
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/60 py-4 text-center">
                      {isWeeklyOff ? 'Class weekly off' : 'No classes scheduled'}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {daySlots.map((slot) => (
                        <div
                          key={slot.id}
                          className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4] truncate">
                              {slot.subject} · <span className="text-[#BE123C] dark:text-[#FDA4AF]">{slot.level}</span>
                            </p>
                            <p className="font-mono-num text-[#5E454C] dark:text-rose-200/75 flex items-center gap-1">
                              <Clock className="h-3 w-3" /> {slot.start_time} – {slot.end_time} ({slot.session_label})
                            </p>
                            {(slot.teacher_name || slot.room_or_mode) && (
                              <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                                {[slot.teacher_name, slot.room_or_mode].filter(Boolean).join(' · ')}
                              </p>
                            )}
                          </div>
                          <DeleteHoldButton
                            size="xs"
                            label="Delete"
                            doneLabel="Removed"
                            title="Hold to delete slot"
                            onConfirmDelete={() => void deleteTimetableSlot(slot.id)}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 2: EXTRA CLASSES & RESCHEDULE ALERTS */}
        {activeTab === 'updates' && canSchedule && (
          <div className="space-y-3">
            {filteredUpdates.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-12 text-center space-y-3">
                <BellRing className="h-9 w-9 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
                <p className="text-sm font-semibold">No Extra Classes or Time Changes Posted</p>
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75 max-w-md mx-auto">
                  Need a Sunday doubt lecture or shifting Evening 5 PM to 6 PM? Post it here to alert parents via Push, Portal Inbox &amp; WhatsApp.
                </p>
              </div>
            ) : (
              filteredUpdates.map((upd) => {
                const typeLabel =
                  upd.update_type === 'extra_class'
                    ? 'Extra Class'
                    : upd.update_type === 'rescheduled'
                      ? 'Rescheduled'
                      : 'Cancelled';
                const badgeCls =
                  upd.update_type === 'extra_class'
                    ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                    : upd.update_type === 'rescheduled'
                      ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                      : 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]';

                return (
                  <div
                    key={upd.id}
                    className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-editorial"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badgeCls}`}>
                          {typeLabel}
                        </span>
                        <span className="text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                          · {upd.level}
                        </span>
                        <span className="font-mono-num text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                          {upd.event_date}
                          {upd.start_time ? ` · ${upd.start_time}${upd.end_time ? `–${upd.end_time}` : ''}` : ''}
                        </span>
                      </div>
                      <p className="font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">{upd.title}</p>
                      {(upd.original_time || upd.notes) && (
                        <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                          {upd.original_time ? `Earlier: ${upd.original_time} · ` : ''}
                          {upd.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {activeTuition && (
                        <button
                          type="button"
                          onClick={() =>
                            sendWhatsAppNotification({
                              tuition: activeTuition,
                              type: 'schedule_alert',
                              data: {
                                studentName: '',
                                scheduleType: typeLabel,
                                scheduleTitle: upd.title,
                                level: upd.level,
                                subject: upd.subject,
                                date: upd.event_date,
                                scheduleTime: upd.start_time
                                  ? `${upd.start_time}${upd.end_time ? ` – ${upd.end_time}` : ''}`
                                  : undefined,
                                remarks: upd.notes,
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" /> WhatsApp Alert
                        </button>
                      )}
                      <DeleteHoldButton
                        size="xs"
                        label="Delete"
                        doneLabel="Removed"
                        onConfirmDelete={() => void deleteScheduleUpdate(upd.id)}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* TAB 3: HOLIDAYS & WEEKLY OFFS */}
        {activeTab === 'holidays' && canHolidays && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5 space-y-5">
              {/* Weekly Off Selector */}
              <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-3 shadow-editorial">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#059669]" />
                  <h2 className="font-bold text-base text-[#1B0D11] dark:text-[#FDF2F4]">
                    Weekly Off Days (Auto-Skip Absent)
                  </h2>
                </div>
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                  Toggle your regular weekly off day(s). Midnight EOD Auto-Absent automatically skips these days so students aren&apos;t marked Absent on Sundays or holidays.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {WEEKDAYS_ORDERED.map((day) => {
                    const active = weeklyOffDays.includes(day.dow);
                    return (
                      <button
                        key={day.dow}
                        type="button"
                        onClick={() => void handleToggleWeeklyOff(day.dow)}
                        className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#059669] border-[#059669] text-white shadow-sm'
                            : 'bg-[#FAF5F5] dark:bg-[#140409] border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80'
                        }`}
                      >
                        {day.short} {active ? '✓' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Declare Specific Holiday */}
              <form
                onSubmit={handleCreateHoliday}
                className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-4 shadow-editorial"
              >
                <h2 className="font-bold text-base text-[#1B0D11] dark:text-[#FDF2F4] flex items-center gap-2">
                  <CalendarOff className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" /> Declare Tuition Holiday
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Holiday Date *</label>
                    <input
                      type="date"
                      required
                      value={holDate}
                      onChange={(e) => setHolDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Applies To</label>
                    <select
                      value={holScope}
                      onChange={(e) => setHolScope(e.target.value as 'all' | 'specific')}
                      className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
                    >
                      <option value="all">All Batches (Full Class Off)</option>
                      <option value="specific">Specific Levels Only</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Holiday Reason / Title *</label>
                  <input
                    required
                    value={holTitle}
                    onChange={(e) => setHolTitle(e.target.value)}
                    placeholder="e.g., Diwali Vacation / Republic Day"
                    className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
                  />
                </div>

                {holScope === 'specific' && (
                  <div className="flex flex-wrap gap-1.5">
                    {(activeTuition?.levels_offered ?? []).map((lvl) => {
                      const picked = holSelectedLevels.includes(lvl);
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() =>
                            setHolSelectedLevels((prev) =>
                              picked ? prev.filter((x) => x !== lvl) : [...prev, lvl]
                            )
                          }
                          className={`rounded-lg px-2.5 py-1 text-xs font-semibold border cursor-pointer ${
                            picked
                              ? 'bg-[#BE123C] border-[#BE123C] dark:bg-[#E11D48] dark:border-[#E11D48] text-white'
                              : 'bg-[#FAF5F5] dark:bg-[#140409] border-rose-950/15 dark:border-rose-200/15'
                          }`}
                        >
                          {lvl}
                        </button>
                      );
                    })}
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={holNotify}
                    onChange={(e) => setHolNotify(e.target.checked)}
                    className="rounded accent-[#BE123C]"
                  />
                  Send instant ! Important Holiday Notice to Parents&apos; Portals
                </label>

                <button
                  type="submit"
                  disabled={savingHol}
                  className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50 cursor-pointer"
                >
                  {savingHol ? 'Saving Holiday...' : 'Save Holiday & Auto-Skip Absent'}
                </button>
              </form>
            </div>

            {/* Holidays List */}
            <div className="lg:col-span-7 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-4 shadow-editorial">
              <h2 className="font-bold text-base text-[#1B0D11] dark:text-[#FDF2F4]">
                Declared Holiday Dates ({holidays.length})
              </h2>
              {holidays.length === 0 ? (
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-10 text-center">
                  No specific holiday dates declared yet. Weekly off days toggled on the left also skip Auto-Absent automatically.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {holidays.map((h) => (
                    <div
                      key={h.id}
                      className="rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/75 dark:bg-[#BE123C]/15 p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">
                          {h.title}
                        </p>
                        <p className="text-xs text-[#BE123C] dark:text-[#FDA4AF] font-mono-num">
                          {h.holiday_date} ·{' '}
                          {h.levels.length === 0 ? 'All Batches' : h.levels.join(', ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {activeTuition && (
                          <button
                            type="button"
                            onClick={() =>
                              sendWhatsAppNotification({
                                tuition: activeTuition,
                                type: 'holiday_notice',
                                data: {
                                  studentName: '',
                                  holidayTitle: h.title,
                                  date: h.holiday_date,
                                  level: h.levels.length === 0 ? 'All Batches' : h.levels.join(', '),
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] hover:bg-[#16A34A] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <WhatsAppIcon className="h-3 w-3" /> Share
                          </button>
                        )}
                        <DeleteHoldButton
                          size="xs"
                          label="Delete"
                          doneLabel="Removed"
                          onConfirmDelete={() => void deleteHoliday(h.id)}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Add Weekly Timetable Slot Modal */}
      <Modal
        open={slotModalOpen}
        onClose={() => setSlotModalOpen(false)}
        title="Add Weekly Timetable Class"
        subtitle="Visible to matching Parents and Student Portals"
      >
        <form onSubmit={handleCreateSlot} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Day of Week *</label>
              <select
                value={slotDay}
                onChange={(e) => setSlotDay(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              >
                {WEEKDAYS_ORDERED.map((d) => (
                  <option key={d.dow} value={d.dow}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Session *</label>
              <select
                value={slotSession}
                onChange={(e) => setSlotSession(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              >
                {(activeTuition?.sessions_offered ?? ['Morning', 'Evening']).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Level / Batch *</label>
              <select
                value={slotLevel}
                onChange={(e) => setSlotLevel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              >
                {levelsList.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Subject *</label>
              <input
                required
                value={slotSubject}
                onChange={(e) => setSlotSubject(e.target.value)}
                placeholder="Mathematics / Physics"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Start Time *</label>
              <input
                required
                type="time"
                value={slotStart}
                onChange={(e) => setSlotStart(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">End Time *</label>
              <input
                required
                type="time"
                value={slotEnd}
                onChange={(e) => setSlotEnd(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Teacher (Optional)</label>
              <input
                value={slotTeacher}
                onChange={(e) => setSlotTeacher(e.target.value)}
                placeholder="Prof. Zariwala"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Room / Mode</label>
              <input
                value={slotRoom}
                onChange={(e) => setSlotRoom(e.target.value)}
                placeholder="Hall A / Online"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            Save Timetable Slot
          </button>
        </form>
      </Modal>

      {/* Post Extra Class / Reschedule Alert Modal */}
      <Modal
        open={updModalOpen}
        onClose={() => setUpdModalOpen(false)}
        title="Post Extra Class or Reschedule Alert"
        subtitle="Instantly visible to Parents & Students with optional Push Notification"
      >
        <form onSubmit={handleCreateScheduleUpdate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Update Type</label>
              <select
                value={updType}
                onChange={(e) => setUpdType(e.target.value as ScheduleUpdateType)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              >
                <option value="extra_class">Extra Class</option>
                <option value="rescheduled">Time Rescheduled</option>
                <option value="cancelled">Class Cancelled</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Batch / Level</label>
              <select
                value={updLevel}
                onChange={(e) => setUpdLevel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              >
                {levelsList.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Title / Topic *</label>
            <input
              required
              value={updTitle}
              onChange={(e) => setUpdTitle(e.target.value)}
              placeholder="e.g., Sunday Maths Board Doubt Lecture"
              className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Date *</label>
              <input
                type="date"
                required
                value={updDate}
                onChange={(e) => setUpdDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">New Start</label>
              <input
                type="time"
                value={updStart}
                onChange={(e) => setUpdStart(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">End Time</label>
              <input
                type="time"
                value={updEnd}
                onChange={(e) => setUpdEnd(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          {updType === 'rescheduled' && (
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Original Timing (Optional)</label>
              <input
                value={updOrigTime}
                onChange={(e) => setUpdOrigTime(e.target.value)}
                placeholder="e.g., 5:00 PM – 6:00 PM"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Subject (Optional)</label>
              <input
                value={updSubject}
                onChange={(e) => setUpdSubject(e.target.value)}
                placeholder="Physics / Maths"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75">Notes</label>
              <input
                value={updNotes}
                onChange={(e) => setUpdNotes(e.target.value)}
                placeholder="Bring NCERT textbook"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={updNotify}
              onChange={(e) => setUpdNotify(e.target.checked)}
              className="rounded accent-[#BE123C]"
            />
            Send instant ! Important Notification to Parents&apos; Portals
          </label>

          <button
            type="submit"
            className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            Publish Update
          </button>
        </form>
      </Modal>
    </DashboardShell>
  );
}
