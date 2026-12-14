'use client';

import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CalendarCheck2,
  Edit2,
  FileDown,
  Flame,
  GraduationCap,
  KeyRound,
  Phone,
  Plus,
  Search,
  Star,
  UserPlus,
} from 'lucide-react';
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { useTheme } from '@/components/providers/ThemeProvider';
import { TiltedCard } from '@/components/reactbits';
import { FeeStatusBadge, PaymentModeBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useClassora } from '@/lib/data-provider';
import { downloadFeeReceiptPDF, downloadProgressReportPDF } from '@/lib/pdf-generator';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { computeNetMonthlyFee, formatBillingMonthLabel, formatINR } from '@/lib/upi';
import { generateRandomPin } from '@/lib/utils';
import { PaymentPref, Student } from '@/types/database';

export default function TutorStudentsPage() {
  const { theme } = useTheme();
  const {
    activeTuition,
    students,
    attendance,
    homework,
    homeworkStatus,
    fees,
    tests,
    testScores,
    addStudent,
    updateStudent,
    updateTuitionSettings,
  } = useClassora();

  const levels = activeTuition?.levels_offered ?? [];
  const sessions = activeTuition?.sessions_offered ?? ['Morning', 'Evening'];

  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('All');
  const [slotFilter, setSlotFilter] = useState('All');
  const [payPrefFilter, setPayPrefFilter] = useState<'all' | PaymentPref>('all');
  const [portalFilter, setPortalFilter] = useState<'all' | 'enabled' | 'disabled'>('all');

  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [fullName, setFullName] = useState('');
  const [level, setLevel] = useState(levels[0] ?? 'General Batch');
  const [inlineNewLevel, setInlineNewLevel] = useState('');
  const [showInlineLevel, setShowInlineLevel] = useState(false);
  const [streamOrBoard, setStreamOrBoard] = useState('');
  const [usualSlot, setUsualSlot] = useState(sessions[0] ?? 'Morning');
  const [monthlyFee, setMonthlyFee] = useState('1500');
  const [siblingDiscount, setSiblingDiscount] = useState('0');
  const [preferredPayMode, setPreferredPayMode] = useState<PaymentPref>('any');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [portalEnabled, setPortalEnabled] = useState(false);
  const [pinInput, setPinInput] = useState(() => generateRandomPin());

  const [drawerStudent, setDrawerStudent] = useState<Student | null>(null);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'fees' | 'attendance' | 'homework'>('overview');

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (levelFilter !== 'All' && s.level !== levelFilter) return false;
      if (slotFilter !== 'All' && s.usual_slot !== slotFilter) return false;
      if (payPrefFilter !== 'all' && s.preferred_payment_mode !== payPrefFilter) return false;
      if (portalFilter === 'enabled' && !s.student_portal_enabled) return false;
      if (portalFilter === 'disabled' && s.student_portal_enabled) return false;
      if (q) {
        return (
          s.full_name.toLowerCase().includes(q) ||
          s.student_code.toLowerCase().includes(q) ||
          s.level.toLowerCase().includes(q) ||
          (s.parent_name ?? '').toLowerCase().includes(q) ||
          (s.parent_phone ?? '').includes(q)
        );
      }
      return true;
    });
  }, [students, levelFilter, slotFilter, payPrefFilter, portalFilter, searchQuery]);

  const openAddModal = () => {
    setEditingStudent(null);
    setFullName('');
    setLevel(levels[0] ?? 'General Batch');
    setStreamOrBoard('');
    setUsualSlot(sessions[0] ?? 'Morning');
    setMonthlyFee('1500');
    setSiblingDiscount('0');
    setPreferredPayMode('any');
    setParentName('');
    setParentPhone('');
    setStudentPhone('');
    setPortalEnabled(false);
    setPinInput(generateRandomPin());
    setShowInlineLevel(false);
    setFormOpen(true);
  };

  const openEditModal = (stu: Student) => {
    setEditingStudent(stu);
    setFullName(stu.full_name);
    setLevel(stu.level);
    setStreamOrBoard(stu.stream_or_board ?? '');
    setUsualSlot(stu.usual_slot);
    setMonthlyFee(String(stu.monthly_fee));
    setSiblingDiscount(String(stu.sibling_discount));
    setPreferredPayMode(stu.preferred_payment_mode);
    setParentName(stu.parent_name ?? '');
    setParentPhone(stu.parent_phone ?? '');
    setStudentPhone(stu.student_phone ?? '');
    setPortalEnabled(stu.student_portal_enabled);
    setPinInput(stu.portal_pin_display ?? '');
    setShowInlineLevel(false);
    setFormOpen(true);
  };

  const handleAddInlineLevel = async () => {
    const clean = inlineNewLevel.trim();
    if (!clean || !activeTuition) return;
    if (!activeTuition.levels_offered.includes(clean)) {
      await updateTuitionSettings({
        levels_offered: [...activeTuition.levels_offered, clean],
      });
    }
    setLevel(clean);
    setInlineNewLevel('');
    setShowInlineLevel(false);
    toast.success(`Added "${clean}" to your class levels!`);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !level.trim()) {
      toast.error('Student Name and Level/Course are required.');
      return;
    }
    const parentPhoneErr = getMobilePhoneError(parentPhone, {
      required: false,
      label: 'Parent mobile number',
    });
    if (parentPhoneErr) {
      toast.error(parentPhoneErr);
      return;
    }
    const studentPhoneErr = getMobilePhoneError(studentPhone, {
      required: false,
      label: 'Student WhatsApp number',
    });
    if (studentPhoneErr) {
      toast.error(studentPhoneErr);
      return;
    }

    if (editingStudent) {
      await updateStudent(editingStudent.id, {
        full_name: fullName.trim(),
        level: level.trim(),
        stream_or_board: streamOrBoard.trim() || null,
        usual_slot: usualSlot,
        monthly_fee: Number(monthlyFee) || 0,
        sibling_discount: Number(siblingDiscount) || 0,
        preferred_payment_mode: preferredPayMode,
        parent_name: parentName.trim() || null,
        parent_phone: parentPhone.trim() || null,
        student_phone: studentPhone.trim() || null,
        student_portal_enabled: portalEnabled,
        newPin: /^\d{4}$/.test(pinInput) ? pinInput : undefined,
      });
      toast.success(`Updated ${fullName.trim()}`);
    } else {
      const created = await addStudent({
        full_name: fullName.trim(),
        level: level.trim(),
        stream_or_board: streamOrBoard.trim(),
        usual_slot: usualSlot,
        monthly_fee: Number(monthlyFee) || 0,
        sibling_discount: Number(siblingDiscount) || 0,
        preferred_payment_mode: preferredPayMode,
        parent_name: parentName.trim(),
        parent_phone: parentPhone.trim(),
        student_phone: studentPhone.trim(),
        student_portal_enabled: portalEnabled,
        pin: /^\d{4}$/.test(pinInput) ? pinInput : generateRandomPin(),
      });
      if (created) {
        toast.success(
          `Enrolled ${created.full_name} (${created.student_code})${
            created.student_portal_enabled ? ` · Portal PIN: ${created.portal_pin_display}` : ''
          }`
        );
      }
    }
    setFormOpen(false);
  };

  const drawerStats = useMemo(() => {
    if (!drawerStudent) return null;
    const stuAtt = attendance.filter((a) => a.student_id === drawerStudent.id);
    const presentCount = stuAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
    const attPct = stuAtt.length ? Math.round((presentCount / stuAtt.length) * 100) : 100;
    const stuFees = fees.filter((f) => f.student_id === drawerStudent.id);
    const stuScores = testScores.filter((ts) => ts.student_id === drawerStudent.id);
    const chartData = stuScores.map((sc) => {
      const t = tests.find((test) => test.id === sc.test_id);
      const pct = t && t.max_marks > 0 ? Math.round((sc.marks_obtained / t.max_marks) * 100) : 0;
      return { name: t?.title.slice(0, 14) ?? 'Test', score: pct };
    });
    const stuHw = homework.filter(
      (h) =>
        (h.target_type === 'level' && h.target_level === drawerStudent.level) ||
        (h.target_type === 'specific_students' && h.target_student_ids?.includes(drawerStudent.id))
    );
    return { stuAtt, attPct, stuFees, stuScores, chartData, stuHw };
  }, [drawerStudent, attendance, fees, testScores, tests, homework]);

  return (
    <DashboardShell role="tutor" searchQuery={searchQuery} onSearchChange={setSearchQuery}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
              Students Directory ({filteredStudents.length})
            </h1>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
              Manage enrollments across all levels, sibling discounts, payment preferences &amp; Student Portal PINs.
            </p>
          </div>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            Add Student
          </button>
        </div>

        {/* Filters */}
        <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 space-y-3 shadow-editorial">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 lg:col-span-2">
              <Search className="h-4 w-4 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, student ID, parent or phone..."
                className="w-full bg-transparent text-sm outline-none"
              />
            </div>

            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs sm:text-sm outline-none"
            >
              <option value="All">All Levels ({levels.length})</option>
              {levels.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>

            <select
              value={slotFilter}
              onChange={(e) => setSlotFilter(e.target.value)}
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs sm:text-sm outline-none"
            >
              <option value="All">All Sessions</option>
              {[...sessions, 'Both'].map((sl) => (
                <option key={sl} value={sl}>
                  {sl}
                </option>
              ))}
            </select>

            <select
              value={payPrefFilter}
              onChange={(e) => setPayPrefFilter(e.target.value as 'all' | PaymentPref)}
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs sm:text-sm outline-none"
            >
              <option value="all">All Payment Modes</option>
              <option value="upi">Prefers UPI</option>
              <option value="cash">Prefers Cash</option>
              <option value="any">UPI or Cash</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#52525B] dark:text-zinc-400 font-medium">Student Portal:</span>
            {(['all', 'enabled', 'disabled'] as const).map((pf) => (
              <button
                key={pf}
                type="button"
                onClick={() => setPortalFilter(pf)}
                className={`rounded-lg px-2.5 py-1 font-semibold capitalize cursor-pointer ${
                  portalFilter === pf
                    ? 'bg-[#1D4ED8] dark:bg-[#3B82F6] text-white'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-[#52525B] dark:text-zinc-300'
                }`}
              >
                {pf === 'all' ? 'All' : pf === 'enabled' ? 'Portal Active' : 'Parent Managed Only'}
              </button>
            ))}
          </div>
        </div>

        {students.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-12 text-center space-y-3">
            <GraduationCap className="h-10 w-10 text-[#1D4ED8] mx-auto" />
            <h2 className="text-lg font-bold text-[#09090B] dark:text-white">
              No Students Enrolled Yet
            </h2>
            <p className="text-sm text-[#52525B] dark:text-zinc-400 max-w-md mx-auto">
              Add your first student or share your public mini-website to receive admission inquiries.
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              <UserPlus className="h-4 w-4" /> Add First Student
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] overflow-hidden shadow-editorial">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F9F9FB] dark:bg-zinc-900/70 text-xs uppercase text-[#52525B] dark:text-zinc-400 border-b border-[#E4E4E7] dark:border-white/[0.06]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Level / Course</th>
                    <th className="px-4 py-3 font-semibold">Usual Slot</th>
                    <th className="px-4 py-3 font-semibold">Net Fee</th>
                    <th className="px-4 py-3 font-semibold">Pay Mode</th>
                    <th className="px-4 py-3 font-semibold">Parent / Contact</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
                  {filteredStudents.map((stu) => {
                    const netFee = computeNetMonthlyFee(stu.monthly_fee, stu.sibling_discount);
                    return (
                      <tr
                        key={stu.id}
                        onClick={() => {
                          setDrawerStudent(stu);
                          setDrawerTab('overview');
                        }}
                        className="hover:bg-[#F9F9FB] dark:hover:bg-zinc-900/50 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#09090B] dark:text-white">{stu.full_name}</div>
                          <div className="flex items-center gap-2 text-xs text-[#52525B] dark:text-zinc-400 font-mono-num">
                            <span>{stu.student_code}</span>
                            {stu.student_portal_enabled && (
                              <span className="rounded bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-[#0369A1] dark:text-sky-300">
                                Portal ON
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 px-2.5 py-1 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                            {stu.level}
                          </span>
                          {stu.stream_or_board && (
                            <span className="ml-1.5 text-xs text-[#52525B] dark:text-zinc-400">
                              {stu.stream_or_board}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">{stu.usual_slot}</td>
                        <td className="px-4 py-3 font-mono-num font-semibold">
                          {formatINR(netFee)}
                          {stu.sibling_discount > 0 && (
                            <span className="block text-[10px] font-sans font-normal text-[#059669]">
                              -{formatINR(stu.sibling_discount)} sibling disc.
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <PaymentModeBadge mode={stu.preferred_payment_mode} />
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-[#09090B] dark:text-zinc-200">
                            {stu.parent_name || 'Self-Managed'}
                          </div>
                          <div className="font-mono-num text-[#52525B] dark:text-zinc-400">
                            {stu.parent_phone || stu.student_phone || '-'}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(stu);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] dark:border-white/10 px-2.5 py-1.5 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <Edit2 className="h-3 w-3" /> Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards */}
            <div className="md:hidden space-y-3">
              {filteredStudents.map((stu) => {
                const netFee = computeNetMonthlyFee(stu.monthly_fee, stu.sibling_discount);
                return (
                  <div
                    key={stu.id}
                    onClick={() => {
                      setDrawerStudent(stu);
                      setDrawerTab('overview');
                    }}
                    className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 space-y-2.5 shadow-editorial cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-base text-[#09090B] dark:text-white">
                          {stu.full_name}
                        </p>
                        <p className="text-xs font-mono-num text-[#52525B] dark:text-zinc-400">
                          {stu.student_code} · {stu.usual_slot}
                        </p>
                      </div>
                      <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 px-2.5 py-1 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                        {stu.level}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-sm font-bold">{formatINR(netFee)}/mo</span>
                        <PaymentModeBadge mode={stu.preferred_payment_mode} />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(stu);
                        }}
                        className="rounded-lg border border-[#E4E4E7] dark:border-white/10 px-2.5 py-1 text-xs font-semibold"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Student Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingStudent ? `Edit ${editingStudent.full_name}` : 'Enroll New Student'}
        subtitle="Any level, board, or custom batch supported."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSaveStudent} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold mb-1">Student Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Aarav Deshmukh"
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold">Level / Standard / Course *</label>
                <button
                  type="button"
                  onClick={() => setShowInlineLevel(!showInlineLevel)}
                  className="text-[11px] font-semibold text-[#1D4ED8] dark:text-[#3B82F6] hover:underline cursor-pointer"
                >
                  + Add New Level
                </button>
              </div>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {Array.from(new Set([...levels, level].filter(Boolean))).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {showInlineLevel && (
            <div className="flex gap-2 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/40 p-2.5">
              <input
                type="text"
                value={inlineNewLevel}
                onChange={(e) => setInlineNewLevel(e.target.value)}
                placeholder="Enter new level e.g. 11th Arts or Spoken English"
                className="flex-1 rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-1.5 text-xs outline-none"
              />
              <button
                type="button"
                onClick={handleAddInlineLevel}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1D4ED8] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Save Level
              </button>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Stream / Board (Optional)</label>
              <input
                type="text"
                value={streamOrBoard}
                onChange={(e) => setStreamOrBoard(e.target.value)}
                placeholder="CBSE / SSC / Science"
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Usual Slot</label>
              <select
                value={usualSlot}
                onChange={(e) => setUsualSlot(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                {[...sessions, 'Both'].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Preferred Pay Mode</label>
              <select
                value={preferredPayMode}
                onChange={(e) => setPreferredPayMode(e.target.value as PaymentPref)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              >
                <option value="any">UPI or Cash</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold mb-1">Monthly Fee (₹) *</label>
              <input
                type="number"
                required
                min={0}
                value={monthlyFee}
                onChange={(e) => setMonthlyFee(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Sibling Discount (₹)</label>
              <input
                type="number"
                min={0}
                value={siblingDiscount}
                onChange={(e) => setSiblingDiscount(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Parent Name (Optional)</label>
              <input
                type="text"
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                placeholder="Parent / Guardian"
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Parent Phone (10 digits)</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={parentPhone}
                onChange={(e) => setParentPhone(sanitizePhoneInput(e.target.value))}
                placeholder="10-digit parent mobile"
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Student Phone (Optional · 10 digits)</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={studentPhone}
                onChange={(e) => setStudentPhone(sanitizePhoneInput(e.target.value))}
                placeholder="10-digit WhatsApp"
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num outline-none"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-3.5 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                  Enable Student Portal Login
                </p>
                <p className="text-xs text-[#52525B] dark:text-zinc-400">
                  Ideal for 6th–12th, College &amp; Competitive learners (homework, streaks &amp; quizzes only)
                </p>
              </div>
              <input
                type="checkbox"
                checked={portalEnabled}
                onChange={(e) => setPortalEnabled(e.target.checked)}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
            </label>

            {portalEnabled && (
              <div className="flex items-center gap-3 pt-1">
                <KeyRound className="h-4 w-4 text-[#1D4ED8] shrink-0" />
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold text-[#52525B]">
                    4-Digit Student PIN {editingStudent ? '(Leave blank to keep existing)' : ''}
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4-digit PIN e.g. 1234"
                    className="mt-0.5 w-36 rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-1.5 text-sm font-mono-num tracking-widest outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-5 py-2 text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              {editingStudent ? 'Save Changes' : 'Enroll Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Rich Student 360 Drawer with Obsidian TiltedCard */}
      <Modal
        open={Boolean(drawerStudent)}
        onClose={() => setDrawerStudent(null)}
        drawer
        title={drawerStudent?.full_name}
        subtitle={`${drawerStudent?.student_code ?? ''} · ${drawerStudent?.level ?? ''} · ${drawerStudent?.usual_slot ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        {drawerStudent && drawerStats && activeTuition && (
          <div className="space-y-5">
            <TiltedCard
              containerWidth="100%"
              containerHeight={204}
              imageWidth="100%"
              imageHeight={204}
              flipOnClick={true}
              gyroscope={true}
              radius={20}
              glare={theme === 'dark' ? 0.25 : 0.18}
              backContent={
                <div className="h-full w-full bg-[#121215] border border-zinc-800 text-white p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-widest text-sky-300">
                      Parent Contact &amp; Attendance Summary
                    </span>
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px]">
                      Tap card to flip ↻
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-white/10 p-3">
                      <p className="text-sky-200 text-[10px] uppercase">Parent / Guardian</p>
                      <p className="font-semibold mt-0.5 truncate">
                        {drawerStudent.parent_name || 'Self-Managed'}
                      </p>
                      <p className="font-mono-num text-sky-100 mt-0.5">
                        {drawerStudent.parent_phone || drawerStudent.student_phone || '-'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white/10 p-3">
                      <p className="text-sky-200 text-[10px] uppercase">Attendance Summary</p>
                      <p className="font-mono-num text-lg font-bold mt-0.5">{drawerStats.attPct}%</p>
                      <p className="text-sky-100 text-[11px]">
                        {drawerStats.stuAtt.length} recorded sessions
                      </p>
                    </div>
                  </div>
                </div>
              }
            >
              <div className="h-full w-full bg-[#09090B] border border-zinc-800 text-white p-5 flex flex-col justify-between shadow-editorial">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-sky-300">
                      {activeTuition.name} · Digital ID Card
                    </p>
                    <h4 className="text-xl font-bold mt-1">{drawerStudent.full_name}</h4>
                    <p className="text-xs text-sky-200 mt-0.5">
                      {drawerStudent.level}
                      {drawerStudent.stream_or_board ? ` (${drawerStudent.stream_or_board})` : ''} ·{' '}
                      {drawerStudent.usual_slot} Session
                    </p>
                  </div>
                  <span className="rounded-xl bg-[#1D4ED8] px-3 py-1.5 font-mono-num text-sm font-semibold text-white">
                    {drawerStudent.student_code}
                  </span>
                </div>

                <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-4">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Flame className="h-3.5 w-3.5 text-amber-400" /> {drawerStudent.streak_days}d Streak
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Star className="h-3.5 w-3.5 text-yellow-300" /> {drawerStudent.stars_count} Stars
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <CalendarCheck2 className="h-3.5 w-3.5 text-emerald-400" /> {drawerStats.attPct}% Att.
                    </span>
                  </div>
                  <span className="text-[10px] text-sky-200 bg-white/10 px-2 py-0.5 rounded-full">
                    Tap card to flip ↻
                  </span>
                </div>
              </div>
            </TiltedCard>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 p-1">
                {(['overview', 'fees', 'attendance', 'homework'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDrawerTab(t)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                      drawerTab === t
                        ? 'bg-white dark:bg-[#121215] text-[#1D4ED8] dark:text-[#3B82F6] shadow-sm'
                        : 'text-[#52525B] dark:text-zinc-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  downloadProgressReportPDF({
                    tuition: activeTuition,
                    student: drawerStudent,
                    attendancePercent: drawerStats.attPct,
                    tests,
                    testScores: drawerStats.stuScores,
                  });
                  toast.success('Progress Report Card PDF downloaded!');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-3 py-1.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300 cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" /> Report Card PDF
              </button>
            </div>

            {drawerTab === 'overview' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 p-3">
                    <p className="text-[#52525B] dark:text-zinc-400">Contact Details</p>
                    <p className="font-semibold mt-1">{drawerStudent.parent_name || 'Self-Managed'}</p>
                    <p className="font-mono-num text-[#52525B] dark:text-zinc-400 inline-flex items-center gap-1 mt-0.5">
                      <Phone className="h-3 w-3" /> {drawerStudent.parent_phone || drawerStudent.student_phone || '-'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 p-3">
                    <p className="text-[#52525B] dark:text-zinc-400">Fee Profile</p>
                    <p className="font-mono-num font-bold text-sm mt-1">
                      {formatINR(computeNetMonthlyFee(drawerStudent.monthly_fee, drawerStudent.sibling_discount))}/mo
                    </p>
                    <div className="mt-1">
                      <PaymentModeBadge mode={drawerStudent.preferred_payment_mode} />
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 p-4">
                  <h5 className="text-xs font-semibold uppercase tracking-wider text-[#52525B] mb-3 flex items-center gap-1.5">
                    <Award className="h-4 w-4 text-[#1D4ED8]" /> Test Performance (%)
                  </h5>
                  {drawerStats.chartData.length === 0 ? (
                    <p className="text-xs text-[#52525B]">No graded tests recorded yet.</p>
                  ) : (
                    <div className="h-44">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={drawerStats.chartData}>
                          <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                          <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Line type="monotone" dataKey="score" stroke="#1D4ED8" strokeWidth={2.5} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            )}

            {drawerTab === 'fees' && (
              <div className="space-y-2.5">
                {drawerStats.stuFees.length === 0 ? (
                  <p className="text-xs text-[#52525B] py-4">No fee records yet for this student.</p>
                ) : (
                  drawerStats.stuFees.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 p-3"
                    >
                      <div>
                        <p className="text-sm font-semibold">{formatBillingMonthLabel(f.billing_month)}</p>
                        <div className="flex items-center gap-2 mt-1">
                          <FeeStatusBadge status={f.status} paymentMode={f.payment_mode} />
                          {f.payment_mode && (
                            <PaymentModeBadge mode={f.payment_mode} utrLast4={f.utr_last4} />
                          )}
                        </div>
                      </div>
                      <div className="text-right space-y-1">
                        <p className="font-mono-num text-sm font-bold">
                          {formatINR(f.amount_paid)} / {formatINR(f.amount_due)}
                        </p>
                        {f.amount_paid > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadFeeReceiptPDF({
                                tuition: activeTuition,
                                student: drawerStudent,
                                fee: f,
                              })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                          >
                            <FileDown className="h-3 w-3" /> Receipt PDF
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {drawerTab === 'attendance' && (
              <div className="space-y-2">
                {drawerStats.stuAtt.length === 0 ? (
                  <p className="text-xs text-[#52525B]">No attendance history yet.</p>
                ) : (
                  drawerStats.stuAtt.slice(0, 15).map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between rounded-xl border border-zinc-100 dark:border-white/[0.06] px-3 py-2 text-xs"
                    >
                      <span className="font-mono-num font-medium">
                        {a.attendance_date} · {a.session}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold capitalize ${
                          a.status === 'present'
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : a.status === 'late'
                              ? 'bg-[#FFFBEB] text-[#B45309]'
                              : 'bg-[#FFF1F2] text-[#BE123C]'
                        }`}
                      >
                        {a.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {drawerTab === 'homework' && (
              <div className="space-y-2.5">
                {drawerStats.stuHw.length === 0 ? (
                  <p className="text-xs text-[#52525B]">No homework assigned yet.</p>
                ) : (
                  drawerStats.stuHw.map((hw) => {
                    const st = homeworkStatus.find(
                      (hs) => hs.homework_id === hw.id && hs.student_id === drawerStudent.id
                    );
                    return (
                      <div
                        key={hw.id}
                        className="rounded-xl border border-[#E4E4E7] dark:border-white/10 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm inline-flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5 text-[#1D4ED8]" /> {hw.title}
                          </span>
                          <span className="rounded-full bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-semibold capitalize">
                            {st?.status ?? 'pending'}
                          </span>
                        </div>
                        <p className="text-[#52525B]">
                          {hw.subject} · Due {hw.due_date}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
