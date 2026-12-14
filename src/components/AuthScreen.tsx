import React, { useState } from 'react';
import { CheckCircle2, KeyRound, ShieldCheck, Sun, Moon, UserPlus, LogIn, Award } from 'lucide-react';
import { apiFetch, setAuthMemory } from '../lib/api';
import type { SchoolSettings, User, UserRole } from '../types';
import { FORM_CLASSES } from '../types';
import { SchoolLogo } from './SchoolLogo';

interface AuthScreenProps {
  needsAdminClaim: boolean;
  schoolSettings: SchoolSettings;
  lanIp: string;
  darkMode: boolean;
  onToggleDark: () => void;
  onAuthenticated: (user: User) => void;
}

type AuthTab = 'login' | 'register' | 'recover' | 'verify';

export const AuthScreen: React.FC<AuthScreenProps> = ({
  needsAdminClaim,
  schoolSettings,
  lanIp,
  darkMode,
  onToggleDark,
  onAuthenticated,
}) => {
  const [tab, setTab] = useState<AuthTab>('login');
  const [claimMode, setClaimMode] = useState(needsAdminClaim);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Claim Admin form
  const [adminName, setAdminName] = useState('Brightstar System Administrator');
  const [adminUser, setAdminUser] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminRecoveryAnswer, setAdminRecoveryAnswer] = useState('');

  // Login form
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Register form
  const [regName, setRegName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState<UserRole>('student');
  const [regFormClass, setRegFormClass] = useState('Form 2');
  const [regStream, setRegStream] = useState('North');
  const [regAdmissionNo, setRegAdmissionNo] = useState('');
  const [regStaffId, setRegStaffId] = useState('');
  const [regLinkedAdm, setRegLinkedAdm] = useState('');
  const [regInviteCode, setRegInviteCode] = useState('');
  const [regQuestion, setRegQuestion] = useState('What is the name of your primary school?');
  const [regAnswer, setRegAnswer] = useState('');

  // Recovery form
  const [recIdentifier, setRecIdentifier] = useState('');
  const [recQuestion, setRecQuestion] = useState('');
  const [recAnswer, setRecAnswer] = useState('');
  const [recNewPassword, setRecNewPassword] = useState('');

  // Public Certificate Verification
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyResult, setVerifyResult] = useState<{
    valid: boolean;
    certificate?: {
      cert_number: string;
      student_name: string;
      admission_no: string;
      form_class: string;
      title: string;
      category: string;
      issued_by_name: string;
      issued_at: string;
      school_name: string;
    };
    error?: string;
  } | null>(null);

  const handleClaimAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ user: User; token: string; csrfToken: string }>('/api/auth/claim-admin', {
        method: 'POST',
        body: JSON.stringify({
          full_name: adminName,
          username: adminUser,
          password: adminPassword,
          recovery_question: 'School motto keyword?',
          recovery_answer: adminRecoveryAnswer || 'brightstar',
        }),
      });
      setAuthMemory(data.token, data.csrfToken);
      setClaimMode(false);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize administrator.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await apiFetch<{ user: User; token: string; csrfToken: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setAuthMemory(data.token, data.csrfToken);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await apiFetch<{
        pendingApproval: boolean;
        message?: string;
        user: User;
        token?: string;
        csrfToken?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: regName,
          username: regUsername,
          email: regEmail,
          password: regPassword,
          role: regRole,
          form_class: regFormClass,
          stream: regStream,
          admission_no: regAdmissionNo || undefined,
          staff_id: regStaffId || undefined,
          linked_admission_no: regLinkedAdm || undefined,
          invite_code: regInviteCode,
          recovery_question: regQuestion,
          recovery_answer: regAnswer,
        }),
      });

      if (data.pendingApproval) {
        setNotice(data.message || 'Account registered and awaiting administrator approval.');
        setTab('login');
      } else if (data.token && data.csrfToken) {
        setAuthMemory(data.token, data.csrfToken);
        onAuthenticated(data.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  };

  const lookupRecoveryQuestion = async () => {
    setError('');
    setNotice('');
    try {
      const data = await apiFetch<{ recovery_question: string }>('/api/auth/recover/question', {
        method: 'POST',
        body: JSON.stringify({ username: recIdentifier }),
      });
      setRecQuestion(data.recovery_question);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not find recovery question.');
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ message: string }>('/api/auth/recover/reset', {
        method: 'POST',
        body: JSON.stringify({
          username: recIdentifier,
          recovery_answer: recAnswer,
          new_password: recNewPassword,
        }),
      });
      setNotice(data.message);
      setTab('login');
      setRecQuestion('');
      setRecAnswer('');
      setRecNewPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password recovery failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyResult(null);
    setError('');
    if (!verifyCode.trim()) return;
    try {
      const data = await apiFetch<{ valid: boolean; certificate?: any }>(
        `/api/academics/verify/${encodeURIComponent(verifyCode.trim())}`
      );
      setVerifyResult(data);
    } catch (err) {
      setVerifyResult({
        valid: false,
        error: err instanceof Error ? err.message : 'Certificate not found.',
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
      <header className="w-full border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-3.5 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 min-w-0">
          <SchoolLogo logoUrl={schoolSettings.logo_url} schoolName={schoolSettings.school_name} size="sm" />
          <span className="font-display font-bold text-lg text-blue-950 dark:text-white whitespace-nowrap shrink-0">
            SomaLink 2027
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          <button
            type="button"
            onClick={() => { setClaimMode(false); setTab('login'); }}
            className="hover:text-blue-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setClaimMode(false); setTab('register'); }}
            className="hover:text-blue-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => { setClaimMode(false); setTab('verify'); }}
            className="hover:text-blue-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Verify Certificate
          </button>
        </nav>

        <button
          type="button"
          onClick={onToggleDark}
          aria-label="Toggle color theme"
          className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{darkMode ? 'Light' : 'Dark'}</span>
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        {/* Left: Brightstar Identity & Platform Overview */}
        <section className="lg:col-span-6 rounded-2xl bg-blue-950 text-white p-8 md:p-10 flex flex-col justify-between border border-blue-900">
          <div className="space-y-6">
            <div className="flex items-center gap-4">
              <SchoolLogo logoUrl={schoolSettings.logo_url} schoolName={schoolSettings.school_name} size="lg" />
              <div>
                <p className="text-sm text-blue-200 font-medium">{schoolSettings.school_name}</p>
                <h1 className="font-display text-3xl font-bold tracking-tight text-white">
                  SomaLink 2027
                </h1>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <h2 className="font-display text-2xl font-semibold text-white text-balance">
                Learning Without Limits — Offline School Server & Cloud Academic Platform
              </h2>
              <p className="text-blue-100/90 text-base leading-relaxed">
                Unified digital library, Team 1–3 examination processing, QR-verified certificates, laboratory simulations,
                attendance tracking, and curriculum-aligned AI study guidance built for secondary schools.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
              <div className="rounded-xl bg-blue-900/60 border border-blue-800 p-4">
                <p className="text-xs text-blue-200">School Wi-Fi Server</p>
                <p className="font-mono text-sm font-semibold text-white mt-1 tabular-nums">
                  http://{lanIp}:3000
                </p>
              </div>
              <div className="rounded-xl bg-blue-900/60 border border-blue-800 p-4">
                <p className="text-xs text-blue-200">Academic Calendar</p>
                <p className="font-mono text-sm font-semibold text-white mt-1 tabular-nums">
                  {schoolSettings.current_term} · {schoolSettings.current_year}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-8 border-t border-blue-900 text-xs text-blue-200/80 flex flex-wrap items-center justify-between gap-2">
            <span>Central SQLite Database (WAL Mode)</span>
            <span aria-hidden="true">·</span>
            <span>PostgreSQL Ready</span>
            <span aria-hidden="true">·</span>
            <span>Role-Based Access Control</span>
          </div>
        </section>

        {/* Right: Authentication / First-Run Claim / Certificate Verification */}
        <section className="lg:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 flex flex-col justify-center">
          {claimMode ? (
            <form onSubmit={handleClaimAdmin} className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    First-Run System Administrator Setup
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Create the primary Brightstar administrator account to manage users, backups, and school settings.
                  </p>
                </div>
                <ShieldCheck className="w-6 h-6 text-blue-800 dark:text-blue-400 shrink-0" />
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Administrator Full Name
                </label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Admin Username
                  </label>
                  <input
                    type="text"
                    required
                    value={adminUser}
                    onChange={(e) => setAdminUser(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Admin Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Choose strong password"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Recovery Answer (Question: School motto keyword?)
                </label>
                <input
                  type="text"
                  value={adminRecoveryAnswer}
                  onChange={(e) => setAdminRecoveryAnswer(e.target.value)}
                  placeholder="Default: brightstar"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="px-5 py-2.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white font-medium text-sm transition-colors disabled:opacity-60"
                >
                  {loading ? 'Creating Administrator...' : 'Claim Administrator Account'}
                </button>
                <button
                  type="button"
                  onClick={() => setClaimMode(false)}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Use Existing Account Instead
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-6">
              {/* Segmented Tab Controls */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {[
                  { id: 'login', label: 'Sign In', icon: LogIn },
                  { id: 'register', label: 'Register', icon: UserPlus },
                  { id: 'recover', label: 'Recover', icon: KeyRound },
                  { id: 'verify', label: 'Verify Cert', icon: Award },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => { setTab(item.id as AuthTab); setError(''); setNotice(''); }}
                      className={`flex-1 px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                        tab === item.id
                          ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {notice && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
                  {notice}
                </div>
              )}

              {tab === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      School Portal Sign In
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                      Enter your username, admission number, or staff ID.
                    </p>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Username / Admission No / Staff ID
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="e.g. amina.wanjiku or BSS-2027-001"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-700"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={loading}
                      className="px-5 py-2.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white font-medium text-sm transition-colors disabled:opacity-60"
                    >
                      {loading ? 'Signing in...' : 'Sign In'}
                    </button>
                    {needsAdminClaim && (
                      <button
                        type="button"
                        onClick={() => setClaimMode(true)}
                        className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                      >
                        First-time Admin Setup
                      </button>
                    )}
                  </div>
                </form>
              )}

              {tab === 'register' && (
                <form onSubmit={handleRegister} className="space-y-3.5">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Create Brightstar Account
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                      Students receive an admission number automatically. Staff require an invitation code or admin approval.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Username
                      </label>
                      <input
                        type="text"
                        required
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Account Role
                      </label>
                      <select
                        value={regRole}
                        onChange={(e) => setRegRole(e.target.value as UserRole)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      >
                        <option value="student">Student</option>
                        <option value="parent">Parent / Guardian</option>
                        <option value="teacher">Teacher</option>
                        <option value="lab_teacher">Laboratory Teacher</option>
                        <option value="club_patron">Club Patron</option>
                        <option value="academic_dept">Academic Department</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Password (min 8 chars)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                  </div>

                  {regRole === 'student' ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Class / Form
                          </label>
                          <select
                            value={regFormClass}
                            onChange={(e) => setRegFormClass(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                          >
                            {FORM_CLASSES.map((fc) => (
                              <option key={fc} value={fc}>{fc}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Stream
                          </label>
                          <select
                            value={regStream}
                            onChange={(e) => setRegStream(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                          >
                            <option value="North">North</option>
                            <option value="East">East</option>
                            <option value="West">West</option>
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Admission No (optional)
                          </label>
                          <input
                            type="text"
                            value={regAdmissionNo}
                            onChange={(e) => setRegAdmissionNo(e.target.value)}
                            placeholder="Auto-assigned if blank"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                            Student Code (optional)
                          </label>
                          <input
                            type="text"
                            value={regInviteCode}
                            onChange={(e) => setRegInviteCode(e.target.value)}
                            placeholder="Optional school code"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ) : regRole === 'parent' ? (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Student Admission Number to Link (verified by Admin)
                      </label>
                      <input
                        type="text"
                        value={regLinkedAdm}
                        onChange={(e) => setRegLinkedAdm(e.target.value)}
                        placeholder="e.g. BSS-2027-001"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Staff ID (optional)
                        </label>
                        <input
                          type="text"
                          value={regStaffId}
                          onChange={(e) => setRegStaffId(e.target.value)}
                          placeholder="Auto-assigned if blank"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                          Staff Invitation Code
                        </label>
                        <input
                          type="text"
                          value={regInviteCode}
                          onChange={(e) => setRegInviteCode(e.target.value)}
                          placeholder="Leave blank for Admin approval"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Recovery Question
                      </label>
                      <input
                        type="text"
                        required
                        value={regQuestion}
                        onChange={(e) => setRegQuestion(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                        Recovery Answer
                      </label>
                      <input
                        type="text"
                        required
                        value={regAnswer}
                        onChange={(e) => setRegAnswer(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full px-5 py-2.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white font-medium text-sm transition-colors disabled:opacity-60"
                  >
                    {loading ? 'Creating Account...' : 'Create Account'}
                  </button>
                </form>
              )}

              {tab === 'recover' && (
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Password Recovery
                  </h2>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={recIdentifier}
                      onChange={(e) => setRecIdentifier(e.target.value)}
                      placeholder="Username or Admission/Staff ID"
                      className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                    />
                    <button
                      type="button"
                      onClick={lookupRecoveryQuestion}
                      className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Find Question
                    </button>
                  </div>

                  {recQuestion && (
                    <>
                      <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-sm">
                        <span className="text-slate-500 dark:text-slate-400">Security Question: </span>
                        <span className="font-medium text-slate-900 dark:text-white">{recQuestion}</span>
                      </div>
                      <input
                        type="text"
                        required
                        value={recAnswer}
                        onChange={(e) => setRecAnswer(e.target.value)}
                        placeholder="Your security answer"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={recNewPassword}
                        onChange={(e) => setRecNewPassword(e.target.value)}
                        placeholder="New password (min 8 characters)"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                      />
                      <button
                        type="submit"
                        disabled={loading}
                        className="px-5 py-2.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white font-medium text-sm"
                      >
                        Reset Password
                      </button>
                    </>
                  )}
                </form>
              )}

              {tab === 'verify' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                      Verify Official School Certificate
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                      Enter a Brightstar certificate number (e.g. BSS-CERT-2027-0001) or QR verification code.
                    </p>
                  </div>

                  <form onSubmit={handleVerifyCertificate} className="flex gap-2">
                    <input
                      type="text"
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value)}
                      placeholder="BSS-CERT-2027-0001 or BSS27V-..."
                      className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium whitespace-nowrap"
                    >
                      Verify
                    </button>
                  </form>

                  {verifyResult && (
                    <div
                      className={`p-4 rounded-xl border text-sm ${
                        verifyResult.valid
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                          : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
                      }`}
                    >
                      {verifyResult.valid && verifyResult.certificate ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 font-semibold">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Verified Authentic Certificate</span>
                          </div>
                          <p>
                            Recipient: <strong>{verifyResult.certificate.student_name}</strong> ({verifyResult.certificate.admission_no})
                          </p>
                          <p>Title: {verifyResult.certificate.title} ({verifyResult.certificate.category})</p>
                          <p className="text-xs opacity-80">
                            Issued by {verifyResult.certificate.issued_by_name} · {verifyResult.certificate.school_name}
                          </p>
                        </div>
                      ) : (
                        <p>{verifyResult.error || 'Certificate could not be verified.'}</p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
