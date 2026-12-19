import { cache } from 'react';
import type { Metadata } from 'next';
import { JoinInviteClient } from '@/components/auth/JoinInviteClient';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import type { Tuition } from '@/types/database';

const fetchInviteTuitionMeta = cache(async (inviteCode: string): Promise<Tuition | null> => {
  const clean = inviteCode.trim().toUpperCase();
  if (!clean) return null;

  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return null;
    const { data } = await supabase
      .from('public_tuitions')
      .select('*')
      .ilike('invite_code', clean)
      .maybeSingle();
    return (data as Tuition | null) ?? null;
  } catch {
    return null;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ inviteCode: string }>;
}): Promise<Metadata> {
  const resolved = await params;
  const inviteCode = decodeURIComponent(resolved.inviteCode ?? '');
  const tuition = await fetchInviteTuitionMeta(inviteCode);

  if (!tuition) {
    return {
      title: `Parent Portal Access (${inviteCode}) — BatchFlow`,
      description: 'Parent logins are created directly by your coaching tutor. Sign in on BatchFlow using your registered mobile number and 6-digit passcode.',
      openGraph: {
        title: `Parent Portal Access — BatchFlow`,
        description: 'Sign in to your Parent Portal with tutor-issued mobile & passcode.',
        type: 'website',
        siteName: 'BatchFlow',
        images: ['/icon.svg'],
      },
    };
  }

  const title = `${tuition.name} Parent Portal — BatchFlow`;
  const description = `Parent logins for ${tuition.name} are issued directly by your coaching tutor. Sign in with your registered mobile number & 6-digit passcode.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      siteName: 'BatchFlow',
      images: ['/icon.svg'],
    },
    twitter: {
      card: 'summary',
      title,
      description,
    },
  };
}

export default async function JoinByInvitePage({
  params,
}: {
  params: Promise<{ inviteCode: string }>;
}) {
  const resolved = await params;
  const inviteCode = decodeURIComponent(resolved.inviteCode ?? '');
  const initialTuition = await fetchInviteTuitionMeta(inviteCode);
  return <JoinInviteClient inviteCode={inviteCode} initialTuition={initialTuition} />;
}
