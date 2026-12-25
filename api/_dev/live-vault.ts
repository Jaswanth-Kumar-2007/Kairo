// Live check of the vault endpoints against the REAL Supabase bucket. Cleans up after itself.
import { existsSync } from 'node:fs';
import { UnsecuredJWT } from 'jose';
if (existsSync('../.env')) process.loadEnvFile('../.env');
process.env.FIREBASE_AUTH_EMULATOR_HOST = 'local-test'; // accept an unsigned token for uid "livetest"
import { handle as upload } from '../vault/upload-url';
import { handle as download } from '../vault/download-url';
import { handle as remove } from '../vault/delete';

(async () => {
  const token = new UnsecuredJWT({}).setSubject('livetest').setAudience(process.env.FIREBASE_PROJECT_ID!).encode();
  const call = (h: typeof upload, body: unknown) => h(new Request('http://x', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const content = 'kairo vault live test ' + Date.now();
  const up = await (await call(upload, { name: 'Live Test.txt', mimeType: 'text/plain', sizeBytes: content.length })).json();
  console.log('1 path:', up.path ?? up);
  const put = await fetch(up.uploadUrl, { method: 'PUT', headers: { 'content-type': 'text/plain' }, body: content });
  console.log('2 browser-style PUT:', put.status);
  const dl = await (await call(download, { path: up.path })).json();
  const got = await (await fetch(dl.url)).text();
  console.log('3 download matches:', got === content);
  const other = await call(download, { path: 'someoneelse/x.txt' });
  console.log('4 other user path:', other.status);
  const second = await (await call(upload, { name: 'a.txt', mimeType: 'text/plain', sizeBytes: 5 })).json();
  console.log('5 quota check ran (second URL issued):', !!second.uploadUrl);
  console.log('6 delete:', (await call(remove, { path: up.path })).status);
  const gone = await fetch(dl.url);
  console.log('7 after delete, old link:', gone.status >= 400 ? 'dead' : 'STILL WORKS');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
