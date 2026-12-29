export function normalizeSupabaseUrl(raw?: string | null): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isLocalHost =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '::1';

    if (parsed.protocol === 'https:') {
      return parsed.origin;
    }
    // Allow plain http ONLY for local Supabase emulator/dev; force HTTPS in all hosted environments
    if (parsed.protocol === 'http:' && isLocalHost && process.env.VERCEL !== '1') {
      return parsed.origin;
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * Ensures any client-exposed Supabase key is strictly a public/anon key and NEVER a privileged service-role/secret key.
 */
export function isPublicSupabaseKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('sb_secret_')) return false;
  if (trimmed.startsWith('eyJ')) {
    try {
      const parts = trimmed.split('.');
      if (parts.length >= 2) {
        const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const json =
          typeof atob === 'function'
            ? atob(b64)
            : Buffer.from(b64, 'base64').toString('utf8');
        const claims = JSON.parse(json) as { role?: string };
        if (claims?.role && claims.role !== 'anon') {
          return false;
        }
      }
    } catch {
      return false;
    }
  }
  return true;
}

export function isSupabaseConfigured(): boolean {
  const url = normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    '';
  if (!url || !key) return false;
  if (url.includes('your-project-id') || key.includes('your-supabase-anon-key')) {
    return false;
  }
  if (!isPublicSupabaseKey(key)) {
    return false;
  }
  return url.startsWith('https://') || url.startsWith('http://');
}

export function isLocalDemoAllowed(): boolean {
  if (isSupabaseConfigured()) return false;
  if (process.env.ALLOW_LOCAL_DEMO_MODE === 'true') return true;
  // Fail closed in hosted Vercel and Node production builds when Supabase env is missing
  return process.env.VERCEL !== '1' && process.env.NODE_ENV !== 'production';
}

export function getSupabaseEnv() {
  const rawKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    '';
  return {
    url: normalizeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
    anonKey: isPublicSupabaseKey(rawKey) ? rawKey : '',
  };
}
