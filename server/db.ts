import crypto from 'node:crypto';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  computeKenyanGrade,
  DB_PATH,
  LEGACY_EDUMESH_DB_PATH,
  type UserRole,
} from './config.ts';
import { hashPassword } from './security.ts';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA busy_timeout = 10000;');
  }
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

export function logAudit(params: {
  userId?: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: string | number | null;
  details?: string;
  ipAddress?: string;
}): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_logs (user_id, actor_name, actor_role, action, entity_type, entity_id, details, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.userId ?? null,
      params.actorName,
      params.actorRole,
      params.action,
      params.entityType,
      params.entityId !== undefined && params.entityId !== null ? String(params.entityId) : null,
      params.details ?? '',
      params.ipAddress ?? ''
    );
  } catch {
    // Audit logging should not crash primary flow if DB is closing
  }
}

export function logSystemAlert(params: {
  severity: 'info' | 'warning' | 'critical';
  category: string;
  message: string;
  actorName?: string;
  ipAddress?: string;
}): void {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO system_alerts (severity, category, message, actor_name, ip_address)
       VALUES (?, ?, ?, ?, ?)`
    ).run(params.severity, params.category, params.message, params.actorName || 'system', params.ipAddress || '');
  } catch {
    // Ignore alert failures during shutdown
  }
}

export function createNotification(params: {
  userId?: number | null;
  targetRole?: string;
  title: string;
  body: string;
  category?: string;
  linkTab?: string;
}): void {
  try {
    const db = getDb();
    const stmt = db.prepare(
      `INSERT INTO notifications (user_id, title, body, category, link_tab) VALUES (?, ?, ?, ?, ?)`
    );
    if (params.userId) {
      stmt.run(params.userId, params.title, params.body, params.category || 'System', params.linkTab || 'dashboard');
    } else if (params.targetRole) {
      const users = (
        params.targetRole === 'all'
          ? db.prepare("SELECT id FROM users WHERE status = 'active'").all()
          : db.prepare("SELECT id FROM users WHERE status = 'active' AND role = ?").all(params.targetRole)
      ) as Array<{ id: number }>;
      for (const u of users) {
        stmt.run(u.id, params.title, params.body, params.category || 'System', params.linkTab || 'dashboard');
      }
    }
  } catch {
    // Ignore notification write failures
  }
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version TEXT NOT NULL UNIQUE,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS school_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  school_name TEXT NOT NULL DEFAULT 'Brightstar Integrated Secondary School',
  platform_name TEXT NOT NULL DEFAULT 'SomaLink 2027',
  tagline TEXT NOT NULL DEFAULT 'Learning Without Limits',
  logo_url TEXT DEFAULT '',
  current_term TEXT NOT NULL DEFAULT 'Term 1',
  current_year INTEGER NOT NULL DEFAULT 2027,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (
    'admin', 'principal', 'deputy_principal', 'academic_dept',
    'teacher', 'hr_manager', 'lab_teacher', 'librarian',
    'counsellor', 'discipline_officer', 'club_patron', 'finance_officer',
    'student', 'parent'
  )),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended', 'deactivated')),
  admission_no TEXT UNIQUE,
  staff_id TEXT UNIQUE,
  form_class TEXT DEFAULT '',
  stream TEXT DEFAULT '',
  recovery_question TEXT DEFAULT '',
  recovery_answer_hash TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS invitation_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  target_role TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  max_uses INTEGER NOT NULL DEFAULT 20,
  uses INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  details TEXT DEFAULT '',
  ip_address TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  description TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS timetables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  form_class TEXT NOT NULL,
  day_of_week TEXT NOT NULL,
  period_time TEXT NOT NULL,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  subject_name TEXT NOT NULL,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  teacher_name TEXT NOT NULL,
  room TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  person_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  person_type TEXT NOT NULL CHECK (person_type IN ('student', 'teacher', 'staff')),
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late')),
  form_class TEXT DEFAULT '',
  subject_name TEXT NOT NULL DEFAULT 'Daily Roll Call',
  remarks TEXT DEFAULT '',
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  corrected_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  correction_reason TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (person_id, date, subject_name)
);

CREATE TABLE IF NOT EXISTS exam_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  exam_type TEXT NOT NULL CHECK (exam_type IN ('Team 1', 'Team 2', 'Team 3', 'Termly', 'Annual')),
  term TEXT NOT NULL,
  academic_year INTEGER NOT NULL,
  form_class TEXT NOT NULL,
  exam_date TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exam_marks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_name TEXT NOT NULL,
  score REAL NOT NULL CHECK (score >= 0 AND score <= 100),
  max_score REAL NOT NULL DEFAULT 100,
  grade TEXT NOT NULL,
  points INTEGER NOT NULL,
  remarks TEXT DEFAULT '',
  entered_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, student_id, subject_name)
);

CREATE TABLE IF NOT EXISTS certificates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cert_number TEXT NOT NULL UNIQUE,
  verification_code TEXT NOT NULL UNIQUE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  issued_by_name TEXT NOT NULL,
  issued_at TEXT NOT NULL DEFAULT (datetime('now')),
  revoked INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  form_class TEXT NOT NULL DEFAULT 'Form 2',
  topic TEXT NOT NULL DEFAULT 'General',
  curriculum TEXT NOT NULL DEFAULT 'KICD / KLB Secondary',
  book_title TEXT NOT NULL DEFAULT 'KLB Secondary Series',
  author TEXT NOT NULL DEFAULT 'Kenya Literature Bureau',
  summary TEXT DEFAULT '',
  definitions_json TEXT DEFAULT '[]',
  exam_points_json TEXT DEFAULT '[]',
  flashcards_json TEXT DEFAULT '[]',
  practice_questions_json TEXT DEFAULT '[]',
  body TEXT NOT NULL,
  file_path TEXT DEFAULT '',
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  offline_cached INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS note_bookmarks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, note_id)
);

CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  form_class TEXT NOT NULL DEFAULT 'Form 2',
  topic TEXT NOT NULL,
  description TEXT DEFAULT '',
  video_url TEXT DEFAULT '',
  file_path TEXT DEFAULT '',
  duration TEXT DEFAULT '12:00',
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  teacher_name TEXT NOT NULL DEFAULT 'Brightstar Faculty',
  offline_authorized INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS video_completions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  completed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, video_id)
);

CREATE TABLE IF NOT EXISTS quizzes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  form_class TEXT NOT NULL DEFAULT 'Form 2',
  topic TEXT NOT NULL DEFAULT 'General',
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  time_limit_min INTEGER NOT NULL DEFAULT 20,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  c TEXT NOT NULL,
  d TEXT NOT NULL,
  answer TEXT NOT NULL CHECK (answer IN ('a', 'b', 'c', 'd'))
);

CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quiz_id INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  answers_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  form_class TEXT NOT NULL DEFAULT 'Form 2',
  instructions TEXT NOT NULL,
  due_date TEXT NOT NULL,
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assignment_id INTEGER NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT DEFAULT '',
  file_path TEXT DEFAULT '',
  grade TEXT,
  feedback TEXT DEFAULT '',
  graded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lesson_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teacher_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  form_class TEXT NOT NULL,
  topic TEXT NOT NULL,
  objectives_met TEXT NOT NULL DEFAULT 'Fully Achieved',
  attendance_count INTEGER NOT NULL DEFAULT 0,
  remarks TEXT DEFAULT '',
  report_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lab_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  discipline TEXT NOT NULL CHECK (discipline IN ('Physics', 'Chemistry', 'Biology', 'Computer Science')),
  title TEXT NOT NULL,
  form_class TEXT NOT NULL,
  group_name TEXT NOT NULL DEFAULT 'Group A',
  session_date TEXT NOT NULL,
  apparatus TEXT NOT NULL,
  procedure_text TEXT NOT NULL,
  safety_guidance TEXT NOT NULL,
  video_url TEXT DEFAULT '',
  simulation_key TEXT DEFAULT '',
  teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lab_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER NOT NULL REFERENCES lab_sessions(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attendance_status TEXT NOT NULL DEFAULT 'present' CHECK (attendance_status IN ('present', 'absent', 'late')),
  observations TEXT DEFAULT '',
  marks REAL,
  report_text TEXT DEFAULT '',
  graded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (session_id, student_id)
);

CREATE TABLE IF NOT EXISTS clubs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  patron_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  patron_name TEXT NOT NULL,
  meeting_schedule TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS club_members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_in_club TEXT NOT NULL DEFAULT 'Member',
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (club_id, student_id)
);

CREATE TABLE IF NOT EXISTS club_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  activity_type TEXT NOT NULL CHECK (activity_type IN ('Meeting', 'Competition', 'Achievement', 'Project')),
  activity_date TEXT NOT NULL,
  summary TEXT NOT NULL,
  attendance_count INTEGER NOT NULL DEFAULT 0,
  photo_path TEXT DEFAULT '',
  achievement TEXT DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Principal Notice', 'Academic', 'Assignment', 'Examination', 'Club Activity', 'General')),
  target_role TEXT NOT NULL DEFAULT 'all',
  pinned INTEGER NOT NULL DEFAULT 0,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  subject TEXT NOT NULL,
  form_class TEXT NOT NULL,
  language TEXT NOT NULL,
  prompt TEXT NOT NULL,
  response TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('live_gemini', 'offline_cache')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sync_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_op_id TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  action TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'synced',
  synced_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS academic_terms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  term_name TEXT NOT NULL,
  academic_year INTEGER NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  is_current INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (term_name, academic_year)
);

CREATE TABLE IF NOT EXISTS school_classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  form_class TEXT NOT NULL,
  stream TEXT NOT NULL,
  class_teacher_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  capacity INTEGER NOT NULL DEFAULT 45,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (form_class, stream)
);

CREATE TABLE IF NOT EXISTS teacher_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
  subject_name TEXT NOT NULL,
  form_class TEXT NOT NULL,
  stream TEXT NOT NULL DEFAULT 'All',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (teacher_id, subject_name, form_class, stream)
);

CREATE TABLE IF NOT EXISTS lesson_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  form_class TEXT NOT NULL,
  topic TEXT NOT NULL,
  objectives TEXT NOT NULL,
  activities TEXT DEFAULT '',
  resources TEXT DEFAULT '',
  lesson_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS staff_profiles (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  department TEXT NOT NULL DEFAULT 'General',
  designation TEXT NOT NULL DEFAULT 'Staff Member',
  employment_type TEXT NOT NULL DEFAULT 'Permanent',
  hire_date TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  qualification TEXT DEFAULT '',
  duty_schedule TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  staff_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  review_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS lab_inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  discipline TEXT NOT NULL CHECK (discipline IN ('Physics', 'Chemistry', 'Biology', 'Computer Science')),
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'pcs',
  condition TEXT NOT NULL DEFAULT 'Good' CHECK (condition IN ('Good', 'Needs Repair', 'Low Stock', 'Damaged')),
  min_threshold INTEGER NOT NULL DEFAULT 5,
  location TEXT DEFAULT 'Main Lab Store',
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS library_books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  isbn TEXT DEFAULT '',
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  subject TEXT NOT NULL,
  form_class TEXT NOT NULL DEFAULT 'All Forms',
  topic TEXT DEFAULT '',
  curriculum TEXT DEFAULT 'KICD / KLB Authorized',
  copies_total INTEGER NOT NULL DEFAULT 1,
  copies_available INTEGER NOT NULL DEFAULT 1,
  shelf_location TEXT DEFAULT 'General Shelf',
  copyright_status TEXT NOT NULL DEFAULT 'School Licensed / Authorized',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS library_loans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
  borrower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  issued_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  return_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'borrowed' CHECK (status IN ('borrowed', 'returned', 'overdue')),
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS counselling_appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  counsellor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  scheduled_date TEXT NOT NULL,
  topic TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'scheduled', 'completed', 'cancelled')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS counselling_cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  counsellor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  case_title TEXT NOT NULL,
  confidential_notes TEXT NOT NULL,
  referral_source TEXT DEFAULT 'Self / Staff Referral',
  follow_up_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'monitoring', 'closed')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS career_resources (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Career Pathway',
  description TEXT NOT NULL,
  guide_text TEXT NOT NULL,
  target_form TEXT NOT NULL DEFAULT 'All Forms',
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS discipline_incidents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'minor' CHECK (severity IN ('minor', 'moderate', 'serious')),
  incident_date TEXT NOT NULL,
  description TEXT NOT NULL,
  action_taken TEXT DEFAULT '',
  follow_up_date TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'escalated')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS student_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  authorized_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  movement_type TEXT NOT NULL DEFAULT 'Exeat / Gate Pass',
  destination TEXT NOT NULL,
  reason TEXT NOT NULL,
  departure_time TEXT NOT NULL,
  expected_return TEXT NOT NULL,
  returned_at TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'returned', 'overdue')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fee_structures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  form_class TEXT NOT NULL,
  term TEXT NOT NULL,
  academic_year INTEGER NOT NULL,
  tuition_fee REAL NOT NULL DEFAULT 0,
  lab_fee REAL NOT NULL DEFAULT 0,
  activity_fee REAL NOT NULL DEFAULT 0,
  total_fee REAL NOT NULL DEFAULT 0,
  UNIQUE (form_class, term, academic_year)
);

CREATE TABLE IF NOT EXISTS fee_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_number TEXT NOT NULL UNIQUE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  term TEXT NOT NULL,
  academic_year INTEGER NOT NULL,
  amount_paid REAL NOT NULL CHECK (amount_paid > 0),
  payment_method TEXT NOT NULL DEFAULT 'Bank Deposit',
  reference_code TEXT DEFAULT '',
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  payment_date TEXT NOT NULL,
  notes TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS expenditures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount > 0),
  expense_date TEXT NOT NULL,
  voucher_no TEXT DEFAULT '',
  recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  approved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS school_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'Academic',
  event_date TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '09:00',
  location TEXT NOT NULL DEFAULT 'Main Hall',
  target_role TEXT NOT NULL DEFAULT 'all',
  description TEXT DEFAULT '',
  organizer_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS parent_student_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'Parent / Guardian',
  verified_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (parent_id, student_id)
);

CREATE TABLE IF NOT EXISTS department_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department TEXT NOT NULL,
  title TEXT NOT NULL,
  term TEXT NOT NULL,
  summary TEXT NOT NULL,
  recommendations TEXT DEFAULT '',
  submitted_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'approved', 'revision_requested')),
  reviewed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  principal_notes TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'System',
  link_tab TEXT NOT NULL DEFAULT 'dashboard',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  actor_name TEXT DEFAULT 'system',
  ip_address TEXT DEFAULT '',
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
CREATE INDEX IF NOT EXISTS idx_exam_marks_student ON exam_marks(student_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notes_subject ON notes(subject, form_class);
CREATE INDEX IF NOT EXISTS idx_messages_recipient ON messages(recipient_id, is_read);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, id DESC);
CREATE INDEX IF NOT EXISTS idx_discipline_student ON discipline_incidents(student_id, incident_date DESC);
CREATE INDEX IF NOT EXISTS idx_fee_payments_student ON fee_payments(student_id, academic_year, term);
CREATE INDEX IF NOT EXISTS idx_library_loans_borrower ON library_loans(borrower_id, status);
`;

export function migrateFromLegacyEduMesh(legacyPath: string): { migrated: boolean; summary: Record<string, number> } {
  const summary: Record<string, number> = { users: 0, notes: 0, quizzes: 0, assignments: 0 };
  if (!fs.existsSync(legacyPath)) {
    return { migrated: false, summary };
  }

  const db = getDb();
  const alreadyMigrated = db
    .prepare("SELECT 1 FROM schema_migrations WHERE version = 'edumesh_v1_import'")
    .get();
  if (alreadyMigrated) {
    return { migrated: false, summary };
  }

  const legacy = new DatabaseSync(legacyPath, { readOnly: true });
  try {
    db.exec('BEGIN');
    const tables = new Set(
      (legacy.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map(
        (r) => r.name
      )
    );

    const userIdMap = new Map<number, number>();
    if (tables.has('users')) {
      const legacyUsers = legacy.prepare('SELECT * FROM users').all() as Array<{
        id: number;
        name: string;
        username: string;
        password: string;
        role: string;
        form: string;
      }>;
      let admSeq = 100;
      let stfSeq = 100;
      for (const u of legacyUsers) {
        const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(u.username) as
          | { id: number }
          | undefined;
        if (existing) {
          userIdMap.set(u.id, existing.id);
          continue;
        }
        const role: UserRole = u.role === 'teacher' ? 'teacher' : 'student';
        const admNo = role === 'student' ? `BSS-2026-${++admSeq}` : null;
        const staffId = role === 'teacher' ? `BSS-STF-${++stfSeq}` : null;
        const info = db
          .prepare(
            `INSERT INTO users (full_name, username, password_hash, role, status, admission_no, staff_id, form_class, stream)
             VALUES (?, ?, ?, ?, 'active', ?, ?, ?, 'North')`
          )
          .run(u.name || u.username, u.username, u.password, role, admNo, staffId, u.form || 'Form 2');
        userIdMap.set(u.id, Number(info.lastInsertRowid));
        summary.users++;
      }
    }

    if (tables.has('notes')) {
      const legacyNotes = legacy.prepare('SELECT * FROM notes').all() as Array<{
        title: string;
        subject: string;
        body: string;
        file?: string;
        created?: string;
      }>;
      for (const n of legacyNotes) {
        const dup = db.prepare('SELECT 1 FROM notes WHERE title = ? AND subject = ?').get(n.title, n.subject);
        if (!dup) {
          db.prepare(
            `INSERT INTO notes (title, subject, form_class, topic, curriculum, body, file_path, created_at)
             VALUES (?, ?, 'Form 2', ?, 'EduMesh Legacy Resource', ?, ?, ?)`
          ).run(n.title, n.subject, n.title, n.body, n.file || '', n.created || new Date().toISOString());
          summary.notes++;
        }
      }
    }

    if (tables.has('quizzes')) {
      const legacyQuizzes = legacy.prepare('SELECT * FROM quizzes').all() as Array<{
        id: number;
        title: string;
        subject: string;
        created?: string;
      }>;
      for (const qz of legacyQuizzes) {
        const dup = db.prepare('SELECT 1 FROM quizzes WHERE title = ?').get(qz.title);
        if (!dup) {
          const info = db
            .prepare('INSERT INTO quizzes (title, subject, form_class, topic, created_at) VALUES (?, ?, ?, ?, ?)')
            .run(qz.title, qz.subject, 'Form 2', qz.title, qz.created || new Date().toISOString());
          const newQuizId = Number(info.lastInsertRowid);
          if (tables.has('questions')) {
            const qs = legacy.prepare('SELECT * FROM questions WHERE quiz_id = ?').all(qz.id) as Array<{
              text: string;
              a: string;
              b: string;
              c: string;
              d: string;
              answer: string;
            }>;
            for (const q of qs) {
              db.prepare(
                'INSERT INTO questions (quiz_id, text, a, b, c, d, answer) VALUES (?, ?, ?, ?, ?, ?, ?)'
              ).run(newQuizId, q.text, q.a, q.b, q.c, q.d, q.answer);
            }
          }
          summary.quizzes++;
        }
      }
    }

    if (tables.has('assignments')) {
      const legacyAssigns = legacy.prepare('SELECT * FROM assignments').all() as Array<{
        title: string;
        subject: string;
        instructions: string;
        due: string;
        created?: string;
      }>;
      for (const a of legacyAssigns) {
        const dup = db.prepare('SELECT 1 FROM assignments WHERE title = ?').get(a.title);
        if (!dup) {
          db.prepare(
            'INSERT INTO assignments (title, subject, form_class, instructions, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(a.title, a.subject, 'Form 2', a.instructions, a.due, a.created || new Date().toISOString());
          summary.assignments++;
        }
      }
    }

    db.prepare("INSERT INTO schema_migrations (version) VALUES ('edumesh_v1_import')").run();
    db.exec('COMMIT');
    return { migrated: true, summary };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  } finally {
    legacy.close();
  }
}

function migrateV2DepartmentsSchema(db: DatabaseSync): void {
  const migrated = db.prepare("SELECT 1 FROM schema_migrations WHERE version = 'somalink_2027_v2_schema'").get();
  if (migrated) return;

  // Check if users table has old CHECK constraints (e.g. missing finance_officer or suspended)
  const userTableRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get() as
    | { sql?: string }
    | undefined;
  const needsUserRebuild = Boolean(userTableRow?.sql && !userTableRow.sql.includes('finance_officer'));

  const attTableRow = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='attendance'").get() as
    | { sql?: string }
    | undefined;
  const needsAttendanceRebuild = Boolean(attTableRow?.sql && !attTableRow.sql.includes("'staff'"));

  if (needsUserRebuild || needsAttendanceRebuild) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN;');
    try {
      if (needsUserRebuild) {
        db.exec(`
          CREATE TABLE users_v2 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            username TEXT NOT NULL UNIQUE,
            email TEXT DEFAULT '',
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL CHECK (role IN (
              'admin', 'principal', 'deputy_principal', 'academic_dept',
              'teacher', 'hr_manager', 'lab_teacher', 'librarian',
              'counsellor', 'discipline_officer', 'club_patron', 'finance_officer',
              'student', 'parent'
            )),
            status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended', 'deactivated')),
            admission_no TEXT UNIQUE,
            staff_id TEXT UNIQUE,
            form_class TEXT DEFAULT '',
            stream TEXT DEFAULT '',
            recovery_question TEXT DEFAULT '',
            recovery_answer_hash TEXT DEFAULT '',
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            last_login TEXT
          );
          INSERT INTO users_v2 (id, full_name, username, email, password_hash, role, status, admission_no, staff_id, form_class, stream, recovery_question, recovery_answer_hash, created_at, last_login)
          SELECT id, full_name, username, email, password_hash, role, status, admission_no, staff_id, form_class, stream, recovery_question, recovery_answer_hash, created_at, last_login FROM users;
          DROP TABLE users;
          ALTER TABLE users_v2 RENAME TO users;
        `);
      }

      if (needsAttendanceRebuild) {
        db.exec(`
          CREATE TABLE attendance_v2 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            person_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            person_type TEXT NOT NULL CHECK (person_type IN ('student', 'teacher', 'staff')),
            date TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late')),
            form_class TEXT DEFAULT '',
            subject_name TEXT NOT NULL DEFAULT 'Daily Roll Call',
            remarks TEXT DEFAULT '',
            recorded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            corrected_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
            correction_reason TEXT DEFAULT '',
            updated_at TEXT NOT NULL DEFAULT (datetime('now')),
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            UNIQUE (person_id, date, subject_name)
          );
          INSERT INTO attendance_v2 (id, person_id, person_type, date, status, form_class, subject_name, remarks, recorded_by, corrected_by, correction_reason, updated_at, created_at)
          SELECT id, person_id, person_type, date, status, form_class, subject_name, remarks, recorded_by, corrected_by, correction_reason, updated_at, created_at FROM attendance;
          DROP TABLE attendance;
          ALTER TABLE attendance_v2 RENAME TO attendance;
          CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
        `);
      }

      db.prepare("INSERT OR IGNORE INTO schema_migrations (version) VALUES ('somalink_2027_v2_schema')").run();
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  } else {
    db.prepare("INSERT OR IGNORE INTO schema_migrations (version) VALUES ('somalink_2027_v2_schema')").run();
  }
}

export function initDatabase(): void {
  const db = getDb();
  db.exec(SCHEMA_SQL);
  migrateV2DepartmentsSchema(db);

  db.prepare(
    `INSERT OR IGNORE INTO school_settings (id, school_name, platform_name, tagline, logo_url, current_term, current_year)
     VALUES (1, 'Brightstar Integrated Secondary School', 'SomaLink 2027', 'Learning Without Limits', '/src/assets/images/brightstar_official_crest_1797250671050.jpg', 'Term 1', 2027)`
  ).run();
  db.prepare(
    `UPDATE school_settings SET logo_url = '/src/assets/images/brightstar_official_crest_1797250671050.jpg'
     WHERE id = 1 AND (logo_url IS NULL OR logo_url = '')`
  ).run();

  // Migrate legacy edumesh.db if present in project root
  migrateFromLegacyEduMesh(LEGACY_EDUMESH_DB_PATH);

  // Seed Brightstar Integrated Secondary School baseline data if not yet seeded
  const hasSeed = db.prepare("SELECT 1 FROM schema_migrations WHERE version = 'somalink_2027_seed'").get();
  if (!hasSeed) {
    seedBrightstarData(db);
  }

  // Seed v2 departmental data safely without overwriting existing accounts
  const hasV2Seed = db.prepare("SELECT 1 FROM schema_migrations WHERE version = 'somalink_2027_v2_seed'").get();
  if (!hasV2Seed) {
    seedV2DepartmentsData(db);
  }
}

function seedBrightstarData(db: DatabaseSync): void {
  db.exec('BEGIN');
  try {
    // Seed invitation codes
    db.prepare(
      `INSERT OR IGNORE INTO invitation_codes (code, target_role, max_uses, active)
       VALUES ('BRIGHTSTAR-STAFF-2027', 'teacher', 50, 1),
              ('BRIGHTSTAR-LAB-2027', 'lab_teacher', 20, 1),
              ('BRIGHTSTAR-PATRON-2027', 'club_patron', 20, 1),
              ('BRIGHTSTAR-ACAD-2027', 'academic_dept', 10, 1)`
    ).run();

    // Seed sample staff and student accounts using scrypt hashes (can be managed/reset by Admin after first-run claim)
    const defaultStaffPass = hashPassword('Brightstar#2027');
    const defaultStudentPass = hashPassword('Student#2027');

    const insertUser = db.prepare(
      `INSERT OR IGNORE INTO users (
         full_name, username, email, password_hash, role, status,
         admission_no, staff_id, form_class, stream, recovery_question, recovery_answer_hash
       ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
    );

    const answerHash = hashPassword('brightstar');

    insertUser.run('Dr. Grace Mutua', 'principal', 'principal@brightstar.ac.ke', defaultStaffPass, 'principal', null, 'BSS-STF-001', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Mr. Peter Njoroge', 'deputy', 'deputy@brightstar.ac.ke', defaultStaffPass, 'deputy_principal', null, 'BSS-STF-002', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Ms. Esther Wambui', 'academics', 'academics@brightstar.ac.ke', defaultStaffPass, 'academic_dept', null, 'BSS-STF-003', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Mr. David Kiprop', 'teacher_bio', 'dkiprop@brightstar.ac.ke', defaultStaffPass, 'teacher', null, 'BSS-STF-004', 'Form 2', 'North', 'School motto keyword?', answerHash);
    insertUser.run('Mrs. Faith Chebet', 'teacher_math', 'fchebet@brightstar.ac.ke', defaultStaffPass, 'teacher', null, 'BSS-STF-005', 'Form 3', 'East', 'School motto keyword?', answerHash);
    insertUser.run('Mr. Samuel Omondi', 'lab_physics', 'somondi@brightstar.ac.ke', defaultStaffPass, 'lab_teacher', null, 'BSS-STF-006', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Ms. Joyce Nyambura', 'patron_stem', 'jnyambura@brightstar.ac.ke', defaultStaffPass, 'club_patron', null, 'BSS-STF-007', '', '', 'School motto keyword?', answerHash);

    const sampleStudents = [
      ['Amina Wanjiku', 'amina.wanjiku', 'BSS-2027-001', 'Form 2', 'North'],
      ['Brian Otieno', 'brian.otieno', 'BSS-2027-002', 'Form 2', 'North'],
      ['Cynthia Achieng', 'cynthia.achieng', 'BSS-2027-003', 'Form 2', 'East'],
      ['Daniel Mwangi', 'daniel.mwangi', 'BSS-2027-004', 'Form 3', 'North'],
      ['Faith Muthoni', 'faith.muthoni', 'BSS-2027-005', 'Form 3', 'East'],
      ['Kevin Kipchoge', 'kevin.kipchoge', 'BSS-2027-006', 'Form 4', 'North'],
    ];

    for (const [name, uname, adm, formCls, stream] of sampleStudents) {
      insertUser.run(name, uname, `${uname}@students.brightstar.ac.ke`, defaultStudentPass, 'student', adm, null, formCls, stream, 'School motto keyword?', answerHash);
    }

    const teacherBio = db.prepare("SELECT id FROM users WHERE username = 'teacher_bio'").get() as { id: number };
    const teacherMath = db.prepare("SELECT id FROM users WHERE username = 'teacher_math'").get() as { id: number };
    const principalUser = db.prepare("SELECT id FROM users WHERE username = 'principal'").get() as { id: number };
    const labUser = db.prepare("SELECT id FROM users WHERE username = 'lab_physics'").get() as { id: number };
    const patronUser = db.prepare("SELECT id FROM users WHERE username = 'patron_stem'").get() as { id: number };
    const acadUser = db.prepare("SELECT id FROM users WHERE username = 'academics'").get() as { id: number };

    // Subjects
    const insertSub = db.prepare(
      'INSERT OR IGNORE INTO subjects (code, name, department, teacher_id, description) VALUES (?, ?, ?, ?, ?)'
    );
    insertSub.run('MATH-101', 'Mathematics', 'Mathematics & Computing', teacherMath.id, 'Algebra, Geometry, Trigonometry, Calculus & Statistics');
    insertSub.run('BIO-102', 'Biology', 'Sciences', teacherBio.id, 'Cell biology, genetics, ecology, plant & human physiology');
    insertSub.run('CHEM-103', 'Chemistry', 'Sciences', labUser.id, 'Atomic structure, stoichiometry, acids/bases, organic chemistry');
    insertSub.run('PHY-104', 'Physics', 'Sciences', labUser.id, 'Mechanics, electricity, waves, optics & modern physics');
    insertSub.run('COMP-105', 'Computer Science', 'Mathematics & Computing', teacherMath.id, 'Programming in Python, data structures, databases & networks');
    insertSub.run('ENG-106', 'English', 'Languages', principalUser.id, 'Grammar, comprehension, literature & academic writing');
    insertSub.run('KIS-107', 'Kiswahili', 'Languages', patronUser.id, 'Fasihi, isimu jamii, insha na ufahamu');

    // Timetable entries
    const ttEntries = [
      ['Form 2', 'Monday', '08:00 - 08:40', 'Mathematics', teacherMath.id, 'Mrs. Faith Chebet', 'Room 2N'],
      ['Form 2', 'Monday', '08:40 - 09:20', 'Biology', teacherBio.id, 'Mr. David Kiprop', 'Bio Lab 1'],
      ['Form 2', 'Tuesday', '09:30 - 10:10', 'Physics', labUser.id, 'Mr. Samuel Omondi', 'Physics Lab'],
      ['Form 2', 'Wednesday', '10:30 - 11:10', 'Chemistry', labUser.id, 'Mr. Samuel Omondi', 'Chem Lab'],
      ['Form 2', 'Thursday', '11:10 - 11:50', 'Computer Science', teacherMath.id, 'Mrs. Faith Chebet', 'Computer Lab'],
      ['Form 2', 'Friday', '14:00 - 14:40', 'English', principalUser.id, 'Dr. Grace Mutua', 'Room 2N'],
      ['Form 3', 'Monday', '08:40 - 09:20', 'Mathematics', teacherMath.id, 'Mrs. Faith Chebet', 'Room 3E'],
      ['Form 3', 'Tuesday', '10:30 - 11:10', 'Chemistry', labUser.id, 'Mr. Samuel Omondi', 'Chem Lab'],
    ];
    for (const row of ttEntries) {
      db.prepare(
        'INSERT INTO timetables (form_class, day_of_week, period_time, subject_name, teacher_id, teacher_name, room) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(...row);
    }

    // Digital Library Notes (KLB & Secondary Curriculum Summaries, Definitions, Flashcards, Practice Qs)
    const insertNote = db.prepare(
      `INSERT INTO notes (
        title, subject, form_class, topic, curriculum, book_title, author,
        summary, definitions_json, exam_points_json, flashcards_json, practice_questions_json,
        body, author_id, offline_cached
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );

    insertNote.run(
      'Photosynthesis & Leaf Adaptations',
      'Biology',
      'Form 2',
      'Nutrition in Plants',
      'KLB Secondary Biology',
      'KLB Secondary Biology Book 1 & 2 (Authorized Summary)',
      'Kenya Literature Bureau',
      'Original teacher-authored study summary covering light-dependent and dark stages of photosynthesis inside chloroplasts, stomatal gas exchange, and leaf structural adaptations.',
      JSON.stringify([
        { term: 'Chloroplast', definition: 'Double-membrane organelle containing chlorophyll where photosynthesis takes place.' },
        { term: 'Photolysis', definition: 'Splitting of water molecules using light energy into hydrogen ions and oxygen gas.' },
        { term: 'Stomata', definition: 'Microscopic pores on the leaf epidermis regulated by guard cells for CO2 intake.' },
      ]),
      JSON.stringify([
        'Always write the balanced word and chemical equation: 6CO2 + 6H2O -> C6H12O6 + 6O2.',
        'Broad flat lamina increases surface area for light absorption; thin lamina reduces diffusion distance.',
        'Testing a leaf for starch uses boiling water (kill cells), warm ethanol (decolorize), and iodine solution (blue-black = starch present).',
      ]),
      JSON.stringify([
        { front: 'Where does the light stage of photosynthesis occur?', back: 'In the grana (thylakoid membranes) of the chloroplast.' },
        { front: 'What is the role of chlorophyll?', back: 'Traps light energy and converts it into chemical energy (ATP).' },
        { front: 'Why is a leaf boiled in ethanol during a starch test?', back: 'To remove chlorophyll so the iodine colour change is clearly visible.' },
      ]),
      JSON.stringify([
        { q: 'State three limiting factors of photosynthesis.', a: 'Light intensity, carbon dioxide concentration, and temperature.' },
        { q: 'Explain why guard cells have thicker inner walls.', a: 'When turgid, uneven wall thickness causes them to curve outward, opening the stomatal pore.' },
      ]),
      'Chapter Summary:\nPhotosynthesis is the biochemical process by which green plants manufacture glucose from carbon dioxide and water using light energy trapped by chlorophyll.\n\n1. Light Stage (Grana): Light splits water (photolysis) producing oxygen gas and hydrogen atoms plus ATP.\n2. Dark Stage / Calvin Cycle (Stroma): Hydrogen combines with CO2 to form glucose, later stored as starch.\n\nLeaf Adaptations:\n- Broad, flat lamina for maximum light capture.\n- Transparent cuticle and upper epidermis.\n- Palisade mesophyll packed with chloroplasts near the upper surface.\n- Spongy mesophyll air spaces for rapid CO2 diffusion.',
      teacherBio.id
    );

    insertNote.run(
      'Quadratic Expressions & Equations',
      'Mathematics',
      'Form 2',
      'Quadratic Equations',
      'KLB Secondary Mathematics',
      'KLB Secondary Mathematics Book 2 (Study Guide)',
      'Kenya Literature Bureau',
      'Step-by-step methods for expanding, factorizing, completing the square, and applying the quadratic formula.',
      JSON.stringify([
        { term: 'Quadratic Equation', definition: 'A polynomial equation of degree 2 in the standard form ax^2 + bx + c = 0 where a != 0.' },
        { term: 'Discriminant', definition: 'The expression b^2 - 4ac, which determines the nature and number of real roots.' },
      ]),
      JSON.stringify([
        'Check factor pairs of (a * c) that sum to b before splitting the middle term.',
        'If b^2 - 4ac > 0 there are 2 distinct real roots; if 0, one repeated root; if < 0, no real roots.',
      ]),
      JSON.stringify([
        { front: 'Write the quadratic formula.', back: 'x = (-b +/- sqrt(b^2 - 4ac)) / (2a)' },
        { front: 'Factorize x^2 - 9.', back: '(x - 3)(x + 3) using difference of two squares.' },
      ]),
      JSON.stringify([
        { q: 'Solve x^2 - 5x + 6 = 0 by factorization.', a: '(x - 2)(x - 3) = 0, therefore x = 2 or x = 3.' },
        { q: 'Find the roots of 2x^2 + 3x - 2 = 0.', a: '(2x - 1)(x + 2) = 0, so x = 0.5 or x = -2.' },
      ]),
      'Key Methods:\n1. Factorization: Find two numbers m and n such that m*n = a*c and m+n = b.\n2. Completing the Square: Rewrite x^2 + bx = (x + b/2)^2 - (b/2)^2.\n3. Quadratic Formula: x = (-b +/- sqrt(b^2 - 4ac)) / 2a.\n\nWorked Example:\nSolve x^2 + 7x + 12 = 0\nProduct = 12, Sum = 7 -> numbers are 3 and 4.\n(x + 3)(x + 4) = 0 -> x = -3 or x = -4.',
      teacherMath.id
    );

    insertNote.run(
      'Ohm’s Law & Simple Electric Circuits',
      'Physics',
      'Form 3',
      'Current Electricity II',
      'KLB Secondary Physics',
      'KLB Secondary Physics Book 3 (Revision Notes)',
      'Kenya Literature Bureau',
      'Comprehensive revision notes on potential difference, electric current, resistance, and series vs parallel resistor networks.',
      JSON.stringify([
        { term: 'Ohm’s Law', definition: 'The current flowing through a metallic conductor is directly proportional to the potential difference across its ends, provided temperature and physical conditions remain constant.' },
        { term: 'Resistance', definition: 'Opposition to the flow of electric current, measured in Ohms (Ω), R = V / I.' },
      ]),
      JSON.stringify([
        'Ammeters are always connected in SERIES (low resistance); Voltmeters in PARALLEL (high resistance).',
        'Total series resistance: R_total = R1 + R2. Parallel: 1/R_total = 1/R1 + 1/R2.',
      ]),
      JSON.stringify([
        { front: 'State the SI unit of resistance.', back: 'Ohm (Ω), equal to 1 Volt per Ampere.' },
        { front: 'If V = 12 V and R = 4 Ω, calculate I.', back: 'I = V / R = 12 / 4 = 3 A.' },
      ]),
      JSON.stringify([
        { q: 'Two 6 Ω resistors are connected in parallel. Find their effective resistance.', a: '1/R = 1/6 + 1/6 = 2/6 -> R = 3 Ω.' },
      ]),
      'Core Formulae:\nV = I * R\nP = V * I = I^2 * R\n\nOhmic vs Non-Ohmic Conductors:\n- Ohmic conductors (nichrome, copper at constant temp) give a straight-line V-I graph through the origin.\n- Non-ohmic devices (filament bulb, diode) show curved graphs as temperature rises.',
      labUser.id
    );

    insertNote.run(
      'Acids, Bases, Indicators & Titration',
      'Chemistry',
      'Form 2',
      'Acids, Bases & Salts',
      'KLB Secondary Chemistry',
      'KLB Secondary Chemistry Book 1 & 2 (Lab Companion)',
      'Kenya Literature Bureau',
      'Properties of acids and alkalis, pH scale 0–14, universal indicator colours, and neutralization equations.',
      JSON.stringify([
        { term: 'pH Scale', definition: 'Logarithmic scale from 0 to 14 measuring hydrogen ion concentration; 7 is neutral.' },
        { term: 'Neutralization', definition: 'Reaction between an acid and a base to form a salt and water only.' },
      ]),
      JSON.stringify([
        'Phenolphthalein is colourless in acid and pink in alkali.',
        'Methyl orange is pink/red in acid and yellow in alkali.',
      ]),
      JSON.stringify([
        { front: 'What gas is produced when dilute HCl reacts with Zinc?', back: 'Hydrogen gas (burns with a pop sound).' },
      ]),
      JSON.stringify([
        { q: 'Write a balanced equation for HCl + NaOH.', a: 'HCl(aq) + NaOH(aq) -> NaCl(aq) + H2O(l)' },
      ]),
      'Summary:\n- Acids donate H+ ions in aqueous solution (pH < 7).\n- Alkalis produce OH- ions in water (pH > 7).\n- Acid + Metal -> Salt + Hydrogen.\n- Acid + Carbonate -> Salt + Water + Carbon(IV) oxide.',
      labUser.id
    );

    // Educational Videos
    db.prepare(
      `INSERT INTO videos (title, subject, form_class, topic, description, video_url, duration, teacher_id, teacher_name, offline_authorized)
       VALUES
       ('Testing a Leaf for Starch Step-by-Step', 'Biology', 'Form 2', 'Nutrition in Plants', 'Demonstrates water bath boiling, ethanol decolorization, and iodine test safely in the Brightstar Biology Lab.', 'https://www.youtube.com/watch?v=0s_xZqvwm_s', '08:45', ?, 'Mr. David Kiprop', 1),
       ('Solving Quadratic Equations by Completing the Square', 'Mathematics', 'Form 2', 'Quadratic Equations', 'Clear worked examples for Form 2 students preparing for Team 2 examinations.', 'https://www.youtube.com/watch?v=bNQY0z76M5A', '11:20', ?, 'Mrs. Faith Chebet', 1),
       ('Ohm’s Law Circuit Setup & Ammeter Reading', 'Physics', 'Form 3', 'Current Electricity II', 'Practical wiring guide for rheostat, ammeter, voltmeter, and plotting V-I graphs.', 'https://www.youtube.com/watch?v=HsLLq6Rm5tU', '10:15', ?, 'Mr. Samuel Omondi', 1)`
    ).run(teacherBio.id, teacherMath.id, labUser.id);

    // Quizzes & Questions
    const qzInfo = db
      .prepare('INSERT INTO quizzes (title, subject, form_class, topic, teacher_id, time_limit_min) VALUES (?, ?, ?, ?, ?, ?)')
      .run('Photosynthesis Mastery Quiz', 'Biology', 'Form 2', 'Nutrition in Plants', teacherBio.id, 15);
    const qzId = Number(qzInfo.lastInsertRowid);
    const insertQ = db.prepare('INSERT INTO questions (quiz_id, text, a, b, c, d, answer) VALUES (?, ?, ?, ?, ?, ?, ?)');
    insertQ.run(qzId, 'Where does photosynthesis occur inside a plant cell?', 'Mitochondria', 'Chloroplast', 'Nucleus', 'Ribosome', 'b');
    insertQ.run(qzId, 'Which gas is released as a by-product of photolysis?', 'Oxygen', 'Nitrogen', 'Carbon dioxide', 'Hydrogen', 'a');
    insertQ.run(qzId, 'Which reagent confirms the presence of starch in a decolorized leaf?', 'Benedict solution', 'Biuret reagent', 'Iodine solution', 'DCPIP', 'c');

    const qzMathInfo = db
      .prepare('INSERT INTO quizzes (title, subject, form_class, topic, teacher_id, time_limit_min) VALUES (?, ?, ?, ?, ?, ?)')
      .run('Quadratic Equations Checkup', 'Mathematics', 'Form 2', 'Quadratic Equations', teacherMath.id, 15);
    const qzMathId = Number(qzMathInfo.lastInsertRowid);
    insertQ.run(qzMathId, 'What are the roots of x^2 - 5x + 6 = 0?', 'x = 1, 6', 'x = 2, 3', 'x = -2, -3', 'x = -1, 6', 'b');
    insertQ.run(qzMathId, 'If the discriminant b^2 - 4ac = 0, how many distinct real roots exist?', 'Zero', 'One repeated root', 'Two distinct roots', 'Infinite roots', 'b');

    // Assignments
    db.prepare(
      'INSERT INTO assignments (title, subject, form_class, instructions, due_date, teacher_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      'Internal Leaf Structure Diagram & Functions',
      'Biology',
      'Form 2',
      'Draw and neatly label the transverse section of a dicotyledonous leaf. State the role of palisade mesophyll, xylem, phloem, and guard cells.',
      '2027-03-15',
      teacherBio.id
    );
    db.prepare(
      'INSERT INTO assignments (title, subject, form_class, instructions, due_date, teacher_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      'Quadratic Word Problems Worksheet',
      'Mathematics',
      'Form 2',
      'A rectangular garden at Brightstar School has length (x + 5) m and width x m. If its area is 84 m^2, form a quadratic equation and find its dimensions.',
      '2027-03-18',
      teacherMath.id
    );

    // Exam Sessions (Team 1, Team 2, Team 3) & Student Marks
    const s1 = db
      .prepare(
        `INSERT INTO exam_sessions (title, exam_type, term, academic_year, form_class, exam_date, published, created_by)
         VALUES ('Term 1 Opener Assessment (Team 1)', 'Team 1', 'Term 1', 2027, 'Form 2', '2027-01-24', 1, ?)`
      )
      .run(acadUser.id);
    const s2 = db
      .prepare(
        `INSERT INTO exam_sessions (title, exam_type, term, academic_year, form_class, exam_date, published, created_by)
         VALUES ('Term 1 Mid-Term Assessment (Team 2)', 'Team 2', 'Term 1', 2027, 'Form 2', '2027-02-21', 1, ?)`
      )
      .run(acadUser.id);
    const s3 = db
      .prepare(
        `INSERT INTO exam_sessions (title, exam_type, term, academic_year, form_class, exam_date, published, created_by)
         VALUES ('Term 1 End-Term Exam (Team 3)', 'Team 3', 'Term 1', 2027, 'Form 2', '2027-03-28', 1, ?)`
      )
      .run(acadUser.id);

    const form2Students = db
      .prepare("SELECT id, username FROM users WHERE role = 'student' AND form_class = 'Form 2'")
      .all() as Array<{ id: number; username: string }>;

    const markPresets: Record<string, Record<string, number>> = {
      'amina.wanjiku': { Mathematics: 84, Biology: 88, Chemistry: 79, Physics: 81, English: 86 },
      'brian.otieno': { Mathematics: 72, Biology: 75, Chemistry: 68, Physics: 74, English: 70 },
      'cynthia.achieng': { Mathematics: 91, Biology: 85, Chemistry: 89, Physics: 87, English: 83 },
    };

    const insertMark = db.prepare(
      `INSERT OR IGNORE INTO exam_marks (session_id, student_id, subject_name, score, grade, points, remarks, entered_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const stu of form2Students) {
      const base = markPresets[stu.username] || { Mathematics: 70, Biology: 72, Chemistry: 68, Physics: 69, English: 74 };
      for (const [sessId, delta] of [
        [Number(s1.lastInsertRowid), -4],
        [Number(s2.lastInsertRowid), 0],
        [Number(s3.lastInsertRowid), 3],
      ] as Array<[number, number]>) {
        for (const [subj, baseScore] of Object.entries(base)) {
          const finalScore = Math.max(0, Math.min(100, baseScore + delta));
          const { grade, points, remarks } = computeKenyanGrade(finalScore);
          insertMark.run(sessId, stu.id, subj, finalScore, grade, points, remarks, acadUser.id);
        }
      }
    }

    // Seed an official QR-verifiable certificate for Amina Wanjiku & Cynthia Achieng
    const amina = form2Students.find((s) => s.username === 'amina.wanjiku');
    const cynthia = form2Students.find((s) => s.username === 'cynthia.achieng');
    if (amina) {
      db.prepare(
        `INSERT OR IGNORE INTO certificates (cert_number, verification_code, student_id, title, category, description, issued_by, issued_by_name)
         VALUES ('BSS-CERT-2027-0001', 'BSS27V-AMINA-8841', ?, 'Term 1 Academic Merit Certificate', 'Academic Excellence', 'Awarded for achieving Mean Grade A- across Team 1, Team 2, and Team 3 assessments in Form 2 North.', ?, 'Dr. Grace Mutua')`
      ).run(amina.id, principalUser.id);
    }
    if (cynthia) {
      db.prepare(
        `INSERT OR IGNORE INTO certificates (cert_number, verification_code, student_id, title, category, description, issued_by, issued_by_name)
         VALUES ('BSS-CERT-2027-0002', 'BSS27V-CYNTH-9104', ?, 'Top STEM Scholar — Form 2', 'Academic Excellence', 'Awarded for highest aggregate score in Mathematics, Chemistry, and Physics.', ?, 'Ms. Esther Wambui')`
      ).run(cynthia.id, acadUser.id);
    }

    // Seed Attendance for today
    const today = new Date().toISOString().slice(0, 10);
    const allStudents = db.prepare("SELECT id, form_class FROM users WHERE role = 'student'").all() as Array<{
      id: number;
      form_class: string;
    }>;
    allStudents.forEach((st, idx) => {
      const status = idx === 2 ? 'late' : 'present';
      db.prepare(
        `INSERT OR IGNORE INTO attendance (person_id, person_type, date, status, form_class, subject_name, remarks, recorded_by)
         VALUES (?, 'student', ?, ?, ?, 'Daily Roll Call', ?, ?)`
      ).run(st.id, today, status, st.form_class, status === 'late' ? 'Arrived 08:12 AM' : 'On time', teacherBio.id);
    });

    // Seed Lab Sessions across all 4 disciplines
    const insertLab = db.prepare(
      `INSERT INTO lab_sessions (discipline, title, form_class, group_name, session_date, apparatus, procedure_text, safety_guidance, simulation_key, teacher_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const lab1 = insertLab.run(
      'Physics',
      'Verification of Ohm’s Law',
      'Form 3',
      'Physics Group A',
      today,
      '2x 1.5V dry cells, switch, rheostat, ammeter (0-3A), voltmeter (0-5V), nichrome wire (1m), connecting wires.',
      '1. Connect the cells, switch, ammeter, nichrome wire and rheostat in series.\n2. Connect the voltmeter in parallel across the nichrome wire.\n3. Vary the rheostat to record 5 pairs of V and I readings.\n4. Plot V against I and calculate gradient R.',
      'Open the switch between readings to prevent the nichrome wire from overheating and altering resistance.',
      'ohms_law',
      labUser.id
    );
    insertLab.run(
      'Chemistry',
      'Acid–Base Titration & pH Curve',
      'Form 2',
      'Chemistry Group B',
      today,
      '50 mL burette, 25 mL pipette, conical flask, 0.1M HCl, 0.1M NaOH, phenolphthalein indicator, white tile.',
      '1. Pipette 25.0 cm3 of 0.1M NaOH into a clean conical flask.\n2. Add 2 drops of phenolphthalein (turns pink).\n3. Titrate with 0.1M HCl from the burette swirling gently until the pink colour just disappears.\n4. Record initial and final burette readings.',
      'Always wear safety goggles and lab coat. Use a pipette filler—never pipette acids or alkalis by mouth.',
      'titration_ph',
      labUser.id
    );
    insertLab.run(
      'Biology',
      'Factors Affecting Rate of Photosynthesis',
      'Form 2',
      'Biology Group A',
      today,
      'Elodea water weed, beaker, funnel, test tube, sodium hydrogen carbonate solution, bench lamp, stopwatch.',
      '1. Submerge Elodea under an inverted funnel in dilute NaHCO3 solution.\n2. Place lamp at 10 cm, 20 cm, 30 cm, and 40 cm.\n3. Count oxygen bubbles released per minute at each distance.',
      'Handle glass funnels carefully and keep water away from electrical lamp sockets.',
      'photosynthesis_rate',
      teacherBio.id
    );
    insertLab.run(
      'Computer Science',
      'Digital Logic Gates & Truth Tables',
      'Form 3',
      'Computing Lab 1',
      today,
      'Logic simulator / breadboard, 5V DC power supply, AND (7408), OR (7432), NOT (7404) ICs, LEDs.',
      '1. Test all four input combinations (00, 01, 10, 11) on AND, OR, XOR, and NAND gates.\n2. Record outputs and construct verified truth tables.\n3. Combine AND + NOT to verify NAND behaviour.',
      'Check supply voltage does not exceed 5V DC before powering integrated circuits.',
      'logic_gates',
      teacherMath.id
    );

    if (amina) {
      db.prepare(
        `INSERT OR IGNORE INTO lab_records (session_id, student_id, attendance_status, observations, marks, report_text, graded_by)
         VALUES (?, ?, 'present', 'V/I ratio remained constant at 4.02 Ohms across five rheostat intervals.', 18, 'Experiment confirmed V is directly proportional to I at constant temperature.', ?)`
      ).run(Number(lab1.lastInsertRowid), amina.id, labUser.id);
    }

    // Seed Clubs & Societies
    const clubStem = db
      .prepare(
        'INSERT INTO clubs (name, category, patron_id, patron_name, meeting_schedule, description) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(
        'STEM & KSEF Innovation Club',
        'Science & Technology',
        patronUser.id,
        'Ms. Joyce Nyambura',
        'Wednesdays · 4:00 PM – 5:15 PM · Computer Lab',
        'Builds practical science fair prototypes, robotics projects, and digital solutions including SomaLink 2027.'
      );
    const clubDebate = db
      .prepare(
        'INSERT INTO clubs (name, category, patron_id, patron_name, meeting_schedule, description) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(
        'Brightstar Debate & Journalism Society',
        'Communication & Leadership',
        principalUser.id,
        'Dr. Grace Mutua',
        'Fridays · 3:30 PM – 4:45 PM · Main Hall',
        'Prepares students for inter-school parliamentary debates, public speaking, and the school newsletter.'
      );

    if (amina && cynthia) {
      db.prepare('INSERT OR IGNORE INTO club_members (club_id, student_id, role_in_club) VALUES (?, ?, ?)').run(
        Number(clubStem.lastInsertRowid),
        amina.id,
        'Project Lead'
      );
      db.prepare('INSERT OR IGNORE INTO club_members (club_id, student_id, role_in_club) VALUES (?, ?, ?)').run(
        Number(clubStem.lastInsertRowid),
        cynthia.id,
        'Software Lead'
      );
      db.prepare('INSERT OR IGNORE INTO club_members (club_id, student_id, role_in_club) VALUES (?, ?, ?)').run(
        Number(clubDebate.lastInsertRowid),
        amina.id,
        'Secretary'
      );
    }

    db.prepare(
      `INSERT INTO club_activities (club_id, title, activity_type, activity_date, summary, attendance_count, achievement, created_by)
       VALUES (?, 'KSEF Sub-County Prototype Dry Run', 'Competition', ?, 'Presented offline-first school network and virtual laboratory simulation prototype.', 24, '1st Place — Computer Science Category', ?)`
    ).run(Number(clubStem.lastInsertRowid), today, patronUser.id);

    // Seed Announcements & Principal Notices
    const insertAnn = db.prepare(
      'INSERT INTO announcements (title, body, category, target_role, pinned, author_id, author_name, author_role) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    insertAnn.run(
      'Welcome to Term 1 2027 on SomaLink',
      'All students and staff at Brightstar Integrated Secondary School can now access digital library notes, Team 1–3 examination results, attendance logs, laboratory guides, and AI study support both on the school Wi-Fi server and online.',
      'Principal Notice',
      'all',
      1,
      principalUser.id,
      'Dr. Grace Mutua',
      'principal'
    );
    insertAnn.run(
      'Team 3 End-Term Examinations Timetable Released',
      'Team 3 examinations begin on 28th March 2027. Please verify your subject timetable and revise using the KLB summaries and flashcards in the Digital Library.',
      'Examination',
      'all',
      0,
      acadUser.id,
      'Ms. Esther Wambui',
      'academic_dept'
    );
    insertAnn.run(
      'Biology & Chemistry Lab Practical Safety Briefing',
      'All Form 2 and Form 3 students must review safety guidance in the Laboratory module prior to Thursday practical sessions.',
      'Academic',
      'student',
      0,
      labUser.id,
      'Mr. Samuel Omondi',
      'lab_teacher'
    );

    // Seed Lesson Report
    db.prepare(
      `INSERT INTO lesson_reports (teacher_id, teacher_name, subject, form_class, topic, objectives_met, attendance_count, remarks, report_date)
       VALUES (?, 'Mr. David Kiprop', 'Biology', 'Form 2', 'Photosynthesis & Leaf Structure', 'Fully Achieved', 38, 'Students completed starch test pre-lab questions accurately.', ?)`
    ).run(teacherBio.id, today);

    db.prepare("INSERT INTO schema_migrations (version) VALUES ('somalink_2027_seed')").run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function seedV2DepartmentsData(db: DatabaseSync): void {
  db.exec('BEGIN');
  try {
    const defaultStaffPass = hashPassword('Brightstar#2027');
    const defaultParentPass = hashPassword('Parent#2027');
    const answerHash = hashPassword('brightstar');

    const insertUser = db.prepare(
      `INSERT OR IGNORE INTO users (
         full_name, username, email, password_hash, role, status,
         admission_no, staff_id, form_class, stream, recovery_question, recovery_answer_hash
       ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
    );

    insertUser.run('Mrs. Beatrice Otieno', 'hr_manager', 'hr@brightstar.ac.ke', defaultStaffPass, 'hr_manager', null, 'BSS-STF-008', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Mr. Harrison Karanja', 'librarian', 'library@brightstar.ac.ke', defaultStaffPass, 'librarian', null, 'BSS-STF-009', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Ms. Lydia Chemutai', 'counsellor', 'counselling@brightstar.ac.ke', defaultStaffPass, 'counsellor', null, 'BSS-STF-010', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Mr. Benson Kiplagat', 'discipline', 'discipline@brightstar.ac.ke', defaultStaffPass, 'discipline_officer', null, 'BSS-STF-011', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Mrs. Caroline Muthoka', 'finance', 'bursar@brightstar.ac.ke', defaultStaffPass, 'finance_officer', null, 'BSS-STF-012', '', '', 'School motto keyword?', answerHash);
    insertUser.run('Mr. Joseph Wanjiku', 'parent_amina', 'jwanjiku@parents.brightstar.ac.ke', defaultParentPass, 'parent', null, null, '', '', 'School motto keyword?', answerHash);

    db.prepare(
      `INSERT OR IGNORE INTO invitation_codes (code, target_role, max_uses, active)
       VALUES ('BRIGHTSTAR-STU-2027', 'student', 200, 1)`
    ).run();

    // Academic terms & classes
    db.prepare(
      `INSERT OR IGNORE INTO academic_terms (term_name, academic_year, start_date, end_date, is_current)
       VALUES ('Term 1', 2027, '2027-01-06', '2027-04-03', 1),
              ('Term 2', 2027, '2027-05-04', '2027-08-06', 0),
              ('Term 3', 2027, '2027-09-07', '2027-11-26', 0)`
    ).run();

    const teacherBio = db.prepare("SELECT id FROM users WHERE username = 'teacher_bio'").get() as { id: number } | undefined;
    const teacherMath = db.prepare("SELECT id FROM users WHERE username = 'teacher_math'").get() as { id: number } | undefined;
    const principalUser = db.prepare("SELECT id FROM users WHERE username = 'principal'").get() as { id: number } | undefined;
    const deputyUser = db.prepare("SELECT id FROM users WHERE username = 'deputy'").get() as { id: number } | undefined;
    const acadUser = db.prepare("SELECT id FROM users WHERE username = 'academics'").get() as { id: number } | undefined;
    const hrUser = db.prepare("SELECT id FROM users WHERE username = 'hr_manager'").get() as { id: number } | undefined;
    const libUser = db.prepare("SELECT id FROM users WHERE username = 'librarian'").get() as { id: number } | undefined;
    const counsUser = db.prepare("SELECT id FROM users WHERE username = 'counsellor'").get() as { id: number } | undefined;
    const discUser = db.prepare("SELECT id FROM users WHERE username = 'discipline'").get() as { id: number } | undefined;
    const finUser = db.prepare("SELECT id FROM users WHERE username = 'finance'").get() as { id: number } | undefined;
    const labUser = db.prepare("SELECT id FROM users WHERE username = 'lab_physics'").get() as { id: number } | undefined;
    const parentUser = db.prepare("SELECT id FROM users WHERE username = 'parent_amina'").get() as { id: number } | undefined;
    const amina = db.prepare("SELECT id FROM users WHERE username = 'amina.wanjiku'").get() as { id: number } | undefined;
    const brian = db.prepare("SELECT id FROM users WHERE username = 'brian.otieno'").get() as { id: number } | undefined;

    for (const fc of ['Form 1', 'Form 2', 'Form 3', 'Form 4']) {
      for (const st of ['North', 'East', 'West']) {
        const clsTeacher = fc === 'Form 2' && st === 'North' ? teacherBio?.id || null : fc === 'Form 3' && st === 'East' ? teacherMath?.id || null : null;
        db.prepare('INSERT OR IGNORE INTO school_classes (form_class, stream, class_teacher_id, capacity) VALUES (?, ?, ?, 45)').run(fc, st, clsTeacher);
      }
    }

    // Teacher Subject & Class Assignments (strictly links seeded teachers to their subjects/classes)
    if (teacherBio) {
      db.prepare("INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_name, form_class, stream) VALUES (?, 'Biology', 'Form 2', 'North')").run(teacherBio.id);
      db.prepare("INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_name, form_class, stream) VALUES (?, 'Biology', 'Form 2', 'East')").run(teacherBio.id);
      db.prepare("INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_name, form_class, stream) VALUES (?, 'Chemistry', 'Form 2', 'North')").run(teacherBio.id);
    }
    if (teacherMath) {
      db.prepare("INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_name, form_class, stream) VALUES (?, 'Mathematics', 'Form 2', 'North')").run(teacherMath.id);
      db.prepare("INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_name, form_class, stream) VALUES (?, 'Mathematics', 'Form 3', 'East')").run(teacherMath.id);
      db.prepare("INSERT OR IGNORE INTO teacher_assignments (teacher_id, subject_name, form_class, stream) VALUES (?, 'Computer Science', 'Form 2', 'North')").run(teacherMath.id);
    }

    const today = new Date().toISOString().slice(0, 10);
    if (teacherBio) {
      db.prepare(
        `INSERT INTO lesson_plans (teacher_id, subject, form_class, topic, objectives, activities, resources, lesson_date, status)
         VALUES (?, 'Biology', 'Form 2', 'Light & Dark Stages of Photosynthesis', 'Explain photolysis and carbon fixation in chloroplasts.', 'Microscope leaf cross-section observation & KLB worksheet.', 'KLB Secondary Biology Book 2, leaf slides', ?, 'completed')`
      ).run(teacherBio.id, today);
      db.prepare(
        `INSERT INTO lesson_plans (teacher_id, subject, form_class, topic, objectives, activities, resources, lesson_date, status)
         VALUES (?, 'Biology', 'Form 2', 'Transpiration & Xylem Transport', 'Describe potometer setup and environmental factors.', 'Group potometer experiment and graph plotting.', 'Potometer apparatus, leafy shoot', ?, 'pending')`
      ).run(teacherBio.id, today);
    }

    // HR Staff Profiles
    const staffSeeds: Array<[number | undefined, string, string, string, string]> = [
      [principalUser?.id, 'Administration', 'School Principal', 'Permanent', 'M.Ed Educational Leadership'],
      [deputyUser?.id, 'Administration', 'Deputy Principal (Academics & Discipline)', 'Permanent', 'M.Ed Curriculum & Instruction'],
      [acadUser?.id, 'Academic Department', 'Director of Studies', 'Permanent', 'B.Ed Science (Mathematics/Physics)'],
      [teacherBio?.id, 'Sciences', 'Senior Biology Teacher', 'Permanent', 'B.Ed Science (Biology/Chemistry)'],
      [teacherMath?.id, 'Mathematics & Computing', 'Mathematics & CS Teacher', 'Permanent', 'B.Ed Science (Mathematics/CS)'],
      [labUser?.id, 'Laboratory Department', 'Chief Science Lab Technologist', 'Permanent', 'Higher Diploma Analytical Chemistry'],
      [hrUser?.id, 'Human Resources', 'HR & Staff Manager', 'Permanent', 'B.Com Human Resource Management'],
      [libUser?.id, 'Library Department', 'School Librarian', 'Permanent', 'B.Sc Information & Library Science'],
      [counsUser?.id, 'Guidance & Counselling', 'School Counsellor', 'Permanent', 'M.A Counselling Psychology'],
      [discUser?.id, 'Discipline Department', 'Discipline & Welfare Master', 'Permanent', 'B.Ed Humanities'],
      [finUser?.id, 'Finance Department', 'School Bursar', 'Permanent', 'CPA(K) / B.Com Accounting'],
    ];
    for (const [uid, dept, desig, empType, qual] of staffSeeds) {
      if (uid) {
        db.prepare(
          `INSERT OR IGNORE INTO staff_profiles (user_id, department, designation, employment_type, hire_date, qualification, duty_schedule)
           VALUES (?, ?, ?, ?, '2025-01-10', ?, 'Mon–Fri 07:30 – 16:30')`
        ).run(uid, dept, desig, empType, qual);
      }
    }
    if (teacherMath) {
      db.prepare(
        `INSERT INTO leave_requests (staff_id, leave_type, start_date, end_date, reason, status)
         VALUES (?, 'Academic Workshop', '2027-04-12', '2027-04-14', 'Attending KICD Mathematics Curriculum Review Seminar', 'pending')`
      ).run(teacherMath.id);
    }

    // Lab Equipment Inventory
    db.prepare(
      `INSERT INTO lab_inventory (discipline, item_name, quantity, unit, condition, min_threshold, location)
       VALUES
       ('Physics', 'Digital Ammeter (0-3A)', 18, 'units', 'Good', 10, 'Physics Lab Cabinet A'),
       ('Chemistry', '50 mL Glass Burette', 24, 'pcs', 'Good', 15, 'Chemistry Prep Room'),
       ('Chemistry', 'Phenolphthalein Indicator', 3, 'bottles', 'Low Stock', 5, 'Chem Reagent Shelf'),
       ('Biology', 'Compound Light Microscope', 16, 'units', 'Good', 8, 'Biology Lab Bench 1'),
       ('Computer Science', 'Logic Gate Trainer Kits', 12, 'kits', 'Good', 6, 'Computer Lab Rack 2')`
    ).run();

    // Library Books & Loans
    const b1 = db
      .prepare(
        `INSERT INTO library_books (isbn, title, author, subject, form_class, topic, curriculum, copies_total, copies_available, shelf_location)
         VALUES ('978-9966-44-101-1', 'KLB Secondary Biology Book 2', 'Kenya Literature Bureau', 'Biology', 'Form 2', 'Nutrition & Transport', 'KICD Approved', 30, 29, 'Shelf B-04')`
      )
      .run();
    db.prepare(
      `INSERT INTO library_books (isbn, title, author, subject, form_class, topic, curriculum, copies_total, copies_available, shelf_location)
       VALUES
       ('978-9966-44-205-6', 'KLB Secondary Mathematics Book 2', 'Kenya Literature Bureau', 'Mathematics', 'Form 2', 'Quadratics & Trigonometry', 'KICD Approved', 35, 35, 'Shelf M-02'),
       ('978-9966-44-312-1', 'KLB Secondary Physics Book 3', 'Kenya Literature Bureau', 'Physics', 'Form 3', 'Current Electricity II', 'KICD Approved', 25, 25, 'Shelf P-03'),
       ('978-9966-44-418-0', 'Longhorn Secondary Chemistry Form 2', 'Longhorn Publishers', 'Chemistry', 'Form 2', 'Acids, Bases & Salts', 'KICD Approved', 20, 20, 'Shelf C-01')`
    ).run();
    if (amina) {
      db.prepare(
        `INSERT INTO library_loans (book_id, borrower_id, issued_by, issue_date, due_date, status, notes)
         VALUES (?, ?, ?, ?, '2027-04-15', 'borrowed', 'Issued for Term 1 Biology practical revision')`
      ).run(Number(b1.lastInsertRowid), amina.id, libUser?.id || null, today);
    }

    // Counselling Appointments & Career Guidance
    if (brian && counsUser) {
      db.prepare(
        `INSERT INTO counselling_appointments (student_id, counsellor_id, scheduled_date, topic, status, created_by)
         VALUES (?, ?, ?, 'Study Techniques & Exam Confidence', 'scheduled', ?)`
      ).run(brian.id, counsUser.id, today, counsUser.id);
    }
    db.prepare(
      `INSERT INTO career_resources (title, category, description, guide_text, target_form, author_id)
       VALUES
       ('STEM & Engineering University Subject Clusters', 'Career Pathway', 'KCSE cluster subject combinations for Medicine, Engineering, Computer Science, and Architecture.', 'Required cluster subjects typically include Mathematics, Physics, Chemistry/Biology, and English/Kiswahili. Maintain Grade B+ and above across Team 1-3 assessments.', 'Form 3', ?),
       ('Effective Time Management & Revision Timetables', 'Study Skills', 'Structured 45-minute focused study blocks and spaced repetition flashcards.', 'Combine active recall quizzes in SomaLink 2027 with past paper practice every weekend.', 'All Forms', ?)`
    ).run(counsUser?.id || null, counsUser?.id || null);

    // Discipline & Deputy Movement
    if (brian) {
      db.prepare(
        `INSERT INTO discipline_incidents (student_id, reported_by, category, severity, incident_date, description, action_taken, status)
         VALUES (?, ?, 'Late Arrival', 'minor', ?, 'Arrived 15 minutes after morning assembly without gate pass.', 'Verbal caution and guidance note recorded.', 'resolved')`
      ).run(brian.id, discUser?.id || deputyUser?.id || null, today);
    }

    // Finance Structures, Payments & Expenditures
    db.prepare(
      `INSERT OR IGNORE INTO fee_structures (form_class, term, academic_year, tuition_fee, lab_fee, activity_fee, total_fee)
       VALUES
       ('Form 1', 'Term 1', 2027, 18000, 3500, 2000, 23500),
       ('Form 2', 'Term 1', 2027, 18500, 4000, 2000, 24500),
       ('Form 3', 'Term 1', 2027, 19500, 4500, 2500, 26500),
       ('Form 4', 'Term 1', 2027, 21000, 4500, 2500, 28000)`
    ).run();
    if (amina) {
      db.prepare(
        `INSERT OR IGNORE INTO fee_payments (receipt_number, student_id, term, academic_year, amount_paid, payment_method, reference_code, recorded_by, payment_date, notes)
         VALUES ('BSS-RCP-2027-0001', ?, 'Term 1', 2027, 20000, 'Bank Deposit', 'KCB-884210', ?, ?, 'First installment Term 1 fees')`
      ).run(amina.id, finUser?.id || null, today);
    }
    db.prepare(
      `INSERT INTO expenditures (category, description, amount, expense_date, voucher_no, recorded_by, approved_by)
       VALUES ('Laboratory Supplies', 'Chemistry titration reagents & glassware replenishment', 18500, ?, 'PV-2027-014', ?, ?)`
    ).run(today, finUser?.id || null, principalUser?.id || null);

    // Parent Link
    if (parentUser && amina) {
      db.prepare(
        `INSERT OR IGNORE INTO parent_student_links (parent_id, student_id, relationship, verified_by)
         VALUES (?, ?, 'Father / Guardian', ?)`
      ).run(parentUser.id, amina.id, principalUser?.id || null);
    }

    // School Events & Department Report
    db.prepare(
      `INSERT INTO school_events (title, event_type, event_date, start_time, location, target_role, description, organizer_id)
       VALUES
       ('Academic Clinic & Parents Open Day', 'Academic', '2027-04-02', '09:00', 'Main Assembly Hall', 'all', 'Review of Team 1–3 examination progress and career guidance.', ?),
       ('Sub-County Science & Engineering Fair', 'Competition', '2027-04-10', '08:30', 'Regional Science Centre', 'student', 'Brightstar STEM Club prototype showcase.', ?)`
    ).run(acadUser?.id || null, patronUserId(db));

    if (acadUser) {
      db.prepare(
        `INSERT INTO department_reports (department, title, term, summary, recommendations, submitted_by, status)
         VALUES ('Academic Department', 'Term 1 Mid-Term Academic Progress Report', 'Term 1 2027', 'Form 2 mean score improved by 4.2% between Team 1 and Team 2 assessments.', 'Schedule extra Mathematics remedial clinics on Wednesdays.', ?, 'submitted')`
      ).run(acadUser.id);
    }

    db.prepare("INSERT INTO schema_migrations (version) VALUES ('somalink_2027_v2_seed')").run();
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function patronUserId(db: DatabaseSync): number | null {
  const row = db.prepare("SELECT id FROM users WHERE username = 'patron_stem'").get() as { id: number } | undefined;
  return row?.id ?? null;
}

export function createDatabaseBackup(label = 'manual'): { filename: string; path: string; sizeBytes: number } {
  const db = getDb();
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24) || 'backup';
  const filename = `somalink-${safeLabel}-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}.db`;
  const destPath = `${process.cwd()}/backups/${filename}`;
  // Ensure WAL is checkpointed before file copy
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  fs.copyFileSync(DB_PATH, destPath);
  const stats = fs.statSync(destPath);
  return { filename, path: destPath, sizeBytes: stats.size };
}
