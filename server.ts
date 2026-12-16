import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const VOICE_NOTE_BUCKET = 'chat-voice-notes';
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB ceiling (5-minute compressed voice note)
const MAX_TRANSCRIPT_LENGTH = 12000;

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
]);

// Dedicated module-scope Gemini audio client on v1beta for gemini-3.5-transcribe.
const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

function resolveSupabaseServerConfig(): { url: string; anonKey: string } | null {
  const url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const anonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (
    !url ||
    !anonKey ||
    url.includes('YOUR_PROJECT_REF') ||
    anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  ) {
    return null;
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }

  return { url, anonKey };
}

function normalizeAudioMime(rawMime: string | null | undefined): string | null {
  if (!rawMime || typeof rawMime !== 'string') return null;
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIMES.has(base)) return null;
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/x-wav') return 'audio/wav';
  return base;
}

function isSafeStoragePath(rawPath: unknown): rawPath is string {
  if (typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (trimmed.includes('..') || trimmed.startsWith('/') || trimmed.includes('\\')) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return false;
  }
  return /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[a-zA-Z0-9._-]+$/i.test(trimmed);
}

// Lightweight per-caller rate limit (max 15 transcription calls per 5 minutes)
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_REQUESTS = 15;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const recent = prev.filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(key, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(key, recent);
  if (rateBuckets.size > 1000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.every((ts) => now - ts >= RATE_WINDOW_MS)) {
        rateBuckets.delete(k);
      }
    }
  }
  return false;
}

async function transcribeAudioWithGemini(
  base64Audio: string,
  mimeType: string,
): Promise<string> {
  if (!audioAi) {
    throw new Error('Voice transcription service is not configured on the server.');
  }

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: base64Audio,
        mime_type: mimeType,
      },
      {
        type: 'text',
        text: 'Transcribe this clinical chat voice note accurately in the spoken language, preserving medical and nursing terminology. Output only the spoken transcript without timestamps or extra commentary.',
      },
    ],
    store: false,
  });

  const transcript = (interaction.output_text || '').trim().slice(0, MAX_TRANSCRIPT_LENGTH);
  return transcript;
}

async function createServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/chat/transcribe', async (req, res) => {
    try {
      if (!audioAi) {
        res.status(503).json({
          error:
            'Voice note transcription is temporarily unavailable. Check that GEMINI_API_KEY is configured in Settings > Secrets.',
        });
        return;
      }

      const supabaseCfg = resolveSupabaseServerConfig();
      const body = (req.body || {}) as {
        messageId?: unknown;
        audioBase64?: unknown;
        mimeType?: unknown;
      };

      // Mode 1: Production Supabase mode — strictly verify Supabase JWT and
      // fetch audio from private Storage under the caller's own RLS session.
      if (supabaseCfg) {
        const authHeader = req.headers.authorization || '';
        const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
        const accessToken = bearerMatch?.[1]?.trim();

        if (!accessToken) {
          res.status(401).json({ error: 'Authentication required to transcribe voice notes.' });
          return;
        }

        const messageId =
          typeof body.messageId === 'number' &&
          Number.isInteger(body.messageId) &&
          body.messageId > 0
            ? body.messageId
            : null;

        if (!messageId) {
          res.status(400).json({ error: 'A valid voice message reference is required.' });
          return;
        }

        const userClient = createClient(supabaseCfg.url, supabaseCfg.anonKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
            detectSessionInUrl: false,
          },
          global: {
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
          },
        });

        const { data: userData, error: userErr } = await userClient.auth.getUser(
          accessToken,
        );
        if (userErr || !userData?.user?.id) {
          res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
          return;
        }

        const callerId = userData.user.id;

        const { data: msgRow, error: msgErr } = await userClient
          .from('chat_messages')
          .select(
            'id, sender_id, recipient_id, msg_type, audio_path, audio_mime, audio_transcript, deleted_at',
          )
          .eq('id', messageId)
          .maybeSingle();

        if (msgErr) {
          const lower = msgErr.message.toLowerCase();
          if (lower.includes('audio_path') || lower.includes('audio_transcript')) {
            res.status(501).json({
              error:
                'Voice note transcription requires running migration 20261216_017_chat_voice_notes.sql in Supabase.',
            });
            return;
          }
          res.status(500).json({ error: 'Unable to load voice note metadata.' });
          return;
        }

        if (
          !msgRow ||
          (msgRow.sender_id !== callerId && msgRow.recipient_id !== callerId)
        ) {
          res.status(403).json({ error: 'You do not have access to this voice note.' });
          return;
        }

        if (msgRow.msg_type !== 'voice' || msgRow.deleted_at) {
          res.status(400).json({ error: 'This message is not an active voice note.' });
          return;
        }

        // Return cached transcript immediately without incurring a duplicate API call.
        if (
          typeof msgRow.audio_transcript === 'string' &&
          msgRow.audio_transcript.trim().length > 0
        ) {
          res.json({
            transcript: msgRow.audio_transcript.trim(),
            cached: true,
          });
          return;
        }

        if (isRateLimited(`user:${callerId}`)) {
          res.status(429).json({
            error: 'Too many transcription requests. Please wait a couple of minutes.',
          });
          return;
        }

        if (!isSafeStoragePath(msgRow.audio_path)) {
          res.status(400).json({ error: 'Voice note audio file is unavailable.' });
          return;
        }

        const mimeType =
          normalizeAudioMime(msgRow.audio_mime) || 'audio/mp4';

        const { data: audioBlob, error: downloadErr } = await userClient.storage
          .from(VOICE_NOTE_BUCKET)
          .download(msgRow.audio_path);

        if (downloadErr || !audioBlob) {
          res.status(404).json({ error: 'Could not retrieve the voice note audio file.' });
          return;
        }

        const audioBuffer = Buffer.from(await audioBlob.arrayBuffer());
        if (audioBuffer.byteLength === 0) {
          res.status(400).json({ error: 'Voice note audio file is empty.' });
          return;
        }
        if (audioBuffer.byteLength > MAX_AUDIO_BYTES) {
          res.status(413).json({ error: 'Voice note exceeds the maximum transcription size.' });
          return;
        }

        const transcript = await transcribeAudioWithGemini(
          audioBuffer.toString('base64'),
          mimeType,
        );

        const finalTranscript =
          transcript || '[No speech detected in this voice note]';

        // Persist transcript for both conversation participants (best-effort)
        await userClient
          .from('chat_messages')
          .update({ audio_transcript: finalTranscript })
          .eq('id', messageId)
          .is('audio_transcript', null);

        res.json({
          transcript: finalTranscript,
          cached: false,
        });
        return;
      }

      // Mode 2: Local/offline demo fallback when Supabase is not configured.
      const callerKey = `ip:${req.ip || 'local'}`;
      if (isRateLimited(callerKey)) {
        res.status(429).json({
          error: 'Too many transcription requests. Please wait a couple of minutes.',
        });
        return;
      }

      const rawBase64 =
        typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const mimeType = normalizeAudioMime(
        typeof body.mimeType === 'string' ? body.mimeType : '',
      );

      if (!rawBase64 || !mimeType) {
        res.status(400).json({ error: 'Valid audio data and MIME type are required.' });
        return;
      }

      const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
      if (estimatedBytes > MAX_AUDIO_BYTES) {
        res.status(413).json({ error: 'Voice note exceeds the maximum transcription size.' });
        return;
      }

      const transcript = await transcribeAudioWithGemini(rawBase64, mimeType);
      res.json({
        transcript: transcript || '[No speech detected in this voice note]',
        cached: false,
      });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;

      const rawMessage =
        err instanceof Error ? err.message : 'Unable to transcribe voice note.';

      if (status === 401 || status === 403) {
        res.status(502).json({
          error:
            'Transcription API credentials were rejected. Check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error:
            'Transcription quota limit reached right now. Please try again shortly.',
        });
        return;
      }

      res.status(500).json({
        error:
          rawMessage.length > 240
            ? 'Unable to transcribe this voice note right now.'
            : rawMessage,
      });
    }
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api/')) {
          next();
          return;
        }
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Diadikasia server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
