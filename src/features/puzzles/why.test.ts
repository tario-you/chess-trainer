import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { playUci } from '../../chess/util'
import { bestmoveOf, lineCollector } from '../../engine/info'
import { findWhy, readRefutation, spoils, whyOpening, whyRight } from './why'
import { readPlan, readStopped, readThreat } from './purpose'

/** The app's own Stockfish, run by node. */
function stockfish() {
  const e = spawn('node', ['node_modules/stockfish/bin/stockfish-19-lite-single.js'])
  let take: ((line: string) => void) | null = null
  let rest = ''
  e.stdout.on('data', (d) => {
    const lines = (rest + d).split('\n')
    rest = lines.pop()!
    for (const l of lines) take?.(l.trim())
  })
  const best = (fen: string, movetime: number) =>
    new Promise<ReturnType<ReturnType<typeof lineCollector>['result']>>((done) => {
      const found = lineCollector(fen.split(' ')[1] === 'w', 2)
      take = (l) => {
        if (!found.take(l)) return
        take = null
        done(found.result(bestmoveOf(l)))
      }
      e.stdin.write(`setoption name MultiPV value 2\nposition fen ${fen}\ngo movetime ${movetime}\n`)
    })
  return { best, quit: () => e.kill() }
}

describe('why a right move works', () => {
  it('names the pin that makes a mate a mate', () => {
    // the pawn on e7 sees the knight on d6, and the queen on e3 holds it to the king
    const fen = '3qkb1r/1b1pppp1/pp3n2/nN4B1/2r5/P3QNP1/1P2PPB1/R4RK1 w k - 0 1'
    expect(whyRight(fen, 'b5d6')).toEqual({ key: 'matePinned', piece: { piece: 'p', square: 'e7' }, checker: { piece: 'n', square: 'd6' } })
  })

  it('tells the other mates apart', () => {
    expect(whyRight('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d8').key).toBe('mateBackRank')
    expect(whyRight('6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1', 'g5f7').key).toBe('mateSmothered')
    expect(whyRight('6k1/5p2/5K2/8/8/8/8/6Q1 w - - 0 1', 'g1g7')).toMatchObject({ key: 'mateProtected', guard: { piece: 'k' } })
  })

  it('names forks, skewers, opened lines and free pieces', () => {
    expect(whyRight('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'b5c7')).toMatchObject({ key: 'fork' })
    expect(whyRight('7q/8/8/4k3/8/8/8/B3K3 w - - 0 1', 'a1b2')).toMatchObject({ key: 'skewer', front: { piece: 'k' }, behind: { piece: 'q' } })
    expect(whyRight('4k3/8/8/2r5/8/1N6/8/4K3 w - - 0 1', 'b3c5')).toEqual({ key: 'takesFree', piece: { piece: 'r', square: 'c5' } })
    expect(whyRight('3q3k/8/8/8/3N4/8/8/3RK3 w - - 0 1', 'd4f5')).toMatchObject({ key: 'discovered', slider: { square: 'd1' }, target: { square: 'd8' } })
  })

  it('says what a sacrifice was for', () => {
    // the queen is given on g8 to box the king in, and the knight mates
    const fen = '5r1k/6pp/7N/8/8/1Q6/8/6K1 w - - 0 1'
    expect(whyRight(fen, 'b3g8', 'f8g8', 'h6f7')).toMatchObject({ key: 'sacrifice', reply: 'Rxg8', next: 'Nf7#' })
  })
})

describe('a move with mate to follow', () => {
  it('is told by the mate, not by a pin or a fork on the way', () => {
    // the rook's check also holds the bishop on c8 in front of the rook on a8
    expect(whyRight('r1b3k1/5ppp/8/8/8/4r3/3R4/3R2K1 w - - 0 1', 'd2d8', 'e3e8', 'd8e8')).toEqual({ key: 'check', next: 'Rxe8#' })
    expect(whyRight('6k1/5ppp/8/8/8/2r5/3R4/3R2K1 w - - 0 1', 'd2d7', 'c3a3', 'd7d8')).toMatchObject({ key: 'setsUp', next: 'Rd8#' })
  })
})

describe('a move the board says nothing about', () => {
  const line = (pv: string, cp: number, multipv = 1) => ({ multipv, depth: 20, score: { cp }, pv: pv.split(' ') })

  it('is told by what was coming: a mate, a capture, a queen', () => {
    // the pawn on h5 walks away from the king that was about to take it
    const walks = '8/8/6K1/7p/5k2/7P/8/8 b - - 1 41'
    expect(readStopped(walks, 'h5h4', { cp: -500 }, line('g6h5', 300))).toEqual({ key: 'saves', piece: { piece: 'p', square: 'h5' }, threat: 'Kxh5' })
    // the king steps up to its pawn
    expect(readStopped('8/8/8/3k4/8/2p5/2K5/8 b - - 0 1', 'd5c4', { cp: -400 }, line('c2c3', 0))).toEqual({ key: 'guards', piece: { piece: 'p', square: 'c3' }, threat: 'Kxc3' })
    expect(readStopped('6k1/5ppp/8/8/8/8/r4PPP/6K1 w - - 0 1', 'h2h3', { cp: -400 }, { ...line('a2a1', 0), score: { mate: -1 } })).toEqual({ key: 'stopsMate', threat: 'Ra1#' })
    // nothing was coming that the move changes
    expect(readStopped(walks, 'h5h4', { cp: 300 }, line('g6h5', 300))).toBeNull()
  })

  it('is told by what it wants next, or by where the line leads', () => {
    expect(readThreat('8/8/5K2/8/5k1p/7P/8/8 b - - 1 42', 'f4g3', { cp: -500 }, line('g3h3', -700))).toEqual({ key: 'threatens', next: 'Kxh3', piece: { piece: 'p', square: 'h3' } })
    expect(readThreat('5k2/2PK4/8/8/3N4/8/8/2r5 w - - 5 94', 'd4c6', { cp: 500 }, line('c7c8q', 1200))).toEqual({ key: 'threatensQueen', next: 'c8=Q+' })
    expect(readPlan('4k3/4P3/8/3K4/6p1/8/8/8 b - - 1 62', 'g4g3 d5e6 g3g2 e6d6 g2g1q d6c6'.split(' '))).toEqual({ key: 'planQueen', moves: 'g3, g2, g1=Q' })
    // a trade is no plan
    expect(readPlan('4k3/3r4/8/8/8/8/3R4/3RK3 w - - 0 1', 'd2d7 e8d7'.split(' '))).toBeNull()
  })

  it('is told by its only alternative being none, or by what an opening move is for', async () => {
    const none = async () => ({ bestmove: null, lines: [], depth: 0 })
    expect((await findWhy('7k/8/8/8/8/8/5q2/7K w - - 0 1', 'h1h1', none))?.key).toBe('strongest')
    expect((await findWhy('k7/8/8/8/8/8/1r6/K7 w - - 0 1', 'a1b2', none))?.key).toBe('onlyLegal')
    expect(whyOpening('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'g1f3')).toEqual({ key: 'develops', piece: { piece: 'n', square: 'f3' } })
    expect(whyOpening('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'e2e4')).toEqual({ key: 'centre' })
    expect(whyOpening('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1')).toEqual({ key: 'castles' })
    expect(whyOpening('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'a2a3')).toBeNull()
  })
})

describe('what a line wins', () => {
  it('leaves even trades out', () => {
    const c = new Chess('r3k2r/8/8/1N6/8/8/8/R3K3 w - - 0 1')
    const moves = ['b5c7', 'e8d7', 'c7a8', 'h8a8', 'a1a8'].map((u) => playUci(c, u)!)
    expect(spoils(moves, 'w')).toEqual({ won: ['r', 'r'], lost: ['n'] })
  })
})

describe('the answer to a wrong move', () => {
  it('names a mate that is allowed, a piece that is taken and a stalemate', () => {
    expect(readRefutation('6k1/5ppp/8/8/8/8/r4PPP/3R2K1 w - - 0 1', 'd1d7', ['a2a1', 'd7d1', 'a1d1'], { mate: -2 })).toMatchObject({ mates: false, reason: { key: 'backRank' } })
    const hung = readRefutation('4k3/8/8/3p4/8/8/8/3QK3 w - - 0 1', 'd1d5', [], null)
    expect(hung.reply).toBeNull()
    expect(readRefutation('7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', 'f1f7', [], null).standing).toBe('stalemate')
    const lost = readRefutation('3rk3/8/8/8/8/8/3Q4/4K3 w - - 0 1', 'd2d7', ['d8d7'], { cp: -500 })
    expect(lost.reply?.san).toBe('Rxd7')
    expect(lost.standing).toBe('worse')
    expect(lost.reason ?? lost.takes).not.toBeNull()
  })

  it('says what a quiet answer is up to', () => {
    // the knight goes to g4 and looks at the queen on e3
    const quiet = readRefutation('3qkb1r/1b1pppp1/pp3n2/nN4B1/2r5/P3QNP1/1P2PPB1/R4RK1 w k - 0 1', 'b5a7', ['f6g4', 'e3d2', 'g4f2'], { cp: -200 })
    expect(quiet).toMatchObject({ takes: null, idea: { key: 'attacks', piece: { piece: 'q', square: 'e3' } }, standing: 'worse' })
  })
})

describe('the puzzles in the app', () => {
  it('have a real reason for each move of the solution, from the board or from the engine', async () => {
    const index = JSON.parse(readFileSync('public/data/puzzles/index.json', 'utf8')) as { buckets: Record<string, number> }
    const count: Record<string, number> = {}
    const vague: [string, string][] = []
    let n = 0
    for (const b of Object.keys(index.buckets)) {
      const rows = JSON.parse(readFileSync(`public/data/puzzles/r${b}.json`, 'utf8')) as [string, string, string][]
      for (let i = 0; i < rows.length; i += Math.ceil(rows.length / 2)) {
        const c = new Chess(rows[i][1])
        const moves = rows[i][2].split(' ')
        playUci(c, moves[0])
        for (let k = 1; k < moves.length; k += 2) {
          const why = whyRight(c.fen(), moves[k], moves[k + 1], moves[k + 2])
          count[why.key] = (count[why.key] ?? 0) + 1
          if (why.key === 'strongest') vague.push([c.fen(), moves[k]])
          n++
          playUci(c, moves[k])
          if (moves[k + 1]) playUci(c, moves[k + 1])
        }
      }
    }
    if (process.env.SHOW) console.log(n, Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((100 * v) / n).toFixed(1)}%`).join(', '))
    expect(vague.length / n).toBeLessThan(0.1)
    const engine = stockfish()
    const left: string[] = []
    for (const [fen, uci] of vague) {
      const why = await findWhy(fen, uci, engine.best)
      if (why?.key === 'strongest') left.push(`${fen} ${uci}`)
    }
    engine.quit()
    if (process.env.SHOW) console.log(`${vague.length} asked of the engine, ${left.length} left`, left)
    // a king that only waits, now and then
    expect(left.length / n).toBeLessThan(0.01)
  }, 60_000)
})
