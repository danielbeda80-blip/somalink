import React, { useEffect, useState } from 'react';
import { Award, Trophy, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ClubActivity, ClubItem, User } from '../types';

interface ClubsViewProps {
  user: User;
}

export const ClubsView: React.FC<ClubsViewProps> = ({ user }) => {
  const canManageClubs = ['admin', 'principal', 'deputy_principal', 'club_patron', 'teacher'].includes(user.role);

  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [activities, setActivities] = useState<ClubActivity[]>([]);
  const [selectedClubId, setSelectedClubId] = useState<number>(0);
  const [filterBySelectedClub, setFilterBySelectedClub] = useState(false);
  const [members, setMembers] = useState<any[]>([]);
  const [notice, setNotice] = useState('');

  // New Club
  const [cName, setCName] = useState('');
  const [cCat, setCCat] = useState('Science & Technology');
  const [cSched, setCSched] = useState('');
  const [cDesc, setCDesc] = useState('');

  // New Activity
  const [actClubId, setActClubId] = useState<number>(0);
  const [actTitle, setActTitle] = useState('');
  const [actType, setActType] = useState('Meeting');
  const [actSummary, setActSummary] = useState('');
  const [actAch, setActAch] = useState('');
  const [actCount, setActCount] = useState('20');
  const [actPhoto, setActPhoto] = useState<File | null>(null);

  const loadClubs = async () => {
    try {
      const data = await apiFetch<{ clubs: ClubItem[]; activities: ClubActivity[] }>('/api/clubs');
      setClubs(data.clubs);
      setActivities(data.activities);
      if (data.clubs.length) {
        if (!selectedClubId) setSelectedClubId(data.clubs[0].id);
        if (!actClubId) setActClubId(data.clubs[0].id);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadClubs();
  }, []);

  useEffect(() => {
    if (!selectedClubId) return;
    apiFetch<{ members: any[] }>(`/api/clubs/${selectedClubId}/members`)
      .then((d) => setMembers(d.members))
      .catch(() => setMembers([]));
  }, [selectedClubId]);

  const handleJoin = async (clubId: number) => {
    await apiFetch(`/api/clubs/${clubId}/join`, { method: 'POST', body: JSON.stringify({}) });
    setNotice('Joined club membership roster.');
    loadClubs();
  };

  const handleLeave = async (clubId: number) => {
    await apiFetch(`/api/clubs/${clubId}/leave`, { method: 'DELETE' });
    setNotice('Left club membership roster.');
    loadClubs();
  };

  const handleCreateClub = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/clubs', {
      method: 'POST',
      body: JSON.stringify({
        name: cName,
        category: cCat,
        meeting_schedule: cSched,
        description: cDesc,
      }),
    });
    setCName('');
    setCSched('');
    setCDesc('');
    setNotice('Club registered.');
    loadClubs();
  };

  const handlePostActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actClubId) return;
    const formData = new FormData();
    formData.append('title', actTitle);
    formData.append('activity_type', actType);
    formData.append('summary', actSummary);
    formData.append('achievement', actAch);
    formData.append('attendance_count', actCount);
    if (actPhoto) formData.append('photo', actPhoto);

    await apiFetch(`/api/clubs/${actClubId}/activities`, {
      method: 'POST',
      isFormData: true,
      body: formData,
    });
    setActTitle('');
    setActSummary('');
    setActAch('');
    setActPhoto(null);
    setNotice('Club activity & report logged.');
    loadClubs();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Clubs & Societies
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Student membership, patrons, meetings, competitions, achievements, and activity photographs.
        </p>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {clubs.map((c) => (
          <div
            key={c.id}
            onClick={() => setSelectedClubId(c.id)}
            className={`rounded-xl bg-white dark:bg-slate-900 border p-5 cursor-pointer flex flex-col justify-between space-y-4 ${
              selectedClubId === c.id
                ? 'border-blue-800 dark:border-blue-500'
                : 'border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="space-y-1.5">
              <p className="text-xs text-slate-500">{c.category} · Patron: {c.patron_name}</p>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">{c.name}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">{c.description}</p>
              <p className="text-xs text-blue-900 dark:text-blue-400 pt-1">{c.meeting_schedule}</p>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800">
              <span className="text-xs text-slate-500 flex items-center gap-1 font-mono tabular-nums">
                <Users className="w-3.5 h-3.5" />
                {c.member_count} Members
              </span>
              {user.role === 'student' && !c.is_member && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleJoin(c.id);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium"
                >
                  Join Club
                </button>
              )}
              {Boolean(c.is_member) && (
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Member</span>
                  {user.role === 'student' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleLeave(c.id);
                      }}
                      className="text-[11px] font-medium text-red-700 dark:text-red-400 hover:underline"
                    >
                      Leave
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Club Activities & Achievements Feed */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold">Activities, Competitions & Achievements</h2>
              <button
                type="button"
                onClick={() => setFilterBySelectedClub((f) => !f)}
                className="px-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
              >
                {filterBySelectedClub ? 'Show All Clubs' : 'Filter Selected Club'}
              </button>
            </div>
            <div className="space-y-4">
              {activities
                .filter((a) => !filterBySelectedClub || !selectedClubId || a.club_id === selectedClubId)
                .map((a) => (
                <div key={a.id} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{a.club_name} · {a.activity_type}</span>
                    <span className="font-mono tabular-nums">{a.activity_date}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{a.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{a.summary}</p>
                  {a.achievement && (
                    <p className="text-xs font-semibold text-blue-900 dark:text-blue-400 flex items-center gap-1.5">
                      <Trophy className="w-3.5 h-3.5" />
                      <span>{a.achievement}</span>
                    </p>
                  )}
                  {a.photo_path && (
                    <img
                      src={a.photo_path}
                      alt={a.title}
                      referrerPolicy="no-referrer"
                      className="w-full max-h-56 object-cover rounded-lg border border-slate-200 dark:border-slate-700 mt-2"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <h3 className="font-display text-sm font-semibold mb-3">Selected Club Member Roster</h3>
            {members.length === 0 ? (
              <p className="text-xs text-slate-500">No members recorded for this club yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {members.map((m) => (
                  <div key={m.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-xs flex justify-between">
                    <span className="font-medium">{m.full_name} ({m.form_class})</span>
                    <span className="text-slate-500">{m.role_in_club}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {canManageClubs && (
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handlePostActivity}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Award className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                <span>Log Club Activity / Competition</span>
              </h2>
              <select
                value={actClubId}
                onChange={(e) => setActClubId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                {clubs.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input type="text" required value={actTitle} onChange={(e) => setActTitle(e.target.value)} placeholder="Activity title" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                <select value={actType} onChange={(e) => setActType(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  <option value="Meeting">Meeting</option>
                  <option value="Competition">Competition</option>
                  <option value="Achievement">Achievement</option>
                  <option value="Project">Project</option>
                </select>
              </div>
              <textarea required rows={3} value={actSummary} onChange={(e) => setActSummary(e.target.value)} placeholder="Report summary..." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <div className="grid grid-cols-2 gap-2">
                <input type="text" value={actAch} onChange={(e) => setActAch(e.target.value)} placeholder="Award / Achievement (optional)" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                <input type="number" value={actCount} onChange={(e) => setActCount(e.target.value)} placeholder="Attendance count" className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Activity Photograph (optional)</label>
                <input type="file" accept="image/*" onChange={(e) => setActPhoto(e.target.files?.[0] || null)} className="text-xs w-full" />
              </div>
              <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                Save Activity Report
              </button>
            </form>

            <form
              onSubmit={handleCreateClub}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h3 className="font-display text-sm font-semibold">Register New Society / Club</h3>
              <input type="text" required value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Club name" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <input type="text" required value={cCat} onChange={(e) => setCCat(e.target.value)} placeholder="Category" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <input type="text" required value={cSched} onChange={(e) => setCSched(e.target.value)} placeholder="Meeting schedule (e.g. Thursdays 4PM)" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <textarea required rows={2} value={cDesc} onChange={(e) => setCDesc(e.target.value)} placeholder="Club mission & activities" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <button type="submit" className="w-full px-4 py-2 rounded-lg border border-blue-900 text-blue-900 dark:text-blue-400 text-xs font-medium">
                Create Club
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
