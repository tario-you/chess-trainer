import { defaults } from '@lichess-org/chessground/state'
import type { DrawBrush, DrawBrushes } from '@lichess-org/chessground/draw'

/**
 * The colours of what is drawn on every board, by chessground's own names. 'green' is what a plain right-drag
 * and the app's own suggestions use: an arrow is yellow, a marked square red, as on chess.com.
 */
const YELLOW = '#ffaa00'
const RED = '#f85544'
const BLUE = '#48c1f9'
const GREEN = '#9fcf3f'

const shipped = defaults().drawable.brushes
const recolor = (name: string, color: string): DrawBrush => ({ ...shipped[name], color })

/** Arrow colours. Shift or Ctrl draws red, Alt or Cmd blue, both together green. */
export const BRUSHES: DrawBrushes = {
  ...shipped,
  green: recolor('green', YELLOW),
  paleGreen: recolor('paleGreen', YELLOW),
  red: recolor('red', RED),
  paleRed: recolor('paleRed', RED),
  blue: recolor('blue', BLUE),
  paleBlue: recolor('paleBlue', BLUE),
  yellow: recolor('yellow', GREEN),
}

/** A square marked with the right button is filled: its class by the brush it was drawn with. */
const MARK: Record<string, string> = { green: 'mark-red', red: 'mark-yellow', blue: 'mark-blue', yellow: 'mark-green' }

/** The squares marked among the drawings, with their class. */
export function markedSquares(shapes: readonly { orig: string; dest?: string; brush?: string }[]): Map<string, string> {
  return new Map(shapes.filter((s) => !s.dest).map((s) => [s.orig, MARK[s.brush ?? ''] ?? MARK.green]))
}
