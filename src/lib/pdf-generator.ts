import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import {
  Attendance,
  Fee,
  FeeInstallment,
  FeePlan,
  Homework,
  HomeworkStatus,
  PlanTier,
  Quiz,
  QuizAttempt,
  StudentCertificate,
  Test,
  TestScore,
  Tuition,
  TuitionExpense,
} from '@/types/database';
import { buildDoorQrToken } from './staff-permissions';
import {
  computeStudentAttendanceStats,
  formatJoinDateShort,
  getStudentJoinMonth,
  isStudentJoinedOnDate,
} from './alphabet';
import { getStudentXpSummary, isHomeworkOverdue } from './media';
import {
  applyExecutiveFooters,
  computeAcademicGrade,
  drawBatchFlowEmblem,
  drawCalloutBox,
  drawDistributionBars,
  drawExecutiveMasthead,
  drawInstituteCrest,
  drawKpiCards,
  drawMetadataPanel,
  drawSectionTitle,
  drawSignatoryBlock,
  formatPdfDate,
  formatPdfDateTime,
  getTonePalette,
  PDF_COLORS,
  pdfINR,
  safePdfText,
  SemanticTone,
} from './pdf-theme';
import { formatBillingMonthLabel } from './upi';

export interface PdfTuitionInfo {
  name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  upi_id?: string | null;
  accepts_upi?: boolean;
  accepts_cash?: boolean;
  slug?: string | null;
}

export interface PdfStudentInfo {
  id: string;
  full_name: string;
  student_code: string;
  level: string;
  stream_or_board?: string | null;
  usual_slot?: string | null;
  parent_name?: string | null;
  parent_phone?: string | null;
  student_phone?: string | null;
  preferred_payment_mode?: string | null;
  monthly_fee?: number | null;
  sibling_discount?: number | null;
  joined_at?: string | null;
  created_at?: string | null;
  streak_days: number;
  stars_count: number;
}

export interface ProgressReportMonthRow {
  monthLabel: string;
  presentCount: number;
  totalAttCount: number;
  attendancePct: number;
  hwDoneCount: number;
  hwTotalCount: number;
  testsCount: number;
  avgTestPct: number | null;
}

export interface StudentProgressPayload {
  attendancePercent: number;
  attendanceStats: {
    presentCount: number;
    lateCount: number;
    absentCount: number;
    totalCount: number;
  };
  homeworkSummary: {
    doneCount: number;
    totalCount: number;
    overdueCount: number;
  };
  quizSummary: {
    completedAttempts: number;
    avgQuizPct: number | null;
    totalQuizzesAvailable: number;
  };
  tests: Test[];
  testScores: TestScore[];
  monthlyBreakdown: ProgressReportMonthRow[];
  fromMonth?: string;
  toMonth?: string;
  periodLabel: string;
}

function shiftYearMonth(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return ym;
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function buildMonthList(startYm: string, endYm: string): string[] {
  const safeStart = startYm <= endYm ? startYm : endYm;
  const out: string[] = [];
  let cursor = safeStart;
  for (let i = 0; i < 48 && cursor <= endYm; i++) {
    out.push(cursor);
    cursor = shiftYearMonth(cursor, 1);
  }
  return out.length ? out : [endYm];
}

/**
 * Pure shared analytics builder so Tutor, Parent, and Student portals produce
 * consistent, join-date-accurate Academic Report Cards without duplicating logic.
 */
export function buildStudentProgressPayload(params: {
  student: PdfStudentInfo;
  attendance: Attendance[];
  homework: Homework[];
  homeworkStatus: HomeworkStatus[];
  tests: Test[];
  testScores: TestScore[];
  quizzes?: Quiz[];
  quizAttempts?: QuizAttempt[];
  fromMonth?: string;
  toMonth?: string;
  todayISO: string;
}): StudentProgressPayload {
  const {
    student,
    attendance,
    homework,
    homeworkStatus,
    tests,
    testScores,
    quizzes = [],
    quizAttempts = [],
    todayISO,
  } = params;

  const currMonth = todayISO.slice(0, 7);
  const joinYm = getStudentJoinMonth(student) || currMonth;
  const startRange = params.fromMonth || (joinYm <= currMonth ? joinYm : currMonth);
  const endRange = params.toMonth || currMonth;
  const normalizedFrom = startRange <= endRange ? startRange : endRange;
  const normalizedTo = endRange >= startRange ? endRange : startRange;

  const periodLabel =
    normalizedFrom === normalizedTo
      ? formatBillingMonthLabel(normalizedFrom)
      : `${formatBillingMonthLabel(normalizedFrom)} - ${formatBillingMonthLabel(normalizedTo)}`;

  const allAtt = computeStudentAttendanceStats(student, attendance);
  const rangedAtt = allAtt.records.filter((a) => {
    const ym = a.attendance_date.slice(0, 7);
    return ym >= normalizedFrom && ym <= normalizedTo;
  });

  const presentOnly = rangedAtt.filter((a) => a.status === 'present').length;
  const lateCount = rangedAtt.filter((a) => a.status === 'late').length;
  const absentCount = rangedAtt.filter((a) => a.status === 'absent').length;
  const presentCount = presentOnly + lateCount;
  const totalCount = rangedAtt.length;
  const attendancePercent = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

  const studentHw = homework.filter(
    (h) =>
      (h.target_type === 'level' && h.target_level === student.level) ||
      (h.target_type === 'specific_students' && h.target_student_ids?.includes(student.id))
  );
  const rangedHw = studentHw.filter((h) => {
    const ym = (h.due_date || h.created_at || '').slice(0, 7);
    return !/^\d{4}-\d{2}$/.test(ym) || (ym >= normalizedFrom && ym <= normalizedTo);
  });

  const hwDoneCount = rangedHw.filter((h) => {
    const st = homeworkStatus.find(
      (hs) => hs.homework_id === h.id && hs.student_id === student.id
    );
    return st?.status === 'checked';
  }).length;

  const hwOverdueCount = rangedHw.filter((h) => {
    const st = homeworkStatus.find(
      (hs) => hs.homework_id === h.id && hs.student_id === student.id
    );
    return isHomeworkOverdue(h.due_date, st?.status ?? 'pending', todayISO);
  }).length;

  const filteredScores = testScores.filter((ts) => {
    if (ts.student_id !== student.id) return false;
    const t = tests.find((tst) => tst.id === ts.test_id);
    if (!t) return false;
    if (t.test_date && !isStudentJoinedOnDate(student, t.test_date)) return false;
    const ym = (t.test_date || '').slice(0, 7);
    return !/^\d{4}-\d{2}$/.test(ym) || (ym >= normalizedFrom && ym <= normalizedTo);
  });

  const filteredTests = tests.filter((t) => {
    if (t.level !== student.level && !filteredScores.some((sc) => sc.test_id === t.id)) {
      return false;
    }
    if (t.test_date && !isStudentJoinedOnDate(student, t.test_date)) return false;
    const ym = (t.test_date || '').slice(0, 7);
    return !/^\d{4}-\d{2}$/.test(ym) || (ym >= normalizedFrom && ym <= normalizedTo);
  });

  const completedAttemptsList = quizAttempts.filter((qa) => {
    if (qa.student_id !== student.id) return false;
    if (qa.status && qa.status === 'in_progress') return false;
    const ym = (qa.completed_at || qa.started_at || '').slice(0, 7);
    return !/^\d{4}-\d{2}$/.test(ym) || (ym >= normalizedFrom && ym <= normalizedTo);
  });

  const avgQuizPct =
    completedAttemptsList.length > 0
      ? Math.round(
          completedAttemptsList.reduce(
            (acc, qa) => acc + (qa.total_questions > 0 ? (qa.score / qa.total_questions) * 100 : 0),
            0
          ) / completedAttemptsList.length
        )
      : null;

  const totalQuizzesAvailable = quizzes.filter((q) => q.level === student.level).length;

  const selectedMonths = buildMonthList(normalizedFrom, normalizedTo);
  const monthlyBreakdown: ProgressReportMonthRow[] = selectedMonths.map((ym) => {
    const mAtt = allAtt.records.filter((a) => a.attendance_date.slice(0, 7) === ym);
    const mPresent = mAtt.filter((a) => a.status === 'present' || a.status === 'late').length;
    const mAttPct = mAtt.length > 0 ? Math.round((mPresent / mAtt.length) * 100) : 0;

    const mHw = studentHw.filter((h) => (h.due_date || h.created_at).slice(0, 7) === ym);
    const mHwDone = mHw.filter((h) => {
      const st = homeworkStatus.find(
        (hs) => hs.homework_id === h.id && hs.student_id === student.id
      );
      return st?.status === 'checked';
    }).length;

    const mScores = filteredScores.filter((sc) => {
      const t = tests.find((tst) => tst.id === sc.test_id);
      return (t?.test_date || '').slice(0, 7) === ym;
    });
    const mAvgTestPct = mScores.length
      ? Math.round(
          mScores.reduce((acc, sc) => {
            const t = tests.find((tst) => tst.id === sc.test_id);
            return acc + (t && t.max_marks > 0 ? (sc.marks_obtained / t.max_marks) * 100 : 0);
          }, 0) / mScores.length
        )
      : null;

    return {
      monthLabel: formatBillingMonthLabel(ym),
      presentCount: mPresent,
      totalAttCount: mAtt.length,
      attendancePct: mAttPct,
      hwDoneCount: mHwDone,
      hwTotalCount: mHw.length,
      testsCount: mScores.length,
      avgTestPct: mAvgTestPct,
    };
  });

  return {
    attendancePercent,
    attendanceStats: {
      presentCount,
      lateCount,
      absentCount,
      totalCount,
    },
    homeworkSummary: {
      doneCount: hwDoneCount,
      totalCount: rangedHw.length,
      overdueCount: hwOverdueCount,
    },
    quizSummary: {
      completedAttempts: completedAttemptsList.length,
      avgQuizPct,
      totalQuizzesAvailable,
    },
    tests: filteredTests,
    testScores: filteredScores,
    monthlyBreakdown,
    fromMonth: normalizedFrom,
    toMonth: normalizedTo,
    periodLabel,
  };
}

/**
 * 1. Official Fee Receipt PDF — downloaded by Tutors and Parents.
 */
export function downloadFeeReceiptPDF(params: {
  tuition: PdfTuitionInfo;
  student: PdfStudentInfo;
  fee: Fee;
}): string {
  const { tuition, student, fee } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  const statusMeta: Record<Fee['status'], { label: string; tone: SemanticTone }> = {
    paid: { label: 'PAID IN FULL', tone: 'emerald' },
    partial: { label: 'PARTIAL PAYMENT', tone: 'amber' },
    verification_pending: { label: 'PENDING VERIFICATION', tone: 'sky' },
    unpaid: { label: 'PAYMENT DUE', tone: 'rose' },
  };
  const statusBadge = statusMeta[fee.status] ?? { label: 'RECEIPT', tone: 'neutral' };

  const contactLine = [
    tuition.phone ? `Tel: ${tuition.phone}` : '',
    tuition.upi_id ? `UPI ID: ${tuition.upi_id}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  let y = drawExecutiveMasthead(doc, {
    kicker: 'Official Tuition Fee Receipt',
    organizationName: tuition.name,
    subtitleLines: [tuition.address || '', contactLine],
    documentTitle: 'Fee Receipt',
    referenceLabel: 'Receipt Number',
    referenceValue: fee.receipt_number || 'PENDING',
    issuedDate: formatPdfDate(fee.paid_at || fee.created_at),
    statusBadge: { text: statusBadge.label, tone: statusBadge.tone },
  });

  const modeLabel =
    fee.payment_mode === 'upi'
      ? `UPI${fee.utr_last4 ? ` (UTR ****${fee.utr_last4})` : ''}`
      : fee.payment_mode === 'cash'
        ? 'Cash Handover'
        : 'Pending';

  const modeTone: SemanticTone =
    fee.payment_mode === 'upi' ? 'sky' : fee.payment_mode === 'cash' ? 'amber' : 'neutral';

  const grossFee = Number(student.monthly_fee ?? fee.amount_due);
  const discount = Number(student.sibling_discount ?? 0);
  const amountDue = Number(fee.amount_due || 0);
  const amountPaid = Number(fee.amount_paid || 0);
  const balance = Math.max(0, amountDue - amountPaid);

  y = drawMetadataPanel(
    doc,
    y,
    'Student & Payment Summary',
    [
      { label: 'Student Name:', value: student.full_name, bold: true },
      { label: 'Student ID:', value: student.student_code, tone: 'cobalt', bold: true },
      {
        label: 'Level / Course:',
        value: `${student.level}${student.stream_or_board ? ` (${student.stream_or_board})` : ''}`,
      },
      { label: 'Parent / Guardian:', value: student.parent_name || 'Self-Managed' },
      { label: 'Batch Session:', value: student.usual_slot || 'Flexible' },
    ],
    [
      { label: 'Billing Cycle:', value: formatBillingMonthLabel(fee.billing_month), bold: true },
      { label: 'Payment Mode:', value: modeLabel, tone: modeTone, bold: true },
      { label: 'Payment Date:', value: formatPdfDate(fee.paid_at || fee.created_at) },
      { label: 'Receipt Status:', value: statusBadge.label, tone: statusBadge.tone, bold: true },
      { label: 'Settled Cycle:', value: fee.billing_month },
    ]
  );

  y = drawKpiCards(doc, y, [
    {
      label: 'Net Fee Payable',
      value: pdfINR(amountDue),
      subtext: discount > 0 ? `Concession applied: ${pdfINR(discount)}` : 'Standard cycle tuition',
      tone: 'cobalt',
    },
    {
      label: 'Amount Received',
      value: pdfINR(amountPaid),
      subtext: modeLabel,
      tone: amountPaid > 0 ? 'emerald' : 'neutral',
      progressPct: amountDue > 0 ? Math.min(100, Math.round((amountPaid / amountDue) * 100)) : 0,
    },
    {
      label: 'Balance Remaining',
      value: pdfINR(balance),
      subtext: balance === 0 ? 'Account settled in full' : 'Pending balance due',
      tone: balance === 0 ? 'emerald' : 'rose',
    },
  ]);

  y = drawSectionTitle(
    doc,
    y,
    'Itemized Fee Breakdown',
    formatBillingMonthLabel(fee.billing_month)
  );

  const tableRows: Array<Array<string>> = [
    [
      `Monthly Tuition Fee (${formatBillingMonthLabel(fee.billing_month)})`,
      `${student.level}${student.usual_slot ? ` | ${student.usual_slot} Session` : ''}`,
      pdfINR(grossFee),
    ],
  ];
  if (discount > 0) {
    tableRows.push([
      'Sibling / Fee Concession',
      'Approved monthly discount',
      `- ${pdfINR(discount)}`,
    ]);
  }
  tableRows.push(['Net Payable Amount', 'Monthly billing total', pdfINR(amountDue)]);
  tableRows.push(['Amount Received', modeLabel, pdfINR(amountPaid)]);
  tableRows.push([
    'Balance Outstanding',
    balance === 0 ? 'Settled in full' : 'Payable immediately',
    pdfINR(balance),
  ]);

  autoTable(doc, {
    startY: y,
    margin: { top: 44, right: 40, bottom: 64, left: 40 },
    head: [['Description', 'Particulars', 'Amount']],
    body: tableRows.map((r) => r.map((c) => safePdfText(c))),
    theme: 'grid',
    headStyles: {
      fillColor: [...PDF_COLORS.obsidian],
      textColor: [...PDF_COLORS.white],
      fontStyle: 'bold',
      fontSize: 9,
      cellPadding: 8,
    },
    styles: {
      font: 'helvetica',
      fontSize: 9.2,
      textColor: [...PDF_COLORS.slate900],
      lineColor: [...PDF_COLORS.border],
      lineWidth: 0.6,
      cellPadding: 7.5,
    },
    alternateRowStyles: {
      fillColor: [...PDF_COLORS.paper],
    },
    columnStyles: {
      0: { cellWidth: 195, fontStyle: 'bold' },
      1: { cellWidth: 205, textColor: [...PDF_COLORS.slate600] },
      2: { halign: 'right', fontStyle: 'bold', cellWidth: pageWidth - 80 - 400 },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.row.index === tableRows.length - 1) {
        const pal = getTonePalette(balance === 0 ? 'emerald' : 'rose');
        data.cell.styles.fillColor = [...pal.bg];
        data.cell.styles.textColor = [...pal.ink];
        data.cell.styles.fontStyle = 'bold';
      }
      if (data.section === 'body' && discount > 0 && data.row.index === 1 && data.column.index === 2) {
        data.cell.styles.textColor = [...PDF_COLORS.emeraldInk];
      }
    },
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 180) +
    16;

  if (fee.payment_note) {
    y = drawCalloutBox(doc, y, {
      title: 'Transaction Verification Note',
      body: fee.payment_note,
      tone: fee.payment_mode === 'cash' ? 'amber' : 'sky',
    });
  }

  if (balance > 0 && tuition.accepts_upi && tuition.upi_id) {
    y = drawCalloutBox(doc, y, {
      title: 'Instant Balance Settlement via UPI',
      body: `Remaining balance of ${pdfINR(balance)} can be paid directly at zero convenience fee to UPI ID: ${tuition.upi_id} (Quote Student ID ${student.student_code}).`,
      tone: 'cobalt',
    });
  }

  drawSignatoryBlock(doc, y, {
    leftHeading: 'Verified Digital Payment Record',
    leftNote:
      'Computer-generated receipt issued through BatchFlow. Valid without ink signature for tuition fee reconciliation.',
    rightSignerTitle: 'Authorized Tutor / Accounts',
    rightInstituteName: tuition.name,
  });

  applyExecutiveFooters(
    doc,
    `${tuition.name} | Receipt ${fee.receipt_number || 'PENDING'} (${student.student_code})`
  );

  const fileName = `BatchFlow_Receipt_${student.student_code}_${fee.billing_month}.pdf`;
  doc.save(fileName);
  return fileName;
}

export interface FeeLedgerPdfRow {
  studentName: string;
  studentCode: string;
  level: string;
  cycleAndArrearsDue: number;
  amountPaid: number;
  balanceTotal: number;
  modeLabel: string;
  statusLabel: string;
  receiptNumber: string;
}

/**
 * 2. Monthly Fee Collection Statement PDF — downloaded by Tutors on /tutor/fees.
 */
export function downloadFeeCollectionStatementPDF(params: {
  tuition: PdfTuitionInfo;
  billingMonth: string;
  filterSummary: string;
  summary: {
    expected: number;
    collectedUpi: number;
    collectedCash: number;
    pending: number;
    verPendingCount: number;
  };
  rows: FeeLedgerPdfRow[];
}): string {
  const { tuition, billingMonth, filterSummary, summary, rows } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  const totalCollected = summary.collectedUpi + summary.collectedCash;
  const collectionRate =
    summary.expected > 0 ? Math.min(100, Math.round((totalCollected / summary.expected) * 100)) : 0;

  let y = drawExecutiveMasthead(doc, {
    kicker: 'Monthly Fee Collection Statement',
    organizationName: tuition.name,
    subtitleLines: [
      tuition.address || '',
      [
        tuition.phone ? `Tel: ${tuition.phone}` : '',
        tuition.upi_id ? `UPI: ${tuition.upi_id}` : '',
      ]
        .filter(Boolean)
        .join('  |  '),
    ],
    documentTitle: 'Fee Ledger',
    referenceLabel: 'Billing Cycle',
    referenceValue: formatBillingMonthLabel(billingMonth),
    issuedDate: formatPdfDate(),
    statusBadge: {
      text: `${collectionRate}% COLLECTED`,
      tone: collectionRate >= 85 ? 'emerald' : collectionRate >= 50 ? 'cobalt' : 'amber',
    },
  });

  y = drawKpiCards(doc, y, [
    {
      label: 'Expected (Month)',
      value: pdfINR(summary.expected),
      subtext: `${rows.length} student record${rows.length === 1 ? '' : 's'} shown`,
      tone: 'cobalt',
    },
    {
      label: 'Collected via UPI',
      value: pdfINR(summary.collectedUpi),
      subtext: `${totalCollected > 0 ? Math.round((summary.collectedUpi / totalCollected) * 100) : 0}% of collections`,
      tone: 'sky',
    },
    {
      label: 'Collected via Cash',
      value: pdfINR(summary.collectedCash),
      subtext: `${totalCollected > 0 ? Math.round((summary.collectedCash / totalCollected) * 100) : 0}% of collections`,
      tone: 'amber',
    },
    {
      label: 'Total Pending',
      value: pdfINR(summary.pending),
      subtext: `${collectionRate}% collected (incl. arrears)`,
      tone: summary.pending === 0 ? 'emerald' : 'rose',
      progressPct: collectionRate,
    },
  ]);

  const rowPaidSum = rows.reduce((s, r) => s + r.amountPaid, 0);
  const rowDueSum = rows.reduce((s, r) => s + r.cycleAndArrearsDue, 0);
  const rowBalSum = rows.reduce((s, r) => s + r.balanceTotal, 0);

  y = drawSectionTitle(doc, y, 'Student Fee Ledger Breakdown', `Scope: ${filterSummary}`);

  autoTable(doc, {
    startY: y,
    margin: { top: 44, right: 40, bottom: 64, left: 40 },
    head: [['#', 'Student & ID', 'Level', 'Total Due', 'Paid', 'Balance', 'Mode', 'Status', 'Receipt #']],
    body: rows.length
      ? rows.map((r, idx) => [
          String(idx + 1),
          safePdfText(`${r.studentName}\n${r.studentCode}`),
          safePdfText(r.level),
          pdfINR(r.cycleAndArrearsDue),
          pdfINR(r.amountPaid),
          pdfINR(r.balanceTotal),
          safePdfText(r.modeLabel),
          safePdfText(r.statusLabel),
          safePdfText(r.receiptNumber || '-'),
        ])
      : [['-', 'No fee records matching active filter.', '-', '-', '-', '-', '-', '-', '-']],
    foot: rows.length
      ? [
          [
            '',
            `Totals (${rows.length} students)`,
            '',
            pdfINR(rowDueSum),
            pdfINR(rowPaidSum),
            pdfINR(rowBalSum),
            '',
            '',
            '',
          ],
        ]
      : undefined,
    theme: 'grid',
    headStyles: {
      fillColor: [...PDF_COLORS.obsidian],
      textColor: [...PDF_COLORS.white],
      fontStyle: 'bold',
      fontSize: 8.2,
      cellPadding: 6,
    },
    footStyles: {
      fillColor: [...PDF_COLORS.cobaltTint],
      textColor: [...PDF_COLORS.obsidian],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 6.5,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: [...PDF_COLORS.slate900],
      lineColor: [...PDF_COLORS.border],
      lineWidth: 0.5,
      cellPadding: 5.5,
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [...PDF_COLORS.paper],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 20 },
      1: { cellWidth: 102 },
      2: { cellWidth: 52 },
      3: { halign: 'right', cellWidth: 54 },
      4: { halign: 'right', cellWidth: 50 },
      5: { halign: 'right', fontStyle: 'bold', cellWidth: 54 },
      6: { halign: 'center', cellWidth: 46 },
      7: { halign: 'center', fontStyle: 'bold', cellWidth: 54 },
      8: { halign: 'right', cellWidth: 83.28 },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 7) {
        const raw = String(data.cell.raw || '').trim().toUpperCase();
        const tone: SemanticTone =
          raw === 'PAID'
            ? 'emerald'
            : raw.includes('PARTIAL') || raw.includes('VERIFY')
              ? 'amber'
              : 'rose';
        const pal = getTonePalette(tone);
        data.cell.styles.fillColor = [...pal.bg];
        data.cell.styles.textColor = [...pal.ink];
      }
      if (data.section === 'body' && data.column.index === 6) {
        const raw = String(data.cell.raw || '').toUpperCase();
        if (raw.includes('UPI')) {
          data.cell.styles.textColor = [...PDF_COLORS.skyInk];
          data.cell.styles.fontStyle = 'bold';
        } else if (raw.includes('CASH')) {
          data.cell.styles.textColor = [...PDF_COLORS.amberInk];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  applyExecutiveFooters(
    doc,
    `${tuition.name} | Fee Statement (${formatBillingMonthLabel(billingMonth)})`
  );

  const fileName = `BatchFlow_FeeStatement_${billingMonth}.pdf`;
  doc.save(fileName);
  return fileName;
}

/**
 * 3. Academic Progress & Performance Report Card PDF — Parents, Tutors & Students.
 * Strictly zero fee or financial fields anywhere inside this report.
 */
export function downloadProgressReportPDF(params: {
  tuition: PdfTuitionInfo;
  student: PdfStudentInfo;
  attendancePercent: number;
  attendanceStats?: {
    presentCount: number;
    totalCount: number;
    lateCount?: number;
    absentCount?: number;
  };
  tests: Test[];
  testScores: TestScore[];
  fromMonth?: string;
  toMonth?: string;
  periodLabel?: string;
  homeworkSummary?: { doneCount: number; totalCount: number; overdueCount?: number };
  monthlyBreakdown?: ProgressReportMonthRow[];
  quizSummary?: {
    completedAttempts: number;
    avgQuizPct: number | null;
    totalQuizzesAvailable?: number;
  };
  tutorObservation?: string;
}): string {
  const {
    tuition,
    student,
    attendancePercent,
    attendanceStats,
    tests,
    testScores,
    fromMonth,
    toMonth,
    periodLabel,
    homeworkSummary,
    monthlyBreakdown,
    quizSummary,
    tutorObservation,
  } = params;

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const xp = getStudentXpSummary(student.stars_count);

  const resolvedPeriodLabel =
    periodLabel ||
    (fromMonth && toMonth
      ? fromMonth === toMonth
        ? formatBillingMonthLabel(fromMonth)
        : `${formatBillingMonthLabel(fromMonth)} - ${formatBillingMonthLabel(toMonth)}`
      : 'All Months Since Joining');

  const scoreMap = new Map(testScores.map((ts) => [ts.test_id, ts]));
  const matchingTests = tests.filter((t) => {
    const ym = (t.test_date || '').slice(0, 7);
    if (fromMonth && /^\d{4}-\d{2}$/.test(ym) && ym < fromMonth) return false;
    if (toMonth && /^\d{4}-\d{2}$/.test(ym) && ym > toMonth) return false;
    return (
      (t.level === student.level && isStudentJoinedOnDate(student, t.test_date)) ||
      scoreMap.has(t.id)
    );
  });

  let totalObtained = 0;
  let totalMax = 0;
  let gradedCount = 0;
  let bestSubject = '';
  let bestPct = -1;

  const testRows = matchingTests.map((t) => {
    const sc = scoreMap.get(t.id);
    const obtained = sc ? Number(sc.marks_obtained) : null;
    const pctNum =
      obtained !== null && t.max_marks > 0 ? Math.round((obtained / t.max_marks) * 100) : null;
    if (obtained !== null && t.max_marks > 0) {
      totalObtained += obtained;
      totalMax += t.max_marks;
      gradedCount += 1;
      if (pctNum !== null && pctNum > bestPct) {
        bestPct = pctNum;
        bestSubject = t.subject || t.title;
      }
    }
    const gradeMeta = computeAcademicGrade(pctNum);
    return {
      date: t.test_date || '-',
      title: t.title,
      subject: t.subject,
      scoreText: obtained !== null ? `${obtained} / ${t.max_marks}` : 'Not graded',
      pctNum,
      pctText: pctNum !== null ? `${pctNum}%` : '-',
      gradeText: pctNum !== null ? `${gradeMeta.grade}` : '-',
      gradeTone: gradeMeta.tone,
      remarks: sc?.remarks || '-',
    };
  });

  const overallTestPct = totalMax > 0 ? Math.round((totalObtained / totalMax) * 100) : null;
  const overallGrade = computeAcademicGrade(overallTestPct);

  let y = drawExecutiveMasthead(doc, {
    kicker: 'Student Academic Transcript & Progress Card',
    organizationName: tuition.name,
    subtitleLines: [
      tuition.tagline || 'Personalized Academic Progress & Assessment Report',
      tuition.address || '',
      tuition.phone ? `Academic Desk: ${tuition.phone}` : '',
    ],
    documentTitle: 'Report Card',
    referenceLabel: 'Student Code',
    referenceValue: student.student_code,
    issuedDate: formatPdfDate(),
    statusBadge:
      overallTestPct !== null
        ? {
            text: `GRADE ${overallGrade.grade} | ${overallGrade.descriptor}`,
            tone: overallGrade.tone,
          }
        : { text: 'ACTIVE TRACKING', tone: 'cobalt' },
  });

  y = drawMetadataPanel(
    doc,
    y,
    'Scholar Profile & Evaluation Period',
    [
      { label: 'Student Name:', value: student.full_name, bold: true },
      { label: 'Student Code:', value: student.student_code, tone: 'cobalt', bold: true },
      {
        label: 'Level / Batch:',
        value: `${student.level}${student.stream_or_board ? ` (${student.stream_or_board})` : ''}`,
      },
      { label: 'Batch Session:', value: student.usual_slot || 'Flexible' },
      { label: 'Joined Date:', value: formatJoinDateShort(student.joined_at) },
    ],
    [
      { label: 'Report Period:', value: resolvedPeriodLabel, bold: true },
      {
        label: 'Guardian:',
        value: student.parent_name || 'Self-Managed Learner',
      },
      {
        label: 'Overall Standing:',
        value: overallTestPct !== null ? `${overallGrade.grade} (${overallGrade.descriptor})` : 'Ongoing',
        tone: overallGrade.tone,
        bold: true,
      },
      {
        label: 'Study Streak:',
        value: `${student.streak_days} Day${student.streak_days === 1 ? '' : 's'}`,
      },
      {
        label: 'Scholar XP:',
        value: `Lv ${xp.level} (${xp.totalXp} XP) | ${xp.stars} Stars`,
        tone: 'cobalt',
      },
    ]
  );

  const attTone: SemanticTone =
    attendanceStats?.totalCount === 0
      ? 'neutral'
      : attendancePercent >= 85
        ? 'emerald'
        : attendancePercent >= 70
          ? 'amber'
          : 'rose';

  const hwPct =
    homeworkSummary && homeworkSummary.totalCount > 0
      ? Math.round((homeworkSummary.doneCount / homeworkSummary.totalCount) * 100)
      : null;

  const kpiCards = [
    {
      label: 'Attendance Rate',
      value: `${attendancePercent}%`,
      progressPct: attendanceStats?.totalCount === 0 ? 0 : attendancePercent,
      subtext: attendanceStats
        ? attendanceStats.totalCount === 0
          ? 'No sessions marked yet'
          : `${attendanceStats.presentCount}/${attendanceStats.totalCount} sessions present`
        : 'From enrollment date',
      tone: attTone,
    },
    {
      label: 'Homework Approved',
      value: hwPct !== null ? `${hwPct}%` : homeworkSummary ? '0%' : 'Tracked',
      progressPct: hwPct ?? 0,
      subtext: homeworkSummary
        ? `${homeworkSummary.doneCount}/${homeworkSummary.totalCount} done${
            homeworkSummary.overdueCount ? ` | ${homeworkSummary.overdueCount} overdue` : ''
          }`
        : 'Checked via portal',
      tone: (hwPct !== null && hwPct >= 80 ? 'emerald' : 'cobalt') as SemanticTone,
    },
    {
      label: 'Assessment Average',
      value: overallTestPct !== null ? `${overallTestPct}%` : '-',
      progressPct: overallTestPct ?? 0,
      subtext:
        gradedCount > 0
          ? `${totalObtained}/${totalMax} across ${gradedCount} test${gradedCount === 1 ? '' : 's'}`
          : 'No graded tests in period',
      tone: overallGrade.tone,
    },
    {
      label:
        quizSummary && quizSummary.completedAttempts > 0
          ? 'Exit Quiz Mastery'
          : 'Scholar Rank & Stars',
      value:
        quizSummary && quizSummary.completedAttempts > 0 && quizSummary.avgQuizPct !== null
          ? `${quizSummary.avgQuizPct}%`
          : `Level ${xp.level}`,
      progressPct:
        quizSummary && quizSummary.completedAttempts > 0 && quizSummary.avgQuizPct !== null
          ? quizSummary.avgQuizPct
          : xp.xpPercent,
      subtext:
        quizSummary && quizSummary.completedAttempts > 0
          ? `${quizSummary.completedAttempts} drill${quizSummary.completedAttempts === 1 ? '' : 's'} | ${xp.stars} Stars`
          : `${xp.stars} Stars (${xp.totalXp} XP)`,
      tone: 'sky' as SemanticTone,
    },
  ];

  y = drawKpiCards(doc, y, kpiCards);

  if (
    attendanceStats &&
    attendanceStats.totalCount > 0 &&
    (typeof attendanceStats.lateCount === 'number' ||
      typeof attendanceStats.absentCount === 'number')
  ) {
    const presentOnly = Math.max(
      0,
      attendanceStats.presentCount - (attendanceStats.lateCount ?? 0)
    );
    y = drawDistributionBars(doc, y, 'Attendance Summary Breakdown', [
      {
        label: 'Present (On Time)',
        count: presentOnly,
        maxCount: attendanceStats.totalCount,
        caption: `${presentOnly} / ${attendanceStats.totalCount} sessions`,
        tone: 'emerald',
      },
      {
        label: 'Late Check-In',
        count: attendanceStats.lateCount ?? 0,
        maxCount: attendanceStats.totalCount,
        caption: `${attendanceStats.lateCount ?? 0} session(s)`,
        tone: 'amber',
      },
      {
        label: 'Absent',
        count: attendanceStats.absentCount ?? 0,
        maxCount: attendanceStats.totalCount,
        caption: `${attendanceStats.absentCount ?? 0} session(s)`,
        tone: 'rose',
      },
    ]);
  }

  if (monthlyBreakdown && monthlyBreakdown.length > 0) {
    y = drawSectionTitle(doc, y, 'Monthly Trajectory Breakdown', resolvedPeriodLabel);

    autoTable(doc, {
      startY: y,
      margin: { top: 44, right: 40, bottom: 64, left: 40 },
      head: [['Month', 'Attendance Rate', 'Homework Approved', 'Assessments Average']],
      body: monthlyBreakdown.map((m) => [
        safePdfText(m.monthLabel),
        m.totalAttCount > 0
          ? `${m.attendancePct}% (${m.presentCount}/${m.totalAttCount})`
          : 'No sessions',
        m.hwTotalCount > 0 ? `${m.hwDoneCount} / ${m.hwTotalCount} Approved` : 'None assigned',
        m.avgTestPct !== null ? `${m.avgTestPct}% (${m.testsCount} test${m.testsCount === 1 ? '' : 's'})` : '-',
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: [...PDF_COLORS.cobalt],
        textColor: [...PDF_COLORS.white],
        fontStyle: 'bold',
        fontSize: 8.6,
        cellPadding: 6.5,
      },
      styles: {
        font: 'helvetica',
        fontSize: 8.2,
        textColor: [...PDF_COLORS.slate900],
        lineColor: [...PDF_COLORS.border],
        lineWidth: 0.55,
        cellPadding: 4.8,
      },
      alternateRowStyles: {
        fillColor: [...PDF_COLORS.paper],
      },
    });

    y =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 90) +
      11;
  }

  y = drawSectionTitle(
    doc,
    y,
    'Subject & Assessment Record',
    `${gradedCount} graded assessment${gradedCount === 1 ? '' : 's'}`
  );

  autoTable(doc, {
    startY: y,
    margin: { top: 44, right: 40, bottom: 64, left: 40 },
    head: [['Date', 'Assessment Title', 'Subject', 'Score', '%', 'Grade', 'Tutor Remarks']],
    body: testRows.length
      ? testRows.map((r) => [
          safePdfText(r.date),
          safePdfText(r.title),
          safePdfText(r.subject),
          safePdfText(r.scoreText),
          safePdfText(r.pctText),
          safePdfText(r.gradeText),
          safePdfText(r.remarks),
        ])
      : [['-', 'No tests recorded in selected period', '-', '-', '-', '-', '-']],
    foot:
      gradedCount > 0
        ? [
            [
              '',
              `Aggregate Across ${gradedCount} Test(s)`,
              '',
              `${totalObtained} / ${totalMax}`,
              `${overallTestPct}%`,
              overallGrade.grade,
              overallGrade.descriptor,
            ],
          ]
        : undefined,
    theme: 'grid',
    headStyles: {
      fillColor: [...PDF_COLORS.obsidian],
      textColor: [...PDF_COLORS.white],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 6.5,
    },
    footStyles: {
      fillColor: [...PDF_COLORS.cobaltTint],
      textColor: [...PDF_COLORS.obsidian],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 6.5,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      textColor: [...PDF_COLORS.slate900],
      lineColor: [...PDF_COLORS.border],
      lineWidth: 0.55,
      cellPadding: 4.8,
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [...PDF_COLORS.paper],
    },
    columnStyles: {
      0: { cellWidth: 64 },
      1: { cellWidth: 126, fontStyle: 'bold' },
      2: { cellWidth: 74 },
      3: { halign: 'right', cellWidth: 62 },
      4: { halign: 'right', fontStyle: 'bold', cellWidth: 38 },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 42 },
      6: { cellWidth: 109.28, textColor: [...PDF_COLORS.slate600] },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 5 && testRows[data.row.index]) {
        const rowMeta = testRows[data.row.index];
        if (rowMeta.gradeText !== '-') {
          const pal = getTonePalette(rowMeta.gradeTone);
          data.cell.styles.fillColor = [...pal.bg];
          data.cell.styles.textColor = [...pal.ink];
        }
      }
    },
  });

  y =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 110) +
    11;

  // Synthesize a thoughtful mentor observation when no manual note was supplied
  const autoRemarksParts: string[] = [];
  if (attendanceStats && attendanceStats.totalCount > 0) {
    autoRemarksParts.push(
      attendancePercent >= 85
        ? `Consistent attendance (${attendancePercent}%).`
        : attendancePercent >= 70
          ? `Regular attendance (${attendancePercent}%); aim for 85%+ continuity.`
          : `Attendance needs improvement (${attendancePercent}%).`
    );
  }
  if (hwPct !== null) {
    autoRemarksParts.push(
      hwPct >= 80
        ? `Strong homework discipline (${hwPct}% approved).`
        : `Complete pending practice assignments to boost mastery.`
    );
  }
  if (overallTestPct !== null) {
    autoRemarksParts.push(
      `Scored ${overallTestPct}% aggregate (${overallGrade.descriptor})${
        bestSubject ? `, highest in ${bestSubject} (${bestPct}%)` : ''
      }.`
    );
  }

  const finalObservation =
    tutorObservation ||
    (autoRemarksParts.length > 0
      ? autoRemarksParts.join(' ')
      : `Student enrolled on ${formatJoinDateShort(student.joined_at)}. Continuous attendance, daily notebook practice, and chapter quizzes will update this report automatically.`);

  y = drawCalloutBox(doc, y, {
    title: 'Academic Summary & Mentor Note',
    body: finalObservation,
    tone: overallTestPct !== null && overallTestPct >= 80 ? 'emerald' : 'cobalt',
  });

  drawSignatoryBlock(doc, y, {
    leftHeading: 'Official Academic Record',
    leftNote: `Calculated strictly from enrollment date (${formatJoinDateShort(
      student.joined_at
    )}) onward. Issued on ${formatPdfDate()}.`,
    rightSignerTitle: 'Authorized Tutor / Academic Director',
    rightInstituteName: tuition.name,
  });

  applyExecutiveFooters(
    doc,
    `${tuition.name} | Progress Report Card (${student.student_code})`
  );

  const suffix =
    fromMonth && toMonth
      ? fromMonth === toMonth
        ? `_${fromMonth}`
        : `_${fromMonth}_to_${toMonth}`
      : '';
  const fileName = `BatchFlow_ReportCard_${student.student_code}${suffix}.pdf`;
  doc.save(fileName);
  return fileName;
}

export interface TestMarksheetRow {
  studentName: string;
  studentCode: string;
  marksObtained: number | null;
  maxMarks: number;
  remarks?: string | null;
}

/**
 * 4. Class Assessment Marksheet PDF — downloaded by Tutors on /tutor/tests.
 */
export function downloadTestMarksheetPDF(params: {
  tuition: PdfTuitionInfo;
  test: Test;
  rows: TestMarksheetRow[];
}): string {
  const { tuition, test, rows } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  const graded = rows.filter((r) => r.marksObtained !== null);
  const gradedSorted = [...graded].sort(
    (a, b) => Number(b.marksObtained ?? 0) - Number(a.marksObtained ?? 0)
  );
  const ungraded = rows.filter((r) => r.marksObtained === null);

  const avgMarks = graded.length
    ? Math.round((graded.reduce((s, r) => s + Number(r.marksObtained ?? 0), 0) / graded.length) * 10) /
      10
    : 0;
  const avgPct =
    graded.length && test.max_marks > 0 ? Math.round((avgMarks / test.max_marks) * 100) : 0;

  const topper = gradedSorted[0] ?? null;
  const topperPct =
    topper && test.max_marks > 0
      ? Math.round((Number(topper.marksObtained ?? 0) / test.max_marks) * 100)
      : 0;

  const passCount = graded.filter(
    (r) => test.max_marks > 0 && (Number(r.marksObtained ?? 0) / test.max_marks) * 100 >= 45
  ).length;
  const passRate = graded.length > 0 ? Math.round((passCount / graded.length) * 100) : 0;

  let y = drawExecutiveMasthead(doc, {
    kicker: 'Class Assessment Result Sheet',
    organizationName: tuition.name,
    subtitleLines: [
      `${test.title} | ${test.subject} (${test.level})`,
      tuition.address || '',
    ],
    documentTitle: 'Test Marksheet',
    referenceLabel: 'Max Marks',
    referenceValue: `${test.max_marks} Marks (${test.level})`,
    issuedDate: formatPdfDate(test.test_date),
    statusBadge: {
      text: `${graded.length}/${rows.length} GRADED`,
      tone: graded.length > 0 ? 'cobalt' : 'neutral',
    },
  });

  y = drawKpiCards(doc, y, [
    {
      label: 'Students Graded',
      value: `${graded.length} / ${rows.length}`,
      subtext: `${ungraded.length} pending grading`,
      tone: 'cobalt',
    },
    {
      label: 'Class Average',
      value: graded.length ? `${avgPct}%` : '-',
      progressPct: graded.length ? avgPct : 0,
      subtext: graded.length ? `${avgMarks} / ${test.max_marks} marks` : 'No scores yet',
      tone: avgPct >= 75 ? 'emerald' : avgPct >= 50 ? 'cobalt' : 'amber',
    },
    {
      label: 'Highest Score',
      value: topper ? `${topper.marksObtained} / ${test.max_marks}` : '-',
      subtext: topper ? `${topper.studentName} (${topperPct}%)` : '-',
      tone: 'emerald',
    },
    {
      label: 'Pass Rate (>=45%)',
      value: graded.length ? `${passRate}%` : '-',
      progressPct: graded.length ? passRate : 0,
      subtext: graded.length ? `${passCount} of ${graded.length} passed` : '-',
      tone: passRate >= 80 ? 'emerald' : passRate >= 50 ? 'amber' : 'rose',
    },
  ]);

  if (graded.length > 0 && test.max_marks > 0) {
    const bandDist = graded.filter(
      (r) => (Number(r.marksObtained ?? 0) / test.max_marks) * 100 >= 85
    ).length;
    const bandFirst = graded.filter((r) => {
      const p = (Number(r.marksObtained ?? 0) / test.max_marks) * 100;
      return p >= 70 && p < 85;
    }).length;
    const bandPass = graded.filter((r) => {
      const p = (Number(r.marksObtained ?? 0) / test.max_marks) * 100;
      return p >= 45 && p < 70;
    }).length;
    const bandLow = graded.filter(
      (r) => (Number(r.marksObtained ?? 0) / test.max_marks) * 100 < 45
    ).length;

    y = drawDistributionBars(doc, y, 'Batch Score Band Distribution', [
      {
        label: 'Distinction (85%+)',
        count: bandDist,
        maxCount: graded.length,
        caption: `${bandDist} student(s)`,
        tone: 'emerald',
      },
      {
        label: 'First Class (70 - 84%)',
        count: bandFirst,
        maxCount: graded.length,
        caption: `${bandFirst} student(s)`,
        tone: 'sky',
      },
      {
        label: 'Pass (45 - 69%)',
        count: bandPass,
        maxCount: graded.length,
        caption: `${bandPass} student(s)`,
        tone: 'amber',
      },
      {
        label: 'Needs Support (<45%)',
        count: bandLow,
        maxCount: graded.length,
        caption: `${bandLow} student(s)`,
        tone: 'rose',
      },
    ]);
  }

  y = drawSectionTitle(
    doc,
    y,
    'Student Ranking & Marks Sheet',
    `Date: ${formatPdfDate(test.test_date)}`
  );

  const combined = [...gradedSorted, ...ungraded];
  const bodyRows = combined.map((r, idx) => {
    const pct =
      r.marksObtained !== null && r.maxMarks > 0
        ? Math.round((r.marksObtained / r.maxMarks) * 100)
        : null;
    const gradeMeta = computeAcademicGrade(pct);
    return {
      rank: r.marksObtained !== null ? `#${idx + 1}` : '-',
      code: r.studentCode,
      name: r.studentName,
      marks: r.marksObtained !== null ? `${r.marksObtained} / ${r.maxMarks}` : 'Not Graded',
      pctText: pct !== null ? `${pct}%` : '-',
      grade: gradeMeta.grade,
      tone: gradeMeta.tone,
      remarks: r.remarks || '-',
    };
  });

  autoTable(doc, {
    startY: y,
    margin: { top: 44, right: 40, bottom: 64, left: 40 },
    head: [['Rank', 'Student ID', 'Student Name', 'Score', '%', 'Grade', 'Remarks']],
    body: bodyRows.length
      ? bodyRows.map((b) => [
          b.rank,
          safePdfText(b.code),
          safePdfText(b.name),
          safePdfText(b.marks),
          safePdfText(b.pctText),
          safePdfText(b.grade),
          safePdfText(b.remarks),
        ])
      : [['-', '-', 'No students enrolled in this batch', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [...PDF_COLORS.obsidian],
      textColor: [...PDF_COLORS.white],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 6.5,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      textColor: [...PDF_COLORS.slate900],
      lineColor: [...PDF_COLORS.border],
      lineWidth: 0.55,
      cellPadding: 4.8,
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [...PDF_COLORS.paper],
    },
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold', cellWidth: 38 },
      1: { cellWidth: 66 },
      2: { cellWidth: 130, fontStyle: 'bold' },
      3: { halign: 'right', cellWidth: 64 },
      4: { halign: 'right', fontStyle: 'bold', cellWidth: 42 },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 44 },
      6: { cellWidth: 131.28, textColor: [...PDF_COLORS.slate600] },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 5 && bodyRows[data.row.index]) {
        const meta = bodyRows[data.row.index];
        if (meta.grade !== '-') {
          const pal = getTonePalette(meta.tone);
          data.cell.styles.fillColor = [...pal.bg];
          data.cell.styles.textColor = [...pal.ink];
        }
      }
    },
  });

  const lastY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 110) +
    16;

  drawSignatoryBlock(doc, lastY, {
    leftHeading: 'Verified Batch Marksheet',
    leftNote: `${test.title} (${test.subject}) results recorded for ${test.level}.`,
    rightSignerTitle: 'Subject Tutor / Examiner',
    rightInstituteName: tuition.name,
  });

  applyExecutiveFooters(
    doc,
    `${tuition.name} | Assessment Marksheet - ${test.title}`
  );

  const safeTitle = safePdfText(test.title).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const fileName = `BatchFlow_Marksheet_${safeTitle || 'Test'}_${test.test_date}.pdf`;
  doc.save(fileName);
  return fileName;
}

export interface AdminTenantPdfRow {
  name: string;
  slug: string;
  ownerName: string;
  ownerPhone: string;
  planTier: PlanTier;
  studentCount: number;
  maxStudents: number;
  isActive: boolean;
  suspendedStrict: boolean;
  upiReady: boolean;
  leadsTotal: number;
  feesCollected: number;
  feesPending: number;
}

/**
 * 5. Super Admin Platform Executive PDF Report — downloaded from /admin header.
 */
export function downloadAdminPlatformReportPDF(params: {
  filterLabel: string;
  summary: {
    totalClasses: number;
    activeCount: number;
    suspendedCount: number;
    totalStudents: number;
    nearLimitCount: number;
    estimatedMrr: number;
    upiConfiguredCount: number;
    totalPlatformFeeVolume: number;
  };
  planDistribution: Array<{ label: string; count: number; tone?: SemanticTone }>;
  categoryDistribution: Array<{ label: string; count: number }>;
  storageSummary?: {
    provider: string;
    usedLabel: string;
    totalFiles: number;
    quotaLabel: string;
  } | null;
  rows: AdminTenantPdfRow[];
}): string {
  const {
    filterLabel,
    summary,
    planDistribution,
    categoryDistribution,
    storageSummary,
    rows,
  } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const totalTenantsForBars = Math.max(1, summary.totalClasses);

  let y = drawExecutiveMasthead(doc, {
    kicker: 'Super Admin Operations & Directory',
    organizationName: 'BatchFlow SaaS Platform',
    subtitleLines: [
      'Multi-Tenant Coaching & Tuition Operating System',
      `Report Filter Scope: ${filterLabel}`,
    ],
    documentTitle: 'Platform Report',
    referenceLabel: 'Report Generated',
    referenceValue: formatPdfDateTime(),
    issuedDate: formatPdfDate(),
    statusBadge: {
      text: `${summary.activeCount} ACTIVE / ${summary.suspendedCount} PAUSED`,
      tone: 'cobalt',
    },
    useBatchFlowLogo: true,
  });

  y = drawKpiCards(doc, y, [
    {
      label: 'Registered Institutes',
      value: `${summary.totalClasses}`,
      subtext: `${summary.activeCount} Active | ${summary.suspendedCount} Suspended`,
      tone: 'cobalt',
      progressPct:
        summary.totalClasses > 0
          ? Math.round((summary.activeCount / summary.totalClasses) * 100)
          : 0,
    },
    {
      label: 'Enrolled Students',
      value: new Intl.NumberFormat('en-IN').format(summary.totalStudents),
      subtext: `${summary.nearLimitCount} class(es) >=80% quota`,
      tone: 'emerald',
    },
    {
      label: 'Estimated SaaS MRR',
      value: `${pdfINR(summary.estimatedMrr)}/mo`,
      subtext: `${summary.upiConfiguredCount}/${summary.totalClasses} UPI ready`,
      tone: 'sky',
    },
    {
      label: 'Tracked Fee Volume',
      value: pdfINR(summary.totalPlatformFeeVolume),
      subtext: 'Cumulative tenant collections',
      tone: 'amber',
    },
  ]);

  if (planDistribution.length > 0) {
    y = drawDistributionBars(
      doc,
      y,
      'Subscription Plan Distribution',
      planDistribution.map((p) => ({
        label: p.label,
        count: p.count,
        maxCount: totalTenantsForBars,
        caption: `${p.count} (${Math.round((p.count / totalTenantsForBars) * 100)}%)`,
        tone: p.tone ?? 'cobalt',
      }))
    );
  }

  if (categoryDistribution.length > 0) {
    y = drawDistributionBars(
      doc,
      y,
      'Institute Category Breakdown',
      categoryDistribution.slice(0, 6).map((c) => ({
        label: c.label,
        count: c.count,
        maxCount: totalTenantsForBars,
        caption: `${c.count} (${Math.round((c.count / totalTenantsForBars) * 100)}%)`,
        tone: 'sky',
      }))
    );
  }

  if (storageSummary) {
    y = drawCalloutBox(doc, y, {
      title: `Cloud Infrastructure & Storage (${storageSummary.provider})`,
      body: `Live Storage Used: ${storageSummary.usedLabel} across ${storageSummary.totalFiles} files (Free Tier Storage Quota: ${storageSummary.quotaLabel}).`,
      tone: 'cobalt',
    });
  }

  y = drawSectionTitle(
    doc,
    y,
    'Tenant Directory & Health Summary',
    `${rows.length} Workspace${rows.length === 1 ? '' : 's'}`
  );

  autoTable(doc, {
    startY: y,
    margin: { top: 44, right: 40, bottom: 64, left: 40 },
    head: [['#', 'Institute & Slug', 'Owner & Phone', 'Plan', 'Quota', 'Status', 'UPI', 'Fee Volume']],
    body: rows.length
      ? rows.map((r, idx) => [
          String(idx + 1),
          safePdfText(`${r.name}\n/t/${r.slug}`),
          safePdfText(`${r.ownerName}\n${r.ownerPhone || '-'}`),
          r.planTier.toUpperCase(),
          `${r.studentCount}/${r.maxStudents}`,
          r.isActive ? 'ACTIVE' : r.suspendedStrict ? 'STRICT LOCK' : 'PAUSED',
          r.upiReady ? 'YES' : 'NO',
          pdfINR(r.feesCollected),
        ])
      : [['-', 'No tuition institutes match current filters.', '-', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [...PDF_COLORS.obsidian],
      textColor: [...PDF_COLORS.white],
      fontStyle: 'bold',
      fontSize: 8.2,
      cellPadding: 6,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      textColor: [...PDF_COLORS.slate900],
      lineColor: [...PDF_COLORS.border],
      lineWidth: 0.5,
      cellPadding: 5.5,
      valign: 'middle',
    },
    alternateRowStyles: {
      fillColor: [...PDF_COLORS.paper],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 22 },
      1: { cellWidth: 132, fontStyle: 'bold' },
      2: { cellWidth: 102 },
      3: { halign: 'center', fontStyle: 'bold', cellWidth: 46 },
      4: { halign: 'center', cellWidth: 44 },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 62 },
      6: { halign: 'center', cellWidth: 34 },
      7: { halign: 'right', fontStyle: 'bold', cellWidth: 73.28 },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 5) {
        const raw = String(data.cell.raw || '');
        const tone: SemanticTone =
          raw === 'ACTIVE' ? 'emerald' : raw === 'STRICT LOCK' ? 'rose' : 'amber';
        const pal = getTonePalette(tone);
        data.cell.styles.fillColor = [...pal.bg];
        data.cell.styles.textColor = [...pal.ink];
      }
      if (data.section === 'body' && data.column.index === 6) {
        const raw = String(data.cell.raw || '');
        data.cell.styles.textColor =
          raw === 'YES' ? [...PDF_COLORS.emeraldInk] : [...PDF_COLORS.amberInk];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  applyExecutiveFooters(
    doc,
    'BatchFlow Founder Console | Multi-Tenant Operations Executive Report'
  );

  const fileName = `BatchFlow_Platform_Report_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(fileName);
  return fileName;
}

/**
 * 6. Single-Institute Audit PDF — downloaded from Admin Tenant Inspector Drawer.
 */
export function downloadAdminTenantAuditPDF(params: {
  tuition: Tuition;
  owner?: { full_name?: string; email?: string; phone?: string } | null;
  studentCount: number;
  leadsCount: number;
  enrolledLeadsCount: number;
  feesSummary: { collectedUpi: number; collectedCash: number; pending: number };
}): string {
  const { tuition, owner, studentCount, leadsCount, enrolledLeadsCount, feesSummary } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  const seatPct =
    tuition.max_students > 0
      ? Math.min(100, Math.round((studentCount / tuition.max_students) * 100))
      : 0;
  const statusTone: SemanticTone = tuition.is_active
    ? 'emerald'
    : tuition.suspended_strict
      ? 'rose'
      : 'amber';
  const statusLabel = tuition.is_active
    ? 'ACTIVE WORKSPACE'
    : tuition.suspended_strict
      ? 'SUSPENDED (STRICT)'
      : 'PAUSED (RECEIPT-SAFE)';

  let y = drawExecutiveMasthead(doc, {
    kicker: 'Super Admin Institute Audit Report',
    organizationName: tuition.name,
    subtitleLines: [
      `Mini-Site: /t/${tuition.slug}  |  Invite Code: ${tuition.invite_code}`,
      tuition.address || '',
    ],
    documentTitle: 'Tenant Audit',
    referenceLabel: 'Plan Tier',
    referenceValue: `${tuition.plan_tier.toUpperCase()} (${tuition.max_students} seats)`,
    issuedDate: formatPdfDate(),
    statusBadge: { text: statusLabel, tone: statusTone },
  });

  y = drawMetadataPanel(
    doc,
    y,
    'Institute & Owner Identity',
    [
      { label: 'Institute Name:', value: tuition.name, bold: true },
      { label: 'Category:', value: tuition.category.replace(/_/g, ' ') },
      { label: 'Public URL:', value: `/t/${tuition.slug}`, tone: 'cobalt' },
      { label: 'Invite Code:', value: tuition.invite_code, bold: true },
      { label: 'Registered On:', value: formatPdfDate(tuition.created_at) },
    ],
    [
      { label: 'Owner Name:', value: owner?.full_name || 'Registered Tutor', bold: true },
      { label: 'Owner Email:', value: owner?.email || '-' },
      { label: 'Phone:', value: owner?.phone || tuition.phone || '-' },
      { label: 'Workspace Status:', value: statusLabel, tone: statusTone, bold: true },
      { label: 'WhatsApp Mode:', value: tuition.whatsapp_mode === 'paid_api' ? 'Pro WABA' : 'Free Click-to-Chat' },
    ]
  );

  y = drawKpiCards(doc, y, [
    {
      label: 'Seat Occupancy',
      value: `${studentCount} / ${tuition.max_students}`,
      progressPct: seatPct,
      subtext: `${seatPct}% capacity used`,
      tone: seatPct >= 90 ? 'rose' : seatPct >= 75 ? 'amber' : 'cobalt',
    },
    {
      label: 'Admission Leads',
      value: `${leadsCount}`,
      subtext: `${enrolledLeadsCount} converted to student`,
      tone: 'emerald',
    },
    {
      label: 'UPI Volume',
      value: pdfINR(feesSummary.collectedUpi),
      subtext: tuition.upi_id ? `ID: ${tuition.upi_id}` : 'UPI ID not configured',
      tone: 'sky',
    },
    {
      label: 'Cash & Pending',
      value: pdfINR(feesSummary.collectedCash),
      subtext: `Pending Dues: ${pdfINR(feesSummary.pending)}`,
      tone: 'amber',
    },
  ]);

  if (!tuition.is_active) {
    y = drawCalloutBox(doc, y, {
      title: `Workspace Suspension Notice (${tuition.suspended_strict ? 'Strict Lock' : 'Receipt-Safe Pause'})`,
      body: tuition.suspension_reason || 'Paused by BatchFlow Super Admin.',
      tone: tuition.suspended_strict ? 'rose' : 'amber',
    });
  }

  y = drawSectionTitle(doc, y, 'Academic & Payment Configuration');

  autoTable(doc, {
    startY: y,
    margin: { top: 44, right: 40, bottom: 64, left: 40 },
    head: [['Configuration Field', 'Configured Value']],
    body: [
      ['Levels / Standards Offered', safePdfText((tuition.levels_offered ?? []).join(', ') || '-')],
      ['Session Slots', safePdfText((tuition.sessions_offered ?? []).join(', ') || '-')],
      ['Subjects Taught', safePdfText((tuition.subjects ?? []).join(', ') || '-')],
      ['Operating Timings', safePdfText(tuition.timings_text || '-')],
      [
        'Accepted Payment Channels',
        `${tuition.accepts_upi ? 'UPI Enabled' : 'UPI Off'}  |  ${
          tuition.accepts_cash ? 'Cash Enabled' : 'Cash Off'
        }`,
      ],
      ['UPI Payee / VPA', safePdfText(`${tuition.upi_payee_name || '-'} (${tuition.upi_id || 'Not Set'})`)],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [...PDF_COLORS.obsidian],
      textColor: [...PDF_COLORS.white],
      fontStyle: 'bold',
      fontSize: 8.8,
      cellPadding: 7,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.8,
      textColor: [...PDF_COLORS.slate900],
      lineColor: [...PDF_COLORS.border],
      lineWidth: 0.6,
      cellPadding: 7,
    },
    alternateRowStyles: {
      fillColor: [...PDF_COLORS.paper],
    },
    columnStyles: {
      0: { cellWidth: 165, fontStyle: 'bold' },
      1: { cellWidth: 350.28 },
    },
  });

  applyExecutiveFooters(
    doc,
    `BatchFlow Founder Console | Audit Report - ${tuition.name}`
  );

  const fileName = `BatchFlow_TenantAudit_${tuition.slug}.pdf`;
  doc.save(fileName);
  return fileName;
}

/**
 * 7. Official Landscape Certificate of Achievement PDF — Tutor, Parent & Student.
 */
export function downloadStudentCertificatePDF(params: {
  tuition: PdfTuitionInfo;
  student: PdfStudentInfo;
  certificate: StudentCertificate;
}): string {
  const { tuition, student, certificate } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const w = doc.internal.pageSize.getWidth(); // 841.89pt
  const h = doc.internal.pageSize.getHeight(); // 595.28pt

  // Clean Ivory / Alabaster canvas
  doc.setFillColor(...PDF_COLORS.white);
  doc.rect(0, 0, w, h, 'F');

  // Outer Royal Cobalt frame + Gold inner hairline frame
  doc.setDrawColor(...PDF_COLORS.cobalt);
  doc.setLineWidth(4.5);
  doc.rect(24, 24, w - 48, h - 48);

  doc.setDrawColor(180, 134, 42); // Warm ceremonial brass/gold
  doc.setLineWidth(1.4);
  doc.rect(34, 34, w - 68, h - 68);

  doc.setDrawColor(...PDF_COLORS.border);
  doc.setLineWidth(0.6);
  doc.rect(40, 40, w - 80, h - 80);

  // Ornamental corner squares
  const corners: Array<[number, number]> = [
    [24, 24],
    [w - 40, 24],
    [24, h - 40],
    [w - 40, h - 40],
  ];
  corners.forEach(([cx, cy]) => {
    doc.setFillColor(...PDF_COLORS.obsidian);
    doc.rect(cx, cy, 16, 16, 'F');
    doc.setFillColor(...PDF_COLORS.skyAccent);
    doc.rect(cx + 4, cy + 4, 8, 8, 'F');
  });

  // Top centered Institute Crest & Name
  const crestSize = 40;
  drawInstituteCrest(doc, w / 2 - crestSize / 2, 58, crestSize, tuition.name);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...PDF_COLORS.obsidian);
  doc.text(safePdfText(tuition.name).toUpperCase(), w / 2, 116, { align: 'center' });

  if (tuition.tagline) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(...PDF_COLORS.slate500);
    doc.text(safePdfText(tuition.tagline), w / 2, 130, { align: 'center', maxWidth: w - 180 });
  }

  // Main Certificate Heading
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(...PDF_COLORS.cobalt);
  doc.text('CERTIFICATE OF ACHIEVEMENT', w / 2, 174, { align: 'center' });

  // Category Pill Badge
  const catText = safePdfText(certificate.category || 'Academic Excellence').toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const pillW = Math.min(280, Math.max(130, doc.getTextWidth(catText) + 28));
  doc.setFillColor(...PDF_COLORS.amberBg);
  doc.setDrawColor(...PDF_COLORS.amberBorder);
  doc.setLineWidth(0.9);
  doc.roundedRect(w / 2 - pillW / 2, 186, pillW, 20, 10, 10, 'FD');
  doc.setTextColor(...PDF_COLORS.amberInk);
  doc.text(catText, w / 2, 199, { align: 'center' });

  // Presentation line
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...PDF_COLORS.slate600);
  doc.text('THIS CERTIFICATE IS PROUDLY PRESENTED TO', w / 2, 236, { align: 'center' });

  // Student Name Focal Display
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(30);
  doc.setTextColor(...PDF_COLORS.obsidian);
  doc.text(safePdfText(student.full_name), w / 2, 276, {
    align: 'center',
    maxWidth: w - 160,
  });

  // Elegant divider underline under student name
  doc.setDrawColor(...PDF_COLORS.cobalt);
  doc.setLineWidth(1.5);
  doc.line(w / 2 - 160, 288, w / 2 + 160, 288);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...PDF_COLORS.slate600);
  const subMeta = `${student.level}${
    student.stream_or_board ? ` (${student.stream_or_board})` : ''
  }  |  Student Code: ${student.student_code}`;
  doc.text(safePdfText(subMeta), w / 2, 306, { align: 'center' });

  // Award Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...PDF_COLORS.cobaltDark);
  doc.text(safePdfText(certificate.title), w / 2, 344, {
    align: 'center',
    maxWidth: w - 170,
  });

  // Tutor Description / Citation
  const citationText =
    safePdfText(certificate.description) ||
    `Awarded in recognition of dedication, discipline, and commendable achievement at ${tuition.name}.`;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...PDF_COLORS.slate900);
  const citLines = doc.splitTextToSize(citationText, w - 210) as string[];
  doc.text(citLines.slice(0, 4), w / 2, 370, { align: 'center', lineHeightFactor: 1.45 });

  // Bottom 3-Column Signatory & Seal Band
  const sigY = h - 108;

  // Left: Date Presented
  doc.setDrawColor(...PDF_COLORS.borderStrong);
  doc.setLineWidth(0.8);
  doc.line(90, sigY, 260, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...PDF_COLORS.obsidian);
  doc.text(formatPdfDate(certificate.issued_date), 175, sigY - 8, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.slate500);
  doc.text('DATE OF PRESENTATION', 175, sigY + 14, { align: 'center' });

  // Center: Verified Seal + Powered by BatchFlow
  drawBatchFlowEmblem(doc, w / 2 - 14, sigY - 26, 28, 'dark');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.cobalt);
  doc.text('VERIFIED BY BATCHFLOW', w / 2, sigY + 14, { align: 'center' });

  // Right: Authorized Signature
  doc.setDrawColor(...PDF_COLORS.borderStrong);
  doc.setLineWidth(0.8);
  doc.line(w - 260, sigY, w - 90, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...PDF_COLORS.obsidian);
  doc.text(safePdfText(tuition.name), w - 175, sigY - 8, {
    align: 'center',
    maxWidth: 160,
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.slate500);
  doc.text('TUTOR / DIRECTOR SIGNATURE', w - 175, sigY + 14, { align: 'center' });

  const safeCert = safePdfText(certificate.title).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  const fileName = `BatchFlow_Certificate_${student.student_code}_${safeCert || 'Award'}.pdf`;
  doc.save(fileName);
  return fileName;
}

// ============================================================================
// 5. INSTALLMENT RECEIPT, PROFIT STATEMENT & PRINTABLE QR ID CARDS PDF
// ============================================================================
export function downloadInstallmentReceiptPDF(params: {
  tuition: PdfTuitionInfo;
  student: PdfStudentInfo;
  plan: FeePlan;
  installment: FeeInstallment;
  planInstallments?: FeeInstallment[];
}) {
  const { tuition, student, plan, installment, planInstallments = [] } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const h = doc.internal.pageSize.getHeight();
  const margin = 40;
  const docRef = installment.receipt_number || `INST-${installment.id.slice(0, 6).toUpperCase()}`;

  const statusMeta: Record<FeeInstallment['status'], { label: string; tone: SemanticTone }> = {
    paid: { label: 'PAID IN FULL', tone: 'emerald' },
    partial: { label: 'PARTIAL PAYMENT', tone: 'amber' },
    verification_pending: { label: 'PENDING VERIFICATION', tone: 'sky' },
    unpaid: { label: 'PAYMENT DUE', tone: 'rose' },
  };
  const statusBadge = statusMeta[installment.status] ?? { label: 'INSTALLMENT', tone: 'neutral' };

  const modeLabel =
    installment.payment_mode === 'cash'
      ? 'Cash Handover'
      : installment.payment_mode === 'upi'
        ? `UPI${installment.utr_last4 ? ` (UTR ****${installment.utr_last4})` : ''}`
        : 'Pending';
  const modeTone: SemanticTone =
    installment.payment_mode === 'cash' ? 'amber' : installment.payment_mode === 'upi' ? 'sky' : 'neutral';

  const contactLine = [
    tuition.phone ? `Tel: ${tuition.phone}` : '',
    tuition.upi_id ? `UPI ID: ${tuition.upi_id}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  let y = drawExecutiveMasthead(doc, {
    kicker: 'Official Installment Receipt',
    organizationName: tuition.name,
    subtitleLines: [tuition.address || '', contactLine],
    documentTitle: 'Installment Receipt',
    referenceLabel: 'Receipt Number',
    referenceValue: docRef,
    issuedDate: formatPdfDate(installment.paid_at || installment.created_at),
    statusBadge: { text: statusBadge.label, tone: statusBadge.tone },
  });

  y = drawMetadataPanel(
    doc,
    y,
    'Student & Package Plan Summary',
    [
      { label: 'Student Name:', value: student.full_name, bold: true },
      { label: 'Student ID:', value: student.student_code, tone: 'cobalt', bold: true },
      {
        label: 'Level / Course:',
        value: `${student.level}${student.stream_or_board ? ` (${student.stream_or_board})` : ''}`,
      },
      { label: 'Parent / Guardian:', value: student.parent_name || 'Self-Managed' },
    ],
    [
      { label: 'Fee Package:', value: plan.plan_name, bold: true },
      { label: 'Installment:', value: `#${installment.installment_no} - ${installment.title}` },
      { label: 'Payment Mode:', value: modeLabel, tone: modeTone, bold: true },
      { label: 'Due Date:', value: formatPdfDate(installment.due_date) },
    ]
  );

  const remaining = Math.max(0, Number(installment.amount_due) - Number(installment.amount_paid));
  const netPackage = Math.max(0, Number(plan.total_amount) - Number(plan.discount_amount || 0));
  const totalPlanPaid = planInstallments
    .filter((i) => i.plan_id === plan.id && (i.status === 'paid' || i.status === 'partial'))
    .reduce((sum, i) => sum + Number(i.amount_paid || 0), 0);
  const planBalance = Math.max(0, netPackage - totalPlanPaid);

  y = drawKpiCards(doc, y, [
    { label: 'Installment Due', value: pdfINR(installment.amount_due), tone: 'neutral' },
    {
      label: 'Amount Paid Now',
      value: pdfINR(installment.amount_paid),
      subtext: modeLabel,
      tone: installment.amount_paid > 0 ? 'emerald' : 'amber',
    },
    {
      label: 'This Term Balance',
      value: pdfINR(remaining),
      tone: remaining === 0 ? 'emerald' : 'rose',
    },
    {
      label: 'Overall Plan Balance',
      value: pdfINR(planBalance),
      subtext: `Net Pkg: ${pdfINR(netPackage)}`,
      tone: planBalance === 0 ? 'emerald' : 'cobalt',
    },
  ]);

  y = drawSectionTitle(doc, y, 'Installment Breakdown', `Due ${formatPdfDate(installment.due_date)}`);

  autoTable(doc, {
    startY: y,
    margin: { top: 44, left: margin, right: margin, bottom: 64 },
    head: [['Description', 'Mode', 'UTR / Reference', 'Status', 'Amount']],
    body: [
      [
        safePdfText(`${plan.plan_name} - ${installment.title} (#${installment.installment_no})`),
        safePdfText(modeLabel),
        safePdfText(
          installment.payment_note?.trim() ||
            (installment.utr_last4 ? `UTR ****${installment.utr_last4}` : 'Recorded at centre')
        ),
        safePdfText(statusBadge.label),
        pdfINR(installment.amount_paid || installment.amount_due),
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9.2,
      cellPadding: 8,
      textColor: [...PDF_COLORS.slate900],
      lineColor: [...PDF_COLORS.border],
      lineWidth: 0.6,
    },
    headStyles: {
      fillColor: [...PDF_COLORS.obsidian],
      textColor: [...PDF_COLORS.white],
      fontStyle: 'bold',
      fontSize: 9,
    },
    alternateRowStyles: {
      fillColor: [...PDF_COLORS.paper],
    },
    columnStyles: {
      4: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 60;
  y = lastY + 16;

  if (installment.payment_note) {
    y = drawCalloutBox(doc, y, {
      title: 'Transaction Note',
      body: safePdfText(installment.payment_note),
      tone: installment.payment_mode === 'cash' ? 'amber' : 'sky',
    });
  }

  if (y < h - 120) {
    drawSignatoryBlock(doc, y + 6, {
      leftHeading: 'Verified Digital Installment Record',
      leftNote: 'Computer-generated official installment receipt issued through BatchFlow.',
      rightSignerTitle: 'Authorized Tutor / Accounts',
      rightInstituteName: tuition.name,
    });
  }

  applyExecutiveFooters(doc, `BatchFlow Official Installment Receipt — ${docRef}`);
  const fileName = `BatchFlow_Installment_${student.student_code}_${installment.installment_no}.pdf`;
  doc.save(fileName);
  return fileName;
}

export function downloadMonthlyProfitStatementPDF(params: {
  tuition: PdfTuitionInfo;
  monthKey: string;
  monthlyUpiCollected: number;
  monthlyCashCollected: number;
  installmentUpiCollected: number;
  installmentCashCollected: number;
  expenses: TuitionExpense[];
}) {
  const {
    tuition,
    monthKey,
    monthlyUpiCollected,
    monthlyCashCollected,
    installmentUpiCollected,
    installmentCashCollected,
    expenses,
  } = params;

  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const margin = 40;
  const monthLabel = formatBillingMonthLabel(monthKey);
  const totalUpi = monthlyUpiCollected + installmentUpiCollected;
  const totalCash = monthlyCashCollected + installmentCashCollected;
  const totalRevenue = totalUpi + totalCash;
  const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const netProfit = totalRevenue - totalExpenses;

  let y = drawExecutiveMasthead(doc, {
    kicker: 'Monthly Income & Expense Book',
    organizationName: tuition.name,
    subtitleLines: [tuition.address || '', tuition.phone ? `Tel: ${tuition.phone}` : ''],
    documentTitle: 'Profit & Expense Statement',
    referenceLabel: 'Statement Ref',
    referenceValue: `PNL-${monthKey}`,
    issuedDate: formatPdfDate(new Date().toISOString()),
    statusBadge: {
      text: netProfit >= 0 ? 'NET SURPLUS' : 'NET DEFICIT',
      tone: netProfit >= 0 ? 'emerald' : 'rose',
    },
  });

  y = drawMetadataPanel(
    doc,
    y,
    'Accounting Period & Collection Breakdown',
    [
      { label: 'Accounting Month:', value: monthLabel, bold: true },
      { label: 'Expense Entries:', value: `${expenses.length} recorded items` },
      { label: 'UPI Collected:', value: pdfINR(totalUpi), tone: 'sky', bold: true },
      { label: 'Cash Collected:', value: pdfINR(totalCash), tone: 'amber', bold: true },
    ],
    [
      {
        label: 'Monthly Ledger Fees:',
        value: pdfINR(monthlyUpiCollected + monthlyCashCollected),
        bold: true,
      },
      {
        label: 'Installment Plans:',
        value: pdfINR(installmentUpiCollected + installmentCashCollected),
        bold: true,
      },
      { label: 'Gross Revenue:', value: pdfINR(totalRevenue), tone: 'cobalt', bold: true },
      {
        label: 'Net Balance:',
        value: pdfINR(netProfit),
        tone: netProfit >= 0 ? 'emerald' : 'rose',
        bold: true,
      },
    ]
  );

  y = drawKpiCards(doc, y, [
    { label: 'Total Fees Collected', value: pdfINR(totalRevenue), tone: 'cobalt' },
    { label: 'UPI Collections', value: pdfINR(totalUpi), subtext: 'Bank / QR transfers', tone: 'sky' },
    { label: 'Total Expenses', value: pdfINR(totalExpenses), subtext: `${expenses.length} items`, tone: 'amber' },
    {
      label: 'Net Monthly Surplus',
      value: pdfINR(netProfit),
      tone: netProfit >= 0 ? 'emerald' : 'rose',
    },
  ]);

  y = drawSectionTitle(doc, y, 'Expense Ledger Entries', monthLabel);

  autoTable(doc, {
    startY: y,
    margin: { top: 44, left: margin, right: margin, bottom: 64 },
    head: [['Date', 'Expense Title', 'Category', 'Mode', 'Notes', 'Amount']],
    body: expenses.length
      ? expenses.map((e) => [
          formatPdfDate(e.expense_date),
          safePdfText(e.title),
          safePdfText(e.category.toUpperCase()),
          safePdfText(e.payment_mode.toUpperCase()),
          safePdfText(e.notes || '-'),
          pdfINR(e.amount),
        ])
      : [['-', 'No expenses logged for this period', '-', '-', '-', pdfINR(0)]],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.8,
      cellPadding: 6.5,
      textColor: [...PDF_COLORS.slate900],
      lineColor: [...PDF_COLORS.border],
      lineWidth: 0.6,
    },
    headStyles: {
      fillColor: [...PDF_COLORS.obsidian],
      textColor: [...PDF_COLORS.white],
      fontStyle: 'bold',
      fontSize: 8.8,
    },
    alternateRowStyles: {
      fillColor: [...PDF_COLORS.paper],
    },
    columnStyles: {
      5: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const lastY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? y + 50;
  drawCalloutBox(doc, lastY + 14, {
    title: netProfit >= 0 ? 'Positive Monthly Cashflow' : 'Net Deficit Alert',
    body: `Gross fee receipts (${pdfINR(totalRevenue)}) minus operating expenses (${pdfINR(totalExpenses)}) equals ${pdfINR(netProfit)} net balance for ${monthLabel}.`,
    tone: netProfit >= 0 ? 'emerald' : 'rose',
  });

  applyExecutiveFooters(doc, `BatchFlow Tuition Profit & Expense Statement — ${monthLabel}`);
  const fileName = `BatchFlow_Profit_Statement_${monthKey}.pdf`;
  doc.save(fileName);
  return fileName;
}

export async function downloadStudentQrIdCardsPDF(params: {
  tuition: Pick<Tuition, 'id' | 'name' | 'tagline'>;
  students: PdfStudentInfo[];
}): Promise<string> {
  const { tuition, students } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();
  const marginX = 34;
  const gapX = 16;
  const gapY = 16;
  const cols = 2;
  const rowsPerPage = 4;
  const cardW = (w - marginX * 2 - gapX) / cols; // ~255pt
  const cardH = (h - 96 - gapY * (rowsPerPage - 1)) / rowsPerPage; // ~164pt

  const drawPageHeader = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...PDF_COLORS.obsidian);
    doc.text(`${safePdfText(tuition.name)} — Door Check-In QR ID Badges`, marginX, 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...PDF_COLORS.slate500);
    doc.text('Cut along borders · Scan at classroom entrance using Attendance > 1-Sec QR Check-In', marginX, 48);
  };

  drawPageHeader();

  for (let i = 0; i < students.length; i++) {
    const stu = students[i];
    if (i > 0 && i % (cols * rowsPerPage) === 0) {
      doc.addPage();
      drawPageHeader();
    }
    const idxOnPage = i % (cols * rowsPerPage);
    const col = idxOnPage % cols;
    const row = Math.floor(idxOnPage / cols);
    const x = marginX + col * (cardW + gapX);
    const y = 64 + row * (cardH + gapY);

    // Card frame + dark top stripe
    doc.setFillColor(...PDF_COLORS.white);
    doc.setDrawColor(...PDF_COLORS.borderStrong);
    doc.setLineWidth(0.9);
    doc.roundedRect(x, y, cardW, cardH, 10, 10, 'FD');

    doc.setFillColor(...PDF_COLORS.obsidian);
    doc.roundedRect(x, y, cardW, 34, 10, 10, 'F');
    doc.rect(x, y + 20, cardW, 14, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...PDF_COLORS.white);
    doc.text(safePdfText(tuition.name).toUpperCase(), x + 12, y + 19, { maxWidth: cardW - 72 });
    doc.setFontSize(7);
    doc.setTextColor(147, 197, 253);
    doc.text('DOOR PASS', x + cardW - 12, y + 19, { align: 'right' });

    const qrToken = buildDoorQrToken(tuition.id, stu.student_code);
    const qrDataUrl = await QRCode.toDataURL(qrToken, {
      margin: 1,
      width: 240,
      color: { dark: '#09090B', light: '#FFFFFF' },
    });

    const qrSize = 78;
    const qrX = x + cardW - qrSize - 12;
    const qrY = y + 46;
    doc.setDrawColor(...PDF_COLORS.border);
    doc.roundedRect(qrX - 3, qrY - 3, qrSize + 6, qrSize + 6, 6, 6, 'S');
    doc.addImage(qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize);

    const textMaxW = cardW - qrSize - 32;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...PDF_COLORS.obsidian);
    doc.text(safePdfText(stu.full_name), x + 12, y + 58, { maxWidth: textMaxW });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...PDF_COLORS.slate600);
    doc.text(
      safePdfText(`${stu.level}${stu.stream_or_board ? ` (${stu.stream_or_board})` : ''}`),
      x + 12,
      y + 84,
      { maxWidth: textMaxW }
    );
    doc.text(safePdfText(`${stu.usual_slot || 'Regular'} Batch`), x + 12, y + 98, {
      maxWidth: textMaxW,
    });

    // Student ID pill
    doc.setFillColor(...PDF_COLORS.cobaltTint);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(x + 12, y + cardH - 36, textMaxW, 22, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...PDF_COLORS.cobaltDark);
    doc.text(safePdfText(stu.student_code), x + 18, y + cardH - 21);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...PDF_COLORS.slate500);
    doc.text('BatchFlow Check-In', qrX + qrSize / 2, qrY + qrSize + 13, { align: 'center' });
  }

  applyExecutiveFooters(doc, `BatchFlow Student QR Check-In Badges — ${tuition.name}`);
  const cleanName = safePdfText(tuition.name).replace(/[^a-zA-Z0-9]+/g, '_') || 'BatchFlow';
  const fileName = `BatchFlow_QR_ID_Badges_${cleanName}.pdf`;
  doc.save(fileName);
  return fileName;
}
