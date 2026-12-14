import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { eventStreams } from '../api/stream';
import { matchShortLabel } from '../lib/format';
import {
  parseStreamClock,
  streamClock,
  streamForMatch,
  youtubeEmbedUrl,
  youtubeId,
  youtubeWatchUrl,
  type StreamVideo,
} from '../lib/stream';
import {
  loadManualStream,
  manualStreamOffset,
  saveManualStream,
  type ManualStream,
} from '../lib/streamOverride';
import type { EventData, Match } from '../types';

interface Props {
  event: EventData;
  match: Match;
}

/**
 * The event's livestream, under the match scores, opened at the minute this match was played. Which
 * minute is worked out from the match's own start time and the broadcast's, since neither YouTube
 * nor FTC Scout publishes a timestamp per match.
 *
 * An event can also be given a stream by hand — a link and the offset of one match in the video —
 * for the events that publish none and for the broadcasts whose own start does not line up.
 */
export function MatchStream({ event, match }: Props) {
  const liveStreamUrl = event.liveStreamUrl;
  const [manual, setManual] = useState<ManualStream | null>(() =>
    loadManualStream(event.season, event.code),
  );
  const [streams, setStreams] = useState<StreamVideo[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [link, setLink] = useState('');
  const [offsetText, setOffsetText] = useState('');
  const [error, setError] = useState<string | null>(null);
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

  const pick = streamForMatch(streams ?? [], match.actualStartTime);
  const autoVideo: StreamVideo | null =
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
  const manualVideo: StreamVideo | null = manual
    ? {
        id: youtubeId(manual.url),
        url: manual.url,
        label: '',
        startAt: null,
        lengthSeconds: null,
        liveNow: false,
      }
    : null;

  const video = manual ? manualVideo : autoVideo;
  const offset = manual
    ? manualStreamOffset(manual, match.actualStartTime)
    : (pick?.offsetSeconds ?? null);
  const watchUrl = manual ? manual.url : liveStreamUrl;
  const label = matchShortLabel(match);

  const watch = () => {
    setAt(offset);
    setOpen(true);
    setPlays((count) => count + 1);
  };

  const startEdit = () => {
    setLink(manual?.url ?? (video?.id ? youtubeWatchUrl(video.id) : (liveStreamUrl ?? '')));
    setOffsetText(offset !== null ? streamClock(offset) : '');
    setError(null);
    setEditing(true);
  };

  const submit = (submitEvent: FormEvent) => {
    submitEvent.preventDefault();
    const url = link.trim();
    if (!/^https?:\/\//i.test(url)) {
      setError('Paste the stream link, starting with https://');
      return;
    }
    const seconds = parseStreamClock(offsetText);
    if (seconds === null) {
      setError('Give the offset as h:mm:ss — 1:55:15 for an hour and fifty-five minutes in.');
      return;
    }
    if (!match.actualStartTime) {
      setError(
        'This match has not been played, so there is no start time to measure the offset from — pick a match that has.',
      );
      return;
    }
    const saved: ManualStream = {
      url,
      offsetSeconds: seconds,
      matchId: match.id,
      matchStart: match.actualStartTime,
    };
    saveManualStream(event.season, event.code, saved);
    setManual(saved);
    setEditing(false);
    setError(null);
  };

  const removeManual = () => {
    saveManualStream(event.season, event.code, null);
    setManual(null);
    setEditing(false);
    setError(null);
  };

  const bar = (
    <div className="matchstream__bar">
      <p className="matchstream__kicker">Event livestream</p>
      {manual ? <span className="matchstream__manual">Manual</span> : null}
      {!manual && video?.liveNow ? <span className="matchstream__live">Live now</span> : null}
      {video?.label ? <span className="matchstream__name">{video.label}</span> : null}
      {editing ? null : (
        <button type="button" className="matchstream__edit" onClick={startEdit}>
          {video ? '✎ Edit stream' : '＋ Add a stream link'}
        </button>
      )}
    </div>
  );

  const editor = editing ? (
    <form className="matchstream__form" onSubmit={submit}>
      <label className="field field--wide">
        <span className="field__label">Stream link</span>
        <input
          className="field__control"
          value={link}
          onChange={(change) => setLink(change.target.value)}
          placeholder="https://www.youtube.com/watch?v=…"
          spellCheck={false}
          autoFocus
        />
      </label>
      <label className="field">
        <span className="field__label">{label} starts at</span>
        <input
          className="field__control"
          value={offsetText}
          onChange={(change) => setOffsetText(change.target.value)}
          placeholder="1:55:15"
          inputMode="numeric"
        />
      </label>
      <div className="matchstream__actions">
        <button type="submit" className="button button--small">
          Save
        </button>
        <button
          type="button"
          className="button button--small button--ghost"
          onClick={() => {
            setEditing(false);
            setError(null);
          }}
        >
          Cancel
        </button>
        {manual ? (
          <button type="button" className="button button--small button--ghost" onClick={removeManual}>
            Remove
          </button>
        ) : null}
      </div>
      {error ? (
        <p className="matchstream__hint matchstream__hint--error" role="alert">
          {error}
        </p>
      ) : (
        <p className="matchstream__hint">
          Where this match is in the video (h:mm:ss). Every other match is worked out from it, so one
          offset covers the event.
        </p>
      )}
    </form>
  ) : null;

  return (
    <section className="matchstream" aria-label="Event livestream">
      {bar}

      {video?.id && open ? (
        <iframe
          key={`${video.id}:${at ?? 0}:${plays}`}
          className="matchstream__frame"
          src={youtubeEmbedUrl(video.id, at)}
          title={`${event.name} livestream`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      ) : null}

      {editing ? (
        editor
      ) : video?.id ? (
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
      ) : watchUrl ? (
        <div className="matchstream__actions">
          <a
            className="button button--small button--ghost"
            href={watchUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            Watch the stream
          </a>
        </div>
      ) : null}
    </section>
  );
}
