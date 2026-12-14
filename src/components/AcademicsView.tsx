import React, { useEffect, useState } from 'react';
import {
  Award,
  BookMarked,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  GraduationCap,
  Layers,
  Paperclip,
  Printer,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { enqueueOfflineOperation, loadOfflineBundle } from '../lib/offlineSync';
import type {
  AcademicTerm,
  CertificateItem,
  ExamMark,
  ExamSession,
  LessonPlan,
  SchoolClass,
  SchoolSettings,
  TeacherAssignment,
  User,
} from '../types';
import { FORM_CLASSES, SUBJECT_LIST } from '../types';
import { SchoolLogo } from './SchoolLogo';

interface AcademicsViewProps {
  user: User;
  schoolSettings: SchoolSettings;
  offlineMode: boolean;
}

export const AcademicsView: React.FC<AcademicsViewProps> = ({ user, schoolSettings, offlineMode }) => {
  const isStaff = user.role !== 'student';
  const isAcademicStaff = ['admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher'].includes(user.role);
  const isAcademicLead = ['admin', 'principal', 'deputy_principal', 'academic_dept'].includes(user.role);
  const canIssueCerts = ['admin', 'principal', 'deputy_principal', 'academic_dept', 'club_patron', 'lab_teacher'].includes(user.role);

  const [tab, setTab] = useState<'exams' | 'quizzes' | 'assignments' | 'certificates' | 'timetable' | 'plans' | 'setup'>(
    isAcademicStaff || user.role === 'student' ? 'exams' : 'certificates'
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Exams & Marks
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [selectedSession, setSelectedSession] = useState<number | null>(null);
  const [marks, setMarks] = useState<ExamMark[]>([]);
  const [students, setStudents] = useState<User[]>([]);
  const [reportStudentId, setReportStudentId] = useState<number>(user.id);
  const [reportCard, setReportCard] = useState<any>(null);
  const [classAnalytics, setClassAnalytics] = useState<any[]>([]);

  // New Exam Session form
  const [exTitle, setExTitle] = useState('');
  const [exType, setExType] = useState<'Team 1' | 'Team 2' | 'Team 3' | 'Termly' | 'Annual'>('Team 1');
  const [exTerm, setExTerm] = useState('Term 1');
  const [exForm, setExForm] = useState('Form 2');
  const [exDate, setExDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Enter Mark form (single + bulk)
  const [markStudentId, setMarkStudentId] = useState<number>(0);
  const [markSubject, setMarkSubject] = useState('Mathematics');
  const [markScore, setMarkScore] = useState('78');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkSubject, setBulkSubject] = useState('Mathematics');
  const [bulkScores, setBulkScores] = useState<Record<number, string>>({});

  // Quizzes
  const [quizzes, setQuizzes] = useState<any[]>([]);
  const [activeQuiz, setActiveQuiz] = useState<{ quiz: any; questions: any[] } | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, string>>({});
  const [quizResult, setQuizResult] = useState<any>(null);
  const [newQuizTitle, setNewQuizTitle] = useState('');
  const [newQuizSubject, setNewQuizSubject] = useState('Biology');
  const [draftQuestions, setDraftQuestions] = useState<
    Array<{ text: string; a: string; b: string; c: string; d: string; answer: string }>
  >([]);
  const [newQText, setNewQText] = useState('');
  const [newQA, setNewQA] = useState('');
  const [newQB, setNewQB] = useState('');
  const [newQC, setNewQC] = useState('');
  const [newQD, setNewQD] = useState('');
  const [newQAns, setNewQAns] = useState('a');

  // Assignments
  const [assignments, setAssignments] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [assignTitle, setAssignTitle] = useState('');
  const [assignSubject, setAssignSubject] = useState('Biology');
  const [assignForm, setAssignForm] = useState('Form 2');
  const [assignDue, setAssignDue] = useState('2027-04-10');
  const [assignInstr, setAssignInstr] = useState('');
  const [subText, setSubText] = useState<Record<number, string>>({});
  const [subFiles, setSubFiles] = useState<Record<number, File | null>>({});
  const [gradeInputs, setGradeInputs] = useState<Record<number, { grade: string; feedback: string }>>({});

  // Certificates
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [certStudentId, setCertStudentId] = useState<number>(0);
  const [certTitle, setCertTitle] = useState('');
  const [certCat, setCertCat] = useState('Academic Excellence');
  const [certDesc, setCertDesc] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyRes, setVerifyRes] = useState<any>(null);

  // Timetable & Lesson Reports
  const [timetables, setTimetables] = useState<any[]>([]);
  const [ttForm, setTtForm] = useState('Form 2');
  const [ttDay, setTtDay] = useState('Monday');
  const [ttTime, setTtTime] = useState('08:00 - 08:40');
  const [ttSubject, setTtSubject] = useState('Mathematics');
  const [ttTeacher, setTtTeacher] = useState('');
  const [ttRoom, setTtRoom] = useState('Room 2B');

  const [lessonReports, setLessonReports] = useState<any[]>([]);
  const [lrSubject, setLrSubject] = useState('Biology');
  const [lrForm, setLrForm] = useState('Form 2');
  const [lrTopic, setLrTopic] = useState('');
  const [lrCount, setLrCount] = useState('38');
  const [lrRemarks, setLrRemarks] = useState('');

  // Lesson Plans
  const [lessonPlans, setLessonPlans] = useState<LessonPlan[]>([]);
  const [lpSubject, setLpSubject] = useState('Mathematics');
  const [lpForm, setLpForm] = useState('Form 2');
  const [lpTopic, setLpTopic] = useState('');
  const [lpObjectives, setLpObjectives] = useState('');
  const [lpActivities, setLpActivities] = useState('');
  const [lpResources, setLpResources] = useState('');
  const [lpDate, setLpDate] = useState(() => new Date().toISOString().slice(0, 10));

  // Terms, Classes, Subjects & Teacher Allocations
  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [termName, setTermName] = useState('Term 2');
  const [termYear, setTermYear] = useState('2027');
  const [termStart, setTermStart] = useState('2027-05-03');
  const [termEnd, setTermEnd] = useState('2027-08-06');

  const [schoolClasses, setSchoolClasses] = useState<SchoolClass[]>([]);
  const [clsForm, setClsForm] = useState('Form 1');
  const [clsStream, setClsStream] = useState('South');
  const [clsTeacherId, setClsTeacherId] = useState<number>(0);

  const [subjects, setSubjects] = useState<any[]>([]);
  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const [subDept, setSubDept] = useState('Sciences');

  const [teacherAllocs, setTeacherAllocs] = useState<TeacherAssignment[]>([]);
  const [allocTeachers, setAllocTeachers] = useState<any[]>([]);
  const [allocTeacherId, setAllocTeacherId] = useState<number>(0);
  const [allocSubject, setAllocSubject] = useState('Mathematics');
  const [allocForm, setAllocForm] = useState('Form 2');
  const [allocStream, setAllocStream] = useState('All');

  const loadAll = async () => {
    if (offlineMode) {
      const cached = loadOfflineBundle();
      if (cached) {
        setTimetables(cached.timetables || []);
        if (cached.quizzes) setQuizzes(cached.quizzes);
      }
      return;
    }

    try {
      const [exRes, qzRes, asRes, certRes, ttRes, termRes, clsRes, subRes] = await Promise.all([
        apiFetch<{ sessions: ExamSession[] }>('/api/academics/exams'),
        apiFetch<{ quizzes: any[] }>('/api/academics/quizzes'),
        apiFetch<{ assignments: any[]; submissions: any[] }>('/api/academics/assignments'),
        apiFetch<{ certificates: CertificateItem[] }>('/api/academics/certificates'),
        apiFetch<{ timetables: any[] }>('/api/academics/timetables'),
        apiFetch<{ terms: AcademicTerm[] }>('/api/academics/terms'),
        apiFetch<{ classes: SchoolClass[] }>('/api/academics/classes'),
        apiFetch<{ subjects: any[] }>('/api/academics/subjects'),
      ]);
      setSessions(exRes.sessions);
      if (exRes.sessions.length && !selectedSession) {
        setSelectedSession(exRes.sessions[0].id);
      }
      setQuizzes(qzRes.quizzes);
      setAssignments(asRes.assignments);
      setSubmissions(asRes.submissions);
      setCertificates(certRes.certificates);
      setTimetables(ttRes.timetables);
      setTerms(termRes.terms);
      setSchoolClasses(clsRes.classes);
      setSubjects(subRes.subjects);

      if (isStaff) {
        const rosterRes = await apiFetch<{ students: User[] }>('/api/attendance/roster');
        setStudents(rosterRes.students);
        if (rosterRes.students.length) {
          if (!markStudentId) setMarkStudentId(rosterRes.students[0].id);
          if (!certStudentId) setCertStudentId(rosterRes.students[0].id);
          if (isAcademicStaff && reportStudentId === user.id) {
            setReportStudentId(rosterRes.students[0].id);
          }
        }
      }
      if (isAcademicStaff || user.role === 'lab_teacher') {
        const lpRes = await apiFetch<{ plans: LessonPlan[] }>('/api/academics/lesson-plans');
        setLessonPlans(lpRes.plans);
      }
      if (isAcademicStaff) {
        const [lrRes, caRes, taRes] = await Promise.all([
          apiFetch<{ reports: any[] }>('/api/academics/lesson-reports'),
          apiFetch<{ students: any[] }>('/api/academics/class-analytics'),
          apiFetch<{ assignments: TeacherAssignment[]; teachers: any[] }>('/api/academics/teacher-assignments'),
        ]);
        setLessonReports(lrRes.reports);
        setClassAnalytics(caRes.students);
        setTeacherAllocs(taRes.assignments);
        setAllocTeachers(taRes.teachers);
        if (taRes.teachers.length && !allocTeacherId) {
          setAllocTeacherId(taRes.teachers[0].id);
        }
      }
    } catch {
      // ignore if offline
    }
  };

  useEffect(() => {
    loadAll();
  }, [offlineMode]);

  useEffect(() => {
    if (!selectedSession || offlineMode) return;
    apiFetch<{ marks: ExamMark[] }>(`/api/academics/exams/${selectedSession}/marks`)
      .then((d) => setMarks(d.marks))
      .catch(() => setMarks([]));
  }, [selectedSession, offlineMode]);

  useEffect(() => {
    if (!reportStudentId || offlineMode || (!isAcademicStaff && user.role !== 'student')) return;
    apiFetch(`/api/academics/report-card/${reportStudentId}`)
      .then((d) => setReportCard(d))
      .catch(() => setReportCard(null));
  }, [reportStudentId, offlineMode]);

  const currentSessionObj = sessions.find((s) => s.id === selectedSession);

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ session: ExamSession }>('/api/academics/exams', {
        method: 'POST',
        body: JSON.stringify({
          title: exTitle,
          exam_type: exType,
          term: exTerm,
          academic_year: 2027,
          form_class: exForm,
          exam_date: exDate,
          published: true,
        }),
      });
      setSessions((prev) => [res.session, ...prev]);
      setSelectedSession(res.session.id);
      setExTitle('');
      setNotice('Exam session created.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create exam session.');
    }
  };

  const handleToggleExamPublish = async (session: ExamSession) => {
    setError('');
    try {
      const nextPub = !session.published;
      await apiFetch(`/api/academics/exams/${session.id}/publish`, {
        method: 'PATCH',
        body: JSON.stringify({ published: nextPub }),
      });
      setSessions((prev) => prev.map((s) => (s.id === session.id ? { ...s, published: nextPub ? 1 : 0 } : s)));
      setNotice(`Exam session ${nextPub ? 'published to students' : 'moved to draft'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update exam publish state.');
    }
  };

  const handleSaveMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession || !markStudentId) return;
    setError('');
    try {
      await apiFetch(`/api/academics/exams/${selectedSession}/marks`, {
        method: 'POST',
        body: JSON.stringify({
          student_id: markStudentId,
          subject_name: markSubject,
          score: Number(markScore),
        }),
      });
      const updated = await apiFetch<{ marks: ExamMark[] }>(`/api/academics/exams/${selectedSession}/marks`);
      setMarks(updated.marks);
      const rc = await apiFetch(`/api/academics/report-card/${reportStudentId}`);
      setReportCard(rc);
      setNotice('Score saved and grade calculated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save score.');
    }
  };

  const handleSaveBulkMarks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession) return;
    const entries = Object.entries(bulkScores)
      .filter(([, val]) => val !== '' && !Number.isNaN(Number(val)))
      .map(([sid, val]) => ({
        student_id: Number(sid),
        subject_name: bulkSubject,
        score: Number(val),
      }));
    if (!entries.length) {
      setError('Enter at least one student mark before saving bulk entry.');
      return;
    }
    setError('');
    try {
      const res = await apiFetch<{ saved: number }>(`/api/academics/exams/${selectedSession}/marks`, {
        method: 'POST',
        body: JSON.stringify({ entries }),
      });
      const updated = await apiFetch<{ marks: ExamMark[] }>(`/api/academics/exams/${selectedSession}/marks`);
      setMarks(updated.marks);
      setBulkScores({});
      setBulkMode(false);
      setNotice(`Saved ${res.saved} bulk marks for ${bulkSubject}.`);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk mark save failed.');
    }
  };

  const openQuiz = async (id: number) => {
    setQuizResult(null);
    setQuizAnswers({});
    if (offlineMode) {
      const cachedQuiz = quizzes.find((q) => q.id === id);
      if (cachedQuiz) {
        setActiveQuiz({ quiz: cachedQuiz, questions: cachedQuiz.questions || [] });
      }
      return;
    }
    const data = await apiFetch<{ quiz: any; questions: any[] }>(`/api/academics/quizzes/${id}`);
    setActiveQuiz(data);
  };

  const submitQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeQuiz) return;
    if (offlineMode) {
      enqueueOfflineOperation({
        entity_type: 'quiz_attempt',
        action: 'submit',
        payload: { quiz_id: activeQuiz.quiz.id, answers: quizAnswers },
        label: `Quiz attempt: ${activeQuiz.quiz.title}`,
      });
      setNotice('Offline mode: Quiz answers queued and will be auto-marked when synced.');
      return;
    }
    const res = await apiFetch(`/api/academics/quizzes/${activeQuiz.quiz.id}/attempt`, {
      method: 'POST',
      body: JSON.stringify({ answers: quizAnswers }),
    });
    setQuizResult(res);
  };

  const handleAddDraftQuestion = () => {
    if (!newQText.trim() || !newQA.trim() || !newQB.trim() || !newQC.trim() || !newQD.trim()) return;
    setDraftQuestions((prev) => [
      ...prev,
      { text: newQText, a: newQA, b: newQB, c: newQC, d: newQD, answer: newQAns },
    ]);
    setNewQText('');
    setNewQA('');
    setNewQB('');
    setNewQC('');
    setNewQD('');
  };

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    const allQs = [...draftQuestions];
    if (newQText.trim() && newQA.trim() && newQB.trim() && newQC.trim() && newQD.trim()) {
      allQs.push({ text: newQText, a: newQA, b: newQB, c: newQC, d: newQD, answer: newQAns });
    }
    if (!allQs.length) {
      setError('Add at least one complete question.');
      return;
    }
    try {
      await apiFetch('/api/academics/quizzes', {
        method: 'POST',
        body: JSON.stringify({
          title: newQuizTitle,
          subject: newQuizSubject,
          form_class: 'Form 2',
          questions: allQs,
        }),
      });
      setNewQuizTitle('');
      setNewQText('');
      setNewQA('');
      setNewQB('');
      setNewQC('');
      setNewQD('');
      setDraftQuestions([]);
      setNotice(`Quiz published with ${allQs.length} question(s).`);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create quiz.');
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/academics/assignments', {
        method: 'POST',
        body: JSON.stringify({
          title: assignTitle,
          subject: assignSubject,
          form_class: assignForm,
          due_date: assignDue,
          instructions: assignInstr,
        }),
      });
      setAssignTitle('');
      setAssignInstr('');
      setNotice('Assignment posted and student notification sent.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post assignment.');
    }
  };

  const handleSubmitAssignment = async (assignmentId: number) => {
    const text = (subText[assignmentId] || '').trim();
    const file = subFiles[assignmentId] || null;
    if (!text && !file) return;

    if (offlineMode) {
      if (!text) {
        setError('Offline queue requires written summary text (attach files when online).');
        return;
      }
      enqueueOfflineOperation({
        entity_type: 'assignment_submission',
        action: 'submit',
        payload: { assignment_id: assignmentId, text },
        label: `Assignment #${assignmentId} draft`,
      });
      setNotice('Offline mode active: Assignment saved to synchronization queue.');
      return;
    }

    setError('');
    try {
      if (file) {
        const fd = new FormData();
        fd.append('text', text);
        fd.append('file', file);
        await apiFetch(`/api/academics/assignments/${assignmentId}/submit`, {
          method: 'POST',
          isFormData: true,
          body: fd,
        });
      } else {
        await apiFetch(`/api/academics/assignments/${assignmentId}/submit`, {
          method: 'POST',
          body: JSON.stringify({ text }),
        });
      }
      setSubFiles((p) => ({ ...p, [assignmentId]: null }));
      setNotice('Assignment submitted successfully.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assignment submission failed.');
    }
  };

  const handleGradeSubmission = async (subId: number) => {
    const g = gradeInputs[subId];
    if (!g?.grade) return;
    await apiFetch(`/api/academics/submissions/${subId}/grade`, {
      method: 'PATCH',
      body: JSON.stringify(g),
    });
    setNotice('Submission graded.');
    loadAll();
  };

  const handleIssueCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ certificate: CertificateItem }>('/api/academics/certificates', {
        method: 'POST',
        body: JSON.stringify({
          student_id: certStudentId,
          title: certTitle,
          category: certCat,
          description: certDesc,
        }),
      });
      setCertificates((prev) => [res.certificate, ...prev]);
      setCertTitle('');
      setCertDesc('');
      setNotice(`Issued official certificate ${res.certificate.cert_number} with QR verification.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue certificate.');
    }
  };

  const handleRevokeCertificate = async (certId: number) => {
    setError('');
    try {
      await apiFetch(`/api/academics/certificates/${certId}/revoke`, { method: 'PATCH', body: JSON.stringify({}) });
      setCertificates((prev) => prev.map((c) => (c.id === certId ? { ...c, revoked: 1 } : c)));
      setNotice('Certificate revoked and marked invalid in public verification.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke certificate.');
    }
  };

  const handleVerifyCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    try {
      const res = await apiFetch(`/api/academics/verify/${encodeURIComponent(verifyCode.trim())}`);
      setVerifyRes(res);
    } catch (err) {
      setVerifyRes({ valid: false, error: err instanceof Error ? err.message : 'Not found' });
    }
  };

  const handleCreateTimetable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ entry: any }>('/api/academics/timetables', {
        method: 'POST',
        body: JSON.stringify({
          form_class: ttForm,
          day_of_week: ttDay,
          period_time: ttTime,
          subject_name: ttSubject,
          teacher_name: ttTeacher || user.full_name,
          room: ttRoom,
        }),
      });
      setTimetables((prev) => [...prev, res.entry]);
      setNotice('Timetable slot added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add timetable slot.');
    }
  };

  const handleLessonReport = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/academics/lesson-reports', {
      method: 'POST',
      body: JSON.stringify({
        subject: lrSubject,
        form_class: lrForm,
        topic: lrTopic,
        attendance_count: Number(lrCount),
        remarks: lrRemarks,
      }),
    });
    setLrTopic('');
    setLrRemarks('');
    setNotice('Lesson report submitted.');
    loadAll();
  };

  const handleCreateLessonPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/academics/lesson-plans', {
        method: 'POST',
        body: JSON.stringify({
          subject: lpSubject,
          form_class: lpForm,
          topic: lpTopic,
          objectives: lpObjectives,
          activities: lpActivities,
          resources: lpResources,
          lesson_date: lpDate,
        }),
      });
      setLpTopic('');
      setLpObjectives('');
      setLpActivities('');
      setLpResources('');
      setNotice('Lesson plan created.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create lesson plan.');
    }
  };

  const handleToggleLessonPlan = async (plan: LessonPlan) => {
    const nextStatus = plan.status === 'completed' ? 'pending' : 'completed';
    await apiFetch(`/api/academics/lesson-plans/${plan.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    setLessonPlans((prev) => prev.map((p) => (p.id === plan.id ? { ...p, status: nextStatus } : p)));
    setNotice(`Lesson plan marked ${nextStatus}.`);
  };

  const handleCreateTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/academics/terms', {
        method: 'POST',
        body: JSON.stringify({
          term_name: termName,
          academic_year: Number(termYear),
          start_date: termStart,
          end_date: termEnd,
          is_current: false,
        }),
      });
      setNotice('Academic term saved.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save academic term.');
    }
  };

  const handleActivateTerm = async (termId: number) => {
    await apiFetch(`/api/academics/terms/${termId}/activate`, { method: 'PATCH', body: JSON.stringify({}) });
    setNotice('Active academic term updated.');
    loadAll();
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/academics/classes', {
        method: 'POST',
        body: JSON.stringify({
          form_class: clsForm,
          stream: clsStream,
          class_teacher_id: clsTeacherId || null,
        }),
      });
      setNotice(`Class ${clsForm} ${clsStream} created.`);
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create class.');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/academics/subjects', {
        method: 'POST',
        body: JSON.stringify({ code: subCode, name: subName, department: subDept }),
      });
      setSubCode('');
      setSubName('');
      setNotice('Subject added.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add subject.');
    }
  };

  const handleAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocTeacherId) return;
    setError('');
    try {
      await apiFetch('/api/academics/teacher-assignments', {
        method: 'POST',
        body: JSON.stringify({
          teacher_id: allocTeacherId,
          subject_name: allocSubject,
          form_class: allocForm,
          stream: allocStream,
        }),
      });
      setNotice('Teacher allocation saved and teacher notified.');
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign teacher.');
    }
  };

  const handleRemoveAlloc = async (id: number) => {
    await apiFetch(`/api/academics/teacher-assignments/${id}`, { method: 'DELETE' });
    setTeacherAllocs((prev) => prev.filter((a) => a.id !== id));
    setNotice('Teacher allocation removed.');
  };

  const bulkEligibleStudents = currentSessionObj
    ? students.filter((s) => !currentSessionObj.form_class || s.form_class === currentSessionObj.form_class)
    : students;

  const navTabs = [
    { id: 'exams', label: 'Exams & Reports', icon: GraduationCap, show: true },
    { id: 'quizzes', label: 'Quizzes', icon: CheckCircle2, show: true },
    { id: 'assignments', label: 'Assignments', icon: FileText, show: true },
    { id: 'certificates', label: 'Certificates', icon: Award, show: true },
    { id: 'timetable', label: 'Timetable', icon: ClipboardList, show: true },
    { id: 'plans', label: 'Lesson Plans', icon: BookMarked, show: isAcademicStaff || user.role === 'lab_teacher' },
    { id: 'setup', label: 'Terms & Allocations', icon: Layers, show: isAcademicStaff },
  ].filter((t) => t.show);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Academic Department & Assessments
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Team 1–3 exams, report cards, auto-marked quizzes, assignments, QR certificates, timetables, and lesson plans.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {navTabs.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as any)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300 no-print">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300 no-print">
          {error}
        </div>
      )}

      {/* TAB 1: EXAMS & REPORT CARDS */}
      {tab === 'exams' && (
        <div className="space-y-6">
          {isAcademicLead && (
            <form
              onSubmit={handleCreateExam}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 grid grid-cols-1 sm:grid-cols-6 gap-3 items-end no-print"
            >
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  New Examination Title
                </label>
                <input
                  type="text"
                  required
                  value={exTitle}
                  onChange={(e) => setExTitle(e.target.value)}
                  placeholder="e.g. Term 2 Opener (Team 1)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Type</label>
                <select
                  value={exType}
                  onChange={(e) => setExType(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="Team 1">Team 1</option>
                  <option value="Team 2">Team 2</option>
                  <option value="Team 3">Team 3</option>
                  <option value="Termly">Termly</option>
                  <option value="Annual">Annual</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Term / Class</label>
                <div className="flex gap-1.5">
                  <select
                    value={exTerm}
                    onChange={(e) => setExTerm(e.target.value)}
                    className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="Term 1">Term 1</option>
                    <option value="Term 2">Term 2</option>
                    <option value="Term 3">Term 3</option>
                  </select>
                  <select
                    value={exForm}
                    onChange={(e) => setExForm(e.target.value)}
                    className="w-1/2 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {FORM_CLASSES.map((fc) => (
                      <option key={fc} value={fc}>{fc}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date</label>
                <input
                  type="date"
                  value={exDate}
                  onChange={(e) => setExDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
              >
                Create Exam
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Exam Sessions & Marks Entry */}
            <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 no-print">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold">Exam Sessions & Marks</h2>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedSession || ''}
                    onChange={(e) => setSelectedSession(Number(e.target.value))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs max-w-[210px]"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} ({s.form_class}){s.published ? '' : ' [Draft]'}
                      </option>
                    ))}
                  </select>
                  {isAcademicLead && currentSessionObj && (
                    <button
                      type="button"
                      onClick={() => handleToggleExamPublish(currentSessionObj)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap ${
                        currentSessionObj.published
                          ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                          : 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {currentSessionObj.published ? 'Published' : 'Publish'}
                    </button>
                  )}
                </div>
              </div>

              {isAcademicStaff && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-slate-500">
                      {bulkMode ? 'Bulk Class Mark Sheet' : 'Single Mark Entry'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setBulkMode((b) => !b)}
                      className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                    >
                      {bulkMode ? 'Switch to Single Entry' : 'Bulk Class Mark Entry'}
                    </button>
                  </div>

                  {!bulkMode ? (
                    <form onSubmit={handleSaveMark} className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                      <select
                        value={markStudentId}
                        onChange={(e) => setMarkStudentId(Number(e.target.value))}
                        className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        {students.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.full_name} ({st.admission_no})
                          </option>
                        ))}
                      </select>
                      <select
                        value={markSubject}
                        onChange={(e) => setMarkSubject(e.target.value)}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        {SUBJECT_LIST.map((sub) => (
                          <option key={sub} value={sub}>{sub}</option>
                        ))}
                      </select>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          required
                          value={markScore}
                          onChange={(e) => setMarkScore(e.target.value)}
                          className="w-20 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                        />
                        <button
                          type="submit"
                          className="flex-1 px-3 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium"
                        >
                          Save
                        </button>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleSaveBulkMarks} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={bulkSubject}
                          onChange={(e) => setBulkSubject(e.target.value)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                        >
                          {SUBJECT_LIST.map((sub) => (
                            <option key={sub} value={sub}>{sub}</option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium"
                        >
                          Save Class Marks
                        </button>
                      </div>
                      <div className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700">
                        {bulkEligibleStudents.map((st) => (
                          <div key={st.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-medium">
                              {st.full_name} <span className="font-mono text-slate-500">({st.admission_no})</span>
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={bulkScores[st.id] ?? ''}
                              onChange={(e) => setBulkScores((p) => ({ ...p, [st.id]: e.target.value }))}
                              placeholder="0–100"
                              className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-right"
                            />
                          </div>
                        ))}
                      </div>
                    </form>
                  )}
                </div>
              )}

              <div className="overflow-x-auto max-h-80 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      {isStaff && <th className="py-2 px-2">Student</th>}
                      <th className="py-2 px-2">Subject</th>
                      <th className="py-2 px-2 text-right">Score</th>
                      <th className="py-2 px-2 text-right">Grade</th>
                      <th className="py-2 px-2 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {marks.map((m) => (
                      <tr key={m.id}>
                        {isStaff && <td className="py-2 px-2 font-medium">{m.student_name}</td>}
                        <td className="py-2 px-2">{m.subject_name}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{m.score}%</td>
                        <td className="py-2 px-2 text-right font-mono font-semibold text-blue-900 dark:text-blue-400">
                          {m.grade}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{m.points}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Official Printable Report Card */}
            <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-3">
                  <SchoolLogo logoUrl={schoolSettings.logo_url} schoolName={schoolSettings.school_name} size="sm" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      Academic Report Card
                    </h2>
                    <p className="text-xs text-slate-500">{schoolSettings.school_name}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 no-print">
                  {isAcademicStaff && (
                    <select
                      value={reportStudentId}
                      onChange={(e) => setReportStudentId(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      {students.map((st) => (
                        <option key={st.id} value={st.id}>{st.full_name}</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                </div>
              </div>

              {!isAcademicStaff && user.role !== 'student' ? (
                <p className="text-sm text-slate-500 py-8 text-center">
                  Private student report cards are restricted to the student and Academic teaching staff.
                </p>
              ) : reportCard?.student ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                    <span>Student: <strong className="text-slate-900 dark:text-white">{reportCard.student.full_name}</strong></span>
                    <span className="font-mono">Adm: {reportCard.student.admission_no}</span>
                    <span>Class: {reportCard.student.form_class} {reportCard.student.stream}</span>
                  </div>

                  {reportCard.reportCards.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">No published examination records yet.</p>
                  ) : (
                    reportCard.reportCards.map((rc: any) => (
                      <div key={rc.session_id} className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{rc.session_title}</h3>
                            <p className="text-xs text-slate-500">{rc.exam_type} · {rc.term} {rc.academic_year}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-base font-bold text-blue-900 dark:text-blue-400 tabular-nums">
                              Mean: {rc.average}% ({rc.mean_grade})
                            </p>
                            <p className="font-mono text-xs text-slate-500 tabular-nums">Total: {rc.total}</p>
                          </div>
                        </div>

                        <table className="w-full text-xs text-left">
                          <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                            <tr>
                              <th className="py-1.5">Subject</th>
                              <th className="py-1.5 text-right">Score</th>
                              <th className="py-1.5 text-right">Grade</th>
                              <th className="py-1.5 pl-3">Remarks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {rc.subjects.map((sub: any) => (
                              <tr key={sub.subject_name}>
                                <td className="py-1.5 font-medium">{sub.subject_name}</td>
                                <td className="py-1.5 text-right font-mono tabular-nums">{sub.score}%</td>
                                <td className="py-1.5 text-right font-mono font-semibold">{sub.grade}</td>
                                <td className="py-1.5 pl-3 text-slate-500">{sub.remarks}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {/* Class Analytics & CSV Export */}
          {isAcademicStaff && classAnalytics.length > 0 && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 no-print">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold">Class Performance Analytics</h2>
                  <p className="text-xs text-slate-500">Combined exam averages, quiz scores, and assignment completion</p>
                </div>
                <a
                  href="/api/academics/class-analytics.csv"
                  className="px-3.5 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV Report</span>
                </a>
              </div>
              <div className="overflow-x-auto max-h-64 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 px-2">Student</th>
                      <th className="py-2 px-2">Adm No</th>
                      <th className="py-2 px-2">Class</th>
                      <th className="py-2 px-2 text-right">Exam Avg</th>
                      <th className="py-2 px-2 text-right">Quiz Avg</th>
                      <th className="py-2 px-2 text-right">Quiz Attempts</th>
                      <th className="py-2 px-2 text-right">Submissions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {classAnalytics.map((st) => (
                      <tr key={st.id}>
                        <td className="py-2 px-2 font-medium">{st.full_name}</td>
                        <td className="py-2 px-2 font-mono text-slate-500">{st.admission_no}</td>
                        <td className="py-2 px-2">{st.form_class} {st.stream}</td>
                        <td className="py-2 px-2 text-right font-mono font-semibold text-blue-900 dark:text-blue-400 tabular-nums">{st.exam_avg}%</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{st.quiz_avg}%</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{st.quiz_attempts}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{st.submissions_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: QUIZZES */}
      {tab === 'quizzes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h2 className="font-display text-base font-semibold">Available Quizzes</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {quizzes.map((qz) => (
                  <div key={qz.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{qz.title}</p>
                      <p className="text-xs text-slate-500">{qz.subject} · {qz.form_class} · {qz.question_count} questions</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openQuiz(qz.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium whitespace-nowrap"
                    >
                      Take Quiz
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {isAcademicStaff && !offlineMode && (
              <form
                onSubmit={handleCreateQuiz}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold">Quick Quiz Builder</h3>
                  {draftQuestions.length > 0 && (
                    <span className="text-xs font-mono text-blue-900 dark:text-blue-400">
                      {draftQuestions.length} queued
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={newQuizTitle}
                    onChange={(e) => setNewQuizTitle(e.target.value)}
                    placeholder="Quiz title"
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                  <select
                    value={newQuizSubject}
                    onChange={(e) => setNewQuizSubject(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    {SUBJECT_LIST.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  required={draftQuestions.length === 0}
                  value={newQText}
                  onChange={(e) => setNewQText(e.target.value)}
                  placeholder="Question text"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" required={draftQuestions.length === 0} value={newQA} onChange={(e) => setNewQA(e.target.value)} placeholder="Option A" className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <input type="text" required={draftQuestions.length === 0} value={newQB} onChange={(e) => setNewQB(e.target.value)} placeholder="Option B" className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <input type="text" required={draftQuestions.length === 0} value={newQC} onChange={(e) => setNewQC(e.target.value)} placeholder="Option C" className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <input type="text" required={draftQuestions.length === 0} value={newQD} onChange={(e) => setNewQD(e.target.value)} placeholder="Option D" className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select value={newQAns} onChange={(e) => setNewQAns(e.target.value)} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    <option value="a">Correct: A</option>
                    <option value="b">Correct: B</option>
                    <option value="c">Correct: C</option>
                    <option value="d">Correct: D</option>
                  </select>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAddDraftQuestion}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                    >
                      + Add Question
                    </button>
                    <button type="submit" className="px-4 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium">
                      Publish Quiz
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>

          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            {!activeQuiz ? (
              <p className="text-sm text-slate-500 py-12 text-center">
                Select a quiz from the left panel to begin automatic marking practice.
              </p>
            ) : (
              <form onSubmit={submitQuiz} className="space-y-5">
                <div className="border-b border-slate-200 dark:border-slate-800 pb-3">
                  <h2 className="font-display text-lg font-bold">{activeQuiz.quiz.title}</h2>
                  <p className="text-xs text-slate-500">{activeQuiz.quiz.subject} · {activeQuiz.quiz.form_class}</p>
                </div>

                {activeQuiz.questions.map((q, idx) => (
                  <div key={q.id} className="space-y-2">
                    <p className="text-sm font-medium">
                      {idx + 1}. {q.text}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(['a', 'b', 'c', 'd'] as const).map((opt) => (
                        <label
                          key={opt}
                          className={`p-2.5 rounded-lg border text-xs cursor-pointer flex items-center gap-2 ${
                            quizAnswers[q.id] === opt
                              ? 'border-blue-700 bg-blue-50 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`q-${q.id}`}
                            value={opt}
                            checked={quizAnswers[q.id] === opt}
                            onChange={() => setQuizAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          />
                          <span>{opt.toUpperCase()}. {q[opt]}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}

                <button type="submit" className="px-5 py-2.5 rounded-lg bg-blue-900 text-white text-sm font-medium">
                  {offlineMode ? 'Queue Quiz Answers Offline' : 'Submit for Auto-Marking'}
                </button>

                {quizResult && (
                  <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
                    <p className="font-display text-base font-bold text-blue-950 dark:text-white">
                      Score: {quizResult.score} / {quizResult.total} ({quizResult.percentage}%)
                    </p>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: ASSIGNMENTS */}
      {tab === 'assignments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {isAcademicStaff && (
            <form
              onSubmit={handleCreateAssignment}
              className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
            >
              <h2 className="font-display text-base font-semibold">Post New Assignment</h2>
              <input
                type="text"
                required
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="Assignment title"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select value={assignSubject} onChange={(e) => setAssignSubject(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {SUBJECT_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={assignForm} onChange={(e) => setAssignForm(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                </select>
              </div>
              <input
                type="date"
                required
                value={assignDue}
                onChange={(e) => setAssignDue(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <textarea
                required
                rows={4}
                value={assignInstr}
                onChange={(e) => setAssignInstr(e.target.value)}
                placeholder="Instructions for students..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-medium">
                Publish Assignment
              </button>
            </form>
          )}

          <div className={`${isAcademicStaff ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
            {assignments.map((a) => {
              const relatedSubs = submissions.filter((s) => s.assignment_id === a.id);
              const attachedFile = subFiles[a.id];
              return (
                <div key={a.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-500">{a.subject} · {a.form_class} · Due {a.due_date}</p>
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{a.title}</h3>
                    </div>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{a.instructions}</p>

                  {user.role === 'student' && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      {relatedSubs[0] && (
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs space-y-1">
                          <div>
                            <span className="font-semibold">Your Submission:</span> {relatedSubs[0].text}
                          </div>
                          {relatedSubs[0].file_path && (
                            <a
                              href={relatedSubs[0].file_path}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-blue-800 dark:text-blue-400 font-medium hover:underline"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              <span>View Attached File</span>
                            </a>
                          )}
                          {relatedSubs[0].grade && (
                            <span className="block font-semibold text-emerald-700 dark:text-emerald-400">
                              Grade: {relatedSubs[0].grade} — {relatedSubs[0].feedback}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={subText[a.id] || ''}
                          onChange={(e) => setSubText((p) => ({ ...p, [a.id]: e.target.value }))}
                          placeholder="Type your answer or solution summary..."
                          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                        />
                        {!offlineMode && (
                          <label className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer flex items-center gap-1.5 whitespace-nowrap hover:bg-slate-50 dark:hover:bg-slate-800">
                            <Paperclip className="w-3.5 h-3.5" />
                            <span className="max-w-[110px] truncate">{attachedFile ? attachedFile.name : 'Attach File'}</span>
                            <input
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
                              onChange={(e) => setSubFiles((p) => ({ ...p, [a.id]: e.target.files?.[0] || null }))}
                              className="hidden"
                            />
                          </label>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSubmitAssignment(a.id)}
                          className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium whitespace-nowrap"
                        >
                          {offlineMode ? 'Queue Offline' : 'Submit Work'}
                        </button>
                      </div>
                    </div>
                  )}

                  {isAcademicStaff && relatedSubs.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                      <p className="text-xs font-semibold text-slate-500">Student Submissions ({relatedSubs.length})</p>
                      {relatedSubs.map((s) => (
                        <div key={s.id} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1">
                            <p className="font-semibold text-slate-900 dark:text-white">{s.student_name} ({s.admission_no})</p>
                            {s.text && <p className="text-slate-600 dark:text-slate-300">{s.text}</p>}
                            {s.file_path && (
                              <a
                                href={s.file_path}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-blue-800 dark:text-blue-400 font-medium hover:underline"
                              >
                                <Paperclip className="w-3.5 h-3.5" />
                                <span>Download Student Attachment</span>
                              </a>
                            )}
                            {s.grade && <p className="text-emerald-700 dark:text-emerald-400 font-semibold">Graded: {s.grade} · {s.feedback}</p>}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              placeholder="Grade (e.g. A)"
                              value={gradeInputs[s.id]?.grade ?? s.grade ?? ''}
                              onChange={(e) =>
                                setGradeInputs((p) => ({
                                  ...p,
                                  [s.id]: { grade: e.target.value, feedback: p[s.id]?.feedback ?? s.feedback ?? '' },
                                }))
                              }
                              className="w-20 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <input
                              type="text"
                              placeholder="Feedback"
                              value={gradeInputs[s.id]?.feedback ?? s.feedback ?? ''}
                              onChange={(e) =>
                                setGradeInputs((p) => ({
                                  ...p,
                                  [s.id]: { grade: p[s.id]?.grade ?? s.grade ?? '', feedback: e.target.value },
                                }))
                              }
                              className="w-36 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <button
                              type="button"
                              onClick={() => handleGradeSubmission(s.id)}
                              className="px-3 py-1 rounded bg-blue-900 text-white font-medium"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 4: CERTIFICATES & QR VERIFICATION */}
      {tab === 'certificates' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 no-print">
            {canIssueCerts && (
              <form
                onSubmit={handleIssueCertificate}
                className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
              >
                <h2 className="font-display text-base font-semibold">Issue Official QR Certificate</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={certStudentId}
                    onChange={(e) => setCertStudentId(Number(e.target.value))}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {students.map((st) => (
                      <option key={st.id} value={st.id}>{st.full_name} ({st.admission_no})</option>
                    ))}
                  </select>
                  <select
                    value={certCat}
                    onChange={(e) => setCertCat(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="Academic Excellence">Academic Excellence</option>
                    <option value="Termly Merit">Termly Merit</option>
                    <option value="Laboratory Practical">Laboratory Practical</option>
                    <option value="Club Leadership">Club Leadership</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={certTitle}
                  onChange={(e) => setCertTitle(e.target.value)}
                  placeholder="Certificate title (e.g. Best Chemistry Practical Student)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <input
                  type="text"
                  required
                  value={certDesc}
                  onChange={(e) => setCertDesc(e.target.value)}
                  placeholder="Citation / reason for award..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-medium">
                  Issue & Generate QR
                </button>
              </form>
            )}

            <div className={`${canIssueCerts ? 'lg:col-span-6' : 'lg:col-span-12'} rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3`}>
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">Verify Certificate Code</h2>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Certificates</span>
                </button>
              </div>
              <form onSubmit={handleVerifyCert} className="flex gap-2">
                <input
                  type="text"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="Enter cert number or QR code (e.g. BSS-CERT-2027-0001)"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-medium">
                  Verify
                </button>
              </form>
              {verifyRes && (
                <div className={`p-3 rounded-lg text-xs border ${verifyRes.valid ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 text-emerald-900 dark:text-emerald-200' : 'bg-red-50 border-red-200 text-red-800'}`}>
                  {verifyRes.valid ? (
                    <p>
                      Authentic: <strong>{verifyRes.certificate.title}</strong> issued to{' '}
                      <strong>{verifyRes.certificate.student_name}</strong> ({verifyRes.certificate.cert_number}) by{' '}
                      {verifyRes.certificate.issued_by_name}.
                    </p>
                  ) : (
                    <p>{verifyRes.error || 'Invalid or revoked certificate.'}</p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {certificates.map((cert) => (
              <div
                key={cert.id}
                className={`rounded-xl bg-white dark:bg-slate-900 border-2 p-6 flex items-center justify-between gap-5 ${
                  cert.revoked
                    ? 'border-red-300 dark:border-red-900 opacity-75'
                    : 'border-blue-900/20 dark:border-blue-800'
                }`}
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex items-center gap-2.5">
                    <SchoolLogo logoUrl={schoolSettings.logo_url} schoolName={schoolSettings.school_name} size="sm" />
                    <div>
                      <p className="text-xs font-semibold text-blue-900 dark:text-blue-400">
                        {schoolSettings.school_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {cert.category}
                        {cert.revoked ? ' · REVOKED' : ''}
                      </p>
                    </div>
                  </div>
                  <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{cert.title}</h3>
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Awarded to: {cert.student_name} ({cert.admission_no})
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{cert.description}</p>
                  <div className="pt-2 text-xs font-mono text-slate-500 space-y-0.5">
                    <p>No: {cert.cert_number}</p>
                    <p>Verify Code: {cert.verification_code}</p>
                    <p>Signed: {cert.issued_by_name}</p>
                  </div>
                  {isAcademicLead && !cert.revoked && (
                    <button
                      type="button"
                      onClick={() => handleRevokeCertificate(cert.id)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-red-400 hover:underline no-print"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Revoke Certificate</span>
                    </button>
                  )}
                </div>
                {cert.qrDataUrl && (
                  <img
                    src={cert.qrDataUrl}
                    alt={`QR verification code for ${cert.cert_number}`}
                    className="w-28 h-28 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: TIMETABLE & LESSON REPORTS */}
      {tab === 'timetable' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {isAcademicLead && !offlineMode && (
              <form
                onSubmit={handleCreateTimetable}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
              >
                <h2 className="font-display text-base font-semibold">Add Class Timetable Slot</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <select value={ttForm} onChange={(e) => setTtForm(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                  </select>
                  <select value={ttDay} onChange={(e) => setTtDay(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                  <input type="text" required value={ttTime} onChange={(e) => setTtTime(e.target.value)} placeholder="08:00 - 08:40" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
                  <select value={ttSubject} onChange={(e) => setTtSubject(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {SUBJECT_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input type="text" value={ttTeacher} onChange={(e) => setTtTeacher(e.target.value)} placeholder="Teacher name" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <input type="text" required value={ttRoom} onChange={(e) => setTtRoom(e.target.value)} placeholder="Room (e.g. Lab 1)" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                </div>
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                  Add Timetable Entry
                </button>
              </form>
            )}

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <h2 className="font-display text-base font-semibold mb-4">Class Timetable</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                    <tr>
                      <th className="py-2 px-2">Class</th>
                      <th className="py-2 px-2">Day</th>
                      <th className="py-2 px-2">Time</th>
                      <th className="py-2 px-2">Subject</th>
                      <th className="py-2 px-2">Teacher</th>
                      <th className="py-2 px-2">Room</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {timetables.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 px-2 font-medium">{t.form_class}</td>
                        <td className="py-2 px-2">{t.day_of_week}</td>
                        <td className="py-2 px-2 font-mono text-xs tabular-nums">{t.period_time}</td>
                        <td className="py-2 px-2 font-medium text-blue-900 dark:text-blue-400">{t.subject_name}</td>
                        <td className="py-2 px-2 text-xs">{t.teacher_name}</td>
                        <td className="py-2 px-2 text-xs text-slate-500">{t.room}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {isAcademicStaff && (
            <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <h2 className="font-display text-base font-semibold">Submit Lesson Report</h2>
              <form onSubmit={handleLessonReport} className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <select value={lrSubject} onChange={(e) => setLrSubject(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {SUBJECT_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select value={lrForm} onChange={(e) => setLrForm(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={lrTopic}
                  onChange={(e) => setLrTopic(e.target.value)}
                  placeholder="Lesson topic covered"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <input
                  type="number"
                  value={lrCount}
                  onChange={(e) => setLrCount(e.target.value)}
                  placeholder="Students present"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <input
                  type="text"
                  value={lrRemarks}
                  onChange={(e) => setLrRemarks(e.target.value)}
                  placeholder="Remarks or follow-up needed"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-medium">
                  Save Lesson Report
                </button>
              </form>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 max-h-56 overflow-y-auto">
                {lessonReports.map((r) => (
                  <div key={r.id} className="text-xs py-1.5">
                    <p className="font-semibold">{r.subject} ({r.form_class}) — {r.topic}</p>
                    <p className="text-slate-500">{r.teacher_name} · {r.report_date} · {r.attendance_count} students</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: TEACHER LESSON PLANS */}
      {tab === 'plans' && (isAcademicStaff || user.role === 'lab_teacher') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateLessonPlan}
            className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
          >
            <h2 className="font-display text-base font-semibold">Prepare Lesson Plan</h2>
            <div className="grid grid-cols-2 gap-2">
              <select value={lpSubject} onChange={(e) => setLpSubject(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {SUBJECT_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={lpForm} onChange={(e) => setLpForm(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={lpTopic}
                onChange={(e) => setLpTopic(e.target.value)}
                placeholder="Topic / Sub-topic"
                className="col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <input
                type="date"
                required
                value={lpDate}
                onChange={(e) => setLpDate(e.target.value)}
                className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <textarea
              rows={2}
              required
              value={lpObjectives}
              onChange={(e) => setLpObjectives(e.target.value)}
              placeholder="Learning objectives (By the end of the lesson...)"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <textarea
              rows={2}
              value={lpActivities}
              onChange={(e) => setLpActivities(e.target.value)}
              placeholder="Teacher & learner activities"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <input
              type="text"
              value={lpResources}
              onChange={(e) => setLpResources(e.target.value)}
              placeholder="Teaching aids / KLB textbook pages"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
            <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
              Save Lesson Plan
            </button>
          </form>

          <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">Lesson Plans & Completion Status</h2>
            {lessonPlans.length === 0 ? (
              <p className="text-sm text-slate-500">No lesson plans recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {lessonPlans.map((pl) => (
                  <div key={pl.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 max-w-xl">
                      <p className="text-xs text-slate-500">
                        {pl.subject} · {pl.form_class} · {pl.lesson_date}
                        {pl.teacher_name ? ` · ${pl.teacher_name}` : ''}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{pl.topic}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{pl.objectives}</p>
                      {pl.resources && <p className="text-xs text-slate-500">Resources: {pl.resources}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleLessonPlan(pl)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium shrink-0 ${
                        pl.status === 'completed'
                          ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                          : 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {pl.status === 'completed' ? 'Completed' : 'Mark Completed'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: TERMS, CLASSES, SUBJECTS & TEACHER ALLOCATIONS */}
      {tab === 'setup' && isAcademicStaff && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Teacher Allocations */}
          <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">Teacher Subject & Class Allocations</h2>
            {isAcademicLead && (
              <form onSubmit={handleAssignTeacher} className="grid grid-cols-1 sm:grid-cols-5 gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                <select value={allocTeacherId} onChange={(e) => setAllocTeacherId(Number(e.target.value))} className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {allocTeachers.map((t) => (
                    <option key={t.id} value={t.id}>{t.full_name} ({t.staff_id || t.role})</option>
                  ))}
                </select>
                <select value={allocSubject} onChange={(e) => setAllocSubject(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {SUBJECT_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={allocForm} onChange={(e) => setAllocForm(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                </select>
                <button type="submit" className="px-3 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                  Assign
                </button>
              </form>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto text-xs">
              {teacherAllocs.length === 0 ? (
                <p className="text-slate-500 py-3">No explicit class allocations configured yet.</p>
              ) : (
                teacherAllocs.map((a) => (
                  <div key={a.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{a.teacher_name}</p>
                      <p className="text-slate-500">{a.subject_name} · {a.form_class} ({a.stream})</p>
                    </div>
                    {isAcademicLead && (
                      <button type="button" onClick={() => handleRemoveAlloc(a.id)} className="text-red-700 dark:text-red-400 font-medium hover:underline">
                        Remove
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Academic Terms & School Classes */}
          <div className="lg:col-span-6 space-y-6">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
              <h2 className="font-display text-base font-semibold">Academic Terms & Years</h2>
              {isAcademicLead && (
                <form onSubmit={handleCreateTerm} className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <input type="text" required value={termName} onChange={(e) => setTermName(e.target.value)} placeholder="Term" className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <input type="number" required value={termYear} onChange={(e) => setTermYear(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
                  <input type="date" required value={termStart} onChange={(e) => setTermStart(e.target.value)} className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <input type="date" required value={termEnd} onChange={(e) => setTermEnd(e.target.value)} className="px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <button type="submit" className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium">Add Term</button>
                </form>
              )}
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {terms.map((tm) => (
                  <div key={tm.id} className="py-2 flex items-center justify-between gap-2">
                    <span>
                      <strong>{tm.term_name} {tm.academic_year}</strong> · <span className="font-mono text-slate-500">{tm.start_date} to {tm.end_date}</span>
                    </span>
                    {tm.is_current ? (
                      <span className="font-semibold text-emerald-700 dark:text-emerald-400">Active Term</span>
                    ) : isAcademicLead ? (
                      <button type="button" onClick={() => handleActivateTerm(tm.id)} className="text-blue-800 dark:text-blue-400 font-medium hover:underline">
                        Set Current
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
              <h2 className="font-display text-base font-semibold">Classes, Streams & Subjects</h2>
              {isAcademicLead && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <form onSubmit={handleCreateClass} className="flex gap-1.5">
                    <select value={clsForm} onChange={(e) => setClsForm(e.target.value)} className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                      {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                    </select>
                    <input type="text" required value={clsStream} onChange={(e) => setClsStream(e.target.value)} placeholder="Stream" className="w-24 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                    <button type="submit" className="px-2.5 py-1.5 rounded bg-blue-900 text-white text-xs font-medium">+ Class</button>
                  </form>
                  <form onSubmit={handleCreateSubject} className="flex gap-1.5">
                    <input type="text" required value={subCode} onChange={(e) => setSubCode(e.target.value)} placeholder="Code" className="w-16 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
                    <input type="text" required value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Subject" className="flex-1 px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                    <button type="submit" className="px-2.5 py-1.5 rounded bg-blue-900 text-white text-xs font-medium">+ Subject</button>
                  </form>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                <div>
                  <p className="font-semibold text-slate-500 mb-1">Registered Streams ({schoolClasses.length})</p>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 max-h-36 overflow-y-auto">
                    {schoolClasses.map((c) => (
                      <li key={c.id}>{c.form_class} {c.stream}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-slate-500 mb-1">Subjects ({subjects.length})</p>
                  <ul className="space-y-1 text-slate-700 dark:text-slate-300 max-h-36 overflow-y-auto">
                    {subjects.map((s) => (
                      <li key={s.id}><span className="font-mono text-slate-500">{s.code}</span> · {s.name}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
