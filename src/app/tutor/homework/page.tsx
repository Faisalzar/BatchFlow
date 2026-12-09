'use client';

import React, { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Paperclip, Plus, Star, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { useTheme } from '@/components/providers/ThemeProvider';
import { AnimatedList } from '@/components/reactbits';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { getTodayISO } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { Homework, HomeworkTargetType } from '@/types/database';

export default function TutorHomeworkPage() {
  const { theme } = useTheme();
  const {
    activeTuition,
    students,
    homework,
    homeworkStatus,
    createHomework,
    updateHomeworkStatus,
    uploadMediaFile,
  } = useClassora();

  const levels = activeTuition?.levels_offered ?? [];
  const subjects = activeTuition?.subjects ?? ['Mathematics', 'Science', 'English'];

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState(subjects[0] ?? 'Mathematics');
  const [targetType, setTargetType] = useState<HomeworkTargetType>('level');
  const [targetLevel, setTargetLevel] = useState(levels[0] ?? '');
  const [targetStudentIds, setTargetStudentIds] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState(getTodayISO());
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);

  const [inspectHw, setInspectHw] = useState<Homework | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState<Record<string, string>>({});

  const activeStudents = useMemo(() => students.filter((s) => s.is_active), [students]);

  const handleAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadMediaFile(file, 'homework-media');
    if (url) {
      setAttachmentUrl(url);
      toast.success('Attachment uploaded!');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (targetType === 'specific_students' && targetStudentIds.length === 0) {
      toast.error('Select at least one student for personalized homework.');
      return;
    }

    await createHomework({
      title,
      description,
      subject,
      target_type: targetType,
      target_level: targetType === 'level' ? targetLevel || levels[0] : null,
      target_student_ids: targetType === 'specific_students' ? targetStudentIds : null,
      attachment_url: attachmentUrl,
      due_date: dueDate,
    });

    toast.success('Homework assigned!');
    setDrawerOpen(false);
    setTitle('');
    setDescription('');
    setTargetStudentIds([]);
    setAttachmentUrl(null);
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

  return (
    <DashboardShell role="tutor">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
              Notebook &amp; Assignment Manager
            </h1>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
              Assign level-wide work or personalized student tasks, upload board photos, and check notebook submissions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setTargetLevel(levels[0] ?? '');
              setSubject(subjects[0] ?? 'Mathematics');
              setDrawerOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Assign Homework / Notes
          </button>
        </div>

        {homework.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-10 text-center space-y-3">
            <BookOpen className="h-9 w-9 text-[#1D4ED8] mx-auto" />
            <p className="text-lg font-bold">No Homework Assigned Yet</p>
            <p className="text-xs text-[#52525B] dark:text-zinc-400">
              Tap &ldquo;Assign Homework / Notes&rdquo; to post daily notebook practice or worksheets.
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
            accentColor="#1D4ED8"
            gap={12}
            itemClassName="!p-0 !bg-transparent !shadow-none !cursor-default"
            items={homework.map((h) => ({ id: h.id, title: h.title }))}
            renderItem={(_, idx) => {
              const hw = homework[idx];
              if (!hw) return null;
              const targets = getTargetedStudents(hw);
              const submittedCount = targets.filter((stu) => {
                const st = homeworkStatus.find(
                  (x) => x.homework_id === hw.id && x.student_id === stu.id
                );
                return st && (st.status === 'submitted' || st.status === 'checked');
              }).length;

              return (
                <div className="w-full rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 px-2.5 py-0.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                          {hw.subject}
                        </span>
                        <span className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-xs font-semibold text-[#09090B] dark:text-zinc-200">
                          {hw.target_type === 'level'
                            ? `Batch: ${hw.target_level}`
                            : `Specific: ${targets.map((t) => t.full_name.split(' ')[0]).join(', ')}`}
                        </span>
                        <span className="text-xs text-[#52525B] dark:text-zinc-400">Due: {hw.due_date}</span>
                      </div>
                      <h3 className="text-lg font-semibold text-[#09090B] dark:text-white">
                        {hw.title}
                      </h3>
                      {hw.description && (
                        <p className="text-sm text-[#52525B] dark:text-zinc-300">{hw.description}</p>
                      )}
                      {hw.attachment_url && (
                        <div className="pt-2">
                          <img
                            src={hw.attachment_url}
                            alt="Homework attachment"
                            className="h-28 rounded-xl border border-[#E4E4E7] dark:border-white/10 object-cover"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setInspectHw(hw)}
                        className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3.5 py-2 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        Submissions ({submittedCount}/{targets.length})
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
        title="Assign Homework / Study Notes"
        subtitle="Target an entire level or pick individual students."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Assignment / Notebook Task *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder='e.g., "Maths Ex 3.2 Q1–Q4 in notebook"'
              className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none"
            />
          </div>

          <div className="grid gap-3 grid-cols-2">
            <div>
              <label className="block text-xs font-semibold mb-1">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {Array.from(new Set([...subjects, 'General'])).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Assign To</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTargetType('level')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                  targetType === 'level'
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                    : 'border-[#E4E4E7] dark:border-white/10'
                }`}
              >
                By Level / Course
              </button>
              <button
                type="button"
                onClick={() => setTargetType('specific_students')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                  targetType === 'specific_students'
                    ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white'
                    : 'border-[#E4E4E7] dark:border-white/10'
                }`}
              >
                Specific Students
              </button>
            </div>
          </div>

          {targetType === 'level' ? (
            <div>
              <label className="block text-xs font-semibold mb-1">Target Level / Course</label>
              <select
                value={targetLevel}
                onChange={(e) => setTargetLevel(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 text-sm outline-none"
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
              <label className="block text-xs font-semibold mb-1.5">
                Select Students ({targetStudentIds.length} selected)
              </label>
              <div className="max-h-44 overflow-y-auto space-y-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 p-2.5">
                {activeStudents.map((stu) => {
                  const checked = targetStudentIds.includes(stu.id);
                  return (
                    <label
                      key={stu.id}
                      className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs cursor-pointer"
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
                        className="accent-[#1D4ED8]"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1">Instructions / Notes</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Write instructions, page numbers, or practice tips..."
              className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-sm outline-none"
            />
          </div>

          <div>
            <label className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-xs font-semibold cursor-pointer hover:bg-zinc-100">
              <Upload className="h-4 w-4 text-[#1D4ED8]" />
              <span>{attachmentUrl ? 'Change Board / Worksheet Photo' : 'Attach Whiteboard / Worksheet Photo'}</span>
              <input type="file" accept="image/*" onChange={handleAttachment} className="hidden" />
            </label>
            {attachmentUrl && (
              <div className="mt-2 flex items-center gap-2 text-xs text-[#059669]">
                <Paperclip className="h-3.5 w-3.5" /> Photo attached
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] py-3 text-sm font-semibold text-white shadow cursor-pointer"
          >
            Publish Homework
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(inspectHw)}
        onClose={() => setInspectHw(null)}
        title={inspectHw?.title}
        subtitle="Inspect student notebook submissions & award stars"
        maxWidthClass="max-w-xl"
      >
        {inspectHw && (
          <div className="space-y-3">
            {getTargetedStudents(inspectHw).map((stu) => {
              const st = homeworkStatus.find(
                (hs) => hs.homework_id === inspectHw.id && hs.student_id === stu.id
              );
              const statusVal = st?.status ?? 'pending';
              const draft = feedbackDraft[stu.id] ?? st?.tutor_feedback ?? '';

              return (
                <div
                  key={stu.id}
                  className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold">{stu.full_name}</p>
                      <p className="text-xs text-[#52525B]">{stu.level}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        statusVal === 'checked'
                          ? 'bg-[#ECFDF5] text-[#059669]'
                          : statusVal === 'submitted'
                            ? 'bg-[#F0F9FF] text-[#0369A1]'
                            : 'bg-zinc-100 text-[#52525B] dark:bg-zinc-800 dark:text-zinc-300'
                      }`}
                    >
                      {statusVal}
                    </span>
                  </div>

                  {st?.submission_photo_url && (
                    <img
                      src={st.submission_photo_url}
                      alt={`${stu.full_name} submission`}
                      className="h-32 rounded-xl border border-[#E4E4E7] object-cover"
                    />
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draft}
                      onChange={(e) =>
                        setFeedbackDraft((prev) => ({ ...prev, [stu.id]: e.target.value }))
                      }
                      placeholder="Quick feedback e.g. Great work!"
                      className="flex-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-1.5 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await updateHomeworkStatus({
                          homeworkId: inspectHw.id,
                          studentId: stu.id,
                          status: 'checked',
                          tutorFeedback: draft || 'Checked ⭐',
                        });
                        toast.success(`Marked ${stu.full_name}'s homework Checked (+1 star)!`);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <Star className="h-3 w-3" /> Check
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
