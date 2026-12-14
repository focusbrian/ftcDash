import { describe, expect, it } from 'vitest';
import {
  isStreamPage,
  orderStreams,
  parseStreamPayload,
  parseStreamClock,
  resolveStreams,
  streamClock,
  streamForMatch,
  streamOffset,
  youtubeEmbedUrl,
  youtubeId,
  youtubeLinks,
  youtubePage,
  youtubeWatchUrl,
  type StreamVideo,
} from './stream';

function video(over: Partial<StreamVideo> = {}): StreamVideo {
  return {
    id: 's47802Jj5uk',
    url: 'https://www.youtube.com/watch?v=s47802Jj5uk',
    label: 'Day 1',
    startAt: '2026-11-07T14:06:43+00:00',
    lengthSeconds: 37004,
    liveNow: false,
    ...over,
  };
}

/** The slice of a watch page the parser reads, in the shape YouTube writes it. */
function watchPage(over: { title?: string; start?: string; publish?: string; length?: string; live?: boolean } = {}): string {
  const parts = [
    `"videoDetails":{"videoId":"s47802Jj5uk","title":"${over.title ?? '2026 MI FTC Southgate Qualifier - Day 1'}","lengthSeconds":"${over.length ?? '37004'}"}`,
  ];
  if (over.start !== undefined || over.live !== undefined) {
    const start = over.start === undefined ? '' : `,"startTimestamp":"${over.start}"`;
    parts.push(`"liveBroadcastDetails":{"isLiveNow":${over.live === true}${start}}`);
  }
  if (over.publish !== undefined) parts.push(`"microformat":{"publishDate":"${over.publish}"}`);
  return `<html><script>var ytInitialPlayerResponse = {${parts.join(',')}};</script></html>`;
}

describe('youtubeId', () => {
  it('reads the id out of every shape of YouTube link', () => {
    expect(youtubeId('https://www.youtube.com/watch?v=s47802Jj5uk')).toBe('s47802Jj5uk');
    expect(youtubeId('https://m.youtube.com/watch?v=s47802Jj5uk&t=90s')).toBe('s47802Jj5uk');
    expect(youtubeId('https://www.youtube.com/live/dmPYTiYy6S0')).toBe('dmPYTiYy6S0');
    expect(youtubeId('https://youtu.be/9xmamsl18gg')).toBe('9xmamsl18gg');
    expect(youtubeId('https://www.youtube.com/embed/abc123XYZ_-')).toBe('abc123XYZ_-');
    expect(youtubeId('https://www.youtube.com/shorts/abc123XYZ_-')).toBe('abc123XYZ_-');
  });

  it('rejects channels, other hosts and anything that is not a video', () => {
    expect(youtubeId('https://www.youtube.com/@stemOS/streams')).toBeNull();
    expect(youtubeId('https://www.twitch.tv/tbtaonline')).toBeNull();
    expect(youtubeId('https://fimav.us/live/2026/USMISOQ')).toBeNull();
    expect(youtubeId('https://www.youtube.com/watch?v=short')).toBeNull();
    expect(youtubeId('not a url')).toBeNull();
  });
});

describe('isStreamPage', () => {
  it('accepts YouTube and the event index pages, and nothing else', () => {
    expect(isStreamPage('https://www.youtube.com/live/dmPYTiYy6S0')).toBe(true);
    expect(isStreamPage('https://fimav.us/live/2026/USMISOQ')).toBe(true);
    expect(isStreamPage('https://www.twitch.tv/tbtaonline')).toBe(false);
    expect(isStreamPage('javascript:alert(1)')).toBe(false);
  });
});

describe('youtubeLinks', () => {
  it('takes every video a page names, with the label beside it', () => {
    const html = [
      '<h1>Southgate Qualifier</h1>',
      '<a class="watch-button" href="https://youtube.com/watch?v=p6_d3dPH7D4">2026 MI FTC Southgate Qualifier - Practice Day (Youtube)</a>',
      '<a class="watch-button" href="https://youtube.com/watch?v=s47802Jj5uk">2026 MI FTC Southgate Qualifier - Day 1 (Youtube)</a>',
      '<a href="https://example.com/other">Not a stream</a>',
      '<a href="https://youtube.com/watch?v=s47802Jj5uk">Day 1 again</a>',
    ].join('\n');

    expect(youtubeLinks(html)).toEqual([
      { id: 'p6_d3dPH7D4', label: '2026 MI FTC Southgate Qualifier - Practice Day (Youtube)' },
      { id: 's47802Jj5uk', label: '2026 MI FTC Southgate Qualifier - Day 1 (Youtube)' },
    ]);
  });
});

describe('youtubePage', () => {
  it('reads the title, the start of the broadcast and how long it ran', () => {
    const page = youtubePage(watchPage({ start: '2026-11-07T14:06:43+00:00' }));

    expect(page.title).toBe('2026 MI FTC Southgate Qualifier - Day 1');
    expect(page.startAt).toBe('2026-11-07T14:06:43+00:00');
    expect(page.lengthSeconds).toBe(37004);
    expect(page.liveNow).toBe(false);
  });

  it('falls back to the upload date when a video never was a broadcast, and flags a live one', () => {
    const upload = youtubePage(watchPage({ publish: '2026-11-07T19:45:51-08:00', live: true }));

    expect(upload.startAt).toBe('2026-11-07T19:45:51-08:00');
    expect(upload.liveNow).toBe(true);
    expect(youtubePage('<html>nothing here</html>')).toEqual({
      title: null,
      startAt: null,
      lengthSeconds: null,
      liveNow: false,
    });
  });
});

describe('streamOffset', () => {
  it('measures a match from the start of its broadcast', () => {
    // Q1 at USMISOQ went off at 16:01:58Z, the Day 1 stream at 14:06:43Z.
    expect(streamOffset(video(), '2026-11-07T16:01:58.914Z')).toBe(6915);
    expect(streamClock(6915)).toBe('1:55:15');
    expect(streamClock(307)).toBe('5:07');
  });

  it('has nothing to say about a match before the stream, or after it ended', () => {
    expect(streamOffset(video(), '2026-11-07T13:00:00Z')).toBeNull();
    expect(streamOffset(video(), '2026-11-08T09:00:00Z')).toBeNull();
    expect(streamOffset(video({ startAt: null }), '2026-11-07T16:01:58Z')).toBeNull();
    expect(streamOffset(video(), null)).toBeNull();
  });

  it('reads a typed offset back into seconds', () => {
    expect(parseStreamClock('1:55:15')).toBe(6915);
    expect(parseStreamClock('55:15')).toBe(3315);
    expect(parseStreamClock('3375')).toBe(3375);
    expect(parseStreamClock(' 1:55:15 ')).toBe(6915);
    expect(parseStreamClock('')).toBeNull();
    expect(parseStreamClock('1:55:15:15')).toBeNull();
    expect(parseStreamClock('1h55m')).toBeNull();
    expect(parseStreamClock('-1:00')).toBeNull();
  });
});

describe('streamForMatch', () => {
  const practice = video({
    id: 'p6_d3dPH7D4',
    label: 'Practice Day',
    startAt: '2026-11-07T01:23:47+00:00',
    lengthSeconds: 1063,
  });
  const dayOne = video();

  it('picks the day that was on air when the match started', () => {
    const picked = streamForMatch([practice, dayOne], '2026-11-07T16:01:58.914Z');

    expect(picked?.video.id).toBe('s47802Jj5uk');
    expect(picked?.offsetSeconds).toBe(6915);
  });

  it('uses the practice stream for a match that falls inside it, and nothing for a match with no time', () => {
    expect(streamForMatch([practice, dayOne], '2026-11-07T01:30:00Z')?.video.id).toBe('p6_d3dPH7D4');
    expect(streamForMatch([practice, dayOne], null)).toBeNull();
    expect(streamForMatch([], '2026-11-07T16:01:58.914Z')).toBeNull();
  });
});

describe('resolveStreams', () => {
  const index = [
    '<a class="watch-button" href="https://youtube.com/watch?v=p6_d3dPH7D4">Practice Day</a>',
    '<a class="watch-button" href="https://youtube.com/watch?v=s47802Jj5uk">Day 1</a>',
  ].join('\n');

  it('follows an index page to the video behind each day, and reports when each began', async () => {
    const pages: Record<string, string> = {
      'https://fimav.us/live/2026/USMISOQ': index,
      'https://www.youtube.com/watch?v=p6_d3dPH7D4': watchPage({
        title: 'Practice Day',
        start: '2026-11-07T01:23:47+00:00',
        length: '1063',
      }),
      'https://www.youtube.com/watch?v=s47802Jj5uk': watchPage({
        title: 'Day 1',
        start: '2026-11-07T14:06:43+00:00',
      }),
    };
    const streams = await resolveStreams('https://fimav.us/live/2026/USMISOQ', async (url) => pages[url] ?? null);

    expect(streams.map((stream) => stream.id)).toEqual(['p6_d3dPH7D4', 's47802Jj5uk']);
    expect(streams.map((stream) => stream.label)).toEqual(['Practice Day', 'Day 1']);
    expect(streams[1]?.startAt).toBe('2026-11-07T14:06:43+00:00');
  });

  it('still knows a video by the words on the index page when its own page will not load', async () => {
    const streams = await resolveStreams('https://fimav.us/live/2026/USMISOQ', async (url) =>
      url === 'https://fimav.us/live/2026/USMISOQ' ? index : null,
    );

    expect(streams.map((stream) => stream.label)).toEqual(['Practice Day', 'Day 1']);
    expect(streams.every((stream) => stream.startAt === null)).toBe(true);
  });

  it('reads a direct YouTube link, and gives up quietly on a page it cannot fetch', async () => {
    const direct = await resolveStreams('https://www.youtube.com/live/s47802Jj5uk', async () =>
      watchPage({ start: '2026-11-07T14:06:43+00:00' }),
    );
    expect(direct).toHaveLength(1);
    expect(direct[0]?.startAt).toBe('2026-11-07T14:06:43+00:00');

    expect(await resolveStreams('https://fimav.us/live/2026/USMISOQ', async () => null)).toEqual([]);
    expect(await resolveStreams('https://www.twitch.tv/tbtaonline', async () => index)).toEqual([]);
  });
});

describe('links into a stream', () => {
  it('embeds at the match without autoplaying when there is no timestamp', () => {
    expect(youtubeEmbedUrl('s47802Jj5uk')).toBe('https://www.youtube.com/embed/s47802Jj5uk?rel=0');
    expect(youtubeEmbedUrl('s47802Jj5uk', 6915)).toBe(
      'https://www.youtube.com/embed/s47802Jj5uk?rel=0&start=6915&autoplay=1',
    );
    expect(youtubeWatchUrl('s47802Jj5uk', 6915)).toBe('https://www.youtube.com/watch?v=s47802Jj5uk&t=6915s');
    expect(youtubeWatchUrl('s47802Jj5uk')).toBe('https://www.youtube.com/watch?v=s47802Jj5uk');
  });
});

describe('parseStreamPayload', () => {
  it('keeps the fields the app draws and drops what it cannot read', () => {
    const parsed = parseStreamPayload(
      {
        streams: [
          { id: 's47802Jj5uk', url: 'https://www.youtube.com/watch?v=s47802Jj5uk', label: 'Day 1', startAt: '2026-11-07T14:06:43+00:00', lengthSeconds: 37004, liveNow: true },
          { id: 'not a video id', url: 'https://www.twitch.tv/x', label: 7, startAt: 'whenever', lengthSeconds: -3 },
          null,
        ],
      },
      'https://fimav.us/live/2026/USMISOQ',
    );

    expect(parsed).toEqual([
      {
        id: 's47802Jj5uk',
        url: 'https://www.youtube.com/watch?v=s47802Jj5uk',
        label: 'Day 1',
        startAt: '2026-11-07T14:06:43+00:00',
        lengthSeconds: 37004,
        liveNow: true,
      },
      {
        id: null,
        url: 'https://www.twitch.tv/x',
        label: '',
        startAt: null,
        lengthSeconds: null,
        liveNow: false,
      },
    ]);
  });

  it('returns nothing for a payload that is not a stream list', () => {
    expect(parseStreamPayload(null, 'https://example.com')).toEqual([]);
    expect(parseStreamPayload({ streams: 'nope' }, 'https://example.com')).toEqual([]);
  });
});

describe('orderStreams', () => {
  it('puts the earliest broadcast first and the unknown ones last', () => {
    const ordered = orderStreams([
      video({ id: 'cccccc', startAt: null }),
      video({ id: 'bbbbbb', startAt: '2026-11-07T14:06:43+00:00' }),
      video({ id: 'aaaaaa', startAt: '2026-11-07T01:23:47+00:00' }),
    ]);
    expect(ordered.map((entry) => entry.id)).toEqual(['aaaaaa', 'bbbbbb', 'cccccc']);
  });
});
