import { useCallback, useEffect, useRef, useState } from 'react'
import { Chess, type Move } from 'chess.js'
import { useBoardKeys } from '../../board/useBoardKeys'
import { START_FEN, fenTurn, parseUci, playUci, uciOf } from '../../chess/util'
import { play, playMoveSound } from '../../chess/sounds'
import { useSettings } from '../../settings'
import { pickPromotion } from './promotion'
import { solverColor as setupSolver } from './puzzlesData'

export type PuzzleStatus = 'loading' | 'playing' | 'correct' | 'wrong' | 'checking' | 'solved' | 'failed'

/** One line to find: a puzzle, a lesson exercise or a repertoire card. */
export interface PuzzleLine {
  fen: string
  /** UCI moves, alternating solver and opponent (with a setup move, the opponent's comes first) */
  moves: string[]
  /** other final moves that count as right */
  also?: string[]
  /** the moves (SAN, from the usual start) that led to `fen`: the arrow keys go back through them */
  lead?: string[]
}

/** A position of the line and the move that led to it. */
interface Step {
  fen: string
  move: Move | null
  last: [string, string] | null
}

/** Shared pace, so puzzles, lessons and the opening trainer feel the same. */
export const SETUP_DELAY = 550
export const REPLY_DELAY = 380
export const SNAP_BACK_DELAY = 650
const STOP_DELAY = 450
const SOLUTION_STEP = 500

export interface PuzzleOptions {
  /** false when the solver moves first (lessons, opening cards); the default plays `moves[0]` for the opponent */
  setupMove?: boolean
  stopOnWrong?: boolean
  /** false: a mate on the final move counts only if it is the expected move (opening cards) */
  mateCounts?: boolean
  onDone?: (solved: boolean) => void
  /** the first wrong move (or hint) of the line */
  onMiss?: () => void
  /**
   * Asked when the final move isn't the expected one: resolves true to accept it anyway
   * (an engine finds it as good). `fen` is the position before the move.
   */
  acceptAlternative?: (fen: string, uci: string) => Promise<boolean>
  /** false: the arrow keys belong to another board on the screen */
  keys?: boolean
}

const stepOf = (m: Move): Step => ({ fen: m.after, move: m, last: [m.from, m.to] })

/** The positions a line opens with: the ones its lead goes through, then its own start. */
export function openingSteps(line: PuzzleLine): Step[] {
  const c = new Chess(START_FEN)
  const lead: Step[] = []
  try {
    for (const san of line.lead ?? []) lead.push(stepOf(c.move(san)))
  } catch {
    lead.length = 0
  }
  const at = lead.at(-1)
  if (!at) return [{ fen: line.fen, move: null, last: null }]
  return [{ fen: START_FEN, move: null, last: null }, ...lead.slice(0, -1), { ...at, fen: line.fen }]
}

/** The line played on with these UCI moves, up to the first that isn't legal. */
export function playOn(steps: Step[], moves: string[]): Step[] {
  const out = [...steps]
  for (const uci of moves) {
    const m = playUci(new Chess(out[out.length - 1].fen), uci)
    if (!m) break
    out.push(stepOf(m))
  }
  return out
}

/**
 * Drives one line: plays the opponent's setup move, validates the solver's
 * moves (any mate on the final move counts, unless `mateCounts` is false), replies automatically and
 * snaps a wrong move back. The arrow keys walk through the moves at any time: what has been played while
 * the line runs, the whole solution once it is over.
 */
export function usePuzzle(puzzle: PuzzleLine | null, opts: PuzzleOptions = {}) {
  /** every position so far, the newest last; the whole line once it is over */
  const [steps, setSteps] = useState<Step[]>([])
  /** the solver's move while it is checked or shown as wrong; it comes after `steps[after]` */
  const [trial, setTrial] = useState<{ step: Step; after: number } | null>(null)
  /** the position browsed to; null follows the newest */
  const [view, setView] = useState<number | null>(null)
  const [status, setStatus] = useState<PuzzleStatus>('loading')
  const [highlights, setHighlights] = useState<Map<string, string> | undefined>()
  const [failed, setFailed] = useState(false)
  /** the line the state above belongs to; until the reset effect runs, a new line shows its start */
  const [owner, setOwner] = useState<PuzzleLine | null>(null)
  /** `steps` as it is now, for what runs on a timer */
  const live = useRef<Step[]>([])
  /** where the line's own moves begin: the positions before are its lead */
  const base = useRef(0)
  const optsRef = useRef(opts)
  optsRef.current = opts
  const timers = useRef<number[]>([])
  /** bumped to drop an alternative-move check still running */
  const checkId = useRef(0)
  const setup = opts.setupMove !== false

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms))
  }
  const clearTimers = () => {
    timers.current.forEach(clearTimeout)
    timers.current = []
  }

  const show = (next: Step[]) => {
    live.current = next
    setSteps(next)
  }
  /** plays the line's next move on the board */
  const advance = (uci: string) => {
    const next = playOn(live.current, [uci])
    const { move } = next[next.length - 1]
    if (next.length > live.current.length && move) playMoveSound(move)
    show(next)
  }

  useEffect(() => {
    clearTimers()
    checkId.current++
    // nothing to solve: no marks left over from the last line
    if (!puzzle) {
      setHighlights(undefined)
      return
    }
    const opening = openingSteps(puzzle)
    base.current = opening.length - 1
    show(opening)
    setTrial(null)
    setView(null)
    setOwner(puzzle)
    setFailed(false)
    setHighlights(undefined)
    if (optsRef.current.setupMove === false) {
      setStatus('playing')
      return clearTimers
    }
    setStatus('loading')
    later(() => {
      advance(puzzle.moves[0])
      setStatus('playing')
    }, SETUP_DELAY)
    return clearTimers
  }, [puzzle])

  /** The solver's colour: the side to move once the setup move (if any) is played. */
  const solverColor: 'w' | 'b' = puzzle ? (setup ? setupSolver(puzzle) : fenTurn(puzzle.fen)) : 'w'

  const finish = useCallback((solved: boolean) => {
    setStatus(solved ? 'solved' : 'failed')
    optsRef.current.onDone?.(solved)
  }, [])

  const miss = useCallback(() => {
    setFailed(true)
    optsRef.current.onMiss?.()
  }, [])

  const onMove = useCallback(
    (from: string, to: string, promotion?: string) => {
      if (!puzzle || (status !== 'playing' && status !== 'correct' && status !== 'wrong')) return
      const after = live.current.length - 1
      const at = after - base.current
      const { fen } = live.current[after]
      const expected = puzzle.moves[at]
      const board = new Chess(fen)
      const m = playUci(board, from + to + pickPromotion(from, to, promotion, expected, useSettings.getState().autoQueen))
      if (!m) return
      const uci = uciOf(m)
      const isLast = at === puzzle.moves.length - 1
      setView(null)

      const accept = () => {
        playMoveSound(m)
        setTrial(null)
        setHighlights(new Map([[m.to, 'right']]))
        show([...live.current, stepOf(m)])
        if (isLast) {
          // a line finished after a miss reads as failed, so it gets no success chime
          if (!failed) play('correct')
          finish(!failed)
          return
        }
        setStatus('correct')
        later(() => {
          advance(puzzle.moves[at + 1])
          setHighlights(undefined)
          setStatus('playing')
        }, REPLY_DELAY)
      }

      const reject = () => {
        play('wrong')
        setHighlights(new Map([[m.to, 'wrong']]))
        setTrial({ step: stepOf(m), after })
        setStatus('wrong')
        if (!failed) {
          miss()
          if (optsRef.current.stopOnWrong) {
            later(() => {
              // the wrong move stays on the board; the keys go from it into the solution
              show(playOn(live.current, puzzle.moves.slice(at)))
              finish(false)
            }, STOP_DELAY)
            return
          }
        }
        // snap back so the solver can keep trying
        later(() => {
          setHighlights(undefined)
          setTrial(null)
          setStatus('playing')
        }, SNAP_BACK_DELAY)
      }

      const mates = optsRef.current.mateCounts !== false && board.isCheckmate()
      if (uci === expected || (isLast && (mates || !!puzzle.also?.includes(uci)))) return accept()
      const alt = optsRef.current.acceptAlternative
      if (!isLast || !alt) return reject()
      // show the move while it is checked; the board stays locked until the answer
      const id = ++checkId.current
      setTrial({ step: stepOf(m), after })
      setStatus('checking')
      void alt(fen, uci)
        .catch(() => false)
        .then((good) => {
          if (id !== checkId.current) return
          if (good) accept()
          else reject()
        })
    },
    [puzzle, status, failed, finish, miss],
  )

  const hint = useCallback(() => {
    if (!puzzle || status !== 'playing') return
    const { from } = parseUci(puzzle.moves[live.current.length - 1 - base.current])
    setView(null)
    setHighlights(new Map([[from, 'hint-from']]))
    if (!failed) miss()
  }, [puzzle, status, failed, miss])

  /** Plays out the rest of the solution move by move; an arrow key takes over from it. */
  const showSolution = useCallback(() => {
    if (!puzzle) return
    // drop pending replies, snap-backs and checks: the replay below plays everything from the real
    // position, an opponent reply still waiting after a correct move included
    clearTimers()
    checkId.current++
    setFailed(true)
    const from = live.current.length - 1
    const whole = playOn(live.current, puzzle.moves.slice(from - base.current))
    show(whole)
    setTrial(null)
    setHighlights(undefined)
    setView(from)
    if (status !== 'solved' && status !== 'failed') finish(false)
    whole.slice(from + 1).forEach((s, i) =>
      later(() => {
        if (s.move) playMoveSound(s.move)
        setView(from + 1 + i)
      }, SOLUTION_STEP * (i + 1)),
    )
  }, [puzzle, status, finish])

  const over = status === 'solved' || status === 'failed'
  const newest = steps.length - 1
  const onTrial = view === null && trial !== null
  const ply = onTrial ? trial.after + 1 : (view ?? newest)
  const total = trial ? Math.max(newest, trial.after + 1) : newest

  /** Shows the position after `to` moves. */
  const goto = (to: number) => {
    if (!puzzle || owner !== puzzle) return
    // the solution stops playing itself out once the solver takes over
    if (over) clearTimers()
    if (trial && !over) {
      // past the last position there is only the move being judged
      if (to > trial.after) return setView(null)
      return setView(Math.max(0, to))
    }
    // on from a wrong move is the right one in its place, not the one after it
    const at = Math.max(0, Math.min(newest, onTrial && to === ply + 1 ? ply : to))
    const { move } = steps[at]
    if (move && (at === ply + 1 || (onTrial && at === ply))) playMoveSound(move)
    setTrial(null)
    // a mark belongs to the move it was made for
    if (over && trial) setHighlights(undefined)
    setView(at === newest ? null : at)
  }
  useBoardKeys({ ply, total, goto, enabled: opts.keys !== false && !!puzzle })

  const actions = { solverColor, onMove, hint, showSolution, goto }
  if (!puzzle || owner !== puzzle)
    return { fen: puzzle?.fen ?? '8/8/8/8/8/8/8/8 w - - 0 1', lastMove: null, status: 'loading' as PuzzleStatus, highlights: undefined, failed: false, ply: 0, total: 0, atLive: true, ...actions }
  const shown = onTrial ? trial.step : steps[ply]
  const atLive = onTrial || ply === newest
  return { fen: shown.fen, lastMove: shown.last, status, highlights: atLive && !(trial && !onTrial) ? highlights : undefined, failed, ply, total, atLive, ...actions }
}

export type PuzzleState = ReturnType<typeof usePuzzle>
