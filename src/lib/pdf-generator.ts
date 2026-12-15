import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Fee, Student, Test, TestScore, Tuition } from '@/types/database';
import { formatJoinDateShort, isStudentJoinedOnDate } from './alphabet';
import { getStudentXpSummary } from './media';
import { formatBillingMonthLabel } from './upi';

function pdfINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return 'Rs. 0';
  return `Rs. ${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(num)}`;
}

export function downloadFeeReceiptPDF(params: {
  tuition: Tuition;
  student: Student;
  fee: Fee;
}): string {
  const { tuition, student, fee } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top Obsidian header bar
  doc.setFillColor(9, 9, 11); // Obsidian #09090B
  doc.rect(0, 0, pageWidth, 88, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(tuition.name, 40, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  if (tuition.address) {
    doc.text(tuition.address, 40, 56);
  }
  const contactLine = [
    tuition.phone ? `Phone: ${tuition.phone}` : '',
    tuition.upi_id ? `UPI: ${tuition.upi_id}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (contactLine) {
    doc.text(contactLine, 40, 71);
  }

  // Receipt badge right side
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pageWidth - 185, 20, 145, 48, 6, 6, 'F');
  doc.setTextColor(29, 78, 216);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('FEE RECEIPT', pageWidth - 112.5, 38, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(fee.receipt_number || 'PENDING', pageWidth - 112.5, 55, { align: 'center' });

  // Student & Payment Metadata
  let y = 120;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Student & Payment Details', 40, y);

  y += 12;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, y, pageWidth - 80, 108, 8, 8, 'FD');

  doc.setFontSize(10);
  const leftColX = 56;
  const rightColX = pageWidth / 2 + 12;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Student Name:', leftColX, y + 24);
  doc.text('Student ID:', leftColX, y + 44);
  doc.text('Level / Course:', leftColX, y + 64);
  doc.text('Parent / Guardian:', leftColX, y + 84);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(student.full_name, leftColX + 100, y + 24);
  doc.text(student.student_code, leftColX + 100, y + 44);
  doc.text(
    `${student.level}${student.stream_or_board ? ` (${student.stream_or_board})` : ''}`,
    leftColX + 100,
    y + 64
  );
  doc.text(student.parent_name || 'Self-Managed', leftColX + 100, y + 84);

  const modeLabel =
    fee.payment_mode === 'upi'
      ? `UPI${fee.utr_last4 ? ` (UTR: ****${fee.utr_last4})` : ''}`
      : fee.payment_mode === 'cash'
        ? 'Cash'
        : 'Pending';

  const paidDateStr = fee.paid_at
    ? new Date(fee.paid_at).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(100, 116, 139);
  doc.text('Billing Month:', rightColX, y + 24);
  doc.text('Payment Mode:', rightColX, y + 44);
  doc.text('Payment Date:', rightColX, y + 64);
  doc.text('Status:', rightColX, y + 84);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(formatBillingMonthLabel(fee.billing_month), rightColX + 95, y + 24);
  doc.text(modeLabel, rightColX + 95, y + 44);
  doc.text(paidDateStr, rightColX + 95, y + 64);
  doc.text(fee.status.replace('_', ' ').toUpperCase(), rightColX + 95, y + 84);

  y += 132;

  const grossFee = Number(student.monthly_fee || fee.amount_due);
  const discount = Number(student.sibling_discount || 0);
  const balance = Math.max(0, Number(fee.amount_due) - Number(fee.amount_paid));

  autoTable(doc, {
    startY: y,
    margin: { left: 40, right: 40 },
    head: [['Description', 'Details', 'Amount']],
    body: [
      [
        `Monthly Tuition Fee (${formatBillingMonthLabel(fee.billing_month)})`,
        `${student.level} · ${student.usual_slot} Session`,
        pdfINR(grossFee),
      ],
      ...(discount > 0
        ? [['Sibling / Fee Concession', 'Monthly Discount Applied', `- ${pdfINR(discount)}`]]
        : []),
      ['Net Payable Amount', 'After applicable discounts', pdfINR(fee.amount_due)],
      ['Amount Paid', modeLabel, pdfINR(fee.amount_paid)],
      ['Balance Remaining', balance === 0 ? 'Settled in full' : 'Due', pdfINR(balance)],
    ],
    theme: 'grid',
    headStyles: { fillColor: [29, 78, 216], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 10, cellPadding: 8 },
    columnStyles: {
      2: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 180;

  if (fee.payment_note) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Payment Note:', 40, finalY + 28);
    doc.setFont('helvetica', 'normal');
    doc.text(fee.payment_note, 115, finalY + 28, { maxWidth: pageWidth - 155 });
  }

  // Footer
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(226, 232, 240);
  doc.line(40, pageHeight - 54, pageWidth - 40, pageHeight - 54);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('This is a computer-generated receipt and requires no physical signature.', 40, pageHeight - 36);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text('Powered by BatchFlow', pageWidth - 40, pageHeight - 36, { align: 'right' });

  const fileName = `BatchFlow_Receipt_${student.student_code}_${fee.billing_month}.pdf`;
  doc.save(fileName);
  return fileName;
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

export function downloadProgressReportPDF(params: {
  tuition: Tuition;
  student: Student;
  attendancePercent: number;
  attendanceStats?: { presentCount: number; totalCount: number };
  tests: Test[];
  testScores: TestScore[];
  fromMonth?: string;
  toMonth?: string;
  periodLabel?: string;
  homeworkSummary?: { doneCount: number; totalCount: number; overdueCount?: number };
  monthlyBreakdown?: ProgressReportMonthRow[];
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
  } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const xp = getStudentXpSummary(student.stars_count);

  const resolvedPeriodLabel =
    periodLabel ||
    (fromMonth && toMonth
      ? fromMonth === toMonth
        ? formatBillingMonthLabel(fromMonth)
        : `${formatBillingMonthLabel(fromMonth)} - ${formatBillingMonthLabel(toMonth)}`
      : 'All Months Since Joining');

  // Header
  doc.setFillColor(29, 78, 216); // Electric Cobalt #1D4ED8
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text(tuition.name, 40, 34);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text('Student Academic Progress & Performance Report', 40, 54);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Report Period: ${resolvedPeriodLabel}`, 40, 72);

  // Student info card
  let y = 110;
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(40, y, pageWidth - 80, 108, 8, 8, 'FD');

  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('Student Name:', 56, y + 24);
  doc.text('Student ID:', 56, y + 44);
  doc.text('Level / Course:', 56, y + 64);
  doc.text('Joined Date:', 56, y + 84);

  doc.text('Attendance:', pageWidth / 2 + 12, y + 24);
  doc.text('Homework Done:', pageWidth / 2 + 12, y + 44);
  doc.text('Daily Streak:', pageWidth / 2 + 12, y + 64);
  doc.text('Stars & XP:', pageWidth / 2 + 12, y + 84);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(student.full_name, 146, y + 24);
  doc.text(student.student_code, 146, y + 44);
  doc.text(
    `${student.level}${student.stream_or_board ? ` (${student.stream_or_board})` : ''}`,
    146,
    y + 64
  );
  doc.text(formatJoinDateShort(student.joined_at), 146, y + 84);

  const attLabel = attendanceStats
    ? attendanceStats.totalCount === 0
      ? '0% (0 marked)'
      : `${attendancePercent}% (${attendanceStats.presentCount}/${attendanceStats.totalCount})`
    : `${attendancePercent}%`;

  const hwLabel = homeworkSummary
    ? `${homeworkSummary.doneCount} / ${homeworkSummary.totalCount} Approved`
    : 'Tracked in Homework';

  doc.text(attLabel, pageWidth / 2 + 108, y + 24);
  doc.text(hwLabel, pageWidth / 2 + 108, y + 44);
  doc.text(
    `${student.streak_days} Day${student.streak_days === 1 ? '' : 's'}`,
    pageWidth / 2 + 108,
    y + 64
  );
  doc.text(
    `${xp.stars} Stars | Lv ${xp.level} (${xp.totalXp} XP)`,
    pageWidth / 2 + 108,
    y + 84
  );

  y += 128;

  if (monthlyBreakdown && monthlyBreakdown.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Monthly Breakdown (Selected Range)', 40, y);
    y += 8;

    autoTable(doc, {
      startY: y,
      margin: { left: 40, right: 40 },
      head: [['Month', 'Attendance', 'Homework Approved', 'Tests Avg']],
      body: monthlyBreakdown.map((m) => [
        m.monthLabel,
        m.totalAttCount > 0
          ? `${m.attendancePct}% (${m.presentCount}/${m.totalAttCount})`
          : 'No sessions',
        m.hwTotalCount > 0 ? `${m.hwDoneCount} / ${m.hwTotalCount}` : 'None assigned',
        m.avgTestPct !== null ? `${m.avgTestPct}% (${m.testsCount})` : '-',
      ]),
      theme: 'grid',
      headStyles: { fillColor: [29, 78, 216], textColor: 255, fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 6 },
    });

    y =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 90) +
      20;
  }

  const scoreMap = new Map(testScores.map((ts) => [ts.test_id, ts]));
  const rows = tests
    .filter((t) => {
      const ym = (t.test_date || '').slice(0, 7);
      if (fromMonth && /^\d{4}-\d{2}$/.test(ym) && ym < fromMonth) return false;
      if (toMonth && /^\d{4}-\d{2}$/.test(ym) && ym > toMonth) return false;
      return (
        (t.level === student.level && isStudentJoinedOnDate(student, t.test_date)) ||
        scoreMap.has(t.id)
      );
    })
    .map((t) => {
      const sc = scoreMap.get(t.id);
      const obtained = sc ? Number(sc.marks_obtained) : null;
      const pct =
        obtained !== null && t.max_marks > 0
          ? `${Math.round((obtained / t.max_marks) * 100)}%`
          : '-';
      return [
        t.test_date,
        t.title,
        t.subject,
        obtained !== null ? `${obtained} / ${t.max_marks}` : 'Not graded',
        pct,
        sc?.remarks || '-',
      ];
    });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Assessment & Test Scores', 40, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    margin: { left: 40, right: 40 },
    head: [['Date', 'Assessment', 'Subject', 'Score', '%', 'Remarks']],
    body: rows.length
      ? rows
      : [['-', 'No tests recorded in selected period', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: [9, 9, 11], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 9.5, cellPadding: 7 },
  });

  const pageCount = doc.getNumberOfPages();
  doc.setPage(pageCount);
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(226, 232, 240);
  doc.line(40, pageHeight - 54, pageWidth - 40, pageHeight - 54);
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated on ${new Date().toLocaleDateString('en-IN')}`,
    40,
    pageHeight - 36
  );
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216);
  doc.text('Powered by BatchFlow', pageWidth - 40, pageHeight - 36, { align: 'right' });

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
