// Calls the real keepalive handler against the real Supabase bucket. Run from api/: npx tsx _dev/live-keepalive.ts
import { existsSync } from 'node:fs';
if (existsSync('../.env')) process.loadEnvFile('../.env');
process.env.CRON_SECRET = 'local-test-secret-0123456789';
import { handle } from '../cron/keepalive';
void (async () => {
const r = await handle(new Request('http://x/api/cron/keepalive', { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
console.log(r.status, await r.text());
})();
