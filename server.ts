import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { getLanIp, ROOT_DIR, UPLOADS_DIR } from './server/config.ts';
import { getDb, initDatabase } from './server/db.ts';
import { requireAuth } from './server/middleware/auth.ts';
import academicsRouter from './server/routes/academics.ts';
import adminRouter from './server/routes/admin.ts';
import aiRouter from './server/routes/ai.ts';
import attendanceRouter from './server/routes/attendance.ts';
import authRouter from './server/routes/auth.ts';
import clubsRouter from './server/routes/clubs.ts';
import communicationRouter from './server/routes/communication.ts';
import counsellingRouter from './server/routes/counselling.ts';
import disciplineRouter from './server/routes/discipline.ts';
import financeRouter from './server/routes/finance.ts';
import hrRouter from './server/routes/hr.ts';
import laboratoryRouter from './server/routes/laboratory.ts';
import libraryRouter from './server/routes/library.ts';
import offlineRouter from './server/routes/offline.ts';
import parentRouter from './server/routes/parent.ts';
import { resolveUploadPath, validateOriginHeader } from './server/security.ts';

export async function createApp(options?: { skipVite?: boolean }) {
  initDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(validateOriginHeader);

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, platform: 'SomaLink 2027', school: 'Brightstar Integrated Secondary School' });
  });

  // Modular domain route registration
  app.use('/api/auth', authRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/attendance', attendanceRouter);
  app.use('/api/academics', academicsRouter);
  app.use('/api/library', libraryRouter);
  app.use('/api/laboratory', laboratoryRouter);
  app.use('/api/clubs', clubsRouter);
  app.use('/api/communication', communicationRouter);
  app.use('/api/ai', aiRouter);
  app.use('/api/offline', offlineRouter);
  app.use('/api/hr', hrRouter);
  app.use('/api/discipline', disciplineRouter);
  app.use('/api/counselling', counsellingRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/parent', parentRouter);

  // Safe confined file serving from uploads/ (public only for active school logo, authenticated otherwise)
  app.get('/uploads/:filename', (req, res, next) => {
    const cleanName = path.basename(String(req.params.filename || ''));
    const db = getDb();
    const settings = db.prepare('SELECT logo_url FROM school_settings WHERE id = 1').get() as
      | { logo_url?: string }
      | undefined;
    const isActiveLogo = Boolean(settings?.logo_url && settings.logo_url === `/uploads/${cleanName}`);

    const serveFile = () => {
      const resolved = resolveUploadPath(cleanName);
      if (!resolved || !fs.existsSync(resolved)) {
        res.status(404).json({ error: 'Uploaded file not found.' });
        return;
      }
      res.sendFile(resolved);
    };

    if (isActiveLogo) {
      serveFile();
      return;
    }

    requireAuth(req, res, (err) => {
      if (err) {
        next(err);
        return;
      }
      serveFile();
    });
  });

  // API error handler
  app.use('/api', (err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(400).json({ error: err.message || 'Bad request.' });
  });

  if (!options?.skipVite) {
    const distDir = path.join(ROOT_DIR, 'dist');
    const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

    if (isProd) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  return app;
}

const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isMain) {
  const PORT = Number(process.env.PORT || 3000);
  createApp().then((app) => {
    app.listen(PORT, '0.0.0.0', () => {
      const ip = getLanIp();
      console.log(
        `\n  SomaLink 2027 — Brightstar Integrated Secondary School\n  Local URL:  http://localhost:${PORT}\n  School LAN: http://${ip}:${PORT}\n  Uploads:    ${UPLOADS_DIR}\n`
      );
    });
  });
}
