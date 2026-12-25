import { createServer, type IncomingMessage } from 'node:http';
import { json } from '../../api/_lib/http';
import { makeExtractHandler, MAX_FILE_BYTES } from './extract';

const extract = makeExtractHandler();
const MAX_BODY = Math.ceil(MAX_FILE_BYTES * 1.4) + 4096;

async function toRequest(req: IncomingMessage): Promise<Request | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) return null; // refuse before buffering an unbounded body on a 512 MB instance
    chunks.push(c as Buffer);
  }
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && chunks.length > 0;
  return new Request(`http://localhost${req.url}`, { method: req.method, headers, body: hasBody ? Buffer.concat(chunks) : undefined });
}

const server = createServer(async (req, res) => {
  const path = (req.url ?? '').split('?')[0];
  let out: Response;
  try {
    if (path === '/health') {
      out = json({ ok: true, configured: { firebase: !!process.env.FIREBASE_PROJECT_ID, gemini: !!process.env.GEMINI_API_KEY } });
    } else if (path === '/v1/schedule/extract') {
      const r = await toRequest(req);
      out = r ? await extract(r) : json({ error: 'too_large', message: 'That file is too large (12 MB maximum).' }, 413);
    } else out = json({ error: 'not_found' }, 404);
  } catch { out = json({ error: 'internal', message: 'Something went wrong.' }, 500); }
  res.writeHead(out.status, Object.fromEntries(out.headers));
  res.end(Buffer.from(await out.arrayBuffer()));
});

const port = Number(process.env.PORT ?? 10000); // Render injects PORT
server.listen(port, '0.0.0.0', () => console.log(`kairo worker listening on :${port}`));
