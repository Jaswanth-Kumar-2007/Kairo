// Generates cross-platform golden vectors from the reference TypeScript implementation.
// Kotlin and Dart unit tests load fixtures/*.json, so the three implementations cannot silently drift.
import { writeFileSync } from 'node:fs';
import { nextOccurrence, nextClassFire, zonedToEpoch, type Recurrence } from '../src';

const zones = ['Asia/Kolkata', 'America/New_York', 'Europe/London', 'Australia/Sydney'];
const rules: Recurrence[] = [
  { freq: 'daily', interval: 1 }, { freq: 'daily', interval: 3 },
  { freq: 'weekly', interval: 1, byWeekday: [1, 3, 5] }, { freq: 'weekly', interval: 2, byWeekday: [1] },
  { freq: 'weekly', interval: 1 }, { freq: 'monthly', interval: 1 }, { freq: 'monthly', interval: 2 },
];
const starts: [number, number, number, number, number][] = [
  [2026, 12, 25, 18, 0], [2027, 1, 31, 10, 30], [2026, 3, 7, 9, 0], [2026, 10, 31, 23, 45], [2028, 2, 29, 8, 0],
];
const recurrence: unknown[] = [];
for (const tz of zones) for (const rule of rules) for (const [y, mo, d, h, mi] of starts) {
  const from = zonedToEpoch(y, mo, d, h, mi, tz);
  let cur = from; const chain: number[] = [];
  for (let i = 0; i < 3; i++) { cur = nextOccurrence(cur, rule, tz); chain.push(cur); }
  recurrence.push({ tz, rule, from, next: chain });
}
const classFire: unknown[] = [];
for (const tz of zones) for (const wd of [1, 3, 5, 7]) for (const [startMin, lead] of [[540, 10], [600, 0], [0, 15]]) for (const [y, mo, d, h, mi] of starts) {
  const now = zonedToEpoch(y, mo, d, h, mi, tz);
  classFire.push({ tz, weekday: wd, startMin, lead, now, fire: nextClassFire({ weekday: wd, startMin }, lead, tz, now) });
}
writeFileSync(new URL('../fixtures/recurrence.json', import.meta.url), JSON.stringify(recurrence));
writeFileSync(new URL('../fixtures/classfire.json', import.meta.url), JSON.stringify(classFire));
console.log(`recurrence: ${recurrence.length}, classFire: ${classFire.length}`);
