import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type { Move } from 'chess.js'
import { PieceIcon } from '../../board/PieceIcon'
import type { Target } from '../../chess/tactics'
import { uciOf } from '../../chess/util'
import { describeWhy } from '../review/Coach'
import { TrainerStatus, useLingering } from './TrainerStatus'
import type { PuzzleState } from './usePuzzle'
import { useWhys } from './useWhys'
import { spoils, whyRight, type Reason, type Refutation } from './why'

const on = (x: Target, t: TFunction) => t(`review.pieceOn.${x.piece}`, { square: x.square })

/** A reason as a sentence, its pieces named as "the knight on c6". */
export function reasonText(r: Reason, t: TFunction, lang: string): string {
  const parts: Record<string, string> = {}
  for (const [k, v] of Object.entries(r)) {
    if (k === 'key') continue
    parts[k] = Array.isArray(v) ? new Intl.ListFormat(lang, { type: 'conjunction' }).format((v as Target[]).map((x) => on(x, t))) : typeof v === 'string' ? v : on(v as Target, t)
  }
  return t(`puzzles.why.${r.key}`, parts)
}

/** What the opponent's answer does to a wrong move. */
export function refutationText(a: Refutation, t: TFunction, lang: string): string | null {
  if (a.mates) return t('puzzles.after.mate')
  const what = a.reason ? describeWhy(a.reason, t, lang) : a.takes ? t('puzzles.after.takes', { piece: on(a.takes, t) }) : a.idea ? reasonText(a.idea, t, lang) : null
  // a wrong move that still wins, or only draws, is told as that: the loss of a piece alone would not explain it
  const standing = a.standing && (!what || a.idea || a.standing !== 'worse') ? t(`puzzles.after.${a.standing}`) : null
  return [what, standing].filter(Boolean).join(' ') || null
}

/** The reasons that name the move to come: kept until the line is over. */
const GIVES_AWAY = new Set<Reason['key']>(['sacrifice', 'threatMate', 'check', 'setsUp', 'strongest'])

interface Told {
  move: Move
  /** where the move stands among the line's positions */
  ply: number
  why: Reason
}

/** Every move the solver's side makes in the line, with why it is right. */
export function useTold(pz: PuzzleState, whole: boolean): Told[] {
  const { steps, base, solverColor } = pz
  return useMemo(() => {
    const out: Told[] = []
    for (let i = base + 1; i < steps.length; i++) {
      const { move } = steps[i]
      if (!move || move.color !== solverColor) continue
      const later = whole ? [steps[i + 1]?.move, steps[i + 2]?.move].map((m) => m && uciOf(m)) : []
      out.push({ move, ply: i, why: whyRight(move.before, uciOf(move), later[0] ?? undefined, later[1] ?? undefined) })
    }
    return out
  }, [steps, base, solverColor, whole])
}

/**
 * What a puzzle has to say, every time: whose turn it is, why the move just found is right, what the opponent
 * does about a wrong one, and at the end why each move of the solution works. The verdicts sit in a polite
 * live region that stays mounted, so screen readers announce each one.
 */
export function PuzzleCoach({ pz, idle, doneTitle }: { pz: PuzzleState; /** in place of whose turn it is */ idle?: ReactNode; /** in place of "correct" at the end */ doneTitle?: string }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { status, end, answer, trial } = pz
  const over = status === 'solved' || status === 'failed'
  const told = useTold(pz, over)
  const spinner = useLingering(status === 'checking', 200, 400)
  const tried = trial?.[0].move
  const wrong = status === 'wrong' || status === 'refuted'
  const lastTold = told.at(-1)
  const onMove = pz.solverColor === 'w' ? t('puzzles.yourTurn') : t('puzzles.yourTurnBlack')

  let notice: ReactNode = null
  let body: ReactNode = null
  if (spinner)
    notice = (
      <div className="flex items-center gap-3">
        <span className="h-10 w-10 animate-spin rounded-full border-4 border-raise border-t-accent motion-reduce:animate-none" aria-hidden />
        <span className="text-lg font-bold">{t('puzzles.checking')}</span>
      </div>
    )
  else if (wrong && tried) {
    const reply = answer?.reply
    const text = answer ? refutationText(answer, t, lang) : null
    notice = <TrainerStatus key={`w${pz.misses}`} tone="wrong" strong title={t('puzzles.moveWrong', { san: tried.san })} />
    body = (
      <div className="mt-3 rounded-lg bg-panel-2 p-3" data-testid="answer">
        {status === 'wrong' ? (
          <p className="text-ui text-fg-2">{t('puzzles.answering')}</p>
        ) : (
          <>
            {reply && <p className="font-bold">{t(reply.color === 'w' ? 'puzzles.answerWhite' : 'puzzles.answerBlack', { san: reply.san })}</p>}
            {text && <p className={`text-ui text-fg-2 ${reply ? 'mt-0.5' : ''}`}>{text}</p>}
            {!reply && !text && <p className="text-ui text-fg-2">{t('puzzles.incorrect')}</p>}
          </>
        )}
      </div>
    )
  } else if (over) {
    const title = end === 'solved' ? (doneTitle ?? t('puzzles.solved')) : end === 'found' ? t('puzzles.gotIt') : end === 'shown' ? t('puzzles.theSolution') : tried ? t('puzzles.moveWrong', { san: tried.san }) : t('puzzles.failed')
    const sub = end === 'found' ? t(pz.misses ? 'puzzles.afterMiss' : 'puzzles.afterHint') : undefined
    notice = <TrainerStatus key={end} tone={end === 'missed' ? 'wrong' : 'right'} strong motion="pop" title={title} sub={sub} />
    body = <Solution pz={pz} told={told} />
  } else if (lastTold && status !== 'loading' && status !== 'checking') {
    const why = GIVES_AWAY.has(lastTold.why.key) ? null : reasonText(lastTold.why, t, lang)
    notice = <TrainerStatus key={`c${lastTold.ply}`} tone="right" title={t('puzzles.moveRight', { san: lastTold.move.san })} sub={why ?? undefined} />
    body = <p className="mt-2 text-ui font-semibold text-fg-2">{t('puzzles.keepGoing')} · {onMove}</p>
  }
  // a check still under 200 ms shows nothing; the panel keeps its height
  const turn = !notice && status !== 'checking'
  return (
    <div className="w-full min-w-0" data-testid="coach" data-status={status} data-end={end ?? undefined}>
      <div role="status">
        {notice}
        {body}
      </div>
      {turn &&
        (idle !== undefined ? (
          idle
        ) : (
          <div className="flex items-center gap-3">
            <span className={`grid h-11 w-11 place-items-center rounded-lg ${pz.solverColor === 'w' ? 'bg-side-white' : 'bg-side-black'}`}>
              <PieceIcon piece="k" color={pz.solverColor} size={34} />
            </span>
            <div>
              <div className="text-lg font-extrabold">{onMove}</div>
              <div className="text-ui text-fg-3">{t('puzzles.findBest')}</div>
            </div>
          </div>
        ))}
    </div>
  )
}

/** Past this many moves of the solver's own, the solution is set closer, so it stays on the page. */
const LONG = 4

/** The solution move by move, each with its reason; a press on one shows it on the board. */
function Solution({ pz, told }: { pz: PuzzleState; told: Told[] }) {
  const { t, i18n } = useTranslation()
  const { steps, solverColor } = pz
  const first = told[0]?.ply
  const taken = useMemo(() => {
    if (first === undefined) return null
    const moves = steps.slice(first).flatMap((s) => (s.move ? [s.move] : []))
    // a mate is worth more than what it took
    return moves.at(-1)?.san.endsWith('#') ? null : spoils(moves, solverColor)
  }, [steps, first, solverColor])
  const other = solverColor === 'w' ? 'b' : 'w'
  const long = told.length > LONG
  const whys = useWhys(useMemo(() => told.map(({ move, why }) => ({ fen: move.before, uci: uciOf(move), why })), [told]))
  return (
    <div className="mt-3" data-testid="solution">
      <ol className={long ? '' : 'space-y-1'}>
        {told.map(({ move, ply }, i) => {
          const why = whys[i]
          const reply = steps[ply + 1]?.move
          const here = pz.ply === ply
          return (
            <li key={ply}>
              <button className={`flex w-full items-baseline gap-3 rounded-lg px-3 text-left ${long ? 'py-1 text-sm' : 'py-2'} ${here ? 'bg-raise' : 'bg-panel-2 hover:bg-raise'}`} onClick={() => pz.goto(ply)} aria-current={here || undefined}>
                <b className="tabular min-w-12 shrink-0">{move.san}</b>
                <span className={`min-w-0 text-fg-2 ${long ? '' : 'text-ui'}`}>{why ? reasonText(why, t, i18n.language) : t('puzzles.checking')}</span>
              </button>
              {reply && (
                <button className={`flex rounded-lg px-3 text-left ${long ? 'text-xs' : 'py-1 text-sm'} ${pz.ply === ply + 1 ? 'bg-raise text-fg' : 'text-fg-3 hover:text-fg'}`} onClick={() => pz.goto(ply + 1)}>
                  {t(other === 'w' ? 'puzzles.answerWhite' : 'puzzles.answerBlack', { san: reply.san })}
                </button>
              )}
            </li>
          )
        })}
      </ol>
      {taken && taken.won.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 px-3 text-ui font-semibold text-fg-2">
          {t('puzzles.won')}
          {taken.won.map((p, i) => (
            <PieceIcon key={i} piece={p} color={other} size={24} />
          ))}
          {taken.lost.length > 0 && (
            <>
              <span className="ml-2">{t('puzzles.gave')}</span>
              {taken.lost.map((p, i) => (
                <PieceIcon key={i} piece={p} color={solverColor} size={24} />
              ))}
            </>
          )}
        </p>
      )}
    </div>
  )
}

/**
 * The coach's row in a puzzle panel: shorter on a phone, so the buttons below are not pushed under the tab bar. It
 * never shrinks: a panel too small for a long solution scrolls instead.
 */
export function StatusBlock({ pz }: { pz: PuzzleState }) {
  return (
    <div className="flex min-h-[80px] shrink-0 items-center gap-3 p-4 lg:min-h-[132px]">
      <PuzzleCoach pz={pz} />
    </div>
  )
}
