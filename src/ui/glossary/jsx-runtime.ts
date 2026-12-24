import type { ElementType, ReactNode } from 'react'
import { Fragment, jsx as one, jsxs as many } from 'react/jsx-runtime'
import { Link } from 'react-router-dom'
import { chessWords } from '.'

/**
 * React's own element maker, with one thing added: a chess word in any text of the app becomes a span that names
 * it, so `Terms` can explain it. vite.config.ts points the build here, and no screen has to know.
 */
type Props = { children?: ReactNode } & Record<string, unknown>

/** Elements that hold bare text only. */
const BARE = new Set<ElementType>(['option', 'title', 'textarea', 'style', 'script', 'text', 'tspan'])

/** A text with its chess words marked, in one span, so a row of parts still counts it as one. */
function told(text: ReactNode): ReactNode {
  if (typeof text !== 'string') return text
  const found = chessWords(text)
  if (!found.length) return text
  const parts: ReactNode[] = []
  let from = 0
  for (const { start, end, entry } of [...found].sort((a, b) => a.start - b.start)) {
    if (start > from) parts.push(text.slice(from, start))
    parts.push(one('span', { 'data-term': entry[0], children: text.slice(start, end) }, String(start)))
    from = end
  }
  if (from < text.length) parts.push(text.slice(from))
  return parts.length === 1 ? parts[0] : many('span', { children: parts })
}

function withWords(type: ElementType, props: Props): Props {
  if ((typeof type !== 'string' && type !== Link && type !== Fragment) || BARE.has(type)) return props
  const { children } = props
  if (typeof children === 'string') {
    const marked = told(children)
    return marked === children ? props : { ...props, children: marked }
  }
  return Array.isArray(children) && children.some((c) => typeof c === 'string') ? { ...props, children: children.map(told) } : props
}

export { Fragment }
export const jsx = (type: ElementType, props: Props, key?: string) => one(type, withWords(type, props), key)
export const jsxs = (type: ElementType, props: Props, key?: string) => many(type, withWords(type, props), key)
