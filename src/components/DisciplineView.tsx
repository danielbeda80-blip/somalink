import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, DoorOpen, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { User } from '../types';

interface DisciplineViewProps {
  user: User;
}

interface StudentDirectoryRow {
  id: number;
  full_name: string;
  admission_no: string;
  form_class: string;
  stream: string;
}

interface DisciplineIncidentRow {
  id: number;
  student_id: number;
  student_name: string;
  admission_no: string;
  form_class: string;
  reported_by_name: string;
  category: string;
  severity: 'minor' | 'moderate' | 'serious';
  incident_date: string;
  description: string;
  action_taken: string;
  follow_up_date: string;
  status: 'open' | 'resolved' | 'escalated';
}

interface StudentMovementRow {
  id: number;
  student_id: number;
  student_name: string;
  admission_no: string;
  form_class: string;
  authorized_by_name: string;
  movement_type: string;
  destination: string;
  reason: string;
  departure_time: string;
  expected_return: string;
  returned_at: string;
  status: 'approved' | 'returned' | 'overdue';
}

export const DisciplineView: React.FC<DisciplineViewProps> = ({ user }) => {
  const canManage = ['admin', 'principal', 'deputy_principal', 'discipline_officer'].includes(user.role);
  const [tab, setTab] = useState<'incidents' | 'movements' | 'report'>(canManage ? 'incidents' : 'report');
  const [students, setStudents] = useState<StudentDirectoryRow[]>([]);
  const [incidents, setIncidents] = useState<DisciplineIncidentRow[]>([]);
  const [repeatStudents, setRepeatStudents] = useState<
    Array<{ id: number; full_name: string; admission_no: string; form_class: string; incident_count: number }>
  >([]);
  const [movements, setMovements] = useState<StudentMovementRow[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Report incident form
  const [studentId, setStudentId] = useState('');
  const [category, setCategory] = useState('Punctuality & Attendance');
  const [severity, setSeverity] = useState<'minor' | 'moderate' | 'serious'>('minor');
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [actionTaken, setActionTaken] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');

  // Movement pass form
  const [movStudentId, setMovStudentId] = useState('');
  const [movementType, setMovementType] = useState('Exeat / Gate Pass');
  const [destination, setDestination] = useState('');
  const [movReason, setMovReason] = useState('');
  const [departureTime, setDepartureTime] = useState('09:00');
  const [expectedReturn, setExpectedReturn] = useState('16:00');

  const loadData = async () => {
    setError('');
    try {
      const stRes = await apiFetch<{ students: StudentDirectoryRow[] }>('/api/discipline/students');
      setStudents(stRes.students);
      if (!studentId && stRes.students[0]) setStudentId(String(stRes.students[0].id));
      if (!movStudentId && stRes.students[0]) setMovStudentId(String(stRes.students[0].id));

      if (canManage) {
        const [incRes, movRes] = await Promise.all([
          apiFetch<{ incidents: DisciplineIncidentRow[]; repeatStudents: any[] }>('/api/discipline/incidents'),
          apiFetch<{ movements: StudentMovementRow[] }>('/api/discipline/movements'),
        ]);
        setIncidents(incRes.incidents);
        setRepeatStudents(incRes.repeatStudents);
        setMovements(movRes.movements);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load discipline records.');
    }
  };

  useEffect(() => {
    loadData();
  }, [user.role]);

  const handleReportIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/discipline/incidents', {
        method: 'POST',
        body: JSON.stringify({
          student_id: Number(studentId),
          category,
          severity,
          incident_date: incidentDate,
          description,
          action_taken: actionTaken,
          follow_up_date: followUpDate,
        }),
      });
      setDescription('');
      setActionTaken('');
      setNotice('Incident report logged and Discipline/Deputy Principal notified.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log incident.');
    }
  };

  const handleUpdateIncident = async (id: number, status: 'open' | 'resolved' | 'escalated') => {
    const actionPrompt = status === 'resolved' ? 'Resolved after parent/student meeting' : '';
    try {
      await apiFetch(`/api/discipline/incidents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, action_taken: actionPrompt }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update incident.');
    }
  };

  const handleAuthorizeMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/discipline/movements', {
        method: 'POST',
        body: JSON.stringify({
          student_id: Number(movStudentId),
          movement_type: movementType,
          destination,
          reason: movReason,
          departure_time: departureTime,
          expected_return: expectedReturn,
        }),
      });
      setDestination('');
      setMovReason('');
      setNotice('Student movement gate pass authorized.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue gate pass.');
    }
  };

  const handleMarkReturned = async (id: number) => {
    try {
      await apiFetch(`/api/discipline/movements/${id}/return`, { method: 'PATCH' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to mark return.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Discipline & Student Movement
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Behaviour incident tracking, follow-ups, repeat-incident monitoring, and gate pass authorization.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          {canManage && (
            <button
              type="button"
              onClick={() => setTab('incidents')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                tab === 'incidents' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Incident Register</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => setTab('movements')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                tab === 'movements' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
              }`}
            >
              <DoorOpen className="w-3.5 h-3.5" />
              <span>Student Movements</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('report')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              tab === 'report' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Submit Report</span>
          </button>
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

      {tab === 'incidents' && canManage && (
        <div className="space-y-6">
          {repeatStudents.length > 0 && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-4 space-y-2">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                Repeat Incident Monitoring (2+ incidents)
              </p>
              <div className="flex flex-wrap gap-4 text-xs">
                {repeatStudents.map((r) => (
                  <span key={r.id} className="font-medium text-slate-900 dark:text-white">
                    {r.full_name} ({r.form_class}) — <strong className="font-mono tabular-nums">{r.incident_count}</strong> cases
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 overflow-x-auto">
            {incidents.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No disciplinary incidents logged.</p>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <tr>
                    <th className="py-2.5 px-2">Date</th>
                    <th className="py-2.5 px-2">Student</th>
                    <th className="py-2.5 px-2">Category & Severity</th>
                    <th className="py-2.5 px-2">Details & Action</th>
                    <th className="py-2.5 px-2">Status</th>
                    <th className="py-2.5 px-2 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {incidents.map((inc) => (
                    <tr key={inc.id}>
                      <td className="py-2.5 px-2 font-mono tabular-nums">{inc.incident_date}</td>
                      <td className="py-2.5 px-2">
                        <p className="font-semibold text-slate-900 dark:text-white">{inc.student_name}</p>
                        <p className="font-mono text-slate-500">{inc.admission_no} · {inc.form_class}</p>
                      </td>
                      <td className="py-2.5 px-2">
                        <p className="font-medium">{inc.category}</p>
                        <p
                          className={`uppercase font-semibold ${
                            inc.severity === 'serious'
                              ? 'text-red-600 dark:text-red-400'
                              : inc.severity === 'moderate'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {inc.severity}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 max-w-md">
                        <p className="text-slate-800 dark:text-slate-200">{inc.description}</p>
                        {inc.action_taken && <p className="text-slate-500 mt-0.5">Action: {inc.action_taken}</p>}
                      </td>
                      <td className="py-2.5 px-2 font-semibold uppercase">{inc.status}</td>
                      <td className="py-2.5 px-2 text-right space-x-1.5 whitespace-nowrap">
                        {inc.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateIncident(inc.id, 'resolved')}
                            className="px-2.5 py-1 rounded bg-emerald-700 text-white font-medium"
                          >
                            Resolve
                          </button>
                        )}
                        {inc.status === 'open' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateIncident(inc.id, 'escalated')}
                            className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 font-medium"
                          >
                            Escalate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {tab === 'movements' && canManage && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAuthorizeMovement}
            className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5 h-fit"
          >
            <h2 className="font-display text-base font-semibold">Authorize Student Gate Pass</h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student</label>
              <select
                value={movStudentId}
                onChange={(e) => setMovStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.admission_no} · {s.form_class})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Movement Type</label>
              <select
                value={movementType}
                onChange={(e) => setMovementType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="Exeat / Gate Pass">Exeat / Gate Pass</option>
                <option value="Medical Appointment">Medical Appointment</option>
                <option value="Official Competition">Official Competition</option>
                <option value="Guardian Pick-Up">Guardian Pick-Up</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Destination</label>
              <input
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Departure</label>
                <input
                  type="text"
                  required
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Expected Return</label>
                <input
                  type="text"
                  required
                  value={expectedReturn}
                  onChange={(e) => setExpectedReturn(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Reason</label>
              <input
                type="text"
                required
                value={movReason}
                onChange={(e) => setMovReason(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
            >
              Issue Movement Pass
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Student Movement Log</h2>
            {movements.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No gate passes issued yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {movements.map((m) => (
                  <div key={m.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {m.student_name} <span className="font-mono text-xs text-slate-500">({m.form_class})</span>
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {m.movement_type} · To {m.destination} · Out {m.departure_time} / Due {m.expected_return}
                      </p>
                      <p className="text-xs text-slate-500">
                        Reason: {m.reason} · Authorized by {m.authorized_by_name}
                      </p>
                    </div>
                    {m.status === 'returned' ? (
                      <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Returned</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleMarkReturned(m.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Mark Returned
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'report' && (
        <form
          onSubmit={handleReportIncident}
          className="max-w-2xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold">Report Student Conduct Incident</h2>
          <p className="text-xs text-slate-500">
            Submitted reports are routed directly to the Discipline Officer and Deputy Principal.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Student</label>
              <select
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} ({s.admission_no} · {s.form_class})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="Punctuality & Attendance">Punctuality & Attendance</option>
                <option value="Classroom Conduct">Classroom Conduct</option>
                <option value="Uniform & Grooming">Uniform & Grooming</option>
                <option value="Laboratory Safety">Laboratory Safety</option>
                <option value="Examination Integrity">Examination Integrity</option>
                <option value="Peer Conflict">Peer Conflict</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as 'minor' | 'moderate' | 'serious')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="minor">Minor</option>
                <option value="moderate">Moderate</option>
                <option value="serious">Serious</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Incident Date</label>
              <input
                type="date"
                required
                value={incidentDate}
                onChange={(e) => setIncidentDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Description</label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Immediate Action Taken</label>
              <input
                type="text"
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Follow-Up Date</label>
              <input
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
          >
            Submit Incident Report
          </button>
        </form>
      )}
    </div>
  );
};
