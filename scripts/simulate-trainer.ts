// Plays made-up players against the trainer with the bundled puzzles and prints how well it reads them.
// Run: bun scripts/simulate-trainer.ts [players] [puzzles]
import { readFileSync } from 'node:fs'
import type { PuzzleAttemptRow } from '../src/db/db'
import type { Puzzle } from '../src/features/puzzles/puzzlesData'
import { pickNext, type Source } from '../src/features/train/pick'
import { MOTIFS, learn, levelOf, motifsOf, newSkill, offset, placed, rating, skillFrom } from '../src/features/train/skill'

const PLAYERS = Number(process.argv[2] ?? 24)
const TRIES = Number(process.argv[3] ?? 600)
const DAY = 86_400_000
let seed = 7
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
const buckets = new Map<number, Puzzle[]>()
const all = new Map<string, Puzzle>()
for (let b = 400; b < 3000; b += 100) {
  const rows = JSON.parse(readFileSync(`public/data/puzzles/r${b}.json`, 'utf8')) as [string, string, string, number, string][]
  const list = rows.map(([id, fen, moves, r, themes]) => ({ id, fen, moves: moves.split(' '), rating: r, themes: themes.split(' ') }))
  buckets.set(b, list)
  for (const p of list) all.set(p.id, p)
}
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length
const corr = (x: number[], y: number[]) => {
  const mx = mean(x), my = mean(y)
  return mean(x.map((v, i) => (v - mx) * (y[i] - my))) / Math.sqrt(mean(x.map((v) => (v - mx) ** 2)) * mean(y.map((v) => (v - my) ** 2)))
}

/** `growth`: how much the player's real rating rises over the run. `mix`: how a puzzle's motifs combine for a real player. */
async function run(trueRating: number, growth: number, mix: 'mean' | 'worst', blind: boolean) {
  const gaps = MOTIFS.map(() => normal() * 120)
  const s = newSkill()
  const attempts: PuzzleAttemptRow[] = []
  const seen = new Set<string>()
  const from: Source = {
    near: async (r) => {
      const at = Math.max(475, Math.min(2925, r))
      const out: Puzzle[] = []
      for (let b = Math.floor((at - 75) / 100) * 100; b <= at + 75; b += 100) for (const p of buckets.get(b) ?? []) if (Math.abs(p.rating - at) <= 75 && !seen.has(p.id)) out.push(p)
      return out
    },
    byId: async (id) => all.get(id) ?? null,
  }
  const out = { late: 0, lateWeakest: 0, placedAt: 0, placeError: 0, solved: [] as boolean[], again: 0, weakest: 0, fresh: 0, repeats: 0, lag: [] as number[], predicted: [] as number[] }
  const weakest = new Set(MOTIFS.map((m, i) => ({ m, g: gaps[i] })).sort((a, b) => a.g - b.g).slice(0, 5).map((x) => x.m as string))
  for (let n = 0; n < TRIES; n++) {
    const now = 1.8e12 + Math.floor(n / 20) * DAY + (n % 20) * 60_000
    const real = trueRating + (growth * n) / TRIES
    // blind: the same picker without knowing any tactic's own strength
    const known = blind ? { ...s, mean: s.mean.map((v, i) => (i ? 0 : v)) } : s
    const pick = await pickNext(known, attempts, from, now, rnd)
    if (!pick) throw new Error('no puzzle')
    const { puzzle } = pick
    const motifs = motifsOf(puzzle.themes)
    const g = motifs.map((m) => gaps[MOTIFS.indexOf(m as never)])
    const own = g.length ? (mix === 'mean' ? mean(g) : Math.min(...g)) : 0
    const fresh = !seen.has(puzzle.id)
    // seen before: more likely to be found again
    const solved = rnd() < 1 / (1 + 10 ** ((puzzle.rating - real - own - (fresh ? 0 : 200)) / 400))
    if (placed(s)) {
      if (fresh) {
        out.fresh++
        out.solved.push(solved)
        out.predicted.push(pick.chance)
        const hit = !!pick.motif && weakest.has(pick.motif)
        if (hit) out.weakest++
        if (n > TRIES / 2) out.late++
        if (n > TRIES / 2 && hit) out.lateWeakest++
      } else out.again++
    }
    if (attempts.length && fresh && pick.motif === attempts.at(-1)!.theme) out.repeats++
    seen.add(puzzle.id)
    if (fresh) learn(s, puzzle.rating, motifs, solved, now)
    attempts.push({ id: String(n), puzzleId: puzzle.id, rating: puzzle.rating, solved, mode: 'train', theme: pick.motif, date: now, updatedAt: now, motifs })
    if (!out.placedAt && placed(s)) {
      out.placedAt = n + 1
      out.placeError = Math.abs(rating(s) - real)
    }
    if (n > TRIES / 2) out.lag.push(rating(s) - real)
  }
  // the screen rebuilds the skill from the history: it has to come out the same
  const replay = skillFrom(attempts)
  if (Math.abs(replay.mean[0] - s.mean[0]) > 1e-6 || replay.level !== s.level) throw new Error('replay differs')
  const known = MOTIFS.map((m, i) => ({ est: offset(s, m).mean, real: gaps[i], n: s.seen[i + 1] })).filter((x) => x.n >= 8)
  return { ...out, corr: corr(known.map((x) => x.est), known.map((x) => x.real)), level: s.level, realLevel: levelOf(trueRating + growth) }
}

const only = process.argv[4]
for (const [name, growth, mix, blind] of [['steady', 0, 'mean', false], ['steady, blind to tactics', 0, 'mean', true], ['improving 250', 250, 'mean', false], ['weakest tactic decides', 0, 'worst', false]] as const) {
  if (only && only !== name) continue
  const r = []
  for (let i = 0; i < PLAYERS; i++) r.push(await run([700, 1000, 1300, 1700][i % 4], growth, mix, blind))
  const worst = Math.max(...r.map((x) => x.placedAt))
  console.log(name)
  console.log(`  level found after ${mean(r.map((x) => x.placedAt)).toFixed(1)} puzzles (slowest ${worst}), off by ${mean(r.map((x) => x.placeError)).toFixed(0)} points`)
  console.log(`  solved first try ${(100 * mean(r.map((x) => mean(x.solved.map(Number))))).toFixed(1)}%, forecast ${(100 * mean(r.map((x) => mean(x.predicted)))).toFixed(1)}%`)
  console.log(`  second half: rating minus real ${mean(r.map((x) => mean(x.lag))).toFixed(0)}, spread ${mean(r.map((x) => Math.sqrt(mean(x.lag.map((l) => l * l))))).toFixed(0)}`)
  console.log(`  weak spots: correlation with the real ones ${mean(r.map((x) => x.corr)).toFixed(2)}; ${(100 * mean(r.map((x) => x.weakest / x.fresh))).toFixed(0)}% of new puzzles on the 5 weakest of ${MOTIFS.length} tactics, ${(100 * mean(r.map((x) => x.lateWeakest / x.late))).toFixed(0)}% in the second half`)
  console.log(`  comebacks ${(100 * mean(r.map((x) => x.again / (x.again + x.fresh)))).toFixed(0)}% of puzzles; same tactic twice in a row ${r.reduce((a, x) => a + x.repeats, 0)}`)
  console.log(`  level at the end ${mean(r.map((x) => x.level)).toFixed(1)}, real ${mean(r.map((x) => x.realLevel)).toFixed(1)}`)
}
