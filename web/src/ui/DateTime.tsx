import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { isValidDate, joinDateTime, monthGrid, parseTime, splitDateTime, ymd } from '@kairo/contracts';

/**
 * Date and time fields that look and behave the same everywhere (Windows, Linux, every browser, the extension).
 * The browsers' own date and time pickers are missing on Linux (WebKitGTK shows a plain text box), so these are built here:
 * a typed field you can also fill by clicking a small calendar or clock. Date and time are two separate fields.
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const today = () => { const d = new Date(); return ymd(d.getFullYear(), d.getMonth(), d.getDate()); };

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key); };
  }, [open]);
  return { open, setOpen, ref };
}

export function DateInput({ value, onChange, label, style, min }: { value: string; onChange: (v: string) => void; label: string; style?: CSSProperties; min?: string }) {
  const [draft, setDraft] = useState(value);
  const { open, setOpen, ref } = usePopover();
  const id = useId();
  const seed = isValidDate(value) ? value : today();
  const [view, setView] = useState({ y: Number(seed.slice(0, 4)), m: Number(seed.slice(5, 7)) - 1 });
  useEffect(() => { setDraft(value); }, [value]);
  const commit = (t: string) => { setDraft(t); if (t === '') onChange(''); else if (isValidDate(t)) onChange(t); };
  const shift = (n: number) => setView((v) => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  return (
    <div className="dt" ref={ref} style={style}>
      <input className="input dt-in" inputMode="numeric" placeholder="YYYY-MM-DD" aria-label={label} value={draft} maxLength={10}
        onChange={(e) => commit(e.target.value.trim())}
        onBlur={() => setDraft(isValidDate(draft) || draft === '' ? draft : value)} />
      <button type="button" className="dt-btn" aria-label={`${label}: open calendar`} aria-expanded={open} aria-controls={id}
        onClick={() => { if (!open) { const s = isValidDate(value) ? value : today(); setView({ y: Number(s.slice(0, 4)), m: Number(s.slice(5, 7)) - 1 }); } setOpen(!open); }}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
      </button>
      {open && (
        <div className="dt-pop" id={id} role="dialog" aria-label={`${label}: calendar`}>
          <div className="dt-head">
            <button type="button" aria-label="Previous month" onClick={() => shift(-1)}>‹</button>
            <b>{MONTHS[view.m]} {view.y}</b>
            <button type="button" aria-label="Next month" onClick={() => shift(1)}>›</button>
          </div>
          <div className="dt-grid" role="grid">
            {DAYS.map((d) => <span key={d} className="dt-dow">{d}</span>)}
            {monthGrid(view.y, view.m).flat().map((d, i) => {
              if (!d) return <span key={i} />;
              const v = ymd(view.y, view.m, d);
              return <button type="button" key={i} className={`dt-day${v === value ? ' on' : ''}${v === today() ? ' now' : ''}`} disabled={!!min && v < min} aria-label={v} aria-pressed={v === value}
                onClick={() => { commit(v); setOpen(false); }}>{d}</button>;
            })}
          </div>
          <div className="dt-foot">
            <button type="button" onClick={() => { commit(today()); setOpen(false); }}>Today</button>
            {value && <button type="button" onClick={() => { commit(''); setOpen(false); }}>Clear</button>}
          </div>
        </div>
      )}
    </div>
  );
}

export function TimeInput({ value, onChange, label, style }: { value: string; onChange: (v: string) => void; label: string; style?: CSSProperties }) {
  const [draft, setDraft] = useState(value);
  const { open, setOpen, ref } = usePopover();
  const id = useId();
  useEffect(() => { setDraft(value); }, [value]);
  const set = (t: string) => { setDraft(t); onChange(t); };
  const [h, m] = (parseTime(value) ?? '').split(':');
  const pickH = (n: number) => set(`${String(n).padStart(2, '0')}:${m ?? '00'}`);
  const pickM = (n: number) => set(`${h ?? '09'}:${String(n).padStart(2, '0')}`);
  return (
    <div className="dt" ref={ref} style={style}>
      <input className="input dt-in" inputMode="numeric" placeholder="HH:MM" aria-label={label} value={draft} maxLength={8}
        onChange={(e) => { setDraft(e.target.value); const t = e.target.value.trim() === '' ? '' : /^\d{1,2}:\d{2}$/.test(e.target.value.trim()) ? parseTime(e.target.value) : null; if (t !== null) onChange(t); }}
        onBlur={() => { const t = parseTime(draft); if (t) { set(t); } else if (draft.trim() === '') onChange(''); else setDraft(value); }}
        onKeyDown={(e) => { if (e.key === 'Enter') { const t = parseTime(draft); if (t) set(t); } }} />
      <button type="button" className="dt-btn" aria-label={`${label}: open clock`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
      </button>
      {open && (
        <div className="dt-pop dt-time" id={id} role="dialog" aria-label={`${label}: clock`}>
          <div className="dt-col" aria-label="Hour">
            {Array.from({ length: 24 }, (_, n) => <button type="button" key={n} className={`dt-day${h && Number(h) === n ? ' on' : ''}`} aria-label={`${label} hour ${n}`} onClick={() => pickH(n)}>{String(n).padStart(2, '0')}</button>)}
          </div>
          <div className="dt-col" aria-label="Minute">
            {Array.from({ length: 12 }, (_, n) => n * 5).map((n) => <button type="button" key={n} className={`dt-day${m && Number(m) === n ? ' on' : ''}`} aria-label={`${label} minute ${n}`} onClick={() => pickM(n)}>{String(n).padStart(2, '0')}</button>)}
          </div>
          <div className="dt-foot dt-full"><button type="button" onClick={() => setOpen(false)}>Done</button></div>
        </div>
      )}
    </div>
  );
}

/** Date and time as two fields. The value is `YYYY-MM-DDTHH:MM` (or empty), the same as before. Choosing a date with no time yet sets 09:00. */
export function DateTimeInput({ value, onChange, label, compact }: { value: string; onChange: (v: string) => void; label: string; compact?: boolean }) {
  const { date, time } = splitDateTime(value);
  const [t, setT] = useState(time);
  useEffect(() => { setT(time); }, [time]);
  const setDate = (d: string) => { if (!d) { onChange(''); return; } const tm = parseTime(t) ?? '09:00'; setT(tm); onChange(joinDateTime(d, tm)); };
  const setTime = (tm: string) => { setT(tm); if (date && parseTime(tm)) onChange(joinDateTime(date, tm)); };
  return (
    <span className={`dt-pair${compact ? ' compact' : ''}`}>
      <DateInput value={date} onChange={setDate} label={`${label} date`} />
      <TimeInput value={t} onChange={setTime} label={`${label} time`} />
    </span>
  );
}
