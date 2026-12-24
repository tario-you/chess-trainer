import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { readFileSync } from 'node:fs'
import { playUci } from '../../chess/util'
import { readRefutation, spoils, whyRight } from './why'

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
})

describe('the puzzles in the app', () => {
  it('have a reason for each move of the solution, and nearly all of them name something', () => {
    const index = JSON.parse(readFileSync('public/data/puzzles/index.json', 'utf8')) as { buckets: Record<string, number> }
    const count: Record<string, number> = {}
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
          n++
          playUci(c, moves[k])
          if (moves[k + 1]) playUci(c, moves[k + 1])
        }
      }
    }
    if (process.env.SHOW) console.log(n, Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${((100 * v) / n).toFixed(1)}%`).join(', '))
    expect((count.strongest ?? 0) / n).toBeLessThan(0.1)
  }, 60_000)
})
