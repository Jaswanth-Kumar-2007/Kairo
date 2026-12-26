import { json, route } from './_lib/http';

export const handle = route('GET', async () => json({
  ok: true,
  // Booleans only: tells you what is configured without revealing any value.
  configured: { firebase: !!process.env.FIREBASE_PROJECT_ID, gemini: !!process.env.GEMINI_API_KEY, supabase: !!(process.env.SUPABASE_URL && (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)), b2: !!(process.env.B2_KEY_ID && process.env.B2_APPLICATION_KEY && process.env.B2_BUCKET) },
}));

export const GET = handle;
export const OPTIONS = handle;
