/** Types du moteur de tournoi (TypeScript pur, sans dépendance à l'interface). */
import type { Structure } from './barrages';
import type { Formula, PlanConstraints } from './formula';

export type PlayerId = string;
/** Nombre de manches maximal : 1 (un set), 3 (2 sets gagnants), 5 (3 sets gagnants), 7 (4 sets gagnants). */
export type BestOf = 1 | 3 | 5 | 7;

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
  scheme?: 'barrages' | 'formula';
  /**
   * Règles des tournois créés à partir de décembre 2026 :
   * groupes de classement de 3 à 6 joueurs joués en poule, placement fixe dans les tableaux
   * (un match démarre dès que ses joueurs sont connus), poules de classement au meilleur des `bestOfPools`.
   * Absent : règles précédentes (tournois créés avant).
   */
  rules?: 2 | 3;
  /**
   * Formule calculée (tournois « poules + tableau » créés à partir de la version 3 des règles) :
   * nombre de poules, barrages ou non, forme des tableaux et longueur des matchs à chaque tour.
   */
  formula?: Formula;
  /** Contraintes ayant servi à calculer la formule (pour la recalculer si le nombre de joueurs change). */
  planInput?: PlanConstraints;
  /** Ouvrir directement la saisie des points des manches pour les matchs de poule. */
  poolSetDetail?: boolean;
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
  /** seul le vainqueur est saisi (matchs de tableau) : setsA / setsB valent 1-0 */
  winnerOnly?: boolean;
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
  /** échanges manuels de places dans les tableaux (format « poules + tableau ») */
  bracketSwaps?: [PlayerId, PlayerId][];
  /** matchs amicaux (ne comptent pour rien) */
  friendlies?: Friendly[];
}

export interface Friendly {
  id: string;
  a: PlayerId;
  b: PlayerId;
  table: number;
  startedAt: number;
  endedAt?: number;
  /** vainqueur au score acquis (facultatif, pour information) */
  winner?: PlayerId | null;
}

/**
 * pool : match de poule ; pool_barrage : match de départage d'une égalité parfaite en poule ;
 * barrage : barrage croisé entre poules ; prelim / bracket : tableau (supérieur ou inférieur, voir `tier`) ;
 * lower_pool : poule inférieure.
 */
export type MatchPhase = 'pool' | 'pool_barrage' | 'barrage' | 'prelim' | 'bracket' | 'lower_pool';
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
  /** match du tableau principal (vers la 1re place du tableau) */
  main?: boolean;
  /** partie du tournoi : tableau (ou poule) supérieur / inférieur */
  tier?: 'upper' | 'lower';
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
  /** poule de classement d'un tableau : partie du tournoi et places en jeu */
  tier?: 'upper' | 'lower';
  places?: { lo: number; hi: number };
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

/** Sort d'un joueur à la sortie des poules (format « poules + tableau » avec barrages). */
export type Role = 'direct' | 'barrage' | 'relegated';

export interface TournamentView {
  pools: PoolView[];
  /** barrages croisés entre poules */
  barrages: MatchView[];
  /** tableau (supérieur dans le format avec barrages) */
  bracket: MatchView[];
  /** tableau inférieur (ou match unique de la partie basse) */
  lower: MatchView[];
  /** poule inférieure (partie basse de 3 à 6 joueurs) */
  lowerPool: PoolView | null;
  /** poules de classement à l'intérieur des tableaux (groupes de 3 à 6 joueurs) */
  classPools: PoolView[];
  /** têtes de série placées dans chaque tableau (pour les échanges manuels) */
  bracketSeeds: { upper: (PlayerId | undefined)[]; lower: (PlayerId | undefined)[] };
  /** structure du format avec barrages (null pour les autres formats) */
  structure: Structure | null;
  /** qualifiés d'office, barragistes et relégués, dès que la poule est terminée */
  roles: Record<PlayerId, Role>;
  matches: MatchView[];
  /** nombre de matchs à jouer (hors exemptions) et joués */
  total: number;
  played: number;
  standings: Standing[] | null;
  complete: boolean;
  issues: Issue[];
}
