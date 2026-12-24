import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { meaningOf } from './glossary'

const DELAY = 120
const WIDTH = 320
const EDGE = 8

/**
 * Explains a chess word while the pointer is on it. The words are marked where the app's text becomes elements
 * (glossary/jsx-runtime.ts), so this works on every screen.
 */
export function Terms() {
  const [tip, setTip] = useState<{ name: string; at: DOMRect } | null>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let on: Element | null = null
    let timer = 0
    const hide = () => {
      clearTimeout(timer)
      on = null
      setTip(null)
    }
    const show = (e: PointerEvent, wait: number) => {
      const word = (e.target as Element).closest<HTMLElement>('[data-term]')
      if (word === on) return
      hide()
      // the menu names places
      if (!word || word.closest('nav')) return
      on = word
      timer = window.setTimeout(() => {
        // a word broken over two lines is explained at the half the pointer is on
        const rects = [...word.getClientRects()]
        const at = rects.find((r) => e.clientY >= r.top && e.clientY <= r.bottom) ?? rects[0]
        if (at) setTip({ name: word.dataset.term!, at })
      }, wait)
    }
    const over = (e: PointerEvent) => e.pointerType !== 'touch' && show(e, DELAY)
    // a finger has nothing to hover with: a tap on the word explains it, the next one puts it away
    const tap = (e: PointerEvent) => e.pointerType === 'touch' && show(e, 0)
    document.addEventListener('pointerover', over)
    document.addEventListener('pointerup', tap)
    document.documentElement.addEventListener('pointerleave', hide)
    const away = ['pointerdown', 'scroll', 'keydown'] as const
    for (const kind of away) window.addEventListener(kind, hide, true)
    return () => {
      hide()
      document.removeEventListener('pointerover', over)
      document.removeEventListener('pointerup', tap)
      document.documentElement.removeEventListener('pointerleave', hide)
      for (const kind of away) window.removeEventListener(kind, hide, true)
    }
  }, [])

  // a popover lies over everything, an open dialog included
  useLayoutEffect(() => {
    if (tip) box.current?.showPopover?.()
  }, [tip])

  const meaning = tip && meaningOf(tip.name)
  if (!meaning) return null
  const { at } = tip
  const above = at.bottom > innerHeight * 0.7
  return (
    <div
      ref={box}
      popover="manual"
      role="tooltip"
      data-testid="term"
      className="pointer-events-none fixed m-0 w-max rounded-ui border border-line bg-side-white px-3 py-2 text-ui text-side-white-fg shadow-2xl"
      style={{
        inset: 'auto',
        maxWidth: WIDTH,
        left: Math.max(EDGE, Math.min(at.left, innerWidth - WIDTH - EDGE)),
        ...(above ? { bottom: innerHeight - at.top + EDGE } : { top: at.bottom + EDGE }),
      }}
    >
      <b>{tip.name}.</b> {meaning}
    </div>
  )
}
