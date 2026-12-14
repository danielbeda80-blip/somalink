import { Router } from 'express';
import { STAFF_ROLES } from '../config.ts';
import { createNotification, getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

const router = Router();

router.get('/announcements', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const rows = db
    .prepare(
      `SELECT * FROM announcements
       WHERE target_role = 'all' OR target_role = ? OR author_id = ?
       ORDER BY pinned DESC, id DESC LIMIT 60`
    )
    .all(user.role, user.id);
  res.json({ announcements: rows });
});

router.post('/announcements', requireAuth, requireRoles(...STAFF_ROLES), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const body = String(req.body?.body || '').trim();
  const category = String(req.body?.category || 'General').trim();
  const targetRole = String(req.body?.target_role || 'all').trim();
  const pinned = req.body?.pinned ? 1 : 0;

  if (!title || !body) {
    res.status(400).json({ error: 'Announcement title and message body are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO announcements (title, body, category, target_role, pinned, author_id, author_name, author_role)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(title, body, category, targetRole, pinned, req.currentUser!.id, req.currentUser!.full_name, req.currentUser!.role);

  createNotification({
    targetRole,
    title: `${category}: ${title}`,
    body: body.slice(0, 140),
    category: 'Announcement',
    linkTab: 'communication',
  });

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'POST_ANNOUNCEMENT',
    entityType: 'announcements',
    entityId: Number(info.lastInsertRowid),
    details: `${category}: ${title}`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    announcement: db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.get('/messages', requireAuth, (req, res) => {
  const db = getDb();
  const uid = req.currentUser!.id;
  const messages = db
    .prepare(
      `SELECT m.*,
              s.full_name as sender_name, s.role as sender_role,
              r.full_name as recipient_name, r.role as recipient_role
       FROM messages m
       JOIN users s ON s.id = m.sender_id
       JOIN users r ON r.id = m.recipient_id
       WHERE m.sender_id = ? OR m.recipient_id = ?
       ORDER BY m.id DESC LIMIT 80`
    )
    .all(uid, uid);

  const contacts = db
    .prepare(
      `SELECT id, full_name, role, form_class, admission_no, staff_id
       FROM users WHERE status = 'active' AND id != ?
       ORDER BY role ASC, full_name ASC`
    )
    .all(uid);

  res.json({ messages, contacts });
});

router.post('/messages', requireAuth, (req, res) => {
  const recipientId = Number(req.body?.recipient_id);
  const subject = String(req.body?.subject || '').trim();
  const body = String(req.body?.body || '').trim();

  if (!recipientId || !subject || !body) {
    res.status(400).json({ error: 'Recipient, subject, and message are required.' });
    return;
  }

  const db = getDb();
  const recipient = db.prepare('SELECT id FROM users WHERE id = ? AND status = ?').get(recipientId, 'active');
  if (!recipient) {
    res.status(404).json({ error: 'Recipient user not found.' });
    return;
  }

  const info = db
    .prepare('INSERT INTO messages (sender_id, recipient_id, subject, body) VALUES (?, ?, ?, ?)')
    .run(req.currentUser!.id, recipientId, subject, body);

  createNotification({
    userId: recipientId,
    title: `New Message: ${subject}`,
    body: `From ${req.currentUser!.full_name}: ${body.slice(0, 120)}`,
    category: 'Message',
    linkTab: 'communication',
  });

  res.status(201).json({
    message: db.prepare('SELECT * FROM messages WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/messages/:id/read', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('UPDATE messages SET is_read = 1 WHERE id = ? AND recipient_id = ?').run(id, req.currentUser!.id);
  res.json({ ok: true });
});

// Notification History
router.get('/notifications', requireAuth, (req, res) => {
  const db = getDb();
  const uid = req.currentUser!.id;
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY is_read ASC, id DESC LIMIT 60')
    .all(uid);
  const unreadRow = db
    .prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(uid) as { c: number };
  res.json({ notifications, unreadCount: unreadRow.c });
});

router.patch('/notifications/:id/read', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  getDb().prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(id, req.currentUser!.id);
  res.json({ ok: true });
});

router.post('/notifications/read-all', requireAuth, (req, res) => {
  getDb().prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.currentUser!.id);
  res.json({ ok: true });
});

// School Events Calendar
router.get('/events', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const events = db
    .prepare(
      `SELECT e.*, u.full_name as organizer_name
       FROM school_events e
       LEFT JOIN users u ON u.id = e.organizer_id
       WHERE e.target_role = 'all' OR e.target_role = ? OR e.organizer_id = ?
       ORDER BY e.event_date ASC, e.start_time ASC LIMIT 80`
    )
    .all(user.role, user.id);
  res.json({ events });
});

router.post('/events', requireAuth, requireRoles(...STAFF_ROLES), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const eventType = String(req.body?.event_type || 'Academic').trim();
  const eventDate = String(req.body?.event_date || '').trim();
  const startTime = String(req.body?.start_time || '09:00').trim();
  const location = String(req.body?.location || 'Main Hall').trim();
  const targetRole = String(req.body?.target_role || 'all').trim();
  const description = String(req.body?.description || '').trim();

  if (!title || !eventDate) {
    res.status(400).json({ error: 'Event title and date are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO school_events (title, event_type, event_date, start_time, location, target_role, description, organizer_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(title, eventType, eventDate, startTime, location, targetRole, description, req.currentUser!.id);

  createNotification({
    targetRole,
    title: `Scheduled Event: ${title}`,
    body: `${eventDate} at ${startTime} (${location})`,
    category: 'Calendar',
    linkTab: 'communication',
  });

  res.status(201).json({
    event: db.prepare('SELECT * FROM school_events WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

export default router;
