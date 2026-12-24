import { useEffect, useRef } from 'react'
import { keepsKeys, letterOf, overlayOpen, takesLetters } from '../ui/kit'

/** The letters that step like ← and →: A and D for the left hand, H and L for the right. */
const STEP: Record<string, number> = { a: -1, h: -1, d: 1, l: 1 }

/** Inputs that hold no text and make nothing of the arrow keys: pressing one must not take the keys from the board. */
const KEYLESS = ['checkbox', 'button', 'submit', 'reset', 'file', 'image', 'color']
/** Fields that hold text: while empty they have nowhere for a caret to go. */
const TEXT = ['text', 'search', 'url', 'email', 'tel', 'password']

/** Whether the focused control has its own use for the arrow keys. */
function wantsKeys(el: HTMLElement | null): boolean {
  if (!el) return false
  if (el.isContentEditable || el.tagName === 'SELECT') return true
  if (el instanceof HTMLTextAreaElement) return el.value !== ''
  if (el instanceof HTMLInputElement) return !KEYLESS.includes(el.type) && !(TEXT.includes(el.type) && el.value === '')
  return false
}

/**
 * Lichess-style keys for any board with a move history: ← → step, and A D or H L; ↑ / Home first,
 * ↓ / End last, F flips. Ignored while typing or with a sheet open.
 */
export function useBoardKeys({ ply, total, goto, flip, enabled = true }: { ply: number; total: number; goto: (ply: number) => void; flip?: () => void; enabled?: boolean }) {
  const state = useRef({ ply, total, goto, flip, enabled })
  state.current = { ply, total, goto, flip, enabled }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const s = state.current
      if (!s.enabled || e.altKey || e.ctrlKey || e.metaKey || wantsKeys(el)) return
      const letter = takesLetters(el) ? null : letterOf(e)
      const to =
        letter && letter in STEP ? s.ply + STEP[letter] : e.key === 'ArrowLeft' ? s.ply - 1 : e.key === 'ArrowRight' ? s.ply + 1 : e.key === 'ArrowUp' || e.key === 'Home' ? 0 : e.key === 'ArrowDown' || e.key === 'End' ? s.total : null
      if (to !== null) {
        if (keepsKeys()) return
        e.preventDefault()
        s.goto(Math.max(0, Math.min(s.total, to)))
      } else if (letter === 'f' && s.flip && !overlayOpen()) {
        e.preventDefault()
        s.flip()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
