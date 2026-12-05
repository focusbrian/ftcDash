import { useEffect, useState } from 'react';
import { lookUpTeam } from '../api/teamLookup';

export interface TeamLookup {
  name: string | null;
  schoolName: string | null;
  loading: boolean;
}

/** Resolves a team number to a name so assets can be configured for teams outside the loaded event. */
export function useTeamLookup(teamNumber: number | null): TeamLookup {
  const [lookup, setLookup] = useState<TeamLookup>({ name: null, schoolName: null, loading: false });

  useEffect(() => {
    if (teamNumber === null) {
      setLookup({ name: null, schoolName: null, loading: false });
      return;
    }

    const controller = new AbortController();
    setLookup({ name: null, schoolName: null, loading: true });

    const timer = window.setTimeout(() => {
      lookUpTeam(teamNumber, controller.signal)
        .then((team) => {
          if (controller.signal.aborted) return;
          setLookup({
            name: team?.name ?? null,
            schoolName: team?.schoolName ?? null,
            loading: false,
          });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setLookup({ name: null, schoolName: null, loading: false });
        });
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [teamNumber]);

  return lookup;
}
