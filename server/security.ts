import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { getSessionSecret, UPLOADS_DIR, type UserRole } from './config.ts';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt2:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash) return false;
  try {
    if (storedHash.startsWith('scrypt2:')) {
      const [, salt, hexHash] = storedHash.split(':');
      if (!salt || !hexHash) return false;
      const derived = crypto.scryptSync(password, salt, 64);
      const expected = Buffer.from(hexHash, 'hex');
      return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    }

    // Legacy Python Werkzeug PBKDF2 compatibility for migrated edumesh.db rows
    if (storedHash.startsWith('pbkdf2:sha256')) {
      const parts = storedHash.split('$');
      if (parts.length !== 3) return false;
      const methodParts = parts[0].split(':');
      const iterations = methodParts[2] ? parseInt(methodParts[2], 10) : 260000;
      const salt = parts[1];
      const hexHash = parts[2];
      const derived = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256');
      const expected = Buffer.from(hexHash, 'hex');
      return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    }

    // Legacy Python Werkzeug scrypt compatibility: scrypt:N:r:p$salt$hexhash
    if (storedHash.startsWith('scrypt:')) {
      const parts = storedHash.split('$');
      if (parts.length !== 3) return false;
      const params = parts[0].split(':');
      const N = parseInt(params[1] || '32768', 10);
      const r = parseInt(params[2] || '8', 10);
      const p = parseInt(params[3] || '1', 10);
      const salt = parts[1];
      const hexHash = parts[2];
      const derived = crypto.scryptSync(password, salt, 64, { N, r, p, maxmem: 128 * 1024 * 1024 });
      const expected = Buffer.from(hexHash, 'hex');
      return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    }
  } catch {
    return false;
  }
  return false;
}

export interface SessionPayload {
  uid: number;
  role: UserRole;
  name: string;
  csrf: string;
  exp: number;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

export function createSessionToken(user: { id: number; role: UserRole; full_name: string }): {
  token: string;
  csrfToken: string;
} {
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const payload: SessionPayload = {
    uid: user.id,
    role: user.role,
    name: user.full_name,
    csrf: csrfToken,
    exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
  };
  const encoded = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return { token: `${encoded}.${sig}`, csrfToken };
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(base64UrlDecode(encoded)) as SessionPayload;
    if (!payload.uid || !payload.role || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function setSessionCookie(res: Response, req: Request, token: string): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  if (isHttps) {
    res.cookie('somalink_session', token, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      partitioned: true,
      maxAge: 1000 * 60 * 60 * 12,
      path: '/',
    });
  } else {
    res.cookie('somalink_session', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 12,
      path: '/',
    });
  }
}

export function clearSessionCookie(res: Response, req: Request): void {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie('somalink_session', {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });
}

// Sliding-window rate limiter for login and recovery endpoints
interface AttemptRecord {
  timestamps: number[];
}

const loginAttempts = new Map<string, AttemptRecord>();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 8;

export function checkRateLimit(key: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const record = loginAttempts.get(key) || { timestamps: [] };
  record.timestamps = record.timestamps.filter((ts) => now - ts < WINDOW_MS);
  loginAttempts.set(key, record);
  if (record.timestamps.length >= MAX_ATTEMPTS) {
    const oldest = record.timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const record = loginAttempts.get(key) || { timestamps: [] };
  record.timestamps = record.timestamps.filter((ts) => now - ts < WINDOW_MS);
  record.timestamps.push(now);
  loginAttempts.set(key, record);
}

export function clearRateLimit(key: string): void {
  loginAttempts.delete(key);
}

export function resetAllRateLimits(): void {
  loginAttempts.clear();
}

// Safe file path confinement inside UPLOADS_DIR
export function resolveUploadPath(filename: string): string | null {
  if (!filename || filename.includes('\0')) return null;
  const cleanName = path.basename(filename);
  const resolved = path.resolve(UPLOADS_DIR, cleanName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) return null;
  return resolved;
}

const ALLOWED_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.pdf',
  '.txt',
  '.md',
  '.csv',
  '.mp4',
  '.webm',
  '.ogg',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '.bin';
    const unique = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
    cb(null, unique);
  },
});

export const uploadMiddleware = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported file type. Allowed: images, PDF, text, CSV, MP4/WebM.'));
      return;
    }
    cb(null, true);
  },
});

export function validateOriginHeader(req: Request, res: Response, next: NextFunction): void {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        res.status(403).json({ error: 'Origin mismatch blocked by CSRF protection.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid origin header.' });
      return;
    }
  }
  next();
}
