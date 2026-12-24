import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * Keeps a side panel on the page: when its content is taller than the panel, the parts marked `data-drop` go,
 * highest number first, until the rest fits; if it still doesn't, the panel is marked `data-tight` and its parts sit
 * closer. Measured after every change, the content's own included (a reason
 * that arrives late can take another line). On a phone the panel is what is left under the board.
 */
export function useRoom<T extends HTMLElement>() {
  const panel = useRef<T>(null)
  const fit = useCallback(() => {
    const el = panel.current
    if (!el) return
    const parts = [...el.querySelectorAll<HTMLElement>('[data-drop]')].sort((a, b) => Number(b.dataset.drop) - Number(a.dataset.drop))
    // a scrollbar shown while everything is tried would narrow the text, and count lines that are not there
    el.style.overflowY = 'hidden'
    for (const p of parts) p.hidden = false
    delete el.dataset.tight
    // a height that is not a whole number is rounded up on one side only
    const over = () => el.scrollHeight - el.clientHeight > 1
    for (const p of parts) {
      if (!over()) break
      p.hidden = true
    }
    if (over()) {
      el.dataset.tight = ''
      // sitting closer can make room for what went, the last to go first
      for (const p of parts.reverse()) {
        p.hidden = false
        if (!over()) continue
        p.hidden = true
        break
      }
    }
    el.style.overflowY = ''
  }, [])
  useLayoutEffect(fit)
  useLayoutEffect(() => {
    const el = panel.current
    if (!el) return
    // `hidden` is an attribute: hiding a part does not call this again
    const content = new MutationObserver(fit)
    content.observe(el, { childList: true, characterData: true, subtree: true })
    const size = new ResizeObserver(fit)
    if (el.parentElement) size.observe(el.parentElement)
    void document.fonts?.ready.then(fit)
    return () => {
      content.disconnect()
      size.disconnect()
    }
  }, [fit])
  return panel
}
