import type { StringKey } from '../i18n'

type Props = {
  t: (key: StringKey) => string
}

export function PrivateCard({ t }: Props) {
  return (
    <section className="pro-card private-card" aria-labelledby="privateTitle">
      <div className="pro-head">
        <h2 className="pro-title" id="privateTitle">
          {t('privateTitle')}
        </h2>
        <span className="private-badge">{t('privateBadge')}</span>
      </div>

      <p className="pro-lead">{t('privateLead')}</p>

      <ul className="perks">
        <li>{t('privateF1')}</li>
        <li>{t('privateF2')}</li>
        <li>{t('privateF3')}</li>
        <li>{t('privateF4')}</li>
      </ul>

      <div className="private-stats" aria-hidden="true">
        <span className="chip">10 GB</span>
        <span className="chip">4K</span>
        <span className="chip">120 fps</span>
        <span className="chip">HDR</span>
      </div>

      <p className="how-buy">{t('privateFoot')}</p>
    </section>
  )
}
