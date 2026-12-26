import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type { Move } from 'chess.js'
import { ArrowUUpLeft } from '@phosphor-icons/react'
import { PieceIcon } from '../../board/PieceIcon'
import type { Target } from '../../chess/tactics'
import { uciOf } from '../../chess/util'
import { useWide } from '../play/game/useWide'
import { describeWhy } from '../review/Coach'
import { TrainerStatus, useLingering } from './TrainerStatus'
import type { PuzzleState } from './usePuzzle'
import { useWhys } from './useWhys'
import type { Explainer } from './explain'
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

/** What the move tried runs into, when it has a name: told before the answer, which is another move. */
export const slipText = (a: Refutation, t: TFunction, lang: string) => (!a.mates && a.reason ? describeWhy(a.reason, t, lang) : null)

/** What the opponent's answer does to a wrong move. */
export function refutationText(a: Refutation, t: TFunction, lang: string): string | null {
  if (a.mates) return t('puzzles.after.mate')
  const what = a.reason ? null : a.takes ? t('puzzles.after.takes', { piece: on(a.takes, t) }) : a.idea ? reasonText(a.idea, t, lang) : null
  // a wrong move that still wins, or only draws, is told as that: the loss of a piece alone would not explain it
  const standing = a.standing && ((!what && !a.reason) || a.idea || a.standing !== 'worse') ? t(`puzzles.after.${a.standing}`) : null
  return [what, standing].filter(Boolean).join(' ') || null
}

/** What the engine's answer does to a move tried out, and who stands better then. */
export function whatIfText(pz: PuzzleState, t: TFunction, lang: string): string | null {
  const { answer, steps } = pz.branch!
  if (steps.at(-1)?.move?.san.endsWith('#') && !answer?.reply) return t('puzzles.why.mate')
  if (!answer) return null
  if (answer.mates) return t('puzzles.after.mate')
  if (answer.standing === 'stalemate') return t('puzzles.after.stalemate')
  const what = refutationText({ ...answer, standing: null }, t, lang)
  const { cp = 0, mate } = answer.score ?? {}
  const lead = mate !== undefined ? mate * 1000 : cp
  const stands = !answer.score ? null : Math.abs(lead) < 80 ? 'levelGame' : `${lead > 0 ? 'white' : 'black'}${Math.abs(lead) < 250 ? 'Better' : 'Wins'}`
  return [what, stands && t(`puzzles.${stands}`)].filter(Boolean).join(' ') || null
}

/** The reasons that name the move to come: kept until the line is over. */
const GIVES_AWAY = new Set<Reason['key']>(['sacrifice', 'threatMate', 'check', 'setsUp', 'strongest', 'forcedThen'])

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
export function PuzzleCoach({ pz, idle, doneTitle, ex }: { pz: PuzzleState; /** the explanation, where there is one to ask for */ ex?: Explainer | null; /** in place of whose turn it is */ idle?: ReactNode; /** in place of "correct" at the end */ doneTitle?: string }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const { status, end, answer, trial } = pz
  const over = status === 'solved' || status === 'failed'
  const told = useTold(pz, over)
  const wide = useWide()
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
  else if (status === 'slip') notice = <h2 className="text-xl font-extrabold">{t('puzzles.slip')}</h2>
  else if (wrong && tried) {
    const reply = answer?.reply
    const text = answer ? refutationText(answer, t, lang) : null
    const slip = answer && slipText(answer, t, lang)
    notice = <TrainerStatus key={`w${pz.misses}`} tone="wrong" strong title={t('puzzles.moveWrong', { san: tried.san })} />
    body = (
      <div className="mt-3 rounded-lg bg-panel-2 p-3" data-testid="answer">
        {status === 'wrong' ? (
          <p className="text-ui text-fg-2">{t('puzzles.answering')}</p>
        ) : (
          <>
            {slip && <p className="mb-1.5 text-ui text-fg-2">{slip}</p>}
            {reply && <p className="font-bold">{t(reply.color === 'w' ? 'puzzles.answerWhite' : 'puzzles.answerBlack', { san: reply.san })}</p>}
            {text && <p className={`text-ui text-fg-2 ${reply ? 'mt-0.5' : ''}`}>{text}</p>}
            {!reply && !text && <p className="text-ui text-fg-2">{t('puzzles.incorrect')}</p>}
          </>
        )}
      </div>
    )
  } else if (pz.branch) {
    notice = <h2 className="text-xl font-extrabold">{t('puzzles.whatIf', { san: pz.branch.steps[0].move!.san })}</h2>
    body = <WhatIf pz={pz} />
  } else if (over) {
    const title = end === 'solved' ? (doneTitle ?? t('puzzles.solved')) : end === 'found' ? t('puzzles.gotIt') : end === 'shown' ? t('puzzles.theSolution') : tried ? t('puzzles.moveWrong', { san: tried.san }) : t('puzzles.failed')
    const sub = end === 'found' ? t(pz.misses ? 'puzzles.afterMiss' : 'puzzles.afterHint') : undefined
    notice = <TrainerStatus key={end} tone={end === 'missed' ? 'wrong' : 'right'} strong motion="pop" title={title} sub={sub} />
    body = ex?.open ? <Line pz={pz} /> : wide ? <Solution pz={pz} told={told} /> : <Short pz={pz} />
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
      {over && ex?.open && <Explanation ex={ex} />}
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

/** Moves as buttons in a row: each shows its position. */
function Moves({ pz, from, to }: { pz: PuzzleState; from: number; to: { san: string }[] }) {
  const row = useRef<HTMLDivElement>(null)
  // one row on a phone: the move on the board stays in sight
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>('[aria-current]')
    if (el) row.current!.scrollLeft = el.offsetLeft - (row.current!.clientWidth - el.offsetWidth) / 2
  }, [pz.ply])
  return (
    <div ref={row} className="moves-row relative mt-3 flex flex-wrap gap-1 max-lg:mt-1.5 max-lg:flex-nowrap max-lg:overflow-x-auto" data-testid="line">
      {to.map(({ san }, i) => (
        <button key={i} className={`tabular rounded-md px-2 py-1 text-ui font-bold ${pz.ply === from + i ? 'bg-raise' : 'bg-panel-2 text-fg-2 hover:bg-raise'}`} onClick={() => pz.goto(from + i)} aria-current={pz.ply === from + i || undefined}>
          {san}
        </button>
      ))}
    </div>
  )
}

/** The solution in one row, to walk through while it is explained below. */
function Line({ pz }: { pz: PuzzleState }) {
  const start = pz.steps.findIndex((s, i) => i > pz.base && s.move?.color === pz.solverColor)
  return start < 0 ? null : <Moves pz={pz} from={start} to={pz.steps.slice(start).flatMap((s) => (s.move ? [s.move] : []))} />
}

/** A move tried out in place of the solution's: what the engine plays against it and how that leaves the game. */
function WhatIf({ pz }: { pz: PuzzleState }) {
  const { t, i18n } = useTranslation()
  const { steps, after, answer, busy } = pz.branch!
  const text = whatIfText(pz, t, i18n.language)
  const reply = answer?.reply
  const slip = answer && slipText(answer, t, i18n.language)
  return (
    <div data-testid="whatif">
      <div className="mt-3 rounded-lg bg-panel-2 p-3">
        {busy ? (
          <p className="text-ui text-fg-2">{t('puzzles.answering')}</p>
        ) : (
          <>
            {slip && <p className="mb-1.5 text-ui text-fg-2">{slip}</p>}
            {reply && <p className="font-bold">{t(reply.color === 'w' ? 'puzzles.answerWhite' : 'puzzles.answerBlack', { san: reply.san })}</p>}
            {text && <p className="mt-0.5 text-ui text-fg-2">{text}</p>}
          </>
        )}
      </div>
      {steps.length > 2 && <Moves pz={pz} from={after + 1} to={steps.flatMap((s) => (s.move ? [s.move] : []))} />}
      <button className="btn mt-3 w-full" onClick={() => pz.toLine()}>
        <ArrowUUpLeft size={20} weight="bold" /> {t('puzzles.backToSolution')}
      </button>
    </div>
  )
}

/** What Claude Code makes of it, as it is being written. */
export function Explanation({ ex }: { ex: Explainer }) {
  const { t } = useTranslation()
  const { text, busy, problem } = ex
  return (
    <div className="mt-3 space-y-2 leading-relaxed" data-testid="explanation" data-busy={busy || undefined} aria-live="polite" aria-busy={busy}>
      {problem ? (
        <p className="text-ui text-fg-2">{t(`puzzles.explain${problem[0].toUpperCase()}${problem.slice(1)}`)}</p>
      ) : text ? (
        text.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)
      ) : (
        <p className="animate-pulse text-ui text-fg-2 motion-reduce:animate-none">{t('puzzles.explaining')}</p>
      )}
    </div>
  )
}

/** Why the solver's move on the board is right: the last one at the end, any of them with the arrow keys. */
export function Why({ pz }: { pz: PuzzleState }) {
  const { t, i18n } = useTranslation()
  const told = useTold(pz, true)
  const whys = useWhys(useMemo(() => told.map(({ move, why }) => ({ fen: move.before, uci: uciOf(move), why })), [told]))
  // on the opponent's reply the move before it is still the one being told
  const at = told.findLastIndex((m) => m.ply <= pz.ply)
  if (at < 0) return null
  const why = whys[at]
  return (
    <>
      {told[at].move.san}: {why ? reasonText(why, t, i18n.language) : t('puzzles.checking')}
    </>
  )
}

/** On a phone the board takes the room: the moves in one row, and the reason of the one on the board. */
function Short({ pz }: { pz: PuzzleState }) {
  return (
    <div data-testid="solution">
      <Line pz={pz} />
      <p className="mt-1.5 text-ui text-fg-2">
        <Why pz={pz} />
      </p>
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
    <div className="mt-3 in-data-tight:mt-1.5" data-testid="solution">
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
      {pz.free && (
        <p className="mt-2 px-3 text-sm text-fg-3" data-drop={0}>
          {t('puzzles.whatIfHow')}
        </p>
      )}
    </div>
  )
}

/**
 * The coach's row in a puzzle panel: shorter on a phone, so the buttons below are not pushed under the tab bar. It
 * never shrinks: a panel too small for a long solution scrolls instead.
 */
export function StatusBlock({ pz, ex }: { pz: PuzzleState; ex?: Explainer | null }) {
  return (
    <div className="flex min-h-[80px] shrink-0 items-center gap-3 p-4 in-data-tight:py-2 max-lg:min-h-0 max-lg:py-2.5 max-lg:in-data-tight:py-1.5 lg:min-h-[132px]">
      <PuzzleCoach pz={pz} ex={ex} />
    </div>
  )
}
