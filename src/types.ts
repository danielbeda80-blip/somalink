export type UserRole =
  | 'admin'
  | 'principal'
  | 'deputy_principal'
  | 'academic_dept'
  | 'teacher'
  | 'hr_manager'
  | 'lab_teacher'
  | 'librarian'
  | 'counsellor'
  | 'discipline_officer'
  | 'club_patron'
  | 'finance_officer'
  | 'student'
  | 'parent';

export interface User {
  id: number;
  full_name: string;
  username: string;
  email: string;
  role: UserRole;
  status: 'active' | 'pending' | 'deactivated' | 'suspended';
  admission_no: string | null;
  staff_id: string | null;
  form_class: string;
  stream: string;
  recovery_question?: string;
  created_at?: string;
  last_login?: string;
}

export interface SchoolSettings {
  id: number;
  school_name: string;
  platform_name: string;
  tagline: string;
  logo_url: string;
  current_term: string;
  current_year: number;
}

export interface NoteItem {
  id: number;
  title: string;
  subject: string;
  form_class: string;
  topic: string;
  curriculum: string;
  book_title: string;
  author: string;
  author_name?: string;
  summary: string;
  definitions: Array<{ term: string; definition: string }>;
  exam_points: string[];
  flashcards: Array<{ front: string; back: string }>;
  practice_questions: Array<{ q: string; a: string }>;
  body: string;
  file_path: string;
  bookmarked?: number | boolean;
  created_at: string;
}

export interface VideoItem {
  id: number;
  title: string;
  subject: string;
  form_class: string;
  topic: string;
  description: string;
  video_url: string;
  file_path: string;
  duration: string;
  teacher_name: string;
  offline_authorized: number;
  completed?: number | boolean;
  created_at: string;
}

export interface ExamSession {
  id: number;
  title: string;
  exam_type: 'Team 1' | 'Team 2' | 'Team 3' | 'Termly' | 'Annual';
  term: string;
  academic_year: number;
  form_class: string;
  exam_date: string;
  published: number;
}

export interface ExamMark {
  id: number;
  session_id: number;
  student_id: number;
  student_name?: string;
  admission_no?: string;
  subject_name: string;
  score: number;
  grade: string;
  points: number;
  remarks: string;
}

export interface CertificateItem {
  id: number;
  cert_number: string;
  verification_code: string;
  student_id: number;
  student_name: string;
  admission_no: string;
  form_class: string;
  title: string;
  category: string;
  description: string;
  issued_by_name: string;
  issued_at: string;
  revoked: number;
  qrDataUrl?: string;
}

export interface AttendanceRecord {
  id: number;
  person_id: number;
  person_type: 'student' | 'teacher' | 'staff';
  full_name: string;
  admission_no?: string;
  staff_id?: string;
  person_role: string;
  date: string;
  status: 'present' | 'absent' | 'late';
  form_class: string;
  subject_name: string;
  remarks: string;
  recorded_by_name?: string;
  corrected_by_name?: string;
  correction_reason?: string;
}

export interface LabSession {
  id: number;
  discipline: 'Physics' | 'Chemistry' | 'Biology' | 'Computer Science';
  title: string;
  form_class: string;
  group_name: string;
  session_date: string;
  apparatus: string;
  procedure_text: string;
  safety_guidance: string;
  video_url: string;
  simulation_key: string;
  teacher_name?: string;
}

export interface LabInventoryItem {
  id: number;
  discipline: 'Physics' | 'Chemistry' | 'Biology' | 'Computer Science';
  item_name: string;
  quantity: number;
  unit: string;
  condition: 'Good' | 'Needs Repair' | 'Low Stock' | 'Damaged';
  min_threshold: number;
  location: string;
  updated_at: string;
}

export interface ClubItem {
  id: number;
  name: string;
  category: string;
  patron_name: string;
  meeting_schedule: string;
  description: string;
  member_count: number;
  is_member: number | boolean;
}

export interface ClubActivity {
  id: number;
  club_id: number;
  club_name: string;
  title: string;
  activity_type: string;
  activity_date: string;
  summary: string;
  attendance_count: number;
  photo_path: string;
  achievement: string;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  category: string;
  target_role: string;
  pinned: number;
  author_name: string;
  author_role: string;
  created_at: string;
}

export interface MessageItem {
  id: number;
  sender_id: number;
  recipient_id: number;
  sender_name: string;
  sender_role: string;
  recipient_name: string;
  recipient_role: string;
  subject: string;
  body: string;
  is_read: number;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  user_id: number;
  title: string;
  body: string;
  category: string;
  link_tab: string;
  is_read: number;
  created_at: string;
}

export interface SchoolEvent {
  id: number;
  title: string;
  event_type: string;
  event_date: string;
  start_time: string;
  location: string;
  target_role: string;
  description: string;
  organizer_name?: string;
}

export interface AcademicTerm {
  id: number;
  term_name: string;
  academic_year: number;
  start_date: string;
  end_date: string;
  is_current: number;
}

export interface SchoolClass {
  id: number;
  form_class: string;
  stream: string;
  class_teacher_id: number | null;
  class_teacher_name?: string;
  capacity: number;
}

export interface TeacherAssignment {
  id: number;
  teacher_id: number;
  teacher_name?: string;
  staff_id?: string;
  subject_name: string;
  form_class: string;
  stream: string;
}

export interface LessonPlan {
  id: number;
  teacher_id: number;
  teacher_name?: string;
  subject: string;
  form_class: string;
  topic: string;
  objectives: string;
  activities: string;
  resources: string;
  lesson_date: string;
  status: 'pending' | 'completed';
}

export interface LibraryBook {
  id: number;
  isbn: string;
  title: string;
  author: string;
  subject: string;
  form_class: string;
  topic: string;
  curriculum: string;
  copies_total: number;
  copies_available: number;
  shelf_location: string;
  copyright_status: string;
}

export interface LibraryLoan {
  id: number;
  book_id: number;
  book_title: string;
  isbn: string;
  subject: string;
  borrower_id: number;
  borrower_name?: string;
  admission_no?: string;
  staff_id?: string;
  form_class?: string;
  issued_by_name?: string;
  issue_date: string;
  due_date: string;
  return_date: string;
  status: 'borrowed' | 'returned' | 'overdue';
  notes: string;
}

export interface DepartmentReport {
  id: number;
  department: string;
  title: string;
  term: string;
  summary: string;
  recommendations: string;
  submitted_by_name?: string;
  reviewed_by_name?: string;
  status: 'submitted' | 'approved' | 'revision_requested';
  principal_notes: string;
  created_at: string;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'System Administrator',
  principal: 'Principal',
  deputy_principal: 'Deputy Principal',
  academic_dept: 'Academic Department',
  teacher: 'Teacher',
  hr_manager: 'Human Resource',
  lab_teacher: 'Laboratory Teacher',
  librarian: 'Librarian',
  counsellor: 'Guidance & Counselling',
  discipline_officer: 'Discipline Officer',
  club_patron: 'Club Patron',
  finance_officer: 'Finance Officer',
  student: 'Student',
  parent: 'Parent / Guardian',
};

export const FORM_CLASSES = ['Form 1', 'Form 2', 'Form 3', 'Form 4'];
export const SUBJECT_LIST = [
  'Mathematics',
  'Biology',
  'Chemistry',
  'Physics',
  'Computer Science',
  'English',
  'Kiswahili',
];
