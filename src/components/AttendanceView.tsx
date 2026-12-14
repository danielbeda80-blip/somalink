import React, { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { AttendanceRecord, User } from '../types';
import { FORM_CLASSES } from '../types';

interface AttendanceViewProps {
  user: User;
}

export const AttendanceView: React.FC<AttendanceViewProps> = ({ user }) => {
  const isStaff = user.role !== 'student';
  const isLeadership = ['admin', 'principal', 'deputy_principal'].includes(user.role);

  const [tab, setTab] = useState<'records' | 'rollcall' | 'reports'>(isStaff ? 'rollcall' : 'records');
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [people, setPeople] = useState<User[]>([]);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [formFilter, setFormFilter] = useState('Form 2');
  const [personType, setPersonType] = useState<'student' | 'teacher'>('student');
  const [subjectName, setSubjectName] = useState('Daily Roll Call');
  const [statuses, setStatuses] = useState<Record<number, 'present' | 'absent' | 'late'>>({});
  const [remarks, setRemarks] = useState<Record<number, string>>({});

  // Correction state
  const [correctingId, setCorrectingId] = useState<number | null>(null);
  const [corrStatus, setCorrStatus] = useState<'present' | 'absent' | 'late'>('present');
  const [corrReason, setCorrReason] = useState('');

  // Reports state
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [reportData, setReportData] = useState<{
    summary: Array<{ status: string; count: number }>;
    byPerson: Array<{
      id: number;
      full_name: string;
      admission_no: string | null;
      staff_id: string | null;
      form_class: string;
      present_count: number;
      late_count: number;
      absent_count: number;
      total_marked: number;
    }>;
    dailyTrend?: Array<{ date: string; present: number; late: number; absent: number }>;
  } | null>(null);

  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const loadRecords = async () => {
    try {
      const data = await apiFetch<{ records: AttendanceRecord[] }>(
        `/api/attendance?date=${encodeURIComponent(date)}`
      );
      setRecords(data.records);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load attendance.');
    }
  };

  const loadPeople = async () => {
    if (!isStaff) return;
    try {
      const data = await apiFetch<{ students: User[]; staff: User[] }>('/api/attendance/roster');
      const filtered =
        personType === 'student'
          ? data.students.filter((u) => !formFilter || u.form_class === formFilter)
          : data.staff;
      setPeople(filtered);
      const next: Record<number, 'present' | 'absent' | 'late'> = {};
      filtered.forEach((p) => {
        next[p.id] = 'present';
      });
      setStatuses(next);
    } catch {
      // ignore
    }
  };

  const loadReports = async () => {
    try {
      const data = await apiFetch<any>(
        `/api/attendance/reports?period=${period}&person_type=${personType}`
      );
      setReportData(data);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadRecords();
  }, [date]);

  useEffect(() => {
    if (isStaff) loadPeople();
  }, [formFilter, personType, isStaff]);

  useEffect(() => {
    if (tab === 'reports') loadReports();
  }, [tab, period, personType]);

  const handleSaveRollCall = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback('');
    setError('');
    try {
      const entries = people.map((p) => ({
        person_id: p.id,
        status: statuses[p.id] || 'present',
        remarks: remarks[p.id] || '',
      }));
      const res = await apiFetch<{ recorded: number }>('/api/attendance/record', {
        method: 'POST',
        body: JSON.stringify({ date, subject_name: subjectName, entries }),
      });
      setFeedback(`Saved ${res.recorded} attendance record(s) for ${date}.`);
      loadRecords();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance.');
    }
  };

  const handleCorrectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingId) return;
    setError('');
    try {
      await apiFetch(`/api/attendance/${correctingId}/correct`, {
        method: 'PATCH',
        body: JSON.stringify({ status: corrStatus, correction_reason: corrReason }),
      });
      setCorrectingId(null);
      setCorrReason('');
      setFeedback('Attendance correction saved with audit trail.');
      loadRecords();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to correct attendance.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Attendance & Roll Call
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isStaff
              ? 'Record daily student and staff attendance, log audited corrections, and view reports.'
              : 'Your personal attendance record across classes and school days.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start">
          {isStaff && (
            <button
              type="button"
              onClick={() => setTab('rollcall')}
              className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap ${
                tab === 'rollcall'
                  ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Take Roll Call
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('records')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap ${
              tab === 'records'
                ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Attendance Log
          </button>
          <button
            type="button"
            onClick={() => setTab('reports')}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg whitespace-nowrap ${
              tab === 'reports'
                ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Reports
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {tab === 'rollcall' && isStaff && (
        <form
          onSubmit={handleSaveRollCall}
          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Date</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            {isLeadership && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Register Type
                </label>
                <select
                  value={personType}
                  onChange={(e) => setPersonType(e.target.value as 'student' | 'teacher')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="student">Students</option>
                  <option value="teacher">Teachers & Staff</option>
                </select>
              </div>
            )}

            {personType === 'student' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Class</label>
                <select
                  value={formFilter}
                  onChange={(e) => setFormFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="">All Classes</option>
                  {FORM_CLASSES.map((fc) => (
                    <option key={fc} value={fc}>{fc}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Session / Subject
              </label>
              <input
                type="text"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Name</th>
                  <th className="py-2.5 px-4 font-medium">ID / Class</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {people.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white">{p.full_name}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500 tabular-nums">
                      {p.admission_no || p.staff_id} · {p.form_class || p.role}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-1.5">
                        {(['present', 'late', 'absent'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setStatuses((prev) => ({ ...prev, [p.id]: st }))}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize border transition-colors ${
                              statuses[p.id] === st
                                ? st === 'present'
                                  ? 'bg-emerald-700 text-white border-emerald-700'
                                  : st === 'late'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-red-700 text-white border-red-700'
                                : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <input
                        type="text"
                        value={remarks[p.id] || ''}
                        onChange={(e) => setRemarks((prev) => ({ ...prev, [p.id]: e.target.value }))}
                        placeholder="Optional note"
                        className="w-full px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
          >
            Save Roll Call
          </button>
        </form>
      )}

      {tab === 'records' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recorded Entries
            </h2>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button
                type="button"
                onClick={() => setDate('')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Show Recent
              </button>
            </div>
          </div>

          {correctingId !== null && (
            <form
              onSubmit={handleCorrectSubmit}
              className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-wrap items-end gap-3"
            >
              <div>
                <label className="block text-xs font-medium mb-1">New Status</label>
                <select
                  value={corrStatus}
                  onChange={(e) => setCorrStatus(e.target.value as 'present' | 'absent' | 'late')}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                </select>
              </div>
              <div className="flex-1 min-w-[220px]">
                <label className="block text-xs font-medium mb-1">Audit Reason (Required)</label>
                <input
                  type="text"
                  required
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="e.g. Excused medical appointment"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-medium"
              >
                Apply Correction
              </button>
              <button
                type="button"
                onClick={() => setCorrectingId(null)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm"
              >
                Cancel
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Date</th>
                  <th className="py-2.5 px-3 font-medium">Name</th>
                  <th className="py-2.5 px-3 font-medium">Session</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Audit / Remarks</th>
                  {isStaff && <th className="py-2.5 px-3 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {records.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No attendance records found for this date.
                    </td>
                  </tr>
                ) : (
                  records.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-3 font-mono text-xs tabular-nums">{r.date}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-white">
                        {r.full_name}
                        <span className="block text-xs font-normal text-slate-500">
                          {r.admission_no || r.staff_id}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-300">{r.subject_name}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`text-xs font-semibold capitalize ${
                            r.status === 'present'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : r.status === 'late'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400">
                        {r.remarks}
                        {r.correction_reason && (
                          <span className="block text-amber-700 dark:text-amber-400">
                            Corrected by {r.corrected_by_name}: {r.correction_reason}
                          </span>
                        )}
                      </td>
                      {isStaff && (
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setCorrectingId(r.id);
                              setCorrStatus(r.status);
                            }}
                            className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                          >
                            Correct
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['daily', 'weekly', 'monthly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize ${
                    period === p ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {p} Report
                </button>
              ))}
            </div>

            {isLeadership && (
              <select
                value={personType}
                onChange={(e) => setPersonType(e.target.value as 'student' | 'teacher')}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="student">Student Attendance</option>
                <option value="teacher">Teacher Attendance</option>
              </select>
            )}
          </div>

          <div className="grid grid-cols-3 gap-4">
            {(['present', 'late', 'absent'] as const).map((st) => {
              const count = reportData?.summary.find((s) => s.status === st)?.count ?? 0;
              return (
                <div key={st} className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                  <p className="text-xs text-slate-500 capitalize">{st}</p>
                  <p className="font-mono text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
                    {count}
                  </p>
                </div>
              );
            })}
          </div>

          {reportData?.dailyTrend && reportData.dailyTrend.length > 0 && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-200">Daily Attendance Trend</span>
                <div className="flex items-center gap-3 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" /> Present</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" /> Late</span>
                  <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" /> Absent</span>
                </div>
              </div>
              {(() => {
                const days = reportData.dailyTrend.slice(-14);
                const maxTotal = Math.max(1, ...days.map((d) => d.present + d.late + d.absent));
                return (
                  <div className="flex items-end gap-2 h-32 pt-2 overflow-x-auto">
                    {days.map((d) => {
                      const total = d.present + d.late + d.absent;
                      const hPresent = (d.present / maxTotal) * 96;
                      const hLate = (d.late / maxTotal) * 96;
                      const hAbsent = (d.absent / maxTotal) * 96;
                      return (
                        <div key={d.date} className="flex-1 min-w-[36px] flex flex-col items-center gap-1">
                          <div className="w-full max-w-[28px] flex flex-col-reverse rounded overflow-hidden bg-slate-200 dark:bg-slate-800" style={{ height: '96px' }} title={`${d.date}: ${d.present} present, ${d.late} late, ${d.absent} absent (Total ${total})`}>
                            <div className="bg-emerald-600 w-full" style={{ height: `${hPresent}px` }} />
                            <div className="bg-amber-500 w-full" style={{ height: `${hLate}px` }} />
                            <div className="bg-red-600 w-full" style={{ height: `${hAbsent}px` }} />
                          </div>
                          <span className="font-mono text-[10px] text-slate-500 tabular-nums">{d.date.slice(5)}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}

          {isStaff && reportData?.byPerson && reportData.byPerson.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <tr>
                    <th className="py-2 px-3 font-medium">Name</th>
                    <th className="py-2 px-3 font-medium">Class / ID</th>
                    <th className="py-2 px-3 font-medium text-right">Present</th>
                    <th className="py-2 px-3 font-medium text-right">Late</th>
                    <th className="py-2 px-3 font-medium text-right">Absent</th>
                    <th className="py-2 px-3 font-medium text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {reportData.byPerson.map((row) => {
                    const rate = row.total_marked
                      ? Math.round(((row.present_count + row.late_count) / row.total_marked) * 100)
                      : 0;
                    return (
                      <tr key={row.id}>
                        <td className="py-2 px-3 font-medium">{row.full_name}</td>
                        <td className="py-2 px-3 font-mono text-xs text-slate-500">
                          {row.admission_no || row.staff_id} · {row.form_class || 'Staff'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{row.present_count}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{row.late_count}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{row.absent_count}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold tabular-nums">{rate}%</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
