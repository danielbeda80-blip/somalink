import React, { useEffect, useState } from 'react';
import {
  Banknote,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  CalendarCheck,
  FlaskConical,
  GraduationCap,
  HeartHandshake,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Shield,
  ShieldAlert,
  Sun,
  Trash2,
  UserCircle2,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { AcademicsView } from './components/AcademicsView';
import { AdminView } from './components/AdminView';
import { AiAssistantView } from './components/AiAssistantView';
import { AttendanceView } from './components/AttendanceView';
import { AuthScreen } from './components/AuthScreen';
import { ClubsView } from './components/ClubsView';
import { CommunicationView } from './components/CommunicationView';
import { CounsellingView } from './components/CounsellingView';
import { DashboardView } from './components/DashboardView';
import { DisciplineView } from './components/DisciplineView';
import { FinanceView } from './components/FinanceView';
import { HrView } from './components/HrView';
import { LaboratoryView } from './components/LaboratoryView';
import { LibraryView } from './components/LibraryView';
import { SchoolLogo } from './components/SchoolLogo';
import { apiFetch, clearAuthMemory, setAuthMemory } from './lib/api';
import {
  flushOfflineQueue,
  getQueuedOperations,
  refreshOfflineCache,
  removeQueuedOperation,
  type QueuedOperation,
} from './lib/offlineSync';
import { ROLE_LABELS, type SchoolSettings, type User } from './types';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [needsAdminClaim, setNeedsAdminClaim] = useState(false);
  const [schoolSettings, setSchoolSettings] = useState<SchoolSettings>({
    id: 1,
    school_name: 'Brightstar Integrated Secondary School',
    platform_name: 'SomaLink 2027',
    tagline: 'Learning Without Limits',
    logo_url: '/src/assets/images/brightstar_official_crest_1797250671050.jpg',
    current_term: 'Term 1',
    current_year: 2027,
  });
  const [lanIp, setLanIp] = useState('127.0.0.1');
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('somalink_theme') === 'dark');
  const [offlineMode, setOfflineMode] = useState(() => !navigator.onLine);
  const [queuedOps, setQueuedOps] = useState<QueuedOperation[]>(() => getQueuedOperations());
  const [queueModalOpen, setQueueModalOpen] = useState(false);
  const [syncBanner, setSyncBanner] = useState('');
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Profile modal / view state
  const [profEmail, setProfEmail] = useState('');
  const [profQuestion, setProfQuestion] = useState('');
  const [profAnswer, setProfAnswer] = useState('');
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [profileNotice, setProfileNotice] = useState('');
  const [profileError, setProfileError] = useState('');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('somalink_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    const onOnline = () => setOfflineMode(false);
    const onOffline = () => setOfflineMode(true);
    const onQueueChanged = () => setQueuedOps(getQueuedOperations());
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('somalink-queue-changed', onQueueChanged);
    window.addEventListener('storage', onQueueChanged);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('somalink-queue-changed', onQueueChanged);
      window.removeEventListener('storage', onQueueChanged);
    };
  }, []);

  useEffect(() => {
    async function bootstrap() {
      try {
        const status = await apiFetch<{
          needsAdminClaim: boolean;
          schoolSettings: SchoolSettings;
          lanIp: string;
        }>('/api/auth/status');
        setNeedsAdminClaim(status.needsAdminClaim);
        if (status.schoolSettings) setSchoolSettings(status.schoolSettings);
        setLanIp(status.lanIp);

        const me = await apiFetch<{ user: User; csrfToken?: string }>('/api/auth/me');
        if (me.csrfToken) {
          setAuthMemory('', me.csrfToken);
        }
        setUser(me.user);
      } catch {
        setUser(null);
      } finally {
        setBooting(false);
      }
    }
    bootstrap();
  }, []);

  useEffect(() => {
    if (user) {
      setProfEmail(user.email || '');
      setProfQuestion(user.recovery_question || '');
      if (!offlineMode) {
        refreshOfflineCache().catch(() => {});
        apiFetch<{ unreadCount: number }>('/api/communication/notifications')
          .then((res) => setUnreadNotifications(res.unreadCount || 0))
          .catch(() => {});
      }
    }
  }, [user, offlineMode, activeTab]);

  const handleSyncQueue = async () => {
    try {
      const res = await flushOfflineQueue();
      setQueuedOps(getQueuedOperations());
      setQueueModalOpen(false);
      setSyncBanner(`Synchronized ${res.synced} queued offline action(s) to the central database.`);
      setTimeout(() => setSyncBanner(''), 5000);
    } catch (err) {
      setSyncBanner(err instanceof Error ? err.message : 'Sync failed.');
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuthMemory();
    setUser(null);
    setActiveTab('dashboard');
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice('');
    setProfileError('');
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          email: profEmail,
          recovery_question: profQuestion,
          recovery_answer: profAnswer,
        }),
      });
      setUser(res.user);
      setProfAnswer('');
      setProfileNotice('Profile details updated.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not update profile.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice('');
    setProfileError('');
    if (newPass !== confirmPass) {
      setProfileError('New password and confirmation do not match.');
      return;
    }
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currPass,
          new_password: newPass,
        }),
      });
      setCurrPass('');
      setNewPass('');
      setConfirmPass('');
      setProfileNotice(res.message);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to change password.');
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 text-sm">
        Loading SomaLink 2027...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        needsAdminClaim={needsAdminClaim}
        schoolSettings={schoolSettings}
        lanIp={lanIp}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode((d) => !d)}
        onAuthenticated={(u) => {
          setUser(u);
          setNeedsAdminClaim(false);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  const r = user.role;
  const isAdminLeader = ['admin', 'principal', 'deputy_principal'].includes(r);
  const canSeeFinance = ['admin', 'principal', 'finance_officer'].includes(r);
  const isStaff = !['student', 'parent'].includes(r);

  const navItems = [
    { id: 'dashboard', label: r === 'parent' ? 'Parent Portal' : 'Dashboard', icon: LayoutDashboard },
    ...(['admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher', 'lab_teacher', 'club_patron', 'student'].includes(r)
      ? [{ id: 'academics', label: 'Academics & Exams', icon: GraduationCap }]
      : []),
    ...(['admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher', 'hr_manager', 'lab_teacher', 'club_patron', 'discipline_officer', 'student'].includes(r)
      ? [{ id: 'attendance', label: 'Attendance', icon: CalendarCheck }]
      : []),
    ...(['admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher', 'librarian', 'lab_teacher', 'student'].includes(r)
      ? [{ id: 'library', label: 'Library & Books', icon: BookOpen }]
      : []),
    ...(['admin', 'principal', 'academic_dept', 'teacher', 'student'].includes(r)
      ? [{ id: 'ai', label: 'AI Assistant', icon: Bot }]
      : []),
    ...(['admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher', 'lab_teacher', 'student'].includes(r)
      ? [{ id: 'labs', label: 'Laboratories', icon: FlaskConical }]
      : []),
    ...(['admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher', 'club_patron', 'student'].includes(r)
      ? [{ id: 'clubs', label: 'Clubs & Societies', icon: Users }]
      : []),
    ...(canSeeFinance ? [{ id: 'finance', label: 'Finance & Fees', icon: Banknote }] : []),
    ...(isStaff ? [{ id: 'hr', label: ['admin', 'principal', 'hr_manager'].includes(r) ? 'HR & Staff' : 'Staff Leaves', icon: Briefcase }] : []),
    ...(isStaff ? [{ id: 'discipline', label: ['admin', 'principal', 'deputy_principal', 'discipline_officer'].includes(r) ? 'Discipline & Gate' : 'Report Incident', icon: ShieldAlert }] : []),
    ...(['admin', 'principal', 'deputy_principal', 'counsellor', 'teacher', 'student'].includes(r)
      ? [{ id: 'counselling', label: 'Guidance & Careers', icon: HeartHandshake }]
      : []),
    {
      id: 'communication',
      label: unreadNotifications > 0 ? `Notices (${unreadNotifications})` : 'Notices & Events',
      icon: Bell,
    },
    ...(isAdminLeader ? [{ id: 'admin', label: 'Administration', icon: Shield }] : []),
    { id: 'profile', label: 'My Profile', icon: UserCircle2 },
  ];

  const activeNav = navItems.find((n) => n.id === activeTab) || navItems[0];
  const queuedCount = queuedOps.length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-blue-950 text-white border-r border-blue-900 no-print">
        <div className="p-5 border-b border-blue-900 flex items-center gap-3">
          <SchoolLogo logoUrl={schoolSettings.logo_url} schoolName={schoolSettings.school_name} size="sm" />
          <div className="min-w-0">
            <p className="font-display font-bold text-base text-white truncate">SomaLink 2027</p>
            <p className="text-[11px] text-blue-200 truncate">{schoolSettings.tagline}</p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-blue-950 font-semibold'
                    : 'text-blue-100/85 hover:bg-blue-900/70 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-blue-900 space-y-3">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className="w-full text-left text-xs hover:bg-blue-900/50 p-1.5 -m-1.5 rounded-lg transition-colors"
          >
            <p className="font-semibold text-white truncate">{user.full_name}</p>
            <p className="text-blue-200 truncate">{ROLE_LABELS[user.role]}</p>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full px-3 py-2 rounded-lg bg-blue-900/80 hover:bg-blue-800 text-xs font-medium text-white flex items-center justify-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-blue-950 text-white flex flex-col z-10">
            <div className="p-4 border-b border-blue-900 flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <SchoolLogo logoUrl={schoolSettings.logo_url} schoolName={schoolSettings.school_name} size="sm" />
                <span className="font-display font-bold text-base truncate">SomaLink 2027</span>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 ${
                      activeTab === item.id ? 'bg-white text-blue-950 font-semibold' : 'text-blue-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-blue-900 space-y-2">
              <p className="text-xs font-semibold text-white truncate">{user.full_name}</p>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full px-3 py-2 rounded-lg bg-blue-900 text-xs font-medium text-white"
              >
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
              <span className="hidden sm:inline">{schoolSettings.school_name}</span>
              <span className="hidden sm:inline mx-2 text-slate-400">/</span>
              <span className="text-slate-900 dark:text-white font-semibold">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setOfflineMode((m) => !m)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                offlineMode
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5" />
              <span>{offlineMode ? 'Offline Mode' : 'Online'}</span>
            </button>

            {queuedCount > 0 && (
              <button
                type="button"
                onClick={() => setQueueModalOpen(true)}
                className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Queue ({queuedCount})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {syncBanner && (
          <div className="bg-blue-900 text-white px-6 py-2 text-xs font-medium text-center no-print">
            {syncBanner}
          </div>
        )}

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6">
          {activeTab === 'dashboard' && (
            <DashboardView
              user={user}
              schoolSettings={schoolSettings}
              lanIp={lanIp}
              offlineMode={offlineMode}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'academics' && (
            <AcademicsView user={user} schoolSettings={schoolSettings} offlineMode={offlineMode} />
          )}
          {activeTab === 'attendance' && <AttendanceView user={user} />}
          {activeTab === 'library' && <LibraryView user={user} offlineMode={offlineMode} />}
          {activeTab === 'ai' && <AiAssistantView user={user} offlineMode={offlineMode} />}
          {activeTab === 'labs' && <LaboratoryView user={user} offlineMode={offlineMode} />}
          {activeTab === 'clubs' && <ClubsView user={user} />}
          {activeTab === 'finance' && canSeeFinance && <FinanceView user={user} />}
          {activeTab === 'hr' && isStaff && <HrView user={user} />}
          {activeTab === 'discipline' && isStaff && <DisciplineView user={user} />}
          {activeTab === 'counselling' && <CounsellingView user={user} />}
          {activeTab === 'communication' && (
            <CommunicationView
              user={user}
              onNotificationsUpdated={(count) => setUnreadNotifications(count)}
            />
          )}
          {activeTab === 'admin' && isAdminLeader && (
            <AdminView
              user={user}
              schoolSettings={schoolSettings}
              lanIp={lanIp}
              onSettingsUpdated={setSchoolSettings}
            />
          )}
          {activeTab === 'profile' && (
            <div className="max-w-4xl space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  My Account & Security Profile
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Manage your Brightstar contact details, password recovery question, and login password.
                </p>
              </div>

              {profileNotice && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
                  {profileNotice}
                </div>
              )}
              {profileError && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                  {profileError}
                </div>
              )}

              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 grid grid-cols-1 sm:grid-cols-4 gap-4 text-sm">
                <div>
                  <p className="text-xs text-slate-500">Full Name</p>
                  <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{user.full_name}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Role</p>
                  <p className="font-semibold text-blue-900 dark:text-blue-400 mt-0.5">{ROLE_LABELS[user.role]}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">School ID</p>
                  <p className="font-mono font-semibold mt-0.5">{user.admission_no || user.staff_id || user.username}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Class / Username</p>
                  <p className="font-mono mt-0.5">
                    {user.form_class ? `${user.form_class} ${user.stream}` : `@${user.username}`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <form
                  onSubmit={handleUpdateProfile}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
                >
                  <h2 className="font-display text-base font-semibold">Contact & Recovery Settings</h2>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={profEmail}
                      onChange={(e) => setProfEmail(e.target.value)}
                      placeholder="name@brightstar.ac.ke"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Recovery Question
                    </label>
                    <input
                      type="text"
                      value={profQuestion}
                      onChange={(e) => setProfQuestion(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      New Recovery Answer (leave blank to keep current)
                    </label>
                    <input
                      type="text"
                      value={profAnswer}
                      onChange={(e) => setProfAnswer(e.target.value)}
                      placeholder="Optional update"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
                  >
                    Save Profile Settings
                  </button>
                </form>

                <form
                  onSubmit={handleChangePassword}
                  className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
                >
                  <h2 className="font-display text-base font-semibold flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                    <span>Change Password</span>
                  </h2>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Current Password
                    </label>
                    <input
                      type="password"
                      required
                      value={currPass}
                      onChange={(e) => setCurrPass(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      New Password (min 8 chars)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPass}
                      onChange={(e) => setNewPass(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Confirm New Password
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={confirmPass}
                      onChange={(e) => setConfirmPass(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium"
                  >
                    Update Password
                  </button>
                </form>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Offline Sync Queue Inspector Modal */}
      {queueModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 no-print">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Offline Synchronization Queue ({queuedCount})
                </h2>
                <p className="text-xs text-slate-500">
                  Actions saved offline are replayed safely to the school database once online.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQueueModalOpen(false)}
                aria-label="Close queue inspector"
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-64 overflow-y-auto">
              {queuedOps.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">No pending offline operations.</p>
              ) : (
                queuedOps.map((op) => (
                  <div key={op.client_op_id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">{op.label}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {op.entity_type} · {op.createdAt.slice(0, 19).replace('T', ' ')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeQueuedOperation(op.client_op_id)}
                      className="p-1.5 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded"
                      aria-label={`Discard ${op.label}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setQueueModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                Close
              </button>
              {!offlineMode && queuedCount > 0 && (
                <button
                  type="button"
                  onClick={handleSyncQueue}
                  className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync All Now</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
