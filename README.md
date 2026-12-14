# SomaLink 2027 — Learning Without Limits

**School:** Brightstar Integrated Secondary School  
**Platform:** SomaLink 2027 — Complete School Management & Digital Learning Platform

---

## 1. Problem Statement
Many secondary schools experience unreliable or expensive internet connectivity, fragmented paper-based registers, delayed examination processing, and limited access to interactive science practicals and personalized revision guidance. Earlier classroom tools (such as the single-file EduMesh prototype) proved that a local school Wi-Fi server works, but lacked role separation, academic examination grading, attendance audit trails, digital library organization, laboratory records, club management, security hardening, and hybrid live/offline AI support.

## 2. Objectives
1. Provide a unified **central school database** accessible over Brightstar's local Wi-Fi network (offline) and deployable on the public internet (cloud).
2. Support **8 distinct school roles**: System Administrator, Principal, Deputy Principal, Academic Department, Teachers, Laboratory Teachers, Club Patrons, and Students.
3. Preserve and migrate existing data from `edumesh.db` safely without data loss.
4. Deliver end-to-end **Attendance**, **Team 1–3 Examinations & Report Cards**, **QR-Verified Certificates**, **Digital Library & Video Lessons**, **Laboratories with Interactive Virtual Simulations**, **Clubs & Societies**, **School Notices & Messaging**, and a **Dual-Mode AI Assistant**.

## 3. System Architecture & Technology Stack
SomaLink 2027 upgrades the original prototype into a modular full-stack web architecture:
- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 (Brightstar navy blue & white uniform theme, Light & Dark modes, responsive across desktop, tablet, and phone, replaceable official school logo).
- **Backend API (`server.ts` & `server/routes/*`):** Modular Express.js TypeScript routers separated by domain:
  - `auth.ts` — First-run admin claim, scrypt authentication, invitation codes, pending approval, recovery.
  - `admin.ts` — User approvals, activation/deactivation, logo upload, SQLite backups, legacy `edumesh.db` importer, audit logs.
  - `attendance.ts` — Student & staff roll call, audited corrections, daily/weekly/monthly reports.
  - `academics.ts` — Team 1/2/3 & annual exams, Kenyan KCSE grading (A–E, 12–1 pts), printable report cards, quizzes, assignments, timetables, lesson reports, QR-verifiable certificates (`qrcode`).
  - `library.ts` — Searchable KLB-aligned notes, definitions, flashcards, exam points, bookmarks, and teacher video lessons.
  - `laboratory.ts` — Physics, Chemistry, Biology, and Computer Science practical sessions, apparatus, safety, and student observation grading.
  - `clubs.ts` — Club membership, meetings, competitions, achievements, and activity photographs.
  - `communication.ts` — Principal notices, exam/assignment alerts, and direct messages.
  - `ai.ts` — Server-side `@google/genai` (`gemini-4-hydrogen`) Live AI + explicit Offline Cached Knowledge Engine.
  - `offline.ts` — Downloadable study bundle & idempotent offline synchronization queue (`client_op_id`).
- **Database:** SQLite (`data/somalink.db`, WAL mode + foreign keys + transactions) for offline/LAN prototype, plus `migrations/postgres_schema.sql` for cloud PostgreSQL production deployment.

## 4. Local School Server vs. Worldwide Internet Access
- **Local School Wi-Fi / LAN Mode (Offline Prototype):** A school server or teacher laptop runs SomaLink 2027 on port `3000` (`http://<LAN_IP>:3000`). Students connect to the school Wi-Fi router or hotspot and use the central SQLite database with zero mobile data cost.
- **Worldwide Internet Deployment:** The same codebase deploys behind HTTPS (e.g., Cloud Run, Railway, Render, or a VPS with Nginx) with `DATABASE_URL` pointing to PostgreSQL (`migrations/postgres_schema.sql`), `GEMINI_API_KEY` configured in server environment secrets, and `SOMALINK_ADMIN_PASSCODE` / `SOMALINK_TEACHER_CODE` set privately.

## 5. Offline Operation & Synchronization Queue
1. While connected to the school server or internet, users can click **Cache for Offline** in the Digital Library to save notes, flashcards, timetables, and notices into browser storage.
2. When disconnected (or toggled to **Offline Mode**), learners can read cached library notes, flip flashcards, run virtual lab simulations, use the **Offline Cached Study Engine** in the AI tab, and queue actions (bookmarks, video completions, assignment drafts, lab observations).
3. Once reconnected, clicking **Sync** replays queued operations to `/api/offline/sync` inside a database transaction with duplicate protection (`client_op_id`).

## 6. AI Assistant Architecture
- **Live Gemini AI:** Calls `gemini-4-hydrogen` on the server via `@google/genai` using `process.env.GEMINI_API_KEY` (never exposed to browsers). Supports Concept Explanation, Step-by-Step Math, Programming Help, Summaries, Practice Questions, Translations (English/Kiswahili/French), Lesson Plans, Teaching Notes, and Marking Guides.
- **Offline Cached Mode:** Clearly labeled in the UI. Queries the local SQLite Digital Library notes, definitions, exam points, and practice questions. If Live AI is unconfigured or offline, the platform explicitly notifies the user instead of faking an AI response.

## 7. Security Protections
- **Password Hashing:** `crypto.scryptSync` with random 16-byte salts and `crypto.timingSafeEqual` (plus backward-compatible verification for imported Python Werkzeug `scrypt:` and `pbkdf2:sha256:` hashes).
- **Sessions & CSRF:** HMAC-SHA256 signed session tokens, `HttpOnly; SameSite=None; Secure; Partitioned` cookies + in-memory `Authorization: Bearer` headers, `X-CSRF-Token`, and `Origin` header validation.
- **Rate Limiting:** Sliding-window login & recovery throttling (HTTP 429 after 8 failed attempts in 10 minutes).
- **SQL Injection & File Safety:** 100% parameterized prepared SQL statements, `multer` extension allowlists, and `path.resolve` confinement inside `uploads/`.
- **Privacy & Audit Trails:** Students can only access their own private marks, report cards, attendance, and certificates; privileged actions are recorded in `audit_logs`.

## 8. Installation, Running & Testing
```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (see .env.example)
# Set GEMINI_API_KEY, SOMALINK_TEACHER_CODE, and optional SOMALINK_ADMIN_PASSCODE

# 3. Run development / school LAN server on port 3000
npm run dev

# 4. Run automated integration tests
npm test

# 5. Build for production
npm run build
npm start
```

## 9. Limitations & Future Expansion
- **Current Scope Limitations:** Video playback relies on uploaded MP4/WebM files or authorized external links; live Gemini AI requires internet connectivity and a valid `GEMINI_API_KEY`; PostgreSQL deployment uses the provided `migrations/postgres_schema.sql` schema with a future repository driver swap.
- **Planned Expansion:** Modular schema and route separation allow clean addition of School Fees & M-Pesa/Bank Ledger, Parent Guardian Accounts, Boarding & Dormitory Roll Call, Transport Bus Tracking, Automated Timetable Generator, Library/Lab Asset Inventory, Printable Digital Student ID Cards, SMS Alerts, and Mobile Apps.
