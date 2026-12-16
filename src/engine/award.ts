import { pointsForPlace, pointsForRange, type Scale } from './points';
import type { PlayerId, Standing, TournamentView } from './types';

export interface Award extends Standing {
  points: number;
}

/**
 * Points attribués selon le barème du groupe. Les ex æquo reçoivent tous le même nombre de points.
 * Un joueur forfait avant d'avoir joué le moindre match ne reçoit aucun point.
 */
export function awardPoints(standings: Standing[], scale: Scale, view?: TournamentView, withdrawn: Record<PlayerId, number> = {}): Award[] {
  const n = standings.length;
  return standings.map((s) => {
    let points = s.place === s.placeTo ? pointsForPlace(s.place, n, scale) : pointsForRange(s.place, s.placeTo, n, scale);
    if (view && s.playerId in withdrawn) {
      const playedOne = view.matches.some((m) => m.status === 'done' && !m.result?.walkover && (m.a === s.playerId || m.b === s.playerId));
      if (!playedOne) points = 0;
    }
    return { ...s, points };
  });
}
