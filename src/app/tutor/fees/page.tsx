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
  MessageCircle,
  Plus,
  Smartphone,
} from 'lucide-react';
import { toast } from 'sonner';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { CountUp, Magnet, SpotlightCard } from '@/components/reactbits';
import { FeeStatusBadge, PaymentModeBadge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { useClassora } from '@/lib/data-provider';
import { downloadFeeReceiptPDF } from '@/lib/pdf-generator';
import {
  formatBillingMonthLabel,
  formatINR,
  getCurrentBillingMonth,
  getTodayISO,
} from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { Fee, FeeStatus, PaymentMode } from '@/types/database';

function TutorFeesContent() {
  const searchParams = useSearchParams();
  const {
    activeTuition,
    students,
    fees,
    generateMonthlyFees,
    recordFeePayment,
    switchFeePaymentMode,
  } = useClassora();

  const [selectedMonth, setSelectedMonth] = useState(getCurrentBillingMonth());
  const [statusFilter, setStatusFilter] = useState<'all' | FeeStatus>('all');
  const [modeFilter, setModeFilter] = useState<'all' | PaymentMode>('all');
  const [searchQuery, setSearchQuery] = useState('');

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
    const pending = monthFees.reduce(
      (s, f) => s + Math.max(0, Number(f.amount_due || 0) - Number(f.amount_paid || 0)),
      0
    );
    const verPendingCount = monthFees.filter((f) => f.status === 'verification_pending').length;
    return { expected, collectedUpi, collectedCash, pending, verPendingCount };
  }, [monthFees]);

  const filteredFees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthFees.filter((f) => {
      const stu = students.find((s) => s.id === f.student_id);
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

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalFee) return;
    const paid = await recordFeePayment({
      feeId: paymentModalFee.id,
      amountPaid: Number(modalAmount) || 0,
      paymentMode: modalMode,
      utrLast4: modalMode === 'upi' ? modalUtr : undefined,
      paymentNote: modalNote,
      paidAt: modalDate,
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
      toast.success(
        `Recorded ${formatINR(paid.amount_paid)} via ${modalMode.toUpperCase()} for ${stu?.full_name ?? 'Student'} (${paid.receipt_number})`
      );
    }
    setPaymentModalFee(null);
  };

  const handleGenerateMonth = async () => {
    const createdCount = await generateMonthlyFees(selectedMonth);
    if (createdCount === 0) {
      toast.info(
        `All active students already have fee invoices for ${formatBillingMonthLabel(selectedMonth)}.`
      );
    } else {
      toast.success(
        `Generated ${createdCount} fee invoices for ${formatBillingMonthLabel(selectedMonth)}!`
      );
    }
  };

  const modalStudent = paymentModalFee
    ? students.find((s) => s.id === paymentModalFee.student_id)
    : null;

  return (
    <DashboardShell role="tutor" searchQuery={searchQuery} onSearchChange={setSearchQuery}>
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#09090B] dark:text-white">
              Zero-Fee UPI &amp; Cash Fee Ledger
            </h1>
            <p className="text-xs sm:text-sm text-[#52525B] dark:text-zinc-400">
              Track UPI transfers and Cash handovers cleanly, verify parent alerts, and issue branded PDF receipts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] px-3 py-2">
              <Calendar className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" />
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent text-xs sm:text-sm font-semibold outline-none"
              />
            </div>

            <button
              type="button"
              onClick={handleGenerateMonth}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#3B82F6] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Generate Monthly Fees
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SpotlightCard className="p-4">
            <p className="text-xs font-medium text-[#52525B] dark:text-zinc-400">
              Total Expected ({formatBillingMonthLabel(selectedMonth)})
            </p>
            <p className="mt-1.5 text-2xl font-bold text-[#09090B] dark:text-white">
              <CountUp to={summary.expected} prefix="₹" />
            </p>
          </SpotlightCard>

          <SpotlightCard className="p-4" spotlightColor="rgba(3, 105, 161, 0.1)">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#0369A1] dark:text-sky-400">Collected via UPI</p>
              <Smartphone className="h-4 w-4 text-[#0369A1] dark:text-sky-400" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[#0369A1] dark:text-sky-300">
              <CountUp to={summary.collectedUpi} prefix="₹" />
            </p>
          </SpotlightCard>

          <SpotlightCard className="p-4" spotlightColor="rgba(180, 83, 9, 0.1)">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-[#B45309] dark:text-amber-400">Collected via Cash</p>
              <Banknote className="h-4 w-4 text-[#B45309] dark:text-amber-400" />
            </div>
            <p className="mt-1.5 text-2xl font-bold text-[#B45309] dark:text-amber-300">
              <CountUp to={summary.collectedCash} prefix="₹" />
            </p>
          </SpotlightCard>

          <SpotlightCard className="p-4" spotlightColor="rgba(190, 18, 60, 0.08)">
            <p className="text-xs font-semibold text-[#BE123C] dark:text-rose-400">Total Pending</p>
            <p className="mt-1.5 text-2xl font-bold text-[#BE123C] dark:text-rose-400">
              <CountUp to={summary.pending} prefix="₹" />
            </p>
          </SpotlightCard>
        </div>

        {/* Dual Shared-Element Spring Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-3.5 shadow-editorial">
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
                    active ? 'text-white' : 'text-[#52525B] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="feeStatusPill"
                      transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      className="absolute inset-0 rounded-xl bg-[#1D4ED8] dark:bg-[#3B82F6]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                  {'count' in tab && tab.count > 0 && (
                    <span className="relative z-10 rounded-full bg-[#FFFBEB] text-[#B45309] px-1.5 py-0.5 text-[10px] font-bold font-mono-num">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-[#52525B] dark:text-zinc-400 mr-1">Mode:</span>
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
                      : 'border-[#E4E4E7] dark:border-white/10 text-[#52525B] dark:text-zinc-300'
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
                            ? 'bg-[#0369A1]'
                            : 'bg-[#09090B] dark:bg-zinc-700'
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
          <div className="rounded-2xl border border-dashed border-[#E4E4E7] dark:border-white/10 bg-white dark:bg-[#121215] p-10 text-center space-y-3">
            <IndianRupee className="h-9 w-9 text-[#1D4ED8] mx-auto" />
            <p className="text-base font-semibold">
              No fee entries for {formatBillingMonthLabel(selectedMonth)} matching these filters.
            </p>
            {monthFees.length === 0 && students.length > 0 && (
              <button
                type="button"
                onClick={handleGenerateMonth}
                className="rounded-xl bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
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
              const remaining = Math.max(0, Number(fee.amount_due) - Number(fee.amount_paid));

              return (
                <div
                  key={fee.id}
                  className="rounded-2xl border border-[#E4E4E7] dark:border-white/[0.08] bg-white dark:bg-[#121215] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-editorial"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold text-[#09090B] dark:text-white">
                        {stu.full_name}
                      </span>
                      <span className="rounded-lg bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 text-[11px] font-medium">
                        {stu.level}
                      </span>
                      <FeeStatusBadge status={fee.status} paymentMode={fee.payment_mode} />
                      {fee.payment_mode && (
                        <PaymentModeBadge mode={fee.payment_mode} utrLast4={fee.utr_last4} />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#52525B] dark:text-zinc-400">
                      <span className="font-mono-num">
                        Due:{' '}
                        <strong className="text-[#09090B] dark:text-zinc-200">
                          {formatINR(fee.amount_due)}
                        </strong>
                      </span>
                      <span className="font-mono-num">
                        Paid: <strong className="text-[#059669]">{formatINR(fee.amount_paid)}</strong>
                      </span>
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

                    {(fee.status === 'paid' || fee.status === 'partial') && fee.payment_mode && (
                      <button
                        type="button"
                        onClick={async () => {
                          const nextMode: PaymentMode = fee.payment_mode === 'upi' ? 'cash' : 'upi';
                          await switchFeePaymentMode(fee.id, nextMode);
                          toast.success(`Switched payment mode to ${nextMode.toUpperCase()}`);
                        }}
                        title="Switch UPI / Cash if logged by mistake"
                        className="inline-flex items-center gap-1 rounded-xl border border-[#E4E4E7] dark:border-white/10 px-2.5 py-2 text-xs font-semibold hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5 text-zinc-500" />
                        Switch to {fee.payment_mode === 'upi' ? 'Cash' : 'UPI'}
                      </button>
                    )}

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
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#BAE6FD] dark:border-sky-800 bg-[#F0F9FF] dark:bg-sky-950/50 px-3 py-2 text-xs font-semibold text-[#0369A1] dark:text-sky-300 hover:bg-sky-100 cursor-pointer"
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
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp Receipt
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          sendWhatsAppNotification({
                            tuition: activeTuition,
                            recipientPhone: stu.parent_phone,
                            fallbackStudentPhone: stu.student_phone,
                            type: 'fee_reminder',
                            data: {
                              studentName: stu.full_name,
                              level: stu.level,
                              billingMonth: fee.billing_month,
                              amountDue: remaining,
                            },
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:bg-[#16A34A] px-3 py-2 text-xs font-semibold text-white shadow-sm cursor-pointer"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        Fee Reminder
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Explicit Record Payment / Mark Paid Modal */}
      <Modal
        open={Boolean(paymentModalFee)}
        onClose={() => setPaymentModalFee(null)}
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
              <label className="block text-xs font-semibold mb-2">Select Payment Mode *</label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setModalMode('upi')}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-4 transition-all cursor-pointer ${
                    modalMode === 'upi'
                      ? 'border-[#0369A1] bg-[#F0F9FF] dark:bg-sky-950/60 text-[#0369A1] dark:text-sky-200 shadow-sm'
                      : 'border-[#E4E4E7] dark:border-white/10 opacity-70 hover:opacity-100'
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
                      : 'border-[#E4E4E7] dark:border-white/10 opacity-70 hover:opacity-100'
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
                <label className="block text-xs font-semibold mb-1">Amount Received (₹) *</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={modalAmount}
                  onChange={(e) => setModalAmount(e.target.value)}
                  className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num font-bold outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Payment Date</label>
                <input
                  type="date"
                  value={modalDate}
                  onChange={(e) => setModalDate(e.target.value)}
                  className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
                />
              </div>
            </div>

            {modalMode === 'upi' ? (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">UTR Last 4 Digits (Optional)</label>
                  <input
                    type="text"
                    maxLength={8}
                    value={modalUtr}
                    onChange={(e) => setModalUtr(e.target.value)}
                    placeholder="e.g., 8842"
                    className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm font-mono-num outline-none"
                  />
                </div>
                {paymentModalFee.payment_proof_url && (
                  <div>
                    <p className="text-xs font-semibold mb-1">Parent Payment Screenshot:</p>
                    <img
                      src={paymentModalFee.payment_proof_url}
                      alt="UPI proof"
                      className="h-32 rounded-xl border border-[#E4E4E7] object-cover"
                    />
                  </div>
                )}
              </div>
            ) : null}

            <div>
              <label className="block text-xs font-semibold mb-1">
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
                className="w-full rounded-xl border border-[#E4E4E7] dark:border-white/10 bg-[#F9F9FB] dark:bg-zinc-900 px-3 py-2 text-sm outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentModalFee(null)}
                className="rounded-xl border border-[#E4E4E7] dark:border-white/10 px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <Magnet>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#059669] hover:bg-emerald-700 px-5 py-2 text-sm font-semibold text-white shadow cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Confirm &amp; Mark Paid ({modalMode.toUpperCase()})
                </button>
              </Magnet>
            </div>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}

export default function TutorFeesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#52525B]">Loading fee ledger...</div>}>
      <TutorFeesContent />
    </Suspense>
  );
}
