import React, { useEffect, useState } from 'react';
import { Bell, CalendarDays, CheckCheck, Mail, Send } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Announcement, MessageItem, NotificationItem, SchoolEvent, User } from '../types';

interface CommunicationViewProps {
  user: User;
  onNotificationsUpdated?: (count: number) => void;
}

export const CommunicationView: React.FC<CommunicationViewProps> = ({ user, onNotificationsUpdated }) => {
  const isStaff = !['student', 'parent'].includes(user.role);
  const [tab, setTab] = useState<'board' | 'notifications' | 'events'>('board');
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [notice, setNotice] = useState('');

  // Announcement form
  const [aTitle, setATitle] = useState('');
  const [aCat, setACat] = useState('Principal Notice');
  const [aTarget, setATarget] = useState('all');
  const [aBody, setABody] = useState('');

  // Direct Message form
  const [recipientId, setRecipientId] = useState<number>(0);
  const [mSubject, setMSubject] = useState('');
  const [mBody, setMBody] = useState('');

  // School Event form
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState('Academic');
  const [evDate, setEvDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [evTime, setEvTime] = useState('09:00');
  const [evLocation, setEvLocation] = useState('Main Assembly Hall');
  const [evTarget, setEvTarget] = useState('all');
  const [evDesc, setEvDesc] = useState('');

  const loadAll = async () => {
    try {
      const [annRes, msgRes, notifRes, evRes] = await Promise.all([
        apiFetch<{ announcements: Announcement[] }>('/api/communication/announcements'),
        apiFetch<{ messages: MessageItem[]; contacts: any[] }>('/api/communication/messages'),
        apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>('/api/communication/notifications'),
        apiFetch<{ events: SchoolEvent[] }>('/api/communication/events'),
      ]);
      setAnnouncements(annRes.announcements);
      setMessages(msgRes.messages);
      setContacts(msgRes.contacts);
      setNotifications(notifRes.notifications);
      setUnreadNotifCount(notifRes.unreadCount);
      onNotificationsUpdated?.(notifRes.unreadCount);
      setEvents(evRes.events);
      if (msgRes.contacts.length && !recipientId) {
        setRecipientId(msgRes.contacts[0].id);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/communication/announcements', {
      method: 'POST',
      body: JSON.stringify({
        title: aTitle,
        category: aCat,
        target_role: aTarget,
        body: aBody,
        pinned: aCat === 'Principal Notice',
      }),
    });
    setATitle('');
    setABody('');
    setNotice('Announcement published.');
    loadAll();
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipientId) return;
    await apiFetch('/api/communication/messages', {
      method: 'POST',
      body: JSON.stringify({
        recipient_id: recipientId,
        subject: mSubject,
        body: mBody,
      }),
    });
    setMSubject('');
    setMBody('');
    setNotice('Message delivered.');
    loadAll();
  };

  const handleMarkRead = async (msgId: number) => {
    await apiFetch(`/api/communication/messages/${msgId}/read`, { method: 'PATCH' });
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, is_read: 1 } : m)));
  };

  const handleMarkNotifRead = async (notifId: number) => {
    await apiFetch(`/api/communication/notifications/${notifId}/read`, { method: 'PATCH' });
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === notifId ? { ...n, is_read: 1 } : n));
      const nextCount = next.filter((n) => !n.is_read).length;
      setUnreadNotifCount(nextCount);
      onNotificationsUpdated?.(nextCount);
      return next;
    });
  };

  const handleMarkAllNotifsRead = async () => {
    await apiFetch('/api/communication/notifications/read-all', { method: 'POST', body: JSON.stringify({}) });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
    setUnreadNotifCount(0);
    onNotificationsUpdated?.(0);
    setNotice('All notifications marked as read.');
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/communication/events', {
      method: 'POST',
      body: JSON.stringify({
        title: evTitle,
        event_type: evType,
        event_date: evDate,
        start_time: evTime,
        location: evLocation,
        target_role: evTarget,
        description: evDesc,
      }),
    });
    setEvTitle('');
    setEvDesc('');
    setNotice('School event added to calendar.');
    loadAll();
  };

  const unreadCount = messages.filter((m) => m.recipient_id === user.id && !m.is_read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            School Notices, Alerts & Events
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Official bulletins, personal notifications, direct messaging, and the Brightstar term calendar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setTab('board')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 ${
              tab === 'board' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Notices & Messages</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 ${
              tab === 'notifications' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Alerts ({unreadNotifCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('events')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 ${
              tab === 'events' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Events Calendar</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {tab === 'board' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Announcements */}
          <div className="lg:col-span-6 space-y-4">
            {isStaff && (
              <form
                onSubmit={handlePostAnnouncement}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
              >
                <h2 className="font-display text-base font-semibold flex items-center gap-2">
                  <Bell className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                  <span>Post School Notice</span>
                </h2>
                <input
                  type="text"
                  required
                  value={aTitle}
                  onChange={(e) => setATitle(e.target.value)}
                  placeholder="Announcement headline"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select value={aCat} onChange={(e) => setACat(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    <option value="Principal Notice">Principal Notice</option>
                    <option value="Academic">Academic</option>
                    <option value="Examination">Examination</option>
                    <option value="Assignment">Assignment</option>
                    <option value="Club Activity">Club Activity</option>
                    <option value="Finance">Finance</option>
                    <option value="General">General</option>
                  </select>
                  <select value={aTarget} onChange={(e) => setATarget(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    <option value="all">All School</option>
                    <option value="student">Students Only</option>
                    <option value="parent">Parents & Guardians</option>
                    <option value="teacher">Teachers Only</option>
                    <option value="academic_dept">Academic Dept</option>
                    <option value="hr_manager">HR Dept</option>
                    <option value="finance_officer">Finance Dept</option>
                  </select>
                </div>
                <textarea
                  required
                  rows={3}
                  value={aBody}
                  onChange={(e) => setABody(e.target.value)}
                  placeholder="Write official notice..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <button type="submit" className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                  Publish Announcement
                </button>
              </form>
            )}

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <h2 className="font-display text-base font-semibold">Official Bulletin Board</h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {announcements.map((a) => (
                  <div key={a.id} className="py-3.5 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="font-semibold text-blue-900 dark:text-blue-400">
                        {a.category} · {a.target_role === 'all' ? 'All School' : a.target_role}
                      </span>
                      <span className="font-mono tabular-nums">{a.created_at.slice(0, 10)}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-1">{a.title}</h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{a.body}</p>
                    <p className="text-xs text-slate-500 mt-1">Posted by {a.author_name}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Direct Messages */}
          <div className="lg:col-span-6 space-y-4">
            <form
              onSubmit={handleSendMessage}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
            >
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                <span>Send Direct Message</span>
              </h2>
              <select
                value={recipientId}
                onChange={(e) => setRecipientId(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.role}{c.form_class ? ` · ${c.form_class}` : ''})
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={mSubject}
                onChange={(e) => setMSubject(e.target.value)}
                placeholder="Subject"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <textarea
                required
                rows={3}
                value={mBody}
                onChange={(e) => setMBody(e.target.value)}
                placeholder="Write your message..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Message</span>
              </button>
            </form>

            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold">Inbox & Sent Messages</h2>
                {unreadCount > 0 && (
                  <span className="text-xs font-mono font-semibold text-blue-900 dark:text-blue-400">
                    {unreadCount} unread
                  </span>
                )}
              </div>
              {messages.length === 0 ? (
                <p className="text-sm text-slate-500">No direct messages yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {messages.map((m) => {
                    const isUnreadIncoming = m.recipient_id === user.id && !m.is_read;
                    return (
                      <div key={m.id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between text-xs text-slate-500">
                          <span className={isUnreadIncoming ? 'font-semibold text-blue-900 dark:text-blue-400' : ''}>
                            {m.sender_id === user.id ? `To: ${m.recipient_name}` : `From: ${m.sender_name}`}
                            {isUnreadIncoming ? ' · Unread' : ''}
                          </span>
                          <span className="font-mono tabular-nums">{m.created_at.slice(0, 16)}</span>
                        </div>
                        <h3 className="text-sm font-semibold mt-0.5">{m.subject}</h3>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{m.body}</p>
                        {isUnreadIncoming && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(m.id)}
                            className="mt-1.5 text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline"
                          >
                            Mark as Read
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'notifications' && (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">Notification History</h2>
              <p className="text-xs text-slate-500">Automated updates from exams, timetables, library, HR, and messages</p>
            </div>
            {unreadNotifCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllNotifsRead}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All Read</span>
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No notifications recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.map((n) => (
                <div key={n.id} className="py-3 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className={`font-semibold ${n.is_read ? 'text-slate-600 dark:text-slate-400' : 'text-blue-900 dark:text-blue-400'}`}>
                        {n.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{n.created_at.slice(0, 16)}</span>
                      {!n.is_read && <span className="font-semibold text-amber-700 dark:text-amber-400">· Unread</span>}
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{n.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                  </div>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkNotifRead(n.id)}
                      className="text-xs font-medium text-blue-800 dark:text-blue-400 hover:underline shrink-0"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'events' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {isStaff && (
            <form
              onSubmit={handleCreateEvent}
              className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
            >
              <h2 className="font-display text-base font-semibold">Schedule School Event</h2>
              <input
                type="text"
                required
                value={evTitle}
                onChange={(e) => setEvTitle(e.target.value)}
                placeholder="Event title (e.g. Science Fair)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select value={evType} onChange={(e) => setEvType(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  <option value="Academic">Academic</option>
                  <option value="Examination">Examination</option>
                  <option value="Sports & Clubs">Sports & Clubs</option>
                  <option value="Parents Meeting">Parents Meeting</option>
                  <option value="Staff Briefing">Staff Briefing</option>
                </select>
                <select value={evTarget} onChange={(e) => setEvTarget(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  <option value="all">All School</option>
                  <option value="student">Students</option>
                  <option value="parent">Parents</option>
                  <option value="teacher">Teachers</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input type="date" required value={evDate} onChange={(e) => setEvDate(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                <input type="text" value={evTime} onChange={(e) => setEvTime(e.target.value)} placeholder="09:00" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
              </div>
              <input
                type="text"
                value={evLocation}
                onChange={(e) => setEvLocation(e.target.value)}
                placeholder="Location / Venue"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <textarea
                rows={3}
                value={evDesc}
                onChange={(e) => setEvDesc(e.target.value)}
                placeholder="Event agenda or notes..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                Publish Event
              </button>
            </form>
          )}

          <div className={`${isStaff ? 'lg:col-span-8' : 'lg:col-span-12'} rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4`}>
            <h2 className="font-display text-base font-semibold">Upcoming School Calendar</h2>
            {events.length === 0 ? (
              <p className="text-sm text-slate-500">No upcoming events scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {events.map((ev) => (
                  <div key={ev.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        <span className="font-semibold text-blue-900 dark:text-blue-400">{ev.event_type}</span> · {ev.location} · Audience: {ev.target_role}
                      </p>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">{ev.title}</h3>
                      {ev.description && <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{ev.description}</p>}
                    </div>
                    <div className="text-right font-mono text-xs tabular-nums">
                      <p className="font-semibold text-slate-900 dark:text-white">{ev.event_date}</p>
                      <p className="text-slate-500">{ev.start_time}</p>
                    </div>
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
