import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { Sparkline } from './Sparkline';
import { OprHighlights } from './OprHighlights';

describe('Sparkline', () => {
  it('marks each known point and draws solid lines into recorded or completed events', () => {
    const markup = renderToStaticMarkup(
      createElement(Sparkline, { title: 'OPR', caption: '', series: [{
        label: 'Total',
        color: 'gold',
        points: [
          { value: 10, baseline: true },
          { value: 20 },
          { value: 20, estimated: true, completed: true },
          { value: 20, estimated: true, completed: false },
          { value: 30 },
        ],
      }] }),
    );
    expect(markup.match(/class="spark__dot(?: spark__dot--open)?"/g)).toHaveLength(5);
    expect(markup.match(/class="spark__line"/g)).toHaveLength(3);
    expect(markup.match(/class="spark__line spark__line--ghost"/g)).toHaveLength(1);
  });

  describe('OprHighlights', () => {
    it('renders the latest and highest published values with their event names', () => {
      const markup = renderToStaticMarkup(createElement(OprHighlights, {
        history: {
          status: 'ready',
          points: [
            { kind: 'recorded', season: 2026, code: 'A', name: 'First Event', start: '2026-11-01', end: '2026-11-01', auto: 10, teleop: 20, total: 30 },
            { kind: 'recorded', season: 2026, code: 'B', name: 'Latest Event', start: '2026-12-01', end: '2026-12-01', auto: 5, teleop: 10, total: 15 },
            { kind: 'estimate', season: 2026, code: 'C', name: 'Future Event', start: '2027-01-01', end: '2027-01-01', auto: 5, teleop: 10, total: 15 },
          ],
        },
      }));
      expect(markup).toContain('Current OPR');
      expect(markup).toContain('Highest season OPR');
      expect(markup).toContain('<strong>15</strong><span>Latest Event</span>');
      expect(markup).toContain('<strong>30</strong><span>First Event</span>');
      expect(markup).not.toContain('Future Event');
    });
  });

  it('marks an event with no known OPR without drawing a false value or connecting across it', () => {
    const markup = renderToStaticMarkup(
      createElement(Sparkline, { title: 'OPR', caption: '', series: ['Auton', 'Teleop', 'Total'].map((label) => ({
        label,
        color: 'gold',
        points: [{ value: null }, { value: 20 }],
      })) }),
    );
    expect(markup.match(/spark__dot--unavailable/g)).toHaveLength(1);
    expect(markup.match(/class="spark__dot"/g)).toHaveLength(3);
    expect(markup).not.toContain('class="spark__line"');
  });
});
