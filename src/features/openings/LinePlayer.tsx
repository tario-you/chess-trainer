import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useLiveQuery } from 'dexie-react-hooks'
import { Chess } from 'chess.js'
import type { DrawShape } from '@lichess-org/chessground/draw'
import { ArrowCounterClockwise, Brain, CheckCircle } from '@phosphor-icons/react'
import { BoardLayout } from '../../board/BoardLayout'
import { PieceIcon } from '../../board/PieceIcon'
import { uciArrow } from '../../board/shapes'
import { loadOpenings, type Opening } from '../../chess/openings'
import { START_FEN, epd, playUci, uciOf } from '../../chess/util'
import { db, put, type LessonProgressRow } from '../../db/db'
import { Panel } from '../../ui/kit'
import { NotFound } from '../../ui/NotFound'
import { useRoom } from '../../ui/useRoom'
import { useWide } from '../play/game/useWide'
import { ActionGrid, HintButton, NextButton, TrainerBoard, TrainerNav, TryAgain, useEnter, usePuzzleMarks } from '../puzzles/PuzzleBoard'
import { refutationText, slipText } from '../puzzles/PuzzleCoach'
import { TrainerStatus } from '../puzzles/TrainerStatus'
import { TurnBar } from '../puzzles/TurnBar'
import { usePuzzle, type PuzzleLine } from '../puzzles/usePuzzle'
import { COURSES, linePath, progressId, textIn, type Course, type CourseLine } from './courses'
import { reviewLine } from './repertoire'

export default function LinePlayer() {
  const { t } = useTranslation()
  const params = useParams()
  const course = COURSES.find((c) => c.id === params.course)
  const line = course?.lines.find((l) => l.id === params.line)
  if (!course || !line)
    return (
      <NotFound
        title={t('openings.lineNotFound')}
        action={
          <Link to="/openings" className="btn btn-primary">
            {t('openings.allLines')}
          </Link>
        }
      />
    )
  return <Player course={course} line={line} />
}

/** The line's moves in UCI. */
function ucisOf(line: CourseLine): string[] {
  const c = new Chess()
  return line.moves.map(({ san }) => uciOf(c.move(san)))
}

/** The next line of the course still to learn, after this one first. */
function nextLine(course: Course, line: CourseLine, done: ReadonlySet<string>): CourseLine | undefined {
  const at = course.lines.indexOf(line)
  return [...course.lines.slice(at + 1), ...course.lines.slice(0, at)].find((l) => !done.has(progressId(course, l)))
}

/**
 * One line of an opening, twice over: first each move is shown with what it is for, then the same line is played
 * from memory. After that its moves are cards of the repertoire, which brings them back for review.
 */
function Player({ course, line }: { course: Course; line: CourseLine }) {
  const { t, i18n } = useTranslation()
  const nav = useNavigate()
  const lang = i18n.language
  const { side } = course
  const { moves } = line
  const panel = useRoom<HTMLDivElement>()
  const wide = useWide()
  const [run, setRun] = useState<{ recall: boolean }>({ recall: false })
  const { recall } = run
  /** positions missed in this run from memory */
  const missed = useRef(new Set<string>())
  const [missCount, setMissCount] = useState(0)
  /** a move with a name of its own that this line does not play; it is not a mistake */
  const [other, setOther] = useState<{ san: string; name: string } | null>(null)
  const [book, setBook] = useState<Map<string, Opening>>()
  useEffect(() => void loadOpenings().then(setBook), [])
  const progress = useLiveQuery(() => db.lessonProgress.filter((p) => !p.deleted && p.completed).toArray(), [])

  const start = (next: boolean) => {
    missed.current = new Set()
    setMissCount(0)
    setOther(null)
    setRun({ recall: next })
  }

  // White starts from the empty board's first move; for Black the opponent's first move is played before
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `run` restarts the line
  const puzzle: PuzzleLine = useMemo(() => ({ fen: START_FEN, moves: ucisOf(line) }), [line, run])
  const pz = usePuzzle(puzzle, {
    setupMove: side === 'b',
    answerWrong: recall,
    mateCounts: false,
    onDone: () => {
      if (recall) void keep()
    },
  })
  const over = pz.status === 'solved' || pz.status === 'failed'
  const flashing = pz.status === 'wrong' || pz.status === 'refuted'
  const learned = recall && over

  const keep = async () => {
    setMissCount(missed.current.size)
    const id = progressId(course, line)
    await put<LessonProgressRow>('lessonProgress', { id, lessonId: id, stepsDone: moves.length, completed: true })
    await reviewLine(moves.map((x) => x.san), side, missed.current)
  }

  /** the position the learner has to answer */
  const live = pz.steps.at(-1)?.fen ?? START_FEN
  const onMove = (from: string, to: string, promotion?: string) => {
    const uci = from + to + (promotion ?? '')
    if (uci !== puzzle.moves[pz.steps.length - 1]) {
      const m = playUci(new Chess(live), uci)
      const known = m && book?.get(epd(m.after))
      if (known) {
        pz.tryAgain()
        return setOther({ san: m.san, name: known.name })
      }
      if (recall) missed.current.add(epd(live))
    }
    setOther(null)
    pz.onMove(from, to, promotion)
  }
  // Board keeps the handler of its last render, which a new `book` or a restarted line does not cause
  const onMoveRef = useRef(onMove)
  onMoveRef.current = onMove
  const boardMove = useCallback((from: string, to: string, promotion?: string) => onMoveRef.current(from, to, promotion), [])

  const hint = () => {
    if (pz.status === 'playing') missed.current.add(epd(live))
    setOther(null)
    pz.hint()
  }

  const isMine = (i: number) => (i % 2 === 0) === (side === 'w')
  /** the learner's move this position is about: the one to make, or the one just made */
  const at = isMine(pz.ply) && pz.ply < moves.length ? pz.ply : pz.ply - 1
  const marks = usePuzzleMarks(pz)
  const asking = pz.atLive && pz.status === 'playing'
  const arrow = !recall && asking ? puzzle.moves[at] : undefined
  // a new list also puts back the piece of a move that was not taken (`other`)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- see above
  const shapes: DrawShape[] = useMemo(() => (arrow ? [uciArrow(arrow, 'green')] : []), [arrow, other])

  const done = useMemo(() => new Set([...(progress ?? []).map((p) => p.lessonId), progressId(course, line)]), [progress, course, line])
  const next = learned ? nextLine(course, line, done) : undefined
  const goNext = () => nav(next ? linePath(course, next) : '/openings')
  useEnter(pz.status === 'refuted' ? pz.tryAgain : learned ? goNext : over ? () => start(true) : undefined)

  const theirs = side === 'w' ? 'openings.blackPlays' : 'openings.whitePlays'
  const wrongSan = pz.trial?.[0].move?.san
  /** the opponent's move before the one this position is about */
  const before = at > 0 ? moves[at - 1] : null

  const lesson = at >= 0 && (
    <>
      {before && (
        <div className="mb-4 max-lg:mb-2" data-drop={wide ? undefined : 1}>
          <p className="font-bold text-fg-2">{t(theirs, { san: before.san })}</p>
          <p className="mt-0.5 max-w-[60ch] text-ui text-fg-3">{textIn(before.note, lang)}</p>
        </div>
      )}
      <p className="text-xl font-extrabold">{t('openings.play', { san: moves[at].san })}</p>
      <p className="mt-1 max-w-[60ch] text-ui text-fg-2">{textIn(moves[at].note, lang)}</p>
    </>
  )

  /** the learner's last move on the board, and the opponent's answer to it */
  const lastMine = isMine(pz.ply - 1) ? pz.ply - 1 : pz.ply - 2
  const theirLast = pz.ply > 0 && !isMine(pz.ply - 1) ? moves[pz.ply - 1] : null
  const { answer } = pz
  const quiz = flashing ? (
    <>
      <TrainerStatus key={pz.misses} size="md" tone="wrong" title={t('openings.notHere', { san: wrongSan })} />
      <div className="mt-3 rounded-lg bg-panel-2 p-3" data-testid="answer">
        {pz.status === 'wrong' ? (
          <p className="text-ui text-fg-2">{t('puzzles.answering')}</p>
        ) : (
          <>
            {answer && slipText(answer, t, lang) && <p className="mb-1.5 text-ui text-fg-2">{slipText(answer, t, lang)}</p>}
            {answer?.reply && <p className="font-bold">{t(answer.reply.color === 'w' ? 'puzzles.answerWhite' : 'puzzles.answerBlack', { san: answer.reply.san })}</p>}
            <p className="mt-0.5 text-ui text-fg-2">{(answer && refutationText(answer, t, lang)) ?? t('puzzles.incorrect')}</p>
          </>
        )}
      </div>
    </>
  ) : (
    <>
      {lastMine >= 0 && (
        <div className="mb-4 max-lg:mb-2">
          <TrainerStatus key={lastMine} size="md" tone="right" title={t('puzzles.moveRight', { san: moves[lastMine].san })} sub={textIn(moves[lastMine].note, lang)} />
        </div>
      )}
      {theirLast && <p className="font-bold text-fg-2">{t(theirs, { san: theirLast.san })}</p>}
      {asking && <p className="text-xl font-extrabold">{t('openings.yourMove')}</p>}
    </>
  )

  return (
    <BoardLayout
      keepSide
      turn={
        <TurnBar
          color={side}
          tone={learned ? 'right' : recall && flashing ? 'wrong' : 'turn'}
          title={learned ? t('openings.learned') : recall && flashing ? t('openings.notHere', { san: wrongSan }) : undefined}
        />
      }
      board={
        <TrainerBoard
          at={pz}
          running={!over}
          fen={pz.fen}
          orientation={side}
          lastMove={pz.lastMove}
          highlights={pz.highlights}
          mark={marks.mark}
          shapes={marks.shapes ?? shapes}
          movable={pz.canMove ? side : 'none'}
          onMove={boardMove}
          onPress={pz.status === 'refuted' ? pz.tryAgain : undefined}
        />
      }
      side={
        <Panel ref={panel} className="fit-room overflow-y-auto">
          <div className="flex items-center gap-2.5 border-b border-line p-4 max-lg:py-2">
            <PieceIcon piece="k" color={side} size={28} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-fg-3">{textIn(course.name, lang)}</div>
              <h1 className="truncate text-lg leading-tight font-extrabold">{textIn(line.name, lang)}</h1>
            </div>
          </div>
          <div className="flex gap-1 px-4 pt-3 max-lg:pt-2" aria-hidden>
            {moves.map((_, i) => isMine(i) && <span key={i} className={`h-1.5 flex-1 rounded-full ${i < pz.steps.length - 1 ? 'bg-accent' : 'bg-raise'}`} />)}
          </div>
          <div className="min-h-[140px] p-4 max-lg:min-h-0 max-lg:py-2.5" role="status" data-testid="line-coach" data-phase={learned ? 'learned' : recall ? 'recall' : 'learn'}>
            {learned ? (
              <div className="pop text-center">
                <CheckCircle size={44} weight="fill" className="mx-auto text-accent-mark" />
                <p className="mt-2 text-xl font-extrabold">{t('openings.learned')}</p>
                <p className="mx-auto mt-1 max-w-[44ch] text-ui text-fg-2">
                  {t('openings.saved')} {missCount > 0 && t('openings.savedMissed', { count: missCount })}
                </p>
              </div>
            ) : (
              <>
                {!recall && at <= 1 && (
                  <p className="mb-4 max-w-[60ch] text-ui text-fg-2 max-lg:mb-2" data-drop={wide ? undefined : 2}>
                    {textIn(line.intro, lang)}
                  </p>
                )}
                {other && <p className="mb-4 rounded-lg bg-panel-2 p-3 text-ui font-semibold max-lg:mb-2">{t('openings.otherMove', other)}</p>}
                {recall ? quiz : lesson}
              </>
            )}
          </div>
          <div data-drop={wide ? undefined : 0.5}>
            <TrainerNav at={pz} />
          </div>
          <ActionGrid>
            {learned ? (
              <>
                <NextButton onClick={goNext}>{t(next ? 'openings.nextLine' : 'openings.allLines')}</NextButton>
                {next && (
                  <button className="btn col-span-2" onClick={() => nav('/openings')}>
                    {t('openings.allLines')}
                  </button>
                )}
              </>
            ) : recall ? (
              <>
                <TryAgain pz={pz} />
                <HintButton onClick={hint} disabled={pz.status !== 'playing' && pz.status !== 'refuted'} />
                <button className="btn" onClick={() => start(false)}>
                  <ArrowCounterClockwise size={20} weight="bold" /> {t('openings.showAgain')}
                </button>
              </>
            ) : (
              <button className={`btn col-span-2 ${over ? 'btn-primary btn-lg' : ''}`} onClick={() => start(true)}>
                <Brain size={20} weight="bold" /> {t('openings.fromMemory')}
              </button>
            )}
          </ActionGrid>
        </Panel>
      }
    />
  )
}
