'use client';

import React, { useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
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
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import { FeeStatusBadge, PaymentModeBadge } from '@/components/ui/Badge';
import { CorrectionRequestModal } from '@/components/ui/CorrectionRequestModal';
import { DeleteHoldButton } from '@/components/ui/DeleteHoldButton';
import { Modal } from '@/components/ui/Modal';
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon';
import { useClassora } from '@/lib/data-provider';
import {
  downloadInstallmentReceiptPDF,
  downloadMonthlyProfitStatementPDF,
} from '@/lib/pdf-generator';
import { formatBillingMonthLabel, formatINR, getCurrentBillingMonth, getTodayISO } from '@/lib/upi';
import { sendWhatsAppNotification } from '@/lib/whatsapp';
import { ExpenseCategory, FeeInstallment, PaymentMode } from '@/types/database';

const EXPENSE_CATEGORIES: Array<{ value: ExpenseCategory; label: string }> = [
  { value: 'rent', label: 'Hall / Centre Rent' },
  { value: 'printing', label: 'Printing, Xerox & Notes' },
  { value: 'utilities', label: 'Electricity, Wi-Fi & Water' },
  { value: 'salary', label: 'Co-Teacher / Staff Payout' },
  { value: 'supplies', label: 'Stationery, Markers & Supplies' },
  { value: 'marketing', label: 'Pamphlets & Marketing' },
  { value: 'other', label: 'Other Expenses' },
];

export function InstallmentsPanel() {
  const {
    currentUser,
    activeTuition,
    students,
    feePlans,
    feeInstallments,
    correctionRequests,
    createFeePlanWithInstallments,
    deleteFeePlan,
    recordInstallmentPayment,
    submitCorrectionRequest,
    consumeUnlockedEdit,
  } = useClassora();

  const [instCorrectionTarget, setInstCorrectionTarget] = useState<{
    recordId: string;
    studentId: string;
    studentName: string;
    summaryTitle: string;
    currentValue: Record<string, unknown>;
    requestedValue: Record<string, unknown>;
  } | null>(null);

  const activeStudents = useMemo(
    () =>
      students
        .filter((s) => s.is_active)
        .sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [students]
  );

  const [createOpen, setCreateOpen] = useState(false);
  const [studentId, setStudentId] = useState('');
  const [planName, setPlanName] = useState('Annual Course Package');
  const [totalAmount, setTotalAmount] = useState('24000');
  const [discountAmount, setDiscountAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [rows, setRows] = useState<Array<{ title: string; dueDate: string; amountDue: string }>>([
    { title: 'Admission & 1st Installment', dueDate: getTodayISO(), amountDue: '10000' },
    { title: '2nd Installment', dueDate: getTodayISO(), amountDue: '7000' },
    { title: '3rd Final Installment', dueDate: getTodayISO(), amountDue: '7000' },
  ]);
  const [creating, setCreating] = useState(false);

  const [payInst, setPayInst] = useState<FeeInstallment | null>(null);
  const [payMode, setPayMode] = useState<PaymentMode>('upi');
  const [payAmt, setPayAmt] = useState('');
  const [payDate, setPayDate] = useState(getTodayISO());
  const [payUtr, setPayUtr] = useState('');
  const [payNote, setPayNote] = useState('');
  const [savingPay, setSavingPay] = useState(false);

  const applySplitPreset = (count: number, frontLoaded: boolean) => {
    const net = Math.max(0, (Number(totalAmount) || 0) - (Number(discountAmount) || 0));
    const baseDate = new Date();
    const out: Array<{ title: string; dueDate: string; amountDue: string }> = [];

    if (frontLoaded && count === 3) {
      const first = Math.round((net * 0.4) / 100) * 100;
      const rest = Math.max(0, Math.round((net - first) / 2));
      const rem = Math.max(0, net - first - rest);
      [first, rest, rem].forEach((amt, idx) => {
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + idx * 3, baseDate.getDate());
        out.push({
          title: idx === 0 ? 'Admission + Term 1' : `Installment #${idx + 1}`,
          dueDate: d.toISOString().slice(0, 10),
          amountDue: String(amt),
        });
      });
    } else {
      const each = Math.floor(net / count);
      const last = Math.max(0, net - each * (count - 1));
      for (let i = 0; i < count; i++) {
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + i * (12 / count), baseDate.getDate());
        out.push({
          title: i === 0 ? '1st Installment (Admission)' : `Installment #${i + 1}`,
          dueDate: d.toISOString().slice(0, 10),
          amountDue: String(i === count - 1 ? last : each),
        });
      }
    }
    setRows(out);
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetStuId = studentId || activeStudents[0]?.id;
    if (!targetStuId) {
      toast.error('Enroll a student first before creating an installment plan.');
      return;
    }
    setCreating(true);
    const res = await createFeePlanWithInstallments({
      studentId: targetStuId,
      planName,
      totalAmount: Number(totalAmount) || 0,
      discountAmount: Number(discountAmount) || 0,
      notes,
      installments: rows.map((r) => ({
        title: r.title,
        dueDate: r.dueDate,
        amountDue: Number(r.amountDue) || 0,
      })),
    });
    setCreating(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not create package plan.');
      return;
    }
    toast.success('Package & installment schedule created!');
    setCreateOpen(false);
  };

  const openPayModal = (inst: FeeInstallment) => {
    const stu = students.find((s) => s.id === inst.student_id);
    setPayInst(inst);
    setPayMode(inst.payment_mode ?? (stu?.preferred_payment_mode === 'cash' ? 'cash' : 'upi'));
    setPayAmt(String(inst.amount_due));
    setPayDate(getTodayISO());
    setPayUtr(inst.utr_last4 ?? '');
    setPayNote(inst.payment_note ?? '');
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInst || savingPay) return;
    setSavingPay(true);
    try {
      const saved = await recordInstallmentPayment({
        installmentId: payInst.id,
        amountPaid: Number(payAmt) || 0,
        paymentMode: payMode,
        utrLast4: payMode === 'upi' ? payUtr : undefined,
        paymentNote: payNote,
        paidAt: payDate,
      });
      if (saved) {
        if (saved.status === 'paid') {
          try {
            confetti({ particleCount: 50, spread: 55, origin: { y: 0.7 } });
          } catch {
            // ignore
          }
        }
        toast.success(`Recorded ${formatINR(saved.amount_paid)} via ${payMode.toUpperCase()} (${saved.receipt_number})`);
        setPayInst(null);
      }
    } finally {
      setSavingPay(false);
    }
  };

  const totalPlanVal = feePlans.reduce(
    (sum, p) => sum + Math.max(0, Number(p.total_amount) - Number(p.discount_amount || 0)),
    0
  );
  const totalInstCollected = feeInstallments
    .filter((i) => i.status === 'paid' || i.status === 'partial')
    .reduce((sum, i) => sum + Number(i.amount_paid || 0), 0);
  const totalInstPending = feeInstallments.reduce(
    (sum, i) => sum + Math.max(0, Number(i.amount_due || 0) - Number(i.amount_paid || 0)),
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1B0D11] dark:text-white">
            Package &amp; Installment Fee Plans
          </h2>
          <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
            Built for 11th–12th, JEE/NEET &amp; annual packages — Admission Fee + 2, 3, or 4 custom installments with UPI/Cash receipts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setStudentId(activeStudents[0]?.id ?? '');
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-4 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm cursor-pointer w-fit transition-colors"
        >
          <Plus className="h-4 w-4" /> Create Installment Plan
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-4">
          <p className="text-xs text-[#5E454C] dark:text-rose-200/75">Total Active Packages</p>
          <p className="font-mono-num text-2xl font-bold mt-1">{formatINR(totalPlanVal)}</p>
        </div>
        <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5]/60 dark:bg-emerald-950/30 p-4">
          <p className="text-xs text-[#059669]">Installments Collected</p>
          <p className="font-mono-num text-2xl font-bold mt-1 text-[#059669]">
            {formatINR(totalInstCollected)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#FECDD3] bg-[#FFF1F2]/60 dark:bg-rose-950/30 p-4">
          <p className="text-xs text-[#BE123C]">Installments Pending</p>
          <p className="font-mono-num text-2xl font-bold mt-1 text-[#BE123C]">
            {formatINR(totalInstPending)}
          </p>
        </div>
      </div>

      {feePlans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-rose-950/20 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-10 text-center space-y-3">
          <Layers className="h-9 w-9 text-[#BE123C] dark:text-[#FDA4AF] mx-auto" />
          <p className="text-sm font-semibold">No Installment Plans Created Yet</p>
          <p className="text-xs text-[#5E454C] dark:text-rose-200/75 max-w-md mx-auto">
            Click &ldquo;Create Installment Plan&rdquo; for students paying in annual/semester packages instead of monthly fees.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {feePlans.map((plan) => {
            const stu = students.find((s) => s.id === plan.student_id);
            const items = feeInstallments
              .filter((fi) => fi.plan_id === plan.id)
              .sort((a, b) => a.installment_no - b.installment_no);
            const netPkg = Math.max(0, Number(plan.total_amount) - Number(plan.discount_amount || 0));
            const paidPkg = items.reduce((s, i) => s + Number(i.amount_paid || 0), 0);

            return (
              <div
                key={plan.id}
                className="rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-4 shadow-editorial"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-rose-950/10 dark:border-rose-200/10 pb-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-base text-[#1B0D11] dark:text-white">
                        {stu?.full_name ?? 'Student'} — {plan.plan_name}
                      </h3>
                      {stu && (
                        <span className="rounded-md bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-2 py-0.5 text-[10px] font-semibold text-[#BE123C] dark:text-[#FDA4AF]">
                          {stu.level}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/75 font-mono-num mt-0.5">
                      Net Package: {formatINR(netPkg)} · Paid: {formatINR(paidPkg)} · Balance:{' '}
                      <strong className="text-[#BE123C]">{formatINR(Math.max(0, netPkg - paidPkg))}</strong>
                    </p>
                  </div>
                  {items.some(
                    (fi) =>
                      Number(fi.amount_paid || 0) > 0 ||
                      fi.status === 'paid' ||
                      fi.status === 'partial' ||
                      fi.status === 'verification_pending'
                  ) ? (() => {
                    const planUnlock = correctionRequests.find(
                      (r) =>
                        r.record_type === 'fee_installment' &&
                        r.record_id === plan.id &&
                        r.status === 'approved'
                    );
                    if (planUnlock) {
                      return (
                        <DeleteHoldButton
                          solid
                          size="xs"
                          label="Hold · Delete Plan"
                          doneLabel="Deleted"
                          onConfirmDelete={async () => {
                            const res = await consumeUnlockedEdit({
                              requestId: planUnlock.id,
                              recordType: 'fee_installment',
                              recordId: plan.id,
                              editPayload: { operation: 'delete_plan', planId: plan.id },
                            });
                            if (!res.ok) toast.error(res.error || 'Could not remove unlocked plan.');
                            else toast.success('Removed unlocked fee package!');
                          }}
                        />
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          setInstCorrectionTarget({
                            recordId: plan.id,
                            studentId: plan.student_id,
                            studentName: stu?.full_name ?? 'Student',
                            summaryTitle: `Remove Paid Fee Package: ${plan.plan_name} — ${stu?.full_name ?? 'Student'}`,
                            currentValue: { paidAmount: paidPkg, planName: plan.plan_name },
                            requestedValue: { operation: 'delete_plan', planId: plan.id },
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-xs font-semibold text-[#B45309] cursor-pointer"
                      >
                        <Lock className="h-3.5 w-3.5" /> Locked · Request Edit
                      </button>
                    );
                  })() : (
                    <DeleteHoldButton
                      size="xs"
                      label="Hold · Remove Plan"
                      doneLabel="Removed"
                      onConfirmDelete={async () => {
                        const res = await deleteFeePlan(plan.id);
                        if (!res.ok) toast.error(res.error || 'Could not remove plan.');
                      }}
                    />
                  )}
                </div>

                <div className="space-y-2">
                  {items.map((inst) => (
                    <div
                      key={inst.id}
                      className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-xs sm:text-sm text-[#1B0D11] dark:text-white">
                            #{inst.installment_no} · {inst.title}
                          </span>
                          <FeeStatusBadge status={inst.status} paymentMode={inst.payment_mode} />
                          {inst.payment_mode && (
                            <PaymentModeBadge mode={inst.payment_mode} utrLast4={inst.utr_last4} />
                          )}
                        </div>
                        <p className="text-[11px] font-mono-num text-[#5E454C] dark:text-rose-200/75">
                          Due: {inst.due_date} · Amount: {formatINR(inst.amount_due)} · Paid:{' '}
                          <strong className="text-[#059669]">{formatINR(inst.amount_paid)}</strong>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {inst.status !== 'paid' && (
                          <button
                            type="button"
                            onClick={() => openPayModal(inst)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer transition-colors"
                          >
                            {inst.status === 'verification_pending' ? 'Verify & Mark Paid' : 'Record Payment'}
                          </button>
                        )}
                        {(inst.status === 'paid' || inst.status === 'partial') && inst.payment_mode && (() => {
                          const instUnlock = correctionRequests.find(
                            (r) =>
                              r.record_type === 'fee_installment' &&
                              r.record_id === inst.id &&
                              r.status === 'approved'
                          );
                          if (instUnlock) {
                            const nextMode: PaymentMode = inst.payment_mode === 'upi' ? 'cash' : 'upi';
                            return (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await consumeUnlockedEdit({
                                    requestId: instUnlock.id,
                                    recordType: 'fee_installment',
                                    recordId: inst.id,
                                    editPayload: {
                                      operation: 'adjust_installment',
                                      paymentMode: nextMode,
                                    },
                                  });
                                  if (!res.ok) toast.error(res.error || 'Could not update installment.');
                                  else toast.success(`Switched mode to ${nextMode.toUpperCase()} & relocked!`);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#059669] px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                Admin Unlocked · Switch to {nextMode.toUpperCase()}
                              </button>
                            );
                          }
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                setInstCorrectionTarget({
                                  recordId: inst.id,
                                  studentId: inst.student_id,
                                  studentName: stu?.full_name ?? 'Student',
                                  summaryTitle: `Adjust Installment #${inst.installment_no} (${inst.title}) — ${stu?.full_name ?? 'Student'}`,
                                  currentValue: {
                                    amountPaid: inst.amount_paid,
                                    paymentMode: inst.payment_mode,
                                    status: inst.status,
                                  },
                                  requestedValue: {
                                    operation: 'adjust_installment',
                                    paymentMode: inst.payment_mode === 'upi' ? 'cash' : 'upi',
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[11px] font-semibold text-[#B45309] cursor-pointer"
                            >
                              <Lock className="h-3 w-3" /> Locked · Request Edit
                            </button>
                          );
                        })()}
                        {activeTuition && stu && inst.amount_paid > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              downloadInstallmentReceiptPDF({
                                tuition: activeTuition,
                                student: stu,
                                plan,
                                installment: inst,
                                planInstallments: items,
                              });
                              toast.success('Installment PDF Receipt downloaded!');
                            }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-2.5 py-1.5 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] cursor-pointer"
                            >
                              <FileDown className="h-3.5 w-3.5" /> Receipt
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
                                type: inst.status === 'paid' ? 'fee_paid_confirmation' : 'fee_reminder',
                                data: {
                                  studentName: stu.full_name,
                                  level: stu.level,
                                  billingMonth: `${plan.plan_name} (${inst.title})`,
                                  amountDue: Math.max(0, Number(inst.amount_due) - Number(inst.amount_paid)),
                                  amountPaid: inst.amount_paid,
                                  paymentMode: inst.payment_mode,
                                  utrLast4: inst.utr_last4,
                                  receiptNumber: inst.receipt_number,
                                },
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-[#25D366] hover:bg-[#16A34A] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <WhatsAppIcon className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Package Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Package / Installment Plan"
        subtitle="Split course fees into Admission + 2, 3, or 4 scheduled installments"
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleCreatePlan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Select Student *</label>
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              >
                {activeStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.level})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Package Name *</label>
              <input
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="12th Science Annual Package"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Total Course Fee (₹) *</label>
              <input
                type="number"
                required
                min={0}
                value={totalAmount}
                onChange={(e) => setTotalAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Discount / Scholarship (₹)</label>
              <input
                type="number"
                min={0}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <span className="text-[11px] font-semibold text-[#5E454C] dark:text-rose-200/75 self-center mr-1">
              Quick Split:
            </span>
            <button
              type="button"
              onClick={() => applySplitPreset(2, false)}
              className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
            >
              2 Terms (50/50)
            </button>
            <button
              type="button"
              onClick={() => applySplitPreset(3, true)}
              className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
            >
              Admission + 2 Terms
            </button>
            <button
              type="button"
              onClick={() => applySplitPreset(4, false)}
              className="rounded-lg border border-rose-950/15 dark:border-rose-200/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-[#FFF1F2] dark:hover:bg-[#260912] cursor-pointer"
            >
              4 Quarterly
            </button>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {rows.map((r, idx) => (
              <div key={`inst-draft-${idx}`} className="grid grid-cols-12 gap-2 items-center">
                <input
                  required
                  value={r.title}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x))
                    )
                  }
                  placeholder={`Installment #${idx + 1}`}
                  className="col-span-5 rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2.5 py-1.5 text-xs outline-none"
                />
                <input
                  required
                  type="date"
                  value={r.dueDate}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, dueDate: e.target.value } : x))
                    )
                  }
                  className="col-span-4 rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2 py-1.5 text-xs outline-none"
                />
                <input
                  required
                  type="number"
                  min={0}
                  value={r.amountDue}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, amountDue: e.target.value } : x))
                    )
                  }
                  className="col-span-2 rounded-lg border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-2 py-1.5 text-xs font-mono-num outline-none"
                />
                <DeleteHoldButton
                  size="xs"
                  label=""
                  doneLabel=""
                  disabled={rows.length <= 1}
                  className="col-span-1 !px-2 justify-self-center"
                  ariaLabel="Hold to remove installment row"
                  onConfirmDelete={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                { title: `Installment #${prev.length + 1}`, dueDate: getTodayISO(), amountDue: '0' },
              ])
            }
            className="text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] hover:underline cursor-pointer"
          >
            + Add Installment Row
          </button>

          <div>
            <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Package Notes (Optional)</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Includes study modules & test series"
              className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50 transition-colors"
          >
            {creating ? 'Creating Plan...' : 'Save Installment Plan'}
          </button>
        </form>
      </Modal>

      {/* Record Installment Payment Modal */}
      <Modal
        open={Boolean(payInst)}
        onClose={() => setPayInst(null)}
        title={`Record Payment · ${payInst?.title ?? ''}`}
        subtitle={`Due: ${formatINR(payInst?.amount_due ?? 0)}`}
      >
        {payInst && (
          <form onSubmit={handleConfirmPay} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              {(['upi', 'cash'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPayMode(m)}
                  className={`rounded-xl border-2 p-3 text-left transition-all cursor-pointer ${
                    payMode === m
                      ? m === 'upi'
                        ? 'border-[#BE123C] bg-[#FFF1F2] dark:bg-[#BE123C]/20'
                        : 'border-[#B45309] bg-[#FFFBEB] dark:bg-amber-950/60'
                      : 'border-rose-950/15 dark:border-rose-200/15'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase">
                    {m === 'upi' ? <Smartphone className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" /> : <Banknote className="h-4 w-4 text-[#B45309]" />}
                    {m === 'upi' ? 'UPI Transfer' : 'Cash Handover'}
                  </span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Amount Paid (₹)</label>
                <input
                  type="number"
                  required
                  min={1}
                  value={payAmt}
                  onChange={(e) => setPayAmt(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num outline-none focus:border-[#BE123C]"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Payment Date</label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
                />
              </div>
            </div>

            {payMode === 'upi' && (
              <div>
                <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">UTR Last 4 Digits (Optional)</label>
                <input
                  maxLength={8}
                  value={payUtr}
                  onChange={(e) => setPayUtr(e.target.value)}
                  placeholder="4821"
                  className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num outline-none focus:border-[#BE123C]"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Note (Optional)</label>
              <input
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                placeholder="GPay / Cash handover at centre"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
              />
            </div>

            <button
              type="submit"
              disabled={savingPay}
              className="w-full rounded-xl bg-[#059669] hover:bg-emerald-700 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {savingPay ? 'Recording...' : `Confirm ${payMode.toUpperCase()} Payment`}
            </button>
          </form>
        )}
      </Modal>

      <CorrectionRequestModal
        open={Boolean(instCorrectionTarget && activeTuition)}
        onClose={() => setInstCorrectionTarget(null)}
        title="Request Installment Plan / Payment Correction"
        summaryText={instCorrectionTarget?.summaryTitle ?? ''}
        onSubmitReason={async (reason) => {
          if (!instCorrectionTarget || !activeTuition) {
            return { ok: false, error: 'Missing installment target.' };
          }
          return submitCorrectionRequest({
            tuitionId: activeTuition.id,
            recordType: 'fee_installment',
            recordId: instCorrectionTarget.recordId,
            studentId: instCorrectionTarget.studentId,
            studentName: instCorrectionTarget.studentName,
            summaryTitle: instCorrectionTarget.summaryTitle,
            currentValue: instCorrectionTarget.currentValue,
            requestedValue: instCorrectionTarget.requestedValue,
            reason,
            requestedByRole: 'tutor',
            requestedByName: currentUser?.full_name || 'Tutor',
            requestedById: currentUser?.id ?? null,
          });
        }}
      />
    </div>
  );
}

export function ExpensesProfitPanel({
  canViewRevenue = true,
}: {
  canViewRevenue?: boolean;
}) {
  const {
    activeTuition,
    fees,
    feeInstallments,
    tuitionExpenses,
    createExpense,
    deleteExpense,
  } = useClassora();

  const [monthKey, setMonthKey] = useState(getCurrentBillingMonth());
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('rent');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [expenseDate, setExpenseDate] = useState(getTodayISO());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const monthExpenses = useMemo(
    () =>
      tuitionExpenses
        .filter((e) => e.month_key === monthKey)
        .sort((a, b) => b.expense_date.localeCompare(a.expense_date)),
    [tuitionExpenses, monthKey]
  );

  const pnl = useMemo(() => {
    const monthlyFees = fees.filter((f) => f.billing_month === monthKey);
    const monthlyUpi = monthlyFees
      .filter((f) => f.payment_mode === 'upi' && (f.status === 'paid' || f.status === 'partial'))
      .reduce((s, f) => s + Number(f.amount_paid || 0), 0);
    const monthlyCash = monthlyFees
      .filter((f) => f.payment_mode === 'cash' && (f.status === 'paid' || f.status === 'partial'))
      .reduce((s, f) => s + Number(f.amount_paid || 0), 0);

    const monthInst = feeInstallments.filter(
      (i) => (i.status === 'paid' || i.status === 'partial') && (i.paid_at ?? '').slice(0, 7) === monthKey
    );
    const instUpi = monthInst
      .filter((i) => i.payment_mode === 'upi')
      .reduce((s, i) => s + Number(i.amount_paid || 0), 0);
    const instCash = monthInst
      .filter((i) => i.payment_mode === 'cash')
      .reduce((s, i) => s + Number(i.amount_paid || 0), 0);

    const totalRevenue = monthlyUpi + monthlyCash + instUpi + instCash;
    const totalExpenses = monthExpenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    return {
      monthlyUpi,
      monthlyCash,
      instUpi,
      instCash,
      totalRevenue,
      totalExpenses,
      netProfit: totalRevenue - totalExpenses,
    };
  }, [fees, feeInstallments, monthExpenses, monthKey]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || Number(amount) <= 0) {
      toast.error('Enter expense description and valid amount.');
      return;
    }
    setSaving(true);
    const res = await createExpense({
      title,
      category,
      amount: Number(amount),
      paymentMode,
      expenseDate,
      notes,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error || 'Could not record expense.');
      return;
    }
    toast.success('Expense logged!');
    setTitle('');
    setAmount('');
    setNotes('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1B0D11] dark:text-white">
            Monthly Expense Book &amp; Net Profit
          </h2>
          <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
            Track rent, xerox/printing, electricity &amp; assistant payouts alongside monthly + installment fee revenue.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] px-3 py-2">
            <Calendar className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" />
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="bg-transparent text-xs font-semibold outline-none"
            />
          </div>

          {canViewRevenue && activeTuition && (
            <button
              type="button"
              onClick={() => {
                downloadMonthlyProfitStatementPDF({
                  tuition: activeTuition,
                  monthKey,
                  monthlyUpiCollected: pnl.monthlyUpi,
                  monthlyCashCollected: pnl.monthlyCash,
                  installmentUpiCollected: pnl.instUpi,
                  installmentCashCollected: pnl.instCash,
                  expenses: monthExpenses,
                });
                toast.success('Downloaded Monthly Profit & Expense Statement PDF!');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2] dark:bg-[#BE123C]/20 px-3.5 py-2 text-xs font-semibold text-[#BE123C] dark:text-[#FDA4AF] cursor-pointer"
            >
              <FileDown className="h-4 w-4" /> Export P&amp;L PDF
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {canViewRevenue && (
          <div className="rounded-2xl border border-[#FECDD3] dark:border-rose-300/20 bg-[#FFF1F2]/75 dark:bg-[#BE123C]/15 p-4">
            <p className="text-xs font-medium text-[#BE123C] dark:text-[#FDA4AF] flex items-center gap-1">
              <IndianRupee className="h-3.5 w-3.5" /> Fees Collected ({formatBillingMonthLabel(monthKey)})
            </p>
            <p className="font-mono-num text-2xl font-bold mt-1 text-[#1B0D11] dark:text-white">
              {formatINR(pnl.totalRevenue)}
            </p>
            <p className="text-[11px] font-mono-num text-[#5E454C] dark:text-rose-200/75 mt-0.5">
              UPI {formatINR(pnl.monthlyUpi + pnl.instUpi)} · Cash {formatINR(pnl.monthlyCash + pnl.instCash)}
            </p>
          </div>
        )}

        <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB]/60 dark:bg-amber-950/30 p-4">
          <p className="text-xs font-medium text-[#B45309] flex items-center gap-1">
            <TrendingDown className="h-3.5 w-3.5" /> Total Expenses
          </p>
          <p className="font-mono-num text-2xl font-bold mt-1 text-[#B45309]">
            {formatINR(pnl.totalExpenses)}
          </p>
          <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-0.5">
            {monthExpenses.length} expense voucher{monthExpenses.length === 1 ? '' : 's'}
          </p>
        </div>

        {canViewRevenue && (
          <div
            className={`rounded-2xl border p-4 ${
              pnl.netProfit >= 0
                ? 'border-[#A7F3D0] bg-[#ECFDF5]/60 dark:bg-emerald-950/30'
                : 'border-[#FECDD3] bg-[#FFF1F2]/60 dark:bg-rose-950/30'
            }`}
          >
            <p
              className={`text-xs font-medium flex items-center gap-1 ${
                pnl.netProfit >= 0 ? 'text-[#059669]' : 'text-[#BE123C]'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" /> Net Profit / Surplus
            </p>
            <p
              className={`font-mono-num text-2xl font-bold mt-1 ${
                pnl.netProfit >= 0 ? 'text-[#059669]' : 'text-[#BE123C]'
              }`}
            >
              {formatINR(pnl.netProfit)}
            </p>
            <p className="text-[11px] text-[#5E454C] dark:text-rose-200/75 mt-0.5">Revenue minus Expenses</p>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleAddExpense}
          className="lg:col-span-5 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-3.5 shadow-editorial h-fit"
        >
          <h3 className="font-bold text-sm text-[#1B0D11] dark:text-white flex items-center gap-1.5">
            <Receipt className="h-4 w-4 text-[#BE123C] dark:text-[#FDA4AF]" /> Log Tuition Expense
          </h3>

          <div>
            <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Expense Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Hall Rent / Unit Test Printout Xerox"
              className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm text-[#1B0D11] dark:text-[#FDF2F4] outline-none focus:border-[#BE123C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold outline-none focus:border-[#BE123C]"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Amount (₹) *</label>
              <input
                type="number"
                required
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="1500"
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm font-mono-num outline-none focus:border-[#BE123C]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Paid Via</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs font-semibold outline-none focus:border-[#BE123C]"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Date</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-xs outline-none focus:border-[#BE123C]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#5E454C] dark:text-rose-200/80">Notes (Optional)</label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Bill / vendor details"
              className="mt-1 w-full rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] px-3 py-2 text-sm outline-none focus:border-[#BE123C]"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#BE123C] hover:bg-[#9F1239] dark:bg-[#E11D48] dark:hover:bg-[#BE123C] py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50 transition-colors"
          >
            {saving ? 'Saving...' : 'Add Expense Entry'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-2xl border border-rose-950/15 dark:border-rose-200/15 bg-white dark:bg-[#19050B] p-5 space-y-3 shadow-editorial">
          <h3 className="font-bold text-sm text-[#1B0D11] dark:text-white flex items-center justify-between">
            <span>Expenses in {formatBillingMonthLabel(monthKey)}</span>
            <CheckCircle2 className="h-4 w-4 text-[#059669]" />
          </h3>
          {monthExpenses.length === 0 ? (
            <p className="text-xs text-[#5E454C] dark:text-rose-200/75 py-10 text-center">
              No expenses recorded for {formatBillingMonthLabel(monthKey)} yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {monthExpenses.map((exp) => (
                <div
                  key={exp.id}
                  className="rounded-xl border border-rose-950/15 dark:border-rose-200/15 bg-[#FAF5F5] dark:bg-[#140409] p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm text-[#1B0D11] dark:text-white truncate">
                        {exp.title}
                      </span>
                      <PaymentModeBadge mode={exp.payment_mode} />
                    </div>
                    <p className="text-xs text-[#5E454C] dark:text-rose-200/75">
                      {EXPENSE_CATEGORIES.find((c) => c.value === exp.category)?.label ?? exp.category} ·{' '}
                      <span className="font-mono-num">{exp.expense_date}</span>
                      {exp.notes ? ` · ${exp.notes}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono-num font-bold text-sm text-[#B45309]">
                      -{formatINR(exp.amount)}
                    </span>
                    <DeleteHoldButton
                      size="xs"
                      label="Delete"
                      doneLabel="Deleted"
                      onConfirmDelete={() => void deleteExpense(exp.id)}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
