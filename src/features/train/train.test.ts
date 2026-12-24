import { describe, expect, it } from 'vitest'
import type { PuzzleAttemptRow } from '../../db/db'
import type { Puzzle } from '../puzzles/puzzlesData'
import { comebacks, motifOrder, pickNext, type Source } from './pick'
import { MOTIFS, chance, learn, levelOf, motifRating, motifRows, newSkill, offset, placed, rating, ratingFor, skillFrom } from './skill'

const DAY = 86_400_000
const noon = new Date(2026, 2, 1, 12).getTime()
let n = 0
const row = (puzzleId: string, solved: boolean, date: number, extra: Partial<PuzzleAttemptRow> = {}): PuzzleAttemptRow => ({
  id: String(n++), puzzleId, rating: 1200, solved, mode: 'train', date, updatedAt: date, motifs: ['fork'], ...extra,
}) // prettier-ignore
const puzzle = (id: string, r: number, themes: string[]): Puzzle => ({ id, fen: '8/8/8/8/8/8/8/8 w - - 0 1', moves: [], rating: r, themes })
/** A player who solves what is under their level on that motif and misses the rest. */
const settle = (levels: Record<string, number>, rounds = 60) => {
  const s = newSkill()
  for (let i = 0; i < rounds; i++)
    for (const [m, level] of Object.entries(levels)) {
      const r = ratingFor(s, [m], 0.6)
      learn(s, r, [m], r < level, noon + i * 1000)
    }
  return s
}

describe('the skill', () => {
  it('rises on a solved puzzle, falls on a missed one, and gets surer either way', () => {
    for (const solved of [true, false]) {
      const s = newSkill()
      learn(s, 1200, ['fork'], solved, noon)
      expect(Math.sign(rating(s) - 1200)).toBe(solved ? 1 : -1)
      expect(s.cov[0]).toBeLessThan(350 ** 2)
    }
  })

  it('moves the motif that was asked for and leaves the others under the player', () => {
    const s = settle({ fork: 1500, pin: 1200, skewer: 1350 })
    expect(motifRows(s).map((r) => r.motif)).toEqual(['pin', 'skewer', 'fork'])
    expect(offset(s, 'rookEndgame').mean).toBeCloseTo(0, 0)
  })

  it('never takes a point from anything on a right answer', () => {
    const s = newSkill()
    for (let i = 0; i < 600; i++) {
      // every mix of one to three tactics, easy ones and hard ones, a third of them missed
      const motifs = [...new Set([MOTIFS[i % 21], MOTIFS[(i * 5) % 21], MOTIFS[(i * 11) % 21]].slice(0, 1 + (i % 3)))]
      const before = [rating(s), ...MOTIFS.map((m) => motifRating(s, m))]
      const solved = i % 3 !== 1
      learn(s, 800 + ((i * 97) % 900), motifs, solved, i * 60_000)
      const after = [rating(s), ...MOTIFS.map((m) => motifRating(s, m))]
      if (solved) after.forEach((r, k) => expect(r).toBeGreaterThanOrEqual(before[k]))
    }
  })

  it('gives the chance it was asked for', () => {
    const s = settle({ fork: 1400, pin: 1300 })
    expect(chance(s, ratingFor(s, ['pin'], 0.75), ['pin'])).toBeCloseTo(0.75, 1)
  })

  it('never takes a level back', () => {
    // the overall rating is only sure once many tactics agree on it
    const s = settle(Object.fromEntries(MOTIFS.map((m) => [m, 1500])), 8)
    const level = s.level
    expect(placed(s)).toBe(true)
    expect(level).toBeGreaterThan(levelOf(1250))
    for (let i = 0; i < 20; i++) learn(s, 1300, [MOTIFS[i]], false, noon + DAY)
    expect(rating(s)).toBeLessThan(1400)
    expect(s.level).toBe(level)
  })

  it('counts only the first try at a puzzle, and no clocked or given-away ones', () => {
    const first = row('a', false, noon)
    const alone = skillFrom([first])
    const more = skillFrom([row('a', true, noon + 1), first, row('b', true, noon + 2, { mode: 'rush' }), row('c', true, noon + 3, { mode: 'theme' }), row('d', true, noon + 4, { motifs: undefined })])
    expect(more.tries).toBe(1)
    expect(rating(more)).toBe(rating(alone))
  })
})

describe('what comes next', () => {
  const others = (from: number, count: number) => Array.from({ length: count }, (_, i) => row(`x${from + i}`, true, from + i))

  it('brings a missed puzzle back the same day, once others came between', () => {
    const miss = row('m', false, noon)
    expect(comebacks([miss, ...others(noon + 1, 4)], noon + 60_000)).toEqual([])
    expect(comebacks([miss, ...others(noon + 1, 5)], noon + 60_000)).toEqual(['m'])
  })

  it('then after 1, 7 and 30 days, and never one solved the first time', () => {
    const at = (d: number) => noon + d * DAY
    const rows = [row('m', false, at(0)), row('m', true, at(0) + 1)]
    const due = (d: number) => comebacks([...rows, ...others(at(d) + 100, 5)], at(d) + 1000).includes('m')
    expect([due(0), due(1)]).toEqual([false, true])
    rows.push(row('m', true, at(1)))
    expect([due(7), due(8)]).toEqual([false, true])
    rows.push(row('m', true, at(8)))
    expect([due(37), due(38)]).toEqual([false, true])
    rows.push(row('m', true, at(38)))
    expect(due(400)).toBe(false)
    expect(comebacks([row('ok', true, at(0)), ...others(at(1), 5)], at(300))).toEqual([])
  })

  it('takes the weak motif first most of the time, and skips the ones just played', () => {
    const s = settle({ fork: 1500, pin: 1100, skewer: 1500 })
    const common = new Map([['fork', 50], ['pin', 50], ['skewer', 50]]) // prettier-ignore
    const firsts = Array.from({ length: 200 }, () => motifOrder(s, common, new Set())[0])
    expect(firsts.filter((m) => m === 'pin').length).toBeGreaterThan(160)
    expect(motifOrder(s, common, new Set(['pin']))).not.toContain('pin')
  })

  const pool = Array.from({ length: 1200 }, (_, i) => puzzle(`p${i}`, 600 + i, [['fork'], ['pin'], ['skewer']][i % 3]))
  const source: Source = {
    near: async (r) => pool.filter((p) => Math.abs(p.rating - r) <= 75),
    byId: async (id) => pool.find((p) => p.id === id) ?? null,
  }

  it('aims new puzzles at three in four once the level is found, and at even chances before', async () => {
    expect((await pickNext(newSkill(), [], source, noon))!.chance).toBeCloseTo(0.5, 1)
    const s = settle({ fork: 1500, pin: 1300, skewer: 1400 })
    const c = []
    for (let i = 0; i < 100; i++) c.push((await pickNext(s, [], source, noon))!.chance)
    expect(c.reduce((a, b) => a + b, 0) / c.length).toBeCloseTo(0.75, 1)
    expect(Math.min(...c)).toBeGreaterThan(0.5)
  })

  it('puts two new puzzles between comebacks', async () => {
    const rows = [row('p1', false, noon), row('p2', false, noon + 1), ...others(noon + 2, 5)]
    const first = (await pickNext(newSkill(), rows, source, noon + 100))!
    expect([first.why, first.puzzle.id]).toEqual(['again', 'p1'])
    const back = [...rows, row('p1', true, noon + 50)]
    expect((await pickNext(newSkill(), back, source, noon + 100))!.why).not.toBe('again')
    expect((await pickNext(newSkill(), [...back, ...others(noon + 60, 1)], source, noon + 100))!.why).not.toBe('again')
    expect((await pickNext(newSkill(), [...back, ...others(noon + 60, 2)], source, noon + 100))!.puzzle.id).toBe('p2')
  })

  it('says so when there is nothing', async () => {
    expect(await pickNext(newSkill(), [], { near: async () => [], byId: async () => null }, noon)).toBeNull()
  })
})
