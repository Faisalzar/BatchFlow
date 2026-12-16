'use client';

import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Lock,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
  Edit2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { ImageLightboxModal } from '@/components/ui/ImageLightboxModal';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { StudyMaterial, StudyMaterialCategory } from '@/types/database';

const MATERIAL_CATEGORIES: Array<{
  value: StudyMaterialCategory;
  label: string;
  badgeClass: string;
}> = [
  { value: 'notes', label: 'Chapter Notes', badgeClass: 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]' },
  { value: 'formula_sheet', label: 'Formula Sheet', badgeClass: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]' },
  { value: 'pyq', label: 'Past Papers (PYQs)', badgeClass: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]' },
  { value: 'worksheet', label: 'DPP / Worksheet', badgeClass: 'bg-zinc-100 text-[#09090B] border-[#E4E4E7]' },
  { value: 'link', label: 'Video / Drive Link', badgeClass: 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]' },
];

function isPdfUrl(url: string): boolean {
  return /^data:application\/pdf/i.test(url) || /\.pdf(\?|$)/i.test(url);
}

export default function TutorMaterialsVaultPage() {
  const {
    activeTuition,
    studyMaterials,
    canAccess,
    createStudyMaterial,
    updateStudyMaterial,
    toggleStudyMaterialPin,
    deleteStudyMaterial,
    uploadMediaFile,
  } = useClassora();

  const canManageMaterials = canAccess('materials');

  const [searchQuery, setSearchQuery] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | StudyMaterialCategory>('all');
  const [levelFilter, setLevelFilter] = useState('All');
  const [subjectFilter, setSubjectFilter] = useState('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMat, setEditingMat] = useState<StudyMaterial | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [level, setLevel] = useState('All Levels');
  const [category, setCategory] = useState<StudyMaterialCategory>('notes');
  const [fileUrls, setFileUrls] = useState<string[]>([]);
  const [externalUrl, setExternalUrl] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
    title: string;
  } | null>(null);

  const levelsList = useMemo(
    () => ['All Levels', ...(activeTuition?.levels_offered ?? [])],
    [activeTuition?.levels_offered]
  );

  const subjectsList = useMemo(() => {
    const base = new Set<string>(activeTuition?.subjects ?? []);
    studyMaterials.forEach((m) => {
      if (m.subject) base.add(m.subject);
    });
    return ['All', ...Array.from(base)];
  }, [activeTuition?.subjects, studyMaterials]);

  const filteredMaterials = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return studyMaterials
      .filter((m) => {
        if (catFilter !== 'all' && m.category !== catFilter) return false;
        if (levelFilter !== 'All' && m.level !== levelFilter) return false;
        if (subjectFilter !== 'All' && m.subject !== subjectFilter) return false;
        if (q) {
          return (
            m.title.toLowerCase().includes(q) ||
            m.subject.toLowerCase().includes(q) ||
            m.level.toLowerCase().includes(q) ||
            m.description.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        return b.created_at.localeCompare(a.created_at);
      });
  }, [studyMaterials, catFilter, levelFilter, subjectFilter, searchQuery]);

  const openCreateModal = () => {
    setEditingMat(null);
    setTitle('');
    setDescription('');
    setSubject(activeTuition?.subjects[0] ?? 'Mathematics');
    setLevel('All Levels');
    setCategory('notes');
    setFileUrls([]);
    setExternalUrl('');
    setIsPinned(false);
    setModalOpen(true);
  };

  const openEditModal = (mat: StudyMaterial) => {
    setEditingMat(mat);
    setTitle(mat.title);
    setDescription(mat.description);
    setSubject(mat.subject);
    setLevel(mat.level);
    setCategory(mat.category);
    setFileUrls(mat.file_urls ?? []);
    setExternalUrl(mat.external_url ?? '');
    setIsPinned(mat.is_pinned);
    setModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setUploading(true);
    try {
      const results = await Promise.all(files.map((f) => uploadMediaFile(f, 'homework-media')));
      const valid = results.filter((u): u is string => Boolean(u));
      if (valid.length > 0) {
        setFileUrls((prev) => [...prev, ...valid]);
        toast.success(`Uploaded ${valid.length} file${valid.length > 1 ? 's' : ''}!`);
      }
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Please enter a title for the study material.');
      return;
    }
    setSaving(true);
    if (editingMat) {
      const res = await updateStudyMaterial(editingMat.id, {
        title,
        description,
        subject,
        level,
        category,
        fileUrls,
        externalUrl,
        isPinned,
      });
      setSaving(false);
      if (!res.ok) {
        toast.error(res.error || 'Could not update resource.');
        return;
      }
      toast.success('Updated resource in Notes Vault!');
      setModalOpen(false);
      return;
    }

    const res = await createStudyMaterial({
      title,
      description,
      subject,
      level,
      category,
      fileUrls,
      externalUrl,
      isPinned,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not save study material.');
      return;
    }
    toast.success('Added to Permanent Notes Vault!');
    setModalOpen(false);
  };

  if (!canManageMaterials) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] mx-auto" />
          <h1 className="text-xl font-bold text-[#09090B] dark:text-white">Notes Vault Restricted</h1>
          <p className="text-sm text-[#52525B] dark:text-zinc-400">
            Your Co-Teacher account does not have Notes &amp; PYQ Vault permission.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role="tutor" searchQuery={searchQuery} onSearchChange={setSearchQuery}>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
              Permanent Notes &amp; PYQ Vault
            </h1>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
              Upload chapter notes, formula sheets, worksheets, and board PYQs once — every student in that level can access them anytime before exams.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer w-fit"
          >
            <Plus className="h-4 w-4" /> Add Study Material
          </button>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4">
            <p className="text-xs text-[#52525B] dark:text-zinc-400">Total Materials</p>
            <p className="font-mono-num text-2xl font-bold mt-1">{studyMaterials.length}</p>
          </div>
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4">
            <p className="text-xs text-[#52525B] dark:text-zinc-400">Formula Sheets</p>
            <p className="font-mono-num text-2xl font-bold mt-1 text-[#059669]">
              {studyMaterials.filter((m) => m.category === 'formula_sheet').length}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4">
            <p className="text-xs text-[#52525B] dark:text-zinc-400">Past Papers (PYQs)</p>
            <p className="font-mono-num text-2xl font-bold mt-1 text-[#B45309]">
              {studyMaterials.filter((m) => m.category === 'pyq').length}
            </p>
          </div>
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4">
            <p className="text-xs text-[#52525B] dark:text-zinc-400">Pinned Key Notes</p>
            <p className="font-mono-num text-2xl font-bold mt-1 text-[#1D4ED8]">
              {studyMaterials.filter((m) => m.is_pinned).length}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 space-y-3 shadow-editorial">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                catFilter === 'all'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'bg-[#F9F9FB] dark:bg-zinc-900 text-[#52525B] dark:text-zinc-300'
              }`}
            >
              All Categories
            </button>
            {MATERIAL_CATEGORIES.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setCatFilter(c.value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  catFilter === c.value
                    ? 'bg-[#1D4ED8] text-white'
                    : 'bg-[#F9F9FB] dark:bg-zinc-900 text-[#52525B] dark:text-zinc-300'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2">
              <Search className="h-4 w-4 text-zinc-400" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, formulas, PYQs..."
                className="w-full bg-transparent text-xs outline-none"
              />
            </div>

            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs font-semibold outline-none"
            >
              <option value="All">All Batches &amp; Levels</option>
              {levelsList.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs font-semibold outline-none"
            >
              {subjectsList.map((sub) => (
                <option key={sub} value={sub}>
                  {sub === 'All' ? 'All Subjects' : sub}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Material Cards */}
        {filteredMaterials.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-12 text-center space-y-3">
            <FolderOpen className="h-10 w-10 text-[#1D4ED8] mx-auto" />
            <h2 className="text-lg font-bold text-[#09090B] dark:text-white">
              Your Study Material Vault is Empty
            </h2>
            <p className="text-sm text-[#52525B] dark:text-zinc-400 max-w-md mx-auto">
              Upload revision formula sheets, board PYQ PDFs, handwritten note photos, or reference links so students can revise anytime.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" /> Upload First Note
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredMaterials.map((mat) => {
              const catMeta =
                MATERIAL_CATEGORIES.find((c) => c.value === mat.category) ?? MATERIAL_CATEGORIES[0];
              const imageUrls = (mat.file_urls ?? []).filter((u) => !isPdfUrl(u));
              const pdfUrls = (mat.file_urls ?? []).filter((u) => isPdfUrl(u));

              return (
                <div
                  key={mat.id}
                  className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-5 space-y-3 shadow-editorial flex flex-col justify-between"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                        <span className="rounded-full bg-[#F9F9FB] dark:bg-zinc-800 border border-[#E4E4E7] dark:border-white/10 px-2.5 py-0.5 text-[10px] font-semibold">
                          {mat.level}
                        </span>
                        <span className="rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-2.5 py-0.5 text-[10px] font-semibold text-[#0369A1] dark:text-sky-300">
                          {mat.subject}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void toggleStudyMaterialPin(mat.id)}
                        title={mat.is_pinned ? 'Unpin' : 'Pin to top'}
                        className={`rounded-lg p-1.5 cursor-pointer ${
                          mat.is_pinned
                            ? 'bg-[#FFFBEB] text-[#B45309]'
                            : 'text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {mat.is_pinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}
                      </button>
                    </div>

                    <h3 className="font-bold text-base text-[#09090B] dark:text-white">
                      {mat.title}
                    </h3>
                    {mat.description && (
                      <p className="text-xs text-[#52525B] dark:text-zinc-400 leading-relaxed">
                        {mat.description}
                      </p>
                    )}

                    {/* Attached Image Thumbnails */}
                    {imageUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {imageUrls.map((url, idx) => (
                          <button
                            key={`${mat.id}-img-${idx}`}
                            type="button"
                            onClick={() =>
                              setLightbox({
                                images: imageUrls,
                                index: idx,
                                title: mat.title,
                              })
                            }
                            className="group relative h-16 w-16 overflow-hidden rounded-xl border border-[#E4E4E7] dark:border-white/10 cursor-pointer"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                            <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity">
                              <ZoomIn className="h-4 w-4" />
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Attached PDFs & External Link */}
                    {(pdfUrls.length > 0 || mat.external_url) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {pdfUrls.map((pdfUrl, idx) => (
                          <a
                            key={`${mat.id}-pdf-${idx}`}
                            href={pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            download={`Material_${idx + 1}.pdf`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] dark:bg-rose-950/40 dark:border-rose-800 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-rose-300"
                          >
                            <FileText className="h-3.5 w-3.5" /> Open PDF {pdfUrls.length > 1 ? `#${idx + 1}` : ''}
                          </a>
                        ))}
                        {mat.external_url && (
                          <a
                            href={mat.external_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] dark:bg-sky-950/50 dark:border-sky-800 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> Open Link
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-zinc-100 dark:border-white/[0.06]">
                    <span className="text-[11px] font-mono-num text-[#52525B]">
                      {mat.created_at.slice(0, 10)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {activeTuition && (
                        <button
                          type="button"
                          onClick={() =>
                            sendWhatsAppNotification({
                              tuition: activeTuition,
                              type: 'study_material',
                              data: {
                                studentName: '',
                                level: mat.level,
                                subject: mat.subject,
                                materialTitle: mat.title,
                                materialCategory: catMeta.label,
                                materialUrl:
                                  mat.external_url ||
                                  (typeof window !== 'undefined'
                                    ? `${window.location.origin}/parent/resources`
                                    : undefined),
                              },
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] hover:bg-[#16A34A] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                        >
                          <WhatsAppIcon className="h-3 w-3" /> Share
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEditModal(mat)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] dark:border-white/10 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <Edit2 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await deleteStudyMaterial(mat.id);
                          if (r.ok) toast.info('Removed from Notes Vault.');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-1.5 text-xs font-semibold text-[#BE123C] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit Study Material Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingMat ? 'Edit Study Material' : 'Add to Permanent Notes Vault'}
        subtitle="Upload PDFs, handwritten note photos, formula sheets, PYQs, or study links"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-[#52525B]">Resource Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., 12th Physics Electrostatics Formula Sheet"
              className="mt-1 w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#52525B]">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as StudyMaterialCategory)}
                className="mt-1 w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {MATERIAL_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#52525B]">Batch / Level</label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {levelsList.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#52525B]">Subject *</label>
              <input
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Physics / Maths"
                className="mt-1 w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#52525B]">Notes / Instructions</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Important formulas for unit test & board revision..."
              className="mt-1 w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-[#52525B] flex items-center gap-1">
              <Link2 className="h-3.5 w-3.5" /> External Video / Drive Link (Optional)
            </label>
            <input
              type="url"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="https://drive.google.com/... or https://youtu.be/..."
              className="mt-1 w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
            />
          </div>

          <div className="rounded-xl border border-dashed border-[#E4E4E7] dark:border-white/15 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#52525B] flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5 text-[#1D4ED8]" /> Upload PDFs or Page Photos (Multiple allowed)
              </span>
              <label className="inline-flex items-center gap-1.5 rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                {uploading ? 'Uploading...' : 'Choose Files'}
                <input
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  disabled={uploading}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {fileUrls.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {fileUrls.map((u, idx) => (
                  <div
                    key={`draft-file-${idx}`}
                    className="relative flex items-center gap-1.5 rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs"
                  >
                    <span className="font-mono-num">
                      {isPdfUrl(u) ? `PDF #${idx + 1}` : `Page #${idx + 1}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFileUrls((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-[#BE123C] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded accent-[#1D4ED8]"
            />
            Pin this material to the top of students&apos; Notes Vault
          </label>

          <button
            type="submit"
            disabled={saving || uploading}
            className="w-full rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Saving...' : editingMat ? 'Update Study Material' : 'Publish to Notes Vault'}
          </button>
        </form>
      </Modal>

      <ImageLightboxModal
        open={Boolean(lightbox)}
        onClose={() => setLightbox(null)}
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? 0}
        title={lightbox?.title ?? 'Study Material'}
      />
    </DashboardShell>
  );
}
