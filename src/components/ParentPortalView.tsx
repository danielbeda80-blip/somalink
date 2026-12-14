import React, { useEffect, useState } from 'react';
import { Award, CalendarCheck, GraduationCap, MessageSquareText } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Announcement, User } from '../types';

interface ParentPortalViewProps {
  user: User;
}

interface ChildOverview {
  student: {
    id: number;
    full_name: string;
    admission_no: string;
    form_class: string;
    stream: string;
    relationship: string;
  };
  attendance: Array<{ id: number; date: string; status: string; subject_name: string; remarks: string }>;
  reportCards: Array<{
    session_id: number;
    session_title: string;
    exam_type: string;
    term: string;
    academic_year: number;
    average: number;
    mean_grade: string;
    subjects: Array<{ subject_name: string; score: number; grade: string; remarks: string }>;
  }>;
  feedback: Array<{ id: number; assignment_title: string; subject: string; grade: string; feedback: string }>;
  certificates: Array<{ cert_number: string; title: string; category: string; issued_by_name: string; issued_at: string }>;
}

export const ParentPortalView: React.FC<ParentPortalViewProps> = ({ user }) => {
  const [children, setChildren] = useState<ChildOverview[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await apiFetch<{ children: ChildOverview[]; announcements: Announcement[] }>('/api/parent/overview');
        if (active) {
          setChildren(res.children);
          setAnnouncements(res.announcements);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load parent portal.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user.id]);

  const activeChild = children[selectedIdx];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Parent / Guardian Portal
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Official academic results, attendance history, teacher feedback, and school notices for your linked student(s).
          </p>
        </div>

        {children.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {children.map((c, idx) => (
              <button
                key={c.student.id}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium border ${
                  idx === selectedIdx
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                }`}
              >
                {c.student.full_name} ({c.student.form_class})
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading student records...</p>
      ) : !activeChild ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            No student has been linked to your parent account yet.
          </p>
          <p className="text-xs text-slate-500">
            Please contact the Brightstar System Administrator or Principal office with your student’s admission number to verify linkage.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl bg-blue-950 text-white p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-blue-200">{activeChild.student.relationship}</p>
              <h2 className="font-display text-xl font-bold mt-0.5">{activeChild.student.full_name}</h2>
              <p className="text-xs text-blue-200 font-mono mt-1">
                Admission {activeChild.student.admission_no} · {activeChild.student.form_class} {activeChild.student.stream}
              </p>
            </div>
            <div className="flex gap-6 text-right">
              <div>
                <p className="text-xs text-blue-200">Latest Mean</p>
                <p className="font-mono text-xl font-bold tabular-nums">
                  {activeChild.reportCards[0]?.average ?? 0}% ({activeChild.reportCards[0]?.mean_grade ?? '—'})
                </p>
              </div>
              <div>
                <p className="text-xs text-blue-200">Certificates</p>
                <p className="font-mono text-xl font-bold tabular-nums">{activeChild.certificates.length}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Published Report Cards */}
            <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <h3 className="font-display text-base font-semibold flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                <span>Published Examination Report Cards</span>
              </h3>
              {activeChild.reportCards.length === 0 ? (
                <p className="text-sm text-slate-500 py-4">No published examination results available yet.</p>
              ) : (
                <div className="space-y-5">
                  {activeChild.reportCards.map((card) => (
                    <div key={card.session_id} className="border-t border-slate-100 dark:border-slate-800 pt-4 first:border-0 first:pt-0">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {card.session_title} ({card.exam_type})
                        </p>
                        <p className="font-mono text-xs font-bold text-blue-900 dark:text-blue-400 tabular-nums">
                          Mean {card.average}% · Grade {card.mean_grade}
                        </p>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="text-slate-500 border-b border-slate-200 dark:border-slate-800">
                            <tr>
                              <th className="py-1.5">Subject</th>
                              <th className="py-1.5 text-right">Score</th>
                              <th className="py-1.5 text-right">Grade</th>
                              <th className="py-1.5 pl-3">Remarks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {card.subjects.map((sub) => (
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
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Attendance & Teacher Feedback */}
            <div className="lg:col-span-5 space-y-6">
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <h3 className="font-display text-base font-semibold flex items-center gap-2">
                  <CalendarCheck className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                  <span>Recent Attendance</span>
                </h3>
                {activeChild.attendance.length === 0 ? (
                  <p className="text-sm text-slate-500">No attendance logs yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {activeChild.attendance.slice(0, 8).map((a) => (
                      <div key={a.id} className="py-2 flex items-center justify-between">
                        <div>
                          <span className="font-mono tabular-nums">{a.date}</span>
                          <span className="text-slate-500 ml-2">{a.subject_name}</span>
                        </div>
                        <span
                          className={`font-semibold uppercase ${
                            a.status === 'present'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : a.status === 'late'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {a.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                <h3 className="font-display text-base font-semibold flex items-center gap-2">
                  <MessageSquareText className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                  <span>Assignment Feedback & Awards</span>
                </h3>
                {activeChild.feedback.map((f) => (
                  <div key={f.id} className="text-xs border-b border-slate-100 dark:border-slate-800 pb-2 last:border-0">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {f.assignment_title} ({f.subject}) — Grade {f.grade || 'Graded'}
                    </p>
                    {f.feedback && <p className="text-slate-600 dark:text-slate-400 mt-0.5">{f.feedback}</p>}
                  </div>
                ))}
                {activeChild.certificates.map((cert) => (
                  <div key={cert.cert_number} className="text-xs flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    <span>{cert.title} ({cert.cert_number})</span>
                  </div>
                ))}
                {activeChild.feedback.length === 0 && activeChild.certificates.length === 0 && (
                  <p className="text-sm text-slate-500">No graded assignments or certificates yet.</p>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-display text-base font-semibold">School Notices for Parents</h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {announcements.slice(0, 5).map((a) => (
                <div key={a.id} className="py-2.5 first:pt-0 last:pb-0 text-sm">
                  <p className="font-semibold text-slate-900 dark:text-white">{a.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{a.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
