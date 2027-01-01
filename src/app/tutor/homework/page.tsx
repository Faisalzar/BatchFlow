'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Edit2,
  Lock,
  MessageSquare,
  Plus,
  RotateCcw,
  Star,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { useTheme } from '@/components/providers/ThemeProvider';
import { AnimatedList } from '@/components/reactbits';
import { CorrectionRequestModal } from '@/components/ui/CorrectionRequestModal';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { computeHomeworkApprovalStars } from '@/lib/media';
import {
  isHomeworkOverdue,
  normalizeMediaUrls,
  sortHomeworkNewestFirst,
} from '@/lib/media';
import { getTodayISO } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { Homework, HomeworkTargetType } from '@/types/database';

export default function TutorHomeworkPage() {
  const { theme } = useTheme();
  const {
    mode,
    supabaseEnabled,
    currentUser,
    activeTuition,
    students,
    homework,
    homeworkStatus,
    correctionRequests,
    refreshWorkspace,
    createHomework,
    updateHomework,
    updateHomeworkStatus,
    submitCorrectionRequest,
    consumeUnlockedEdit,
    refreshCorrectionRequests,
    uploadMediaFile,
    canAccess,
  } = useClassora();
  const canHomework = canAccess('homework');

  useEffect(() => {
    void refreshCorrectionRequests();
    const onFocus = () => void refreshCorrectionRequests();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshCorrectionRequests]);

  const [hwCorrectionTarget, setHwCorrectionTarget] = useState<{
    homeworkId: string;
    homeworkTitle: string;
    studentId: string;
    studentName: string;
    currentStatus: string;
    currentFeedback: string;
  } | null>(null);
  const [hwCorrectionKind, setHwCorrectionKind] = useState<'homework_reopen' | 'homework_review'>('homework_reopen');
  const [hwCorrectionStatus, setHwCorrectionStatus] = useState<'checked' | 'needs_revision'>('needs_revision');
  const [hwCorrectionFeedback, setHwCorrectionFeedback] = useState('');

  const [missingNoteSchema, setMissingNoteSchema] = useState(false);

  useEffect(() => {
    if (mode !== 'supabase' || !supabaseEnabled) {
      setMissingNoteSchema(false);
      return;
    }
    let active = true;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    supabase
      .from('homework_status')
      .select('student_note')
      .limit(1)
      .then(({ error }) => {
        if (!active) return;
        const msg = (error?.message ?? '').toLowerCase();
        if (
          error &&
          (error.code === '42703' ||
            error.code === 'PGRST204' ||
            msg.includes('student_note'))
        ) {
          setMissingNoteSchema(true);
        } else {
          setMissingNoteSchema(false);
        }
      });
    return () => {
      active = false;
    };
  }, [mode, supabaseEnabled]);

  const today = getTodayISO();
  const levels = activeTuition?.levels_offered ?? [];
  const subjects = activeTuition?.subjects ?? ['Mathematics', 'Science', 'English'];

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingHomework, setEditingHomework] = useState<Homework | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState(subjects[0] ?? 'Mathematics');
  const [targetType, setTargetType] = useState<HomeworkTargetType>('level');
  const [targetLevel, setTargetLevel] = useState(levels[0] ?? '');
  const [targetStudentIds, setTargetStudentIds] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState(today);
  const [attachmentUrls, setAttachmentUrls] = useState<string[]>([]);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [savingHw, setSavingHw] = useState(false);

  const [inspectHwId, setInspectHwId] = useState<string | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState<Record<string, string>>({});
  const [hwFilter, setHwFilter] = useState<'all' | 'done' | 'not_done'>('all');

  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const inspectHw = useMemo(
    () => (inspectHwId ? homework.find((h) => h.id === inspectHwId) ?? null : null),
    [homework, inspectHwId]
  );

  const activeStudents = useMemo(() => students.filter((s) => s.is_active), [students]);

  const sortedHomework = useMemo(() => sortHomeworkNewestFirst(homework), [homework]);

  const isHwAllDone = (hw: Homework) => {
    const targets =
      hw.target_type === 'level'
        ? activeStudents.filter((s) => s.level === hw.target_level)
        : activeStudents.filter((s) => hw.target_student_ids?.includes(s.id));
    if (targets.length === 0) return false;
    return targets.every((stu) => {
      const st = homeworkStatus.find(
        (x) => x.homework_id === hw.id && x.student_id === stu.id
      );
      return st?.status === 'checked';
    });
  };

  const doneHwCount = useMemo(
    () => sortedHomework.filter((hw) => isHwAllDone(hw)).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sortedHomework, activeStudents, homeworkStatus]
  );

  const notDoneHwCount = sortedHomework.length - doneHwCount;

  const filteredHomework = useMemo(() => {
    if (hwFilter === 'done') return sortedHomework.filter((hw) => isHwAllDone(hw));
    if (hwFilter === 'not_done') return sortedHomework.filter((hw) => !isHwAllDone(hw));
    return sortedHomework;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hwFilter, sortedHomework, activeStudents, homeworkStatus]);

  const openCreateDrawer = () => {
    setEditingHomework(null);
    setTitle('');
    setDescription('');
    setSubject(subjects[0] ?? 'Mathematics');
    setTargetType('level');
    setTargetLevel(levels[0] ?? '');
    setTargetStudentIds([]);
    setDueDate(today);
    setAttachmentUrls([]);
    setDrawerOpen(true);
  };

  const openEditDrawer = (hw: Homework) => {
    setEditingHomework(hw);
    setTitle(hw.title);
    setDescription(hw.description || '');
    setSubject(hw.subject || subjects[0] || 'Mathematics');
    setTargetType(hw.target_type);
    setTargetLevel(hw.target_level || levels[0] || '');
    setTargetStudentIds(hw.target_student_ids ?? []);
    setDueDate(hw.due_date || today);
    setAttachmentUrls(normalizeMediaUrls(hw.attachment_urls, hw.attachment_url));
    setDrawerOpen(true);
  };

  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploadingFiles(true);
    const results = await Promise.all(
      files.map((file) => uploadMediaFile(file, 'homework-media'))
    );
    const uploaded = results.filter((u): u is string => Boolean(u));
    setUploadingFiles(false);

    if (uploaded.length > 0) {
      setAttachmentUrls((prev) => Array.from(new Set([...prev, ...uploaded])));
      toast.success(
        uploaded.length === 1
          ? '1 attachment page uploaded!'
          : `${uploaded.length} attachment pages uploaded!`
      );
    } else {
      toast.error('Could not upload selected image(s).');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (targetType === 'specific_students' && targetStudentIds.length === 0) {
      toast.error('Select at least one student for personalized homework.');
      return;
    }

    const payload = {
      title,
      description,
      subject,
      target_type: targetType,
      target_level: targetType === 'level' ? targetLevel || levels[0] : null,
      target_student_ids: targetType === 'specific_students' ? targetStudentIds : null,
      attachment_url: attachmentUrls[0] ?? null,
      attachment_urls: attachmentUrls,
      due_date: dueDate,
    };

    setSavingHw(true);
    if (editingHomework) {
      const res = await updateHomework(editingHomework.id, payload);
      setSavingHw(false);
      if (!res.ok) {
        toast.error(res.error || 'Could not update homework.');
        return;
      }
      toast.success('Homework updated!');
    } else {
      await createHomework(payload);
      setSavingHw(false);
      toast.success('Homework assigned!');
    }

    setDrawerOpen(false);
    setEditingHomework(null);
    setTitle('');
    setDescription('');
    setTargetStudentIds([]);
    setAttachmentUrls([]);
  };

  const getTargetedStudents = (hw: Homework) => {
    if (hw.target_type === 'level') {
      return activeStudents.filter((s) => s.level === hw.target_level);
    }
    return activeStudents.filter((s) => hw.target_student_ids?.includes(s.id));
  };

  const shareHomeworkWhatsApp = (hw: Homework) => {
    if (!activeTuition) return;
    const targets = getTargetedStudents(hw);
    const firstPhone = targets.find((t) => t.parent_phone || t.student_phone);
    sendWhatsAppNotification({
      tuition: activeTuition,
      recipientPhone: firstPhone?.parent_phone,
      fallbackStudentPhone: firstPhone?.student_phone,
      type: 'daily_homework',
      data: {
        studentName: '',
        level:
          hw.target_type === 'level'
            ? hw.target_level ?? 'All'
            : `${targets.length} Selected Students`,
        subject: hw.subject,
        homeworkTitle: hw.title,
        homeworkDescription: hw.description,
        dueDate: hw.due_date,
      },
    });
  };

  if (!canHomework) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">Homework Manager Restricted</h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            Your Co-Teacher account does not have Homework &amp; Notebook Review permission.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role="tutor">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              Notebook &amp; Assignment Manager
            </h1>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              Assign level-wide work or personalized student tasks, upload board photos, and check notebook submissions.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateDrawer}
            className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Assign Homework / Notes
          </button>
        </div>

        {missingNoteSchema && (
          <div className="rounded-2xl border border-[#FDE68A] dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/40 p-4 text-xs text-[#92400E] dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0" />
                Database Migration 010 Required for Student Written Notes
              </p>
              <p>
                Run <code className="font-mono-num">supabase/migrations/010_homework_student_note_and_storage_stats.sql</code> in Supabase SQL Editor so student notes submitted on homework appear below.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const sqlSnippet = `ALTER TABLE public.homework_status ADD COLUMN IF NOT EXISTS student_note text;
DROP FUNCTION IF EXISTS public.submit_student_homework(uuid, uuid, uuid, text);
DROP FUNCTION IF EXISTS public.submit_student_homework(uuid, uuid, uuid, text, jsonb);
DROP FUNCTION IF EXISTS public.submit_student_homework(uuid, uuid, uuid, text, jsonb, text);
CREATE OR REPLACE FUNCTION public.submit_student_homework(p_student_id uuid, p_tuition_id uuid, p_homework_id uuid, p_photo_url text DEFAULT NULL, p_photo_urls jsonb DEFAULT NULL, p_student_note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row public.homework_status; v_urls jsonb := '[]'::jsonb; v_first text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.students s JOIN public.tuitions t ON t.id = s.tuition_id WHERE s.id = p_student_id AND s.tuition_id = p_tuition_id AND s.student_portal_enabled = true AND s.is_active = true AND t.is_active = true) THEN
    RAISE EXCEPTION 'Unauthorized or paused student portal';
  END IF;
  IF p_photo_urls IS NOT NULL AND jsonb_typeof(p_photo_urls) = 'array' THEN
    SELECT coalesce(jsonb_agg(elem), '[]'::jsonb) INTO v_urls FROM jsonb_array_elements_text(p_photo_urls) AS elem WHERE trim(elem) <> '';
  ELSIF p_photo_url IS NOT NULL AND trim(p_photo_url) <> '' THEN
    v_urls := jsonb_build_array(trim(p_photo_url));
  END IF;
  v_first := CASE WHEN jsonb_array_length(v_urls) > 0 THEN v_urls->>0 ELSE NULL END;
  INSERT INTO public.homework_status (tuition_id, homework_id, student_id, status, submission_photo_url, submission_photo_urls, student_note, updated_at)
  VALUES (p_tuition_id, p_homework_id, p_student_id, 'submitted', v_first, v_urls, nullif(trim(coalesce(p_student_note, '')), ''), now())
  ON CONFLICT (homework_id, student_id) DO UPDATE SET
    status = 'submitted'::public.homework_status_enum,
    submission_photo_url = CASE WHEN p_photo_urls IS NOT NULL THEN v_first ELSE coalesce(v_first, public.homework_status.submission_photo_url) END,
    submission_photo_urls = CASE WHEN p_photo_urls IS NOT NULL THEN v_urls WHEN jsonb_array_length(v_urls) > 0 THEN v_urls ELSE public.homework_status.submission_photo_urls END,
    student_note = CASE WHEN p_student_note IS NOT NULL THEN nullif(trim(p_student_note), '') ELSE public.homework_status.student_note END,
    updated_at = now()
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row);
END; $$;
GRANT EXECUTE ON FUNCTION public.submit_student_homework(uuid, uuid, uuid, text, jsonb, text) TO anon, authenticated;
NOTIFY pgrst, 'reload schema';`;
                await navigator.clipboard.writeText(sqlSnippet);
                toast.success('Copied Migration 010 SQL — paste & run in Supabase SQL Editor!');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B45309] hover:bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white shrink-0 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" /> Copy Migration 010 SQL
            </button>
          </div>
        )}

        {sortedHomework.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${sortedHomework.length})` },
                { id: 'not_done', label: `Not Done (${notDoneHwCount})` },
                { id: 'done', label: `Done (${doneHwCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setHwFilter(f.id)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                  hwFilter === f.id
                    ? 'border-[#BE123C] bg-[#BE123C] text-white dark:border-[#E11D48] dark:bg-[#E11D48]'
                    : 'border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}

        {filteredHomework.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-rose-950/20 dark:border-rose-200/20 bg-white dark:bg-[#19050B] p-10 text-center space-y-3">
            <BookOpen className="h-9 w-9 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
            <p className="text-lg font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              {sortedHomework.length === 0
                ? 'No Homework Assigned Yet'
                : hwFilter === 'done'
                  ? 'No Completed Homework Yet'
                  : 'All Homework Approved & Done!'}
            </p>
            <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
              {sortedHomework.length === 0
                ? 'Tap “Assign Homework / Notes” to post daily notebook practice or worksheets.'
                : 'Switch filter above to view all homework assignments.'}
            </p>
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
            items={filteredHomework.map((h) => ({ id: h.id, title: h.title }))}
            renderItem={(_, idx) => {
              const hw = filteredHomework[idx];
              if (!hw) return null;
              const targets = getTargetedStudents(hw);
              const statuses = targets.map((stu) =>
                homeworkStatus.find((x) => x.homework_id === hw.id && x.student_id === stu.id)
              );
              const checkedCount = statuses.filter((st) => st?.status === 'checked').length;
              const submittedPendingReview = statuses.filter(
                (st) => st?.status === 'submitted'
              ).length;
              const revisionNeededCount = statuses.filter(
                (st) => st?.status === 'needs_revision'
              ).length;
              const submittedOrCheckedCount = checkedCount + submittedPendingReview;
              const overduePendingCount = statuses.filter((st) =>
                isHomeworkOverdue(hw.due_date, st?.status ?? 'pending', today)
              ).length;

              const isAllDone = targets.length > 0 && checkedCount === targets.length;
              const isOverdueCard = !isAllDone && overduePendingCount > 0;
              const hwImages = normalizeMediaUrls(hw.attachment_urls, hw.attachment_url);

              return (
                <div
                  className={`w-full rounded-2xl border p-5 shadow-editorial space-y-3 transition-colors ${
                    isAllDone
                      ? 'border-[#6EE7B7] bg-[#ECFDF5]/85 dark:border-emerald-700/70 dark:bg-emerald-950/30'
                      : isOverdueCard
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
                        <span className="rounded-lg bg-[#FAF5F5] dark:bg-[#260912] border border-rose-950/15 dark:border-rose-200/15 px-2.5 py-0.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                          {hw.target_type === 'level'
                            ? `Batch: ${hw.target_level}`
                            : `Specific: ${targets.map((t) => t.full_name.split(' ')[0]).join(', ')}`}
                        </span>
                        <span className="text-xs font-mono-num text-[#5E454C] dark:text-rose-200/75">
                          Due: {hw.due_date}
                        </span>
                        {isAllDone && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#D1FAE5]/70 dark:bg-emerald-900/40 px-2 py-0.5 text-[11px] font-semibold text-[#047857] dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" /> All Done
                          </span>
                        )}
                        {isOverdueCard && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FFE4E6]/80 dark:bg-rose-900/40 px-2 py-0.5 text-[11px] font-semibold text-[#BE123C] dark:text-rose-300">
                            <AlertTriangle className="h-3 w-3" /> {overduePendingCount} Overdue
                          </span>
                        )}
                        {submittedPendingReview > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2 py-0.5 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                            {submittedPendingReview} For Review
                          </span>
                        )}
                        {revisionNeededCount > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#FFFBEB] dark:bg-amber-900/40 border border-[#FDE68A]/70 px-2 py-0.5 text-[11px] font-semibold text-[#B45309] dark:text-amber-300">
                            <RotateCcw className="h-3 w-3" /> {revisionNeededCount} Needs Revision
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                        {hw.title}
                      </h3>
                      {hw.description && (
                        <p className="text-sm text-[#5E454C] dark:text-rose-200/80">{hw.description}</p>
                      )}
                      {hwImages.length > 0 && (
                        <div className="pt-2 flex flex-wrap gap-2">
                          {hwImages.map((src, imgIdx) => (
                            <button
                              key={`${hw.id}-img-${imgIdx}`}
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  images: hwImages,
                                  index: imgIdx,
                                  title: hw.title,
                                })
                              }
                              title="Click to enlarge attachment"
                              className="group relative h-24 w-24 sm:h-28 sm:w-28 overflow-hidden rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] cursor-zoom-in"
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
                                <ZoomIn className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                              </span>
                              {hwImages.length > 1 && (
                                <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-mono-num text-white">
                                  {imgIdx + 1}/{hwImages.length}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditDrawer(hw)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInspectHwId(hw.id);
                          void refreshWorkspace();
                        }}
                        className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3.5 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer"
                      >
                        Submissions ({submittedOrCheckedCount}/{targets.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => shareHomeworkWhatsApp(hw)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-3.5 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        Share on WhatsApp
                      </button>
                    </div>
                  </div>
                </div>
              );
            }}
          />
        )}
      </div>

      <Modal
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        drawer
        title={editingHomework ? 'Edit Homework / Study Notes' : 'Assign Homework / Study Notes'}
        subtitle="Target an entire level or pick individual students. Supports multi-page photos."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Assignment / Notebook Task *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder='e.g., "Maths Ex 3.2 Q1–Q4 in notebook"'
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2.5 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            />
          </div>

          <div className="grid gap-3 grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              >
                {Array.from(new Set([...subjects, 'General'])).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1.5">Assign To</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTargetType('level')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                  targetType === 'level'
                    ? 'border-[#BE123C] bg-[#BE123C] dark:border-[#E11D48] dark:bg-[#E11D48] text-white'
                    : 'border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
                }`}
              >
                By Level / Course
              </button>
              <button
                type="button"
                onClick={() => setTargetType('specific_students')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                  targetType === 'specific_students'
                    ? 'border-[#BE123C] bg-[#BE123C] dark:border-[#E11D48] dark:bg-[#E11D48] text-white'
                    : 'border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
                }`}
              >
                Specific Students
              </button>
            </div>
          </div>

          {targetType === 'level' ? (
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Target Level / Course</label>
              <select
                value={targetLevel}
                onChange={(e) => setTargetLevel(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2.5 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              >
                {levels.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1.5">
                Select Students ({targetStudentIds.length} selected)
              </label>
              <div className="max-h-44 overflow-y-auto space-y-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-2.5">
                {activeStudents.map((stu) => {
                  const checked = targetStudentIds.includes(stu.id);
                  return (
                    <label
                      key={stu.id}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-[#FFF1F2] dark:hover:bg-[#260912] text-xs cursor-pointer"
                    >
                      <span>
                        <strong>{stu.full_name}</strong> ({stu.level})
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setTargetStudentIds((prev) =>
                            checked ? prev.filter((id) => id !== stu.id) : [...prev, stu.id]
                          )
                        }
                        className="accent-[#BE123C] dark:accent-[#E11D48]"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Instructions / Notes</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write instructions, page numbers, or practice tips..."
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            />
          </div>

          <div className="space-y-2.5">
            <label className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] cursor-pointer hover:bg-[#FFF1F2] dark:hover:bg-[#260912]">
              <Upload className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
              <span>
                {uploadingFiles
                  ? 'Uploading pages...'
                  : attachmentUrls.length > 0
                    ? `Add More Pages (${attachmentUrls.length} attached)`
                    : 'Attach Whiteboard / Worksheet Photos (1 or more)'}
              </span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleAttachment}
                className="hidden"
              />
            </label>

            {attachmentUrls.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {attachmentUrls.map((src, i) => (
                  <div
                    key={`draft-att-${i}`}
                    className="relative h-20 w-20 rounded-xl border border-rose-950/15 dark:border-rose-200/15 overflow-hidden bg-[#FAF5F5] dark:bg-[#140409]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={src}
                      alt={`Page ${i + 1}`}
                      loading="lazy"
                      decoding="async"
                      onClick={() =>
                        setLightbox({
                          images: attachmentUrls,
                          index: i,
                          title: title || 'Homework Attachment',
                        })
                      }
                      className="h-full w-full object-cover cursor-zoom-in"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setAttachmentUrls((prev) => prev.filter((_, idx) => idx !== i))
                      }
                      aria-label={`Remove page ${i + 1}`}
                      className="absolute top-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-[#BE123C] cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                    <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[9px] font-mono-num text-white">
                      P{i + 1}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={uploadingFiles || savingHw}
            className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-3 text-sm font-semibold text-white shadow cursor-pointer disabled:opacity-60"
          >
            {savingHw
              ? 'Saving...'
              : editingHomework
                ? 'Save Homework Changes'
                : 'Publish Homework'}
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(inspectHw)}
        onClose={() => setInspectHwId(null)}
        title={inspectHw?.title}
        subtitle={`Due ${inspectHw?.due_date ?? ''} · Inspect uploaded pages & mark done`}
        maxWidthClass="max-w-2xl"
      >
        {inspectHw && (
          <div className="space-y-3">
            {getTargetedStudents(inspectHw).map((stu) => {
              const st = homeworkStatus.find(
                (hs) => hs.homework_id === inspectHw.id && hs.student_id === stu.id
              );
              const statusVal = st?.status ?? 'pending';
              const isOverdue = isHomeworkOverdue(inspectHw.due_date, statusVal, today);
              const subImages = normalizeMediaUrls(
                st?.submission_photo_urls,
                st?.submission_photo_url
              );
              const draftKey = `${inspectHw.id}:${stu.id}`;
              const draft = feedbackDraft[draftKey] ?? st?.tutor_feedback ?? '';

              return (
                <div
                  key={stu.id}
                  className={`rounded-2xl border p-3.5 space-y-2.5 ${
                    statusVal === 'checked'
                      ? 'border-[#6EE7B7] bg-[#ECFDF5]/80 dark:border-emerald-800 dark:bg-emerald-950/30'
                      : statusVal === 'needs_revision'
                        ? 'border-[#FDBA74] bg-[#FFFBEB]/90 dark:border-amber-700 dark:bg-amber-950/30'
                        : isOverdue
                          ? 'border-[#FDA4AF] bg-[#FFF1F2]/85 dark:border-rose-800 dark:bg-rose-950/30'
                          : statusVal === 'submitted'
                            ? 'border-[#FECDD3] bg-[#FFF1F2]/70 dark:border-rose-300/20 dark:bg-[#BE123C]/15'
                            : 'border-rose-950/15 dark:border-rose-200/15'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">{stu.full_name}</p>
                      <p className="text-xs text-[#5E454C] dark:text-rose-200/75">{stu.level}</p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold ${
                        statusVal === 'checked'
                          ? 'bg-[#D1FAE5]/70 text-[#047857] dark:bg-emerald-900/40 dark:text-emerald-300'
                          : statusVal === 'needs_revision'
                            ? 'bg-[#FEF3C7]/80 text-[#B45309] dark:bg-amber-900/40 dark:text-amber-300'
                            : isOverdue
                              ? 'bg-[#FFE4E6]/80 text-[#BE123C] dark:bg-rose-900/40 dark:text-rose-300'
                              : statusVal === 'submitted'
                                ? 'bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3] dark:bg-[#BE123C]/25 dark:border-rose-300/20 dark:text-[#FDA4AF]'
                                : 'bg-[#FAF5F5] text-[#5E454C] dark:bg-[#260912] dark:text-rose-200/75'
                      }`}
                    >
                      {statusVal === 'checked'
                        ? `Done ✓ (+${st?.stars_awarded || computeHomeworkApprovalStars(inspectHw.due_date, today)} ⭐)`
                        : statusVal === 'needs_revision'
                          ? 'Wrong · Resubmit ❌'
                          : isOverdue
                            ? 'Overdue ❌'
                            : statusVal === 'submitted'
                              ? 'Submitted · Review'
                              : 'Pending'}
                    </span>
                  </div>

                  {st?.student_note && (
                    <div className="rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-white dark:bg-[#19050B] px-3.5 py-2.5 text-xs text-[#1B0D11] dark:text-[#FDF2F4] flex items-start gap-2 shadow-xs">
                      <MessageSquare className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF] block text-[11px] uppercase tracking-wider">
                          Student Note
                        </span>
                        <p className="whitespace-pre-wrap break-words mt-0.5 text-xs">
                          &ldquo;{st.student_note}&rdquo;
                        </p>
                      </div>
                    </div>
                  )}

                  {subImages.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {subImages.map((src, sIdx) => (
                        <button
                          key={`${stu.id}-sub-${sIdx}`}
                          type="button"
                          onClick={() =>
                            setLightbox({
                              images: subImages,
                              index: sIdx,
                              title: `${stu.full_name} — ${inspectHw.title}`,
                            })
                          }
                          title="Click to inspect submission page"
                          className="group relative h-24 w-24 overflow-hidden rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] cursor-zoom-in"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={src}
                            alt={`${stu.full_name} page ${sIdx + 1}`}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors">
                            <ZoomIn className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                          </span>
                          {subImages.length > 1 && (
                            <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[9px] font-mono-num text-white">
                              {sIdx + 1}/{subImages.length}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {(() => {
                    const hwRecordId = `${inspectHw.id}|${stu.id}`;
                    const activeReviewUnlock = correctionRequests.find(
                      (r) =>
                        r.record_type === 'homework_review' &&
                        r.record_id === hwRecordId &&
                        r.status === 'approved'
                    );
                    const pendingHwReq = correctionRequests.find(
                      (r) =>
                        (r.record_type === 'homework_review' || r.record_type === 'homework_reopen') &&
                        r.record_id === hwRecordId &&
                        r.status === 'pending'
                    );

                    if (activeReviewUnlock) {
                      return (
                        <div className="space-y-2 rounded-xl border border-[#A7F3D0] dark:border-emerald-800/70 bg-[#ECFDF5]/80 dark:bg-emerald-950/30 p-3">
                          <p className="text-[11px] font-bold text-[#059669] dark:text-emerald-300 flex items-center gap-1.5">
                            <Lock className="h-3.5 w-3.5" />
                            Admin Unlocked Review (1 Edit Allowed before relocking)
                          </p>
                          <input
                            type="text"
                            value={draft}
                            onChange={(e) =>
                              setFeedbackDraft((prev) => ({ ...prev, [draftKey]: e.target.value }))
                            }
                            placeholder="Updated remark / feedback..."
                            className="w-full min-w-0 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#140409] px-3 py-2 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#059669]"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await consumeUnlockedEdit({
                                  requestId: activeReviewUnlock.id,
                                  recordType: 'homework_review',
                                  recordId: hwRecordId,
                                  editPayload: {
                                    homeworkId: inspectHw.id,
                                    studentId: stu.id,
                                    status: 'needs_revision',
                                    tutorFeedback: draft.trim() || 'Needs revision',
                                  },
                                });
                                if (!res.ok) {
                                  toast.error(res.error || 'Could not update review.');
                                  return;
                                }
                                toast.warning(`Updated ${stu.full_name}'s review to Wrong & relocked!`);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-3 py-1.5 text-xs font-semibold text-[#BE123C] cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" /> Wrong · Save &amp; Relock
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await consumeUnlockedEdit({
                                  requestId: activeReviewUnlock.id,
                                  recordType: 'homework_review',
                                  recordId: hwRecordId,
                                  editPayload: {
                                    homeworkId: inspectHw.id,
                                    studentId: stu.id,
                                    status: 'checked',
                                    tutorFeedback: draft.trim() || 'Checked ⭐',
                                  },
                                });
                                if (!res.ok) {
                                  toast.error(res.error || 'Could not approve review.');
                                  return;
                                }
                                toast.success(`Approved ${stu.full_name}'s homework & relocked!`);
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-[#059669] hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approve Done · Save &amp; Relock
                            </button>
                          </div>
                        </div>
                      );
                    }

                    if (statusVal === 'checked' || statusVal === 'needs_revision') {
                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white/80 dark:bg-[#140409] px-3 py-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#5E454C] dark:text-rose-200/80">
                            <Lock className="h-3.5 w-3.5 text-[#059669]" />
                            Review Locked ({statusVal === 'checked' ? 'Approved ✓' : 'Marked Wrong'})
                          </span>
                          {pendingHwReq ? (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-2.5 py-1 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                              Pending Admin Approval
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setHwCorrectionTarget({
                                  homeworkId: inspectHw.id,
                                  homeworkTitle: inspectHw.title,
                                  studentId: stu.id,
                                  studentName: stu.full_name,
                                  currentStatus: statusVal,
                                  currentFeedback: st?.tutor_feedback ?? '',
                                });
                                setHwCorrectionKind('homework_review');
                                setHwCorrectionStatus(statusVal === 'checked' ? 'needs_revision' : 'checked');
                                setHwCorrectionFeedback(st?.tutor_feedback ?? '');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 px-2.5 py-1 text-[11px] font-semibold text-[#B45309] dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                            >
                              Request Admin Reopen / Update
                            </button>
                          )}
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={draft}
                          onChange={(e) =>
                            setFeedbackDraft((prev) => ({ ...prev, [draftKey]: e.target.value }))
                          }
                          placeholder="Remark / feedback (required if marking Wrong)"
                          className="w-full min-w-0 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#140409] px-3 py-2 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                        />
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!draft.trim()) {
                                toast.error(
                                  'Please enter a remark explaining what is wrong so the student knows what to fix.'
                                );
                                return;
                              }
                              await updateHomeworkStatus({
                                homeworkId: inspectHw.id,
                                studentId: stu.id,
                                status: 'needs_revision',
                                tutorFeedback: draft.trim(),
                              });
                              toast.warning(
                                `Marked ${stu.full_name}'s homework Wrong — review locked.`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#FECDD3] dark:border-rose-800 bg-[#FFF1F2] dark:bg-rose-950/60 hover:bg-rose-100 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-rose-300 cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Wrong · Lock Review
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await updateHomeworkStatus({
                                homeworkId: inspectHw.id,
                                studentId: stu.id,
                                status: 'checked',
                                tutorFeedback: draft.trim() || 'Checked ⭐',
                              });
                              const awarded = res.starsAwarded;
                              toast.success(
                                `Approved ${stu.full_name}'s homework! +${awarded} Stars & +${awarded * 10} XP awarded!`
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#059669] hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <Star className="h-3 w-3" />{' '}
                            Approve Done (+{computeHomeworkApprovalStars(inspectHw.due_date, today)}⭐)
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <ImageLightboxModal
        open={Boolean(lightbox)}
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? 0}
        title={lightbox?.title}
        onClose={() => setLightbox(null)}
      />

      <CorrectionRequestModal
        open={Boolean(hwCorrectionTarget && activeTuition)}
        onClose={() => setHwCorrectionTarget(null)}
        title="Request Homework Reopen / Review Update"
        summaryText={
          hwCorrectionTarget
            ? `${hwCorrectionTarget.studentName}'s submission for "${hwCorrectionTarget.homeworkTitle}" is locked (${hwCorrectionTarget.currentStatus}). Only Super Admin can reopen or change a graded review.`
            : ''
        }
        onSubmitReason={async (reason) => {
          if (!hwCorrectionTarget || !activeTuition) {
            return { ok: false, error: 'Missing homework correction target.' };
          }
          return submitCorrectionRequest({
            tuitionId: activeTuition.id,
            recordType: hwCorrectionKind,
            recordId: `${hwCorrectionTarget.homeworkId}|${hwCorrectionTarget.studentId}`,
            studentId: hwCorrectionTarget.studentId,
            studentName: hwCorrectionTarget.studentName,
            summaryTitle: `${hwCorrectionKind === 'homework_reopen' ? 'Reopen Homework' : 'Update HW Review'}: ${hwCorrectionTarget.homeworkTitle}`,
            currentValue: {
              status: hwCorrectionTarget.currentStatus,
              tutorFeedback: hwCorrectionTarget.currentFeedback,
            },
            requestedValue:
              hwCorrectionKind === 'homework_reopen'
                ? {
                    homeworkId: hwCorrectionTarget.homeworkId,
                    studentId: hwCorrectionTarget.studentId,
                    status: 'pending',
                  }
                : {
                    homeworkId: hwCorrectionTarget.homeworkId,
                    studentId: hwCorrectionTarget.studentId,
                    status: hwCorrectionStatus,
                    tutorFeedback: hwCorrectionFeedback.trim() || reason,
                  },
            reason,
            requestedByRole: 'tutor',
            requestedByName: currentUser?.full_name || 'Tutor',
            requestedById: currentUser?.id ?? null,
          });
        }}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Requested Action *</label>
            <select
              value={hwCorrectionKind}
              onChange={(e) =>
                setHwCorrectionKind(e.target.value as 'homework_reopen' | 'homework_review')
              }
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            >
              <option value="homework_reopen">Reopen Submission (Let Student Upload Again)</option>
              <option value="homework_review">Update Review Status / Feedback</option>
            </select>
          </div>
          {hwCorrectionKind === 'homework_review' && (
            <div className="grid gap-2">
              <select
                value={hwCorrectionStatus}
                onChange={(e) =>
                  setHwCorrectionStatus(e.target.value as 'checked' | 'needs_revision')
                }
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              >
                <option value="checked">Approved (Checked ⭐)</option>
                <option value="needs_revision">Marked Wrong</option>
              </select>
              <input
                type="text"
                value={hwCorrectionFeedback}
                onChange={(e) => setHwCorrectionFeedback(e.target.value)}
                placeholder="Updated tutor feedback remark..."
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>
          )}
        </div>
      </CorrectionRequestModal>
    </DashboardShell>
  );
}
