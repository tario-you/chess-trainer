import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { COURSES } from './courses'
import { epd } from '../../chess/util'

describe('opening courses', () => {
  for (const course of COURSES) {
    /** the learner's move at each position, over every line of the course */
    const answers = new Map<string, string>()
    for (const line of course.lines) {
      it(`${course.id} ${line.id} is legal, ends on the learner's move and agrees with the other lines`, () => {
        const c = new Chess()
        for (const [i, { san, note }] of line.moves.entries()) {
          const at = epd(c.fen())
          const mine = c.turn() === course.side
          expect(c.move(san).san, `move ${i + 1}`).toBe(san)
          expect(note.en && note.zh, `note of move ${i + 1}`).toBeTruthy()
          if (!mine) continue
          expect(answers.get(at) ?? san, `one answer at ${at}`).toBe(san)
          answers.set(at, san)
        }
        expect(c.turn()).not.toBe(course.side)
      })
    }
    it(`${course.id} tells its lines apart by the opponent's move`, () => {
      const starts = course.lines.map((l) => l.moves.slice(0, l.from).map((x) => x.san).join(' '))
      expect(new Set(starts).size).toBe(course.lines.length)
      expect(new Set(course.lines.map((l) => l.id)).size).toBe(course.lines.length)
      for (const l of course.lines) expect(l.from % 2, l.id).toBe(course.side === 'w' ? 0 : 1)
    })
  }
})
