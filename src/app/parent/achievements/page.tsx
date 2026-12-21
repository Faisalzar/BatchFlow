'use client';

import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  FileDown,
  Flame,
  Info,
  Lock,
  Sparkles,
  Star,
  Trophy,
  ZoomIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { SiblingSwitcher } from '@/components/parent/SiblingSwitcher';
import { UnlinkedParentConnectCard } from '@/components/parent/UnlinkedParentConnectCard';
import { useTheme } from '@/components/providers/ThemeProvider';
import { BlurText, GlareHover, SpotlightCard } from '@/components/reactbits';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { computeStudentAttendanceStats } from '@/lib/alphabet';
import { useClassora } from '@/lib/data-provider';
import {
  getStudentMilestoneBadges,
  getStudentXpSummary,
  normalizeMediaUrls,
  STAR_RULES_GUIDE,
} from '@/lib/media';
import { downloadStudentCertificatePDF } from '@/lib/pdf-generator';

export default function ParentAchievementsPage() {
  const { theme } = useTheme();
  const {
    activeTuition,
    activeChild,
    attendance,
    homework,
    homeworkStatus,
    tests,
    testScores,
    quizAttempts,
    certificates,
  } = useClassora();

  const [showRules, setShowRules] = useState(false);
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const summary = useMemo(() => {
    if (!activeChild) return null;
    const xp = getStudentXpSummary(activeChild.stars_count);
    const attStats = computeStudentAttendanceStats(activeChild, attendance);
    const childHw = homework.filter(
      (h) =>
        (h.target_type === 'level' && h.target_level === activeChild.level) ||
        (h.target_type === 'specific_students' && h.target_student_ids?.includes(activeChild.id))
    );
    const hwDoneCount = childHw.filter((h) => {
      const st = homeworkStatus.find(
        (hs) => hs.homework_id === h.id && hs.student_id === activeChild.id
      );
      return st?.status === 'checked';
    }).length;
    const childScores = testScores.filter((ts) => ts.student_id === activeChild.id);
    const childQuizzes = quizAttempts.filter((qa) => qa.student_id === activeChild.id);
    const childCerts = certificates
      .filter((c) => c.student_id === activeChild.id)
      .sort(
        (a, b) =>
          (b.issued_date || '').localeCompare(a.issued_date || '') ||
          (b.created_at || '').localeCompare(a.created_at || '')
      );

    const badges = getStudentMilestoneBadges({
      starsCount: activeChild.stars_count,
      streakDays: activeChild.streak_days,
      attendancePercent: attStats.percent,
      attendanceTotal: attStats.totalCount,
      hwDoneCount,
      quizAttempts: childQuizzes,
      testScores: childScores,
      tests,
      certificatesCount: childCerts.length,
    });

    return { xp, childCerts, badges };
  }, [
    activeChild,
    attendance,
    homework,
    homeworkStatus,
    testScores,
    tests,
    quizAttempts,
    certificates,
  ]);

  return (
    <DashboardShell role="parent">
      <div className="space-y-6">
        <SiblingSwitcher />

        {!activeChild || !summary || !activeTuition ? (
          <UnlinkedParentConnectCard />
        ) : (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <BlurText
                  as="h1"
                  text={`${activeChild.full_name} — Awards & Certificates`}
                  className="text-2xl font-bold text-[#09090B] dark:text-white"
                />
                <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
                  {activeChild.level} · {activeTuition.name} · Level {summary.xp.level}{' '}
                  <strong className="text-[#1D4ED8] dark:text-[#3B82F6]">
                    {summary.xp.rankTitle}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRules((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2 text-xs font-semibold hover:bg-[#F0F9FF]/60 dark:hover:bg-zinc-800 cursor-pointer self-start sm:self-auto"
              >
                <Info className="h-4 w-4 text-[#1D4ED8]" />
                {showRules ? 'Hide Star Rules' : 'How Stars & Levels Work'}
              </button>
            </div>

            {showRules && (
              <div className="rounded-2xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF]/80 dark:bg-sky-950/30 p-4 space-y-3">
                <p className="text-xs font-bold text-[#09090B] dark:text-white flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[#1D4ED8]" />
                  Star &amp; Progressive Level Rules (1 Star = 10 XP · Each level scales by 10×Level)
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {STAR_RULES_GUIDE.map((r) => (
                    <div
                      key={r.activity}
                      className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-3 space-y-1"
                    >
                      <p className="text-xs font-bold">{r.activity}</p>
                      <p className="text-[11px] font-semibold text-[#1D4ED8] font-mono-num">
                        {r.stars}
                      </p>
                      <p className="text-[11px] text-[#52525B] dark:text-zinc-400">{r.detail}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Child Rank & Progressive XP Card */}
            <SpotlightCard
              theme={theme === 'dark' ? 'dark' : 'light'}
              proximity={80}
              ambient={true}
              spotlightColor="rgba(29, 78, 216, 0.14)"
              className="!p-5 !rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                    <Star className="h-3.5 w-3.5" /> Level {summary.xp.level} ·{' '}
                    {summary.xp.rankTitle}
                  </span>
                  <h2 className="text-lg font-bold text-[#09090B] dark:text-white mt-2 font-mono-num">
                    {summary.xp.stars} Stars ({summary.xp.totalXp} XP)
                  </h2>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400">
                    Earn <strong className="font-mono-num">{summary.xp.starsToNextLevel}</strong> more
                    Star{summary.xp.starsToNextLevel === 1 ? '' : 's'} to unlock Level{' '}
                    {summary.xp.level + 1} ({summary.xp.starsPerLevel} Stars for this tier).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono-num">
                  <span className="inline-flex items-center gap-1 rounded-xl bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] dark:border-amber-800 px-3 py-2 font-semibold text-[#B45309] dark:text-amber-300">
                    <Flame className="h-4 w-4" /> {activeChild.streak_days} Day Streak
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-xl bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-3 py-2 font-semibold text-[#059669] dark:text-emerald-300">
                    <Trophy className="h-4 w-4" /> {summary.childCerts.length} Certificate
                    {summary.childCerts.length === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[11px] font-mono-num text-[#52525B] dark:text-zinc-400 mb-1.5">
                  <span>Level {summary.xp.level} Progress</span>
                  <span>
                    {summary.xp.starsInLevel} / {summary.xp.starsPerLevel} Stars (
                    {summary.xp.xpPercent}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#1D4ED8] dark:bg-[#3B82F6] transition-all duration-500"
                    style={{ width: `${summary.xp.xpPercent}%` }}
                  />
                </div>
              </div>
            </SpotlightCard>

            {/* Milestone Badges Grid */}
            <div className="space-y-3">
              <h2 className="text-base font-semibold text-[#09090B] dark:text-white flex items-center gap-2">
                <Award className="h-4 w-4 text-[#1D4ED8]" />
                Milestone Badges ({summary.badges.filter((b) => b.unlocked).length}/
                {summary.badges.length} Unlocked)
              </h2>
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
                {summary.badges.map((badge) => (
                  <GlareHover
                    key={badge.id}
                    variant="sheen"
                    glareOpacity={badge.unlocked ? 0.18 : 0.04}
                    borderRadius="16px"
                    className={`border ${
                      badge.unlocked
                        ? 'border-[#BAE6FD] dark:border-sky-800 bg-white dark:bg-[#121215]'
                        : 'border-[#E4E4E7] dark:border-white/[0.06] bg-zinc-50/70 dark:bg-zinc-900/40 opacity-65'
                    }`}
                  >
                    <div className="p-3.5 space-y-1.5">
                      <div className="flex items-center justify-between">
                        {badge.unlocked ? (
                          <CheckCircle2 className="h-4 w-4 text-[#059669]" />
                        ) : (
                          <Lock className="h-4 w-4 text-zinc-400" />
                        )}
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-semibold ${
                            badge.unlocked
                              ? 'text-[#059669] dark:text-emerald-400'
                              : 'text-zinc-500'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              badge.unlocked ? 'bg-[#059669]' : 'bg-zinc-400'
                            }`}
                          />
                          {badge.unlocked ? 'Unlocked' : 'Locked'}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-[#09090B] dark:text-white">
                        {badge.title}
                      </p>
                      <p className="text-[11px] text-[#52525B] dark:text-zinc-400 leading-snug">
                        {badge.subtitle}
                      </p>
                    </div>
                  </GlareHover>
                ))}
              </div>
            </div>

            {/* Certificates & Celebration Memories Gallery */}
            <div className="space-y-3">
              <h2 className="text-base font-semibold text-[#09090B] dark:text-white flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#D97706]" />
                Certificates &amp; Class Memories ({summary.childCerts.length})
              </h2>

              {summary.childCerts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-10 text-center space-y-2">
                  <Trophy className="h-9 w-9 text-amber-500 mx-auto" />
                  <p className="font-semibold text-sm text-[#09090B] dark:text-white">
                    No Certificates Awarded Yet
                  </p>
                  <p className="text-xs text-[#52525B] dark:text-zinc-400 max-w-md mx-auto">
                    Whenever {activeChild.full_name} earns a certificate or class award, your tutor will upload their ceremony photo &amp; printable PDF certificate right here!
                  </p>
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {summary.childCerts.map((cert) => {
                    const photos = normalizeMediaUrls(cert.photo_urls, cert.photo_url);
                    return (
                      <div
                        key={cert.id}
                        className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] overflow-hidden shadow-editorial flex flex-col justify-between"
                      >
                        <div>
                          {photos.length > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightbox({
                                  images: photos,
                                  index: 0,
                                  title: `${activeChild.full_name} — ${cert.title}`,
                                })
                              }
                              className="group relative block w-full h-52 overflow-hidden bg-zinc-100 dark:bg-zinc-900 cursor-pointer"
                            >
                              <img
                                src={photos[0]}
                                alt={`${activeChild.full_name} receiving ${cert.title}`}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                              <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white">
                                <ZoomIn className="h-3 w-3" />
                                {photos.length > 1 ? `${photos.length} Photos` : 'View Full Photo'}
                              </span>
                              <span className="absolute top-2.5 left-2.5 rounded-md bg-[#FFFBEB]/95 border border-[#FDE68A] px-2 py-0.5 text-[10px] font-bold text-[#B45309]">
                                {cert.category}
                              </span>
                            </button>
                          ) : (
                            <div className="h-24 bg-gradient-to-br from-[#F0F9FF] to-[#FFFBEB] dark:from-sky-950/50 dark:to-amber-950/30 border-b border-[#E4E4E7] dark:border-white/[0.06] px-4 flex items-center justify-between">
                              <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1D4ED8] text-white">
                                <Award className="h-5 w-5" />
                              </span>
                              <span className="rounded-md bg-[#FFFBEB] dark:bg-amber-950/70 border border-[#FDE68A] dark:border-amber-800 px-2 py-0.5 text-[10px] font-bold text-[#B45309] dark:text-amber-300">
                                {cert.category}
                              </span>
                            </div>
                          )}

                          <div className="p-4 space-y-1.5">
                            <div className="flex items-center justify-between text-[11px] text-[#52525B] dark:text-zinc-400">
                              <span className="font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">
                                {activeTuition.name}
                              </span>
                              <span className="font-mono-num">{cert.issued_date}</span>
                            </div>
                            <h3 className="text-base font-bold text-[#09090B] dark:text-white">
                              {cert.title}
                            </h3>
                            {cert.description && (
                              <p className="text-xs text-[#52525B] dark:text-zinc-400 whitespace-pre-wrap leading-relaxed">
                                {cert.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="border-t border-zinc-100 dark:border-white/[0.06] px-4 py-3 bg-[#F9F9FB]/60 dark:bg-zinc-900/40 flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#52525B] dark:text-zinc-400">
                            Official Keepsake Certificate
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const file = downloadStudentCertificatePDF({
                                tuition: activeTuition,
                                student: activeChild,
                                certificate: cert,
                              });
                              toast.success(`Downloaded ${file}`);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                            Certificate PDF
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <ImageLightboxModal
        open={Boolean(lightbox)}
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? 0}
        title={lightbox?.title}
        onClose={() => setLightbox(null)}
      />
    </DashboardShell>
  );
}
