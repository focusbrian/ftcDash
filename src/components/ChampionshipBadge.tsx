import { championshipTitle } from '../lib/championship';
import { useChampionship } from './ChampionshipContext';

/** The stroked trophy glyph, drawn to match the tab icons; the caller colours it. */
export function Trophy({ size = 13 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 3.5h10v5a5 5 0 0 1-10 0v-5Z" />
        <path d="M7 5H4.5v1.2a4 4 0 0 0 3.2 3.9" />
        <path d="M17 5h2.5v1.2a4 4 0 0 1-3.2 3.9" />
        <path d="M12 13.5V19.5" />
        <path d="M8.5 20.5h7" />
      </g>
    </svg>
  );
}

/**
 * Marks a team whose number FIRST lists on the season's championship team list for this event's
 * region. Renders nothing when the team is not on it, or when the list is not available.
 */
export function ChampionshipBadge({ teamNumber, compact = false }: { teamNumber: number; compact?: boolean }) {
  const championship = useChampionship();
  if (!championship || !championship.teams.has(teamNumber)) return null;
  // The icon carries no text, so the championship it points at is its accessible name as well as
  // its tooltip.
  const title = championshipTitle(championship.championships);
  return (
    <span className="champ" role="img" aria-label={title} title={title}>
      <Trophy size={compact ? 11 : 13} />
    </span>
  );
}

