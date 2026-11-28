import type { StringKey } from '../i18n'
import { MalaysiaFlag, PlayIcon, TikTokIcon } from './Icons'
import { Scene } from './Scene'

type Props = {
  t: (key: StringKey) => string
  onTutorial: () => void
}

export function HeroCopy({ t, onTutorial }: Props) {
  return (
    <div className="hero-copy">
      <h1 className="h1x">
        <span className="h1-a">{t('h1a')}</span>
        <span className="h1-b">{t('h1b')}</span>
        <span className="h1-big">
          4K <em>120FPS</em>
        </span>
        <span className="h1-c">{t('h1c')}</span>
      </h1>

      <div className="h1-badges">
        <span className="hb hb-up">
          <i aria-hidden="true" />
          <span>{t('server')}</span>
        </span>
        <span className="hb hb-my">
          <MalaysiaFlag size={17} /> {t('madeIn')}
        </span>
      </div>

      <button type="button" className="tut" onClick={onTutorial} aria-haspopup="dialog">
        <span className="tut-thumb" aria-hidden="true">
          <Scene />
          <i>
            <PlayIcon />
          </i>
        </span>
        <span className="tut-txt">
          <b>{t('tutTitle')}</b>
          <small>{t('tutSub')}</small>
        </span>
      </button>

      <a
        className="tut"
        href="https://www.tiktok.com/@kilatframe"
        target="_blank"
        rel="noopener noreferrer"
      >
        <span className="tut-ico" aria-hidden="true">
          <TikTokIcon />
        </span>
        <span className="tut-txt">
          <b>{t('proofTitle')}</b>
          <small>{t('proofSub')}</small>
        </span>
        <span className="tut-go" aria-hidden="true">
          ↗
        </span>
      </a>

      <p className="lede">{t('lede')}</p>
    </div>
  )
}
