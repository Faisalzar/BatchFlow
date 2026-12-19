import { extractStaticChunkPath, isChunkLoadError } from '@/lib/chunk-recovery';

/**
 * Checks whether a chunk load error references a superseded `/_next/static/chunks/...`
 * asset hash from an older deployment that now returns 404/410 on this origin.
 */
export async function isSupersededStaticChunk(
  origin: string,
  message?: string | null
): Promise<boolean> {
  if (!isChunkLoadError(message)) return false;
  const chunkPath = extractStaticChunkPath(message);
  if (!chunkPath || !origin) return false;

  try {
    const targetUrl = new URL(chunkPath, origin);
    const res = await fetch(targetUrl.toString(), {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(1500),
    });
    return res.status === 404 || res.status === 410;
  } catch {
    return false;
  }
}
