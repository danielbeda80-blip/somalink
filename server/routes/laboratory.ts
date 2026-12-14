import { Router } from 'express';
import { ACADEMIC_STAFF_ROLES, LEADERSHIP_ROLES } from '../config.ts';
import { getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.get('/sessions', requireAuth, (req, res) => {
  const db = getDb();
  const discipline = String(req.query.discipline || '').trim();
  let sql = `SELECT l.*, u.full_name as teacher_name
             FROM lab_sessions l LEFT JOIN users u ON u.id = l.teacher_id
             WHERE 1=1`;
  const params: string[] = [];
  if (discipline) {
    sql += ' AND l.discipline = ?';
    params.push(discipline);
  }
  sql += ' ORDER BY l.session_date DESC, l.id DESC';
  res.json({ sessions: db.prepare(sql).all(...params) });
});

router.post('/sessions', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, 'lab_teacher', ...LEADERSHIP_ROLES), (req, res) => {
  const discipline = String(req.body?.discipline || '').trim();
  const title = String(req.body?.title || '').trim();
  const formClass = String(req.body?.form_class || 'Form 2').trim();
  const groupName = String(req.body?.group_name || 'Group A').trim();
  const sessionDate = String(req.body?.session_date || new Date().toISOString().slice(0, 10)).trim();
  const apparatus = String(req.body?.apparatus || '').trim();
  const procedureText = String(req.body?.procedure_text || '').trim();
  const safetyGuidance = String(req.body?.safety_guidance || '').trim();
  const videoUrl = String(req.body?.video_url || '').trim();
  const simulationKey = String(req.body?.simulation_key || '').trim();

  if (!['Physics', 'Chemistry', 'Biology', 'Computer Science'].includes(discipline)) {
    res.status(400).json({ error: 'Discipline must be Physics, Chemistry, Biology, or Computer Science.' });
    return;
  }
  if (!title || !apparatus || !procedureText || !safetyGuidance) {
    res.status(400).json({ error: 'Title, apparatus, procedure, and safety guidance are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO lab_sessions (discipline, title, form_class, group_name, session_date, apparatus, procedure_text, safety_guidance, video_url, simulation_key, teacher_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(discipline, title, formClass, groupName, sessionDate, apparatus, procedureText, safetyGuidance, videoUrl, simulationKey, req.currentUser!.id);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'CREATE_LAB_SESSION',
    entityType: 'lab_sessions',
    entityId: Number(info.lastInsertRowid),
    details: `${discipline}: ${title}`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    session: db.prepare('SELECT * FROM lab_sessions WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.get('/sessions/:id/records', requireAuth, (req, res) => {
  const sessionId = Number(req.params.id);
  const db = getDb();
  const user = req.currentUser!;

  if (user.role === 'student') {
    const records = db
      .prepare('SELECT * FROM lab_records WHERE session_id = ? AND student_id = ?')
      .all(sessionId, user.id);
    res.json({ records });
    return;
  }

  const records = db
    .prepare(
      `SELECT r.*, u.full_name as student_name, u.admission_no, u.form_class
       FROM lab_records r JOIN users u ON u.id = r.student_id
       WHERE r.session_id = ? ORDER BY u.full_name ASC`
    )
    .all(sessionId);
  res.json({ records });
});

router.post('/sessions/:id/records', requireAuth, (req, res) => {
  const sessionId = Number(req.params.id);
  const user = req.currentUser!;
  const db = getDb();

  const sessionExists = db.prepare('SELECT id FROM lab_sessions WHERE id = ?').get(sessionId);
  if (!sessionExists) {
    res.status(404).json({ error: 'Laboratory session not found.' });
    return;
  }

  // Students submit their own observations & practical report; lab teachers can grade and mark attendance
  const targetStudentId = user.role === 'student' ? user.id : Number(req.body?.student_id || user.id);
  const attendanceStatus =
    user.role === 'student' ? 'present' : String(req.body?.attendance_status || 'present');
  const observations = String(req.body?.observations || '').trim();
  const reportText = String(req.body?.report_text || '').trim();
  const marks =
    user.role === 'student' || req.body?.marks === undefined || req.body?.marks === ''
      ? null
      : Number(req.body.marks);

  db.prepare(
    `INSERT INTO lab_records (session_id, student_id, attendance_status, observations, marks, report_text, graded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(session_id, student_id) DO UPDATE SET
       attendance_status = CASE WHEN ? = 'student' THEN lab_records.attendance_status ELSE excluded.attendance_status END,
       observations = CASE WHEN excluded.observations != '' THEN excluded.observations ELSE lab_records.observations END,
       report_text = CASE WHEN excluded.report_text != '' THEN excluded.report_text ELSE lab_records.report_text END,
       marks = CASE WHEN ? = 'student' THEN lab_records.marks ELSE COALESCE(excluded.marks, lab_records.marks) END,
       graded_by = CASE WHEN ? = 'student' THEN lab_records.graded_by ELSE excluded.graded_by END,
       updated_at = datetime('now')`
  ).run(
    sessionId,
    targetStudentId,
    attendanceStatus,
    observations,
    marks,
    reportText,
    user.role === 'student' ? null : user.id,
    user.role,
    user.role,
    user.role
  );

  res.status(201).json({
    record: db
      .prepare('SELECT * FROM lab_records WHERE session_id = ? AND student_id = ?')
      .get(sessionId, targetStudentId),
  });
});

// Laboratory Equipment & Apparatus Inventory
router.get('/inventory', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, 'lab_teacher', ...LEADERSHIP_ROLES), (req, res) => {
  const db = getDb();
  const discipline = String(req.query.discipline || '').trim();
  const items = discipline
    ? db
        .prepare('SELECT * FROM lab_inventory WHERE discipline = ? ORDER BY quantity ASC, item_name ASC')
        .all(discipline)
    : db.prepare('SELECT * FROM lab_inventory ORDER BY discipline ASC, item_name ASC').all();
  res.json({ items });
});

router.post('/inventory', requireAuth, requireRoles('lab_teacher', ...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const discipline = String(req.body?.discipline || '').trim();
  const itemName = String(req.body?.item_name || '').trim();
  const quantity = Number(req.body?.quantity ?? 0);
  const unit = String(req.body?.unit || 'pcs').trim();
  const minThreshold = Number(req.body?.min_threshold ?? 5);
  const location = String(req.body?.location || 'Main Lab Store').trim();
  let condition = String(req.body?.condition || 'Good').trim();

  if (!['Physics', 'Chemistry', 'Biology', 'Computer Science'].includes(discipline) || !itemName || Number.isNaN(quantity) || quantity < 0) {
    res.status(400).json({ error: 'Valid discipline, item name, and non-negative quantity are required.' });
    return;
  }
  if (!['Good', 'Needs Repair', 'Low Stock', 'Damaged'].includes(condition)) {
    condition = quantity <= minThreshold ? 'Low Stock' : 'Good';
  } else if (quantity <= minThreshold && condition === 'Good') {
    condition = 'Low Stock';
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO lab_inventory (discipline, item_name, quantity, unit, condition, min_threshold, location, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(discipline, itemName, quantity, unit, condition, minThreshold, location, req.currentUser!.id);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'ADD_LAB_INVENTORY',
    entityType: 'lab_inventory',
    entityId: Number(info.lastInsertRowid),
    details: `${discipline}: ${itemName} (${quantity} ${unit})`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    item: db.prepare('SELECT * FROM lab_inventory WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/inventory/:id', requireAuth, requireRoles('lab_teacher', ...LEADERSHIP_ROLES, 'academic_dept'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM lab_inventory WHERE id = ?').get(id) as
    | { quantity: number; min_threshold: number; condition: string; location: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  const quantity = req.body?.quantity !== undefined ? Math.max(0, Number(req.body.quantity)) : existing.quantity;
  const minThreshold = req.body?.min_threshold !== undefined ? Math.max(0, Number(req.body.min_threshold)) : existing.min_threshold;
  let condition = String(req.body?.condition || existing.condition).trim();
  const location = String(req.body?.location || existing.location).trim();
  if (!['Good', 'Needs Repair', 'Low Stock', 'Damaged'].includes(condition)) {
    condition = existing.condition;
  }
  if (quantity <= minThreshold && condition === 'Good') {
    condition = 'Low Stock';
  } else if (quantity > minThreshold && condition === 'Low Stock') {
    condition = 'Good';
  }

  db.prepare(
    `UPDATE lab_inventory
     SET quantity = ?, min_threshold = ?, condition = ?, location = ?, updated_by = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(quantity, minThreshold, condition, location, req.currentUser!.id, id);

  res.json({ item: db.prepare('SELECT * FROM lab_inventory WHERE id = ?').get(id) });
});

export default router;
