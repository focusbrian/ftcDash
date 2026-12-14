import { useEffect, useMemo, useState } from 'react';
import { eventStreams } from '../api/stream';
import { matchShortLabel } from '../lib/format';
import {
  streamClock,
  streamForMatch,
  youtubeEmbedUrl,
  youtubeId,
  youtubeWatchUrl,
  type StreamVideo,
} from '../lib/stream';
import type { EventData, Match } from '../types';

interface Props {
  event: EventData;
  match: Match;
}

/**
 * The event's livestream, under the match scores, opened at the minute this match was played. Which
 * minute is worked out from the match's own start time and the broadcast's, since neither YouTube
 * nor FTC Scout publishes a timestamp per match.
 */
export function MatchStream({ event, match }: Props) {
  const liveStreamUrl = event.liveStreamUrl;
  const [streams, setStreams] = useState<StreamVideo[] | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  // Each jump remounts the player: YouTube only seeks to a start position when it loads.
  const [plays, setPlays] = useState(0);

  useEffect(() => {
    if (!liveStreamUrl) return;
    let alive = true;
    eventStreams(liveStreamUrl).then(
      (found) => {
        if (alive) setStreams(found);
      },
      () => {
        if (alive) setStreams([]);
      },
    );
    return () => {
      alive = false;
    };
  }, [liveStreamUrl]);

  const direct = useMemo(() => (liveStreamUrl ? youtubeId(liveStreamUrl) : null), [liveStreamUrl]);

  if (!liveStreamUrl) return null;

  const pick = streamForMatch(streams ?? [], match.actualStartTime);
  const video: StreamVideo | null =
    pick?.video ??
    streams?.at(-1) ??
    (direct
      ? {
          id: direct,
          url: youtubeWatchUrl(direct),
          label: '',
          startAt: null,
          lengthSeconds: null,
          liveNow: false,
        }
      : null);
  const offset = pick?.offsetSeconds ?? null;
  const label = matchShortLabel(match);

  const watch = () => {
    setAt(offset);
    setOpen(true);
    setPlays((count) => count + 1);
  };

  // Nothing embeddable — a channel page, Twitch, or a lookup that came back empty. The link out is
  // still the thing being asked for.
  if (!video || video.id === null) {
    return (
      <section className="matchstream" aria-label="Event livestream">
        <div className="matchstream__bar">
          <p className="matchstream__kicker">Event livestream</p>
          <a
            className="button button--small button--ghost"
            href={liveStreamUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            Watch the stream
          </a>
        </div>
      </section>
    );
  }

  return (
    <section className="matchstream" aria-label="Event livestream">
      <div className="matchstream__bar">
        <p className="matchstream__kicker">Event livestream</p>
        {video.liveNow ? <span className="matchstream__live">Live now</span> : null}
        {video.label ? <span className="matchstream__name">{video.label}</span> : null}
      </div>

      {open ? (
        <iframe
          key={`${video.id}:${at ?? 0}:${plays}`}
          className="matchstream__frame"
          src={youtubeEmbedUrl(video.id, at)}
          title={`${event.name} livestream`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : null}

      <div className="matchstream__actions">
        {offset === null ? (
          open ? null : (
            <button type="button" className="button button--small" onClick={watch}>
              ▶ Watch the event stream
            </button>
          )
        ) : (
          <button type="button" className="button button--small" onClick={watch}>
            {open
              ? `Jump to ${label} · ${streamClock(offset)}`
              : `▶ Watch the stream from ${label} · ${streamClock(offset)}`}
          </button>
        )}
        <a
          className="button button--small button--ghost"
          href={youtubeWatchUrl(video.id, offset)}
          target="_blank"
          rel="noreferrer noopener"
        >
          Open on YouTube
        </a>
      </div>
    </section>
  );
}
