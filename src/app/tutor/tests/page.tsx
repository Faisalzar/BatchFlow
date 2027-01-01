'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  Award,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileDown,
  HelpCircle,
  Lock,
  Pencil,
  Plus,
  Repeat,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { CorrectionRequestModal } from '@/components/ui/CorrectionRequestModal';
import { DeleteHoldButton } from '@/components/ui/DeleteHoldButton';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { computeStudentAttendanceStats } from '@/lib/alphabet';
import { computeTestScoreStars } from '@/lib/media';
import {
  buildStudentProgressPayload,
  downloadProgressReportPDF,
  downloadTestMarksheetPDF,
} from '@/lib/pdf-generator';
import { getTodayISO } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { Quiz, QuizAttempt, QuizQuestion, Test } from '@/types/database';

function emptyQuestion(): QuizQuestion {
  return { question: '', options: ['', '', '', ''], correctIndex: 0, explanation: '' };
}

export default function TutorTestsPage() {
  const {
    currentUser,
    activeTuition,
    students,
    attendance,
    homework,
    homeworkStatus,
    tests,
    testScores,
    quizzes,
    quizAttempts,
    correctionRequests,
    createTest,
    updateTest,
    upsertTestScore,
    submitCorrectionRequest,
    consumeUnlockedEdit,
    refreshCorrectionRequests,
    createQuiz,
    updateQuiz,
    toggleQuizActive,
    canAccess,
  } = useClassora();
  const canTests = canAccess('tests');

  React.useEffect(() => {
    void refreshCorrectionRequests();
    const onFocus = () => void refreshCorrectionRequests();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshCorrectionRequests]);

  const [scoreCorrectionTarget, setScoreCorrectionTarget] = useState<{
    testId: string;
    testTitle: string;
    maxMarks: number;
    studentId: string;
    studentName: string;
    currentMarks: number;
    currentRemarks: string;
  } | null>(null);
  const [reqMarksInput, setReqMarksInput] = useState('');
  const [reqRemarksInput, setReqRemarksInput] = useState('');

  const levels = useMemo(
    () => activeTuition?.levels_offered ?? [],
    [activeTuition?.levels_offered]
  );
  const subjects = useMemo(
    () => activeTuition?.subjects ?? ['Mathematics', 'Science', 'English'],
    [activeTuition?.subjects]
  );

  const [activeTab, setActiveTab] = useState<'tests' | 'quizzes'>('tests');
  const [selectedTestId, setSelectedTestId] = useState<string | null>(null);

  // Create / Edit Test state
  const [testModalOpen, setTestModalOpen] = useState(false);
  const [editingTestId, setEditingTestId] = useState<string | null>(null);
  const [testTitle, setTestTitle] = useState('');
  const [testSubject, setTestSubject] = useState(subjects[0] ?? 'Mathematics');
  const [testLevel, setTestLevel] = useState(levels[0] ?? '');
  const [testMaxMarks, setTestMaxMarks] = useState('50');
  const [testDate, setTestDate] = useState(getTodayISO());
  const [savingTest, setSavingTest] = useState(false);

  const [draftMarks, setDraftMarks] = useState<Record<string, string>>({});
  const [draftRemarks, setDraftRemarks] = useState<Record<string, string>>({});

  // Create / Edit Exit Quiz state
  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [quizTitle, setQuizTitle] = useState('');
  const [quizSubject, setQuizSubject] = useState(subjects[0] ?? 'Mathematics');
  const [quizLevel, setQuizLevel] = useState(levels[0] ?? '');
  const [quizMaxAttempts, setQuizMaxAttempts] = useState('1');
  const [quizTimeLimit, setQuizTimeLimit] = useState('');
  const [questions, setQuestions] = useState<QuizQuestion[]>([emptyQuestion()]);
  const [savingQuiz, setSavingQuiz] = useState(false);

  // Quiz Results & Question Breakdown state
  const [resultsQuizId, setResultsQuizId] = useState<string | null>(null);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);

  const activeTest: Test | null = useMemo(
    () => tests.find((t) => t.id === selectedTestId) ?? tests[0] ?? null,
    [tests, selectedTestId]
  );

  const testTargetStudents = useMemo(() => {
    if (!activeTest) return [];
    return students.filter((s) => s.is_active && s.level === activeTest.level);
  }, [activeTest, students]);

  const openCreateTestModal = () => {
    setEditingTestId(null);
    setTestTitle('');
    setTestLevel(levels[0] ?? 'General');
    setTestSubject(subjects[0] ?? 'Mathematics');
    setTestMaxMarks('50');
    setTestDate(getTodayISO());
    setTestModalOpen(true);
  };

  const openEditTestModal = (t: Test) => {
    setEditingTestId(t.id);
    setTestTitle(t.title);
    setTestLevel(t.level);
    setTestSubject(t.subject);
    setTestMaxMarks(String(t.max_marks));
    setTestDate(t.test_date);
    setTestModalOpen(true);
  };

  const handleSaveTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testTitle.trim() || savingTest) return;
    setSavingTest(true);
    try {
      const payload = {
        title: testTitle,
        subject: testSubject,
        level: testLevel || levels[0] || 'General',
        max_marks: Math.max(1, Number(testMaxMarks) || 50),
        test_date: testDate,
      };
      if (editingTestId) {
        const updated = await updateTest(editingTestId, payload);
        if (updated) {
          setSelectedTestId(updated.id);
          toast.success(`Updated "${updated.title}" (${updated.level})!`);
          setTestModalOpen(false);
        }
      } else {
        const created = await createTest(payload);
        if (created) {
          setSelectedTestId(created.id);
          toast.success(`Test "${created.title}" created!`);
          setTestModalOpen(false);
          setTestTitle('');
        }
      }
    } finally {
      setSavingTest(false);
    }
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
    const earned = computeTestScoreStars(marksNum, activeTest.max_marks);
    toast.success(`Marks saved! Student score tier: ${earned} Star${earned === 1 ? '' : 's'} ⭐`);
  };

  const openCreateQuizModal = () => {
    setEditingQuizId(null);
    setQuizTitle('');
    setQuizLevel(levels[0] ?? 'General');
    setQuizSubject(subjects[0] ?? 'Mathematics');
    setQuizMaxAttempts('1');
    setQuizTimeLimit('');
    setQuestions([emptyQuestion()]);
    setQuizModalOpen(true);
  };

  const openEditQuizModal = (qz: Quiz) => {
    setEditingQuizId(qz.id);
    setQuizTitle(qz.title);
    setQuizLevel(qz.level);
    setQuizSubject(qz.subject);
    setQuizMaxAttempts(String(qz.max_attempts ?? 1));
    setQuizTimeLimit(qz.time_limit_minutes ? String(qz.time_limit_minutes) : '');
    setQuestions(
      qz.questions_json.length > 0
        ? qz.questions_json.map((q) => ({
            question: q.question,
            options: [...q.options] as [string, string, string, string],
            correctIndex: q.correctIndex,
            explanation: q.explanation ?? '',
          }))
        : [emptyQuestion()]
    );
    setQuizModalOpen(true);
  };

  const handleSaveQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingQuiz) return;
    const validQuestions = questions.filter(
      (q) => q.question.trim() && q.options.every((o) => o.trim())
    );
    if (!quizTitle.trim() || validQuestions.length === 0) {
      toast.error('Please add a quiz title and at least one complete 4-option question.');
      return;
    }

    const parsedAttempts = Math.min(50, Math.max(1, Math.round(Number(quizMaxAttempts) || 1)));
    const parsedTime = quizTimeLimit.trim()
      ? Math.min(360, Math.max(1, Math.round(Number(quizTimeLimit) || 0)))
      : null;

    setSavingQuiz(true);
    try {
      const payload = {
        title: quizTitle,
        subject: quizSubject,
        level: quizLevel || levels[0] || 'General',
        questions_json: validQuestions,
        max_attempts: parsedAttempts,
        time_limit_minutes: parsedTime,
      };
      if (editingQuizId) {
        const updated = await updateQuiz(editingQuizId, payload);
        if (updated) {
          toast.success(`Exit Quiz "${updated.title}" updated!`);
          setQuizModalOpen(false);
        }
      } else {
        const created = await createQuiz(payload);
        if (created) {
          toast.success('Exit Quiz published to Student Portal!');
          setQuizModalOpen(false);
          setQuizTitle('');
          setQuestions([emptyQuestion()]);
        }
      }
    } finally {
      setSavingQuiz(false);
    }
  };

  const resultsQuiz = useMemo(
    () => quizzes.find((q) => q.id === resultsQuizId) ?? null,
    [quizzes, resultsQuizId]
  );

  const resultsAttempts = useMemo(() => {
    if (!resultsQuiz) return [];
    return quizAttempts
      .filter((a) => a.quiz_id === resultsQuiz.id)
      .sort((a, b) => {
        const tsA = a.completed_at ?? a.started_at ?? '';
        const tsB = b.completed_at ?? b.started_at ?? '';
        return tsB.localeCompare(tsA);
      });
  }, [quizAttempts, resultsQuiz]);

  const resultsSummary = useMemo(() => {
    if (!resultsQuiz) return null;
    const finalized = resultsAttempts.filter((a) => a.status !== 'in_progress');
    const inProgress = resultsAttempts.filter((a) => a.status === 'in_progress');
    const timedOut = finalized.filter((a) => a.status === 'timed_out');
    const uniqueStudents = new Set(resultsAttempts.map((a) => a.student_id)).size;
    const avgPct = finalized.length
      ? Math.round(
          (finalized.reduce(
            (sum, a) => sum + a.score / Math.max(1, a.total_questions),
            0
          ) /
            finalized.length) *
            100
        )
      : null;

    const perQuestionStats = resultsQuiz.questions_json.map((q, qIdx) => {
      let answeredCount = 0;
      let correctCount = 0;
      for (const att of finalized) {
        const ans = (att.answers_json ?? []).find((x) => x.questionIndex === qIdx);
        if (ans) {
          answeredCount += 1;
          if (ans.isCorrect) correctCount += 1;
        }
      }
      const pct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : null;
      return {
        qIdx,
        question: q.question,
        answeredCount,
        correctCount,
        pct,
      };
    });

    return {
      finalizedCount: finalized.length,
      inProgressCount: inProgress.length,
      timedOutCount: timedOut.length,
      uniqueStudents,
      avgPct,
      perQuestionStats,
    };
  }, [resultsQuiz, resultsAttempts]);

  const openQuizResults = (qz: Quiz) => {
    setResultsQuizId(qz.id);
    const matching = quizAttempts
      .filter((a) => a.quiz_id === qz.id)
      .sort((a, b) => (b.completed_at ?? b.started_at ?? '').localeCompare(a.completed_at ?? a.started_at ?? ''));
    setExpandedAttemptId(matching[0]?.id ?? null);
  };

  const levelChoicesForTest = useMemo(
    () => Array.from(new Set([...levels, ...(testLevel ? [testLevel] : [])])).filter(Boolean),
    [levels, testLevel]
  );

  const levelChoicesForQuiz = useMemo(
    () => Array.from(new Set([...levels, ...(quizLevel ? [quizLevel] : [])])).filter(Boolean),
    [levels, quizLevel]
  );

  if (!canTests) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">Tests &amp; Quizzes Restricted</h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            Your Co-Teacher account does not have Tests, Marks &amp; Exit Quizzes permission.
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
              Tests, Report Cards &amp; Exit Quizzes
            </h1>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              Edit assessments anytime, run timed MCQ drills with attempt limits, and inspect per-question student answers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/tutor/achievements"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FDE68A] dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/40 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#B45309] dark:text-amber-300 hover:bg-amber-100"
            >
              <Trophy className="h-4 w-4" /> Certificates
            </Link>
            <button
              type="button"
              onClick={openCreateTestModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" /> New Test
            </button>
            <button
              type="button"
              onClick={openCreateQuizModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B0D11] hover:bg-[#350D1A] dark:bg-[#260912] dark:hover:bg-[#350D1A] border border-transparent dark:border-rose-200/15 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              <Sparkles className="h-4 w-4" /> New Exit Quiz
            </button>
          </div>
        </div>

        {/* Spring Mode Switcher */}
        <div className="inline-flex rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-1">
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
                  active ? 'text-white' : 'text-[#5E454C] dark:text-rose-200/75'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="testsTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-[#BE123C] dark:bg-[#E11D48]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'tests' ? (
          tests.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-rose-950/20 dark:border-rose-200/20 bg-white dark:bg-[#19050B] p-10 text-center space-y-2">
              <Award className="h-9 w-9 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
              <p className="font-bold text-[#1B0D11] dark:text-[#FDF2F4]">No Tests Created Yet</p>
              <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                Create a test to rapidly log marks &amp; export PDF report cards.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="lg:col-span-4 space-y-2.5">
                {tests.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => setSelectedTestId(t.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedTestId(t.id);
                      }
                    }}
                    className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                      activeTest?.id === t.id
                        ? 'border-[#BE123C] dark:border-[#E11D48] bg-[#FFF1F2]/75 dark:bg-[#BE123C]/15 shadow-editorial'
                        : 'border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] hover:border-[#FECDD3] dark:hover:border-rose-300/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-[#5E454C] dark:text-rose-200/75">
                      <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">{t.level}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num">{t.test_date}</span>
                        <button
                          type="button"
                          title="Edit test details"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditTestModal(t);
                          }}
                          className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] p-1.5 text-[#5E454C] dark:text-rose-200/80 hover:border-[#BE123C] hover:text-[#BE123C] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <h3 className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mt-1">
                      {t.title}
                    </h3>
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                      {t.subject} · Max {t.max_marks} Marks
                    </p>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-8 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-4">
                {activeTest && activeTuition && (
                  <>
                    <div className="border-b border-rose-950/10 dark:border-rose-200/10 pb-3 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 className="text-lg font-bold text-[#1B0D11] dark:text-[#FDF2F4]">{activeTest.title}</h2>
                        <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                          {activeTest.level} · {activeTest.subject} · Out of {activeTest.max_marks} ·{' '}
                          <span className="font-mono-num">{activeTest.test_date}</span>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const marksheetRows = testTargetStudents.map((stu) => {
                              const existing = testScores.find(
                                (ts) => ts.test_id === activeTest.id && ts.student_id === stu.id
                              );
                              return {
                                studentName: stu.full_name,
                                studentCode: stu.student_code,
                                marksObtained: existing ? Number(existing.marks_obtained) : null,
                                maxMarks: activeTest.max_marks,
                                remarks: existing?.remarks ?? null,
                              };
                            });
                            const fileName = downloadTestMarksheetPDF({
                              tuition: activeTuition,
                              test: activeTest,
                              rows: marksheetRows,
                            });
                            toast.success(`Downloaded ${fileName}`);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-[#FFE4E6] dark:hover:bg-[#BE123C]/30 cursor-pointer"
                        >
                          <FileDown className="h-3.5 w-3.5" /> Marksheet PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditTestModal(activeTest)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:border-[#BE123C] hover:text-[#BE123C] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit Test
                        </button>
                      </div>
                    </div>

                    {testTargetStudents.length === 0 ? (
                      <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-4">
                        No active students found in {activeTest.level}. If you selected the wrong level, click{' '}
                        <button
                          type="button"
                          onClick={() => openEditTestModal(activeTest)}
                          className="font-semibold text-[#BE123C] dark:text-[#FDA4AF] underline cursor-pointer"
                        >
                          Edit Test
                        </button>{' '}
                        to switch its Level / Batch.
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
                              className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-3 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">{stu.full_name}</p>
                                  <p className="text-[11px] font-mono-num text-[#5E454C] dark:text-rose-200/75">
                                    {stu.student_code}
                                  </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const payload = buildStudentProgressPayload({
                                        student: stu,
                                        attendance,
                                        homework,
                                        homeworkStatus,
                                        tests,
                                        testScores,
                                        quizzes,
                                        quizAttempts,
                                        todayISO: getTodayISO(),
                                      });
                                      downloadProgressReportPDF({
                                        tuition: activeTuition,
                                        student: stu,
                                        ...payload,
                                        attendancePercent: payload.attendanceStats.totalCount
                                          ? payload.attendancePercent
                                          : attStats.percent,
                                      });
                                      toast.success(`Report card PDF downloaded for ${stu.full_name}`);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-2.5 py-1.5 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF] cursor-pointer"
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

                              {(() => {
                                const scoreRecordId = `${activeTest.id}|${stu.id}`;
                                const scoreUnlock = correctionRequests.find(
                                  (r) =>
                                    r.record_type === 'test_score' &&
                                    r.record_id === scoreRecordId &&
                                    r.status === 'approved'
                                );
                                const pendingScoreReq = correctionRequests.find(
                                  (r) =>
                                    r.record_type === 'test_score' &&
                                    r.record_id === scoreRecordId &&
                                    r.status === 'pending'
                                );
                                const isLocked = Boolean(existing) && !scoreUnlock;

                                return (
                                  <div className="space-y-1.5">
                                    {scoreUnlock && (
                                      <p className="text-[11px] font-bold text-[#059669] dark:text-emerald-300 flex items-center gap-1">
                                        <Lock className="h-3 w-3" />
                                        Admin Unlocked Marks (1 Edit Allowed)
                                      </p>
                                    )}
                                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                                      <input
                                        type="number"
                                        min={0}
                                        max={activeTest.max_marks}
                                        disabled={isLocked}
                                        value={marksVal}
                                        onChange={(e) =>
                                          setDraftMarks((prev) => ({ ...prev, [stu.id]: e.target.value }))
                                        }
                                        placeholder={`/${activeTest.max_marks}`}
                                        className="w-24 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-1.5 text-sm font-mono-num font-bold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48] disabled:opacity-70"
                                      />
                                      <input
                                        type="text"
                                        disabled={isLocked}
                                        value={remarksVal}
                                        onChange={(e) =>
                                          setDraftRemarks((prev) => ({
                                            ...prev,
                                            [stu.id]: e.target.value,
                                          }))
                                        }
                                        placeholder="Tutor remarks..."
                                        className="flex-1 min-w-[140px] rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-1.5 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48] disabled:opacity-70"
                                      />
                                      {scoreUnlock ? (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            const parsed = Number(marksVal);
                                            if (Number.isNaN(parsed) || parsed < 0 || parsed > activeTest.max_marks) {
                                              toast.error(`Enter marks between 0 and ${activeTest.max_marks}.`);
                                              return;
                                            }
                                            const res = await consumeUnlockedEdit({
                                              requestId: scoreUnlock.id,
                                              recordType: 'test_score',
                                              recordId: scoreRecordId,
                                              editPayload: {
                                                testId: activeTest.id,
                                                studentId: stu.id,
                                                marksObtained: parsed,
                                                remarks: remarksVal.trim(),
                                              },
                                            });
                                            if (!res.ok) {
                                              toast.error(res.error || 'Could not update marks.');
                                              return;
                                            }
                                            toast.success(`Updated marks for ${stu.full_name} & relocked!`);
                                          }}
                                          className="rounded-xl bg-[#059669] hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer shrink-0"
                                        >
                                          Save Edit &amp; Lock
                                        </button>
                                      ) : existing ? (
                                        pendingScoreReq ? (
                                          <span className="inline-flex items-center gap-1 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] shrink-0">
                                            Pending Admin Approval
                                          </span>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setScoreCorrectionTarget({
                                                testId: activeTest.id,
                                                testTitle: activeTest.title,
                                                maxMarks: activeTest.max_marks,
                                                studentId: stu.id,
                                                studentName: stu.full_name,
                                                currentMarks: Number(existing.marks_obtained),
                                                currentRemarks: existing.remarks ?? '',
                                              });
                                              setReqMarksInput(String(existing.marks_obtained));
                                              setReqRemarksInput(existing.remarks ?? '');
                                            }}
                                            className="inline-flex items-center gap-1 rounded-xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 px-3 py-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300 hover:bg-amber-100 cursor-pointer shrink-0"
                                          >
                                            <Lock className="h-3 w-3" /> Locked · Request Edit
                                          </button>
                                        )
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => handleSaveMark(stu.id)}
                                          className="rounded-xl bg-[#059669] hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                                        >
                                          Save
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })()}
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
              <div className="md:col-span-2 rounded-2xl border border-dashed border-rose-950/20 dark:border-rose-200/20 bg-white dark:bg-[#19050B] p-10 text-center">
                <p className="font-bold text-[#1B0D11] dark:text-[#FDF2F4]">No Exit Quizzes Yet</p>
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75 mt-1">
                  Create timed MCQ exit drills with configurable attempt limits so students earn stars and you spot weak concepts.
                </p>
              </div>
            ) : (
              quizzes.map((qz) => {
                const allAttempts = quizAttempts.filter((a) => a.quiz_id === qz.id);
                const submitted = allAttempts.filter((a) => a.status !== 'in_progress');
                const avgPct = submitted.length
                  ? Math.round(
                      (submitted.reduce(
                        (s, a) => s + a.score / Math.max(1, a.total_questions),
                        0
                      ) /
                        submitted.length) *
                        100
                    )
                  : null;
                const maxAtt = qz.max_attempts ?? 1;
                return (
                  <div
                    key={qz.id}
                    className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-3.5 shadow-editorial flex flex-col justify-between"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-lg bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2.5 py-0.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                            {qz.level} · {qz.subject}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAF5F5] dark:bg-[#260912] px-2 py-0.5 text-[11px] font-medium text-[#5E454C] dark:text-rose-200/80">
                            <Repeat className="h-3 w-3" />
                            {maxAtt} {maxAtt === 1 ? 'Attempt' : 'Attempts'}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAF5F5] dark:bg-[#260912] px-2 py-0.5 text-[11px] font-medium text-[#5E454C] dark:text-rose-200/80">
                            <Clock className="h-3 w-3" />
                            {qz.time_limit_minutes ? `${qz.time_limit_minutes} min` : 'Untimed'}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4] pt-0.5">
                          {qz.title}
                        </h3>
                        <p className="text-xs text-[#5E454C] dark:text-rose-200/75 font-mono-num">
                          {qz.questions_json.length} MCQs · {submitted.length} submitted
                          {avgPct !== null ? ` · Avg ${avgPct}%` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleQuizActive(qz.id)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold shrink-0 cursor-pointer ${
                          qz.is_active
                            ? 'bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 text-[#059669] dark:text-emerald-300'
                            : 'bg-[#FAF5F5] dark:bg-[#260912] border border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${qz.is_active ? 'bg-[#059669]' : 'bg-rose-400/60'}`}
                        />
                        {qz.is_active ? 'Active' : 'Paused'}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-rose-950/10 dark:border-rose-200/10">
                      <button
                        type="button"
                        onClick={() => openQuizResults(qz)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFF1F2] hover:bg-[#FFE4E6] dark:bg-[#BE123C]/20 dark:hover:bg-[#BE123C]/30 border border-[#FECDD3] dark:border-rose-300/20 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] cursor-pointer"
                      >
                        <BarChart3 className="h-3.5 w-3.5" />
                        Results &amp; Answers ({allAttempts.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditQuizModal(qz)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:border-[#BE123C] hover:text-[#BE123C] cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit Quiz
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Create / Edit Test Modal */}
      <Modal
        open={testModalOpen}
        onClose={() => !savingTest && setTestModalOpen(false)}
        title={editingTestId ? 'Edit Assessment / Test' : 'Create Assessment / Test'}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveTest} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Test Title *</label>
            <input
              type="text"
              required
              value={testTitle}
              onChange={(e) => setTestTitle(e.target.value)}
              placeholder="e.g., Unit Test #3 — Trigonometry"
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2.5 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Level / Batch</label>
              <select
                value={testLevel}
                onChange={(e) => setTestLevel(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              >
                {levelChoicesForTest.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Subject</label>
              <select
                value={testSubject}
                onChange={(e) => setTestSubject(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              >
                {Array.from(new Set([...subjects, ...(testSubject ? [testSubject] : []), 'General'])).map(
                  (s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Max Marks</label>
              <input
                type="number"
                min={1}
                value={testMaxMarks}
                onChange={(e) => setTestMaxMarks(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Test Date</label>
              <input
                type="date"
                value={testDate}
                onChange={(e) => setTestDate(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={savingTest}
            className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] disabled:opacity-60 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            {savingTest
              ? 'Saving...'
              : editingTestId
                ? 'Save Test Changes'
                : 'Create Test'}
          </button>
        </form>
      </Modal>

      {/* Create / Edit Exit Quiz Modal */}
      <Modal
        open={quizModalOpen}
        onClose={() => !savingQuiz && setQuizModalOpen(false)}
        title={editingQuizId ? 'Edit Exit Quiz / MCQ Drill' : 'Build Exit Quiz / MCQ Drill'}
        subtitle="Configure target level, attempt limit, timer, and MCQ explanations."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveQuiz} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Quiz Title *</label>
            <input
              type="text"
              required
              value={quizTitle}
              onChange={(e) => setQuizTitle(e.target.value)}
              placeholder="e.g., Chapter 4 Quick Exit Check"
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Target Level</label>
              <select
                value={quizLevel}
                onChange={(e) => setQuizLevel(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              >
                {levelChoicesForQuiz.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Subject</label>
              <select
                value={quizSubject}
                onChange={(e) => setQuizSubject(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              >
                {Array.from(new Set([...subjects, ...(quizSubject ? [quizSubject] : []), 'General'])).map(
                  (s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">
                Attempts Allowed Per Student *
              </label>
              <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                {['1', '2', '3', '5'].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setQuizMaxAttempts(val)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                      quizMaxAttempts === val
                        ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white'
                        : 'bg-white dark:bg-[#260912] border border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80'
                    }`}
                  >
                    {val}x
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={50}
                value={quizMaxAttempts}
                onChange={(e) => setQuizMaxAttempts(e.target.value)}
                className="w-full rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-2.5 py-1.5 text-xs font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">
                Time Limit (Minutes · Optional)
              </label>
              <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                {[
                  { label: 'No Limit', val: '' },
                  { label: '5m', val: '5' },
                  { label: '10m', val: '10' },
                  { label: '15m', val: '15' },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setQuizTimeLimit(opt.val)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                      quizTimeLimit === opt.val
                        ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white'
                        : 'bg-white dark:bg-[#260912] border border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={360}
                value={quizTimeLimit}
                onChange={(e) => setQuizTimeLimit(e.target.value)}
                placeholder="Blank = Untimed"
                className="w-full rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-2.5 py-1.5 text-xs font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>
          </div>

          <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
            {questions.map((q, qIdx) => (
              <div
                key={qIdx}
                className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">Question {qIdx + 1}</span>
                  {questions.length > 1 && (
                    <DeleteHoldButton
                      size="xs"
                      label="Delete Q"
                      doneLabel="Removed"
                      onConfirmDelete={() => setQuestions(questions.filter((_, i) => i !== qIdx))}
                    />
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
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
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
                        className="accent-[#BE123C] dark:accent-[#E11D48]"
                      />
                      <input
                        type="text"
                        required
                        value={opt}
                        onChange={(e) => {
                          const copy = [...questions];
                          const nextOpts = [...copy[qIdx].options] as [
                            string,
                            string,
                            string,
                            string,
                          ];
                          nextOpts[optIdx] = e.target.value;
                          copy[qIdx] = { ...copy[qIdx], options: nextOpts };
                          setQuestions(copy);
                        }}
                        placeholder={`Option ${optIdx + 1}`}
                        className="w-full rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-1.5 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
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
                  className="w-full rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-1.5 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setQuestions([...questions, emptyQuestion()])}
            className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline cursor-pointer"
          >
            + Add Another Question
          </button>

          <button
            type="submit"
            disabled={savingQuiz}
            className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] disabled:opacity-60 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            {savingQuiz
              ? 'Saving...'
              : editingQuizId
                ? 'Save Quiz Changes'
                : 'Publish Exit Quiz'}
          </button>
        </form>
      </Modal>

      {/* Quiz Results & Question Breakdown Modal */}
      <Modal
        open={Boolean(resultsQuiz)}
        onClose={() => setResultsQuizId(null)}
        title={resultsQuiz ? `Quiz Results — ${resultsQuiz.title}` : 'Quiz Results'}
        subtitle={
          resultsQuiz
            ? `${resultsQuiz.level} · ${resultsQuiz.subject} · ${resultsQuiz.questions_json.length} Questions · ${resultsQuiz.max_attempts ?? 1} Attempt(s)${resultsQuiz.time_limit_minutes ? ` · ${resultsQuiz.time_limit_minutes} min` : ''}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {resultsQuiz && resultsSummary && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3">
                <p className="text-[11px] font-medium text-[#5E454C] dark:text-rose-200/75">
                  Submissions
                </p>
                <p className="text-lg font-bold font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] mt-0.5">
                  {resultsSummary.finalizedCount}
                  {resultsSummary.inProgressCount > 0 && (
                    <span className="ml-1 text-[11px] font-normal text-[#BE123C] dark:text-[#FDA4AF]">
                      (+{resultsSummary.inProgressCount} live)
                    </span>
                  )}
                </p>
              </div>
              <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3">
                <p className="text-[11px] font-medium text-[#5E454C] dark:text-rose-200/75">
                  Students
                </p>
                <p className="text-lg font-bold font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] mt-0.5">
                  {resultsSummary.uniqueStudents}
                </p>
              </div>
              <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3">
                <p className="text-[11px] font-medium text-[#5E454C] dark:text-rose-200/75">
                  Average Score
                </p>
                <p className="text-lg font-bold font-mono-num mt-0.5 text-[#059669]">
                  {resultsSummary.avgPct !== null ? `${resultsSummary.avgPct}%` : '—'}
                </p>
              </div>
              <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3">
                <p className="text-[11px] font-medium text-[#5E454C] dark:text-rose-200/75">
                  Time Expired
                </p>
                <p className="text-lg font-bold font-mono-num mt-0.5 text-[#B45309]">
                  {resultsSummary.timedOutCount}
                </p>
              </div>
            </div>

            {resultsSummary.finalizedCount > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                  Per-Question Accuracy Overview
                </p>
                <div className="flex flex-wrap gap-2">
                  {resultsSummary.perQuestionStats.map((qs) => {
                    const pillCls =
                      qs.pct === null
                        ? 'bg-[#FAF5F5] text-[#5E454C] dark:bg-[#260912] dark:text-rose-200/80'
                        : qs.pct >= 70
                          ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]'
                          : qs.pct >= 40
                            ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
                            : 'bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]';
                    return (
                      <div
                        key={qs.qIdx}
                        title={qs.question}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold font-mono-num ${pillCls}`}
                      >
                        Q{qs.qIdx + 1}:{' '}
                        {qs.pct !== null
                          ? `${qs.correctCount}/${qs.answeredCount} (${qs.pct}%)`
                          : 'No data'}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2.5 max-h-[52vh] overflow-y-auto pr-1">
              {resultsAttempts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-rose-950/20 dark:border-rose-200/20 p-6 text-center text-xs text-[#5E454C] dark:text-rose-200/75">
                  No students have attempted this quiz yet.
                </div>
              ) : (
                resultsAttempts.map((att: QuizAttempt) => {
                  const stu = students.find((s) => s.id === att.student_id);
                  const pct = Math.round((att.score / Math.max(1, att.total_questions)) * 100);
                  const expanded = expandedAttemptId === att.id;
                  const statusLabel =
                    att.status === 'in_progress'
                      ? 'In Progress'
                      : att.status === 'timed_out'
                        ? 'Time Up'
                        : 'Completed';
                  const statusClass =
                    att.status === 'in_progress'
                      ? 'bg-[#FFF1F2] text-[#BE123C] dark:bg-[#BE123C]/20 dark:text-[#FDA4AF]'
                      : att.status === 'timed_out'
                        ? 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/50 dark:text-amber-300'
                        : 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/50 dark:text-emerald-300';
                  const tsLabel = att.completed_at ?? att.started_at;
                  const answers = att.answers_json ?? [];

                  return (
                    <div
                      key={att.id}
                      className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedAttemptId(expanded ? null : att.id)}
                        className="w-full p-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[#FAF5F5] dark:hover:bg-[#260912] cursor-pointer"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                              {stu?.full_name ?? 'Student'}
                            </span>
                            {stu?.student_code && (
                              <span className="text-[11px] font-mono-num text-[#5E454C] dark:text-rose-200/75">
                                {stu.student_code}
                              </span>
                            )}
                            <span className="rounded-md bg-[#FAF5F5] dark:bg-[#260912] px-2 py-0.5 text-[10px] font-semibold text-[#5E454C] dark:text-rose-200/80">
                              Attempt #{att.attempt_number ?? 1}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${statusClass}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          {tsLabel && (
                            <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                              {new Date(tsLabel).toLocaleString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-mono-num text-sm font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                            {att.score}/{att.total_questions}{' '}
                            <span className="text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
                              ({pct}%)
                            </span>
                          </span>
                          {expanded ? (
                            <ChevronUp className="h-4 w-4 text-[#765F66] dark:text-rose-200/60" />
                          ) : (
                            <ChevronDown className="h-4 w-4 text-[#765F66] dark:text-rose-200/60" />
                          )}
                        </div>
                      </button>

                      {expanded && (
                        <div className="border-t border-rose-950/10 dark:border-rose-200/10 bg-[#FAF5F5] dark:bg-[#140409] p-3.5 space-y-2.5">
                          {answers.length === 0 ? (
                            <p className="text-xs text-[#5E454C] dark:text-rose-200/75 italic">
                              {att.status === 'in_progress'
                                ? 'Student has started this attempt but has not answered a question yet.'
                                : `Per-question answer breakdown was not recorded for this earlier attempt (${att.score}/${att.total_questions} scored).`}
                            </p>
                          ) : (
                            resultsQuiz.questions_json.map((q, qIdx) => {
                              const picked = answers.find((x) => x.questionIndex === qIdx);
                              const chosenText =
                                picked !== undefined
                                  ? q.options[picked.selectedIndex] ?? `Option ${picked.selectedIndex + 1}`
                                  : null;
                              const correctText =
                                q.options[q.correctIndex] ?? `Option ${q.correctIndex + 1}`;

                              return (
                                <div
                                  key={qIdx}
                                  className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-3 text-xs space-y-1.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                                      Q{qIdx + 1}. {q.question}
                                    </p>
                                    {picked ? (
                                      picked.isCorrect ? (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#059669] shrink-0">
                                          <CheckCircle2 className="h-3.5 w-3.5" /> Correct
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#BE123C] shrink-0">
                                          <XCircle className="h-3.5 w-3.5" /> Wrong
                                        </span>
                                      )
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#765F66] dark:text-rose-200/60 shrink-0">
                                        <HelpCircle className="h-3.5 w-3.5" /> Unattempted
                                      </span>
                                    )}
                                  </div>

                                  {picked ? (
                                    <p
                                      className={
                                        picked.isCorrect
                                          ? 'text-[#059669] font-medium'
                                          : 'text-[#BE123C] font-medium'
                                      }
                                    >
                                      Student chose: {chosenText}
                                    </p>
                                  ) : (
                                    <p className="text-[#5E454C] dark:text-rose-200/75 italic">
                                      Skipped / not reached before submission
                                    </p>
                                  )}

                                  {(!picked || !picked.isCorrect) && (
                                    <p className="text-[#059669] font-medium">
                                      Correct answer: {correctText}
                                    </p>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </Modal>

      <CorrectionRequestModal
        open={Boolean(scoreCorrectionTarget && activeTuition)}
        onClose={() => setScoreCorrectionTarget(null)}
        title="Request Test Marks Edit"
        summaryText={
          scoreCorrectionTarget
            ? `${scoreCorrectionTarget.studentName} scored ${scoreCorrectionTarget.currentMarks}/${scoreCorrectionTarget.maxMarks} in "${scoreCorrectionTarget.testTitle}". Saved marks are locked to Super Admin.`
            : ''
        }
        onSubmitReason={async (reason) => {
          if (!scoreCorrectionTarget || !activeTuition) {
            return { ok: false, error: 'Missing marks target.' };
          }
          const parsedMarks = Number(reqMarksInput);
          if (
            Number.isNaN(parsedMarks) ||
            parsedMarks < 0 ||
            parsedMarks > scoreCorrectionTarget.maxMarks
          ) {
            return {
              ok: false,
              error: `Marks must be between 0 and ${scoreCorrectionTarget.maxMarks}.`,
            };
          }
          return submitCorrectionRequest({
            tuitionId: activeTuition.id,
            recordType: 'test_score',
            recordId: `${scoreCorrectionTarget.testId}|${scoreCorrectionTarget.studentId}`,
            studentId: scoreCorrectionTarget.studentId,
            studentName: scoreCorrectionTarget.studentName,
            summaryTitle: `Test Marks (${scoreCorrectionTarget.testTitle}) — ${scoreCorrectionTarget.studentName}`,
            currentValue: {
              marksObtained: scoreCorrectionTarget.currentMarks,
              remarks: scoreCorrectionTarget.currentRemarks,
            },
            requestedValue: {
              testId: scoreCorrectionTarget.testId,
              studentId: scoreCorrectionTarget.studentId,
              marksObtained: parsedMarks,
              remarks: reqRemarksInput.trim(),
            },
            reason,
            requestedByRole: 'tutor',
            requestedByName: currentUser?.full_name || 'Tutor',
            requestedById: currentUser?.id ?? null,
          });
        }}
      >
        {scoreCorrectionTarget && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">
                Requested Marks (out of {scoreCorrectionTarget.maxMarks}) *
              </label>
              <input
                type="number"
                required
                min={0}
                max={scoreCorrectionTarget.maxMarks}
                value={reqMarksInput}
                onChange={(e) => setReqMarksInput(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-mono-num font-bold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Updated Remarks</label>
              <input
                type="text"
                value={reqRemarksInput}
                onChange={(e) => setReqRemarksInput(e.target.value)}
                placeholder="Optional remark"
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>
          </div>
        )}
      </CorrectionRequestModal>
    </DashboardShell>
  );
}
