/**
 * Where the PHP half of the site lives. On ftcdash.com the app is a neighbour of `/scouting/` and
 * `/scoring/`; on GitHub Pages (and in dev) the canonical site is the one place that has PHP.
 */
const FALLBACK_ORIGIN = 'https://ftcdash.com';

export function phpOrigin(): string {
  const configured = (import.meta.env?.VITE_PHP_ORIGIN as string | undefined)
    ?? (import.meta.env?.VITE_SCOUTING_ORIGIN as string | undefined);
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window === 'undefined') return FALLBACK_ORIGIN;
  return /(^|\.)ftcdash\.com$/i.test(window.location.hostname) ? '' : FALLBACK_ORIGIN;
}
