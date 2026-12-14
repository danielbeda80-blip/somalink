import { Router } from 'express';
import { ACADEMIC_STAFF_ROLES, COUNSELLING_CONFIDENTIAL_ROLES, LEADERSHIP_ROLES, STAFF_ROLES } from '../config.ts';
import { createNotification, getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.get('/students', requireAuth, requireRoles(...STAFF_ROLES), (_req, res) => {
  const students = getDb()
    .prepare("SELECT id, full_name, admission_no, form_class, stream FROM users WHERE role = 'student' AND status = 'active' ORDER BY form_class ASC, full_name ASC")
    .all();
  res.json({ students });
});

// Appointments: students see own; counsellor sees all; staff can request referrals
router.get('/appointments', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;

  if (user.role === 'student') {
    const appointments = db
      .prepare(
        `SELECT a.*, c.full_name as counsellor_name
         FROM counselling_appointments a
         LEFT JOIN users c ON c.id = a.counsellor_id
         WHERE a.student_id = ?
         ORDER BY a.scheduled_date DESC, a.id DESC`
      )
      .all(user.id);
    res.json({ appointments });
    return;
  }

  if (user.role === 'counsellor' || LEADERSHIP_ROLES.includes(user.role)) {
    const appointments = db
      .prepare(
        `SELECT a.*, u.full_name as student_name, u.admission_no, u.form_class, c.full_name as counsellor_name
         FROM counselling_appointments a
         JOIN users u ON u.id = a.student_id
         LEFT JOIN users c ON c.id = a.counsellor_id
         ORDER BY a.scheduled_date DESC, a.id DESC`
      )
      .all();
    res.json({ appointments });
    return;
  }

  const appointments = db
    .prepare(
      `SELECT a.*, u.full_name as student_name, u.admission_no, u.form_class
       FROM counselling_appointments a
       JOIN users u ON u.id = a.student_id
       WHERE a.created_by = ?
       ORDER BY a.id DESC`
    )
    .all(user.id);
  res.json({ appointments });
});

router.post('/appointments', requireAuth, (req, res) => {
  const user = req.currentUser!;
  const studentId = user.role === 'student' ? user.id : Number(req.body?.student_id);
  const scheduledDate = String(req.body?.scheduled_date || '').trim();
  const topic = String(req.body?.topic || '').trim();

  if (!studentId || !scheduledDate || !topic) {
    res.status(400).json({ error: 'Student, preferred date, and topic are required.' });
    return;
  }

  const db = getDb();
  const counsellor = db.prepare("SELECT id FROM users WHERE role = 'counsellor' AND status = 'active' LIMIT 1").get() as
    | { id: number }
    | undefined;
  const status = user.role === 'counsellor' ? 'scheduled' : 'requested';

  const info = db
    .prepare(
      `INSERT INTO counselling_appointments (student_id, counsellor_id, scheduled_date, topic, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(studentId, counsellor?.id || null, scheduledDate, topic, status, user.id);

  if (counsellor) {
    createNotification({
      userId: counsellor.id,
      title: 'New Counselling Appointment',
      body: `Scheduled for ${scheduledDate}: ${topic}`,
      category: 'Counselling',
      linkTab: 'counselling',
    });
  }

  res.status(201).json({
    appointment: db.prepare('SELECT * FROM counselling_appointments WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/appointments/:id', requireAuth, requireRoles('counsellor'), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  if (!['requested', 'scheduled', 'completed', 'cancelled'].includes(status)) {
    res.status(400).json({ error: 'Invalid appointment status.' });
    return;
  }
  const db = getDb();
  db.prepare('UPDATE counselling_appointments SET status = ?, counsellor_id = ? WHERE id = ?').run(
    status,
    req.currentUser!.id,
    id
  );
  res.json({ ok: true });
});

// Confidential Student Support Cases — STRICTLY restricted to Guidance Counsellor ONLY
router.get('/cases', requireAuth, requireRoles(...COUNSELLING_CONFIDENTIAL_ROLES), (_req, res) => {
  const db = getDb();
  const cases = db
    .prepare(
      `SELECT c.*, u.full_name as student_name, u.admission_no, u.form_class
       FROM counselling_cases c
       JOIN users u ON u.id = c.student_id
       ORDER BY c.updated_at DESC, c.id DESC`
    )
    .all();
  res.json({ cases });
});

router.post('/cases', requireAuth, requireRoles(...COUNSELLING_CONFIDENTIAL_ROLES), (req, res) => {
  const studentId = Number(req.body?.student_id);
  const caseTitle = String(req.body?.case_title || '').trim();
  const confidentialNotes = String(req.body?.confidential_notes || '').trim();
  const referralSource = String(req.body?.referral_source || 'Self / Staff Referral').trim();
  const followUpDate = String(req.body?.follow_up_date || '').trim();

  if (!studentId || !caseTitle || !confidentialNotes) {
    res.status(400).json({ error: 'Student, case title, and confidential notes are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO counselling_cases (student_id, counsellor_id, case_title, confidential_notes, referral_source, follow_up_date)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(studentId, req.currentUser!.id, caseTitle, confidentialNotes, referralSource, followUpDate);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'CREATE_COUNSELLING_CASE',
    entityType: 'counselling_cases',
    entityId: Number(info.lastInsertRowid),
    details: 'Confidential counselling record created (details redacted)',
    ipAddress: req.ip,
  });

  res.status(201).json({
    caseRecord: db.prepare('SELECT * FROM counselling_cases WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/cases/:id', requireAuth, requireRoles(...COUNSELLING_CONFIDENTIAL_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  const followUpDate = String(req.body?.follow_up_date || '').trim();
  if (!['open', 'monitoring', 'closed'].includes(status)) {
    res.status(400).json({ error: 'Invalid case status.' });
    return;
  }
  const db = getDb();
  db.prepare(
    `UPDATE counselling_cases
     SET status = ?, follow_up_date = CASE WHEN ? != '' THEN ? ELSE follow_up_date END, updated_at = datetime('now')
     WHERE id = ?`
  ).run(status, followUpDate, followUpDate, id);
  res.json({ ok: true });
});

// Career Guidance & Study Resources (readable by all authenticated users)
router.get('/resources', requireAuth, (_req, res) => {
  const db = getDb();
  const resources = db.prepare('SELECT * FROM career_resources ORDER BY id DESC').all();
  res.json({ resources });
});

router.post('/resources', requireAuth, requireRoles('counsellor', ...ACADEMIC_STAFF_ROLES), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const category = String(req.body?.category || 'Career Pathway').trim();
  const description = String(req.body?.description || '').trim();
  const guideText = String(req.body?.guide_text || '').trim();
  const targetForm = String(req.body?.target_form || 'All Forms').trim();

  if (!title || !description || !guideText) {
    res.status(400).json({ error: 'Title, description, and guide content are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO career_resources (title, category, description, guide_text, target_form, author_id)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(title, category, description, guideText, targetForm, req.currentUser!.id);

  res.status(201).json({
    resource: db.prepare('SELECT * FROM career_resources WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

export default router;
