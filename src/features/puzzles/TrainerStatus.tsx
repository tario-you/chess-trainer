import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckCircle, XCircle } from '@phosphor-icons/react'

const ICON = { sm: 26, md: 36, lg: 40 } as const

/**
 * The right/wrong notice of every trainer (puzzles, lessons, opening cards). `motion` defaults to a
 * pop for right and a shake for wrong; null keeps a notice still when it only changes its text.
 */
export function TrainerStatus({
  tone,
  title,
  sub,
  motion = tone === 'right' ? 'pop' : 'shake',
  size = 'lg',
  strong = false,
}: {
  tone: 'right' | 'wrong'
  title: ReactNode
  /** a second line; false keeps the two-line title with the line hidden */
  sub?: ReactNode
  motion?: 'pop' | 'shake' | null
  /** sm: one inline line in the tone's colour (lessons); md: opening cards; lg: puzzles */
  size?: keyof typeof ICON
  /** a final verdict, larger than a step's */
  strong?: boolean
}) {
  const Icon = tone === 'right' ? CheckCircle : XCircle
  const color = tone === 'right' ? 'text-accent' : 'text-danger'
  const anim = motion ? `${motion} ` : ''
  if (size === 'sm')
    return (
      <div className={`${anim}flex items-center gap-2 font-bold ${color}`}>
        <Icon size={ICON.sm} weight="fill" />
        <span>{title}</span>
      </div>
    )
  const titleClass = strong ? 'text-xl font-extrabold' : sub !== undefined ? 'text-lg font-bold' : 'text-lg font-bold'
  return (
    <div className={`${anim}flex items-center gap-3`}>
      <Icon size={ICON[size]} weight="fill" className={color} />
      {sub === undefined ? (
        <span className={titleClass}>{title}</span>
      ) : (
        <div>
          <div className={titleClass}>{title}</div>
          {sub && <div className="text-ui text-fg-3">{sub}</div>}
        </div>
      )}
    </div>
  )
}

/**
 * True once `active` has lasted `delay` ms, and then for at least `min` ms: a check that ends quickly
 * shows nothing, one that is slow shows a spinner that does not blink.
 */
export function useLingering(active: boolean, delay: number, min: number): boolean {
  const [shown, setShown] = useState(false)
  const since = useRef(0)
  useEffect(() => {
    if (active) {
      const timer = setTimeout(() => {
        since.current = Date.now()
        setShown(true)
      }, delay)
      return () => clearTimeout(timer)
    }
    const timer = setTimeout(() => setShown(false), Math.max(0, min - (Date.now() - since.current)))
    return () => clearTimeout(timer)
  }, [active, delay, min])
  return shown
}
