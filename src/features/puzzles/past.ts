import { useEffect, useRef, useState } from 'react'
import type { PuzzleAttemptRow } from '../../db/db'
import { puzzleById, type Puzzle } from './puzzlesData'
import type { Progress } from './kept'

export interface Past {
  row: PuzzleAttemptRow
  /** the tries before it, oldest first */
  before: PuzzleAttemptRow[]
  puzzle: Puzzle
  /** where it stands: over, with its whole solution, or from its start once it is tried again */
  from: Progress | null
}

/**
 * The puzzles a screen gave before the one it keeps: back through them, and forward again to that one. `rows` are
 * the screen's tries, oldest first, without the one of the puzzle on the board. Looking back records nothing.
 */
export function usePast(rows: () => PuzzleAttemptRow[] | Promise<PuzzleAttemptRow[]>, /** changes when there may be more of them */ stamp: unknown) {
  const [past, setPast] = useState<Past | null>(null)
  const [count, setCount] = useState(0)
  const list = useRef<PuzzleAttemptRow[]>([])
  const read = useRef(rows)
  read.current = rows
  useEffect(() => {
    let live = true
    void Promise.resolve(read.current()).then((r) => live && setCount(r.length))
    return () => {
      live = false
    }
  }, [stamp])
  const at = past ? past.before.length : count
  /** The nearest one in this direction whose puzzle is still in the app. */
  const step = async (by: 1 | -1) => {
    if (!past) list.current = await read.current()
    const all = list.current
    for (let i = (past ? past.before.length : all.length) + by; i >= 0 && i < all.length; i += by) {
      const row = all[i]
      const puzzle = await puzzleById(row.puzzleId, row.rating)
      if (puzzle) return setPast({ row, before: all.slice(0, i), puzzle: { ...puzzle }, from: { played: puzzle.moves.length, misses: 0, failed: !row.solved, end: row.solved ? 'solved' : 'shown' } })
    }
    if (by === 1) setPast(null)
  }
  return {
    past,
    back: at > 0 ? () => void step(-1) : undefined,
    on: () => void step(1),
    /** the puzzle looked back at, from its start: practice */
    again: () => setPast((p) => p && { ...p, puzzle: { ...p.puzzle }, from: null }),
  }
}
