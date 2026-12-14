import React, { useEffect, useState } from 'react';
import { Briefcase, CalendarClock, CheckCircle2, Users, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { ROLE_LABELS, type User, type UserRole } from '../types';

interface HrViewProps {
  user: User;
}

interface StaffMemberRow {
  id: number;
  full_name: string;
  username: string;
  email: string;
  role: UserRole;
  status: string;
  staff_id: string | null;
  last_login: string | null;
  department: string;
  designation: string;
  employment_type: string;
  hire_date: string;
  phone: string;
  qualification: string;
  duty_schedule: string;
}

interface LeaveRequestRow {
  id: number;
  staff_id: number;
  staff_name: string;
  staff_role: UserRole;
  leave_type: string;
  start_date: string;
  end_date: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by_name?: string;
  review_notes: string;
  created_at: string;
}

interface HrReportsPayload {
  byDepartment: Array<{ department: string; count: number }>;
  staffAttendance: Array<{
    id: number;
    full_name: string;
    staff_id: string | null;
    role: UserRole;
    present_count: number;
    late_count: number;
    absent_count: number;
  }>;
  pendingLeaves: number;
  sinceDate: string;
}

export const HrView: React.FC<HrViewProps> = ({ user }) => {
  const isHrLead = ['hr_manager', 'principal', 'admin'].includes(user.role);
  const canViewReports = isHrLead;
  const [tab, setTab] = useState<'leaves' | 'directory' | 'workforce'>(isHrLead ? 'directory' : 'leaves');
  const [staff, setStaff] = useState<StaffMemberRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequestRow[]>([]);
  const [reports, setReports] = useState<HrReportsPayload | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Edit Staff HR Profile state
  const [editingStaff, setEditingStaff] = useState<StaffMemberRow | null>(null);
  const [department, setDepartment] = useState('Academics');
  const [designation, setDesignation] = useState('');
  const [employmentType, setEmploymentType] = useState('Permanent');
  const [hireDate, setHireDate] = useState('');
  const [phone, setPhone] = useState('');
  const [qualification, setQualification] = useState('');
  const [dutySchedule, setDutySchedule] = useState('');

  // Leave request form state
  const [leaveType, setLeaveType] = useState('Annual Leave');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');

  const loadData = async () => {
    setError('');
    try {
      const lRes = await apiFetch<{ leaves: LeaveRequestRow[] }>('/api/hr/leaves');
      setLeaves(lRes.leaves);
      if (isHrLead || user.role === 'deputy_principal') {
        const sRes = await apiFetch<{ staff: StaffMemberRow[] }>('/api/hr/staff');
        setStaff(sRes.staff);
      }
      if (canViewReports) {
        const rRes = await apiFetch<HrReportsPayload>('/api/hr/reports');
        setReports(rRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load HR records.');
    }
  };

  useEffect(() => {
    loadData();
  }, [user.role]);

  const openEditor = (s: StaffMemberRow) => {
    setEditingStaff(s);
    setDepartment(s.department || 'Academics');
    setDesignation(s.designation || '');
    setEmploymentType(s.employment_type || 'Permanent');
    setHireDate(s.hire_date || '');
    setPhone(s.phone || '');
    setQualification(s.qualification || '');
    setDutySchedule(s.duty_schedule || '');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/hr/staff/${editingStaff.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          department,
          designation,
          employment_type: employmentType,
          hire_date: hireDate,
          phone,
          qualification,
          duty_schedule: dutySchedule,
        }),
      });
      setNotice(`Updated HR profile for ${editingStaff.full_name}.`);
      setEditingStaff(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save staff profile.');
    }
  };

  const handleSubmitLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/api/hr/leaves', {
        method: 'POST',
        body: JSON.stringify({
          leave_type: leaveType,
          start_date: startDate,
          end_date: endDate,
          reason: leaveReason,
        }),
      });
      setLeaveReason('');
      setNotice('Leave request submitted to Human Resources.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit leave request.');
    }
  };

  const handleReviewLeave = async (id: number, status: 'approved' | 'rejected') => {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/hr/leaves/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Leave request marked as ${status}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update leave status.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Human Resource & Staff Management
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Staff profiles, departmental assignments, leave requests, and 30-day staff attendance overview.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          {(isHrLead || user.role === 'deputy_principal') && (
            <button
              type="button"
              onClick={() => setTab('directory')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                tab === 'directory' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Staff Directory</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('leaves')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              tab === 'leaves' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Leave Requests</span>
          </button>
          {canViewReports && (
            <button
              type="button"
              onClick={() => setTab('workforce')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                tab === 'workforce' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : ''
              }`}
            >
              <Briefcase className="w-3.5 h-3.5" />
              <span>Workforce Report</span>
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

      {tab === 'directory' && (isHrLead || user.role === 'deputy_principal') && (
        <div className="space-y-6">
          {editingStaff && isHrLead && (
            <form
              onSubmit={handleSaveProfile}
              className="rounded-xl bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">
                  Edit HR Profile: {editingStaff.full_name}
                </h2>
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="text-xs text-slate-500 hover:underline"
                >
                  Cancel
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Department</label>
                  <input
                    type="text"
                    required
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Designation</label>
                  <input
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Senior Chemistry Teacher"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Employment Type</label>
                  <select
                    value={employmentType}
                    onChange={(e) => setEmploymentType(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="Permanent">Permanent</option>
                    <option value="Contract">Contract</option>
                    <option value="BOM Staff">BOM Staff</option>
                    <option value="Intern / TP">Intern / Teaching Practice</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Hire Date</label>
                  <input
                    type="date"
                    value={hireDate}
                    onChange={(e) => setHireDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Qualification</label>
                  <input
                    type="text"
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    placeholder="e.g. B.Ed Science"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Assigned Duty Schedule</label>
                <input
                  type="text"
                  value={dutySchedule}
                  onChange={(e) => setDutySchedule(e.target.value)}
                  placeholder="e.g. Week 4 Duty Master · Assembly & Science Lab Supervision"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
              >
                Save HR Record
              </button>
            </form>
          )}

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2.5 px-2">Staff Member</th>
                  <th className="py-2.5 px-2">Staff ID</th>
                  <th className="py-2.5 px-2">System Role</th>
                  <th className="py-2.5 px-2">Department & Designation</th>
                  <th className="py-2.5 px-2">Terms</th>
                  <th className="py-2.5 px-2">Duty Schedule</th>
                  {isHrLead && <th className="py-2.5 px-2 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {staff.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-2">
                      <p className="font-semibold text-slate-900 dark:text-white">{s.full_name}</p>
                      <p className="text-slate-500">{s.qualification || s.email || `@${s.username}`}</p>
                    </td>
                    <td className="py-2.5 px-2 font-mono">{s.staff_id || '—'}</td>
                    <td className="py-2.5 px-2">{ROLE_LABELS[s.role] || s.role}</td>
                    <td className="py-2.5 px-2">
                      <p className="font-medium text-slate-800 dark:text-slate-200">{s.department}</p>
                      {s.designation && <p className="text-slate-500">{s.designation}</p>}
                    </td>
                    <td className="py-2.5 px-2">{s.employment_type}</td>
                    <td className="py-2.5 px-2 text-slate-600 dark:text-slate-400">{s.duty_schedule || 'Standard timetable'}</td>
                    {isHrLead && (
                      <td className="py-2.5 px-2 text-right">
                        <button
                          type="button"
                          onClick={() => openEditor(s)}
                          className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Edit HR
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'leaves' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitLeave}
            className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 h-fit"
          >
            <h2 className="font-display text-base font-semibold">Apply for Staff Leave</h2>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Leave Type</label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="Annual Leave">Annual Leave</option>
                <option value="Sick Leave">Sick Leave</option>
                <option value="Compassionate Leave">Compassionate Leave</option>
                <option value="Official Duty / Seminar">Official Duty / Seminar</option>
                <option value="Study Leave">Study Leave</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Start Date</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">End Date</label>
                <input
                  type="date"
                  required
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Reason & Handover Plan</label>
              <textarea
                rows={3}
                required
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="State reason and colleague covering lessons..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
            >
              Submit Leave Request
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">
              {isHrLead ? 'All Staff Leave Requests' : 'My Leave History'}
            </h2>
            {leaves.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">No leave requests recorded.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {leaves.map((l) => (
                  <div key={l.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900 dark:text-white">{l.staff_name}</span>
                        <span aria-hidden="true">·</span>
                        <span>{l.leave_type}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{l.start_date} to {l.end_date}</span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-300">{l.reason}</p>
                      <p className="text-xs font-medium">
                        Status:{' '}
                        <span
                          className={
                            l.status === 'approved'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : l.status === 'rejected'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {l.status.toUpperCase()}
                        </span>
                        {l.reviewed_by_name ? ` · Reviewed by ${l.reviewed_by_name}` : ''}
                      </p>
                    </div>
                    {isHrLead && l.status === 'pending' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleReviewLeave(l.id, 'approved')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewLeave(l.id, 'rejected')}
                          className="px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-medium flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'workforce' && canViewReports && reports && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <h2 className="font-display text-base font-semibold">Staff by Department</h2>
            <div className="space-y-2.5">
              {reports.byDepartment.map((d) => (
                <div key={d.department} className="flex items-center justify-between text-sm py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                  <span>{d.department}</span>
                  <span className="font-mono font-semibold text-blue-900 dark:text-blue-400 tabular-nums">{d.count}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-500 pt-2">
              Pending leave applications: <strong className="font-mono tabular-nums">{reports.pendingLeaves}</strong>
            </p>
          </div>

          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 overflow-x-auto">
            <h2 className="font-display text-base font-semibold mb-3">
              30-Day Staff Attendance Summary (Since {reports.sinceDate})
            </h2>
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 px-2">Staff Member</th>
                  <th className="py-2 px-2">Staff ID</th>
                  <th className="py-2 px-2">Role</th>
                  <th className="py-2 px-2 text-right">Present</th>
                  <th className="py-2 px-2 text-right">Late</th>
                  <th className="py-2 px-2 text-right">Absent</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {reports.staffAttendance.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 px-2 font-medium text-slate-900 dark:text-white">{s.full_name}</td>
                    <td className="py-2 px-2 font-mono">{s.staff_id || '—'}</td>
                    <td className="py-2 px-2">{ROLE_LABELS[s.role] || s.role}</td>
                    <td className="py-2 px-2 text-right font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">{s.present_count}</td>
                    <td className="py-2 px-2 text-right font-mono text-amber-700 dark:text-amber-400 tabular-nums">{s.late_count}</td>
                    <td className="py-2 px-2 text-right font-mono text-red-600 dark:text-red-400 tabular-nums">{s.absent_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
