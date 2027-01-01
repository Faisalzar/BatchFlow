'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  Edit2,
  FileDown,
  Flame,
  Info,
  Loader2,
  Lock,
  Plus,
  Star,
  Trophy,
  X,
  ZoomIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { CorrectionRequestModal } from '@/components/ui/CorrectionRequestModal';
import { DeleteHoldButton } from '@/components/ui/DeleteHoldButton';
import { useTheme } from '@/components/providers/ThemeProvider';
import { SpotlightCard } from '@/components/reactbits';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import {
  CERTIFICATE_CATEGORIES,
  getStudentXpSummary,
  normalizeMediaUrls,
  STAR_RULES_GUIDE,
} from '@/lib/media';
import { downloadStudentCertificatePDF } from '@/lib/pdf-generator';
import { getTodayISO } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { StudentCertificate } from '@/types/database';

const TITLE_SUGGESTIONS = [
  'Star Performer of the Month',
  '1st Rank — Unit Assessment',
  '100% Attendance Honour',
  'Homework Discipline Champion',
  'Outstanding Improvement Award',
];

export default function TutorAchievementsPage() {
  const { theme } = useTheme();
  const {
    currentUser,
    activeTuition,
    students,
    certificates,
    correctionRequests,
    createCertificate,
    submitCorrectionRequest,
    consumeUnlockedEdit,
    refreshCorrectionRequests,
    uploadMediaFile,
    canAccess,
  } = useClassora();
  const canAchievements = canAccess('achievements');

  useEffect(() => {
    void refreshCorrectionRequests();
    const onFocus = () => void refreshCorrectionRequests();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshCorrectionRequests]);

  const [unlockedCertReqId, setUnlockedCertReqId] = useState<string | null>(null);

  const [certCorrectionTarget, setCertCorrectionTarget] = useState<StudentCertificate | null>(null);
  const [certCorrectionOp, setCertCorrectionOp] = useState<'delete' | 'update'>('delete');
  const [certNewTitle, setCertNewTitle] = useState('');

  const activeStudents = useMemo(
    () =>
      students
        .filter((s) => s.is_active)
        .sort((a, b) => a.full_name.localeCompare(b.full_name, undefined, { sensitivity: 'base' })),
    [students]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [studentFilter, setStudentFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [showRules, setShowRules] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCert, setEditingCert] = useState<StudentCertificate | null>(null);
  const [formStudentId, setFormStudentId] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<string>(CERTIFICATE_CATEGORIES[0]);
  const [formDate, setFormDate] = useState(getTodayISO());
  const [formDescription, setFormDescription] = useState('');
  const [formPhotos, setFormPhotos] = useState<string[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const qStudent = sp.get('studentId');
      if (qStudent) {
        setStudentFilter(qStudent);
        setFormStudentId(qStudent);
      }
    }
  }, []);

  const topLeaderboard = useMemo(
    () =>
      [...activeStudents]
        .sort((a, b) => b.stars_count - a.stars_count || b.streak_days - a.streak_days)
        .slice(0, 5),
    [activeStudents]
  );

  const studentMap = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );

  const filteredCertificates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return certificates
      .filter((c) => {
        if (studentFilter !== 'all' && c.student_id !== studentFilter) return false;
        if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
        if (!q) return true;
        const stu = studentMap.get(c.student_id);
        return (
          c.title.toLowerCase().includes(q) ||
          c.category.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q) ||
          Boolean(stu?.full_name.toLowerCase().includes(q)) ||
          Boolean(stu?.level.toLowerCase().includes(q))
        );
      })
      .sort(
        (a, b) =>
          (b.issued_date || '').localeCompare(a.issued_date || '') ||
          (b.created_at || '').localeCompare(a.created_at || '')
      );
  }, [certificates, studentFilter, categoryFilter, searchQuery, studentMap]);

  const openAwardModal = (presetStudentId?: string) => {
    setEditingCert(null);
    setFormStudentId(
      presetStudentId || (studentFilter !== 'all' ? studentFilter : activeStudents[0]?.id ?? '')
    );
    setFormTitle('');
    setFormCategory(CERTIFICATE_CATEGORIES[0]);
    setFormDate(getTodayISO());
    setFormDescription('');
    setFormPhotos([]);
    setModalOpen(true);
  };

  const openEditModal = (cert: StudentCertificate) => {
    setEditingCert(cert);
    setFormStudentId(cert.student_id);
    setFormTitle(cert.title);
    setFormCategory(cert.category || CERTIFICATE_CATEGORIES[0]);
    setFormDate(cert.issued_date || getTodayISO());
    setFormDescription(cert.description || '');
    setFormPhotos(normalizeMediaUrls(cert.photo_urls, cert.photo_url));
    setModalOpen(true);
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingPhotos(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files)) {
        const url = await uploadMediaFile(file, 'homework-media');
        if (url) uploaded.push(url);
      }
      if (uploaded.length === 0) {
        toast.error('Could not upload selected photo(s).');
        return;
      }
      setFormPhotos((prev) => Array.from(new Set([...prev, ...uploaded])));
      toast.success(`Uploaded ${uploaded.length} ceremony / certificate photo(s)!`);
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleSaveCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formStudentId || !formTitle.trim()) {
      toast.error('Select a student and enter a certificate title.');
      return;
    }
    setSaving(true);
    try {
      if (editingCert && unlockedCertReqId) {
        const res = await consumeUnlockedEdit({
          requestId: unlockedCertReqId,
          recordType: 'certificate',
          recordId: editingCert.id,
          editPayload: {
            operation: 'update',
            title: formTitle.trim(),
            category: formCategory.trim(),
            description: formDescription.trim(),
            issuedDate: formDate,
          },
        });
        if (!res.ok) {
          toast.error(res.error || 'Could not update unlocked certificate.');
          return;
        }
        setUnlockedCertReqId(null);
        toast.success('Certificate updated & relocked!');
      } else {
        const res = await createCertificate({
          studentId: formStudentId,
          title: formTitle,
          category: formCategory,
          description: formDescription,
          issuedDate: formDate,
          photoUrl: formPhotos[0] ?? null,
          photoUrls: formPhotos,
        });
        if (!res.ok) {
          toast.error(res.error || 'Could not record certificate.');
          return;
        }
        toast.success('Certificate & memory published to Parent & Student portals!');
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  if (!canAchievements) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] mx-auto" />
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">Achievements Restricted</h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            Your Co-Teacher account does not have Awards &amp; Certificates permission.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role="tutor" searchQuery={searchQuery} onSearchChange={setSearchQuery}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4] flex items-center gap-2">
              <Trophy className="h-6 w-6 text-[#D97706]" />
              Achievements, Certificates &amp; Memories
            </h1>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              Record class certificates with ceremony photos for students &amp; parents, and monitor progressive Star ranks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRules((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
            >
              <Info className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
              {showRules ? 'Hide Star Rules' : 'Star & Level Rules'}
            </button>
            <button
              type="button"
              disabled={activeStudents.length === 0}
              onClick={() => openAwardModal()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] disabled:opacity-50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Award Certificate &amp; Photo
            </button>
          </div>
        </div>

        {/* Progressive Star & Level Guide */}
        {showRules && (
          <div className="rounded-2xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/80 dark:bg-[#BE123C]/15 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#1B0D11] dark:text-[#FDF2F4] flex items-center gap-1.5">
                <Trophy className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                Star &amp; Progressive Level System (1 Star = 10 XP)
              </h2>
              <span className="text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF] font-mono-num">
                Lv 1→2: 10 ⭐ · Lv 2→3: 20 ⭐ · Lv 3→4: 30 ⭐ · Lv L→L+1: 10×L ⭐
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {STAR_RULES_GUIDE.map((rule) => (
                <div
                  key={rule.activity}
                  className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-3.5 space-y-1"
                >
                  <p className="text-xs font-bold text-[#1B0D11] dark:text-[#FDF2F4]">{rule.activity}</p>
                  <p className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] font-mono-num">
                    {rule.stars}
                  </p>
                  <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 leading-relaxed">
                    {rule.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Top Star Achievers Leaderboard */}
        {topLeaderboard.length > 0 && (
          <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold flex items-center gap-2 text-[#1B0D11] dark:text-[#FDF2F4]">
                <Star className="h-4 w-4 text-amber-500" />
                Top Star Achievers Leaderboard
              </h2>
              <span className="text-xs text-[#5E454C] dark:text-rose-200/75">
                Progressive levels · Updated live from attendance, homework, quizzes &amp; tests
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {topLeaderboard.map((stu, idx) => {
                const xp = getStudentXpSummary(stu.stars_count);
                const stuCertCount = certificates.filter((c) => c.student_id === stu.id).length;
                return (
                  <SpotlightCard
                    key={stu.id}
                    theme={theme === 'dark' ? 'dark' : 'light'}
                    proximity={70}
                    ambient={false}
                    spotlightColor="rgba(217, 119, 6, 0.14)"
                    className="!p-3.5 !rounded-xl border border-rose-950/15 dark:border-rose-200/15 space-y-2"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono-num">
                      <span className="font-bold text-[#B45309] dark:text-amber-300">
                        #{idx + 1} · Lv {xp.level} {xp.rankTitle}
                      </span>
                      <span className="font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                        {xp.stars} ⭐
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] truncate">
                        {stu.full_name}
                      </p>
                      <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 truncate">
                        {stu.level} · {stuCertCount} cert{stuCertCount === 1 ? '' : 's'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-rose-950/10 dark:bg-rose-200/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#BE123C] dark:bg-[#E11D48]"
                          style={{ width: `${xp.xpPercent}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono-num text-[#5E454C] dark:text-rose-200/75">
                        <span>
                          {xp.starsInLevel}/{xp.starsPerLevel} to Lv {xp.level + 1}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-[#B45309] dark:text-amber-300">
                          <Flame className="h-2.5 w-2.5" />
                          {stu.streak_days}d
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAwardModal(stu.id)}
                      className="w-full rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] py-1.5 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:border-[#BE123C] cursor-pointer"
                    >
                      + Award Certificate
                    </button>
                  </SpotlightCard>
                );
              })}
            </div>
          </div>
        )}

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={studentFilter}
            onChange={(e) => setStudentFilter(e.target.value)}
            className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2 text-xs sm:text-sm font-medium outline-none focus:border-[#BE123C]"
          >
            <option value="all">All Students ({activeStudents.length})</option>
            {activeStudents.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} ({s.level})
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2 text-xs sm:text-sm font-medium outline-none focus:border-[#BE123C]"
          >
            <option value="all">All Categories</option>
            {CERTIFICATE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* Certificates & Memories Gallery */}
        {filteredCertificates.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-12 text-center space-y-3">
            <Trophy className="h-10 w-10 text-[#D97706] mx-auto" />
            <h2 className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
              No Certificates Recorded Yet
            </h2>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75 max-w-md mx-auto">
              Whenever a student wins a prize, tops a test, or receives a certificate in class, record the details and upload their proud celebration photo here!
            </p>
            {activeStudents.length > 0 && (
              <button
                type="button"
                onClick={() => openAwardModal()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Record First Certificate
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredCertificates.map((cert) => {
              const stu = studentMap.get(cert.student_id);
              const photos = normalizeMediaUrls(cert.photo_urls, cert.photo_url);
              const confirmingDelete = confirmDeleteId === cert.id;
              return (
                <div
                  key={cert.id}
                  className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] overflow-hidden shadow-editorial flex flex-col justify-between"
                >
                  <div>
                    {photos.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          setLightbox({
                            images: photos,
                            index: 0,
                            title: `${stu?.full_name ?? 'Student'} — ${cert.title}`,
                          })
                        }
                        className="group relative block w-full h-48 overflow-hidden bg-[#FAF5F5] dark:bg-[#140409] cursor-pointer"
                      >
                        <img
                          src={photos[0]}
                          alt={`${stu?.full_name ?? 'Student'} receiving ${cert.title}`}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-lg bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white">
                          <ZoomIn className="h-3 w-3" />
                          {photos.length > 1 ? `${photos.length} Photos` : 'View Memory'}
                        </span>
                        <span className="absolute top-2.5 left-2.5 rounded-md bg-white/95 dark:bg-[#19050B]/95 border border-rose-950/15 dark:border-rose-200/15 px-2 py-0.5 text-[10px] font-bold text-[#B45309] dark:text-amber-300">
                          {cert.category}
                        </span>
                      </button>
                    ) : (
                      <div className="h-28 bg-gradient-to-br from-[#FFF1F2] to-[#FFFBEB] dark:from-[#BE123C]/20 dark:to-amber-950/30 border-b border-rose-950/15 dark:border-rose-200/10 px-4 flex items-center justify-between">
                        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-sm">
                          <Award className="h-6 w-6" />
                        </div>
                        <span className="text-[11px] font-bold text-[#B45309] dark:text-amber-300">
                          {cert.category}
                        </span>
                      </div>
                    )}

                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5E454C] dark:text-rose-200/75">
                        <span className="font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                          {stu?.full_name ?? 'Student'} {stu ? `(${stu.level})` : ''}
                        </span>
                        <span className="font-mono-num">{cert.issued_date}</span>
                      </div>
                      <h3 className="text-base font-bold text-[#1B0D11] dark:text-[#FDF2F4] leading-snug">
                        {cert.title}
                      </h3>
                      {cert.description && (
                        <p className="text-xs text-[#5E454C] dark:text-rose-200/75 whitespace-pre-wrap leading-relaxed">
                          {cert.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-rose-950/10 dark:border-rose-200/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-[#FAF5F5] dark:bg-[#140409]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeTuition && stu && (
                        <button
                          type="button"
                          onClick={() => {
                            const file = downloadStudentCertificatePDF({
                              tuition: activeTuition,
                              student: stu,
                              certificate: cert,
                            });
                            toast.success(`Downloaded ${file}`);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-2.5 py-1.5 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-rose-100 cursor-pointer"
                        >
                          <FileDown className="h-3 w-3" /> Certificate PDF
                        </button>
                      )}
                      {activeTuition && stu && (
                        <button
                          type="button"
                          onClick={() =>
                            sendWhatsAppNotification({
                              tuition: activeTuition,
                              recipientPhone: stu.parent_phone,
                              fallbackStudentPhone: stu.student_phone,
                              type: 'certificate_awarded',
                              data: {
                                studentName: stu.full_name,
                                level: stu.level,
                                certificateTitle: cert.title,
                                certificateCategory: cert.category,
                                certificateDescription: cert.description,
                                issuedDate: cert.issued_date,
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] hover:bg-[#16A34A] px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <WhatsAppIcon className="h-3 w-3" /> Congratulate
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(() => {
                        const certUnlock = correctionRequests.find(
                          (r) =>
                            r.record_type === 'certificate' &&
                            r.record_id === cert.id &&
                            r.status === 'approved'
                        );
                        const certPending = correctionRequests.find(
                          (r) =>
                            r.record_type === 'certificate' &&
                            r.record_id === cert.id &&
                            r.status === 'pending'
                        );
                        if (certUnlock) {
                          return (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setUnlockedCertReqId(certUnlock.id);
                                  openEditModal(cert);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                <Edit2 className="h-3 w-3" /> Admin Unlocked · Edit
                              </button>
                              <DeleteHoldButton
                                solid
                                size="xs"
                                label="Hold to Delete"
                                doneLabel="Deleted"
                                onConfirmDelete={async () => {
                                  const res = await consumeUnlockedEdit({
                                    requestId: certUnlock.id,
                                    recordType: 'certificate',
                                    recordId: cert.id,
                                    editPayload: { operation: 'delete' },
                                  });
                                  if (!res.ok) toast.error(res.error || 'Could not delete certificate.');
                                  else toast.success('Unlocked certificate removed!');
                                }}
                              />
                            </>
                          );
                        }
                        if (certPending) {
                          return (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] dark:bg-[#BE123C]/20 dark:border-rose-300/20 px-2.5 py-1 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                              Pending Admin Approval
                            </span>
                          );
                        }
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              setCertCorrectionTarget(cert);
                              setCertCorrectionOp('update');
                              setCertNewTitle(cert.title);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 px-2.5 py-1 text-[11px] font-semibold text-[#B45309] dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                          >
                            Request Admin Edit
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Award / Edit Certificate Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        drawer
        title={editingCert ? 'Edit Certificate & Memory' : 'Award Certificate & Memory Photo'}
        subtitle="Visible to both Parent & Student portals along with downloadable Certificate PDF."
      >
        <form onSubmit={handleSaveCertificate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Student *</label>
            <select
              required
              value={formStudentId}
              onChange={(e) => setFormStudentId(e.target.value)}
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
            >
              {activeStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.full_name} ({s.level} · {s.student_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Certificate Title *</label>
            <input
              type="text"
              required
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g. 1st Rank — Mathematics Pre-Board"
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {TITLE_SUGGESTIONS.map((sugg) => (
                <button
                  key={sugg}
                  type="button"
                  onClick={() => setFormTitle(sugg)}
                  className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] px-2 py-0.5 text-[11px] font-medium text-[#5E454C] dark:text-rose-200/80 hover:border-[#BE123C] hover:text-[#BE123C] cursor-pointer"
                >
                  + {sugg}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Category *</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
              >
                {CERTIFICATE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Date Presented *</label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num outline-none focus:border-[#BE123C]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              Details / Appreciation Message
            </label>
            <textarea
              rows={3}
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              placeholder="Write why the student received this certificate or a proud class memory..."
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold">
              Ceremony / Student Photo(s) (Optional — makes a lasting memory!)
            </label>
            <label className="inline-flex items-center gap-2 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3.5 py-2 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] cursor-pointer hover:bg-rose-100">
              {uploadingPhotos ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading compressed photo...
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" /> Upload Ceremony / Certificate Photo(s)
                </>
              )}
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={uploadingPhotos}
                onChange={(e) => void handlePhotoUpload(e.target.files)}
                className="hidden"
              />
            </label>

            {formPhotos.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {formPhotos.map((src, idx) => (
                  <div
                    key={`${src}-${idx}`}
                    className="relative h-20 w-24 rounded-xl overflow-hidden border border-rose-950/15 dark:border-rose-200/15"
                  >
                    <img src={src} alt={`Ceremony ${idx + 1}`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setFormPhotos((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove photo"
                      className="absolute top-1 right-1 rounded-full bg-black/75 p-1 text-white hover:bg-rose-600 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || uploadingPhotos}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            {saving
              ? 'Saving...'
              : editingCert
                ? 'Save Changes'
                : 'Publish Certificate & Memory'}
          </button>
        </form>
      </Modal>

      <ImageLightboxModal
        open={Boolean(lightbox)}
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? 0}
        title={lightbox?.title}
        onClose={() => setLightbox(null)}
      />

      <CorrectionRequestModal
        open={Boolean(certCorrectionTarget && activeTuition)}
        onClose={() => setCertCorrectionTarget(null)}
        title="Request Certificate Edit / Removal"
        summaryText={
          certCorrectionTarget
            ? `Certificate "${certCorrectionTarget.title}" has already been awarded and logged to student Stars. Only Super Admin can edit or remove issued awards.`
            : ''
        }
        onSubmitReason={async (reason) => {
          if (!certCorrectionTarget || !activeTuition) {
            return { ok: false, error: 'Missing certificate target.' };
          }
          const stu = students.find((s) => s.id === certCorrectionTarget.student_id);
          return submitCorrectionRequest({
            tuitionId: activeTuition.id,
            recordType: 'certificate',
            recordId: certCorrectionTarget.id,
            studentId: certCorrectionTarget.student_id,
            studentName: stu?.full_name || 'Student',
            summaryTitle: `${certCorrectionOp === 'delete' ? 'Remove' : 'Update'} Award: ${certCorrectionTarget.title}`,
            currentValue: {
              title: certCorrectionTarget.title,
              category: certCorrectionTarget.category,
            },
            requestedValue:
              certCorrectionOp === 'delete'
                ? { operation: 'delete' }
                : { operation: 'update', title: certNewTitle.trim() || certCorrectionTarget.title },
            reason,
            requestedByRole: 'tutor',
            requestedByName: currentUser?.full_name || 'Tutor',
            requestedById: currentUser?.id ?? null,
          });
        }}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Requested Admin Action *</label>
            <select
              value={certCorrectionOp}
              onChange={(e) => setCertCorrectionOp(e.target.value as 'delete' | 'update')}
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold outline-none"
            >
              <option value="delete">Remove Erroneous Certificate</option>
              <option value="update">Rename Certificate Title</option>
            </select>
          </div>
          {certCorrectionOp === 'update' && (
            <div>
              <label className="block text-xs font-semibold mb-1">Corrected Certificate Title</label>
              <input
                type="text"
                value={certNewTitle}
                onChange={(e) => setCertNewTitle(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none"
              />
            </div>
          )}
        </div>
      </CorrectionRequestModal>
    </DashboardShell>
  );
}
