import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { sharedEngine, type Score, type SearchResult } from '../../engine/engine'
import { PIECE_VALUE, playUci, uciOf } from '../../chess/util'
import { discoveredAfter, forkAfter, isBackRankMate, pinAfter, skewerAfter, trappedAfter, type Target } from '../../chess/tactics'
import { explainMove, type Explanation } from '../review/explain'
import { purposeOf, type Purpose, type Search } from './purpose'

/** Why a move of the solution works, read off the board. */
export type Reason =
  | { key: 'mate' | 'mateSmothered' | 'mateBackRank' | 'mateDouble' }
  | { key: 'matePinned'; piece: Target; checker: Target }
  | { key: 'mateProtected'; checker: Target; guard: Target }
  | { key: 'fork'; targets: Target[] }
  | { key: 'pin'; pinned: Target; behind: Target }
  | { key: 'skewer'; front: Target; behind: Target }
  | { key: 'discovered'; slider: Target; target: Target }
  | { key: 'sacrifice'; piece: Target; reply: string; next: string }
  | { key: 'takesFree' | 'takesMore' | 'takes' | 'attacks' | 'trapped'; piece: Target }
  | { key: 'threatMate'; next: string }
  | { key: 'forced'; reply: string }
  | { key: 'forcedThen'; reply: string; next: string }
  | { key: 'check' | 'setsUp'; next: string }
  | { key: 'develops'; piece: Target }
  /** the engine's reasons, for a move the board alone says nothing about */
  | Purpose
  | { key: 'promotes' | 'castles' | 'centre' | 'onlyLegal' | 'strongest' }

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w')
const value = (p: PieceSymbol) => (p === 'k' ? 100 : PIECE_VALUE[p])

function kingOf(c: Chess, color: Color): Square {
  return c.findPiece({ type: 'k', color })[0]
}

/** What makes this mate a mate: the thing a player would point at. */
function whyMate(c: Chess): Reason {
  const loser = c.turn()
  const king = kingOf(c, loser)
  const checkers = c.attackers(king, other(loser))
  if (checkers.length > 1) return { key: 'mateDouble' }
  const at = checkers[0]
  const checker: Target = { piece: c.get(at)!.type, square: at }
  // a piece that sees the checker and may not take it is pinned
  const stuck = c.attackers(at, loser).find((sq) => sq !== king)
  if (stuck) return { key: 'matePinned', piece: { piece: c.get(stuck)!.type, square: stuck }, checker }
  const around: Square[] = []
  for (const df of [-1, 0, 1])
    for (const dr of [-1, 0, 1]) {
      const sq = String.fromCharCode(king.charCodeAt(0) + df) + (Number(king[1]) + dr)
      if ((df || dr) && /^[a-h][1-8]$/.test(sq)) around.push(sq as Square)
    }
  if (checker.piece === 'n' && around.every((sq) => c.get(sq)?.color === loser)) return { key: 'mateSmothered' }
  if (isBackRankMate(c, checker)) return { key: 'mateBackRank' }
  if (around.includes(at)) {
    const guard = c.attackers(at, other(loser))[0]
    if (guard) return { key: 'mateProtected', checker, guard: { piece: c.get(guard)!.type, square: guard } }
  }
  return { key: 'mate' }
}

/** The mate the side that just moved would play if it could move again. */
function mateThreat(c: Chess): string | null {
  if (c.inCheck()) return null
  const [placement, turn, castling, , half, full] = c.fen().split(' ')
  try {
    const again = new Chess([placement, turn === 'w' ? 'b' : 'w', castling, '-', half, full].join(' '))
    return again.moves().find((san) => san.endsWith('#')) ?? null
  } catch {
    return null
  }
}

/**
 * Why the move `uci` from `fen` is right, in one reason: the plainest one that is true. `reply` and `next`
 * are the moves of the solution after it.
 */
export function whyRight(fen: string, uci: string, reply?: string, next?: string): Reason {
  const before = new Chess(fen)
  const mover = before.turn()
  const c = new Chess(fen)
  const m = playUci(c, uci)
  if (!m) return { key: 'strongest' }
  if (c.isCheckmate()) return whyMate(c)
  const taken: Target | null = m.captured ? { piece: m.captured, square: (m.isEnPassant() ? m.to[0] + m.from[1] : m.to) as Square } : null

  const after = new Chess(c.fen())
  const answer = reply ? playUci(after, reply) : null
  const follow = answer && next ? playUci(after, next) : null
  // taken back at a loss, and the solution goes on: the piece was given up for what follows
  if (answer?.captured && answer.to === m.to && follow && value(m.piece) > (taken ? value(taken.piece) : 0))
    return { key: 'sacrifice', piece: { piece: m.piece, square: m.to }, reply: answer.san, next: follow.san }
  // mate next outweighs whatever else the move does on the way
  if (follow?.san.endsWith('#')) return { key: c.inCheck() ? 'check' : 'setsUp', next: follow.san }
  if (m.promotion === 'q') return { key: 'promotes' }

  const fork = forkAfter(fen, uci)
  if (fork) return { key: 'fork', targets: fork.targets }
  const skewer = skewerAfter(fen, uci)
  if (skewer) return { key: 'skewer', ...skewer }
  const open = discoveredAfter(fen, uci)
  if (open) return { key: 'discovered', ...open }
  if (taken && !before.attackers(taken.square, other(mover)).length) return { key: 'takesFree', piece: taken }
  if (taken && value(taken.piece) > value(m.piece)) return { key: 'takesMore', piece: taken }
  const pin = pinAfter(fen, uci)
  if (pin) return { key: 'pin', ...pin }
  const mate = mateThreat(c)
  if (mate) return { key: 'threatMate', next: mate }
  const trapped = trappedAfter(fen, uci)
  if (trapped) return { key: 'trapped', piece: trapped }
  if (answer && c.moves().length === 1) return follow ? { key: 'forcedThen', reply: answer.san, next: follow.san } : { key: 'forced', reply: answer.san }
  if (taken && !follow) return { key: 'takes', piece: taken }
  if (follow && c.inCheck()) return { key: 'check', next: follow.san }
  // one thing worth taking, newly attacked by the piece that moved
  for (const row of c.board())
    for (const p of row) {
      if (!p || p.color === mover || p.type === 'k' || p.type === 'p' || !c.attackers(p.square, mover).includes(m.to)) continue
      if (value(p.type) > value(m.piece) || !c.attackers(p.square, other(mover)).length) return { key: 'attacks', piece: { piece: p.type, square: p.square } }
    }
  if (follow) return { key: 'setsUp', next: follow.san }
  return { key: 'strongest' }
}

/** What an opening move is for, when it does nothing sharper. */
export function whyOpening(fen: string, uci: string): Reason | null {
  const m = playUci(new Chess(fen), uci)
  if (!m) return null
  if (m.isKingsideCastle() || m.isQueensideCastle()) return { key: 'castles' }
  const home = m.color === 'w' ? '1' : '8'
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home) return { key: 'develops', piece: { piece: m.piece, square: m.to } }
  if (m.piece === 'p' && 'cde'.includes(m.to[0]) && '45'.includes(m.to[1])) return { key: 'centre' }
  return null
}

/** Reasons that say little: the engine is asked for a better one. */
export const VAGUE = new Set<Reason['key']>(['strongest', 'setsUp'])

/** Why `uci` is right, with an engine to ask; null when a newer search cut it short. The reason the board gave, `known`, stands when nothing plainer is found. */
export async function findWhy(fen: string, uci: string, search: Search, known?: Reason): Promise<Reason | null> {
  const c = new Chess(fen)
  if (c.moves().length === 1) return { key: 'onlyLegal' }
  if (!playUci(c, uci) || c.isGameOver()) return known ?? { key: 'strongest' }
  let cut = false
  const ask: Search = async (at, movetime) => {
    const r = await search(at, movetime)
    if (r.stopped) cut = true
    return r
  }
  const after = (await ask(c.fen(), 300)).lines[0]
  if (cut || !after) return cut ? null : (known ?? { key: 'strongest' })
  const line = { ...after, pv: [uci, ...after.pv] }
  const board = whyRight(fen, uci, line.pv[1], line.pv[2])
  if (!VAGUE.has(board.key)) return board
  const purpose = await purposeOf(fen, uci, line, ask)
  return cut ? null : (purpose ?? known ?? board)
}

const best = new Map<string, Reason>()

/** One at a time: a search started while another runs would cut it short. */
let turn: Promise<unknown> = Promise.resolve()
export function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const mine = turn.then(job, job)
  turn = mine.catch(() => undefined)
  return mine
}

/** The answer a player is waiting for: it goes before what the panel wants to know, which waits and starts over. */
let urgent: Promise<unknown> | null = null

/** A search for the panel. One cut short by the player's own move is made again after it. */
export async function quietly(fen: string, movetime: number, multipv = 1): Promise<SearchResult> {
  for (;;) {
    while (urgent) await urgent
    const r = await sharedEngine().search(fen, { movetime, multipv })
    if (!r.stopped || !urgent) return r
  }
}

/** Asks Stockfish why a move is right when the board alone does not say; null when a newer search took its place. */
export async function whyBest(fen: string, uci: string, known?: Reason): Promise<Reason | null> {
  const id = `${fen} ${uci}`
  const had = best.get(id)
  if (had) return had
  const why = await inTurn(() => findWhy(fen, uci, quietly, known))
  if (why) best.set(id, why)
  return why
}

/** What a line wins and gives up for the side that starts it, most valuable first. */
export function spoils(moves: Move[], side: Color): { won: PieceSymbol[]; lost: PieceSymbol[] } {
  const won: PieceSymbol[] = []
  const lost: PieceSymbol[] = []
  for (const m of moves) if (m.captured) (m.color === side ? won : lost).push(m.captured)
  // an even trade is nobody's gain
  for (const p of lost.slice()) {
    const i = won.indexOf(p)
    if (i < 0) continue
    won.splice(i, 1)
    lost.splice(lost.indexOf(p), 1)
  }
  const down = (a: PieceSymbol, b: PieceSymbol) => value(b) - value(a)
  return { won: won.sort(down), lost: lost.sort(down) }
}

/** Where a wrong move leaves the solver, by the engine. */
export type Standing = 'slowMate' | 'winning' | 'even' | 'worse' | 'stalemate'

/** The opponent's best answer to a wrong move and what it does. */
export interface Refutation {
  /** null when the wrong move ended the game itself, or the engine gave no answer */
  reply: Move | null
  /** a named reason (mate, a fork, a hanging piece); null when there is only the standing */
  reason: Explanation | null
  /** what the reply takes, when nothing better names the trouble */
  takes: Target | null
  /** what the reply is up to when it takes nothing: an attack, a fork, a threat of mate; null when the board does not tell */
  idea: Reason | null
  mates: boolean
  standing: Standing | null
  score: Score | null
}

/** Centipawns from the solver's side past which the game counts as won, and as lost. */
const WINNING = 250
const WORSE = -120

export function standingOf(score: Score, solver: Color): Standing {
  const sign = solver === 'w' ? 1 : -1
  if (score.mate !== undefined) return score.mate * sign > 0 ? 'slowMate' : 'worse'
  const cp = (score.cp ?? 0) * sign
  return cp >= WINNING ? 'winning' : cp <= WORSE ? 'worse' : 'even'
}

/** Reads the engine's line after the wrong move `uci`: pure, so it can be tested without an engine. */
export function readRefutation(fen: string, uci: string, pv: string[], score: Score | null): Refutation {
  const c = new Chess(fen)
  const solver = c.turn()
  const m = playUci(c, uci)
  const none: Refutation = { reply: null, reason: null, takes: null, idea: null, mates: false, standing: null, score }
  if (!m) return none
  if (c.isStalemate() || c.isInsufficientMaterial()) return { ...none, standing: 'stalemate' }
  const reply = pv[0] ? playUci(c, pv[0]) : null
  if (!reply || !score) return { ...none, reply }
  const mates = c.isCheckmate()
  const reason = mates
    ? null
    : explainMove({ ply: 1, san: m.san, uci: uciOf(m), color: solver, quality: 'blunder', loss: 0, accuracy: 0, bestUci: null, bestSan: null, scoreAfter: score }, fen, undefined, pv)
  const takes: Target | null = reply.captured ? { piece: reply.captured, square: reply.to } : null
  // the hanging piece is the one just taken: the capture says it
  const taken = reason?.key === 'hangs' && takes?.square === reason.square
  const idea = mates || reason || takes ? null : whyRight(reply.before, uciOf(reply), pv[1], pv[2])
  return { reply, idea: idea?.key === 'strongest' ? null : idea, reason: taken ? null : reason, takes: mates || (reason && !taken) ? null : takes, mates, standing: mates ? null : standingOf(score, solver), score }
}

/** Asks Stockfish what the opponent does about a move; quick, since a player is waiting for it. */
export function refute(fen: string, uci: string): Promise<Refutation> {
  const mine = answerTo(fen, uci)
  const over = mine
    .catch(() => undefined)
    .then(() => {
      if (urgent === over) urgent = null
    })
  urgent = over
  return mine
}

async function answerTo(fen: string, uci: string): Promise<Refutation> {
  const ask: Search = (at, movetime) => sharedEngine().search(at, { movetime })
  const c = new Chess(fen)
  if (!playUci(c, uci) || c.isGameOver()) return readRefutation(fen, uci, [], null)
  const at = c.fen()
  const r = await ask(at, 400)
  const line = r.lines[0]
  const found = readRefutation(fen, uci, line?.pv.length ? line.pv : r.bestmove ? [r.bestmove] : [], line?.score ?? null)
  if (r.stopped || !line || !found.reply || found.mates || found.reason || found.takes || (found.idea && !VAGUE.has(found.idea.key))) return found
  const purpose = await purposeOf(at, uciOf(found.reply), line, ask, 100)
  return purpose ? { ...found, idea: purpose } : found
}
