import { useEffect, useState } from 'react'
import { whyBest, type Reason } from './why'

/** A right move, with the reason the board alone gives. */
export interface RightMove {
  fen: string
  uci: string
  why: Reason
}

const idOf = (m: RightMove) => `${m.fen} ${m.uci}`

/**
 * The reasons of right moves, in order. A move the board says nothing about is asked of the engine, one
 * after another, and reads null until it has answered. `moves` is to be memoised.
 */
export function useWhys(moves: readonly RightMove[]): (Reason | null)[] {
  const [found, setFound] = useState<ReadonlyMap<string, Reason>>(new Map())
  useEffect(() => {
    let live = true
    void (async () => {
      for (const m of moves) {
        if (m.why.key !== 'strongest') continue
        const why = await whyBest(m.fen, m.uci).catch(() => null)
        if (!live) return
        setFound((was) => new Map(was).set(idOf(m), why ?? m.why))
      }
    })()
    return () => {
      live = false
    }
  }, [moves])
  return moves.map((m) => (m.why.key === 'strongest' ? (found.get(idOf(m)) ?? null) : m.why))
}
