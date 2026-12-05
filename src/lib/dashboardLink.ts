import { buildHash } from './route';

export function dashboardLink(
  base: string,
  season: number,
  code: string,
  returnAddress: string,
  returnLabel: string,
): string {
  const target = new URL(returnAddress.trim());
  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new Error('Enter an absolute HTTP or HTTPS return address.');
  }

  const url = new URL(base);
  url.search = '';
  url.searchParams.set('back', target.href);
  if (returnLabel.trim()) url.searchParams.set('backLabel', returnLabel.trim());
  url.hash = buildHash({ view: 'dashboard', season, code, matchId: null, teamNumber: null });
  return url.href;
}
