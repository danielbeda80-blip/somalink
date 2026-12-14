# Security Summary

## Reviewed Files
- `/server.ts`
- `/server/middleware/auth.ts`
- `/server/routes/admin.ts`
- `/server/routes/auth.ts`
- `/server/routes/attendance.ts`
- `/server/routes/academics.ts`
- `/server/routes/library.ts`
- `/server/routes/clubs.ts`
- `/server/routes/offline.ts`
- `/src/lib/api.ts`
- `/src/App.tsx`
- `/src/components/AuthScreen.tsx`
- `/src/components/AdminView.tsx`
- `/src/components/AcademicsView.tsx`
- `/src/components/AttendanceView.tsx`
- `/src/components/DashboardView.tsx`

## Issues Resolved
| Severity | Issue | Fix Summary |
| --- | --- | --- |
| High | Uploaded student assignment files and lab/club attachments under `/uploads/:filename` were publicly readable without authentication. | Added `requireAuth` enforcement to `GET /uploads/:filename` in `/server.ts`, permitting unauthenticated access exclusively for the active `school_settings.logo_url` file used on the sign-in screen. |
| High | Cookie-authenticated mutating requests accepted a static `X-Requested-With: SomaLinkSPA` header instead of a per-session CSRF token, and initial page reloads via HttpOnly cookie did not refresh the client's in-memory CSRF token. | Removed the static header bypass in `/server/middleware/auth.ts` so cookie-authenticated `POST`/`PATCH`/`DELETE` requests strictly require `X-CSRF-Token` matching `payload.csrf`. Updated `/src/lib/api.ts` and `/src/App.tsx` to store `csrfToken` from `/api/auth/me` on bootstrap. |
| High | Public self-registration permitted requesting leadership roles (`principal`, `deputy_principal`), and non-admin leadership could create, modify, deactivate, or escalate accounts to `admin`. | Restricted `POST /api/auth/register` in `/server/routes/auth.ts` to `'student' | 'teacher' | 'lab_teacher' | 'club_patron' | 'academic_dept'` and updated `/src/components/AuthScreen.tsx`. Added explicit `admin`-only checks in `/server/routes/admin.ts` (`POST /api/admin/users`, `PATCH /api/admin/users/:id`, and `POST /api/admin/invitations`) preventing non-admins from provisioning, editing, or promoting `admin` accounts. |
| Medium | Non-academic staff (`lab_teacher`, `club_patron`) could hit `GET /api/academics/report-card/:studentId` and lacked a scoped student roll-call roster endpoint. | Restricted `GET /api/academics/report-card/:studentId` in `/server/routes/academics.ts` to the owning student or `ACADEMIC_STAFF_ROLES`, and added `GET /api/attendance/roster` in `/server/routes/attendance.ts` for attendance, lab, and club workflows. |
| Medium | Exported CSV analytics lacked formula-injection neutralization for user-supplied names. | Added leading formula-prefix (`=`, `+`, `-`, `@`, `\t`, `\r`) neutralization in `GET /api/academics/class-analytics.csv`. |

## Safeguards Verified
- **Password Hashing & Self-Service Recovery:** Scrypt salted hashing (`hashPassword`/`verifyPassword`), rate limiting on login and recovery resets, and authenticated current-password verification on `POST /api/auth/change-password`.
- **Quiz Answer Confidentiality:** Both `GET /api/academics/quizzes/:id` and `GET /api/offline/bundle` omit the `answer` column for student sessions, with grading executed server-side.
- **SQLite Parameterization & Audit Trail:** All queries across backend routes use bound parameters, transactional writes for roll calls, exam marks, quizzes, and offline queue sync, plus persistent `audit_logs` records for administrative and academic mutations.
- **Path Traversal Prevention:** `resolveUploadPath` and `path.basename` confine uploaded file and backup downloads strictly within configured directories.

## PoC Verification

### 1. Authenticated Uploads Protection
- **Verification:** Student submits a file attachment (`essay.txt`) to `POST /api/academics/assignments/:id/submit`, receiving `/uploads/<filename>`.
- **Expected & Observed:** Unauthenticated `GET /uploads/<filename>` returns `401 Unauthorized`; authenticated `GET /uploads/<filename>` returns `200 OK` with the file contents. Unauthenticated `GET` for the active school logo returns `200 OK`.

### 2. Strict Cookie CSRF Enforcement
- **Verification:** User signs in via `POST /api/auth/login`, receives an HttpOnly `somalink_session` cookie and `csrfToken`, and sends `PATCH /api/auth/profile` with the cookie and `X-Requested-With: SomaLinkSPA` but without `X-CSRF-Token`.
- **Expected & Observed:** Request is rejected with `403 Forbidden` (`CSRF validation failed`). Repeating with the matching `X-CSRF-Token` succeeds with `200 OK`.

### 3. Registration & Admin Privilege Boundaries
- **Verification:** Unauthenticated `POST /api/auth/register` attempts with `role: "principal"`, `"deputy_principal"`, and `"admin"` are submitted; separately, a `principal` account attempts to create an `admin`, modify the existing `admin` account, or promote an existing user to `admin`.
- **Expected & Observed:** Self-registration of leadership/admin roles returns `400 Bad Request`. Principal attempts to create, modify, or escalate `admin` accounts return `403 Forbidden`.

### 4. Role Scoping, CSV Neutralization & Offline Quiz Sync
- **Verification:** Automated test suite (`npm test`, 14 integration tests) verifies `lab_teacher` access to `GET /api/attendance/roster` (`200`) vs. `GET /api/academics/report-card/:studentId` (`403`), formula-prefix escaping (`"'=SUM(1,2)"`) in `GET /api/academics/class-analytics.csv`, and idempotent offline `quiz_attempt` sync scoring.
