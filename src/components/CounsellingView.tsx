import React, { useEffect, useState } from 'react';
import { Calendar, Compass, HeartHandshake, Lock } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { User } from '../types';

interface CounsellingViewProps {
  user: User;
}

interface AppointmentRow {
  id: number;
  student_id: number;
  student_name?: string;
  admission_no?: string;
  form_class?: string;
  counsellor_name?: string;
  scheduled_date: string;
  topic: string;
  status: 'requested' | 'scheduled' | 'completed' | 'cancelled';
}

interface ConfidentialCaseRow {
  id: number;
  student_id: number;
  student_name: string;
  admission_no: string;
  form_class: string;
  case_title: string;
  confidential_notes: string;
  referral_source: string;
  follow_up_date: string;
  status: 'open' | 'monitoring' | 'closed';
  updated_at: string;
}

interface CareerResourceRow {
  id: number;
  title: string;
  category: string;
  description: string;
  guide_text: string;
  target_form: string;
  created_at: string;
}

interface StudentDirectoryRow {
  id: number;
  full_name: string;
  admission_no: string;
  form_class: string;
}

export const CounsellingView: React.FC<CounsellingViewProps> = ({ user }) => {
  const isCounsellor = user.role === 'counsellor';
  const canPublishResource = ['counsellor', 'admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher'].includes(
    user.role
  );
  const [tab, setTab] = useState<'appointments' | 'resources' | 'cases'>('appointments');
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [resources, setResources] = useState<CareerResourceRow[]>([]);
  const [cases, setCases] = useState<ConfidentialCaseRow[]>([]);
  const [students, setStudents] = useState<StudentDirectoryRow[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Appointment form
  const [aptStudentId, setAptStudentId] = useState('');
  const [aptDate, setAptDate] = useState(new Date().toISOString().slice(0, 10));
  const [aptTopic, setAptTopic] = useState('');

  // Confidential case form (counsellor ONLY)
  const [caseStudentId, setCaseStudentId] = useState('');
  const [caseTitle, setCaseTitle] = useState('');
  const [caseNotes, setCaseNotes] = useState('');
  const [caseSource, setCaseSource] = useState('Self / Staff Referral');
  const [caseFollowUp, setCaseFollowUp] = useState('');

  // Career resource form
  const [resTitle, setResTitle] = useState('');
  const [resCategory, setResCategory] = useState('Career Pathway');
  const [resTargetForm, setResTargetForm] = useState('All Forms');
  const [resDesc, setResDesc] = useState('');
  const [resGuide, setResGuide] = useState('');

  const loadData = async () => {
    setError('');
    try {
      const [aptRes, resData] = await Promise.all([
        apiFetch<{ appointments: AppointmentRow[] }>('/api/counselling/appointments'),
        apiFetch<{ resources: CareerResourceRow[] }>('/api/counselling/resources'),
      ]);
      setAppointments(aptRes.appointments);
      setResources(resData.resources);

      if (user.role !== 'student' && user.role !== 'parent') {
        const stuRes = await apiFetch<{ students: StudentDirectoryRow[] }>('/api/counselling/students');
        setStudents(stuRes.students);
        if (!aptStudentId && stuRes.students[0]) setAptStudentId(String(stuRes.students[0].id));
        if (!caseStudentId && stuRes.students[0]) setCaseStudentId(String(stuRes.students[0].id));
      }

      if (isCounsellor) {
        const caseData = await apiFetch<{ cases: ConfidentialCaseRow[] }>('/api/counselling/cases');
        setCases(caseData.cases);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load guidance & counselling data.');
    }
  };

  useEffect(() => {
    loadData();
  }, [user.role]);

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/counselling/appointments', {
        method: 'POST',
        body: JSON.stringify({
          student_id: user.role === 'student' ? user.id : Number(aptStudentId),
          scheduled_date: aptDate,
          topic: aptTopic,
        }),
      });
      setAptTopic('');
      setNotice('Counselling appointment request recorded.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request appointment.');
    }
  };

  const handleAppointmentStatus = async (id: number, status: 'scheduled' | 'completed' | 'cancelled') => {
    try {
      await apiFetch(`/api/counselling/appointments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update appointment.');
    }
  };

  const handleCreateCase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/counselling/cases', {
        method: 'POST',
        body: JSON.stringify({
          student_id: Number(caseStudentId),
          case_title: caseTitle,
          confidential_notes: caseNotes,
          referral_source: caseSource,
          follow_up_date: caseFollowUp,
        }),
      });
      setCaseTitle('');
      setCaseNotes('');
      setNotice('Confidential counselling file saved securely.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create confidential case.');
    }
  };

  const handleCaseStatus = async (id: number, status: 'open' | 'monitoring' | 'closed') => {
    try {
      await apiFetch(`/api/counselling/cases/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update case status.');
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/counselling/resources', {
        method: 'POST',
        body: JSON.stringify({
          title: resTitle,
          category: resCategory,
          target_form: resTargetForm,
          description: resDesc,
          guide_text: resGuide,
        }),
      });
      setResTitle('');
      setResDesc('');
      setResGuide('');
      setNotice('Career & guidance resource published.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish guide.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Guidance, Counselling & Career Support
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Student appointments, career pathway guides, and counsellor-restricted support records.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('appointments')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              tab === 'appointments' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Appointments</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('resources')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              tab === 'resources' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Career & Study Guides</span>
          </button>
          {isCounsellor && (
            <button
              type="button"
              onClick={() => setTab('cases')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                tab === 'cases' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Confidential Cases</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {tab === 'appointments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleBookAppointment}
            className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-blue-900 dark:text-blue-400" />
              <span>{user.role === 'student' ? 'Request Counselling Session' : 'Schedule / Refer Student'}</span>
            </h2>
            {user.role !== 'student' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student</label>
                <select
                  value={aptStudentId}
                  onChange={(e) => setAptStudentId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.admission_no} · {s.form_class})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Preferred Date</label>
              <input
                type="date"
                required
                value={aptDate}
                onChange={(e) => setAptDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Topic / Focus</label>
              <input
                type="text"
                required
                value={aptTopic}
                onChange={(e) => setAptTopic(e.target.value)}
                placeholder="e.g. Subject selection, exam stress, mentorship"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
            >
              {isCounsellor ? 'Schedule Appointment' : 'Submit Request'}
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Counselling Appointments</h2>
            {appointments.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No appointments scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {appointments.map((a) => (
                  <div key={a.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {a.topic}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {a.student_name ? `${a.student_name} (${a.form_class}) · ` : ''}
                        Date: <span className="font-mono tabular-nums">{a.scheduled_date}</span>
                        {' · '}
                        Status: <span className="uppercase font-semibold">{a.status}</span>
                      </p>
                    </div>
                    {isCounsellor && (
                      <div className="flex items-center gap-2 text-xs">
                        {a.status === 'requested' && (
                          <button
                            type="button"
                            onClick={() => handleAppointmentStatus(a.id, 'scheduled')}
                            className="px-2.5 py-1 rounded bg-blue-900 text-white font-medium"
                          >
                            Confirm
                          </button>
                        )}
                        {a.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => handleAppointmentStatus(a.id, 'completed')}
                            className="px-2.5 py-1 rounded border border-emerald-600 text-emerald-700 dark:text-emerald-400 font-medium"
                          >
                            Complete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'resources' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {canPublishResource && (
            <form
              onSubmit={handleAddResource}
              className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 h-fit"
            >
              <h2 className="font-display text-base font-semibold">Publish Career / Study Guide</h2>
              <input
                type="text"
                required
                placeholder="Guide title"
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={resCategory}
                  onChange={(e) => setResCategory(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <input
                  type="text"
                  value={resTargetForm}
                  onChange={(e) => setResTargetForm(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Short summary"
                value={resDesc}
                onChange={(e) => setResDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <textarea
                rows={4}
                required
                placeholder="Detailed advice, KUCCPS cluster requirements, or study tips..."
                value={resGuide}
                onChange={(e) => setResGuide(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button
                type="submit"
                className="w-full px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
              >
                Publish Resource
              </button>
            </form>
          )}

          <div className={`${canPublishResource ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-4`}>
            {resources.map((r) => (
              <div
                key={r.id}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2"
              >
                <div className="text-xs text-slate-500">
                  <span className="font-semibold text-blue-900 dark:text-blue-400">{r.category}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{r.target_form}</span>
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{r.title}</h3>
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">{r.description}</p>
                <p className="text-sm text-slate-600 dark:text-slate-400 whitespace-pre-line pt-1">{r.guide_text}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'cases' && isCounsellor && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateCase}
            className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 h-fit"
          >
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-900 dark:text-blue-400" />
              <span>New Confidential Case File</span>
            </h2>
            <p className="text-xs text-slate-500">
              Restricted strictly to the Guidance Counsellor account. Notes are hidden from all other staff, parents, and students.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student</label>
              <select
                value={caseStudentId}
                onChange={(e) => setCaseStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.admission_no} · {s.form_class})
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              required
              placeholder="Case title"
              value={caseTitle}
              onChange={(e) => setCaseTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <input
              type="text"
              placeholder="Referral source"
              value={caseSource}
              onChange={(e) => setCaseSource(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <input
              type="date"
              value={caseFollowUp}
              onChange={(e) => setCaseFollowUp(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <textarea
              rows={4}
              required
              placeholder="Confidential session notes & support plan..."
              value={caseNotes}
              onChange={(e) => setCaseNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
            >
              Save Confidential Case
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Active Confidential Case Records</h2>
            {cases.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No confidential cases logged.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {cases.map((c) => (
                  <div key={c.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {c.case_title} · {c.student_name} ({c.form_class})
                      </p>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold uppercase text-blue-900 dark:text-blue-400">{c.status}</span>
                        {c.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={() => handleCaseStatus(c.id, 'closed')}
                            className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-medium"
                          >
                            Close Case
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-500">
                      Referral: {c.referral_source} {c.follow_up_date ? `· Follow-up: ${c.follow_up_date}` : ''}
                    </p>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{c.confidential_notes}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
