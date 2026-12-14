import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FlaskConical,
  HeartHandshake,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  ROLE_LABELS,
  type Announcement,
  type DepartmentReport,
  type LessonPlan,
  type SchoolSettings,
  type TeacherAssignment,
  type User,
} from '../types';
import { ParentPortalView } from './ParentPortalView';

interface DashboardViewProps {
  user: User;
  schoolSettings: SchoolSettings;
  lanIp: string;
  offlineMode: boolean;
  onNavigate: (tab: string) => void;
}

interface AdminOverview {
  counts: {
    students: number;
    staff: number;
    parents?: number;
    pendingApprovals: number;
    notes: number;
    videos: number;
    libraryBooks?: number;
    activeLoans?: number;
    overdueLoans?: number;
    quizzes: number;
    assignments: number;
    labSessions: number;
    labRecordsPending?: number;
    labLowStock?: number;
    clubs: number;
    clubMembersTotal?: number;
    clubActivities?: number;
    certificates: number;
    pendingLeaves?: number;
    openIncidents?: number;
    pendingReports?: number;
    unresolvedAlerts?: number;
    lessonPlansCompleted?: number;
    lessonPlansTotal?: number;
  };
  examAverage: number;
  attendanceToday: Array<{ status: string; c: number }>;
  staffAttendanceToday?: Array<{ status: string; c: number }>;
  subjectPerformance: Array<{ subject_name: string; avg_score: number; entries: number }>;
  classRankings?: Array<{ form_class: string; mean_score: number; students_graded: number }>;
  financeSummary?: { collected: number; expenditure: number };
  recentLessonReports: Array<{
    id: number;
    teacher_name: string;
    subject: string;
    form_class: string;
    topic: string;
    objectives_met: string;
    attendance_count: number;
    report_date: string;
  }>;
}

interface StudentReportSummary {
  reportCards: Array<{
    session_id: number;
    session_title: string;
    exam_type: string;
    average: number;
    mean_grade: string;
    subjects: Array<{ subject_name: string; score: number; grade: string }>;
  }>;
  quizAttempts: Array<{ id: number; title: string; subject: string; score: number; total: number; created_at: string }>;
  certificates: Array<{ id: number; cert_number: string; title: string; issued_at: string }>;
}

interface ClassAnalyticsStudent {
  id: number;
  full_name: string;
  admission_no: string;
  form_class: string;
  stream: string;
  exam_avg: number;
  quiz_attempts: number;
  quiz_avg: number;
  submissions_count: number;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  user,
  schoolSettings,
  lanIp,
  offlineMode,
  onNavigate,
}) => {
  if (user.role === 'parent') {
    return <ParentPortalView user={user} />;
  }

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [studentSummary, setStudentSummary] = useState<StudentReportSummary | null>(null);
  const [classAnalytics, setClassAnalytics] = useState<ClassAnalyticsStudent[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [myAssignments, setMyAssignments] = useState<TeacherAssignment[]>([]);
  const [myLessonPlans, setMyLessonPlans] = useState<LessonPlan[]>([]);
  const [deptReports, setDeptReports] = useState<DepartmentReport[]>([]);
  const [repDepartment, setRepDepartment] = useState(ROLE_LABELS[user.role]);
  const [repTitle, setRepTitle] = useState('');
  const [repSummary, setRepSummary] = useState('');
  const [repMsg, setRepMsg] = useState('');
  const [loading, setLoading] = useState(true);

  const isAcademicStaff = ['admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher'].includes(user.role);
  const isStaff = user.role !== 'student';

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const annData = await apiFetch<{ announcements: Announcement[] }>('/api/communication/announcements');
      setAnnouncements(annData.announcements.slice(0, 4));

      if (user.role === 'student') {
        const cardData = await apiFetch<StudentReportSummary>(`/api/academics/report-card/${user.id}`);
        setStudentSummary(cardData);
      } else {
        const ov = await apiFetch<AdminOverview>('/api/admin/overview');
        setOverview(ov);

        if (isAcademicStaff) {
          const ca = await apiFetch<{ students: ClassAnalyticsStudent[] }>('/api/academics/class-analytics');
          setClassAnalytics(ca.students.slice(0, 5));
        }
        if (user.role === 'teacher') {
          const [assignRes, planRes] = await Promise.all([
            apiFetch<{ assignments: TeacherAssignment[] }>('/api/academics/my-assignments'),
            apiFetch<{ plans: LessonPlan[] }>('/api/academics/lesson-plans'),
          ]);
          setMyAssignments(assignRes.assignments);
          setMyLessonPlans(planRes.plans.slice(0, 5));
        }
        if (isStaff) {
          const repRes = await apiFetch<{ reports: DepartmentReport[] }>('/api/admin/department-reports');
          setDeptReports(repRes.reports.slice(0, 6));
        }
      }
    } catch {
      // Handled gracefully when offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [user.id, user.role, offlineMode]);

  const handleSubmitDeptReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setRepMsg('');
    try {
      await apiFetch('/api/admin/department-reports', {
        method: 'POST',
        body: JSON.stringify({
          department: repDepartment,
          title: repTitle,
          term: `${schoolSettings.current_term} ${schoolSettings.current_year}`,
          summary: repSummary,
        }),
      });
      setRepTitle('');
      setRepSummary('');
      setRepMsg('Department report submitted to Principal for review.');
      await loadDashboard();
    } catch (err) {
      setRepMsg(err instanceof Error ? err.message : 'Unable to submit report.');
    }
  };

  const handleApproveReport = async (id: number, status: 'approved' | 'revision_requested') => {
    await apiFetch(`/api/admin/department-reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status,
        principal_notes: status === 'approved' ? 'Approved by Principal Office' : 'Please provide additional details',
      }),
    });
    await loadDashboard();
  };

  const todayPresent = overview?.attendanceToday.find((a) => a.status === 'present')?.c ?? 0;
  const todayLate = overview?.attendanceToday.find((a) => a.status === 'late')?.c ?? 0;
  const todayAbsent = overview?.attendanceToday.find((a) => a.status === 'absent')?.c ?? 0;
  const staffPresent = overview?.staffAttendanceToday?.find((a) => a.status === 'present')?.c ?? 0;

  return (
    <div className="space-y-8">
      {/* Header Welcome Strip */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <p className="text-xs font-medium text-blue-800 dark:text-blue-400">
            {schoolSettings.school_name} · {schoolSettings.current_term} {schoolSettings.current_year}
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-900 dark:text-white mt-1 text-balance">
            Welcome back, {user.full_name}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {ROLE_LABELS[user.role]}
            {user.admission_no ? ` · Admission ${user.admission_no}` : ''}
            {user.staff_id ? ` · Staff ID ${user.staff_id}` : ''}
            {user.form_class ? ` · ${user.form_class} ${user.stream}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {['student', 'teacher', 'academic_dept', 'librarian', 'lab_teacher', 'principal', 'admin'].includes(user.role) && (
            <button
              type="button"
              onClick={() => onNavigate('library')}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Library & Books
            </button>
          )}
          {['student', 'teacher', 'academic_dept', 'principal', 'admin'].includes(user.role) && (
            <button
              type="button"
              onClick={() => onNavigate('ai')}
              className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap"
            >
              Open AI Assistant
            </button>
          )}
          {user.role === 'finance_officer' && (
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap"
            >
              Open Finance Ledger
            </button>
          )}
          {user.role === 'hr_manager' && (
            <button
              type="button"
              onClick={() => onNavigate('hr')}
              className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap"
            >
              Manage Staff & Leaves
            </button>
          )}
          {user.role === 'discipline_officer' && (
            <button
              type="button"
              onClick={() => onNavigate('discipline')}
              className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap"
            >
              Open Discipline Register
            </button>
          )}
          {user.role === 'counsellor' && (
            <button
              type="button"
              onClick={() => onNavigate('counselling')}
              className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap"
            >
              Open Counselling Desk
            </button>
          )}
        </div>
      </div>

      {/* Staff / Departmental KPIs */}
      {isStaff && overview && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">School Population</p>
              <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
                {overview.counts.students} Students
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {overview.counts.staff} Staff · {overview.counts.parents ?? 0} Parents
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {user.role === 'lab_teacher'
                  ? 'Laboratory Sessions'
                  : user.role === 'club_patron'
                  ? 'Clubs & Societies'
                  : user.role === 'librarian'
                  ? 'Library Catalog'
                  : user.role === 'hr_manager'
                  ? 'Pending Leave Requests'
                  : user.role === 'discipline_officer'
                  ? 'Open Conduct Cases'
                  : user.role === 'finance_officer' && overview.financeSummary
                  ? 'Fees Collected'
                  : 'School Exam Mean'}
              </p>
              <p className="font-mono text-2xl font-bold text-blue-900 dark:text-blue-400 mt-2 tabular-nums">
                {user.role === 'lab_teacher'
                  ? overview.counts.labSessions
                  : user.role === 'club_patron'
                  ? overview.counts.clubs
                  : user.role === 'librarian'
                  ? `${overview.counts.libraryBooks ?? 0} Titles`
                  : user.role === 'hr_manager'
                  ? overview.counts.pendingLeaves ?? 0
                  : user.role === 'discipline_officer'
                  ? overview.counts.openIncidents ?? 0
                  : user.role === 'finance_officer' && overview.financeSummary
                  ? `KES ${overview.financeSummary.collected.toLocaleString('en-KE')}`
                  : `${overview.examAverage}%`}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {user.role === 'lab_teacher'
                  ? `${overview.counts.labRecordsPending ?? 0} reports pending · ${overview.counts.labLowStock ?? 0} low stock`
                  : user.role === 'club_patron'
                  ? `${overview.counts.clubMembersTotal ?? 0} student members`
                  : user.role === 'librarian'
                  ? `${overview.counts.activeLoans ?? 0} issued · ${overview.counts.overdueLoans ?? 0} overdue`
                  : user.role === 'hr_manager'
                  ? `${staffPresent} staff marked present today`
                  : user.role === 'discipline_officer'
                  ? 'Active follow-up incidents'
                  : user.role === 'finance_officer' && overview.financeSummary
                  ? `Spent KES ${overview.financeSummary.expenditure.toLocaleString('en-KE')}`
                  : `${overview.counts.lessonPlansCompleted ?? 0}/${overview.counts.lessonPlansTotal ?? 0} lesson plans completed`}
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Today’s Roll Call</p>
              <p className="font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-2 tabular-nums">
                {todayPresent} Present
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {todayLate} Late · {todayAbsent} Absent
              </p>
            </div>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {user.role === 'admin'
                  ? 'Security & Approvals'
                  : user.role === 'principal' || user.role === 'deputy_principal'
                  ? 'Operations Queue'
                  : 'Digital Resources'}
              </p>
              <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
                {user.role === 'admin'
                  ? `${overview.counts.unresolvedAlerts ?? 0} Alerts`
                  : user.role === 'principal' || user.role === 'deputy_principal'
                  ? `${overview.counts.pendingReports ?? 0} Reports`
                  : overview.counts.notes + overview.counts.videos}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {user.role === 'admin'
                  ? `${overview.counts.pendingApprovals} pending account(s)`
                  : user.role === 'principal' || user.role === 'deputy_principal'
                  ? `${overview.counts.openIncidents ?? 0} incidents · ${overview.counts.pendingLeaves ?? 0} leaves`
                  : `${overview.counts.notes} Notes · ${overview.counts.videos} Videos`}
              </p>
            </div>
          </div>

          {/* Dedicated Quick Workspace Banners by Department Role */}
          {user.role === 'teacher' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold">My Assigned Classes & Subjects</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('academics')}
                    className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                  >
                    Open Gradebook & Lesson Plans
                  </button>
                </div>
                {myAssignments.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No subject allocations assigned yet. Contact the Academic Department for class allocations.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {myAssignments.map((a) => (
                      <div key={a.id} className="py-2 flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-white">{a.subject_name}</span>
                        <span className="font-mono text-slate-500">
                          {a.form_class} ({a.stream})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold">My Lesson Plans</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('academics')}
                    className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                  >
                    Manage Plans
                  </button>
                </div>
                {myLessonPlans.length === 0 ? (
                  <p className="text-xs text-slate-500">No lesson plans created yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {myLessonPlans.map((p) => (
                      <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-white truncate">
                            {p.subject} ({p.form_class}) — {p.topic}
                          </p>
                          <p className="font-mono text-slate-500 tabular-nums">{p.lesson_date}</p>
                        </div>
                        <span
                          className={`uppercase font-semibold shrink-0 ${
                            p.status === 'completed' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {user.role === 'lab_teacher' && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <FlaskConical className="w-6 h-6 text-blue-900 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Laboratory Practicals & Apparatus Store
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    {overview.counts.labSessions} active practicals · {overview.counts.labRecordsPending ?? 0} reports awaiting marks ·{' '}
                    {overview.counts.labLowStock ?? 0} low-stock apparatus items.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('labs')}
                  className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium"
                >
                  Open Laboratories & Inventory
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  Lab Roll Call
                </button>
              </div>
            </div>
          )}

          {user.role === 'club_patron' && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Users className="w-6 h-6 text-blue-900 dark:text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Clubs, Societies & Merit Awards
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    {overview.counts.clubs} active societies · {overview.counts.clubMembersTotal ?? 0} student members ·{' '}
                    {overview.counts.clubActivities ?? 0} logged activities.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('clubs')}
                  className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium"
                >
                  Manage Clubs
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('academics')}
                  className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
                >
                  Issue Club Certificates
                </button>
              </div>
            </div>
          )}

          {['hr_manager', 'librarian', 'counsellor', 'discipline_officer', 'finance_officer'].includes(user.role) && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                {user.role === 'hr_manager' && <Briefcase className="w-6 h-6 text-blue-900 dark:text-blue-400 shrink-0" />}
                {user.role === 'librarian' && <BookOpen className="w-6 h-6 text-blue-900 dark:text-blue-400 shrink-0" />}
                {user.role === 'counsellor' && <HeartHandshake className="w-6 h-6 text-blue-900 dark:text-blue-400 shrink-0" />}
                {user.role === 'discipline_officer' && <ShieldAlert className="w-6 h-6 text-blue-900 dark:text-blue-400 shrink-0" />}
                {user.role === 'finance_officer' && <Banknote className="w-6 h-6 text-blue-900 dark:text-blue-400 shrink-0" />}
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {ROLE_LABELS[user.role]} Workspace
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    All records entered in your department synchronize directly with the central Brightstar database.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    user.role === 'hr_manager'
                      ? 'hr'
                      : user.role === 'librarian'
                      ? 'library'
                      : user.role === 'counsellor'
                      ? 'counselling'
                      : user.role === 'discipline_officer'
                      ? 'discipline'
                      : 'finance'
                  )
                }
                className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium"
              >
                Open {ROLE_LABELS[user.role]} Module
              </button>
            </div>
          )}

          {/* Principal & Deputy Class Rankings + Finance Overview */}
          {['admin', 'principal', 'deputy_principal', 'academic_dept'].includes(user.role) &&
            overview.classRankings &&
            overview.classRankings.length > 0 && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-display text-base font-semibold">Form & Class Academic Ranking</h2>
                  {overview.financeSummary && (
                    <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      Fee Collections: KES {overview.financeSummary.collected.toLocaleString('en-KE')}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {overview.classRankings.map((cr, idx) => (
                    <div key={cr.form_class} className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <p className="text-xs text-slate-500">Rank #{idx + 1} · {cr.students_graded} graded</p>
                      <p className="font-display font-bold text-slate-900 dark:text-white mt-0.5">{cr.form_class}</p>
                      <p className="font-mono text-lg font-bold text-blue-900 dark:text-blue-400 tabular-nums">{cr.mean_score}%</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Subject Mean Performance Chart */}
            <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <div className="flex items-center justify-between mb-5">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Subject Performance Mean
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Average percentage score across recorded examinations
                  </p>
                </div>
                {isAcademicStaff && (
                  <button
                    type="button"
                    onClick={() => onNavigate('academics')}
                    className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                  >
                    Manage Exams
                  </button>
                )}
              </div>

              {overview.subjectPerformance.length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">No exam marks recorded yet.</p>
              ) : (
                <div className="space-y-3.5">
                  {overview.subjectPerformance.map((sub) => (
                    <div key={sub.subject_name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{sub.subject_name}</span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {sub.avg_score}%
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-900 dark:bg-blue-500 transition-all"
                          style={{ width: `${Math.min(100, sub.avg_score)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Lesson Reports & Pending Approvals */}
            <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Recent Lesson Reports
                  </h2>
                  {isAcademicStaff && (
                    <button
                      type="button"
                      onClick={() => onNavigate('academics')}
                      className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                    >
                      Submit Report
                    </button>
                  )}
                </div>
                {overview.recentLessonReports.length === 0 ? (
                  <p className="text-sm text-slate-500">No lesson reports submitted yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {overview.recentLessonReports.slice(0, 4).map((rep) => (
                      <div key={rep.id} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <span className="font-medium text-slate-900 dark:text-white truncate">
                            {rep.subject} · {rep.form_class}
                          </span>
                          <span className="font-mono text-xs text-slate-500 tabular-nums shrink-0">
                            {rep.report_date}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                          {rep.topic} — {rep.teacher_name} ({rep.objectives_met})
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {overview.counts.pendingApprovals > 0 && ['admin', 'principal', 'deputy_principal'].includes(user.role) && (
                <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    {overview.counts.pendingApprovals} account(s) awaiting approval
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('admin')}
                    className="text-xs font-semibold text-blue-900 dark:text-blue-400 hover:underline"
                  >
                    Review
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Departmental Reports Submission & Principal Approval Queue */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSubmitDeptReport}
              className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <ClipboardCheck className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                <span>Submit Departmental Report to Principal</span>
              </h2>
              {repMsg && <p className="text-xs text-emerald-700 dark:text-emerald-400">{repMsg}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={repDepartment}
                  onChange={(e) => setRepDepartment(e.target.value)}
                  placeholder="Department"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="text"
                  required
                  value={repTitle}
                  onChange={(e) => setRepTitle(e.target.value)}
                  placeholder="Report title"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
              <textarea
                rows={2}
                required
                value={repSummary}
                onChange={(e) => setRepSummary(e.target.value)}
                placeholder="Key progress, operational metrics, and requests..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-medium"
              >
                Submit Report
              </button>
            </form>

            <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h2 className="font-display text-base font-semibold">
                {['admin', 'principal', 'deputy_principal'].includes(user.role)
                  ? 'Departmental Reports & Approvals'
                  : 'My Submitted Departmental Reports'}
              </h2>
              {deptReports.length === 0 ? (
                <p className="text-xs text-slate-500">No departmental reports submitted yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {deptReports.map((rep) => (
                    <div key={rep.id} className="py-2.5 first:pt-0 last:pb-0 flex flex-wrap items-start justify-between gap-2 text-xs">
                      <div className="space-y-0.5 max-w-lg">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          {rep.department} · {rep.title}
                        </p>
                        <p className="text-slate-600 dark:text-slate-400">{rep.summary}</p>
                        <p className="text-slate-500">
                          Status:{' '}
                          <span
                            className={`font-semibold uppercase ${
                              rep.status === 'approved'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : rep.status === 'revision_requested'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-blue-900 dark:text-blue-400'
                            }`}
                          >
                            {rep.status.replace('_', ' ')}
                          </span>
                          {rep.submitted_by_name ? ` · By ${rep.submitted_by_name}` : ''}
                        </p>
                      </div>
                      {['admin', 'principal'].includes(user.role) && rep.status === 'submitted' && (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleApproveReport(rep.id, 'approved')}
                            className="px-2.5 py-1 rounded bg-emerald-700 text-white font-medium flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApproveReport(rep.id, 'revision_requested')}
                            className="px-2.5 py-1 rounded border border-amber-400 text-amber-700 dark:text-amber-400 font-medium flex items-center gap-1"
                          >
                            <AlertCircle className="w-3 h-3" />
                            <span>Revise</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Class Analytics Preview & CSV Export for Academic Staff */}
          {isAcademicStaff && classAnalytics.length > 0 && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Student Performance Leaderboard
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Live exam averages, quiz scores, and assignment completion across active learners
                  </p>
                </div>
                <a
                  href="/api/academics/class-analytics.csv"
                  className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV Report</span>
                </a>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th className="py-2 px-2">Student</th>
                      <th className="py-2 px-2">Class</th>
                      <th className="py-2 px-2 text-right">Exam Mean</th>
                      <th className="py-2 px-2 text-right">Quiz Avg</th>
                      <th className="py-2 px-2 text-right">Submissions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {classAnalytics.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2 px-2 font-medium text-slate-900 dark:text-white">
                          {s.full_name} <span className="font-mono text-slate-500">({s.admission_no})</span>
                        </td>
                        <td className="py-2 px-2">{s.form_class} {s.stream}</td>
                        <td className="py-2 px-2 text-right font-mono font-semibold text-blue-900 dark:text-blue-400 tabular-nums">{s.exam_avg}%</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{s.quiz_avg}%</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{s.submissions_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Student Personal Dashboard */}
      {user.role === 'student' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Latest Mean Score</p>
              <p className="font-mono text-2xl font-bold text-blue-900 dark:text-blue-400 mt-2 tabular-nums">
                {studentSummary?.reportCards[0]?.average ?? 0}%
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Grade {studentSummary?.reportCards[0]?.mean_grade ?? '—'}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Quizzes Completed</p>
              <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
                {studentSummary?.quizAttempts.length ?? 0}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Auto-marked practice</p>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Official Certificates</p>
              <p className="font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-2 tabular-nums">
                {studentSummary?.certificates.length ?? 0}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">QR verified awards</p>
            </div>
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Exam Sessions</p>
              <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white mt-2 tabular-nums">
                {studentSummary?.reportCards.length ?? 0}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Team 1 / 2 / 3 History</p>
            </div>
          </div>

          {studentSummary?.reportCards[0] && (
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {studentSummary.reportCards[0].session_title}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Private academic transcript · Only visible to your account and authorized staff
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('academics')}
                  className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                >
                  View Full Report Card
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {studentSummary.reportCards[0].subjects.map((sub) => (
                  <div
                    key={sub.subject_name}
                    className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                  >
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">{sub.subject_name}</p>
                    <div className="flex items-baseline justify-between mt-1.5">
                      <span className="font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                        {sub.score}%
                      </span>
                      <span className="font-mono text-xs font-semibold text-blue-900 dark:text-blue-400">
                        {sub.grade}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Notices & School Network Info */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              School Notices & Exam Reminders
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('communication')}
              className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
            >
              View All Notices
            </button>
          </div>
          {loading ? (
            <p className="text-sm text-slate-500">Loading notices...</p>
          ) : announcements.length === 0 ? (
            <p className="text-sm text-slate-500">No active announcements.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {announcements.map((a) => (
                <div key={a.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-blue-900 dark:text-blue-400">{a.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{a.author_name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{a.created_at.slice(0, 10)}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-1">{a.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">{a.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-xl bg-blue-950 text-white p-6 flex flex-col justify-between border border-blue-900">
          <div className="space-y-3">
            <h2 className="font-display text-base font-semibold text-white">
              School Network & Offline Sync
            </h2>
            <p className="text-sm text-blue-100/90 leading-relaxed">
              Connected devices on Brightstar Wi-Fi synchronize against the single central SQLite school database.
            </p>
            <div className="rounded-lg bg-blue-900/70 border border-blue-800 p-3 space-y-1">
              <p className="text-xs text-blue-200">Classroom Wi-Fi Address</p>
              <p className="font-mono text-sm font-semibold text-white tabular-nums">http://{lanIp}:3000</p>
            </div>
          </div>

          <div className="pt-4 mt-4 border-t border-blue-900 flex items-center justify-between text-xs text-blue-200">
            <span>Central DB: SQLite WAL</span>
            <button
              type="button"
              onClick={() => onNavigate(user.role === 'student' ? 'labs' : 'communication')}
              className="underline hover:text-white font-medium"
            >
              {user.role === 'student' ? 'Open Virtual Labs' : 'Events & Notices'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
