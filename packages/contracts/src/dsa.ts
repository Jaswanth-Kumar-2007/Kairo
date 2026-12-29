import { dayKey } from './time';
import type { Task } from './schemas';

export const DSA_TAG = 'dsa';
export const DSA_DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;
const DAY_MS = 86_400_000;

export const isDsaTask = (task: Pick<Task, 'tags'>) => task.tags.includes(DSA_TAG);

export function questionLink(value: string): URL | null {
  try {
    const url = new URL(value.trim());
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** A link at the start of the existing task description keeps old and new clients compatible. */
export function questionDetails(description: string): { link: URL | null; notes: string } {
  const [first = '', ...rest] = description.split(/\r?\n/);
  const link = questionLink(first);
  return { link, notes: link ? rest.join('\n').trim() : description };
}

export function questionPlatform(link: URL): string {
  const host = link.hostname.replace(/^www\./, '');
  if (host === 'leetcode.com' || host === 'leetcode.cn') return 'LeetCode';
  if (host === 'geeksforgeeks.org' || host.endsWith('.geeksforgeeks.org')) return 'GeeksforGeeks';
  if (host === 'hackerrank.com') return 'HackerRank';
  if (host === 'codeforces.com') return 'Codeforces';
  return host;
}

const dayNumber = (date: string) => Date.parse(date + 'T00:00:00Z') / DAY_MS;

export function solveActivity(tasks: Task[], now: number, tz: string) {
  const today = dayKey(now, tz);
  const counts = new Map<string, number>();
  let solved = 0;
  for (const task of tasks) {
    if (!isDsaTask(task) || task.deletedAt != null || task.status !== 'completed') continue;
    solved++;
    if (task.completedAt == null) continue;
    const day = dayKey(task.completedAt, tz);
    if (day > today) continue;
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  const days = [...counts.keys()].sort().map(dayNumber);
  let longest = 0;
  let run = 0;
  let previous = -Infinity;
  for (const day of days) {
    run = day === previous + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = day;
  }
  const current = previous >= dayNumber(today) - 1 ? run : 0;
  return { counts, today, solved, current, longest, activeDays: days.length };
}

export function contributionWeeks(year: number): Array<Array<string | null>> {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  const firstSunday = start - new Date(start).getUTCDay() * DAY_MS;
  const weeks: Array<Array<string | null>> = [];
  for (let week = firstSunday; week < end; week += 7 * DAY_MS) {
    weeks.push(Array.from({ length: 7 }, (_, index) => {
      const day = week + index * DAY_MS;
      return day >= start && day < end ? new Date(day).toISOString().slice(0, 10) : null;
    }));
  }
  return weeks;
}
