// Local stand-in for Vercel: serves /api/* from the same handlers. Reads ../.env. Not used in production.
import { createServer, type IncomingMessage } from 'node:http';
import { existsSync } from 'node:fs';
import { handle as health } from '../health';
import { handle as extract } from '../schedule/extract';
import { handle as assistantChat } from '../assistant/chat';
import { handle as keepalive } from '../cron/keepalive';
import { handle as vaultUpload } from '../vault/upload-url';
import { handle as vaultDownload } from '../vault/download-url';
import { handle as vaultDelete } from '../vault/delete';
import { handle as pushRegister } from '../push/register';
import { handle as pushSend } from '../push/send';
import { handle as aiModels } from '../ai/models';
import { handle as aiTest } from '../ai/test';
import { handle as gmailMail } from '../gmail/mail';
import { fakeStorage } from './fake-supabase';

if (existsSync('../.env')) process.loadEnvFile('../.env');

function nextFridayLocal(): string {
  const d = new Date(); d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7 || 7)); d.setHours(17, 0, 0, 0);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T17:00`;
}

// KAIRO_FAKE_GEMINI=1 answers Gemini calls locally so the whole flow can be tested without a key or quota.
if (process.env.KAIRO_FAKE_GEMINI === '1') {
  process.env.GEMINI_API_KEY ||= 'fake';
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
    if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
      const body = JSON.parse(String(init?.body ?? '{}'));
      if (body.generationConfig?.responseSchema?.properties?.newTasks) {
        const last = String(body.contents?.at(-1)?.parts?.[0]?.text ?? '');
        const out = /submit the report/i.test(last)
          ? { reply: 'I can add that: confirm below.', newTasks: [{ title: 'Submit the report', dueLocal: nextFridayLocal(), priority: 'high', notes: '' }], completeTasks: [], rescheduleTasks: [], newNotes: [] }
          : { reply: `You asked: ${last.slice(0, 80)}`, newTasks: [], completeTasks: [], rescheduleTasks: [], newNotes: [] };
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }), { status: 200 });
      }
      const classes = [
        { courseCode: 'CS101', courseName: 'Intro to Computing', kind: 'lecture', weekday: 'Monday', start: '09:00', end: '10:00', room: 'L1', faculty: 'Dr Rao' },
        { courseCode: 'CS101', courseName: 'Intro to Computing', kind: 'lab', weekday: 'Wednesday', start: '14:00', end: '17:00', room: 'Lab 2', faculty: '' },
        { courseCode: 'MA102', courseName: 'Calculus', kind: 'lecture', weekday: 'Tuesday', start: '11:00', end: '12:00', room: 'L3', faculty: 'Dr Sen' },
        { courseName: 'Unreadable cell', weekday: 'Friday', start: '', end: '' },
      ];
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ classes }) }] } }] }), { status: 200 });
    }
    return real(url as never, init);
  }) as typeof fetch;
}

// KAIRO_FAKE_SUPABASE=1 serves an in-memory Supabase Storage from this same process so vault flows can be tested offline.
const fakeSupabase = process.env.KAIRO_FAKE_SUPABASE === '1';
if (fakeSupabase) {
  process.env.SUPABASE_URL = `http://localhost:${process.env.API_PORT ?? 8787}`;
  process.env.SUPABASE_SECRET_KEY = 'fake';
  process.env.SUPABASE_BUCKET = 'kairo-files';
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const hasBody = body && req.method !== 'GET' && req.method !== 'HEAD';
  return new Request(`http://localhost${req.url}`, { method: req.method, headers, body: hasBody ? body : undefined });
}

const routes: Record<string, (r: Request) => Promise<Response>> = {
  '/api/health': health, '/api/schedule/extract': extract, '/api/assistant/chat': assistantChat, '/api/cron/keepalive': keepalive,
  '/api/vault/upload-url': vaultUpload, '/api/vault/download-url': vaultDownload, '/api/vault/delete': vaultDelete,
  '/api/push/register': pushRegister, '/api/push/send': pushSend, '/api/ai/models': aiModels, '/api/ai/test': aiTest, '/api/gmail/mail': gmailMail,
};

createServer(async (req, res) => {
  const handler = routes[(req.url ?? '').split('?')[0]!];
  const isFake = fakeSupabase && (req.url ?? '').startsWith('/storage/v1/');
  const out = isFake ? await fakeStorage(await toRequest(req), new URL(`http://localhost${req.url}`)) : handler ? await handler(await toRequest(req)) : new Response('{"error":"not_found"}', { status: 404, headers: { 'content-type': 'application/json' } });
  // An Android emulator reaches this machine at 10.0.2.2, so signed links given to clients must name that host (KAIRO_PUBLIC_URL).
  const publicUrl = process.env.KAIRO_PUBLIC_URL;
  let payload = Buffer.from(await out.arrayBuffer());
  const headers = Object.fromEntries(out.headers);
  if (publicUrl && String(headers['content-type'] ?? '').includes('json')) {
    payload = Buffer.from(payload.toString('utf8').split(`http://localhost:${process.env.API_PORT ?? 8787}`).join(publicUrl));
    delete headers['content-length'];
  }
  res.writeHead(out.status, headers);
  res.end(payload);
}).listen(Number(process.env.API_PORT ?? 8787), () => console.log(`api dev server on :${process.env.API_PORT ?? 8787}`));
