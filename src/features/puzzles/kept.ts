import { useEffect } from 'react'
import type { PuzzleEnd, PuzzleState } from './usePuzzle'

/** How far a puzzle had come when its screen was left. */
export interface Progress {
  /** moves of the line on the board */
  played: number
  misses: number
  failed: boolean
  end: PuzzleEnd | null
}

/** What a screen keeps with its puzzle, and how far it had come; null while its first move is being played. */
export type Kept<T> = T & { progress: Progress | null }

const name = (slot: string) => `oc-puzzle:${slot}`

/**
 * One puzzle at a time: the one a screen has given stays its puzzle until the next is asked for, however often the
 * screen is left or the app closed.
 */
export function readKept<T>(slot: string): Kept<T> | null {
  try {
    return JSON.parse(localStorage.getItem(name(slot)) ?? 'null') as Kept<T> | null
  } catch {
    return null
  }
}

/** Nothing is left to give: what was kept goes too. */
export const dropKept = (slot: string) => localStorage.removeItem(name(slot))

/** Keeps the puzzle on the board under `slot`. */
export function useKept<T extends object>(slot: string, what: T | null, pz: PuzzleState) {
  const { status, misses, failed, end } = pz
  // while a move is on its way the last position the solver stood in is the one to come back to
  const moving = status === 'correct' || status === 'checking'
  const progress: Progress | null = status === 'loading' ? null : { played: pz.steps.length - 1 - pz.base, misses, failed, end }
  const row = what && !moving ? JSON.stringify({ ...what, progress }) : null
  useEffect(() => {
    try {
      if (row) localStorage.setItem(name(slot), row)
    } catch {
      // no storage: the screen gives a new puzzle when it is opened again
    }
  }, [slot, row])
}
