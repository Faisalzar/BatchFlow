import { cache } from 'react';
import type { Metadata } from 'next';
import { MiniSiteClient } from '@/components/public/MiniSiteClient';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import type { Tuition } from '@/types/database';

const fetchPublicTuitionMeta = cache(async (slug: string): Promise<Tuition | null> => {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;

  try {
    const supabase = await getSupabaseServerClient();
    if (!supabase) return null;
    const { data } = await supabase
      .from('public_tuitions')
      .select('*')
      .eq('slug', clean)
      .maybeSingle();
    return (data as Tuition | null) ?? null;
  } catch {
    return null;
  }
});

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
  const initialTuition = await fetchPublicTuitionMeta(slug);
  return <MiniSiteClient slug={slug} initialTuition={initialTuition} />;
}
