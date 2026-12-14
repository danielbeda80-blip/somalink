# SomaLink 2027 — Module-by-Module Explanation for KSEF Presentation

**Project Title:** SomaLink 2027 – Learning Without Limits  
**School:** Brightstar Integrated Secondary School

This guide explains how every part of SomaLink 2027 works in plain, clear language so you can confidently demonstrate and defend the project to KSEF judges.

---

## 1. The Big Picture (How Everything Fits Together)
Think of SomaLink 2027 as a **digital school campus** running from one central server:
- **In a rural or low-internet school:** A teacher laptop or school mini-server connects to a Wi-Fi router. Students open a browser on any phone, tablet, or computer and visit `http://<server-ip>:3000`. All data is saved into **one shared SQLite database** (`data/somalink.db`).
- **On the internet:** The exact same application can be hosted on a cloud server with PostgreSQL (`migrations/postgres_schema.sql`) so students and staff can log in from home.

---

## 2. Backend Modules (`server/` folder)

### A. `server/config.ts` — Central Settings & Grading Scale
- Stores folder paths (`data/`, `uploads/`, `backups/`), school roles, and the **Kenyan Secondary Grading Helper (`computeKenyanGrade`)**.
- Whenever a teacher enters a score (for example `84`), this helper automatically calculates Grade `A`, `12` points, and remarks (`Distinction — Excellent mastery`).

### B. `server/security.ts` — The Security Shield
- **Password Hashing:** Never saves plain passwords. Uses `scrypt` with a random salt so even someone reading the database cannot see passwords. It also understands old `edumesh.db` passwords so existing users can still log in after migration.
- **Rate Limiting:** If someone guesses a wrong password 8 times in 10 minutes, login pauses temporarily (`429 Too Many Requests`) to stop brute-force attacks.
- **Safe File Uploads:** Checks file extensions and locks file downloads strictly inside the `uploads/` folder so nobody can read system files.

### C. `server/db.ts` — The Central School Database & EduMesh Migrator
- Creates all relational tables (Users, Attendance, Exams, Marks, Certificates, Library Notes, Videos, Quizzes, Assignments, Labs, Clubs, Announcements, Messages, Audit Logs, and Sync Queue).
- Turns on **SQLite WAL Mode (`PRAGMA journal_mode = WAL`)** so dozens of students can take quizzes or view notes at the exact same moment without database locking errors.
- Includes `migrateFromLegacyEduMesh()`, which safely copies users, notes, quizzes, and assignments from an older `edumesh.db` file into SomaLink 2027 without deleting anything.

### D. `server/middleware/auth.ts` — Role-Based Gatekeeper
- Checks every request to verify who is logged in and whether their account is `active`.
- Enforces **Role-Based Access Control (RBAC)**: for example, a student can never open another student's report card or the Administrator's user list.

### E. Domain Route Modules (`server/routes/`)
1. `auth.ts`: Handles first-run System Administrator setup, Login, Student/Staff Registration (with invitation codes or pending approval), and Security Question Password Recovery.
2. `admin.ts`: Lets the Principal/Admin approve pending staff, activate/deactivate accounts, upload the official **Brightstar School Logo**, create database backups, import `edumesh.db`, and review the **Security Audit Trail**.
3. `attendance.ts`: Records daily student and teacher attendance (`present`, `absent`, `late`). Any correction requires a written reason that is permanently saved in the audit trail. Generates Daily, Weekly, and Monthly reports.
4. `academics.ts`: Manages **Team 1, Team 2, Team 3, Termly, and Annual exams**, marks entry, printable **Report Cards**, auto-marked **Quizzes**, **Assignments**, **Timetables**, **Lesson Reports**, and **Official Certificates** with unique numbers (`BSS-CERT-2027-0001`) and **QR verification codes**.
5. `library.ts`: Powers the searchable **Digital Library** (KLB summaries, definitions, exam points, flip flashcards, practice questions, bookmarks) and **Educational Videos** with completion tracking.
6. `laboratory.ts`: Manages **Physics, Chemistry, Biology, and Computer Science** practical sessions, apparatus, safety rules, and student observation grading.
7. `clubs.ts`: Manages school clubs, patrons, student memberships, competitions, achievements, and activity photos.
8. `communication.ts`: Handles Principal Notices, Exam/Assignment Reminders, and Teacher–Student direct messages.
9. `ai.ts`: Connects to **Live Gemini AI (`gemini-4-hydrogen`)** on the server when internet + API key are available, OR switches to the **Offline Cached Study Engine** that searches Brightstar's local SQLite library notes without internet.
10. `offline.ts`: Packages notes, videos, timetables, and lab guides for browser caching and replays queued offline student actions safely without duplicates (`client_op_id`).

---

## 3. Frontend Interface (`src/` folder)
- **`App.tsx`:** The main school shell with Brightstar's **navy blue and white** uniform colours, responsive mobile drawer, Light/Dark mode switch, and Online/Offline sync bar.
- **`SchoolLogo.tsx`:** Shows the Brightstar crest by default and automatically switches to the official uploaded logo once uploaded in Administration.
- **`AuthScreen.tsx`:** Handles First-Run Admin Setup, Sign In, Registration, Password Recovery, and **Public Certificate Verification** (anyone can type a certificate code to confirm it is genuine).
- **`DashboardView.tsx`:** Adapts automatically to the user's role (Principal/Admin sees school KPIs and subject bar charts; Students see their own mean score, certificates, and notices).
- **`LaboratoryView.tsx`:** Includes **4 interactive virtual simulations** (Ohm's Law circuit & V-I curve, Acid-Base pH Titration flask, Photosynthesis bubble rate simulator, and Digital Logic Gates) alongside real practical session logs.

---

## 4. Likely Judge Questions & Short Answers
- **Q: How is SomaLink 2027 different from your earlier EduMesh project?**  
  *A: EduMesh only had basic notes, quizzes, and assignments for teachers and students. SomaLink 2027 keeps all EduMesh data via automatic migration while adding 8 school roles, attendance with audit trails, Team 1–3 exams and report cards, QR-verified certificates, 4 science virtual labs, clubs, dual-mode AI, backups, and security protections.*
- **Q: Does the AI still work when there is no internet in class?**  
  *A: Yes, honestly and transparently. When internet and the Gemini API key are active, it uses Live Gemini AI. When offline, students switch to Offline Cached Mode, which searches cached KLB notes, definitions, and practice questions stored locally—and the screen clearly tells them which mode is active.*
- **Q: How do you prevent students from changing grades or seeing other students' results?**  
  *A: Permissions are enforced on the backend server (`requireAuth` and `requireRoles`), not just hidden in buttons. A student requesting another student's ID receives `403 Forbidden`, and every grade/attendance edit is recorded in `audit_logs`.*
