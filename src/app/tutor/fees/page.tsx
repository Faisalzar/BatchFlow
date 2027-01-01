'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import {
  ArrowLeftRight,
  Banknote,
  Calendar,
  CheckCircle2,
  FileDown,
  IndianRupee,
  Layers,
  Lock,
  Plus,
  Receipt,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import {
  ExpensesProfitPanel,
  InstallmentsPanel,
} from '@/components/tutor/InstallmentsAndExpensesPanels';
import { useTheme } from '@/components/providers/ThemeProvider';
import { ClickSpark, Counter, Magnet, SpotlightCard } from '@/components/reactbits';
import { FeeStatusBadge, PaymentModeBadge } from '@/components/ui/Badge';
import { BatchFlowLoader } from '@/components/ui/BatchFlowLoader';
import { CorrectionRequestModal } from '@/components/ui/CorrectionRequestModal';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import { formatJoinDateShort, isStudentEligibleForBillingMonth } from '@/lib/alphabet';
import {
  downloadFeeCollectionStatementPDF,
  downloadFeeReceiptPDF,
} from '@/lib/pdf-generator';
import {
  formatBillingMonthLabel,
  formatINR,
  formatUnpaidMonthsFormula,
  getCurrentBillingMonth,
  getTodayISO,
} from '@/lib/upi';
import { sanitizeSafeUrl } from '@/lib/sanitize';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { Fee, FeeStatus, PaymentMode } from '@/types/database';

function TutorFeesContent() {
  const { theme } = useTheme();
  const searchParams = useSearchParams();
  const {
    currentUser,
    activeTuition,
    students,
    fees,
    remindedFeeIdsToday,
    correctionRequests,
    canAccess,
    markFeeReminded,
    getStudentArrearsBreakdown,
    generateMonthlyFees,
    recordFeePayment,
    submitCorrectionRequest,
    consumeUnlockedEdit,
    refreshCorrectionRequests,
  } = useClassora();

  useEffect(() => {
    void refreshCorrectionRequests();
    const onFocus = () => void refreshCorrectionRequests();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshCorrectionRequests]);

  const [unlockedFeeEditTarget, setUnlockedFeeEditTarget] = useState<{
    requestId: string;
    fee: Fee;
    studentName: string;
  } | null>(null);
  const [editFeePaid, setEditFeePaid] = useState('');
  const [editFeeDue, setEditFeeDue] = useState('');
  const [editFeeMode, setEditFeeMode] = useState<PaymentMode>('upi');
  const [savingUnlockedFee, setSavingUnlockedFee] = useState(false);

  const [feeCorrectionTarget, setFeeCorrectionTarget] = useState<{
    fee: Fee;
    studentName: string;
  } | null>(null);
  const [reqFeePaid, setReqFeePaid] = useState('');
  const [reqFeeDue, setReqFeeDue] = useState('');
  const [reqFeeMode, setReqFeeMode] = useState<PaymentMode>('upi');

  const canFees = canAccess('fees');
  const canExpenses = canAccess('expenses') || canFees;

  const [ledgerTab, setLedgerTab] = useState<'monthly' | 'installments' | 'expenses'>(
    canFees ? 'monthly' : 'expenses'
  );
  const [selectedMonth, setSelectedMonth] = useState(getCurrentBillingMonth());
  const [statusFilter, setStatusFilter] = useState<'all' | FeeStatus>('all');
  const [modeFilter, setModeFilter] = useState<'all' | PaymentMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [reminderQueueOpen, setReminderQueueOpen] = useState(false);

  useEffect(() => {
    const f = searchParams.get('filter');
    if (
      f === 'unpaid' ||
      f === 'verification_pending' ||
      f === 'partial' ||
      f === 'paid' ||
      f === 'all'
    ) {
      setStatusFilter(f);
    }
  }, [searchParams]);

  const [paymentModalFee, setPaymentModalFee] = useState<Fee | null>(null);
  const [modalMode, setModalMode] = useState<PaymentMode>('upi');
  const [modalAmount, setModalAmount] = useState('');
  const [modalDate, setModalDate] = useState(getTodayISO());
  const [modalUtr, setModalUtr] = useState('');
  const [modalNote, setModalNote] = useState('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Sync or close the open modal automatically if concurrent session reload updates or removes the fee
  useEffect(() => {
    if (!paymentModalFee) return;
    const latest = fees.find((f) => f.id === paymentModalFee.id);
    if (!latest || (latest.status === 'paid' && paymentModalFee.status !== 'paid')) {
      setPaymentModalFee(null);
      return;
    }
    if (
      latest.status !== paymentModalFee.status ||
      latest.amount_paid !== paymentModalFee.amount_paid
    ) {
      setPaymentModalFee(latest);
    }
  }, [fees, paymentModalFee]);

  const monthFees = useMemo(
    () => fees.filter((f) => f.billing_month === selectedMonth),
    [fees, selectedMonth]
  );

  const summary = useMemo(() => {
    const expected = monthFees.reduce((s, f) => s + Number(f.amount_due || 0), 0);
    const collectedUpi = monthFees
      .filter((f) => f.payment_mode === 'upi' && (f.status === 'paid' || f.status === 'partial'))
      .reduce((s, f) => s + Number(f.amount_paid || 0), 0);
    const collectedCash = monthFees
      .filter((f) => f.payment_mode === 'cash' && (f.status === 'paid' || f.status === 'partial'))
      .reduce((s, f) => s + Number(f.amount_paid || 0), 0);
    const currentPending = monthFees.reduce(
      (s, f) => s + Math.max(0, Number(f.amount_due || 0) - Number(f.amount_paid || 0)),
      0
    );
    const totalPreviousArrears = monthFees.reduce(
      (s, f) => s + getStudentArrearsBreakdown(f.student_id, selectedMonth).previousArrears,
      0
    );
    const verPendingCount = monthFees.filter((f) => f.status === 'verification_pending').length;
    return {
      expected,
      collectedUpi,
      collectedCash,
      pending: currentPending + totalPreviousArrears,
      currentPending,
      totalPreviousArrears,
      verPendingCount,
    };
  }, [monthFees, getStudentArrearsBreakdown, selectedMonth]);

  const reminderQueueItems = useMemo(() => {
    return monthFees
      .map((fee) => {
        const stu = students.find((s) => s.id === fee.student_id);
        if (!stu) return null;
        const breakdown = getStudentArrearsBreakdown(stu.id, selectedMonth);
        if (breakdown.totalDueWithArrears <= 0) return null;
        return { fee, student: stu, breakdown };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [monthFees, students, getStudentArrearsBreakdown, selectedMonth]);

  const filteredFees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const studentMap = new Map(students.map((s) => [s.id, s]));
    return monthFees
      .filter((f) => {
        const stu = studentMap.get(f.student_id);
        if (statusFilter !== 'all' && f.status !== statusFilter) return false;
        if (modeFilter !== 'all') {
          const effMode =
            f.payment_mode ??
            (stu?.preferred_payment_mode !== 'any' ? stu?.preferred_payment_mode : null);
          if (effMode !== modeFilter) return false;
        }
        if (q && stu) {
          return (
            stu.full_name.toLowerCase().includes(q) ||
            stu.level.toLowerCase().includes(q) ||
            stu.student_code.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) => {
        const nameA = studentMap.get(a.student_id)?.full_name.trim() || '';
        const nameB = studentMap.get(b.student_id)?.full_name.trim() || '';
        return nameA.localeCompare(nameB, undefined, { sensitivity: 'base' });
      });
  }, [monthFees, students, statusFilter, modeFilter, searchQuery]);

  const openRecordModal = (fee: Fee) => {
    const stu = students.find((s) => s.id === fee.student_id);
    const defaultMode: PaymentMode =
      fee.payment_mode ?? (stu?.preferred_payment_mode === 'cash' ? 'cash' : 'upi');
    setPaymentModalFee(fee);
    setModalMode(defaultMode);
    setModalAmount(String(fee.amount_due));
    setModalDate(getTodayISO());
    setModalUtr(fee.utr_last4 ?? '');
    setModalNote(fee.payment_note ?? '');
  };

  const modalStudentFees = useMemo(() => {
    if (!paymentModalFee) return [];
    return fees
      .filter((f) => f.student_id === paymentModalFee.student_id)
      .sort((a, b) => a.billing_month.localeCompare(b.billing_month));
  }, [fees, paymentModalFee]);

  const handleModalMonthChange = (nextFeeId: string) => {
    if (savingPayment) return;
    const nextFee = fees.find((f) => f.id === nextFeeId);
    if (!nextFee || nextFee.status === 'paid') return;
    const stu = students.find((s) => s.id === nextFee.student_id);
    const nextMode: PaymentMode =
      nextFee.payment_mode ?? (stu?.preferred_payment_mode === 'cash' ? 'cash' : 'upi');
    setPaymentModalFee(nextFee);
    setModalMode(nextMode);
    setModalAmount(String(nextFee.amount_due));
    setModalUtr(nextFee.utr_last4 ?? '');
    setModalNote(nextFee.payment_note ?? '');
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalFee || savingPayment) return;
    const submittedFee = paymentModalFee;
    if (submittedFee.status === 'paid') {
      toast.error('This billing month is already settled.');
      return;
    }
    setSavingPayment(true);
    try {
      const paid = await recordFeePayment({
        feeId: submittedFee.id,
        amountPaid: Number(modalAmount) || 0,
        paymentMode: modalMode,
        utrLast4: modalMode === 'upi' ? modalUtr : undefined,
        paymentNote: modalNote,
        paidAt: modalDate,
        expectedStatus: submittedFee.status,
        expectedAmountPaid: submittedFee.amount_paid,
      });
      if (paid) {
        if (paid.status === 'paid') {
          try {
            confetti({ particleCount: 55, spread: 55, origin: { y: 0.7 } });
          } catch {
            // Ignore
          }
        }
        const stu = students.find((s) => s.id === paid.student_id);
        const monthLabel = formatBillingMonthLabel(paid.billing_month);
        if (paid.billing_month !== selectedMonth) {
          setSelectedMonth(paid.billing_month);
        }
        toast.success(
          `Recorded ${formatINR(paid.amount_paid)} via ${modalMode.toUpperCase()} for ${stu?.full_name ?? 'Student'} — ${monthLabel} (${paid.receipt_number})`
        );
        setPaymentModalFee((curr) => (curr?.id === submittedFee.id ? null : curr));
      }
    } finally {
      setSavingPayment(false);
    }
  };

  const handleGenerateMonth = async () => {
    const existingIds = new Set(monthFees.map((f) => f.student_id));
    const skippedJoinedLater = students.filter(
      (s) =>
        s.is_active &&
        !existingIds.has(s.id) &&
        !isStudentEligibleForBillingMonth(s, selectedMonth)
    ).length;

    const createdCount = await generateMonthlyFees(selectedMonth);
    const monthLabel = formatBillingMonthLabel(selectedMonth);

    if (createdCount === 0) {
      if (skippedJoinedLater > 0) {
        toast.info(
          `No new invoices generated for ${monthLabel}. ${skippedJoinedLater} active student${skippedJoinedLater === 1 ? '' : 's'} joined after ${monthLabel} and ${skippedJoinedLater === 1 ? 'is' : 'are'} excluded.`
        );
      } else {
        toast.info(`All eligible active students already have fee invoices for ${monthLabel}.`);
      }
    } else if (skippedJoinedLater > 0) {
      toast.success(
        `Generated ${createdCount} fee invoice${createdCount === 1 ? '' : 's'} for ${monthLabel} (${skippedJoinedLater} joined later skipped).`
      );
    } else {
      toast.success(
        `Generated ${createdCount} fee invoice${createdCount === 1 ? '' : 's'} for ${monthLabel}!`
      );
    }
  };

  const modalStudent = paymentModalFee
    ? students.find((s) => s.id === paymentModalFee.student_id)
    : null;

  if (!canFees && !canExpenses) {
    return (
      <DashboardShell role="tutor">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3 max-w-lg mx-auto mt-10">
          <Lock className="h-9 w-9 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
          <h1 className="text-xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
            Fee Ledger &amp; Financials Restricted
          </h1>
          <p className="text-sm text-[#5E454C] dark:text-rose-200/75">
            Your Co-Teacher / Assistant account does not have permission to view tuition fees, installments, or expense totals.
          </p>
        </div>
      </DashboardShell>
    );
  }

  return (
    <DashboardShell
      role="tutor"
      searchQuery={ledgerTab === 'monthly' ? searchQuery : undefined}
      onSearchChange={ledgerTab === 'monthly' ? setSearchQuery : undefined}
    >
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              Fee Ledger, Installments &amp; Expense Book
            </h1>
            <p className="text-xs sm:text-sm text-[#5E454C] dark:text-rose-200/75">
              Track monthly UPI/Cash fees, custom package installments, and monthly expenses &amp; net profit cleanly.
            </p>
          </div>

          {ledgerTab === 'monthly' && canFees && (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2">
                <Calendar className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="bg-transparent text-xs sm:text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!activeTuition) return;
                  const studentMap = new Map(students.map((s) => [s.id, s]));
                  const rows = filteredFees.map((f) => {
                    const stu = studentMap.get(f.student_id);
                    const arrears = getStudentArrearsBreakdown(f.student_id, selectedMonth);
                    const cycleBal = Math.max(0, Number(f.amount_due) - Number(f.amount_paid));
                    const modeStr =
                      f.payment_mode === 'upi'
                        ? `UPI${f.utr_last4 ? ` (${f.utr_last4})` : ''}`
                        : f.payment_mode === 'cash'
                          ? 'Cash'
                          : '-';
                    const statusStr =
                      f.status === 'paid'
                        ? 'PAID'
                        : f.status === 'partial'
                          ? 'PARTIAL'
                          : f.status === 'verification_pending'
                            ? 'VERIFY'
                            : 'UNPAID';
                    return {
                      studentName: stu?.full_name ?? 'Student',
                      studentCode: stu?.student_code ?? '-',
                      level: stu?.level ?? '-',
                      cycleAndArrearsDue: Number(f.amount_due) + arrears.previousArrears,
                      amountPaid: Number(f.amount_paid || 0),
                      balanceTotal: cycleBal + arrears.previousArrears,
                      modeLabel: modeStr,
                      statusLabel: statusStr,
                      receiptNumber: f.receipt_number || '-',
                    };
                  });
                  const filterParts = [
                    statusFilter === 'all' ? 'All Statuses' : statusFilter.replace('_', ' '),
                    modeFilter === 'all' ? 'All Modes' : modeFilter.toUpperCase(),
                  ];
                  if (searchQuery.trim()) filterParts.push(`Search: "${searchQuery.trim()}"`);
                  const file = downloadFeeCollectionStatementPDF({
                    tuition: activeTuition,
                    billingMonth: selectedMonth,
                    filterSummary: filterParts.join(' · '),
                    summary,
                    rows,
                  });
                  toast.success(`Downloaded ${file}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-[#FFE4E6] dark:hover:bg-[#BE123C]/30 cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                Statement PDF
              </button>

              <button
                type="button"
                onClick={() => setReminderQueueOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
              >
                <WhatsAppIcon className="h-4 w-4" />
                Send Reminders
                {reminderQueueItems.length > 0 && (
                  <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-bold font-mono-num">
                    {reminderQueueItems.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleGenerateMonth}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Generate Monthly Fees
              </button>
            </div>
          )}
        </div>

        {/* Workspace Section Switcher */}
        <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-1.5 shadow-editorial">
          {canFees && (
            <button
              type="button"
              onClick={() => setLedgerTab('monthly')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                ledgerTab === 'monthly'
                  ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-sm'
                  : 'text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
              }`}
            >
              <IndianRupee className="h-4 w-4" /> Monthly Fee Ledger
            </button>
          )}
          {canFees && (
            <button
              type="button"
              onClick={() => setLedgerTab('installments')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                ledgerTab === 'installments'
                  ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-sm'
                  : 'text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
              }`}
            >
              <Layers className="h-4 w-4" /> Installments &amp; Packages
            </button>
          )}
          {canExpenses && (
            <button
              type="button"
              onClick={() => setLedgerTab('expenses')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                ledgerTab === 'expenses'
                  ? 'bg-[#BE123C] dark:bg-[#E11D48] text-white shadow-sm'
                  : 'text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
              }`}
            >
              <Receipt className="h-4 w-4" /> Expenses &amp; Net Profit
            </button>
          )}
        </div>

        {ledgerTab === 'installments' && canFees ? (
          <InstallmentsPanel />
        ) : ledgerTab === 'expenses' && canExpenses ? (
          <ExpensesProfitPanel canViewRevenue={canFees} />
        ) : (
        <>

        {/* Summary Strip using React Bits SpotlightCard + Counter */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor={theme === 'dark' ? 'rgba(225, 29, 72, 0.2)' : 'rgba(190, 18, 60, 0.1)'}
            className="!p-4 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <p className="text-xs font-medium text-[#5E454C] dark:text-rose-200/75">
              Total Expected ({formatBillingMonthLabel(selectedMonth)})
            </p>
            <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#1B0D11] dark:text-[#FDF2F4]">
              <Counter value={summary.expected} prefix="₹" locale="en-IN" motionBlur={true} fontSize={24} fontWeight={700} />
            </div>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(190, 18, 60, 0.12)"
            className="!p-4 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">Collected via UPI</p>
              <Smartphone className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
            </div>
            <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#BE123C] dark:text-[#FDA4AF]">
              <Counter value={summary.collectedUpi} prefix="₹" locale="en-IN" motionBlur={true} fontSize={24} fontWeight={700} />
            </div>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(180, 83, 9, 0.12)"
            className="!p-4 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#B45309] dark:text-amber-400">Collected via Cash</p>
              <Banknote className="h-4 w-4 text-[#B45309] dark:text-amber-400" />
            </div>
            <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#B45309] dark:text-amber-300">
              <Counter value={summary.collectedCash} prefix="₹" locale="en-IN" motionBlur={true} fontSize={24} fontWeight={700} />
            </div>
          </SpotlightCard>

          <SpotlightCard
            theme={theme === 'dark' ? 'dark' : 'light'}
            proximity={80}
            ambient={true}
            spotlightColor="rgba(190, 18, 60, 0.12)"
            className="!p-4 !rounded-2xl border border-rose-950/15 dark:border-rose-200/15"
          >
            <p className="text-xs font-semibold text-[#BE123C] dark:text-rose-400">Total Pending (incl. Arrears)</p>
            <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#BE123C] dark:text-rose-400">
              <Counter value={summary.pending} prefix="₹" locale="en-IN" motionBlur={true} fontSize={24} fontWeight={700} />
            </div>
            {summary.totalPreviousArrears > 0 && (
              <p className="text-[10px] font-medium text-[#BE123C]/80 dark:text-rose-300 mt-0.5 font-mono-num">
                Includes {formatINR(summary.totalPreviousArrears)} carried forward
              </p>
            )}
          </SpotlightCard>
        </div>

        {/* Dual Shared-Element Spring Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-3.5 shadow-editorial">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unpaid', label: 'Unpaid' },
                {
                  id: 'verification_pending',
                  label: 'Verification Pending',
                  count: summary.verPendingCount,
                },
                { id: 'partial', label: 'Partial' },
                { id: 'paid', label: 'Paid' },
              ] as const
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="feeStatusPill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-[#BE123C] dark:bg-[#E11D48]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                  {'count' in tab && tab.count > 0 && (
                    <span className="relative z-10 rounded-md bg-[#FFFBEB] dark:bg-amber-950/60 text-[#B45309] dark:text-amber-300 px-1.5 py-0.5 text-[10px] font-bold font-mono-num">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/75 mr-1">Mode:</span>
            {(
              [
                { id: 'all', label: 'All Modes' },
                { id: 'upi', label: 'UPI' },
                { id: 'cash', label: 'Cash' },
              ] as const
            ).map((m) => {
              const active = modeFilter === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModeFilter(m.id)}
                  className={`relative rounded-xl px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'text-white border-transparent'
                      : 'border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80 hover:bg-[#FFF1F2] dark:hover:bg-[#260912]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="feeModePill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className={`absolute inset-0 rounded-xl ${
                        m.id === 'cash'
                          ? 'bg-[#B45309]'
                          : m.id === 'upi'
                            ? 'bg-[#E11D48] dark:bg-[#BE123C]'
                            : 'bg-[#9F1239] dark:bg-[#E11D48]'
                      }`}
                    />
                  )}
                  <span className="relative z-10">{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Fee Rows */}
        {filteredFees.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-rose-950/20 dark:border-rose-200/20 bg-white dark:bg-[#19050B] p-10 text-center space-y-3">
            <IndianRupee className="h-9 w-9 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
            <p className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
              No fee entries for {formatBillingMonthLabel(selectedMonth)} matching these filters.
            </p>
            {monthFees.length === 0 && students.length > 0 && (
              <button
                type="button"
                onClick={handleGenerateMonth}
                className="rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Generate Monthly Fees Now
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFees.map((fee) => {
              const stu = students.find((s) => s.id === fee.student_id);
              if (!stu || !activeTuition) return null;
              const breakdown = getStudentArrearsBreakdown(stu.id, selectedMonth);
              const remindedToday = remindedFeeIdsToday.includes(fee.id);

              return (
                <div
                  key={fee.id}
                  className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-editorial"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                        {stu.full_name}
                      </span>
                      <span className="rounded-lg bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2 py-0.5 text-[11px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                        {stu.level}
                      </span>
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold ${
                          fee.status === 'paid'
                            ? 'bg-[#ECFDF5] dark:bg-emerald-950/50 border-[#A7F3D0] dark:border-emerald-800 text-[#059669] dark:text-emerald-300'
                            : fee.status === 'verification_pending'
                              ? 'bg-[#FFFBEB] dark:bg-amber-950/50 border-[#FDE68A] dark:border-amber-800 text-[#B45309] dark:text-amber-300'
                              : 'bg-[#FAF5F5] dark:bg-[#260912] border-rose-950/15 dark:border-rose-200/15 text-[#5E454C] dark:text-rose-200/80'
                        }`}
                      >
                        {fee.status === 'paid'
                          ? `Paid for ${formatBillingMonthLabel(fee.billing_month)}`
                          : fee.status === 'verification_pending'
                            ? `Submitted for ${formatBillingMonthLabel(fee.billing_month)}`
                            : fee.status === 'partial'
                              ? `Partial · ${formatBillingMonthLabel(fee.billing_month)}`
                              : `Month: ${formatBillingMonthLabel(fee.billing_month)}`}
                      </span>
                      <FeeStatusBadge status={fee.status} paymentMode={fee.payment_mode} />
                      {fee.payment_mode && (
                        <PaymentModeBadge mode={fee.payment_mode} utrLast4={fee.utr_last4} />
                      )}
                      {remindedToday && (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#059669] dark:text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
                          Reminded Today ✓
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5E454C] dark:text-rose-200/75">
                      <span className="text-[11px] font-medium text-[#765F66] dark:text-rose-200/60">
                        Joined: {formatJoinDateShort(stu.joined_at)}
                      </span>
                      <span className="font-mono-num">
                        Current:{' '}
                        <strong className="text-[#1B0D11] dark:text-[#FDF2F4]">
                          {formatINR(fee.amount_due)}
                        </strong>
                      </span>
                      <span className="font-mono-num">
                        Paid: <strong className="text-[#059669]">{formatINR(fee.amount_paid)}</strong>
                      </span>
                      {breakdown.unpaidItems.length > 0 &&
                        (breakdown.previousArrears > 0 ||
                          breakdown.unpaidItems.length > 1 ||
                          breakdown.unpaidItems[0]?.billingMonth !== fee.billing_month) && (
                          <span className="rounded-md bg-[#FFF1F2] dark:bg-rose-950/50 border border-[#FECDD3] dark:border-rose-800 px-2 py-0.5 text-[11px] font-semibold text-[#BE123C] dark:text-rose-300 font-mono-num">
                            Pending: {formatUnpaidMonthsFormula(breakdown.unpaidItems)}
                          </span>
                        )}
                      {fee.receipt_number && (
                        <span className="font-mono-num">Receipt: {fee.receipt_number}</span>
                      )}
                      {fee.payment_note && <span className="italic">&ldquo;{fee.payment_note}&rdquo;</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {fee.status !== 'paid' && (
                      <motion.button
                        whileTap={{ scale: 0.96 }}
                        type="button"
                        onClick={() => openRecordModal(fee)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {fee.status === 'verification_pending' ? 'Verify & Mark Paid' : 'Record Payment'}
                      </motion.button>
                    )}

                    {(fee.status === 'paid' || fee.status === 'partial') && (() => {
                      const feeUnlock = correctionRequests.find(
                        (r) => r.record_type === 'fee' && r.record_id === fee.id && r.status === 'approved'
                      );
                      const feePending = correctionRequests.find(
                        (r) => r.record_type === 'fee' && r.record_id === fee.id && r.status === 'pending'
                      );
                      if (feeUnlock) {
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              setUnlockedFeeEditTarget({
                                requestId: feeUnlock.id,
                                fee,
                                studentName: stu.full_name,
                              });
                              setEditFeePaid(String(fee.amount_paid));
                              setEditFeeDue(String(fee.amount_due));
                              setEditFeeMode(fee.payment_mode === 'cash' ? 'cash' : 'upi');
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#059669] hover:bg-emerald-700 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Admin Unlocked · Edit Fee
                          </button>
                        );
                      }
                      if (feePending) {
                        return (
                          <span className="inline-flex items-center gap-1 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-2.5 py-2 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                            Pending Admin Approval
                          </span>
                        );
                      }
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setFeeCorrectionTarget({ fee, studentName: stu.full_name });
                            setReqFeePaid(String(fee.amount_paid));
                            setReqFeeDue(String(fee.amount_due));
                            setReqFeeMode(fee.payment_mode === 'cash' ? 'upi' : 'cash');
                          }}
                          title="Paid receipts are locked — request Super Admin correction"
                          className="inline-flex items-center gap-1 rounded-xl border border-[#FDE68A] dark:border-amber-800/70 bg-[#FFFBEB] dark:bg-amber-950/30 px-2.5 py-2 text-xs font-semibold text-[#B45309] dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                        >
                          <Lock className="h-3.5 w-3.5" />
                          Locked · Request Edit
                        </button>
                      );
                    })()}

                    {fee.amount_paid > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const fileName = downloadFeeReceiptPDF({
                            tuition: activeTuition,
                            student: stu,
                            fee,
                          });
                          toast.success(`Downloaded ${fileName}`);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3 py-2 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:bg-[#FFE4E6] dark:hover:bg-[#BE123C]/30 cursor-pointer"
                      >
                        <FileDown className="h-3.5 w-3.5" />
                        PDF Receipt
                      </button>
                    )}

                    {fee.status === 'paid' ? (
                      <button
                        type="button"
                        onClick={() =>
                          sendWhatsAppNotification({
                            tuition: activeTuition,
                            recipientPhone: stu.parent_phone,
                            fallbackStudentPhone: stu.student_phone,
                            type: 'fee_paid_confirmation',
                            data: {
                              studentName: stu.full_name,
                              level: stu.level,
                              billingMonth: fee.billing_month,
                              amountPaid: fee.amount_paid,
                              paymentMode: fee.payment_mode,
                              utrLast4: fee.utr_last4,
                              receiptNumber: fee.receipt_number,
                            },
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-3 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        WhatsApp Receipt
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          sendWhatsAppNotification({
                            tuition: activeTuition,
                            recipientPhone: stu.parent_phone,
                            fallbackStudentPhone: stu.student_phone,
                            type: 'fee_reminder',
                            data: {
                              studentName: stu.full_name,
                              level: stu.level,
                              billingMonth: fee.billing_month,
                              amountDue: breakdown.totalDueWithArrears,
                              previousArrears: breakdown.previousArrears,
                              unpaidBreakdownText: formatUnpaidMonthsFormula(breakdown.unpaidItems),
                            },
                          });
                          markFeeReminded(fee.id);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-3 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
                      >
                        <WhatsAppIcon className="h-3.5 w-3.5" />
                        {remindedToday ? 'Remind Again' : 'Fee Reminder'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </>
        )}
      </div>

      {/* Explicit Record Payment / Mark Paid Modal */}
      <Modal
        open={Boolean(paymentModalFee)}
        onClose={() => {
          if (!savingPayment) setPaymentModalFee(null);
        }}
        title={`Record Payment — ${modalStudent?.full_name ?? ''}`}
        subtitle={
          paymentModalFee
            ? `${formatBillingMonthLabel(paymentModalFee.billing_month)} · Due ${formatINR(paymentModalFee.amount_due)}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        {paymentModalFee && (
          <form onSubmit={handleConfirmPayment} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1">
                Payment Applied To Month *
              </label>
              <select
                value={paymentModalFee.id}
                disabled={savingPayment}
                onChange={(e) => handleModalMonthChange(e.target.value)}
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs sm:text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48] disabled:opacity-60"
              >
                {modalStudentFees.map((f) => {
                  const bal = Math.max(0, Number(f.amount_due) - Number(f.amount_paid));
                  const statusLabel =
                    f.status === 'paid'
                      ? 'Already Paid'
                      : f.status === 'verification_pending'
                        ? `Verification Pending · ${formatINR(bal)} due`
                        : f.status === 'partial'
                          ? `Partial · ${formatINR(bal)} left`
                          : `Unpaid · ${formatINR(bal)} due`;
                  return (
                    <option key={f.id} value={f.id} disabled={f.status === 'paid'}>
                      {formatBillingMonthLabel(f.billing_month)} ({statusLabel})
                    </option>
                  );
                })}
              </select>
              <p className="mt-1 text-[11px] text-[#5E454C] dark:text-rose-200/75">
                Select which billing month&apos;s fee this payment settles.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-2">Select Payment Mode *</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setModalMode('upi')}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-4 transition-all cursor-pointer ${
                    modalMode === 'upi'
                      ? 'border-[#BE123C] dark:border-[#E11D48] bg-[#FFF1F2] dark:bg-[#BE123C]/20 text-[#BE123C] dark:text-[#FDA4AF] shadow-sm'
                      : 'border-rose-950/15 dark:border-rose-200/15 opacity-70 hover:opacity-100'
                  }`}
                >
                  <Smartphone className="h-6 w-6" />
                  <span className="text-sm font-bold">UPI</span>
                  <span className="text-[11px] opacity-75">GPay / PhonePe / QR</span>
                </button>

                <button
                  type="button"
                  onClick={() => setModalMode('cash')}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-4 transition-all cursor-pointer ${
                    modalMode === 'cash'
                      ? 'border-[#B45309] bg-[#FFFBEB] dark:bg-amber-950/50 text-[#B45309] dark:text-amber-200 shadow-sm'
                      : 'border-rose-950/15 dark:border-rose-200/15 opacity-70 hover:opacity-100'
                  }`}
                >
                  <Banknote className="h-6 w-6" />
                  <span className="text-sm font-bold">Cash</span>
                  <span className="text-[11px] opacity-75">Handed at Class</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Amount Received (₹) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={modalAmount}
                  onChange={(e) => setModalAmount(e.target.value)}
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num font-bold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Payment Date</label>
                <input
                  type="date"
                  value={modalDate}
                  onChange={(e) => setModalDate(e.target.value)}
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                />
              </div>
            </div>

            {modalMode === 'upi' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">UTR Last 4 Digits (Optional)</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={modalUtr}
                    onChange={(e) => setModalUtr(e.target.value)}
                    placeholder="e.g., 8842"
                    className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                  />
                </div>
                {(() => {
                  const safeProof = sanitizeSafeUrl(paymentModalFee.payment_proof_url, {
                    allowDataImage: true,
                    allowRelative: true,
                  });
                  return safeProof ? (
                  <div>
                    <p className="text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Parent Payment Screenshot:</p>
                    <img
                      src={safeProof}
                      alt="UPI proof"
                      loading="lazy"
                      decoding="async"
                      className="h-32 rounded-xl border border-rose-950/15 dark:border-rose-200/15 object-cover"
                    />
                  </div>
                  ) : null;
                })()}
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">
                {modalMode === 'cash' ? 'Cash Receipt Note (Optional)' : 'Payment Note (Optional)'}
              </label>
              <input
                type="text"
                value={modalNote}
                onChange={(e) => setModalNote(e.target.value)}
                placeholder={
                  modalMode === 'cash'
                    ? 'e.g., Received cash from mother at evening pickup'
                    : 'e.g., GPay from father phone'
                }
                className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingPayment}
                onClick={() => setPaymentModalFee(null)}
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer disabled:opacity-60"
              >
                Cancel
              </button>
              <Magnet>
                <ClickSpark shape="star" sparkColor={['#059669', '#34D399', '#10B981']} sparkCount={10}>
                  <button
                    type="submit"
                    disabled={savingPayment}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 disabled:opacity-60 px-5 py-2 text-sm font-semibold text-white shadow cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {savingPayment
                      ? 'Saving...'
                      : `Confirm & Mark Paid (${modalMode.toUpperCase()})`}
                  </button>
                </ClickSpark>
              </Magnet>
            </div>
          </form>
        )}
      </Modal>

      {/* WhatsApp "Remind All Unpaid" Queue Modal */}
      <Modal
        open={reminderQueueOpen}
        onClose={() => setReminderQueueOpen(false)}
        title={`WhatsApp Fee Reminder Queue (${reminderQueueItems.length})`}
        subtitle={`Fast 1-by-1 dispatch for ${formatBillingMonthLabel(selectedMonth)} — tracks Reminded Today ✓ so you never double-message a parent.`}
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-3">
          {reminderQueueItems.length === 0 ? (
            <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 p-6 text-center space-y-2">
              <CheckCircle2 className="h-8 w-8 text-[#059669] mx-auto" />
              <p className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                All students have cleared dues for {formatBillingMonthLabel(selectedMonth)}!
              </p>
            </div>
          ) : (
            reminderQueueItems.map(({ fee, student: stu, breakdown }) => {
              const reminded = remindedFeeIdsToday.includes(fee.id);
              return (
                <div
                  key={fee.id}
                  className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[#1B0D11] dark:text-[#FDF2F4]">
                        {stu.full_name}
                      </span>
                      <span className="rounded-md bg-[#FFF1F2] dark:bg-[#BE123C]/20 border border-[#FECDD3] dark:border-rose-300/20 px-2 py-0.5 text-[10px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                        {stu.level}
                      </span>
                      {reminded && (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold text-[#059669] dark:text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#059669]" />
                          Reminded Today ✓
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/75 font-mono-num">
                      {breakdown.unpaidItems.length > 0
                        ? formatUnpaidMonthsFormula(breakdown.unpaidItems)
                        : `Total Due: ${formatINR(breakdown.totalDueWithArrears)}`}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (!activeTuition) return;
                      sendWhatsAppNotification({
                        tuition: activeTuition,
                        recipientPhone: stu.parent_phone,
                        fallbackStudentPhone: stu.student_phone,
                        type: 'fee_reminder',
                        data: {
                          studentName: stu.full_name,
                          level: stu.level,
                          billingMonth: fee.billing_month,
                          amountDue: breakdown.totalDueWithArrears,
                          previousArrears: breakdown.previousArrears,
                          unpaidBreakdownText: formatUnpaidMonthsFormula(breakdown.unpaidItems),
                        },
                      });
                      markFeeReminded(fee.id);
                      toast.success(`Marked ${stu.full_name} as Reminded Today ✓`);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-sm cursor-pointer shrink-0 ${
                      reminded
                        ? 'border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]'
                        : 'bg-[#25D366] hover:bg-[#16A34A] text-white'
                    }`}
                  >
                    <WhatsAppIcon className="h-3.5 w-3.5" />
                    {reminded ? 'Sent · Resend' : 'Send on WhatsApp'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </Modal>

      <CorrectionRequestModal
        open={Boolean(feeCorrectionTarget && activeTuition)}
        onClose={() => setFeeCorrectionTarget(null)}
        title="Request Fee Ledger Correction"
        summaryText={
          feeCorrectionTarget
            ? `Receipt ${feeCorrectionTarget.fee.receipt_number || '(Pending)'} for ${feeCorrectionTarget.studentName} (${formatBillingMonthLabel(feeCorrectionTarget.fee.billing_month)} · Paid ${formatINR(feeCorrectionTarget.fee.amount_paid)} / Due ${formatINR(feeCorrectionTarget.fee.amount_due)}) is locked to Super Admin.`
            : ''
        }
        onSubmitReason={async (reason) => {
          if (!feeCorrectionTarget || !activeTuition) {
            return { ok: false, error: 'Missing fee record.' };
          }
          const { fee, studentName } = feeCorrectionTarget;
          const nextPaid = Math.max(0, Number(reqFeePaid) || 0);
          const nextDue = Math.max(0, Number(reqFeeDue) || 0);
          return submitCorrectionRequest({
            tuitionId: activeTuition.id,
            recordType: 'fee',
            recordId: fee.id,
            studentId: fee.student_id,
            studentName,
            summaryTitle: `Fee Adjustment (${formatBillingMonthLabel(fee.billing_month)}) — ${studentName}`,
            currentValue: {
              amountPaid: fee.amount_paid,
              amountDue: fee.amount_due,
              paymentMode: fee.payment_mode,
              status: fee.status,
            },
            requestedValue: {
              amountPaid: nextPaid,
              amountDue: nextDue,
              paymentMode: nextPaid === 0 ? null : reqFeeMode,
              status: nextPaid === 0 ? 'unpaid' : nextPaid >= nextDue ? 'paid' : 'partial',
            },
            reason,
            requestedByRole: 'tutor',
            requestedByName: currentUser?.full_name || 'Tutor',
            requestedById: currentUser?.id ?? null,
          });
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Requested Paid (₹)</label>
            <input
              type="number"
              min={0}
              value={reqFeePaid}
              onChange={(e) => setReqFeePaid(e.target.value)}
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-2 text-xs font-mono-num font-bold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Requested Due (₹)</label>
            <input
              type="number"
              min={0}
              value={reqFeeDue}
              onChange={(e) => setReqFeeDue(e.target.value)}
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-2 text-xs font-mono-num font-bold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Mode</label>
            <select
              value={reqFeeMode}
              onChange={(e) => setReqFeeMode(e.target.value as PaymentMode)}
              className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
            >
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
            </select>
          </div>
        </div>
      </CorrectionRequestModal>

      <Modal
        open={Boolean(unlockedFeeEditTarget)}
        onClose={() => {
          if (!savingUnlockedFee) setUnlockedFeeEditTarget(null);
        }}
        title={`Edit Unlocked Fee — ${unlockedFeeEditTarget?.studentName ?? ''}`}
        subtitle="Admin granted 1-time edit permission. Saving will immediately relock this fee record."
        maxWidthClass="max-w-md"
      >
        {unlockedFeeEditTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSavingUnlockedFee(true);
              const nextPaid = Math.max(0, Number(editFeePaid) || 0);
              const nextDue = Math.max(0, Number(editFeeDue) || 0);
              const res = await consumeUnlockedEdit({
                requestId: unlockedFeeEditTarget.requestId,
                recordType: 'fee',
                recordId: unlockedFeeEditTarget.fee.id,
                editPayload: {
                  amountPaid: nextPaid,
                  amountDue: nextDue,
                  paymentMode: nextPaid === 0 ? null : editFeeMode,
                  status: nextPaid === 0 ? 'unpaid' : nextPaid >= nextDue ? 'paid' : 'partial',
                },
              });
              setSavingUnlockedFee(false);
              if (!res.ok) {
                toast.error(res.error || 'Could not update fee.');
                return;
              }
              toast.success('Fee updated & relocked!');
              setUnlockedFeeEditTarget(null);
            }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Amount Paid (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={editFeePaid}
                  onChange={(e) => setEditFeePaid(e.target.value)}
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-2 text-xs font-mono-num font-bold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Amount Due (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={editFeeDue}
                  onChange={(e) => setEditFeeDue(e.target.value)}
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-2 text-xs font-mono-num font-bold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#1B0D11] dark:text-[#FDF2F4] mb-1">Payment Mode</label>
                <select
                  value={editFeeMode}
                  onChange={(e) => setEditFeeMode(e.target.value as PaymentMode)}
                  className="w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C] dark:focus:border-[#E11D48]"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={savingUnlockedFee}
                onClick={() => setUnlockedFeeEditTarget(null)}
                className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 px-4 py-2 text-xs font-semibold text-[#1B0D11] dark:text-[#FDF2F4] hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingUnlockedFee}
                className="rounded-xl bg-[#059669] hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {savingUnlockedFee ? 'Saving...' : 'Save Fee Edit & Relock'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}

export default function TutorFeesPage() {
  return (
    <Suspense fallback={<BatchFlowLoader label="Opening fee ledger..." />}>
      <TutorFeesContent />
    </Suspense>
  );
}
