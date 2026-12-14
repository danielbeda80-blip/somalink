import React, { useEffect, useState } from 'react';
import { Bot, Send, WifiOff, Globe } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { User } from '../types';
import { FORM_CLASSES, SUBJECT_LIST } from '../types';

interface AiAssistantViewProps {
  user: User;
  offlineMode: boolean;
}

const MODES_STUDENT = [
  'Concept Explanation',
  'Step-by-Step Mathematics',
  'Programming Help',
  'Summary & Revision Notes',
  'Practice Questions',
  'Translation',
];

const MODES_TEACHER = [
  ...MODES_STUDENT,
  'Lesson Plan',
  'Teaching Notes',
  'Quiz & Marking Guide',
];

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({ user, offlineMode }) => {
  const isStaff = user.role !== 'student';
  const modes = isStaff ? MODES_TEACHER : MODES_STUDENT;

  const [mode, setMode] = useState(modes[0]);
  const [subject, setSubject] = useState('Mathematics');
  const [formClass, setFormClass] = useState(user.form_class || 'Form 2');
  const [language, setLanguage] = useState('English');
  const [useOfflineAi, setUseOfflineAi] = useState(offlineMode);
  const [liveConfigured, setLiveConfigured] = useState<boolean | null>(null);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState<
    Array<{
      id: number;
      mode: string;
      subject: string;
      form_class: string;
      language: string;
      prompt: string;
      response: string;
      source: 'live_gemini' | 'offline_cache';
      created_at: string;
    }>
  >([]);

  useEffect(() => {
    setUseOfflineAi(offlineMode);
  }, [offlineMode]);

  useEffect(() => {
    apiFetch<{ liveAiConfigured: boolean }>('/api/ai/status')
      .then((d) => setLiveConfigured(d.liveAiConfigured))
      .catch(() => setLiveConfigured(false));

    apiFetch<{ history: any[] }>('/api/ai/history')
      .then((d) => setHistory(d.history))
      .catch(() => {});
  }, []);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ source: 'live_gemini' | 'offline_cache'; label: string; response: string }>(
        '/api/ai/assist',
        {
          method: 'POST',
          body: JSON.stringify({
            prompt,
            mode,
            subject,
            form_class: formClass,
            language,
            offline_mode: useOfflineAi,
          }),
        }
      );

      setHistory((prev) => [
        {
          id: Date.now(),
          mode,
          subject,
          form_class: formClass,
          language,
          prompt,
          response: res.response,
          source: res.source,
          created_at: new Date().toISOString(),
        },
        ...prev,
      ]);
      setPrompt('');
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Unable to complete AI request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            AI Learning & Teaching Assistant
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Explicitly separates Live Gemini AI from the Offline Cached Study Engine.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setUseOfflineAi(false)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
              !useOfflineAi
                ? 'bg-blue-900 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Live Gemini AI</span>
          </button>
          <button
            type="button"
            onClick={() => setUseOfflineAi(true)}
            className={`px-3.5 py-2 text-xs font-medium rounded-lg flex items-center gap-1.5 whitespace-nowrap ${
              useOfflineAi
                ? 'bg-amber-700 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <WifiOff className="w-3.5 h-3.5" />
            <span>Offline Cached Mode</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800 pb-3">
          <span>
            Active Engine:{' '}
            <strong className={useOfflineAi ? 'text-amber-700 dark:text-amber-400' : 'text-blue-900 dark:text-blue-400'}>
              {useOfflineAi
                ? 'Offline Cached Knowledge Base (Searches local KLB summaries & study templates)'
                : liveConfigured
                ? 'Live Gemini API (gemini-4-hydrogen)'
                : 'Live Gemini API (Server key not detected — switch to Offline Mode if offline)'}
            </strong>
          </span>
        </div>

        <form onSubmit={handleAsk} className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                {modes.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Subject</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                {SUBJECT_LIST.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Class / Form</label>
              <select
                value={formClass}
                onChange={(e) => setFormClass(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                {FORM_CLASSES.map((fc) => (
                  <option key={fc} value={fc}>{fc}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="English">English</option>
                <option value="Kiswahili">Kiswahili</option>
                <option value="French">French</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              {!useOfflineAi && (
                <button
                  type="button"
                  onClick={() => { setUseOfflineAi(true); setError(''); }}
                  className="px-3 py-1 rounded bg-amber-700 text-white font-medium"
                >
                  Use Offline Cached Study Mode
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-slate-500">Quick Prompts:</span>
            {(isStaff
              ? [
                  {
                    label: 'Draft 40-Min Lesson Plan',
                    mode: 'Lesson Plan',
                    text: `Prepare a 40-minute ${formClass} ${subject} lesson plan with clear objectives, teacher/learner activities, and assessment questions.`,
                  },
                  {
                    label: 'Quiz & Marking Guide',
                    mode: 'Quiz & Marking Guide',
                    text: `Create a 5-question multiple-choice quiz with a complete marking guide for ${formClass} ${subject}.`,
                  },
                  {
                    label: 'Generate Class Notes',
                    mode: 'Teaching Notes',
                    text: `Write structured KLB-aligned teaching notes and key definitions for ${formClass} ${subject}.`,
                  },
                ]
              : [
                  {
                    label: 'Explain Topic Step-by-Step',
                    mode: 'Concept Explanation',
                    text: `Explain the core concepts in ${formClass} ${subject} step by step with everyday examples.`,
                  },
                  {
                    label: '5 Practice Questions',
                    mode: 'Practice Questions',
                    text: `Give me 5 exam-style practice questions and worked answers for ${formClass} ${subject}.`,
                  },
                  {
                    label: 'Revision Summary',
                    mode: 'Summary & Revision Notes',
                    text: `Summarize the key exam points and definitions for ${formClass} ${subject}.`,
                  },
                ]
            ).map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setMode(preset.mode);
                  setPrompt(preset.text);
                }}
                className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <textarea
              rows={3}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                isStaff
                  ? 'e.g. Prepare a 40-minute Form 2 lesson plan on Photosynthesis with 3 assessment questions and a marking guide.'
                  : 'e.g. Solve 2x^2 + 5x - 3 = 0 step by step, or explain light-dependent reactions in photosynthesis.'
              }
              className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-lg bg-blue-900 hover:bg-blue-800 text-white text-sm font-medium flex items-center justify-center gap-2 self-end sm:self-stretch disabled:opacity-60 whitespace-nowrap"
            >
              <Send className="w-4 h-4" />
              <span>{loading ? 'Generating...' : 'Ask Assistant'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Response History */}
      <div className="space-y-4">
        {history.length === 0 ? (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
            Ask any curriculum question above to start your study session.
          </div>
        ) : (
          history.map((item) => (
            <div
              key={item.id}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-blue-900 dark:text-blue-400" />
                  <span className="font-semibold text-slate-900 dark:text-white">{item.mode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.subject} ({item.form_class})</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.language}</span>
                </div>
                <span
                  className={`font-medium ${
                    item.source === 'live_gemini'
                      ? 'text-blue-800 dark:text-blue-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {item.source === 'live_gemini' ? 'Live Gemini AI' : 'Offline Cached Knowledge'}
                </span>
              </div>

              <p className="text-sm font-medium text-slate-900 dark:text-white">Prompt: {item.prompt}</p>
              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 p-4 rounded-lg border border-slate-200 dark:border-slate-800">
                {item.response}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
