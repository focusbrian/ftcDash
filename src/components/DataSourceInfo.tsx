import { useEffect, useId, useRef, useState } from 'react';
import { InfoIcon } from './InfoIcon';
import { API_SOURCE_LABELS, type ApiSource } from '../lib/settings';

interface Props {
  /** Where the event list, teams and matches came from, with the cache timestamp. */
  eventSource: string | null;
  /** Where the season's event list came from. */
  eventListSource: string | null;
  /** Teams whose prior-event OPR could not be loaded. */
  oprFailures: number;
  /** How the shared logo and robot library resolved, or null before the first answer. */
  imageLibrary: string | null;
  /** True when the shared library never arrived, which leaves every logo on its placeholder. */
  imageLibraryFailed: boolean;
  mode: ApiSource;
  /** The event's code, dates and place, shown as the panel's footer. */
  eventDetail: string | null;
}

/**
 * The provenance that used to sit as text under the event name: which provider answered, how fresh
 * the cache is, and whether anything failed. Kept behind an icon so the schedule column stays clean.
 */
export function DataSourceInfo({
  eventSource,
  eventListSource,
  oprFailures,
  imageLibrary,
  imageLibraryFailed,
  mode,
  eventDetail,
}: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // A stale cache or a failed lookup is worth noticing without opening the panel.
  const attention =
    oprFailures > 0 ||
    imageLibraryFailed ||
    [eventSource, eventListSource].some((source) => source?.includes('stale'));

  return (
    <div className="settings-wrap" ref={wrapRef}>
      <button
        type="button"
        className="iconbutton schedule__info"
        aria-label="Loaded data and sources"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={panelId}
        title="Loaded data and sources"
        data-attention={attention ? 'true' : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <InfoIcon size={15} />
      </button>

      {open ? (
        <div className="settings schedule__info-panel" id={panelId} role="dialog" aria-label="Loaded data and sources">
          <p className="settings__title">Loaded data</p>
          <dl className="schedule__info-rows">
            <div>
              <dt>Event data</dt>
              <dd>{eventSource ?? 'Not loaded yet'}</dd>
            </div>
            <div>
              <dt>Event list</dt>
              <dd>{eventListSource ?? 'Not loaded yet'}</dd>
            </div>
            <div>
              <dt>Prior-event OPR</dt>
              <dd>
                {oprFailures > 0
                  ? `Could not be loaded for ${oprFailures} team${oprFailures === 1 ? '' : 's'}`
                  : 'Complete'}
              </dd>
            </div>
            <div>
              <dt>Team images</dt>
              <dd>{imageLibrary ?? 'Not loaded yet'}</dd>
            </div>
          </dl>
          {eventDetail ? <p className="schedule__info-event">{eventDetail}</p> : null}
          <p className="settings__hint">
            {mode === 'auto'
              ? `Automatic: ${API_SOURCE_LABELS.orangeAlliance}, then ${API_SOURCE_LABELS.first}, then ${API_SOURCE_LABELS.ftcScout}.`
              : `${API_SOURCE_LABELS[mode]} only — failures are reported instead of falling back.`}
          </p>
        </div>
      ) : null}
    </div>
  );
}
