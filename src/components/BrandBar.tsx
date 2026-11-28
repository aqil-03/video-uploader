import type { StringKey } from '../i18n'
import { BoltLogo, SoundIcon } from './Icons'
import type { Lang } from '../types'

type Props = {
  lang: Lang
  t: (key: StringKey) => string
  sound: boolean
  onLang: (lang: Lang) => void
  onSound: () => void
}

export function BrandBar({ lang, t, sound, onLang, onSound }: Props) {
  return (
    <div className="brand-row">
      <div className="brand">
        <BoltLogo />
        <span className="word">KilatFrame</span>
        <span className="private-chip">{t('privateBadge')}</span>
        <div className="lang" role="group" aria-label={t('langLabel')}>
          <button type="button" aria-pressed={lang === 'ms'} onClick={() => onLang('ms')}>
            BM
          </button>
          <button type="button" aria-pressed={lang === 'en'} onClick={() => onLang('en')}>
            EN
          </button>
        </div>
      </div>

      <div className="brand-actions">
        <button
          type="button"
          className="kf-snd"
          aria-pressed={sound}
          aria-label={sound ? t('soundOn') : t('soundOff')}
          onClick={onSound}
        >
          <SoundIcon muted={!sound} />
        </button>
      </div>
    </div>
  )
}
