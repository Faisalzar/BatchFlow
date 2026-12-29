import { sanitizeSafeUrl } from '@/lib/sanitize';
import { getTodayISO } from '@/lib/upi';
import { HomeworkStatusType } from '@/types/database';

export const XP_PER_STAR = 10;
export const BASE_LEVEL_STAR_STEP = 10;

export const LEVEL_RANK_TITLES = [
  'Rookie',
  'Learner',
  'Achiever',
  'Scholar',
  'Prodigy',
  'Master',
  'Grandmaster',
  'Legend',
] as const;

export const STAR_RULES_GUIDE = [
  {
    activity: 'Class Attendance',
    stars: '+1 Star / day',
    detail: 'Marked Present in class (capped at once per day even across double sessions).',
  },
  {
    activity: 'Homework Approved',
    stars: '+3 On-Time / +2 Late',
    detail: '+3 Stars when approved on or before due date (+2 Stars after due date).',
  },
  {
    activity: 'Exit Quizzes (MCQ)',
    stars: '+1 / correct (+1 100%)',
    detail: '1 Star per correct answer (+1 bonus on 100%). Retakes grant net improvement only.',
  },
  {
    activity: 'Tests & Exams',
    stars: '+1 to +5 Stars',
    detail: '90%+ = 5 Stars, 75-89% = 3 Stars, 60-74% = 2 Stars, <60% = 1 Star.',
  },
] as const;

export const CERTIFICATE_CATEGORIES = [
  'Academic Excellence',
  'Monthly Topper',
  '100% Attendance',
  'Homework Champion',
  'Competition / Olympiad',
  'Most Improved',
  'Special Recognition',
] as const;

export interface StudentXpSummary {
  stars: number;
  totalXp: number;
  level: number;
  rankTitle: string;
  starsInLevel: number;
  starsPerLevel: number;
  starsToNextLevel: number;
  nextLevelTotalStars: number;
  xpPercent: number;
}

export function getLevelRequirementStars(level: number): number {
  return Math.max(1, Math.floor(level)) * BASE_LEVEL_STAR_STEP;
}

/**
 * Progressive RPG-style Level & XP curve:
 * Lv 1 -> 2 needs 10 Stars, Lv 2 -> 3 needs 20 Stars, Lv 3 -> 4 needs 30 Stars, etc.
 */
export function getStudentXpSummary(starsCount: number): StudentXpSummary {
  const stars = Math.max(0, Math.floor(Number(starsCount) || 0));
  const totalXp = stars * XP_PER_STAR;

  let level = 1;
  let floorStars = 0;
  let stepStars = getLevelRequirementStars(level);

  while (stars >= floorStars + stepStars) {
    floorStars += stepStars;
    level += 1;
    stepStars = getLevelRequirementStars(level);
  }

  const starsInLevel = stars - floorStars;
  const starsToNextLevel = Math.max(0, stepStars - starsInLevel);
  const nextLevelTotalStars = floorStars + stepStars;
  const xpPercent = Math.min(100, Math.round((starsInLevel / stepStars) * 100));
  const rankTitle =
    LEVEL_RANK_TITLES[Math.min(level - 1, LEVEL_RANK_TITLES.length - 1)] ?? 'Legend';

  return {
    stars,
    totalXp,
    level,
    rankTitle,
    starsInLevel,
    starsPerLevel: stepStars,
    starsToNextLevel,
    nextLevelTotalStars,
    xpPercent,
  };
}

export function computeTestScoreStars(marksObtained: number, maxMarks: number): number {
  const pct = maxMarks > 0 ? Math.round((Math.max(0, marksObtained) / maxMarks) * 100) : 0;
  if (pct >= 90) return 5;
  if (pct >= 75) return 3;
  if (pct >= 60) return 2;
  return 1;
}

export function computeHomeworkApprovalStars(
  dueDate?: string | null,
  todayISO: string = getTodayISO()
): number {
  if (!dueDate || todayISO <= dueDate) return 3;
  return 2;
}

export function computeQuizAttemptRawStars(
  score: number,
  totalQuestions: number,
  timedOut: boolean
): number {
  const cleanScore = Math.max(0, Math.floor(score));
  const cleanTotal = Math.max(0, Math.floor(totalQuestions));
  const base = timedOut ? cleanScore : Math.max(1, cleanScore);
  const perfectBonus = cleanTotal > 0 && cleanScore === cleanTotal ? 1 : 0;
  return base + perfectBonus;
}

export interface StudentMilestoneBadge {
  id: string;
  title: string;
  subtitle: string;
  tone: 'cobalt' | 'emerald' | 'amber' | 'sky';
  unlocked: boolean;
}

export function getStudentMilestoneBadges(params: {
  starsCount: number;
  streakDays: number;
  attendancePercent: number;
  attendanceTotal: number;
  hwDoneCount: number;
  quizAttempts: Array<{ score: number; total_questions: number; status?: string }>;
  testScores: Array<{ marks_obtained: number; test_id: string }>;
  tests: Array<{ id: string; max_marks: number }>;
  certificatesCount: number;
}): StudentMilestoneBadge[] {
  const xp = getStudentXpSummary(params.starsCount);
  const hasPerfectQuiz = params.quizAttempts.some(
    (qa) =>
      qa.status !== 'in_progress' &&
      qa.total_questions > 0 &&
      qa.score >= qa.total_questions
  );
  const hasTopTest = params.testScores.some((sc) => {
    const t = params.tests.find((tst) => tst.id === sc.test_id);
    return t && t.max_marks > 0 && (sc.marks_obtained / t.max_marks) * 100 >= 90;
  });

  return [
    {
      id: 'first-star',
      title: 'First Spark',
      subtitle: 'Earn your first Star in class',
      tone: 'amber',
      unlocked: xp.stars >= 1,
    },
    {
      id: 'streak-7',
      title: '7-Day Discipline',
      subtitle: 'Keep a 7-day homework streak',
      tone: 'amber',
      unlocked: params.streakDays >= 7,
    },
    {
      id: 'hw-10',
      title: 'Notebook Champion',
      subtitle: 'Get 5+ homework assignments approved',
      tone: 'emerald',
      unlocked: params.hwDoneCount >= 5,
    },
    {
      id: 'att-85',
      title: 'Regular Scholar',
      subtitle: 'Maintain 85%+ attendance (5+ sessions)',
      tone: 'emerald',
      unlocked: params.attendanceTotal >= 5 && params.attendancePercent >= 85,
    },
    {
      id: 'quiz-100',
      title: 'Quiz Perfectionist',
      subtitle: 'Score 100% on any Exit Quiz',
      tone: 'sky',
      unlocked: hasPerfectQuiz,
    },
    {
      id: 'test-90',
      title: 'Topper 90%+',
      subtitle: 'Score 90%+ in any graded assessment',
      tone: 'cobalt',
      unlocked: hasTopTest,
    },
    {
      id: 'lv-3',
      title: 'Level 3 Achiever',
      subtitle: 'Reach 30+ cumulative Stars',
      tone: 'cobalt',
      unlocked: xp.level >= 3,
    },
    {
      id: 'certified',
      title: 'Certified Pride',
      subtitle: 'Receive a Tutor Certificate & Memory',
      tone: 'sky',
      unlocked: params.certificatesCount >= 1,
    },
  ];
}

/**
 * Sorts homework items newest-created first so new assignments always appear on top.
 */
export function sortHomeworkNewestFirst<T extends { created_at: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
}

/**
 * Normalizes new multi-URL arrays alongside legacy single-URL columns
 * while preserving order and removing blanks/duplicates.
 */
export function normalizeMediaUrls(
  urls?: string[] | null,
  legacyUrl?: string | null
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  if (Array.isArray(urls)) {
    for (const raw of urls) {
      const val = sanitizeSafeUrl(typeof raw === 'string' ? raw.trim() : '', {
        allowDataImage: true,
        allowRelative: true,
      });
      if (val && !seen.has(val)) {
        seen.add(val);
        out.push(val);
      }
    }
  }

  const single = sanitizeSafeUrl(typeof legacyUrl === 'string' ? legacyUrl.trim() : '', {
    allowDataImage: true,
    allowRelative: true,
  });
  if (single && !seen.has(single)) {
    seen.add(single);
    out.push(single);
  }

  return out;
}

/**
 * Returns true if homework is not yet checked/submitted and due_date has strictly passed (IST).
 */
export function isHomeworkOverdue(
  dueDate: string,
  status?: HomeworkStatusType | null,
  todayISO: string = getTodayISO()
): boolean {
  if (!dueDate) return false;
  if (status === 'checked' || status === 'submitted') return false;
  return dueDate < todayISO;
}

/**
 * Compresses an uploaded image file to a manageable data URL for local preview/fallback.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDim = 1400,
  quality = 0.78
): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  const readRaw = (): Promise<string | null> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });

  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return readRaw();
  }

  const rawDataUrl = await readRaw();
  if (!rawDataUrl) return null;

  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const { naturalWidth, naturalHeight } = img;
      if (!naturalWidth || !naturalHeight) {
        resolve(rawDataUrl);
        return;
      }
      const scale = Math.min(1, maxDim / Math.max(naturalWidth, naturalHeight));
      const targetW = Math.max(1, Math.round(naturalWidth * scale));
      const targetH = Math.max(1, Math.round(naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      try {
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch {
        resolve(rawDataUrl);
      }
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

/**
 * Compresses large camera/phone images in the browser to a compact JPEG File (~120–250 KB)
 * before uploading over mobile networks to Vercel/Supabase Storage.
 */
export async function compressImageFile(
  file: File,
  maxDim = 1280,
  quality = 0.72
): Promise<File> {
  if (
    typeof window === 'undefined' ||
    !file.type.startsWith('image/') ||
    file.type === 'image/svg+xml' ||
    file.size <= 140 * 1024
  ) {
    return file;
  }

  try {
    let width = 0;
    let height = 0;
    let source: CanvasImageSource | null = null;
    let bitmapToClose: ImageBitmap | null = null;

    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      source = bitmap;
      bitmapToClose = bitmap;
    } else {
      const dataUrl = await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });
      if (!dataUrl) return file;
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = () => resolve(null);
        el.src = dataUrl;
      });
      if (!img) return file;
      width = img.naturalWidth;
      height = img.naturalHeight;
      source = img;
    }

    if (!source || !width || !height) {
      bitmapToClose?.close();
      return file;
    }

    const scale = Math.min(1, maxDim / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmapToClose?.close();
      return file;
    }
    ctx.drawImage(source, 0, 0, targetW, targetH);
    bitmapToClose?.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );
    if (!blob || blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^/.]+$/, '') || 'page';
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}
