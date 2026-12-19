'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarCheck2,
  Check,
  Copy,
  Edit2,
  Eye,
  EyeOff,
  FileDown,
  Flame,
  GraduationCap,
  KeyRound,
  Link2,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Share2,
  Star,
  Trash2,
  Trophy,
  Unlink,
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
import { QRCodeSVG } from 'qrcode.react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { PeopleSubNav } from '@/components/tutor/PeopleSubNav';
import {
  AlphabetJumpBar,
  AlphabetSectionHeader,
} from '@/components/tutor/AlphabetJumpBar';
import { useTheme } from '@/components/providers/ThemeProvider';
import { TiltedCard } from '@/components/reactbits';
import { FeeStatusBadge, PaymentModeBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import {
  computeStudentAttendanceStats,
  formatJoinDateShort,
  getStudentAlphabetLetter,
  groupStudentsByAlphabet,
  isStudentJoinedOnDate,
  sortStudentsAlphabetically,
} from '@/lib/alphabet';
import { AUTO_ABSENT_NOTE } from '@/lib/attendance-eod';
import { useClassora } from '@/lib/data-provider';
import { getStudentXpSummary, isHomeworkOverdue } from '@/lib/media';
import {
  buildStudentProgressPayload,
  downloadFeeReceiptPDF,
  downloadProgressReportPDF,
  downloadStudentQrIdCardsPDF,
} from '@/lib/pdf-generator';
import { buildDoorQrToken, isPrimaryTuitionOwner } from '@/lib/staff-permissions';
import {
  formatParentDisplayEmail,
  generateParentPasscode,
  isValidParentPasscode,
} from '@/lib/parent-auth';
import { getMobilePhoneError, sanitizePhoneInput } from '@/lib/phone';
import { computeNetMonthlyFee, formatBillingMonthLabel, formatINR, getTodayISO } from '@/lib/upi';
import { generateRandomPin } from '@/lib/utils';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { PaymentPref, Profile, Student } from '@/types/database';

export default function TutorStudentsPage() {
  const { theme } = useTheme();
  const {
    currentUser,
    activeTuition,
    students,
    attendance,
    homework,
    homeworkStatus,
    fees,
    tests,
    testScores,
    quizzes,
    quizAttempts,
    tuitionParents,
    canAccess,
    addStudent,
    updateStudent,
    removeStudentFromClass,
    shareStudentLoginToParent,
    linkStudentToParentAccount,
    createOrLinkParentForTutor,
    updateTuitionSettings,
  } = useClassora();

  const canViewFees = canAccess('fees');
  const canEditStudents = canAccess('students_edit');
  const isOwner = isPrimaryTuitionOwner(currentUser, activeTuition);
  const [printingQrPdf, setPrintingQrPdf] = useState(false);

  const levels = activeTuition?.levels_offered ?? [];
  const sessions = activeTuition?.sessions_offered ?? ['Morning', 'Evening'];

  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState('All');
  const [slotFilter, setSlotFilter] = useState('All');
  const [payPrefFilter, setPayPrefFilter] = useState<'all' | PaymentPref>('all');
  const [portalFilter, setPortalFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [parentLinkFilter, setParentLinkFilter] = useState<'all' | 'linked' | 'unlinked'>('all');
  const [selectedLetter, setSelectedLetter] = useState('All');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      const qLink = sp.get('link');
      const qSearch = sp.get('search');
      if (qLink === 'unlinked' || qLink === 'linked') {
        setParentLinkFilter(qLink);
      }
      if (qSearch) {
        setSearchQuery(qSearch);
      }
      if (sp.get('add') === '1') {
        setFormOpen(true);
      }
    }
  }, []);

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
  const [joinedAt, setJoinedAt] = useState(() => getTodayISO());
  const [preferredPayMode, setPreferredPayMode] = useState<PaymentPref>('any');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [portalEnabled, setPortalEnabled] = useState(false);
  const [shareWithParent, setShareWithParent] = useState(true);
  const [pinInput, setPinInput] = useState(() => generateRandomPin());
  const [selectedParentAccountId, setSelectedParentAccountId] = useState('');
  const [createParentLogin, setCreateParentLogin] = useState(true);
  const [parentPasscodeInput, setParentPasscodeInput] = useState(() => generateParentPasscode());
  const [parentEmailInput, setParentEmailInput] = useState('');
  const [savingStudent, setSavingStudent] = useState(false);
  const [issuingParentForId, setIssuingParentForId] = useState<string | null>(null);
  const [credentialsSummary, setCredentialsSummary] = useState<{
    student: Student;
    studentPin: string | null;
    parentName: string;
    parentPhone: string;
    parentPasscode?: string;
    parentCreatedNew: boolean;
    parentLinkedExisting: boolean;
  } | null>(null);
  const [copiedSummaryKind, setCopiedSummaryKind] = useState<'parent' | 'student' | null>(null);

  const [shareModalStudentId, setShareModalStudentId] = useState<string | null>(null);
  const [shareModalEnablePortal, setShareModalEnablePortal] = useState(true);
  const [shareModalVisibleToParent, setShareModalVisibleToParent] = useState(true);
  const [shareModalPin, setShareModalPin] = useState('');
  const [sharePinReveal, setSharePinReveal] = useState(false);
  const [shareSaving, setShareSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [drawerStudentId, setDrawerStudentId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'overview' | 'fees' | 'attendance' | 'homework'>('overview');
  const [removeTargetStudent, setRemoveTargetStudent] = useState<Student | null>(null);
  const [removingStudent, setRemovingStudent] = useState(false);

  const drawerStudent = useMemo(
    () => (drawerStudentId ? students.find((s) => s.id === drawerStudentId) ?? null : null),
    [drawerStudentId, students]
  );

  const shareStudent = useMemo(
    () => (shareModalStudentId ? students.find((s) => s.id === shareModalStudentId) ?? null : null),
    [shareModalStudentId, students]
  );

  const unlinkedParents = useMemo(() => {
    return tuitionParents.filter(
      (p) => !students.some((s) => s.is_active && s.parent_id === p.id)
    );
  }, [tuitionParents, students]);

  const unlinkedStudents = useMemo(
    () => students.filter((s) => s.is_active && !s.parent_id),
    [students]
  );

  const livePhoneMatch = useMemo(() => {
    const clean10 = sanitizePhoneInput(parentPhone).slice(-10);
    if (clean10.length !== 10) return null;
    const matchedParent = tuitionParents.find(
      (p) => sanitizePhoneInput(p.phone ?? '').slice(-10) === clean10
    );
    const matchedSiblings = students.filter(
      (s) =>
        s.id !== editingStudent?.id &&
        sanitizePhoneInput(s.parent_phone ?? '').slice(-10) === clean10
    );
    const typedName = parentName.trim().toLowerCase();
    const nameMismatch =
      Boolean(matchedParent) &&
      typedName.length >= 2 &&
      !matchedParent!.full_name.toLowerCase().includes(typedName) &&
      !typedName.includes(matchedParent!.full_name.toLowerCase().split(' ')[0] || '');

    return { matchedParent, matchedSiblings, nameMismatch };
  }, [parentPhone, parentName, tuitionParents, students, editingStudent]);

  const handleIssueParentLoginForStudent = async (stu: Student) => {
    const rawPhone = stu.parent_phone || stu.student_phone || '';
    const clean10 = sanitizePhoneInput(rawPhone).slice(-10);
    if (clean10.length !== 10) {
      toast.error('Add a 10-digit parent mobile number first via Edit.');
      return;
    }
    setIssuingParentForId(stu.id);
    const res = await createOrLinkParentForTutor({
      parentName: stu.parent_name || `${stu.full_name} Parent`,
      parentPhone: clean10,
      passcode: generateParentPasscode(),
      studentId: stu.id,
    });
    setIssuingParentForId(null);

    if (!res.ok || !res.parentProfile) {
      toast.error(res.error || 'Could not issue Parent Portal login.');
      return;
    }

    toast.success(
      res.createdNew
        ? `Parent Login created for ${res.parentProfile.full_name}!`
        : `Linked to existing Parent Login (${res.parentProfile.full_name})!`
    );
    setCredentialsSummary({
      student: { ...stu, parent_id: res.parentProfile.id },
      studentPin: stu.student_portal_enabled
        ? (stu.student_portal_pin ?? stu.portal_pin_display ?? '').trim() || null
        : null,
      parentName: res.parentProfile.full_name,
      parentPhone: clean10,
      parentPasscode: res.passcodeUsed,
      parentCreatedNew: Boolean(res.createdNew),
      parentLinkedExisting: !res.createdNew,
    });
  };

  const baseFilteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = students.filter((s) => {
      if (levelFilter !== 'All' && s.level !== levelFilter) return false;
      if (slotFilter !== 'All' && s.usual_slot !== slotFilter) return false;
      if (payPrefFilter !== 'all' && s.preferred_payment_mode !== payPrefFilter) return false;
      if (portalFilter === 'enabled' && !s.student_portal_enabled) return false;
      if (portalFilter === 'disabled' && s.student_portal_enabled) return false;
      if (parentLinkFilter === 'linked' && !s.parent_id) return false;
      if (parentLinkFilter === 'unlinked' && s.parent_id) return false;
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
    return sortStudentsAlphabetically(matched);
  }, [students, levelFilter, slotFilter, payPrefFilter, portalFilter, parentLinkFilter, searchQuery]);

  const filteredStudents = useMemo(() => {
    if (selectedLetter === 'All') return baseFilteredStudents;
    return baseFilteredStudents.filter(
      (s) => getStudentAlphabetLetter(s.full_name) === selectedLetter
    );
  }, [baseFilteredStudents, selectedLetter]);

  const groupedStudents = useMemo(
    () => groupStudentsByAlphabet(filteredStudents),
    [filteredStudents]
  );

  const openAddModal = () => {
    setEditingStudent(null);
    setFullName('');
    setLevel(levels[0] ?? 'General Batch');
    setStreamOrBoard('');
    setUsualSlot(sessions[0] ?? 'Morning');
    setMonthlyFee('1500');
    setSiblingDiscount('0');
    setJoinedAt(getTodayISO());
    setPreferredPayMode('any');
    setParentName('');
    setParentPhone('');
    setStudentPhone('');
    setPortalEnabled(false);
    setShareWithParent(true);
    setPinInput(generateRandomPin());
    setSelectedParentAccountId('');
    setCreateParentLogin(true);
    setParentPasscodeInput(generateParentPasscode());
    setParentEmailInput('');
    setShowInlineLevel(false);
    setFormOpen(true);
  };

  const openAddModalForParent = (parent: Profile) => {
    setEditingStudent(null);
    setFullName('');
    setLevel(levels[0] ?? 'General Batch');
    setStreamOrBoard('');
    setUsualSlot(sessions[0] ?? 'Morning');
    setMonthlyFee('1500');
    setSiblingDiscount('0');
    setJoinedAt(getTodayISO());
    setPreferredPayMode('any');
    setParentName(parent.full_name || '');
    setParentPhone(parent.phone || '');
    setStudentPhone('');
    setPortalEnabled(true);
    setShareWithParent(true);
    setPinInput(generateRandomPin());
    setSelectedParentAccountId(parent.id);
    setCreateParentLogin(false);
    setParentPasscodeInput(generateParentPasscode());
    setParentEmailInput(formatParentDisplayEmail(parent.email));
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
    setJoinedAt((stu.joined_at || getTodayISO()).slice(0, 10));
    setPreferredPayMode(stu.preferred_payment_mode);
    setParentName(stu.parent_name ?? '');
    setParentPhone(stu.parent_phone ?? '');
    setStudentPhone(stu.student_phone ?? '');
    setPortalEnabled(stu.student_portal_enabled);
    setShareWithParent(stu.portal_shared_with_parent ?? stu.student_portal_enabled);
    setPinInput(stu.student_portal_pin ?? stu.portal_pin_display ?? '');
    setSelectedParentAccountId(stu.parent_id ?? '');
    setCreateParentLogin(!stu.parent_id);
    setParentPasscodeInput(generateParentPasscode());
    setParentEmailInput('');
    setShowInlineLevel(false);
    setFormOpen(true);
  };

  const openShareModal = (stu: Student) => {
    const existingPin = (stu.student_portal_pin ?? stu.portal_pin_display ?? '').trim();
    setShareModalStudentId(stu.id);
    setShareModalEnablePortal(true);
    setShareModalVisibleToParent(stu.portal_shared_with_parent ?? true);
    setShareModalPin(existingPin);
    setSharePinReveal(false);
  };

  const getStudentLoginOrigin = () =>
    typeof window !== 'undefined'
      ? `${window.location.origin}/student-login`
      : 'https://batchflow-app.vercel.app/student-login';

  const handleCopyCredentials = async (stu: Student, pin?: string | null) => {
    const portalLink = getStudentLoginOrigin();
    const lines = [
      `${activeTuition?.name ?? 'BatchFlow'} — Student Portal Login`,
      `Student: ${stu.full_name} (${stu.level})`,
      `Login URL: ${portalLink}`,
      `Student ID: ${stu.student_code}`,
      pin ? `4-Digit PIN: ${pin}` : `4-Digit PIN: (Set in Tutor Dashboard)`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedId(stu.id);
      setTimeout(() => setCopiedId(null), 1800);
      toast.success('Student login details copied!');
    } catch {
      toast.error('Unable to copy to clipboard.');
    }
  };

  const handleShareSave = async (andWhatsApp = false) => {
    if (!shareStudent || !activeTuition) return;
    const existingPin = (shareStudent.student_portal_pin ?? shareStudent.portal_pin_display ?? '').trim();
    const cleanPin = shareModalPin.trim();
    const resolvedPin = /^\d{4}$/.test(cleanPin) ? cleanPin : existingPin;

    if (shareModalEnablePortal && !/^\d{4}$/.test(resolvedPin)) {
      toast.error('Please enter or generate a 4-digit Student PIN first.');
      return;
    }

    setShareSaving(true);
    const res = await shareStudentLoginToParent({
      studentId: shareStudent.id,
      enablePortal: shareModalEnablePortal,
      shareWithParent: shareModalVisibleToParent,
      pin: resolvedPin || undefined,
    });
    setShareSaving(false);

    if (!res.ok) {
      toast.error(res.error || 'Could not update Student Portal sharing settings.');
      return;
    }

    if (res.needsSchemaMigration) {
      toast.warning(
        'Student Portal PIN updated! Run SQL migration 003 in Supabase so the Parent Portal card stores the PIN permanently.'
      );
    } else if (shareModalEnablePortal && shareModalVisibleToParent) {
      toast.success(
        `Shared ${shareStudent.full_name}'s Student ID & PIN with ${
          shareStudent.parent_id ? 'their linked Parent Portal!' : 'Parent Portal (auto-shows once parent links)!'
        }`
      );
    } else {
      toast.success('Student Portal sharing settings saved.');
    }

    if (andWhatsApp) {
      sendWhatsAppNotification({
        tuition: activeTuition,
        recipientPhone: shareStudent.parent_phone,
        fallbackStudentPhone: shareStudent.student_phone,
        type: 'student_portal_login',
        data: {
          studentName: shareStudent.full_name,
          level: shareStudent.level,
          studentCode: shareStudent.student_code,
          studentPin: res.pinUsed || resolvedPin,
          portalUrl: getStudentLoginOrigin(),
        },
      });
    }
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

    const cleanParent10 = sanitizePhoneInput(parentPhone).slice(-10);
    const shouldProvisionParent =
      isOwner &&
      cleanParent10.length === 10 &&
      createParentLogin &&
      !selectedParentAccountId &&
      !livePhoneMatch?.matchedParent;

    if (shouldProvisionParent && !isValidParentPasscode(parentPasscodeInput)) {
      toast.error('Parent Portal Passcode must be exactly 6 digits.');
      return;
    }

    if (
      shouldProvisionParent &&
      parentEmailInput.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parentEmailInput.trim())
    ) {
      toast.error('Please enter a valid optional Parent Email or leave it blank.');
      return;
    }

    setSavingStudent(true);
    try {
      if (editingStudent) {
        const prevPhone10 = sanitizePhoneInput(editingStudent.parent_phone ?? '').slice(-10);
        const nextPhone10 = sanitizePhoneInput(parentPhone).slice(-10);
        const phoneChanged = prevPhone10 !== nextPhone10;
        const origParentId = editingStudent.parent_id ?? '';
        const dropdownChanged = selectedParentAccountId !== origParentId;

        const updatePatch: Partial<Student> & { newPin?: string } = {
          full_name: fullName.trim(),
          level: level.trim(),
          stream_or_board: streamOrBoard.trim() || null,
          usual_slot: usualSlot,
          monthly_fee: Number(monthlyFee) || 0,
          sibling_discount: Number(siblingDiscount) || 0,
          joined_at: joinedAt || getTodayISO(),
          preferred_payment_mode: preferredPayMode,
          parent_name: parentName.trim() || null,
          parent_phone: parentPhone.trim() || null,
          student_phone: studentPhone.trim() || null,
          student_portal_enabled: portalEnabled,
          portal_shared_with_parent: portalEnabled ? shareWithParent : false,
          newPin: /^\d{4}$/.test(pinInput) ? pinInput : undefined,
        };

        if (dropdownChanged) {
          updatePatch.parent_id = selectedParentAccountId || null;
        } else if (!phoneChanged && selectedParentAccountId) {
          updatePatch.parent_id = selectedParentAccountId;
        }

        const res = await updateStudent(editingStudent.id, updatePatch);
        if (!res.ok) {
          toast.error(res.error || 'Could not update student.');
          return;
        }

        let issuedFromEdit: { parentName: string; passcodeUsed?: string; createdNew?: boolean } | null = null;
        if (shouldProvisionParent) {
          const pRes = await createOrLinkParentForTutor({
            parentName: parentName.trim() || `${fullName.trim()} Parent`,
            parentPhone: cleanParent10,
            parentEmail: parentEmailInput.trim() || undefined,
            passcode: parentPasscodeInput.trim(),
            studentId: editingStudent.id,
          });
          if (!pRes.ok) {
            toast.warning(`Student updated, but Parent Login was not created: ${pRes.error}`);
          } else if (pRes.parentProfile) {
            issuedFromEdit = {
              parentName: pRes.parentProfile.full_name,
              passcodeUsed: pRes.passcodeUsed,
              createdNew: pRes.createdNew,
            };
          }
        }

        if (issuedFromEdit?.createdNew && issuedFromEdit.passcodeUsed) {
          toast.success(`Updated ${fullName.trim()} & created Parent Login!`);
          setCredentialsSummary({
            student: {
              ...editingStudent,
              ...updatePatch,
            },
            studentPin: portalEnabled
              ? (/^\d{4}$/.test(pinInput) ? pinInput : editingStudent.student_portal_pin ?? editingStudent.portal_pin_display ?? null)
              : null,
            parentName: issuedFromEdit.parentName,
            parentPhone: cleanParent10,
            parentPasscode: issuedFromEdit.passcodeUsed,
            parentCreatedNew: true,
            parentLinkedExisting: false,
          });
        } else if (phoneChanged && editingStudent.parent_id) {
          toast.success(
            `Updated ${fullName.trim()} — previous parent was safely unlinked and re-matched to the new mobile number.`
          );
        } else {
          toast.success(`Updated ${fullName.trim()}`);
        }
      } else {
        const resolvedPin = /^\d{4}$/.test(pinInput) ? pinInput : generateRandomPin();
        const created = await addStudent({
          full_name: fullName.trim(),
          level: level.trim(),
          stream_or_board: streamOrBoard.trim(),
          usual_slot: usualSlot,
          monthly_fee: Number(monthlyFee) || 0,
          sibling_discount: Number(siblingDiscount) || 0,
          joined_at: joinedAt || getTodayISO(),
          preferred_payment_mode: preferredPayMode,
          parent_name: parentName.trim(),
          parent_phone: parentPhone.trim(),
          student_phone: studentPhone.trim(),
          student_portal_enabled: portalEnabled,
          portal_shared_with_parent: portalEnabled ? shareWithParent : false,
          pin: resolvedPin,
        });
        if (created) {
          let finalParentName = parentName.trim() || 'Parent / Guardian';
          let parentCreatedNew = false;
          let parentLinkedExisting = Boolean(created.parent_id);
          let parentPasscodeUsed: string | undefined;

          if (selectedParentAccountId && created.parent_id !== selectedParentAccountId) {
            const linkedRes = await linkStudentToParentAccount(created.id, selectedParentAccountId);
            if (linkedRes.ok) parentLinkedExisting = true;
            const matched = tuitionParents.find((p) => p.id === selectedParentAccountId);
            if (matched) finalParentName = matched.full_name;
          } else if (shouldProvisionParent) {
            const parentRes = await createOrLinkParentForTutor({
              parentName: finalParentName,
              parentPhone: cleanParent10,
              parentEmail: parentEmailInput.trim() || undefined,
              passcode: parentPasscodeInput.trim(),
              studentId: created.id,
            });
            if (!parentRes.ok) {
              toast.warning(
                `${created.full_name} enrolled, but Parent Login couldn't be created: ${parentRes.error}`
              );
            } else if (parentRes.parentProfile) {
              finalParentName = parentRes.parentProfile.full_name;
              parentCreatedNew = Boolean(parentRes.createdNew);
              parentLinkedExisting = !parentRes.createdNew;
              parentPasscodeUsed = parentRes.passcodeUsed;
            }
          } else if (livePhoneMatch?.matchedParent) {
            finalParentName = livePhoneMatch.matchedParent.full_name;
            parentLinkedExisting = true;
          }

          toast.success(
            `Enrolled ${created.full_name} (${created.student_code})${
              created.student_portal_enabled ? ` · Student PIN: ${resolvedPin}` : ''
            }`
          );

          if (created.student_portal_enabled || parentCreatedNew || cleanParent10.length === 10) {
            setCredentialsSummary({
              student: created,
              studentPin: created.student_portal_enabled ? resolvedPin : null,
              parentName: finalParentName,
              parentPhone: cleanParent10 || sanitizePhoneInput(created.student_phone ?? '').slice(-10),
              parentPasscode: parentPasscodeUsed,
              parentCreatedNew,
              parentLinkedExisting,
            });
          }
        }
      }
      setFormOpen(false);
    } finally {
      setSavingStudent(false);
    }
  };

  const drawerStats = useMemo(() => {
    if (!drawerStudent) return null;
    const attStats = computeStudentAttendanceStats(drawerStudent, attendance);
    const stuFees = fees.filter((f) => f.student_id === drawerStudent.id);
    const stuScores = testScores.filter((ts) => {
      if (ts.student_id !== drawerStudent.id) return false;
      const t = tests.find((test) => test.id === ts.test_id);
      return !t?.test_date || isStudentJoinedOnDate(drawerStudent, t.test_date);
    });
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
    const hwDoneCount = stuHw.filter(
      (h) =>
        homeworkStatus.find(
          (hs) => hs.homework_id === h.id && hs.student_id === drawerStudent.id
        )?.status === 'checked'
    ).length;
    return {
      stuAtt: attStats.records,
      attPct: attStats.percent,
      attPresent: attStats.presentCount,
      attTotal: attStats.totalCount,
      stuFees,
      stuScores,
      chartData,
      stuHw,
      hwDoneCount,
    };
  }, [drawerStudent, attendance, fees, testScores, tests, homework, homeworkStatus]);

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
          <div className="flex flex-wrap items-center gap-2">
            {activeTuition && filteredStudents.length > 0 && (
              <button
                type="button"
                disabled={printingQrPdf}
                onClick={async () => {
                  setPrintingQrPdf(true);
                  try {
                    await downloadStudentQrIdCardsPDF({
                      tuition: activeTuition,
                      students: filteredStudents,
                    });
                    toast.success(`Downloaded printable Door Check-In QR cards for ${filteredStudents.length} student(s)!`);
                  } finally {
                    setPrintingQrPdf(false);
                  }
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#1D4ED8] dark:text-sky-300 hover:bg-[#E0F2FE] disabled:opacity-50 cursor-pointer"
              >
                <QrCode className="h-4 w-4" />
                {printingQrPdf ? 'Building QR PDF...' : 'Print QR ID Badges'}
              </button>
            )}
            {canEditStudents && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-4 py-2.5 text-sm font-semibold text-white shadow-sm cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                Add Student
              </button>
            )}
          </div>
        </div>

        <PeopleSubNav active="students" />

        {/* Registered Parents Awaiting Child Match */}
        {unlinkedParents.length > 0 && (
          <div className="rounded-2xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#92400E] dark:text-amber-200 flex items-center gap-1.5">
                  <Link2 className="h-4 w-4 text-[#B45309]" />
                  Registered Parents Awaiting Child Link ({unlinkedParents.length})
                </h2>
                <p className="text-xs text-[#92400E]/90 dark:text-amber-300/90 mt-0.5">
                  These parents joined via your invite code but don&apos;t match an enrolled child&apos;s phone yet — link or enroll their child in 1 click.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {unlinkedParents.map((par) => (
                <div
                  key={par.id}
                  className="rounded-xl border border-[#FDE68A]/80 dark:border-amber-800/60 bg-white dark:bg-[#121215] p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5"
                >
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-sm text-[#09090B] dark:text-white">{par.full_name}</p>
                    <p className="text-[#52525B] dark:text-zinc-400">
                      Mobile: <span className="font-mono-num font-semibold text-[#09090B] dark:text-zinc-200">{par.phone || 'Not set'}</span> · {par.email}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {unlinkedStudents.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={async (e) => {
                          const sid = e.target.value;
                          if (!sid) return;
                          const r = await linkStudentToParentAccount(sid, par.id);
                          if (r.ok) {
                            toast.success(`Linked ${par.full_name} to student profile!`);
                          } else {
                            toast.error(r.error || 'Could not link parent.');
                          }
                        }}
                        className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-1.5 text-xs font-semibold outline-none"
                      >
                        <option value="">Link to existing student...</option>
                        {unlinkedStudents.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.full_name} ({st.student_code} · {st.level})
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => openAddModalForParent(par)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" /> + Enroll Child
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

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

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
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

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#52525B] dark:text-zinc-400 font-medium">Parent App Link:</span>
              {([
                { key: 'all', label: 'All' },
                { key: 'linked', label: 'Linked ✓' },
                { key: 'unlinked', label: `Not Linked (${unlinkedStudents.length})` },
              ] as const).map((pl) => (
                <button
                  key={pl.key}
                  type="button"
                  onClick={() => setParentLinkFilter(pl.key)}
                  className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                    parentLinkFilter === pl.key
                      ? pl.key === 'unlinked'
                        ? 'bg-[#B45309] text-white'
                        : 'bg-[#059669] text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-[#52525B] dark:text-zinc-300'
                  }`}
                >
                  {pl.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {students.length > 0 && (
          <AlphabetJumpBar
            students={baseFilteredStudents}
            selectedLetter={selectedLetter}
            onSelectLetter={setSelectedLetter}
          />
        )}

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
        ) : filteredStudents.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[#09090B] dark:text-white">
              No students match the current A–Z / search filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedLetter('All');
                setSearchQuery('');
                setLevelFilter('All');
                setSlotFilter('All');
                setPayPrefFilter('all');
                setPortalFilter('all');
                setParentLinkFilter('all');
              }}
              className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-xs font-semibold hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Table (A-Z Grouped with Alphabet Headers) */}
            <div className="hidden md:block rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] overflow-hidden shadow-editorial">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#F9F9FB] dark:bg-zinc-900/70 text-xs uppercase text-[#52525B] dark:text-zinc-400 border-b border-[#E4E4E7] dark:border-white/[0.06]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Student</th>
                    <th className="px-4 py-3 font-semibold">Level / Course</th>
                    <th className="px-4 py-3 font-semibold">Usual Slot</th>
                    {canViewFees && <th className="px-4 py-3 font-semibold">Net Fee</th>}
                    {canViewFees && <th className="px-4 py-3 font-semibold">Pay Mode</th>}
                    <th className="px-4 py-3 font-semibold">Parent / Contact</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
                  {groupedStudents.map((group) => (
                    <React.Fragment key={`desktop-grp-${group.letter}`}>
                      <tr className="bg-[#F8FAFC] dark:bg-white/[0.03] border-y border-[#E4E4E7] dark:border-white/[0.06]">
                        <td colSpan={canViewFees ? 7 : 5} className="px-4 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="h-6 w-6 rounded-lg bg-[#1D4ED8]/10 dark:bg-blue-500/15 border border-[#1D4ED8]/25 dark:border-blue-500/30 inline-flex items-center justify-center text-xs font-mono font-bold text-[#1D4ED8] dark:text-blue-400">
                                {group.letter}
                              </span>
                              <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                                Students starting with &ldquo;{group.letter}&rdquo;
                              </span>
                            </div>
                            <span className="text-[11px] font-mono-num text-zinc-500 dark:text-zinc-400">
                              {group.items.length} {group.items.length === 1 ? 'student' : 'students'}
                            </span>
                          </div>
                        </td>
                      </tr>
                      {group.items.map((stu) => {
                        const netFee = computeNetMonthlyFee(stu.monthly_fee, stu.sibling_discount);
                        const xp = getStudentXpSummary(stu.stars_count);
                        return (
                          <tr
                            key={stu.id}
                            onClick={() => {
                              setDrawerStudentId(stu.id);
                              setDrawerTab('overview');
                            }}
                            className="hover:bg-[#F9F9FB] dark:hover:bg-zinc-900/50 cursor-pointer transition-colors"
                          >
                            <td className="px-4 py-3">
                              <div className="font-semibold text-[#09090B] dark:text-white">{stu.full_name}</div>
                              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#52525B] dark:text-zinc-400 font-mono-num mt-0.5">
                                <span>{stu.student_code}</span>
                                <span className="text-[10px] font-sans text-zinc-400 dark:text-zinc-500">
                                  · Joined {formatJoinDateShort(stu.joined_at)}
                                </span>
                                <span className="rounded bg-[#FFFBEB] dark:bg-amber-950/50 border border-[#FDE68A] dark:border-amber-800 px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309] dark:text-amber-300">
                                  ⭐ {xp.stars} · Lv {xp.level} ({xp.totalXp} XP)
                                </span>
                                {stu.student_portal_enabled && (
                                  <span className="rounded bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-[#0369A1] dark:text-sky-300">
                                    Portal ON
                                  </span>
                                )}
                                {stu.student_portal_enabled && stu.portal_shared_with_parent && (
                                  <span className="rounded bg-[#ECFDF5] dark:bg-emerald-950/60 border border-[#A7F3D0] dark:border-emerald-800 px-1.5 py-0.5 text-[10px] font-sans font-semibold text-[#059669] dark:text-emerald-300">
                                    Shared to Parent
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
                        {canViewFees && (
                          <td className="px-4 py-3 font-mono-num font-semibold">
                            {formatINR(netFee)}
                            {stu.sibling_discount > 0 && (
                              <span className="block text-[10px] font-sans font-normal text-[#059669]">
                                -{formatINR(stu.sibling_discount)} sibling disc.
                              </span>
                            )}
                          </td>
                        )}
                        {canViewFees && (
                          <td className="px-4 py-3">
                            <PaymentModeBadge mode={stu.preferred_payment_mode} />
                          </td>
                        )}
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-[#09090B] dark:text-zinc-200 flex flex-wrap items-center gap-1.5">
                            <span>{stu.parent_name || 'Self-Managed'}</span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                stu.unlinked_by_parent_at
                                  ? 'bg-[#FFF1F2] text-[#BE123C] dark:bg-rose-950/60 dark:text-rose-300'
                                  : stu.parent_id
                                    ? 'bg-[#ECFDF5] text-[#059669] dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-[#FFFBEB] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300'
                              }`}
                            >
                              {stu.unlinked_by_parent_at
                                ? `Unlinked by ${stu.unlinked_by_parent_name || 'Parent'}`
                                : stu.parent_id
                                  ? 'Parent Linked'
                                  : 'Not Linked'}
                            </span>
                          </div>
                          <div className="font-mono-num text-[#52525B] dark:text-zinc-400">
                            {stu.parent_phone || stu.student_phone || '-'}
                            {stu.unlinked_by_parent_at && stu.unlinked_phone_snapshot && (
                              <span className="block text-[10px] font-sans text-[#BE123C]">
                                Cleared wrong no: {stu.unlinked_phone_snapshot}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isOwner && !stu.parent_id && (stu.parent_phone || stu.student_phone) && (
                              <button
                                type="button"
                                disabled={issuingParentForId === stu.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleIssueParentLoginForStudent(stu);
                                }}
                                title="Create tutor-issued Parent Mobile & 6-digit Passcode login"
                                className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] hover:bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
                              >
                                <KeyRound className="h-3 w-3" />{' '}
                                {issuingParentForId === stu.id ? 'Creating...' : 'Parent Login'}
                              </button>
                            )}
                            {canEditStudents && (
                              <>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openShareModal(stu);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/50 px-2.5 py-1.5 text-xs font-semibold text-[#1D4ED8] dark:text-sky-300 hover:bg-sky-100/70 cursor-pointer"
                                >
                                  <Share2 className="h-3 w-3" /> Share Login
                                </button>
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
                                <button
                                  type="button"
                                  title={`Remove ${stu.full_name} from class`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRemoveTargetStudent(stu);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] dark:border-rose-900 bg-[#FFF1F2] dark:bg-rose-950/40 px-2.5 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                                >
                                  <Trash2 className="h-3 w-3" /> Remove
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Cards (A-Z Grouped with Alphabet Headers) */}
            <div className="md:hidden space-y-4">
              {groupedStudents.map((group) => (
                <div key={`mobile-grp-${group.letter}`} className="space-y-2.5">
                  <AlphabetSectionHeader letter={group.letter} count={group.items.length} />
                  {group.items.map((stu) => {
                    const netFee = computeNetMonthlyFee(stu.monthly_fee, stu.sibling_discount);
                    const xp = getStudentXpSummary(stu.stars_count);
                    return (
                      <div
                        key={stu.id}
                        onClick={() => {
                          setDrawerStudentId(stu.id);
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
                              {stu.student_code} · {stu.usual_slot} · Joined {formatJoinDateShort(stu.joined_at)}
                            </p>
                          </div>
                      <span className="rounded-lg bg-[#F0F9FF] dark:bg-sky-950/60 border border-[#BAE6FD] dark:border-sky-800/60 px-2.5 py-1 text-xs font-semibold text-[#0369A1] dark:text-sky-300">
                        {stu.level}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                      <span className="rounded-full bg-[#FFFBEB] dark:bg-amber-950/60 border border-[#FDE68A] dark:border-amber-800 px-2 py-0.5 font-mono-num text-[#B45309] dark:text-amber-300">
                        ⭐ {xp.stars} · Lv {xp.level} ({xp.totalXp} XP)
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 ${
                          stu.unlinked_by_parent_at
                            ? 'bg-[#FFF1F2] text-[#BE123C]'
                            : stu.parent_id
                              ? 'bg-[#ECFDF5] text-[#059669]'
                              : 'bg-[#FFFBEB] text-[#B45309]'
                        }`}
                      >
                        {stu.unlinked_by_parent_at
                          ? `Unlinked by ${stu.unlinked_by_parent_name || 'Parent'}`
                          : stu.parent_id
                            ? 'Parent Linked'
                            : 'Parent Not Linked'}
                      </span>
                      {stu.student_portal_enabled && (
                        <span className="rounded-full bg-[#F0F9FF] text-[#0369A1] px-2 py-0.5">
                          Portal ON {stu.portal_shared_with_parent ? '· Shared to Parent' : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {canViewFees ? (
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-sm font-bold">{formatINR(netFee)}/mo</span>
                          <PaymentModeBadge mode={stu.preferred_payment_mode} />
                        </div>
                      ) : (
                        <span className="text-xs text-[#52525B]">{stu.usual_slot}</span>
                      )}
                      <div className="flex items-center gap-1.5">
                        {isOwner && !stu.parent_id && (stu.parent_phone || stu.student_phone) && (
                          <button
                            type="button"
                            disabled={issuingParentForId === stu.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleIssueParentLoginForStudent(stu);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-60"
                          >
                            <KeyRound className="h-3 w-3" />{' '}
                            {issuingParentForId === stu.id ? 'Creating...' : 'Parent Login'}
                          </button>
                        )}
                        {canEditStudents && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openShareModal(stu);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-2.5 py-1 text-xs font-semibold text-[#1D4ED8]"
                            >
                              <Share2 className="h-3 w-3" /> Share
                            </button>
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
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRemoveTargetStudent(stu);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-2.5 py-1 text-xs font-semibold text-[#BE123C]"
                            >
                              <Trash2 className="h-3 w-3" /> Remove
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                    );
                  })}
                </div>
              ))}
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

          <div className="grid gap-3 sm:grid-cols-3">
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
            <div>
              <label className="block text-xs font-semibold mb-1">Joining Date *</label>
              <input
                type="date"
                required
                value={joinedAt}
                onChange={(e) => setJoinedAt(e.target.value)}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num outline-none"
              />
              <p className="mt-1 text-[10px] text-[#52525B] dark:text-zinc-400">
                Monthly fees bill from this month onward.
              </p>
            </div>
          </div>

          {tuitionParents.length > 0 && (
            <div>
              <label className="block text-xs font-semibold mb-1">
                Link to Registered Parent Account (Optional)
              </label>
              <select
                value={selectedParentAccountId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedParentAccountId(val);
                  const chosen = tuitionParents.find((p) => p.id === val);
                  if (chosen) {
                    if (!parentName.trim()) setParentName(chosen.full_name);
                    if (chosen.phone) setParentPhone(chosen.phone);
                  }
                }}
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-xs sm:text-sm outline-none"
              >
                <option value="">Auto-match by Parent Phone below</option>
                {tuitionParents.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.phone || formatParentDisplayEmail(p.email) || 'Parent Portal'})
                  </option>
                ))}
              </select>
            </div>
          )}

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

          {livePhoneMatch && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs flex items-start gap-2 ${
                livePhoneMatch.nameMismatch
                  ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                  : livePhoneMatch.matchedParent
                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
                    : livePhoneMatch.matchedSiblings.length > 0
                      ? 'border-[#BAE6FD] bg-[#F0F9FF] text-[#0369A1] dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200'
                      : 'border-[#E4E4E7] bg-[#F9F9FB] text-[#52525B] dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-400'
              }`}
            >
              {livePhoneMatch.nameMismatch ? (
                <>
                  <AlertTriangle className="h-4 w-4 text-[#B45309] shrink-0 mt-0.5" />
                  <span>
                    <strong>Caution — Name Mismatch:</strong> This mobile belongs to registered parent{' '}
                    <strong>{livePhoneMatch.matchedParent!.full_name}</strong>. Confirm the 10 digits before saving so another family doesn&apos;t see this child!
                  </span>
                </>
              ) : livePhoneMatch.matchedParent ? (
                <>
                  <Check className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                  <span>
                    Matches registered Parent Portal account:{' '}
                    <strong>{livePhoneMatch.matchedParent.full_name}</strong> (auto-links immediately).
                  </span>
                </>
              ) : livePhoneMatch.matchedSiblings.length > 0 ? (
                <>
                  <Check className="h-4 w-4 text-[#1D4ED8] shrink-0 mt-0.5" />
                  <span>
                    Matches existing sibling family:{' '}
                    <strong>
                      {livePhoneMatch.matchedSiblings.map((s) => s.full_name).join(', ')}
                    </strong>
                  </span>
                </>
              ) : (
                <span>
                  New parent family — enable <strong>Create Parent Portal Login</strong> below to issue their Mobile + 6-digit Passcode directly.
                </span>
              )}
            </div>
          )}

          {isOwner &&
            sanitizePhoneInput(parentPhone).slice(-10).length === 10 &&
            !selectedParentAccountId &&
            !livePhoneMatch?.matchedParent &&
            (!editingStudent || !editingStudent.parent_id) && (
              <div className="rounded-2xl border border-[#BAE6FD] dark:border-sky-800/70 bg-[#F0F9FF]/70 dark:bg-sky-950/30 p-3.5 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                      Create Parent Portal Login (24h Temporary Passcode)
                    </p>
                    <p className="text-xs text-[#52525B] dark:text-zinc-400">
                      Issue a tutor-verified 24-hour temporary passcode — parent sets their own private 6-digit PIN within 24h (auto-logout if unchanged).
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={createParentLogin}
                    onChange={(e) => setCreateParentLogin(e.target.checked)}
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                </label>

                {createParentLogin && (
                  <div className="grid gap-3 sm:grid-cols-2 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#0369A1] dark:text-sky-300 mb-1">
                        24h Temporary 6-Digit Passcode *
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={parentPasscodeInput}
                          onChange={(e) =>
                            setParentPasscodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                          }
                          placeholder="6-digit passcode"
                          className="w-full rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-1.5 text-sm font-mono-num tracking-widest outline-none focus:border-[#1D4ED8]"
                        />
                        <button
                          type="button"
                          onClick={() => setParentPasscodeInput(generateParentPasscode())}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-2.5 py-1.5 text-xs font-semibold hover:border-[#1D4ED8] shrink-0 cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3 text-[#1D4ED8]" /> New
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#52525B] dark:text-zinc-400 mb-1">
                        Parent Recovery Email (Optional)
                      </label>
                      <input
                        type="email"
                        value={parentEmailInput}
                        onChange={(e) => setParentEmailInput(e.target.value)}
                        placeholder="Optional — leave empty for mobile-only"
                        className="w-full rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-1.5 text-xs outline-none focus:border-[#1D4ED8]"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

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
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-end gap-3">
                  <KeyRound className="h-4 w-4 text-[#1D4ED8] shrink-0 mb-2" />
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52525B]">
                      4-Digit Student PIN {editingStudent ? '(Enter new to reset or keep existing)' : ''}
                    </label>
                    <input
                      type="text"
                      maxLength={4}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="e.g. 1234"
                      className="mt-0.5 w-36 rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-1.5 text-sm font-mono-num tracking-widest outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setPinInput(generateRandomPin())}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-2.5 py-1.5 text-xs font-semibold hover:border-[#1D4ED8] cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3 text-[#1D4ED8]" /> Generate PIN
                  </button>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-[#09090B] dark:text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={shareWithParent}
                    onChange={(e) => setShareWithParent(e.target.checked)}
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                  <span>Share Student ID &amp; 4-digit PIN inside Parent Portal</span>
                </label>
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
              disabled={savingStudent}
              className="rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-5 py-2 text-sm font-semibold text-white shadow-sm disabled:opacity-60 cursor-pointer"
            >
              {savingStudent
                ? 'Saving...'
                : editingStudent
                  ? 'Save Changes'
                  : 'Enroll Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Post-Enrollment / Parent Credentials Ready Modal */}
      <Modal
        open={Boolean(credentialsSummary)}
        onClose={() => {
          setCredentialsSummary(null);
          setCopiedSummaryKind(null);
        }}
        title={
          credentialsSummary
            ? `Portal Credentials Ready — ${credentialsSummary.student.full_name}`
            : 'Portal Credentials Ready'
        }
        subtitle="Parent Portal and Student Portal have separate credentials — never share fee access with students."
        maxWidthClass="max-w-md"
      >
        {credentialsSummary && activeTuition && (
          <div className="space-y-4">
            {/* Parent Login Block */}
            {credentialsSummary.parentPhone && (
              <div className="rounded-2xl border border-[#A7F3D0] dark:border-emerald-800 bg-[#ECFDF5]/60 dark:bg-emerald-950/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#059669] dark:text-emerald-300">
                    Parent Portal Login
                  </span>
                  <span className="rounded-full bg-[#059669]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#059669] dark:text-emerald-300">
                    {credentialsSummary.parentCreatedNew
                      ? 'New Account Created ✓'
                      : 'Linked to Existing Parent ✓'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white dark:bg-[#121215] border border-[#E4E4E7] dark:border-white/10 p-2.5">
                    <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Parent Mobile (ID)</p>
                    <p className="font-mono-num font-bold text-sm text-[#09090B] dark:text-white mt-0.5">
                      {credentialsSummary.parentPhone}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-[#121215] border border-[#E4E4E7] dark:border-white/10 p-2.5">
                    <p className="text-[10px] text-[#52525B] dark:text-zinc-400">
                      {credentialsSummary.parentPasscode
                        ? '6-Digit Temp Passcode (24h)'
                        : '6-Digit Passcode'}
                    </p>
                    <p className="font-mono-num font-bold text-sm text-[#059669] dark:text-emerald-300 mt-0.5 tracking-wider">
                      {credentialsSummary.parentPasscode || 'Existing Passcode'}
                    </p>
                  </div>
                </div>

                {credentialsSummary.parentPasscode && (
                  <p className="text-[11px] text-[#047857] dark:text-emerald-300/90">
                    Temporary passcode expires in 24 hours — parent will be prompted to create their own private 6-digit PIN after sign-in.
                  </p>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const origin =
                        typeof window !== 'undefined'
                          ? window.location.origin
                          : 'https://batchflow-app.vercel.app';
                      const lines = [
                        `${activeTuition.name} — Parent Portal Login`,
                        `Parent: ${credentialsSummary.parentName} (for ${credentialsSummary.student.full_name})`,
                        `Login URL: ${origin}/login?portal=parent`,
                        `Mobile: ${credentialsSummary.parentPhone}`,
                        credentialsSummary.parentPasscode
                          ? `24h Temporary 6-Digit Passcode: ${credentialsSummary.parentPasscode} (change to your private 6-digit PIN within 24h)`
                          : `Passcode: Use your existing Parent Passcode (or ask coaching owner to reset)`,
                      ].join('\n');
                      try {
                        await navigator.clipboard.writeText(lines);
                        setCopiedSummaryKind('parent');
                        setTimeout(() => setCopiedSummaryKind(null), 1800);
                        toast.success('Parent Portal login copied!');
                      } catch {
                        toast.info('Copy the Parent Mobile & Passcode above manually.');
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {copiedSummaryKind === 'parent' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#059669]" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Parent
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const origin =
                        typeof window !== 'undefined'
                          ? window.location.origin
                          : 'https://batchflow-app.vercel.app';
                      sendWhatsAppNotification({
                        tuition: activeTuition,
                        recipientPhone: credentialsSummary.parentPhone,
                        fallbackStudentPhone: credentialsSummary.student.student_phone,
                        type: 'parent_portal_credentials',
                        data: {
                          studentName: credentialsSummary.student.full_name,
                          level: credentialsSummary.student.level,
                          parentPortalUrl: `${origin}/login?portal=parent`,
                          parentPhone: credentialsSummary.parentPhone,
                          parentPasscode: credentialsSummary.parentPasscode,
                        },
                      });
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5" /> WhatsApp Parent
                  </button>
                </div>
              </div>
            )}

            {/* Separate Student PIN Block */}
            {credentialsSummary.studentPin && (
              <div className="rounded-2xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF]/70 dark:bg-sky-950/30 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#1D4ED8] dark:text-sky-300">
                    Student Portal (No Fees Shown)
                  </span>
                  <span className="rounded-full bg-[#1D4ED8]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#1D4ED8] dark:text-sky-300">
                    Separate PIN
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-white dark:bg-[#121215] border border-[#E4E4E7] dark:border-white/10 p-2.5">
                    <p className="text-[10px] text-[#52525B] dark:text-zinc-400">Student ID</p>
                    <p className="font-mono-num font-bold text-sm text-[#09090B] dark:text-white mt-0.5">
                      {credentialsSummary.student.student_code}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white dark:bg-[#121215] border border-[#E4E4E7] dark:border-white/10 p-2.5">
                    <p className="text-[10px] text-[#52525B] dark:text-zinc-400">4-Digit PIN</p>
                    <p className="font-mono-num font-bold text-sm text-[#1D4ED8] dark:text-sky-300 mt-0.5 tracking-widest">
                      {credentialsSummary.studentPin}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await handleCopyCredentials(
                        credentialsSummary.student,
                        credentialsSummary.studentPin
                      );
                      setCopiedSummaryKind('student');
                      setTimeout(() => setCopiedSummaryKind(null), 1800);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {copiedSummaryKind === 'student' ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#059669]" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Student
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      sendWhatsAppNotification({
                        tuition: activeTuition,
                        recipientPhone: credentialsSummary.student.student_phone,
                        fallbackStudentPhone: credentialsSummary.parentPhone,
                        type: 'student_portal_login',
                        data: {
                          studentName: credentialsSummary.student.full_name,
                          level: credentialsSummary.student.level,
                          studentCode: credentialsSummary.student.student_code,
                          studentPin: credentialsSummary.studentPin ?? undefined,
                          portalUrl: getStudentLoginOrigin(),
                        },
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5" /> WhatsApp Student
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setCredentialsSummary(null);
                setCopiedSummaryKind(null);
              }}
              className="w-full rounded-xl bg-[#09090B] dark:bg-white dark:text-[#09090B] py-2.5 text-xs font-semibold text-white cursor-pointer"
            >
              Done
            </button>
          </div>
        )}
      </Modal>

      {/* Share Student Portal Login Modal */}
      <Modal
        open={Boolean(shareStudent)}
        onClose={() => setShareModalStudentId(null)}
        title={`Share Student Login — ${shareStudent?.full_name ?? ''}`}
        subtitle={`Student ID: ${shareStudent?.student_code ?? ''} · Push credentials to Parent Portal or send via WhatsApp`}
        maxWidthClass="max-w-md"
      >
        {shareStudent && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#52525B] dark:text-zinc-400">Student ID</span>
                <span className="font-mono-num font-bold text-sm text-[#09090B] dark:text-white">
                  {shareStudent.student_code}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#52525B] dark:text-zinc-400">Parent Portal Status</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    shareStudent.parent_id
                      ? 'bg-[#ECFDF5] text-[#059669]'
                      : 'bg-[#FFFBEB] text-[#B45309]'
                  }`}
                >
                  {shareStudent.parent_id ? 'Parent Linked ✓' : 'Parent Not Joined / Linked Yet'}
                </span>
              </div>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-[#E4E4E7] dark:border-white/10 p-3 cursor-pointer">
              <div>
                <p className="text-sm font-semibold">Student Portal Login Enabled</p>
                <p className="text-xs text-[#52525B] dark:text-zinc-400">
                  Allows logging in at /student-login (no fee info visible)
                </p>
              </div>
              <input
                type="checkbox"
                checked={shareModalEnablePortal}
                onChange={(e) => setShareModalEnablePortal(e.target.checked)}
                className="h-4 w-4 accent-[#1D4ED8]"
              />
            </label>

            {shareModalEnablePortal && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold">4-Digit Student Access PIN *</label>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={sharePinReveal ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={4}
                        value={shareModalPin}
                        onChange={(e) =>
                          setShareModalPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        placeholder="Enter 4-digit PIN"
                        className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 pr-9 text-sm font-mono-num tracking-widest outline-none focus:border-[#1D4ED8]"
                      />
                      <button
                        type="button"
                        onClick={() => setSharePinReveal(!sharePinReveal)}
                        aria-label={sharePinReveal ? 'Hide PIN' : 'Show PIN'}
                        className="absolute right-2.5 top-2 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                      >
                        {sharePinReveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShareModalPin(generateRandomPin());
                        setSharePinReveal(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-3 py-2 text-xs font-semibold hover:border-[#1D4ED8] cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-[#1D4ED8]" /> Generate
                    </button>
                  </div>
                  {!shareModalPin && shareStudent.student_portal_enabled && (
                    <p className="text-[11px] text-[#B45309] dark:text-amber-300">
                      Set or generate a 4-digit PIN once so it can be shared cleanly to the Parent Portal &amp; WhatsApp.
                    </p>
                  )}
                </div>

                <label className="flex items-center justify-between rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF]/60 dark:bg-sky-950/30 p-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-semibold text-[#09090B] dark:text-white">
                      Show inside Parent Portal
                    </p>
                    <p className="text-xs text-[#52525B] dark:text-zinc-400">
                      Parent sees Student ID &amp; PIN card inside /parent
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={shareModalVisibleToParent}
                    onChange={(e) => setShareModalVisibleToParent(e.target.checked)}
                    className="h-4 w-4 accent-[#1D4ED8]"
                  />
                </label>
              </>
            )}

            <div className="grid gap-2 pt-1 sm:grid-cols-2">
              <button
                type="button"
                disabled={shareSaving}
                onClick={() => handleShareSave(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                {shareSaving ? 'Saving...' : 'Save & Share to Parent'}
              </button>

              <button
                type="button"
                disabled={shareSaving}
                onClick={() => handleShareSave(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                <WhatsAppIcon className="h-4 w-4" /> Save &amp; WhatsApp
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleCopyCredentials(shareStudent, shareModalPin || undefined)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E4E4E7] dark:border-white/10 py-2 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-900 cursor-pointer"
            >
              {copiedId === shareStudent.id ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#059669]" /> Copied Login Credentials!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" /> Copy Student ID, PIN &amp; Login Link
                </>
              )}
            </button>
          </div>
        )}
      </Modal>

      {/* Rich Student 360 Drawer with Obsidian TiltedCard */}
      <Modal
        open={Boolean(drawerStudent)}
        onClose={() => setDrawerStudentId(null)}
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
                        {drawerStats.attPresent}/{drawerStats.attTotal} sessions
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
                  {(() => {
                    const xp = getStudentXpSummary(drawerStudent.stars_count);
                    return (
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Flame className="h-3.5 w-3.5 text-amber-400" /> {drawerStudent.streak_days} Day Streak
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Star className="h-3.5 w-3.5 text-yellow-300" /> {xp.stars} Stars · Lv {xp.level} ({xp.totalXp} XP)
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <BookOpen className="h-3.5 w-3.5 text-sky-300" /> {drawerStats.hwDoneCount} HW Done
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <CalendarCheck2 className="h-3.5 w-3.5 text-emerald-400" /> {drawerStats.attPct}% Att.
                        </span>
                      </div>
                    );
                  })()}
                  <span className="text-[10px] text-sky-200 bg-white/10 px-2 py-0.5 rounded-full">
                    Tap card to flip ↻
                  </span>
                </div>
              </div>
            </TiltedCard>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 p-1">
                {(['overview', ...(canViewFees ? ['fees'] : []), 'attendance', 'homework'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setDrawerTab(t as 'overview' | 'fees' | 'attendance' | 'homework')}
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

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const payload = buildStudentProgressPayload({
                      student: drawerStudent,
                      attendance,
                      homework,
                      homeworkStatus,
                      tests,
                      testScores,
                      quizzes,
                      quizAttempts,
                      todayISO: getTodayISO(),
                    });
                    downloadProgressReportPDF({
                      tuition: activeTuition,
                      student: drawerStudent,
                      ...payload,
                    });
                    toast.success('Progress Report Card PDF downloaded!');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/60 px-3 py-1.5 text-xs font-semibold text-[#0369A1] dark:text-sky-300 cursor-pointer"
                >
                  <FileDown className="h-3.5 w-3.5" /> Report Card PDF
                </button>
                {canAccess('achievements') && (
                  <Link
                    href={`/tutor/achievements?studentId=${drawerStudent.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#FDE68A] dark:border-amber-800 bg-[#FFFBEB] dark:bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-[#B45309] dark:text-amber-300"
                  >
                    <Trophy className="h-3.5 w-3.5" /> Award Certificate
                  </Link>
                )}
                {canEditStudents && (
                  <button
                    type="button"
                    onClick={() => setRemoveTargetStudent(drawerStudent)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-900 bg-[#FFF1F2] dark:bg-rose-950/50 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove Student
                  </button>
                )}
              </div>
            </div>

            {drawerTab === 'overview' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[#52525B] dark:text-zinc-400">Parent Account Link</p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          drawerStudent.unlinked_by_parent_at
                            ? 'bg-[#FFF1F2] text-[#BE123C]'
                            : drawerStudent.parent_id
                              ? 'bg-[#ECFDF5] text-[#059669]'
                              : 'bg-[#FFFBEB] text-[#B45309]'
                        }`}
                      >
                        {drawerStudent.unlinked_by_parent_at
                          ? `Unlinked by ${drawerStudent.unlinked_by_parent_name || 'Parent'}`
                          : drawerStudent.parent_id
                            ? 'Linked ✓'
                            : 'Not Linked'}
                      </span>
                    </div>
                    <p className="font-semibold">{drawerStudent.parent_name || 'Self-Managed'}</p>
                    <p className="font-mono-num text-[#52525B] dark:text-zinc-400 inline-flex items-center gap-1">
                      <Phone className="h-3 w-3" /> {drawerStudent.parent_phone || drawerStudent.student_phone || '-'}
                    </p>
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      {drawerStudent.parent_id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const r = await linkStudentToParentAccount(drawerStudent.id, null);
                            if (r.ok) {
                              toast.info('Parent unlinked. Edit parent phone or invite the right parent.');
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] bg-[#FFF1F2] px-2 py-1 text-[11px] font-semibold text-[#BE123C] cursor-pointer"
                        >
                          <Unlink className="h-3 w-3" /> Unlink Parent
                        </button>
                      ) : isOwner && (drawerStudent.parent_phone || drawerStudent.student_phone) ? (
                        <button
                          type="button"
                          disabled={issuingParentForId === drawerStudent.id}
                          onClick={() => handleIssueParentLoginForStudent(drawerStudent)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <KeyRound className="h-3 w-3" />{' '}
                          {issuingParentForId === drawerStudent.id
                            ? 'Creating...'
                            : 'Create Parent Login'}
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {canViewFees ? (
                    <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 p-3">
                      <p className="text-[#52525B] dark:text-zinc-400">Fee Profile</p>
                      <p className="font-mono-num font-bold text-sm mt-1">
                        {formatINR(computeNetMonthlyFee(drawerStudent.monthly_fee, drawerStudent.sibling_discount))}/mo
                      </p>
                      <div className="mt-1">
                        <PaymentModeBadge mode={drawerStudent.preferred_payment_mode} />
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[#E4E4E7] dark:border-white/10 p-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[#52525B] dark:text-zinc-400">Door Check-In Pass</p>
                        <p className="font-mono-num font-bold text-sm mt-1">{drawerStudent.student_code}</p>
                        <p className="text-[11px] text-[#52525B]">Scan at Entrance</p>
                      </div>
                      <div className="rounded-lg bg-white p-1.5 border border-[#E4E4E7]">
                        <QRCodeSVG value={buildDoorQrToken(activeTuition.id, drawerStudent.student_code)} size={54} />
                      </div>
                    </div>
                  )}
                </div>

                {canViewFees && (
                  <div className="rounded-2xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900/50 p-3.5 flex items-center justify-between gap-3">
                    <div className="text-xs">
                      <p className="font-semibold text-[#09090B] dark:text-white flex items-center gap-1.5">
                        <QrCode className="h-4 w-4 text-[#1D4ED8]" /> Classroom Door Check-In QR Pass
                      </p>
                      <p className="text-[#52525B] dark:text-zinc-400 mt-0.5">
                        Scan with <strong>Attendance → 1-Sec QR Check-In</strong> to mark {drawerStudent.full_name} present in 1 second.
                      </p>
                    </div>
                    <div className="rounded-xl bg-white p-2 border border-[#E4E4E7] shrink-0">
                      <QRCodeSVG value={buildDoorQrToken(activeTuition.id, drawerStudent.student_code)} size={64} />
                    </div>
                  </div>
                )}

                {/* Student Portal & Parent Portal Link Box */}
                <div className="rounded-2xl border border-[#BAE6FD] dark:border-sky-800/70 bg-[#F0F9FF]/50 dark:bg-sky-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[#09090B] dark:text-white inline-flex items-center gap-1.5">
                        <KeyRound className="h-4 w-4 text-[#1D4ED8]" /> Student Portal &amp; Parent Link
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          drawerStudent.portal_shared_with_parent && drawerStudent.student_portal_enabled
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                        }`}
                      >
                        {drawerStudent.student_portal_enabled
                          ? drawerStudent.portal_shared_with_parent
                            ? 'Shared to Parent Portal'
                            : 'Portal ON · Not Shared Yet'
                          : 'Portal Disabled'}
                      </span>
                    </div>
                    <p className="text-[#52525B] dark:text-zinc-400">
                      Student ID: <strong className="font-mono-num text-[#09090B] dark:text-white">{drawerStudent.student_code}</strong> · PIN:{' '}
                      <strong className="font-mono-num text-[#09090B] dark:text-white">
                        {drawerStudent.student_portal_pin || drawerStudent.portal_pin_display || 'Not stored (click Share Login to set)'}
                      </strong>
                    </p>
                  </div>

                  {canEditStudents && (
                    <button
                      type="button"
                      onClick={() => openShareModal(drawerStudent)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] px-3.5 py-2 text-xs font-semibold text-white shrink-0 cursor-pointer"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Share / Manage Login
                    </button>
                  )}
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
                        {a.notes === AUTO_ABSENT_NOTE && (
                          <span className="ml-1.5 font-sans text-[10px] text-[#BE123C]">
                            (Auto EOD)
                          </span>
                        )}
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
                    const statusVal = st?.status ?? 'pending';
                    const isOverdue = isHomeworkOverdue(hw.due_date, statusVal);
                    return (
                      <div
                        key={hw.id}
                        className={`rounded-xl border p-3 text-xs space-y-1 ${
                          statusVal === 'checked'
                            ? 'border-[#6EE7B7] bg-[#ECFDF5]/80 dark:border-emerald-800 dark:bg-emerald-950/30'
                            : statusVal === 'needs_revision'
                              ? 'border-[#FDBA74] bg-[#FFFBEB]/90 dark:border-amber-700 dark:bg-amber-950/30'
                              : isOverdue
                                ? 'border-[#FDA4AF] bg-[#FFF1F2]/85 dark:border-rose-800 dark:bg-rose-950/30'
                                : 'border-[#E4E4E7] dark:border-white/10'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-sm inline-flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5 text-[#1D4ED8]" /> {hw.title}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-semibold ${
                              statusVal === 'checked'
                                ? 'bg-[#D1FAE5] text-[#047857]'
                                : statusVal === 'needs_revision'
                                  ? 'bg-[#FEF3C7] text-[#B45309]'
                                  : isOverdue
                                    ? 'bg-[#FFE4E6] text-[#BE123C]'
                                    : statusVal === 'submitted'
                                      ? 'bg-[#E0F2FE] text-[#0369A1]'
                                      : 'bg-zinc-100 dark:bg-zinc-800 text-[#52525B] dark:text-zinc-300'
                            }`}
                          >
                            {statusVal === 'checked'
                              ? 'Done ✓'
                              : statusVal === 'needs_revision'
                                ? 'Wrong · Resubmit ❌'
                                : isOverdue
                                  ? 'Overdue ❌'
                                  : statusVal === 'submitted'
                                    ? 'Submitted'
                                    : 'Pending'}
                          </span>
                        </div>
                        <p className="text-[#52525B] dark:text-zinc-400">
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

      {/* Remove Student Confirmation Modal */}
      <Modal
        open={Boolean(removeTargetStudent)}
        onClose={() => !removingStudent && setRemoveTargetStudent(null)}
        title={`Remove ${removeTargetStudent?.full_name ?? 'Student'} from Class?`}
        subtitle={`${removeTargetStudent?.student_code ?? ''} · ${removeTargetStudent?.level ?? ''}`}
        maxWidthClass="max-w-md"
      >
        {removeTargetStudent && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#FECDD3] dark:border-rose-900 bg-[#FFF1F2] dark:bg-rose-950/40 p-3.5 text-xs text-[#BE123C] dark:text-rose-200 space-y-1.5">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" /> Student Dropping Out?
              </p>
              <p>
                Removing permanently deletes <strong>{removeTargetStudent.full_name}</strong>&apos;s enrollment, attendance history, fees, homework submissions, and quiz records from this class and blocks Student Portal access.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={removingStudent}
                onClick={() => setRemoveTargetStudent(null)}
                className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingStudent}
                onClick={async () => {
                  setRemovingStudent(true);
                  const res = await removeStudentFromClass(removeTargetStudent.id);
                  setRemovingStudent(false);
                  if (!res.ok) {
                    toast.error(res.error || 'Could not remove student.');
                    return;
                  }
                  if (drawerStudentId === removeTargetStudent.id) {
                    setDrawerStudentId(null);
                  }
                  toast.success(`${removeTargetStudent.full_name} removed from class.`);
                  setRemoveTargetStudent(null);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-rose-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {removingStudent ? 'Removing...' : 'Remove Permanently'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
