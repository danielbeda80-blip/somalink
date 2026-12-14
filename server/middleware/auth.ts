import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '../config.ts';
import { getDb, logSystemAlert } from '../db.ts';
import { parseCookies, verifySessionToken, type SessionPayload } from '../security.ts';

export interface AuthenticatedUser {
  id: number;
  full_name: string;
  username: string;
  email: string;
  role: UserRole;
  status: string;
  admission_no: string | null;
  staff_id: string | null;
  form_class: string;
  stream: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: SessionPayload;
      currentUser?: AuthenticatedUser;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  let token = '';
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.somalink_session) {
      token = cookies.somalink_session;
      usedCookie = true;
    }
  }

  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  // Enforce session-bound CSRF token on mutating requests when authenticated via cookie
  if (usedCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const csrfHeader = req.headers['x-csrf-token'];
    if (!csrfHeader || csrfHeader !== payload.csrf) {
      logSystemAlert({
        severity: 'warning',
        category: 'CSRF_BLOCKED',
        message: `Blocked cookie mutation without valid CSRF token on ${req.method} ${req.originalUrl}`,
        ipAddress: req.ip,
      });
      res.status(403).json({ error: 'CSRF validation failed.' });
      return;
    }
  }

  const db = getDb();
  const user = db
    .prepare(
      `SELECT id, full_name, username, email, role, status, admission_no, staff_id, form_class, stream
       FROM users WHERE id = ?`
    )
    .get(payload.uid) as AuthenticatedUser | undefined;

  if (!user) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }

  if (user.status === 'pending') {
    res.status(403).json({ error: 'Your account is pending approval by the school administrator.' });
    return;
  }

  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Your account has been suspended. Please contact the school administrator.' });
    return;
  }

  if (user.status !== 'active') {
    res.status(403).json({ error: 'Your account has been deactivated. Contact the administrator.' });
    return;
  }

  req.auth = payload;
  req.currentUser = user;
  next();
}

export function requireRoles(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.currentUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(req.currentUser.role)) {
      logSystemAlert({
        severity: 'warning',
        category: 'ACCESS_DENIED',
        message: `Role ${req.currentUser.role} denied access to ${req.method} ${req.originalUrl}`,
        actorName: req.currentUser.username,
        ipAddress: req.ip,
      });
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
