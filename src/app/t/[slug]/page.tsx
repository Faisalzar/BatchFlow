import type { Metadata } from 'next';
import { MiniSiteClient } from '@/components/public/MiniSiteClient';
import { createDemoDataset } from '@/lib/demo-data';
import { getSupabaseServerClient } from '@/lib/supabase/server';

interface PublicTuitionMetaRow {
  name: string;
  tagline?: string | null;
  levels_offered?: string[] | null;
  subjects?: string[] | null;
  address?: string | null;
}

async function fetchPublicTuitionMeta(slug: string): Promise<PublicTuitionMetaRow | null> {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;

  const demoMatch = createDemoDataset().tuitions.find((t) => t.slug.toLowerCase() === clean);
  if (demoMatch) return demoMatch;

  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return null;
    const { data } = await supabase
      .from('public_tuitions')
      .select('name, tagline, levels_offered, subjects, address')
      .eq('slug', clean)
      .maybeSingle();
    return data as PublicTuitionMetaRow | null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const resolved = await params;
  const slug = decodeURIComponent(resolved.slug ?? '');
  const tuition = await fetchPublicTuitionMeta(slug);

  if (!tuition) {
    return {
      title: 'Class Page — BatchFlow',
      description: 'Discover coaching batches, timings, and admissions on BatchFlow.',
      openGraph: {
        title: 'Class Page — BatchFlow',
        description: 'Discover coaching batches, timings, and admissions on BatchFlow.',
        type: 'website',
        siteName: 'BatchFlow',
        images: ['/icon.svg'],
      },
    };
  }

  const levelsPreview = (tuition.levels_offered ?? []).slice(0, 5).join(', ');
  const description = [
    tuition.tagline || 'Dedicated mentorship, attendance tracking, and weekly tests.',
    levelsPreview ? `Courses: ${levelsPreview}` : '',
    tuition.address ? `Location: ${tuition.address}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const title = `${tuition.name} — Admissions Open | BatchFlow`;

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

export default async function PublicTuitionMiniSitePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const resolved = await params;
  const slug = decodeURIComponent(resolved.slug ?? '');
  return <MiniSiteClient slug={slug} />;
}
