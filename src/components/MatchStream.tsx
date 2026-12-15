import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { eventStreams } from '../api/stream';
import { sharedPinsFor } from '../api/streams';
import { eventDay, fmtDate, matchShortLabel } from '../lib/format';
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
  loadManualStreams,
  manualStreamOffset,
  pinForDay,
  saveManualStreams,
  withPin,
  withoutPin,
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
 * for the events that publish none and for the broadcasts whose own start does not line up. Those
 * are kept per day, because a two-day event is usually two broadcasts and the event's own stream
 * URL only ever names one of them.
 */
export function MatchStream({ event, match }: Props) {
  const liveStreamUrl = event.liveStreamUrl;
  const [pins, setPins] = useState<ManualStream[]>(() =>
    loadManualStreams(event.season, event.code, event.timezone),
  );
  const [sharedPins, setSharedPins] = useState<ManualStream[]>([]);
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

  // The streams the site admin pinned to this event: everyone sees them, and a pin made in this
  // browser for the same day takes precedence (it is the more specific instruction).
  useEffect(() => {
    let alive = true;
    sharedPinsFor(event.season, event.code).then((found) => {
      if (alive) setSharedPins(found);
    });
    return () => {
      alive = false;
    };
  }, [event.season, event.code]);

  const direct = useMemo(() => (liveStreamUrl ? youtubeId(liveStreamUrl) : null), [liveStreamUrl]);

  // The day the match was played on where the event is: the unit a stream is pinned by.
  const day = eventDay(match.actualStartTime ?? match.scheduledStartTime, event.timezone);
  const local = pinForDay(pins, day);
  const manual = local ?? pinForDay(sharedPins, day);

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
  // A published stream that cannot place this match and did not even start on this day is another
  // day's broadcast — a two-day event is usually two videos, and the event publishes one URL — so it
  // is not this match's stream: the card offers to take one for the day instead.
  const autoCovers =
    pick !== null ||
    autoVideo?.startAt == null ||
    day === null ||
    eventDay(autoVideo.startAt, event.timezone) === day;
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

  const video = manual ? manualVideo : autoCovers ? autoVideo : null;
  const offset = manual
    ? manualStreamOffset(manual, match.actualStartTime)
    : autoCovers
      ? (pick?.offsetSeconds ?? null)
      : null;
  const watchUrl = manual ? manual.url : autoCovers ? liveStreamUrl : null;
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
      // The match's own day where the event is: a pin is the stream for that day.
      day: eventDay(match.actualStartTime, event.timezone) ?? '',
    };
    const next = withPin(pins, saved);
    saveManualStreams(event.season, event.code, next);
    setPins(next);
    setEditing(false);
    setError(null);
  };

  const removeManual = () => {
    if (!local) return;
    const next = withoutPin(pins, local.day);
    saveManualStreams(event.season, event.code, next);
    setPins(next);
    setEditing(false);
    setError(null);
  };

  const bar = (
    <div className="matchstream__bar">
      <p className="matchstream__kicker">Event livestream</p>
      {manual ? (
        <span className="matchstream__manual">{local ? 'Manual' : 'Shared'}</span>
      ) : null}
      {!manual && video?.liveNow ? <span className="matchstream__live">Live now</span> : null}
      {video?.label ? <span className="matchstream__name">{video.label}</span> : null}
      {manual ? <span className="matchstream__name">{fmtDate(manual.day)}</span> : null}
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
        {local ? (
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
          Where this match is in the video (h:mm:ss). It is kept for this day of the event — the other
          matches that day are worked out from it, and another day gets a link of its own.
          {day !== null ? ` This is ${fmtDate(day)}.` : ''}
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
