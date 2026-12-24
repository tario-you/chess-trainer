import type { CSSProperties, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { SidebarSimple } from '@phosphor-icons/react'
import { useSettings } from '../settings'

/**
 * Board screen: player bars above and below the board, optional eval bar,
 * side panel on the right on desktop and underneath on mobile.
 *
 * On desktop the board is sized to fill the viewport (see `.board-layout` in
 * styles.css) and the side column is as tall as the page, scrolling on its own
 * only when its content is taller than that. The button beside it hides it on desktop
 * (settings.noPanel), unless `keepSide`: on some screens it is what the screen is about.
 */
export function BoardLayout({
  top,
  bottom,
  board,
  evalBar,
  side,
  above,
  turn,
  keepSide,
}: {
  top?: ReactNode
  bottom?: ReactNode
  board: ReactNode
  evalBar?: ReactNode
  side?: ReactNode
  /** mobile-only strip above the board (e.g. horizontal eval) */
  above?: ReactNode
  /** desktop only, across the foot of the board: whose move it is */
  turn?: ReactNode
  /** the side column cannot be hidden */
  keepSide?: boolean
}) {
  const vars = { '--bars': (top ? 1 : 0) + (bottom ? 1 : 0), '--turns': turn ? 1 : 0, '--evalw': evalBar ? '30px' : '0px' } as CSSProperties
  return (
    <div className="board-layout" style={vars} data-keep-side={keepSide || undefined}>
      <div className="bl-board">
        {above && <div className="px-2 pt-2 lg:hidden">{above}</div>}
        {top && <div className="px-2 lg:px-0">{top}</div>}
        <div className="flex gap-1.5">
          {evalBar && <div className="hidden lg:flex">{evalBar}</div>}
          <div className="min-w-0 flex-1">{board}</div>
        </div>
        {bottom && <div className="px-2 lg:px-0">{bottom}</div>}
        {turn && <div className="hidden pt-2 lg:block">{turn}</div>}
      </div>
      {side && <aside className="bl-side">{side}</aside>}
      {side && !keepSide && <PanelButton />}
    </div>
  )
}

/** Hides the panel and brings it back: in the page's margin, in the same corner both ways. */
function PanelButton() {
  const { t } = useTranslation()
  const off = useSettings((s) => s.noPanel)
  const label = t(off ? 'nav.showPanel' : 'nav.hidePanel')
  return (
    <button className="btn btn-ghost panel-button" onClick={() => useSettings.setState({ noPanel: !off })} aria-label={label} title={label}>
      <SidebarSimple size={22} weight="bold" className="-scale-x-100" />
    </button>
  )
}
