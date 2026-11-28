import { useRef, useState } from 'react'
import { formatBytes, formatDuration } from '../hooks'
import type { StringKey } from '../i18n'
import type { SelectedVideo } from '../types'
import { UploadIcon } from './Icons'

type Props = {
  t: (key: StringKey) => string
  video: SelectedVideo | null
  uploading: boolean
  uploadProgress: number
  uploadError: string | null
  sampleBusy: boolean
  onPick: (file: File) => void
  onSample: () => void
  onChange: () => void
}

export function UploadPanel({
  t,
  video,
  uploading,
  uploadProgress,
  uploadError,
  sampleBusy,
  onPick,
  onSample,
  onChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const acceptFile = (file: File | undefined) => {
    if (!file || uploading) return
    onPick(file)
  }

  return (
    <section className="panel" id="uploadPanel" aria-labelledby="lblSrc">
      <div className="step-label" id="lblSrc">
        {t('srcLabel')}
      </div>

      {uploading ? (
        <div className="drop up-busy" aria-live="polite">
          <div className="up-head">
            <span className="up-ico spinning" aria-hidden="true">
              <UploadIcon />
            </span>
            <b>{uploadProgress >= 100 ? t('checking') : t('uploading')}</b>
          </div>
          <div className="bar up-bar" aria-hidden="true">
            <div className="fill" style={{ width: `${Math.max(2, uploadProgress)}%` }} />
          </div>
          <div className="prog-meta mono">
            <span>{t('serverUpload')}</span>
            <span>{Math.round(uploadProgress)}%</span>
          </div>
          <p className="hint">{t('uploadHint')}</p>
        </div>
      ) : !video ? (
        <div
          className={`drop${over ? ' over' : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => {
            event.preventDefault()
            setOver(false)
            acceptFile(event.dataTransfer.files[0])
          }}
        >
          <input
            ref={inputRef}
            type="file"
            hidden
            onChange={(event) => {
              acceptFile(event.target.files?.[0])
              event.currentTarget.value = ''
            }}
          />
          <div className="up-head">
            <span className="up-ico" aria-hidden="true">
              <UploadIcon />
            </span>
            <b>{over ? t('dropOver') : t('upHere')}</b>
            <small>{t('upSub')}</small>
          </div>
          <div className="drop-actions">
            <button type="button" className="btn primary" onClick={() => inputRef.current?.click()}>
              {t('pick')}
            </button>
            <button type="button" className="btn ghost" onClick={onSample} disabled={sampleBusy}>
              {sampleBusy ? t('sampleLoading') : t('sample')}
            </button>
          </div>
          <p className="hint">{t('dropHint')}</p>
          {uploadError && (
            <p className="up-error" role="alert">
              {t('uploadFail')} {uploadError}
            </p>
          )}
        </div>
      ) : (
        <div className="src-info">
          <div className="viewfinder">
            <video src={video.originalUrl} playsInline muted preload="metadata" controls />
            <span className="vf-rec">
              <i /> {video.sample ? 'SAMPLE' : 'REC'}
            </span>
          </div>
          <dl className="meta">
            <div>
              <dt>{t('mFile')}</dt>
              <dd title={video.name}>{video.name}</dd>
            </div>
            <div>
              <dt>{t('mRes')}</dt>
              <dd>
                {video.meta.width} × {video.meta.height}
              </dd>
            </div>
            <div>
              <dt>{t('mDur')}</dt>
              <dd>{formatDuration(video.meta.duration)}</dd>
            </div>
            <div>
              <dt>{t('mSize')}</dt>
              <dd>{formatBytes(video.meta.size)}</dd>
            </div>
          </dl>
          <button type="button" className="link" onClick={onChange}>
            {t('change')}
          </button>
        </div>
      )}
    </section>
  )
}
