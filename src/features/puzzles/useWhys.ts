import { useEffect, useState } from 'react'
import { VAGUE, whyBest, type Reason } from './why'

/** A right move, with the reason the board alone gives. */
export interface RightMove {
  fen: string
  uci: string
  why: Reason
}

const idOf = (m: RightMove) => `${m.fen} ${m.uci}`

/**
 * The reasons of right moves, in order. A move the board says little about is asked of the engine, one
 * after another, and reads null until it has answered. `moves` is to be memoised.
 */
export function useWhys(moves: readonly RightMove[]): (Reason | null)[] {
  const [found, setFound] = useState<ReadonlyMap<string, Reason>>(new Map())
  useEffect(() => {
    let live = true
    void (async () => {
      for (const m of moves) {
        if (!VAGUE.has(m.why.key)) continue
        const why = await whyBest(m.fen, m.uci, m.why).catch(() => null)
        if (!live) return
        setFound((was) => new Map(was).set(idOf(m), why ?? m.why))
      }
    })()
    return () => {
      live = false
    }
  }, [moves])
  return moves.map((m) => (VAGUE.has(m.why.key) ? (found.get(idOf(m)) ?? null) : m.why))
}
