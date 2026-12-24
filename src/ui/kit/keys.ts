/** The letter of a key press, lower case: by its place on the keyboard where the layout or an input method gives no Latin one. */
export function letterOf(e: KeyboardEvent): string | null {
  if (e.metaKey || e.ctrlKey || e.altKey) return null
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase()
  return (e.key === 'Process' || /^[^\x20-\x7e]$/.test(e.key)) && /^Key[A-Z]$/.test(e.code) ? e.code[3].toLowerCase() : null
}

/** Whether a letter pressed there is text being written. */
export const takesLetters = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement &&
  (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && !['checkbox', 'button', 'radio', 'range'].includes(el.type)))
