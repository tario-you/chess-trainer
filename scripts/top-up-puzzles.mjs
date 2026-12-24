// Adds puzzles to public/data/puzzles so that every tactic the trainer measures has enough at every rating.
// The bundled sample is the first 4,000 per 100 points, which leaves the rare tactics a dozen each.
// Run: zstd -dc lichess_db_puzzle.csv.zst | node scripts/top-up-puzzles.mjs   (CC0, database.lichess.org)
import { createInterface } from 'node:readline'
import { readFileSync, writeFileSync } from 'node:fs'
import { MOTIFS } from '../src/features/train/skill.ts'

const WANTED = 200
const dir = 'public/data/puzzles'
const index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8'))
const lists = new Map()
const count = new Map()
const have = new Set()
for (const b of Object.keys(index.buckets).map(Number)) {
  const list = JSON.parse(readFileSync(`${dir}/r${b}.json`, 'utf8'))
  lists.set(b, list)
  for (const m of MOTIFS) count.set(`${b} ${m}`, 0)
  for (const [id, , , , themes] of list) {
    have.add(id)
    for (const m of themes.split(' ')) if (count.has(`${b} ${m}`)) count.set(`${b} ${m}`, count.get(`${b} ${m}`) + 1)
  }
}
const before = have.size
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  const [id, fen, moves, rating, deviation, popularity, plays, themes] = line.split(',')
  if (Number(popularity) < 85 || !(Number(plays) >= 300) || Number(deviation) > 100 || have.has(id)) continue
  const r = Number(rating)
  const b = Math.floor(Math.max(index.min, Math.min(index.max - 1, r)) / index.step) * index.step
  const tags = themes.split(' ').map((m) => `${b} ${m}`).filter((k) => count.has(k))
  if (!tags.some((k) => count.get(k) < WANTED)) continue
  have.add(id)
  lists.get(b).push([id, fen, moves, r, themes])
  for (const k of tags) count.set(k, count.get(k) + 1)
}
for (const [b, list] of lists) {
  writeFileSync(`${dir}/r${b}.json`, JSON.stringify(list))
  index.buckets[b] = list.length
}
writeFileSync(`${dir}/index.json`, JSON.stringify(index))
const thin = [...count].filter(([, n]) => n < WANTED)
console.log(`${before} puzzles before, ${have.size} now; ${thin.length} of ${count.size} tactic-and-rating pairs still under ${WANTED}`)
console.log('thin between 800 and 2000:', thin.filter(([k]) => Number(k.split(' ')[0]) >= 800 && Number(k.split(' ')[0]) <= 2000).map(([k, n]) => `${k}: ${n}`).join(', ') || 'none')
