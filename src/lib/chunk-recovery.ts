const CHUNK_RELOAD_STORAGE_KEY = 'bf_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

/**
 * Detects Next.js / Webpack client chunk mismatches caused when an open browser
 * tab navigates after a newer Vercel deployment has replaced old chunk hashes.
 */
export function isChunkLoadError(message?: string | null): boolean {
  const msg = (message || '').trim();
  if (!msg) return false;
  return /ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    msg
  );
}

/**
 * Performs a single cooldown-guarded hard reload so the browser fetches fresh
 * HTML and matching chunk URLs. Returns true if a reload was initiated.
 */
export function tryRecoverFromChunkError(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const now = Date.now();
    const lastReloadRaw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
    if (Number.isFinite(lastReload) && lastReload > 0 && now - lastReload < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}
