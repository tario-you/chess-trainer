// Asks Stockfish about every move of the opening courses: bun scripts/check-courses.ts [depth] [text in a line's id]
// Prints how each line ends for the learner (in pawns) and the learner's moves that give away a third of a pawn or more.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { COURSES } from '../src/features/openings/courses'
import { uciOf } from '../src/chess/util'

const depth = Number(process.argv[2] ?? 16)
const only = process.argv[3] ?? ''
const ENGINES = 6
const LOSS = 33

function engine() {
  const p = spawn('node', ['node_modules/stockfish/bin/stockfish-19-single.js'], { stdio: ['pipe', 'pipe', 'inherit'] })
  let hear: (line: string) => void = () => {}
  createInterface({ input: p.stdout }).on('line', (l) => hear(l))
  /** centipawns for the side to move, and the line the engine expects */
  const ask = (fen: string, uci = '') =>
    new Promise<{ cp: number; pv: string[] }>((ok) => {
      let last = ''
      hear = (l) => {
        if (l.startsWith('info') && l.includes(' pv ')) last = l
        if (!l.startsWith('bestmove')) return
        const [, kind, n] = /score (cp|mate) (-?\d+)/.exec(last) ?? []
        ok({ cp: kind === 'mate' ? Math.sign(Number(n)) * 10_000 : Number(n), pv: (last.split(' pv ')[1] ?? '').split(' ') })
      }
      p.stdin.write(`position fen ${fen}\ngo depth ${depth}${uci && ` searchmoves ${uci}`}\n`)
    })
  return { ask, end: () => p.kill() }
}

const jobs = COURSES.flatMap((course) => course.lines.map((line) => ({ course, line }))).filter(({ line }) => line.id.includes(only))
const told: string[] = []
await Promise.all(
  Array.from({ length: ENGINES }, async () => {
    const e = engine()
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { course, line } = job
      const c = new Chess()
      const lost: string[] = []
      for (const { san } of line.moves) {
        const fen = c.fen()
        const mine = c.turn() === course.side
        const uci = uciOf(c.move(san))
        if (!mine) continue
        const best = await e.ask(fen)
        const loss = best.pv[0] === uci ? 0 : best.cp - (await e.ask(fen, uci)).cp
        if (loss >= LOSS) lost.push(`${san} gives away ${(loss / 100).toFixed(2)} (${best.pv[0]} is better)`)
      }
      told.push([`${course.id} ${line.id}: ends at ${(-(await e.ask(c.fen())).cp / 100).toFixed(2)}`, ...lost].join('\n  '))
    }
    e.end()
  }),
)
console.log(told.sort().join('\n'))
