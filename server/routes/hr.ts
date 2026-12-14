import { Router } from 'express';
import { HR_ROLES, LEADERSHIP_ROLES, STAFF_ROLES } from '../config.ts';
import { createNotification, getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

const router = Router();

// Staff directory & HR profiles (HR Manager, Principal, Admin)
router.get('/staff', requireAuth, requireRoles(...HR_ROLES, ...LEADERSHIP_ROLES), (_req, res) => {
  const db = getDb();
  const staff = db
    .prepare(
      `SELECT u.id, u.full_name, u.username, u.email, u.role, u.status, u.staff_id, u.last_login,
              COALESCE(p.department, 'Unassigned') as department,
              COALESCE(p.designation, '') as designation,
              COALESCE(p.employment_type, 'Permanent') as employment_type,
              COALESCE(p.hire_date, '') as hire_date,
              COALESCE(p.phone, '') as phone,
              COALESCE(p.qualification, '') as qualification,
              COALESCE(p.duty_schedule, '') as duty_schedule
       FROM users u
       LEFT JOIN staff_profiles p ON p.user_id = u.id
       WHERE u.role != 'student' AND u.role != 'parent'
       ORDER BY u.full_name ASC`
    )
    .all();

  res.json({ staff });
});

router.put('/staff/:userId', requireAuth, requireRoles(...HR_ROLES), (req, res) => {
  const userId = Number(req.params.userId);
  const department = String(req.body?.department || 'General').trim();
  const designation = String(req.body?.designation || '').trim();
  const employmentType = String(req.body?.employment_type || 'Permanent').trim();
  const hireDate = String(req.body?.hire_date || '').trim();
  const phone = String(req.body?.phone || '').trim();
  const qualification = String(req.body?.qualification || '').trim();
  const dutySchedule = String(req.body?.duty_schedule || '').trim();

  const db = getDb();
  const target = db
    .prepare("SELECT id, full_name, role FROM users WHERE id = ? AND role NOT IN ('student', 'parent')")
    .get(userId) as { id: number; full_name: string; role: string } | undefined;

  if (!target) {
    res.status(404).json({ error: 'Staff member not found.' });
    return;
  }

  db.prepare(
    `INSERT INTO staff_profiles (user_id, department, designation, employment_type, hire_date, phone, qualification, duty_schedule, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       department = excluded.department,
       designation = excluded.designation,
       employment_type = excluded.employment_type,
       hire_date = excluded.hire_date,
       phone = excluded.phone,
       qualification = excluded.qualification,
       duty_schedule = excluded.duty_schedule,
       updated_at = datetime('now')`
  ).run(userId, department, designation, employmentType, hireDate, phone, qualification, dutySchedule);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'UPDATE_STAFF_PROFILE',
    entityType: 'staff_profiles',
    entityId: userId,
    details: `Updated HR profile for ${target.full_name} (${department})`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

// Leave Requests (all staff can view/submit own; HR & Principal see all & approve/reject)
router.get('/leaves', requireAuth, requireRoles(...STAFF_ROLES), (req, res) => {
  const db = getDb();
  const isHrLead = HR_ROLES.includes(req.currentUser!.role) || req.currentUser!.role === 'deputy_principal';

  const rows = isHrLead
    ? db
        .prepare(
          `SELECT l.*, u.full_name as staff_name, u.staff_id, u.role as staff_role, rev.full_name as reviewed_by_name
           FROM leave_requests l
           JOIN users u ON u.id = l.staff_id
           LEFT JOIN users rev ON rev.id = l.reviewed_by
           ORDER BY l.id DESC`
        )
        .all()
    : db
        .prepare(
          `SELECT l.*, u.full_name as staff_name, u.staff_id, u.role as staff_role, rev.full_name as reviewed_by_name
           FROM leave_requests l
           JOIN users u ON u.id = l.staff_id
           LEFT JOIN users rev ON rev.id = l.reviewed_by
           WHERE l.staff_id = ?
           ORDER BY l.id DESC`
        )
        .all(req.currentUser!.id);

  res.json({ leaves: rows });
});

router.post('/leaves', requireAuth, requireRoles(...STAFF_ROLES), (req, res) => {
  const leaveType = String(req.body?.leave_type || 'Annual Leave').trim();
  const startDate = String(req.body?.start_date || '').trim();
  const endDate = String(req.body?.end_date || '').trim();
  const reason = String(req.body?.reason || '').trim();

  if (!startDate || !endDate || !reason) {
    res.status(400).json({ error: 'Start date, end date, and reason are required.' });
    return;
  }

  const db = getDb();
  const targetStaffId =
    HR_ROLES.includes(req.currentUser!.role) && req.body?.staff_id ? Number(req.body.staff_id) : req.currentUser!.id;

  const info = db
    .prepare(
      `INSERT INTO leave_requests (staff_id, leave_type, start_date, end_date, reason)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(targetStaffId, leaveType, startDate, endDate, reason);

  createNotification({
    targetRole: 'hr_manager',
    title: `Staff Leave Request: ${leaveType}`,
    body: `${req.currentUser!.full_name} requested leave (${startDate} to ${endDate}).`,
    category: 'HR & Leave',
    linkTab: 'hr',
  });

  res.status(201).json({
    leave: db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/leaves/:id', requireAuth, requireRoles(...HR_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body?.status || '').trim();
  const reviewNotes = String(req.body?.review_notes || '').trim();

  if (!['approved', 'rejected', 'pending'].includes(status)) {
    res.status(400).json({ error: 'Status must be approved, rejected, or pending.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM leave_requests WHERE id = ?').get(id) as
    | { id: number; staff_id: number; leave_type: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Leave request not found.' });
    return;
  }

  db.prepare('UPDATE leave_requests SET status = ?, reviewed_by = ?, review_notes = ? WHERE id = ?').run(
    status,
    req.currentUser!.id,
    reviewNotes,
    id
  );

  createNotification({
    userId: existing.staff_id,
    title: `Leave Request ${status}`,
    body: `Your ${existing.leave_type} request was marked ${status} by ${req.currentUser!.full_name}.`,
    category: 'HR & Leave',
    linkTab: 'hr',
  });

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'REVIEW_LEAVE_REQUEST',
    entityType: 'leave_requests',
    entityId: id,
    details: `Marked leave #${id} as ${status}`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

// Workforce & Staff Attendance Summary
router.get('/reports', requireAuth, requireRoles(...HR_ROLES, ...LEADERSHIP_ROLES), (_req, res) => {
  const db = getDb();
  const byDepartment = db
    .prepare(
      `SELECT COALESCE(p.department, 'General') as department, COUNT(*) as count
       FROM users u
       LEFT JOIN staff_profiles p ON p.user_id = u.id
       WHERE u.role NOT IN ('student', 'parent') AND u.status = 'active'
       GROUP BY COALESCE(p.department, 'General')
       ORDER BY count DESC`
    )
    .all();

  const sinceDate = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const staffAttendance = db
    .prepare(
      `SELECT u.id, u.full_name, u.staff_id, u.role,
              SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present_count,
              SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late_count,
              SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent_count
       FROM users u
       LEFT JOIN attendance a ON a.person_id = u.id AND a.date >= ?
       WHERE u.role NOT IN ('student', 'parent') AND u.status = 'active'
       GROUP BY u.id
       ORDER BY u.full_name ASC`
    )
    .all(sinceDate);

  const pendingLeaves = (
    db.prepare("SELECT COUNT(*) as c FROM leave_requests WHERE status = 'pending'").get() as { c: number }
  ).c;

  res.json({ byDepartment, staffAttendance, pendingLeaves, sinceDate });
});

export default router;
