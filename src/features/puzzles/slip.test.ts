import { describe, expect, it } from 'vitest'
import { isSlip } from './slip'

describe('a move that may be a slip of the mouse', () => {
  it('is the right piece on a square that touches the right one', () => {
    for (const to of ['e1', 'g1', 'e2', 'g2']) expect(isSlip('f2' + to, 'f2f1')).toBe(true)
  })

  it('is not the right move, one two squares off, or another piece', () => {
    expect(isSlip('f2f1', 'f2f1')).toBe(false)
    expect(isSlip('f2f3', 'f2f1')).toBe(false)
    expect(isSlip('f2d2', 'f2f1')).toBe(false)
    expect(isSlip('f8f2', 'f2f1')).toBe(false)
  })

  it('is not another promotion on the right square', () => {
    expect(isSlip('a7a8n', 'a7a8q')).toBe(false)
    expect(isSlip('a7b8q', 'a7a8q')).toBe(true)
  })
})
