import { describe, expect, it } from 'vitest';
import { backLinkFrom } from './backLink';
import { dashboardLink } from './dashboardLink';
import { parseRoute } from './route';

describe('dashboardLink', () => {
  it('creates an event link with an encoded return address and label', () => {
    const result = new URL(dashboardLink(
      'https://ftcdash.com/?back=old#/link-builder',
      2026,
      'USMIWAQ',
      'https://example.com/lab?a=1&b=2#robot',
      'Robot Lab',
    ));
    expect(result.hash).toBe('#/2026/USMIWAQ');
    expect(parseRoute(result.hash)).toMatchObject({ season: 2026, code: 'USMIWAQ' });
    expect(backLinkFrom(result.search)).toEqual({
      href: 'https://example.com/lab?a=1&b=2#robot',
      label: 'Robot Lab',
    });
  });

  it('keeps the installation path and defaults an empty title to Back', () => {
    const result = new URL(dashboardLink(
      'https://example.com/ftcDash/#/link-builder',
      2025,
      'USCMP',
      'https://example.org/',
      '  ',
    ));
    expect(result.pathname).toBe('/ftcDash/');
    expect(backLinkFrom(result.search)?.label).toBe('Back');
  });

  it('rejects invalid and non-HTTP return addresses', () => {
    for (const address of ['', '/relative', 'javascript:alert(1)', 'mailto:test@example.com']) {
      expect(() => dashboardLink('https://ftcdash.com/', 2026, 'USCMP', address, '')).toThrow();
    }
  });
});
