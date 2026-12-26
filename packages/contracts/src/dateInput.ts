/** Pure helpers for the date and time fields, shared by every app and unit-tested. Values: date `YYYY-MM-DD`, time `HH:MM` (24 h), both `YYYY-MM-DDTHH:MM`. */
const pad = (n: number) => String(n).padStart(2, '0');

export function isValidDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return y >= 1970 && y <= 2200 && t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

/** Understands "14:30", "9:05", "0930", "930", "2:30 pm", "12 am", "7". Returns `HH:MM` or null. */
export function parseTime(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\./g, '');
  const m = /^(\d{1,2})(?::?(\d{2}))?\s*(am|pm|a|p)?$/.exec(s) ?? /^(\d{3,4})\s*(am|pm|a|p)?$/.exec(s);
  if (!m) return null;
  let h: number, min: number, ap: string | undefined;
  if (m.length === 3) { const digits = m[1]!; h = Number(digits.slice(0, digits.length - 2)); min = Number(digits.slice(-2)); ap = m[2]; }
  else { h = Number(m[1]); min = m[2] ? Number(m[2]) : 0; ap = m[3]; }
  if (min > 59) return null;
  if (ap) { if (h < 1 || h > 12) return null; h = (h % 12) + (ap.startsWith('p') ? 12 : 0); }
  if (h > 23) return null;
  return `${pad(h)}:${pad(min)}`;
}

export function splitDateTime(v: string): { date: string; time: string } {
  const [date = '', time = ''] = v.split('T');
  return { date, time: time.slice(0, 5) };
}
export function joinDateTime(date: string, time: string): string {
  return date && time && isValidDate(date) && parseTime(time) ? `${date}T${parseTime(time)}` : '';
}

/** Weeks of a month for the calendar grid (Monday first); `null` pads the first and last week. */
export function monthGrid(year: number, month0: number): Array<Array<number | null>> {
  const first = (new Date(Date.UTC(year, month0, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
  const cells: Array<number | null> = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const weeks: Array<Array<number | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
export const ymd = (y: number, m0: number, d: number) => `${String(y).padStart(4, '0')}-${pad(m0 + 1)}-${pad(d)}`;
