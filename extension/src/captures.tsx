import { useEffect, useState } from 'react';
import { useData } from '@web/data/store';
import { K, type Capture } from './shared';

/** Text sent from a web page with the right-click "Add to Kairo". Nothing becomes a task until you press Add. */
export function Captures() {
  const { actions } = useData();
  const [list, setList] = useState<Capture[]>([]);
  useEffect(() => {
    const load = () => chrome.storage.local.get(K.captures).then((r) => { setList((r[K.captures] as Capture[] | undefined) ?? []); if (((r[K.captures] as Capture[] | undefined) ?? []).length === 0) void chrome.action.setBadgeText({ text: '' }).then(() => chrome.runtime.sendMessage({ type: 'kairo-tick' })).catch(() => {}); });
    void load();
    const on = (ch: Record<string, unknown>, area: string) => { if (area === 'local' && ch[K.captures]) void load(); };
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }, []);
  const drop = (id: string) => { const next = list.filter((c) => c.id !== id); setList(next); void chrome.storage.local.set({ [K.captures]: next }); if (!next.length) void chrome.runtime.sendMessage({ type: 'kairo-tick' }); };
  if (!list.length) return null;
  return (
    <div className="section" data-testid="captures">
      <div className="section-head"><h2>Saved from pages</h2><span className="muted">{list.length}</span></div>
      {list.map((c) => (
        <div key={c.id} className="row" style={{ justifyContent: 'space-between', padding: '4px 0', gap: 8 }}>
          <span style={{ overflowWrap: 'anywhere' }}>{c.text}</span>
          <span className="row" style={{ gap: 6, flexShrink: 0 }}>
            <button className="btn primary sm" aria-label={`Add “${c.text}” as a task`} onClick={() => { try { actions.createTask({ title: c.text }); drop(c.id); } catch { /* title too long etc: leave it */ } }}>Add</button>
            <button className="btn ghost sm" aria-label={`Discard “${c.text}”`} onClick={() => drop(c.id)}>Discard</button>
          </span>
        </div>
      ))}
    </div>
  );
}
