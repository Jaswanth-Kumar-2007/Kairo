/**
 * What kind of website a host name is, so the browser extension can tell the desktop mascot "social media" without ever
 * sending a page address, title or content. Only the host name of a site the user chose is looked at, and only this one word leaves.
 */
export const SITE_KINDS = ['social', 'video', 'music', 'reading', 'work'] as const;
export type SiteKind = (typeof SITE_KINDS)[number];

const LISTS: Record<SiteKind, string[]> = {
  social: ['instagram.com', 'facebook.com', 'x.com', 'twitter.com', 'tiktok.com', 'snapchat.com', 'reddit.com', 'threads.net', 'pinterest.com', 'tumblr.com', 'discord.com', 'whatsapp.com'],
  video: ['youtube.com', 'netflix.com', 'primevideo.com', 'hotstar.com', 'twitch.tv', 'disneyplus.com', 'vimeo.com', 'jiocinema.com', 'sonyliv.com', 'zee5.com'],
  music: ['music.youtube.com', 'spotify.com', 'soundcloud.com', 'jiosaavn.com', 'gaana.com', 'music.apple.com', 'deezer.com', 'tidal.com', 'wynk.in'],
  reading: ['wikipedia.org', 'medium.com', 'arxiv.org', 'scholar.google.com', 'wikibooks.org', 'goodreads.com', 'kindle.amazon.com', 'nature.com', 'sciencedirect.com', 'ieeexplore.ieee.org'],
  work: ['github.com', 'gitlab.com', 'stackoverflow.com', 'docs.google.com', 'notion.so', 'leetcode.com', 'codeforces.com', 'overleaf.com', 'colab.research.google.com', 'replit.com', 'vercel.app', 'kairo-pi-sepia.vercel.app'],
};

const matches = (host: string, d: string) => host === d || host.endsWith('.' + d);

/** Most specific rule wins (music.youtube.com is music, not video). Unknown sites give null. */
export function classifySite(hostname: string): SiteKind | null {
  const host = hostname.trim().toLowerCase().replace(/^www\./, '');
  if (!host) return null;
  let best: { kind: SiteKind; len: number } | null = null;
  for (const kind of SITE_KINDS) for (const d of LISTS[kind]) if (matches(host, d) && (!best || d.length > best.len)) best = { kind, len: d.length };
  return best?.kind ?? null;
}

/** The one short message the extension sends to the mascot: `social|1` (site kind, is a focus session running) or `clear`. */
export function encodeSiteMessage(kind: SiteKind | null, focusing: boolean): string { return kind ? `${kind}|${focusing ? 1 : 0}` : 'clear'; }
export function decodeSiteMessage(raw: string): { kind: SiteKind; focusing: boolean } | null {
  const m = /^(social|video|music|reading|work)\|([01])$/.exec(raw.trim());
  return m ? { kind: m[1] as SiteKind, focusing: m[2] === '1' } : null;
}
