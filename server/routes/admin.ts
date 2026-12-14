import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { BACKUPS_DIR, FINANCE_ROLES, getLanIp, LEADERSHIP_ROLES, ROLES, STAFF_ROLES, type UserRole } from '../config.ts';
import { createDatabaseBackup, createNotification, getDb, logAudit, migrateFromLegacyEduMesh } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import { hashPassword, uploadMiddleware } from '../security.ts';

const router = Router();

const dbUpload = multer({
  dest: BACKUPS_DIR,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.db')) {
      cb(new Error('Only SQLite .db files can be imported.'));
      return;
    }
    cb(null, true);
  },
});

router.get('/settings', (_req, res) => {
  const db = getDb();
  const settings = db.prepare('SELECT * FROM school_settings WHERE id = 1').get();
  res.json({ settings, lanIp: getLanIp() });
});

router.patch('/settings', requireAuth, requireRoles(...LEADERSHIP_ROLES), (req, res) => {
  const db = getDb();
  const schoolName = String(req.body?.school_name || 'Brightstar Integrated Secondary School').trim();
  const tagline = String(req.body?.tagline || 'Learning Without Limits').trim();
  const currentTerm = String(req.body?.current_term || 'Term 1').trim();
  const currentYear = Number(req.body?.current_year || 2027);

  db.prepare(
    `UPDATE school_settings
     SET school_name = ?, tagline = ?, current_term = ?, current_year = ?, updated_at = datetime('now')
     WHERE id = 1`
  ).run(schoolName, tagline, currentTerm, currentYear);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'UPDATE_SETTINGS',
    entityType: 'school_settings',
    entityId: 1,
    details: `Updated term to ${currentTerm} ${currentYear}`,
    ipAddress: req.ip,
  });

  res.json({ settings: db.prepare('SELECT * FROM school_settings WHERE id = 1').get() });
});

router.post('/logo', requireAuth, requireRoles(...LEADERSHIP_ROLES), uploadMiddleware.single('logo'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Please upload a PNG, JPG, or WebP logo image.' });
    return;
  }
  const ext = path.extname(req.file.filename).toLowerCase();
  if (!['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
    res.status(400).json({ error: 'Logo must be PNG, JPG, or WebP.' });
    return;
  }
  const logoUrl = `/uploads/${req.file.filename}`;
  const db = getDb();
  db.prepare("UPDATE school_settings SET logo_url = ?, updated_at = datetime('now') WHERE id = 1").run(logoUrl);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'UPDATE_LOGO',
    entityType: 'school_settings',
    entityId: 1,
    details: `Updated Brightstar school logo (${logoUrl})`,
    ipAddress: req.ip,
  });

  res.json({ logo_url: logoUrl });
});

router.get('/overview', requireAuth, requireRoles(...STAFF_ROLES), (req, res) => {
  const db = getDb();
  const count = (sql: string) => (db.prepare(sql).get() as { c: number }).c;

  const today = new Date().toISOString().slice(0, 10);
  const attendanceToday = db
    .prepare(
      `SELECT status, COUNT(*) as c FROM attendance WHERE date = ? AND person_type = 'student' GROUP BY status`
    )
    .all(today) as Array<{ status: string; c: number }>;

  const staffAttendanceToday = db
    .prepare(
      `SELECT status, COUNT(*) as c FROM attendance WHERE date = ? AND person_type IN ('teacher', 'staff') GROUP BY status`
    )
    .all(today) as Array<{ status: string; c: number }>;

  const examAvg = db
    .prepare('SELECT ROUND(COALESCE(AVG(score), 0), 1) as avg FROM exam_marks')
    .get() as { avg: number };

  const subjectPerformance = db
    .prepare(
      `SELECT subject_name, ROUND(AVG(score), 1) as avg_score, COUNT(*) as entries
       FROM exam_marks GROUP BY subject_name ORDER BY avg_score DESC`
    )
    .all();

  const recentLessonReports = db
    .prepare('SELECT * FROM lesson_reports ORDER BY id DESC LIMIT 6')
    .all();

  const canSeeRankings = [...LEADERSHIP_ROLES, 'academic_dept'].includes(req.currentUser!.role);
  const classRankings = canSeeRankings
    ? db
        .prepare(
          `SELECT u.form_class, ROUND(AVG(m.score), 1) as mean_score, COUNT(DISTINCT m.student_id) as students_graded
           FROM exam_marks m JOIN users u ON u.id = m.student_id
           WHERE u.form_class != ''
           GROUP BY u.form_class ORDER BY mean_score DESC`
        )
        .all()
    : [];

  const financeSummary = FINANCE_ROLES.includes(req.currentUser!.role)
    ? {
        collected: (db.prepare('SELECT COALESCE(SUM(amount_paid), 0) as s FROM fee_payments').get() as { s: number }).s,
        expenditure: (db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM expenditures').get() as { s: number }).s,
      }
    : undefined;

  res.json({
    counts: {
      students: count("SELECT COUNT(*) as c FROM users WHERE role = 'student' AND status = 'active'"),
      staff: count("SELECT COUNT(*) as c FROM users WHERE role NOT IN ('student', 'parent') AND status = 'active'"),
      parents: count("SELECT COUNT(*) as c FROM users WHERE role = 'parent' AND status = 'active'"),
      pendingApprovals: count("SELECT COUNT(*) as c FROM users WHERE status = 'pending'"),
      notes: count('SELECT COUNT(*) as c FROM notes'),
      videos: count('SELECT COUNT(*) as c FROM videos'),
      libraryBooks: count('SELECT COUNT(*) as c FROM library_books'),
      activeLoans: count("SELECT COUNT(*) as c FROM library_loans WHERE status = 'borrowed'"),
      overdueLoans: count("SELECT COUNT(*) as c FROM library_loans WHERE status = 'borrowed' AND due_date < date('now')"),
      quizzes: count('SELECT COUNT(*) as c FROM quizzes'),
      assignments: count('SELECT COUNT(*) as c FROM assignments'),
      labSessions: count('SELECT COUNT(*) as c FROM lab_sessions'),
      labRecordsPending: count('SELECT COUNT(*) as c FROM lab_records WHERE marks IS NULL'),
      labLowStock: count('SELECT COUNT(*) as c FROM lab_inventory WHERE quantity <= min_threshold'),
      clubs: count('SELECT COUNT(*) as c FROM clubs'),
      clubMembersTotal: count('SELECT COUNT(*) as c FROM club_members'),
      clubActivities: count('SELECT COUNT(*) as c FROM club_activities'),
      certificates: count('SELECT COUNT(*) as c FROM certificates WHERE revoked = 0'),
      pendingLeaves: count("SELECT COUNT(*) as c FROM leave_requests WHERE status = 'pending'"),
      openIncidents: count("SELECT COUNT(*) as c FROM discipline_incidents WHERE status != 'resolved'"),
      pendingReports: count("SELECT COUNT(*) as c FROM department_reports WHERE status = 'submitted'"),
      unresolvedAlerts: count('SELECT COUNT(*) as c FROM system_alerts WHERE resolved = 0'),
      lessonPlansCompleted: count("SELECT COUNT(*) as c FROM lesson_plans WHERE status = 'completed'"),
      lessonPlansTotal: count('SELECT COUNT(*) as c FROM lesson_plans'),
    },
    examAverage: examAvg.avg,
    attendanceToday,
    staffAttendanceToday,
    subjectPerformance,
    classRankings,
    recentLessonReports,
    financeSummary,
    lanIp: getLanIp(),
  });
});

router.get('/users', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept', 'teacher'), (req, res) => {
  const db = getDb();
  const roleFilter = String(req.query.role || '').trim();
  const statusFilter = String(req.query.status || '').trim();

  let sql = `SELECT id, full_name, username, email, role, status, admission_no, staff_id, form_class, stream, created_at, last_login
             FROM users WHERE 1=1`;
  const params: string[] = [];
  if (roleFilter) {
    sql += ' AND role = ?';
    params.push(roleFilter);
  }
  if (statusFilter) {
    sql += ' AND status = ?';
    params.push(statusFilter);
  }
  sql += ' ORDER BY id DESC';

  const users = db.prepare(sql).all(...params);
  res.json({ users });
});

router.post('/users', requireAuth, requireRoles(...LEADERSHIP_ROLES), (req, res) => {
  const fullName = String(req.body?.full_name || '').trim();
  const username = String(req.body?.username || '').trim().toLowerCase();
  const email = String(req.body?.email || '').trim();
  const password = String(req.body?.password || '');
  const role = String(req.body?.role || 'student').trim() as UserRole;
  const formClass = String(req.body?.form_class || '').trim();
  const stream = String(req.body?.stream || 'North').trim();

  if (!fullName || !username || password.length < 8) {
    res.status(400).json({ error: 'Full name, username, and password (min 8 chars) are required.' });
    return;
  }
  if (!ROLES.includes(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }
  if (role === 'admin' && req.currentUser!.role !== 'admin') {
    res.status(403).json({ error: 'Only a System Administrator can create another System Administrator account.' });
    return;
  }

  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number };
  const admissionNo = role === 'student' ? `BSS-2027-${String(countRow.c + 1).padStart(3, '0')}` : null;
  const staffId = role !== 'student' ? `BSS-STF-${String(countRow.c + 1).padStart(3, '0')}` : null;

  try {
    const info = db
      .prepare(
        `INSERT INTO users (full_name, username, email, password_hash, role, status, admission_no, staff_id, form_class, stream)
         VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`
      )
      .run(fullName, username, email, hashPassword(password), role, admissionNo, staffId, formClass, stream);

    const created = db
      .prepare('SELECT id, full_name, username, email, role, status, admission_no, staff_id, form_class, stream FROM users WHERE id = ?')
      .get(Number(info.lastInsertRowid));

    logAudit({
      userId: req.currentUser!.id,
      actorName: req.currentUser!.full_name,
      actorRole: req.currentUser!.role,
      action: 'CREATE_USER',
      entityType: 'users',
      entityId: Number(info.lastInsertRowid),
      details: `Created ${role} account ${username}`,
      ipAddress: req.ip,
    });

    res.status(201).json({ user: created });
  } catch {
    res.status(409).json({ error: 'Username already exists.' });
  }
});

router.patch('/users/:id', requireAuth, requireRoles(...LEADERSHIP_ROLES), (req, res) => {
  const targetId = Number(req.params.id);
  const db = getDb();
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as Record<string, unknown> | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (target.role === 'admin' && req.currentUser!.role !== 'admin') {
    res.status(403).json({ error: 'Only a System Administrator can modify or deactivate an administrator account.' });
    return;
  }

  const status = req.body?.status ? String(req.body.status) : String(target.status);
  const role = req.body?.role ? (String(req.body.role) as UserRole) : (target.role as UserRole);
  const formClass = req.body?.form_class !== undefined ? String(req.body.form_class) : String(target.form_class || '');
  const stream = req.body?.stream !== undefined ? String(req.body.stream) : String(target.stream || '');
  const newPassword = req.body?.new_password ? String(req.body.new_password) : '';

  if (!['active', 'pending', 'suspended', 'deactivated'].includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }
  if (!ROLES.includes(role)) {
    res.status(400).json({ error: 'Invalid role.' });
    return;
  }
  if (role === 'admin' && target.role !== 'admin' && req.currentUser!.role !== 'admin') {
    res.status(403).json({ error: 'Only a System Administrator can assign System Administrator privileges.' });
    return;
  }

  db.prepare('UPDATE users SET status = ?, role = ?, form_class = ?, stream = ? WHERE id = ?').run(
    status,
    role,
    formClass,
    stream,
    targetId
  );

  if (newPassword) {
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), targetId);
  }

  if (status === 'active' && role === 'parent') {
    db.prepare('UPDATE parent_student_links SET verified_by = ? WHERE parent_id = ? AND verified_by IS NULL').run(
      req.currentUser!.id,
      targetId
    );
  }

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'UPDATE_USER',
    entityType: 'users',
    entityId: targetId,
    details: `Updated user ${target.username}: status=${status}, role=${role}`,
    ipAddress: req.ip,
  });

  const updated = db
    .prepare('SELECT id, full_name, username, email, role, status, admission_no, staff_id, form_class, stream FROM users WHERE id = ?')
    .get(targetId);
  res.json({ user: updated });
});

router.get('/invitations', requireAuth, requireRoles(...LEADERSHIP_ROLES), (_req, res) => {
  const db = getDb();
  const codes = db.prepare('SELECT * FROM invitation_codes ORDER BY id DESC').all();
  res.json({ codes });
});

router.post('/invitations', requireAuth, requireRoles(...LEADERSHIP_ROLES), (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const targetRole = String(req.body?.target_role || 'teacher').trim() as UserRole;
  const maxUses = Math.max(1, Number(req.body?.max_uses || 10));

  if (!code || code.length < 6) {
    res.status(400).json({ error: 'Invitation code must be at least 6 characters.' });
    return;
  }
  if (!ROLES.includes(targetRole) || ['admin', 'principal', 'deputy_principal'].includes(targetRole)) {
    res.status(400).json({ error: 'Invalid target role for invitation code.' });
    return;
  }

  const db = getDb();
  try {
    const info = db
      .prepare('INSERT INTO invitation_codes (code, target_role, created_by, max_uses) VALUES (?, ?, ?, ?)')
      .run(code, targetRole, req.currentUser!.id, maxUses);

    logAudit({
      userId: req.currentUser!.id,
      actorName: req.currentUser!.full_name,
      actorRole: req.currentUser!.role,
      action: 'CREATE_INVITE_CODE',
      entityType: 'invitation_codes',
      entityId: Number(info.lastInsertRowid),
      details: `Created code ${code} for ${targetRole}`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      invitation: db.prepare('SELECT * FROM invitation_codes WHERE id = ?').get(Number(info.lastInsertRowid)),
    });
  } catch {
    res.status(409).json({ error: 'That invitation code already exists.' });
  }
});

router.patch('/invitations/:id', requireAuth, requireRoles(...LEADERSHIP_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const active = req.body?.active ? 1 : 0;
  const db = getDb();
  db.prepare('UPDATE invitation_codes SET active = ? WHERE id = ?').run(active, id);
  res.json({ ok: true });
});

router.get('/audit-logs', requireAuth, requireRoles(...LEADERSHIP_ROLES), (_req, res) => {
  const db = getDb();
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 120').all();
  res.json({ logs });
});

router.get('/backups', requireAuth, requireRoles('admin', 'principal'), (_req, res) => {
  const files = fs
    .readdirSync(BACKUPS_DIR)
    .filter((f) => f.endsWith('.db'))
    .map((filename) => {
      const st = fs.statSync(path.join(BACKUPS_DIR, filename));
      return { filename, sizeBytes: st.size, createdAt: st.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ backups: files });
});

router.post('/backups', requireAuth, requireRoles('admin', 'principal'), (req, res) => {
  const backup = createDatabaseBackup('admin');
  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'CREATE_BACKUP',
    entityType: 'database',
    details: `Created database backup ${backup.filename}`,
    ipAddress: req.ip,
  });
  res.status(201).json({ backup });
});

router.get('/backups/:filename', requireAuth, requireRoles('admin', 'principal'), (req, res) => {
  const clean = path.basename(String(req.params.filename));
  const resolved = path.resolve(BACKUPS_DIR, clean);
  if (!resolved.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Backup file not found.' });
    return;
  }
  res.download(resolved, clean);
});

router.post('/migrate-edumesh', requireAuth, requireRoles('admin'), dbUpload.single('database'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Please select an edumesh.db SQLite file to import.' });
    return;
  }
  const uploadedPath = path.resolve(req.file.path);
  try {
    const db = getDb();
    db.prepare("DELETE FROM schema_migrations WHERE version = 'edumesh_v1_import'").run();
    const result = migrateFromLegacyEduMesh(uploadedPath);
    logAudit({
      userId: req.currentUser!.id,
      actorName: req.currentUser!.full_name,
      actorRole: req.currentUser!.role,
      action: 'MIGRATE_EDUMESH',
      entityType: 'database',
      details: `Imported legacy EduMesh DB: ${JSON.stringify(result.summary)}`,
      ipAddress: req.ip,
    });
    res.json(result);
  } finally {
    if (fs.existsSync(uploadedPath)) fs.unlinkSync(uploadedPath);
  }
});

// System Errors & Security Alerts Monitoring (Admin only)
router.get('/system-alerts', requireAuth, requireRoles('admin'), (_req, res) => {
  const db = getDb();
  const alerts = db.prepare('SELECT * FROM system_alerts ORDER BY resolved ASC, id DESC LIMIT 100').all();
  res.json({ alerts });
});

router.patch('/system-alerts/:id/resolve', requireAuth, requireRoles('admin'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('UPDATE system_alerts SET resolved = 1 WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Login History
router.get('/login-history', requireAuth, requireRoles('admin', 'principal'), (_req, res) => {
  const db = getDb();
  const logins = db
    .prepare("SELECT * FROM audit_logs WHERE action IN ('LOGIN', 'LOGIN_FAILED', 'CLAIM_ADMIN') ORDER BY id DESC LIMIT 80")
    .all();
  res.json({ logins });
});

// Export Users & Audit Records CSV (Formula-Injection Neutralized)
function csvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

router.get('/export/users.csv', requireAuth, requireRoles('admin', 'principal'), (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, full_name, username, role, status, admission_no, staff_id, form_class, stream, last_login FROM users ORDER BY id ASC')
    .all() as Array<Record<string, unknown>>;
  const header = ['ID', 'Full Name', 'Username', 'Role', 'Status', 'Admission No', 'Staff ID', 'Class', 'Stream', 'Last Login'];
  const lines = [
    header.map(csvCell).join(','),
    ...rows.map((r) => [r.id, r.full_name, r.username, r.role, r.status, r.admission_no || '', r.staff_id || '', r.form_class || '', r.stream || '', r.last_login || ''].map(csvCell).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="brightstar-users.csv"');
  res.send(lines.join('\r\n'));
});

router.get('/export/audit-logs.csv', requireAuth, requireRoles('admin', 'principal'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT id, actor_name, actor_role, action, entity_type, details, ip_address, created_at FROM audit_logs ORDER BY id DESC LIMIT 500').all() as Array<Record<string, unknown>>;
  const header = ['ID', 'Actor', 'Role', 'Action', 'Entity', 'Details', 'IP', 'Timestamp'];
  const lines = [
    header.map(csvCell).join(','),
    ...rows.map((r) => [r.id, r.actor_name, r.actor_role, r.action, r.entity_type, r.details, r.ip_address, r.created_at].map(csvCell).join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="brightstar-audit-logs.csv"');
  res.send(lines.join('\r\n'));
});

// Parent-Student Account Linking (Admin / Principal)
router.get('/parent-links', requireAuth, requireRoles(...LEADERSHIP_ROLES), (_req, res) => {
  const db = getDb();
  const links = db
    .prepare(
      `SELECT l.*, p.full_name as parent_name, p.username as parent_username,
              s.full_name as student_name, s.admission_no, s.form_class
       FROM parent_student_links l
       JOIN users p ON p.id = l.parent_id
       JOIN users s ON s.id = l.student_id
       ORDER BY l.id DESC`
    )
    .all();
  res.json({ links });
});

router.post('/parent-links', requireAuth, requireRoles(...LEADERSHIP_ROLES), (req, res) => {
  const parentId = Number(req.body?.parent_id);
  const studentId = Number(req.body?.student_id);
  const relationship = String(req.body?.relationship || 'Parent / Guardian').trim();

  if (!parentId || !studentId) {
    res.status(400).json({ error: 'Parent and student must both be selected.' });
    return;
  }

  const db = getDb();
  const p = db.prepare("SELECT id, full_name FROM users WHERE id = ? AND role = 'parent'").get(parentId) as { id: number; full_name: string } | undefined;
  const s = db.prepare("SELECT id, full_name FROM users WHERE id = ? AND role = 'student'").get(studentId) as { id: number; full_name: string } | undefined;
  if (!p || !s) {
    res.status(404).json({ error: 'Valid parent and student accounts are required.' });
    return;
  }

  db.prepare(
    'INSERT OR IGNORE INTO parent_student_links (parent_id, student_id, relationship, verified_by) VALUES (?, ?, ?, ?)'
  ).run(parentId, studentId, relationship, req.currentUser!.id);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'LINK_PARENT_STUDENT',
    entityType: 'parent_student_links',
    details: `Linked parent ${p.full_name} to student ${s.full_name}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ ok: true });
});

router.delete('/parent-links/:id', requireAuth, requireRoles(...LEADERSHIP_ROLES), (req, res) => {
  const id = Number(req.params.id);
  getDb().prepare('DELETE FROM parent_student_links WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Departmental Reports & Principal Approvals
router.get('/department-reports', requireAuth, requireRoles(...STAFF_ROLES), (req, res) => {
  const db = getDb();
  const canSeeAll = LEADERSHIP_ROLES.includes(req.currentUser!.role);
  const reports = canSeeAll
    ? db
        .prepare(
          `SELECT r.*, u.full_name as submitted_by_name, rev.full_name as reviewed_by_name
           FROM department_reports r
           LEFT JOIN users u ON u.id = r.submitted_by
           LEFT JOIN users rev ON rev.id = r.reviewed_by
           ORDER BY r.id DESC`
        )
        .all()
    : db
        .prepare(
          `SELECT r.*, u.full_name as submitted_by_name, rev.full_name as reviewed_by_name
           FROM department_reports r
           LEFT JOIN users u ON u.id = r.submitted_by
           LEFT JOIN users rev ON rev.id = r.reviewed_by
           WHERE r.submitted_by = ?
           ORDER BY r.id DESC`
        )
        .all(req.currentUser!.id);

  res.json({ reports });
});

router.post('/department-reports', requireAuth, requireRoles(...STAFF_ROLES), (req, res) => {
  const department = String(req.body?.department || '').trim();
  const title = String(req.body?.title || '').trim();
  const term = String(req.body?.term || 'Term 1 2027').trim();
  const summary = String(req.body?.summary || '').trim();
  const recommendations = String(req.body?.recommendations || '').trim();

  if (!department || !title || !summary) {
    res.status(400).json({ error: 'Department, title, and report summary are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO department_reports (department, title, term, summary, recommendations, submitted_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(department, title, term, summary, recommendations, req.currentUser!.id);

  createNotification({
    targetRole: 'principal',
    title: `Department Report Submitted: ${department}`,
    body: `${title} submitted by ${req.currentUser!.full_name}.`,
    category: 'Department Report',
    linkTab: 'admin',
  });

  res.status(201).json({
    report: db.prepare('SELECT * FROM department_reports WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/department-reports/:id', requireAuth, requireRoles('admin', 'principal'), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  const principalNotes = String(req.body?.principal_notes || '').trim();

  if (!['approved', 'revision_requested', 'submitted'].includes(status)) {
    res.status(400).json({ error: 'Invalid approval status.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM department_reports WHERE id = ?').get(id) as
    | { id: number; submitted_by: number | null; title: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Department report not found.' });
    return;
  }

  db.prepare('UPDATE department_reports SET status = ?, principal_notes = ?, reviewed_by = ? WHERE id = ?').run(
    status,
    principalNotes,
    req.currentUser!.id,
    id
  );

  if (existing.submitted_by) {
    createNotification({
      userId: existing.submitted_by,
      title: `Report ${status === 'approved' ? 'Approved' : 'Updated'}: ${existing.title}`,
      body: principalNotes || `Reviewed by ${req.currentUser!.full_name}.`,
      category: 'Department Report',
      linkTab: 'dashboard',
    });
  }

  res.json({ ok: true });
});

export default router;
