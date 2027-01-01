'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Link2,
  Lock,
  MessageSquare,
  Phone,
  RefreshCw,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { PeopleSubNav } from '@/components/tutor/PeopleSubNav';
import { DeleteHoldButton } from '@/components/ui/DeleteHoldButton';
import { ExpandableSearch } from '@/components/ui/ExpandableSearch';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import {
  formatParentDisplayEmail,
  formatTempPasscodeRemaining,
  generateParentPasscode,
  isTempPasscodeExpired,
  isValidParentPasscode,
} from '@/lib/parent-auth';
import { isPrimaryTuitionOwner } from '@/lib/staff-permissions';
import { sanitizePhoneInput } from '@/lib/phone';
import { computeNetMonthlyFee, formatINR, getCurrentBillingMonth } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { Profile, Student } from '@/types/database';

interface FamilyGroup {
  key: string;
  parentProfile: Profile | null;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  children: Student[];
  monthlyTotal: number;
  totalDue: number;
  totalPaid: number;
  totalPending: number;
  hasUnlinkAlert: boolean;
}

export default function TutorParentsDirectoryPage() {
  const {
    currentUser,
    activeTuition,
    students,
    fees,
    tuitionParents,
    parentResetRequests,
    linkStudentToParentAccount,
    createOrLinkParentForTutor,
    resetParentPasscodeForTutor,
    dismissParentResetRequest,
    sendPortalMessage,
    removeParentFromClass,
    removeStudentsFromClass,
    canAccess,
  } = useClassora();

  const isOwner = isPrimaryTuitionOwner(currentUser, activeTuition);
  const canParents = canAccess('parents');
  const canViewFees = canAccess('fees');
  const canRemoveFamilies = isOwner || (canAccess('parents') && canAccess('students_edit'));

  const currMonth = getCurrentBillingMonth();
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'joined' | 'unjoined' | 'pending_fees' | 'paid'>('all');

  // Remove dropped parent / family modal
  const [removeTargetFamily, setRemoveTargetFamily] = useState<FamilyGroup | null>(null);
  const [alsoRemoveChildren, setAlsoRemoveChildren] = useState(true);
  const [removingFamily, setRemovingFamily] = useState(false);

  // Quick Message Modal
  const [msgTargetParent, setMsgTargetParent] = useState<FamilyGroup | null>(null);
  const [msgTitle, setMsgTitle] = useState('');
  const [msgBody, setMsgBody] = useState('');
  const [msgImportant, setMsgImportant] = useState(false);
  const [msgSending, setMsgSending] = useState(false);

  // Parent Passcode & Credentials Modal
  const [passcodeFamily, setPasscodeFamily] = useState<FamilyGroup | null>(null);
  const [activeResetRequestId, setActiveResetRequestId] = useState<string | null>(null);
  const [passcodeDraft, setPasscodeDraft] = useState('');
  const [issuedPasscode, setIssuedPasscode] = useState<string | null>(null);
  const [passcodeSaving, setPasscodeSaving] = useState(false);
  const [issuingFamilyKey, setIssuingFamilyKey] = useState<string | null>(null);
  const [copiedParentCreds, setCopiedParentCreds] = useState(false);

  const activeStudents = useMemo(() => students.filter((s) => s.is_active), [students]);

  const parentUnlinkedAlerts = useMemo(
    () => activeStudents.filter((s) => Boolean(s.unlinked_by_parent_at)),
    [activeStudents]
  );

  const unlinkedStudents = useMemo(
    () => activeStudents.filter((s) => !s.parent_id),
    [activeStudents]
  );

  const families = useMemo<FamilyGroup[]>(() => {
    const map = new Map<string, FamilyGroup>();

    const computeFeeStats = (childrenList: Student[]) => {
      if (!canViewFees) {
        return { totalDue: 0, totalPaid: 0, totalPending: 0, monthlyTotal: 0 };
      }
      const childIds = new Set(childrenList.map((c) => c.id));
      const familyFees = fees.filter((f) => childIds.has(f.student_id));
      const totalDue = familyFees.reduce((s, f) => s + Number(f.amount_due || 0), 0);
      const totalPaid = familyFees.reduce((s, f) => s + Number(f.amount_paid || 0), 0);
      const totalPending = familyFees.reduce(
        (s, f) => s + Math.max(0, Number(f.amount_due || 0) - Number(f.amount_paid || 0)),
        0
      );
      const monthlyTotal = childrenList.reduce(
        (s, c) => s + computeNetMonthlyFee(c.monthly_fee, c.sibling_discount),
        0
      );
      return { totalDue, totalPaid, totalPending, monthlyTotal };
    };

    // 1. Seed all registered Parent accounts first
    for (const prof of tuitionParents) {
      const linkedKids = activeStudents.filter((s) => s.parent_id === prof.id);
      const stats = computeFeeStats(linkedKids);
      map.set(`p:${prof.id}`, {
        key: `p:${prof.id}`,
        parentProfile: prof,
        parentName: prof.full_name,
        parentPhone: prof.phone || linkedKids[0]?.parent_phone || '',
        parentEmail: formatParentDisplayEmail(prof.email),
        children: linkedKids,
        ...stats,
        hasUnlinkAlert: linkedKids.some((c) => Boolean(c.unlinked_by_parent_at)),
      });
    }

    // 2. Group unlinked active students by normalized parent_phone (or standalone if no phone)
    for (const stu of activeStudents) {
      if (stu.parent_id && map.has(`p:${stu.parent_id}`)) continue;
      const clean10 = sanitizePhoneInput(stu.parent_phone ?? '').slice(-10);
      const key = clean10.length === 10 ? `ph:${clean10}` : `s:${stu.id}`;
      const existing = map.get(key);
      const kids = existing ? [...existing.children, stu] : [stu];
      const stats = computeFeeStats(kids);

      map.set(key, {
        key,
        parentProfile: null,
        parentName:
          existing?.parentName ||
          stu.parent_name ||
          (clean10 ? 'Parent (Not Joined App Yet)' : 'Self-Managed / No Parent'),
        parentPhone: stu.parent_phone || existing?.parentPhone || '',
        parentEmail: '',
        children: kids,
        ...stats,
        hasUnlinkAlert: kids.some((c) => Boolean(c.unlinked_by_parent_at)),
      });
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.totalPending !== b.totalPending) return b.totalPending - a.totalPending;
      return a.parentName.localeCompare(b.parentName);
    });
  }, [tuitionParents, activeStudents, fees, canViewFees]);

  const filteredFamilies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return families.filter((fam) => {
      if (filter === 'joined' && !fam.parentProfile) return false;
      if (filter === 'unjoined' && fam.parentProfile) return false;
      if (filter === 'pending_fees' && fam.totalPending <= 0) return false;
      if (filter === 'paid' && !(fam.totalDue > 0 && fam.totalPending === 0)) return false;
      if (q) {
        const matchParent =
          fam.parentName.toLowerCase().includes(q) ||
          fam.parentPhone.includes(q) ||
          fam.parentEmail.toLowerCase().includes(q);
        const matchChild = fam.children.some(
          (c) =>
            c.full_name.toLowerCase().includes(q) ||
            c.student_code.toLowerCase().includes(q) ||
            c.level.toLowerCase().includes(q)
        );
        return matchParent || matchChild;
      }
      return true;
    });
  }, [families, filter, searchQuery]);

  const handleQuickSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgTargetParent?.parentProfile) return;
    setMsgSending(true);
    const res = await sendPortalMessage({
      parentIds: [msgTargetParent.parentProfile.id],
      studentId: msgTargetParent.children[0]?.id ?? null,
      title: msgTitle,
      body: msgBody,
      isImportant: msgImportant,
    });
    setMsgSending(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not send message.');
      return;
    }
    toast.success(`Message sent to ${msgTargetParent.parentName}!`);
    setMsgTargetParent(null);
    setMsgTitle('');
    setMsgBody('');
    setMsgImportant(false);
  };

  if (!canParents) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] mx-auto" />
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">Parent Directory Restricted</h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            Your Co-Teacher account does not have Parent Directory &amp; Linking permission.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell role="tutor" searchQuery={searchQuery} onSearchChange={setSearchQuery}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              Parents &amp; Families ({filteredFamilies.length})
            </h1>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              See every parent, their enrolled children, combined family fees, and send direct messages.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/tutor/students?add=1"
              className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:border-[#BE123C] transition-colors"
            >
              <UserPlus className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
              Enroll Student &amp; Parent
            </Link>
            <Link
              href="/tutor/messages"
              className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm w-fit"
            >
              <MessageSquare className="h-4 w-4" />
              Open Messages Inbox
            </Link>
          </div>
        </div>

        <PeopleSubNav active="parents" />

        {/* Alert: Parent Forgot Passcode Requests (Primary Owner Only) */}
        {isOwner && parentResetRequests.length > 0 && (
          <div className="rounded-2xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-[#B45309] dark:text-amber-300 flex items-center gap-2">
              <KeyRound className="h-4 w-4" />
              Pending Passcode Reset Requests ({parentResetRequests.length})
            </h2>
            <p className="text-xs text-[#92400E] dark:text-amber-200/90">
              These parents tapped &ldquo;Forgot passcode?&rdquo; using their registered mobile number. Only the Primary Coaching Owner can verify their call/message and issue a fresh 24-hour temporary 6-digit passcode.
            </p>
            <div className="space-y-2">
              {parentResetRequests.map((req) => {
                const reqPhone10 = sanitizePhoneInput(req.parent_phone).slice(-10);
                const matchedFam =
                  families.find(
                    (f) =>
                      (req.parent_id && f.parentProfile?.id === req.parent_id) ||
                      (reqPhone10.length === 10 &&
                        sanitizePhoneInput(f.parentPhone).slice(-10) === reqPhone10)
                  ) ?? null;

                return (
                  <div
                    key={req.id}
                    className="rounded-xl border border-[#FDE68A] dark:border-amber-800/60 bg-white dark:bg-[#19050B] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">
                        {req.parent_name || matchedFam?.parentName || 'Parent Account'}{' '}
                        <span className="font-mono-num text-xs text-[#5E454C] dark:text-rose-200/75">
                          ({reqPhone10 || req.parent_phone})
                        </span>
                      </p>
                      <p className="text-[#92400E] dark:text-amber-300 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> Requested{' '}
                          {new Date(req.requested_at).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {matchedFam && matchedFam.children.length > 0 && (
                          <span>
                            · Child: {matchedFam.children.map((c) => c.full_name).join(', ')}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          if (matchedFam?.parentProfile) {
                            setPasscodeFamily(matchedFam);
                            setActiveResetRequestId(req.id);
                            setPasscodeDraft(generateParentPasscode());
                            setIssuedPasscode(null);
                            setCopiedParentCreds(false);
                            return;
                          }
                          if (matchedFam && reqPhone10.length === 10) {
                            const freshCode = generateParentPasscode();
                            setIssuingFamilyKey(matchedFam.key);
                            const res = await createOrLinkParentForTutor({
                              parentName:
                                matchedFam.parentName && !matchedFam.parentName.includes('Not Joined')
                                  ? matchedFam.parentName
                                  : `${matchedFam.children[0]?.full_name || 'Student'} Parent`,
                              parentPhone: reqPhone10,
                              passcode: freshCode,
                              studentId: matchedFam.children[0]?.id,
                            });
                            setIssuingFamilyKey(null);
                            if (!res.ok || !res.parentProfile) {
                              toast.error(res.error || 'Could not create 24h temporary passcode.');
                              return;
                            }
                            await dismissParentResetRequest(req.id);
                            setPasscodeFamily({
                              ...matchedFam,
                              parentProfile: res.parentProfile,
                              parentName: res.parentProfile.full_name,
                              parentPhone: reqPhone10,
                            });
                            setPasscodeDraft(res.passcodeUsed || freshCode);
                            setIssuedPasscode(res.passcodeUsed || freshCode);
                            setCopiedParentCreds(false);
                            toast.success('24h temporary parent passcode created!');
                            return;
                          }
                          toast.error('No enrolled family matches this phone number yet.');
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#B45309] hover:bg-amber-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Issue 24h Temp Passcode
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await dismissParentResetRequest(req.id);
                          toast.success('Passcode reset request dismissed.');
                        }}
                        className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-2.5 py-1.5 text-xs font-semibold text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Alert: Students Unlinked by Wrong Parent ("Not my child") */}
        {parentUnlinkedAlerts.length > 0 && (
          <div className="rounded-2xl border border-[#FECDD3] dark:border-rose-900 bg-[#FFF1F2] dark:bg-rose-950/30 p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-[#BE123C] dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              Unlinked by Parent Alert ({parentUnlinkedAlerts.length})
            </h2>
            <p className="text-xs text-[#9F1239] dark:text-rose-300">
              These students were marked &ldquo;Not my child&rdquo; inside another parent&apos;s portal. Their previous wrong phone was cleared — please enter the real parent&apos;s phone number.
            </p>
            <div className="space-y-2">
              {parentUnlinkedAlerts.map((stu) => (
                <div
                  key={stu.id}
                  className="rounded-xl border border-[#FECDD3] dark:border-rose-800/70 bg-white dark:bg-[#19050B] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">
                      {stu.full_name}{' '}
                      <span className="font-mono-num text-xs text-[#5E454C]">({stu.student_code})</span>
                    </p>
                    <p className="text-[#BE123C] dark:text-rose-300">
                      Unlinked by <strong>{stu.unlinked_by_parent_name || 'Parent'}</strong>
                      {stu.unlinked_phone_snapshot
                        ? ` · Cleared wrong phone: ${stu.unlinked_phone_snapshot}`
                        : ''}
                    </p>
                  </div>
                  <Link
                    href={`/tutor/students?search=${encodeURIComponent(stu.student_code)}`}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#BE123C] hover:bg-rose-800 px-3 py-1.5 text-xs font-semibold text-white shrink-0 w-fit"
                  >
                    Fix Parent Phone →
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 flex flex-wrap items-center gap-3 shadow-editorial">
          <ExpandableSearch
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search parent, child, ID or mobile"
            expandedWidthClass="w-full sm:w-72"
          />

          <div className="flex flex-wrap gap-2 text-xs flex-1 min-w-0">
            {[
              { key: 'all' as const, label: `All Families (${families.length})` },
              { key: 'joined' as const, label: 'Parent Login Active ✓' },
              { key: 'unjoined' as const, label: 'Needs Parent Login' },
              { key: 'pending_fees' as const, label: 'Fees Pending' },
              { key: 'paid' as const, label: 'All Fees Paid ✓' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
                  filter === tab.key
                    ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white'
                    : 'bg-[#FAF5F5] dark:bg-[#260912] text-[#5E454C] dark:text-rose-200/80'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Family Cards List */}
        {filteredFamilies.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-12 text-center space-y-3">
            <UserCheck className="h-10 w-10 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
            <h2 className="text-lg font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              No Families Found
            </h2>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75 max-w-md mx-auto">
              Enroll students with 10-digit parent mobile numbers to automatically create Parent Portal logins and link siblings here.
            </p>
            <Link
              href="/tutor/students?add=1"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] px-4 py-2 text-xs font-semibold text-white shadow-sm"
            >
              <UserPlus className="h-3.5 w-3.5" /> Enroll First Student &amp; Parent
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFamilies.map((fam) => (
              <div
                key={fam.key}
                className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 sm:p-5 shadow-editorial space-y-3"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
                        {fam.parentName}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                          fam.parentProfile
                            ? 'text-[#059669] dark:text-emerald-300'
                            : 'text-[#B45309] dark:text-amber-300'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            fam.parentProfile ? 'bg-emerald-500' : 'bg-amber-500'
                          }`}
                        />
                        {fam.parentProfile ? 'Parent Login Ready' : 'No Login Yet'}
                      </span>
                      {fam.parentProfile?.must_change_passcode && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold border ${
                            isTempPasscodeExpired(fam.parentProfile)
                              ? 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3] dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70'
                              : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A] dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70'
                          }`}
                        >
                          <Clock className="h-2.5 w-2.5" />
                          {isTempPasscodeExpired(fam.parentProfile)
                            ? '24h Temp PIN Expired'
                            : `24h Temp PIN · ${formatTempPasscodeRemaining(fam.parentProfile.temp_passcode_expires_at)}`}
                        </span>
                      )}
                      {fam.children.length > 1 && (
                        <span className="text-[11px] font-semibold font-mono-num text-[#BE123C] dark:text-[#FDA4AF]">
                          · {fam.children.length} Siblings
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#5E454C] dark:text-rose-200/75">
                      <span className="inline-flex items-center gap-1 font-mono-num">
                        <Phone className="h-3 w-3" /> {fam.parentPhone || 'No mobile set'}
                      </span>
                      {fam.parentEmail && <span>· {fam.parentEmail}</span>}
                    </div>
                  </div>

                  {/* Family Fee Summary Badge & Quick Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {canViewFees && (
                      <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-1.5 text-xs">
                        <span className="text-[#5E454C] dark:text-rose-200/75">Family Fees: </span>
                        {fam.totalPending > 0 ? (
                          <strong className="font-mono-num text-[#BE123C] dark:text-rose-400">
                            {formatINR(fam.totalPending)} Pending
                          </strong>
                        ) : fam.totalDue > 0 ? (
                          <strong className="font-mono-num text-[#059669] dark:text-emerald-400 inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> {formatINR(fam.totalPaid)} Paid
                          </strong>
                        ) : (
                          <strong className="font-mono-num text-[#1B0D11] dark:text-[#FDF2F4]">
                            {formatINR(fam.monthlyTotal)}/mo
                          </strong>
                        )}
                      </div>
                    )}

                    {fam.parentProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setMsgTargetParent(fam);
                          setMsgTitle(fam.totalPending > 0 ? 'Fee Reminder' : '');
                          setMsgBody('');
                          setMsgImportant(false);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <MessageSquare className="h-3.5 w-3.5" /> Message
                      </button>
                    )}

                    {fam.parentProfile ? (
                      isOwner ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPasscodeFamily(fam);
                            setActiveResetRequestId(null);
                            setPasscodeDraft(generateParentPasscode());
                            setIssuedPasscode(null);
                            setCopiedParentCreds(false);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#260912] hover:border-[#BE123C] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                        >
                          <KeyRound className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" /> Passcode
                        </button>
                      ) : (
                        <span
                          title="Only the Primary Coaching Owner can issue or reset parent passcodes."
                          className="inline-flex items-center gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-1.5 text-[11px] font-medium text-[#765F66]"
                        >
                          <KeyRound className="h-3 w-3" /> Owner Only
                        </span>
                      )
                    ) : (
                      isOwner &&
                      sanitizePhoneInput(fam.parentPhone).slice(-10).length === 10 && (
                        <button
                          type="button"
                          disabled={issuingFamilyKey === fam.key}
                          onClick={async () => {
                            const clean10 = sanitizePhoneInput(fam.parentPhone).slice(-10);
                            const freshCode = generateParentPasscode();
                            setIssuingFamilyKey(fam.key);
                            const res = await createOrLinkParentForTutor({
                              parentName:
                                fam.parentName && !fam.parentName.includes('Not Joined')
                                  ? fam.parentName
                                  : `${fam.children[0]?.full_name || 'Student'} Parent`,
                              parentPhone: clean10,
                              passcode: freshCode,
                              studentId: fam.children[0]?.id,
                            });
                            setIssuingFamilyKey(null);
                            if (!res.ok || !res.parentProfile) {
                              toast.error(res.error || 'Could not create parent login.');
                              return;
                            }
                            toast.success(`24h Temp Parent Login created for ${res.parentProfile.full_name}!`);
                            setPasscodeFamily({
                              ...fam,
                              parentProfile: res.parentProfile,
                              parentName: res.parentProfile.full_name,
                              parentPhone: clean10,
                            });
                            setActiveResetRequestId(null);
                            setPasscodeDraft(res.passcodeUsed || freshCode);
                            setIssuedPasscode(res.passcodeUsed || freshCode);
                            setCopiedParentCreds(false);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          {issuingFamilyKey === fam.key ? 'Creating...' : 'Create Parent Login'}
                        </button>
                      )
                    )}

                    {canViewFees && (fam.parentPhone || fam.children[0]?.student_phone) && activeTuition && fam.totalPending > 0 && fam.children[0] && (
                      <button
                        type="button"
                        onClick={() => {
                          const childSummary = fam.children.map((c) => c.full_name).join(', ');
                          sendWhatsAppNotification({
                            tuition: activeTuition,
                            recipientPhone: fam.parentPhone,
                            fallbackStudentPhone: fam.children[0].student_phone,
                            type: 'fee_reminder',
                            data: {
                              studentName: childSummary || fam.parentName,
                              level: fam.children[0].level,
                              billingMonth: currMonth,
                              amountDue: fam.totalPending,
                            },
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        WhatsApp Fee Due
                      </button>
                    )}

                    {canRemoveFamilies && (fam.parentProfile || fam.children.length > 0) && (
                      <button
                        type="button"
                        onClick={() => {
                          setRemoveTargetFamily(fam);
                          setAlsoRemoveChildren(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-900 bg-[#FFF1F2] dark:bg-rose-950/40 hover:bg-rose-100 px-3 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    )}
                  </div>
                </div>

                {/* Linked Children Row */}
                {fam.children.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1 border-t border-rose-950/10 dark:border-rose-200/10">
                    {fam.children.map((child) => {
                      const childPending = fees
                        .filter((f) => f.student_id === child.id)
                        .reduce(
                          (s, f) => s + Math.max(0, Number(f.amount_due || 0) - Number(f.amount_paid || 0)),
                          0
                        );
                      return (
                        <Link
                          key={child.id}
                          href={`/tutor/students?search=${encodeURIComponent(child.student_code)}`}
                          className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-1.5 text-xs hover:border-[#BE123C] transition-colors"
                        >
                          <span className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                            {child.full_name}
                          </span>
                          <span className="text-[#5E454C] dark:text-rose-200/75">
                            {child.level}
                          </span>
                          <span className="font-mono-num text-[11px] text-[#BE123C] dark:text-[#FDA4AF]">
                            {child.student_code}
                          </span>
                          {canViewFees && (
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-mono-num font-semibold ${
                                childPending > 0
                                  ? 'text-[#BE123C] dark:text-rose-400'
                                  : 'text-[#059669] dark:text-emerald-300'
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  childPending > 0 ? 'bg-[#BE123C]' : 'bg-[#059669]'
                                }`}
                              />
                              {childPending > 0 ? `${formatINR(childPending)} due` : 'Paid ✓'}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rose-950/10 dark:border-rose-200/10 text-xs">
                    <span className="text-[#B45309] dark:text-amber-300 font-medium inline-flex items-center gap-1.5">
                      <Link2 className="h-3.5 w-3.5" /> No child matched to this parent account yet.
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {fam.parentProfile && unlinkedStudents.length > 0 && (
                        <select
                          defaultValue=""
                          onChange={async (e) => {
                            const sid = e.target.value;
                            if (!sid || !fam.parentProfile) return;
                            const r = await linkStudentToParentAccount(sid, fam.parentProfile.id);
                            if (r.ok) {
                              toast.success(`Linked child to ${fam.parentName}!`);
                            } else {
                              toast.error(r.error || 'Could not link student.');
                            }
                          }}
                          className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-1 text-xs font-semibold outline-none"
                        >
                          <option value="">Link existing student...</option>
                          {unlinkedStudents.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.full_name} ({st.student_code} · {st.level})
                            </option>
                          ))}
                        </select>
                      )}
                      <Link
                        href="/tutor/students"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#BE123C] dark:bg-[#E11D48] px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        <UserPlus className="h-3 w-3" /> Enroll Child
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Quick Message Modal */}
      <Modal
        open={Boolean(msgTargetParent)}
        onClose={() => setMsgTargetParent(null)}
        title={`Message ${msgTargetParent?.parentName ?? ''}`}
        subtitle="Delivers inside Parent Portal Inbox + triggers mobile push popup if enabled"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleQuickSendMessage} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Subject / Tag (Optional)</label>
            <input
              type="text"
              value={msgTitle}
              onChange={(e) => setMsgTitle(e.target.value)}
              placeholder="e.g., Fee Reminder, Test Tomorrow, Holiday Notice"
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Message *</label>
            <textarea
              rows={3}
              required
              value={msgBody}
              onChange={(e) => setMsgBody(e.target.value)}
              placeholder="Write your update for the parent..."
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3.5 py-2 text-sm outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            />
          </div>

          <label className="flex items-center justify-between rounded-xl border border-[#FECDD3] dark:border-rose-900/60 bg-[#FFF1F2]/60 dark:bg-rose-950/20 p-3 cursor-pointer">
            <div>
              <p className="text-xs font-bold text-[#BE123C] dark:text-rose-300">
                Mark as ! Important
              </p>
              <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75">
                Shows urgent <strong>! IMPORTANT</strong> badge on notification &amp; parent inbox (leave off for normal messages)
              </p>
            </div>
            <input
              type="checkbox"
              checked={msgImportant}
              onChange={(e) => setMsgImportant(e.target.checked)}
              className="h-4 w-4 accent-[#BE123C]"
            />
          </label>

          <button
            type="submit"
            disabled={msgSending}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {msgSending ? 'Sending...' : 'Send Message'}
          </button>
        </form>
      </Modal>

      {/* Remove Dropped Parent / Family Modal */}
      <Modal
        open={Boolean(removeTargetFamily)}
        onClose={() => !removingFamily && setRemoveTargetFamily(null)}
        title={`Remove ${removeTargetFamily?.parentName ?? 'Parent'} from Class?`}
        subtitle={
          removeTargetFamily?.children.length
            ? `Linked students: ${removeTargetFamily.children.map((c) => c.full_name).join(', ')}`
            : 'Parent account has no linked children'
        }
        maxWidthClass="max-w-md"
      >
        {removeTargetFamily && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#FECDD3] dark:border-rose-900 bg-[#FFF1F2] dark:bg-rose-950/40 p-3.5 text-xs text-[#BE123C] dark:text-rose-200 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 shrink-0" /> Parent &amp; Student Dropping Out?
              </p>
              <p>
                {removeTargetFamily.parentProfile
                  ? `This revokes ${removeTargetFamily.parentName}'s access to ${activeTuition?.name || 'this class'} and clears their class messages.`
                  : 'This removes the unlinked family record from your class.'}
              </p>
            </div>

            {removeTargetFamily.children.length > 0 && (
              <label className="flex items-start gap-2.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoRemoveChildren}
                  onChange={(e) => setAlsoRemoveChildren(e.target.checked)}
                  disabled={!removeTargetFamily.parentProfile}
                  className="mt-0.5 h-4 w-4 accent-[#BE123C]"
                />
                <span className="text-xs text-[#1B0D11] dark:text-rose-100">
                  <strong>
                    Also remove linked student
                    {removeTargetFamily.children.length > 1 ? 's' : ''} (
                    {removeTargetFamily.children.map((c) => c.full_name).join(', ')})
                  </strong>
                  <span className="block text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-0.5">
                    {removeTargetFamily.parentProfile
                      ? 'Uncheck only if the student is still attending with another guardian.'
                      : 'Required for unlinked family entries.'}
                  </span>
                </span>
              </label>
            )}

            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={removingFamily}
                onClick={() => setRemoveTargetFamily(null)}
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <DeleteHoldButton
                solid
                size="sm"
                label={removingFamily ? 'Removing...' : 'Hold to Confirm Remove'}
                doneLabel="Removed"
                disabled={removingFamily}
                onConfirmDelete={async () => {
                  setRemovingFamily(true);
                  if (removeTargetFamily.parentProfile) {
                    const res = await removeParentFromClass(
                      removeTargetFamily.parentProfile.id,
                      { removeStudents: alsoRemoveChildren }
                    );
                    setRemovingFamily(false);
                    if (!res.ok) {
                      toast.error(res.error || 'Could not remove parent.');
                      return;
                    }
                    toast.success(
                      alsoRemoveChildren && removeTargetFamily.children.length > 0
                        ? `Removed ${removeTargetFamily.parentName} and ${res.removedStudentsCount ?? removeTargetFamily.children.length} student(s) from class.`
                        : `Removed ${removeTargetFamily.parentName} from class.`
                    );
                  } else {
                    const res = await removeStudentsFromClass(
                      removeTargetFamily.children.map((c) => c.id)
                    );
                    setRemovingFamily(false);
                    if (!res.ok) {
                      toast.error(res.error || 'Could not remove student record(s).');
                      return;
                    }
                    toast.success(`Removed ${removeTargetFamily.parentName}'s student record(s) from class.`);
                  }
                  setRemoveTargetFamily(null);
                }}
              />
            </div>
          </div>
        )}
      </Modal>
      {/* Parent Passcode & Credentials Modal */}
      <Modal
        open={Boolean(passcodeFamily)}
        onClose={() => {
          setPasscodeFamily(null);
          setActiveResetRequestId(null);
          setIssuedPasscode(null);
          setCopiedParentCreds(false);
        }}
        title={
          passcodeFamily
            ? `24h Temporary Passcode — ${passcodeFamily.parentName}`
            : '24h Temporary Parent Passcode'
        }
        subtitle="Parent logs in on /login?portal=parent with mobile + this 24-hour temporary 6-digit passcode, then sets a private 6-digit PIN within 24 hours."
        maxWidthClass="max-w-md"
      >
        {passcodeFamily && passcodeFamily.parentProfile && activeTuition && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[#5E454C] dark:text-rose-200/75">Parent Mobile (Login ID)</span>
                <span className="font-mono-num font-bold text-sm text-[#1B0D11] dark:text-[#FDF2F4]">
                  {passcodeFamily.parentPhone || passcodeFamily.parentProfile.phone}
                </span>
              </div>
              {passcodeFamily.children.length > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-[#5E454C] dark:text-rose-200/75">Linked Children</span>
                  <span className="font-semibold text-[#1B0D11] dark:text-[#FDF2F4] truncate max-w-[60%]">
                    {passcodeFamily.children.map((c) => c.full_name).join(', ')}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold">
                24-Hour Temporary 6-Digit Passcode *
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={passcodeDraft}
                  onChange={(e) => setPasscodeDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Enter 6-digit passcode"
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num tracking-widest outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                />
                <button
                  type="button"
                  onClick={() => setPasscodeDraft(generateParentPasscode())}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-3 py-2 text-xs font-semibold hover:border-[#BE123C] shrink-0 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-[#BE123C] dark:text-[#FDA4AF]" /> Generate
                </button>
              </div>
            </div>

            {issuedPasscode && (
              <div className="rounded-xl border border-[#A7F3D0] dark:border-emerald-800 bg-[#ECFDF5]/80 dark:bg-emerald-950/40 p-3 text-xs space-y-2">
                <p className="font-semibold text-[#059669] dark:text-emerald-300">
                  24-Hour Temporary 6-Digit Passcode saved:{' '}
                  <span className="font-mono-num font-bold text-sm tracking-widest">
                    {issuedPasscode}
                  </span>
                </p>
                <p className="text-[11px] text-[#047857] dark:text-emerald-300/90">
                  Parent must set their own private 6-digit PIN within 24 hours of sign-in or their session logs out automatically.
                </p>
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
                        `Parent: ${passcodeFamily.parentName}`,
                        `Login URL: ${origin}/login?portal=parent`,
                        `Mobile: ${passcodeFamily.parentPhone || passcodeFamily.parentProfile?.phone || ''}`,
                        `6-Digit Passcode: ${issuedPasscode}`,
                      ].join('\n');
                      try {
                        await navigator.clipboard.writeText(lines);
                        setCopiedParentCreds(true);
                        setTimeout(() => setCopiedParentCreds(false), 1800);
                        toast.success('Parent Portal credentials copied!');
                      } catch {
                        toast.info('Copy the credentials manually.');
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#260912] px-3 py-2 text-xs font-semibold cursor-pointer"
                  >
                    {copiedParentCreds ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#059669]" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Copy Details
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
                        recipientPhone:
                          passcodeFamily.parentPhone || passcodeFamily.parentProfile?.phone,
                        fallbackStudentPhone: passcodeFamily.children[0]?.student_phone,
                        type: 'parent_portal_credentials',
                        data: {
                          studentName:
                            passcodeFamily.children.map((c) => c.full_name).join(', ') ||
                            passcodeFamily.parentName,
                          parentPortalUrl: `${origin}/login?portal=parent`,
                          parentPhone:
                            passcodeFamily.parentPhone || passcodeFamily.parentProfile?.phone || '',
                          parentPasscode: issuedPasscode,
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

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPasscodeFamily(null)}
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                disabled={passcodeSaving}
                onClick={async () => {
                  if (!isValidParentPasscode(passcodeDraft)) {
                    toast.error('Enter or generate a 6-digit numeric passcode.');
                    return;
                  }
                  if (!passcodeFamily.parentProfile) return;
                  setPasscodeSaving(true);
                  const res = await resetParentPasscodeForTutor({
                    parentId: passcodeFamily.parentProfile.id,
                    passcode: passcodeDraft.trim(),
                  });
                  setPasscodeSaving(false);
                  if (!res.ok || !res.passcodeUsed) {
                    toast.error(res.error || 'Could not reset passcode.');
                    return;
                  }
                  setIssuedPasscode(res.passcodeUsed);
                  setCopiedParentCreds(false);
                  if (activeResetRequestId) {
                    await dismissParentResetRequest(activeResetRequestId);
                    setActiveResetRequestId(null);
                  }
                  toast.success(`New 24-hour temporary Parent Passcode saved (${res.passcodeUsed})!`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {passcodeSaving ? 'Saving...' : 'Issue 24h Temp Passcode'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardShell>
  );
}
