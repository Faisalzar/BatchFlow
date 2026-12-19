export type PlanTier = 'free' | 'pro' | 'center';
export type UserRole = 'super_admin' | 'tutor' | 'parent';
export type PaymentPref = 'upi' | 'cash' | 'any';
export type PaymentMode = 'upi' | 'cash';
export type AttendanceStatus = 'present' | 'absent' | 'late';
export type HomeworkTargetType = 'level' | 'specific_students';
export type HomeworkStatusType = 'pending' | 'submitted' | 'checked' | 'needs_revision';
export type FeeStatus = 'unpaid' | 'verification_pending' | 'partial' | 'paid';
export type InquiryStatus = 'new' | 'contacted' | 'enrolled';
export type TuitionCategory =
  | 'school_tuition'
  | 'junior_college'
  | 'competitive_exams'
  | 'college_and_skills'
  | 'all_levels';

export interface Tuition {
  id: string;
  name: string;
  slug: string;
  owner_id: string | null;
  category: TuitionCategory | string;
  tagline: string;
  address: string;
  phone: string;
  logo_url: string;
  upi_id: string;
  upi_qr_url: string;
  upi_payee_name: string;
  accepts_cash: boolean;
  accepts_upi: boolean;
  levels_offered: string[];
  sessions_offered: string[];
  subjects: string[];
  timings_text: string;
  invite_code: string;
  plan_tier: PlanTier;
  max_students: number;
  whatsapp_mode: 'free_wame' | 'paid_api';
  is_active: boolean;
  suspension_reason?: string | null;
  suspended_strict?: boolean;
  weekly_off_days?: number[];
  created_at: string;
}

export type StaffPermissionKey =
  | 'attendance'
  | 'homework'
  | 'materials'
  | 'tests'
  | 'schedule'
  | 'holidays'
  | 'messages'
  | 'students_edit'
  | 'parents'
  | 'achievements'
  | 'fees'
  | 'expenses'
  | 'settings';

export type StaffPermissions = Record<StaffPermissionKey, boolean>;

export interface StaffInvite {
  id: string;
  tuition_id: string;
  email: string;
  full_name: string;
  staff_title: string;
  permissions: StaffPermissions;
  invite_token: string;
  accepted_by: string | null;
  accepted_at: string | null;
  is_revoked: boolean;
  created_by: string | null;
  created_at: string;
}

export interface Profile {
  id: string;
  tuition_id: string | null;
  role: UserRole;
  full_name: string;
  phone: string;
  email: string;
  avatar_url: string;
  is_staff?: boolean;
  staff_title?: string | null;
  staff_active?: boolean;
  staff_permissions?: Partial<StaffPermissions> | null;
  must_change_passcode?: boolean;
  temp_passcode_expires_at?: string | null;
  passcode_changed_at?: string | null;
  created_at: string;
}

export interface ParentResetRequest {
  id: string;
  tuition_id: string;
  parent_id: string;
  parent_name: string;
  parent_phone: string;
  status: 'pending' | 'resolved' | 'dismissed';
  resolved_by: string | null;
  resolved_at: string | null;
  requested_at: string;
}

export interface ParentPasskeySummary {
  id: string;
  user_id?: string;
  credential_id: string;
  device_label: string;
  last_used_at: string | null;
  created_at: string;
}

export interface SecurityAuditLog {
  id: string;
  event_type: string;
  severity: 'info' | 'warning' | 'alert';
  actor_role: string;
  actor_id: string | null;
  actor_name: string;
  actor_identifier: string;
  tuition_id: string | null;
  tuition_name: string;
  portal: string;
  details: string;
  ip_address: string;
  user_agent: string;
  created_at: string;
}

export interface Student {
  id: string;
  tuition_id: string;
  parent_id: string | null;
  parent_name: string | null;
  parent_phone: string | null;
  student_phone: string | null;
  full_name: string;
  level: string;
  stream_or_board: string | null;
  usual_slot: string;
  monthly_fee: number;
  sibling_discount: number;
  preferred_payment_mode: PaymentPref;
  student_code: string;
  student_pin_hash: string | null;
  student_portal_enabled: boolean;
  student_portal_pin?: string | null;
  portal_shared_with_parent?: boolean;
  unlinked_by_parent_at?: string | null;
  unlinked_by_parent_name?: string | null;
  unlinked_phone_snapshot?: string | null;
  streak_days: number;
  last_streak_date?: string | null;
  stars_count: number;
  is_active: boolean;
  joined_at: string;
  created_at: string;
  // Client-side fallback PIN when DB schema lacks student_portal_pin
  portal_pin_display?: string;
}

export interface Attendance {
  id: string;
  tuition_id: string;
  student_id: string;
  attendance_date: string;
  session: string;
  status: AttendanceStatus;
  marked_at: string;
  notes: string;
  is_auto_eod?: boolean;
}

export interface Homework {
  id: string;
  tuition_id: string;
  title: string;
  description: string;
  subject: string;
  target_type: HomeworkTargetType;
  target_level: string | null;
  target_student_ids: string[] | null;
  attachment_url: string | null;
  attachment_urls?: string[] | null;
  due_date: string;
  created_at: string;
}

export interface HomeworkStatus {
  id: string;
  tuition_id: string;
  homework_id: string;
  student_id: string;
  status: HomeworkStatusType;
  submission_photo_url: string | null;
  submission_photo_urls?: string[] | null;
  student_note?: string | null;
  tutor_feedback: string | null;
  star_awarded?: boolean;
  stars_awarded?: number;
  updated_at: string;
}

export interface Fee {
  id: string;
  tuition_id: string;
  student_id: string;
  billing_month: string; // 'YYYY-MM'
  amount_due: number;
  amount_paid: number;
  status: FeeStatus;
  payment_mode: PaymentMode | null;
  utr_last4: string | null;
  payment_note: string | null;
  payment_proof_url: string | null;
  receipt_number: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface Test {
  id: string;
  tuition_id: string;
  title: string;
  subject: string;
  level: string;
  max_marks: number;
  test_date: string;
  created_at: string;
}

export interface TestScore {
  id: string;
  tuition_id: string;
  test_id: string;
  student_id: string;
  marks_obtained: number;
  remarks: string;
  stars_awarded?: number;
  created_at: string;
}

export interface QuizQuestion {
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
}

export interface Quiz {
  id: string;
  tuition_id: string;
  title: string;
  subject: string;
  level: string;
  questions_json: QuizQuestion[];
  is_active: boolean;
  max_attempts?: number;
  time_limit_minutes?: number | null;
  created_at: string;
}

export type QuizAttemptStatus = 'in_progress' | 'completed' | 'timed_out';

export interface QuizAnswerRecord {
  questionIndex: number;
  selectedIndex: number;
  isCorrect: boolean;
  answeredAt: string;
}

export interface QuizAttempt {
  id: string;
  tuition_id: string;
  quiz_id: string;
  student_id: string;
  score: number;
  total_questions: number;
  attempt_number?: number;
  status?: QuizAttemptStatus;
  started_at?: string;
  expires_at?: string | null;
  completed_at: string | null;
  answers_json?: QuizAnswerRecord[];
  stars_awarded?: number;
}

export interface Inquiry {
  id: string;
  tuition_id: string;
  contact_name: string;
  phone: string;
  student_name: string;
  level: string;
  preferred_slot: string;
  message: string;
  status: InquiryStatus;
  created_at: string;
}

export interface StudentPortalIdentity {
  id: string;
  tuition_id: string;
  full_name: string;
  level: string;
  stream_or_board: string | null;
  usual_slot: string;
  student_code: string;
  streak_days: number;
  last_streak_date?: string | null;
  stars_count: number;
  tuition_name: string;
  tuition_slug: string;
  joined_at?: string | null;
}

export interface StudentCertificate {
  id: string;
  tuition_id: string;
  student_id: string;
  title: string;
  category: string;
  description: string;
  issued_date: string;
  photo_url: string | null;
  photo_urls?: string[] | null;
  created_by?: string | null;
  created_at: string;
}

export interface TuitionHoliday {
  id: string;
  tuition_id: string;
  holiday_date: string; // 'YYYY-MM-DD'
  title: string;
  levels: string[]; // empty = all batches
  notify_parents: boolean;
  created_at: string;
}

export type StudyMaterialCategory =
  | 'notes'
  | 'formula_sheet'
  | 'pyq'
  | 'worksheet'
  | 'link';

export interface StudyMaterial {
  id: string;
  tuition_id: string;
  title: string;
  description: string;
  subject: string;
  level: string; // 'All Levels' or specific level
  category: StudyMaterialCategory;
  file_urls: string[];
  external_url: string;
  is_pinned: boolean;
  created_by: string | null;
  created_at: string;
}

export interface FeePlan {
  id: string;
  tuition_id: string;
  student_id: string;
  plan_name: string;
  total_amount: number;
  discount_amount: number;
  notes: string;
  created_at: string;
}

export interface FeeInstallment {
  id: string;
  tuition_id: string;
  plan_id: string;
  student_id: string;
  installment_no: number;
  title: string;
  due_date: string;
  amount_due: number;
  amount_paid: number;
  status: FeeStatus;
  payment_mode: PaymentMode | null;
  utr_last4: string | null;
  payment_note: string | null;
  payment_proof_url: string | null;
  receipt_number: string | null;
  paid_at: string | null;
  created_at: string;
}

export type ExpenseCategory =
  | 'rent'
  | 'printing'
  | 'utilities'
  | 'salary'
  | 'supplies'
  | 'marketing'
  | 'other';

export interface TuitionExpense {
  id: string;
  tuition_id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  payment_mode: PaymentMode;
  expense_date: string;
  month_key: string; // 'YYYY-MM'
  notes: string;
  created_by: string | null;
  created_at: string;
}

export interface TimetableSlot {
  id: string;
  tuition_id: string;
  level: string;
  subject: string;
  day_of_week: number; // 0 = Sun ... 6 = Sat
  start_time: string;
  end_time: string;
  session_label: string;
  teacher_name: string;
  room_or_mode: string;
  created_at: string;
}

export type ScheduleUpdateType = 'extra_class' | 'rescheduled' | 'cancelled';

export interface ClassScheduleUpdate {
  id: string;
  tuition_id: string;
  update_type: ScheduleUpdateType;
  title: string;
  level: string;
  subject: string;
  event_date: string;
  start_time: string;
  end_time: string;
  original_time: string;
  notes: string;
  created_at: string;
}

export interface StudentPortalBundle {
  student: StudentPortalIdentity;
  tuition: {
    id: string;
    name: string;
    slug: string;
    logo_url: string;
    sessions_offered: string[];
    subjects: string[];
    weekly_off_days?: number[];
  };
  attendance: Attendance[];
  homework: Homework[];
  homework_status: HomeworkStatus[];
  tests: Test[];
  test_scores: TestScore[];
  quizzes: Quiz[];
  quiz_attempts: QuizAttempt[];
  certificates?: StudentCertificate[];
  study_materials?: StudyMaterial[];
  timetable_slots?: TimetableSlot[];
  schedule_updates?: ClassScheduleUpdate[];
  tuition_holidays?: TuitionHoliday[];
}

export interface ContactMessage {
  id: string;
  ticket_code: string;
  name: string;
  phone: string;
  email: string;
  topic: string;
  institute_name: string | null;
  message: string;
  email_delivered: boolean;
  status: 'new' | 'replied' | 'resolved';
  created_at: string;
}

export type PortalMessageSenderRole = 'tutor' | 'parent' | 'system';

export interface PortalMessage {
  id: string;
  tuition_id: string;
  parent_id: string | null;
  student_id: string | null;
  sender_id: string | null;
  sender_role: PortalMessageSenderRole;
  sender_name: string;
  title: string;
  body: string;
  is_important: boolean;
  is_read_by_tutor: boolean;
  is_read_by_parent: boolean;
  created_at: string;
}

export type CorrectionRequestRecordType =
  | 'attendance'
  | 'homework_reopen'
  | 'homework_review'
  | 'fee'
  | 'fee_installment'
  | 'test_score'
  | 'certificate';

export type CorrectionRequestStatus = 'pending' | 'approved' | 'consumed' | 'rejected';

export interface CorrectionRequest {
  id: string;
  tuition_id: string;
  requested_by_id: string | null;
  requested_by_role: 'tutor' | 'student' | 'parent';
  requested_by_name: string;
  record_type: CorrectionRequestRecordType;
  record_id: string;
  student_id: string | null;
  student_name: string;
  summary_title: string;
  current_value: Record<string, unknown>;
  requested_value: Record<string, unknown>;
  reason: string;
  status: CorrectionRequestStatus;
  reviewed_by: string | null;
  admin_note: string | null;
  reviewed_at: string | null;
  consumed_at?: string | null;
  created_at: string;
}

export interface ClassoraDataset {
  tuitions: Tuition[];
  profiles: Profile[];
  students: Student[];
  attendance: Attendance[];
  homework: Homework[];
  homework_status: HomeworkStatus[];
  fees: Fee[];
  tests: Test[];
  test_scores: TestScore[];
  quizzes: Quiz[];
  quiz_attempts: QuizAttempt[];
  certificates?: StudentCertificate[];
  inquiries: Inquiry[];
  portal_messages: PortalMessage[];
  eod_exclusions?: string[];
  holidays?: TuitionHoliday[];
  study_materials?: StudyMaterial[];
  fee_plans?: FeePlan[];
  fee_installments?: FeeInstallment[];
  tuition_expenses?: TuitionExpense[];
  timetable_slots?: TimetableSlot[];
  schedule_updates?: ClassScheduleUpdate[];
  staff_invites?: StaffInvite[];
  parent_reset_requests?: ParentResetRequest[];
  correction_requests?: CorrectionRequest[];
}
