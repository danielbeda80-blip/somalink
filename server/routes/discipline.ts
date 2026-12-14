import { Router } from 'express';
import { DISCIPLINE_ROLES, LEADERSHIP_ROLES, STAFF_ROLES } from '../config.ts';
import { createNotification, getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.get('/students', requireAuth, requireRoles(...STAFF_ROLES), (_req, res) => {
  const students = getDb()
    .prepare("SELECT id, full_name, admission_no, form_class, stream FROM users WHERE role = 'student' AND status = 'active' ORDER BY form_class ASC, full_name ASC")
    .all();
  res.json({ students });
});

// View disciplinary incidents (restricted strictly to Discipline Officer, Deputy Principal, Principal, Admin)
router.get('/incidents', requireAuth, requireRoles(...DISCIPLINE_ROLES), (req, res) => {
  const db = getDb();
  const status = String(req.query.status || '').trim();
  const severity = String(req.query.severity || '').trim();

  let sql = `SELECT d.*, u.full_name as student_name, u.admission_no, u.form_class, u.stream,
                    rep.full_name as reported_by_name
             FROM discipline_incidents d
             JOIN users u ON u.id = d.student_id
             LEFT JOIN users rep ON rep.id = d.reported_by
             WHERE 1=1`;
  const params: string[] = [];
  if (status) {
    sql += ' AND d.status = ?';
    params.push(status);
  }
  if (severity) {
    sql += ' AND d.severity = ?';
    params.push(severity);
  }
  sql += ' ORDER BY d.incident_date DESC, d.id DESC';

  const incidents = db.prepare(sql).all(...params);

  const repeatStudents = db
    .prepare(
      `SELECT u.id, u.full_name, u.admission_no, u.form_class, COUNT(d.id) as incident_count
       FROM discipline_incidents d
       JOIN users u ON u.id = d.student_id
       GROUP BY u.id
       HAVING incident_count >= 2
       ORDER BY incident_count DESC`
    )
    .all();

  res.json({ incidents, repeatStudents });
});

// Any authorized staff member can submit an incident report; leadership/discipline officer gets notified
router.post('/incidents', requireAuth, requireRoles(...STAFF_ROLES), (req, res) => {
  const studentId = Number(req.body?.student_id);
  const category = String(req.body?.category || 'General Conduct').trim();
  const severity = String(req.body?.severity || 'minor').trim();
  const incidentDate = String(req.body?.incident_date || new Date().toISOString().slice(0, 10)).trim();
  const description = String(req.body?.description || '').trim();
  const actionTaken = String(req.body?.action_taken || '').trim();
  const followUpDate = String(req.body?.follow_up_date || '').trim();

  if (!studentId || !description || !['minor', 'moderate', 'serious'].includes(severity)) {
    res.status(400).json({ error: 'Student, valid severity, and incident description are required.' });
    return;
  }

  const db = getDb();
  const student = db.prepare("SELECT id, full_name FROM users WHERE id = ? AND role = 'student'").get(studentId) as
    | { id: number; full_name: string }
    | undefined;
  if (!student) {
    res.status(404).json({ error: 'Student not found.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO discipline_incidents (student_id, reported_by, category, severity, incident_date, description, action_taken, follow_up_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(studentId, req.currentUser!.id, category, severity, incidentDate, description, actionTaken, followUpDate);

  createNotification({
    targetRole: 'deputy_principal',
    title: `Discipline Report (${severity}): ${student.full_name}`,
    body: `${category} logged by ${req.currentUser!.full_name}.`,
    category: 'Discipline',
    linkTab: 'discipline',
  });
  createNotification({
    targetRole: 'discipline_officer',
    title: `New Discipline Incident: ${student.full_name}`,
    body: `${category} (${severity}) requires review.`,
    category: 'Discipline',
    linkTab: 'discipline',
  });

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'REPORT_DISCIPLINE_INCIDENT',
    entityType: 'discipline_incidents',
    entityId: Number(info.lastInsertRowid),
    details: `${severity} ${category} for ${student.full_name}`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    incident: db.prepare('SELECT * FROM discipline_incidents WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/incidents/:id', requireAuth, requireRoles(...DISCIPLINE_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  const actionTaken = String(req.body?.action_taken || '').trim();
  const followUpDate = String(req.body?.follow_up_date || '').trim();

  if (!['open', 'resolved', 'escalated'].includes(status)) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }

  const db = getDb();
  db.prepare(
    `UPDATE discipline_incidents
     SET status = ?, action_taken = CASE WHEN ? != '' THEN ? ELSE action_taken END,
         follow_up_date = CASE WHEN ? != '' THEN ? ELSE follow_up_date END
     WHERE id = ?`
  ).run(status, actionTaken, actionTaken, followUpDate, followUpDate, id);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'UPDATE_DISCIPLINE_INCIDENT',
    entityType: 'discipline_incidents',
    entityId: id,
    details: `Status -> ${status}`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

// Student Movement & Gate-Pass Permissions (Deputy Principal / Leadership / Discipline)
router.get('/movements', requireAuth, requireRoles(...DISCIPLINE_ROLES), (_req, res) => {
  const db = getDb();
  const movements = db
    .prepare(
      `SELECT m.*, u.full_name as student_name, u.admission_no, u.form_class, a.full_name as authorized_by_name
       FROM student_movements m
       JOIN users u ON u.id = m.student_id
       LEFT JOIN users a ON a.id = m.authorized_by
       ORDER BY m.id DESC LIMIT 100`
    )
    .all();
  res.json({ movements });
});

router.post('/movements', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'discipline_officer'), (req, res) => {
  const studentId = Number(req.body?.student_id);
  const movementType = String(req.body?.movement_type || 'Exeat / Gate Pass').trim();
  const destination = String(req.body?.destination || '').trim();
  const reason = String(req.body?.reason || '').trim();
  const departureTime = String(req.body?.departure_time || '').trim();
  const expectedReturn = String(req.body?.expected_return || '').trim();

  if (!studentId || !destination || !reason || !departureTime || !expectedReturn) {
    res.status(400).json({ error: 'All student movement fields are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO student_movements (student_id, authorized_by, movement_type, destination, reason, departure_time, expected_return)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(studentId, req.currentUser!.id, movementType, destination, reason, departureTime, expectedReturn);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'AUTHORIZE_MOVEMENT',
    entityType: 'student_movements',
    entityId: Number(info.lastInsertRowid),
    details: `${movementType} to ${destination}`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    movement: db.prepare('SELECT * FROM student_movements WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/movements/:id/return', requireAuth, requireRoles(...DISCIPLINE_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare("UPDATE student_movements SET status = 'returned', returned_at = datetime('now') WHERE id = ?").run(id);
  res.json({ ok: true });
});

export default router;
