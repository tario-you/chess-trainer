import type { PuzzleAttemptRow } from '../../db/db'

/**
 * What the player can do, tactic by tactic, from the puzzle attempts alone.
 *
 * The player has one overall rating plus an offset per motif ("120 below their level on pins"). A puzzle
 * is an opponent whose rating is known; it asks for the overall rating plus the mean offset of its motifs.
 * All of it is one Gaussian belief (mean and covariance) updated by each first try, so a miss on a
 * pin puzzle moves pins the most, the overall rating some, and says how sure either still is.
 */

/**
 * The tactics that are measured one by one: Lichess tags that name something to learn. Only the common
 * ones: a dozen tries say something about a tactic, and the rare ones would take months to get there.
 */
export const MOTIFS = [
  'hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'trappedPiece', 'deflection', 'attraction', 'intermezzo',
  'mateIn1', 'mateIn2', 'mateIn3', 'backRankMate',
  'sacrifice', 'quietMove', 'defensiveMove', 'advancedPawn', 'kingsideAttack', 'exposedKing',
  'pawnEndgame', 'rookEndgame',
] as const // prettier-ignore

const INDEX = new Map<string, number>(MOTIFS.map((m, i) => [m, i + 1]))
/** the overall rating is entry 0, the motifs follow */
const N = MOTIFS.length + 1

const START = 1200
const START_SD = 350
/** how far apart one player's motifs usually are, before anything is known */
const MOTIF_SD = 150
/** Elo's slope: 400 points are 10 to 1 */
const C = Math.LN10 / 400
/** skill moves while training: what a try and a day away add to the doubt (variances) */
const DRIFT_ALL = 8 ** 2
const DRIFT_MOTIF = 12 ** 2
const DRIFT_DAY = 8 ** 2
const DAY = 86_400_000

export interface Skill {
  mean: Float64Array
  /** covariance, N by N */
  cov: Float64Array
  /** first tries that count */
  tries: number
  /** per entry of `mean`: tries that asked for that motif */
  seen: Uint32Array
  at: number
  /** the highest level reached; 0 until the level is found */
  level: number
}

export function newSkill(): Skill {
  const mean = new Float64Array(N)
  mean[0] = START
  const cov = new Float64Array(N * N)
  for (let i = 0; i < N; i++) cov[i * N + i] = (i ? MOTIF_SD : START_SD) ** 2
  return { mean, cov, tries: 0, seen: new Uint32Array(N), at: 0, level: 0 }
}

/** The motifs of a puzzle that are measured. */
export const motifsOf = (themes: readonly string[]): string[] => themes.filter((th) => INDEX.has(th))

/** What a puzzle asks for: the whole overall rating and an equal share of each of its motifs. */
function weights(motifs: readonly string[]): [number, number][] {
  const ids = motifs.map((m) => INDEX.get(m)).filter((i) => i !== undefined)
  return [[0, 1], ...ids.map((i): [number, number] => [i, 1 / ids.length])]
}

/** The rating the player brings to a puzzle with these motifs, and how unsure it is. */
export function ability(s: Skill, motifs: readonly string[]): { rating: number; sd: number } {
  const w = weights(motifs)
  let rating = 0
  let v = 0
  for (const [i, a] of w) {
    rating += a * s.mean[i]
    for (const [j, b] of w) v += a * b * s.cov[i * N + j]
  }
  return { rating, sd: Math.sqrt(v) }
}

/** The chance of solving a puzzle at the first try. */
export function chance(s: Skill, rating: number, motifs: readonly string[]): number {
  const a = ability(s, motifs)
  // doubt about the player pulls the forecast towards even
  const k = 1 / Math.sqrt(1 + (Math.PI * (C * a.sd) ** 2) / 8)
  return 1 / (1 + Math.exp(-k * C * (a.rating - rating)))
}

/** The puzzle rating that gives the player this chance on a motif. */
export function ratingFor(s: Skill, motifs: readonly string[], p: number): number {
  return ability(s, motifs).rating - Math.log(p / (1 - p)) / C
}

/** One first try: a Kalman step on the logistic curve. Changes `s` in place. */
export function learn(s: Skill, rating: number, motifs: readonly string[], solved: boolean, at: number) {
  const w = weights(motifs)
  const days = s.at ? Math.max(0, (at - s.at) / DAY) : 0
  s.cov[0] = Math.min(START_SD ** 2, s.cov[0] + DRIFT_ALL + days * DRIFT_DAY)
  for (const [i] of w.slice(1)) s.cov[i * N + i] = Math.min(4 * MOTIF_SD ** 2, s.cov[i * N + i] + DRIFT_MOTIF)

  // covariance of every entry with what this puzzle asked for
  const pa = new Float64Array(N)
  for (let i = 0; i < N; i++) for (const [j, b] of w) pa[i] += s.cov[i * N + j] * b
  const spread = w.reduce((sum, [i, a]) => sum + a * pa[i], 0)
  const p = chance(s, rating, motifs)
  const info = p * (1 - p) * C * C
  const gain = 1 / (1 + info * spread)
  for (let i = 0; i < N; i++) {
    s.mean[i] += pa[i] * gain * C * ((solved ? 1 : 0) - p)
    for (let j = 0; j < N; j++) s.cov[i * N + j] -= pa[i] * pa[j] * info * gain
  }
  for (const [i] of w) s.seen[i]++
  s.tries++
  s.at = at
  if (placed(s)) s.level = Math.max(s.level, levelOf(solid(s)))
}

export const LEVEL_STEP = 50
const LEVEL_ONE = 400
/** the level is found once the rating is known this well */
const PLACED_SD = 110

export const rating = (s: Skill) => Math.round(s.mean[0])
const sd = (s: Skill) => Math.sqrt(s.cov[0])
/** The rating the player holds even on a bad day: levels are earned on this one. */
const solid = (s: Skill) => s.mean[0] - sd(s)
export const placed = (s: Skill) => s.level > 0 || sd(s) < PLACED_SD
/** 0 to 1: how far the search for the level has come. */
export const placement = (s: Skill) => (placed(s) ? 1 : Math.max(0, (START_SD - sd(s)) / (START_SD - PLACED_SD)))
export const levelOf = (r: number) => Math.max(1, Math.floor((r - LEVEL_ONE) / LEVEL_STEP) + 1)
/** 0 to 1: how much of the current level is done. */
export const toNextLevel = (s: Skill) => Math.min(1, Math.max(0, (solid(s) - LEVEL_ONE) / LEVEL_STEP - (s.level - 1)))

/** How far a motif sits from the player's overall rating, and how unsure that is. */
export function offset(s: Skill, motif: string): { mean: number; sd: number } {
  const i = INDEX.get(motif)!
  return { mean: s.mean[i], sd: Math.sqrt(s.cov[i * N + i]) }
}

export interface MotifRow {
  motif: string
  rating: number
  tries: number
  /** against the overall rating */
  gap: number
}

/** The player's rating on one motif. */
export const motifRating = (s: Skill, motif: string) => Math.round(s.mean[0] + s.mean[INDEX.get(motif)!])

/** The motifs met often enough to say something, weakest first. */
export function motifRows(s: Skill, minTries = 3): MotifRow[] {
  return MOTIFS.map((motif, i) => ({ motif, rating: motifRating(s, motif), tries: s.seen[i + 1], gap: Math.round(s.mean[i + 1]) }))
    .filter((r) => r.tries >= minTries)
    .sort((a, b) => a.gap - b.gap)
}

/** Modes whose first tries say what the player can do: no clock, and the tactic isn't given away. */
const COUNTS = ['train', 'rated', 'daily']

/** Replays the history: nothing is stored for the trainer, so it follows sync, backups and deletions. */
export function skillFrom(attempts: readonly PuzzleAttemptRow[]): Skill {
  const s = newSkill()
  const met = new Set<string>()
  for (const a of [...attempts].sort((x, y) => x.date - y.date)) {
    if (a.deleted || met.has(a.puzzleId)) continue
    met.add(a.puzzleId)
    if (a.motifs && COUNTS.includes(a.mode)) learn(s, a.rating, a.motifs, a.solved, a.date)
  }
  return s
}
