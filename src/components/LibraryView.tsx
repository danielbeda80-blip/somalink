import React, { useEffect, useState } from 'react';
import { Bookmark, BookOpen, CheckCircle2, Download, Library, Paperclip, PlayCircle, Search, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { enqueueOfflineOperation, loadOfflineBundle, refreshOfflineCache } from '../lib/offlineSync';
import type { LibraryBook, LibraryLoan, NoteItem, User, VideoItem } from '../types';
import { FORM_CLASSES, SUBJECT_LIST } from '../types';

interface LibraryViewProps {
  user: User;
  offlineMode: boolean;
}

export const LibraryView: React.FC<LibraryViewProps> = ({ user, offlineMode }) => {
  const isStaff = user.role !== 'student';
  const canManageCatalog = ['admin', 'principal', 'deputy_principal', 'librarian'].includes(user.role);
  const canDeleteContent = ['admin', 'principal', 'deputy_principal', 'academic_dept', 'teacher'].includes(user.role);
  const [tab, setTab] = useState<'library' | 'videos' | 'catalog'>('library');
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [books, setBooks] = useState<LibraryBook[]>([]);
  const [loans, setLoans] = useState<LibraryLoan[]>([]);
  const [borrowers, setBorrowers] = useState<any[]>([]);
  const [libSummary, setLibSummary] = useState<any>(null);
  const [selectedNote, setSelectedNote] = useState<NoteItem | null>(null);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [formFilter, setFormFilter] = useState('');
  const [flippedCard, setFlippedCard] = useState<Record<number, boolean>>({});
  const [showAnswers, setShowAnswers] = useState<Record<number, boolean>>({});
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Teacher Note Publish form
  const [nTitle, setNTitle] = useState('');
  const [nSubject, setNSubject] = useState('Biology');
  const [nForm, setNForm] = useState('Form 2');
  const [nTopic, setNTopic] = useState('');
  const [nBook, setNBook] = useState('KLB Secondary Series (Teacher Summary)');
  const [nAuthor, setNAuthor] = useState('Brightstar Academic Team');
  const [nSummary, setNSummary] = useState('');
  const [nDefinitions, setNDefinitions] = useState('');
  const [nExamPoints, setNExamPoints] = useState('');
  const [nFlashcards, setNFlashcards] = useState('');
  const [nBody, setNBody] = useState('');
  const [nFile, setNFile] = useState<File | null>(null);

  // Teacher Video Publish form
  const [vTitle, setVTitle] = useState('');
  const [vSubject, setVSubject] = useState('Biology');
  const [vForm, setVForm] = useState('Form 2');
  const [vTopic, setVTopic] = useState('');
  const [vUrl, setVUrl] = useState('');
  const [vFile, setVFile] = useState<File | null>(null);
  const [vDesc, setVDesc] = useState('');
  const [vDuration, setVDuration] = useState('09:30');

  // Librarian Book Catalog & Borrow forms
  const [bIsbn, setBIsbn] = useState('');
  const [bTitle, setBTitle] = useState('');
  const [bAuthor, setBAuthor] = useState('');
  const [bSubject, setBSubject] = useState('Mathematics');
  const [bForm, setBForm] = useState('Form 2');
  const [bCopies, setBCopies] = useState('10');
  const [bShelf, setBShelf] = useState('Shelf A1');
  const [bCopyright, setBCopyright] = useState('KICD / School Licensed');

  const [loanBookId, setLoanBookId] = useState<number>(0);
  const [loanBorrowerId, setLoanBorrowerId] = useState<number>(0);
  const [loanDue, setLoanDue] = useState(() => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));

  const loadContent = async () => {
    if (offlineMode) {
      const cached = loadOfflineBundle();
      if (cached) {
        setNotes(cached.notes || []);
        setVideos(cached.videos || []);
        if (cached.notes?.length && !selectedNote) setSelectedNote(cached.notes[0]);
      }
      return;
    }
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('q', search);
      if (subjectFilter) qs.set('subject', subjectFilter);
      if (formFilter) qs.set('form_class', formFilter);

      const [notesRes, videosRes, booksRes, loansRes] = await Promise.all([
        apiFetch<{ notes: NoteItem[] }>(`/api/library/notes?${qs.toString()}`),
        apiFetch<{ videos: VideoItem[] }>(
          `/api/library/videos?subject=${encodeURIComponent(subjectFilter)}&form_class=${encodeURIComponent(formFilter)}`
        ),
        apiFetch<{ books: LibraryBook[] }>(`/api/library/books?${qs.toString()}`),
        apiFetch<{ loans: LibraryLoan[] }>('/api/library/loans'),
      ]);
      setNotes(notesRes.notes);
      setVideos(videosRes.videos);
      setBooks(booksRes.books);
      setLoans(loansRes.loans);
      if (booksRes.books.length && !loanBookId) setLoanBookId(booksRes.books[0].id);
      if (notesRes.notes.length && !selectedNote) {
        setSelectedNote(notesRes.notes[0]);
      }

      if (canManageCatalog) {
        const rep = await apiFetch<{ summary: any; borrowers: any[] }>('/api/library/reports');
        setLibSummary(rep.summary);
        setBorrowers(rep.borrowers);
        if (rep.borrowers.length && !loanBorrowerId) setLoanBorrowerId(rep.borrowers[0].id);
      }
    } catch {
      const cached = loadOfflineBundle();
      if (cached) {
        setNotes(cached.notes || []);
        setVideos(cached.videos || []);
      }
    }
  };

  useEffect(() => {
    loadContent();
  }, [search, subjectFilter, formFilter, offlineMode]);

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/api/library/books', {
        method: 'POST',
        body: JSON.stringify({
          isbn: bIsbn,
          title: bTitle,
          author: bAuthor,
          subject: bSubject,
          form_class: bForm,
          copies_total: Number(bCopies),
          shelf_location: bShelf,
          copyright_status: bCopyright,
        }),
      });
      setBIsbn('');
      setBTitle('');
      setBAuthor('');
      setNotice('Book added to Brightstar library catalog.');
      loadContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add book.');
    }
  };

  const handleIssueLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loanBookId || !loanBorrowerId) return;
    setError('');
    try {
      await apiFetch('/api/library/borrow', {
        method: 'POST',
        body: JSON.stringify({ book_id: loanBookId, borrower_id: loanBorrowerId, due_date: loanDue }),
      });
      setNotice('Book loan issued and stock updated.');
      loadContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not issue book loan.');
    }
  };

  const handleReturnLoan = async (loanId: number) => {
    setError('');
    try {
      await apiFetch(`/api/library/loans/${loanId}/return`, { method: 'PATCH', body: JSON.stringify({}) });
      setNotice('Book marked as returned.');
      loadContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not return book.');
    }
  };

  const handleBookmark = async (noteId: number) => {
    if (offlineMode) {
      enqueueOfflineOperation({
        entity_type: 'note_bookmark',
        action: 'toggle',
        payload: { note_id: noteId },
        label: `Bookmark note #${noteId}`,
      });
      setNotice('Bookmark queued for synchronization when online.');
      return;
    }
    const res = await apiFetch<{ bookmarked: boolean }>(`/api/library/notes/${noteId}/bookmark`, { method: 'POST' });
    setNotes((prev) => prev.map((n) => (n.id === noteId ? { ...n, bookmarked: res.bookmarked } : n)));
    if (selectedNote?.id === noteId) {
      setSelectedNote((prev) => (prev ? { ...prev, bookmarked: res.bookmarked } : prev));
    }
  };

  const handleDownloadOfflinePack = async () => {
    const bundle = await refreshOfflineCache();
    setNotice(`Cached ${bundle.notes.length} notes, ${bundle.videos.length} videos, and ${bundle.quizzes?.length || 0} quizzes for offline study.`);
  };

  const handleDownloadNoteText = (n: NoteItem) => {
    const content = [
      `${n.title} (${n.subject} · ${n.form_class})`,
      `Curriculum: ${n.curriculum} | Reference: ${n.book_title} (${n.author})`,
      '',
      n.summary ? `Summary:\n${n.summary}\n` : '',
      `Notes:\n${n.body}`,
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${n.title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePublishNote = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const parsedDefinitions = nDefinitions
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [term, ...rest] = line.split(':');
        return { term: term.trim(), definition: rest.join(':').trim() };
      })
      .filter((d) => d.term && d.definition);

    const parsedExamPoints = nExamPoints
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const parsedFlashcards = nFlashcards
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [front, ...rest] = l.split('|');
        return { front: front.trim(), back: rest.join('|').trim() };
      })
      .filter((f) => f.front && f.back);

    try {
      const fd = new FormData();
      fd.append('title', nTitle);
      fd.append('subject', nSubject);
      fd.append('form_class', nForm);
      fd.append('topic', nTopic || nTitle);
      fd.append('book_title', nBook);
      fd.append('author', nAuthor);
      fd.append('summary', nSummary);
      fd.append('definitions', JSON.stringify(parsedDefinitions));
      fd.append('exam_points', JSON.stringify(parsedExamPoints));
      fd.append('flashcards', JSON.stringify(parsedFlashcards));
      fd.append('body', nBody);
      if (nFile) fd.append('file', nFile);

      const res = await apiFetch<{ note: NoteItem }>('/api/library/notes', {
        method: 'POST',
        isFormData: true,
        body: fd,
      });
      setNotes((prev) => [res.note, ...prev]);
      setSelectedNote(res.note);
      setNTitle('');
      setNTopic('');
      setNSummary('');
      setNDefinitions('');
      setNExamPoints('');
      setNFlashcards('');
      setNBody('');
      setNFile(null);
      setNotice('Resource published to Digital Library.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish note.');
    }
  };

  const handleDeleteNote = async (noteId: number) => {
    setError('');
    try {
      await apiFetch(`/api/library/notes/${noteId}`, { method: 'DELETE' });
      const remaining = notes.filter((n) => n.id !== noteId);
      setNotes(remaining);
      if (selectedNote?.id === noteId) {
        setSelectedNote(remaining[0] || null);
      }
      setNotice('Library note deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete note.');
    }
  };

  const handlePublishVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const fd = new FormData();
      fd.append('title', vTitle);
      fd.append('subject', vSubject);
      fd.append('form_class', vForm);
      fd.append('topic', vTopic);
      if (vUrl.trim()) fd.append('video_url', vUrl.trim());
      if (vFile) fd.append('video_file', vFile);
      fd.append('description', vDesc);
      fd.append('duration', vDuration);
      fd.append('offline_authorized', 'true');

      const res = await apiFetch<{ video: VideoItem }>('/api/library/videos', {
        method: 'POST',
        isFormData: true,
        body: fd,
      });
      setVideos((prev) => [res.video, ...prev]);
      setVTitle('');
      setVTopic('');
      setVUrl('');
      setVFile(null);
      setVDesc('');
      setNotice('Educational video added to library.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish video.');
    }
  };

  const handleDeleteVideo = async (videoId: number) => {
    setError('');
    try {
      await apiFetch(`/api/library/videos/${videoId}`, { method: 'DELETE' });
      setVideos((prev) => prev.filter((v) => v.id !== videoId));
      setNotice('Video lesson removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete video.');
    }
  };

  const handleCompleteVideo = async (videoId: number) => {
    if (offlineMode) {
      enqueueOfflineOperation({
        entity_type: 'video_completion',
        action: 'complete',
        payload: { video_id: videoId },
        label: `Video completion #${videoId}`,
      });
      setVideos((prev) => prev.map((v) => (v.id === videoId ? { ...v, completed: true } : v)));
      setNotice('Video completion queued for sync.');
      return;
    }
    const res = await apiFetch<{ completed: boolean }>(`/api/library/videos/${videoId}/complete`, { method: 'POST' });
    setVideos((prev) => prev.map((v) => (v.id === videoId ? { ...v, completed: res.completed } : v)));
  };

  const filteredNotes = notes.filter((n) => {
    if (subjectFilter && n.subject !== subjectFilter) return false;
    if (formFilter && n.form_class !== formFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        n.title.toLowerCase().includes(q) ||
        n.topic.toLowerCase().includes(q) ||
        n.book_title.toLowerCase().includes(q) ||
        n.author.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Digital Library & Educational Videos
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Authorized KLB-aligned summaries, definitions, flashcards, exam points, and teacher video lessons.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 ${
                tab === 'library' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Library & Flashcards</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('videos')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 ${
                tab === 'videos' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span>Video Lessons</span>
            </button>
            {!offlineMode && (
              <button
                type="button"
                onClick={() => setTab('catalog')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-lg flex items-center gap-1.5 ${
                  tab === 'catalog' ? 'bg-white dark:bg-slate-900 text-blue-950 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Library className="w-3.5 h-3.5" />
                <span>Books & Loans</span>
              </button>
            )}
          </div>

          {!offlineMode && (
            <button
              type="button"
              onClick={handleDownloadOfflinePack}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Cache for Offline</span>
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

      {/* Search & Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by topic, KLB book, author, or keyword..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="">All Subjects</option>
          {SUBJECT_LIST.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          value={formFilter}
          onChange={(e) => setFormFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
        >
          <option value="">All Classes</option>
          {FORM_CLASSES.map((fc) => (
            <option key={fc} value={fc}>{fc}</option>
          ))}
        </select>
      </div>

      {tab === 'library' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Notes List + Staff Publish Form */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[500px] overflow-y-auto">
              {filteredNotes.length === 0 ? (
                <p className="p-6 text-sm text-slate-500 text-center">No library resources matched your search.</p>
              ) : (
                filteredNotes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelectedNote(n)}
                    className={`w-full text-left p-4 transition-colors ${
                      selectedNote?.id === n.id
                        ? 'bg-blue-50 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>{n.subject} · {n.form_class}</span>
                      {Boolean(n.bookmarked) && <Bookmark className="w-3.5 h-3.5 text-blue-800 fill-blue-800" />}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-1">{n.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{n.book_title}</p>
                  </button>
                ))
              )}
            </div>

            {isStaff && !offlineMode && (
              <form
                onSubmit={handlePublishNote}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2.5"
              >
                <h3 className="font-display text-sm font-semibold">Publish Study Resource</h3>
                <input
                  type="text"
                  required
                  value={nTitle}
                  onChange={(e) => setNTitle(e.target.value)}
                  placeholder="Topic / Resource title"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select value={nSubject} onChange={(e) => setNSubject(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {SUBJECT_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select value={nForm} onChange={(e) => setNForm(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                  </select>
                </div>
                <input
                  type="text"
                  value={nBook}
                  onChange={(e) => setNBook(e.target.value)}
                  placeholder="Book / Curriculum reference"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="text"
                  value={nSummary}
                  onChange={(e) => setNSummary(e.target.value)}
                  placeholder="Short chapter summary"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <textarea
                  required
                  rows={4}
                  value={nBody}
                  onChange={(e) => setNBody(e.target.value)}
                  placeholder="Full revision notes..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <textarea
                  rows={2}
                  value={nDefinitions}
                  onChange={(e) => setNDefinitions(e.target.value)}
                  placeholder="Definitions (optional, one per line: Term: Meaning)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <textarea
                  rows={2}
                  value={nExamPoints}
                  onChange={(e) => setNExamPoints(e.target.value)}
                  placeholder="Exam points (optional, one point per line)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <textarea
                  rows={2}
                  value={nFlashcards}
                  onChange={(e) => setNFlashcards(e.target.value)}
                  placeholder="Flashcards (optional, one per line: Question | Answer)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5" />
                  <span className="truncate">{nFile ? nFile.name : 'Attach PDF / document (optional)'}</span>
                  <input type="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.md" onChange={(e) => setNFile(e.target.files?.[0] || null)} className="hidden" />
                </label>
                <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                  Publish Note
                </button>
              </form>
            )}
          </div>

          {/* Right Column: Rich Study Reader */}
          <div className="lg:col-span-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 md:p-8">
            {!selectedNote ? (
              <p className="text-sm text-slate-500 py-12 text-center">Select a resource to read.</p>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
                  <div>
                    <p className="text-xs text-slate-500">
                      {selectedNote.subject} · {selectedNote.form_class} · {selectedNote.curriculum}
                    </p>
                    <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-1">
                      {selectedNote.title}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      Reference: {selectedNote.book_title} · Author: {selectedNote.author}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleBookmark(selectedNote.id)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${selectedNote.bookmarked ? 'fill-blue-800 text-blue-800' : ''}`} />
                      <span>{selectedNote.bookmarked ? 'Bookmarked' : 'Bookmark'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadNoteText(selectedNote)}
                      className="px-3 py-1.5 rounded-lg bg-blue-900 text-white text-xs font-medium flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download .txt</span>
                    </button>
                    {selectedNote.file_path && (
                      <a
                        href={selectedNote.file_path}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>Attachment</span>
                      </a>
                    )}
                    {canDeleteContent && !offlineMode && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(selectedNote.id)}
                        className="px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 text-xs font-medium flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                {selectedNote.summary && (
                  <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
                    <h3 className="text-xs font-semibold text-blue-900 dark:text-blue-400">Chapter Summary</h3>
                    <p className="text-sm text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">{selectedNote.summary}</p>
                  </div>
                )}

                <div className="whitespace-pre-line text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                  {selectedNote.body}
                </div>

                {selectedNote.definitions?.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="font-display text-sm font-semibold">Key Definitions</h3>
                    <dl className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {selectedNote.definitions.map((d, idx) => (
                        <div key={idx} className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                          <dt className="text-xs font-semibold text-blue-900 dark:text-blue-400">{d.term}</dt>
                          <dd className="text-xs text-slate-600 dark:text-slate-300 mt-1">{d.definition}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}

                {selectedNote.exam_points?.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="font-display text-sm font-semibold">Exam Points</h3>
                    <ul className="list-disc pl-5 space-y-1 text-sm text-slate-700 dark:text-slate-300">
                      {selectedNote.exam_points.map((pt, idx) => (
                        <li key={idx}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {selectedNote.flashcards?.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="font-display text-sm font-semibold">Revision Flashcards (Click to Flip)</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {selectedNote.flashcards.map((fc, idx) => {
                        const flipped = Boolean(flippedCard[idx]);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setFlippedCard((p) => ({ ...p, [idx]: !p[idx] }))}
                            className={`p-4 rounded-xl border text-left transition-colors ${
                              flipped
                                ? 'bg-blue-950 text-white border-blue-900'
                                : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            <p className="text-[11px] opacity-70">{flipped ? 'Answer' : 'Question'}</p>
                            <p className="text-xs font-medium mt-1">{flipped ? fc.back : fc.front}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedNote.practice_questions?.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <h3 className="font-display text-sm font-semibold">Practice Questions</h3>
                    <div className="space-y-2.5">
                      {selectedNote.practice_questions.map((pq, idx) => (
                        <div key={idx} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1.5">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-xs font-medium">{idx + 1}. {pq.q}</p>
                            <button
                              type="button"
                              onClick={() => setShowAnswers((p) => ({ ...p, [idx]: !p[idx] }))}
                              className="text-xs text-blue-800 dark:text-blue-400 font-medium shrink-0 hover:underline"
                            >
                              {showAnswers[idx] ? 'Hide Answer' : 'Show Answer'}
                            </button>
                          </div>
                          {showAnswers[idx] && (
                            <p className="text-xs text-emerald-700 dark:text-emerald-400">{pq.a}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'videos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {isStaff && !offlineMode && (
            <form
              onSubmit={handlePublishVideo}
              className="lg:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 h-fit"
            >
              <h2 className="font-display text-base font-semibold">Add Educational Video</h2>
              <input
                type="text"
                required
                value={vTitle}
                onChange={(e) => setVTitle(e.target.value)}
                placeholder="Lesson video title"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select value={vSubject} onChange={(e) => setVSubject(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {SUBJECT_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                <select value={vForm} onChange={(e) => setVForm(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                  {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={vTopic}
                  onChange={(e) => setVTopic(e.target.value)}
                  placeholder="Topic"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <input
                  type="text"
                  value={vDuration}
                  onChange={(e) => setVDuration(e.target.value)}
                  placeholder="Duration (e.g. 10:00)"
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                />
              </div>
              <input
                type="url"
                required={!vFile}
                value={vUrl}
                onChange={(e) => setVUrl(e.target.value)}
                placeholder="https://... (or upload video file below)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <Paperclip className="w-3.5 h-3.5" />
                <span className="truncate">{vFile ? vFile.name : 'Upload local MP4 / WebM video (optional)'}</span>
                <input type="file" accept=".mp4,.webm,.ogg" onChange={(e) => setVFile(e.target.files?.[0] || null)} className="hidden" />
              </label>
              <textarea
                rows={3}
                value={vDesc}
                onChange={(e) => setVDesc(e.target.value)}
                placeholder="Lesson summary & objectives"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-sm font-medium">
                Publish Video
              </button>
            </form>
          )}

          <div className={`${isStaff && !offlineMode ? 'lg:col-span-8' : 'lg:col-span-12'} grid grid-cols-1 md:grid-cols-2 gap-4`}>
            {videos.map((v) => (
              <div key={v.id} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{v.subject} · {v.form_class} · {v.topic}</span>
                    <span className="font-mono tabular-nums">{v.duration}</span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">{v.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{v.description}</p>
                  <p className="text-xs text-slate-500">Instructor: {v.teacher_name}</p>
                  {v.file_path && (
                    <video
                      controls
                      preload="metadata"
                      src={v.file_path}
                      className="w-full rounded-lg max-h-44 bg-black mt-2"
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  {v.video_url ? (
                    <a
                      href={v.video_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-blue-800 dark:text-blue-400 hover:underline flex items-center gap-1"
                    >
                      <PlayCircle className="w-4 h-4" />
                      <span>Open External Video</span>
                    </a>
                  ) : (
                    <span className="text-xs text-slate-500">Local Media Lesson</span>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCompleteVideo(v.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
                        v.completed
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{v.completed ? 'Completed' : 'Mark Completed'}</span>
                    </button>
                    {canDeleteContent && !offlineMode && (
                      <button
                        type="button"
                        onClick={() => handleDeleteVideo(v.id)}
                        aria-label={`Delete ${v.title}`}
                        className="p-1.5 rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'catalog' && !offlineMode && (
        <div className="space-y-6">
          {canManageCatalog && libSummary && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                { label: 'Catalog Titles', value: libSummary.titles },
                { label: 'Total Copies', value: libSummary.total_copies },
                { label: 'Available Now', value: libSummary.available_copies },
                { label: 'Active Loans', value: libSummary.activeLoans },
                { label: 'Overdue Books', value: libSummary.overdueLoans },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
                  <p className="text-xs text-slate-500">{stat.label}</p>
                  <p className="font-display text-2xl font-bold tabular-nums mt-1 text-slate-900 dark:text-white">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {canManageCatalog && (
              <div className="lg:col-span-4 space-y-4">
                <form onSubmit={handleAddBook} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
                  <h2 className="font-display text-base font-semibold">Add Book to Catalog</h2>
                  <input type="text" required value={bTitle} onChange={(e) => setBTitle(e.target.value)} placeholder="Book title" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" required value={bAuthor} onChange={(e) => setBAuthor(e.target.value)} placeholder="Author / Publisher" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                    <input type="text" value={bIsbn} onChange={(e) => setBIsbn(e.target.value)} placeholder="ISBN" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <select value={bSubject} onChange={(e) => setBSubject(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                      {SUBJECT_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                    <select value={bForm} onChange={(e) => setBForm(e.target.value)} className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                      <option value="All Forms">All Forms</option>
                      {FORM_CLASSES.map((fc) => <option key={fc} value={fc}>{fc}</option>)}
                    </select>
                    <input type="number" min={1} required value={bCopies} onChange={(e) => setBCopies(e.target.value)} placeholder="Copies" className="px-2 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="text" value={bShelf} onChange={(e) => setBShelf(e.target.value)} placeholder="Shelf location" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                    <input type="text" value={bCopyright} onChange={(e) => setBCopyright(e.target.value)} placeholder="Copyright / License" className="px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  </div>
                  <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                    Register Book
                  </button>
                </form>

                <form onSubmit={handleIssueLoan} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-2.5">
                  <h2 className="font-display text-base font-semibold">Issue Book Loan</h2>
                  <select value={loanBookId} onChange={(e) => setLoanBookId(Number(e.target.value))} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {books.filter((b) => b.copies_available > 0).map((b) => (
                      <option key={b.id} value={b.id}>{b.title} ({b.copies_available} avail)</option>
                    ))}
                  </select>
                  <select value={loanBorrowerId} onChange={(e) => setLoanBorrowerId(Number(e.target.value))} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                    {borrowers.map((u) => (
                      <option key={u.id} value={u.id}>{u.full_name} ({u.admission_no || u.staff_id || u.role})</option>
                    ))}
                  </select>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">Due:</span>
                    <input type="date" required value={loanDue} onChange={(e) => setLoanDue(e.target.value)} className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
                  </div>
                  <button type="submit" className="w-full px-4 py-2 rounded-lg bg-blue-900 text-white text-xs font-medium">
                    Issue Book
                  </button>
                </form>
              </div>
            )}

            <div className={`${canManageCatalog ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-6`}>
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
                <h2 className="font-display text-base font-semibold">Authorized Book Catalog ({books.length})</h2>
                <div className="overflow-x-auto max-h-72 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <tr>
                        <th className="py-2 px-2">Title & Author</th>
                        <th className="py-2 px-2">Subject / Class</th>
                        <th className="py-2 px-2">Shelf / License</th>
                        <th className="py-2 px-2 text-right">Available</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {books.map((b) => (
                        <tr key={b.id}>
                          <td className="py-2 px-2">
                            <p className="font-semibold text-slate-900 dark:text-white">{b.title}</p>
                            <p className="text-slate-500">{b.author}{b.isbn ? ` · ISBN ${b.isbn}` : ''}</p>
                          </td>
                          <td className="py-2 px-2">{b.subject} · {b.form_class}</td>
                          <td className="py-2 px-2 text-slate-500">{b.shelf_location} · {b.copyright_status}</td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">
                            {b.copies_available} / {b.copies_total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
                <h2 className="font-display text-base font-semibold">
                  {canManageCatalog ? 'Circulation & Overdue Register' : 'My Borrowed Books'}
                </h2>
                {loans.length === 0 ? (
                  <p className="text-sm text-slate-500">No book loans recorded.</p>
                ) : (
                  <div className="overflow-x-auto max-h-72 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <tr>
                          <th className="py-2 px-2">Book</th>
                          {canManageCatalog && <th className="py-2 px-2">Borrower</th>}
                          <th className="py-2 px-2">Issued / Due</th>
                          <th className="py-2 px-2">Status</th>
                          {canManageCatalog && <th className="py-2 px-2 text-right">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {loans.map((l) => (
                          <tr key={l.id}>
                            <td className="py-2 px-2 font-medium text-slate-900 dark:text-white">{l.book_title}</td>
                            {canManageCatalog && (
                              <td className="py-2 px-2">{l.borrower_name} ({l.admission_no || l.staff_id || ''})</td>
                            )}
                            <td className="py-2 px-2 font-mono tabular-nums text-slate-500">{l.issue_date} → {l.due_date}</td>
                            <td className={`py-2 px-2 font-semibold capitalize ${
                              l.status === 'overdue'
                                ? 'text-red-700 dark:text-red-400'
                                : l.status === 'borrowed'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}>
                              {l.status}
                            </td>
                            {canManageCatalog && (
                              <td className="py-2 px-2 text-right">
                                {l.status !== 'returned' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleReturnLoan(l.id)}
                                    className="px-2.5 py-1 rounded bg-blue-900 text-white font-medium"
                                  >
                                    Mark Returned
                                  </button>
                                ) : (
                                  <span className="text-slate-400 font-mono">{l.return_date}</span>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
