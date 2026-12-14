/**
 * Event livestreams. FTC Scout publishes one stream URL per event (usually YouTube, sometimes a page
 * that indexes the day's videos) and nothing at all per match, so the point in a stream where a match
 * began has to be worked out: a match carries the clock time it started, and a YouTube broadcast
 * page carries the clock time the broadcast started, which together give the second to seek to.
 */

export interface StreamVideo {
  /** YouTube video id when the stream is one, so it can be embedded and seeked. */
  id: string | null;
  /** Where to watch it: the watch page for a video, otherwise the page the event publishes. */
  url: string;
  /** What calls this stream out from the others — `Day 1` on an index page, else its title. */
  label: string;
  /** ISO instant the broadcast went on air, when the page says. */
  startAt: string | null;
  /** Length of the recording in seconds, when the page says. */
  lengthSeconds: number | null;
  /** True while the broadcast is still on air. */
  liveNow: boolean;
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/** Pages that index an event's streams rather than being one — FIRST in Michigan's is the usual one. */
const INDEX_HOSTS = new Set(['fimav.us', 'www.fimav.us']);

const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;

/** The id of the YouTube video a link points at, or null when it is not one. */
export function youtubeId(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;
  const segments = parsed.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    id = segments[0] ?? null;
  } else if (segments[0] === 'watch') {
    id = parsed.searchParams.get('v');
  } else if (['live', 'embed', 'shorts', 'v'].includes(segments[0] ?? '')) {
    id = segments[1] ?? null;
  }
  return id !== null && VIDEO_ID.test(id) ? id : null;
}

/** True for a stream URL this module is able to read: a YouTube link or an event's index page. */
export function isStreamPage(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const host = parsed.hostname.toLowerCase();
  return YOUTUBE_HOSTS.has(host) || INDEX_HOSTS.has(host);
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X'
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });
}

/**
 * Every YouTube video a page links to, with the words beside the link: an event's stream index names
 * each day there (`Day 1`), which is the only thing that tells one stream from the next on the page.
 */
export function youtubeLinks(html: string): { id: string; label: string }[] {
  const links: { id: string; label: string }[] = [];
  const seen = new Set<string>();
  const anchor = /<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchor.exec(html)) !== null) {
    const id = youtubeId(decodeEntities(match[1] ?? ''));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const label = decodeEntities((match[2] ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
    links.push({ id, label });
  }
  return links;
}

export interface YoutubePage {
  title: string | null;
  /** When the broadcast went on air. A studio upload has no broadcast, so the upload date stands in. */
  startAt: string | null;
  lengthSeconds: number | null;
  liveNow: boolean;
}

/** What a YouTube watch page says about a broadcast, read out of the player data it embeds. */
export function youtubePage(html: string): YoutubePage {
  const grab = (pattern: RegExp): string | null => {
    const match = pattern.exec(html);
    return match ? match[1] ?? null : null;
  };

  let title: string | null = null;
  const rawTitle = grab(/"videoDetails":\{[^{}]*?"title":"((?:[^"\\]|\\.)*)"/);
  if (rawTitle !== null) {
    try {
      title = JSON.parse(`"${rawTitle}"`) as string;
    } catch {
      title = rawTitle;
    }
  }

  const rawStart = grab(/"startTimestamp":"([^"]+)"/) ?? grab(/"publishDate":"([^"]+)"/);
  const startAt = rawStart !== null && !Number.isNaN(Date.parse(rawStart)) ? rawStart : null;
  const length = Number(grab(/"lengthSeconds":"(\d+)"/) ?? Number.NaN);

  return {
    title,
    startAt,
    lengthSeconds: Number.isFinite(length) && length > 0 ? length : null,
    liveNow: /"isLiveNow":true/.test(html),
  };
}

/** A point in a stream as a clock reads it: `1:55:15`, or `5:07` under an hour. */
export function streamClock(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const minuteText = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes);
  return `${hours > 0 ? `${hours}:` : ''}${minuteText}:${String(rest).padStart(2, '0')}`;
}

/** The other direction: `1:55:15`, `55:15` or `3375` as seconds, or null when it is not a clock. */
export function parseStreamClock(text: string): number | null {
  const parts = text.trim().split(':');
  if (parts.length === 0 || parts.length > 3) return null;
  let seconds = 0;
  for (const part of parts) {
    if (!/^\d{1,4}$/.test(part)) return null;
    seconds = seconds * 60 + Number(part);
  }
  return seconds;
}

/**
 * Seconds into the stream a match began, or null when that cannot be worked out — the stream's start
 * is unknown, the match has no start time, or it falls outside the broadcast.
 */
export function streamOffset(video: StreamVideo, matchStart: string | null): number | null {
  if (video.startAt === null || matchStart === null) return null;
  const streamed = Date.parse(video.startAt);
  const played = Date.parse(matchStart);
  if (Number.isNaN(streamed) || Number.isNaN(played)) return null;
  const seconds = (played - streamed) / 1000;
  if (seconds < 0) return null;
  if (video.lengthSeconds !== null && seconds > video.lengthSeconds + 60) return null;
  // Floor rather than round: landing a second early shows the start of the match, a second late
  // cuts it off.
  return Math.floor(seconds);
}

/**
 * The stream a match belongs in: the latest broadcast that had gone on air by the time the match
 * started. An index page lists a practice stream and each day of the event, so taking the latest one
 * that had started is what picks the right day.
 */
export function streamForMatch(
  videos: readonly StreamVideo[],
  matchStart: string | null,
): { video: StreamVideo; offsetSeconds: number } | null {
  let best: { video: StreamVideo; offsetSeconds: number; started: number } | null = null;
  for (const video of videos) {
    const offsetSeconds = streamOffset(video, matchStart);
    if (offsetSeconds === null) continue;
    const started = Date.parse(video.startAt as string);
    if (!best || started > best.started) best = { video, offsetSeconds, started };
  }
  return best ? { video: best.video, offsetSeconds: best.offsetSeconds } : null;
}

/** Earliest broadcast first, so the last entry is the one still running. */
export function orderStreams(videos: readonly StreamVideo[]): StreamVideo[] {
  const at = (video: StreamVideo): number => {
    const parsed = video.startAt === null ? Number.NaN : Date.parse(video.startAt);
    return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
  };
  return [...videos].sort((a, b) => at(a) - at(b));
}

/** A page fetch the caller supplies: the browser cannot reach these pages itself, so the dev server
 * and the PHP host do the reading. */
export type TextFetch = (url: string) => Promise<string | null>;

async function readVideo(
  id: string,
  url: string,
  label: string,
  fetchText: TextFetch,
): Promise<StreamVideo> {
  const html = await fetchText(`https://www.youtube.com/watch?v=${id}`);
  const page = html === null ? null : youtubePage(html);
  return {
    id,
    url,
    // The page's own title reads better than the anchor text on an index page (`Day 1` is the same
    // video, with `(Youtube)` glued to it); the anchor is still the fallback when the page fails.
    label: page?.title || label || '',
    startAt: page?.startAt ?? null,
    lengthSeconds: page?.lengthSeconds ?? null,
    liveNow: page?.liveNow ?? false,
  };
}

/**
 * Reads the page a livestream URL points at — and every video it names — into stream entries. An
 * index page is followed one level deep: the page itself, then each video on it.
 */
export async function resolveStreams(
  liveStreamUrl: string,
  fetchText: TextFetch,
): Promise<StreamVideo[]> {
  if (!isStreamPage(liveStreamUrl)) return [];
  const direct = youtubeId(liveStreamUrl);
  if (direct !== null) {
    return [await readVideo(direct, `https://www.youtube.com/watch?v=${direct}`, '', fetchText)];
  }
  const html = await fetchText(liveStreamUrl);
  if (html === null) return [];
  const links = youtubeLinks(html).slice(0, 8);
  const videos = await Promise.all(
    links.map((link) =>
      readVideo(link.id, `https://www.youtube.com/watch?v=${link.id}`, link.label, fetchText),
    ),
  );
  return orderStreams(videos);
}

/** The two links a match's stream is reached by. */
export function youtubeEmbedUrl(id: string, startSeconds: number | null = null): string {
  const url = new URL(`https://www.youtube.com/embed/${id}`);
  url.searchParams.set('rel', '0');
  if (startSeconds !== null) {
    url.searchParams.set('start', String(Math.max(0, Math.round(startSeconds))));
    url.searchParams.set('autoplay', '1');
  }
  return url.toString();
}

export function youtubeWatchUrl(id: string, startSeconds: number | null = null): string {
  const url = new URL('https://www.youtube.com/watch');
  url.searchParams.set('v', id);
  if (startSeconds !== null) url.searchParams.set('t', `${Math.max(0, Math.round(startSeconds))}s`);
  return url.toString();
}

/**
 * The lookup endpoint's answer, checked rather than trusted: it comes back from a server that read
 * pages off the internet, so every field is narrowed to what the app will draw.
 */
export function parseStreamPayload(payload: unknown, fallbackUrl: string): StreamVideo[] {
  const raw = (payload as { streams?: unknown } | null)?.streams;
  if (!Array.isArray(raw)) return [];
  const videos: StreamVideo[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === 'string' && VIDEO_ID.test(item.id) ? item.id : null;
    const url = typeof item.url === 'string' && /^https?:\/\//i.test(item.url) ? item.url : fallbackUrl;
    if (id === null && url === '') continue;
    const startAt =
      typeof item.startAt === 'string' && !Number.isNaN(Date.parse(item.startAt)) ? item.startAt : null;
    const lengthSeconds =
      typeof item.lengthSeconds === 'number' && Number.isFinite(item.lengthSeconds) && item.lengthSeconds > 0
        ? item.lengthSeconds
        : null;
    videos.push({
      id,
      url,
      label: typeof item.label === 'string' ? item.label : '',
      startAt,
      lengthSeconds,
      liveNow: item.liveNow === true,
    });
  }
  return orderStreams(videos);
}
