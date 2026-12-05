import type { FirstChampionship } from '../api/first';

/** The tooltip and accessible name: which lists the team appears on, named in full. */
export function championshipTitle(championships: readonly FirstChampionship[]): string {
  const names = championships.map((event) => event.name);
  if (names.length === 0) return '';
  if (names.length === 1) return `On the ${names[0]} team list`;
  return `On the ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} team lists`;
}
