import { apiFetch } from './api';
import type { Announcement, LabSession, NoteItem, VideoItem } from '../types';

const BUNDLE_KEY = 'somalink_offline_bundle_v1';
const QUEUE_KEY = 'somalink_sync_queue_v1';

export interface OfflineQuiz {
  id: number;
  title: string;
  subject: string;
  form_class: string;
  topic: string;
  question_count: number;
  questions: Array<{
    id: number;
    quiz_id: number;
    text: string;
    a: string;
    b: string;
    c: string;
    d: string;
  }>;
}

export interface OfflineBundle {
  cachedAt: string;
  notes: NoteItem[];
  videos: VideoItem[];
  timetables: Array<{
    id: number;
    form_class: string;
    day_of_week: string;
    period_time: string;
    subject_name: string;
    teacher_name: string;
    room: string;
  }>;
  announcements: Announcement[];
  labSessions: LabSession[];
  quizzes?: OfflineQuiz[];
}

export interface QueuedOperation {
  client_op_id: string;
  entity_type: 'note_bookmark' | 'video_completion' | 'assignment_submission' | 'lab_observation' | 'quiz_attempt';
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
  label: string;
}

function notifyQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('somalink-queue-changed'));
  }
}

export function saveOfflineBundle(bundle: OfflineBundle): void {
  try {
    localStorage.setItem(BUNDLE_KEY, JSON.stringify(bundle));
  } catch {
    // Storage quota exceeded
  }
}

export function loadOfflineBundle(): OfflineBundle | null {
  try {
    const raw = localStorage.getItem(BUNDLE_KEY);
    return raw ? (JSON.parse(raw) as OfflineBundle) : null;
  } catch {
    return null;
  }
}

export function getQueuedOperations(): QueuedOperation[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedOperation[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineOperation(op: Omit<QueuedOperation, 'client_op_id' | 'createdAt'>): QueuedOperation {
  const queue = getQueuedOperations();
  const entry: QueuedOperation = {
    ...op,
    client_op_id: `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  queue.push(entry);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  notifyQueueChanged();
  return entry;
}

export function removeQueuedOperation(clientOpId: string): void {
  const next = getQueuedOperations().filter((op) => op.client_op_id !== clientOpId);
  localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  notifyQueueChanged();
}

export function clearQueuedOperations(): void {
  localStorage.removeItem(QUEUE_KEY);
  notifyQueueChanged();
}

export async function refreshOfflineCache(): Promise<OfflineBundle> {
  const bundle = await apiFetch<OfflineBundle>('/api/offline/bundle');
  saveOfflineBundle(bundle);
  return bundle;
}

export async function flushOfflineQueue(): Promise<{ synced: number; skipped: number }> {
  const queue = getQueuedOperations();
  if (!queue.length) return { synced: 0, skipped: 0 };
  const result = await apiFetch<{ synced: number; skipped: number }>('/api/offline/sync', {
    method: 'POST',
    body: JSON.stringify({ operations: queue }),
  });
  clearQueuedOperations();
  return result;
}
