import { useCallback, useEffect, useRef, useState } from 'react'
import { Chess, type Move } from 'chess.js'
import { useBoardKeys } from '../../board/useBoardKeys'
import { START_FEN, fenTurn, parseUci, playUci, uciOf } from '../../chess/util'
import { play, playMoveSound } from '../../chess/sounds'
import { useSettings } from '../../settings'
import { pickPromotion } from './promotion'
import { isSlip } from './slip'
import { solverColor as setupSolver } from './puzzlesData'
import { refute, type Refutation } from './why'
import type { Progress } from './kept'

/**
 * 'slip': a move one square off is on the board, and the solver is asked whether the mouse slipped;
 * 'wrong': a wrong move is on the board and its answer is being found; 'refuted': the answer is on the board too.
 */
export type PuzzleStatus = 'loading' | 'playing' | 'correct' | 'slip' | 'wrong' | 'refuted' | 'checking' | 'solved' | 'failed'

/** How a line ended: at the first try, found after a miss or a hint, or its solution shown. */
export type PuzzleEnd = 'solved' | 'found' | 'shown' | 'missed'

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
export interface Step {
  fen: string
  move: Move | null
  last: [string, string] | null
}

/** Shared pace, so puzzles, lessons and the opening trainer feel the same. */
export const SETUP_DELAY = 550
export const REPLY_DELAY = 380
export const SNAP_BACK_DELAY = 650
const STOP_DELAY = 450
/** a wrong move stands this long before it is answered, so the two read as two moves */
const ANSWER_DELAY = 550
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
  /** a wrong move stays, and the opponent's best answer to it is played out; without it the move snaps back */
  answerWrong?: boolean
  /** a move one square off the right one counts as wrong only once the solver says it was meant */
  askSlip?: boolean
  /** where the puzzle was left: it goes on from there */
  from?: Progress | null
  /** once the line is over any position takes a move, and the engine answers it */
  whatIf?: boolean
}

/** A move tried out after the end, from the line's position `after`, with what the engine and the solver played on. */
export interface Branch {
  after: number
  steps: Step[]
  /** the engine's answer to the last move tried, once it is there */
  answer: Refutation | null
  busy: boolean
}

const NO_STEPS: Step[] = []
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
 * moves (any mate on the final move counts, unless `mateCounts` is false) and replies automatically. A wrong
 * move is answered as the opponent would, or snaps back. The arrow keys walk through the moves at any time: what has been played while
 * the line runs, the whole solution once it is over.
 */
export function usePuzzle(puzzle: PuzzleLine | null, opts: PuzzleOptions = {}) {
  /** every position so far, the newest last; the whole line once it is over */
  const [steps, setSteps] = useState<Step[]>([])
  /** the solver's move while it is checked or shown as wrong, and the answer to it; they come after `steps[after]` */
  const [trial, setTrial] = useState<{ steps: Step[]; after: number } | null>(null)
  /** what the opponent does about the wrong move on the board */
  const [answer, setAnswer] = useState<Refutation | null>(null)
  /** wrong moves so far */
  const [misses, setMisses] = useState(0)
  const [end, setEnd] = useState<PuzzleEnd | null>(null)
  const [branch, setBranch] = useState<Branch | null>(null)
  /** the wrong moves of this sitting, with what answers them */
  const [wrongs, setWrongs] = useState<{ move: string; reply?: string }[]>([])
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
  /** bumped to drop an engine's check or answer still on its way */
  const checkId = useRef(0)
  /** counts the move asked about as wrong */
  const meantIt = useRef(() => {})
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
    setAnswer(null)
    setMisses(0)
    setEnd(null)
    setBranch(null)
    setWrongs([])
    setView(null)
    setOwner(puzzle)
    setFailed(false)
    setHighlights(undefined)
    const { from } = optsRef.current
    if (from) {
      show(playOn(opening, puzzle.moves.slice(0, from.played)))
      setFailed(from.failed)
      setMisses(from.misses)
      setEnd(from.end)
      setStatus(!from.end ? 'playing' : from.end === 'solved' ? 'solved' : 'failed')
      return clearTimers
    }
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

  const finish = useCallback((how: PuzzleEnd) => {
    setEnd(how)
    setStatus(how === 'solved' ? 'solved' : 'failed')
    optsRef.current.onDone?.(how === 'solved')
  }, [])

  const miss = useCallback(() => {
    setFailed(true)
    optsRef.current.onMiss?.()
  }, [])

  const onMove = useCallback(
    (from: string, to: string, promotion?: string) => {
      if (!puzzle || (status !== 'playing' && status !== 'correct' && status !== 'refuted')) return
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
      setAnswer(null)

      const accept = () => {
        playMoveSound(m)
        setTrial(null)
        setHighlights(new Map([[m.to, 'right']]))
        show([...live.current, stepOf(m)])
        if (isLast) {
          play('correct')
          finish(failed ? 'found' : 'solved')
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
        setTrial({ steps: [stepOf(m)], after })
        setStatus('wrong')
        setMisses((n) => n + 1)
        setWrongs((w) => [...w, { move: m.san }])
        if (!failed) {
          miss()
          if (optsRef.current.stopOnWrong) {
            later(() => {
              // the wrong move stays on the board; the keys go from it into the solution
              show(playOn(live.current, puzzle.moves.slice(at)))
              finish('missed')
            }, STOP_DELAY)
            return
          }
        }
        if (optsRef.current.answerWrong) {
          const id = ++checkId.current
          const since = performance.now()
          // no engine, no answer: the move is still wrong and the solver can go on
          void refute(fen, uci)
            .catch(() => null)
            .then((found) => {
              if (id !== checkId.current) return
              later(() => {
                const { reply } = found ?? {}
                if (reply) {
                  setWrongs((w) => [...w.slice(0, -1), { move: m.san, reply: reply.san }])
                  playMoveSound(reply)
                  setTrial({ steps: [stepOf(m), stepOf(reply)], after })
                }
                setAnswer(found)
                setStatus('refuted')
              }, Math.max(0, ANSWER_DELAY - (performance.now() - since)))
            })
          return
        }
        // snap back so the solver can keep trying
        later(() => {
          setHighlights(undefined)
          setTrial(null)
          setStatus('playing')
        }, SNAP_BACK_DELAY)
      }

      /** wrong, unless the mouse slipped */
      const doubt = () => {
        if (!optsRef.current.askSlip || !isSlip(uci, expected)) return reject()
        playMoveSound(m)
        setHighlights(undefined)
        setTrial({ steps: [stepOf(m)], after })
        setStatus('slip')
        meantIt.current = reject
      }

      const mates = optsRef.current.mateCounts !== false && board.isCheckmate()
      if (uci === expected || (isLast && (mates || !!puzzle.also?.includes(uci)))) return accept()
      const alt = optsRef.current.acceptAlternative
      if (!isLast || !alt) return doubt()
      // show the move while it is checked; the board stays locked until the answer
      const id = ++checkId.current
      setTrial({ steps: [stepOf(m)], after })
      setStatus('checking')
      void alt(fen, uci)
        .catch(() => false)
        .then((good) => {
          if (id !== checkId.current) return
          if (good) accept()
          else doubt()
        })
    },
    [puzzle, status, failed, finish, miss],
  )

  const hint = useCallback(() => {
    if (!puzzle || (status !== 'playing' && status !== 'refuted')) return
    const { from } = parseUci(puzzle.moves[live.current.length - 1 - base.current])
    setView(null)
    setTrial(null)
    setAnswer(null)
    setStatus('playing')
    setHighlights(new Map([[from, 'hint-from']]))
    if (!failed) miss()
  }, [puzzle, status, failed, miss])

  /** Takes a wrong move back, its answer with it; one the mouse made leaves no trace. */
  const tryAgain = useCallback(() => {
    if (status !== 'refuted' && status !== 'slip' && !(status === 'wrong' && optsRef.current.answerWrong)) return
    clearTimers()
    checkId.current++
    setTrial(null)
    setAnswer(null)
    setView(null)
    setHighlights(undefined)
    setStatus('playing')
  }, [status])

  /** The mouse did not slip: the move is wrong. */
  const meant = useCallback(() => {
    if (status !== 'slip') return
    setView(null)
    meantIt.current()
  }, [status])

  /** Plays out the rest of the solution move by move; an arrow key takes over from it. */
  const showSolution = useCallback(() => {
    if (!puzzle) return
    // drop pending replies, snap-backs and checks: the replay below plays everything from the real
    // position, an opponent reply still waiting after a correct move included
    clearTimers()
    checkId.current++
    setFailed(true)
    setBranch(null)
    const from = live.current.length - 1
    const whole = playOn(live.current, puzzle.moves.slice(from - base.current))
    show(whole)
    setTrial(null)
    setAnswer(null)
    setHighlights(undefined)
    setView(from)
    if (status !== 'solved' && status !== 'failed') finish('shown')
    whole.slice(from + 1).forEach((s, i) =>
      later(() => {
        if (s.move) playMoveSound(s.move)
        setView(from + 1 + i)
      }, SOLUTION_STEP * (i + 1)),
    )
  }, [puzzle, status, finish])

  const over = status === 'solved' || status === 'failed'
  const newest = steps.length - 1
  // while the line runs, a wrong move and its answer follow the last right one; once it is over the solution does,
  // or the moves tried in its place
  const aside = over ? branch : trial
  const list = aside ? [...steps.slice(0, aside.after + 1), ...aside.steps] : steps
  const last = list.length - 1
  const onTrial = view === null && trial !== null && !branch
  const ply = onTrial ? trial.after + trial.steps.length : (view ?? last)
  const total = Math.max(last, ply)

  /** Shows the position after `to` moves. */
  const goto = (to: number) => {
    if (!puzzle || owner !== puzzle) return
    // the solution stops playing itself out once the solver takes over
    if (over) clearTimers()
    if (aside) {
      const at = Math.max(0, Math.min(last, to))
      const { move } = list[at]
      if (move && at === ply + 1) playMoveSound(move)
      return setView(at === last ? null : at)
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

  /** Back from a move tried out: to the line's position `to`, or the one the move was made from. */
  const toLine = (to?: number) => {
    if (!branch) return to === undefined ? undefined : goto(to)
    checkId.current++
    clearTimers()
    const at = Math.max(0, Math.min(newest, to ?? branch.after))
    setBranch(null)
    setView(at === newest ? null : at)
  }

  /** A move made from any position once the line is over: the engine plays the other side. */
  const tryOut = (from: string, to: string, promotion?: string) => {
    if (branch?.busy) return
    clearTimers()
    const { fen } = list[ply]
    const next = !branch || ply <= branch.after ? steps[ply + 1]?.move : null
    const board = new Chess(fen)
    const m = playUci(board, from + to + pickPromotion(from, to, promotion, next ? uciOf(next) : '', useSettings.getState().autoQueen))
    if (!m) return
    playMoveSound(m)
    setTrial(null)
    setHighlights(undefined)
    const uci = uciOf(m)
    // the solution's own move goes on along the solution
    if (next && uciOf(next) === uci) {
      setBranch(null)
      setView(ply + 1 === newest ? null : ply + 1)
      return
    }
    const kept = branch && ply > branch.after ? branch : { after: ply, steps: [] }
    const { after } = kept
    const tried = [...kept.steps.slice(0, ply - after), stepOf(m)]
    setView(null)
    setBranch({ after, steps: tried, answer: null, busy: true })
    const id = ++checkId.current
    const since = performance.now()
    void refute(fen, uci)
      .catch(() => null)
      .then((found) => {
        if (id !== checkId.current) return
        later(() => {
          const reply = found?.reply
          if (reply) playMoveSound(reply)
          setBranch({ after, steps: reply ? [...tried, stepOf(reply)] : tried, answer: found, busy: false })
        }, Math.max(0, ANSWER_DELAY - (performance.now() - since)))
      })
  }

  const free = over && !!opts.whatIf
  const actions = { solverColor, onMove: free ? tryOut : onMove, hint, showSolution, goto, tryAgain, meant, toLine }
  if (!puzzle || owner !== puzzle)
    return {
      fen: puzzle?.fen ?? '8/8/8/8/8/8/8/8 w - - 0 1',
      lastMove: null,
      status: 'loading' as PuzzleStatus,
      highlights: undefined,
      mark: null,
      failed: false,
      ply: 0,
      total: 0,
      atLive: true,
      canMove: false,
      steps: NO_STEPS,
      base: 0,
      trial: null,
      answer: null,
      misses: 0,
      end: null,
      branch: null,
      wrongs: [],
      free: false,
      ...actions,
    }
  const shown = onTrial ? trial.steps[trial.steps.length - 1] : list[ply]
  /** the newest position: where moves are made, or the wrong move and its answer */
  const atLive = onTrial || ply === last
  // a verdict on the move that led here: the wrong move, or the right one of the solver's
  const tried = branch ? null : (trial?.steps[0] ?? null)
  const wrong = !!tried && status !== 'checking' && status !== 'slip' && shown === tried
  const mine = !!shown.move && shown.move.color === solverColor && ply > base.current && !(branch && ply > branch.after)
  // the cross stays on the wrong piece under the answer, unless the answer took it
  const stands = !!tried && onTrial && status === 'refuted' && shown.last?.[1] !== tried.last?.[1] && !shown.move?.isEnPassant()
  const mark = wrong || stands ? { square: tried.last![1], ok: false } : !tried && mine ? { square: shown.last![1], ok: true } : null
  return {
    fen: shown.fen,
    lastMove: shown.last,
    status,
    // the wrong move stays red under its answer; a hint belongs to the position it was asked in
    highlights: branch ? undefined : tried && (wrong || (onTrial && status === 'refuted')) ? highlights : !tried && atLive ? highlights : undefined,
    /** a tick or a cross on the square of the move shown */
    mark,
    failed,
    ply,
    total,
    atLive,
    /** the solver may move from the position shown */
    canMove: (atLive && (status === 'playing' || status === 'correct')) || (status === 'refuted' && ply === trial?.after),
    /** the line's positions, the lead's before `base` */
    steps,
    base: base.current,
    /** the wrong move on the board and, once found, the opponent's answer */
    trial: trial?.steps ?? null,
    answer,
    misses,
    end,
    /** the moves tried out in place of the solution */
    branch,
    wrongs,
    /** any position shown takes a move of the side to move */
    free,
    ...actions,
  }
}

export type PuzzleState = ReturnType<typeof usePuzzle>
