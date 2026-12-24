import { describe, expect, it } from 'vitest'
import { START_FEN, epd } from '../../chess/util'
import { openingSteps, playOn } from './usePuzzle'

describe('the positions the arrow keys walk through', () => {
  const mate = { fen: '7k/8/8/8/8/8/6q1/K5R1 b - - 0 1', moves: ['g2g1'] }

  it('a puzzle opens on its own start and ends on the last move of its solution', () => {
    const start = openingSteps(mate)
    expect(start).toEqual([{ fen: mate.fen, move: null, last: null }])
    const whole = playOn(start, mate.moves)
    expect(whole).toHaveLength(2)
    expect(whole[1].last).toEqual(['g2', 'g1'])
  })

  it('an opening card has the moves that led to it behind it', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
    const steps = openingSteps({ fen, moves: ['g1f3'], lead: ['e4', 'e5'] })
    expect(steps.map((s) => s.last)).toEqual([null, ['e2', 'e4'], ['e7', 'e5']])
    expect(steps[0].fen).toBe(START_FEN)
    expect(epd(steps[2].fen)).toBe(epd(fen))
  })

  it('stops at a move that is not legal, and a broken lead is left out', () => {
    expect(playOn(openingSteps(mate), ['g2g1', 'g2g3'])).toHaveLength(2)
    expect(openingSteps({ ...mate, lead: ['e4', 'Qxh9'] })).toHaveLength(1)
  })
})
