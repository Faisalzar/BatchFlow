import type { Profile, StaffPermissionKey, StaffPermissions, Tuition } from '@/types/database';

export interface StaffPermissionMeta {
  key: StaffPermissionKey;
  label: string;
  description: string;
  sensitive?: boolean;
}

export const STAFF_PERMISSION_LIST: StaffPermissionMeta[] = [
  {
    key: 'attendance',
    label: 'Attendance & QR Check-In',
    description: 'Mark Present/Absent/Late and scan student QR cards at the classroom door.',
  },
  {
    key: 'homework',
    label: 'Homework & Notebook Review',
    description: 'Assign homework, check uploaded notebook photos, and approve stars.',
  },
  {
    key: 'materials',
    label: 'Notes & PYQ Vault',
    description: 'Upload and manage chapter notes, formula sheets, worksheets, and PYQs.',
  },
  {
    key: 'tests',
    label: 'Tests, Marks & Exit Quizzes',
    description: 'Create tests, enter marks, and build timed MCQ exit quizzes.',
  },
  {
    key: 'schedule',
    label: 'Timetable & Extra Classes',
    description: 'Manage weekly timetable slots and post extra class / reschedule alerts.',
  },
  {
    key: 'holidays',
    label: 'Holidays & Weekly-Off Calendar',
    description: 'Mark class holidays and toggle weekly off-days for EOD auto-absent.',
  },
  {
    key: 'messages',
    label: 'Parent Inbox & Alerts',
    description: 'Read parent messages and send important announcements.',
  },
  {
    key: 'achievements',
    label: 'Awards & Certificates',
    description: 'Award achievement certificates and manage student recognition.',
  },
  {
    key: 'students_edit',
    label: 'Add / Edit Students',
    description: 'Enroll new students, edit details, and share Student Portal PINs.',
  },
  {
    key: 'parents',
    label: 'Parent Directory & Linking',
    description: 'Manage parent links and unlink alerts.',
  },
  {
    key: 'fees',
    label: 'Fee Ledger & Installments',
    description: 'View total fee income (UPI/Cash), pending dues, and record payments.',
    sensitive: true,
  },
  {
    key: 'expenses',
    label: 'Expense Book & Net Profit',
    description: 'Log rent/salary/printing bills and view monthly Net Profit totals.',
    sensitive: true,
  },
  {
    key: 'settings',
    label: 'Class Setup & Admission Leads',
    description: 'Change class UPI ID, levels, mini-site setup, and convert leads.',
    sensitive: true,
  },
];

export const STAFF_ROLE_PRESETS: Record<
  'co_teacher' | 'desk_assistant' | 'academic_lead',
  {
    label: string;
    subtitle: string;
    title: string;
    permissions: StaffPermissions;
  }
> = {
  co_teacher: {
    label: 'Teaching Co-Teacher',
    subtitle: 'Attendance, Homework, Notes, Tests, Timetable & Messages — Fees/Profit hidden',
    title: 'Subject Co-Teacher',
    permissions: {
      attendance: true,
      homework: true,
      materials: true,
      tests: true,
      schedule: true,
      holidays: true,
      messages: true,
      achievements: true,
      students_edit: false,
      parents: false,
      fees: false,
      expenses: false,
      settings: false,
    },
  },
  desk_assistant: {
    label: 'Attendance & Desk Assistant',
    subtitle: 'QR Door Check-In, Attendance, Schedule & Messages — Financials & Settings hidden',
    title: 'Class Coordinator',
    permissions: {
      attendance: true,
      homework: false,
      materials: true,
      tests: false,
      schedule: true,
      holidays: true,
      messages: true,
      achievements: false,
      students_edit: false,
      parents: false,
      fees: false,
      expenses: false,
      settings: false,
    },
  },
  academic_lead: {
    label: 'Senior Faculty Lead',
    subtitle: 'All Academic & Student/Parent tools — Fees, Expenses & UPI Settings hidden',
    title: 'Senior Academic Faculty',
    permissions: {
      attendance: true,
      homework: true,
      materials: true,
      tests: true,
      schedule: true,
      holidays: true,
      messages: true,
      achievements: true,
      students_edit: true,
      parents: true,
      fees: false,
      expenses: false,
      settings: false,
    },
  },
};

export function createEmptyStaffPermissions(): StaffPermissions {
  return {
    attendance: true,
    homework: false,
    materials: false,
    tests: false,
    schedule: false,
    holidays: false,
    messages: false,
    achievements: false,
    students_edit: false,
    parents: false,
    fees: false,
    expenses: false,
    settings: false,
  };
}

export function isPrimaryTuitionOwner(
  profile?: Profile | null,
  tuition?: Tuition | null
): boolean {
  if (!profile) return false;
  if (profile.role === 'super_admin') return true;
  if (profile.role !== 'tutor') return false;
  if (profile.staff_active === false) return false;
  if (tuition?.owner_id && tuition.owner_id === profile.id) return true;
  return profile.is_staff !== true;
}

export function hasStaffPermission(
  profile?: Profile | null,
  permission?: StaffPermissionKey,
  tuition?: Tuition | null
): boolean {
  if (!profile) return false;
  if (profile.role === 'super_admin') return true;
  if (profile.role !== 'tutor') return false;
  if (profile.staff_active === false) return false;
  if (isPrimaryTuitionOwner(profile, tuition)) return true;
  if (!permission) return true;
  return Boolean(profile.staff_permissions?.[permission]);
}

export function normalizeDoorQrToken(rawValue: string): {
  studentCode: string;
  tuitionId: string | null;
} {
  const trimmed = rawValue.trim();
  if (!trimmed) return { studentCode: '', tuitionId: null };

  // Format: BFQR:<tuitionId>:<studentCode>
  if (trimmed.toUpperCase().startsWith('BFQR:')) {
    const parts = trimmed.split(':');
    if (parts.length >= 3) {
      return {
        tuitionId: parts[1]?.trim() || null,
        studentCode: parts.slice(2).join(':').trim().toUpperCase(),
      };
    }
  }

  // Format: BF-STU:<studentCode>
  if (trimmed.toUpperCase().startsWith('BF-STU:')) {
    return {
      tuitionId: null,
      studentCode: trimmed.slice(7).trim().toUpperCase(),
    };
  }

  return {
    tuitionId: null,
    studentCode: trimmed.toUpperCase(),
  };
}

export function buildDoorQrToken(tuitionId: string, studentCode: string): string {
  return `BFQR:${tuitionId}:${studentCode.trim().toUpperCase()}`;
}
