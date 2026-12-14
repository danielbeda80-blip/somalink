import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, Database, Download, Edit3, KeyRound, Link2, Search, Shield, Upload, Users, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { FORM_CLASSES, ROLE_LABELS, type SchoolSettings, type User, type UserRole } from '../types';
import { SchoolLogo } from './SchoolLogo';

interface AdminViewProps {
  user: User;
  schoolSettings: SchoolSettings;
  lanIp: string;
  onSettingsUpdated: (settings: SchoolSettings) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  user,
  schoolSettings,
  lanIp,
  onSettingsUpdated,
}) => {
  const [users, setUsers] = useState<User[]>([]);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [backups, setBackups] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loginHistory, setLoginHistory] = useState<any[]>([]);
  const [parentLinks, setParentLinks] = useState<any[]>([]);
  const [linkParentId, setLinkParentId] = useState<number>(0);
  const [linkStudentId, setLinkStudentId] = useState<number>(0);
  const [linkRel, setLinkRel] = useState('Parent / Guardian');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // User Directory Filters
  const [userQuery, setUserQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Create User form
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('student');
  const [newForm, setNewForm] = useState('Form 2');
  const [newStream, setNewStream] = useState('North');

  // Edit User modal state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('student');
  const [editForm, setEditForm] = useState('Form 2');
  const [editStream, setEditStream] = useState('North');
  const [editPassword, setEditPassword] = useState('');

  // Invitation code form
  const [invCode, setInvCode] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('teacher');
  const [invUses, setInvUses] = useState('15');

  // School settings form
  const [schName, setSchName] = useState(schoolSettings.school_name);
  const [schTerm, setSchTerm] = useState(schoolSettings.current_term);
  const [schYear, setSchYear] = useState(String(schoolSettings.current_year));

  const loadAdmin = async () => {
    try {
      const [uRes, invRes, logRes, plRes] = await Promise.all([
        apiFetch<{ users: User[] }>('/api/admin/users'),
        apiFetch<{ codes: any[] }>('/api/admin/invitations'),
        apiFetch<{ logs: any[] }>('/api/admin/audit-logs'),
        apiFetch<{ links: any[] }>('/api/admin/parent-links'),
      ]);
      setUsers(uRes.users);
      setInvitations(invRes.codes);
      setAuditLogs(logRes.logs);
      setParentLinks(plRes.links);

      const parents = uRes.users.filter((u) => u.role === 'parent');
      const students = uRes.users.filter((u) => u.role === 'student');
      if (parents.length && !linkParentId) setLinkParentId(parents[0].id);
      if (students.length && !linkStudentId) setLinkStudentId(students[0].id);

      if (['admin', 'principal'].includes(user.role)) {
        const [bkRes, lhRes] = await Promise.all([
          apiFetch<{ backups: any[] }>('/api/admin/backups'),
          apiFetch<{ logins: any[] }>('/api/admin/login-history'),
        ]);
        setBackups(bkRes.backups);
        setLoginHistory(lhRes.logins);
      }
      if (user.role === 'admin') {
        const alRes = await apiFetch<{ alerts: any[] }>('/api/admin/system-alerts');
        setAlerts(alRes.alerts);
      }
    } catch {
      // ignore non-permitted subsections
    }
  };

  useEffect(() => {
    loadAdmin();
  }, []);

  const handleUserStatus = async (targetId: number, status: 'active' | 'suspended' | 'deactivated') => {
    setError('');
    try {
      await apiFetch(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(`Account status updated to ${status}.`);
      loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  const handleResolveAlert = async (alertId: number) => {
    setError('');
    try {
      await apiFetch(`/api/admin/system-alerts/${alertId}/resolve`, { method: 'PATCH', body: JSON.stringify({}) });
      setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, resolved: 1 } : a)));
      setNotice('Security alert marked as resolved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve alert.');
    }
  };

  const handleLinkParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkParentId || !linkStudentId) return;
    setError('');
    try {
      await apiFetch('/api/admin/parent-links', {
        method: 'POST',
        body: JSON.stringify({ parent_id: linkParentId, student_id: linkStudentId, relationship: linkRel }),
      });
      setNotice('Parent/guardian linked to student.');
      loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link parent and student.');
    }
  };

  const handleRemoveParentLink = async (linkId: number) => {
    setError('');
    try {
      await apiFetch(`/api/admin/parent-links/${linkId}`, { method: 'DELETE' });
      setParentLinks((prev) => prev.filter((l) => l.id !== linkId));
      setNotice('Parent-student link removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove link.');
    }
  };

  const openEditModal = (u: User) => {
    setEditingUser(u);
    setEditRole(u.role);
    setEditForm(u.form_class || 'Form 2');
    setEditStream(u.stream || 'North');
    setEditPassword('');
    setError('');
  };

  const handleSaveUserEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setError('');
    try {
      await apiFetch(`/api/admin/users/${editingUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: editRole,
          form_class: editRole === 'student' ? editForm : '',
          stream: editRole === 'student' ? editStream : '',
          ...(editPassword ? { new_password: editPassword } : {}),
        }),
      });
      setEditingUser(null);
      setEditPassword('');
      setNotice(`Updated account settings for ${editingUser.full_name}.`);
      loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update user.');
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          full_name: newName,
          username: newUsername,
          password: newPassword,
          role: newRole,
          form_class: newRole === 'student' ? newForm : '',
          stream: newRole === 'student' ? newStream : '',
        }),
      });
      setNewName('');
      setNewUsername('');
      setNewPassword('');
      setNotice('User account created.');
      loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/admin/invitations', {
        method: 'POST',
        body: JSON.stringify({
          code: invCode,
          target_role: invRole,
          max_uses: Number(invUses),
        }),
      });
      setInvCode('');
      setNotice('Invitation code generated.');
      loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create code.');
    }
  };

  const handleToggleInvite = async (id: number, currentActive: number) => {
    setError('');
    try {
      await apiFetch(`/api/admin/invitations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !currentActive }),
      });
      setNotice(`Invitation code ${currentActive ? 'deactivated' : 'activated'}.`);
      loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle code.');
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('logo', file);
    try {
      const res = await apiFetch<{ logo_url: string }>('/api/admin/logo', {
        method: 'POST',
        isFormData: true,
        body: fd,
      });
      onSettingsUpdated({ ...schoolSettings, logo_url: res.logo_url });
      setNotice('Official Brightstar school logo updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<{ settings: SchoolSettings }>('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        school_name: schName,
        current_term: schTerm,
        current_year: Number(schYear),
      }),
    });
    onSettingsUpdated(res.settings);
    setNotice('School settings saved.');
  };

  const handleCreateBackup = async () => {
    const res = await apiFetch<{ backup: any }>('/api/admin/backups', { method: 'POST', body: JSON.stringify({}) });
    setNotice(`Created SQLite backup: ${res.backup.filename}`);
    loadAdmin();
  };

  const handleMigrateEduMesh = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('database', file);
    try {
      const res = await apiFetch<{ summary: Record<string, number> }>('/api/admin/migrate-edumesh', {
        method: 'POST',
        isFormData: true,
        body: fd,
      });
      setNotice(`Imported legacy EduMesh DB: ${JSON.stringify(res.summary)}`);
      loadAdmin();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Migration failed.');
    }
  };

  const filteredUsers = users.filter((u) => {
    if (roleFilter && u.role !== roleFilter) return false;
    if (statusFilter && u.status !== statusFilter) return false;
    if (userQuery) {
      const q = userQuery.toLowerCase();
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.admission_no || '').toLowerCase().includes(q) ||
        (u.staff_id || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Administration, Security & Backups
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Manage user approvals, role assignments, invitation codes, replaceable school logo, SQLite backups, and audit logs.
        </p>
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

      {/* School Branding & Replaceable Logo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="font-display text-base font-semibold">School Identity & Replaceable Official Logo</h2>
          <div className="flex items-center gap-4">
            <SchoolLogo logoUrl={schoolSettings.logo_url} schoolName={schoolSettings.school_name} size="lg" />
            <div className="space-y-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Upload the official Brightstar Integrated Secondary School logo (PNG, JPG, WebP) to replace the default crest across headers, report cards, and certificates.
              </p>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-xs font-medium cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Official Logo</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} className="hidden" />
              </label>
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <input
              type="text"
              value={schName}
              onChange={(e) => setSchName(e.target.value)}
              className="sm:col-span-3 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <select value={schTerm} onChange={(e) => setSchTerm(e.target.value)} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
              <option value="Term 1">Term 1</option>
              <option value="Term 2">Term 2</option>
              <option value="Term 3">Term 3</option>
            </select>
            <input
              type="number"
              value={schYear}
              onChange={(e) => setSchYear(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
            />
            <button type="submit" className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800">
              Save Term
            </button>
          </form>
        </div>

        {/* Database Backups & Legacy EduMesh Migration */}
        <div className="lg:col-span-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Database className="w-4 h-4 text-blue-900 dark:text-blue-400" />
              <span>Central Database, Backups & Migration</span>
            </h2>
            <span className="font-mono text-xs text-slate-500">LAN: http://{lanIp}:3000</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {['admin', 'principal'].includes(user.role) && (
              <>
                <button
                  type="button"
                  onClick={handleCreateBackup}
                  className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium"
                >
                  Create SQLite Backup Now
                </button>
                <a
                  href="/api/admin/export/users.csv"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Users CSV</span>
                </a>
                <a
                  href="/api/admin/export/audit-logs.csv"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Audit CSV</span>
                </a>
              </>
            )}
            {user.role === 'admin' && (
              <label className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                Import Legacy edumesh.db
                <input type="file" accept=".db" onChange={handleMigrateEduMesh} className="hidden" />
              </label>
            )}
          </div>

          <div className="space-y-2 max-h-40 overflow-y-auto">
            {backups.length === 0 ? (
              <p className="text-xs text-slate-500">
                {['admin', 'principal'].includes(user.role) ? 'No backups created yet.' : 'Backups are restricted to Admin and Principal.'}
              </p>
            ) : (
              backups.map((b) => (
                <div key={b.filename} className="flex items-center justify-between text-xs p-2 rounded bg-slate-50 dark:bg-slate-800/50">
                  <span className="font-mono truncate">{b.filename}</span>
                  <a
                    href={`/api/admin/backups/${encodeURIComponent(b.filename)}`}
                    className="text-blue-800 dark:text-blue-400 font-medium flex items-center gap-1 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* User Management & Invitation Codes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-900 dark:text-blue-400" />
              <span>User Directory & Account Approvals ({filteredUsers.length} / {users.length})</span>
            </h2>
          </div>

          {/* Add New User Form */}
          <form onSubmit={handleCreateUser} className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Add New School Account</p>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2">
              <input type="text" required value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Full name" className="sm:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <input type="text" required value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="Username" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Password (8+ chars)" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <select value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)} className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {(Object.entries(ROLE_LABELS) as Array<[UserRole, string]>)
                  .filter(([roleKey]) => roleKey !== 'admin' || user.role === 'admin')
                  .map(([roleKey, label]) => (
                    <option key={roleKey} value={roleKey}>{label}</option>
                  ))}
              </select>
              <button type="submit" className="px-3 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium whitespace-nowrap">
                Add User
              </button>
            </div>
            {newRole === 'student' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                <select value={newForm} onChange={(e) => setNewForm(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                </select>
                <select value={newStream} onChange={(e) => setNewStream(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  <option value="North">North Stream</option>
                  <option value="East">East Stream</option>
                  <option value="West">West Stream</option>
                </select>
              </div>
            )}
          </form>

          {/* Search & Filter Directory */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div className="sm:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search by name, username, admission/staff ID..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
              <option value="">All Roles</option>
              {Object.entries(ROLE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending Approval</option>
              <option value="suspended">Suspended</option>
              <option value="deactivated">Deactivated</option>
            </select>
          </div>

          <div className="overflow-x-auto max-h-96 overflow-y-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="py-2 px-2">Name</th>
                  <th className="py-2 px-2">ID / Class</th>
                  <th className="py-2 px-2">Role</th>
                  <th className="py-2 px-2">Status</th>
                  <th className="py-2 px-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => {
                  const canEditTarget = u.role !== 'admin' || user.role === 'admin';
                  return (
                    <tr key={u.id}>
                      <td className="py-2 px-2 font-medium">{u.full_name}</td>
                      <td className="py-2 px-2 font-mono text-slate-500">
                        {u.admission_no || u.staff_id || u.username}
                        {u.form_class ? ` · ${u.form_class}` : ''}
                      </td>
                      <td className="py-2 px-2">{ROLE_LABELS[u.role]}</td>
                      <td className="py-2 px-2">
                        <span
                          className={`font-semibold capitalize ${
                            u.status === 'active'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : u.status === 'pending'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right space-x-2 whitespace-nowrap">
                        {canEditTarget && (
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="text-blue-800 dark:text-blue-400 font-medium hover:underline inline-flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {canEditTarget && u.status !== 'active' && (
                          <button
                            type="button"
                            onClick={() => handleUserStatus(u.id, 'active')}
                            className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline"
                          >
                            Approve / Activate
                          </button>
                        )}
                        {canEditTarget && u.status === 'active' && u.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => handleUserStatus(u.id, 'suspended')}
                            className="text-amber-700 dark:text-amber-400 font-medium hover:underline"
                          >
                            Suspend
                          </button>
                        )}
                        {canEditTarget && u.status !== 'deactivated' && u.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => handleUserStatus(u.id, 'deactivated')}
                            className="text-red-700 dark:text-red-400 font-medium hover:underline"
                          >
                            Deactivate
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Invitation Codes & Audit Log */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-blue-900 dark:text-blue-400" />
              <span>Staff Invitation Codes</span>
            </h2>
            <form onSubmit={handleCreateInvite} className="space-y-2">
              <input type="text" required value={invCode} onChange={(e) => setInvCode(e.target.value)} placeholder="Code (e.g. BSS-SCI-2027)" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
              <div className="flex gap-2">
                <select value={invRole} onChange={(e) => setInvRole(e.target.value as UserRole)} className="flex-1 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  <option value="teacher">Teacher</option>
                  <option value="student">Student</option>
                  <option value="academic_dept">Academic Dept</option>
                  <option value="lab_teacher">Lab Teacher</option>
                  <option value="librarian">Librarian</option>
                  <option value="hr_manager">HR Manager</option>
                  <option value="counsellor">Counsellor</option>
                  <option value="discipline_officer">Discipline Officer</option>
                  <option value="club_patron">Club Patron</option>
                  <option value="finance_officer">Finance Officer</option>
                </select>
                <input type="number" value={invUses} onChange={(e) => setInvUses(e.target.value)} className="w-20 px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
                <button type="submit" className="px-3 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">Create</button>
              </div>
            </form>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
              {invitations.map((inv) => (
                <div key={inv.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <span className={`font-mono font-semibold ${inv.active ? '' : 'line-through opacity-50'}`}>
                      {inv.code}
                    </span>
                    <span className="block text-slate-500">
                      {inv.target_role} · {inv.uses}/{inv.max_uses} uses
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleInvite(inv.id, inv.active)}
                    className={`px-2 py-1 rounded text-[11px] font-medium border ${
                      inv.active
                        ? 'border-red-300 dark:border-red-800 text-red-700 dark:text-red-400'
                        : 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {inv.active ? 'Disable' : 'Enable'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Shield className="w-4 h-4 text-blue-900 dark:text-blue-400" />
              <span>Security Audit Trail</span>
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto text-xs">
              {auditLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="py-2">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {log.action} · {log.actor_name}
                  </p>
                  <p className="text-slate-500">{log.details} ({log.created_at})</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Parent-Student Linking, Login History & System Security Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <h2 className="font-display text-base font-semibold flex items-center gap-2">
            <Link2 className="w-4 h-4 text-blue-900 dark:text-blue-400" />
            <span>Parent–Student Account Links</span>
          </h2>
          <form onSubmit={handleLinkParent} className="space-y-2">
            <select
              value={linkParentId}
              onChange={(e) => setLinkParentId(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value={0}>Select parent / guardian...</option>
              {users.filter((u) => u.role === 'parent').map((p) => (
                <option key={p.id} value={p.id}>{p.full_name} ({p.username})</option>
              ))}
            </select>
            <select
              value={linkStudentId}
              onChange={(e) => setLinkStudentId(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value={0}>Select student...</option>
              {users.filter((u) => u.role === 'student').map((s) => (
                <option key={s.id} value={s.id}>{s.full_name} ({s.admission_no})</option>
              ))}
            </select>
            <div className="flex gap-2">
              <input
                type="text"
                value={linkRel}
                onChange={(e) => setLinkRel(e.target.value)}
                placeholder="Relationship"
                className="flex-1 px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
              <button type="submit" className="px-3 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                Link
              </button>
            </div>
          </form>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto text-xs">
            {parentLinks.length === 0 ? (
              <p className="text-slate-500 py-2">No parent-student links configured yet.</p>
            ) : (
              parentLinks.map((l) => (
                <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900 dark:text-white">{l.parent_name} → {l.student_name}</p>
                    <p className="text-slate-500">{l.relationship} · {l.admission_no}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveParentLink(l.id)}
                    className="text-red-700 dark:text-red-400 font-medium hover:underline shrink-0"
                  >
                    Unlink
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {['admin', 'principal'].includes(user.role) && (
          <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-900 dark:text-blue-400" />
              <span>Login Activity History</span>
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
              {loginHistory.length === 0 ? (
                <p className="text-slate-500 py-2">No recent authentication events.</p>
              ) : (
                loginHistory.slice(0, 25).map((item) => (
                  <div key={item.id} className="py-2">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {item.action} · {item.actor_name}
                    </p>
                    <p className="text-slate-500 font-mono">{item.details || item.ip_address} · {item.created_at}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {user.role === 'admin' && (
          <div className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h2 className="font-display text-base font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>System Security Alerts</span>
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto text-xs">
              {alerts.length === 0 ? (
                <p className="text-slate-500 py-2">No security alerts logged.</p>
              ) : (
                alerts.map((al) => (
                  <div key={al.id} className="py-2 flex items-start justify-between gap-2">
                    <div>
                      <p className={`font-semibold ${al.severity === 'critical' || al.severity === 'high' ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400'}`}>
                        {al.alert_type} ({al.severity})
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">{al.message}</p>
                      <p className="text-slate-500 font-mono">{al.created_at}</p>
                    </div>
                    {!al.resolved ? (
                      <button
                        type="button"
                        onClick={() => handleResolveAlert(al.id)}
                        className="px-2 py-1 rounded border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 font-medium shrink-0"
                      >
                        Resolve
                      </button>
                    ) : (
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium shrink-0">Resolved</span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Inline Edit User / Reset Password Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
          <form
            onSubmit={handleSaveUserEdit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-display text-base font-bold">Edit Account: {editingUser.full_name}</h3>
                <p className="font-mono text-xs text-slate-500">{editingUser.admission_no || editingUser.staff_id || editingUser.username}</p>
              </div>
              <button type="button" onClick={() => setEditingUser(null)} aria-label="Close edit modal">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Role</label>
              <select
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {(Object.entries(ROLE_LABELS) as Array<[UserRole, string]>)
                  .filter(([roleKey]) => roleKey !== 'admin' || user.role === 'admin')
                  .map(([roleKey, label]) => (
                    <option key={roleKey} value={roleKey}>{label}</option>
                  ))}
              </select>
            </div>

            {editRole === 'student' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Class</label>
                  <select
                    value={editForm}
                    onChange={(e) => setEditForm(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Stream</label>
                  <select
                    value={editStream}
                    onChange={(e) => setEditStream(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    <option value="North">North</option>
                    <option value="East">East</option>
                    <option value="West">West</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Reset Password (optional, min 8 chars)
              </label>
              <input
                type="password"
                minLength={8}
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                placeholder="Leave blank to keep unchanged"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingUser(null)} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
