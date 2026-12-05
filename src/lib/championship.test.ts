import { describe, expect, it } from 'vitest';
import { championshipTitle } from './championship';

const event = (name: string) => ({ code: 'X', name, start: '2026-12-10' });

describe('championshipTitle', () => {
  it('names every list the team appears on', () => {
    expect(championshipTitle([])).toBe('');
    expect(championshipTitle([event('Michigan - FiM Championship NW')]))
      .toBe('On the Michigan - FiM Championship NW team list');
    expect(championshipTitle([event('A Championship'), event('B Championship')]))
      .toBe('On the A Championship and B Championship team lists');
  });
});
