import { useEffect, useRef, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowCounterClockwise, ArrowRight, Eye, Lightbulb, MagnifyingGlass } from '@phosphor-icons/react'
import { Board, type BoardProps } from '../../board/Board'
import { uciLineToSan } from '../../chess/util'
import { MoveNav } from '../analysis/MoveNav'
import { solverColor, type Puzzle } from './puzzlesData'
import type { PuzzleState } from './usePuzzle'
import { overlayOpen } from '../../ui/kit'

/** Where a trainer's board stands among its moves. */
type Browse = Pick<PuzzleState, 'ply' | 'total' | 'atLive' | 'goto'>

/** A trainer's board. While `running`, a press on a position browsed back to returns to the newest, where moves are made. */
export function TrainerBoard({ at, running, ...board }: { at: Browse; running: boolean } & BoardProps) {
  return (
    <div onPointerDown={(e) => running && !at.atLive && e.button === 0 && at.goto(at.total)}>
      <Board {...board} movable={at.atLive ? board.movable : 'none'} />
    </div>
  )
}

/** The move bar of a trainer: the arrow keys as buttons. */
export const TrainerNav = ({ at }: { at: Browse }) => <MoveNav ply={at.ply} total={at.total} goto={at.goto} />

/** The board of a running puzzle, from the solver's side; give it a `key` to start it afresh. */
export function PuzzleBoard({ pz, locked = false }: { pz: PuzzleState; locked?: boolean }) {
  const side = pz.solverColor
  return (
    <TrainerBoard
      at={pz}
      running={!locked && pz.status !== 'solved' && pz.status !== 'failed'}
      fen={pz.fen}
      orientation={side}
      lastMove={pz.lastMove}
      highlights={pz.highlights}
      movable={!locked && (pz.status === 'playing' || pz.status === 'correct') ? side : 'none'}
      onMove={pz.onMove}
    />
  )
}

/** The two-column button row under a trainer's panel. */
export function ActionGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-2 border-t border-line p-3">{children}</div>
}

export function NextButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button className="btn btn-primary col-span-2 btn-lg" onClick={onClick}>
      {children} <ArrowRight size={20} weight="bold" />
    </button>
  )
}

export function HintButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  const { t } = useTranslation()
  return (
    <button className="btn" onClick={onClick} disabled={disabled}>
      <Lightbulb size={20} weight="bold" /> {t('puzzles.hint')}
    </button>
  )
}

export function SolutionButton({ pz }: { pz: PuzzleState }) {
  const { t } = useTranslation()
  return (
    <button className="btn" onClick={pz.showSolution} disabled={pz.status === 'loading'}>
      <Eye size={20} weight="bold" /> {t('puzzles.solution')}
    </button>
  )
}

export function RetryButton({ onClick, children, className = '' }: { onClick: () => void; children?: ReactNode; className?: string }) {
  const { t } = useTranslation()
  return (
    <button className={`btn ${className}`} onClick={onClick}>
      <ArrowCounterClockwise size={20} weight="bold" /> {children ?? t('puzzles.retry')}
    </button>
  )
}

/** Opens the puzzle in the analysis board where the solver started, its solution ahead on the arrow keys. */
export function AnalyzeButton({ puzzle }: { puzzle: Puzzle | null }) {
  const { t } = useTranslation()
  const nav = useNavigate()
  const open = () => {
    if (!puzzle) return
    const line = { fen: puzzle.fen, moves: uciLineToSan(puzzle.fen, puzzle.moves).join(' '), ply: '1', orientation: solverColor(puzzle) === 'w' ? 'white' : 'black' }
    nav(`/analysis?${new URLSearchParams(line)}`)
  }
  return (
    <button className="btn" onClick={open}>
      <MagnifyingGlass size={20} weight="bold" /> {t('puzzles.analyze')}
    </button>
  )
}

/**
 * The move bar, then Hint and Solution while the puzzle runs; Next (when there is one; Enter or Space
 * too), Retry and the screen's own follow-up (`children`) once it is over.
 */
export function PuzzleActions({
  pz,
  onNext,
  nextLabel,
  onRetry,
  children,
}: {
  pz: PuzzleState
  onNext?: () => void
  /** what Next does when it is not "next puzzle" (the last of a run leads on to more puzzles) */
  nextLabel?: ReactNode
  onRetry: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const done = pz.status === 'solved' || pz.status === 'failed'
  const next = useRef(onNext)
  next.current = onNext
  // Enter or Space goes on, unless it is pressing a button or a link
  useEffect(() => {
    if (!done) return
    const go = (e: KeyboardEvent) => {
      if (!next.current || overlayOpen() || (e.key !== 'Enter' && e.key !== ' ') || e.repeat || (e.target as HTMLElement).closest('button, a, input, select')) return
      e.preventDefault()
      next.current()
    }
    window.addEventListener('keydown', go)
    return () => window.removeEventListener('keydown', go)
  }, [done])
  return (
    <>
      <TrainerNav at={pz} />
      <ActionGrid>
        {done ? (
          <>
            {onNext && <NextButton onClick={onNext}>{nextLabel ?? t('puzzles.next')}</NextButton>}
            <RetryButton onClick={onRetry} />
            {children}
          </>
        ) : (
          <>
            <HintButton onClick={pz.hint} disabled={pz.status !== 'playing'} />
            <SolutionButton pz={pz} />
          </>
        )}
      </ActionGrid>
    </>
  )
}
