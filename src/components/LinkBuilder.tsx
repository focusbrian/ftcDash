import { useState } from 'react';
import { dashboardLink } from '../lib/dashboardLink';
import { MAX_BACK_LABEL } from '../lib/backLink';
import type { EventSummary } from '../types';
import { EventPicker } from './EventPicker';

interface Props {
  season: number;
  seasons: number[];
  onSeasonChange: (season: number) => void;
  events: EventSummary[];
  loading: boolean;
  error: string | null;
  source?: string | null;
}

export function LinkBuilder({ season, seasons, onSeasonChange, events, loading, error, source }: Props) {
  const [code, setCode] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [copyStatus, setCopyStatus] = useState('');

  let link = '';
  let addressError = '';
  if (address.trim()) {
    try {
      link = dashboardLink(window.location.href, season, code ?? '', address, label);
    } catch {
      addressError = 'Enter a complete HTTP or HTTPS address, such as https://example.com/.';
    }
  }
  if (!code) link = '';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopyStatus('Link copied.');
    } catch {
      setCopyStatus('Could not copy automatically. Select and copy the link below.');
    }
  };

  return (
    <main className="config link-builder">
      <div className="config__inner">
        <header className="config__head">
          <div>
            <h1>Event link builder</h1>
            <p className="config__intro">
              Create a link to an event with a button back to your site.
            </p>
          </div>
          <a className="button button--ghost" href="#/">← Back to events</a>
        </header>

        <section className="config__panel link-builder__form" aria-label="Build an event link">
          <EventPicker
            season={season}
            seasons={seasons}
            onSeasonChange={(value) => {
              setCode(null);
              setCopyStatus('');
              onSeasonChange(value);
            }}
            events={events}
            loading={loading}
            error={error}
            selectedCode={code}
            onSelect={(value) => {
              setCode(value);
              setCopyStatus('');
            }}
          />
          {source ? <p className="config__hint" role="status">Event list: {source}</p> : null}
          <label className="field">
            <span className="field__label">Return address</span>
            <input
              className="field__control"
              type="url"
              value={address}
              placeholder="https://example.com/"
              aria-invalid={Boolean(addressError)}
              aria-describedby={addressError ? 'link-builder-error' : undefined}
              onChange={(event) => {
                setAddress(event.target.value);
                setCopyStatus('');
              }}
            />
          </label>
          {addressError ? <p className="config__error" id="link-builder-error">{addressError}</p> : null}
          <label className="field">
            <span className="field__label">Return button title (optional)</span>
            <input
              className="field__control"
              type="text"
              value={label}
              maxLength={MAX_BACK_LABEL}
              placeholder="Back"
              onChange={(event) => {
                setLabel(event.target.value);
                setCopyStatus('');
              }}
            />
          </label>
          {link ? (
            <div className="link-builder__result">
              <label className="field">
                <span className="field__label">Your event link</span>
                <input className="field__control" readOnly value={link} onFocus={(event) => event.target.select()} />
              </label>
              <button className="button" type="button" onClick={copyLink}>Copy link</button>
            </div>
          ) : (
            <p className="config__hint">Choose an event and enter a return address to create your link.</p>
          )}
          <p className="config__note" role="status">{copyStatus}</p>
        </section>
      </div>
    </main>
  );
}
