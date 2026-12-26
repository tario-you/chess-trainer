import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { DrawShape } from '@lichess-org/chessground/draw'
import { ArrowRight, Brain } from '@phosphor-icons/react'
import { BoardLayout } from '../../board/BoardLayout'
import { EmptyState, Panel } from '../../ui/kit'
import { answerQuality, cardCount, dueCards, grade, leadTo, nextInSession } from './repertoire'
import type { RepertoireRow } from '../../db/db'
import { START_FEN } from '../../chess/util'
import { uciArrow } from '../../board/shapes'
import { usePuzzle, type PuzzleLine } from '../puzzles/usePuzzle'
import { TrainerStatus } from '../puzzles/TrainerStatus'
import { TrainerBoard, TrainerNav, TryAgain, useEnter, usePuzzleMarks } from '../puzzles/PuzzleBoard'
import { PuzzleCoach, reasonText } from '../puzzles/PuzzleCoach'
import { PuzzleTurnBar } from '../puzzles/TurnBar'
import { useWhys } from '../puzzles/useWhys'
import { whyOpening, whyRight } from '../puzzles/why'

export default function OpeningTrainer() {
  const { color = 'w' } = useParams()
  const side = color === 'b' ? 'b' : 'w'
  // a trainer per side: nothing of the other side's session shows while this one loads
  return <Trainer key={side} side={side} />
}

function Trainer({ side }: { side: 'w' | 'b' }) {
  const { t, i18n } = useTranslation()
  const nav = useNavigate()
  const [queue, setQueue] = useState<RepertoireRow[] | null>(null)
  /** cards on this side, due or not: none means the repertoire has no lines yet */
  const [total, setTotal] = useState<number | null>(null)
  const [card, setCard] = useState<RepertoireRow | null>(null)
  /** bumped per card shown, so a card asked again starts afresh */
  const [shown, setShown] = useState(0)
  /** cards missed this session, asked again once before "all done" */
  const missed = useRef<RepertoireRow[]>([])
  const grading = useRef<Promise<void>>(Promise.resolve())
  const reasking = useRef(false)
  // when the current card appeared, to grade by answer time
  const shownAt = useRef(0)

  const show = (c: RepertoireRow | null) => {
    shownAt.current = performance.now()
    setCard(c)
    if (c) setShown((n) => n + 1)
  }

  const load = useCallback(async () => {
    const q = await dueCards(side)
    setTotal(q.length ? q.length : await cardCount(side))
    missed.current = []
    reasking.current = false
    setQueue(q)
    show(q[0] ?? null)
  }, [side])

  useEffect(() => {
    void load()
  }, [load])

  // a card is a one-move line; a miss leaves it open until the shown move is played
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` restarts a card asked again
  const line: PuzzleLine | null = useMemo(() => (card ? { fen: card.fen, moves: [card.uci], lead: leadTo(card) } : null), [card, shown])
  const pz = usePuzzle(line, {
    setupMove: false,
    answerWrong: true,
    // only the repertoire move is right, even when another one mates
    mateCounts: false,
    onDone: (solved) => {
      // a miss was graded when it happened; playing the shown move afterwards only opens Next
      if (solved && card) void grade(card, answerQuality(true, performance.now() - shownAt.current))
    },
    onMiss: () => {
      if (!card) return
      grading.current = grade(card, answerQuality(false, 0)).then((graded) => {
        if (!reasking.current) missed.current.push(graded)
      })
    },
  })
  /** 'wrong': the right move is shown and has to be played; 'fixed': it was, Next is open. */
  const result = !card ? null : pz.status === 'solved' ? 'right' : pz.status === 'failed' ? 'fixed' : pz.failed ? 'wrong' : null
  const done = result === 'right' || result === 'fixed'
  /** a wrong move on show with its answer, before it is taken back */
  const flashing = pz.status === 'wrong' || pz.status === 'refuted'
  const marks = usePuzzleMarks(pz)
  // the card's move says why it is in the repertoire, once it is played
  const answered = done ? card : null
  const right = useMemo(() => {
    if (!answered) return []
    const why = whyRight(answered.fen, answered.uci)
    return [{ fen: answered.fen, uci: answered.uci, why: why.key === 'strongest' ? (whyOpening(answered.fen, answered.uci) ?? why) : why }]
  }, [answered])
  const why = useWhys(right)[0]
  const whyText = why && reasonText(why, t, i18n.language)

  const next = async () => {
    if (!queue) return
    // a miss is queued for its re-ask only once its grade is stored
    await grading.current
    const step = nextInSession(queue.slice(1), missed.current, reasking.current)
    if (!step) return void load()
    if (step.reasking !== reasking.current) missed.current = []
    reasking.current = step.reasking
    setQueue(step.queue)
    show(step.queue[0])
  }

  // the move to play after a miss, as an arrow
  const shapes: DrawShape[] | undefined = useMemo(() => {
    if (!card || result !== 'wrong' || flashing) return undefined
    return [uciArrow(card.uci, 'green')]
  }, [card, result, flashing])
  const canMove = card && pz.canMove
  useEnter(pz.status === 'refuted' ? pz.tryAgain : done ? () => void next() : undefined)
  // before the first card the board waits on the starting position

  return (
    <BoardLayout
      keepSide
      turn={card ? <PuzzleTurnBar pz={pz} withPanel /> : undefined}
      board={
        <TrainerBoard
          at={pz}
          running={!!card && !done}
          fen={shown ? pz.fen : START_FEN}
          orientation={side}
          lastMove={shown ? pz.lastMove : null}
          highlights={pz.highlights}
          mark={marks.mark}
          shapes={pz.atLive ? (marks.shapes ?? shapes) : undefined}
          movable={canMove ? side : 'none'}
          onMove={pz.onMove}
          onPress={pz.status === 'refuted' ? pz.tryAgain : undefined}
        />
      }
      side={
        <Panel className="overflow-y-auto">
          <div className="flex items-center gap-2 border-b border-line p-4">
            <Brain size={22} weight="fill" className="text-[var(--q-book)]" />
            <h1 className="text-lg font-extrabold">{side === 'w' ? t('openings.repertoireWhite') : t('openings.repertoireBlack')}</h1>
            {queue && <span className="tabular ml-auto text-sm text-fg-3">{t('openings.dueCount', { count: queue.length })}</span>}
          </div>
          {queue && !card && total === 0 && (
            <EmptyState icon={<Brain size={28} weight="bold" />} text={t('openings.trainerEmpty')}>
              <Link to="/openings?tab=explorer" className="btn btn-primary">
                {t('openings.openExplorer')}
              </Link>
            </EmptyState>
          )}
          <div className={`min-h-[140px] p-4 ${queue && !card && total === 0 ? 'hidden' : ''}`}>
            {queue && !card && total !== 0 && (
              <div className="pop">
                <p className="mb-4 text-lg font-bold">{t('openings.allDone')}</p>
                {/* back to the tab the trainer is opened from */}
                <button className="btn w-full" onClick={() => nav('/openings?tab=repertoire')}>
                  {t('common.back')}
                </button>
              </div>
            )}
            {card && !result && <p className="text-lg font-bold">{t('openings.yourMove')}</p>}
            <div role="status">
              {card && result === 'right' && <TrainerStatus size="md" tone="right" title={t('openings.rightRep')} sub={whyText} />}
              {card && flashing && <PuzzleCoach pz={pz} />}
              {card && result === 'fixed' && <TrainerStatus size="md" tone="right" title={t('puzzles.moveRight', { san: card.san })} sub={whyText} />}
              {card && !flashing && result === 'wrong' && (
                <TrainerStatus size="md" tone="wrong" title={t('openings.wrongRep', { san: card.san })} sub={t('openings.playShown')} />
              )}
            </div>
            {/* the rest of the line names the answer, so it waits for one */}
            {card && line && <p className="mt-3 truncate text-sm text-fg-3">{result ? card.line : line.lead?.join(' ')}</p>}
          </div>
          {card && <TrainerNav at={pz} />}
          {pz.status === 'refuted' && (
            <div className="grid border-t border-line p-3">
              <TryAgain pz={pz} />
            </div>
          )}
          {done && (
            <div className="border-t border-line p-3">
              <button className="btn btn-primary btn-lg w-full" onClick={() => void next()}>
                {t('common.next')} <ArrowRight size={20} weight="bold" />
              </button>
            </div>
          )}
        </Panel>
      }
    />
  )
}
