import { existsSync } from 'node:fs';
import { extractSchedule } from '../_lib/gemini';
if (existsSync('../.env')) process.loadEnvFile('../.env');
const text = `Weekly timetable
Mon: 9:00-10:00 CS101 Intro to Computing (Dr Rao, L1); 11:00 AM - 12:00 PM MA102 Calculus (Dr Sen, L3)
Tue: 14:00-17:00 PH103 Physics Lab (Lab 2); 13:00-14:00 Lunch
Thu: 09:30-10:30 CS101 Tutorial, Room T4`;
(async () => {
const r = await extractSchedule({ text }, { apiKey: process.env.GEMINI_API_KEY!, model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite' });
console.log(JSON.stringify(r.classes.map((c) => [c.weekday, c.startMin / 60, c.endMin / 60, c.kind, c.courseCode, c.courseName, c.room]), null, 0).replace(/\],\[/g, '],\n['));
console.log('warnings:', r.warnings);
})();
