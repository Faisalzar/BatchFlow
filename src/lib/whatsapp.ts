import { PaymentMode, Tuition } from '@/types/database';
import { formatBillingMonthLabel, formatINR } from './upi';

export type WhatsAppNotificationType =
  | 'absent_alert'
  | 'daily_homework'
  | 'fee_reminder'
  | 'fee_paid_confirmation'
  | 'test_result'
  | 'student_portal_login'
  | 'parent_portal_credentials'
  | 'parent_portal_invite'
  | 'certificate_awarded'
  | 'study_material'
  | 'schedule_alert'
  | 'holiday_notice';

export interface WhatsAppPayload {
  tuition: Pick<Tuition, 'name' | 'upi_id' | 'accepts_cash' | 'accepts_upi' | 'whatsapp_mode'>;
  recipientPhone?: string | null;
  fallbackStudentPhone?: string | null;
  type: WhatsAppNotificationType;
  data: {
    studentName: string;
    level?: string;
    date?: string;
    session?: string;
    subject?: string;
    homeworkTitle?: string;
    homeworkDescription?: string;
    dueDate?: string;
    billingMonth?: string;
    amountDue?: number;
    previousArrears?: number;
    unpaidBreakdownText?: string;
    amountPaid?: number;
    paymentMode?: PaymentMode | null;
    utrLast4?: string | null;
    receiptNumber?: string | null;
    testTitle?: string;
    marksObtained?: number;
    maxMarks?: number;
    remarks?: string;
    studentCode?: string;
    studentPin?: string;
    parentPhone?: string;
    parentPasscode?: string;
    parentPortalUrl?: string;
    portalUrl?: string;
    inviteCode?: string;
    inviteUrl?: string;
    certificateTitle?: string;
    certificateCategory?: string;
    certificateDescription?: string;
    issuedDate?: string;
    materialTitle?: string;
    materialCategory?: string;
    materialUrl?: string;
    scheduleTitle?: string;
    scheduleType?: string;
    scheduleTime?: string;
    holidayTitle?: string;
  };
}

export interface WhatsAppDispatchResult {
  url: string;
  message: string;
  phoneUsed: string;
  mode: 'free_wame' | 'paid_api';
}

export function normalizeIndianPhone(phone?: string | null): string {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.startsWith('91') && digits.length >= 12) return digits.slice(0, 12);
  return digits;
}

export function formatWhatsAppMessage(payload: WhatsAppPayload): string {
  const { tuition, type, data } = payload;
  const className = tuition.name;

  switch (type) {
    case 'absent_alert':
      return [
        `Namaste from *${className}*`,
        ``,
        `This is to inform you that *${data.studentName}*${data.level ? ` (${data.level})` : ''} was marked *Absent* for the *${data.session || 'Class'}* session on *${data.date || 'today'}*.`,
        ``,
        `Please let us know if everything is alright. — Powered by BatchFlow`,
      ].join('\n');

    case 'daily_homework':
      return [
        `*Homework Update — ${className}*`,
        ``,
        `*Batch/Level:* ${data.level || 'Class'}`,
        `*Subject:* ${data.subject || 'General'}`,
        `*Task:* ${data.homeworkTitle || ''}`,
        data.homeworkDescription ? `*Details:* ${data.homeworkDescription}` : '',
        `*Due Date:* ${data.dueDate || 'Next class'}`,
        ``,
        `Please ensure completion in the notebook/portal. — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');

    case 'fee_reminder': {
      const monthLabel = data.billingMonth ? formatBillingMonthLabel(data.billingMonth) : 'this month';
      const dueStr = formatINR(data.amountDue ?? 0);
      const paymentLines: string[] = [];
      if (tuition.accepts_upi && tuition.upi_id) {
        paymentLines.push(`• *Direct UPI ID:* \`${tuition.upi_id}\` (GPay / PhonePe / Paytm)`);
      }
      if (tuition.accepts_cash) {
        paymentLines.push(`• *Cash:* Handover directly at the centre`);
      }
      const arrearsNote =
        data.unpaidBreakdownText
          ? data.unpaidBreakdownText
          : data.previousArrears && data.previousArrears > 0
            ? `${dueStr} (includes ${formatINR(data.previousArrears)} previous arrears)`
            : dueStr;
      return [
        `*Fee Reminder — ${className}*`,
        ``,
        data.unpaidBreakdownText
          ? `Dear Parent / Student, tuition fee pending for *${data.studentName}*${data.level ? ` (${data.level})` : ''}: *${arrearsNote}*.`
          : `Dear Parent / Student, tuition fee for *${data.studentName}* (${data.level || ''}) for *${monthLabel}* is pending: *${arrearsNote}*.`,
        ``,
        paymentLines.length ? `*Accepted Payment Modes:*\n${paymentLines.join('\n')}` : '',
        ``,
        `Thank you! — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'fee_paid_confirmation': {
      const monthLabel = data.billingMonth ? formatBillingMonthLabel(data.billingMonth) : 'this month';
      const paidStr = formatINR(data.amountPaid ?? 0);
      const modeText =
        data.paymentMode === 'cash'
          ? 'in Cash'
          : data.paymentMode === 'upi'
            ? `via UPI${data.utrLast4 ? ` (UTR ending ${data.utrLast4})` : ''}`
            : '';
      return [
        `*Fee Payment Confirmed — ${className}*`,
        ``,
        `Received *${paidStr}* ${modeText} for *${data.studentName}* (${monthLabel}).`,
        data.receiptNumber ? `*Receipt No:* ${data.receiptNumber}` : '',
        ``,
        `Thank you for your prompt payment! — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'test_result':
      return [
        `*Test Result — ${className}*`,
        ``,
        `*Student:* ${data.studentName}${data.level ? ` (${data.level})` : ''}`,
        `*Test:* ${data.testTitle || 'Assessment'}${data.subject ? ` — ${data.subject}` : ''}`,
        `*Score:* *${data.marksObtained ?? 0} / ${data.maxMarks ?? 100}*`,
        data.remarks ? `*Tutor Remarks:* ${data.remarks}` : '',
        ``,
        `Keep learning & growing! — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');

    case 'student_portal_login': {
      const loginLink = data.portalUrl || 'https://batchflow-app.vercel.app/student-login';
      return [
        `*Student Portal Login — ${className}*`,
        ``,
        `Namaste! Here are the Student Portal login details for *${data.studentName}*${data.level ? ` (${data.level})` : ''}:`,
        ``,
        `*Login Link:* ${loginLink}`,
        `*Student ID:* \`${data.studentCode || ''}\``,
        data.studentPin ? `*4-Digit PIN:* \`${data.studentPin}\`` : '',
        ``,
        `Use these to view homework, attendance & practice quizzes anytime (fees are never shown in Student Portal). — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'parent_portal_credentials': {
      const parentLoginUrl =
        data.parentPortalUrl || 'https://batchflow-app.vercel.app/login?portal=parent';
      const studentLoginUrl = data.portalUrl || 'https://batchflow-app.vercel.app/student-login';
      return [
        `*Parent Portal Login — ${className}*`,
        ``,
        `Namaste! *${data.studentName}*${data.level ? ` (${data.level})` : ''} has been enrolled at *${className}*.`,
        `Your Parent Portal login is ready — view daily attendance, homework approvals, fee ledger & PDF report cards:`,
        ``,
        `*Parent Login Link:* ${parentLoginUrl}`,
        data.parentPhone ? `*Registered Mobile:* \`${data.parentPhone}\`` : '',
        data.parentPasscode
          ? `*Temporary 6-Digit Passcode (Valid 24h):* \`${data.parentPasscode}\``
          : '',
        data.parentPasscode
          ? `_Important: Log in and set your own private 6-digit PIN within 24 hours, otherwise this temporary passcode expires and logs you out._`
          : '',
        data.studentCode ? `` : '',
        data.studentCode && data.studentPin
          ? `*Student Portal (Child Only · Zero Fees):* ${studentLoginUrl}\n*Student ID:* \`${data.studentCode}\` · *4-Digit PIN:* \`${data.studentPin}\``
          : data.studentCode
            ? `*Student ID:* \`${data.studentCode}\``
            : '',
        ``,
        `Keep your Parent Passcode private. Feel free to reply here for any help. — ${className}`,
      ]
        .filter((line) => line !== undefined)
        .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
        .join('\n')
        .trim();
    }

    case 'parent_portal_invite': {
      const parentLoginUrl =
        data.parentPortalUrl || 'https://batchflow-app.vercel.app/login?portal=parent';
      return [
        `*Parent Portal Login — ${className}*`,
        ``,
        `Namaste! *${data.studentName}*${data.level ? ` (${data.level})` : ''} is enrolled at *${className}*.`,
        `Sign in to our Parent Portal using this mobile number to track daily attendance, homework, report cards & fees:`,
        ``,
        `*Parent Login Link:* ${parentLoginUrl}`,
        data.parentPhone ? `*Registered Mobile:* \`${data.parentPhone}\`` : '',
        data.parentPasscode ? `*6-Digit Parent Passcode:* \`${data.parentPasscode}\`` : '',
        data.studentCode ? `*Student ID:* \`${data.studentCode}\`` : '',
        data.studentPin ? `*Student PIN:* \`${data.studentPin}\`` : '',
        ``,
        `Ask us anytime if you need a fresh 6-digit Parent Passcode. — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    case 'certificate_awarded':
      return [
        `*Certificate & Achievement — ${className}*`,
        ``,
        `Congratulations! *${data.studentName}*${data.level ? ` (${data.level})` : ''} has been awarded:`,
        `*Title:* ${data.certificateTitle || 'Certificate of Achievement'}`,
        data.certificateCategory ? `*Category:* ${data.certificateCategory}` : '',
        data.issuedDate ? `*Date:* ${data.issuedDate}` : '',
        data.certificateDescription ? `*Tutor Note:* ${data.certificateDescription}` : '',
        ``,
        `View the ceremony photo & download the official Certificate PDF anytime in your Parent / Student Portal! — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');

    case 'study_material':
      return [
        `*Study Material Added — ${className}*`,
        ``,
        `*Batch/Level:* ${data.level || 'All Levels'}`,
        `*Subject:* ${data.subject || 'General'}`,
        `*Resource:* ${data.materialTitle || 'Class Notes'} (${data.materialCategory || 'Notes'})`,
        data.materialUrl ? `*Open Link:* ${data.materialUrl}` : '',
        ``,
        `View or download from your BatchFlow Notes Vault anytime. — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');

    case 'schedule_alert':
      return [
        `*Class Schedule Update — ${className}*`,
        ``,
        `*Notice:* ${data.scheduleType || 'Schedule Update'} — *${data.scheduleTitle || ''}*`,
        `*Batch/Level:* ${data.level || 'All Levels'}${data.subject ? ` · ${data.subject}` : ''}`,
        data.date ? `*Date:* ${data.date}` : '',
        data.scheduleTime ? `*Timing:* ${data.scheduleTime}` : '',
        data.remarks ? `*Details:* ${data.remarks}` : '',
        ``,
        `Please plan accordingly. — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');

    case 'holiday_notice':
      return [
        `*Class Holiday Notice — ${className}*`,
        ``,
        `Please note that *${data.holidayTitle || 'Class Holiday'}* is scheduled on *${data.date || 'today'}* (${data.level || 'All Batches'}).`,
        `There will be no regular class on this date (attendance auto-absent is paused).`,
        data.remarks ? `*Note:* ${data.remarks}` : '',
        ``,
        `Thank you! — ${className}`,
      ]
        .filter(Boolean)
        .join('\n');
  }
}

/**
 * All WhatsApp messages route through sendWhatsAppNotification()
 * MVP mode ('free_wame'): formats clean, polite English/Hinglish messages and opens https://wa.me/91{phone}?text={encoded}
 * Future mode ('paid_api'): clean hook ready to plug in AiSensy / Meta WABA webhook without refactoring any UI component
 */
export function buildWhatsAppNotification(payload: WhatsAppPayload): WhatsAppDispatchResult {
  const rawPhone = payload.recipientPhone?.trim()
    ? payload.recipientPhone
    : payload.fallbackStudentPhone?.trim()
      ? payload.fallbackStudentPhone
      : '';
  const phoneUsed = normalizeIndianPhone(rawPhone);
  const message = formatWhatsAppMessage(payload);
  const encoded = encodeURIComponent(message);
  const url = phoneUsed
    ? `https://wa.me/${phoneUsed}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;

  return {
    url,
    message,
    phoneUsed,
    mode: payload.tuition.whatsapp_mode ?? 'free_wame',
  };
}

export function sendWhatsAppNotification(
  payload: WhatsAppPayload,
  options?: { openWindow?: boolean }
): WhatsAppDispatchResult {
  const result = buildWhatsAppNotification(payload);
  if (result.mode === 'paid_api') {
    // Future Automated WhatsApp Business API webhook hook
    // Falls back to opening click-to-chat until API credentials are connected
  }
  if (options?.openWindow !== false && typeof window !== 'undefined') {
    window.open(result.url, '_blank', 'noopener,noreferrer');
  }
  return result;
}
