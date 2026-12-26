import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { GraduationCap } from '@phosphor-icons/react'
import { BoardLayout } from '../../board/BoardLayout'
import { Panel, ProgressBar, SectionTitle, Skeleton } from '../../ui/kit'
import { db, type PuzzleAttemptRow } from '../../db/db'
import { localDay } from '../../i18n/format'
import { useSettings } from '../../settings'
import { noPuzzleReason, puzzleById, puzzlesNear, type NoPuzzleReason } from '../puzzles/puzzlesData'
import { mistakeSchedule } from '../puzzles/mistakeSchedule'
import { usePuzzle } from '../puzzles/usePuzzle'
import { StatusBlock } from '../puzzles/PuzzleCoach'
import { NoPuzzles } from '../puzzles/NoPuzzles'
import { AnalyzeButton, PuzzleActions, PuzzleBoard } from '../puzzles/PuzzleBoard'
import { COMEBACK, pickNext, type Pick } from './pick'
import { learn, motifRating, motifRows, motifsOf, rating, skillFrom, type Skill } from './skill'
import { recordTraining } from './record'
import { useGithub } from '../../sync/github'
import { useWide } from '../play/game/useWide'
import { useRoom } from '../../ui/useRoom'
import { PuzzleTurnBar } from '../puzzles/TurnBar'
import { dropKept, readKept, useKept, type Progress } from '../puzzles/kept'
import { Signed } from '../puzzles/Signed'
import { usePast } from '../puzzles/past'
import { useExplain } from '../puzzles/explain'

const WEAKEST_SHOWN = 8

/** The lesson that teaches a motif, for the ones that have one. */
const LESSON: Record<string, string> = {
  hangingPiece: 'hanging-pieces',
  mateIn1: 'mate-in-one',
  smotheredMate: 'smothered-mate',
  fork: 'forks',
  pin: 'pin',
  skewer: 'skewer',
  discoveredAttack: 'discovered-attack',
  discoveredCheck: 'discovered-attack',
  promotion: 'promote-pawn',
  pawnEndgame: 'opposition',
  rookEndgame: 'lucena',
}

const SLOT = 'train'

const SOURCE = { near: puzzlesNear, byId: puzzleById }

interface Result {
  solved: boolean
  /** how much each of its skills moved; null for a puzzle seen before, which is practice */
  moved: Record<string, number> | null
  /** when it comes back; null when it doesn't */
  back: number | null
}

interface Given {
  pick: Pick
  result: Result | null
}

export default function Train() {
  const { t } = useTranslation()
  const lang = useSettings((s) => s.lang)
  // read once and kept up to date here: every result is one step, not a replay of the history
  const attempts = useRef<PuzzleAttemptRow[]>([])
  const skill = useRef<Skill | null>(null)
  const [pick, setPick] = useState<Pick | null>(null)
  const [empty, setEmpty] = useState<NoPuzzleReason | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [key, setKey] = useState(0)
  const recorded = useRef(false)
  /** where the puzzle was left, when it is one come back to */
  const [from, setFrom] = useState<Progress | null>(null)

  const read = useCallback(async () => {
    attempts.current = (await db.puzzleAttempts.orderBy('date').toArray()).filter((a) => !a.deleted)
    skill.current = skillFrom(attempts.current)
  }, [])
  // tries made on another Mac arrived: the skills count them, the puzzle on the board stays
  const pulled = useGithub((s) => s.pulled)
  const [, redraw] = useState(0)
  useEffect(() => {
    if (pulled) void read().then(() => redraw(pulled))
  }, [pulled, read])

  const next = useCallback(async () => {
    if (!skill.current) await read()
    const p = await pickNext(skill.current!, attempts.current, SOURCE)
    if (!p) dropKept(SLOT)
    setEmpty(p ? null : await noPuzzleReason())
    recorded.current = false
    setFrom(null)
    setResult(null)
    setPick(p)
    setKey((k) => k + 1)
  }, [read])

  // one puzzle at a time: the one on the board stays until the next is asked for
  useEffect(() => {
    const kept = readKept<Given>(SLOT)
    if (!kept) return void next()
    void read().then(() => {
      recorded.current = !!kept.result
      setFrom(kept.progress)
      setResult(kept.result)
      setPick(kept.pick)
      setKey((k) => k + 1)
    })
  }, [next, read])

  const puzzle = pick?.puzzle ?? null
  /** The first try decides: a miss counts when it happens, whatever is found afterwards; the solution asked for is one too. */
  const record = (solved: boolean) => {
    const s = skill.current
    if (!puzzle || !s || recorded.current) return
    recorded.current = true
    const fresh = !attempts.current.some((a) => a.puzzleId === puzzle.id)
    const now = Date.now()
    const motifs = motifsOf(puzzle.themes)
    const was = motifs.map((m) => motifRating(s, m))
    if (fresh) learn(s, puzzle.rating, motifs, solved, now)
    const row = recordTraining(puzzle, { solved, motifs, theme: pick?.motif, date: now, skill: fresh ? s : null })
    attempts.current.push(row)
    const mine = attempts.current.filter((a) => a.puzzleId === puzzle.id && a.mode === 'train')
    const missed = mine.findIndex((a) => !a.solved)
    const plan = missed < 0 ? null : mistakeSchedule(mine.slice(missed), now, 'train', COMEBACK)
    setResult({
      solved,
      moved: fresh ? Object.fromEntries(motifs.map((m, i) => [m, motifRating(s, m) - was[i]])) : null,
      back: plan && plan.status !== 'mastered' ? plan.due : null,
    })
  }

  // the puzzles before this one, to look at again; the one given stays where it was left
  const trained = () => attempts.current.filter((a) => a.mode === 'train').slice(0, recorded.current ? -1 : undefined)
  const { past, back, on, again: retryPast } = usePast(trained, key)
  const shown = past?.puzzle ?? puzzle
  const pz = usePuzzle(shown, {
    answerWrong: true,
    askSlip: true,
    whatIf: true,
    onMiss: () => !past && record(false),
    onDone: (solved) => !past && record(solved),
    from: past ? past.from : from,
  })
  useKept<Given>(SLOT, past ? null : pick && { pick, result }, pz)
  const goBack = back && (() => {
    if (!past) setFrom(readKept<Given>(SLOT)?.progress ?? null)
    back()
  })
  const done = pz.status === 'solved' || pz.status === 'failed'
  // on a page too short for all of it: the list of tactics goes first, and only a very long solution asks for more
  const panel = useRoom<HTMLElement>()
  const wide = useWide()

  // a puzzle looked back at shows the skills as they were right after it
  const then = useMemo(() => {
    if (!past || !attempts.current.length) return null
    const { row } = past
    const earlier = attempts.current.filter((a) => a.date < row.date)
    const motifs = motifsOf(past.puzzle.themes)
    const s = skillFrom(earlier)
    const was = motifs.map((m) => motifRating(s, m))
    const fresh = !earlier.some((a) => a.puzzleId === row.puzzleId)
    if (fresh) learn(s, row.rating, motifs, row.solved, row.date)
    return { skill: s, result: { solved: row.solved, back: null, moved: fresh ? Object.fromEntries(motifs.map((m, i) => [m, motifRating(s, m) - was[i]])) : null } satisfies Result }
  }, [past?.row]) // eslint-disable-line react-hooks/exhaustive-deps -- the row alone says which
  const ex = useExplain(shown, pz, skill.current ? rating(skill.current) : 1200)

  if (empty)
    return (
      <div className="mx-auto max-w-md p-6">
        <Panel>
          <h1 className="px-5 pt-5 text-lg font-extrabold">{t('train.title')}</h1>
          <NoPuzzles reason={empty} onRetry={() => void next()} />
        </Panel>
      </div>
    )

  const s = skill.current
  const onNext = past ? on : () => void next()
  const date = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' })
  const lesson = shown?.themes.map((th) => [th, LESSON[th]] as const).find(([, id]) => id)
  // each skill the puzzle asks for, with the player's rating and what this try did to it
  const told = then ? then.result : result
  const at = then?.skill ?? s
  const skills = at && shown ? motifsOf(shown.themes).map((m) => ({ name: t(`themes.${m}`), rating: motifRating(at, m), moved: told?.moved?.[m] ?? null })) : []
  const firstMiss = puzzle && attempts.current.find((a) => a.puzzleId === puzzle.id && !a.solved)

  return (
    <BoardLayout
      board={shown ? <PuzzleBoard key={past ? `${past.row.id}${past.from ? '' : ' again'}` : key} pz={pz} /> : <Skeleton className="aspect-square w-full" />}
      turn={<PuzzleTurnBar pz={pz} onNext={onNext} onPrev={goBack ?? null} ex={ex} skills={told ? skills : undefined} />}
      side={
        <Panel ref={panel} className="fit-room flex flex-col overflow-y-auto">
          <Skills skills={skills} result={told} />
          <StatusBlock pz={pz} ex={ex} />

          {past && done && (
            <p className="tabular px-4 pb-4 text-sm text-fg-3" data-testid="why" data-drop={-1}>
              {t('puzzles.puzzleRating', { rating: past.puzzle.rating })} · {date.format(past.row.date)}
            </p>
          )}
          {!past && puzzle && pick && done && (
            <div className="tabular space-y-0.5 px-4 pb-4 text-sm text-fg-3" data-testid="why" data-drop={-1}>
              {pick.why === 'again' && firstMiss && <p className="text-ui font-semibold text-fg">{t('train.again', { date: date.format(firstMiss.date) })}</p>}
              <p>
                {t('puzzles.puzzleRating', { rating: puzzle.rating })} · {t('train.chance', { pct: Math.round(pick.chance * 100) })}
              </p>
              {result?.back != null && <p>{localDay(result.back) === localDay() ? t('train.backToday') : t('train.backOn', { date: date.format(result.back) })}</p>}
            </div>
          )}

          <PuzzleActions
            pz={pz}
            onNext={onNext}
            onPrev={goBack ?? null}
            ex={ex}
            onRetry={() => {
              if (past) return retryPast()
              // practice: the first try is already counted
              setFrom(null)
              setPick((p) => p && { ...p, puzzle: { ...p.puzzle } })
              setKey((k) => k + 1)
            }}
          >
            <AnalyzeButton puzzle={shown} />
            {told && !told.solved && lesson && (
              <Link to={`/lessons/${lesson[1]}`} className="btn col-span-2">
                <GraduationCap size={20} weight="bold" /> {wide ? t('train.lesson', { motif: t(`themes.${lesson[0]}`) }) : t('nav.learn')}
              </Link>
            )}
          </PuzzleActions>
          {s && <Tactics skill={s} />}
        </Panel>
      }
    />
  )
}

interface SkillShown {
  name: string
  rating: number
  /** points won or lost on this puzzle; null when it doesn't count */
  moved: number | null
}

/**
 * What the puzzle on the board tests, with the player's rating on each skill and what this try did to it. Naming a
 * tactic gives the move away, so until the first try has counted there is only how many there are.
 */
function Skills({ skills, result }: { skills: SkillShown[]; result: Result | null }) {
  const { t } = useTranslation()
  return (
    <div className="border-b border-line p-4 in-data-tight:py-2 max-lg:py-2" data-testid="skills">
      <div className={`flex items-baseline justify-between gap-3 ${result ? 'max-lg:in-data-tight:hidden' : ''}`}>
        <h1 className="text-lg font-extrabold max-lg:text-ui">{t('train.skills')}</h1>
        {/* points lost can stand over a right answer found later: say what they are for */}
        {!(result?.moved && result.solved) && (
          <span className="text-right text-sm text-fg-3">{t(!result ? 'train.skillsHidden' : result.moved ? 'train.skillsFirst' : 'train.skillsSame')}</span>
        )}
      </div>
      <ul className="mt-1 in-data-tight:mt-0 in-data-tight:flex in-data-tight:flex-wrap in-data-tight:gap-x-5 max-lg:mt-0 max-lg:flex max-lg:flex-wrap max-lg:gap-x-4">
        {skills.map(({ name, rating, moved }, i) =>
          result ? (
            <li key={i} className="flex h-10 items-center gap-3 in-data-tight:h-7 in-data-tight:gap-1.5 max-lg:h-7 max-lg:gap-1.5">
              <span className="min-w-0 flex-1 truncate text-lg font-bold in-data-tight:flex-none in-data-tight:text-ui max-lg:flex-none max-lg:text-ui">{name}</span>
              <span className="tabular text-xl font-extrabold in-data-tight:text-ui max-lg:text-ui">{rating}</span>
              {moved !== null && (
                <span className={`pop tabular min-w-14 rounded-md px-2 py-0.5 text-center text-lg font-extrabold in-data-tight:min-w-0 in-data-tight:px-1 in-data-tight:py-0 in-data-tight:text-ui max-lg:min-w-0 max-lg:px-1 max-lg:py-0 max-lg:text-ui ${moved < 0 ? 'bg-danger-strong text-white' : 'bg-accent text-black'}`}>
                  <Signed n={moved} />
                </span>
              )}
            </li>
          ) : (
            <li key={i} className="flex h-10 items-center justify-between max-lg:hidden" aria-hidden>
              <span className="h-4 rounded-md bg-raise" style={{ width: `${46 - (i % 3) * 9}%` }} />
              <span className="h-4 w-20 rounded-md bg-raise" />
            </li>
          ),
        )}
      </ul>
    </div>
  )
}

/** The weakest tactics, as many as the page has room for. */
function Tactics({ skill }: { skill: Skill }) {
  const { t } = useTranslation()
  const rows = motifRows(skill).slice(0, WEAKEST_SHOWN)
  return (
    <div className="border-t border-line p-4" data-drop={1}>
      <SectionTitle className="mb-2">{t('train.tactics')}</SectionTitle>
      {rows.length === 0 ? (
        <p className="text-ui text-fg-3">{t('train.tacticsEmpty')}</p>
      ) : (
        <ul className="space-y-2.5" data-testid="tactics">
          {rows.map((r, i) => (
            // the last rows go first, the first one only with the whole section
            <li key={r.motif} data-drop={i ? i + 1 : undefined}>
              <div className="flex items-baseline gap-2 text-ui">
                <span className="min-w-0 flex-1 truncate font-semibold">{t(`themes.${r.motif}`)}</span>
                <span className="tabular text-fg-2">{r.rating}</span>
              </div>
              <ProgressBar value={Math.min(600, Math.max(0, r.gap + 300))} max={600} className="mt-1" />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
