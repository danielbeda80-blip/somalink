# EduMesh — Offline-First Digital Learning Network

**Vision:** Learning without limits, even without internet.

EduMesh helps schools with limited or unreliable internet connect teachers and students through a local Wi-Fi network. A teacher's laptop runs the server; students connect using the school's Wi-Fi or hotspot and open EduMesh in a browser. Normal classroom use does not require internet after setup.

## Features
- Student and teacher self-registration with role-based access.
- Teacher accounts protected by an invitation code.
- Secure password hashing and SQLite account storage.
- Teacher and student dashboards.
- Digital notes with file attachments.
- Multiple-choice quizzes with automatic marking.
- Assignment submission and teacher grading.
- Student progress and performance reports.
- CSV report export.
- Multiple devices connected to one local server.

## Setup
Install Flask (internet is needed only for the initial installation):
```bash
pip install -r requirements.txt
```

## Configure teacher registration
Set a private invitation code before starting the server.

Windows PowerShell:
```powershell
$env:EDUMESH_TEACHER_CODE="your-private-school-code"
```

Linux/macOS:
```bash
export EDUMESH_TEACHER_CODE="your-private-school-code"
```

If not configured, the development default is `EDUMESH-TEACHER-2026`. **Change this before using EduMesh in a real school.**

## Run
1. Start the teacher laptop's Wi-Fi hotspot, or connect it and student devices to the same router.
2. Open a terminal in the `edumesh` folder.
3. Run:
   ```bash
   python app.py
   ```
4. On the teacher laptop, open `http://localhost:5000`.
5. Students open the LAN address printed in the terminal, using a browser on their phones/tablets/laptops.
6. Select **Create an account** to register as a student or teacher.

## Important deployment notes
- Registration is open to students. Teacher registration requires the private invitation code.
- Keep the teacher invitation code private and change the Flask `EDUMESH_SECRET` before real deployment.
- This is a local-network school prototype. For internet-facing deployment, add HTTPS, CSRF protection, rate limiting, backups and an administrator-managed teacher approval process.
- Existing `edumesh.db` files are preserved; new registrations use the existing users table.
