import { getLocalTimeHHMM, WORKSPACE_TIMEZONE } from '@/lib/attendance-eod';

export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  if (Number.isNaN(num)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

const VALID_UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;

export function isValidUpiId(upiId?: string | null): boolean {
  const clean = (upiId ?? '').trim();
  if (!clean) return false;
  return VALID_UPI_VPA_RE.test(clean);
}

export function buildUpiPayLink(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  const { upiId, payeeName, amount, note } = params;
  const cleanVpa = upiId.trim();
  if (!cleanVpa || !VALID_UPI_VPA_RE.test(cleanVpa)) return '';
  const query = new URLSearchParams({
    pa: cleanVpa,
    pn: payeeName.trim() || 'BatchFlow Tuition',
    am: Math.max(1, Math.round(amount)).toString(),
    cu: 'INR',
    tn: note.trim() || 'Tuition Fee Payment',
  });
  return `upi://pay?${query.toString()}`;
}

export function generateReceiptNumber(prefix = 'CLS'): string {
  const cleanPrefix = prefix.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 4) || 'CLS';
  const today = getTodayISO();
  const ym = `${today.slice(2, 4)}${today.slice(5, 7)}`;
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${cleanPrefix}-${ym}-${rand}`;
}

export function getCurrentBillingMonth(): string {
  return getTodayISO().slice(0, 7);
}

export function getTodayISO(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: WORKSPACE_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatBillingMonthLabel(ym: string): string {
  if (!/^\d{4}-\d{2}$/.test(ym)) return ym;
  const [y, m] = ym.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, 15));
  return date.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: WORKSPACE_TIMEZONE,
  });
}

export function detectActiveSession(sessionsOffered: string[]): string {
  if (!sessionsOffered.length) return 'Morning';
  const hhmm = getLocalTimeHHMM(new Date(), WORKSPACE_TIMEZONE);
  const parsedHour = Number.parseInt(hhmm.slice(0, 2), 10);
  const hour = Number.isFinite(parsedHour) ? parsedHour : new Date().getHours();
  if (hour < 12) {
    return sessionsOffered.find((s) => s.toLowerCase().includes('morn')) ?? sessionsOffered[0];
  }
  if (hour < 16) {
    return (
      sessionsOffered.find((s) => s.toLowerCase().includes('after')) ??
      sessionsOffered.find((s) => s.toLowerCase().includes('even')) ??
      sessionsOffered[0]
    );
  }
  return sessionsOffered.find((s) => s.toLowerCase().includes('even')) ?? sessionsOffered[sessionsOffered.length - 1];
}

export function computeNetMonthlyFee(monthlyFee: number, siblingDiscount: number): number {
  return Math.max(0, Number(monthlyFee || 0) - Number(siblingDiscount || 0));
}

export interface UnpaidMonthItem {
  feeId: string;
  billingMonth: string;
  monthLabel: string;
  balance: number;
}

/**
 * Builds an itemized breakdown string showing exact pending months & amounts, e.g.:
 * "July 2026 (₹1,200) + August 2026 (₹1,200) = Total Due ₹2,400"
 */
export function formatUnpaidMonthsFormula(items: UnpaidMonthItem[]): string {
  if (!items.length) return '';
  const total = items.reduce((sum, item) => sum + Math.max(0, Number(item.balance || 0)), 0);
  if (items.length === 1) {
    return `${items[0].monthLabel} (${formatINR(items[0].balance)}) = Total Due ${formatINR(total)}`;
  }
  const parts = items.map((item) => `${item.monthLabel} (${formatINR(item.balance)})`);
  return `${parts.join(' + ')} = Total Due ${formatINR(total)}`;
}
