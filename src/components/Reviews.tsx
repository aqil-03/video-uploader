import { useState, type FormEvent } from 'react'
import type { StringKey } from '../i18n'
import type { Review } from '../types'

type Props = {
  t: (key: StringKey) => string
  reviews: Review[]
  onAdd: (review: Review) => void
}

function Stars({ value }: { value: number }) {
  return (
    <span className="stars" aria-label={`${value}/5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= value ? 'on' : ''}>
          ★
        </span>
      ))}
    </span>
  )
}

export function Reviews({ t, reviews, onAdd }: Props) {
  const [expanded, setExpanded] = useState(false)
  const [stars, setStars] = useState(0)
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const [message, setMessage] = useState('')
  const [ok, setOk] = useState(false)

  const average =
    reviews.reduce((sum, review) => sum + review.stars, 0) / Math.max(reviews.length, 1)
  const visible = expanded ? reviews : reviews.slice(0, 5)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (stars < 1) {
      setOk(false)
      setMessage(t('rvNeedStars'))
      return
    }
    if (!text.trim()) {
      setOk(false)
      setMessage(t('rvNeedText'))
      return
    }
    const now = new Date()
    const date = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`
    onAdd({
      id: crypto.randomUUID(),
      name: name.trim() || 'Pengguna KilatFrame',
      stars,
      text: text.trim(),
      date,
    })
    setStars(0)
    setName('')
    setText('')
    setOk(true)
    setMessage(t('rvThanks'))
  }

  return (
    <section className="panel" id="reviews" aria-labelledby="rvTitle">
      <div className="step-label">{t('rvLabel')}</div>
      <h2 className="guide-title" id="rvTitle">
        {t('rvTitle')}
      </h2>

      <div className="rv-head">
        <span className="rv-avg">{average.toFixed(1)}</span>
        <div className="rv-head-meta">
          <Stars value={5} />
          <span className="hint">
            {reviews.length} {t('rvCount')}
          </span>
        </div>
      </div>

      <ul className="rv-list">
        {visible.map((review) => (
          <li className="rv-item" key={review.id}>
            <div className="rv-top">
              <Stars value={review.stars} />
              <b>{review.name}</b>
              <span className="rv-date">{review.date}</span>
            </div>
            <p className="rv-text">{review.text}</p>
          </li>
        ))}
      </ul>

      {reviews.length > 5 && (
        <button type="button" className="btn ghost rv-more" onClick={() => setExpanded((value) => !value)}>
          {expanded ? t('rvLess') : t('rvMore')}
        </button>
      )}

      <form className="rv-form" onSubmit={submit}>
        <b>{t('rvFormTitle')}</b>
        <div className="rv-pick" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={stars === n}
              aria-label={`${n} ${t('star')}`}
              className={n <= stars ? 'on' : ''}
              onClick={() => setStars(n)}
            >
              ★
            </button>
          ))}
        </div>
        <input
          type="text"
          maxLength={30}
          value={name}
          placeholder={t('rvName')}
          onChange={(event) => setName(event.target.value)}
        />
        <textarea
          maxLength={300}
          value={text}
          placeholder={t('rvText')}
          onChange={(event) => setText(event.target.value)}
        />
        <button type="submit" className="btn primary">
          {t('rvSend')}
        </button>
        {message && (
          <p className={`hint ${ok ? 'good' : 'bad'}`} aria-live="polite">
            {message}
          </p>
        )}
        <p className="hint">{t('rvNote')}</p>
      </form>
    </section>
  )
}
