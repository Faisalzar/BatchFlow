import { getTodayISO } from '@/lib/upi';
import { HomeworkStatusType } from '@/types/database';

export const STARS_PER_LEVEL = 25;
export const XP_PER_STAR = 10;

export interface StudentXpSummary {
  stars: number;
  totalXp: number;
  level: number;
  starsInLevel: number;
  starsPerLevel: number;
  xpPercent: number;
}

/**
 * Computes consistent Student Stars, Total XP, and Scholar Level across all portals.
 */
export function getStudentXpSummary(starsCount: number): StudentXpSummary {
  const stars = Math.max(0, Math.floor(Number(starsCount) || 0));
  const totalXp = stars * XP_PER_STAR;
  const level = Math.floor(stars / STARS_PER_LEVEL) + 1;
  const starsInLevel = stars % STARS_PER_LEVEL;
  const xpPercent = Math.min(100, Math.round((starsInLevel / STARS_PER_LEVEL) * 100));
  return {
    stars,
    totalXp,
    level,
    starsInLevel,
    starsPerLevel: STARS_PER_LEVEL,
    xpPercent,
  };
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
      const val = typeof raw === 'string' ? raw.trim() : '';
      if (val && !seen.has(val)) {
        seen.add(val);
        out.push(val);
      }
    }
  }

  const single = typeof legacyUrl === 'string' ? legacyUrl.trim() : '';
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
