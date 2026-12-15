'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  Award,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  Flame,
  GraduationCap,
  LogOut,
  Play,
  ShieldCheck,
  Star,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BlurText, GlareHover, SpotlightCard, TiltedCard } from '@/components/reactbits';
import { useClassora } from '@/lib/data-provider';
import { computeStudentAttendanceStats } from '@/lib/alphabet';
import { AUTO_ABSENT_NOTE } from '@/lib/attendance-eod';
import { Quiz, StudentPortalBundle } from '@/types/database';

export default function StudentPortalPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const {
    ready,
    getDatasetForStudentPortal,
    updateHomeworkStatus,
    recordQuizAttempt,
    uploadMediaFile,
  } = useClassora();

  const [authChecking, setAuthChecking] = useState(true);
  const [pausedByAdmin, setPausedByAdmin] = useState(false);
  const [bundle, setBundle] = useState<StudentPortalBundle | null>(null);
  const [sessionMeta, setSessionMeta] = useState<{
    studentId: string;
    tuitionId: string;
    mode: 'supabase' | 'local';
  } | null>(null);

  const [tab, setTab] = useState<'homework' | 'quizzes' | 'attendance' | 'scores'>('homework');

  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [quizScore, setQuizScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    fetch('/api/student/me')
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as {
          authenticated?: boolean;
          paused?: boolean;
          mode?: 'supabase' | 'local';
          session?: { studentId: string; tuitionId: string };
          bundle?: StudentPortalBundle;
        } | null;
        if (!res.ok && !json?.paused) return null;
        return json;
      })
      .then((data) => {
        if (!active) return;
        if (data?.paused) {
          setPausedByAdmin(true);
          setAuthChecking(false);
          return;
        }
        if (!data || !data.authenticated || !data.session || !data.mode) {
          setAuthChecking(false);
          return;
        }
        setSessionMeta({
          studentId: data.session.studentId,
          tuitionId: data.session.tuitionId,
          mode: data.mode,
        });
        if (data.bundle) setBundle(data.bundle);
        setAuthChecking(false);
      })
      .catch(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [ready]);

  const resolvedBundle: StudentPortalBundle | null = useMemo(() => {
    if (bundle) return bundle;
    if (!sessionMeta || sessionMeta.mode === 'supabase') return null;

    const ds = getDatasetForStudentPortal(sessionMeta.tuitionId);
    const stu = ds.students.find((s) => s.id === sessionMeta.studentId);
    const t = ds.tuitions.find((x) => x.id === sessionMeta.tuitionId);
    if (!stu || !t || !t.is_active) return null;

    // Strictly construct ONLY academic fields — ZERO fees or payment history
    return {
      student: {
        id: stu.id,
        tuition_id: stu.tuition_id,
        full_name: stu.full_name,
        level: stu.level,
        stream_or_board: stu.stream_or_board,
        usual_slot: stu.usual_slot,
        student_code: stu.student_code,
        streak_days: stu.streak_days,
        stars_count: stu.stars_count,
        tuition_name: t.name,
        tuition_slug: t.slug,
        joined_at: stu.joined_at,
      },
      tuition: {
        id: t.id,
        name: t.name,
        slug: t.slug,
        logo_url: t.logo_url,
        sessions_offered: t.sessions_offered,
        subjects: t.subjects,
      },
      attendance: ds.attendance.filter((a) => a.student_id === stu.id),
      homework: ds.homework.filter(
        (h) =>
          h.tuition_id === t.id &&
          ((h.target_type === 'level' && h.target_level === stu.level) ||
            (h.target_type === 'specific_students' && h.target_student_ids?.includes(stu.id)))
      ),
      homework_status: ds.homework_status.filter((hs) => hs.student_id === stu.id),
      tests: ds.tests.filter((tst) => tst.tuition_id === t.id && tst.level === stu.level),
      test_scores: ds.test_scores.filter((ts) => ts.student_id === stu.id),
      quizzes: ds.quizzes.filter(
        (q) => q.tuition_id === t.id && q.level === stu.level && q.is_active
      ),
      quiz_attempts: ds.quiz_attempts.filter((qa) => qa.student_id === stu.id),
    };
  }, [bundle, sessionMeta, getDatasetForStudentPortal]);

  const handleSubmitHw = async (homeworkId: string, file?: File) => {
    if (!sessionMeta || !resolvedBundle) return;
    let photoUrl: string | null = null;
    if (file) {
      photoUrl = await uploadMediaFile(file, 'homework-media');
    }

    await fetch('/api/student/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'submit_homework', homeworkId, photoUrl }),
    });

    if (sessionMeta.mode !== 'supabase') {
      await updateHomeworkStatus({
        homeworkId,
        studentId: resolvedBundle.student.id,
        status: 'submitted',
        submissionPhotoUrl: photoUrl,
        tuitionIdOverride: resolvedBundle.student.tuition_id,
      });
    } else {
      const meRes = await fetch('/api/student/me');
      const meJson = (await meRes.json()) as { bundle?: StudentPortalBundle };
      if (meJson.bundle) setBundle(meJson.bundle);
    }

    try {
      confetti({ particleCount: 45, spread: 55, origin: { y: 0.7 } });
    } catch {
      // Ignore
    }
    toast.success('Homework submitted! +1 Star earned!');
  };

  const startQuiz = (q: Quiz) => {
    setActiveQuiz(q);
    setQIndex(0);
    setSelectedOpt(null);
    setAnswered(false);
    setQuizScore(0);
    setQuizFinished(false);
  };

  const handleAnswerOption = (idx: number) => {
    if (!activeQuiz || answered) return;
    setSelectedOpt(idx);
    setAnswered(true);
    if (idx === activeQuiz.questions_json[qIndex].correctIndex) {
      setQuizScore((s) => s + 1);
    }
  };

  const handleNextQuestion = async () => {
    if (!activeQuiz || !sessionMeta || !resolvedBundle) return;
    if (qIndex + 1 < activeQuiz.questions_json.length) {
      setQIndex((i) => i + 1);
      setSelectedOpt(null);
      setAnswered(false);
      return;
    }

    setQuizFinished(true);
    const total = activeQuiz.questions_json.length;
    await fetch('/api/student/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'submit_quiz',
        quizId: activeQuiz.id,
        score: quizScore,
        totalQuestions: total,
      }),
    });

    if (sessionMeta.mode !== 'supabase') {
      await recordQuizAttempt({
        quizId: activeQuiz.id,
        studentId: resolvedBundle.student.id,
        score: quizScore,
        totalQuestions: total,
        tuitionIdOverride: resolvedBundle.student.tuition_id,
      });
    } else {
      const meRes = await fetch('/api/student/me');
      const meJson = (await meRes.json()) as { bundle?: StudentPortalBundle };
      if (meJson.bundle) setBundle(meJson.bundle);
    }

    try {
      confetti({ particleCount: 80, spread: 70, origin: { y: 0.65 } });
    } catch {
      // Ignore
    }
    toast.success(`Quiz completed! Scored ${quizScore}/${total} — Stars added!`);
  };

  const handleLogout = async () => {
    await fetch('/api/student/logout', { method: 'POST' });
    router.replace('/student-login');
  };

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] text-sm text-[#52525B]">
        Verifying student session...
      </div>
    );
  }

  const isLocalPaused =
    pausedByAdmin ||
    (sessionMeta &&
      sessionMeta.mode !== 'supabase' &&
      Boolean(getDatasetForStudentPortal(sessionMeta.tuitionId).tuitions.find((x) => x.id === sessionMeta.tuitionId)?.is_active === false));

  if (isLocalPaused) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] p-6 text-center space-y-4">
        <ClassoraLogo />
        <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">Student Portal Paused</h1>
        <p className="text-sm text-[#52525B] dark:text-zinc-400 max-w-sm">
          Your coaching institute&apos;s workspace is currently paused. Please contact your tutor for assistance.
        </p>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-xl bg-[#09090B] dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-[#09090B] cursor-pointer"
        >
          Sign Out
        </button>
      </div>
    );
  }

  if (!resolvedBundle) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F9F9FB] dark:bg-[#09090B] p-6 text-center space-y-4">
        <ClassoraLogo />
        <h1 className="text-2xl font-bold">Student Session Required</h1>
        <p className="text-sm text-[#52525B] max-w-sm">
          Sign in with your Student ID and 4-digit PIN provided by your tutor.
        </p>
        <Link
          href="/student-login"
          className="rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white"
        >
          Go to Student Login
        </Link>
      </div>
    );
  }

  const {
    student,
    tuition,
    homework,
    homework_status,
    quizzes,
    quiz_attempts,
    attendance,
    tests,
    test_scores,
  } = resolvedBundle;
  const xpPercent = Math.min(100, ((student.stars_count % 25) / 25) * 100);
  const scholarLevel = Math.floor(student.stars_count / 25) + 1;
  const attStats = computeStudentAttendanceStats(student, attendance);
  const attPresentCount = attStats.presentCount;
  const attPct = attStats.percent;

  return (
    <div className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] text-[#09090B] dark:text-zinc-50">
      <header className="sticky top-0 z-30 border-b border-[#E4E4E7] dark:border-white/[0.08] bg-white/85 dark:bg-[#09090B]/85 backdrop-blur-xl px-4 sm:px-6 py-3">
        <div className="mx-auto max-w-5xl flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ClassoraLogo size="sm" showWordmark={false} />
            <div>
              <p className="text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">
                {tuition.name}
              </p>
              <p className="text-xs text-[#52525B] dark:text-zinc-400 font-mono-num">
                {student.student_code} · {student.level}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-rose-400 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-6 space-y-6">
        {/* Indigo + Violet 3D Tilted Scholar Card with flipOnClick + gyroscope + GlareHover badges */}
        <TiltedCard
          containerWidth="100%"
          containerHeight={224}
          imageWidth="100%"
          imageHeight={224}
          flipOnClick={true}
          gyroscope={true}
          radius={22}
          glare={theme === 'dark' ? 0.28 : 0.2}
          backContent={
            <div className="h-full w-full bg-[#121215] border border-zinc-800 text-white p-5 sm:p-6 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-widest text-sky-300">
                  Attendance &amp; Academic Summary
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px]">
                  Tap card to flip ↻
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="text-[10px] uppercase text-sky-200">Attendance</p>
                  <p className="font-mono-num text-xl font-bold mt-1">{attPct}%</p>
                  <p className="text-[10px] text-sky-200">{attPresentCount}/{attStats.totalCount} sessions</p>
                </div>
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="text-[10px] uppercase text-sky-200">Tests</p>
                  <p className="font-mono-num text-xl font-bold mt-1">{test_scores.length}</p>
                  <p className="text-[10px] text-sky-200">Graded reports</p>
                </div>
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="text-[10px] uppercase text-sky-200">Quizzes</p>
                  <p className="font-mono-num text-xl font-bold mt-1">{quiz_attempts.length}</p>
                  <p className="text-[10px] text-sky-200">Completed</p>
                </div>
              </div>

              <p className="text-[11px] text-sky-200/90 text-center">
                {tuition.name} · Academic Student ID Card (Parent contact linked on Parent Portal)
              </p>
            </div>
          }
        >
          <div className="h-full w-full bg-[#09090B] border border-zinc-800 text-white p-5 sm:p-6 flex flex-col justify-between shadow-editorial">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider">
                    <GraduationCap className="h-3.5 w-3.5" /> Scholar Level {scholarLevel}
                  </span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-sky-100">
                    Tap card to flip ↻
                  </span>
                </div>
                <div className="mt-2">
                  <BlurText
                    as="h1"
                    text={`Hey ${student.full_name.split(' ')[0]}, ready to level up?`}
                    className="text-xl sm:text-2xl font-bold text-white"
                  />
                </div>
                <p className="text-xs text-sky-200 mt-0.5">
                  {student.level} · {student.usual_slot} Batch ·{' '}
                  <span className="font-mono-num">{student.student_code}</span>
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <GlareHover
                  variant="sheen"
                  glareOpacity={0.2}
                  borderRadius="16px"
                  className="bg-white/10 border-white/15"
                >
                  <div className="px-3.5 py-2.5 text-center">
                    <Flame className="h-4 w-4 text-amber-400 mx-auto" />
                    <p className="font-mono-num text-lg font-bold mt-0.5">{student.streak_days}</p>
                    <p className="text-[9px] uppercase tracking-wider text-sky-200">Day Streak</p>
                  </div>
                </GlareHover>
                <GlareHover
                  variant="sheen"
                  glareOpacity={0.2}
                  borderRadius="16px"
                  className="bg-white/10 border-white/15"
                >
                  <div className="px-3.5 py-2.5 text-center">
                    <Star className="h-4 w-4 text-sky-300 mx-auto" />
                    <p className="font-mono-num text-lg font-bold mt-0.5">{student.stars_count}</p>
                    <p className="text-[9px] uppercase tracking-wider text-sky-200">Stars</p>
                  </div>
                </GlareHover>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-medium text-sky-200 mb-1 font-mono-num">
                <span>XP to Level {scholarLevel + 1}</span>
                <span>{student.stars_count % 25} / 25 Stars</span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#3B82F6] transition-all duration-500"
                  style={{ width: `${xpPercent}%` }}
                />
              </div>
            </div>
          </div>
        </TiltedCard>

        {/* Spring Navigation Tabs (Strictly Academic — Zero Fees) */}
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-1.5 shadow-editorial">
          {(
            [
              { id: 'homework', label: `Homework (${homework.length})`, icon: <BookOpen className="h-4 w-4" /> },
              { id: 'quizzes', label: `Exit Quizzes (${quizzes.length})`, icon: <Play className="h-4 w-4" /> },
              { id: 'attendance', label: `Attendance (${attendance.length})`, icon: <CalendarCheck2 className="h-4 w-4" /> },
              { id: 'scores', label: `Test Scores (${test_scores.length})`, icon: <Award className="h-4 w-4" /> },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-[#52525B] dark:text-zinc-300 hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="studentTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6]"
                  />
                )}
                <span className="relative z-10">{item.icon}</span>
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Views */}
        {tab === 'homework' && (
          <div className="space-y-3">
            {homework.length === 0 ? (
              <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
                All caught up! No homework posted right now.
              </div>
            ) : (
              homework.map((hw) => {
                const st = homework_status.find((hs) => hs.homework_id === hw.id);
                const done = st && (st.status === 'submitted' || st.status === 'checked');
                return (
                  <SpotlightCard
                    key={hw.id}
                    theme={theme === 'dark' ? 'dark' : 'light'}
                    proximity={80}
                    ambient={true}
                    spotlightColor="rgba(29, 78, 216, 0.1)"
                    className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-2.5 py-0.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                            {hw.subject}
                          </span>
                          <span className="text-xs text-[#52525B] dark:text-zinc-400">
                            Due: {hw.due_date}
                          </span>
                        </div>
                        <h3 className="text-lg font-semibold">{hw.title}</h3>
                        {hw.description && (
                          <p className="text-sm text-[#52525B] dark:text-zinc-300">{hw.description}</p>
                        )}
                        {hw.attachment_url && (
                          <img
                            src={hw.attachment_url}
                            alt="Study material"
                            className="mt-2 h-32 rounded-xl border border-[#E4E4E7] object-cover"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!done ? (
                          <button
                            type="button"
                            onClick={() => handleSubmitHw(hw.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4" /> Mark Done (+1⭐)
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] text-[#059669] px-3 py-2 text-xs font-semibold">
                            <CheckCircle2 className="h-4 w-4" />
                            {st?.status === 'checked' ? 'Checked ⭐' : 'Submitted'}
                          </span>
                        )}
                        <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 text-xs font-semibold cursor-pointer">
                          <Upload className="h-3.5 w-3.5 text-[#1D4ED8]" />
                          Upload Photo
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleSubmitHw(hw.id, file);
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                  </SpotlightCard>
                );
              })
            )}
          </div>
        )}

        {tab === 'quizzes' && (
          <div className="space-y-4">
            {activeQuiz ? (
              <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 shadow-editorial space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-semibold uppercase text-[#1D4ED8] dark:text-[#3B82F6] font-mono-num">
                      {activeQuiz.subject} · Question {qIndex + 1} of{' '}
                      {activeQuiz.questions_json.length}
                    </span>
                    <h2 className="text-xl font-bold mt-0.5">{activeQuiz.title}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveQuiz(null)}
                    className="text-xs font-semibold text-[#52525B] hover:underline cursor-pointer"
                  >
                    Exit Quiz
                  </button>
                </div>

                {quizFinished ? (
                  <div className="text-center py-8 space-y-3">
                    <Award className="h-12 w-12 text-[#B45309] mx-auto" />
                    <h3 className="text-2xl font-bold font-mono-num">
                      You Scored {quizScore} / {activeQuiz.questions_json.length}!
                    </h3>
                    <p className="text-sm text-[#52525B] dark:text-zinc-400">
                      You earned +{Math.max(1, quizScore)} Stars on your Scholar profile.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveQuiz(null)}
                      className="rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                    >
                      Back to Quizzes
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-base font-semibold text-[#09090B] dark:text-white">
                      {activeQuiz.questions_json[qIndex].question}
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {activeQuiz.questions_json[qIndex].options.map((opt, idx) => {
                        const isCorrect = idx === activeQuiz.questions_json[qIndex].correctIndex;
                        const isPicked = selectedOpt === idx;
                        let style =
                          'border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 hover:border-[#1D4ED8]';
                        if (answered) {
                          if (isCorrect)
                            style =
                              'border-[#059669] bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669] dark:text-emerald-200';
                          else if (isPicked)
                            style =
                              'border-[#BE123C] bg-[#FFF1F2] dark:bg-rose-950/60 text-[#BE123C] dark:text-rose-200';
                        }
                        return (
                          <motion.button
                            key={idx}
                            whileTap={{ scale: 0.98 }}
                            type="button"
                            disabled={answered}
                            onClick={() => handleAnswerOption(idx)}
                            className={`rounded-xl border-2 p-3.5 text-left text-sm font-semibold transition-all cursor-pointer ${style}`}
                          >
                            {opt}
                          </motion.button>
                        );
                      })}
                    </div>

                    {answered && (
                      <div className="rounded-xl bg-[#F0F9FF] dark:bg-sky-950/40 border border-[#BAE6FD] dark:border-sky-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs sm:text-sm">
                          <p className="font-semibold text-[#0369A1] dark:text-sky-200">
                            {selectedOpt === activeQuiz.questions_json[qIndex].correctIndex
                              ? '✅ Spot on!'
                              : '💡 Concept Explanation:'}
                          </p>
                          <p className="text-[#52525B] dark:text-zinc-300 mt-0.5">
                            {activeQuiz.questions_json[qIndex].explanation || 'Keep practicing!'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleNextQuestion}
                          className="rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shrink-0 cursor-pointer"
                        >
                          {qIndex + 1 < activeQuiz.questions_json.length
                            ? 'Next Question →'
                            : 'Finish & Claim Stars'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : quizzes.length === 0 ? (
              <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
                No exit quizzes active for {student.level} yet.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {quizzes.map((qz) => {
                  const pastAttempts = quiz_attempts.filter((a) => a.quiz_id === qz.id);
                  const best = pastAttempts.length
                    ? Math.max(...pastAttempts.map((a) => a.score))
                    : null;
                  return (
                    <SpotlightCard
                      key={qz.id}
                      theme={theme === 'dark' ? 'dark' : 'light'}
                      proximity={80}
                      ambient={true}
                      spotlightColor="rgba(29, 78, 216, 0.1)"
                      className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] space-y-3"
                    >
                      <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-2.5 py-0.5 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300">
                        {qz.subject} · {qz.questions_json.length} Questions
                      </span>
                      <h3 className="text-lg font-semibold">{qz.title}</h3>
                      <div className="flex items-center justify-between pt-2">
                        <span className="text-xs text-[#52525B] font-mono-num">
                          {best !== null
                            ? `Best Score: ${best}/${qz.questions_json.length}`
                            : 'Not attempted yet'}
                        </span>
                        <button
                          type="button"
                          onClick={() => startQuiz(qz)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" /> Start Quiz
                        </button>
                      </div>
                    </SpotlightCard>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'attendance' && (
          <div className="space-y-2.5">
            {attStats.records.length === 0 ? (
              <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
                No attendance logs recorded since joining yet.
              </div>
            ) : (
              attStats.records.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] px-4 py-3 flex items-center justify-between text-xs sm:text-sm shadow-editorial"
                >
                  <span className="font-mono-num font-semibold">
                    {a.attendance_date} · {a.session}
                    {a.notes === AUTO_ABSENT_NOTE && (
                      <span className="ml-2 font-sans text-[10px] font-medium text-[#BE123C]">
                        (Auto EOD)
                      </span>
                    )}
                  </span>
                  <span
                    className={`rounded-full px-3 py-0.5 text-xs font-semibold capitalize ${
                      a.status === 'present'
                        ? 'bg-[#ECFDF5] text-[#059669]'
                        : a.status === 'late'
                          ? 'bg-[#FFFBEB] text-[#B45309]'
                          : 'bg-[#FFF1F2] text-[#BE123C]'
                    }`}
                  >
                    {a.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'scores' && (
          <div className="space-y-3">
            {test_scores.length === 0 ? (
              <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-8 text-center text-sm text-[#52525B]">
                No graded test results posted yet.
              </div>
            ) : (
              test_scores.map((sc) => {
                const t = tests.find((tst) => tst.id === sc.test_id);
                const pct = t && t.max_marks > 0 ? Math.round((sc.marks_obtained / t.max_marks) * 100) : 0;
                return (
                  <div
                    key={sc.id}
                    className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 flex items-center justify-between shadow-editorial"
                  >
                    <div>
                      <p className="font-semibold text-base">{t?.title ?? 'Assessment'}</p>
                      <p className="text-xs text-[#52525B] dark:text-zinc-400">
                        {t?.subject} · <span className="font-mono-num">{t?.test_date}</span>
                      </p>
                      {sc.remarks && (
                        <p className="text-xs text-[#1D4ED8] dark:text-[#3B82F6] mt-1">{sc.remarks}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-mono-num font-bold text-lg">
                        {sc.marks_obtained} / {t?.max_marks ?? 100}
                      </p>
                      <p className="text-xs font-semibold text-[#059669] font-mono-num">{pct}%</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        <p className="flex items-center justify-center gap-1.5 text-xs text-[#52525B] pt-4">
          <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
          Student Academic Portal — Protected by BatchFlow
        </p>
      </main>
    </div>
  );
}
