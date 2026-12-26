import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowCounterClockwise, ArrowLeft, ArrowRight, ChatText, Eye, Lightbulb, MagnifyingGlass } from '@phosphor-icons/react'
import { Board, type BoardProps } from '../../board/Board'
import { uciArrow } from '../../board/shapes'
import { fenTurn, uciLineToSan } from '../../chess/util'
import { MoveNav } from '../analysis/MoveNav'
import { SlipButtons, TurnFlash } from './TurnBar'
import { useWide } from '../play/game/useWide'
import type { Explainer } from './explain'
import { solverColor, type Puzzle } from './puzzlesData'
import type { PuzzleState } from './usePuzzle'
import { overlayOpen } from '../../ui/kit'

/** Where a trainer's board stands among its moves. */
type Browse = Pick<PuzzleState, 'ply' | 'total' | 'atLive' | 'goto'>

/**
 * A trainer's board. While `running`, a press on a position browsed back to returns to the newest, where moves are
 * made; `onPress` takes the press instead (a wrong move is taken back by it), before the board sees it.
 */
export function TrainerBoard({ at, running, free, onPress, ...board }: { at: Browse; running: boolean; /** every position takes a move, not only the newest */ free?: boolean; onPress?: () => void } & BoardProps) {
  const press = () => {
    if (onPress) onPress()
    else if (running && !at.atLive) at.goto(at.total)
  }
  return (
    <div onPointerDown={(e) => e.button === 0 && press()}>
      <Board {...board} movable={at.atLive || free ? board.movable : 'none'} />
    </div>
  )
}

/** What a puzzle's board shows beyond the position: the verdict on the move, and the opponent's answer as an arrow. */
export function usePuzzleMarks(pz: PuzzleState) {
  const { square, ok } = pz.mark ?? {}
  const reply = pz.status === 'refuted' && pz.atLive ? pz.answer?.reply : null
  const uci = reply && reply.from + reply.to
  return {
    mark: useMemo(() => (square ? { square, ok: !!ok } : null), [square, ok]),
    shapes: useMemo(() => (uci ? [uciArrow(uci, 'red')] : undefined), [uci]),
  }
}

/** The move bar of a trainer: the arrow keys as buttons. */
export const TrainerNav = ({ at }: { at: Browse }) => <MoveNav ply={at.ply} total={at.total} goto={at.goto} />

/** The board of a running puzzle, from the solver's side; give it a `key` to start it afresh. */
export function PuzzleBoard({ pz, locked = false }: { pz: PuzzleState; locked?: boolean }) {
  const side = pz.solverColor
  const marks = usePuzzleMarks(pz)
  const over = pz.status === 'solved' || pz.status === 'failed'
  const free = !locked && pz.free && !pz.branch?.busy
  return (
    <div className="relative">
      <TrainerBoard
        at={pz}
        running={!locked && !over}
        free={free}
        fen={pz.fen}
        orientation={side}
        lastMove={pz.lastMove}
        highlights={pz.highlights}
        {...marks}
        movable={free ? fenTurn(pz.fen) : !locked && pz.canMove ? side : 'none'}
        onMove={pz.onMove}
        onPress={!locked && pz.status === 'refuted' ? pz.tryAgain : undefined}
      />
      {!locked && !over && <TurnFlash color={side} />}
    </div>
  )
}

/** The two-column button row under a trainer's panel. */
export function ActionGrid({ children }: { children: ReactNode }) {
  return <div className="acts grid grid-cols-2 gap-2 border-t border-line p-3 in-data-tight:gap-1.5 in-data-tight:py-2 in-data-tight:[&_.btn]:min-h-9">{children}</div>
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

export function ExplainButton({ ex, className = '' }: { ex: Explainer; className?: string }) {
  const { t } = useTranslation()
  return (
    <button className={`btn ${className}`} onClick={ex.toggle} aria-pressed={ex.open}>
      <ChatText size={20} weight="bold" /> {t(ex.open ? 'puzzles.explainHide' : 'puzzles.explain')}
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

/** Enter or Space does the panel's main thing, unless it is pressing a button or a link. */
export function useEnter(act: (() => void) | undefined) {
  const ref = useRef(act)
  ref.current = act
  useEffect(() => {
    const go = (e: KeyboardEvent) => {
      if (!ref.current || overlayOpen() || (e.key !== 'Enter' && e.key !== ' ') || e.repeat || (e.target as HTMLElement).closest('button, a, input, select')) return
      e.preventDefault()
      ref.current()
    }
    window.addEventListener('keydown', go)
    return () => window.removeEventListener('keydown', go)
  }, [])
}

/** Takes the wrong move and its answer back; there only once the answer is on the board. */
export function TryAgain({ pz }: { pz: PuzzleState }) {
  const { t } = useTranslation()
  if (pz.status !== 'refuted') return null
  return (
    <button className="btn btn-danger col-span-2 btn-lg" onClick={pz.tryAgain}>
      <ArrowCounterClockwise size={20} weight="bold" /> {t('puzzles.tryAgain')}
    </button>
  )
}

/**
 * The move bar, then Hint and Solution while the puzzle runs, under Try again once a wrong move was answered;
 * Next (when there is one), Retry and the screen's own follow-up (`children`) once it is over.
 */
export function PuzzleActions({
  pz,
  onNext,
  nextLabel,
  onRetry,
  onPrev,
  ex,
  children,
}: {
  pz: PuzzleState
  onNext?: () => void
  /** what Next does when it is not "next puzzle" (the last of a run leads on to more puzzles) */
  nextLabel?: ReactNode
  onRetry: () => void
  /** on a screen that can go back a puzzle; null while there is none before this one */
  onPrev?: (() => void) | null
  ex?: Explainer | null
  children: ReactNode
}) {
  const { t } = useTranslation()
  const done = pz.status === 'solved' || pz.status === 'failed'
  const wide = useWide()
  const prev = onPrev !== undefined && (
    <button className={`btn ${done && ex ? '' : 'col-span-2'}`} onClick={onPrev ?? undefined} disabled={!onPrev}>
      <ArrowLeft size={20} weight="bold" /> {t('puzzles.prev')}
    </button>
  )
  useEnter(done ? onNext : pz.status === 'refuted' || pz.status === 'slip' ? pz.tryAgain : undefined)
  return (
    // at hand under a solution longer than the panel, which scrolls behind
    <div className="sticky bottom-0 z-1 shrink-0 bg-panel">
      {/* on a phone the row of moves does this once the puzzle is over, and before that it goes when there is no room */}
      <div className={done ? 'max-lg:hidden' : ''} data-drop={wide ? undefined : 0.5}>
        <TrainerNav at={pz} />
      </div>
      <ActionGrid>
        {done ? (
          <>
            {onNext && <NextButton onClick={onNext}>{nextLabel ?? t('puzzles.next')}</NextButton>}
            {prev}
            {ex && <ExplainButton ex={ex} className={prev ? '' : 'col-span-2'} />}
            <RetryButton onClick={onRetry} />
            {children}
          </>
        ) : (
          <>
            <TryAgain pz={pz} />
            {pz.status === 'slip' && <SlipButtons pz={pz} className="btn btn-lg" />}
            <HintButton onClick={pz.hint} disabled={pz.status !== 'playing' && pz.status !== 'refuted'} />
            <SolutionButton pz={pz} />
            {prev}
          </>
        )}
      </ActionGrid>
    </div>
  )
}
