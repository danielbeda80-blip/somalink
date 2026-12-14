import crypto from 'node:crypto';
import { Router } from 'express';
import { FINANCE_ROLES } from '../config.ts';
import { getDb, logAudit } from '../db.ts';
import { requireAuth, requireRoles } from '../middleware/auth.ts';

const router = Router();

// Strictly protect EVERY Finance route — students, teachers, parents, and other departments receive 403
router.use(requireAuth, requireRoles(...FINANCE_ROLES));

router.get('/summary', (_req, res) => {
  const db = getDb();
  const totalCollected = (
    db.prepare('SELECT COALESCE(SUM(amount_paid), 0) as s FROM fee_payments').get() as { s: number }
  ).s;
  const totalExpenditure = (
    db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM expenditures').get() as { s: number }
  ).s;

  const balances = db
    .prepare(
      `SELECT u.id, u.full_name, u.admission_no, u.form_class, u.stream,
              COALESCE(fs.total_fee, 24500) as expected_fee,
              COALESCE((SELECT SUM(fp.amount_paid) FROM fee_payments fp WHERE fp.student_id = u.id), 0) as paid_amount
       FROM users u
       LEFT JOIN fee_structures fs ON fs.form_class = u.form_class
         AND fs.term = (SELECT current_term FROM school_settings WHERE id = 1)
         AND fs.academic_year = (SELECT current_year FROM school_settings WHERE id = 1)
       WHERE u.role = 'student' AND u.status = 'active'
       ORDER BY u.form_class ASC, u.full_name ASC`
    )
    .all() as Array<{
    id: number;
    full_name: string;
    admission_no: string;
    form_class: string;
    stream: string;
    expected_fee: number;
    paid_amount: number;
  }>;

  const enrichedBalances = balances.map((b) => ({
    ...b,
    balance: Math.max(0, Number((b.expected_fee - b.paid_amount).toFixed(2))),
  }));

  const totalOutstanding = enrichedBalances.reduce((acc, b) => acc + b.balance, 0);

  const structures = db.prepare('SELECT * FROM fee_structures ORDER BY academic_year DESC, term ASC, form_class ASC').all();
  const payments = db
    .prepare(
      `SELECT fp.*, u.full_name as student_name, u.admission_no, u.form_class
       FROM fee_payments fp
       JOIN users u ON u.id = fp.student_id
       ORDER BY fp.id DESC LIMIT 100`
    )
    .all();
  const expenditures = db
    .prepare(
      `SELECT e.*, u.full_name as recorded_by_name
       FROM expenditures e LEFT JOIN users u ON u.id = e.recorded_by
       ORDER BY e.expense_date DESC, e.id DESC LIMIT 100`
    )
    .all();

  res.json({
    totals: {
      totalCollected,
      totalExpenditure,
      netBalance: totalCollected - totalExpenditure,
      totalOutstanding,
    },
    structures,
    payments,
    expenditures,
    balances: enrichedBalances,
  });
});

router.post('/structures', (req, res) => {
  const formClass = String(req.body?.form_class || '').trim();
  const term = String(req.body?.term || 'Term 1').trim();
  const academicYear = Number(req.body?.academic_year || 2027);
  const tuitionFee = Math.max(0, Number(req.body?.tuition_fee || 0));
  const labFee = Math.max(0, Number(req.body?.lab_fee || 0));
  const activityFee = Math.max(0, Number(req.body?.activity_fee || 0));
  const totalFee = tuitionFee + labFee + activityFee;

  if (!formClass || totalFee <= 0) {
    res.status(400).json({ error: 'Class and positive fee amounts are required.' });
    return;
  }

  const db = getDb();
  db.prepare(
    `INSERT INTO fee_structures (form_class, term, academic_year, tuition_fee, lab_fee, activity_fee, total_fee)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(form_class, term, academic_year) DO UPDATE SET
       tuition_fee = excluded.tuition_fee,
       lab_fee = excluded.lab_fee,
       activity_fee = excluded.activity_fee,
       total_fee = excluded.total_fee`
  ).run(formClass, term, academicYear, tuitionFee, labFee, activityFee, totalFee);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'UPSERT_FEE_STRUCTURE',
    entityType: 'fee_structures',
    details: `${formClass} ${term} ${academicYear}: KES ${totalFee}`,
    ipAddress: req.ip,
  });

  res.status(201).json({ ok: true, total_fee: totalFee });
});

router.post('/payments', (req, res) => {
  const studentId = Number(req.body?.student_id);
  const term = String(req.body?.term || 'Term 1').trim();
  const academicYear = Number(req.body?.academic_year || 2027);
  const amountPaid = Number(req.body?.amount_paid);
  const paymentMethod = String(req.body?.payment_method || 'Bank Deposit').trim();
  const referenceCode = String(req.body?.reference_code || '').trim();
  const paymentDate = String(req.body?.payment_date || new Date().toISOString().slice(0, 10)).trim();
  const notes = String(req.body?.notes || '').trim();

  if (!studentId || Number.isNaN(amountPaid) || amountPaid <= 0) {
    res.status(400).json({ error: 'Student and positive payment amount are required.' });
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

  const receiptNumber = `BSS-RCP-${academicYear}-${crypto.randomInt(1000, 9999)}-${Date.now().toString().slice(-3)}`;
  const info = db
    .prepare(
      `INSERT INTO fee_payments (receipt_number, student_id, term, academic_year, amount_paid, payment_method, reference_code, recorded_by, payment_date, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      receiptNumber,
      studentId,
      term,
      academicYear,
      amountPaid,
      paymentMethod,
      referenceCode,
      req.currentUser!.id,
      paymentDate,
      notes
    );

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'RECORD_FEE_PAYMENT',
    entityType: 'fee_payments',
    entityId: Number(info.lastInsertRowid),
    details: `${receiptNumber}: ${student.full_name} paid KES ${amountPaid}`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    payment: db.prepare('SELECT * FROM fee_payments WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

router.post('/expenditures', (req, res) => {
  const category = String(req.body?.category || '').trim();
  const description = String(req.body?.description || '').trim();
  const amount = Number(req.body?.amount);
  const expenseDate = String(req.body?.expense_date || new Date().toISOString().slice(0, 10)).trim();
  const voucherNo = String(req.body?.voucher_no || '').trim();

  if (!category || !description || Number.isNaN(amount) || amount <= 0) {
    res.status(400).json({ error: 'Category, description, and positive expenditure amount are required.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare(
      `INSERT INTO expenditures (category, description, amount, expense_date, voucher_no, recorded_by, approved_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(category, description, amount, expenseDate, voucherNo, req.currentUser!.id, req.currentUser!.id);

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'RECORD_EXPENDITURE',
    entityType: 'expenditures',
    entityId: Number(info.lastInsertRowid),
    details: `${category}: KES ${amount} (${description})`,
    ipAddress: req.ip,
  });

  res.status(201).json({
    expenditure: db.prepare('SELECT * FROM expenditures WHERE id = ?').get(Number(info.lastInsertRowid)),
  });
});

export default router;
