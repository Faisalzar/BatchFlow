import type { Metadata } from 'next';
import { JoinInviteClient } from '@/components/auth/JoinInviteClient';
import { createDemoDataset } from '@/lib/demo-data';
import { getSupabaseServerClient } from '@/lib/supabase/server';

interface InviteTuitionMetaRow {
  name: string;
  tagline?: string | null;
  invite_code: string;
  levels_offered?: string[] | null;
}

async function fetchInviteTuitionMeta(inviteCode: string): Promise<InviteTuitionMetaRow | null> {
  const clean = inviteCode.trim().toUpperCase();
  if (!clean) return null;

  const demoMatch = createDemoDataset().tuitions.find(
    (t) => t.invite_code.toUpperCase() === clean
  );
  if (demoMatch) return demoMatch;

  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return null;
    const { data } = await supabase
      .from('public_tuitions')
      .select('name, tagline, invite_code, levels_offered')
      .ilike('invite_code', clean)
      .maybeSingle();
    return data as InviteTuitionMetaRow | null;
  } catch {
    return null;
  }
}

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
      title: `Join Parent Portal (${inviteCode}) — BatchFlow`,
      description: 'Connect your parent account to view attendance, homework & fee receipts on BatchFlow.',
      openGraph: {
        title: `Join Parent Portal — BatchFlow`,
        description: 'Connect your parent account on BatchFlow.',
        type: 'website',
        siteName: 'BatchFlow',
        images: ['/icon.svg'],
      },
    };
  }

  const title = `Join ${tuition.name} Parent Portal — BatchFlow`;
  const description = `Sign up with invite code ${tuition.invite_code} to automatically link your child profiles, track attendance, homework & pay fees at 0% commission.`;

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
  return <JoinInviteClient inviteCode={inviteCode} />;
}
