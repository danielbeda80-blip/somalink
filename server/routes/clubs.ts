import { Router } from 'express';
import { LEADERSHIP_ROLES } from '../config.ts';
import { getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import { uploadMiddleware } from '../security.ts';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const clubs = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM club_members m WHERE m.club_id = c.id) as member_count,
              EXISTS(SELECT 1 FROM club_members m WHERE m.club_id = c.id AND m.student_id = ?) as is_member
       FROM clubs c ORDER BY c.name ASC`
    )
    .all(req.currentUser!.id);

  const activities = db
    .prepare(
      `SELECT a.*, c.name as club_name
       FROM club_activities a JOIN clubs c ON c.id = a.club_id
       ORDER BY a.activity_date DESC, a.id DESC LIMIT 40`
    )
    .all();

  res.json({ clubs, activities });
});

router.post('/', requireAuth, requireRoles(...LEADERSHIP_ROLES, 'club_patron', 'teacher'), (req, res) => {
  const name = String(req.body?.name || '').trim();
  const category = String(req.body?.category || 'Academic').trim();
  const meetingSchedule = String(req.body?.meeting_schedule || '').trim();
  const description = String(req.body?.description || '').trim();

  if (!name || !meetingSchedule || !description) {
    res.status(400).json({ error: 'Club name, meeting schedule, and description are required.' });
    return;
  }

  const db = getDb();
  try {
    const info = db
      .prepare(
        'INSERT INTO clubs (name, category, patron_id, patron_name, meeting_schedule, description) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(name, category, req.currentUser!.id, req.currentUser!.full_name, meetingSchedule, description);

    res.status(201).json({ club: db.prepare('SELECT * FROM clubs WHERE id = ?').get(Number(info.lastInsertRowid)) });
  } catch {
    res.status(409).json({ error: 'A club with that name already exists.' });
  }
});

router.get('/:id/members', requireAuth, (req, res) => {
  const clubId = Number(req.params.id);
  const db = getDb();
  const members = db
    .prepare(
      `SELECT m.*, u.full_name, u.admission_no, u.form_class, u.stream
       FROM club_members m JOIN users u ON u.id = m.student_id
       WHERE m.club_id = ? ORDER BY u.full_name ASC`
    )
    .all(clubId);
  res.json({ members });
});

router.post('/:id/join', requireAuth, (req, res) => {
  const clubId = Number(req.params.id);
  const studentId =
    req.currentUser!.role === 'student' ? req.currentUser!.id : Number(req.body?.student_id || req.currentUser!.id);
  const roleInClub = String(req.body?.role_in_club || 'Member').trim();
  const db = getDb();

  db.prepare('INSERT OR IGNORE INTO club_members (club_id, student_id, role_in_club) VALUES (?, ?, ?)').run(
    clubId,
    studentId,
    roleInClub
  );
  res.status(201).json({ joined: true });
});

router.delete('/:id/leave', requireAuth, (req, res) => {
  const clubId = Number(req.params.id);
  const studentId =
    req.currentUser!.role === 'student' ? req.currentUser!.id : Number(req.body?.student_id || req.currentUser!.id);
  const db = getDb();
  db.prepare('DELETE FROM club_members WHERE club_id = ? AND student_id = ?').run(clubId, studentId);
  res.json({ joined: false });
});

router.post(
  '/:id/activities',
  requireAuth,
  requireRoles(...LEADERSHIP_ROLES, 'club_patron', 'teacher'),
  uploadMiddleware.single('photo'),
  (req, res) => {
    const clubId = Number(req.params.id);
    const title = String(req.body?.title || '').trim();
    const activityType = String(req.body?.activity_type || 'Meeting').trim();
    const activityDate = String(req.body?.activity_date || new Date().toISOString().slice(0, 10)).trim();
    const summary = String(req.body?.summary || '').trim();
    const attendanceCount = Number(req.body?.attendance_count || 0);
    const achievement = String(req.body?.achievement || '').trim();
    const photoPath = req.file ? `/uploads/${req.file.filename}` : '';

    if (!title || !summary) {
      res.status(400).json({ error: 'Activity title and summary are required.' });
      return;
    }

    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO club_activities (club_id, title, activity_type, activity_date, summary, attendance_count, photo_path, achievement, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(clubId, title, activityType, activityDate, summary, attendanceCount, photoPath, achievement, req.currentUser!.id);

    logAudit({
      userId: req.currentUser!.id,
      actorName: req.currentUser!.full_name,
      actorRole: req.currentUser!.role,
      action: 'CREATE_CLUB_ACTIVITY',
      entityType: 'club_activities',
      entityId: Number(info.lastInsertRowid),
      details: `${title} (${activityType})`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      activity: db.prepare('SELECT * FROM club_activities WHERE id = ?').get(Number(info.lastInsertRowid)),
    });
  }
);

export default router;
