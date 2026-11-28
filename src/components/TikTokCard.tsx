import type { StringKey } from '../i18n'
import type { TikTokAccount, TikTokStatus } from '../tiktok'
import { TikTokIcon } from './Icons'

type Props = {
  t: (key: StringKey) => string
  status: TikTokStatus | null
  accounts: TikTokAccount[]
  selectedId: string
  loading: boolean
  onSelect: (id: string) => void
  onConnect: () => void
  onRemove: (id: string) => void
  onRefresh: () => void
}

export function TikTokCard({
  t,
  status,
  accounts,
  selectedId,
  loading,
  onSelect,
  onConnect,
  onRemove,
  onRefresh,
}: Props) {
  const selected = accounts.find((account) => account.id === selectedId) || accounts[0] || null

  return (
    <section className="pro-card tt-card" aria-labelledby="ttTitle">
      <div className="pro-head">
        <h2 className="pro-title tt-title" id="ttTitle">
          <TikTokIcon size={19} />
          {t('tiktokTitle')}
        </h2>
        <button
          type="button"
          className="tt-refresh"
          onClick={onRefresh}
          disabled={loading}
          aria-label={t('tiktokRefresh')}
          title={t('tiktokRefresh')}
        >
          ↻
        </button>
      </div>

      {!status ? (
        <p className="pro-lead">{loading ? '…' : t('tiktokNotConfigured')}</p>
      ) : !status.configured ? (
        <div className="tt-setup">
          <p className="pro-lead">{t('tiktokSetup')}</p>
          <code className="tt-redirect">{status.redirectUri}</code>
          <button type="button" className="btn ghost" onClick={onConnect}>
            <TikTokIcon size={16} />
            {t('tiktokConnect')}
          </button>
          <p className="nw-note">{t('tiktokScopesNote')}</p>
        </div>
      ) : accounts.length === 0 ? (
        <>
          <p className="pro-lead">{t('tiktokNoAccounts')}</p>
          <button type="button" className="btn ghost" onClick={onConnect}>
            <TikTokIcon size={16} />
            {t('tiktokConnect')}
          </button>
          <p className="nw-note">{t('tiktokScopesNote')}</p>
        </>
      ) : (
        <>
          <label className="flabel" htmlFor="tt-account-select">
            {t('tiktokSelect')}
          </label>
          <select
            id="tt-account-select"
            className="tt-select"
            value={selected?.id || ''}
            onChange={(event) => onSelect(event.target.value)}
          >
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.displayName}
                {account.username ? ` (@${account.username})` : ''}
                {account.needsReauth ? ' ⚠' : ''}
              </option>
            ))}
          </select>

          {selected && (
            <div className="tt-account">
              {selected.avatarUrl ? (
                <img className="tt-avatar" src={selected.avatarUrl} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="tt-avatar tt-avatar-fallback" aria-hidden="true">
                  {(selected.displayName || 'T').charAt(0).toUpperCase()}
                </span>
              )}
              <span className="tt-account-meta">
                <b>{selected.displayName}</b>
                <small>@{selected.username || selected.id.slice(0, 10)}</small>
              </span>
              <span className={`tt-status-dot${selected.needsReauth ? ' off' : ' on'}`} aria-hidden="true" />
            </div>
          )}

          {selected?.needsReauth && <p className="tt-warn">{t('tiktokNeedsReauth')}</p>}
          {selected && !selected.canPublish && <p className="tt-warn">{t('tiktokMissingScope')}</p>}

          <div className="tt-actions">
            <button type="button" className="btn ghost small" onClick={onConnect}>
              {t('tiktokConnectAnother')}
            </button>
            <button
              type="button"
              className="btn ghost small"
              onClick={() => {
                if (selected && window.confirm(t('tiktokRemoveConfirm'))) onRemove(selected.id)
              }}
            >
              {t('tiktokRemove')}
            </button>
          </div>
          <p className="nw-note">{t('tiktokScopesNote')}</p>
        </>
      )}
    </section>
  )
}
