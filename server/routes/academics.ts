import crypto from 'node:crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { ACADEMIC_STAFF_ROLES, computeKenyanGrade, LEADERSHIP_ROLES } from '../config.ts';
import { createNotification, getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import { uploadMiddleware } from '../security.ts';

const router = Router();

// Academic Terms & Years
router.get('/terms', requireAuth, (_req, res) => {
  const terms = getDb().prepare('SELECT * FROM academic_terms ORDER BY academic_year DESC, id ASC').all();
  res.json({ terms });
});

router.post('/terms', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const termName = String(req.body?.term_name || '').trim();
  const academicYear = Number(req.body?.academic_year || 2027);
  const startDate = String(req.body?.start_date || '').trim();
  const endDate = String(req.body?.end_date || '').trim();
  const isCurrent = req.body?.is_current ? 1 : 0;

  if (!termName || !startDate || !endDate) {
    res.status(400).json({ error: 'Term name, start date, and end date are required.' });
    return;
  }

  const db = getDb();
  try {
    db.exec('BEGIN');
    if (isCurrent) {
      db.prepare('UPDATE academic_terms SET is_current = 0').run();
      db.prepare("UPDATE school_settings SET current_term = ?, current_year = ?, updated_at = datetime('now') WHERE id = 1").run(
        termName,
        academicYear
      );
    }
    const info = db
      .prepare('INSERT INTO academic_terms (term_name, academic_year, start_date, end_date, is_current) VALUES (?, ?, ?, ?, ?)')
      .run(termName, academicYear, startDate, endDate, isCurrent);
    db.exec('COMMIT');
    res.status(201).json({ term: db.prepare('SELECT * FROM academic_terms WHERE id = ?').get(Number(info.lastInsertRowid)) });
  } catch {
    db.exec('ROLLBACK');
    res.status(409).json({ error: 'That academic term already exists for the selected year.' });
  }
});

router.patch('/terms/:id/activate', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const term = db.prepare('SELECT * FROM academic_terms WHERE id = ?').get(id) as
    | { id: number; term_name: string; academic_year: number }
    | undefined;
  if (!term) {
    res.status(404).json({ error: 'Term not found.' });
    return;
  }
  db.exec('BEGIN');
  db.prepare('UPDATE academic_terms SET is_current = 0').run();
  db.prepare('UPDATE academic_terms SET is_current = 1 WHERE id = ?').run(id);
  db.prepare("UPDATE school_settings SET current_term = ?, current_year = ?, updated_at = datetime('now') WHERE id = 1").run(
    term.term_name,
    term.academic_year
  );
  db.exec('COMMIT');
  res.json({ ok: true });
});

// Classes & Streams
router.get('/classes', requireAuth, (_req, res) => {
  const classes = getDb()
    .prepare(
      `SELECT c.*, u.full_name as class_teacher_name
       FROM school_classes c LEFT JOIN users u ON u.id = c.class_teacher_id
       ORDER BY c.form_class ASC, c.stream ASC`
    )
    .all();
  res.json({ classes });
});

router.post('/classes', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const formClass = String(req.body?.form_class || '').trim();
  const stream = String(req.body?.stream || '').trim();
  const classTeacherId = req.body?.class_teacher_id ? Number(req.body.class_teacher_id) : null;
  const capacity = Math.max(10, Number(req.body?.capacity || 45));

  if (!formClass || !stream) {
    res.status(400).json({ error: 'Form class and stream are required.' });
    return;
  }

  const db = getDb();
  try {
    const info = db
      .prepare('INSERT INTO school_classes (form_class, stream, class_teacher_id, capacity) VALUES (?, ?, ?, ?)')
      .run(formClass, stream, classTeacherId, capacity);
    res.status(201).json({
      schoolClass: db.prepare('SELECT * FROM school_classes WHERE id = ?').get(Number(info.lastInsertRowid)),
    });
  } catch {
    res.status(409).json({ error: 'That class and stream combination already exists.' });
  }
});

// Subjects & Timetable
router.get('/subjects', requireAuth, (_req, res) => {
  const db = getDb();
  const subjects = db
    .prepare(
      `SELECT s.*, u.full_name as teacher_name
       FROM subjects s LEFT JOIN users u ON u.id = s.teacher_id
       ORDER BY s.name ASC`
    )
    .all();
  res.json({ subjects });
});

router.post('/subjects', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const name = String(req.body?.name || '').trim();
  const department = String(req.body?.department || 'Sciences').trim();
  const teacherId = req.body?.teacher_id ? Number(req.body.teacher_id) : null;
  const description = String(req.body?.description || '').trim();

  if (!code || !name) {
    res.status(400).json({ error: 'Subject code and name are required.' });
    return;
  }

  const db = getDb();
  try {
    const info = db
      .prepare('INSERT INTO subjects (code, name, department, teacher_id, description) VALUES (?, ?, ?, ?, ?)')
      .run(code, name, department, teacherId, description);
    res.status(201).json({ subject: db.prepare('SELECT * FROM subjects WHERE id = ?').get(Number(info.lastInsertRowid)) });
  } catch {
    res.status(409).json({ error: 'A subject with that code already exists.' });
  }
});

router.patch('/subjects/:id', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const id = Number(req.params.id);
  const teacherId = req.body?.teacher_id ? Number(req.body.teacher_id) : null;
  const department = req.body?.department ? String(req.body.department).trim() : null;
  const db = getDb();
  const existing = db.prepare('SELECT department FROM subjects WHERE id = ?').get(id) as { department: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Subject not found.' });
    return;
  }
  db.prepare('UPDATE subjects SET teacher_id = ?, department = ? WHERE id = ?').run(
    teacherId,
    department || existing.department,
    id
  );
  res.json({ ok: true });
});

// Teacher Class & Subject Allocations (Academic Dept / Leadership)
router.get('/teacher-assignments', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES), (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const rows =
    user.role === 'teacher'
      ? db
          .prepare(
            `SELECT a.*, u.full_name as teacher_name, u.staff_id
             FROM teacher_assignments a JOIN users u ON u.id = a.teacher_id
             WHERE a.teacher_id = ?
             ORDER BY a.form_class ASC, a.subject_name ASC`
          )
          .all(user.id)
      : db
          .prepare(
            `SELECT a.*, u.full_name as teacher_name, u.staff_id
             FROM teacher_assignments a JOIN users u ON u.id = a.teacher_id
             ORDER BY u.full_name ASC, a.form_class ASC`
          )
          .all();

  const teachers = db
    .prepare("SELECT id, full_name, staff_id, role FROM users WHERE role IN ('teacher', 'lab_teacher', 'academic_dept') AND status = 'active' ORDER BY full_name ASC")
    .all();

  res.json({ assignments: rows, teachers });
});

router.get('/my-assignments', requireAuth, (req, res) => {
  const rows = getDb()
    .prepare('SELECT * FROM teacher_assignments WHERE teacher_id = ? ORDER BY form_class ASC, subject_name ASC')
    .all(req.currentUser!.id);
  res.json({ assignments: rows });
});

router.post('/teacher-assignments', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const teacherId = Number(req.body?.teacher_id);
  const subjectName = String(req.body?.subject_name || '').trim();
  const formClass = String(req.body?.form_class || '').trim();
  const stream = String(req.body?.stream || 'All').trim();

  if (!teacherId || !subjectName || !formClass) {
    res.status(400).json({ error: 'Teacher, subject, and class are required.' });
    return;
  }

  const db = getDb();
  const subjectRow = db.prepare('SELECT id FROM subjects WHERE name = ?').get(subjectName) as { id: number } | undefined;
  try {
    const info = db
      .prepare(
        'INSERT INTO teacher_assignments (teacher_id, subject_id, subject_name, form_class, stream) VALUES (?, ?, ?, ?, ?)'
      )
      .run(teacherId, subjectRow?.id ?? null, subjectName, formClass, stream);

    createNotification({
      userId: teacherId,
      title: `Class Allocation Updated: ${subjectName}`,
      body: `You have been assigned to teach ${subjectName} in ${formClass} (${stream}).`,
      category: 'Academics',
      linkTab: 'academics',
    });

    res.status(201).json({
      assignment: db.prepare('SELECT * FROM teacher_assignments WHERE id = ?').get(Number(info.lastInsertRowid)),
    });
  } catch {
    res.status(409).json({ error: 'This teacher is already assigned to that class and subject.' });
  }
});

router.delete('/teacher-assignments/:id', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  getDb().prepare('DELETE FROM teacher_assignments WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

router.get('/timetables', requireAuth, (req, res) => {
  const db = getDb();
  const formClass = String(req.query.form_class || '').trim();
  const user = req.currentUser!;

  let sql = 'SELECT * FROM timetables WHERE 1=1';
  const params: string[] = [];

  if (user.role === 'student' && user.form_class) {
    sql += ' AND form_class = ?';
    params.push(user.form_class);
  } else if (formClass) {
    sql += ' AND form_class = ?';
    params.push(formClass);
  }

  sql += ' ORDER BY form_class, day_of_week, period_time';
  res.json({ timetables: db.prepare(sql).all(...params) });
});

router.post('/timetables', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const formClass = String(req.body?.form_class || '').trim();
  const dayOfWeek = String(req.body?.day_of_week || '').trim();
  const periodTime = String(req.body?.period_time || '').trim();
  const subjectName = String(req.body?.subject_name || '').trim();
  const teacherName = String(req.body?.teacher_name || req.currentUser!.full_name).trim();
  const room = String(req.body?.room || '').trim();

  if (!formClass || !dayOfWeek || !periodTime || !subjectName || !room) {
    res.status(400).json({ error: 'All timetable fields are required.' });
    return;
  }

  const db = getDb();

  // Timetable clash detection across class, room, and teacher
  const clash = db
    .prepare(
      `SELECT form_class, room, teacher_name, subject_name
       FROM timetables
       WHERE day_of_week = ? AND period_time = ?
         AND (form_class = ? OR LOWER(room) = LOWER(?) OR LOWER(teacher_name) = LOWER(?))
       LIMIT 1`
    )
    .get(dayOfWeek, periodTime, formClass, room, teacherName) as
    | { form_class: string; room: string; teacher_name: string; subject_name: string }
    | undefined;

  if (clash) {
    const reasons: string[] = [];
    if (clash.form_class === formClass) reasons.push(`${formClass} already has ${clash.subject_name}`);
    if (clash.room.toLowerCase() === room.toLowerCase()) reasons.push(`room ${clash.room} is occupied`);
    if (clash.teacher_name.toLowerCase() === teacherName.toLowerCase()) reasons.push(`${clash.teacher_name} is already teaching`);
    res.status(409).json({
      error: `Timetable conflict on ${dayOfWeek} (${periodTime}): ${reasons.join(' and ')}.`,
    });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO timetables (form_class, day_of_week, period_time, subject_name, teacher_name, room)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(formClass, dayOfWeek, periodTime, subjectName, teacherName, room);

  createNotification({
    targetRole: 'student',
    title: `Timetable Updated: ${formClass}`,
    body: `${dayOfWeek} ${periodTime} — ${subjectName} (${room})`,
    category: 'Timetable',
    linkTab: 'academics',
  });

  res.status(201).json({
    entry: db.prepare('SELECT * FROM timetables WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

// Lesson Plans (Pending / Completed)
router.get('/lesson-plans', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, 'lab_teacher'), (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const plans =
    user.role === 'teacher' || user.role === 'lab_teacher'
      ? db
          .prepare(
            `SELECT p.*, u.full_name as teacher_name
             FROM lesson_plans p JOIN users u ON u.id = p.teacher_id
             WHERE p.teacher_id = ? ORDER BY p.lesson_date DESC, p.id DESC`
          )
          .all(user.id)
      : db
          .prepare(
            `SELECT p.*, u.full_name as teacher_name
             FROM lesson_plans p JOIN users u ON u.id = p.teacher_id
             ORDER BY p.lesson_date DESC, p.id DESC LIMIT 120`
          )
          .all();
  res.json({ plans });
});

router.post('/lesson-plans', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, 'lab_teacher'), (req, res) => {
  const subject = String(req.body?.subject || '').trim();
  const formClass = String(req.body?.form_class || '').trim();
  const topic = String(req.body?.topic || '').trim();
  const objectives = String(req.body?.objectives || '').trim();
  const activities = String(req.body?.activities || '').trim();
  const resources = String(req.body?.resources || '').trim();
  const lessonDate = String(req.body?.lesson_date || new Date().toISOString().slice(0, 10)).trim();

  if (!subject || !formClass || !topic || !objectives) {
    res.status(400).json({ error: 'Subject, class, topic, and learning objectives are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO lesson_plans (teacher_id, subject, form_class, topic, objectives, activities, resources, lesson_date, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
    )
    .run(req.currentUser!.id, subject, formClass, topic, objectives, activities, resources, lessonDate);

  res.status(201).json({
    plan: db.prepare('SELECT * FROM lesson_plans WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/lesson-plans/:id', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, 'lab_teacher'), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  if (!['pending', 'completed'].includes(status)) {
    res.status(400).json({ error: 'Status must be pending or completed.' });
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT teacher_id FROM lesson_plans WHERE id = ?').get(id) as
    | { teacher_id: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Lesson plan not found.' });
    return;
  }
  if (
    existing.teacher_id !== req.currentUser!.id &&
    !LEADERSHIP_ROLES.includes(req.currentUser!.role) &&
    req.currentUser!.role !== 'academic_dept'
  ) {
    res.status(403).json({ error: 'Teachers can only update their own lesson plans.' });
    return;
  }
  db.prepare('UPDATE lesson_plans SET status = ? WHERE id = ?').run(status, id);
  res.json({ ok: true, status });
});

// Lesson Reports
router.get('/lesson-reports', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES), (_req, res) => {
  const db = getDb();
  res.json({ reports: db.prepare('SELECT * FROM lesson_reports ORDER BY id DESC LIMIT 100').all() });
});

router.post('/lesson-reports', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, 'lab_teacher'), (req, res) => {
  const subject = String(req.body?.subject || '').trim();
  const formClass = String(req.body?.form_class || '').trim();
  const topic = String(req.body?.topic || '').trim();
  const objectivesMet = String(req.body?.objectives_met || 'Fully Achieved').trim();
  const attendanceCount = Number(req.body?.attendance_count || 0);
  const remarks = String(req.body?.remarks || '').trim();
  const reportDate = String(req.body?.report_date || new Date().toISOString().slice(0, 10)).trim();

  if (!subject || !formClass || !topic) {
    res.status(400).json({ error: 'Subject, class, and topic are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO lesson_reports (teacher_id, teacher_name, subject, form_class, topic, objectives_met, attendance_count, remarks, report_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(req.currentUser!.id, req.currentUser!.full_name, subject, formClass, topic, objectivesMet, attendanceCount, remarks, reportDate);

  res.status(201).json({
    report: db.prepare('SELECT * FROM lesson_reports WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

// Academic Department: Team 1, Team 2, Team 3, Termly & Annual Exam Sessions
router.get('/exams', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  let sql = 'SELECT * FROM exam_sessions WHERE 1=1';
  const params: string[] = [];
  if (user.role === 'student') {
    sql += ' AND published = 1';
    if (user.form_class) {
      sql += ' AND form_class = ?';
      params.push(user.form_class);
    }
  }
  sql += ' ORDER BY exam_date DESC, id DESC';
  res.json({ sessions: db.prepare(sql).all(...params) });
});

router.post('/exams', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const examType = String(req.body?.exam_type || 'Team 1').trim();
  const term = String(req.body?.term || 'Term 1').trim();
  const academicYear = Number(req.body?.academic_year || 2027);
  const formClass = String(req.body?.form_class || 'Form 2').trim();
  const examDate = String(req.body?.exam_date || new Date().toISOString().slice(0, 10)).trim();
  const published = req.body?.published ? 1 : 0;

  if (!title || !['Team 1', 'Team 2', 'Team 3', 'Termly', 'Annual'].includes(examType)) {
    res.status(400).json({ error: 'Valid exam title and type (Team 1/2/3, Termly, Annual) required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO exam_sessions (title, exam_type, term, academic_year, form_class, exam_date, published, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(title, examType, term, academicYear, formClass, examDate, published, req.currentUser!.id);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'CREATE_EXAM_SESSION',
    entityType: 'exam_sessions',
    entityId: Number(info.lastInsertRowid),
    details: `${title} (${examType}, ${formClass})`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    session: db.prepare('SELECT * FROM exam_sessions WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/exams/:id/publish', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const id = Number(req.params.id);
  const published = req.body?.published ? 1 : 0;
  const db = getDb();
  const session = db.prepare('SELECT title, form_class FROM exam_sessions WHERE id = ?').get(id) as
    | { title: string; form_class: string }
    | undefined;
  db.prepare('UPDATE exam_sessions SET published = ? WHERE id = ?').run(published, id);
  if (published && session) {
    createNotification({
      targetRole: 'student',
      title: `Exam Results Published: ${session.title}`,
      body: `Report cards for ${session.form_class} are now available.`,
      category: 'Examination',
      linkTab: 'academics',
    });
    createNotification({
      targetRole: 'parent',
      title: `Exam Results Published: ${session.title}`,
      body: `Check your student's updated report card for ${session.form_class}.`,
      category: 'Examination',
      linkTab: 'parent',
    });
  }
  res.json({ ok: true, published });
});

router.get('/exams/:sessionId/marks', requireAuth, (req, res) => {
  const sessionId = Number(req.params.sessionId);
  const db = getDb();
  const user = req.currentUser!;

  const sessionRow = db.prepare('SELECT * FROM exam_sessions WHERE id = ?').get(sessionId) as
    | { id: number; published: number }
    | undefined;
  if (!sessionRow) {
    res.status(404).json({ error: 'Exam session not found.' });
    return;
  }

  if (user.role === 'student') {
    if (!sessionRow.published) {
      res.status(403).json({ error: 'Exam results are not yet published.' });
      return;
    }
    const marks = db
      .prepare('SELECT * FROM exam_marks WHERE session_id = ? AND student_id = ? ORDER BY subject_name')
      .all(sessionId, user.id);
    res.json({ session: sessionRow, marks });
    return;
  }

  const marks = db
    .prepare(
      `SELECT m.*, u.full_name as student_name, u.admission_no, u.form_class, u.stream
       FROM exam_marks m
       JOIN users u ON u.id = m.student_id
       WHERE m.session_id = ?
       ORDER BY u.full_name ASC, m.subject_name ASC`
    )
    .all(sessionId);
  res.json({ session: sessionRow, marks });
});

router.post('/exams/:sessionId/marks', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES), (req, res) => {
  const sessionId = Number(req.params.sessionId);
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : [req.body];
  const db = getDb();
  const user = req.currentUser!;

  const sessionRow = db.prepare('SELECT id, form_class FROM exam_sessions WHERE id = ?').get(sessionId) as
    | { id: number; form_class: string }
    | undefined;
  if (!sessionRow) {
    res.status(404).json({ error: 'Exam session not found.' });
    return;
  }

  // Enforce assigned subject/class scoping for teachers with configured allocations
  let assignedSubjects: string[] = [];
  let assignedClasses: string[] = [];
  if (user.role === 'teacher') {
    const allocs = db
      .prepare('SELECT subject_name, form_class FROM teacher_assignments WHERE teacher_id = ?')
      .all(user.id) as Array<{ subject_name: string; form_class: string }>;
    if (allocs.length > 0) {
      assignedSubjects = allocs.map((a) => a.subject_name.toLowerCase());
      assignedClasses = allocs.map((a) => a.form_class);
      if (!assignedClasses.includes(sessionRow.form_class)) {
        res.status(403).json({
          error: `You are only assigned to enter marks for ${[...new Set(assignedClasses)].join(', ')}.`,
        });
        return;
      }
    }
  }

  db.exec('BEGIN');
  try {
    const stmt = db.prepare(
      `INSERT INTO exam_marks (session_id, student_id, subject_name, score, grade, points, remarks, entered_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id, student_id, subject_name) DO UPDATE SET
         score = excluded.score,
         grade = excluded.grade,
         points = excluded.points,
         remarks = excluded.remarks,
         entered_by = excluded.entered_by,
         updated_at = datetime('now')`
    );

    let saved = 0;
    for (const item of entries) {
      const studentId = Number(item?.student_id);
      const subjectName = String(item?.subject_name || '').trim();
      const score = Number(item?.score);
      if (!studentId || !subjectName || Number.isNaN(score) || score < 0 || score > 100) continue;
      if (assignedSubjects.length > 0 && !assignedSubjects.includes(subjectName.toLowerCase())) {
        db.exec('ROLLBACK');
        res.status(403).json({
          error: `You are not allocated to enter marks for ${subjectName}.`,
        });
        return;
      }
      const { grade, points, remarks } = computeKenyanGrade(score);
      stmt.run(sessionId, studentId, subjectName, score, grade, points, remarks, user.id);
      saved++;
    }
    db.exec('COMMIT');

    logAudit({
      userId: user.id,
      actorName: user.full_name,
      actorRole: user.role,
      action: 'ENTER_EXAM_MARKS',
      entityType: 'exam_marks',
      entityId: sessionId,
      details: `Saved ${saved} exam mark entries`,
      ipAddress: req.ip,
    });
    res.status(201).json({ saved });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to save exam marks.' });
  }
});

// Report Card & Academic History for a Student (strictly scoped)
router.get('/report-card/:studentId', requireAuth, (req, res) => {
  const requestedStudentId = Number(req.params.studentId);
  const user = req.currentUser!;

  if (user.role === 'student' && user.id !== requestedStudentId) {
    res.status(403).json({ error: 'Students may only access their own private academic report cards.' });
    return;
  }
  if (user.role !== 'student' && !ACADEMIC_STAFF_ROLES.includes(user.role)) {
    res.status(403).json({ error: 'You do not have permission to view student academic report cards.' });
    return;
  }

  const db = getDb();
  const student = db
    .prepare(
      `SELECT id, full_name, username, admission_no, form_class, stream
       FROM users WHERE id = ? AND role = 'student'`
    )
    .get(requestedStudentId) as Record<string, unknown> | undefined;

  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const marks = db
    .prepare(
      `SELECT m.*, s.title as session_title, s.exam_type, s.term, s.academic_year, s.exam_date
       FROM exam_marks m
       JOIN exam_sessions s ON s.id = m.session_id
       WHERE m.student_id = ? ${user.role === 'student' ? 'AND s.published = 1' : ''}
       ORDER BY s.exam_date DESC, m.subject_name ASC`
    )
    .all(requestedStudentId) as Array<{
      session_id: number;
      session_title: string;
      exam_type: string;
      term: string;
      academic_year: number;
      subject_name: string;
      score: number;
      grade: string;
      points: number;
      remarks: string;
    }>;

  const grouped: Record<
    number,
    {
      session_id: number;
      session_title: string;
      exam_type: string;
      term: string;
      academic_year: number;
      subjects: typeof marks;
      total: number;
      average: number;
      mean_grade: string;
      mean_points: number;
    }
  > = {};

  for (const m of marks) {
    if (!grouped[m.session_id]) {
      grouped[m.session_id] = {
        session_id: m.session_id,
        session_title: m.session_title,
        exam_type: m.exam_type,
        term: m.term,
        academic_year: m.academic_year,
        subjects: [],
        total: 0,
        average: 0,
        mean_grade: 'E',
        mean_points: 1,
      };
    }
    grouped[m.session_id].subjects.push(m);
    grouped[m.session_id].total += m.score;
  }

  const reportCards = Object.values(grouped).map((card) => {
    const avg = card.subjects.length ? Number((card.total / card.subjects.length).toFixed(1)) : 0;
    const mean = computeKenyanGrade(avg);
    return {
      ...card,
      total: Number(card.total.toFixed(1)),
      average: avg,
      mean_grade: mean.grade,
      mean_points: mean.points,
    };
  });

  const quizAttempts = db
    .prepare(
      `SELECT a.*, q.title, q.subject FROM attempts a
       JOIN quizzes q ON q.id = a.quiz_id
       WHERE a.student_id = ? ORDER BY a.id DESC`
    )
    .all(requestedStudentId);

  const certificates = db
    .prepare('SELECT * FROM certificates WHERE student_id = ? AND revoked = 0 ORDER BY id DESC')
    .all(requestedStudentId);

  res.json({ student, reportCards, quizAttempts, certificates });
});

// Quizzes (migrated + enhanced from EduMesh)
router.get('/quizzes', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const quizzes = db
    .prepare(
      `SELECT q.*, (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) as question_count
       FROM quizzes q ORDER BY q.id DESC`
    )
    .all();

  const myAttempts = db
    .prepare(
      `SELECT quiz_id, MAX(score) as best_score, total, COUNT(*) as attempts_count
       FROM attempts WHERE student_id = ? GROUP BY quiz_id`
    )
    .all(user.id);

  res.json({ quizzes, myAttempts });
});

router.get('/quizzes/:id', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const quiz = db.prepare('SELECT * FROM quizzes WHERE id = ?').get(id);
  if (!quiz) {
    res.status(404).json({ error: 'Quiz not found.' });
    return;
  }
  const hideAnswers = req.currentUser!.role === 'student';
  const questions = db
    .prepare(
      `SELECT id, quiz_id, text, a, b, c, d ${hideAnswers ? '' : ', answer'}
       FROM questions WHERE quiz_id = ? ORDER BY id ASC`
    )
    .all(id);
  res.json({ quiz, questions });
});

router.post('/quizzes', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const subject = String(req.body?.subject || '').trim();
  const formClass = String(req.body?.form_class || 'Form 2').trim();
  const topic = String(req.body?.topic || title).trim();
  const questions = Array.isArray(req.body?.questions) ? req.body.questions : [];

  if (!title || !subject || !questions.length) {
    res.status(400).json({ error: 'Quiz title, subject, and at least one question are required.' });
    return;
  }

  const db = getDb();
  db.exec('BEGIN');
  try {
    const qzInfo = db
      .prepare('INSERT INTO quizzes (title, subject, form_class, topic, teacher_id) VALUES (?, ?, ?, ?, ?)')
      .run(title, subject, formClass, topic, req.currentUser!.id);
    const quizId = Number(qzInfo.lastInsertRowid);
    const qStmt = db.prepare(
      'INSERT INTO questions (quiz_id, text, a, b, c, d, answer) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const q of questions) {
      if (!q?.text || !q?.a || !q?.b || !q?.c || !q?.d) continue;
      const ans = ['a', 'b', 'c', 'd'].includes(String(q.answer)) ? String(q.answer) : 'a';
      qStmt.run(quizId, String(q.text).trim(), String(q.a), String(q.b), String(q.c), String(q.d), ans);
    }
    db.exec('COMMIT');
    res.status(201).json({ quiz: db.prepare('SELECT * FROM quizzes WHERE id = ?').get(quizId) });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to create quiz.' });
  }
});

router.post('/quizzes/:id/attempt', requireAuth, (req, res) => {
  const quizId = Number(req.params.id);
  const answers = (req.body?.answers || {}) as Record<string, string>;
  const db = getDb();

  const qs = db.prepare('SELECT * FROM questions WHERE quiz_id = ?').all(quizId) as Array<{
    id: number;
    text: string;
    a: string;
    b: string;
    c: string;
    d: string;
    answer: string;
  }>;
  if (!qs.length) {
    res.status(404).json({ error: 'Quiz not found or has no questions.' });
    return;
  }

  let score = 0;
  const breakdown = qs.map((q) => {
    const chosen = String(answers[String(q.id)] || '');
    const correct = chosen === q.answer;
    if (correct) score++;
    return {
      question_id: q.id,
      text: q.text,
      chosen,
      correct_answer: q.answer,
      is_correct: correct,
    };
  });

  db.prepare(
    'INSERT INTO attempts (quiz_id, student_id, score, total, answers_json) VALUES (?, ?, ?, ?, ?)'
  ).run(quizId, req.currentUser!.id, score, qs.length, JSON.stringify(answers));

  res.status(201).json({ score, total: qs.length, percentage: Math.round((score / qs.length) * 100), breakdown });
});

// Assignments & Submissions
router.get('/assignments', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const items = db
    .prepare(
      `SELECT a.*, u.full_name as teacher_name
       FROM assignments a LEFT JOIN users u ON u.id = a.teacher_id
       ORDER BY a.id DESC`
    )
    .all();

  let submissions: unknown[] = [];
  if (user.role === 'student') {
    submissions = db.prepare('SELECT * FROM submissions WHERE student_id = ?').all(user.id);
  } else {
    submissions = db
      .prepare(
        `SELECT s.*, u.full_name as student_name, u.admission_no, u.form_class
         FROM submissions s JOIN users u ON u.id = s.student_id
         ORDER BY s.id DESC`
      )
      .all();
  }
  res.json({ assignments: items, submissions });
});

router.post('/assignments', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const subject = String(req.body?.subject || '').trim();
  const formClass = String(req.body?.form_class || 'Form 2').trim();
  const instructions = String(req.body?.instructions || '').trim();
  const dueDate = String(req.body?.due_date || '').trim();

  if (!title || !subject || !instructions || !dueDate) {
    res.status(400).json({ error: 'All assignment fields are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      'INSERT INTO assignments (title, subject, form_class, instructions, due_date, teacher_id) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(title, subject, formClass, instructions, dueDate, req.currentUser!.id);

  // Automatic assignment notification in announcements & personal notifications
  db.prepare(
    `INSERT INTO announcements (title, body, category, target_role, author_id, author_name, author_role)
     VALUES (?, ?, 'Assignment', 'student', ?, ?, ?)`
  ).run(
    `New Assignment: ${title} (${subject})`,
    `Due ${dueDate} for ${formClass}. ${instructions.slice(0, 140)}`,
    req.currentUser!.id,
    req.currentUser!.full_name,
    req.currentUser!.role
  );

  createNotification({
    targetRole: 'student',
    title: `New Assignment: ${title} (${subject})`,
    body: `Due ${dueDate} for ${formClass}.`,
    category: 'Assignment',
    linkTab: 'academics',
  });

  res.status(201).json({
    assignment: db.prepare('SELECT * FROM assignments WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.post('/assignments/:id/submit', requireAuth, uploadMiddleware.single('file'), (req, res) => {
  const assignmentId = Number(req.params.id);
  const text = String(req.body?.text || '').trim();
  const filePath = req.file ? `/uploads/${req.file.filename}` : '';
  const db = getDb();

  if (!text && !filePath) {
    res.status(400).json({ error: 'Enter written work or upload a file.' });
    return;
  }

  db.prepare('DELETE FROM submissions WHERE assignment_id = ? AND student_id = ? AND grade IS NULL').run(
    assignmentId,
    req.currentUser!.id
  );
  const info = db
    .prepare('INSERT INTO submissions (assignment_id, student_id, text, file_path) VALUES (?, ?, ?, ?)')
    .run(assignmentId, req.currentUser!.id, text, filePath);

  res.status(201).json({
    submission: db.prepare('SELECT * FROM submissions WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/submissions/:id/grade', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const grade = String(req.body?.grade || '').trim();
  const feedback = String(req.body?.feedback || '').trim();
  if (!grade) {
    res.status(400).json({ error: 'Grade is required.' });
    return;
  }
  const db = getDb();
  db.prepare('UPDATE submissions SET grade = ?, feedback = ?, graded_by = ? WHERE id = ?').run(
    grade,
    feedback,
    req.currentUser!.id,
    id
  );
  res.json({ ok: true });
});

// Certificates with unique numbers & QR verification codes
router.get('/certificates', requireAuth, async (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  let rows: Array<Record<string, unknown>> = [];

  if (user.role === 'student') {
    rows = db
      .prepare(
        `SELECT c.*, u.full_name as student_name, u.admission_no, u.form_class
         FROM certificates c JOIN users u ON u.id = c.student_id
         WHERE c.student_id = ? AND c.revoked = 0 ORDER BY c.id DESC`
      )
      .all(user.id) as Array<Record<string, unknown>>;
  } else {
    rows = db
      .prepare(
        `SELECT c.*, u.full_name as student_name, u.admission_no, u.form_class
         FROM certificates c JOIN users u ON u.id = c.student_id
         ORDER BY c.id DESC`
      )
      .all() as Array<Record<string, unknown>>;
  }

  const enriched = await Promise.all(
    rows.map(async (cert) => {
      const verifyPayload = `SOMALINK2027|${cert.cert_number}|${cert.verification_code}`;
      const qrDataUrl = await QRCode.toDataURL(verifyPayload, { width: 160, margin: 1 });
      return { ...cert, qrDataUrl };
    })
  );

  res.json({ certificates: enriched });
});

router.post(
  '/certificates',
  requireAuth,
  requireRoles(...LEADERSHIP_ROLES, 'academic_dept', 'club_patron', 'lab_teacher'),
  async (req, res) => {
    const studentId = Number(req.body?.student_id);
    const title = String(req.body?.title || '').trim();
    const category = String(req.body?.category || 'Academic Excellence').trim();
    const description = String(req.body?.description || '').trim();

    if (!studentId || !title || !description) {
      res.status(400).json({ error: 'Student, certificate title, and description are required.' });
      return;
    }

    const db = getDb();
    const student = db
      .prepare("SELECT id, full_name FROM users WHERE id = ? AND role = 'student'")
      .get(studentId) as { id: number; full_name: string } | undefined;
    if (!student) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const countRow = db.prepare('SELECT COUNT(*) as c FROM certificates').get() as { c: number };
    const certNumber = `BSS-CERT-2027-${String(countRow.c + 1).padStart(4, '0')}`;
    const verificationCode = `BSS27V-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const info = db
      .prepare(
        `INSERT INTO certificates (cert_number, verification_code, student_id, title, category, description, issued_by, issued_by_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        certNumber,
        verificationCode,
        studentId,
        title,
        category,
        description,
        req.currentUser!.id,
        req.currentUser!.full_name
      );

    logAudit({
      userId: req.currentUser!.id,
      actorName: req.currentUser!.full_name,
      actorRole: req.currentUser!.role,
      action: 'ISSUE_CERTIFICATE',
      entityType: 'certificates',
      entityId: Number(info.lastInsertRowid),
      details: `Issued ${certNumber} to ${student.full_name}`,
      ipAddress: req.ip,
    });

    const cert = db
      .prepare(
        `SELECT c.*, u.full_name as student_name, u.admission_no, u.form_class
         FROM certificates c JOIN users u ON u.id = c.student_id WHERE c.id = ?`
      )
      .get(Number(info.lastInsertRowid)) as Record<string, unknown>;
    const qrDataUrl = await QRCode.toDataURL(`SOMALINK2027|${certNumber}|${verificationCode}`, {
      width: 160,
      margin: 1,
    });

    res.status(201).json({ certificate: { ...cert, qrDataUrl } });
  }
);

router.patch('/certificates/:id/revoke', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('UPDATE certificates SET revoked = 1 WHERE id = ?').run(id);
  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'REVOKE_CERTIFICATE',
    entityType: 'certificates',
    entityId: id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

// Public verification endpoint for QR / certificate code lookup
router.get('/verify/:code', (req, res) => {
  const raw = String(req.params.code || '').trim();
  const code = raw.includes('|') ? raw.split('|').pop()!.trim() : raw;
  const db = getDb();
  const cert = db
    .prepare(
      `SELECT c.cert_number, c.verification_code, c.title, c.category, c.description, c.issued_by_name, c.issued_at, c.revoked,
              u.full_name as student_name, u.admission_no, u.form_class,
              s.school_name
       FROM certificates c
       JOIN users u ON u.id = c.student_id
       JOIN school_settings s ON s.id = 1
       WHERE UPPER(c.verification_code) = UPPER(?) OR UPPER(c.cert_number) = UPPER(?)`
    )
    .get(code, code);

  if (!cert) {
    res.status(404).json({ valid: false, error: 'Certificate record not found.' });
    return;
  }
  res.json({ valid: !(cert as { revoked: number }).revoked, certificate: cert });
});

// Teacher Analytics & Exportable Class Report
router.get('/class-analytics', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES), (_req, res) => {
  const db = getDb();
  const students = db
    .prepare(
      `SELECT u.id, u.full_name, u.admission_no, u.form_class, u.stream,
              ROUND(COALESCE((SELECT AVG(score) FROM exam_marks m WHERE m.student_id = u.id), 0), 1) as exam_avg,
              (SELECT COUNT(*) FROM attempts a WHERE a.student_id = u.id) as quiz_attempts,
              ROUND(COALESCE((SELECT AVG(a.score * 100.0 / NULLIF(a.total, 0)) FROM attempts a WHERE a.student_id = u.id), 0), 1) as quiz_avg,
              (SELECT COUNT(*) FROM submissions s WHERE s.student_id = u.id) as submissions_count
       FROM users u WHERE u.role = 'student' AND u.status = 'active'
       ORDER BY exam_avg DESC, u.full_name ASC`
    )
    .all();
  res.json({ students });
});

router.get('/class-analytics.csv', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES), (_req, res) => {
  const db = getDb();
  const students = db
    .prepare(
      `SELECT u.full_name, u.admission_no, u.form_class, u.stream,
              ROUND(COALESCE((SELECT AVG(score) FROM exam_marks m WHERE m.student_id = u.id), 0), 1) as exam_avg,
              (SELECT COUNT(*) FROM attempts a WHERE a.student_id = u.id) as quiz_attempts,
              ROUND(COALESCE((SELECT AVG(a.score * 100.0 / NULLIF(a.total, 0)) FROM attempts a WHERE a.student_id = u.id), 0), 1) as quiz_avg,
              (SELECT COUNT(*) FROM submissions s WHERE s.student_id = u.id) as submissions_count
       FROM users u WHERE u.role = 'student' AND u.status = 'active'
       ORDER BY exam_avg DESC, u.full_name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  const csvCell = (val: unknown) => {
    let str = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
  };

  const headers = ['Student Name', 'Admission No', 'Class', 'Stream', 'Exam Average (%)', 'Quiz Attempts', 'Quiz Average (%)', 'Assignments Submitted'];
  const lines = [
    headers.map(csvCell).join(','),
    ...students.map((s) =>
      [
        s.full_name,
        s.admission_no || '',
        s.form_class,
        s.stream,
        s.exam_avg,
        s.quiz_attempts,
        s.quiz_avg,
        s.submissions_count,
      ]
        .map(csvCell)
        .join(',')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="brightstar-class-analytics.csv"');
  res.send(lines.join('\r\n'));
});

export default router;
