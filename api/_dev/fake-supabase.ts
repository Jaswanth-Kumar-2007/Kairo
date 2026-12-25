// In-memory stand-in for Supabase Storage (only the endpoints Kairo uses), for local and e2e testing. Not used in production.
const store = new Map<string, { bytes: ArrayBuffer; type: string }>();
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,PUT,POST,DELETE,OPTIONS', 'access-control-allow-headers': 'content-type,authorization,apikey' };
const reply = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(typeof body === 'string' || body instanceof ArrayBuffer ? body : JSON.stringify(body), { status, headers: { ...CORS, ...extra } });

export async function fakeStorage(req: Request, url: URL): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const p = url.pathname.replace('/storage/v1', '');
  const key = (prefix: string) => decodeURIComponent(p.slice(prefix.length)); // "<bucket>/<path>"
  if (req.method === 'POST' && p.startsWith('/object/upload/sign/')) return reply({ url: `${p}?token=T` });
  if (req.method === 'PUT' && p.startsWith('/object/upload/sign/')) {
    if (url.searchParams.get('token') !== 'T') return reply({ error: 'bad token' }, 401);
    store.set(key('/object/upload/sign/'), { bytes: await req.arrayBuffer(), type: req.headers.get('content-type') ?? 'application/octet-stream' });
    return reply({ Key: key('/object/upload/sign/') });
  }
  if (req.method === 'POST' && p.startsWith('/object/sign/')) return reply(store.has(key('/object/sign/')) ? { signedURL: `${p}?token=D` } : { error: 'not_found' }, store.has(key('/object/sign/')) ? 200 : 400);
  if (req.method === 'GET' && p.startsWith('/object/sign/')) {
    const o = store.get(key('/object/sign/'));
    return o ? reply(o.bytes, 200, { 'content-type': o.type }) : reply({ error: 'not_found' }, 400);
  }
  if (req.method === 'DELETE' && p.startsWith('/object/')) return store.delete(key('/object/')) ? reply({ message: 'Successfully deleted' }) : reply({ error: 'not_found' }, 400);
  if (req.method === 'POST' && p.startsWith('/object/list/')) {
    const { prefix } = (await req.json()) as { prefix: string };
    const bucket = p.slice('/object/list/'.length);
    return reply([...store].filter(([k]) => k.startsWith(`${bucket}/${prefix}/`)).map(([k, v]) => ({ name: k.split('/').pop(), metadata: { size: v.bytes.byteLength } })));
  }
  return reply({ error: 'not_found' }, 404);
}
