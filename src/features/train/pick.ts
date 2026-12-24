import type { PuzzleAttemptRow } from '../../db/db'
import type { Puzzle } from '../puzzles/puzzlesData'
import { mistakeSchedule } from '../puzzles/mistakeSchedule'
import { MOTIFS, chance, motifsOf, offset, placed, ratingFor, type Skill } from './skill'

/** What to put on the board next. */

export interface Pick {
  puzzle: Puzzle
  /** again: missed before and due · weak: a motif below the player's level · measure: one still little known */
  why: 'again' | 'weak' | 'measure'
  /** the motif it was picked for */
  motif?: string
  /** the chance of solving it, before the try */
  chance: number
}

/**
 * Days until a missed puzzle comes back, after each day it is solved. The day it is missed it comes back too.
 * The last one is a century: solved after its 30 days away, it is learned and stays away.
 */
export const COMEBACK = [1, 7, 30, 36_500]
/** new puzzles between two comebacks: they keep coming however many were missed, and they are what measures */
const FRESH = 2
/** other puzzles between a miss and its first comeback, so it is seen again rather than still in mind */
const REST = 5
/** new puzzles are aimed at three in four solved: hard enough to teach, easy enough to go on */
const EASIEST = 0.88
const HARDEST = 0.62
/** motifs drawn before the weakest of them is taken: the common ones come up more, and no motif takes over */
const DRAWN = 9

/** Missed puzzles to show again now, the ones known least first. `attempts` in the order they were made. */
export function comebacks(attempts: readonly PuzzleAttemptRow[], now = Date.now()): string[] {
  const train = attempts.filter((a) => a.mode === 'train' && !a.deleted)
  const resting = new Set(train.slice(-REST).map((a) => a.puzzleId))
  const byPuzzle = new Map<string, PuzzleAttemptRow[]>()
  for (const a of train) byPuzzle.set(a.puzzleId, [...(byPuzzle.get(a.puzzleId) ?? []), a])
  const due: { id: string; successes: number; at: number }[] = []
  for (const [id, rows] of byPuzzle) {
    if (resting.has(id) || rows.every((a) => a.solved)) continue
    // solved first and missed never comes back; from the first miss on, the days count
    const s = mistakeSchedule(rows.slice(rows.findIndex((a) => !a.solved)), now, 'train', COMEBACK)
    if (s.status === 'due') due.push({ id, successes: s.successes, at: s.due! })
  }
  return due.sort((a, b) => a.successes - b.successes || a.at - b.at).map((d) => d.id)
}

/** A normal draw (Box and Muller). */
const normal = (rnd: () => number) => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())

/**
 * The motifs to try for the next puzzle, best first. A few are drawn by how common they are at the
 * player's level; each then gets a guess at its real strength, as wide as the doubt about it, and the
 * lowest guess wins: known weak spots come up most, and little known ones often enough to be measured.
 */
export function motifOrder(s: Skill, common: ReadonlyMap<string, number>, recent: ReadonlySet<string>, rnd = Math.random): string[] {
  const drawn = MOTIFS.filter((m) => (common.get(m) ?? 0) > 0 && !recent.has(m))
    // weighted sampling without replacement (Efraimidis and Spirakis)
    .map((m) => ({ m, key: rnd() ** (1 / Math.sqrt(common.get(m)!)) }))
    .sort((a, b) => b.key - a.key)
    .slice(0, DRAWN)
  return drawn
    .map(({ m }) => {
      const o = offset(s, m)
      return { m, guess: o.mean + o.sd * normal(rnd) }
    })
    .sort((a, b) => a.guess - b.guess)
    .map((x) => x.m)
}

export interface Source {
  /** the unplayed puzzles rated around a number */
  near: (rating: number) => Promise<Puzzle[]>
  byId: (id: string, rating: number) => Promise<Puzzle | null>
}

/** The next puzzle, or null when nothing could be loaded or is left. */
export async function pickNext(s: Skill, attempts: readonly PuzzleAttemptRow[], from: Source, now = Date.now(), rnd = Math.random): Promise<Pick | null> {
  const train = attempts.filter((a) => a.mode === 'train' && !a.deleted)
  const isComeback = (i: number) => train.findIndex((a) => a.puzzleId === train[i].puzzleId) < i
  if (!train.slice(-FRESH).some((_, i, l) => isComeback(train.length - l.length + i)))
    for (const id of comebacks(train, now)) {
      const puzzle = await from.byId(id, train.find((a) => a.puzzleId === id)!.rating)
      if (puzzle) return { puzzle, why: 'again', chance: chance(s, puzzle.rating, motifsOf(puzzle.themes)) }
    }

  // while the level is still being found, even chances tell the most
  const p = placed(s) ? HARDEST + (EASIEST - HARDEST) * rnd() : 0.5
  const around = await from.near(ratingFor(s, [], p))
  const common = new Map<string, number>()
  for (const z of around) for (const m of motifsOf(z.themes)) common.set(m, (common.get(m) ?? 0) + 1)
  const recent = new Set(train.slice(-2).flatMap((a) => a.theme ?? []))
  for (const motif of motifOrder(s, common, recent, rnd)) {
    const pool = (await from.near(ratingFor(s, [motif], p))).filter((z) => z.themes.includes(motif))
    // of a handful, the one whose own mix of motifs comes closest to the chance wanted
    let best: Pick | null = null
    for (let i = 0; i < 12 && pool.length; i++) {
      const puzzle = pool[Math.floor(rnd() * pool.length)]
      const c = chance(s, puzzle.rating, motifsOf(puzzle.themes))
      if (!best || Math.abs(c - p) < Math.abs(best.chance - p)) best = { puzzle, motif, chance: c, why: weak(s, motif) ? 'weak' : 'measure' }
    }
    if (best) return best
  }
  const any = around[Math.floor(rnd() * around.length)]
  return any ? { puzzle: any, why: 'measure', chance: chance(s, any.rating, motifsOf(any.themes)) } : null
}

/** Below the player's level, by more than the doubt about it. */
function weak(s: Skill, motif: string): boolean {
  const o = offset(s, motif)
  return o.mean < -20 && o.mean + o.sd / 2 < 0
}


