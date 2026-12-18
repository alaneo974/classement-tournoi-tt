import { useLiveQuery } from 'dexie-react-hooks';
import { db, getClub } from './db';
import { listGroups, listLevels } from './repo';

export const useClub = () => useLiveQuery(async () => (await getClub()) ?? null, [], undefined);
export const useGroups = () => useLiveQuery(() => listGroups(), [], undefined);
export const useLevels = () => useLiveQuery(() => listLevels(), [], undefined);
export const usePlayers = () => useLiveQuery(() => db.players.toArray(), [], undefined);
export const useSeasons = () => useLiveQuery(() => db.seasons.orderBy('startDate').reverse().toArray(), [], undefined);
export const useTournaments = () => useLiveQuery(() => db.tournaments.orderBy('date').reverse().toArray(), [], undefined);
