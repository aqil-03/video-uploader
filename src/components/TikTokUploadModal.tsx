import { useEffect, useState } from 'react'
import type { StringKey } from '../i18n'
import {
  TikTokRequestError,
  getTikTokUpload,
  startTikTokUpload,
  tiktokConnectUrl,
  type TikTokAccount,
  type TikTokJob,
  type TikTokStatus,
} from '../tiktok'
import { TikTokIcon } from './Icons'
import { Modal } from './Modals'

type Props = {
  t: (key: StringKey) => string
  videoId: string
  videoName: string
  status: TikTokStatus | null
  accounts: TikTokAccount[]
  selectedAccountId: string
  onSelectAccount: (id: string) => void
  onRefreshAccounts: () => void
  onClose: () => void
}

const FALLBACK_PRIVACY = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY']

export function TikTokUploadModal({
  t,
  videoId,
  videoName,
  status,
  accounts,
  selectedAccountId,
  onSelectAccount,
  onRefreshAccounts,
  onClose,
}: Props) {
  const [title, setTitle] = useState('')
  const [hashtags, setHashtags] = useState('')
  const [privacy, setPrivacy] = useState('SELF_ONLY')
  const [job, setJob] = useState<TikTokJob | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const selected =
    accounts.find((account) => account.id === selectedAccountId) || accounts[0] || null
  const privacyLevels = status?.privacyLevels?.length ? status.privacyLevels : FALLBACK_PRIVACY
  const activeJob = job && job.status !== 'published' && job.status !== 'failed'

  useEffect(() => {
    if (!job?.id || !activeJob) return
    let stopped = false
    let timer = 0
    const tick = async () => {
      try {
        const next = await getTikTokUpload(job.id)
        if (stopped) return
        setJob(next)
        if (next.status === 'failed' && next.errorCode === 'reauth_required') onRefreshAccounts()
        if (next.status !== 'published' && next.status !== 'failed') {
          timer = window.setTimeout(tick, 1500)
        }
      } catch (error) {
        if (stopped) return
        setLocalError(error instanceof Error ? error.message : String(error))
        timer = window.setTimeout(tick, 3000)
      }
    }
    timer = window.setTimeout(tick, 1000)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [job?.id, activeJob])

  const connect = () => {
    window.location.href = tiktokConnectUrl()
  }

  const privacyLabel = (level: string) => {
    switch (level) {
      case 'PUBLIC_TO_EVERYONE':
        return t('tiktokPrivacyPublic')
      case 'MUTUAL_FOLLOW_FRIENDS':
        return t('tiktokPrivacyFriends')
      case 'FOLLOWER_OF_CREATOR':
        return t('tiktokPrivacyFollowers')
      default:
        return t('tiktokPrivacyPrivate')
    }
  }

  const composed = [title.trim(), hashtags.trim()].filter(Boolean).join(' ')

  const submit = async () => {
    setLocalError(null)
    if (!selected) {
      setLocalError(t('tiktokChooseAccount'))
      return
    }
    if (!title.trim()) {
      setLocalError(t('tiktokTitleRequired'))
      return
    }
    setSubmitting(true)
    try {
      const created = await startTikTokUpload(videoId, {
        accountId: selected.id,
        title,
        hashtags,
        privacyLevel: privacy,
      })
      setJob(created)
    } catch (error) {
      setLocalError(
        error instanceof TikTokRequestError ? error.message : error instanceof Error ? error.message : String(error),
      )
    } finally {
      setSubmitting(false)
    }
  }

  const statusLabel = () => {
    if (!job) return ''
    if (job.status === 'published') return t('tiktokPublished')
    if (job.status === 'failed') return job.error || t('tiktokFailed')
    if (job.status === 'processing') return t('tiktokProcessing')
    if (job.status === 'uploading') return t('tiktokUploading')
    return t('tiktokPreparing')
  }

  return (
    <Modal onClose={onClose} label={t('tiktokUploadTitle')}>
      <span className="nw-tag">
        <TikTokIcon size={14} /> {t('tiktokTitle')}
      </span>
      <h2>{t('tiktokUploadTitle')}</h2>
      <p className="nw-lead">
        {t('tiktokUploadLead')} <b className="tt-file">{videoName}</b>
      </p>

      {!status?.configured ? (
        <div className="tt-setup">
          <p className="tt-warn">{t('tiktokNotConfigured')}</p>
          <p className="nw-note">{t('tiktokSetup')}</p>
          <code className="tt-redirect">{status?.redirectUri || 'TIKTOK_REDIRECT_URI'}</code>
        </div>
      ) : accounts.length === 0 ? (
        <div className="tt-setup">
          <p className="nw-lead">{t('tiktokConnectFirst')}</p>
          <button type="button" className="btn primary" onClick={connect}>
            <TikTokIcon size={16} />
            {t('tiktokConnect')}
          </button>
          <p className="nw-note">{t('tiktokScopesNote')}</p>
        </div>
      ) : job ? (
        <div className="tt-job" aria-live="polite">
          <div className={`tt-job-status${job.status === 'failed' ? ' bad' : job.status === 'published' ? ' good' : ''}`}>
            <b>{statusLabel()}</b>
            {job.status !== 'failed' && (
              <span>
                {job.progress}%{job.tiktokStatus ? ` · ${job.tiktokStatus}` : ''}
              </span>
            )}
          </div>
          {job.status !== 'failed' && (
            <div className="bar" aria-hidden="true">
              <div className="fill" style={{ width: `${Math.max(2, job.progress)}%` }} />
            </div>
          )}
          {job.publishId && (
            <p className="nw-note mono">
              {t('tiktokPublishId')}: {job.publishId}
            </p>
          )}
          {job.status === 'published' && (
            <>
              <p className="tt-success">{t('tiktokPublishedNote')}</p>
              {job.postIds && (
                <p className="nw-note mono">
                  Post ID: {Array.isArray(job.postIds) ? job.postIds.join(', ') : String(job.postIds)}
                </p>
              )}
              <button type="button" className="btn primary big" onClick={onClose}>
                {t('close')}
              </button>
            </>
          )}
          {job.status === 'failed' && (
            <>
              <p className="tt-warn">{job.error || t('tiktokFailed')}</p>
              <div className="tt-actions">
                <button type="button" className="btn ghost" onClick={() => setJob(null)}>
                  {t('tiktokSubmit')}
                </button>
                <button type="button" className="btn ghost" onClick={onClose}>
                  {t('close')}
                </button>
              </div>
            </>
          )}
          {activeJob && (
            <p className="nw-note">{t('keepOpen')}</p>
          )}
        </div>
      ) : (
        <div className="tt-form">
          <label className="field">
            <span className="flabel">{t('tiktokSelect')}</span>
            <select
              className="tt-select"
              value={selected?.id || ''}
              onChange={(event) => onSelectAccount(event.target.value)}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.displayName}
                  {account.username ? ` (@${account.username})` : ''}
                  {account.needsReauth ? ' ⚠' : ''}
                </option>
              ))}
            </select>
          </label>

          {selected && (selected.needsReauth || !selected.canPublish) && (
            <div className="tt-warn">
              {selected.needsReauth ? t('tiktokNeedsReauth') : t('tiktokMissingScope')}{' '}
              <button type="button" className="link" onClick={connect}>
                {t('tiktokReconnect')}
              </button>
            </div>
          )}

          <label className="field">
            <span className="flabel">{t('tiktokTitleLabel')}</span>
            <textarea
              className="tt-input tt-title-input"
              value={title}
              maxLength={2200}
              placeholder={t('tiktokTitlePlaceholder')}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>

          <label className="field">
            <span className="flabel">{t('tiktokHashtagsLabel')}</span>
            <input
              className="tt-input"
              value={hashtags}
              maxLength={600}
              placeholder={t('tiktokHashtagsPlaceholder')}
              onChange={(event) => setHashtags(event.target.value)}
            />
          </label>

          <label className="field">
            <span className="flabel">{t('tiktokPrivacyLabel')}</span>
            <select className="tt-select" value={privacy} onChange={(event) => setPrivacy(event.target.value)}>
              {privacyLevels.map((level) => (
                <option key={level} value={level}>
                  {privacyLabel(level)}
                </option>
              ))}
            </select>
          </label>

          {composed && (
            <div className="tt-preview">
              <small>{t('tiktokTitleLabel')}</small>
              <p>{composed}</p>
              <span>
                {composed.length} / 2200 {t('tiktokCharLimit')}
              </span>
            </div>
          )}

          <p className="nw-note">{t('tiktokUnauditedNote')}</p>

          {localError && (
            <p className="tt-warn" role="alert">
              {localError}
            </p>
          )}

          <button
            type="button"
            className="btn primary big"
            disabled={submitting || !selected || !selected.canPublish || selected.needsReauth || !title.trim()}
            onClick={() => void submit()}
          >
            <TikTokIcon size={16} />
            {submitting ? t('tiktokPreparing') : t('tiktokSubmit')}
          </button>
          <button type="button" className="nw-later" onClick={onRefreshAccounts}>
            {t('tiktokRefresh')}
          </button>
        </div>
      )}
    </Modal>
  )
}
