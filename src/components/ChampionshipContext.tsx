import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import { useChampionshipTeams, type ChampionshipTeams } from '../hooks/useChampionshipTeams';

const ChampionshipContext = createContext<ChampionshipTeams | null>(null);

/** Loads the region's championship team lists once per event and shares them with every badge. */
export function ChampionshipProvider({
  season,
  code,
  children,
}: {
  season: number | null;
  code: string | null;
  children: ReactNode;
}) {
  const championship = useChampionshipTeams(season, code);
  return <ChampionshipContext.Provider value={championship}>{children}</ChampionshipContext.Provider>;
}

export function useChampionship(): ChampionshipTeams | null {
  return useContext(ChampionshipContext);
}
