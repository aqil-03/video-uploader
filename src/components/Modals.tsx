import { useEffect, useState, type ReactNode } from 'react'
import type { StringKey } from '../i18n'
import { CloseIcon, PlayIcon } from './Icons'
import { Scene } from './Scene'

type BaseProps = {
  t: (key: StringKey) => string
  onClose: () => void
}

export function Modal({ children, onClose, label }: { children: ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal">{children}</div>
      <button type="button" className="modal-x" aria-label="Close" onClick={onClose}>
        <CloseIcon />
      </button>
    </div>
  )
}

export function TutorialModal({ t, onClose }: BaseProps) {
  const [playing, setPlaying] = useState(false)
  const steps: StringKey[] = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6']

  return (
    <Modal onClose={onClose} label={t('tutorialTitle')}>
      <span className="nw-tag">▶ {t('tutorialTitle')}</span>
      <h2>{t('guideTitle')}</h2>
      <p className="nw-lead">{t('tutorialLead')}</p>
      <button type="button" className="tut-video" onClick={() => setPlaying((value) => !value)}>
        <Scene />
        <span className="tut-video-play">
          <PlayIcon size={26} />
        </span>
        {playing && <span className="tut-video-note">{t('tutorialPlaying')}</span>}
      </button>
      <ol className="nw-steps">
        {steps.map((key) => (
          <li key={key}>
            <span>{t(key)}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="nw-later" onClick={onClose}>
        {t('close')}
      </button>
    </Modal>
  )
}
