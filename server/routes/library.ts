import { Router } from 'express';
import { ACADEMIC_STAFF_ROLES, LEADERSHIP_ROLES, LIBRARY_ROLES } from '../config.ts';
import { createNotification, getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';
import { uploadMiddleware } from '../security.ts';

const router = Router();

function parseNoteRow(n: Record<string, unknown>) {
  const safeParse = (raw: unknown) => {
    try {
      return JSON.parse(String(raw || '[]'));
    } catch {
      return [];
    }
  };
  return {
    ...n,
    definitions: safeParse(n.definitions_json),
    exam_points: safeParse(n.exam_points_json),
    flashcards: safeParse(n.flashcards_json),
    practice_questions: safeParse(n.practice_questions_json),
  };
}

router.get('/notes', requireAuth, (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const subject = String(req.query.subject || '').trim();
  const formClass = String(req.query.form_class || '').trim();

  let sql = `SELECT n.*, u.full_name as author_name,
                    EXISTS(SELECT 1 FROM note_bookmarks b WHERE b.note_id = n.id AND b.user_id = ?) as bookmarked
             FROM notes n
             LEFT JOIN users u ON u.id = n.author_id
             WHERE 1=1`;
  const params: (string | number)[] = [req.currentUser!.id];

  if (subject) {
    sql += ' AND n.subject = ?';
    params.push(subject);
  }
  if (formClass) {
    sql += ' AND n.form_class = ?';
    params.push(formClass);
  }
  if (q) {
    sql += ` AND (LOWER(n.title) LIKE ? OR LOWER(n.topic) LIKE ? OR LOWER(n.book_title) LIKE ? OR LOWER(n.author) LIKE ? OR LOWER(n.body) LIKE ?)`;
    const pat = `%${q}%`;
    params.push(pat, pat, pat, pat, pat);
  }

  sql += ' ORDER BY n.id DESC';
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json({ notes: rows.map(parseNoteRow) });
});

router.post('/notes', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, 'lab_teacher'), uploadMiddleware.single('file'), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const subject = String(req.body?.subject || '').trim();
  const formClass = String(req.body?.form_class || 'Form 2').trim();
  const topic = String(req.body?.topic || title).trim();
  const curriculum = String(req.body?.curriculum || 'KICD / KLB Secondary').trim();
  const bookTitle = String(req.body?.book_title || 'Teacher Resource').trim();
  const author = String(req.body?.author || req.currentUser!.full_name).trim();
  const summary = String(req.body?.summary || '').trim();
  const body = String(req.body?.body || '').trim();

  if (!title || !subject || !body) {
    res.status(400).json({ error: 'Title, subject, and study content are required.' });
    return;
  }

  const normalizeJson = (val: unknown) => {
    if (typeof val === 'string') {
      try {
        JSON.parse(val);
        return val;
      } catch {
        return '[]';
      }
    }
    return JSON.stringify(Array.isArray(val) ? val : []);
  };

  const filePath = req.file ? `/uploads/${req.file.filename}` : '';
  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO notes (
         title, subject, form_class, topic, curriculum, book_title, author,
         summary, definitions_json, exam_points_json, flashcards_json, practice_questions_json,
         body, file_path, author_id, offline_cached
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    )
    .run(
      title,
      subject,
      formClass,
      topic,
      curriculum,
      bookTitle,
      author,
      summary,
      normalizeJson(req.body?.definitions),
      normalizeJson(req.body?.exam_points),
      normalizeJson(req.body?.flashcards),
      normalizeJson(req.body?.practice_questions),
      body,
      filePath,
      req.currentUser!.id
    );

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'PUBLISH_LIBRARY_NOTE',
    entityType: 'notes',
    entityId: Number(info.lastInsertRowid),
    details: `${title} (${subject} - ${formClass})`,
    ipAddress: req.ip,
  });

  const created = db.prepare('SELECT * FROM notes WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<string, unknown>;
  res.status(201).json({ note: parseNoteRow(created) });
});

router.post('/notes/:id/bookmark', requireAuth, (req, res) => {
  const noteId = Number(req.params.id);
  const db = getDb();
  const exists = db
    .prepare('SELECT id FROM note_bookmarks WHERE user_id = ? AND note_id = ?')
    .get(req.currentUser!.id, noteId);
  if (exists) {
    db.prepare('DELETE FROM note_bookmarks WHERE user_id = ? AND note_id = ?').run(req.currentUser!.id, noteId);
    res.json({ bookmarked: false });
  } else {
    db.prepare('INSERT OR IGNORE INTO note_bookmarks (user_id, note_id) VALUES (?, ?)').run(
      req.currentUser!.id,
      noteId
    );
    res.json({ bookmarked: true });
  }
});

router.delete('/notes/:id', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, ...LEADERSHIP_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM notes WHERE id = ?').run(id);
  res.json({ ok: true });
});

// Educational Videos
router.get('/videos', requireAuth, (req, res) => {
  const db = getDb();
  const subject = String(req.query.subject || '').trim();
  const formClass = String(req.query.form_class || '').trim();

  let sql = `SELECT v.*,
                    EXISTS(SELECT 1 FROM video_completions c WHERE c.video_id = v.id AND c.user_id = ?) as completed
             FROM videos v WHERE 1=1`;
  const params: (string | number)[] = [req.currentUser!.id];
  if (subject) {
    sql += ' AND v.subject = ?';
    params.push(subject);
  }
  if (formClass) {
    sql += ' AND v.form_class = ?';
    params.push(formClass);
  }
  sql += ' ORDER BY v.id DESC';
  res.json({ videos: db.prepare(sql).all(...params) });
});

router.post('/videos', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, 'lab_teacher'), uploadMiddleware.single('video_file'), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const subject = String(req.body?.subject || '').trim();
  const formClass = String(req.body?.form_class || 'Form 2').trim();
  const topic = String(req.body?.topic || '').trim();
  const description = String(req.body?.description || '').trim();
  const videoUrl = String(req.body?.video_url || '').trim();
  const duration = String(req.body?.duration || '10:00').trim();
  const offlineAuthorized = req.body?.offline_authorized === 'false' || req.body?.offline_authorized === false ? 0 : 1;
  const filePath = req.file ? `/uploads/${req.file.filename}` : '';

  if (!title || !subject || !topic || (!videoUrl && !filePath)) {
    res.status(400).json({ error: 'Title, subject, topic, and either a video URL or uploaded video file are required.' });
    return;
  }

  // Validate external URL protocol if supplied
  if (videoUrl && !/^https?:\/\//i.test(videoUrl)) {
    res.status(400).json({ error: 'Video URL must start with http:// or https://.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO videos (title, subject, form_class, topic, description, video_url, file_path, duration, teacher_id, teacher_name, offline_authorized)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title,
      subject,
      formClass,
      topic,
      description,
      videoUrl,
      filePath,
      duration,
      req.currentUser!.id,
      req.currentUser!.full_name,
      offlineAuthorized
    );

  res.status(201).json({
    video: db.prepare('SELECT * FROM videos WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.post('/videos/:id/complete', requireAuth, (req, res) => {
  const videoId = Number(req.params.id);
  const db = getDb();
  const exists = db
    .prepare('SELECT id FROM video_completions WHERE user_id = ? AND video_id = ?')
    .get(req.currentUser!.id, videoId);
  if (exists) {
    db.prepare('DELETE FROM video_completions WHERE user_id = ? AND video_id = ?').run(req.currentUser!.id, videoId);
    res.json({ completed: false });
  } else {
    db.prepare('INSERT OR IGNORE INTO video_completions (user_id, video_id) VALUES (?, ?)').run(
      req.currentUser!.id,
      videoId
    );
    res.json({ completed: true });
  }
});

router.delete('/videos/:id', requireAuth, requireRoles(...ACADEMIC_STAFF_ROLES, ...LEADERSHIP_ROLES, 'lab_teacher'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM videos WHERE id = ?').run(id);
  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'DELETE_VIDEO',
    entityType: 'videos',
    entityId: id,
    ipAddress: req.ip,
  });
  res.json({ ok: true });
});

// Physical & Authorized Digital Book Catalog
router.get('/books', requireAuth, (req, res) => {
  const db = getDb();
  const q = String(req.query.q || '').trim().toLowerCase();
  const subject = String(req.query.subject || '').trim();
  const formClass = String(req.query.form_class || '').trim();

  let sql = 'SELECT * FROM library_books WHERE 1=1';
  const params: string[] = [];
  if (subject) {
    sql += ' AND subject = ?';
    params.push(subject);
  }
  if (formClass) {
    sql += ' AND form_class = ?';
    params.push(formClass);
  }
  if (q) {
    sql += ' AND (LOWER(title) LIKE ? OR LOWER(author) LIKE ? OR LOWER(isbn) LIKE ? OR LOWER(topic) LIKE ?)';
    const pat = `%${q}%`;
    params.push(pat, pat, pat, pat);
  }
  sql += ' ORDER BY title ASC';
  res.json({ books: db.prepare(sql).all(...params) });
});

router.post('/books', requireAuth, requireRoles(...LIBRARY_ROLES), (req, res) => {
  const title = String(req.body?.title || '').trim();
  const author = String(req.body?.author || '').trim();
  const subject = String(req.body?.subject || '').trim();
  const formClass = String(req.body?.form_class || 'All Forms').trim();
  const topic = String(req.body?.topic || '').trim();
  const isbn = String(req.body?.isbn || '').trim();
  const curriculum = String(req.body?.curriculum || 'KICD / KLB Authorized').trim();
  const copiesTotal = Math.max(1, Number(req.body?.copies_total || 1));
  const shelfLocation = String(req.body?.shelf_location || 'General Shelf').trim();
  const copyrightStatus = String(req.body?.copyright_status || 'School Licensed / Authorized').trim();

  if (!title || !author || !subject) {
    res.status(400).json({ error: 'Title, author, and subject are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO library_books (isbn, title, author, subject, form_class, topic, curriculum, copies_total, copies_available, shelf_location, copyright_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(isbn, title, author, subject, formClass, topic, curriculum, copiesTotal, copiesTotal, shelfLocation, copyrightStatus);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'ADD_LIBRARY_BOOK',
    entityType: 'library_books',
    entityId: Number(info.lastInsertRowid),
    details: `${title} (${copiesTotal} copies)`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    book: db.prepare('SELECT * FROM library_books WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.patch('/books/:id', requireAuth, requireRoles(...LIBRARY_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM library_books WHERE id = ?').get(id) as
    | { copies_total: number; copies_available: number; shelf_location: string; copyright_status: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Book not found.' });
    return;
  }

  const newTotal = req.body?.copies_total !== undefined ? Math.max(1, Number(req.body.copies_total)) : existing.copies_total;
  const delta = newTotal - existing.copies_total;
  const newAvail = Math.max(0, Math.min(newTotal, existing.copies_available + delta));
  const shelfLocation = String(req.body?.shelf_location || existing.shelf_location).trim();
  const copyrightStatus = String(req.body?.copyright_status || existing.copyright_status).trim();

  db.prepare(
    'UPDATE library_books SET copies_total = ?, copies_available = ?, shelf_location = ?, copyright_status = ? WHERE id = ?'
  ).run(newTotal, newAvail, shelfLocation, copyrightStatus, id);

  res.json({ book: db.prepare('SELECT * FROM library_books WHERE id = ?').get(id) });
});

// Borrow / Return & Overdue Tracking
router.get('/loans', requireAuth, (req, res) => {
  const db = getDb();
  const user = req.currentUser!;
  const today = new Date().toISOString().slice(0, 10);

  // Refresh overdue flags for unreturned books past due_date
  db.prepare("UPDATE library_loans SET status = 'overdue' WHERE status = 'borrowed' AND due_date < ?").run(today);

  if (LIBRARY_ROLES.includes(user.role) || LEADERSHIP_ROLES.includes(user.role)) {
    const loans = db
      .prepare(
        `SELECT l.*, b.title as book_title, b.isbn, b.subject,
                u.full_name as borrower_name, u.admission_no, u.staff_id, u.form_class, u.role as borrower_role,
                iss.full_name as issued_by_name
         FROM library_loans l
         JOIN library_books b ON b.id = l.book_id
         JOIN users u ON u.id = l.borrower_id
         LEFT JOIN users iss ON iss.id = l.issued_by
         ORDER BY CASE WHEN l.status = 'overdue' THEN 0 WHEN l.status = 'borrowed' THEN 1 ELSE 2 END, l.id DESC
         LIMIT 200`
      )
      .all();
    res.json({ loans });
    return;
  }

  // Students and non-librarian users see ONLY their own loan records
  const loans = db
    .prepare(
      `SELECT l.*, b.title as book_title, b.isbn, b.subject, b.author,
              iss.full_name as issued_by_name
       FROM library_loans l
       JOIN library_books b ON b.id = l.book_id
       LEFT JOIN users iss ON iss.id = l.issued_by
       WHERE l.borrower_id = ?
       ORDER BY l.id DESC`
    )
    .all(user.id);
  res.json({ loans });
});

router.post('/borrow', requireAuth, requireRoles(...LIBRARY_ROLES), (req, res) => {
  const bookId = Number(req.body?.book_id);
  const borrowerId = Number(req.body?.borrower_id);
  const issueDate = String(req.body?.issue_date || new Date().toISOString().slice(0, 10)).trim();
  const dueDate = String(req.body?.due_date || new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)).trim();
  const notes = String(req.body?.notes || '').trim();

  if (!bookId || !borrowerId || !dueDate) {
    res.status(400).json({ error: 'Book, borrower, and due date are required.' });
    return;
  }

  const db = getDb();
  const book = db.prepare('SELECT id, title, copies_available FROM library_books WHERE id = ?').get(bookId) as
    | { id: number; title: string; copies_available: number }
    | undefined;
  if (!book) {
    res.status(404).json({ error: 'Book not found in catalog.' });
    return;
  }
  if (book.copies_available <= 0) {
    res.status(409).json({ error: 'No copies are currently available to borrow.' });
    return;
  }

  const borrower = db.prepare("SELECT id, full_name FROM users WHERE id = ? AND status = 'active'").get(borrowerId) as
    | { id: number; full_name: string }
    | undefined;
  if (!borrower) {
    res.status(404).json({ error: 'Active borrower account not found.' });
    return;
  }

  db.exec('BEGIN');
  try {
    const info = db
      .prepare(
        `INSERT INTO library_loans (book_id, borrower_id, issued_by, issue_date, due_date, status, notes)
         VALUES (?, ?, ?, ?, ?, 'borrowed', ?)`
      )
      .run(bookId, borrowerId, req.currentUser!.id, issueDate, dueDate, notes);
    db.prepare('UPDATE library_books SET copies_available = MAX(0, copies_available - 1) WHERE id = ?').run(bookId);
    db.exec('COMMIT');

    createNotification({
      userId: borrowerId,
      title: `Library Book Issued: ${book.title}`,
      body: `Due back by ${dueDate}.`,
      category: 'Library',
      linkTab: 'library',
    });

    res.status(201).json({
      loan: db.prepare('SELECT * FROM library_loans WHERE id = ?').get(Number(info.lastInsertRowid)),
    });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to issue book loan.' });
  }
});

router.patch('/loans/:id/return', requireAuth, requireRoles(...LIBRARY_ROLES), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const loan = db.prepare('SELECT id, book_id, status FROM library_loans WHERE id = ?').get(id) as
    | { id: number; book_id: number; status: string }
    | undefined;
  if (!loan) {
    res.status(404).json({ error: 'Loan record not found.' });
    return;
  }
  if (loan.status === 'returned') {
    res.json({ ok: true });
    return;
  }

  const returnDate = new Date().toISOString().slice(0, 10);
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE library_loans SET status = 'returned', return_date = ? WHERE id = ?").run(returnDate, id);
    db.prepare(
      'UPDATE library_books SET copies_available = MIN(copies_total, copies_available + 1) WHERE id = ?'
    ).run(loan.book_id);
    db.exec('COMMIT');
    res.json({ ok: true, return_date: returnDate });
  } catch {
    db.exec('ROLLBACK');
    res.status(500).json({ error: 'Failed to mark book returned.' });
  }
});

router.get('/reports', requireAuth, requireRoles(...LIBRARY_ROLES, ...LEADERSHIP_ROLES), (_req, res) => {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  db.prepare("UPDATE library_loans SET status = 'overdue' WHERE status = 'borrowed' AND due_date < ?").run(today);

  const totals = db
    .prepare(
      `SELECT COUNT(*) as titles,
              COALESCE(SUM(copies_total), 0) as total_copies,
              COALESCE(SUM(copies_available), 0) as available_copies
       FROM library_books`
    )
    .get() as { titles: number; total_copies: number; available_copies: number };
  const activeLoans = (
    db.prepare("SELECT COUNT(*) as c FROM library_loans WHERE status IN ('borrowed', 'overdue')").get() as { c: number }
  ).c;
  const overdueLoans = (
    db.prepare("SELECT COUNT(*) as c FROM library_loans WHERE status = 'overdue'").get() as { c: number }
  ).c;
  const notesCount = (db.prepare('SELECT COUNT(*) as c FROM notes').get() as { c: number }).c;
  const videosCount = (db.prepare('SELECT COUNT(*) as c FROM videos').get() as { c: number }).c;

  const borrowers = db
    .prepare(
      `SELECT id, full_name, admission_no, staff_id, form_class, role
       FROM users WHERE status = 'active' AND role != 'parent' ORDER BY role ASC, full_name ASC`
    )
    .all();

  res.json({
    summary: { ...totals, activeLoans, overdueLoans, notesCount, videosCount },
    borrowers,
  });
});

export default router;
