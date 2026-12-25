import { useEffect, useState } from 'react';
import { useData } from '@web/data/store';
import { isWebUrl, isYouTube } from '@web/lib/markdown';
import { Spinner } from '@web/ui/common';

type Tab = { title: string; url: string };
const isPlaylist = (u: string) => { try { const x = new URL(u); return /youtube\.com$/.test(x.hostname.replace(/^www\.|^m\./, '')) && (x.pathname === '/playlist' || x.searchParams.has('list')); } catch { return false; } };

/** Save the page you are on (a website or a YouTube video) to the Vault as a link, and open saved ones again. */
export function Bookmarks() {
  const { state, actions } = useData();
  const [tab, setTab] = useState<Tab | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => { if (t?.url && isWebUrl(t.url)) setTab({ title: t.title ?? '', url: t.url }); }).catch(() => {});
  }, []);
  const links = state.vault.filter((v) => v.kind === 'link').sort((a, b) => b.updatedAt - a.updatedAt);
  const already = tab ? links.some((l) => l.url === tab.url) : false;

  function save() {
    if (!tab) return;
    setBusy(true); setMsg('');
    try {
      const yt = isYouTube(tab.url);
      actions.saveVaultItem(null, { kind: 'link', title: (tab.title || tab.url).slice(0, 200), body: '', tags: yt ? ['youtube', 'bookmark', ...(isPlaylist(tab.url) ? ['playlist'] : [])] : ['bookmark'], courseId: null, file: null, url: tab.url.slice(0, 2000) });
      setMsg(yt ? (isPlaylist(tab.url) ? 'Playlist saved to your Vault.' : 'Video saved to your Vault.') : 'Page saved to your Vault.');
    } catch { setMsg('Could not save this page.'); } finally { setBusy(false); }
  }

  return (
    <div className="section" data-testid="bookmarks">
      <div className="section-head"><h2>Bookmarks</h2><span className="muted">{links.length}</span></div>
      {tab ? (
        <div className="alert-card" style={{ marginTop: 0 }}>
          <span style={{ minWidth: 0 }}>
            <span className="tag" style={{ marginRight: 6 }}>{isYouTube(tab.url) ? (isPlaylist(tab.url) ? 'YouTube playlist' : 'YouTube video') : 'Web page'}</span>
            <span className="small" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tab.title || tab.url}</span>
          </span>
          <button className="btn primary sm" onClick={save} disabled={busy || already} aria-label="Save this page to the Vault">{busy ? <Spinner /> : already ? 'Saved' : 'Save'}</button>
        </div>
      ) : <div className="muted small">Open a website or a YouTube video, then open Kairo to save it here.</div>}
      {msg && <div className="small" role="status" style={{ marginTop: 6, color: 'var(--ok)' }}>{msg}</div>}
      {links.slice(0, 5).map((l) => (
        <a key={l.id} className="row bm-row" href={l.url!} target="_blank" rel="noreferrer">
          <span className="tag">{l.tags.includes('youtube') ? '▶' : '🔗'}</span>
          <span className="grow bm-title">{l.title}</span>
        </a>
      ))}
    </div>
  );
}
