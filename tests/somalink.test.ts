import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before, test } from 'node:test';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'somalink-test-'));
const testDbPath = path.join(tmpDir, 'somalink_test.db');
process.env.SOMALINK_DB_PATH = testDbPath;
process.env.SOMALINK_TEACHER_CODE = 'TEST-TEACHER-2027';

let server: any;
let baseUrl = '';

before(async () => {
  const { createApp } = await import('../server.ts');
  const app = await createApp({ skipVite: true });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  const { closeDb } = await import('../server/db.ts');
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function api(route: string, options: RequestInit & { token?: string; csrf?: string } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'SomaLinkSPA',
  };
  if (options.token) headers['Authorization'] = `Bearer ${options.token}`;
  if (options.csrf) headers['X-CSRF-Token'] = options.csrf;

  const res = await fetch(`${baseUrl}${route}`, {
    ...options,
    headers: { ...headers, ...(options.headers as Record<string, string> | undefined) },
  });
  const body = await res.json();
  return { status: res.status, body };
}

let adminToken = '';
let adminCsrf = '';
let adminId = 0;
let student1Token = '';
let student1Id = 0;
let student2Id = 0;
let teacherToken = '';

test('1. First-run admin claim succeeds once and then locks', async () => {
  const st = await api('/api/auth/status');
  assert.equal(st.status, 200);
  assert.equal(st.body.needsAdminClaim, true);

  const claim = await api('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify({
      full_name: 'Test Admin',
      username: 'sysadmin',
      password: 'AdminPassword!2027',
      recovery_answer: 'brightstar',
    }),
  });
  assert.equal(claim.status, 201);
  assert.equal(claim.body.user.role, 'admin');
  adminToken = claim.body.token;
  adminCsrf = claim.body.csrfToken;
  adminId = claim.body.user.id;

  // Second claim must fail with 409
  const second = await api('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify({
      username: 'attacker',
      password: 'Password1234',
    }),
  });
  assert.equal(second.status, 409);
});

test('2. Student & Staff registration with invitation code and pending queue', async () => {
  const s1 = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      full_name: 'Jane Wanjiru',
      username: 'jane.wanjiru',
      password: 'StudentPass!2027',
      role: 'student',
      form_class: 'Form 2',
      stream: 'North',
      recovery_answer: 'nairobi',
    }),
  });
  assert.equal(s1.status, 201);
  assert.ok(s1.body.user.admission_no.startsWith('BSS-2027-'));
  student1Token = s1.body.token;
  student1Id = s1.body.user.id;

  const s2 = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      full_name: 'Mark Kariuki',
      username: 'mark.kariuki',
      password: 'StudentPass!2027',
      role: 'student',
      form_class: 'Form 2',
      stream: 'East',
      recovery_answer: 'kisumu',
    }),
  });
  assert.equal(s2.status, 201);
  student2Id = s2.body.user.id;

  // Teacher with valid invite code activates immediately
  const t1 = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      full_name: 'Teacher Grace',
      username: 'grace.t',
      password: 'TeacherPass!2027',
      role: 'teacher',
      invite_code: 'TEST-TEACHER-2027',
      recovery_answer: 'mombasa',
    }),
  });
  assert.equal(t1.status, 201);
  assert.equal(t1.body.pendingApproval, false);
  teacherToken = t1.body.token;

  // Teacher without invite code enters pending approval
  const pendingTeacher = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      full_name: 'Pending Staff',
      username: 'pending.staff',
      password: 'TeacherPass!2027',
      role: 'teacher',
      recovery_answer: 'eldoret',
    }),
  });
  assert.equal(pendingTeacher.status, 201);
  assert.equal(pendingTeacher.body.pendingApproval, true);
});

test('3. Role permissions block students from viewing other students records or admin routes', async () => {
  const adminRes = await api('/api/admin/users', { token: student1Token });
  assert.equal(adminRes.status, 403);

  const otherReport = await api(`/api/academics/report-card/${student2Id}`, { token: student1Token });
  assert.equal(otherReport.status, 403);

  const ownReport = await api(`/api/academics/report-card/${student1Id}`, { token: student1Token });
  assert.equal(ownReport.status, 200);
});

test('4. Attendance roll call, audited correction, and reports', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const rec = await api('/api/attendance/record', {
    method: 'POST',
    token: teacherToken,
    body: JSON.stringify({
      date: today,
      subject_name: 'Biology Roll Call',
      entries: [{ person_id: student1Id, status: 'absent', remarks: 'Not at desk' }],
    }),
  });
  assert.equal(rec.status, 201);
  assert.equal(rec.body.recorded, 1);

  const list = await api(`/api/attendance?date=${today}`, { token: student1Token });
  assert.equal(list.status, 200);
  const row = list.body.records.find((r: any) => r.subject_name === 'Biology Roll Call');
  assert.ok(row);

  const corr = await api(`/api/attendance/${row.id}/correct`, {
    method: 'PATCH',
    token: teacherToken,
    body: JSON.stringify({ status: 'late', correction_reason: 'Arrived from sickbay' }),
  });
  assert.equal(corr.status, 200);
});

test('5. Team 1 exam marks, Kenyan grading, and QR certificate verification', async () => {
  const exam = await api('/api/academics/exams', {
    method: 'POST',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({
      title: 'Term 2 Opener (Team 1)',
      exam_type: 'Team 1',
      term: 'Term 2',
      academic_year: 2027,
      form_class: 'Form 2',
      published: true,
    }),
  });
  assert.equal(exam.status, 201);

  const mark = await api(`/api/academics/exams/${exam.body.session.id}/marks`, {
    method: 'POST',
    token: teacherToken,
    body: JSON.stringify({
      student_id: student1Id,
      subject_name: 'Mathematics',
      score: 86,
    }),
  });
  assert.equal(mark.status, 201);

  const card = await api(`/api/academics/report-card/${student1Id}`, { token: student1Token });
  assert.equal(card.status, 200);
  assert.equal(card.body.reportCards[0].mean_grade, 'A');

  const cert = await api('/api/academics/certificates', {
    method: 'POST',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({
      student_id: student1Id,
      title: 'Top Mathematics Student',
      category: 'Academic Excellence',
      description: 'Achieved 86% (Grade A) in Team 1 assessment.',
    }),
  });
  assert.equal(cert.status, 201);
  assert.ok(cert.body.certificate.qrDataUrl.startsWith('data:image/png'));

  const verify = await api(`/api/academics/verify/${cert.body.certificate.verification_code}`);
  assert.equal(verify.status, 200);
  assert.equal(verify.body.valid, true);
});

test('6. Offline bundle, idempotent sync queue, and offline cached AI mode', async () => {
  const bundle = await api('/api/offline/bundle', { token: student1Token });
  assert.equal(bundle.status, 200);
  assert.ok(Array.isArray(bundle.body.notes));

  const opId = `test-op-${Date.now()}`;
  const sync1 = await api('/api/offline/sync', {
    method: 'POST',
    token: student1Token,
    body: JSON.stringify({
      operations: [
        {
          client_op_id: opId,
          entity_type: 'note_bookmark',
          action: 'toggle',
          payload: { note_id: bundle.body.notes[0].id },
        },
      ],
    }),
  });
  assert.equal(sync1.status, 200);
  assert.equal(sync1.body.synced, 1);

  // Replaying same client_op_id must be skipped idempotently
  const sync2 = await api('/api/offline/sync', {
    method: 'POST',
    token: student1Token,
    body: JSON.stringify({
      operations: [
        {
          client_op_id: opId,
          entity_type: 'note_bookmark',
          action: 'toggle',
          payload: { note_id: bundle.body.notes[0].id },
        },
      ],
    }),
  });
  assert.equal(sync2.status, 200);
  assert.equal(sync2.body.skipped, 1);

  const aiOffline = await api('/api/ai/assist', {
    method: 'POST',
    token: student1Token,
    body: JSON.stringify({
      prompt: 'Explain photosynthesis and chloroplasts',
      mode: 'Concept Explanation',
      subject: 'Biology',
      form_class: 'Form 2',
      language: 'English',
      offline_mode: true,
    }),
  });
  assert.equal(aiOffline.status, 200);
  assert.equal(aiOffline.body.source, 'offline_cache');
  assert.ok(aiOffline.body.response.includes('Chloroplast'));
});

test('7. Login rate limiting protects against brute force attempts', async () => {
  const { resetAllRateLimits } = await import('../server/security.ts');
  resetAllRateLimits();
  for (let i = 0; i < 8; i++) {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'jane.wanjiru', password: 'WrongPassword!' }),
    });
    assert.equal(res.status, 401);
  }
  const blocked = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'jane.wanjiru', password: 'WrongPassword!' }),
  });
  assert.equal(blocked.status, 429);
  resetAllRateLimits();
});

test('8. Legacy EduMesh SQLite database migrates cleanly without losing records', async () => {
  const { migrateFromLegacyEduMesh, getDb } = await import('../server/db.ts');
  const legacyPath = path.join(tmpDir, 'legacy_edumesh.db');
  const legacy = new DatabaseSync(legacyPath);
  legacy.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT, username TEXT UNIQUE, password TEXT, role TEXT, form TEXT);
    CREATE TABLE notes(id INTEGER PRIMARY KEY, title TEXT, subject TEXT, body TEXT, file TEXT, created TEXT);
    CREATE TABLE quizzes(id INTEGER PRIMARY KEY, title TEXT, subject TEXT, created TEXT);
    CREATE TABLE questions(id INTEGER PRIMARY KEY, quiz_id INTEGER, text TEXT, a TEXT, b TEXT, c TEXT, d TEXT, answer TEXT);
    CREATE TABLE assignments(id INTEGER PRIMARY KEY, title TEXT, subject TEXT, instructions TEXT, due TEXT, created TEXT);
  `);
  legacy.prepare("INSERT INTO users(name,username,password,role,form) VALUES('Legacy Learner','legacy_stu1','hash','student','Form 1')").run();
  legacy.prepare("INSERT INTO notes(title,subject,body,created) VALUES('Legacy Osmosis','Biology','Water movement across semi-permeable membrane','2026-06-01')").run();
  legacy.close();

  getDb().prepare("DELETE FROM schema_migrations WHERE version = 'edumesh_v1_import'").run();
  const res = migrateFromLegacyEduMesh(legacyPath);
  assert.equal(res.migrated, true);
  assert.equal(res.summary.users, 1);
  assert.equal(res.summary.notes, 1);
});

test('9. Uploads require authentication except active school logo', async () => {
  const createdAssn = await api('/api/academics/assignments', {
    method: 'POST',
    token: teacherToken,
    body: JSON.stringify({
      title: 'Lab Safety Essay',
      subject: 'Chemistry',
      form_class: 'Form 2',
      instructions: 'Summarize three rules.',
      due_date: '2027-06-20',
    }),
  });
  assert.equal(createdAssn.status, 201);

  const form = new FormData();
  form.append('text', 'Attached essay document');
  form.append('file', new Blob(['Brightstar essay text'], { type: 'text/plain' }), 'essay.txt');

  const submitRes = await fetch(`${baseUrl}/api/academics/assignments/${createdAssn.body.assignment.id}/submit`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${student1Token}` },
    body: form,
  });
  const submitBody = await submitRes.json();
  assert.equal(submitRes.status, 201);
  const uploadedPath = submitBody.submission.file_path as string;
  assert.ok(uploadedPath.startsWith('/uploads/'));

  const unauthFile = await fetch(`${baseUrl}${uploadedPath}`);
  assert.equal(unauthFile.status, 401);

  const authFile = await fetch(`${baseUrl}${uploadedPath}`, {
    headers: { Authorization: `Bearer ${student1Token}` },
  });
  assert.equal(authFile.status, 200);
  assert.equal(await authFile.text(), 'Brightstar essay text');

  // Active school logo remains publicly fetchable for the login screen
  const logoForm = new FormData();
  logoForm.append('logo', new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' }), 'logo.png');
  const logoRes = await fetch(`${baseUrl}/api/admin/logo`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'X-CSRF-Token': adminCsrf,
    },
    body: logoForm,
  });
  const logoBody = await logoRes.json();
  assert.equal(logoRes.status, 200);
  const publicLogo = await fetch(`${baseUrl}${logoBody.logo_url}`);
  assert.equal(publicLogo.status, 200);
});

test('10. Cookie-authenticated mutations strictly enforce session-bound CSRF token', async () => {
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'jane.wanjiru', password: 'StudentPass!2027' }),
  });
  assert.equal(loginRes.status, 200);
  const loginBody = await loginRes.json();
  const setCookie = loginRes.headers.get('set-cookie') || '';
  const sessionCookie = setCookie.split(';')[0];
  assert.ok(sessionCookie.startsWith('somalink_session='));

  // Missing X-CSRF-Token with only static header must fail
  const blocked = await fetch(`${baseUrl}/api/auth/profile`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
      'X-Requested-With': 'SomaLinkSPA',
    },
    body: JSON.stringify({ email: 'attacker@example.com' }),
  });
  assert.equal(blocked.status, 403);

  // Valid X-CSRF-Token succeeds
  const allowed = await fetch(`${baseUrl}/api/auth/profile`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Cookie: sessionCookie,
      'X-CSRF-Token': loginBody.csrfToken,
    },
    body: JSON.stringify({ email: 'jane.wanjiru@brightstar.ac.ke' }),
  });
  assert.equal(allowed.status, 200);
  const allowedBody = await allowed.json();
  assert.equal(allowedBody.user.email, 'jane.wanjiru@brightstar.ac.ke');
});

test('11. Public registration blocks leadership roles and Principal cannot modify or escalate Admin', async () => {
  for (const role of ['principal', 'deputy_principal', 'admin']) {
    const reg = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: `Attempt ${role}`,
        username: `attempt_${role}`,
        password: 'Password!2027',
        role,
        recovery_answer: 'test',
      }),
    });
    assert.equal(reg.status, 400);
  }

  const createPrincipal = await api('/api/admin/users', {
    method: 'POST',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({
      full_name: 'Principal Njeri',
      username: 'principal.njeri',
      password: 'PrincipalPass!2027',
      role: 'principal',
    }),
  });
  assert.equal(createPrincipal.status, 201);

  const pLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'principal.njeri', password: 'PrincipalPass!2027' }),
  });
  assert.equal(pLogin.status, 200);
  const principalToken = pLogin.body.token;

  // Principal cannot create admin
  const pCreateAdmin = await api('/api/admin/users', {
    method: 'POST',
    token: principalToken,
    body: JSON.stringify({
      full_name: 'Rogue Admin',
      username: 'rogue.admin',
      password: 'Password!2027',
      role: 'admin',
    }),
  });
  assert.equal(pCreateAdmin.status, 403);

  // Principal cannot deactivate or modify existing admin
  const pModAdmin = await api(`/api/admin/users/${adminId}`, {
    method: 'PATCH',
    token: principalToken,
    body: JSON.stringify({ status: 'deactivated' }),
  });
  assert.equal(pModAdmin.status, 403);

  // Principal cannot promote another user to admin
  const pPromote = await api(`/api/admin/users/${student2Id}`, {
    method: 'PATCH',
    token: principalToken,
    body: JSON.stringify({ role: 'admin' }),
  });
  assert.equal(pPromote.status, 403);
});

test('12. Lab teacher uses attendance roster and overview while blocked from private report cards', async () => {
  const createLab = await api('/api/admin/users', {
    method: 'POST',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({
      full_name: 'Lab Teacher Otieno',
      username: 'otieno.lab',
      password: 'LabPass!2027',
      role: 'lab_teacher',
    }),
  });
  assert.equal(createLab.status, 201);

  const labLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'otieno.lab', password: 'LabPass!2027' }),
  });
  assert.equal(labLogin.status, 200);
  const labToken = labLogin.body.token;

  const roster = await api('/api/attendance/roster', { token: labToken });
  assert.equal(roster.status, 200);
  assert.ok(Array.isArray(roster.body.students) && roster.body.students.length >= 2);
  assert.deepEqual(roster.body.staff, []);

  const overview = await api('/api/admin/overview', { token: labToken });
  assert.equal(overview.status, 200);

  const reportCard = await api(`/api/academics/report-card/${student1Id}`, { token: labToken });
  assert.equal(reportCard.status, 403);
});

test('13. Password change, CSV formula neutralization, and club leave workflow', async () => {
  const chPass = await api('/api/auth/change-password', {
    method: 'POST',
    token: student1Token,
    body: JSON.stringify({
      current_password: 'StudentPass!2027',
      new_password: 'StudentNewPass!2027',
    }),
  });
  assert.equal(chPass.status, 200);

  const reLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'jane.wanjiru', password: 'StudentNewPass!2027' }),
  });
  assert.equal(reLogin.status, 200);
  student1Token = reLogin.body.token;

  // Register a student with spreadsheet formula characters in name and verify CSV quoting
  await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      full_name: '=SUM(1,2)',
      username: 'formula.student',
      password: 'StudentPass!2027',
      role: 'student',
      form_class: 'Form 2',
      stream: 'West',
      recovery_answer: 'math',
    }),
  });

  const csvRes = await fetch(`${baseUrl}/api/academics/class-analytics.csv`, {
    headers: { Authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(csvRes.status, 200);
  assert.ok((csvRes.headers.get('content-type') || '').includes('text/csv'));
  const csvText = await csvRes.text();
  assert.ok(csvText.includes(`"'=SUM(1,2)"`));

  // Join and leave a club
  const join = await api('/api/clubs/1/join', {
    method: 'POST',
    token: student1Token,
    body: JSON.stringify({ role_in_club: 'Member' }),
  });
  assert.equal(join.status, 201);

  const leave = await api('/api/clubs/1/leave', {
    method: 'DELETE',
    token: student1Token,
  });
  assert.equal(leave.status, 200);
  assert.equal(leave.body.joined, false);
});

test('14. Offline bundle omits quiz answers for students and sync replays quiz_attempt', async () => {
  const quizCreate = await api('/api/academics/quizzes', {
    method: 'POST',
    token: teacherToken,
    body: JSON.stringify({
      title: 'Offline Cell Biology Quiz',
      subject: 'Biology',
      form_class: 'Form 2',
      topic: 'Cell Organelles',
      questions: [
        { text: 'Powerhouse of the cell?', a: 'Mitochondrion', b: 'Ribosome', c: 'Nucleus', d: 'Vacuole', answer: 'a' },
        { text: 'Site of photosynthesis?', a: 'Golgi body', b: 'Chloroplast', c: 'Lysosome', d: 'Centriole', answer: 'b' },
      ],
    }),
  });
  assert.equal(quizCreate.status, 201);
  const quizId = quizCreate.body.quiz.id;

  const bundle = await api('/api/offline/bundle', { token: student1Token });
  assert.equal(bundle.status, 200);
  const bundledQuiz = bundle.body.quizzes.find((q: any) => q.id === quizId);
  assert.ok(bundledQuiz);
  assert.equal(bundledQuiz.questions.length, 2);
  assert.equal(bundledQuiz.questions[0].answer, undefined);

  const answers: Record<string, string> = {};
  answers[String(bundledQuiz.questions[0].id)] = 'a';
  answers[String(bundledQuiz.questions[1].id)] = 'b';

  const syncQuiz = await api('/api/offline/sync', {
    method: 'POST',
    token: student1Token,
    body: JSON.stringify({
      operations: [
        {
          client_op_id: `quiz-op-${Date.now()}`,
          entity_type: 'quiz_attempt',
          action: 'submit',
          payload: { quiz_id: quizId, answers },
        },
      ],
    }),
  });
  assert.equal(syncQuiz.status, 200);
  assert.equal(syncQuiz.body.synced, 1);

  const reportCard = await api(`/api/academics/report-card/${student1Id}`, { token: student1Token });
  assert.equal(reportCard.status, 200);
  const attempt = reportCard.body.quizAttempts.find((a: any) => a.quiz_id === quizId);
  assert.ok(attempt);
  assert.equal(attempt.score, 2);
  assert.equal(attempt.total, 2);
});

test('15. Confidentiality & financial isolation enforce strict role boundaries', async () => {
  // Create Counsellor, Finance Officer, and Discipline Officer via Admin
  const mkUser = async (full_name: string, username: string, role: string) => {
    const cr = await api('/api/admin/users', {
      method: 'POST',
      token: adminToken,
      csrf: adminCsrf,
      body: JSON.stringify({ full_name, username, password: 'RolePass!2027', role }),
    });
    assert.equal(cr.status, 201);
    const lg = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password: 'RolePass!2027' }),
    });
    assert.equal(lg.status, 200);
    return lg.body.token as string;
  };

  const counsellorToken = await mkUser('Ms. Chebet Counsellor', 'chebet.counsellor', 'counsellor');
  const financeToken = await mkUser('Mr. Mutua Bursar', 'mutua.finance', 'finance_officer');
  const disciplineToken = await mkUser('Mr. Kiprop Discipline', 'kiprop.discipline', 'discipline_officer');

  // Counselling confidential cases: counsellor allowed, admin/teacher/student blocked
  const createCase = await api('/api/counselling/cases', {
    method: 'POST',
    token: counsellorToken,
    body: JSON.stringify({
      student_id: student1Id,
      case_title: 'Exam Anxiety Support',
      confidential_notes: 'Weekly breathing and revision schedule agreed.',
    }),
  });
  assert.equal(createCase.status, 201);

  assert.equal((await api('/api/counselling/cases', { token: counsellorToken })).status, 200);
  assert.equal((await api('/api/counselling/cases', { token: adminToken })).status, 403);
  assert.equal((await api('/api/counselling/cases', { token: teacherToken })).status, 403);
  assert.equal((await api('/api/counselling/cases', { token: student1Token })).status, 403);

  // Finance isolation: finance_officer allowed, teacher & student blocked
  const feePay = await api('/api/finance/payments', {
    method: 'POST',
    token: financeToken,
    body: JSON.stringify({
      student_id: student1Id,
      term: 'Term 2',
      academic_year: 2027,
      amount_paid: 12000,
      payment_method: 'M-Pesa Paybill',
      reference_code: 'MPESA-TEST-01',
    }),
  });
  assert.equal(feePay.status, 201);
  assert.ok(feePay.body.payment.receipt_number.startsWith('BSS-RCP-2027-'));
  assert.equal((await api('/api/finance/summary', { token: teacherToken })).status, 403);
  assert.equal((await api('/api/finance/summary', { token: student1Token })).status, 403);

  // Discipline: teacher can report incident, discipline_officer views & resolves, student blocked
  const inc = await api('/api/discipline/incidents', {
    method: 'POST',
    token: teacherToken,
    body: JSON.stringify({
      student_id: student2Id,
      category: 'Uniform',
      severity: 'minor',
      description: 'Missing school tie during morning assembly.',
    }),
  });
  assert.equal(inc.status, 201);
  assert.equal((await api('/api/discipline/incidents', { token: disciplineToken })).status, 200);
  assert.equal((await api('/api/discipline/incidents', { token: student1Token })).status, 403);

  const mv = await api('/api/discipline/movements', {
    method: 'POST',
    token: disciplineToken,
    body: JSON.stringify({
      student_id: student1Id,
      movement_type: 'Medical Exeat',
      destination: 'Brightstar Clinic',
      reason: 'Scheduled dental checkup',
      departure_time: '10:00',
      expected_return: '12:30',
    }),
  });
  assert.equal(mv.status, 201);
  const mvRet = await api(`/api/discipline/movements/${mv.body.movement.id}/return`, {
    method: 'PATCH',
    token: disciplineToken,
    body: JSON.stringify({}),
  });
  assert.equal(mvRet.status, 200);
});

test('16. Teacher assignment scoping, timetable clash detection, and lesson plans', async () => {
  const cr = await api('/api/admin/users', {
    method: 'POST',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({
      full_name: 'Scoped Biology Teacher',
      username: 'scoped.bio',
      password: 'RolePass!2027',
      role: 'teacher',
    }),
  });
  assert.equal(cr.status, 201);
  const scopedTeacherId = cr.body.user.id;
  const scopedLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'scoped.bio', password: 'RolePass!2027' }),
  });
  const scopedToken = scopedLogin.body.token as string;

  // Assign scoped teacher strictly to Form 2 Biology
  const alloc = await api('/api/academics/teacher-assignments', {
    method: 'POST',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({
      teacher_id: scopedTeacherId,
      subject_name: 'Biology',
      form_class: 'Form 2',
      stream: 'All',
    }),
  });
  assert.equal(alloc.status, 201);

  const exams = await api('/api/academics/exams', { token: adminToken });
  const form2SessionId = exams.body.sessions.find((s: any) => s.form_class === 'Form 2').id;

  // Biology succeeds
  const bioMark = await api(`/api/academics/exams/${form2SessionId}/marks`, {
    method: 'POST',
    token: scopedToken,
    body: JSON.stringify({ student_id: student1Id, subject_name: 'Biology', score: 81 }),
  });
  assert.equal(bioMark.status, 201);

  // Chemistry is blocked (403) because teacher is not allocated to Chemistry
  const chemMark = await api(`/api/academics/exams/${form2SessionId}/marks`, {
    method: 'POST',
    token: scopedToken,
    body: JSON.stringify({ student_id: student1Id, subject_name: 'Chemistry', score: 75 }),
  });
  assert.equal(chemMark.status, 403);

  // Timetable clash detection returns 409
  const tt1 = await api('/api/academics/timetables', {
    method: 'POST',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({
      form_class: 'Form 3',
      day_of_week: 'Thursday',
      period_time: '11:00 - 11:40',
      subject_name: 'Physics',
      teacher_name: 'Scoped Biology Teacher',
      room: 'Room 3A',
    }),
  });
  assert.equal(tt1.status, 201);

  const ttClash = await api('/api/academics/timetables', {
    method: 'POST',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({
      form_class: 'Form 4',
      day_of_week: 'Thursday',
      period_time: '11:00 - 11:40',
      subject_name: 'Chemistry',
      teacher_name: 'Another Teacher',
      room: 'Room 3A',
    }),
  });
  assert.equal(ttClash.status, 409);

  // Lesson plan creation and completion toggle
  const lp = await api('/api/academics/lesson-plans', {
    method: 'POST',
    token: scopedToken,
    body: JSON.stringify({
      subject: 'Biology',
      form_class: 'Form 2',
      topic: 'Gaseous Exchange in Plants',
      objectives: 'Identify stomata structure and guard cell mechanism.',
    }),
  });
  assert.equal(lp.status, 201);
  assert.equal(lp.body.plan.status, 'pending');

  const lpDone = await api(`/api/academics/lesson-plans/${lp.body.plan.id}`, {
    method: 'PATCH',
    token: scopedToken,
    body: JSON.stringify({ status: 'completed' }),
  });
  assert.equal(lpDone.status, 200);
});

test('17. HR leave workflow, Library book loans, and Lab apparatus inventory', async () => {
  const mkRole = async (username: string, role: string) => {
    await api('/api/admin/users', {
      method: 'POST',
      token: adminToken,
      csrf: adminCsrf,
      body: JSON.stringify({ full_name: username, username, password: 'RolePass!2027', role }),
    });
    const lg = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password: 'RolePass!2027' }),
    });
    return lg.body.token as string;
  };

  const hrToken = await mkRole('hr.director', 'hr_manager');
  const libToken = await mkRole('chief.librarian', 'librarian');
  const labToken = await mkRole('lab.tech2', 'lab_teacher');

  // HR leave request & approval
  const leaveReq = await api('/api/hr/leaves', {
    method: 'POST',
    token: teacherToken,
    body: JSON.stringify({
      leave_type: 'Medical Leave',
      start_date: '2027-07-01',
      end_date: '2027-07-02',
      reason: 'Outpatient checkup',
    }),
  });
  assert.equal(leaveReq.status, 201);
  const leaveApprove = await api(`/api/hr/leaves/${leaveReq.body.leave.id}`, {
    method: 'PATCH',
    token: hrToken,
    body: JSON.stringify({ status: 'approved', review_notes: 'Covered by deputy.' }),
  });
  assert.equal(leaveApprove.status, 200);

  // Library add book, borrow & return stock verification
  const book = await api('/api/library/books', {
    method: 'POST',
    token: libToken,
    body: JSON.stringify({
      isbn: '978-9966-44-001',
      title: 'KLB Secondary Physics Form 2',
      author: 'Kenya Literature Bureau',
      subject: 'Physics',
      form_class: 'Form 2',
      copies_total: 4,
    }),
  });
  assert.equal(book.status, 201);
  const bookId = book.body.book.id;

  const borrow = await api('/api/library/borrow', {
    method: 'POST',
    token: libToken,
    body: JSON.stringify({ book_id: bookId, borrower_id: student1Id, due_date: '2027-08-01' }),
  });
  assert.equal(borrow.status, 201);

  const booksAfterBorrow = await api('/api/library/books?q=978-9966-44-001', { token: libToken });
  assert.equal(booksAfterBorrow.body.books[0].copies_available, 3);

  const ret = await api(`/api/library/loans/${borrow.body.loan.id}/return`, {
    method: 'PATCH',
    token: libToken,
    body: JSON.stringify({}),
  });
  assert.equal(ret.status, 200);

  const booksAfterReturn = await api('/api/library/books?q=978-9966-44-001', { token: libToken });
  assert.equal(booksAfterReturn.body.books[0].copies_available, 4);

  // Lab inventory
  const inv = await api('/api/laboratory/inventory', {
    method: 'POST',
    token: labToken,
    body: JSON.stringify({
      discipline: 'Physics',
      item_name: 'Digital Ammeter',
      quantity: 3,
      unit: 'pcs',
      min_threshold: 5,
      location: 'Physics Bench 2',
    }),
  });
  assert.equal(inv.status, 201);
  assert.equal(inv.body.item.condition, 'Low Stock');
});

test('18. Parent portal sees only linked child and suspended accounts are blocked with alert', async () => {
  const stu1Adm = (await api('/api/auth/me', { token: student1Token })).body.user.admission_no;

  const parentReg = await api('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      full_name: 'Mrs. Wanjiru Parent',
      username: 'parent.wanjiru',
      password: 'ParentPass!2027',
      role: 'parent',
      linked_admission_no: stu1Adm,
      recovery_answer: 'nakuru',
    }),
  });
  assert.equal(parentReg.status, 201);
  assert.equal(parentReg.body.pendingApproval, true);
  const parentId = parentReg.body.user.id;

  // Approve parent and confirm link to student1
  const approve = await api(`/api/admin/users/${parentId}`, {
    method: 'PATCH',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({ status: 'active' }),
  });
  assert.equal(approve.status, 200);

  const parentLogin = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'parent.wanjiru', password: 'ParentPass!2027' }),
  });
  assert.equal(parentLogin.status, 200);
  const parentToken = parentLogin.body.token as string;

  const portal = await api('/api/parent/overview', { token: parentToken });
  assert.equal(portal.status, 200);
  assert.equal(portal.body.children.length, 1);
  assert.equal(portal.body.children[0].student.id, student1Id);

  // Parent cannot query another student's direct report card
  assert.equal((await api(`/api/academics/report-card/${student2Id}`, { token: parentToken })).status, 403);

  // Suspend parent and verify immediate 403 blocking + alert creation
  const suspend = await api(`/api/admin/users/${parentId}`, {
    method: 'PATCH',
    token: adminToken,
    csrf: adminCsrf,
    body: JSON.stringify({ status: 'suspended' }),
  });
  assert.equal(suspend.status, 200);

  const blockedAttempt = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username: 'parent.wanjiru', password: 'ParentPass!2027' }),
  });
  assert.equal(blockedAttempt.status, 403);

  const alerts = await api('/api/admin/system-alerts', { token: adminToken, csrf: adminCsrf });
  assert.equal(alerts.status, 200);
  assert.ok(alerts.body.alerts.length >= 1);
});


