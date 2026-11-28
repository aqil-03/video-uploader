import { formatBytes, formatDuration, timecode } from '../hooks'
import type { CSSProperties } from 'react'
import type { StringKey } from '../i18n'
import type { ProcessResult, ProcessSettings, SelectedVideo } from '../types'
import { CheckIcon, TikTokIcon } from './Icons'

type Props = {
  t: (key: StringKey) => string
  video: SelectedVideo | null
  settings: ProcessSettings
  onSettings: (next: ProcessSettings) => void
  phase: 'idle' | 'processing' | 'done'
  progress: number
  result: ProcessResult | null
  error: string | null
  outputName: string
  onProcess: () => void
  onCancel: () => void
  onReset: () => void
  onShare: () => void
  onDownload: () => void
  onTikTok: () => void
}

function scoreFor(video: SelectedVideo, settings: ProcessSettings) {
  const longEdge = Math.max(video.meta.width, video.meta.height)
  const bitrate = (video.meta.size * 8) / Math.max(video.meta.duration, 1) / 1_000_000
  let score = 54
  if (longEdge >= 1080) score += 12
  if (longEdge >= 2160) score += 8
  if (video.meta.duration <= 60) score += 8
  if (video.meta.duration > 180) score -= 8
  if (bitrate >= 12) score += 12
  else if (bitrate >= 6) score += 7
  else if (bitrate < 2) score -= 10
  if (settings.color === 'hdr') score += 3
  if (settings.mode === 'copy') score += 4
  return Math.max(18, Math.min(99, Math.round(score)))
}

export function ProcessPanel({
  t,
  video,
  settings,
  onSettings,
  phase,
  progress,
  result,
  error,
  outputName,
  onProcess,
  onCancel,
  onReset,
  onShare,
  onDownload,
  onTikTok,
}: Props) {
  const score = video ? scoreFor(video, settings) : 0
  const scoreTone = score >= 80 ? 'ok' : score >= 60 ? 'mid' : 'low'
  const scoreLabel = score >= 80 ? t('hdReady') : score >= 60 ? t('hdAlmost') : t('hdLow')
  const resolutionLabel = settings.resolution === '2160' ? '4K' : `${settings.resolution}p`

  const totalFrames = video ? Math.max(1, Math.round(video.meta.duration * Number(settings.fps))) : 0
  const doneFrames = Math.round((totalFrames * progress) / 100)
  const elapsed = video ? (video.meta.duration * progress) / 100 : 0
  const stage =
    progress < 12
      ? t('stagePrep')
      : progress < 38
        ? t('stageScan')
        : progress < 70
          ? t('stagePack')
          : progress < 92
            ? t('stageAudio')
            : t('stageFinal')

  const summary = video
    ? `${settings.mode === 'copy' ? t('modeCopy') : t('modeEncode')} · ${resolutionLabel} · ${settings.fps} fps · ${settings.color === 'hdr' ? 'HDR' : 'SDR'} · ${formatBytes(video.meta.size)}`
    : t('summaryDefault')

  if (phase === 'processing') {
    return (
      <section className="panel prog-panel" aria-live="polite">
        <div className="step-label">{t('processing')}</div>
        <div className="tc mono">{timecode(elapsed)}</div>
        <div className="bar" aria-hidden="true">
          <div className="fill" style={{ width: `${progress}%` }} />
        </div>
        <div className="prog-meta mono">
          <span>
            {doneFrames} / {totalFrames} {t('frameUnit')}
          </span>
          <span>{Math.round(progress)}%</span>
        </div>
        <p className="status">{stage}</p>
        <p className="hint">{t('keepOpen')}</p>
        <button type="button" className="btn ghost" onClick={onCancel}>
          {t('cancel')}
        </button>
      </section>
    )
  }

  if (phase === 'done' && result && video) {
    return (
      <section className="panel" id="resultPanel">
        <div className="step-label">{t('resultLabel')}</div>
        <div className="out-done">
          <span className="od-ico" aria-hidden="true">
            <CheckIcon />
          </span>
          <span className="od-txt">
            <b>{t('outReady')}</b>
            <small>{t('outReadySub')}</small>
          </span>
        </div>
        <div className="out-preview">
          <video src={result.url} controls playsInline preload="metadata" />
        </div>
        <div className="summary mono">
          {outputName} · {resolutionLabel} · {settings.fps} fps ·{' '}
          {result.effectiveMode === 'copy' ? t('modeCopy') : t('modeEncode')} · {formatDuration(video.meta.duration)} ·{' '}
          {formatBytes(result.size)}
        </div>
        <div className="save-row">
          <button type="button" className="btn primary big" onClick={onShare}>
            {t('saveGallery')}
          </button>
          <a
            className="btn ghost big"
            href={result.downloadUrl}
            download={result.name}
            onClick={onDownload}
          >
            {t('download')}
          </a>
        </div>
        <button type="button" className="btn tt big" onClick={onTikTok}>
          <TikTokIcon size={17} />
          {t('tiktokUploadButton')}
        </button>
        <button type="button" className="btn ghost" onClick={onReset}>
          {t('newVideo')}
        </button>
        <p className="hint">{t('keepOpen')}</p>
      </section>
    )
  }

  return (
    <section className="panel" aria-labelledby="lblSet">
      <div className="step-label" id="lblSet">
        {t('procLabel')}
      </div>

      <div className="hd-note">
        <b>{t('hdTitle')}</b>
        <span>{t('hdText')}</span>
      </div>

      <details className="adv">
        <summary>{t('settings')}</summary>
        <div className="adv-body">
          <div className="field">
            <span className="flabel">{t('modeLabel')}</span>
            <div className="seg" role="group" aria-label={t('modeLabel')}>
              <button
                type="button"
                aria-pressed={settings.mode === 'copy'}
                onClick={() => onSettings({ ...settings, mode: 'copy' })}
              >
                {t('modeCopy')}
              </button>
              <button
                type="button"
                aria-pressed={settings.mode === 'encode'}
                onClick={() => onSettings({ ...settings, mode: 'encode' })}
              >
                {t('modeEncode')}
              </button>
            </div>
          </div>

          <div className="field">
            <span className="flabel">{t('resolution')}</span>
            <div className="seg" role="group" aria-label={t('resolution')}>
              {(['2160', '1080', '720'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={settings.resolution === value}
                  onClick={() => onSettings({ ...settings, resolution: value })}
                >
                  {value === '2160' ? '4K' : `${value}p`}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="flabel">{t('fps')}</span>
            <div className="seg" role="group" aria-label={t('fps')}>
              {(['30', '60', '120'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={settings.fps === value}
                  onClick={() => onSettings({ ...settings, fps: value })}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="flabel">{t('quality')}</span>
            <div className="seg" role="group" aria-label={t('quality')}>
              {(['standard', 'tinggi', 'maksimum'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={settings.quality === value}
                  onClick={() => onSettings({ ...settings, quality: value })}
                >
                  {value === 'standard' ? t('qStd') : value === 'tinggi' ? t('qHi') : t('qMax')}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="flabel">{t('color')}</span>
            <div className="seg" role="group" aria-label={t('color')}>
              <button
                type="button"
                aria-pressed={settings.color === 'sdr'}
                onClick={() => onSettings({ ...settings, color: 'sdr' })}
              >
                {t('sdr')}
              </button>
              <button
                type="button"
                aria-pressed={settings.color === 'hdr'}
                onClick={() => onSettings({ ...settings, color: 'hdr' })}
              >
                {t('hdr')}
              </button>
            </div>
          </div>
        </div>
      </details>

      {video && (
        <div className={`hds ${scoreTone}`}>
          <div className="hds-ring" style={{ '--v': score } as CSSProperties}>
            <b>{score}</b>
          </div>
          <div className="hds-lab">
            <span>{t('hdScore').toUpperCase()}</span>
            <strong>{scoreLabel}</strong>
            <div className="hds-chips">
              <span className="chip">{Math.max(video.meta.width, video.meta.height)}p</span>
              <span className="chip">{formatDuration(video.meta.duration)}</span>
              <span className="chip">{formatBytes(video.meta.size)}</span>
            </div>
          </div>
        </div>
      )}

      <div className="summary mono">{summary}</div>

      {error && (
        <div className="process-error" role="alert">
          <b>{t('processFailedTitle')}</b>
          <span>{error}</span>
        </div>
      )}

      <button type="button" className="btn primary big" disabled={!video} onClick={onProcess}>
        {!video ? t('goDisabled') : t('go')}
      </button>
    </section>
  )
}
