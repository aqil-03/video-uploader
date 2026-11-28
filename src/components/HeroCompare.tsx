import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { StringKey } from '../i18n'
import { DragIcon, PauseIcon, PlayIcon } from './Icons'
import { Scene } from './Scene'

type Props = {
  t: (key: StringKey) => string
}

export function HeroCompare({ t }: Props) {
  const [pct, setPct] = useState(58)
  const [playing, setPlaying] = useState(true)
  const [dragging, setDragging] = useState(false)
  const frameRef = useRef<HTMLDivElement>(null)

  const updateFromClientX = (clientX: number) => {
    const node = frameRef.current
    if (!node) return
    const rect = node.getBoundingClientRect()
    const next = ((clientX - rect.left) / rect.width) * 100
    setPct(Math.min(96, Math.max(4, next)))
  }

  useEffect(() => {
    if (!dragging) return
    const move = (event: PointerEvent) => updateFromClientX(event.clientX)
    const up = () => setDragging(false)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [dragging])

  return (
    <div className="hero-side">
      <p className="cmp-kick">
        <span aria-hidden="true">◆</span> {t('kicker')} <span aria-hidden="true">◆</span>
      </p>

      <div className="hero-frame">
        <div
          className={`hero-compare${playing ? ' is-playing' : ''}${dragging ? ' is-dragging' : ''}`}
          ref={frameRef}
          onPointerDown={(event) => {
            setDragging(true)
            updateFromClientX(event.clientX)
          }}
          style={{ '--p': `${pct}%` } as CSSProperties}
        >
          <div className="hero-layer after">
            <div className="scene-wrap">
              <Scene />
            </div>
          </div>
          <div className="hero-layer before" style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}>
            <div className="scene-wrap">
              <Scene />
            </div>
            <span className="pixel-veil" aria-hidden="true" />
          </div>

          <span className="cmp-tag cmp-tl">{t('ttNormal')}</span>
          <span className="cmp-tag cmp-tr">{t('kfHd')}</span>

          <span className="cmp-line" aria-hidden="true" />
          <span
            className="cmp-knob"
            role="slider"
            tabIndex={0}
            aria-label={t('compareHint')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pct)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') setPct((p) => Math.max(4, p - 4))
              if (event.key === 'ArrowRight') setPct((p) => Math.min(96, p + 4))
            }}
            onPointerDown={(event) => {
              event.stopPropagation()
              setDragging(true)
            }}
          >
            <DragIcon />
          </span>

          <span className="cmp-dots" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <i />
          </span>

          <button
            type="button"
            className="cmp-play"
            aria-label={playing ? t('pause') : t('play')}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => setPlaying((value) => !value)}
          >
            {playing ? <PauseIcon /> : <PlayIcon size={14} />}
          </button>

          <span className="hero-chip">{t('hdChip')}</span>
        </div>

        <div className="hero-labs">
          <span className="hero-lab">
            <small>{t('before')}</small>
            <b>{t('blur')}</b>
          </span>
          <span className="hero-lab right">
            <small>{t('after')}</small>
            <b>HD · 1080p</b>
          </span>
        </div>
      </div>
    </div>
  )
}
