import { describe, expect, it } from 'vitest'
import { fileOf, fingerprint } from './github'
import { readBackupRows } from './backup'
import type { SyncRow } from '../db/db'

const row = (id: string, updatedAt: number) => ({ id, updatedAt, puzzleId: id, mode: 'train', solved: true, rating: 1200, date: updatedAt }) as unknown as SyncRow

describe('a table as a file on GitHub', () => {
  it('has a row a line in one order, whatever order they were read in, and reads back as it was', () => {
    const rows = [row('b', 2), row('a', 1), { id: 'c', updatedAt: 3, deleted: true }]
    const text = fileOf(rows)
    expect(text).toBe(fileOf(rows.toReversed()))
    expect(text.split('\n')).toHaveLength(6)
    expect(readBackupRows('puzzleAttempts', JSON.parse(text))).toEqual([rows[1], rows[0], rows[2]])
    expect(JSON.parse(fileOf([]))).toEqual([])
  })
  it('changes its fingerprint with any change', () => {
    const one = fileOf([row('a', 1)])
    expect(fingerprint(one)).toBe(fingerprint(fileOf([row('a', 1)])))
    expect(fingerprint(one)).not.toBe(fingerprint(fileOf([row('a', 2)])))
    expect(fingerprint('ab')).not.toBe(fingerprint('ba'))
  })
})
