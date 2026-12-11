import { afterEach, describe, expect, it, vi } from 'vitest';
import { gql } from './client';
import { firstTeamSeason } from './first';
import { toaTeamSeason } from './orangeAlliance';
import { lookUpTeam, lookUpTeamEvents } from './teamLookup';
import type { FirstTeamSeason } from './first';
import type { ToaTeamSeason } from './orangeAlliance';
import type { FallbackData } from './orangeAlliance';
import type { EventSummary } from '../types';

vi.mock('./client', () => ({ gql: vi.fn() }));
vi.mock('./first', () => ({
  firstTeamSeason: vi.fn(), firstEvents: vi.fn(), firstEventData: vi.fn(),
}));
vi.mock('./orangeAlliance', () => ({
  toaTeamSeason: vi.fn(), toaEvents: vi.fn(), toaEventData: vi.fn(),
}));

afterEach(() => vi.clearAllMocks());

const signal = () => new AbortController().signal;

const wrap = <T>(data: T): FallbackData<T> => ({ data, updatedAt: '2026-01-01T00:00:00Z', stale: false });

const firstResponse = (data: Partial<FirstTeamSeason> = {}): FallbackData<FirstTeamSeason> =>
  wrap({ team: null, events: [], ...data });

const toaResponse = (data: Partial<ToaTeamSeason> = {}): FallbackData<ToaTeamSeason> =>
  wrap({ team: null, events: [], ...data });

const summary = (code: string): EventSummary => ({
  code, name: code, start: '2026-11-13', end: '2026-11-14', type: 'Qualifier', hasMatches: null,
});

const frost = { number: 10136, name: 'Frost RoboFalcons', schoolName: 'Frost Middle School' };
const toaFrost = { teamNumber: 10136, name: 'Frost RoboFalcons', schoolName: null };

describe('team lookup', () => {
  it('answers from FIRST without asking the other providers', async () => {
    vi.mocked(firstTeamSeason).mockResolvedValue(firstResponse({ team: frost }));
    await expect(lookUpTeam(10136, signal())).resolves.toEqual({
      name: 'Frost RoboFalcons',
      schoolName: 'Frost Middle School',
    });
    expect(vi.mocked(firstTeamSeason).mock.calls[0]![1]).toBe(10136);
    expect(toaTeamSeason).not.toHaveBeenCalled();
    expect(gql).not.toHaveBeenCalled();
  });

  it('falls back to Orange Alliance when FIRST is unavailable', async () => {
    vi.mocked(firstTeamSeason).mockRejectedValue(new Error('FIRST fallback returned HTTP 503.'));
    vi.mocked(toaTeamSeason).mockResolvedValue(toaResponse({ team: toaFrost }));
    await expect(lookUpTeam(10136, signal())).resolves.toEqual({
      name: 'Frost RoboFalcons',
      schoolName: null,
    });
    expect(gql).not.toHaveBeenCalled();
  });

  it('falls back to FTC Scout when neither provider has a record', async () => {
    vi.mocked(toaTeamSeason).mockResolvedValue(toaResponse());
    vi.mocked(firstTeamSeason).mockResolvedValue(firstResponse());
    vi.mocked(gql).mockResolvedValue({
      teamByNumber: { number: 10136, name: 'Frost RoboFalcons (FTC Scout)', schoolName: '' },
    } as never);
    await expect(lookUpTeam(10136, signal())).resolves.toEqual({
      name: 'Frost RoboFalcons (FTC Scout)',
      schoolName: '',
    });
  });

  it('uses only the chosen source when one is pinned', async () => {
    vi.mocked(firstTeamSeason).mockResolvedValue(firstResponse({ team: frost }));
    await expect(lookUpTeam(10136, signal(), 'first')).resolves.toMatchObject({ name: 'Frost RoboFalcons' });
    expect(toaTeamSeason).not.toHaveBeenCalled();
    vi.mocked(firstTeamSeason).mockRejectedValue(new Error('FIRST fallback returned HTTP 503.'));
    await expect(lookUpTeam(10136, signal(), 'first')).rejects.toThrow('FIRST: FIRST fallback returned HTTP 503.');
    expect(gql).not.toHaveBeenCalled();
  });

  it('stops on an abort instead of falling back', async () => {
    const controller = new AbortController();
    vi.mocked(firstTeamSeason).mockRejectedValue(new DOMException('aborted', 'AbortError'));
    controller.abort();
    await expect(lookUpTeam(10136, controller.signal)).rejects.toThrow('aborted');
    expect(toaTeamSeason).not.toHaveBeenCalled();
    expect(gql).not.toHaveBeenCalled();
  });
});

describe('team event lookup', () => {
  it('answers with the team name and its events from FIRST', async () => {
    vi.mocked(firstTeamSeason).mockResolvedValue(
      firstResponse({ team: frost, events: [summary('USMIRHQ'), summary('USMIWAQ')] }),
    );
    await expect(lookUpTeamEvents(2026, 10136, signal())).resolves.toEqual({
      name: 'Frost RoboFalcons',
      codes: ['USMIRHQ', 'USMIWAQ'],
    });
    expect(vi.mocked(firstTeamSeason).mock.calls[0]![0]).toBe(2026);
    expect(toaTeamSeason).not.toHaveBeenCalled();
    expect(gql).not.toHaveBeenCalled();
  });

  it('falls back through Orange Alliance to FTC Scout', async () => {
    vi.mocked(firstTeamSeason).mockResolvedValue(firstResponse());
    vi.mocked(toaTeamSeason).mockResolvedValue(toaResponse());
    vi.mocked(gql).mockResolvedValue({
      teamByNumber: { number: 10136, name: 'Frost RoboFalcons', events: [{ event: { code: 'USMISOQ' } }] },
    } as never);
    await expect(lookUpTeamEvents(2026, 10136, signal())).resolves.toEqual({
      name: 'Frost RoboFalcons',
      codes: ['USMISOQ'],
    });
  });

  it('keeps the events of a team Orange Alliance knows without a record row', async () => {
    vi.mocked(firstTeamSeason).mockResolvedValue(firstResponse());
    vi.mocked(toaTeamSeason).mockResolvedValue(toaResponse({ events: [summary('USMIFLQ')] }));
    await expect(lookUpTeamEvents(2026, 10136, signal())).resolves.toEqual({
      name: null,
      codes: ['USMIFLQ'],
    });
    expect(gql).not.toHaveBeenCalled();
  });

  it('reports an unknown team when every source answers but none knows it', async () => {
    vi.mocked(toaTeamSeason).mockResolvedValue(toaResponse());
    vi.mocked(firstTeamSeason).mockResolvedValue(firstResponse());
    vi.mocked(gql).mockResolvedValue({ teamByNumber: null } as never);
    await expect(lookUpTeamEvents(2026, 10136, signal())).resolves.toEqual({ name: null, codes: [] });
  });

  it('surfaces a provider failure rather than claiming the team played nothing', async () => {
    vi.mocked(toaTeamSeason).mockRejectedValue(new Error('Orange Alliance fallback returned HTTP 503.'));
    vi.mocked(firstTeamSeason).mockRejectedValue(new Error('FIRST fallback is unavailable.'));
    vi.mocked(gql).mockRejectedValue(new Error('FTC Scout did not respond.'));
    await expect(lookUpTeamEvents(2026, 10136, signal())).rejects.toThrow('FTC Scout did not respond');
  });
});
