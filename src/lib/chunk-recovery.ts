const CHUNK_RELOAD_STORAGE_KEY = 'bf_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

let reloadInFlightInCurrentRuntime = false;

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
 * Safely extracts a relative `/_next/static/chunks/...` asset path from a chunk
 * load error message (e.g. `(...https://site/_next/static/chunks/app/contact/page-xxx.js)`).
 */
export function extractStaticChunkPath(message?: string | null): string | null {
  const msg = (message || '').trim();
  if (!msg) return null;
  const match = msg.match(/\/_next\/static\/chunks\/[A-Za-z0-9._/-]+\.(?:js|css)\b/);
  return match ? match[0] : null;
}

/**
 * True when another listener or error boundary in the current page runtime has
 * already initiated a hard reload to recover from a deployment chunk mismatch.
 */
export function isChunkRecoveryInFlight(): boolean {
  return reloadInFlightInCurrentRuntime;
}

/**
 * Performs a single cooldown-guarded hard reload so the browser fetches fresh
 * HTML and matching chunk URLs. Returns true if recovery is already in flight
 * or a reload was initiated.
 */
export function tryRecoverFromChunkError(): boolean {
  if (typeof window === 'undefined') return false;
  if (reloadInFlightInCurrentRuntime) return true;
  try {
    const now = Date.now();
    const lastReloadRaw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastReload = lastReloadRaw ? Number(lastReloadRaw) : 0;
    if (Number.isFinite(lastReload) && lastReload > 0 && now - lastReload < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    reloadInFlightInCurrentRuntime = true;
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}
