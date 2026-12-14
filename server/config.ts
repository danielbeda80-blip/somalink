import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const ROOT_DIR = process.cwd();
export const DATA_DIR = path.resolve(ROOT_DIR, 'data');
export const UPLOADS_DIR = path.resolve(ROOT_DIR, 'uploads');
export const BACKUPS_DIR = path.resolve(ROOT_DIR, 'backups');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export const DB_PATH = process.env.SOMALINK_DB_PATH
  ? path.resolve(process.env.SOMALINK_DB_PATH)
  : path.join(DATA_DIR, 'somalink.db');

export const LEGACY_EDUMESH_DB_PATH = path.join(ROOT_DIR, 'edumesh.db');

// Ephemeral in-memory fallback for signing session tokens when SOMALINK_SECRET is not set
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  return process.env.SOMALINK_SECRET?.trim() || EPHEMERAL_SECRET;
}

export function getTeacherInviteCode(): string {
  return process.env.SOMALINK_TEACHER_CODE?.trim() || 'BRIGHTSTAR-STAFF-2027';
}

export function getAdminEnvPasscode(): string {
  return process.env.SOMALINK_ADMIN_PASSCODE?.trim() || '';
}

export function getLanIp(): string {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

export const ROLES = [
  'admin',
  'principal',
  'deputy_principal',
  'academic_dept',
  'teacher',
  'hr_manager',
  'lab_teacher',
  'librarian',
  'counsellor',
  'discipline_officer',
  'club_patron',
  'finance_officer',
  'student',
  'parent',
] as const;

export type UserRole = (typeof ROLES)[number];

export const STAFF_ROLES: UserRole[] = [
  'admin',
  'principal',
  'deputy_principal',
  'academic_dept',
  'teacher',
  'hr_manager',
  'lab_teacher',
  'librarian',
  'counsellor',
  'discipline_officer',
  'club_patron',
  'finance_officer',
];

export const LEADERSHIP_ROLES: UserRole[] = [
  'admin',
  'principal',
  'deputy_principal',
];

export const ACADEMIC_STAFF_ROLES: UserRole[] = [
  'admin',
  'principal',
  'deputy_principal',
  'academic_dept',
  'teacher',
];

export const HR_ROLES: UserRole[] = ['admin', 'principal', 'hr_manager'];
export const LIBRARY_ROLES: UserRole[] = ['admin', 'principal', 'librarian', 'academic_dept', 'teacher'];
export const COUNSELLING_CONFIDENTIAL_ROLES: UserRole[] = ['counsellor'];
export const DISCIPLINE_ROLES: UserRole[] = ['admin', 'principal', 'deputy_principal', 'discipline_officer'];
export const FINANCE_ROLES: UserRole[] = ['admin', 'principal', 'finance_officer'];

export function computeKenyanGrade(score: number): { grade: string; points: number; remarks: string } {
  if (score >= 80) return { grade: 'A', points: 12, remarks: 'Distinction — Excellent mastery' };
  if (score >= 75) return { grade: 'A-', points: 11, remarks: 'Very Good — Strong command' };
  if (score >= 70) return { grade: 'B+', points: 10, remarks: 'Good — Above average' };
  if (score >= 65) return { grade: 'B', points: 9, remarks: 'Good — Steady progress' };
  if (score >= 60) return { grade: 'B-', points: 8, remarks: 'Fairly Good — Keep refining' };
  if (score >= 55) return { grade: 'C+', points: 7, remarks: 'Average — Consistent effort' };
  if (score >= 50) return { grade: 'C', points: 6, remarks: 'Average — Needs targeted review' };
  if (score >= 45) return { grade: 'C-', points: 5, remarks: 'Below Average — Practice more' };
  if (score >= 40) return { grade: 'D+', points: 4, remarks: 'Pass — Remedial support advised' };
  if (score >= 35) return { grade: 'D', points: 3, remarks: 'Weak — Attend extra tuition' };
  if (score >= 30) return { grade: 'D-', points: 2, remarks: 'Very Weak — Urgent intervention' };
  return { grade: 'E', points: 1, remarks: 'Needs immediate academic support' };
}
