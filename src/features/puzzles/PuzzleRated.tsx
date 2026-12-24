import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BoardLayout } from '../../board/BoardLayout'
import { Panel, Skeleton } from '../../ui/kit'
import { dailyPuzzle, getPuzzleRating, nextPuzzle, noPuzzleReason, recordAttempt, themeList, triedIn, type NoPuzzleReason, type Puzzle } from './puzzlesData'
import { usePuzzle } from './usePuzzle'
import { StatusBlock } from './PuzzleCoach'
import { PuzzleTurnBar } from './TurnBar'
import { NoPuzzles } from './NoPuzzles'
import { dropKept, readKept, useKept, type Progress } from './kept'
import { AnalyzeButton, PuzzleActions, PuzzleBoard } from './PuzzleBoard'

interface Given {
  puzzle: Puzzle
  delta: number | null
}

export default function PuzzleRated({ daily = false }: { daily?: boolean }) {
  const [params] = useSearchParams()
  const theme = params.get('theme') ?? undefined
  const slot = daily ? 'daily' : theme ? `theme:${theme}` : 'rated'
  return <Rated key={slot} slot={slot} daily={daily} theme={theme} />
}

function Rated({ slot, daily, theme }: { slot: string; daily: boolean; theme?: string }) {
  const { t } = useTranslation()
  const nav = useNavigate()
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [empty, setEmpty] = useState<NoPuzzleReason | null>(null)
  const [rating, setRating] = useState<number | null>(null)
  const [delta, setDelta] = useState<number | null>(null)
  const [key, setKey] = useState(0)
  /** the unplayed puzzles ran out and the user asked for played ones again */
  const [includeSeen, setIncludeSeen] = useState(false)
  /** where the puzzle was left, when it is one come back to */
  const [from, setFrom] = useState<Progress | null>(null)

  // the attempt guard: one result per puzzle shown (a puzzle served twice in a row is a new attempt)
  const recorded = useRef<string | null>(null)
  const shownId = useRef<string | null>(null)
  /** bumped per puzzle shown or retried: a rating change that arrives late belongs to none of them */
  const attempt = useRef(0)

  const load = useCallback(async () => {
    attempt.current++
    setDelta(null)
    const r = await getPuzzleRating()
    setRating(r.rating)
    let p: Puzzle | null
    if (daily) p = await dailyPuzzle()
    else {
      // not the one just shown, unless it is the only one there is
      const exclude = shownId.current ? new Set([shownId.current]) : undefined
      p = (await nextPuzzle(r.rating, { theme, includeSeen, exclude })) ?? (exclude ? await nextPuzzle(r.rating, { theme, includeSeen }) : null)
    }
    recorded.current = null
    shownId.current = p?.id ?? null
    if (!p) dropKept(slot)
    setEmpty(p ? null : await noPuzzleReason())
    setFrom(null)
    setPuzzle(p)
    setKey((k) => k + 1)
  }, [slot, daily, theme, includeSeen])

  // one puzzle at a time: the one on the board stays until the next is asked for
  const opened = useRef(false)
  useEffect(() => {
    const open = async () => {
      const kept = opened.current ? null : readKept<Given>(slot)
      opened.current = true
      // the day's puzzle is kept for its day
      if (!kept || (daily && kept.puzzle.id !== (await dailyPuzzle())?.id)) return load()
      setRating((await getPuzzleRating()).rating)
      recorded.current = kept.progress?.end ? kept.puzzle.id : null
      shownId.current = kept.puzzle.id
      setFrom(kept.progress)
      setDelta(kept.delta)
      setPuzzle(kept.puzzle)
      setKey((k) => k + 1)
    }
    void open()
  }, [load, slot, daily])

  const retry = () => {
    // the rating change belongs to the first try; a retry is practice and records nothing
    attempt.current++
    setDelta(null)
    setFrom(null)
    setPuzzle((p) => (p ? { ...p } : p))
    setKey((k) => k + 1)
  }

  const pz = usePuzzle(puzzle, {
    answerWrong: true,
    from,
    onDone: async (solved) => {
      if (!puzzle || recorded.current === puzzle.id) return
      recorded.current = puzzle.id
      const mine = attempt.current
      // the daily puzzle counts once: coming back to it later is practice
      if (daily && (await triedIn(puzzle.id, 'daily'))) return
      const before = rating ?? 0
      const after = await recordAttempt(puzzle, solved, daily ? 'daily' : theme ? 'theme' : 'rated', !daily, daily ? undefined : theme)
      if (after !== undefined) {
        setRating(after)
        if (mine === attempt.current) setDelta(after - before)
      }
    },
  })

  useKept<Given>(slot, puzzle && { puzzle, delta }, pz)

  const done = pz.status === 'solved' || pz.status === 'failed'

  const title = daily ? t('puzzles.daily') : theme ? t(`themes.${theme}`, theme) : t('puzzles.rated')

  if (empty)
    return (
      <div className="mx-auto max-w-md p-6">
        <Panel>
          <h1 className="px-5 pt-5 text-lg font-extrabold">{title}</h1>
          <NoPuzzles reason={empty} theme={theme} onRetry={() => void load()} onIncludePlayed={daily ? undefined : () => setIncludeSeen(true)} />
        </Panel>
      </div>
    )

  const onNext = daily ? () => void nav('/puzzles/rated') : () => void load()
  return (
    <BoardLayout
      board={puzzle ? <PuzzleBoard key={key} pz={pz} /> : <Skeleton className="aspect-square w-full" />}
      turn={<PuzzleTurnBar pz={pz} onNext={onNext} nextLabel={daily ? t('puzzles.more') : undefined} points={delta} />}
      side={
        <Panel className="flex flex-col overflow-y-auto">
          <div className="border-b border-line p-4">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-extrabold">{title}</h1>
              {rating !== null && !daily && (
                <span className="tabular ml-auto rounded-md bg-panel-2 px-2.5 py-1 font-bold">
                  {rating}
                  {delta !== null && (
                    <span className={`ml-1.5 ${delta >= 0 ? 'text-win-text' : 'text-loss-text'}`}>
                      {delta >= 0 ? '+' : '−'}
                      {Math.abs(delta)}
                    </span>
                  )}
                </span>
              )}
            </div>
          </div>

          <StatusBlock pz={pz} />

          {puzzle && done && (
            <p className="tabular px-4 pb-3 text-sm text-fg-3">
              {t('puzzles.puzzleRating', { rating: puzzle.rating })}
              {' · '}
              {themeList(puzzle.themes, t, 4)}
            </p>
          )}

          <PuzzleActions
            pz={pz}
            onNext={onNext}
            nextLabel={daily ? t('puzzles.more') : undefined}
            onRetry={retry}
          >
            <AnalyzeButton puzzle={puzzle} />
          </PuzzleActions>
        </Panel>
      }
    />
  )
}
