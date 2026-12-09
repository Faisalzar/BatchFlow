'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Check,
  CheckCircle2,
  Plus,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { ClassoraLogo } from '@/components/brand/Logo';
import { ThemeToggle } from '@/components/providers/ThemeProvider';
import { DotGrid, Magnet } from '@/components/reactbits';
import { useClassora } from '@/lib/data-provider';
import { buildUpiPayLink } from '@/lib/upi';
import { generateInviteCode, slugify } from '@/lib/utils';
import { TuitionCategory } from '@/types/database';

const LEVEL_PRESETS: {
  id: string;
  label: string;
  category: TuitionCategory;
  levels: string[];
  subjects: string[];
}[] = [
  {
    id: 'school',
    label: 'School KG–10th',
    category: 'school_tuition',
    levels: ['KG', '1st Std', '2nd Std', '3rd Std', '4th Std', '5th Std', '6th Std', '7th Std', '8th Std', '9th Std', '10th Std'],
    subjects: ['Mathematics', 'Science', 'English', 'Hindi', 'Social Studies'],
  },
  {
    id: 'jr_college',
    label: '11th & 12th Jr. College',
    category: 'junior_college',
    levels: ['11th Science', '12th Science', '11th Commerce', '12th Commerce', '11th Arts', '12th Arts'],
    subjects: ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'Accountancy', 'Economics'],
  },
  {
    id: 'competitive',
    label: 'JEE / NEET / CET',
    category: 'competitive_exams',
    levels: ['JEE Main & Adv', 'NEET UG', 'MHT-CET', 'Foundation 9th-10th'],
    subjects: ['Physics', 'Chemistry', 'Mathematics', 'Biology'],
  },
  {
    id: 'college',
    label: 'College / Degree',
    category: 'college_and_skills',
    levels: ['FY BCom', 'SY BCom', 'TY BCom', 'FY BSc IT', 'BBA / BMS'],
    subjects: ['Financial Accounting', 'Economics', 'Data Structures', 'Business Law'],
  },
  {
    id: 'skills',
    label: 'Skill / Hobby',
    category: 'college_and_skills',
    levels: ['Spoken English', 'Phonics & Reading', 'Vedic Maths', 'Coding & Robotics'],
    subjects: ['Communication', 'Mental Maths', 'Logic Building'],
  },
];

export default function RegisterPage() {
  const router = useRouter();
  const { registerTutorWorkspace, checkSlugAvailable, supabaseEnabled } = useClassora();

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [className, setClassName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [tagline, setTagline] = useState('');
  const [address, setAddress] = useState('');

  const [category, setCategory] = useState<TuitionCategory>('school_tuition');
  const [levelsOffered, setLevelsOffered] = useState<string[]>([
    'KG', '1st Std', '2nd Std', '3rd Std', '4th Std', '5th Std', '6th Std', '7th Std', '8th Std', '9th Std', '10th Std',
  ]);
  const [customLevelInput, setCustomLevelInput] = useState('');
  const [subjects, setSubjects] = useState<string[]>(['Mathematics', 'Science', 'English']);
  const [customSubjectInput, setCustomSubjectInput] = useState('');

  const [sessionsOffered, setSessionsOffered] = useState<string[]>(['Morning', 'Evening']);
  const [customSessionInput, setCustomSessionInput] = useState('');
  const [acceptsCash, setAcceptsCash] = useState(true);
  const [acceptsUpi, setAcceptsUpi] = useState(true);
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [upiQrUrl, setUpiQrUrl] = useState('');

  useEffect(() => {
    if (!slugEdited) setSlug(slugify(className));
    if (className && !inviteCode) setInviteCode(generateInviteCode(className));
    if (className && !upiPayeeName) setUpiPayeeName(className);
  }, [className, slugEdited, inviteCode, upiPayeeName]);

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (!slug.trim()) {
        setSlugAvailable(null);
        return;
      }
      const ok = await checkSlugAvailable(slug);
      if (active) setSlugAvailable(ok);
    };
    const timer = setTimeout(check, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [slug, checkSlugAvailable]);

  const applyPreset = (presetId: string) => {
    const found = LEVEL_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setCategory(found.category);
    setLevelsOffered((prev) => Array.from(new Set([...prev, ...found.levels])));
    setSubjects((prev) => Array.from(new Set([...prev, ...found.subjects])));
  };

  const replaceWithPreset = (presetId: string) => {
    const found = LEVEL_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setCategory(found.category);
    setLevelsOffered(found.levels);
    setSubjects(found.subjects);
  };

  const addCustomLevel = () => {
    const val = customLevelInput.trim();
    if (!val) return;
    if (!levelsOffered.includes(val)) setLevelsOffered([...levelsOffered, val]);
    setCustomLevelInput('');
  };

  const addCustomSubject = () => {
    const val = customSubjectInput.trim();
    if (!val) return;
    if (!subjects.includes(val)) setSubjects([...subjects, val]);
    setCustomSubjectInput('');
  };

  const addCustomSession = () => {
    const val = customSessionInput.trim();
    if (!val) return;
    if (!sessionsOffered.includes(val)) setSessionsOffered([...sessionsOffered, val]);
    setCustomSessionInput('');
  };

  const handleQrUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setUpiQrUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const validateStep1 = () => {
    if (!ownerName.trim() || !email.trim() || password.length < 6 || !className.trim()) {
      toast.error('Please fill Owner Name, Email, Password (min 6 chars), and Class Name.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error('Please enter a valid email address.');
      return false;
    }
    if (slugAvailable === false) {
      toast.error('That class URL slug is already taken. Please choose another.');
      return false;
    }
    return true;
  };

  const validateStep2 = () => {
    if (!levelsOffered.length) {
      toast.error('Add at least one standard, batch, or course you teach.');
      return false;
    }
    return true;
  };

  const goToStep = (targetStep: number) => {
    if (targetStep === step) return;
    if (targetStep < step) {
      setStep(targetStep);
      return;
    }
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (targetStep >= 3 && !validateStep2()) {
      setStep(2);
      return;
    }
    setStep(targetStep);
  };

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep1()) {
      setStep(1);
      return;
    }
    if (!validateStep2()) {
      setStep(2);
      return;
    }
    if (!sessionsOffered.length) {
      toast.error('Select at least one class session.');
      return;
    }

    setSubmitting(true);
    const res = await registerTutorWorkspace({
      ownerName,
      email,
      password,
      phone,
      className,
      slug: slug || slugify(className),
      inviteCode: inviteCode || generateInviteCode(className),
      category,
      levelsOffered,
      sessionsOffered,
      subjects,
      acceptsCash,
      acceptsUpi,
      upiId,
      upiPayeeName: upiPayeeName || className,
      upiQrUrl,
      tagline,
      address,
    });
    setSubmitting(false);

    if (!res.ok) {
      toast.error(res.error || 'Registration failed.');
      return;
    }
    if (res.needsEmailConfirm) {
      toast.success(res.error || 'Check your email to confirm and sign in!');
      router.push('/login');
      return;
    }

    try {
      confetti({ particleCount: 70, spread: 60, origin: { y: 0.7 } });
    } catch {
      // Ignore
    }
    toast.success(`Welcome to BatchFlow! ${className} workspace is ready.`);
    router.push('/tutor');
  };

  const previewUpiUri = upiId.trim()
    ? buildUpiPayLink({
        upiId,
        payeeName: upiPayeeName || className || 'Tuition Class',
        amount: 1000,
        note: 'Sample Tuition Fee',
      })
    : '';

  return (
    <DotGrid className="min-h-screen bg-[#F9F9FB] dark:bg-[#09090B] py-8 px-4 sm:px-6">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between mb-6">
          <Link href="/">
            <ClassoraLogo />
          </Link>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/login"
              className="text-sm font-semibold text-[#52525B] dark:text-zinc-300 hover:text-[#1D4ED8]"
            >
              Already registered? Login
            </Link>
          </div>
        </div>

        {!supabaseEnabled && (
          <div className="mb-5 rounded-2xl border border-[#BAE6FD] dark:border-sky-800/70 bg-[#F0F9FF] dark:bg-sky-950/40 px-4 py-3 text-xs sm:text-sm text-[#0369A1] dark:text-sky-200 flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              <strong>Local Workspace Mode:</strong> Supabase keys are not connected yet, so your new
              tuition class will be created cleanly with <strong>0 students</strong> in local storage for instant testing.
            </span>
          </div>
        )}

        <div className="mb-6 grid grid-cols-3 gap-2">
          {[
            { num: 1, label: 'Class & Account' },
            { num: 2, label: 'What You Teach' },
            { num: 3, label: 'Sessions & UPI/Cash' },
          ].map((s) => (
            <button
              key={s.num}
              type="button"
              onClick={() => goToStep(s.num)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                step === s.num
                  ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-white dark:bg-[#121215] shadow-editorial'
                  : step > s.num
                    ? 'border-[#A7F3D0] dark:border-emerald-800 bg-[#ECFDF5] dark:bg-emerald-950/30'
                    : 'border-[#E4E4E7] dark:border-white/10 bg-white/70 dark:bg-[#121215]/50 opacity-70'
              }`}
            >
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold font-mono-num ${
                  step > s.num
                    ? 'bg-[#059669] text-white'
                    : step === s.num
                      ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] text-white'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {step > s.num ? <Check className="h-3.5 w-3.5" /> : s.num}
              </span>
              <span className="text-xs sm:text-sm font-semibold truncate">{s.label}</span>
            </button>
          ))}
        </div>

        <form
          onSubmit={handleFinish}
          className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-6 sm:p-8 shadow-editorial"
        >
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                className="space-y-4"
              >
                <div>
                  <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
                    Create Your Free Tuition Workspace
                  </h1>
                  <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
                    Set up your isolated BatchFlow workspace in under 60 seconds.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Your Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="e.g., Sunita Sharma"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Mobile / WhatsApp Number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g., 9820012345"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm font-mono-num outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="tutor@example.com"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Password (min 6 chars) *
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create a secure password"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                    Tuition / Coaching Class Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="e.g., Apex Tutorial Classes or QA Test Classes 101"
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Public Mini-Website URL Slug
                    </label>
                    <div className="flex items-center rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2.5 text-sm">
                      <span className="text-zinc-400 text-xs mr-1 shrink-0">batchflow.in/t/</span>
                      <input
                        type="text"
                        value={slug}
                        onChange={(e) => {
                          setSlugEdited(true);
                          setSlug(slugify(e.target.value));
                        }}
                        className="w-full bg-transparent outline-none font-mono-num text-xs"
                      />
                    </div>
                    {slug && slugAvailable !== null && (
                      <p
                        className={`text-[11px] mt-1 font-medium ${
                          slugAvailable ? 'text-[#059669]' : 'text-[#BE123C]'
                        }`}
                      >
                        {slugAvailable ? '✓ Available for your class' : '✗ Already taken'}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Parent Invite Code
                    </label>
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="AUTO-GENERATED"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm font-mono-num uppercase outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Tagline (Optional)
                    </label>
                    <input
                      type="text"
                      value={tagline}
                      onChange={(e) => setTagline(e.target.value)}
                      placeholder="e.g., Concept clarity & weekly test series"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-1">
                      Area / Address (Optional)
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="e.g., Near Station Road, Thane"
                      className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2.5 text-sm outline-none focus:border-[#1D4ED8]"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (validateStep1()) setStep(2);
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
                  >
                    Next: What Do You Teach?
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                className="space-y-5"
              >
                <div>
                  <h2 className="text-2xl font-bold text-[#09090B] dark:text-white">
                    What Do You Teach?
                  </h2>
                  <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
                    Click any preset to load standards/courses, or add your own custom levels anytime.
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold text-[#52525B] dark:text-zinc-400 mb-2">
                    1-Click Presets (Replace or Combine):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {LEVEL_PRESETS.map((preset) => (
                      <div key={preset.id} className="inline-flex rounded-xl border border-[#E4E4E7] dark:border-white/10 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => replaceWithPreset(preset.id)}
                          className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            category === preset.category && levelsOffered.some((l) => preset.levels.includes(l))
                              ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] text-white'
                              : 'bg-[#F9F9FB] dark:bg-zinc-900 text-[#09090B] dark:text-zinc-200 hover:bg-zinc-100'
                          }`}
                        >
                          {preset.label}
                        </button>
                        <button
                          type="button"
                          title={`Add ${preset.label} levels`}
                          onClick={() => applyPreset(preset.id)}
                          className="bg-white dark:bg-[#121215] px-2 py-1.5 text-xs font-bold text-[#1D4ED8] dark:text-[#3B82F6] border-l border-[#E4E4E7] dark:border-white/10 hover:bg-zinc-50 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-2">
                    Standards / Courses / Batches Offered ({levelsOffered.length})
                  </label>
                  <div className="flex flex-wrap gap-2 mb-3">
                    {levelsOffered.map((lvl) => (
                      <span
                        key={lvl}
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-3 py-1 text-xs font-semibold text-[#0369A1] dark:text-sky-300"
                      >
                        {lvl}
                        <button
                          type="button"
                          onClick={() => setLevelsOffered(levelsOffered.filter((item) => item !== lvl))}
                          aria-label={`Remove ${lvl}`}
                          className="hover:text-[#BE123C] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customLevelInput}
                      onChange={(e) => setCustomLevelInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomLevel();
                        }
                      }}
                      placeholder="Add custom level e.g., 12th Commerce, MHT-CET, Spoken English..."
                      className="flex-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-sm outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      onClick={addCustomLevel}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-zinc-900 px-4 py-2 text-xs font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:bg-zinc-50 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" /> Add
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-2">
                    Subjects Taught
                  </label>
                  <div className="flex flex-wrap gap-2 mb-2.5">
                    {subjects.map((sub) => (
                      <span
                        key={sub}
                        className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 px-3 py-1 text-xs font-medium text-[#09090B] dark:text-zinc-200"
                      >
                        {sub}
                        <button
                          type="button"
                          onClick={() => setSubjects(subjects.filter((s) => s !== sub))}
                          className="hover:text-[#BE123C] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customSubjectInput}
                      onChange={(e) => setCustomSubjectInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomSubject();
                        }
                      }}
                      placeholder="Add subject e.g., Accountancy, Organic Chemistry..."
                      className="flex-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-sm outline-none focus:border-[#1D4ED8]"
                    />
                    <button
                      type="button"
                      onClick={addCustomSubject}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-xs font-semibold hover:bg-zinc-50 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" /> Add
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2.5 text-sm font-semibold hover:bg-zinc-50 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" /> Back
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                  >
                    Next: Sessions &amp; Payments
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                className="space-y-5"
              >
                <div>
                  <h2 className="text-2xl font-bold text-[#09090B] dark:text-white">
                    Batch Sessions &amp; Fee Collection
                  </h2>
                  <p className="text-sm text-[#52525B] dark:text-zinc-400 mt-1">
                    Configure Morning/Evening slots and enable zero-commission Cash + UPI fee tracking.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#09090B] dark:text-zinc-200 mb-2">
                    Class Sessions Offered
                  </label>
                  <div className="flex flex-wrap gap-2 mb-2.5">
                    {['Morning', 'Afternoon', 'Evening'].map((slot) => {
                      const active = sessionsOffered.includes(slot);
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() =>
                            setSessionsOffered((prev) =>
                              active ? prev.filter((s) => s !== slot) : [...prev, slot]
                            )
                          }
                          className={`rounded-xl px-4 py-2 text-xs font-semibold border transition-all cursor-pointer ${
                            active
                              ? 'border-[#1D4ED8] bg-[#1D4ED8] dark:bg-[#3B82F6] text-white'
                              : 'border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 text-[#09090B] dark:text-zinc-300'
                          }`}
                        >
                          {active ? `✓ ${slot}` : slot}
                        </button>
                      );
                    })}
                    {sessionsOffered
                      .filter((s) => !['Morning', 'Afternoon', 'Evening'].includes(s))
                      .map((custom) => (
                        <span
                          key={custom}
                          className="inline-flex items-center gap-1 rounded-xl bg-[#1D4ED8] px-3 py-2 text-xs font-semibold text-white"
                        >
                          {custom}
                          <button
                            type="button"
                            onClick={() =>
                              setSessionsOffered((prev) => prev.filter((x) => x !== custom))
                            }
                            className="cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={customSessionInput}
                      onChange={(e) => setCustomSessionInput(e.target.value)}
                      placeholder="Add custom batch slot e.g., Weekend Special"
                      className="flex-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3.5 py-2 text-sm outline-none"
                    />
                    <button
                      type="button"
                      onClick={addCustomSession}
                      className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-xs font-semibold hover:bg-zinc-50 cursor-pointer"
                    >
                      + Add Slot
                    </button>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setAcceptsCash(!acceptsCash)}
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                      acceptsCash
                        ? 'border-[#FDE68A] bg-[#FFFBEB] dark:border-amber-700 dark:bg-amber-950/30'
                        : 'border-[#E4E4E7] dark:border-white/10 opacity-65'
                    }`}
                  >
                    <Banknote className="h-5 w-5 text-[#B45309] dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                        Accept Cash {acceptsCash ? '✓' : ''}
                      </p>
                      <p className="text-xs text-[#52525B] dark:text-zinc-400">
                        Track cash handovers with instant receipts &amp; notes
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setAcceptsUpi(!acceptsUpi)}
                    className={`flex items-start gap-3 rounded-2xl border p-4 text-left transition-all cursor-pointer ${
                      acceptsUpi
                        ? 'border-[#BAE6FD] bg-[#F0F9FF] dark:border-sky-700 dark:bg-sky-950/30'
                        : 'border-[#E4E4E7] dark:border-white/10 opacity-65'
                    }`}
                  >
                    <Smartphone className="h-5 w-5 text-[#0369A1] dark:text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                        Accept Direct UPI {acceptsUpi ? '✓' : ''}
                      </p>
                      <p className="text-xs text-[#52525B] dark:text-zinc-400">
                        0% transaction fee — money goes straight to your bank
                      </p>
                    </div>
                  </button>
                </div>

                {acceptsUpi && (
                  <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/60 p-4 space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-semibold mb-1">
                          Your UPI ID (Optional — can add later)
                        </label>
                        <input
                          type="text"
                          value={upiId}
                          onChange={(e) => setUpiId(e.target.value)}
                          placeholder="e.g., yourname@okicici"
                          className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2 text-sm font-mono-num outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">Payee Display Name</label>
                        <input
                          type="text"
                          value={upiPayeeName}
                          onChange={(e) => setUpiPayeeName(e.target.value)}
                          placeholder="e.g., Apex Tutorial Classes"
                          className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2 text-sm outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                      <div>
                        <label className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3.5 py-2 text-xs font-semibold cursor-pointer hover:bg-zinc-50">
                          <Upload className="h-4 w-4 text-[#1D4ED8]" />
                          <span>{upiQrUrl ? 'Change Static QR Image' : 'Upload Static UPI QR (Optional)'}</span>
                          <input type="file" accept="image/*" onChange={handleQrUpload} className="hidden" />
                        </label>
                        <p className="text-[11px] text-[#52525B] dark:text-zinc-400 mt-1">
                          Or enter your UPI ID above — BatchFlow auto-generates dynamic amount QR codes!
                        </p>
                      </div>
                      {previewUpiUri && (
                        <div className="rounded-xl bg-white p-2 border border-[#E4E4E7] shadow-sm shrink-0">
                          <QRCodeSVG value={previewUpiUri} size={76} />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-3">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2.5 text-sm font-semibold hover:bg-zinc-50 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" /> Back
                  </button>
                  <Magnet>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 rounded-xl bg-[#09090B] hover:bg-zinc-800 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB] px-6 py-3 text-sm font-semibold text-white shadow-editorial disabled:opacity-60 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {submitting ? 'Creating Workspace...' : 'Launch My Tuition Workspace'}
                    </button>
                  </Magnet>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </form>
      </div>
    </DotGrid>
  );
}
