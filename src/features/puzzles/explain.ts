import { useLayoutEffect, useRef, useState } from 'react'
import { Chess, type Color } from 'chess.js'
import type { Score, SearchResult } from '../../engine/engine'
import { fenTurn, uciLineToSan } from '../../chess/util'
import { useSettings } from '../../settings'
import type { Puzzle } from './puzzlesData'
import type { PuzzleState } from './usePuzzle'
import { inTurn, quietly } from './why'

/**
 * "Explain": the puzzle just played in plain words, from the Claude Code of the Mac the app runs on
 * (mac/explain.swift); a phone asks the Mac app near it (ios/Mac.swift). It is told what Stockfish found, so it explains lines and does not have to find any.
 */
type Problem = 'missing' | 'signedOut' | 'failed' | 'away'
type Reply = { text: string } | { why: Problem; said?: string }
interface Bridge {
  postMessage(m: { id: string; ask: string; system: string } | { stop: string }): Promise<Reply>
}
const bridge = (): Bridge | undefined => (globalThis as { webkit?: { messageHandlers?: { explain?: Bridge } } }).webkit?.messageHandlers?.explain

const NAMES = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' } as const
const sideName = (c: Color) => (c === 'w' ? 'White' : 'Black')

function pieces(fen: string, color: Color): string {
  const all = new Chess(fen).board().flat().flatMap((p) => (p?.color === color ? [p] : []))
  return `${sideName(color)}: ${(Object.keys(NAMES) as (keyof typeof NAMES)[]).flatMap((k) => all.filter((p) => p.type === k).map((p) => `${NAMES[k]} ${p.square}`)).join(', ')}`
}

function scoreFor(s: Score, side: Color): string {
  const sign = side === 'w' ? 1 : -1
  if (s.mate !== undefined) return s.mate * sign > 0 ? `mate in ${Math.abs(s.mate)} for you` : `mate in ${Math.abs(s.mate)} against you`
  const v = ((s.cp ?? 0) * sign) / 100
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}`
}

/** What is known about the puzzle, as the question's facts. `search` is Stockfish with several lines. */
export async function factsOf(pz: Pick<PuzzleState, 'steps' | 'base' | 'solverColor' | 'branch' | 'wrongs'>, search: (fen: string, lines: number, movetime: number) => Promise<SearchResult>): Promise<string> {
  const { steps, base, solverColor: me, branch, wrongs } = pz
  const start = steps.findIndex((s, i) => i >= base && fenTurn(s.fen) === me)
  const moves = steps.slice(start + 1).flatMap((s) => (s.move ? [s.move] : []))
  const told = (list: { color: Color; san: string }[]) => list.map((m) => `${sideName(m.color)} ${m.san}`).join(', ')
  const lines = async (fen: string, movetime: number, count = 4) => {
    const r = await search(fen, count, movetime)
    return r.lines.map((l) => `  ${scoreFor(l.score, me)}: ${uciLineToSan(fen, l.pv, 7).join(' ')}`).join('\n')
  }
  const out = [
    `You are ${sideName(me)}.`,
    `The puzzle's position, ${sideName(me)} to move${steps[start].move ? `, after ${sideName(steps[start].move.color)} played ${steps[start].move.san}` : ''}:`,
    pieces(steps[start].fen, 'w'),
    pieces(steps[start].fen, 'b'),
    `The solution: ${told(moves)}.`,
  ]
  for (const m of moves) if (m.captured) out.push(`${m.san} takes a ${NAMES[m.captured]}.`)
  for (const w of wrongs) out.push(`You first tried ${w.move}, which was wrong${w.reply ? `; the best answer is ${w.reply}` : ''}.`)
  out.push('Stockfish, in pawns from your side, best moves first:')
  let first = true
  for (let i = start; i < steps.length - 1 && i < start + 7; i += 2) {
    out.push(`${first ? 'At the start' : `After ${told(moves.slice(0, i - start))}`}:`, await lines(steps[i].fen, first ? 600 : 250, first ? 5 : 3))
    first = false
  }
  if (branch) {
    const from = steps[branch.after]
    out.push(`Now you ask what would have happened with other moves. From the position ${branch.after === start ? 'at the start' : `after ${told(moves.slice(0, branch.after - start))}`} you tried: ${told(branch.steps.flatMap((s) => (s.move ? [s.move] : [])))} (the other side's moves are Stockfish's best answers).`)
    out.push('Stockfish where that stands now:', await lines((branch.steps.at(-1) ?? from).fen, 400, 2))
  }
  return out.join('\n')
}

export const systemOf = (rating: number, me: Color, lang: string, branch: boolean) =>
  `You explain a chess puzzle to the person who just played it. They are rated about ${rating} on puzzles, played ${sideName(me)}, and did not understand what happened.
Answer in ${new Intl.DisplayNames(['en'], { type: 'language' }).of(lang) ?? 'English'}, at most 80 words, in two or three short paragraphs of short plain sentences, to "you". No heading, list, bold, move number or score. Write moves as they are given, like Qxb1+.
${branch ? 'Explain what comes of the moves they tried instead, and why the solution is better or as good.' : 'Say first what the position offered (what was loose, stuck or exposed), then what each move does about it, then why the most tempting other move is worse.'}
Say what a chess term means in the same breath you use it.
Stockfish's lines are right. Take every claim about what is taken, protected or lost from them and from the list of pieces, and add no lines of your own.`

const KEPT = 'oc-explained'
const MOST = 60
type Said = [key: string, text: string][]
function said(): Said {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? '[]') as Said
  } catch {
    return []
  }
}

export interface Explainer {
  open: boolean
  busy: boolean
  text: string
  problem: Problem | null
  toggle: () => void
}

/** The explanation of the puzzle on the board, or of the moves tried in its place; null where there is no Claude Code to ask, or nothing to tell yet. */
export function useExplain(puzzle: Puzzle | null, pz: PuzzleState, rating: number): Explainer | null {
  const lang = useSettings((s) => s.lang)
  const over = pz.status === 'solved' || pz.status === 'failed'
  const tried = pz.branch?.steps.map((s) => s.move?.san).join(' ')
  const key = puzzle && over ? [puzzle.id, pz.branch ? `${pz.branch.after} ${tried}` : '', lang].join('|') : null
  const [at, setAt] = useState<{ key: string; text: string; busy: boolean; problem: Explainer['problem'] } | null>(null)
  const asked = useRef<string | null>(null)
  const now = useRef(key)
  now.current = key
  // an answer nobody is waiting for any more is not written to its end. At once, not after the frame: a press that
  // comes first would have its own question dropped
  useLayoutEffect(
    () => () => {
      if (asked.current) void bridge()?.postMessage({ stop: asked.current })
      asked.current = null
    },
    [key],
  )
  if (!key || !bridge()) return null
  const mine = at?.key === key ? at : null

  const ask = async () => {
    const id = crypto.randomUUID()
    asked.current = id
    const mineStill = () => asked.current === id && now.current === key
    setAt({ key, text: '', busy: true, problem: null })
    const facts = await inTurn(() => factsOf(pz, (fen, multipv, movetime) => quietly(fen, movetime, multipv)))
    if (!mineStill()) return
    ;(window as { explainPart?: (id: string, text: string) => void }).explainPart = (from, text) => {
      if (from === id && mineStill()) setAt({ key, text: plain(text), busy: true, problem: null })
    }
    const r = await bridge()!
      .postMessage({ id, ask: facts, system: systemOf(rating, pz.solverColor, lang, !!pz.branch) })
      .catch((): Reply => ({ why: 'failed' }))
    if (!mineStill()) return
    asked.current = null
    if (!('text' in r)) {
      console.warn('explain', r.why, r.said)
      return setAt({ key, text: '', busy: false, problem: r.why })
    }
    const text = plain(r.text)
    setAt({ key, text, busy: false, problem: null })
    try {
      localStorage.setItem(KEPT, JSON.stringify([...said().filter(([k]) => k !== key), [key, text]].slice(-MOST)))
    } catch {
      // no room: it is asked again next time
    }
  }
  return {
    open: !!mine,
    busy: !!mine?.busy,
    text: mine?.text ?? '',
    problem: mine?.problem ?? null,
    toggle: () => {
      if (mine) {
        if (asked.current) void bridge()?.postMessage({ stop: asked.current })
        asked.current = null
        return setAt(null)
      }
      const had = said().find(([k]) => k === key)?.[1]
      if (had) setAt({ key, text: had, busy: false, problem: null })
      else void ask()
    },
  }
}

/** The answer without the marks of a chat window. */
const plain = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/^#+ /gm, '')
