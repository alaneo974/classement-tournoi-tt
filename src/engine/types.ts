/** Types du moteur de tournoi (TypeScript pur, sans dépendance à l'interface). */

export type PlayerId = string;
export type BestOf = 3 | 5 | 7;

/**
 * - pools : poules seules
 * - bracket : tableau seul
 * - pools_bracket : poules puis tableau
 * Avec `integral = false` sur un tableau : élimination directe simple (perdants d'un même tour ex æquo).
 */
export type Format = 'pools' | 'bracket' | 'pools_bracket';
export type OddPolicy = 'auto' | 'barrage' | 'byes';

export interface TournamentConfig {
  format: Format;
  /** tableau à classement intégral (sinon élimination directe simple) */
  integral: boolean;
  bestOfPools: BestOf;
  bestOfBracket: BestOf;
  tables: number;
  drawMode: 'snake' | 'random';
  /** nombre de poules imposé (sinon répartition automatique) */
  poolCount?: number;
  /** qualifiés par poule pour le tableau ; 0 = tous les joueurs */
  qualifiersPerPool: number;
  /** nombre de joueurs non puissance de 2 : tours préliminaires ou exemptions (tableau seul) */
  oddPolicy: OddPolicy;
  /**
   * Règle de qualification du format « poules + tableau » :
   * 'barrages' = qualifiés d'office, barrages croisés, tableaux supérieur et inférieur à classement intégral.
   * Absent : ancienne règle (`qualifiersPerPool`), conservée pour les tournois créés avant.
   */
  scheme?: 'barrages';
}

export interface Entrant {
  id: PlayerId;
  name: string;
  /** points au classement (sert au tirage en serpentin) */
  rating: number;
}

export interface SetScore {
  a: number;
  b: number;
}

export interface MatchResult {
  a: PlayerId;
  b: PlayerId;
  setsA: number;
  setsB: number;
  /** détail des manches (facultatif) : nécessaire pour départager à la différence de points */
  sets?: SetScore[];
  /** joueur déclaré forfait / abandon pour ce match (perdant) */
  walkover?: PlayerId;
  at: number;
}

export interface LiveMatch {
  table: number;
  startedAt: number;
}

export interface TournamentData {
  version: 1;
  config: TournamentConfig;
  /** participants, du mieux classé au moins bien classé (ordre de tête de série) */
  entrants: Entrant[];
  /** composition des poules (formats avec poules) */
  pools: PlayerId[][];
  /** ordre des têtes de série du tableau seul (modifiable) */
  bracketOrder: PlayerId[];
  results: Record<string, MatchResult>;
  /** joueurs forfait / abandon → horodatage */
  withdrawn: Record<PlayerId, number>;
  /** égalités tranchées par tirage au sort : clé → ordre */
  tieDraws: Record<string, PlayerId[]>;
  live: Record<string, LiveMatch>;
}

export type MatchPhase = 'pool' | 'pool_barrage' | 'prelim' | 'bracket';
export type MatchStatus = 'pending' | 'ready' | 'live' | 'done' | 'bye' | 'walkover';

export interface MatchView {
  id: string;
  phase: MatchPhase;
  label: string;
  poolIndex?: number;
  /** ordre de jeu conseillé dans la poule ou profondeur dans le tableau */
  order: number;
  bestOf: BestOf;
  /** undefined : pas encore connu ; null : exempt */
  a?: PlayerId | null;
  b?: PlayerId | null;
  status: MatchStatus;
  result?: MatchResult;
  /** résultat saisi devenu invalide (les joueurs ont changé) */
  stale?: MatchResult;
  winner?: PlayerId | null;
  loser?: PlayerId | null;
  live?: LiveMatch;
  /** match du tableau principal (vers la 1re place) */
  main?: boolean;
  /** matchs dont dépendent les participants */
  deps: string[];
}

export interface PoolRow {
  id: PlayerId;
  played: number;
  wins: number;
  losses: number;
  setsFor: number;
  setsAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
  rank: number;
  withdrawn: boolean;
}

export interface PoolTie {
  key: string;
  players: PlayerId[];
  /** 2 joueurs : match de barrage proposé ; plus : tirage au sort */
  remedy: 'barrage' | 'draw';
  barrageMatchId?: string;
}

export interface PoolView {
  index: number;
  name: string;
  players: PlayerId[];
  matches: MatchView[];
  rows: PoolRow[];
  complete: boolean;
  /** classement définitif (poule terminée et égalités tranchées) */
  resolved: boolean;
  ties: PoolTie[];
}

export interface Standing {
  playerId: PlayerId;
  place: number;
  /** = place sauf ex æquo (élimination directe simple) */
  placeTo: number;
}

export interface Issue {
  level: 'info' | 'warning' | 'error';
  message: string;
  matchId?: string;
}

export interface TournamentView {
  pools: PoolView[];
  bracket: MatchView[];
  matches: MatchView[];
  /** nombre de matchs à jouer (hors exemptions) et joués */
  total: number;
  played: number;
  standings: Standing[] | null;
  complete: boolean;
  issues: Issue[];
}
