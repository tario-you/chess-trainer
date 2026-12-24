import { db, kvSet, put, type PuzzleAttemptRow } from '../../db/db'
import { uid } from '../../chess/util'
import { getPuzzleRating, type Puzzle } from '../puzzles/puzzlesData'
import type { Glicko } from '../puzzles/glicko'
import { rating, type Skill } from './skill'

/**
 * Keeps one result of the trainer and returns its row at once; the write goes on behind it. `skill`
 * (after the result) sets the puzzle rating the rest of the app shows; null for a puzzle seen before.
 */
export function recordTraining(
  p: Puzzle,
  r: { solved: boolean; motifs: string[]; theme?: string; date: number; skill: Skill | null },
): PuzzleAttemptRow {
  const ratingAfter = r.skill ? rating(r.skill) : undefined
  const rd = r.skill ? Math.sqrt(r.skill.cov[0]) : 0
  const row = { id: uid(), puzzleId: p.id, rating: p.rating, solved: r.solved, mode: 'train' as const, theme: r.theme, date: r.date, ratingAfter, motifs: r.motifs }
  void db.transaction('rw', db.kv, db.puzzleAttempts, async () => {
    await put<PuzzleAttemptRow>('puzzleAttempts', row)
    if (ratingAfter === undefined) return
    const g: Glicko & { games?: number } = await getPuzzleRating()
    await kvSet('puzzleRating', { ...g, rating: ratingAfter, rd, at: r.date, games: (g.games ?? 0) + 1 })
  })
  return { ...row, updatedAt: r.date }
}
