import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gql } from './client';
import { firstEventData, firstTeamEvents } from './first';
import { toaEventData, toaTeamEvents } from './orangeAlliance';
import { loadPriorEventOpr, loadSeasonOpr } from './seasonOpr';
import type { EventData, EventSummary, TeamStrength } from '../types';

vi.mock('./client', () => ({ gql: vi.fn() }));
vi.mock('./first', () => ({ firstEvents: vi.fn(), firstEventData: vi.fn(), firstTeamEvents: vi.fn() }));
vi.mock('./orangeAlliance', () => ({ toaEvents: vi.fn(), toaEventData: vi.fn(), toaTeamEvents: vi.fn() }));
const response = <T>(data: T) => ({ data, stale: false, updatedAt: '2025-01-01T00:00:00Z' });
const event = (code: string, start: string, end = start): EventSummary =>
  ({ code, name: code, start, end, type: 'Qualifier', hasMatches: true });
const team = (number: number, hasOpr = true): TeamStrength => ({
  teamNumber: number, name: '', schoolName: '', rank: null, rp: null, matchesPlayed: 3,
  oprAuto: 10, oprTeleop: 20, sigma: 0, hasOpr,
});
const data = (teams: TeamStrength[]): EventData => ({
  season: 2025, code: 'OLD', name: 'Old', start: '2025-01-01', end: '2025-01-01',
  type: 'Qualifier', timezone: '', address: null, website: null, liveStreamUrl: null,
  fieldCount: null, regionCode: null, location: { venue: null, city: '', state: '', country: '' },
  teams: new Map(teams.map((item) => [item.teamNumber, item])), matches: [],
});

beforeEach(() => vi.resetAllMocks());

describe('provider-aware season OPR', () => {
  it('only uses completed earlier events and skips the previous season when unnecessary', async () => {
    vi.mocked(firstTeamEvents).mockImplementation(async (season) => response(season === 2025
      ? [event('OLD', '2025-01-01'), event('OVERLAP', '2025-02-01', '2025-02-03'), event('FUTURE', '2025-03-01')]
      : [event('PREV', '2024-12-01')]));
    vi.mocked(firstEventData).mockResolvedValue(response(data([team(401)])));
    const points = await loadSeasonOpr(2025, 401, undefined, 'auto', '2025-02-02');
    expect(points.map((point) => point.code)).toEqual(['OLD']);
    expect(points.at(-1)).toMatchObject({ kind: 'recorded', auto: 10, teleop: 20 });
    expect(firstEventData).not.toHaveBeenCalledWith(2025, 'OVERLAP', expect.anything());
    expect(firstTeamEvents).not.toHaveBeenCalledWith(2024, 401, expect.anything());
    expect(toaTeamEvents).not.toHaveBeenCalled();
    expect(gql).not.toHaveBeenCalled();
  });

  it('returns a previous-season estimate when there are no earlier current-season events', async () => {
    vi.mocked(toaTeamEvents).mockImplementation(async (season) =>
      response(season === 2024 ? [event('ANCHOR', '2024-12-01')] : []));
    vi.mocked(toaEventData).mockResolvedValue(response(data([team(402)])));
    expect(await loadSeasonOpr(2025, 402, undefined, 'orangeAlliance', '2025-01-01'))
      .toMatchObject([{ kind: 'prior', code: 'ANCHOR', total: 30 }]);
  });

  it('tries Orange Alliance when FIRST has no scored OPR, without inventing a split', async () => {
    vi.mocked(firstTeamEvents).mockImplementation(async (season) => response(season === 2025 ? [event('NO', '2025-01-01')] : []));
    vi.mocked(firstEventData).mockResolvedValue(response(data([team(403, false)])));
    vi.mocked(toaTeamEvents).mockImplementation(async (season) => response(season === 2025 ? [event('YES', '2025-01-01')] : []));
    vi.mocked(toaEventData).mockResolvedValue(response(data([team(403)])));
    expect(await loadSeasonOpr(2025, 403)).toMatchObject([{ kind: 'recorded', code: 'YES', total: 30 }]);
    expect(gql).not.toHaveBeenCalled();
  });

  it('keeps direct selection isolated and reports errors', async () => {
    vi.mocked(toaTeamEvents).mockRejectedValue(new Error('offline'));
    await expect(loadSeasonOpr(2025, 404, undefined, 'orangeAlliance')).rejects.toThrow('Orange Alliance: offline');
    expect(firstTeamEvents).not.toHaveBeenCalled();
    expect(gql).not.toHaveBeenCalled();
  });

  it('reports incomplete fallback searches rather than claiming no OPR exists', async () => {
    vi.mocked(toaTeamEvents).mockResolvedValue(response([]));
    vi.mocked(firstTeamEvents).mockRejectedValue(new Error('FIRST offline'));
    vi.mocked(gql).mockResolvedValue({ teamByNumber: null });
    await expect(loadSeasonOpr(2025, 407)).rejects.toThrow('FIRST: FIRST offline');
  });

  it('does not continue to another provider after cancellation', async () => {
    const controller = new AbortController();
    vi.mocked(firstTeamEvents).mockImplementation(async () => {
      controller.abort();
      throw new DOMException('Aborted', 'AbortError');
    });
    await expect(loadSeasonOpr(2025, 408, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(toaTeamEvents).not.toHaveBeenCalled();
    expect(gql).not.toHaveBeenCalled();
  });

  it('rejects events with unknown end dates instead of using them as prior estimates', async () => {
    vi.mocked(toaTeamEvents).mockResolvedValue(response([event('UNKNOWN', '2025-01-01', 'bad-date')]));
    await expect(loadSeasonOpr(2025, 409, undefined, 'orangeAlliance', '2025-02-01'))
      .rejects.toThrow('without a valid end date');
    expect(toaEventData).not.toHaveBeenCalled();
  });

  it('shares event requests across teams without cancelling another consumer', async () => {
    vi.mocked(toaTeamEvents).mockImplementation(async (season) => response(season === 2025 ? [event('SHARED', '2025-01-01')] : []));
    let finish!: (value: ReturnType<typeof response<EventData>>) => void;
    vi.mocked(toaEventData).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const controller = new AbortController();
    const first = loadSeasonOpr(2025, 405, controller.signal, 'orangeAlliance');
    const second = loadSeasonOpr(2025, 406, undefined, 'orangeAlliance');
    await vi.waitFor(() => expect(toaEventData).toHaveBeenCalledTimes(1));
    controller.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    finish(response(data([team(405), team(406)])));
    expect(await second).toMatchObject([{ code: 'SHARED', kind: 'recorded' }]);
    expect(toaEventData).toHaveBeenCalledTimes(1);
    await loadSeasonOpr(2025, 406, undefined, 'orangeAlliance');
    expect(toaTeamEvents).toHaveBeenCalledTimes(4);
  });
});

describe('prior-event OPR for a whole event', () => {
  const signal = () => new AbortController().signal;

  it('takes each team’s own latest prior event, not just the newest events overall', async () => {
    vi.mocked(toaTeamEvents).mockImplementation(async (season) => response(season === 2026
      ? [event('LATE', '2026-11-13'), event('CURRENT', '2026-12-04'), event('EARLY', '2026-10-02')]
      : []));
    vi.mocked(toaEventData).mockImplementation(async (_season, code) =>
      response(data(code === 'EARLY' ? [team(2)] : [team(1)])));
    const result = await loadPriorEventOpr(2026, [1, 2], '2026-12-04', signal(), 'orangeAlliance');
    expect([...result.values.keys()].sort()).toEqual([1, 2]);
    expect(result.values.get(1)).toMatchObject({ eventName: 'LATE', total: 30, eventSeason: 2026 });
    expect(result.values.get(2)).toMatchObject({ eventName: 'EARLY' });
    expect(toaEventData).not.toHaveBeenCalledWith(2026, 'CURRENT', expect.anything());
    expect(result.failed).toBe(0);
  });

  it('never uses an event that has not finished before the selected one starts', async () => {
    vi.mocked(toaTeamEvents).mockResolvedValue(response([event('OVERLAP', '2026-11-20', '2026-12-04')]));
    vi.mocked(toaEventData).mockResolvedValue(response(data([team(4)])));
    expect((await loadPriorEventOpr(2026, [4], '2026-12-04', signal(), 'orangeAlliance')).values.size).toBe(0);
    expect(toaEventData).not.toHaveBeenCalled();
  });

  it('falls back to the previous season when this one has no OPR yet', async () => {
    vi.mocked(toaTeamEvents).mockImplementation(async (season) =>
      response(season === 2026 ? [event('NONE', '2026-11-01')] : [event('PREV', '2025-12-01')]));
    vi.mocked(toaEventData).mockImplementation(async (season) =>
      response(data([season === 2026 ? team(6, false) : team(6)])));
    const result = await loadPriorEventOpr(2026, [6], '2026-12-04', signal(), 'orangeAlliance');
    expect(result.values.get(6)).toMatchObject({ eventSeason: 2025, eventName: 'PREV', total: 30 });
  });

  it('reports each team as it resolves so the board can fill in', async () => {
    vi.mocked(toaTeamEvents).mockResolvedValue(response([event('EARLY', '2026-10-02')]));
    vi.mocked(toaEventData).mockResolvedValue(response(data([team(11), team(12)])));
    const seen: number[] = [];
    await loadPriorEventOpr(2026, [11, 12], '2026-12-04', signal(), 'orangeAlliance', (values) => {
      seen.push(values.size);
    });
    expect(seen).toEqual([1, 2]);
  });

  it('counts teams it could not resolve only when a provider actually failed', async () => {
    vi.mocked(toaTeamEvents).mockRejectedValue(new Error('HTTP 429'));
    const result = await loadPriorEventOpr(2026, [8, 9], '2026-12-04', signal(), 'auto');
    expect(result.values.size).toBe(0);
    expect(result.failed).toBe(2);
  });

  it('keeps a directly selected provider isolated', async () => {
    vi.mocked(toaTeamEvents).mockRejectedValue(new Error('HTTP 429'));
    await expect(loadPriorEventOpr(2026, [10], '2026-12-04', signal(), 'orangeAlliance'))
      .rejects.toThrow('Orange Alliance: HTTP 429');
    expect(firstTeamEvents).not.toHaveBeenCalled();
    expect(gql).not.toHaveBeenCalled();
  });

  it('takes the latest event from a provider that lists a season out of order', async () => {
    // FTC Scout's events list is not sorted, which is exactly how a stale OPR used to win.
    vi.mocked(gql).mockResolvedValue({
      teamByNumber: {
        number: 12,
        events: [
          { event: event('EARLY', '2026-10-09'), stats: { opr: { autoPoints: 10, dcPoints: 40, totalPoints: 50, totalPointsNp: 50 } } },
          { event: event('CURRENT', '2026-12-11'), stats: null },
          { event: event('LATE', '2026-11-20'), stats: { opr: { autoPoints: 12, dcPoints: 60, totalPoints: 72, totalPointsNp: 72 } } },
        ],
      },
    } as never);

    const result = await loadPriorEventOpr(2026, [12], '2026-12-11', signal(), 'ftcScout');
    expect(result.values.get(12)).toMatchObject({ eventName: 'LATE', total: 72, auto: 12, teleop: 60 });
  });
});