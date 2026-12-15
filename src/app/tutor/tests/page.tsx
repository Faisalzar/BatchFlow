'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Award, FileDown, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { computeStudentAttendanceStats, isStudentJoinedOnDate } from '@/lib/alphabet';
import { downloadProgressReportPDF } from '@/lib/pdf-generator';
import { getTodayISO } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { QuizQuestion, Test } from '@/types/database';

export default function TutorTestsPage() {
  const {
    activeTuition,
    students,
    attendance,
    tests,
    testScores,
    quizzes,
    quizAttempts,
    createTest,
    upsertTestScore,
    createQuiz,
    toggleQuizActive,
  } = useClassora();

  const levels = activeTuition?.levels_offered ?? [];
  const subjects = activeTuition?.subjects ?? ['Mathematics', 'Science', 'English'];

  const [activeTab, setActiveTab] = useState<'tests' | 'quizzes'>('tests');
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);

  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testTitle, setTestTitle] = useState('');
  const [testSubject, setTestSubject] = useState(subjects[0] ?? 'Mathematics');
  const [testLevel, setTestLevel] = useState(levels[0] ?? '');
  const [testMaxMarks, setTestMaxMarks] = useState('50');
  const [testDate, setTestDate] = useState(getTodayISO());

  const [draftMarks, setDraftMarks] = useState<Record<string, string>>({});
  const [draftRemarks, setDraftRemarks] = useState<Record<string, string>>({});

  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [quizTitle, setQuizTitle] = useState('');
  const [quizSubject, setQuizSubject] = useState(subjects[0] ?? 'Mathematics');
  const [quizLevel, setQuizLevel] = useState(levels[0] ?? '');
  const [questions, setQuestions] = useState<QuizQuestion[]>([
    { question: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' },
  ]);

  const activeTest: Test | null = useMemo(
    () => tests.find((t) => t.id === selectedTestId) ?? tests[0] ?? null,
    [tests, selectedTestId]
  );

  const testTargetStudents = useMemo(() => {
    if (!activeTest) return [];
    return students.filter((s) => s.is_active && s.level === activeTest.level);
  }, [activeTest, students]);

  const handleCreateTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testTitle.trim()) return;
    const created = await createTest({
      title: testTitle,
      subject: testSubject,
      level: testLevel || levels[0] || 'General',
      max_marks: Number(testMaxMarks) || 50,
      test_date: testDate,
    });
    if (created) {
      setSelectedTestId(created.id);
      toast.success(`Test "${created.title}" created!`);
    }
    setTestModalOpen(false);
    setTestTitle('');
  };

  const handleSaveMark = async (studentId: string) => {
    if (!activeTest) return;
    const existing = testScores.find(
      (ts) => ts.test_id === activeTest.id && ts.student_id === studentId
    );
    const marksStr = draftMarks[studentId] ?? (existing ? String(existing.marks_obtained) : '');
    if (marksStr === '') return;
    const marksNum = Math.min(activeTest.max_marks, Math.max(0, Number(marksStr) || 0));
    const remarksStr = draftRemarks[studentId] ?? existing?.remarks ?? '';

    await upsertTestScore({
      testId: activeTest.id,
      studentId,
      marksObtained: marksNum,
      remarks: remarksStr,
    });
    toast.success('Marks saved!');
  };

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    const validQuestions = questions.filter(
      (q) => q.question.trim() && q.options.every((o) => o.trim())
    );
    if (!quizTitle.trim() || validQuestions.length === 0) {
      toast.error('Please add a quiz title and at least one complete 4-option question.');
      return;
    }
    await createQuiz({
      title: quizTitle,
      subject: quizSubject,
      level: quizLevel || levels[0] || 'General',
      questions_json: validQuestions,
    });
    toast.success('Exit Quiz published to Student Portal!');
    setQuizModalOpen(false);
    setQuizTitle('');
    setQuestions([{ question: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' }]);
  };

  return (
    <DashboardShell role="tutor">
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
              Tests, Report Cards &amp; Exit Quizzes
            </h1>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
              Rapid marks entry, downloadable PDF progress cards, and interactive MCQ exit drills.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTestLevel(levels[0] ?? '');
                setTestSubject(subjects[0] ?? 'Mathematics');
                setTestModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" /> New Test
            </button>
            <button
              type="button"
              onClick={() => {
                setQuizLevel(levels[0] ?? '');
                setQuizSubject(subjects[0] ?? 'Mathematics');
                setQuizModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#09090B] hover:bg-zinc-800 dark:bg-zinc-800 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              <Sparkles className="h-4 w-4" /> New Exit Quiz
            </button>
          </div>
        </div>

        {/* Spring Mode Switcher */}
        <div className="inline-flex rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-1">
          {(
            [
              { id: 'tests', label: `Tests & Marks Entry (${tests.length})` },
              { id: 'quizzes', label: `Interactive Exit Quizzes (${quizzes.length})` },
            ] as const
          ).map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`relative rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-[#52525B] dark:text-zinc-400'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="testsTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-[#1D4ED8] dark:bg-[#3B82F6]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'tests' ? (
          tests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-10 text-center space-y-2">
              <Award className="h-9 w-9 text-[#1D4ED8] mx-auto" />
              <p className="font-bold">No Tests Created Yet</p>
              <p className="text-xs text-[#52525B] dark:text-zinc-400">
                Create a test to rapidly log marks &amp; export PDF report cards.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-4 space-y-2.5">
                {tests.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTestId(t.id)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                      activeTest?.id === t.id
                        ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-[#F0F9FF]/70 dark:bg-sky-950/30 shadow-editorial'
                        : 'border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] hover:border-zinc-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs text-[#52525B] dark:text-zinc-400">
                      <span className="font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">{t.level}</span>
                      <span className="font-mono-num">{t.test_date}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#09090B] dark:text-white mt-1">
                      {t.title}
                    </h3>
                    <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-0.5">
                      {t.subject} · Max {t.max_marks} Marks
                    </p>
                  </button>
                ))}
              </div>

              <div className="lg:col-span-8 rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 shadow-editorial space-y-4">
                {activeTest && activeTuition && (
                  <>
                    <div className="border-b border-zinc-100 dark:border-white/[0.06] pb-3">
                      <h2 className="text-lg font-bold">{activeTest.title}</h2>
                      <p className="text-xs text-[#52525B] dark:text-zinc-400">
                        {activeTest.level} · {activeTest.subject} · Out of {activeTest.max_marks}
                      </p>
                    </div>

                    {testTargetStudents.length === 0 ? (
                      <p className="text-xs text-[#52525B] py-4">
                        No active students found in {activeTest.level}.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {testTargetStudents.map((stu) => {
                          const existing = testScores.find(
                            (ts) => ts.test_id === activeTest.id && ts.student_id === stu.id
                          );
                          const marksVal =
                            draftMarks[stu.id] ?? (existing ? String(existing.marks_obtained) : '');
                          const remarksVal = draftRemarks[stu.id] ?? existing?.remarks ?? '';

                          const attStats = computeStudentAttendanceStats(stu, attendance);

                          return (
                            <div
                              key={stu.id}
                              className="rounded-xl border border-[#E4E4E7] dark:border-white/[0.08] p-3 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-sm font-semibold">{stu.full_name}</p>
                                  <p className="text-[11px] font-mono-num text-[#52525B]">
                                    {stu.student_code}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      downloadProgressReportPDF({
                                        tuition: activeTuition,
                                        student: stu,
                                        attendancePercent: attStats.percent,
                                        attendanceStats: {
                                          presentCount: attStats.presentCount,
                                          totalCount: attStats.totalCount,
                                        },
                                        tests,
                                        testScores: testScores.filter((ts) => {
                                          if (ts.student_id !== stu.id) return false;
                                          const t = tests.find((tst) => tst.id === ts.test_id);
                                          return !t?.test_date || isStudentJoinedOnDate(stu, t.test_date);
                                        }),
                                      });
                                      toast.success(`Report card PDF downloaded for ${stu.full_name}`);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-2.5 py-1.5 text-[11px] font-semibold text-[#0369A1] dark:text-sky-300 cursor-pointer"
                                  >
                                    <FileDown className="h-3 w-3" /> Report PDF
                                  </button>

                                  {existing && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        sendWhatsAppNotification({
                                          tuition: activeTuition,
                                          recipientPhone: stu.parent_phone,
                                          fallbackStudentPhone: stu.student_phone,
                                          type: 'test_result',
                                          data: {
                                            studentName: stu.full_name,
                                            level: stu.level,
                                            testTitle: activeTest.title,
                                            subject: activeTest.subject,
                                            marksObtained: existing.marks_obtained,
                                            maxMarks: activeTest.max_marks,
                                            remarks: existing.remarks,
                                          },
                                        })
                                      }
                                      className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] hover:bg-[#16A34A] px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                                    >
                                      <WhatsAppIcon className="h-3 w-3" /> Share Score
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                                <input
                                  type="number"
                                  min={0}
                                  max={activeTest.max_marks}
                                  value={marksVal}
                                  onChange={(e) =>
                                    setDraftMarks((prev) => ({ ...prev, [stu.id]: e.target.value }))
                                  }
                                  placeholder={`/${activeTest.max_marks}`}
                                  className="w-24 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-1.5 text-sm font-mono-num font-bold outline-none"
                                />
                                <input
                                  type="text"
                                  value={remarksVal}
                                  onChange={(e) =>
                                    setDraftRemarks((prev) => ({
                                      ...prev,
                                      [stu.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Tutor remarks..."
                                  className="flex-1 min-w-[140px] rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-1.5 text-xs outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveMark(stu.id)}
                                  className="rounded-xl bg-[#059669] hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {quizzes.length === 0 ? (
              <div className="md:col-span-2 rounded-2xl border border-dashed border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-10 text-center">
                <p className="font-bold">No Exit Quizzes Yet</p>
                <p className="text-xs text-[#52525B] mt-1">
                  Create 3-question exit drills so students earn stars and you spot weak concepts.
                </p>
              </div>
            ) : (
              quizzes.map((qz) => {
                const attempts = quizAttempts.filter((a) => a.quiz_id === qz.id);
                const avgPct = attempts.length
                  ? Math.round(
                      (attempts.reduce((s, a) => s + a.score / Math.max(1, a.total_questions), 0) /
                        attempts.length) *
                        100
                    )
                  : null;
                return (
                  <div
                    key={qz.id}
                    className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 space-y-3 shadow-editorial"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 px-2.5 py-0.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                          {qz.level} · {qz.subject}
                        </span>
                        <h3 className="text-base font-semibold mt-2">{qz.title}</h3>
                        <p className="text-xs text-[#52525B] dark:text-zinc-400 mt-0.5 font-mono-num">
                          {qz.questions_json.length} MCQs · {attempts.length} attempts
                          {avgPct !== null ? ` · Avg ${avgPct}%` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleQuizActive(qz.id)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold cursor-pointer ${
                          qz.is_active
                            ? 'bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669]'
                            : 'bg-zinc-100 text-zinc-600'
                        }`}
                      >
                        {qz.is_active ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Create Test Modal */}
      <Modal
        open={testModalOpen}
        onClose={() => setTestModalOpen(false)}
        title="Create Assessment / Test"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateTest} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Test Title *</label>
            <input
              type="text"
              required
              value={testTitle}
              onChange={(e) => setTestTitle(e.target.value)}
              placeholder="e.g., Unit Test #3 — Trigonometry"
              className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Level / Batch</label>
              <select
                value={testLevel}
                onChange={(e) => setTestLevel(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {levels.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Subject</label>
              <select
                value={testSubject}
                onChange={(e) => setTestSubject(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {Array.from(new Set([...subjects, 'General'])).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Max Marks</label>
              <input
                type="number"
                min={1}
                value={testMaxMarks}
                onChange={(e) => setTestMaxMarks(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Test Date</label>
              <input
                type="date"
                value={testDate}
                onChange={(e) => setTestDate(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            className="w-full rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            Create Test
          </button>
        </form>
      </Modal>

      {/* Create Exit Quiz Modal */}
      <Modal
        open={quizModalOpen}
        onClose={() => setQuizModalOpen(false)}
        title="Build Exit Quiz / MCQ Drill"
        subtitle="Students earn stars & see instant explanations."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreateQuiz} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Quiz Title *</label>
            <input
              type="text"
              required
              value={quizTitle}
              onChange={(e) => setQuizTitle(e.target.value)}
              placeholder="e.g., Chapter 4 Quick Exit Check"
              className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-sm outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Target Level</label>
              <select
                value={quizLevel}
                onChange={(e) => setQuizLevel(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {levels.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Subject</label>
              <select
                value={quizSubject}
                onChange={(e) => setQuizSubject(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {Array.from(new Set([...subjects, 'General'])).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
            {questions.map((q, qIdx) => (
              <div
                key={qIdx}
                className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1D4ED8]">Question {qIdx + 1}</span>
                  {questions.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setQuestions(questions.filter((_, i) => i !== qIdx))}
                      className="text-[#BE123C] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={q.question}
                  onChange={(e) => {
                    const copy = [...questions];
                    copy[qIdx] = { ...copy[qIdx], question: e.target.value };
                    setQuestions(copy);
                  }}
                  placeholder="Enter question..."
                  className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs outline-none"
                />
                <div className="grid grid-cols-2 gap-2">
                  {q.options.map((opt, optIdx) => (
                    <div key={optIdx} className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        name={`correct-${qIdx}`}
                        checked={q.correctIndex === optIdx}
                        onChange={() => {
                          const copy = [...questions];
                          copy[qIdx] = { ...copy[qIdx], correctIndex: optIdx };
                          setQuestions(copy);
                        }}
                      />
                      <input
                        type="text"
                        required
                        value={opt}
                        onChange={(e) => {
                          const copy = [...questions];
                          const nextOpts = [...copy[qIdx].options] as [string, string, string, string];
                          nextOpts[optIdx] = e.target.value;
                          copy[qIdx] = { ...copy[qIdx], options: nextOpts };
                          setQuestions(copy);
                        }}
                        placeholder={`Option ${optIdx + 1}`}
                        className="w-full rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-2.5 py-1.5 text-xs outline-none"
                      />
                    </div>
                  ))}
                </div>
                <input
                  type="text"
                  value={q.explanation}
                  onChange={(e) => {
                    const copy = [...questions];
                    copy[qIdx] = { ...copy[qIdx], explanation: e.target.value };
                    setQuestions(copy);
                  }}
                  placeholder="Short explanation shown after answer..."
                  className="w-full rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-2.5 py-1.5 text-xs outline-none"
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setQuestions([
                ...questions,
                { question: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' },
              ])
            }
            className="text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
          >
            + Add Another Question
          </button>

          <button
            type="submit"
            className="w-full rounded-xl bg-[#09090B] hover:bg-zinc-800 dark:bg-[#3B82F6] py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            Publish Exit Quiz
          </button>
        </form>
      </Modal>
    </DashboardShell>
  );
}
