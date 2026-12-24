import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowCounterClockwise, ArrowLeft, ArrowRight, ArrowUUpLeft, ChatText, Eye, Lightbulb } from '@phosphor-icons/react'
import { PieceIcon } from '../../board/PieceIcon'
import type { Side } from '../../chess/types'
import { fenTurn, uciOf } from '../../chess/util'
import { useSettings } from '../../settings'
import type { Explainer } from './explain'
import { Explanation, reasonText, refutationText, slipText, useTold, whatIfText } from './PuzzleCoach'
import { Signed } from './Signed'
import type { PuzzleState } from './usePuzzle'
import { useWhys } from './useWhys'

const turnText = (color: Side) => (color === 'w' ? 'puzzles.yourTurn' : 'puzzles.yourTurnBlack')

/** The king of the side to move on the opposite ground: neither king is lost on a bar of its own colour. */
function Mover({ color, size }: { color: Side; size: number }) {
  return (
    <span className={`grid shrink-0 place-items-center rounded-md ${color === 'w' ? 'bg-side-black' : 'bg-side-white'}`} style={{ width: size, height: size }}>
      <PieceIcon piece="k" color={color} size={Math.round(size * 0.84)} />
    </span>
  )
}

const GROUND: Record<Side, string> = {
  w: 'bg-side-white text-side-white-fg',
  // black on a dark page: the rim is what the corner of an eye catches
  b: 'bg-black text-white outline-2 -outline-offset-2 outline-side-white',
}

/**
 * Whose move it is, across the whole foot of the board and in that side's own colour, so it is seen without
 * looking away from the pieces. Once there is a verdict it is told here too, green or red; a solution asked for is neither.
 */
export function TurnBar({ color, tone = 'turn', title, sub, children }: { color: Side; tone?: 'turn' | 'right' | 'wrong' | 'shown'; title?: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  const { t } = useTranslation()
  const look = tone === 'right' ? 'bg-accent text-black' : tone === 'wrong' ? 'bg-danger-strong text-white' : tone === 'shown' ? 'bg-raise text-fg' : GROUND[color]
  return (
    <div className={`flex h-14 items-center gap-3 rounded-ui-lg px-2.5 ${look}`} data-testid="turn" data-turn={tone === 'turn' ? color : tone}>
      <Mover color={color} size={40} />
      <div className="min-w-0 flex-1">
        <div className={`truncate font-extrabold ${sub ? 'text-lg leading-6' : 'text-2xl'}`}>{title ?? t(turnText(color))}</div>
        {sub && <div className="truncate text-ui leading-5 font-semibold">{sub}</div>}
      </div>
      {children}
    </div>
  )
}

/** The bar of a puzzle. With the sidebars hidden it also says why and holds the buttons the panel had. */
export function PuzzleTurnBar({ pz, withPanel, onNext, onPrev, nextLabel, points, skills, ex }: { pz: PuzzleState; onPrev?: (() => void) | null; ex?: Explainer | null; /** the panel stays when the sidebars go, and keeps its words and buttons */ withPanel?: boolean; onNext?: () => void; nextLabel?: ReactNode; /** what the puzzle did to the rating */ points?: number | null; /** what it tested, once that may be told */ skills?: { name: string; rating: number; moved: number | null }[] }) {
  const { t, i18n } = useTranslation()
  const alone = useSettings((s) => s.focus) && !withPanel
  const { status, end, trial, solverColor: color } = pz
  // nothing on the board yet, so no side to name
  if (!pz.steps.length) return <div className="h-14 rounded-ui-lg bg-panel" />
  const tried = trial?.[0].move
  const over = status === 'solved' || status === 'failed'
  const wrong = (status === 'wrong' || status === 'refuted') && tried
  const tone = wrong || (over && end === 'missed') ? 'wrong' : over ? (end === 'shown' ? 'shown' : 'right') : 'turn'
  // points lost go with the wrong move that lost them, never with the right one found after it
  const told = points && (tone === 'right' ? points > 0 : points < 0) ? points : null
  const title = wrong
    ? t('puzzles.moveWrong', { san: tried.san })
    : over
      ? end === 'solved'
        ? t('puzzles.solved')
        : end === 'found'
          ? t('puzzles.gotIt')
          : end === 'shown'
            ? t('puzzles.theSolution')
            : t('puzzles.failed')
      : undefined
  const btn = 'btn shrink-0 text-ui'
  const icon = 'btn btn-icon shrink-0'
  const prev = onPrev !== undefined && (
    <button className={icon} onClick={onPrev ?? undefined} disabled={!onPrev} aria-label={t('puzzles.prev')} title={t('puzzles.prev')}>
      <ArrowLeft size={20} weight="bold" />
    </button>
  )
  const explain = ex && (
    <button className={icon} onClick={ex.toggle} aria-pressed={ex.open} aria-label={t('puzzles.explain')} title={t('puzzles.explain')}>
      <ChatText size={20} weight="bold" />
    </button>
  )
  // beside the board, where the panel was: the bar has one line
  const card = alone && over && ex?.open && (
    <div className="explain-card">
      <Explanation ex={ex} />
    </div>
  )
  // a move tried out: whose turn it is there, in that side's colour, with what the engine made of the last one
  if (pz.branch) {
    const { answer, busy } = pz.branch
    const said = [answer && slipText(answer, t, i18n.language)?.replace(/\.$/, ''), answer?.reply && t(answer.reply.color === 'w' ? 'puzzles.answerWhite' : 'puzzles.answerBlack', { san: answer.reply.san }), whatIfText(pz, t, i18n.language)].filter(Boolean).join('. ')
    return (
      <>
        <TurnBar color={fenTurn(pz.fen)} sub={alone ? (busy ? t('puzzles.answering') : said) : undefined}>
          {alone && (
            <>
              {explain}
              <button className={btn} onClick={() => pz.toLine()}>
                <ArrowUUpLeft size={18} weight="bold" /> {t('puzzles.backToSolution')}
              </button>
            </>
          )}
        </TurnBar>
        {card}
      </>
    )
  }
  return (
    <>
    <TurnBar
      color={color}
      tone={tone}
      title={
        title && (
          <>
            {title}
            {told && (
              <span className="tabular ml-2">
                <Signed n={told} />
              </span>
            )}
            {alone &&
              skills?.map((s) => (
                <span key={s.name} className="tabular ml-3 text-ui font-bold">
                  {s.name} {s.rating}
                  {s.moved !== null && (
                    <b className="ml-1 rounded bg-black/20 px-1 font-extrabold">
                      <Signed n={s.moved} />
                    </b>
                  )}
                </span>
              ))}
          </>
        )
      }
      sub={alone ? wrong ? <Answer pz={pz} /> : over ? <Why pz={pz} /> : undefined : undefined}
    >
      {alone &&
        (over ? (
          <>
            {prev}
            {explain}
            {onNext && (
              <button className={btn} onClick={onNext}>
                {nextLabel ?? t('puzzles.next')} <ArrowRight size={18} weight="bold" />
              </button>
            )}
          </>
        ) : status === 'refuted' ? (
          <button className={btn} onClick={pz.tryAgain}>
            <ArrowCounterClockwise size={18} weight="bold" /> {t('puzzles.tryAgain')}
          </button>
        ) : (
          <>
            {prev}
            <button className="btn btn-icon shrink-0" onClick={pz.hint} disabled={status !== 'playing'} aria-label={t('puzzles.hint')} title={t('puzzles.hint')}>
              <Lightbulb size={20} weight="bold" />
            </button>
            <button className="btn btn-icon shrink-0" onClick={pz.showSolution} disabled={status === 'loading'} aria-label={t('puzzles.solution')} title={t('puzzles.solution')}>
              <Eye size={20} weight="bold" />
            </button>
          </>
        ))}
    </TurnBar>
    {card}
    </>
  )
}

/** The opponent's answer to the wrong move, and what it does. */
function Answer({ pz }: { pz: PuzzleState }) {
  const { t, i18n } = useTranslation()
  const { answer } = pz
  if (!answer) return <>{t('puzzles.answering')}</>
  const { reply } = answer
  return <>{[slipText(answer, t, i18n.language)?.replace(/\.$/, ''), reply && t(reply.color === 'w' ? 'puzzles.answerWhite' : 'puzzles.answerBlack', { san: reply.san }), refutationText(answer, t, i18n.language)].filter(Boolean).join('. ') || t('puzzles.incorrect')}</>
}

/** Why the solver's move on the board is right: the last one at the end, any of them with the arrow keys. */
function Why({ pz }: { pz: PuzzleState }) {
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

const FLASH = 1100

/** Whose move it is, large in the middle of the board while the opponent's move is played: gone before it is in the way, or at the first press. */
export function TurnFlash({ color }: { color: Side }) {
  const { t } = useTranslation()
  const [on, setOn] = useState(true)
  useEffect(() => {
    const off = () => setOn(false)
    const id = setTimeout(off, FLASH)
    window.addEventListener('pointerdown', off, true)
    window.addEventListener('keydown', off, true)
    return () => {
      clearTimeout(id)
      window.removeEventListener('pointerdown', off, true)
      window.removeEventListener('keydown', off, true)
    }
  }, [])
  if (!on) return null
  return (
    <div className="pointer-events-none absolute inset-0 z-(--z-nav) grid place-items-center" aria-hidden data-testid="turn-flash">
      <div className={`turn-flash flex items-center gap-4 rounded-xl px-5 py-3 text-3xl font-extrabold shadow-2xl ${GROUND[color]}`}>
        <Mover color={color} size={56} />
        {t(turnText(color))}
      </div>
    </div>
  )
}
