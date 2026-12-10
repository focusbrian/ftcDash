import type { AssetStore } from '../lib/assets';

/**
 * An alliance's team numbers with their logos from the shared library — under the board's total, in
 * each past match, and on the room's stats page. The alliance colour comes from the wrapper, so red
 * reads red wherever it sits.
 */
export function TeamChips({
  teams,
  assets,
  placeholder = 'No teams yet',
}: {
  teams: readonly (number | null)[];
  assets: AssetStore;
  placeholder?: string;
}) {
  const numbers = teams.filter((team): team is number => typeof team === 'number' && team > 0);
  if (numbers.length === 0) return <span className="score__teams score__teams--none">{placeholder}</span>;
  return (
    <span className="score__teams">
      {numbers.map((team, index) => {
        const logo = assets[String(team)]?.logo;
        return (
          <span className="score__team" key={`${team}-${index}`}>
            {logo ? <img className="score__team-logo" src={logo} alt={`Team ${team} logo`} /> : null}
            {team}
          </span>
        );
      })}
    </span>
  );
}
