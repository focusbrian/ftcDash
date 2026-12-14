import { describe, expect, it } from 'vitest';
import { eventDay } from './format';

describe('eventDay', () => {
  it('gives the date where the event is, not the UTC date', () => {
    // 02:30 UTC on the 8th is still the evening of the 7th in Michigan — the second day of an event
    // starts when the local clock says so.
    expect(eventDay('2026-11-08T02:30:00Z', 'America/New_York')).toBe('2026-11-07');
    expect(eventDay('2026-11-07T16:01:58.914Z', 'America/New_York')).toBe('2026-11-07');
    expect(eventDay('2026-11-08T14:05:00Z', 'America/New_York')).toBe('2026-11-08');
  });

  it('has nothing to say about an instant it cannot read', () => {
    expect(eventDay(null, 'America/New_York')).toBeNull();
    expect(eventDay('not a time', 'America/New_York')).toBeNull();
    // An unknown zone falls back to the browser's own rather than throwing.
    expect(eventDay('2026-11-07T16:01:58Z', 'Mars/Olympus')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
