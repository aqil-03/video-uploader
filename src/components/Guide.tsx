import type { StringKey } from '../i18n'

type Props = {
  t: (key: StringKey) => string
}

export function Guide({ t }: Props) {
  const steps: StringKey[] = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6']

  return (
    <section className="panel upload-guide" id="uploadGuide" aria-labelledby="guideTitle">
      <div className="step-label">{t('afterDl')}</div>
      <h2 className="guide-title" id="guideTitle">
        {t('guideTitle')}
      </h2>
      <ol className="guide">
        {steps.map((key) => (
          <li key={key}>
            <span>{t(key)}</span>
          </li>
        ))}
      </ol>
      <p className="hint">{t('guideHint')}</p>
    </section>
  )
}
