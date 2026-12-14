import { Router } from 'express';
import { computeKenyanGrade } from '../config.ts';
import { getDb } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

const router = Router();

// Parent / Guardian Portal — strictly scoped to officially linked students only
router.get('/overview', requireAuth, requireRoles('parent'), (req, res) => {
  const db = getDb();
  const parentId = req.currentUser!.id;

  const linkedStudents = db
    .prepare(
      `SELECT u.id, u.full_name, u.admission_no, u.form_class, u.stream, l.relationship
       FROM parent_student_links l
       JOIN users u ON u.id = l.student_id
       WHERE l.parent_id = ? AND l.verified_by IS NOT NULL AND u.status = 'active'
       ORDER BY u.full_name ASC`
    )
    .all(parentId) as Array<{
    id: number;
    full_name: string;
    admission_no: string;
    form_class: string;
    stream: string;
    relationship: string;
  }>;

  const studentsData = linkedStudents.map((stu) => {
    const attendance = db
      .prepare(
        `SELECT id, date, status, subject_name, remarks
         FROM attendance WHERE person_id = ? ORDER BY date DESC LIMIT 20`
      )
      .all(stu.id);

    const marks = db
      .prepare(
        `SELECT m.*, s.title as session_title, s.exam_type, s.term, s.academic_year
         FROM exam_marks m
         JOIN exam_sessions s ON s.id = m.session_id
         WHERE m.student_id = ? AND s.published = 1
         ORDER BY s.exam_date DESC, m.subject_name ASC`
      )
      .all(stu.id) as Array<{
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

    const grouped: Record<number, any> = {};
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
        };
      }
      grouped[m.session_id].subjects.push(m);
      grouped[m.session_id].total += m.score;
    }

    const reportCards = Object.values(grouped).map((card: any) => {
      const avg = card.subjects.length ? Number((card.total / card.subjects.length).toFixed(1)) : 0;
      const mean = computeKenyanGrade(avg);
      return { ...card, average: avg, mean_grade: mean.grade };
    });

    const feedback = db
      .prepare(
        `SELECT s.id, a.title as assignment_title, a.subject, s.grade, s.feedback, s.created_at
         FROM submissions s JOIN assignments a ON a.id = s.assignment_id
         WHERE s.student_id = ? AND (s.grade IS NOT NULL OR s.feedback != '')
         ORDER BY s.id DESC LIMIT 10`
      )
      .all(stu.id);

    const certificates = db
      .prepare('SELECT cert_number, title, category, issued_by_name, issued_at FROM certificates WHERE student_id = ? AND revoked = 0')
      .all(stu.id);

    return {
      student: stu,
      attendance,
      reportCards,
      feedback,
      certificates,
    };
  });

  const announcements = db
    .prepare("SELECT * FROM announcements WHERE target_role IN ('all', 'parent', 'student') ORDER BY pinned DESC, id DESC LIMIT 12")
    .all();

  res.json({ children: studentsData, announcements });
});

export default router;
