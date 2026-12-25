// Run from the repository root after `npm install`:   npx tsx examples/usage.ts
// This is the same shared logic the website, Android app, desktop app and extension all use.
import { gpa, parseBackup, startOfDay, addDays } from '@kairo/contracts';

// 1. Credit-weighted GPA on a 10-point scale (a course graded 8 with 4 credits, one graded 9 with 3 credits)
const result = gpa([
  { credits: 4, points: 8, scaleMax: 10 },
  { credits: 3, points: 9, scaleMax: 10 },
]);
console.log(`GPA ${result.gpa} over ${result.credits} credits`);          // GPA 8.43 over 7 credits

// 2. Time-zone-safe dates: the start of tomorrow in India, however your machine is set
const tomorrow = addDays(startOfDay(Date.now(), 'Asia/Kolkata'), 1, 'Asia/Kolkata');
console.log('Tomorrow starts at', new Date(tomorrow).toISOString());

// 3. Backups are checked before anything is restored: a file that is not a Kairo backup is refused with a reason
const check = parseBackup('{"hello": 1}');
console.log(check.ok ? 'valid backup' : `refused: ${check.fatal}`);
