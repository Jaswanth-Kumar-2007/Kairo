import { UnsecuredJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _resetLimits } from '../../api/_lib/limits';
import { makeExtractHandler } from '../src/extract';

const PROJECT = 'kairo-test';

/** Builds a real, valid single-page PDF so the actual pdf.js code path runs (xref offsets computed). */
function makePdf(text: string): string {
  const lines = text.match(/.{1,70}/g) ?? [];
  const stream = text ? `BT /F1 10 Tf 12 TL 20 700 Td ${lines.map((l) => `(${l}) '`).join(' ')} ET` : '';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n'; const offs: number[] = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return out;
}
const b64 = (s: string) => Buffer.from(s, 'latin1').toString('base64');

const reply = { candidates: [{ content: { parts: [{ text: JSON.stringify({ classes: [{ courseName: 'Maths', kind: 'lecture', weekday: 'Monday', start: '09:00', end: '10:00' }] }) }] } }] };
const post = (body: unknown, token: string | null) => new Request('http://x/v1/schedule/extract', {
  method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
});

describe('worker /v1/schedule/extract', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let token: string;
  let handler: ReturnType<typeof makeExtractHandler>;
  const sent = () => JSON.parse((fetchMock.mock.calls.at(-1)![1] as RequestInit).body as string).contents[0].parts as any[];

  beforeEach(() => {
    _resetLimits();
    vi.stubEnv('FIREBASE_PROJECT_ID', PROJECT);
    vi.stubEnv('FIREBASE_AUTH_EMULATOR_HOST', 'localhost:9099');
    vi.stubEnv('GEMINI_API_KEY', 'k');
    token = new UnsecuredJWT({}).setSubject('u1').setAudience(PROJECT).encode();
    fetchMock = vi.fn(async () => new Response(JSON.stringify(reply), { status: 200 }));
    handler = makeExtractHandler({ fetchImpl: fetchMock as never });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('requires sign-in and validates input before calling Gemini', async () => {
    expect((await handler(post({ mimeType: 'image/png', dataBase64: 'aGk=' }, null))).status).toBe(401);
    expect((await handler(post({}, token))).status).toBe(400);
    expect((await handler(post({ mimeType: 'text/html', dataBase64: 'aGk=' }, token))).status).toBe(415);
    expect((await handler(post({ mimeType: 'image/png', dataBase64: 'a'.repeat(17_000_000) }, token))).status).toBe(413);
    expect((await handler(post({ mimeType: 'image/png', dataBase64: '<x>' }, token))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends images to Gemini as a file', async () => {
    const res = await handler(post({ mimeType: 'image/png', dataBase64: 'aGVsbG8=' }, token));
    expect(res.status).toBe(200);
    expect((await res.json()).classes).toHaveLength(1);
    expect(sent().some((p) => p.inline_data?.mime_type === 'image/png')).toBe(true);
  });

  it('uses the text layer of a text PDF instead of uploading the file', async () => {
    const line = 'Monday 09:00-10:00 Maths Room 12 Tuesday 11:00-12:00 Physics Room 4 Wednesday 14:00-17:00 Chemistry Lab Thursday 10:00-11:00 English Friday 09:00-10:00 History '.repeat(2);
    const res = await handler(post({ mimeType: 'application/pdf', dataBase64: b64(makePdf(line)) }, token));
    expect(res.status).toBe(200);
    const parts = sent();
    expect(parts.some((p) => p.inline_data)).toBe(false);
    expect(parts.some((p) => typeof p.text === 'string' && p.text.includes('Chemistry Lab'))).toBe(true);
  });

  it('sends a scanned (no text layer) PDF to Gemini as a file', async () => {
    const res = await handler(post({ mimeType: 'application/pdf', dataBase64: b64(makePdf('')) }, token));
    expect(res.status).toBe(200);
    expect(sent().some((p) => p.inline_data?.mime_type === 'application/pdf')).toBe(true);
  });

  it('rejects a corrupt PDF with a clear error', async () => {
    const res = await handler(post({ mimeType: 'application/pdf', dataBase64: b64('this is not a pdf') }, token));
    expect(res.status).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says so when Gemini is not configured', async () => {
    vi.stubEnv('GEMINI_API_KEY', '');
    expect((await handler(post({ mimeType: 'image/png', dataBase64: 'aGk=' }, token))).status).toBe(503);
  });
});
