import { useMemo, useState } from 'react';
import { ENTRY_KINDS, type ProposedClass } from '@kairo/contracts';
import { useData } from '../data/store';
import { ValidationError } from '../data/actions';
import { ApiError, MAX_UPLOAD_BYTES, extractScheduleFromFile, extractScheduleFromText } from '../lib/api';
import { hhmmToMin, minToHHMM, WEEKDAYS_LONG } from '../lib/format';
import { Field, Modal } from '../ui/common';

type Row = ProposedClass & { include: boolean; clash: string };
const ACCEPT = 'image/png,image/jpeg,image/webp,application/pdf';

/** Import a timetable from a photo, PDF or pasted text. Nothing is saved until the user reviews and confirms. */
export function ScheduleImport({ onClose }: { onClose: () => void }) {
  const { state, actions } = useData();
  const [mode, setMode] = useState<'file' | 'text'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [lead, setLead] = useState('10');

  const clashFor = (r: ProposedClass): string => {
    const x = state.entries.find((e) => e.weekday === r.weekday && e.kind !== 'break' && r.kind !== 'break' && r.startMin < e.endMin && r.endMin > e.startMin);
    return x ? `Overlaps your existing “${x.title}”` : '';
  };

  async function read() {
    setError('');
    if (mode === 'file') {
      if (!file) return setError('Choose a file first.');
      if (!ACCEPT.split(',').includes(file.type)) return setError('Use a PNG, JPEG, WebP or PDF file.');
      if (file.size > MAX_UPLOAD_BYTES) return setError(`That file is over ${MAX_UPLOAD_BYTES / 1_000_000} MB. Crop it or lower the resolution.`);
    } else if (text.trim().length < 10) return setError('Paste your timetable text first.');
    setBusy(true);
    try {
      const r = mode === 'file' ? await extractScheduleFromFile(file!, setStatus) : await extractScheduleFromText(text.trim());
      setWarnings(r.warnings);
      setRows(r.classes.map((c) => { const clash = clashFor(c); return { ...c, include: !clash, clash }; }));
      if (r.classes.length === 0) setError('No classes could be read. Try a clearer image or paste the text.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not read the schedule.');
    } finally { setBusy(false); setStatus(''); }
  }

  const patch = (i: number, p: Partial<Row>) => setRows((rs) => rs!.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const chosen = useMemo(() => (rows ?? []).filter((r) => r.include), [rows]);

  function confirm() {
    setError('');
    for (const r of chosen) if (!(r.endMin > r.startMin)) return setError(`“${r.title}”: end time must be after the start time.`);
    try {
      const sem = state.semesters.find((s) => s.isCurrent)?.id ?? null;
      actions.importSchedule(chosen, lead === 'null' ? null : Number(lead), sem);
      onClose();
    } catch (e) { setError(e instanceof ValidationError ? e.message : 'Could not save the schedule.'); }
  }

  return (
    <Modal title="Import schedule" onClose={onClose} footer={rows ? <>
      <button type="button" className="btn" style={{ marginRight: 'auto' }} onClick={() => { setRows(null); setError(''); }}>Back</button>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn primary" disabled={chosen.length === 0} onClick={confirm}>Add {chosen.length} class{chosen.length === 1 ? '' : 'es'}</button>
    </> : <>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="button" className="btn primary" disabled={busy} onClick={read}>{busy ? 'Reading…' : 'Read schedule'}</button>
    </>}>
      <div className="modal-body">
        {!rows ? (
          <>
            <div className="segmented" role="group" aria-label="Import source">
              <button type="button" aria-pressed={mode === 'file'} onClick={() => setMode('file')}>Photo or PDF</button>
              <button type="button" aria-pressed={mode === 'text'} onClick={() => setMode('text')}>Paste text</button>
            </div>
            {mode === 'file'
              ? <Field label={`Timetable file (PNG, JPEG, WebP or PDF, up to ${MAX_UPLOAD_BYTES / 1_000_000} MB)`}><input className="input" type="file" accept={ACCEPT} aria-label="Timetable file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
              : <Field label="Timetable text"><textarea className="input" rows={8} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} aria-label="Timetable text" placeholder={'Monday 09:00-10:00 Maths (Dr Rao, Room 12)\nTuesday 14:00-17:00 Physics Lab'} /></Field>}
            <p className="sub">The file is sent to Kairo’s server and Google’s Gemini to read the table. Nothing is saved until you review the result.</p>
          </>
        ) : (
          <>
            {warnings.length > 0 && <div className="err" role="status">{warnings.map((w) => <div key={w}>{w}</div>)}</div>}
            <div style={{ overflowX: 'auto' }}>
              <table className="table" aria-label="Classes found">
                <thead><tr><th></th><th>Class</th><th>Day</th><th>Start</th><th>End</th><th>Room</th></tr></thead>
                <tbody>{rows.map((r, i) => (
                  <tr key={i}>
                    <td><input type="checkbox" checked={r.include} aria-label={`Include ${r.title}`} onChange={(e) => patch(i, { include: e.target.checked })} /></td>
                    <td><input className="input" value={r.title} aria-label={`Title ${i + 1}`} maxLength={120} onChange={(e) => patch(i, { title: e.target.value, courseName: r.courseName === r.title ? e.target.value : r.courseName })} />
                      {r.clash && <div className="sub">{r.clash}</div>}</td>
                    <td><select className="input" value={r.weekday} aria-label={`Day ${i + 1}`} onChange={(e) => patch(i, { weekday: Number(e.target.value) })}>{WEEKDAYS_LONG.map((d, k) => <option key={d} value={k + 1}>{d}</option>)}</select></td>
                    <td><input className="input" type="time" value={minToHHMM(r.startMin)} aria-label={`Start ${i + 1}`} onChange={(e) => patch(i, { startMin: hhmmToMin(e.target.value) })} /></td>
                    <td><input className="input" type="time" value={minToHHMM(Math.min(r.endMin, 1439))} aria-label={`End ${i + 1}`} onChange={(e) => patch(i, { endMin: hhmmToMin(e.target.value) })} /></td>
                    <td><input className="input" value={r.room} aria-label={`Room ${i + 1}`} maxLength={60} onChange={(e) => patch(i, { room: e.target.value })} /></td>
                  </tr>))}</tbody>
              </table>
            </div>
            <div className="grid2">
              <Field label="Class reminder for all"><select className="input" value={lead} onChange={(e) => setLead(e.target.value)} aria-label="Class reminder for all">
                <option value="null">No reminder</option><option value="0">At start</option><option value="5">5 min before</option><option value="10">10 min before</option><option value="15">15 min before</option><option value="30">30 min before</option></select></Field>
              <div className="sub">Types: {ENTRY_KINDS.join(', ')}. Courses that do not exist yet are created automatically.</div>
            </div>
          </>
        )}
        {busy && status && <div className="sub" role="status" aria-live="polite">{status}</div>}
        {error && <div className="err" role="alert">{error}</div>}
      </div>
    </Modal>
  );
}
