import { NextResponse } from 'next/server';
import { getSupabaseAdminClient, getSupabaseServerClient } from '@/lib/supabase/server';
import { isLocalDemoAllowed, isSupabaseConfigured } from '@/lib/supabase/config';

export const dynamic = 'force-dynamic';

const SUPABASE_FREE_FILE_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB
const SUPABASE_FREE_DB_BYTES = 500 * 1024 * 1024; // 500 MB
const SUPABASE_FREE_EGRESS_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB

interface BucketStat {
  bucketId: string;
  fileCount: number;
  bytes: number;
}

async function listBucketStatsFallback(
  admin: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  bucketId: string
): Promise<BucketStat> {
  let fileCount = 0;
  let bytes = 0;

  async function walk(prefix: string) {
    const pageLimit = 1000;
    let offset = 0;
    const subDirs: string[] = [];

    while (true) {
      const { data } = await admin.storage
        .from(bucketId)
        .list(prefix, { limit: pageLimit, offset, sortBy: { column: 'name', order: 'asc' } });
      if (!Array.isArray(data) || data.length === 0) break;

      for (const entry of data) {
        const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.id === null) {
          subDirs.push(fullPath);
        } else {
          fileCount += 1;
          const sizeVal = (entry.metadata as { size?: number } | null)?.size;
          bytes += typeof sizeVal === 'number' ? sizeVal : 0;
        }
      }

      if (data.length < pageLimit) break;
      offset += pageLimit;
    }

    if (subDirs.length > 0) {
      await Promise.all(subDirs.map((dir) => walk(dir)));
    }
  }

  await walk('');
  return { bucketId, fileCount, bytes };
}

export async function GET() {
  if (!isSupabaseConfigured()) {
    if (!isLocalDemoAllowed()) {
      return NextResponse.json(
        { error: 'Database authentication required in production.' },
        { status: 503 }
      );
    }
    return NextResponse.json({
      ok: true,
      mode: 'local',
      provider: 'Supabase Storage & PostgreSQL (Vercel Hosting)',
      quotaBytes: SUPABASE_FREE_FILE_STORAGE_BYTES,
      dbQuotaBytes: SUPABASE_FREE_DB_BYTES,
      egressQuotaBytes: SUPABASE_FREE_EGRESS_BYTES,
      usedBytes: 0,
      totalFiles: 0,
      buckets: [
        { bucketId: 'homework-media', fileCount: 0, bytes: 0 },
        { bucketId: 'tuition-assets', fileCount: 0, bytes: 0 },
      ],
    });
  }

  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase client unavailable' }, { status: 500 });
  }

  const { data: userRes } = await supabase.auth.getUser();
  const user = userRes.user;
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle();

  if (profile?.role !== 'super_admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalData?.currentLevel !== 'aal2') {
    return NextResponse.json(
      { error: 'Authenticator MFA verification required.' },
      { status: 403 }
    );
  }

  let usedBytes = 0;
  let totalFiles = 0;
  let buckets: BucketStat[] = [];

  const { data: rpcData, error: rpcErr } = await supabase.rpc('get_storage_usage_stats');
  const parsed = rpcData as {
    ok?: boolean;
    total_bytes?: number;
    total_files?: number;
    buckets?: Array<{ bucket_id: string; file_count: number; bytes: number }>;
  } | null;

  if (!rpcErr && parsed?.ok) {
    usedBytes = Number(parsed.total_bytes ?? 0);
    totalFiles = Number(parsed.total_files ?? 0);
    buckets = (parsed.buckets ?? []).map((b) => ({
      bucketId: b.bucket_id,
      fileCount: Number(b.file_count ?? 0),
      bytes: Number(b.bytes ?? 0),
    }));
  } else {
    const admin = getSupabaseAdminClient();
    if (admin) {
      buckets = await Promise.all([
        listBucketStatsFallback(admin, 'homework-media'),
        listBucketStatsFallback(admin, 'tuition-assets'),
      ]);
      usedBytes = buckets.reduce((sum, b) => sum + b.bytes, 0);
      totalFiles = buckets.reduce((sum, b) => sum + b.fileCount, 0);
    }
  }

  return NextResponse.json({
    ok: true,
    mode: 'supabase',
    provider: 'Supabase Storage & PostgreSQL (Vercel Hosting)',
    quotaBytes: SUPABASE_FREE_FILE_STORAGE_BYTES,
    dbQuotaBytes: SUPABASE_FREE_DB_BYTES,
    egressQuotaBytes: SUPABASE_FREE_EGRESS_BYTES,
    usedBytes,
    totalFiles,
    buckets,
  });
}
