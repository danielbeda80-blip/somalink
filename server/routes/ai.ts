import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import { getDb } from '../db.ts';
import { requireAuth } from '../middleware/auth.ts';

const router = Router();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildOfflineStudyResponse(params: {
  prompt: string;
  mode: string;
  subject: string;
  formClass: string;
  language: string;
}): string {
  const db = getDb();
  const queryTerms = params.prompt
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3)
    .slice(0, 6);

  const notes = db
    .prepare('SELECT * FROM notes WHERE subject = ? OR LOWER(title) LIKE ? OR LOWER(body) LIKE ? ORDER BY id DESC LIMIT 10')
    .all(params.subject, `%${queryTerms[0] || ''}%`, `%${queryTerms[0] || ''}%`) as Array<{
    title: string;
    subject: string;
    form_class: string;
    book_title: string;
    summary: string;
    body: string;
    definitions_json: string;
    exam_points_json: string;
    practice_questions_json: string;
  }>;

  const scored = notes
    .map((n) => {
      const hay = `${n.title} ${n.subject} ${n.summary} ${n.body}`.toLowerCase();
      let hits = n.subject.toLowerCase() === params.subject.toLowerCase() ? 2 : 0;
      for (const t of queryTerms) {
        if (hay.includes(t)) hits += 3;
      }
      return { n, hits };
    })
    .sort((a, b) => b.hits - a.hits);

  const best = scored[0]?.n;
  const lines: string[] = [];

  lines.push(`[OFFLINE CACHED STUDY ENGINE — No Live Internet AI Used]`);
  lines.push(`Subject: ${params.subject} · Class: ${params.formClass} · Mode: ${params.mode} · Language: ${params.language}`);
  lines.push('');

  if (best) {
    lines.push(`Matched Cached Resource: ${best.title} (${best.book_title})`);
    if (best.summary) lines.push(`Summary: ${best.summary}`);
    lines.push('');

    if (params.mode === 'Practice Questions' || params.mode === 'Quiz & Marking Guide') {
      try {
        const pqs = JSON.parse(best.practice_questions_json || '[]') as Array<{ q: string; a: string }>;
        if (pqs.length) {
          lines.push('Cached Practice Questions & Marking Points:');
          pqs.forEach((pq, idx) => {
            lines.push(`${idx + 1}. Q: ${pq.q}`);
            lines.push(`   Marking Point: ${pq.a}`);
          });
        }
      } catch {
        // ignore parse error
      }
    } else if (params.mode === 'Lesson Plan' || params.mode === 'Teaching Notes') {
      lines.push('Offline Lesson Structure Template:');
      lines.push(`- Topic: ${best.title} (${best.form_class})`);
      lines.push('- 0–5 min: Review prior knowledge & introduce learning objectives.');
      lines.push('- 5–25 min: Core exposition using Brightstar Digital Library notes & worked examples.');
      lines.push('- 25–35 min: Guided learner practice & chalkboard check.');
      lines.push('- 35–40 min: Recap key exam points & assign homework.');
    }

    try {
      const defs = JSON.parse(best.definitions_json || '[]') as Array<{ term: string; definition: string }>;
      if (defs.length) {
        lines.push('');
        lines.push('Key Definitions:');
        defs.forEach((d) => lines.push(`• ${d.term}: ${d.definition}`));
      }
      const pts = JSON.parse(best.exam_points_json || '[]') as string[];
      if (pts.length) {
        lines.push('');
        lines.push('Exam & Revision Points:');
        pts.forEach((p) => lines.push(`• ${p}`));
      }
    } catch {
      // ignore
    }

    lines.push('');
    lines.push('Study Notes Extract:');
    lines.push(best.body);
  } else {
    lines.push('No exact cached library note matched your keywords, so here is our built-in offline study framework:');
    lines.push('1. Break the question into Knowns, Formula/Principle, and Target Result.');
    lines.push('2. Check the Digital Library tab for KLB summaries in Mathematics, Biology, Chemistry, Physics, and English.');
    lines.push('3. Switch to Live Gemini AI when connected to the internet for custom step-by-step tutoring.');
  }

  return lines.join('\n');
}

router.get('/status', requireAuth, (_req, res) => {
  const configured = Boolean(getGeminiClient());
  res.json({
    liveAiConfigured: configured,
    model: 'gemini-4-hydrogen',
  });
});

router.get('/history', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM ai_history WHERE user_id = ? ORDER BY id DESC LIMIT 30')
    .all(req.currentUser!.id);
  res.json({ history: rows });
});

router.post('/assist', requireAuth, async (req, res) => {
  const prompt = String(req.body?.prompt || '').trim();
  const mode = String(req.body?.mode || 'Concept Explanation').trim();
  const subject = String(req.body?.subject || 'Biology').trim();
  const formClass = String(req.body?.form_class || 'Form 2').trim();
  const language = String(req.body?.language || 'English').trim();
  const preferOffline = Boolean(req.body?.offline_mode);

  if (!prompt) {
    res.status(400).json({ error: 'Please enter a study question or teaching prompt.' });
    return;
  }

  const db = getDb();

  if (preferOffline) {
    const offlineAnswer = buildOfflineStudyResponse({ prompt, mode, subject, formClass, language });
    db.prepare(
      `INSERT INTO ai_history (user_id, mode, subject, form_class, language, prompt, response, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'offline_cache')`
    ).run(req.currentUser!.id, mode, subject, formClass, language, prompt, offlineAnswer);

    res.json({
      source: 'offline_cache',
      label: 'Offline Cached Knowledge Base',
      response: offlineAnswer,
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'Live Gemini AI is not configured on the server yet (GEMINI_API_KEY missing). Switch to Offline Cached Study Mode to continue studying without internet.',
      offlineAvailable: true,
    });
    return;
  }

  const roleContext =
    req.currentUser!.role === 'student'
      ? `You are assisting a Kenyan secondary school student (${formClass}) at Brightstar Integrated Secondary School.`
      : `You are assisting a secondary school educator (${req.currentUser!.role}) at Brightstar Integrated Secondary School preparing materials for ${formClass}.`;

  const systemInstruction = [
    `You are the SomaLink 2027 Academic Assistant for Brightstar Integrated Secondary School.`,
    roleContext,
    `Target Subject: ${subject}. Class Level: ${formClass}. Requested Mode: ${mode}. Output Language: ${language}.`,
    `Provide clear, accurate, syllabus-aligned educational help (step-by-step mathematics, clean code examples for Computer Science, KLB/KICD secondary concepts, structured lesson plans, or marking guides when requested).`,
    `Respond strictly in ${language}. Keep formatting clean and easy to read.`,
  ].join(' ');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
      },
    });

    const text = (response.text || '').trim();
    if (!text) {
      res.status(502).json({
        error: 'The AI service returned an empty response. Please try rephrasing or use Offline Study Mode.',
        offlineAvailable: true,
      });
      return;
    }

    db.prepare(
      `INSERT INTO ai_history (user_id, mode, subject, form_class, language, prompt, response, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'live_gemini')`
    ).run(req.currentUser!.id, mode, subject, formClass, language, prompt, text);

    res.json({
      source: 'live_gemini',
      label: 'Live Gemini AI (gemini-4-hydrogen)',
      response: text,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to reach Live Gemini AI service.';
    res.status(502).json({
      error: `Live AI request failed: ${message}. You can switch to Offline Cached Study Mode at any time.`,
      offlineAvailable: true,
    });
  }
});

export default router;
