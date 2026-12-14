import { Router } from 'express';
import { getDb, logAudit } from '../db.ts';
import { requireAuth } from '../middleware/auth.ts';

const router = Router();

// Downloadable offline bundle for local browser caching
router.get('/bundle', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;

  const notes = db.prepare('SELECT * FROM notes WHERE offline_cached = 1 ORDER BY id DESC').all();
  const videos = db.prepare('SELECT * FROM videos WHERE offline_authorized = 1 ORDER BY id DESC').all();
  const timetables = db
    .prepare(
      user.role === 'student' && user.form_class
        ? 'SELECT * FROM timetables WHERE form_class = ?'
        : 'SELECT * FROM timetables'
    )
    .all(...(user.role === 'student' && user.form_class ? [user.form_class] : []));
  const announcements = db
    .prepare("SELECT * FROM announcements WHERE target_role = 'all' OR target_role = ? ORDER BY id DESC LIMIT 20")
    .all(user.role);
  const labSessions = db.prepare('SELECT * FROM lab_sessions ORDER BY id DESC').all();
  const quizzes = db
    .prepare(
      `SELECT q.*, (SELECT COUNT(*) FROM questions WHERE quiz_id = q.id) as question_count
       FROM quizzes q ORDER BY q.id DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const hideAnswers = user.role === 'student';
  const quizzesWithQuestions = quizzes.map((q) => ({
    ...q,
    questions: db
      .prepare(
        `SELECT id, quiz_id, text, a, b, c, d ${hideAnswers ? '' : ', answer'}
         FROM questions WHERE quiz_id = ? ORDER BY id ASC`
      )
      .all(Number(q.id)),
  }));

  res.json({
    cachedAt: new Date().toISOString(),
    notes,
    videos,
    timetables,
    announcements,
    labSessions,
    quizzes: quizzesWithQuestions,
  });
});

// Replay offline-queued operations into the central SQLite database transactionally
router.post('/sync', requireAuth, (req, res) => {
  const operations = Array.isArray(req.body?.operations) ? req.body.operations : [];
  if (!operations.length) {
    res.json({ synced: 0, skipped: 0, results: [] });
    return;
  }

  const db = getDb();
  const results: Array<{ client_op_id: string; status: string; detail?: string }> = [];
  let synced = 0;
  let skipped = 0;

  db.exec('BEGIN');
  try {
    for (const op of operations) {
      const clientOpId = String(op?.client_op_id || '').trim();
      const entityType = String(op?.entity_type || '').trim();
      const action = String(op?.action || '').trim();
      const payload = (op?.payload || {}) as Record<string, unknown>;

      if (!clientOpId || !entityType || !action) {
        skipped++;
        continue;
      }

      const alreadySynced = db.prepare('SELECT 1 FROM sync_queue WHERE client_op_id = ?').get(clientOpId);
      if (alreadySynced) {
        skipped++;
        results.push({ client_op_id: clientOpId, status: 'already_synced' });
        continue;
      }

      if (entityType === 'note_bookmark' && action === 'toggle') {
        const noteId = Number(payload.note_id);
        if (noteId) {
          db.prepare('INSERT OR IGNORE INTO note_bookmarks (user_id, note_id) VALUES (?, ?)').run(
            req.currentUser!.id,
            noteId
          );
        }
      } else if (entityType === 'video_completion' && action === 'complete') {
        const videoId = Number(payload.video_id);
        if (videoId) {
          db.prepare('INSERT OR IGNORE INTO video_completions (user_id, video_id) VALUES (?, ?)').run(
            req.currentUser!.id,
            videoId
          );
        }
      } else if (entityType === 'assignment_submission' && action === 'submit') {
        const assignmentId = Number(payload.assignment_id);
        const text = String(payload.text || '').trim();
        if (assignmentId && text) {
          db.prepare('INSERT INTO submissions (assignment_id, student_id, text) VALUES (?, ?, ?)').run(
            assignmentId,
            req.currentUser!.id,
            text
          );
        }
      } else if (entityType === 'lab_observation' && action === 'save') {
        const sessionId = Number(payload.session_id);
        const observations = String(payload.observations || '').trim();
        const reportText = String(payload.report_text || '').trim();
        if (sessionId && (observations || reportText)) {
          db.prepare(
            `INSERT INTO lab_records (session_id, student_id, attendance_status, observations, report_text)
             VALUES (?, ?, 'present', ?, ?)
             ON CONFLICT(session_id, student_id) DO UPDATE SET
               observations = excluded.observations,
               report_text = excluded.report_text,
               updated_at = datetime('now')`
          ).run(sessionId, req.currentUser!.id, observations, reportText);
        }
      } else if (entityType === 'quiz_attempt' && action === 'submit') {
        const quizId = Number(payload.quiz_id);
        const answers = (payload.answers || {}) as Record<string, string>;
        const qs = db.prepare('SELECT id, answer FROM questions WHERE quiz_id = ?').all(quizId) as Array<{
          id: number;
          answer: string;
        }>;
        if (quizId && qs.length) {
          let score = 0;
          for (const q of qs) {
            if (String(answers[String(q.id)] || '') === q.answer) score++;
          }
          db.prepare(
            'INSERT INTO attempts (quiz_id, student_id, score, total, answers_json) VALUES (?, ?, ?, ?, ?)'
          ).run(quizId, req.currentUser!.id, score, qs.length, JSON.stringify(answers));
        }
      }

      db.prepare(
        `INSERT INTO sync_queue (client_op_id, user_id, entity_type, action, payload_json, status)
         VALUES (?, ?, ?, ?, ?, 'synced')`
      ).run(clientOpId, req.currentUser!.id, entityType, action, JSON.stringify(payload));

      synced++;
      results.push({ client_op_id: clientOpId, status: 'synced' });
    }

    db.exec('COMMIT');
    if (synced > 0) {
      logAudit({
        userId: req.currentUser!.id,
        actorName: req.currentUser!.full_name,
        actorRole: req.currentUser!.role,
        action: 'OFFLINE_QUEUE_SYNC',
        entityType: 'sync_queue',
        details: `Synchronized ${synced} queued offline actions`,
        ipAddress: req.ip,
      });
    }
    res.json({ synced, skipped, results });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Offline sync transaction failed.' });
  }
});

export default router;
