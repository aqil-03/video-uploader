import { useCallback, useEffect, useMemo, useState } from 'react'
import { Background } from './components/Background'
import { BrandBar } from './components/BrandBar'
import { Guide } from './components/Guide'
import { HeroCompare } from './components/HeroCompare'
import { HeroCopy } from './components/HeroCopy'
import { TutorialModal } from './components/Modals'
import { PrivateCard } from './components/PrivateCard'
import { ProcessPanel } from './components/ProcessPanel'
import { Reviews } from './components/Reviews'
import { TikTokCard } from './components/TikTokCard'
import { TikTokUploadModal } from './components/TikTokUploadModal'
import { UploadPanel } from './components/UploadPanel'
import { seedReviews } from './data'
import { useLocalStorage, useToast } from './hooks'
import { translate, type StringKey } from './i18n'
import { createSampleVideo } from './sample'
import {
  getTikTokAccounts,
  getTikTokStatus,
  removeTikTokAccount,
  tiktokConnectUrl,
  type TikTokAccount,
  type TikTokStatus,
} from './tiktok'
import {
  cancelProcessing,
  deleteVideo,
  getProcessStatus,
  startProcessing,
  uploadVideo,
} from './api'
import type { Lang, ProcessResult, ProcessSettings, Review, SelectedVideo } from './types'

export default function App() {
  const [lang, setLang] = useLocalStorage<Lang>('kf-lang', 'ms')
  const [reviews, setReviews] = useLocalStorage<Review[]>('kf-reviews', seedReviews)

  const [sound, setSound] = useState(true)
  const [video, setVideo] = useState<SelectedVideo | null>(null)
  const [settings, setSettings] = useState<ProcessSettings>({
    mode: 'copy',
    resolution: '1080',
    fps: '60',
    quality: 'tinggi',
    color: 'sdr',
  })
  const [phase, setPhase] = useState<'idle' | 'processing' | 'done'>('idle')
  const [progress, setProgress] = useState(0)
  const [result, setResult] = useState<ProcessResult | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [processError, setProcessError] = useState<string | null>(null)
  const [sampleBusy, setSampleBusy] = useState(false)
  const [tutorialOpen, setTutorialOpen] = useState(false)
  const [ttStatus, setTtStatus] = useState<TikTokStatus | null>(null)
  const [ttAccounts, setTtAccounts] = useState<TikTokAccount[]>([])
  const [ttSelected, setTtSelected] = useLocalStorage<string>('kf-tiktok-account', '')
  const [ttLoading, setTtLoading] = useState(false)
  const [ttModal, setTtModal] = useState(false)

  const { toast, show } = useToast()
  const t = useCallback((key: StringKey) => translate(key, lang), [lang])

  const loadTikTok = useCallback(async () => {
    setTtLoading(true)
    try {
      const [status, accounts] = await Promise.all([
        getTikTokStatus(),
        getTikTokAccounts().catch(() => [] as TikTokAccount[]),
      ])
      setTtStatus(status)
      setTtAccounts(accounts)
    } catch {
      setTtStatus(null)
      setTtAccounts([])
    } finally {
      setTtLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadTikTok()
  }, [loadTikTok])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const result = params.get('tiktok')
    if (!result) return
    window.history.replaceState({}, '', window.location.pathname)
    if (result === 'connected') show(t('tiktokConnected'))
    else if (result === 'unconfigured') show(t('tiktokNotConfigured'))
    else show(t('tiktokConnectFailed'))
    void loadTikTok()
  }, [loadTikTok, show, t])

  useEffect(() => {
    if (ttAccounts.length === 0) return
    if (!ttAccounts.some((account) => account.id === ttSelected)) {
      setTtSelected(ttAccounts[0].id)
    }
  }, [ttAccounts, ttSelected, setTtSelected])

  useEffect(() => {
    document.documentElement.lang = lang
    document.title =
      lang === 'ms'
        ? 'KilatFrame · Upload Video HD ke TT, 720p sampai 4K 120fps'
        : 'KilatFrame · Upload HD video to TT, 720p to 4K 120fps'
  }, [lang])

  // Poll the real server job while a video is being processed.
  useEffect(() => {
    if (phase !== 'processing' || !video) return
    let stopped = false
    let timer = 0
    let failures = 0

    const tick = async () => {
      try {
        const status = await getProcessStatus(video.id)
        if (stopped) return
        failures = 0
        setProgress(status.progress)
        if (status.status === 'done' && status.output) {
          setResult({
            name: status.output.name,
            size: status.output.size,
            url: status.output.resultUrl,
            downloadUrl: status.output.downloadUrl,
            effectiveMode: status.output.effectiveMode,
          })
          setPhase('done')
          return
        }
        if (status.status === 'failed') {
          setPhase('idle')
          setProgress(0)
          setProcessError(status.error || t('processFail'))
          return
        }
      } catch {
        failures += 1
        if (failures >= 5) {
          setPhase('idle')
          setProgress(0)
          setProcessError(t('processFail'))
          return
        }
      }
      timer = window.setTimeout(() => void tick(), 700)
    }

    timer = window.setTimeout(() => void tick(), 250)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [phase, video, show, t])

  useEffect(() => {
    if (phase !== 'done') return
    const timer = window.setTimeout(() => {
      document.getElementById('resultPanel')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [phase])

  const pickVideo = async (file: File, sample = false) => {
    if (uploading) return
    if (video) void deleteVideo(video.id).catch(() => {})
    setUploading(true)
    setUploadProgress(0)
    setUploadError(null)
    setVideo(null)
    setPhase('idle')
    setProgress(0)
    setResult(null)
    setProcessError(null)
    setUploadError(null)
    setTtModal(false)

    try {
      const uploaded = await uploadVideo(file, setUploadProgress)
      setVideo({
        id: uploaded.id,
        name: uploaded.name,
        originalUrl: uploaded.originalUrl,
        meta: {
          ...uploaded.meta,
          size: uploaded.size,
          type: uploaded.mime,
        },
        sample,
      })
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : String(error))
      show(t('uploadFail'))
    } finally {
      setUploading(false)
    }
  }

  const handleSample = async () => {
    setSampleBusy(true)
    try {
      const file = await createSampleVideo()
      await pickVideo(file, true)
    } catch {
      show(t('sampleFail'))
    } finally {
      setSampleBusy(false)
    }
  }

  const resetVideo = () => {
    if (video) void deleteVideo(video.id).catch(() => {})
    setVideo(null)
    setPhase('idle')
    setProgress(0)
    setResult(null)
    setProcessError(null)
    setUploadError(null)
    setTtModal(false)
  }

  const handleProcess = async () => {
    if (!video || phase === 'processing') return
    setProgress(0)
    setResult(null)
    setProcessError(null)
    try {
      await startProcessing(video.id, settings)
      setPhase('processing')
    } catch (error) {
      setProcessError(error instanceof Error ? error.message : t('processFail'))
    }
  }

  const handleCancel = async () => {
    if (!video) return
    setPhase('idle')
    setProgress(0)
    setProcessError(null)
    try {
      await cancelProcessing(video.id)
    } catch {
      /* job is stopped locally either way */
    }
    show(t('cancelled'))
  }

  const outputName = useMemo(() => {
    if (result) return result.name
    if (!video) return 'kilatframe-video.mp4'
    const dot = video.name.lastIndexOf('.')
    const base = dot > 0 ? video.name.slice(0, dot) : video.name
    return `${base}-kilatframe.mp4`
  }, [result, video])

  const handleShare = async () => {
    if (!result) return
    try {
      const response = await fetch(result.url)
      if (!response.ok) throw new Error('Could not fetch the processed video.')
      const blob = await response.blob()
      const file = new File([blob], result.name, { type: blob.type || 'video/mp4' })
      const shareData: ShareData = {
        files: [file],
        title: 'KilatFrame',
        text: 'Video siap diproses dengan KilatFrame.',
      }
      if (navigator.canShare?.(shareData) && navigator.share) {
        await navigator.share(shareData)
        return
      }
    } catch {
      /* fall back to a normal download */
    }
    const anchor = document.createElement('a')
    anchor.href = result.downloadUrl
    anchor.download = result.name
    anchor.click()
    show(t('savedToast'))
  }

  const handleDownload = () => {
    if (!result) return
    show(t('savedToast'))
  }

  const connectTikTok = () => {
    if (!ttStatus?.configured) {
      show(t('tiktokNotConfigured'))
      return
    }
    window.location.href = tiktokConnectUrl()
  }

  const handleRemoveTikTok = async (id: string) => {
    try {
      await removeTikTokAccount(id)
      await loadTikTok()
    } catch (error) {
      show(error instanceof Error ? error.message : t('tiktokConnectFailed'))
    }
  }

  return (
    <>
      <Background />

      <div className="wrap">
        <header className="site-head">
          <BrandBar
            lang={lang}
            t={t}
            sound={sound}
            onLang={setLang}
            onSound={() => setSound((value) => !value)}
          />
          <div className="hero-grid">
            <HeroCopy t={t} onTutorial={() => setTutorialOpen(true)} />
            <HeroCompare t={t} />
          </div>
        </header>

        <div className="main-col">
          <UploadPanel
            t={t}
            video={video}
            uploading={uploading}
            uploadProgress={uploadProgress}
            uploadError={uploadError}
            sampleBusy={sampleBusy}
            onPick={(file) => void pickVideo(file)}
            onSample={() => void handleSample()}
            onChange={resetVideo}
          />

          <ProcessPanel
            t={t}
            video={video}
            settings={settings}
            onSettings={setSettings}
            phase={phase}
            progress={progress}
            result={result}
            error={processError}
            outputName={outputName}
            onProcess={() => void handleProcess()}
            onCancel={() => void handleCancel()}
            onReset={resetVideo}
            onShare={() => void handleShare()}
            onDownload={handleDownload}
            onTikTok={() => setTtModal(true)}
          />

          <Guide t={t} />

          <Reviews t={t} reviews={reviews} onAdd={(review) => setReviews([review, ...reviews])} />
        </div>

        <aside className="side-col">
          <PrivateCard t={t} />
          <TikTokCard
            t={t}
            status={ttStatus}
            accounts={ttAccounts}
            selectedId={ttSelected}
            loading={ttLoading}
            onSelect={setTtSelected}
            onConnect={connectTikTok}
            onRemove={(id) => void handleRemoveTikTok(id)}
            onRefresh={() => void loadTikTok()}
          />
        </aside>

        <footer className="site-foot">
          <nav className="legal-links" aria-label="Dokumen">
            {(['terms', 'refund', 'privacy'] as const).map((key) => (
              <button key={key} type="button" onClick={() => show(t('legalToast'))}>
                {t(key)}
              </button>
            ))}
          </nav>
          <p>{t('footer')}</p>
          <p className="foot-demo">{t('footerDemo')}</p>
        </footer>
      </div>

      {tutorialOpen && <TutorialModal t={t} onClose={() => setTutorialOpen(false)} />}

      {ttModal && result && video && (
        <TikTokUploadModal
          t={t}
          videoId={video.id}
          videoName={result.name}
          status={ttStatus}
          accounts={ttAccounts}
          selectedAccountId={ttSelected}
          onSelectAccount={setTtSelected}
          onRefreshAccounts={() => void loadTikTok()}
          onClose={() => setTtModal(false)}
        />
      )}

      <div id="toast" role="status" aria-live="polite" className={toast ? 'show' : ''}>
        {toast}
      </div>
    </>
  )
}
