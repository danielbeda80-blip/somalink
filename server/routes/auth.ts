import crypto from 'node:crypto';
import { Router } from 'express';
import {
  getAdminEnvPasscode,
  getLanIp,
  getTeacherInviteCode,
  ROLES,
  STAFF_ROLES,
  type UserRole,
} from '../config.ts';
import { createNotification, getDb, logAudit, logSystemAlert } from '../db.ts';
import { requireAuth } from '../middleware/auth.ts';
import {
  checkRateLimit,
  clearRateLimit,
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  recordFailedAttempt,
  setSessionCookie,
  verifyPassword,
} from '../security.ts';

const router = Router();

function safeUserRow(u: Record<string, unknown>) {
  return {
    id: u.id,
    full_name: u.full_name,
    username: u.username,
    email: u.email,
    role: u.role,
    status: u.status,
    admission_no: u.admission_no,
    staff_id: u.staff_id,
    form_class: u.form_class,
    stream: u.stream,
    recovery_question: u.recovery_question,
    created_at: u.created_at,
    last_login: u.last_login,
  };
}

router.get('/status', (_req, res) => {
  const db = getDb();
  const hasAdmin = Boolean(db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get());
  const hasEnvAdminPasscode = Boolean(getAdminEnvPasscode());
  const settings = db.prepare('SELECT * FROM school_settings WHERE id = 1').get();
  res.json({
    needsAdminClaim: !hasAdmin && !hasEnvAdminPasscode,
    hasEnvAdminPasscode,
    schoolSettings: settings,
    lanIp: getLanIp(),
  });
});

// One-time bootstrap route for claiming the first System Administrator account when SOMALINK_ADMIN_PASSCODE is unset
router.post('/claim-admin', (req, res) => {
  const db = getDb();
  const envPass = getAdminEnvPasscode();
  if (envPass) {
    res.status(409).json({ error: 'System Administrator passcode is managed by environment configuration.' });
    return;
  }
  const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin'").get();
  if (existingAdmin) {
    res.status(409).json({ error: 'System Administrator account has already been claimed.' });
    return;
  }

  const fullName = String(req.body?.full_name || 'System Administrator').trim();
  const username = String(req.body?.username || 'admin').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const email = String(req.body?.email || 'admin@brightstar.ac.ke').trim();
  const recoveryQuestion = String(req.body?.recovery_question || 'School motto keyword?').trim();
  const recoveryAnswer = String(req.body?.recovery_answer || 'brightstar').trim().toLowerCase();

  if (username.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, ., _, -).' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Administrator password must be at least 8 characters.' });
    return;
  }

  try {
    const info = db
      .prepare(
        `INSERT INTO users (
           full_name, username, email, password_hash, role, status,
           staff_id, recovery_question, recovery_answer_hash, last_login
         ) VALUES (?, ?, ?, ?, 'admin', 'active', 'BSS-ADM-001', ?, ?, datetime('now'))`
      )
      .run(fullName, username, email, hashPassword(password), recoveryQuestion, hashPassword(recoveryAnswer));

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<
      string,
      unknown
    >;

    const { token, csrfToken } = createSessionToken({
      id: Number(user.id),
      role: 'admin',
      full_name: String(user.full_name),
    });
    setSessionCookie(res, req, token);
    logAudit({
      userId: Number(user.id),
      actorName: String(user.full_name),
      actorRole: 'admin',
      action: 'CLAIM_ADMIN',
      entityType: 'users',
      entityId: Number(user.id),
      details: 'First-run System Administrator account claimed',
      ipAddress: req.ip,
    });

    res.status(201).json({
      user: safeUserRow(user),
      token,
      csrfToken,
    });
  } catch (err) {
    res.status(409).json({ error: 'That username is already taken. Choose another admin username.' });
  }
});

router.post('/login', (req, res) => {
  const identifier = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');

  if (!identifier || !password) {
    res.status(400).json({ error: 'Username/Admission No and password are required.' });
    return;
  }

  const rateKey = `login:${req.ip}:${identifier.toLowerCase()}`;
  const limit = checkRateLimit(rateKey);
  if (!limit.allowed) {
    logSystemAlert({
      severity: 'critical',
      category: 'RATE_LIMIT_LOCKOUT',
      message: `Login rate limit triggered for ${identifier}`,
      actorName: identifier,
      ipAddress: req.ip,
    });
    res.status(429).json({
      error: `Too many failed login attempts. Try again in ${limit.retryAfterSec} seconds.`,
      retryAfterSec: limit.retryAfterSec,
    });
    return;
  }

  const db = getDb();
  const envAdminPass = getAdminEnvPasscode();

  // If SOMALINK_ADMIN_PASSCODE is configured and user signs in as 'admin', verify env passcode directly
  let user = db
    .prepare(
      `SELECT * FROM users
       WHERE LOWER(username) = LOWER(?)
          OR LOWER(COALESCE(admission_no, '')) = LOWER(?)
          OR LOWER(COALESCE(staff_id, '')) = LOWER(?)`
    )
    .get(identifier, identifier, identifier) as Record<string, unknown> | undefined;

  if (envAdminPass && identifier.toLowerCase() === 'admin') {
    const a = Buffer.from(password);
    const b = Buffer.from(envAdminPass);
    const matchesEnv = a.length === b.length && crypto.timingSafeEqual(a, b);
    if (matchesEnv) {
      if (!user) {
        const info = db
          .prepare(
            `INSERT INTO users (full_name, username, email, password_hash, role, status, staff_id)
             VALUES ('System Administrator', 'admin', 'admin@brightstar.ac.ke', ?, 'admin', 'active', 'BSS-ADM-001')`
          )
          .run(hashPassword(envAdminPass));
        user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid)) as Record<
          string,
          unknown
        >;
      }
      clearRateLimit(rateKey);
      db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(Number(user.id));
      const { token, csrfToken } = createSessionToken({
        id: Number(user.id),
        role: user.role as UserRole,
        full_name: String(user.full_name),
      });
      setSessionCookie(res, req, token);
      logAudit({
        userId: Number(user.id),
        actorName: String(user.full_name),
        actorRole: String(user.role),
        action: 'LOGIN',
        entityType: 'users',
        entityId: Number(user.id),
        details: 'Admin login via configured environment passcode',
        ipAddress: req.ip,
      });
      res.json({ user: safeUserRow(user), token, csrfToken });
      return;
    }
  }

  if (!user || !verifyPassword(password, String(user.password_hash))) {
    recordFailedAttempt(rateKey);
    logAudit({
      actorName: identifier,
      actorRole: 'anonymous',
      action: 'LOGIN_FAILED',
      entityType: 'users',
      details: `Failed login attempt for ${identifier}`,
      ipAddress: req.ip,
    });
    res.status(401).json({ error: 'Invalid credentials. Please check your username/ID and password.' });
    return;
  }

  if (user.status === 'pending') {
    res.status(403).json({ error: 'Your account is awaiting administrator approval.' });
    return;
  }
  if (user.status === 'suspended') {
    res.status(403).json({ error: 'This account has been suspended. Please contact the System Administrator.' });
    return;
  }
  if (user.status !== 'active') {
    res.status(403).json({ error: 'This account has been deactivated. Please contact the school office.' });
    return;
  }

  clearRateLimit(rateKey);
  db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(Number(user.id));

  const { token, csrfToken } = createSessionToken({
    id: Number(user.id),
    role: user.role as UserRole,
    full_name: String(user.full_name),
  });
  setSessionCookie(res, req, token);

  logAudit({
    userId: Number(user.id),
    actorName: String(user.full_name),
    actorRole: String(user.role),
    action: 'LOGIN',
    entityType: 'users',
    entityId: Number(user.id),
    details: 'Signed in successfully',
    ipAddress: req.ip,
  });

  res.json({ user: safeUserRow(user), token, csrfToken });
});

router.post('/register', (req, res) => {
  const fullName = String(req.body?.full_name || '').trim();
  const username = String(req.body?.username || '').trim().toLowerCase();
  const email = String(req.body?.email || '').trim();
  const password = String(req.body?.password || '');
  const requestedRole = String(req.body?.role || 'student').trim().toLowerCase() as UserRole;
  const formClass = String(req.body?.form_class || '').trim();
  const stream = String(req.body?.stream || 'North').trim();
  const inviteCode = String(req.body?.invite_code || '').trim();
  const recoveryQuestion = String(req.body?.recovery_question || 'Favourite school subject?').trim();
  const recoveryAnswer = String(req.body?.recovery_answer || '').trim().toLowerCase();

  if (!fullName || !username || !password) {
    res.status(400).json({ error: 'Full name, username, and password are required.' });
    return;
  }
  if (username.length < 3 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, ., _, -).' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }
  const SELF_REGISTER_ROLES: UserRole[] = [
    'student',
    'teacher',
    'lab_teacher',
    'club_patron',
    'academic_dept',
    'parent',
  ];
  if (!SELF_REGISTER_ROLES.includes(requestedRole)) {
    logSystemAlert({
      severity: 'warning',
      category: 'PRIVILEGE_REGISTER_BLOCKED',
      message: `Public registration rejected privileged role "${requestedRole}" for username "${username}"`,
      actorName: username,
      ipAddress: req.ip,
    });
    res.status(400).json({
      error: 'Leadership, finance, HR, discipline, and administrator accounts must be provisioned by the System Administrator.',
    });
    return;
  }
  if (!recoveryAnswer) {
    res.status(400).json({ error: 'Please provide a password recovery answer.' });
    return;
  }

  const requestedAdmissionNo = String(req.body?.admission_no || '').trim().toUpperCase();
  const requestedStaffId = String(req.body?.staff_id || '').trim().toUpperCase();
  const linkedAdmissionNo = String(req.body?.linked_admission_no || '').trim().toUpperCase();

  const db = getDb();
  let status: 'active' | 'pending' = 'active';
  let admissionNo: string | null = null;
  let staffId: string | null = null;

  if (requestedRole === 'student') {
    if (!formClass) {
      res.status(400).json({ error: 'Students must select their class/form.' });
      return;
    }
    if (inviteCode) {
      const inv = db
        .prepare("SELECT * FROM invitation_codes WHERE code = ? AND active = 1 AND uses < max_uses AND target_role IN ('student', 'any')")
        .get(inviteCode) as { id: number } | undefined;
      if (!inv) {
        res.status(400).json({ error: 'Invalid or exhausted student registration code.' });
        return;
      }
      db.prepare('UPDATE invitation_codes SET uses = uses + 1 WHERE id = ?').run(inv.id);
    }
    if (requestedAdmissionNo) {
      const existsAdm = db.prepare('SELECT id FROM users WHERE UPPER(admission_no) = ?').get(requestedAdmissionNo);
      if (existsAdm) {
        res.status(409).json({ error: 'That admission number is already registered.' });
        return;
      }
      admissionNo = requestedAdmissionNo;
    } else {
      const countRow = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'student'").get() as { c: number };
      const seq = String(countRow.c + 1).padStart(3, '0');
      admissionNo = `BSS-2027-${seq}-${crypto.randomInt(10, 99)}`;
    }
  } else if (requestedRole === 'parent') {
    // Parent/guardian self-registrations wait for Admin verification & student linkage
    status = 'pending';
  } else if (STAFF_ROLES.includes(requestedRole)) {
    let codeValid = false;
    let matchedInviteId: number | null = null;
    if (inviteCode) {
      if (inviteCode === getTeacherInviteCode() && requestedRole === 'teacher') {
        codeValid = true;
      } else {
        const inv = db
          .prepare('SELECT * FROM invitation_codes WHERE code = ? AND active = 1 AND uses < max_uses')
          .get(inviteCode) as { id: number; target_role: string } | undefined;
        if (inv && (inv.target_role === requestedRole || inv.target_role === 'any')) {
          codeValid = true;
          matchedInviteId = inv.id;
        }
      }
      if (!codeValid) {
        res.status(400).json({ error: 'Invalid or exhausted staff invitation code.' });
        return;
      }
      if (matchedInviteId) {
        db.prepare('UPDATE invitation_codes SET uses = uses + 1 WHERE id = ?').run(matchedInviteId);
      }
      status = 'active';
    } else {
      status = 'pending';
    }
    if (requestedStaffId) {
      const existsStf = db.prepare('SELECT id FROM users WHERE UPPER(staff_id) = ?').get(requestedStaffId);
      if (existsStf) {
        res.status(409).json({ error: 'That staff ID is already registered.' });
        return;
      }
      staffId = requestedStaffId;
    } else {
      const staffCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role != 'student' AND role != 'parent'").get() as {
        c: number;
      };
      staffId = `BSS-STF-${String(staffCount.c + 1).padStart(3, '0')}`;
    }
  }

  try {
    const info = db
      .prepare(
        `INSERT INTO users (
           full_name, username, email, password_hash, role, status,
           admission_no, staff_id, form_class, stream, recovery_question, recovery_answer_hash
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        fullName,
        username,
        email,
        hashPassword(password),
        requestedRole,
        status,
        admissionNo,
        staffId,
        requestedRole === 'student' ? formClass : '',
        requestedRole === 'student' ? stream : '',
        recoveryQuestion,
        hashPassword(recoveryAnswer)
      );

    const newId = Number(info.lastInsertRowid);
    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(newId) as Record<string, unknown>;

    if (requestedRole === 'parent' && linkedAdmissionNo) {
      const targetStudent = db
        .prepare("SELECT id FROM users WHERE UPPER(admission_no) = ? AND role = 'student'")
        .get(linkedAdmissionNo) as { id: number } | undefined;
      if (targetStudent) {
        db.prepare(
          'INSERT OR IGNORE INTO parent_student_links (parent_id, student_id, relationship, verified_by) VALUES (?, ?, ?, NULL)'
        ).run(newId, targetStudent.id, 'Parent / Guardian');
      }
    }

    logAudit({
      userId: newId,
      actorName: fullName,
      actorRole: requestedRole,
      action: 'REGISTER',
      entityType: 'users',
      entityId: newId,
      details:
        status === 'pending'
          ? `Registered pending approval${linkedAdmissionNo ? ` (requested student ${linkedAdmissionNo})` : ''}`
          : 'Registered and activated',
      ipAddress: req.ip,
    });

    if (status === 'pending') {
      createNotification({
        targetRole: 'admin',
        title: `New ${requestedRole} approval request`,
        body: `${fullName} (@${username}) registered${linkedAdmissionNo ? ` requesting link to ${linkedAdmissionNo}` : ''} and awaits approval.`,
        category: 'Account Approval',
        linkTab: 'admin',
      });
      res.status(201).json({
        pendingApproval: true,
        message:
          requestedRole === 'parent'
            ? 'Parent/Guardian account created and queued for Administrator verification and student linking.'
            : 'Staff account created and queued for Administrator/Principal approval.',
        user: safeUserRow(created),
      });
      return;
    }

    const { token, csrfToken } = createSessionToken({
      id: newId,
      role: requestedRole,
      full_name: fullName,
    });
    setSessionCookie(res, req, token);
    res.status(201).json({
      pendingApproval: false,
      user: safeUserRow(created),
      token,
      csrfToken,
    });
  } catch {
    res.status(409).json({ error: 'That username is already registered. Please choose another.' });
  }
});

router.post('/recover/question', (req, res) => {
  const identifier = String(req.body?.username || '').trim();
  if (!identifier) {
    res.status(400).json({ error: 'Enter your username or admission/staff ID.' });
    return;
  }
  const db = getDb();
  const user = db
    .prepare(
      `SELECT recovery_question FROM users
       WHERE LOWER(username) = LOWER(?)
          OR LOWER(COALESCE(admission_no, '')) = LOWER(?)
          OR LOWER(COALESCE(staff_id, '')) = LOWER(?)`
    )
    .get(identifier, identifier, identifier) as { recovery_question?: string } | undefined;

  if (!user || !user.recovery_question) {
    res.status(404).json({ error: 'Account not found or no recovery question configured.' });
    return;
  }
  res.json({ recovery_question: user.recovery_question });
});

router.post('/recover/reset', (req, res) => {
  const identifier = String(req.body?.username || '').trim();
  const answer = String(req.body?.recovery_answer || '').trim().toLowerCase();
  const newPassword = String(req.body?.new_password || '');

  const rateKey = `recover:${req.ip}:${identifier.toLowerCase()}`;
  const limit = checkRateLimit(rateKey);
  if (!limit.allowed) {
    res.status(429).json({ error: `Too many recovery attempts. Wait ${limit.retryAfterSec} seconds.` });
    return;
  }

  if (!identifier || !answer || newPassword.length < 8) {
    res.status(400).json({ error: 'Provide username/ID, recovery answer, and a new password (min 8 chars).' });
    return;
  }

  const db = getDb();
  const user = db
    .prepare(
      `SELECT id, full_name, role, recovery_answer_hash FROM users
       WHERE LOWER(username) = LOWER(?)
          OR LOWER(COALESCE(admission_no, '')) = LOWER(?)
          OR LOWER(COALESCE(staff_id, '')) = LOWER(?)`
    )
    .get(identifier, identifier, identifier) as
    | { id: number; full_name: string; role: string; recovery_answer_hash: string }
    | undefined;

  if (!user || !verifyPassword(answer, user.recovery_answer_hash)) {
    recordFailedAttempt(rateKey);
    res.status(401).json({ error: 'Recovery answer does not match our records.' });
    return;
  }

  clearRateLimit(rateKey);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
  logAudit({
    userId: user.id,
    actorName: user.full_name,
    actorRole: user.role,
    action: 'PASSWORD_RECOVERED',
    entityType: 'users',
    entityId: user.id,
    details: 'Password reset via recovery question',
    ipAddress: req.ip,
  });
  res.json({ message: 'Password updated successfully. You may now sign in.' });
});

router.post('/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const full = db.prepare('SELECT * FROM users WHERE id = ?').get(req.currentUser!.id) as Record<string, unknown> | undefined;
  res.json({
    user: full ? safeUserRow(full) : req.currentUser,
    csrfToken: req.auth?.csrf,
  });
});

router.patch('/profile', requireAuth, (req, res) => {
  const email = String(req.body?.email || '').trim();
  const recoveryQuestion = String(req.body?.recovery_question || '').trim();
  const recoveryAnswer = String(req.body?.recovery_answer || '').trim().toLowerCase();
  const db = getDb();

  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.currentUser!.id) as Record<string, unknown>;
  const nextEmail = email !== '' ? email : String(existing.email || '');
  const nextQuestion = recoveryQuestion || String(existing.recovery_question || '');

  if (recoveryAnswer) {
    db.prepare(
      'UPDATE users SET email = ?, recovery_question = ?, recovery_answer_hash = ? WHERE id = ?'
    ).run(nextEmail, nextQuestion, hashPassword(recoveryAnswer), req.currentUser!.id);
  } else {
    db.prepare('UPDATE users SET email = ?, recovery_question = ? WHERE id = ?').run(
      nextEmail,
      nextQuestion,
      req.currentUser!.id
    );
  }

  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'UPDATE_PROFILE',
    entityType: 'users',
    entityId: req.currentUser!.id,
    details: 'Updated profile email/recovery settings',
    ipAddress: req.ip,
  });

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.currentUser!.id) as Record<string, unknown>;
  res.json({ user: safeUserRow(updated) });
});

router.post('/change-password', requireAuth, (req, res) => {
  const currentPassword = String(req.body?.current_password || '');
  const newPassword = String(req.body?.new_password || '');

  if (!currentPassword || newPassword.length < 8) {
    res.status(400).json({ error: 'Provide your current password and a new password (min 8 characters).' });
    return;
  }

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.currentUser!.id) as Record<string, unknown> | undefined;
  if (!user || !verifyPassword(currentPassword, String(user.password_hash))) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.currentUser!.id);
  logAudit({
    userId: req.currentUser!.id,
    actorName: req.currentUser!.full_name,
    actorRole: req.currentUser!.role,
    action: 'CHANGE_PASSWORD',
    entityType: 'users',
    entityId: req.currentUser!.id,
    details: 'User changed own account password',
    ipAddress: req.ip,
  });

  res.json({ message: 'Password updated successfully.' });
});

export default router;
