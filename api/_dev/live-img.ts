import { existsSync, readFileSync } from 'node:fs';
import { extractSchedule } from '../_lib/gemini';
if (existsSync('../.env')) process.loadEnvFile('../.env');
(async () => {
  const dataBase64 = readFileSync(process.argv[2]!).toString('base64');
  const r = await extractSchedule({ mimeType: 'image/png', dataBase64 }, { apiKey: process.env.GEMINI_API_KEY!, model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' });
  console.log(r.classes.map((c) => `${['','Mon','Tue','Wed','Thu','Fri'][c.weekday]} ${c.startMin / 60}-${c.endMin / 60} ${c.kind} ${c.courseCode} ${c.courseName} ${c.room}`).join('\n'));
  console.log('warnings:', r.warnings);
})();
