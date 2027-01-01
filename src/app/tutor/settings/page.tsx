'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Banknote,
  CheckCircle2,
  ExternalLink,
  Lock,
  Plus,
  Save,
  Smartphone,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { ChangePasswordCard } from '@/components/settings/ChangePasswordCard';
import { StaffManagementCard } from '@/components/tutor/StaffManagementCard';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { isValidUpiId } from '@/lib/upi';
import { isPrimaryTuitionOwner } from '@/lib/staff-permissions';
import { buildUpiPayLink } from '@/lib/upi';
import { Inquiry, InquiryStatus } from '@/types/database';

export default function TutorSettingsPage() {
  const {
    currentUser,
    activeTuition,
    inquiries,
    canAccess,
    updateTuitionSettings,
    updateInquiryStatus,
    convertInquiryToStudent,
    uploadMediaFile,
  } = useClassora();

  const canManageSettings =
    isPrimaryTuitionOwner(currentUser, activeTuition) || canAccess('settings');

  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [timingsText, setTimingsText] = useState('');
  const [logoUrl, setLogoUrl] = useState('');

  const [levelsOffered, setLevelsOffered] = useState<string[]>([]);
  const [newLevel, setNewLevel] = useState('');
  const [sessionsOffered, setSessionsOffered] = useState<string[]>([]);
  const [newSession, setNewSession] = useState('');
  const [subjects, setSubjects] = useState<string[]>([]);
  const [newSubject, setNewSubject] = useState('');

  const [acceptsCash, setAcceptsCash] = useState(true);
  const [acceptsUpi, setAcceptsUpi] = useState(true);
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [upiQrUrl, setUpiQrUrl] = useState('');
  const [whatsappMode, setWhatsappMode] = useState<'free_wame' | 'paid_api'>('free_wame');

  const [leadToConvert, setLeadToConvert] = useState<Inquiry | null>(null);
  const [leadFee, setLeadFee] = useState('1500');

  useEffect(() => {
    if (!activeTuition) return;
    setName(activeTuition.name);
    setTagline(activeTuition.tagline);
    setAddress(activeTuition.address);
    setPhone(activeTuition.phone);
    setTimingsText(activeTuition.timings_text);
    setLogoUrl(activeTuition.logo_url);
    setLevelsOffered(activeTuition.levels_offered);
    setSessionsOffered(activeTuition.sessions_offered);
    setSubjects(activeTuition.subjects);
    setAcceptsCash(activeTuition.accepts_cash);
    setAcceptsUpi(activeTuition.accepts_upi);
    setUpiId(activeTuition.upi_id);
    setUpiPayeeName(activeTuition.upi_payee_name);
    setUpiQrUrl(activeTuition.upi_qr_url);
    setWhatsappMode(activeTuition.whatsapp_mode);
  }, [activeTuition]);

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    const phoneErr = getMobilePhoneError(phone, {
      required: true,
      label: 'Contact phone',
    });
    if (phoneErr) {
      toast.error(phoneErr);
      return;
    }
    if (!levelsOffered.length || !sessionsOffered.length) {
      toast.error('Keep at least one Level/Course and one Session.');
      return;
    }
    if (upiId.trim() && !isValidUpiId(upiId)) {
      toast.error('Enter a valid UPI ID (e.g., brightminds@okaxis or 9876543210@ybl).');
      return;
    }
    await updateTuitionSettings({
      name: name.trim(),
      tagline: tagline.trim(),
      address: address.trim(),
      phone: phone.trim(),
      timings_text: timingsText.trim(),
      logo_url: logoUrl,
      levels_offered: levelsOffered,
      sessions_offered: sessionsOffered,
      subjects,
      accepts_cash: acceptsCash,
      accepts_upi: acceptsUpi,
      upi_id: upiId.trim(),
      upi_payee_name: upiPayeeName.trim(),
      upi_qr_url: upiQrUrl,
      whatsapp_mode: whatsappMode,
    });
    toast.success('BatchFlow workspace settings updated!');
  };

  const handleAddLevel = async () => {
    const clean = newLevel.trim();
    if (!clean) return;
    const next = levelsOffered.includes(clean) ? levelsOffered : [...levelsOffered, clean];
    setLevelsOffered(next);
    setNewLevel('');
    await updateTuitionSettings({ levels_offered: next });
    toast.success(`Added "${clean}" — now live across Students, Attendance, Homework & Mini-Site!`);
  };

  const handleRemoveLevel = async (lvl: string) => {
    if (levelsOffered.length <= 1) {
      toast.error('Keep at least one level.');
      return;
    }
    const next = levelsOffered.filter((x) => x !== lvl);
    setLevelsOffered(next);
    await updateTuitionSettings({ levels_offered: next });
  };

  const handleAddSession = async () => {
    const clean = newSession.trim();
    if (!clean) return;
    const next = sessionsOffered.includes(clean) ? sessionsOffered : [...sessionsOffered, clean];
    setSessionsOffered(next);
    setNewSession('');
    await updateTuitionSettings({ sessions_offered: next });
    toast.success(`Session "${clean}" added!`);
  };

  const handleUploadAsset = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'logo' | 'qr'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await uploadMediaFile(file, 'tuition-assets');
    if (url) {
      if (target === 'logo') setLogoUrl(url);
      else setUpiQrUrl(url);
      toast.success(target === 'logo' ? 'Logo uploaded!' : 'UPI QR image uploaded!');
    }
  };

  const previewUpiUri = upiId.trim()
    ? buildUpiPayLink({
        upiId,
        payeeName: upiPayeeName || name || 'BatchFlow Tuition',
        amount: 1000,
        note: 'Tuition Fee',
      })
    : '';

  if (!canManageSettings) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] mx-auto" />
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">Settings Access Restricted</h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            Class UPI setup, levels, and admission leads can only be accessed by the Primary Tuition Owner or authorized admins.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role="tutor">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              Class Setup, Custom Levels, UPI/Cash &amp; Leads
            </h1>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              Expand standards/courses anytime, configure Cash + UPI payments, and convert website inquiries.
            </p>
          </div>
          {activeTuition && (
            <Link
              href={`/t/${activeTuition.slug}`}
              target="_blank"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-4 py-2 text-xs sm:text-sm font-semibold text-[#BE123C] dark:text-[#FDA4AF]"
            >
              <ExternalLink className="h-4 w-4" />
              Open Public Mini-Site (/t/{activeTuition.slug})
            </Link>
          )}
        </div>

        <form onSubmit={handleSaveAll} className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-4 shadow-editorial">
              <h2 className="text-base font-semibold">Class Branding &amp; Mini-Website Info</h2>

              <div className="flex items-center gap-4">
                {logoUrl ? (
                  <img src={logoUrl} alt="Logo" className="h-14 w-14 rounded-2xl object-cover border" />
                ) : (
                  <div className="h-14 w-14 rounded-2xl bg-[#19050B] dark:bg-[#BE123C] flex items-center justify-center text-white font-bold text-lg">
                    {name.slice(0, 2).toUpperCase() || 'BF'}
                  </div>
                )}
                <label className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3.5 py-2 text-xs font-semibold cursor-pointer hover:bg-[#FFF1F2] dark:hover:bg-[#260912]">
                  <Upload className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                  <span>Upload Class Logo</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleUploadAsset(e, 'logo')}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tuition / Institute Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Contact Phone (10 digits) *</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    required
                    value={phone}
                    onChange={(e) => setPhone(sanitizePhoneInput(e.target.value))}
                    placeholder="10-digit WhatsApp / mobile"
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num outline-none focus:border-[#BE123C]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Tagline</label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">Address / Locality</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Timings Display Text</label>
                  <input
                    type="text"
                    value={timingsText}
                    onChange={(e) => setTimingsText(e.target.value)}
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-4 shadow-editorial">
              <div>
                <h2 className="text-base font-semibold">
                  Levels, Standards &amp; Courses Offered ({levelsOffered.length})
                </h2>
                <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                  Changes sync live to Add Student, Attendance Filters, Homework Targeting &amp; Public Mini-Site.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {levelsOffered.map((lvl) => (
                  <span
                    key={lvl}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-2.5 py-1 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]"
                  >
                    {lvl}
                    <button
                      type="button"
                      onClick={() => handleRemoveLevel(lvl)}
                      className="hover:text-[#9F1239] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newLevel}
                  onChange={(e) => setNewLevel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddLevel();
                    }
                  }}
                  placeholder="Add new level e.g. 11th Arts, Spoken English, TY BSc..."
                  className="flex-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm outline-none focus:border-[#BE123C]"
                />
                <button
                  type="button"
                  onClick={handleAddLevel}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Add Level
                </button>
              </div>

              <div className="pt-3 border-t border-rose-950/10 dark:border-rose-200/10 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75">
                  Batch Sessions ({sessionsOffered.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {sessionsOffered.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#FAF5F5] dark:bg-[#260912] px-3 py-1 text-xs font-semibold"
                    >
                      {s}
                      {sessionsOffered.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setSessionsOffered(sessionsOffered.filter((x) => x !== s))}
                          className="hover:text-[#BE123C] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSession}
                    onChange={(e) => setNewSession(e.target.value)}
                    placeholder="Add session e.g. Afternoon or Weekend Batch"
                    className="flex-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C]"
                  />
                  <button
                    type="button"
                    onClick={handleAddSession}
                    className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3.5 py-2 text-xs font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
                  >
                    + Add Session
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-rose-950/10 dark:border-rose-200/10 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75">
                  Subjects ({subjects.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {subjects.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#FAF5F5] dark:bg-[#260912] px-2.5 py-1 text-xs"
                    >
                      {s}
                      <button
                        type="button"
                        onClick={() => setSubjects(subjects.filter((x) => x !== s))}
                        className="hover:text-[#BE123C] cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSubject}
                    onChange={(e) => setNewSubject(e.target.value)}
                    placeholder="Add subject..."
                    className="flex-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = newSubject.trim();
                      if (clean && !subjects.includes(clean)) {
                        setSubjects([...subjects, clean]);
                        setNewSubject('');
                      }
                    }}
                    className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3.5 py-2 text-xs font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
                  >
                    + Add Subject
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-4 shadow-editorial">
              <h2 className="text-base font-semibold">Payment Setup (Direct UPI &amp; Cash)</h2>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setAcceptsCash(!acceptsCash)}
                  className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold cursor-pointer ${
                    acceptsCash
                      ? 'border-[#FDE68A] bg-[#FFFBEB] dark:bg-amber-950/40 text-[#B45309] dark:text-amber-300'
                      : 'border-rose-950/15 dark:border-rose-200/15 opacity-60'
                  }`}
                >
                  <Banknote className="h-4 w-4" />
                  Cash {acceptsCash ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setAcceptsUpi(!acceptsUpi)}
                  className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-semibold cursor-pointer ${
                    acceptsUpi
                      ? 'border-[#FECDD3] bg-[#FFF1F2] dark:border-rose-300/20 dark:bg-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF]'
                      : 'border-rose-950/15 dark:border-rose-200/15 opacity-60'
                  }`}
                >
                  <Smartphone className="h-4 w-4" />
                  UPI {acceptsUpi ? 'ON' : 'OFF'}
                </button>
              </div>

              {acceptsUpi && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">UPI ID</label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="yourname@okaxis"
                      className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num outline-none focus:border-[#BE123C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Payee Name</label>
                    <input
                      type="text"
                      value={upiPayeeName}
                      onChange={(e) => setUpiPayeeName(e.target.value)}
                      className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3">
                    <div>
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-1.5 text-xs font-semibold cursor-pointer">
                        <Upload className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" />
                        Upload Static QR
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleUploadAsset(e, 'qr')}
                          className="hidden"
                        />
                      </label>
                      <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-1">
                        Dynamic QR auto-generated from UPI ID
                      </p>
                    </div>
                    {previewUpiUri ? (
                      <div className="bg-white p-1.5 rounded-lg border">
                        <QRCodeSVG value={previewUpiUri} size={68} />
                      </div>
                    ) : upiQrUrl ? (
                      <img src={upiQrUrl} alt="Static QR" loading="lazy" decoding="async" className="h-16 w-16 rounded-lg object-cover border" />
                    ) : null}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-rose-950/10 dark:border-rose-200/10 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#5E454C] dark:text-rose-200/75 flex items-center gap-1.5">
                  <WhatsAppIcon className="h-3.5 w-3.5 text-[#25D366]" /> WhatsApp Notification Mode
                </h3>
                <div className="space-y-2 text-xs">
                  <label className="flex items-center justify-between rounded-xl border border-[#A7F3D0] dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/30 p-3 cursor-pointer">
                    <div>
                      <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                        Free Manual Click-to-Chat (Active)
                      </p>
                      <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">₹0 cost via wa.me formatted templates</p>
                    </div>
                    <input
                      type="radio"
                      checked={whatsappMode === 'free_wame'}
                      onChange={() => setWhatsappMode('free_wame')}
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-xl border border-rose-950/15 dark:border-rose-200/15 p-3 opacity-80 cursor-pointer">
                    <div>
                      <p className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                        Automated WhatsApp Business API
                      </p>
                      <p className="text-[11px] text-[#BE123C] dark:text-[#FDA4AF] font-semibold">Pro Upgrade — Coming Soon</p>
                    </div>
                    <input
                      type="radio"
                      checked={whatsappMode === 'paid_api'}
                      onChange={() => {
                        setWhatsappMode('paid_api');
                        toast.info('Pro WABA webhook hook selected (falls back to free click-to-chat until API key is connected).');
                      }}
                    />
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-3 text-sm font-semibold text-white shadow cursor-pointer"
              >
                <Save className="h-4 w-4" />
                Save All Class Settings
              </button>
            </div>
          </div>
        </form>

        {/* Co-Teachers & Assistant Accounts (Owner Only) */}
        <StaffManagementCard />

        {/* Account Security & Change Password */}
        <ChangePasswordCard />

        {/* Leads */}
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 shadow-editorial space-y-4">
          <div>
            <h2 className="text-lg font-semibold">Admission Inquiries ({inquiries.length})</h2>
            <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
              Leads submitted directly from your public mini-site <code className="font-mono-num">/t/{activeTuition?.slug}</code>
            </p>
          </div>

          {inquiries.length === 0 ? (
            <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-4">No admission inquiries yet.</p>
          ) : (
            <div className="space-y-3">
              {inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-base">{inq.student_name}</span>
                      <span className="rounded-lg bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2 py-0.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                        {inq.level}
                      </span>
                      <span className="rounded-lg bg-[#FAF5F5] dark:bg-[#260912] px-2 py-0.5 text-xs">
                        {inq.preferred_slot}
                      </span>
                    </div>
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/80">
                      Contact: <strong>{inq.contact_name}</strong> ·{' '}
                      <span className="font-mono-num">{inq.phone}</span>
                    </p>
                    {inq.message && <p className="text-xs text-[#5E454C] dark:text-rose-200/75 italic">&ldquo;{inq.message}&rdquo;</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={inq.status}
                      onChange={(e) => updateInquiryStatus(inq.id, e.target.value as InquiryStatus)}
                      className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-1.5 text-xs font-semibold outline-none"
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="enrolled">Enrolled</option>
                    </select>

                    {inq.status !== 'enrolled' && (
                      <button
                        type="button"
                        onClick={() => {
                          setLeadToConvert(inq);
                          setLeadFee('1500');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Convert to Student
                      </button>
                    )}
                    {inq.status === 'enrolled' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#059669]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Enrolled
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(leadToConvert)}
        onClose={() => setLeadToConvert(null)}
        title={`Enroll ${leadToConvert?.student_name ?? ''}`}
        subtitle={`Level: ${leadToConvert?.level ?? ''} · Parent: ${leadToConvert?.contact_name ?? ''}`}
        maxWidthClass="max-w-sm"
      >
        {leadToConvert && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const stu = await convertInquiryToStudent(leadToConvert, Number(leadFee) || 0);
              if (stu) {
                toast.success(`Converted ${stu.full_name} (${stu.student_code}) to active student!`);
              }
              setLeadToConvert(null);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-semibold mb-1">Monthly Tuition Fee (₹)</label>
              <input
                type="number"
                required
                min={0}
                value={leadFee}
                onChange={(e) => setLeadFee(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num outline-none focus:border-[#BE123C]"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#059669] py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              Confirm &amp; Enroll Student
            </button>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
