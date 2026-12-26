import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { CheckCircle } from '@phosphor-icons/react'
import { PieceIcon } from '../../board/PieceIcon'
import { RowChevron } from '../../ui/kit'
import { COURSES, linePath, progressId, textIn, type Course, type CourseLine } from './courses'

/** "3…Nf6": the opponent's move that starts the line. */
function branchMove(line: CourseLine): string {
  const i = line.from - 1
  return `${Math.floor(i / 2) + 1}${i % 2 ? '…' : '.'}${line.moves[i].san}`
}

/** The openings to learn, each with its lines; the board beside it shows the line pointed at. */
export function CoursesPanel({ done, onShow }: { /** ids of the lines learned */ done: ReadonlySet<string>; onShow: (course: Course, line: CourseLine) => void }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  return (
    <div className="flex-1 overflow-y-auto">
      {COURSES.map((course) => (
        <section key={course.id} className="border-b border-line last:border-0" aria-labelledby={`course-${course.id}`}>
          <div className="flex items-center gap-3 px-4 pt-4 pb-2">
            <PieceIcon piece="k" color={course.side} size={34} />
            <div className="min-w-0 flex-1">
              <h2 id={`course-${course.id}`} className="text-lg leading-tight font-extrabold">
                {textIn(course.name, lang)}
              </h2>
              <div className="tabular text-sm text-fg-3">
                {t(course.side === 'w' ? 'openings.youWhite' : 'openings.youBlack')} ·{' '}
                {t('openings.linesDone', { done: course.lines.filter((l) => done.has(progressId(course, l))).length, total: course.lines.length })}
              </div>
            </div>
          </div>
          <p className="px-4 pb-2 text-ui text-fg-2">{textIn(course.idea, lang)}</p>
          <ul className="pb-2">
            {course.lines.map((line) => (
              <li key={line.id}>
                <Link
                  to={linePath(course, line)}
                  className="row-link flex items-center gap-3 px-4 py-2.5 hover:bg-raise"
                  onPointerEnter={() => onShow(course, line)}
                  onFocus={() => onShow(course, line)}
                >
                  {done.has(progressId(course, line)) ? (
                    <CheckCircle size={22} weight="fill" className="shrink-0 text-accent-mark" role="img" aria-label={t('lessons.completed')} />
                  ) : (
                    <span className="m-px h-5 w-5 shrink-0 rounded-full border-2 border-raise-2" />
                  )}
                  <span className="min-w-0 flex-1 truncate font-bold">{textIn(line.name, lang)}</span>
                  <span className="tabular text-sm text-fg-3">{branchMove(line)}</span>
                  <RowChevron />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
