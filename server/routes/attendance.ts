import { Router } from 'express';
import { ACADEMIC_STAFF_ROLES, HR_ROLES, LEADERSHIP_ROLES } from '../config.ts';
import { getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const date = String(req.query.date || '').trim();
  const personType = String(req.query.person_type || '').trim();
  const formClass = String(req.query.form_class || '').trim();

  let sql = `SELECT a.*, u.full_name, u.admission_no, u.staff_id, u.role as person_role,
                    rec.full_name as recorded_by_name, cor.full_name as corrected_by_name
             FROM attendance a
             JOIN users u ON u.id = a.person_id
             LEFT JOIN users rec ON rec.id = a.recorded_by
             LEFT JOIN users cor ON cor.id = a.corrected_by
             WHERE 1=1`;
  const params: (string | number)[] = [];

  // Students can ONLY view their own attendance records
  if (user.role === 'student') {
    sql += ' AND a.person_id = ?';
    params.push(user.id);
  } else {
    if (personType) {
      sql += ' AND a.person_type = ?';
      params.push(personType);
    }
    if (formClass) {
      sql += ' AND a.form_class = ?';
      params.push(formClass);
    }
  }

  if (date) {
    sql += ' AND a.date = ?';
    params.push(date);
  }

  sql += ' ORDER BY a.date DESC, u.full_name ASC LIMIT 250';
  const records = db.prepare(sql).all(...params);
  res.json({ records });
});

// Accessible roll-call roster for teachers, lab teachers, club patrons, HR, and leadership
router.get('/roster', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, ...HR_ROLES, 'lab_teacher', 'club_patron'), (req, res) => {
  const db = getDb();
  const user = req.currentUser!;

  let assignedClasses: string[] = [];
  if (user.role === 'teacher') {
    assignedClasses = (
      db.prepare('SELECT DISTINCT form_class FROM teacher_assignments WHERE teacher_id = ?').all(user.id) as Array<{
        form_class: string;
      }>
    ).map((r) => r.form_class);
  }

  const allStudents = db
    .prepare(
      `SELECT id, full_name, username, role, status, admission_no, staff_id, form_class, stream
       FROM users WHERE role = 'student' AND status = 'active'
       ORDER BY form_class ASC, full_name ASC`
    )
    .all() as Array<{ form_class: string } & Record<string, unknown>>;

  const students =
    assignedClasses.length > 0
      ? allStudents.filter((s) => assignedClasses.includes(s.form_class))
      : allStudents;

  const canManageStaff = LEADERSHIP_ROLES.includes(user.role) || user.role === 'hr_manager';
  const staff = canManageStaff
    ? db
        .prepare(
          `SELECT id, full_name, username, role, status, admission_no, staff_id, form_class, stream
           FROM users WHERE role NOT IN ('student', 'parent') AND status = 'active'
           ORDER BY full_name ASC`
        )
        .all()
    : [];

  res.json({ students, staff, assignedClasses });
});

// Bulk or single attendance recording in a transaction
router.post('/record', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, ...HR_ROLES, 'lab_teacher', 'club_patron'), (req, res) => {
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
  const date = String(req.body?.date || new Date().toISOString().slice(0, 10)).trim();
  const subjectName = String(req.body?.subject_name || 'Daily Roll Call').trim();

  if (!entries.length) {
    res.status(400).json({ error: 'Provide at least one attendance entry.' });
    return;
  }

  const db = getDb();
  const user = req.currentUser!;
  const canRecordStaff = LEADERSHIP_ROLES.includes(user.role) || user.role === 'hr_manager';

  let teacherAssignedClasses: string[] = [];
  if (user.role === 'teacher') {
    teacherAssignedClasses = (
      db.prepare('SELECT DISTINCT form_class FROM teacher_assignments WHERE teacher_id = ?').all(user.id) as Array<{
        form_class: string;
      }>
    ).map((r) => r.form_class);
  }

  db.exec('BEGIN');
  try {
    const stmt = db.prepare(
      `INSERT INTO attendance (person_id, person_type, date, status, form_class, subject_name, remarks, recorded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(person_id, date, subject_name) DO UPDATE SET
         status = excluded.status,
         remarks = excluded.remarks,
         corrected_by = excluded.recorded_by,
         correction_reason = 'Updated via roll call',
         updated_at = datetime('now')`
    );

    let count = 0;
    for (const entry of entries) {
      const personId = Number(entry.person_id);
      const status = String(entry.status || 'present');
      if (!personId || !['present', 'absent', 'late'].includes(status)) continue;

      const person = db.prepare('SELECT id, role, form_class FROM users WHERE id = ?').get(personId) as
        | { id: number; role: string; form_class: string }
        | undefined;
      if (!person) continue;

      if (person.role === 'student' && teacherAssignedClasses.length > 0 && !teacherAssignedClasses.includes(person.form_class)) {
        continue;
      }

      const personType = person.role === 'student' ? 'student' : person.role === 'teacher' ? 'teacher' : 'staff';
      if (personType !== 'student' && !canRecordStaff) {
        continue;
      }

      stmt.run(
        personId,
        personType,
        date,
        status,
        person.form_class || '',
        subjectName,
        String(entry.remarks || '').trim(),
        user.id
      );
      count++;
    }

    db.exec('COMMIT');
    logAudit({
      userId: user.id,
      actorName: user.full_name,
      actorRole: user.role,
      action: 'RECORD_ATTENDANCE',
      entityType: 'attendance',
      details: `Recorded ${count} entries for ${date} (${subjectName})`,
      ipAddress: req.ip,
    });
    res.status(201).json({ recorded: count, date, subject_name: subjectName });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to save attendance records.' });
  }
});

// Audited attendance correction
router.patch('/:id/correct', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, ...HR_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  const reason = String(req.body?.correction_reason || '').trim();
  const remarks = String(req.body?.remarks || '').trim();

  if (!['present', 'absent', 'late'].includes(status)) {
    res.status(400).json({ error: 'Status must be present, absent, or late.' });
    return;
  }
  if (reason.length < 3) {
    res.status(400).json({ error: 'Please provide a clear reason for this attendance correction.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM attendance WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Attendance record not found.' });
    return;
  }

  const canCorrectStaff = LEADERSHIP_ROLES.includes(req.currentUser!.role) || req.currentUser!.role === 'hr_manager';
  if (existing.person_type !== 'student' && !canCorrectStaff) {
    res.status(403).json({ error: 'Only Principal/Deputy/Admin/HR can correct staff attendance.' });
    return;
  }

  db.prepare(
    `UPDATE attendance
     SET status = ?, remarks = ?, corrected_by = ?, correction_reason = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(status, remarks || String(existing.remarks || ''), req.currentUser!.id, reason, id);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'CORRECT_ATTENDANCE',
    entityType: 'attendance',
    entityId: id,
    details: `Changed ${existing.status} -> ${status}. Reason: ${reason}`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

router.get('/reports', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const period = String(req.query.period || 'monthly'); // daily | weekly | monthly
  const personType = user.role === 'student' ? 'student' : String(req.query.person_type || 'student');

  let daysBack = 30;
  if (period === 'daily') daysBack = 1;
  if (period === 'weekly') daysBack = 7;

  const sinceDate = new Date(Date.now() - daysBack * 86400000).toISOString().slice(0, 10);

  if (user.role === 'student') {
    const summary = db
      .prepare(
        `SELECT status, COUNT(*) as count
         FROM attendance WHERE person_id = ? AND date >= ? GROUP BY status`
      )
      .all(user.id, sinceDate);
    res.json({ period, sinceDate, summary, byPerson: [] });
    return;
  }

  const summary = db
    .prepare(
      `SELECT status, COUNT(*) as count
       FROM attendance WHERE person_type = ? AND date >= ? GROUP BY status`
    )
    .all(personType, sinceDate);

  const byPerson = db
    .prepare(
      `SELECT u.id, u.full_name, u.admission_no, u.staff_id, u.form_class,
              SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present_count,
              SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late_count,
              SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_count,
              COUNT(a.id) as total_marked
       FROM users u
       LEFT JOIN attendance a ON a.person_id = u.id AND a.date >= ?
       WHERE u.status = 'active' AND ${personType === 'student' ? "u.role = 'student'" : "u.role != 'student'"}
       GROUP BY u.id
       ORDER BY u.full_name ASC`
    )
    .all(sinceDate);

  const dailyTrend = db
    .prepare(
      `SELECT date,
              SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present,
              SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late,
              SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent
       FROM attendance
       WHERE person_type = ? AND date >= ?
       GROUP BY date ORDER BY date ASC`
    )
    .all(personType, sinceDate);

  res.json({ period, sinceDate, summary, byPerson, dailyTrend });
});

export default router;
