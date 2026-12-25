import { Fragment, type ReactNode } from 'react';

/**
 * A small, safe Markdown renderer for notes. It builds React elements (never HTML strings), and only turns
 * http(s) addresses into links, so pasted text cannot inject script. Supports: headings (# ## ###), **bold**, *italic*,
 * `code`, [text](https://…), bare https:// addresses, bullet and numbered lists, - [ ] checklists, > quotes and ``` code blocks.
 */
const URL_RE = /^https?:\/\/[^\s<>"']+$/;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"')]+)/g;
  let last = 0; let m: RegExpExecArray | null; let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0]; const k = `${key}-${i++}`;
    if (t.startsWith('**')) out.push(<strong key={k}>{inline(t.slice(2, -2), k)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={k}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const mm = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(t)!;
      out.push(<a key={k} href={mm[2]} target="_blank" rel="noopener noreferrer">{mm[1]}</a>);
    } else if (t.startsWith('*')) out.push(<em key={k}>{inline(t.slice(1, -1), k)}</em>);
    else if (URL_RE.test(t)) out.push(<a key={k} href={t} target="_blank" rel="noopener noreferrer">{t}</a>);
    else out.push(t);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0; let n = 0;
  while (i < lines.length) {
    const line = lines[i]; const k = `b${n++}`;
    if (line.startsWith('```')) {
      const buf: string[] = []; i++;
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]);
      i++; blocks.push(<pre key={k}><code>{buf.join('\n')}</code></pre>); continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) { const L = h[1].length; const c = inline(h[2], k); blocks.push(L === 1 ? <h1 key={k}>{c}</h1> : L === 2 ? <h2 key={k}>{c}</h2> : <h3 key={k}>{c}</h3>); i++; continue; }
    if (/^>\s?/.test(line)) { const buf: string[] = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, '')); blocks.push(<blockquote key={k}>{inline(buf.join(' '), k)}</blockquote>); continue; }
    if (/^\s*[-*]\s+\[[ xX]\]\s/.test(line)) {
      const items: ReactNode[] = [];
      while (i < lines.length && /^\s*[-*]\s+\[[ xX]\]\s/.test(lines[i])) { const mm = /^\s*[-*]\s+\[([ xX])\]\s(.*)$/.exec(lines[i])!; items.push(<li key={`${k}-${i}`} className="md-task"><input type="checkbox" checked={mm[1] !== ' '} readOnly aria-label={mm[2]} /> {inline(mm[2], `${k}-${i}`)}</li>); i++; }
      blocks.push(<ul key={k} className="md-tasks">{items}</ul>); continue;
    }
    if (/^\s*[-*]\s+/.test(line)) { const items: ReactNode[] = []; while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]) && !/^\s*[-*]\s+\[[ xX]\]\s/.test(lines[i])) { items.push(<li key={`${k}-${i}`}>{inline(lines[i].replace(/^\s*[-*]\s+/, ''), `${k}-${i}`)}</li>); i++; } blocks.push(<ul key={k}>{items}</ul>); continue; }
    if (/^\s*\d+[.)]\s+/.test(line)) { const items: ReactNode[] = []; while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) { items.push(<li key={`${k}-${i}`}>{inline(lines[i].replace(/^\s*\d+[.)]\s+/, ''), `${k}-${i}`)}</li>); i++; } blocks.push(<ol key={k}>{items}</ol>); continue; }
    if (line.trim() === '') { i++; continue; }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,3}\s|>|```|\s*[-*]\s|\s*\d+[.)]\s)/.test(lines[i])) buf.push(lines[i++]);
    blocks.push(<p key={k}>{buf.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, `${k}-${j}`)}</Fragment>)}</p>);
  }
  return <div className="md">{blocks}</div>;
}

export const isWebUrl = (s: string): boolean => URL_RE.test(s.trim());
/** YouTube watch / share / shorts links, so a saved video can be tagged and labelled as one. */
export const isYouTube = (s: string): boolean => { try { const h = new URL(s).hostname.replace(/^www\.|^m\./, ''); return h === 'youtube.com' || h === 'youtu.be'; } catch { return false; } };
