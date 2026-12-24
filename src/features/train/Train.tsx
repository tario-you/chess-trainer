import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Check, GraduationCap, X } from '@phosphor-icons/react'
import { BoardLayout } from '../../board/BoardLayout'
import { Panel, ProgressBar, SectionTitle, Skeleton } from '../../ui/kit'
import { db, type PuzzleAttemptRow } from '../../db/db'
import { localDay } from '../../i18n/format'
import { useSettings } from '../../settings'
import { noPuzzleReason, puzzleById, puzzlesNear, themeList, type NoPuzzleReason } from '../puzzles/puzzlesData'
import { mistakeSchedule } from '../puzzles/mistakeSchedule'
import { usePuzzle } from '../puzzles/usePuzzle'
import { StatusBlock } from '../puzzles/TrainerStatus'
import { NoPuzzles } from '../puzzles/NoPuzzles'
import { AnalyzeButton, PuzzleActions, PuzzleBoard } from '../puzzles/PuzzleBoard'
import { COMEBACK, pickNext, type Pick } from './pick'
import { learn, motifRows, motifsOf, placed, placement, rating, skillFrom, toNextLevel, type Skill } from './skill'
import { recordTraining } from './record'

/** Puzzles in a day's training. More can be done; this is where the day is full. */
const DAY_GOAL = 20
const TILES_PER_ROW = 10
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

const SOURCE = { near: puzzlesNear, byId: puzzleById }

interface Result {
  solved: boolean
  /** how much the rating moved; null for a puzzle seen before, which is practice */
  delta: number | null
  levelUp: boolean
  /** when it comes back; null when it doesn't */
  back: number | null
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

  const next = useCallback(async () => {
    if (!skill.current) {
      attempts.current = (await db.puzzleAttempts.orderBy('date').toArray()).filter((a) => !a.deleted)
      skill.current = skillFrom(attempts.current)
    }
    const p = await pickNext(skill.current, attempts.current, SOURCE)
    setEmpty(p ? null : await noPuzzleReason())
    recorded.current = false
    setResult(null)
    setPick(p)
    setKey((k) => k + 1)
  }, [])

  useEffect(() => {
    void next()
  }, [next])

  const puzzle = pick?.puzzle ?? null
  /** The first try decides: a miss counts when it happens, whatever is found afterwards. */
  const record = (solved: boolean) => {
    const s = skill.current
    if (!puzzle || !s || recorded.current) return
    recorded.current = true
    const fresh = !attempts.current.some((a) => a.puzzleId === puzzle.id)
    const now = Date.now()
    const before = { rating: rating(s), level: s.level }
    const motifs = motifsOf(puzzle.themes)
    if (fresh) learn(s, puzzle.rating, motifs, solved, now)
    const row = recordTraining(puzzle, { solved, motifs, theme: pick?.motif, date: now, skill: fresh ? s : null })
    attempts.current.push(row)
    const mine = attempts.current.filter((a) => a.puzzleId === puzzle.id && a.mode === 'train')
    const missed = mine.findIndex((a) => !a.solved)
    const plan = missed < 0 ? null : mistakeSchedule(mine.slice(missed), now, 'train', COMEBACK)
    setResult({
      solved,
      delta: fresh ? rating(s) - before.rating : null,
      levelUp: before.level > 0 && s.level > before.level,
      back: plan && plan.status !== 'mastered' ? plan.due : null,
    })
  }

  const pz = usePuzzle(puzzle, { onMiss: () => record(false), onDone: (solved) => solved && record(true) })
  const done = pz.status === 'solved' || pz.status === 'failed'

  // Enter or Space goes on, unless it is pressing a button or a link
  useEffect(() => {
    if (!done) return
    const go = (e: KeyboardEvent) => {
      if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat || (e.target as HTMLElement).closest('button, a, input, select')) return
      e.preventDefault()
      void next()
    }
    window.addEventListener('keydown', go)
    return () => window.removeEventListener('keydown', go)
  }, [done, next])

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
  const date = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' })
  const today = attempts.current.filter((a) => a.mode === 'train' && localDay(a.date) === localDay())
  const lesson = pick?.puzzle.themes.map((th) => [th, LESSON[th]] as const).find(([, id]) => id)
  const firstMiss = puzzle && attempts.current.find((a) => a.puzzleId === puzzle.id && !a.solved)

  return (
    <BoardLayout
      board={puzzle ? <PuzzleBoard key={key} pz={pz} /> : <Skeleton className="aspect-square w-full" />}
      side={
        <Panel className="flex flex-col overflow-y-auto">
          <div className="border-b border-line p-4">
            {s && <Level skill={s} result={result} />}
          </div>
          <Today rows={today} waiting={!result} />
          <StatusBlock status={pz.status} color={pz.solverColor} />

          {/* what was asked is said afterwards: naming the tactic first would give it away */}
          {puzzle && pick && done && (
            <div className="space-y-1 px-4 pb-4 text-ui text-fg-2" data-testid="why">
              <p className="font-semibold text-fg">
                {pick.why === 'again' && firstMiss
                  ? t('train.again', { date: date.format(firstMiss.date) })
                  : t(pick.why === 'weak' ? 'train.weak' : 'train.measure', { motif: pick.motif ? t(`themes.${pick.motif}`) : themeList(puzzle.themes, t, 1) })}
              </p>
              <p className="tabular text-sm text-fg-3">
                {t('puzzles.puzzleRating', { rating: puzzle.rating })} · {t('train.chance', { pct: Math.round(pick.chance * 100) })} · {themeList(motifsOf(puzzle.themes), t, 4)}
              </p>
              {result?.back != null && (
                <p className="text-sm text-fg-3">{localDay(result.back) === localDay() ? t('train.backToday') : t('train.backOn', { date: date.format(result.back) })}</p>
              )}
            </div>
          )}

          <PuzzleActions
            pz={pz}
            onNext={() => void next()}
            onRetry={() => {
              // practice: the first try is already counted
              setPick((p) => p && { ...p, puzzle: { ...p.puzzle } })
              setKey((k) => k + 1)
            }}
          >
            <AnalyzeButton puzzle={puzzle} />
            {result && !result.solved && lesson && (
              <Link to={`/lessons/${lesson[1]}`} className="btn col-span-2">
                <GraduationCap size={20} weight="bold" /> {t('train.lesson', { motif: t(`themes.${lesson[0]}`) })}
              </Link>
            )}
          </PuzzleActions>
          {s && <Tactics skill={s} />}
        </Panel>
      }
    />
  )
}

function Level({ skill, result }: { skill: Skill; result: Result | null }) {
  const { t } = useTranslation()
  const known = placed(skill)
  const delta = result?.delta
  const share = known ? toNextLevel(skill) : placement(skill)
  return (
    <>
      <div className="flex items-baseline gap-2">
        <h1 className={known ? 'tabular text-2xl font-extrabold' : 'text-lg font-extrabold'}>
          <span key={skill.level} className={result?.levelUp ? 'pop inline-block text-accent' : undefined}>
            {known ? t('train.level', { level: skill.level }) : t('train.finding')}
          </span>
        </h1>
        {known && (
          <span className="tabular ml-auto rounded-md bg-panel-2 px-2.5 py-1 font-bold">
            {rating(skill)}
            {delta != null && (
              <span className={`ml-1.5 ${delta >= 0 ? 'text-win-text' : 'text-loss-text'}`}>
                {delta >= 0 ? '+' : '−'}
                {Math.abs(delta)}
              </span>
            )}
          </span>
        )}
      </div>
      <ProgressBar value={share} className="mt-3" label={known ? t('train.toNext', { level: skill.level + 1, pct: Math.floor(share * 100) }) : t('train.finding')} />
      <p className="tabular mt-1.5 text-sm text-fg-3" role="status">
        {result?.levelUp ? t('train.levelUp', { level: skill.level }) : known ? t('train.toNext', { level: skill.level + 1, pct: Math.floor(share * 100) }) : `${Math.round(share * 100)}%`}
      </p>
    </>
  )
}

/** The day's puzzles as a row of squares: solved, missed, the one on the board and the ones to go. */
function Today({ rows, waiting }: { rows: PuzzleAttemptRow[]; waiting: boolean }) {
  const { t } = useTranslation()
  const count = Math.max(DAY_GOAL, Math.ceil((rows.length + (waiting ? 1 : 0)) / TILES_PER_ROW) * TILES_PER_ROW)
  return (
    <div className="border-b border-line p-4">
      <div className="mb-2 flex items-baseline justify-between">
        <SectionTitle>{t('train.today')}</SectionTitle>
        <span className="tabular text-sm text-fg-3" data-testid="today">
          {rows.length} / {DAY_GOAL}
        </span>
      </div>
      <ol className="grid grid-cols-10 gap-1.5">
        {Array.from({ length: count }, (_, i) => {
          const a = rows[i]
          const here = waiting && i === rows.length
          const look = a ? (a.solved ? 'bg-accent text-black' : 'bg-danger text-white') : here ? 'bg-raise-2 ring-2 ring-accent' : 'bg-raise'
          return (
            <li key={i} className={`grid aspect-square place-items-center rounded-md ${look}`} aria-current={here ? 'step' : undefined}>
              {a && (a.solved ? <Check size={16} weight="bold" role="img" aria-label={t('puzzles.solved')} /> : <X size={16} weight="bold" role="img" aria-label={t('puzzles.failed')} />)}
            </li>
          )
        })}
      </ol>
    </div>
  )
}

/** Every measured tactic against the player's own level. */
function Tactics({ skill }: { skill: Skill }) {
  const { t } = useTranslation()
  const rows = motifRows(skill).slice(0, WEAKEST_SHOWN)
  return (
    <div className="border-t border-line p-4">
      <SectionTitle className="mb-2">{t('train.tactics')}</SectionTitle>
      {rows.length === 0 ? (
        <p className="text-ui text-fg-3">{t('train.tacticsEmpty')}</p>
      ) : (
        <ul className="space-y-2.5" data-testid="tactics">
          {rows.map((r) => (
            <li key={r.motif}>
              <div className="flex items-baseline gap-2 text-ui">
                <span className="min-w-0 flex-1 truncate font-semibold">{t(`themes.${r.motif}`)}</span>
                <span className="tabular text-fg-2">{r.rating}</span>
                <span className={`tabular w-10 text-right text-sm font-semibold ${r.gap >= 0 ? 'text-win-text' : 'text-loss-text'}`}>
                  {r.gap >= 0 ? '+' : '−'}
                  {Math.abs(r.gap)}
                </span>
              </div>
              <ProgressBar value={Math.min(600, Math.max(0, r.gap + 300))} max={600} className="mt-1" />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
