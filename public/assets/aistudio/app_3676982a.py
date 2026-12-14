"""EduMesh - offline-first learning network. Run: python app.py  (teacher laptop = server)"""
import os, sqlite3, socket, csv, io, json
from datetime import datetime
from functools import wraps
from flask import Flask, g, render_template, request, redirect, url_for, session, flash, send_from_directory, Response, abort
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "edumesh.db")
UPLOADS = os.path.join(BASE, "uploads")
os.makedirs(UPLOADS, exist_ok=True)
app = Flask(__name__)
app.secret_key = os.environ.get("EDUMESH_SECRET", "change-me-edumesh-ksef")
app.config["MAX_CONTENT_LENGTH"] = 20 * 1024 * 1024
# Set EDUMESH_TEACHER_CODE in the environment before sharing the server.
TEACHER_INVITE_CODE = os.environ.get("EDUMESH_TEACHER_CODE", "EDUMESH-TEACHER-2026")

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT, username TEXT UNIQUE, password TEXT, role TEXT, form TEXT);
CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, title TEXT, subject TEXT, body TEXT, file TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS quizzes(id INTEGER PRIMARY KEY, title TEXT, subject TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS questions(id INTEGER PRIMARY KEY, quiz_id INTEGER, text TEXT, a TEXT, b TEXT, c TEXT, d TEXT, answer TEXT);
CREATE TABLE IF NOT EXISTS attempts(id INTEGER PRIMARY KEY, quiz_id INTEGER, student_id INTEGER, score INTEGER, total INTEGER, answers TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS assignments(id INTEGER PRIMARY KEY, title TEXT, subject TEXT, instructions TEXT, due TEXT, created TEXT);
CREATE TABLE IF NOT EXISTS submissions(id INTEGER PRIMARY KEY, assignment_id INTEGER, student_id INTEGER, text TEXT, file TEXT, grade TEXT, feedback TEXT, created TEXT);
"""

def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB, timeout=15)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA journal_mode=WAL")  # many students at once
    return g.db

@app.teardown_appcontext
def close(_):
    d = g.pop("db", None)
    if d: d.close()

def init_db():
    c = sqlite3.connect(DB); c.executescript(SCHEMA)
    if not c.execute("SELECT 1 FROM users").fetchone():
        c.execute("INSERT INTO users(name,username,password,role,form) VALUES(?,?,?,?,?)", ("Teacher Admin","teacher",generate_password_hash("teacher123"),"teacher",""))
        for i,n in enumerate(["Amina Wanjiku","Brian Otieno","Cynthia Achieng"],1):
            c.execute("INSERT INTO users(name,username,password,role,form) VALUES(?,?,?,?,?)", (n,f"student{i}",generate_password_hash("1234"),"student","Form 2"))
        now = datetime.now().isoformat(timespec="minutes")
        c.execute("INSERT INTO notes(title,subject,body,created) VALUES(?,?,?,?)", ("Photosynthesis","Biology","Plants make food using sunlight, water and carbon dioxide.\nOxygen is released as a by-product.\nIt takes place in the chloroplasts.",now))
        c.execute("INSERT INTO quizzes(title,subject,created) VALUES(?,?,?)", ("Photosynthesis Quiz","Biology",now))
        for q in [("Where does photosynthesis occur?","Mitochondria","Chloroplast","Nucleus","Ribosome","b"),("Which gas is released?","Oxygen","Nitrogen","Carbon dioxide","Hydrogen","a"),("Which is NOT a raw material?","Water","Carbon dioxide","Glucose","Light","c")]:
            c.execute("INSERT INTO questions(quiz_id,text,a,b,c,d,answer) VALUES(1,?,?,?,?,?,?)", q)
        c.execute("INSERT INTO assignments(title,subject,instructions,due,created) VALUES(?,?,?,?,?)", ("Draw a leaf","Biology","Draw and label the internal structure of a leaf. Upload a photo.","2026-12-31",now))
    c.commit(); c.close()

def login_required(role=None):
    def deco(f):
        @wraps(f)
        def w(*a, **k):
            if "uid" not in session: return redirect(url_for("login"))
            if role and session.get("role") != role: abort(403)
            return f(*a, **k)
        return w
    return deco

def now(): return datetime.now().isoformat(timespec="minutes")

def save_file(f):
    if not f or not f.filename: return None
    name = datetime.now().strftime("%Y%m%d%H%M%S%f_") + secure_filename(f.filename)
    f.save(os.path.join(UPLOADS, name)); return name

def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try: s.connect(("10.255.255.255", 1)); return s.getsockname()[0]
    except Exception: return "127.0.0.1"
    finally: s.close()

@app.context_processor
def ctx(): return {"me": session.get("name"), "role": session.get("role"), "server_ip": lan_ip()}

@app.route("/")
def home():
    if "uid" not in session: return redirect(url_for("login"))
    return redirect(url_for("teacher" if session["role"]=="teacher" else "student"))

@app.route("/login", methods=["GET","POST"])
def login():
    if request.method == "POST":
        u = db().execute("SELECT * FROM users WHERE username=?", (request.form["username"].strip(),)).fetchone()
        if u and check_password_hash(u["password"], request.form["password"]):
            session.update(uid=u["id"], role=u["role"], name=u["name"]); return redirect(url_for("home"))
        flash("Wrong username or password")
    return render_template("login.html")

@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        name = request.form.get("name", "").strip()
        username = request.form.get("username", "").strip()
        password = request.form.get("password", "")
        role = request.form.get("role", "student").strip().lower()
        form_name = request.form.get("form", "").strip()
        invite_code = request.form.get("invite_code", "").strip()

        if not name or not username or not password:
            flash("Please complete all required fields.")
            return render_template("register.html")
        if len(username) < 3:
            flash("Username must contain at least 3 characters.")
            return render_template("register.html")
        if len(password) < 8:
            flash("Password must contain at least 8 characters.")
            return render_template("register.html")
        if role not in ("teacher", "student"):
            flash("Please select a valid account type.")
            return render_template("register.html")
        if role == "teacher" and invite_code != TEACHER_INVITE_CODE:
            flash("The teacher invitation code is incorrect.")
            return render_template("register.html")
        if role == "student" and not form_name:
            flash("Please enter your class or form.")
            return render_template("register.html")

        try:
            cur = db().execute(
                "INSERT INTO users(name,username,password,role,form) VALUES(?,?,?,?,?)",
                (name, username, generate_password_hash(password), role,
                 form_name if role == "student" else "")
            )
            db().commit()
            session.update(uid=cur.lastrowid, role=role, name=name)
            flash("Your EduMesh account has been created successfully.")
            return redirect(url_for("home"))
        except sqlite3.IntegrityError:
            flash("That username is already registered. Please choose another.")

    return render_template("register.html")


@app.route("/logout")
def logout(): session.clear(); return redirect(url_for("login"))

@app.route("/uploads/<path:name>")
@login_required()
def uploaded(name): return send_from_directory(UPLOADS, name)

# ---------- Notes ----------
@app.route("/notes")
@login_required()
def notes(): return render_template("notes.html", notes=db().execute("SELECT * FROM notes ORDER BY id DESC").fetchall())

@app.route("/notes/<int:nid>")
@login_required()
def note(nid):
    n = db().execute("SELECT * FROM notes WHERE id=?", (nid,)).fetchone() or abort(404)
    return render_template("note.html", n=n)

@app.route("/notes/new", methods=["POST"])
@login_required("teacher")
def note_new():
    f = request.form
    db().execute("INSERT INTO notes(title,subject,body,file,created) VALUES(?,?,?,?,?)", (f["title"],f["subject"],f["body"],save_file(request.files.get("file")),now())); db().commit()
    flash("Note published"); return redirect(url_for("notes"))

@app.route("/notes/<int:nid>/delete", methods=["POST"])
@login_required("teacher")
def note_del(nid): db().execute("DELETE FROM notes WHERE id=?", (nid,)); db().commit(); return redirect(url_for("notes"))

# ---------- Quizzes ----------
@app.route("/quizzes")
@login_required()
def quizzes():
    qs = db().execute("SELECT q.*, (SELECT COUNT(*) FROM questions WHERE quiz_id=q.id) n FROM quizzes q ORDER BY id DESC").fetchall()
    done = {r["quiz_id"]: r for r in db().execute("SELECT quiz_id, MAX(score) score, total FROM attempts WHERE student_id=? GROUP BY quiz_id", (session["uid"],))}
    return render_template("quizzes.html", quizzes=qs, done=done)

@app.route("/quizzes/new", methods=["POST"])
@login_required("teacher")
def quiz_new():
    f = request.form
    cur = db().execute("INSERT INTO quizzes(title,subject,created) VALUES(?,?,?)", (f["title"],f["subject"],now()))
    qid = cur.lastrowid
    for i in range(len(f.getlist("text"))):
        t = f.getlist("text")[i].strip()
        if t:
            db().execute("INSERT INTO questions(quiz_id,text,a,b,c,d,answer) VALUES(?,?,?,?,?,?,?)", (qid,t,f.getlist("a")[i],f.getlist("b")[i],f.getlist("c")[i],f.getlist("d")[i],f.getlist("answer")[i]))
    db().commit(); flash("Quiz created"); return redirect(url_for("quizzes"))

@app.route("/quizzes/<int:qid>", methods=["GET","POST"])
@login_required()
def quiz(qid):
    qz = db().execute("SELECT * FROM quizzes WHERE id=?", (qid,)).fetchone() or abort(404)
    qs = db().execute("SELECT * FROM questions WHERE quiz_id=?", (qid,)).fetchall()
    if request.method == "POST" and session["role"] == "student":
        ans = {str(q["id"]): request.form.get(f"q{q['id']}", "") for q in qs}
        score = sum(1 for q in qs if ans[str(q["id"])] == q["answer"])  # automatic marking
        db().execute("INSERT INTO attempts(quiz_id,student_id,score,total,answers,created) VALUES(?,?,?,?,?,?)", (qid,session["uid"],score,len(qs),json.dumps(ans),now())); db().commit()
        return render_template("quiz_result.html", qz=qz, qs=qs, ans=ans, score=score, total=len(qs))
    return render_template("quiz.html", qz=qz, qs=qs)

@app.route("/quizzes/<int:qid>/delete", methods=["POST"])
@login_required("teacher")
def quiz_del(qid):
    for t in ("questions","attempts"): db().execute(f"DELETE FROM {t} WHERE quiz_id=?", (qid,))
    db().execute("DELETE FROM quizzes WHERE id=?", (qid,)); db().commit(); return redirect(url_for("quizzes"))

# ---------- Assignments ----------
@app.route("/assignments")
@login_required()
def assignments():
    a = db().execute("SELECT * FROM assignments ORDER BY id DESC").fetchall()
    mine = {r["assignment_id"]: r for r in db().execute("SELECT * FROM submissions WHERE student_id=?", (session["uid"],))}
    return render_template("assignments.html", items=a, mine=mine)

@app.route("/assignments/new", methods=["POST"])
@login_required("teacher")
def assign_new():
    f = request.form
    db().execute("INSERT INTO assignments(title,subject,instructions,due,created) VALUES(?,?,?,?,?)", (f["title"],f["subject"],f["instructions"],f["due"],now())); db().commit()
    flash("Assignment posted"); return redirect(url_for("assignments"))

@app.route("/assignments/<int:aid>", methods=["GET","POST"])
@login_required()
def assignment(aid):
    a = db().execute("SELECT * FROM assignments WHERE id=?", (aid,)).fetchone() or abort(404)
    if request.method == "POST" and session["role"] == "student":
        db().execute("DELETE FROM submissions WHERE assignment_id=? AND student_id=? AND grade IS NULL", (aid,session["uid"]))
        db().execute("INSERT INTO submissions(assignment_id,student_id,text,file,created) VALUES(?,?,?,?,?)", (aid,session["uid"],request.form.get("text",""),save_file(request.files.get("file")),now())); db().commit()
        flash("Submitted successfully"); return redirect(url_for("assignments"))
    subs = db().execute("SELECT s.*, u.name FROM submissions s JOIN users u ON u.id=s.student_id WHERE assignment_id=? ORDER BY s.id DESC", (aid,)).fetchall() if session["role"]=="teacher" else []
    return render_template("assignment.html", a=a, subs=subs)

@app.route("/submissions/<int:sid>/grade", methods=["POST"])
@login_required("teacher")
def grade(sid):
    db().execute("UPDATE submissions SET grade=?, feedback=? WHERE id=?", (request.form["grade"], request.form["feedback"], sid)); db().commit()
    return redirect(request.referrer or url_for("assignments"))

# ---------- Dashboards & reports ----------
@app.route("/teacher")
@login_required("teacher")
def teacher():
    d = db(); c = lambda s: d.execute(s).fetchone()[0]
    stats = dict(students=c("SELECT COUNT(*) FROM users WHERE role='student'"), notes=c("SELECT COUNT(*) FROM notes"), quizzes=c("SELECT COUNT(*) FROM quizzes"),
                 attempts=c("SELECT COUNT(*) FROM attempts"), pending=c("SELECT COUNT(*) FROM submissions WHERE grade IS NULL"),
                 avg=round(c("SELECT COALESCE(AVG(score*100.0/NULLIF(total,0)),0) FROM attempts"),1))
    recent = d.execute("SELECT a.*, u.name, q.title FROM attempts a JOIN users u ON u.id=a.student_id JOIN quizzes q ON q.id=a.quiz_id ORDER BY a.id DESC LIMIT 8").fetchall()
    return render_template("teacher.html", s=stats, recent=recent)

@app.route("/student")
@login_required("student")
def student():
    d = db(); uid = session["uid"]
    att = d.execute("SELECT a.*, q.title FROM attempts a JOIN quizzes q ON q.id=a.quiz_id WHERE student_id=? ORDER BY a.id DESC", (uid,)).fetchall()
    subs = d.execute("SELECT s.*, a.title FROM submissions s JOIN assignments a ON a.id=s.assignment_id WHERE student_id=? ORDER BY s.id DESC", (uid,)).fetchall()
    avg = round(sum(a["score"]*100/a["total"] for a in att if a["total"])/len(att),1) if att else 0
    return render_template("student.html", att=att, subs=subs, avg=avg, notes=d.execute("SELECT COUNT(*) FROM notes").fetchone()[0])

def report_rows():
    return db().execute("""SELECT u.id,u.name,u.username,u.form, COUNT(a.id) attempts,
        ROUND(COALESCE(AVG(a.score*100.0/NULLIF(a.total,0)),0),1) avg,
        (SELECT COUNT(*) FROM submissions s WHERE s.student_id=u.id) subs
        FROM users u LEFT JOIN attempts a ON a.student_id=u.id WHERE u.role='student' GROUP BY u.id ORDER BY avg DESC""").fetchall()

@app.route("/reports")
@login_required("teacher")
def reports():
    perquiz = db().execute("SELECT q.title, COUNT(a.id) n, ROUND(COALESCE(AVG(a.score*100.0/NULLIF(a.total,0)),0),1) avg FROM quizzes q LEFT JOIN attempts a ON a.quiz_id=q.id GROUP BY q.id").fetchall()
    return render_template("reports.html", rows=report_rows(), perquiz=perquiz)

@app.route("/reports.csv")
@login_required("teacher")
def reports_csv():
    out = io.StringIO(); w = csv.writer(out); w.writerow(["Rank","Name","Username","Class","Quiz attempts","Average %","Submissions"])
    for i,r in enumerate(report_rows(),1): w.writerow([i,r["name"],r["username"],r["form"],r["attempts"],r["avg"],r["subs"]])
    return Response(out.getvalue(), mimetype="text/csv", headers={"Content-Disposition":"attachment; filename=edumesh_report.csv"})

@app.route("/students", methods=["GET","POST"])
@login_required("teacher")
def students():
    if request.method == "POST":
        try:
            db().execute("INSERT INTO users(name,username,password,role,form) VALUES(?,?,?,?,?)", (request.form["name"],request.form["username"].strip(),generate_password_hash(request.form["password"]),"student",request.form["form"])); db().commit(); flash("Student added")
        except sqlite3.IntegrityError: flash("That username is taken")
    return render_template("students.html", rows=db().execute("SELECT * FROM users WHERE role='student' ORDER BY name").fetchall())

@app.route("/students/<int:uid>/delete", methods=["POST"])
@login_required("teacher")
def student_del(uid): db().execute("DELETE FROM users WHERE id=? AND role='student'", (uid,)); db().commit(); return redirect(url_for("students"))

if __name__ == "__main__":
    init_db(); ip = lan_ip()
    print(f"\n  EduMesh is running!\n  Teacher:  http://localhost:5000\n  Students: connect to this laptop's Wi-Fi/hotspot, then open http://{ip}:5000\n")
    app.run(host="0.0.0.0", port=5000, threaded=True)
