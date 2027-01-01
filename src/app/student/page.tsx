'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  AlertTriangle,
  Award,
  BellRing,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Clock,
  Edit2,
  ExternalLink,
  FileDown,
  FileText,
  Flame,
  FolderOpen,
  GraduationCap,
  Lock,
  LogOut,
  Play,
  QrCode,
  Repeat,
  RotateCcw,
  ShieldCheck,
  Star,
  Trophy,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { PortalHandwritingWelcome } from '@/components/portal/PortalHandwritingWelcome';
import { ThemeToggle, useTheme } from '@/components/providers/ThemeProvider';
import { BlurText, GlareHover, SpotlightCard, TiltedCard } from '@/components/reactbits';
import { CorrectionRequestModal } from '@/components/ui/CorrectionRequestModal';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { Modal } from '@/components/ui/Modal';
import { OdometerNumber } from '@/components/ui/OdometerNumber';
import { PortalWorkspaceSkeleton, SkeletonHandoff } from '@/components/ui/SkeletonHandoff';
import { useClassora } from '@/lib/data-provider';
import { sanitizeSafeUrl } from '@/lib/sanitize';
import { computeStudentAttendanceStats } from '@/lib/alphabet';
import { AUTO_ABSENT_NOTE, isHolidayOrWeeklyOffDate } from '@/lib/attendance-eod';
import {
  compressImageFile,
  compressImageToDataUrl,
  getStudentMilestoneBadges,
  getStudentXpSummary,
  isHomeworkOverdue,
  normalizeMediaUrls,
  sortHomeworkNewestFirst,
  STAR_RULES_GUIDE,
} from '@/lib/media';
import {
  buildStudentProgressPayload,
  downloadProgressReportPDF,
  downloadStudentCertificatePDF,
} from '@/lib/pdf-generator';
import { getTodayISO } from '@/lib/upi';
import {
  HomeworkStatus,
  Quiz,
  QuizAttempt,
  StudentPortalBundle,
  StudyMaterialCategory,
} from '@/types/database';

function formatCountdownMMSS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function StudentPortalPage() {
  const router = useRouter();
  const { theme } = useTheme();
  const {
    ready,
    getDatasetForStudentPortal,
    updateHomeworkStatus,
    submitCorrectionRequest,
    startQuizAttemptLocal,
    saveQuizAnswerLocal,
    finishQuizAttemptLocal,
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

  const [tab, setTab] = useState<
    'homework' | 'quizzes' | 'materials' | 'schedule' | 'attendance' | 'scores' | 'achievements'
  >('homework');
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [liveQrToken, setLiveQrToken] = useState<string>('');
  const liveQrExpiresAtRef = useRef<number>(0);
  const qrFetchingRef = useRef<boolean>(false);
  const [qrCountdownSec, setQrCountdownSec] = useState<number>(20);
  const [qrClockText, setQrClockText] = useState<string>('');
  const [qrLoading, setQrLoading] = useState<boolean>(false);
  const [qrError, setQrError] = useState<string>('');
  const [reopenHwTarget, setReopenHwTarget] = useState<{
    id: string;
    title: string;
    status: string;
  } | null>(null);
  const [matCatFilter, setMatCatFilter] = useState<'all' | StudyMaterialCategory>('all');
  const today = getTodayISO();

  const [uploadingHwId, setUploadingHwId] = useState<string | null>(null);
  const [hwFilter, setHwFilter] = useState<'all' | 'done' | 'not_done'>('all');
  const [noteDraftByHw, setNoteDraftByHw] = useState<Record<string, string>>({});
  const [editingSubHwId, setEditingSubHwId] = useState<string | null>(null);
  const [editDraftUrls, setEditDraftUrls] = useState<string[]>([]);
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<QuizAttempt | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [answerSubmitting, setAnswerSubmitting] = useState(false);
  const [lastReveal, setLastReveal] = useState<{
    isCorrect: boolean;
    correctIndex: number;
    explanation: string;
  } | null>(null);
  const [allQuestionsLocked, setAllQuestionsLocked] = useState(false);
  const [quizScore, setQuizScore] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);
  const [timedOutFinish, setTimedOutFinish] = useState(false);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const finishingRef = useRef(false);
  const autoResumedIdRef = useRef<string | null>(null);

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
        weekly_off_days: t.weekly_off_days ?? [],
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
      quizzes: ds.quizzes
        .filter((q) => q.tuition_id === t.id && q.level === stu.level && q.is_active)
        .map((q) => {
          const hasCompleted = ds.quiz_attempts.some(
            (qa) => qa.quiz_id === q.id && qa.student_id === stu.id
          );
          if (hasCompleted) return q;
          return {
            ...q,
            questions_json: (q.questions_json ?? []).map((item) => ({
              ...item,
              correctIndex: -1,
              explanation: '',
            })),
          };
        }),
      quiz_attempts: ds.quiz_attempts.filter((qa) => qa.student_id === stu.id),
      certificates: (ds.certificates ?? []).filter((c) => c.student_id === stu.id),
      study_materials: (ds.study_materials ?? []).filter(
        (m) => m.tuition_id === t.id && (m.level === 'All Levels' || m.level === stu.level)
      ),
      timetable_slots: (ds.timetable_slots ?? []).filter(
        (tsl) => tsl.tuition_id === t.id && (tsl.level === 'All Levels' || tsl.level === stu.level)
      ),
      schedule_updates: (ds.schedule_updates ?? []).filter(
        (u) => u.tuition_id === t.id && (u.level === 'All Levels' || u.level === stu.level)
      ),
      tuition_holidays: (ds.holidays ?? []).filter(
        (h) =>
          h.tuition_id === t.id &&
          (h.levels.length === 0 || h.levels.includes(stu.level))
      ),
    };
  }, [bundle, sessionMeta, getDatasetForStudentPortal]);

  const uploadStudentHwFiles = async (files: File[]): Promise<string[]> => {
    if (!sessionMeta || files.length === 0) return [];
    const preparedFiles = await Promise.all(
      files.map((f) => compressImageFile(f, 1280, 0.72))
    );

    if (sessionMeta.mode === 'supabase') {
      try {
        const fd = new FormData();
        preparedFiles.forEach((f) => fd.append('files', f));
        const res = await fetch('/api/student/upload', {
          method: 'POST',
          body: fd,
        });
        if (res.ok) {
          const json = (await res.json().catch(() => null)) as {
            urls?: string[];
          } | null;
          if (Array.isArray(json?.urls) && json.urls.length > 0) {
            return json.urls;
          }
        }
      } catch {
        // Fallback below
      }
      const compressed = await Promise.all(
        preparedFiles.map((f) => compressImageToDataUrl(f, 1280, 0.72))
      );
      return compressed.filter((u): u is string => Boolean(u));
    }

    const uploaded = await Promise.all(
      preparedFiles.map((f) => uploadMediaFile(f, 'homework-media'))
    );
    return uploaded.filter((u): u is string => Boolean(u));
  };

  const persistStudentHwSubmission = async (
    homeworkId: string,
    nextUrls: string[] | null,
    isEdit = false,
    noteOverride?: string
  ) => {
    if (!sessionMeta || !resolvedBundle) return;
    const prevSt = resolvedBundle.homework_status.find(
      (hs) => hs.homework_id === homeworkId
    );
    const prevBundleSnapshot = bundle;
    const wasAlreadySubmitted = Boolean(prevSt && prevSt.status !== 'pending');
    const cleanUrls = nextUrls ?? normalizeMediaUrls(
      prevSt?.submission_photo_urls,
      prevSt?.submission_photo_url
    );
    const primaryUrl = cleanUrls[0] ?? null;
    const noteText =
      noteOverride !== undefined
        ? noteOverride.trim()
        : (noteDraftByHw[homeworkId] ?? prevSt?.student_note ?? '').trim();

    if (sessionMeta.mode !== 'supabase') {
      await updateHomeworkStatus({
        homeworkId,
        studentId: resolvedBundle.student.id,
        status: 'submitted',
        submissionPhotoUrl: primaryUrl,
        submissionPhotoUrls: cleanUrls,
        studentNote: noteText,
        tuitionIdOverride: resolvedBundle.student.tuition_id,
      });
      if (!isEdit && !wasAlreadySubmitted) {
        toast.success('Homework submitted! Your tutor will review it to award +1 Star & XP.');
      } else {
        toast.success('Homework updated and sent for tutor review!');
      }
      return;
    }

    // Optimistic UI update immediately before server round-trip
    const optimisticRow: HomeworkStatus = {
      id: prevSt?.id ?? `temp-${homeworkId}`,
      tuition_id: resolvedBundle.student.tuition_id,
      homework_id: homeworkId,
      student_id: resolvedBundle.student.id,
      status: 'submitted',
      submission_photo_url: primaryUrl,
      submission_photo_urls: cleanUrls,
      student_note: noteText || null,
      tutor_feedback: prevSt?.tutor_feedback ?? null,
      star_awarded: prevSt?.star_awarded ?? false,
      stars_awarded: prevSt?.stars_awarded ?? 0,
      updated_at: new Date().toISOString(),
    };

    setBundle((curr) =>
      curr
        ? {
            ...curr,
            homework_status: [
              optimisticRow,
              ...curr.homework_status.filter((hs) => hs.homework_id !== homeworkId),
            ],
          }
        : curr
    );

    const res = await fetch('/api/student/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'submit_homework',
        homeworkId,
        photoUrl: primaryUrl,
        photoUrls: nextUrls !== null ? cleanUrls : undefined,
        studentNote: noteText,
      }),
    });

    let submitJson: {
      ok?: boolean;
      data?: HomeworkStatus;
      error?: string;
      noteSaved?: boolean;
      needsMigration?: string | null;
    } | null = null;
    try {
      submitJson = (await res.json()) as {
        ok?: boolean;
        data?: HomeworkStatus;
        error?: string;
        noteSaved?: boolean;
        needsMigration?: string | null;
      };
    } catch {
      submitJson = null;
    }

    if (!res.ok) {
      setBundle(prevBundleSnapshot);
      toast.error(submitJson?.error || 'Could not submit homework.');
      return;
    }

    if (submitJson?.data) {
      const savedRow = submitJson.data;
      setBundle((curr) =>
        curr
          ? {
              ...curr,
              homework_status: [
                savedRow,
                ...curr.homework_status.filter((hs) => hs.homework_id !== homeworkId),
              ],
            }
          : curr
      );
    }

    if (submitJson?.noteSaved === false) {
      toast.warning(
        'Homework image saved, but Database Migration 010 is required in Supabase SQL Editor for text notes to reach your tutor.'
      );
      return;
    }

    if (!isEdit && !wasAlreadySubmitted) {
      toast.success('Homework submitted! Your tutor will review it to award +1 Star & XP.');
    } else {
      toast.success('Homework updated and sent for tutor review!');
    }
  };

  const handleSubmitHw = async (homeworkId: string, files?: File[]) => {
    if (!sessionMeta || !resolvedBundle) return;
    const prevSt = resolvedBundle.homework_status.find(
      (hs) => hs.homework_id === homeworkId
    );
    const existingUrls = normalizeMediaUrls(
      prevSt?.submission_photo_urls,
      prevSt?.submission_photo_url
    );

    if (files && files.length > 0) {
      setUploadingHwId(homeworkId);
      const addedUrls = await uploadStudentHwFiles(files);
      setUploadingHwId(null);
      if (addedUrls.length === 0) {
        toast.error('Could not upload selected pages.');
        return;
      }
      const combined = Array.from(new Set([...existingUrls, ...addedUrls]));
      await persistStudentHwSubmission(
        homeworkId,
        combined,
        Boolean(prevSt && prevSt.status !== 'pending')
      );
      return;
    }

    await persistStudentHwSubmission(
      homeworkId,
      existingUrls,
      Boolean(prevSt && prevSt.status !== 'pending')
    );
  };

  const refreshStudentBundle = useCallback(async () => {
    if (!sessionMeta || sessionMeta.mode !== 'supabase') return;
    const meRes = await fetch('/api/student/me', { cache: 'no-store' });
    const meJson = (await meRes.json().catch(() => null)) as {
      bundle?: StudentPortalBundle;
    } | null;
    if (meJson?.bundle) setBundle(meJson.bundle);
  }, [sessionMeta]);

  const applyResumeAttempt = useCallback((quiz: Quiz, attempt: QuizAttempt) => {
    const answers = attempt.answers_json ?? [];
    const answeredSet = new Set(answers.map((a) => a.questionIndex));
    const firstUnanswered = quiz.questions_json.findIndex((_, idx) => !answeredSet.has(idx));
    const allAnswered = firstUnanswered === -1;
    const resumeIdx = allAnswered ? Math.max(0, quiz.questions_json.length - 1) : firstUnanswered;

    setActiveQuiz(quiz);
    setActiveAttempt(attempt);
    setQuizScore(attempt.score);
    setQIndex(resumeIdx);
    setQuizFinished(false);
    setTimedOutFinish(false);
    setAllQuestionsLocked(allAnswered);
    if (allAnswered) {
      const lastAns = answers.find((a) => a.questionIndex === resumeIdx);
      setSelectedOpt(lastAns?.selectedIndex ?? null);
      setAnswered(true);
      setLastReveal({
        isCorrect: Boolean(lastAns?.isCorrect),
        correctIndex: -1,
        explanation: 'All questions have been answered. Click Finish to submit your attempt.',
      });
    } else {
      setSelectedOpt(null);
      setAnswered(false);
      setLastReveal(null);
    }
  }, []);

  const finalizeActiveQuiz = useCallback(
    async (
      reason: 'completed' | 'timed_out',
      overrideAttempt?: QuizAttempt,
      overrideQuiz?: Quiz
    ) => {
      const targetAttempt = overrideAttempt ?? activeAttempt;
      const targetQuiz = overrideQuiz ?? activeQuiz;
      if (!targetAttempt || !targetQuiz || !sessionMeta || !resolvedBundle) return;
      if (finishingRef.current) return;
      finishingRef.current = true;

      try {
        let finalized: QuizAttempt | null = null;
        if (sessionMeta.mode === 'supabase') {
          const res = await fetch('/api/student/action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'finish_quiz',
              attemptId: targetAttempt.id,
              reason,
            }),
          });
          const json = (await res.json().catch(() => null)) as {
            ok?: boolean;
            data?: { attempt?: QuizAttempt; starsEarned?: number };
            error?: string;
          } | null;
          if (!res.ok || !json?.ok || !json.data?.attempt) {
            toast.error(json?.error || 'Could not finalize quiz.');
            return;
          }
          finalized = json.data.attempt;
          if (typeof json.data.starsEarned === 'number') {
            finalized = { ...finalized, stars_awarded: json.data.starsEarned };
          }
        } else {
          const localRes = finishQuizAttemptLocal({
            attemptId: targetAttempt.id,
            studentId: resolvedBundle.student.id,
            reason,
          });
          if (!localRes.ok || !localRes.attempt) {
            toast.error(localRes.error || 'Could not finalize quiz.');
            return;
          }
          finalized = localRes.attempt;
        }

        const total = targetQuiz.questions_json.length;
        const wasTimedOut = finalized.status === 'timed_out' || reason === 'timed_out';
        setActiveQuiz(targetQuiz);
        setActiveAttempt(finalized);
        setQuizScore(finalized.score);
        setQuizFinished(true);
        setTimedOutFinish(wasTimedOut);
        setRemainingSec(null);

        if (sessionMeta.mode === 'supabase') {
          await refreshStudentBundle();
        }

        if (!wasTimedOut || finalized.score > 0) {
          try {
            confetti({ particleCount: 75, spread: 70, origin: { y: 0.65 } });
          } catch {
            // Ignore
          }
        }
        const earnedDelta = finalized.stars_awarded;
        toast[wasTimedOut ? 'warning' : 'success'](
          wasTimedOut
            ? `Time's up! Auto-submitted with ${finalized.score}/${total}${
                earnedDelta && earnedDelta > 0 ? ` (+${earnedDelta} Stars!)` : '.'
              }`
            : `Quiz completed! Scored ${finalized.score}/${total}${
                typeof earnedDelta === 'number'
                  ? earnedDelta > 0
                    ? ` — +${earnedDelta} Star${earnedDelta === 1 ? '' : 's'} added!`
                    : ' (no extra stars — already mastered)'
                  : ' — Stars added!'
              }`
        );
      } finally {
        finishingRef.current = false;
      }
    },
    [
      activeAttempt,
      activeQuiz,
      finishQuizAttemptLocal,
      refreshStudentBundle,
      resolvedBundle,
      sessionMeta,
    ]
  );

  // Auto-resume any active in-progress quiz across reloads so answered questions stay locked
  useEffect(() => {
    if (!resolvedBundle || activeQuiz || quizFinished) return;
    const inProgress = resolvedBundle.quiz_attempts.find((a) => a.status === 'in_progress');
    if (!inProgress) return;
    const matchingQuiz = resolvedBundle.quizzes.find((q) => q.id === inProgress.quiz_id);
    if (!matchingQuiz) return;

    if (
      inProgress.expires_at &&
      Date.now() >= new Date(inProgress.expires_at).getTime()
    ) {
      if (autoResumedIdRef.current !== `${inProgress.id}:exp`) {
        autoResumedIdRef.current = `${inProgress.id}:exp`;
        setTab('quizzes');
        void finalizeActiveQuiz('timed_out', inProgress, matchingQuiz);
      }
      return;
    }

    if (autoResumedIdRef.current !== inProgress.id) {
      autoResumedIdRef.current = inProgress.id;
      setTab('quizzes');
      applyResumeAttempt(matchingQuiz, inProgress);
      const answeredCount = inProgress.answers_json?.length ?? 0;
      toast.info(
        answeredCount > 0
          ? `Resumed "${matchingQuiz.title}" at Question ${Math.min(matchingQuiz.questions_json.length, answeredCount + 1)} (${answeredCount} already locked).`
          : `Resumed active quiz "${matchingQuiz.title}".`
      );
    }
  }, [resolvedBundle, activeQuiz, quizFinished, applyResumeAttempt, finalizeActiveQuiz]);

  // Real-time countdown driven strictly by server-issued `expires_at`
  useEffect(() => {
    if (
      !activeQuiz ||
      !activeAttempt ||
      activeAttempt.status !== 'in_progress' ||
      !activeAttempt.expires_at ||
      quizFinished
    ) {
      setRemainingSec(null);
      return;
    }

    const deadlineMs = new Date(activeAttempt.expires_at).getTime();
    const tick = () => {
      const sec = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setRemainingSec(sec);
      if (sec <= 0 && !finishingRef.current) {
        void finalizeActiveQuiz('timed_out');
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [activeQuiz, activeAttempt, quizFinished, finalizeActiveQuiz]);

  const startQuiz = async (q: Quiz) => {
    if (!sessionMeta || !resolvedBundle) return;

    if (sessionMeta.mode === 'supabase') {
      const res = await fetch('/api/student/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start_quiz', quizId: q.id }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: { resumed?: boolean; attempt?: QuizAttempt };
        error?: string;
      } | null;
      if (!res.ok || !json?.ok || !json.data?.attempt) {
        toast.error(json?.error || 'Could not start quiz.');
        await refreshStudentBundle();
        return;
      }
      autoResumedIdRef.current = json.data.attempt.id;
      applyResumeAttempt(q, json.data.attempt);
      if (json.data.resumed) {
        toast.info('Resumed your attempt right where you left off.');
      }
      return;
    }

    const localRes = startQuizAttemptLocal({
      quizId: q.id,
      studentId: resolvedBundle.student.id,
      tuitionIdOverride: resolvedBundle.student.tuition_id,
    });
    if (!localRes.ok || !localRes.attempt) {
      toast.error(localRes.error || 'Could not start quiz.');
      return;
    }
    autoResumedIdRef.current = localRes.attempt.id;
    applyResumeAttempt(q, localRes.attempt);
    if (localRes.resumed) {
      toast.info('Resumed your attempt right where you left off.');
    }
  };

  const handleAnswerOption = async (idx: number) => {
    if (
      !activeQuiz ||
      !activeAttempt ||
      !sessionMeta ||
      !resolvedBundle ||
      answered ||
      answerSubmitting ||
      quizFinished ||
      allQuestionsLocked
    ) {
      return;
    }
    if (remainingSec !== null && remainingSec <= 0) {
      void finalizeActiveQuiz('timed_out');
      return;
    }

    setAnswerSubmitting(true);
    setSelectedOpt(idx);
    try {
      if (sessionMeta.mode === 'supabase') {
        const res = await fetch('/api/student/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'answer_quiz_question',
            attemptId: activeAttempt.id,
            questionIndex: qIndex,
            selectedIndex: idx,
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          ok?: boolean;
          data?: {
            timedOut?: boolean;
            alreadyFinalized?: boolean;
            isCorrect?: boolean;
            correctIndex?: number;
            explanation?: string;
            attempt?: QuizAttempt;
          };
          error?: string;
        } | null;

        if (!res.ok || !json?.ok || !json.data?.attempt) {
          setSelectedOpt(null);
          toast.error(json?.error || 'Could not save answer. Please retry.');
          return;
        }

        const payload = json.data;
        const savedAttempt = json.data.attempt;
        setActiveAttempt(savedAttempt);
        setQuizScore(savedAttempt.score);
        if (payload.timedOut || payload.alreadyFinalized) {
          setQuizFinished(true);
          setTimedOutFinish(Boolean(payload.timedOut));
          setRemainingSec(null);
          await refreshStudentBundle();
          toast.warning(
            `Time's up! Auto-submitted with ${savedAttempt.score}/${activeQuiz.questions_json.length}.`
          );
          return;
        }

        setLastReveal({
          isCorrect: Boolean(payload.isCorrect),
          correctIndex: typeof payload.correctIndex === 'number' ? payload.correctIndex : -1,
          explanation: payload.explanation ?? '',
        });
        setAnswered(true);
        return;
      }

      const localRes = saveQuizAnswerLocal({
        attemptId: activeAttempt.id,
        studentId: resolvedBundle.student.id,
        questionIndex: qIndex,
        selectedIndex: idx,
      });
      if (!localRes.ok || !localRes.attempt) {
        setSelectedOpt(null);
        toast.error(localRes.error || 'Could not save answer.');
        return;
      }
      setActiveAttempt(localRes.attempt);
      setQuizScore(localRes.attempt.score);
      if (localRes.timedOut || localRes.alreadyFinalized) {
        setQuizFinished(true);
        setTimedOutFinish(Boolean(localRes.timedOut));
        setRemainingSec(null);
        toast.warning(
          `Time's up! Auto-submitted with ${localRes.attempt.score}/${activeQuiz.questions_json.length}.`
        );
        return;
      }
      setLastReveal({
        isCorrect: Boolean(localRes.isCorrect),
        correctIndex: typeof localRes.correctIndex === 'number' ? localRes.correctIndex : -1,
        explanation: localRes.explanation ?? '',
      });
      setAnswered(true);
    } finally {
      setAnswerSubmitting(false);
    }
  };

  const handleNextQuestion = async () => {
    if (!activeQuiz || !activeAttempt) return;
    const answeredSet = new Set((activeAttempt.answers_json ?? []).map((a) => a.questionIndex));
    const nextUnanswered = activeQuiz.questions_json.findIndex(
      (_, idx) => idx > qIndex && !answeredSet.has(idx)
    );
    if (!allQuestionsLocked && nextUnanswered !== -1) {
      setQIndex(nextUnanswered);
      setSelectedOpt(null);
      setAnswered(false);
      setLastReveal(null);
      return;
    }
    await finalizeActiveQuiz('completed');
  };

  const fetchLiveQrTicket = useCallback(async () => {
    if (qrFetchingRef.current) return;
    qrFetchingRef.current = true;
    setQrLoading(true);
    setQrError('');
    try {
      const res = await fetch('/api/student/qr', { cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        token?: string;
        expiresAt?: number;
        ttlSeconds?: number;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.token || !data.expiresAt) {
        liveQrExpiresAtRef.current = 0;
        setQrError(data?.error || 'Could not load live Door QR Pass.');
        return;
      }
      setLiveQrToken(data.token);
      liveQrExpiresAtRef.current = data.expiresAt;
      setQrCountdownSec(Math.max(1, Math.ceil((data.expiresAt - Date.now()) / 1000)));
    } catch {
      liveQrExpiresAtRef.current = 0;
      setQrError('Network issue loading 20-second QR ticket.');
    } finally {
      qrFetchingRef.current = false;
      setQrLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!qrModalOpen) {
      setLiveQrToken('');
      liveQrExpiresAtRef.current = 0;
      setQrError('');
      return;
    }

    setQrClockText(
      new Date().toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      })
    );
    void fetchLiveQrTicket();
    const tick = window.setInterval(() => {
      setQrClockText(
        new Date().toLocaleTimeString('en-IN', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        })
      );
      const expAt = liveQrExpiresAtRef.current;
      if (!expAt) return;
      const left = Math.max(0, Math.ceil((expAt - Date.now()) / 1000));
      setQrCountdownSec(left);
      if (left <= 0) {
        void fetchLiveQrTicket();
      }
    }, 500);

    return () => window.clearInterval(tick);
  }, [qrModalOpen, fetchLiveQrTicket]);

  const handleLogout = async () => {
    await fetch('/api/student/logout', { method: 'POST' });
    router.replace('/student-login');
  };

  if (authChecking) {
    return (
      <SkeletonHandoff loading={true} skeleton={<PortalWorkspaceSkeleton />} contentKey="student-loading">
        {null}
      </SkeletonHandoff>
    );
  }

  const isLocalPaused =
    pausedByAdmin ||
    (sessionMeta &&
      sessionMeta.mode !== 'supabase' &&
      Boolean(getDatasetForStudentPortal(sessionMeta.tuitionId).tuitions.find((x) => x.id === sessionMeta.tuitionId)?.is_active === false));

  if (isLocalPaused) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#EBE3E2] dark:bg-[#0E0307] p-6 text-center space-y-4">
        <ClassoraLogo />
        <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">Student Portal Paused</h1>
        <p className="text-sm text-[#5E454C] dark:text-rose-200/75 max-w-sm">
          Your coaching institute&apos;s workspace is currently paused. Please contact your tutor for assistance.
        </p>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
        >
          Sign Out
        </button>
      </div>
    );
  }

  if (!resolvedBundle) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#EBE3E2] dark:bg-[#0E0307] p-6 text-center space-y-4">
        <ClassoraLogo />
        <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">Student Session Required</h1>
        <p className="text-sm text-[#5E454C] dark:text-rose-200/75 max-w-sm">
          Sign in with your Student ID and 4-digit PIN provided by your tutor.
        </p>
        <button
          type="button"
          onClick={handleLogout}
          className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
        >
          Go to Student Login
        </button>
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
    certificates = [],
    study_materials = [],
    timetable_slots = [],
    schedule_updates = [],
    tuition_holidays = [],
  } = resolvedBundle;
  const studentOffToday = isHolidayOrWeeklyOffDate({
    dateStr: today,
    studentLevel: student.level,
    weeklyOffDays: tuition.weekly_off_days,
    holidays: tuition_holidays,
  });
  const xpSummary = getStudentXpSummary(student.stars_count);
  const xpPercent = xpSummary.xpPercent;
  const scholarLevel = xpSummary.level;
  const sortedHomework = sortHomeworkNewestFirst(homework);
  const doneHomeworkList = sortedHomework.filter(
    (hw) => homework_status.find((hs) => hs.homework_id === hw.id)?.status === 'checked'
  );
  const notDoneHomeworkList = sortedHomework.filter(
    (hw) => homework_status.find((hs) => hs.homework_id === hw.id)?.status !== 'checked'
  );
  const visibleHomework =
    hwFilter === 'done'
      ? doneHomeworkList
      : hwFilter === 'not_done'
        ? notDoneHomeworkList
        : sortedHomework;
  const attStats = computeStudentAttendanceStats(student, attendance);
  const attPresentCount = attStats.presentCount;
  const attPct = attStats.percent;

  return (
    <SkeletonHandoff loading={false} contentKey={`student-${student.id}`}>
    <div className="min-h-screen overflow-x-clip bg-[#EBE3E2] dark:bg-[#0E0307] text-[#1B0D11] dark:text-[#FDF2F4]">
      <header className="sticky top-0 z-30 border-b border-rose-950/15 dark:border-rose-200/15 bg-white/85 dark:bg-[#19050B]/85 backdrop-blur-xl px-3 sm:px-6 py-3">
        <div className="mx-auto max-w-5xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClassoraLogo size="sm" showWordmark={false} />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] truncate">
                {tuition.name}
              </p>
              <p className="text-[11px] sm:text-xs text-[#5E454C] dark:text-rose-200/75 font-mono-num truncate">
                {student.student_code} · {student.level}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white shadow-sm cursor-pointer whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Door QR Pass</span>
              <span className="sm:hidden">QR</span>
            </button>
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Logout"
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-rose-300 hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-6 space-y-6">
        <PortalHandwritingWelcome
          greeting="Welcome,"
          name={student.full_name}
          accentClassName="text-[#BE123C] dark:text-[#FB7185]"
        />
        {/* Ruby Editorial 3D Tilted Scholar Card with flipOnClick + gyroscope + GlareHover badges */}
        <TiltedCard
          containerWidth="100%"
          containerHeight={224}
          imageWidth="100%"
          imageHeight={224}
          flipOnClick={true}
          gyroscope={true}
          radius={22}
          intro={false}
          glare={theme === 'dark' ? 0.28 : 0.2}
          backContent={
            <div className="h-full w-full bg-[#19050B] border border-rose-200/20 text-[#FDF2F4] p-5 sm:p-6 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-widest text-[#FDA4AF]">
                  Attendance &amp; Academic Summary
                </span>
                <span className="text-[10px] text-rose-200/80">
                  Tap card to flip ↻
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="text-[10px] uppercase text-rose-200">Attendance</p>
                  <p className="font-mono-num text-xl font-bold mt-1">
                    <OdometerNumber value={attPct} suffix="%" startOnView={false} />
                  </p>
                  <p className="text-[10px] text-rose-200">{attPresentCount}/{attStats.totalCount} sessions</p>
                </div>
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="text-[10px] uppercase text-rose-200">Tests</p>
                  <p className="font-mono-num text-xl font-bold mt-1">
                    <OdometerNumber value={test_scores.length} startOnView={false} />
                  </p>
                  <p className="text-[10px] text-rose-200">Graded reports</p>
                </div>
                <div className="rounded-2xl bg-white/10 p-3">
                  <p className="text-[10px] uppercase text-rose-200">Quizzes</p>
                  <p className="font-mono-num text-xl font-bold mt-1">
                    <OdometerNumber value={quiz_attempts.filter((a) => a.status !== 'in_progress').length} startOnView={false} />
                  </p>
                  <p className="text-[10px] text-rose-200">Completed</p>
                </div>
              </div>

              <p className="text-[11px] text-rose-200/90 text-center">
                {tuition.name} · Academic Student ID Card (Parent contact linked on Parent Portal)
              </p>
            </div>
          }
        >
          <div className="h-full w-full bg-[#19050B] border border-rose-200/20 text-[#FDF2F4] p-5 sm:p-6 flex flex-col justify-between shadow-editorial">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#FDA4AF]">
                    <GraduationCap className="h-3.5 w-3.5" /> Scholar Level {scholarLevel}
                  </span>
                  <span className="text-rose-200/70">
                    · Tap card to flip ↻
                  </span>
                </div>
                <div className="mt-2">
                  <BlurText
                    as="h2"
                    text={`Hey ${student.full_name.split(' ')[0]}, ready to level up?`}
                    className="text-xl sm:text-2xl font-bold text-[#FDF2F4]"
                  />
                </div>
                <p className="text-xs text-rose-200 mt-0.5">
                  {student.level} · {student.usual_slot} Batch ·{' '}
                  <span className="font-mono-num">{student.student_code}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <GlareHover
                  variant="sheen"
                  glareOpacity={0.2}
                  borderRadius="16px"
                  className="bg-white/10 border-white/15"
                >
                  <div className="px-3 py-2 text-center">
                    <Flame className="h-4 w-4 text-amber-400 mx-auto" />
                    <p className="font-mono-num text-base font-bold mt-0.5">{student.streak_days}</p>
                    <p className="text-[9px] uppercase tracking-wider text-rose-200">Day Streak</p>
                  </div>
                </GlareHover>
                <GlareHover
                  variant="sheen"
                  glareOpacity={0.2}
                  borderRadius="16px"
                  className="bg-white/10 border-white/15"
                >
                  <div className="px-3 py-2 text-center">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 mx-auto" />
                    <p className="font-mono-num text-base font-bold mt-0.5">{doneHomeworkList.length}</p>
                    <p className="text-[9px] uppercase tracking-wider text-rose-200">HW Done</p>
                  </div>
                </GlareHover>
                <GlareHover
                  variant="sheen"
                  glareOpacity={0.2}
                  borderRadius="16px"
                  className="bg-white/10 border-white/15"
                >
                  <div className="px-3 py-2 text-center">
                    <Star className="h-4 w-4 text-[#FDA4AF] mx-auto" />
                    <p className="font-mono-num text-base font-bold mt-0.5">{student.stars_count}</p>
                    <p className="text-[9px] uppercase tracking-wider text-rose-200">
                      Lv {scholarLevel} · Stars
                    </p>
                  </div>
                </GlareHover>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[11px] font-medium text-rose-200 mb-1 font-mono-num">
                <span>
                  Level {scholarLevel} ({xpSummary.rankTitle}) · {xpSummary.totalXp} XP (Next Lv {scholarLevel + 1})
                </span>
                <span>
                  {xpSummary.starsInLevel} / {xpSummary.starsPerLevel} Stars
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#E11D48] transition-all duration-500"
                  style={{ width: `${xpPercent}%` }}
                />
              </div>
            </div>
          </div>
        </TiltedCard>

        {/* Holiday / Extra Class Notice Strip */}
        {(studentOffToday.isOff ||
          schedule_updates.some((u) => u.event_date >= today)) && (
          <div className="grid gap-3 md:grid-cols-2">
            {studentOffToday.isOff && (
              <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] dark:bg-[#BE123C]/15 dark:border-rose-300/20 px-4 py-3 flex items-center gap-2.5 text-xs text-[#BE123C] dark:text-[#FDA4AF]">
                <CalendarOff className="h-4 w-4 shrink-0" />
                <span>
                  <strong>Class Off Today ({today}):</strong> {studentOffToday.reason}
                </span>
              </div>
            )}
            {schedule_updates
              .filter((u) => u.event_date >= today)
              .slice(0, 2)
              .map((upd) => (
                <button
                  key={upd.id}
                  type="button"
                  onClick={() => setTab('schedule')}
                  className="text-left rounded-2xl border border-[#FDE68A] bg-[#FFFBEB]/80 dark:bg-amber-950/30 dark:border-amber-800 px-4 py-3 flex items-center justify-between gap-2 text-xs text-[#B45309] dark:text-amber-200 cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    <BellRing className="h-4 w-4 shrink-0" />
                    <strong className="uppercase">{upd.update_type.replace('_', ' ')}:</strong>{' '}
                    <span className="truncate">{upd.title} ({upd.event_date})</span>
                  </span>
                  <span className="font-semibold shrink-0">Timetable →</span>
                </button>
              ))}
          </div>
        )}

        {/* Spring Navigation Tabs (Strictly Academic — Zero Fees) */}
        <div className="flex flex-wrap gap-1.5 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-1.5 shadow-editorial">
          {(
            [
              { id: 'homework', label: `Homework (${homework.length})`, icon: <BookOpen className="h-4 w-4" /> },
              { id: 'quizzes', label: `Exit Quizzes (${quizzes.length})`, icon: <Play className="h-4 w-4" /> },
              { id: 'materials', label: `Notes Vault (${study_materials.length})`, icon: <FolderOpen className="h-4 w-4" /> },
              { id: 'schedule', label: `Timetable (${timetable_slots.length})`, icon: <CalendarDays className="h-4 w-4" /> },
              { id: 'attendance', label: `Attendance (${attendance.length})`, icon: <CalendarCheck2 className="h-4 w-4" /> },
              { id: 'scores', label: `Test Scores (${test_scores.length})`, icon: <Award className="h-4 w-4" /> },
              { id: 'achievements', label: `Awards & Stars (${certificates.length})`, icon: <Trophy className="h-4 w-4" /> },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  active ? 'text-white' : 'text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="studentTabPill"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-[#BE123C] dark:bg-[#E11D48]"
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
            {sortedHomework.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: `All (${sortedHomework.length})` },
                    { id: 'not_done', label: `Not Done (${notDoneHomeworkList.length})` },
                    { id: 'done', label: `Done (${doneHomeworkList.length})` },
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

            {visibleHomework.length === 0 ? (
              <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-8 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
                {sortedHomework.length === 0
                  ? 'All caught up! No homework posted right now.'
                  : hwFilter === 'done'
                    ? 'No tutor-approved homework yet.'
                    : 'Great job! All your homework is approved & done!'}
              </div>
            ) : (
              visibleHomework.map((hw) => {
                const st = homework_status.find((hs) => hs.homework_id === hw.id);
                const statusVal = st?.status ?? 'pending';
                const isChecked = statusVal === 'checked';
                const needsRevision = statusVal === 'needs_revision';
                const isSubmittedOrChecked =
                  statusVal === 'submitted' || isChecked || needsRevision;
                const isOverdue = isHomeworkOverdue(hw.due_date, statusVal, today);
                const hwImages = normalizeMediaUrls(hw.attachment_urls, hw.attachment_url);
                const subImages = normalizeMediaUrls(
                  st?.submission_photo_urls,
                  st?.submission_photo_url
                );
                const isEditingThis = editingSubHwId === hw.id;

                return (
                  <SpotlightCard
                    key={hw.id}
                    theme={theme === 'dark' ? 'dark' : 'light'}
                    proximity={80}
                    ambient={true}
                    spotlightColor={
                      isChecked
                        ? 'rgba(5, 150, 105, 0.14)'
                        : needsRevision
                          ? 'rgba(180, 83, 9, 0.14)'
                          : isOverdue
                            ? 'rgba(190, 18, 60, 0.14)'
                            : 'rgba(190, 18, 60, 0.1)'
                    }
                    className={`!p-5 !rounded-2xl border space-y-3 transition-colors ${
                      isChecked
                        ? '!border-[#6EE7B7] !bg-[#ECFDF5]/85 dark:!border-emerald-700/70 dark:!bg-emerald-950/30'
                        : needsRevision
                          ? '!border-[#FDBA74] !bg-[#FFFBEB]/90 dark:!border-amber-700/80 dark:!bg-amber-950/30'
                          : isOverdue
                            ? '!border-[#FDA4AF] !bg-[#FFF1F2]/85 dark:!border-rose-800/80 dark:!bg-rose-950/30'
                            : 'border-rose-950/15 dark:border-rose-200/15'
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
                              Submitted · Awaiting Tutor Approval
                            </span>
                          )}
                        </div>
                        <h3 className="text-lg font-semibold">{hw.title}</h3>
                        {hw.description && (
                          <p className="text-sm text-[#5E454C] dark:text-rose-200/80">{hw.description}</p>
                        )}

                        {hwImages.length > 0 && (
                          <div className="pt-2 space-y-1">
                            <p className="text-[11px] font-semibold text-[#5E454C] dark:text-rose-200/75">
                              Tutor Reference Pages ({hwImages.length}) — tap to enlarge
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {hwImages.map((src, imgIdx) => (
                                <button
                                  key={`${hw.id}-ref-${imgIdx}`}
                                  type="button"
                                  onClick={() =>
                                    setLightbox({
                                      images: hwImages,
                                      index: imgIdx,
                                      title: hw.title,
                                    })
                                  }
                                  className="group relative h-24 w-24 sm:h-28 sm:w-28 overflow-hidden rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] cursor-zoom-in"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={src}
                                    alt={`${hw.title} attachment ${imgIdx + 1}`}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover group-hover:scale-105 transition-transform"
                                  />
                                  <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/35 transition-colors">
                                    <ZoomIn className="h-5 w-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                                  </span>
                                  {hwImages.length > 1 && (
                                    <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-mono-num text-white">
                                      {imgIdx + 1}/{hwImages.length}
                                    </span>
                                  )}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {!isEditingThis && subImages.length > 0 && (
                          <div className="pt-2 space-y-1">
                            <p className="text-[11px] font-semibold text-[#059669] dark:text-emerald-300">
                              Your Submitted Pages ({subImages.length}) — tap to view
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {subImages.map((src, sIdx) => (
                                <button
                                  key={`${hw.id}-sub-${sIdx}`}
                                  type="button"
                                  onClick={() =>
                                    setLightbox({
                                      images: subImages,
                                      index: sIdx,
                                      title: `My Submission — ${hw.title}`,
                                    })
                                  }
                                  className="group relative h-20 w-20 overflow-hidden rounded-xl border border-[#A7F3D0] dark:border-emerald-700 bg-[#FAF5F5] dark:bg-[#140409] cursor-zoom-in"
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
                                  {subImages.length > 1 && (
                                    <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 text-[9px] font-mono-num text-white">
                                      {sIdx + 1}/{subImages.length}
                                    </span>
                                  )}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {st?.student_note && !isEditingThis && (
                          <div className="mt-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs text-[#1B0D11] dark:text-[#FDF2F4]">
                            <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                              Your Note:
                            </span>{' '}
                            &ldquo;{st.student_note}&rdquo;
                          </div>
                        )}

                        {!isSubmittedOrChecked && (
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
                              placeholder="Write a note or doubt for your tutor (optional — e.g., Please check Q3)"
                              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                            />
                          </div>
                        )}

                        {st?.tutor_feedback && (
                          <div
                            className={`mt-2 rounded-xl px-3 py-2 text-xs font-medium ${
                              needsRevision
                                ? 'bg-[#FFE4E6]/70 dark:bg-rose-950/50 border border-[#FECDD3] dark:border-rose-800 text-[#BE123C] dark:text-rose-200'
                                : 'text-[#047857] dark:text-emerald-300'
                            }`}
                          >
                            {needsRevision ? 'Tutor Correction Remark: ' : 'Tutor Feedback: '}
                            &ldquo;{st.tutor_feedback}&rdquo;
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!isSubmittedOrChecked ? (
                          <>
                            <button
                              type="button"
                              disabled={uploadingHwId === hw.id}
                              onClick={() => handleSubmitHw(hw.id)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {needsRevision ? 'Re-Submit Homework' : 'Submit Homework'}
                            </button>
                            {needsRevision && subImages.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSubHwId(isEditingThis ? null : hw.id);
                                  setEditDraftUrls(subImages);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-2 text-xs font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A] cursor-pointer"
                              >
                                <Edit2 className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                                {isEditingThis ? 'Close Edit' : 'Edit & Add Pages'}
                              </button>
                            ) : (
                              <label className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-2 text-xs font-semibold cursor-pointer hover:bg-[#FFF1F2] dark:hover:bg-[#350D1A]">
                                <Upload className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                                {uploadingHwId === hw.id ? 'Uploading...' : 'Upload Pages'}
                                <input
                                  type="file"
                                  accept="image/*"
                                  multiple
                                  disabled={uploadingHwId === hw.id}
                                  onChange={(e) => {
                                    const picked = Array.from(e.target.files ?? []);
                                    e.target.value = '';
                                    if (picked.length > 0) handleSubmitHw(hw.id, picked);
                                  }}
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
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 px-3 py-2 text-xs font-semibold text-[#B45309] dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Locked · Request Reopen
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditingThis && (
                      <div className="rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/70 dark:bg-[#BE123C]/15 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                            Edit Submitted Pages ({editDraftUrls.length})
                          </p>
                          <label className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] dark:border-rose-300/20 bg-white dark:bg-[#260912] px-2.5 py-1 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] cursor-pointer">
                            <Upload className="h-3 w-3" /> Add More Pages
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              onChange={async (e) => {
                                const picked = Array.from(e.target.files ?? []);
                                e.target.value = '';
                                if (!picked.length) return;
                                setUploadingHwId(hw.id);
                                const added = await uploadStudentHwFiles(picked);
                                setUploadingHwId(null);
                                if (added.length) {
                                  setEditDraftUrls((prev) => Array.from(new Set([...prev, ...added])));
                                }
                              }}
                              className="hidden"
                            />
                          </label>
                        </div>

                        {editDraftUrls.length === 0 ? (
                          <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                            No pages attached right now. Add pages above or save without photos.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {editDraftUrls.map((src, dIdx) => (
                              <div
                                key={`edit-sub-${hw.id}-${dIdx}`}
                                className="relative h-20 w-20 overflow-hidden rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409]"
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
                                      title: `Edit Submission — ${hw.title}`,
                                    })
                                  }
                                  className="h-full w-full object-cover cursor-zoom-in"
                                />
                                <button
                                  type="button"
                                  aria-label={`Remove page ${dIdx + 1}`}
                                  onClick={() =>
                                    setEditDraftUrls((prev) => prev.filter((_, idx) => idx !== dIdx))
                                  }
                                  className="absolute top-1 right-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-rose-600 cursor-pointer"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="space-y-2">
                          <label className="block text-[11px] font-semibold text-[#5E454C] dark:text-rose-200/75">
                            Your Note for Tutor (Optional)
                          </label>
                          <input
                            type="text"
                            value={noteDraftByHw[hw.id] ?? st?.student_note ?? ''}
                            onChange={(e) =>
                              setNoteDraftByHw((prev) => ({
                                ...prev,
                                [hw.id]: e.target.value,
                              }))
                            }
                            placeholder="Write anything for your tutor — e.g. Please check Q3"
                            className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                          />
                        </div>

                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingSubHwId(null)}
                            className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={uploadingHwId === hw.id}
                            onClick={async () => {
                              await persistStudentHwSubmission(
                                hw.id,
                                editDraftUrls,
                                true,
                                noteDraftByHw[hw.id] ?? st?.student_note ?? ''
                              );
                              setEditingSubHwId(null);
                            }}
                            className="rounded-lg bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                          >
                            Save &amp; Re-Submit to Tutor
                          </button>
                        </div>
                      </div>
                    )}
                  </SpotlightCard>
                );
              })
            )}
          </div>
        )}

        {tab === 'quizzes' && (
          <div className="space-y-4">
            {activeQuiz ? (
              <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-6 shadow-editorial space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase text-[#BE123C] dark:text-[#FDA4AF] font-mono-num">
                      <span>
                        {activeQuiz.subject} · Question {qIndex + 1} of{' '}
                        {activeQuiz.questions_json.length}
                      </span>
                      <span className="rounded-md bg-[#FAF5F5] dark:bg-[#260912] px-2 py-0.5 text-[10px] text-[#5E454C] dark:text-rose-200/80">
                        Attempt #{activeAttempt?.attempt_number ?? 1} of{' '}
                        {activeQuiz.max_attempts ?? 1}
                      </span>
                    </div>
                    <h2 className="text-xl font-bold mt-1">{activeQuiz.title}</h2>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {!quizFinished && remainingSec !== null && (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold font-mono-num ${
                          remainingSec <= 30
                            ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C] dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-200'
                            : 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-200'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {formatCountdownMMSS(remainingSec)}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuiz(null);
                        setActiveAttempt(null);
                        setQuizFinished(false);
                      }}
                      className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75 hover:underline cursor-pointer"
                    >
                      {quizFinished ? 'Close' : 'Pause & List'}
                    </button>
                  </div>
                </div>

                {!quizFinished && (
                  <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 flex items-center gap-2 text-[11px] text-[#5E454C] dark:text-rose-200/75">
                    <Lock className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF] shrink-0" />
                    <span>
                      Each selected answer is locked &amp; saved immediately. Refreshing resumes where you left off
                      {activeQuiz.time_limit_minutes ? ' with the same live countdown.' : '.'}
                    </span>
                  </div>
                )}

                {quizFinished ? (
                  <div className="text-center py-8 space-y-3">
                    <Award
                      className={`h-12 w-12 mx-auto ${
                        timedOutFinish ? 'text-[#B45309]' : 'text-[#059669]'
                      }`}
                    />
                    <h3 className="text-2xl font-bold font-mono-num">
                      {timedOutFinish ? "Time's Up! " : ''}You Scored {quizScore} /{' '}
                      {activeQuiz.questions_json.length}!
                    </h3>
                    <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
                      {timedOutFinish
                        ? `Calculated from the ${activeAttempt?.answers_json?.length ?? 0} question(s) you attempted before the timer ended.`
                        : `Attempt #${activeAttempt?.attempt_number ?? 1} recorded · +${Math.max(1, quizScore)} Stars added to your Scholar profile.`}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuiz(null);
                        setActiveAttempt(null);
                        setQuizFinished(false);
                        setTimedOutFinish(false);
                      }}
                      className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                    >
                      Back to Quizzes
                    </button>
                  </div>
                ) : allQuestionsLocked ? (
                  <div className="text-center py-6 space-y-3">
                    <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                      All {activeQuiz.questions_json.length} questions in this attempt are already recorded!
                    </p>
                    <button
                      type="button"
                      onClick={() => void finalizeActiveQuiz('completed')}
                      className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                    >
                      Finish &amp; Claim Score
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                      {activeQuiz.questions_json[qIndex].question}
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {activeQuiz.questions_json[qIndex].options.map((opt, idx) => {
                        const revealedCorrect =
                          lastReveal?.correctIndex !== undefined && lastReveal.correctIndex >= 0
                            ? lastReveal.correctIndex
                            : activeQuiz.questions_json[qIndex].correctIndex;
                        const isCorrect = answered && idx === revealedCorrect;
                        const isPicked = selectedOpt === idx;
                        let style =
                          'border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] hover:border-[#BE123C] dark:hover:border-[#E11D48]';
                        if (answered) {
                          if (isCorrect)
                            style =
                              'border-[#059669] bg-[#ECFDF5] dark:bg-emerald-950/60 text-[#059669] dark:text-emerald-200';
                          else if (isPicked)
                            style =
                              'border-[#BE123C] bg-[#FFF1F2] dark:bg-rose-950/60 text-[#BE123C] dark:text-rose-200';
                        } else if (isPicked && answerSubmitting) {
                          style = 'border-[#BE123C] bg-[#FFF1F2] dark:bg-[#BE123C]/20 opacity-75';
                        }
                        return (
                          <motion.button
                            key={idx}
                            whileTap={{ scale: 0.98 }}
                            type="button"
                            disabled={answered || answerSubmitting}
                            onClick={() => void handleAnswerOption(idx)}
                            className={`rounded-xl border-2 p-3.5 text-left text-sm font-semibold transition-all cursor-pointer disabled:cursor-default ${style}`}
                          >
                            {opt}
                          </motion.button>
                        );
                      })}
                    </div>

                    {answered && (
                      <div className="rounded-xl bg-[#FFF1F2] dark:bg-[#BE123C]/15 border border-[#FECDD3] dark:border-rose-300/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="text-xs sm:text-sm">
                          <p className="inline-flex items-center gap-1.5 font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                            {lastReveal?.isCorrect ? (
                              <>
                                <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                                Correct answer
                              </>
                            ) : (
                              <>
                                <BookOpen className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                                Concept explanation
                              </>
                            )}
                          </p>
                          <p className="text-[#5E454C] dark:text-rose-200/80 mt-0.5">
                            {lastReveal?.explanation ||
                              activeQuiz.questions_json[qIndex].explanation ||
                              'Keep practicing!'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleNextQuestion()}
                          className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-5 py-2.5 text-xs sm:text-sm font-semibold text-white shrink-0 cursor-pointer"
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
              <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-8 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
                No exit quizzes active for {student.level} yet.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {quizzes.map((qz) => {
                  const maxAttempts = qz.max_attempts ?? 1;
                  const allQuizAttempts = quiz_attempts.filter((a) => a.quiz_id === qz.id);
                  const pastCompleted = allQuizAttempts.filter((a) => a.status !== 'in_progress');
                  const inProg = allQuizAttempts.find((a) => a.status === 'in_progress');
                  const best = pastCompleted.length
                    ? Math.max(...pastCompleted.map((a) => a.score))
                    : null;
                  const exhausted = !inProg && pastCompleted.length >= maxAttempts;
                  return (
                    <SpotlightCard
                      key={qz.id}
                      theme={theme === 'dark' ? 'dark' : 'light'}
                      proximity={80}
                      ambient={true}
                      spotlightColor="rgba(190, 18, 60, 0.12)"
                      className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15 space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-lg bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2.5 py-0.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                          {qz.subject} · {qz.questions_json.length} Questions
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAF5F5] dark:bg-[#260912] px-2 py-0.5 text-[11px] font-medium text-[#5E454C] dark:text-rose-200/80">
                          <Repeat className="h-3 w-3" />
                          {pastCompleted.length}/{maxAttempts} Attempts
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#FAF5F5] dark:bg-[#260912] px-2 py-0.5 text-[11px] font-medium text-[#5E454C] dark:text-rose-200/80">
                          <Clock className="h-3 w-3" />
                          {qz.time_limit_minutes ? `${qz.time_limit_minutes} min` : 'Untimed'}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold">{qz.title}</h3>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        <span className="text-xs text-[#5E454C] dark:text-rose-200/75 font-mono-num">
                          {inProg
                            ? `Attempt #${inProg.attempt_number ?? 1} in progress (${inProg.answers_json?.length ?? 0}/${qz.questions_json.length} answered)`
                            : best !== null
                              ? `Best Score: ${best}/${qz.questions_json.length}`
                              : 'Not attempted yet'}
                        </span>
                        <button
                          type="button"
                          disabled={exhausted}
                          onClick={() => void startQuiz(qz)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold shadow-sm ${
                            exhausted
                              ? 'bg-rose-950/10 dark:bg-rose-200/10 text-[#765F66] dark:text-rose-200/50 cursor-not-allowed'
                              : inProg
                                ? 'bg-[#D97706] hover:bg-amber-700 text-white cursor-pointer'
                                : 'bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] text-white cursor-pointer'
                          }`}
                        >
                          <Play className="h-3.5 w-3.5" />
                          {inProg
                            ? `Resume Attempt #${inProg.attempt_number ?? 1}`
                            : exhausted
                              ? `Completed (${pastCompleted.length}/${maxAttempts})`
                              : pastCompleted.length > 0
                                ? `Retake (${pastCompleted.length + 1}/${maxAttempts})`
                                : 'Start Quiz'}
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
              <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-8 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
                No attendance logs recorded since joining yet.
              </div>
            ) : (
              attStats.records.map((a) => (
                <div
                  key={a.id}
                  className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-3 flex items-center justify-between text-xs sm:text-sm shadow-editorial"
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
                    className={`inline-flex items-center gap-1.5 text-xs font-semibold capitalize ${
                      a.status === 'present'
                        ? 'text-[#059669] dark:text-emerald-300'
                        : a.status === 'late'
                          ? 'text-[#B45309] dark:text-amber-300'
                          : 'text-[#BE123C] dark:text-rose-300'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        a.status === 'present' ? 'bg-emerald-500' : a.status === 'late' ? 'bg-amber-500' : 'bg-[#E11D48]'
                      }`}
                    />
                    {a.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'scores' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-3 shadow-editorial">
              <div>
                <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                  Academic Report Card
                </p>
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                  Attendance, homework discipline, quiz mastery &amp; graded test scores
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const payload = buildStudentProgressPayload({
                    student,
                    attendance,
                    homework,
                    homeworkStatus: homework_status,
                    tests,
                    testScores: test_scores,
                    quizzes,
                    quizAttempts: quiz_attempts,
                    todayISO: today,
                  });
                  const file = downloadProgressReportPDF({
                    tuition,
                    student,
                    ...payload,
                  });
                  toast.success(`Downloaded ${file}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3.5 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" />
                Download Report Card PDF
              </button>
            </div>
            {test_scores.length === 0 ? (
              <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-8 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
                No graded test results posted yet.
              </div>
            ) : (
              test_scores.map((sc) => {
                const t = tests.find((tst) => tst.id === sc.test_id);
                const pct = t && t.max_marks > 0 ? Math.round((sc.marks_obtained / t.max_marks) * 100) : 0;
                return (
                  <div
                    key={sc.id}
                    className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 flex items-center justify-between shadow-editorial"
                  >
                    <div>
                      <p className="font-semibold text-base">{t?.title ?? 'Assessment'}</p>
                      <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                        {t?.subject} · <span className="font-mono-num">{t?.test_date}</span>
                      </p>
                      {sc.remarks && (
                        <p className="text-xs text-[#BE123C] dark:text-[#FDA4AF] mt-1">{sc.remarks}</p>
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

        {tab === 'achievements' && (
          <div className="space-y-5">
            {/* Level Roadmap & How Stars Work */}
            <SpotlightCard
              theme={theme === 'dark' ? 'dark' : 'light'}
              proximity={80}
              ambient={true}
              spotlightColor="rgba(190, 18, 60, 0.14)"
              className="!p-5 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                    <Trophy className="h-3.5 w-3.5" /> Level {scholarLevel} · {xpSummary.rankTitle}
                  </span>
                  <h2 className="text-lg font-bold mt-2 font-mono-num">
                    {xpSummary.stars} Total Stars · {xpSummary.totalXp} XP
                  </h2>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                    Need <strong className="font-mono-num">{xpSummary.starsToNextLevel}</strong> more
                    Star{xpSummary.starsToNextLevel === 1 ? '' : 's'} to unlock Level{' '}
                    {scholarLevel + 1} (each level increases by +10 Stars!).
                  </p>
                </div>
                <div className="text-right font-mono-num text-xs text-[#5E454C] dark:text-rose-200/75">
                  <p className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                    Tier Goal: {xpSummary.starsPerLevel} Stars
                  </p>
                  <p>
                    {xpSummary.starsInLevel} / {xpSummary.starsPerLevel} ({xpPercent}%)
                  </p>
                </div>
              </div>

              <div className="h-2.5 w-full rounded-full bg-rose-950/10 dark:bg-rose-200/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#BE123C] dark:bg-[#E11D48] transition-all duration-500"
                  style={{ width: `${xpPercent}%` }}
                />
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 pt-1">
                {STAR_RULES_GUIDE.map((rule) => (
                  <div
                    key={rule.activity}
                    className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 space-y-1"
                  >
                    <p className="text-xs font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                      {rule.activity}
                    </p>
                    <p className="text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF] font-mono-num">
                      {rule.stars}
                    </p>
                    <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 leading-snug">
                      {rule.detail}
                    </p>
                  </div>
                ))}
              </div>
            </SpotlightCard>

            {/* Unlocked Achievement Badges */}
            {(() => {
              const badges = getStudentMilestoneBadges({
                starsCount: student.stars_count,
                streakDays: student.streak_days,
                attendancePercent: attPct,
                attendanceTotal: attStats.totalCount,
                hwDoneCount: doneHomeworkList.length,
                quizAttempts: quiz_attempts,
                testScores: test_scores,
                tests,
                certificatesCount: certificates.length,
              });
              return (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold flex items-center gap-1.5 text-[#1B0D11] dark:text-[#FDF2F4]">
                    <Award className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                    Milestone Badges ({badges.filter((b) => b.unlocked).length}/{badges.length} Unlocked)
                  </h3>
                  <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
                    {badges.map((b) => (
                      <GlareHover
                        key={b.id}
                        variant="sheen"
                        glareOpacity={b.unlocked ? 0.18 : 0.04}
                        borderRadius="16px"
                        className={`border ${
                          b.unlocked
                            ? 'border-[#FECDD3] dark:border-rose-300/25 bg-white dark:bg-[#19050B]'
                            : 'border-rose-950/10 dark:border-rose-200/10 bg-[#FAF5F5]/70 dark:bg-[#140409]/50 opacity-65'
                        }`}
                      >
                        <div className="p-3.5 space-y-1.5">
                          <div className="flex items-center justify-between">
                            {b.unlocked ? (
                              <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                            ) : (
                              <Lock className="h-4 w-4 text-[#98737D]" />
                            )}
                            <span
                              className={`text-[11px] font-semibold ${
                                b.unlocked
                                  ? 'text-[#059669] dark:text-emerald-300'
                                  : 'text-[#765F66] dark:text-rose-200/60'
                              }`}
                            >
                              {b.unlocked ? 'Earned' : 'Locked'}
                            </span>
                          </div>
                          <p className="text-xs font-bold">{b.title}</p>
                          <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 leading-snug">
                            {b.subtitle}
                          </p>
                        </div>
                      </GlareHover>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* My Certificates & Class Memories */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold flex items-center gap-1.5 text-[#1B0D11] dark:text-[#FDF2F4]">
                <Trophy className="h-4 w-4 text-[#D97706]" />
                My Certificates &amp; Memories ({certificates.length})
              </h3>
              {certificates.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-8 text-center space-y-2">
                  <Trophy className="h-9 w-9 text-amber-500 mx-auto" />
                  <p className="text-sm font-semibold">No Certificates Awarded Yet</p>
                  <p className="text-xs text-[#5E454C] dark:text-rose-200/75 max-w-md mx-auto">
                    Keep attending classes, submitting homework on time, and scoring well — your certificates and proud ceremony photos will appear right here!
                  </p>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {certificates.map((cert) => {
                    const photos = normalizeMediaUrls(cert.photo_urls, cert.photo_url);
                    return (
                      <div
                        key={cert.id}
                        className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] overflow-hidden shadow-editorial flex flex-col justify-between"
                      >
                        <div>
                          {photos.length > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  images: photos,
                                  index: 0,
                                  title: `${student.full_name} — ${cert.title}`,
                                })
                              }
                              className="group relative block w-full h-52 overflow-hidden bg-[#FAF5F5] dark:bg-[#140409] cursor-pointer"
                            >
                              <img
                                src={photos[0]}
                                alt={`${student.full_name} receiving ${cert.title}`}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                              <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white">
                                <ZoomIn className="h-3 w-3" />
                                {photos.length > 1 ? `${photos.length} Photos` : 'View Full Photo'}
                              </span>
                              <span className="absolute top-2.5 left-2.5 rounded-md bg-white/95 border border-rose-950/15 px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                                {cert.category}
                              </span>
                            </button>
                          ) : (
                            <div className="h-24 bg-gradient-to-br from-[#FFF1F2] to-[#FFFBEB] dark:from-[#BE123C]/20 dark:to-amber-950/30 border-b border-rose-950/15 dark:border-rose-200/10 px-4 flex items-center justify-between">
                              <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#BE123C] dark:bg-[#E11D48] text-white">
                                <Award className="h-5 w-5" />
                              </span>
                              <span className="text-[11px] font-bold text-[#B45309] dark:text-amber-300">
                                {cert.category}
                              </span>
                            </div>
                          )}

                          <div className="p-4 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-[#5E454C] dark:text-rose-200/75">
                              <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                                {tuition.name}
                              </span>
                              <span className="font-mono-num">{cert.issued_date}</span>
                            </div>
                            <h4 className="text-base font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                              {cert.title}
                            </h4>
                            {cert.description && (
                              <p className="text-xs text-[#5E454C] dark:text-rose-200/75 whitespace-pre-wrap leading-relaxed">
                                {cert.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="border-t border-rose-950/10 dark:border-rose-200/10 px-4 py-3 bg-[#FAF5F5] dark:bg-[#140409] flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                            Verified Keepsake Certificate
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const file = downloadStudentCertificatePDF({
                                tuition,
                                student,
                                certificate: cert,
                              });
                              toast.success(`Downloaded ${file}`);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            Certificate PDF
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'materials' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Resources' },
                  { id: 'notes', label: 'Notes' },
                  { id: 'formula_sheet', label: 'Formula Sheets' },
                  { id: 'pyq', label: 'PYQs' },
                  { id: 'worksheet', label: 'Worksheets' },
                  { id: 'link', label: 'Links' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setMatCatFilter(c.id)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold border cursor-pointer ${
                    matCatFilter === c.id
                      ? 'bg-[#BE123C] border-[#BE123C] dark:bg-[#E11D48] dark:border-[#E11D48] text-white'
                      : 'bg-white dark:bg-[#19050B] border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {(() => {
              const mats = study_materials
                .filter((m) => matCatFilter === 'all' || m.category === matCatFilter)
                .sort((a, b) => (a.is_pinned !== b.is_pinned ? (a.is_pinned ? -1 : 1) : b.created_at.localeCompare(a.created_at)));
              if (mats.length === 0) {
                return (
                  <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-8 text-center text-sm text-[#5E454C] dark:text-rose-200/75">
                    No notes or formula sheets uploaded for {student.level} yet.
                  </div>
                );
              }
              const isPdf = (u: string) => /\.pdf(\?|$)/i.test(u);
              return (
                <div className="grid gap-4 md:grid-cols-2">
                  {mats.map((mat) => {
                    const safeFiles = (mat.file_urls ?? [])
                      .map((u) => sanitizeSafeUrl(u, { allowDataImage: true, allowRelative: true }))
                      .filter(Boolean);
                    const imgs = safeFiles.filter((u) => !isPdf(u));
                    const pdfs = safeFiles
                      .map((u) => sanitizeSafeUrl(u, { allowDataImage: false, allowRelative: true }))
                      .filter((u) => Boolean(u) && isPdf(u));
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
                            {mat.category.replace('_', ' ')}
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
                          <p className="text-xs text-[#5E454C] dark:text-rose-200/75">{mat.description}</p>
                        )}
                        {imgs.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {imgs.map((u, idx) => (
                              <button
                                key={`${mat.id}-simg-${idx}`}
                                type="button"
                                onClick={() => setLightbox({ images: imgs, index: idx, title: mat.title })}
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
                                key={`${mat.id}-spdf-${idx}`}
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
                                <ExternalLink className="h-3.5 w-3.5" /> Open Link
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        )}

        {tab === 'schedule' && (
          <div className="space-y-5">
            {(schedule_updates.some((u) => u.event_date >= today) ||
              tuition_holidays.some((h) => h.holiday_date >= today)) && (
              <div className="grid gap-3 md:grid-cols-2">
                {schedule_updates
                  .filter((u) => u.event_date >= today)
                  .map((u) => (
                    <div
                      key={u.id}
                      className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB]/60 dark:bg-amber-950/30 p-4 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-bold text-[#B45309]">
                        <span className="uppercase">{u.update_type.replace('_', ' ')}</span>
                        <span className="font-mono-num">{u.event_date}</span>
                      </div>
                      <p className="font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">{u.title}</p>
                      <p className="text-[#5E454C] dark:text-rose-200/80">
                        {u.start_time ? `${u.start_time}${u.end_time ? `–${u.end_time}` : ''}` : ''}{' '}
                        {u.notes ? `· ${u.notes}` : ''}
                      </p>
                    </div>
                  ))}
                {tuition_holidays
                  .filter((h) => h.holiday_date >= today)
                  .map((h) => (
                    <div
                      key={h.id}
                      className="rounded-2xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/75 dark:bg-[#BE123C]/15 p-4 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-bold text-[#BE123C] dark:text-[#FDA4AF]">
                        <span>HOLIDAY · CLASS CLOSED</span>
                        <span className="font-mono-num">{h.holiday_date}</span>
                      </div>
                      <p className="font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">{h.title}</p>
                    </div>
                  ))}
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[
                { dow: 1, label: 'Monday' },
                { dow: 2, label: 'Tuesday' },
                { dow: 3, label: 'Wednesday' },
                { dow: 4, label: 'Thursday' },
                { dow: 5, label: 'Friday' },
                { dow: 6, label: 'Saturday' },
                { dow: 0, label: 'Sunday' },
              ].map((day) => {
                const isOff = (tuition.weekly_off_days ?? []).includes(day.dow);
                const slots = timetable_slots.filter((s) => s.day_of_week === day.dow);
                return (
                  <div
                    key={day.dow}
                    className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 space-y-2.5 shadow-editorial"
                  >
                    <div className="flex items-center justify-between border-b border-rose-950/10 dark:border-rose-200/10 pb-2">
                      <h3 className="font-bold text-sm">{day.label}</h3>
                      {isOff && (
                        <span className="text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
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

        <p className="flex items-center justify-center gap-1.5 text-xs text-[#5E454C] dark:text-rose-200/75 pt-4">
          <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
          Student Academic Portal — Protected by BatchFlow
        </p>
      </main>

      <ImageLightboxModal
        open={Boolean(lightbox)}
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? 0}
        title={lightbox?.title}
        onClose={() => setLightbox(null)}
      />

      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Live 20-Second Door QR Pass"
        subtitle="Single-use live QR refreshes every 20 seconds — screenshots expire immediately."
        maxWidthClass="max-w-sm"
      >
        <div className="flex flex-col items-center text-center space-y-3 py-2">
          <div className="w-full flex items-center justify-between gap-2 rounded-xl border border-[#A7F3D0] dark:border-emerald-800/70 bg-[#ECFDF5] dark:bg-emerald-950/40 px-3 py-1.5 text-[11px] font-semibold text-[#059669] dark:text-emerald-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#059669] animate-ping" />
              LIVE DOOR PASS
            </span>
            <span className="font-mono-num">
              {qrClockText || 'IST'} · {qrCountdownSec}s
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-rose-950/10 dark:bg-rose-200/10 overflow-hidden">
            <div
              className="h-full bg-[#059669] transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(5, (qrCountdownSec / 20) * 100))}%` }}
            />
          </div>

          {qrError ? (
            <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-4 text-xs text-[#BE123C] space-y-2">
              <p>{qrError}</p>
              <button
                type="button"
                onClick={() => void fetchLiveQrTicket()}
                className="rounded-lg bg-[#BE123C] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                Retry Live QR
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-white p-4 border-2 border-[#059669]/40 shadow-sm min-h-[246px] flex items-center justify-center">
              {liveQrToken ? (
                <QRCodeSVG value={liveQrToken} size={210} />
              ) : (
                <span className="text-xs text-[#5E454C]">Generating 20s ticket...</span>
              )}
            </div>
          )}

          <div>
            <p className="font-bold text-base text-[#1B0D11] dark:text-[#FDF2F4]">
              {student.full_name}
            </p>
            <p className="font-mono-num text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
              {student.student_code} · {student.level} ({student.usual_slot})
            </p>
            <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-1">
              Valid once at the classroom scanner for 20 seconds only.
            </p>
          </div>

          <button
            type="button"
            disabled={qrLoading}
            onClick={() => void fetchLiveQrTicket()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3 py-1.5 text-xs font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${qrLoading ? 'animate-spin' : ''}`} />
            Refresh Ticket Now
          </button>
        </div>
      </Modal>

      <CorrectionRequestModal
        open={Boolean(reopenHwTarget)}
        onClose={() => setReopenHwTarget(null)}
        title="Request Homework Reopen"
        summaryText={
          reopenHwTarget
            ? `Homework "${reopenHwTarget.title}" is currently "${reopenHwTarget.status}" and locked. Only Super Admin can reopen a submitted assignment.`
            : ''
        }
        submitLabel="Request Admin Reopen"
        onSubmitReason={async (reason) => {
          if (!reopenHwTarget) return { ok: false, error: 'Missing homework target.' };
          const res = await submitCorrectionRequest({
            tuitionId: student.tuition_id,
            recordType: 'homework_reopen',
            recordId: `${reopenHwTarget.id}|${student.id}`,
            studentId: student.id,
            studentName: student.full_name,
            summaryTitle: `Reopen Homework: ${reopenHwTarget.title}`,
            currentValue: { status: reopenHwTarget.status },
            requestedValue: { homeworkId: reopenHwTarget.id, studentId: student.id, status: 'pending' },
            reason,
            requestedByRole: 'student',
            requestedByName: student.full_name,
            requestedById: student.id,
          });
          return res;
        }}
      />
    </div>
    </SkeletonHandoff>
  );
}
