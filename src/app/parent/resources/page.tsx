'use client';

import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CalendarDays,
  CalendarOff,
  Clock,
  ExternalLink,
  FileText,
  FolderOpen,
  ZoomIn,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SiblingSwitcher } from '@/components/parent/SiblingSwitcher';
import { UnlinkedParentConnectCard } from '@/components/parent/UnlinkedParentConnectCard';
import { ExpandableSearch } from '@/components/ui/ExpandableSearch';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { useClassora } from '@/lib/data-provider';
import { getTodayISO } from '@/lib/upi';
import { sanitizeSafeUrl } from '@/lib/sanitize';
import { StudyMaterialCategory } from '@/types/database';

const WEEKDAYS_ORDERED = [
  { dow: 1, label: 'Monday' },
  { dow: 2, label: 'Tuesday' },
  { dow: 3, label: 'Wednesday' },
  { dow: 4, label: 'Thursday' },
  { dow: 5, label: 'Friday' },
  { dow: 6, label: 'Saturday' },
  { dow: 0, label: 'Sunday' },
];

const CAT_LABELS: Record<StudyMaterialCategory, string> = {
  notes: 'Chapter Notes',
  formula_sheet: 'Formula Sheet',
  pyq: 'Past Papers (PYQs)',
  worksheet: 'DPP / Worksheet',
  link: 'Video / Drive Link',
};

function isPdfUrl(url: string): boolean {
  return /\.pdf(\?|$)/i.test(url);
}

export default function ParentResourcesPage() {
  const {
    activeTuition,
    activeChild,
    studyMaterials,
    timetableSlots,
    scheduleUpdates,
    holidays,
  } = useClassora();

  const [tab, setTab] = useState<'materials' | 'schedule'>('materials');
  const [catFilter, setCatFilter] = useState<'all' | StudyMaterialCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const today = getTodayISO();

  const childMaterials = useMemo(() => {
    if (!activeChild) return [];
    const q = searchQuery.trim().toLowerCase();
    return studyMaterials
      .filter((m) => {
        if (m.level !== 'All Levels' && m.level !== activeChild.level) return false;
        if (catFilter !== 'all' && m.category !== catFilter) return false;
        if (q) {
          return (
            m.title.toLowerCase().includes(q) ||
            m.subject.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        return b.created_at.localeCompare(a.created_at);
      });
  }, [activeChild, studyMaterials, catFilter, searchQuery]);

  const childTimetable = useMemo(() => {
    if (!activeChild) return [];
    return timetableSlots.filter(
      (s) => s.level === 'All Levels' || s.level === activeChild.level
    );
  }, [activeChild, timetableSlots]);

  const childUpdates = useMemo(() => {
    if (!activeChild) return [];
    return scheduleUpdates
      .filter(
        (u) =>
          u.event_date >= today &&
          (u.level === 'All Levels' || u.level === activeChild.level)
      )
      .sort((a, b) => a.event_date.localeCompare(b.event_date));
  }, [activeChild, scheduleUpdates, today]);

  const childHolidays = useMemo(() => {
    if (!activeChild) return [];
    return holidays
      .filter(
        (h) =>
          h.holiday_date >= today &&
          (h.levels.length === 0 || h.levels.includes(activeChild.level))
      )
      .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date));
  }, [activeChild, holidays, today]);

  const weeklyOffDays = activeTuition?.weekly_off_days ?? [];

  return (
    <DashboardShell role="parent">
      <div className="space-y-6">
        <SiblingSwitcher />

        {!activeChild ? (
          <UnlinkedParentConnectCard />
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                Notes Vault &amp; Weekly Timetable
              </h1>
              <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
                Permanent formula sheets, revision PYQs, weekly batch timings &amp; holidays for{' '}
                <strong>{activeChild.full_name}</strong> ({activeChild.level}).
              </p>
            </div>

            <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-1.5 shadow-editorial">
              <button
                type="button"
                onClick={() => setTab('materials')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                  tab === 'materials'
                    ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-sm'
                    : 'text-[#5E454C] dark:text-rose-200/80'
                }`}
              >
                <FolderOpen className="h-4 w-4" /> Notes &amp; PYQ Vault ({childMaterials.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('schedule')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                  tab === 'schedule'
                    ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-sm'
                    : 'text-[#5E454C] dark:text-rose-200/80'
                }`}
              >
                <CalendarDays className="h-4 w-4" /> Timetable &amp; Holidays ({childHolidays.length + childUpdates.length})
              </button>
            </div>

            {tab === 'materials' ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 flex flex-wrap items-center gap-3">
                  <ExpandableSearch
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Search notes, subjects, PYQs"
                    expandedWidthClass="w-full sm:w-64"
                  />
                  <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => setCatFilter('all')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                        catFilter === 'all' ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white' : 'bg-[#FAF5F5] dark:bg-[#140409]'
                      }`}
                    >
                      All
                    </button>
                    {(Object.keys(CAT_LABELS) as StudyMaterialCategory[]).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setCatFilter(k)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                          catFilter === k ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white' : 'bg-[#FAF5F5] dark:bg-[#140409]'
                        }`}
                      >
                        {CAT_LABELS[k]}
                      </button>
                    ))}
                  </div>
                </div>

                {childMaterials.length === 0 ? (
                  <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
                    No study materials shared for {activeChild.level} yet.
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {childMaterials.map((mat) => {
                      const safeFiles = (mat.file_urls ?? [])
                        .map((u) => sanitizeSafeUrl(u, { allowDataImage: true, allowRelative: true }))
                        .filter(Boolean);
                      const imgs = safeFiles.filter((u) => !isPdfUrl(u));
                      const pdfs = safeFiles
                        .map((u) => sanitizeSafeUrl(u, { allowDataImage: false, allowRelative: true }))
                        .filter((u) => Boolean(u) && isPdfUrl(u));
                      const safeExtUrl = sanitizeSafeUrl(mat.external_url, {
                        allowDataImage: false,
                        allowRelative: false,
                      });
                      return (
                        <div
                          key={mat.id}
                          className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-2.5 shadow-editorial"
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-md bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2 py-0.5 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                              {CAT_LABELS[mat.category] ?? mat.category}
                            </span>
                            <span className="text-[11px] font-semibold text-[#5E454C] dark:text-rose-200/80">
                              {mat.subject}
                            </span>
                            {mat.is_pinned && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309] dark:text-amber-300">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                Pinned
                              </span>
                            )}
                          </div>
                          <h3 className="font-bold text-base text-[#1B0D11] dark:text-[#FDF2F4]">
                            {mat.title}
                          </h3>
                          {mat.description && (
                            <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                              {mat.description}
                            </p>
                          )}

                          {imgs.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {imgs.map((u, idx) => (
                                <button
                                  key={`${mat.id}-pimg-${idx}`}
                                  type="button"
                                  onClick={() =>
                                    setLightbox({ images: imgs, index: idx, title: mat.title })
                                  }
                                  className="group relative h-16 w-16 overflow-hidden rounded-xl border border-rose-950/15 dark:border-rose-200/15 cursor-pointer"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={u} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white">
                                    <ZoomIn className="h-4 w-4" />
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          {(pdfs.length > 0 || safeExtUrl) && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {pdfs.map((p, idx) => (
                                <a
                                  key={`${mat.id}-ppdf-${idx}`}
                                  href={p}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  download={`Notes_${idx + 1}.pdf`}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]"
                                >
                                  <FileText className="h-3.5 w-3.5" /> Open PDF {pdfs.length > 1 ? `#${idx + 1}` : ''}
                                </a>
                              ))}
                              {safeExtUrl && (
                                <a
                                  href={safeExtUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" /> Open Resource Link
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                {(childUpdates.length > 0 || childHolidays.length > 0) && (
                  <div className="grid gap-3 md:grid-cols-2">
                    {childUpdates.map((u) => (
                      <div
                        key={u.id}
                        className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB]/60 dark:bg-amber-950/30 p-4 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-bold text-[#B45309] uppercase">
                            <BellRing className="h-3.5 w-3.5" /> {u.update_type.replace('_', ' ')}
                          </span>
                          <span className="font-mono-num font-semibold">{u.event_date}</span>
                        </div>
                        <p className="font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">{u.title}</p>
                        <p className="text-[#5E454C] dark:text-rose-200/80">
                          {u.start_time ? `${u.start_time}${u.end_time ? `–${u.end_time}` : ''}` : ''}{' '}
                          {u.notes ? `· ${u.notes}` : ''}
                        </p>
                      </div>
                    ))}
                    {childHolidays.map((h) => (
                      <div
                        key={h.id}
                        className="rounded-2xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/75 dark:bg-[#BE123C]/15 p-4 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-bold text-[#BE123C] dark:text-[#FDA4AF] uppercase">
                            <CalendarOff className="h-3.5 w-3.5" /> Holiday · Class Closed
                          </span>
                          <span className="font-mono-num font-semibold">{h.holiday_date}</span>
                        </div>
                        <p className="font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">{h.title}</p>
                        <p className="text-[#5E454C] dark:text-rose-200/80">
                          Applies to: {h.levels.length === 0 ? 'All Batches' : h.levels.join(', ')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {WEEKDAYS_ORDERED.map((day) => {
                    const isOff = weeklyOffDays.includes(day.dow);
                    const slots = childTimetable.filter((s) => s.day_of_week === day.dow);
                    return (
                      <div
                        key={day.dow}
                        className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 space-y-2.5 shadow-editorial"
                      >
                        <div className="flex items-center justify-between border-b border-rose-950/10 dark:border-rose-200/10 pb-2">
                          <h3 className="font-bold text-sm">{day.label}</h3>
                          {isOff && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                              <span className="h-1.5 w-1.5 rounded-full bg-[#BE123C] dark:bg-[#E11D48]" />
                              Weekly Off
                            </span>
                          )}
                        </div>
                        {slots.length === 0 ? (
                          <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-4 text-center">
                            {isOff ? 'Holiday / Weekly Off' : 'No batch scheduled'}
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {slots.map((slot) => (
                              <div
                                key={slot.id}
                                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-2.5 text-xs space-y-0.5"
                              >
                                <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                                  {slot.subject}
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
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <ImageLightboxModal
        open={Boolean(lightbox)}
        onClose={() => setLightbox(null)}
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? 0}
        title={lightbox?.title ?? 'Study Material'}
      />
    </DashboardShell>
  );
}
