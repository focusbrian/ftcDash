import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gql } from './client';
import { firstEventData, firstEvents } from './first';
import { toaEventData, toaEvents } from './orangeAlliance';
import { loadEvent, loadEventList } from './eventSource';
import type { EventData, EventSummary } from '../types';

vi.mock('./client', () => ({ gql: vi.fn() }));
vi.mock('./first', () => ({ firstEvents: vi.fn(), firstEventData: vi.fn() }));
vi.mock('./orangeAlliance', () => ({ toaEvents: vi.fn(), toaEventData: vi.fn() }));

const summary: EventSummary = {
  code: 'USMIRHQ', name: 'Rochester', start: '2026-11-13', end: '2026-11-14', type: 'Qualifier', hasMatches: true,
};
const event: EventData = {
  season: 2026, ...summary, timezone: '', address: null, website: null, liveStreamUrl: null,
  fieldCount: 2, regionCode: null, location: { venue: null, city: '', state: '', country: '' },
  teams: new Map(), matches: [],
};
const fallback = <T>(data: T, stale = false) => ({ data, stale, updatedAt: '2026-11-14T00:00:00Z' });

beforeEach(() => vi.resetAllMocks());

describe('event source selection', () => {
  it('tries providers in order in automatic mode and reports stale Orange Alliance data', async () => {
    vi.mocked(firstEvents).mockRejectedValue(new Error('FIRST unavailable'));
    vi.mocked(toaEvents).mockResolvedValue(fallback([summary], true));
    const result = await loadEventList(2026, 'auto', new AbortController().signal);
    expect(result.data).toEqual([summary]);
    expect(result.source).toContain('Orange Alliance (stale cache)');
    expect(vi.mocked(firstEvents).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(toaEvents).mock.invocationCallOrder[0]!);
    expect(gql).not.toHaveBeenCalled();
  });

  it('uses FTC Scout only after both other sources fail', async () => {
    vi.mocked(firstEvents).mockRejectedValue(new Error('FIRST unavailable'));
    vi.mocked(toaEvents).mockRejectedValue(new Error('TOA unavailable'));
    vi.mocked(gql).mockResolvedValue({ eventsSearch: [summary] });
    expect((await loadEventList(2026, 'auto', new AbortController().signal)).data).toEqual([{ ...summary, region: null }]);
    expect(vi.mocked(toaEvents).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(gql).mock.invocationCallOrder[0]!);
  });

  it('uses FTC Scout only after both other sources fail', async () => {
    vi.mocked(toaEvents).mockRejectedValue(new Error('TOA unavailable'));
    vi.mocked(firstEvents).mockRejectedValue(new Error('FIRST unavailable'));
    vi.mocked(gql).mockResolvedValue({ eventsSearch: [summary] });
    expect((await loadEventList(2026, 'auto', new AbortController().signal)).data).toEqual([{ ...summary, region: null }]);
    expect(vi.mocked(firstEvents).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(gql).mock.invocationCallOrder[0]!);
  });

  it('tests FIRST without calling other providers for events or lists', async () => {
    vi.mocked(firstEvents).mockResolvedValue(fallback([summary]));
    vi.mocked(firstEventData).mockResolvedValue(fallback(event));
    const signal = new AbortController().signal;
    expect((await loadEventList(2026, 'first', signal)).data).toEqual([summary]);
    expect((await loadEvent(2026, summary.code, 'first', signal)).data).toBe(event);
    expect(gql).not.toHaveBeenCalled();
    expect(toaEvents).not.toHaveBeenCalled();
    expect(toaEventData).not.toHaveBeenCalled();
  });

  it('does not hide a selected provider failure by falling back', async () => {
    vi.mocked(toaEventData).mockRejectedValue(new Error('HTTP 503'));
    await expect(loadEvent(2026, summary.code, 'orangeAlliance', new AbortController().signal))
      .rejects.toThrow('Orange Alliance: HTTP 503');
    expect(gql).not.toHaveBeenCalled();
    expect(firstEventData).not.toHaveBeenCalled();
    vi.mocked(gql).mockResolvedValue({ eventByCode: null });
    await expect(loadEvent(2026, summary.code, 'ftcScout', new AbortController().signal))
      .rejects.toThrow('FTC Scout: No event');
    expect(toaEventData).toHaveBeenCalledTimes(1);
    expect(firstEventData).not.toHaveBeenCalled();
  });

  it('does not try another provider after cancellation', async () => {
    const controller = new AbortController();
    vi.mocked(firstEvents).mockImplementation(async () => {
      controller.abort();
      throw new DOMException('Aborted', 'AbortError');
    });
    await expect(loadEventList(2026, 'auto', controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(toaEvents).not.toHaveBeenCalled();
    expect(gql).not.toHaveBeenCalled();
  });
});
