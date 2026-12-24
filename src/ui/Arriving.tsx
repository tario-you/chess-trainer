import { useTranslation } from 'react-i18next'
import { ArrowsClockwise } from '@phosphor-icons/react'
import { NOT_CONNECTED, startAlone, syncGithubNow, useGithub } from '../sync/github'

/** In place of every screen until this device has their progress for the first time: zeros would read as theirs. */
export function Arriving() {
  const { t } = useTranslation()
  const { error, syncing } = useGithub()
  return (
    <div className="flex h-[calc(100dvh-var(--inset-top)-var(--inset-bottom)-var(--bottom-nav))] flex-col items-center justify-center gap-4 p-6 text-center lg:h-full" data-testid="arriving">
      <ArrowsClockwise size={36} weight="bold" className="animate-spin text-fg-3 motion-reduce:animate-none" aria-hidden />
      <p className="text-lg font-bold" role="status">
        {t('profile.github.arriving')}
      </p>
      {error && (
        <>
          <p className="max-w-[34ch] text-ui text-fg-2">{error === NOT_CONNECTED ? t('profile.github.arrivingNoMac') : t('profile.github.failed', { error })}</p>
          <div className="flex gap-2">
            <button className="btn btn-primary" onClick={() => void syncGithubNow()} disabled={syncing}>
              {t('puzzles.tryAgain')}
            </button>
            <button className="btn" onClick={startAlone}>
              {t('profile.github.alone')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
