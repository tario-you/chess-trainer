import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import type { PvLine, Score, SearchResult } from '../../engine/engine'
import { PIECE_VALUE, fenTurn, playUci } from '../../chess/util'
import type { Target } from '../../chess/tactics'

/** What a quiet move is for, in terms of what happens on the board: what it saves or stops, or what comes next. */
export type Purpose =
  /** `threat` was coming, and is now met */
  | { key: 'stopsMate' | 'stopsQueen'; threat: string }
  | { key: 'passer'; piece: Target }
  | { key: 'guards' | 'saves' | 'stops'; piece: Target; threat: string }
  /** what the move wants to do next */
  | { key: 'threatensMate' | 'threatensQueen'; next: string }
  | { key: 'threatens'; next: string; piece: Target }
  /** the moves of the engine's line, up to the one that brings something in */
  | { key: 'planMate' | 'planQueen'; moves: string }
  | { key: 'planWins'; moves: string; piece: Target }

export type Search = (fen: string, movetime: number) => Promise<SearchResult>

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const worth = (p: PieceSymbol) => (p === 'k' ? 100 : PIECE_VALUE[p])

/** A score as one number from `side`'s point of view, mates beyond any material. */
export function pawnsFor(score: Score, side: Color): number {
  const v = score.mate !== undefined ? (score.mate > 0 ? 100 : -100) : (score.cp ?? 0) / 100
  return side === 'w' ? v : -v
}

/** The same position with the other side to move, as if a move were passed; null when that is no legal position. */
export function passed(fen: string): string | null {
  const c = new Chess(fen)
  if (c.inCheck()) return null
  const [placement, turn, castling, , half, full] = fen.split(' ')
  const next = [placement, turn === 'w' ? 'b' : 'w', castling, '-', half, full].join(' ')
  try {
    return new Chess(next).moves().length ? next : null
  } catch {
    return null
  }
}

const takenBy = (m: Move): Target | null => (m.captured ? { piece: m.captured, square: (m.isEnPassant() ? m.to[0] + m.from[1] : m.to) as Square } : null)

/** Points a move costs before it is worth telling as a threat. */
const MATTERS = 1.2

/** What the opponent would have done had `uci` not been played, when it was worth stopping and is now stopped. */
export function readStopped(fen: string, uci: string, now: Score, without: PvLine | undefined): Purpose | null {
  const pass = passed(fen)
  if (!pass || !without?.pv[0]) return null
  const side = fenTurn(fen)
  if (pawnsFor(now, side) - pawnsFor(without.score, side) < MATTERS) return null
  const idle = new Chess(pass)
  const threat = playUci(idle, without.pv[0])
  if (!threat) return null
  const c = new Chess(fen)
  const mine = playUci(c, uci)
  if (!mine) return null
  const met = playUci(new Chess(c.fen()), without.pv[0])
  const san = threat.san
  if (idle.isCheckmate()) return met && met.san.endsWith('#') ? null : { key: 'stopsMate', threat: san }
  const lost = takenBy(threat)
  if (lost) {
    if (lost.square === mine.from) return { key: 'saves', piece: lost, threat: san }
    // a king may not take what is held
    if (!met) return { key: threat.piece === 'k' && c.get(lost.square) && c.attackers(lost.square, side).length ? 'guards' : 'stops', piece: lost, threat: san }
    // still there to be taken: is it held now by more than before?
    const after = new Chess(c.fen())
    playUci(after, without.pv[0])
    const held = (b: Chess) => b.attackers(threat.to, side).length
    return !met.san.endsWith('#') && held(after) > held(idle) && worth(threat.piece) >= worth(lost.piece) ? { key: 'guards', piece: lost, threat: san } : null
  }
  if (threat.promotion) return met ? null : { key: 'stopsQueen', threat: san }
  return null
}

/** What the side that just played `uci` would do if it could move again. */
export function readThreat(fen: string, uci: string, now: Score, again: PvLine | undefined): Purpose | null {
  const c = new Chess(fen)
  const side = fenTurn(fen)
  if (!playUci(c, uci) || !again?.pv[0]) return null
  const pass = passed(c.fen())
  if (!pass) return null
  const b = new Chess(pass)
  const next = playUci(b, again.pv[0])
  if (!next) return null
  if (b.isCheckmate()) return { key: 'threatensMate', next: next.san }
  if (pawnsFor(again.score, side) - pawnsFor(now, side) < MATTERS && pawnsFor(now, side) < 3) return null
  if (next.promotion) return { key: 'threatensQueen', next: next.san }
  const piece = takenBy(next)
  // a piece that would only be traded is no threat
  if (!piece || (b.attackers(next.to, other(side)).length && worth(next.piece) >= worth(piece.piece))) return null
  return { key: 'threatens', next: next.san, piece }
}

/** A pawn move by a pawn that no enemy pawn can stop any more. */
function readPasser(m: Move, c: Chess): Purpose | null {
  if (m.piece !== 'p' || m.captured) return null
  const file = m.to.charCodeAt(0)
  const ahead = (rank: number) => (m.color === 'w' ? rank > Number(m.to[1]) : rank < Number(m.to[1]))
  const stopped = c.board().flat().some((p) => p?.type === 'p' && p.color !== m.color && Math.abs(p.square.charCodeAt(0) - file) < 2 && ahead(Number(p.square[1])))
  return stopped ? null : { key: 'passer', piece: { piece: 'p', square: m.to } }
}

/** How many of its own moves a plan may take. */
const PLAN = 5

/** Where the engine's line leads: the moves up to the first that mates, queens or wins something for good. */
export function readPlan(fen: string, pv: string[]): Purpose | null {
  const c = new Chess(fen)
  const side = c.turn()
  const mine: string[] = []
  let balance = 0
  for (let i = 0; i < pv.length; i++) {
    const m = playUci(c, pv[i])
    if (!m) return null
    if (m.captured) balance += (m.color === side ? 1 : -1) * worth(m.captured)
    if (m.color !== side) continue
    mine.push(m.san)
    if (mine.length > PLAN) return null
    if (mine.length < 2) continue
    const moves = mine.join(', ')
    if (c.isCheckmate()) return { key: 'planMate', moves }
    if (m.promotion === 'q' && !c.attackers(m.to, other(side)).length) return { key: 'planQueen', moves }
    const piece = takenBy(m)
    // won, not traded: the line has gone on far enough to show it is not taken back
    if (piece && balance > 0 && pv[i + 1] && pv[i + 1].slice(2, 4) !== m.to) return { key: 'planWins', moves, piece }
  }
  return null
}

/** Searches for what `uci` from `fen` is for; null when it cannot be put plainly. `line` is the engine's line that starts with it. */
export async function purposeOf(fen: string, uci: string, line: PvLine, search: Search, movetime = 150): Promise<Purpose | null> {
  const c = new Chess(fen)
  const m = playUci(c, uci)
  if (!m) return null
  // a capture speaks for itself: it is neither a retreat nor a threat, only what comes after it is left to tell
  if (!m.captured) {
    const pass = passed(fen)
    const stopped = pass && readStopped(fen, uci, line.score, (await search(pass, movetime)).lines[0])
    if (stopped) return stopped
    const again = passed(c.fen())
    const threat = again && readThreat(fen, uci, line.score, (await search(again, movetime)).lines[0])
    if (threat) return threat
  }
  const plan = readPlan(fen, line.pv)
  return plan?.key === 'planMate' || plan?.key === 'planQueen' ? plan : (readPasser(m, c) ?? plan)
}
