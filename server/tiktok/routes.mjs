import express from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { loadOrCreateKey, createCipher } from './crypto.mjs'
import { createAccountStore } from './store.mjs'
import {
  DEFAULT_SCOPES,
  FRIENDLY_TIKTOK_ERRORS,
  PRIVACY_LEVELS,
  TikTokError,
  buildAuthorizeUrl,
  composeCaption,
  exchangeAuthorizationCode,
  fetchPostStatus,
  fetchUserInfo,
  initDirectPost,
  mapTikTokError,
  normalizePrivacyLevel,
  planChunks,
  refreshAccessToken,
  revokeToken,
  uploadVideoChunk,
} from './client.mjs'

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export async function createTikTokRouter({ dataDir, readRecord, outputPathOf }) {
  const clientKey = String(process.env.TIKTOK_CLIENT_KEY || '').trim()
  const clientSecret = String(process.env.TIKTOK_CLIENT_SECRET || '').trim()
  const redirectUri = String(
    process.env.TIKTOK_REDIRECT_URI ||
      `http://127.0.0.1:${process.env.PORT || 8787}/api/tiktok/callback`,
  ).trim()
  const appOrigin = String(process.env.APP_ORIGIN || 'http://127.0.0.1:5173').replace(/\/$/, '')
  const configured = Boolean(clientKey && clientSecret && redirectUri)
  const scopes = DEFAULT_SCOPES
  const logsDir = path.join(dataDir, 'logs')
  await fsp.mkdir(logsDir, { recursive: true })

  const key = await loadOrCreateKey({
    envKey: process.env.TIKTOK_TOKEN_ENCRYPTION_KEY,
    keyFile: path.join(dataDir, 'tiktok', 'key.bin'),
  })
  const store = await createAccountStore({ dataDir, cipher: createCipher(key) })

  const states = new Map()
  const jobs = new Map()

  function log(line, meta) {
    const suffix = meta ? ` ${JSON.stringify(meta)}` : ''
    console.log(`[tiktok] ${line}${suffix}`)
  }

  function appendJobLog(job, text) {
    const line = `[${new Date().toISOString()}] ${String(text).trimEnd()}\n`
    job.logQueue = (job.logQueue || Promise.resolve())
      .then(() => fsp.appendFile(job.logPath, line))
      .catch(() => {})
  }

  async function writeOauthLog(text) {
    await fsp
      .appendFile(path.join(logsDir, 'tiktok-oauth.log'), `[${new Date().toISOString()}] ${text}\n`)
      .catch(() => {})
  }

  function redirectToApp(res, params = {}) {
    const url = new URL(`${appOrigin}/`)
    for (const [keyName, value] of Object.entries(params)) {
      if (value != null) url.searchParams.set(keyName, value)
    }
    res.redirect(302, url.toString())
  }

  function publicJob(job) {
    return {
      id: job.id,
      videoId: job.videoId,
      accountId: job.accountId,
      status: job.status,
      progress: job.progress,
      tiktokStatus: job.tiktokStatus,
      publishId: job.publishId,
      postIds: job.postIds || null,
      error: job.error,
      errorCode: job.errorCode,
      createdAt: job.createdAt,
      finishedAt: job.finishedAt,
    }
  }

  async function ensureAccessToken(account) {
    if (account.accessToken && Number(account.accessExpiresAt || 0) > Date.now() + 60_000) {
      return account.accessToken
    }
    if (!account.refreshToken || Number(account.refreshExpiresAt || 0) <= Date.now()) {
      await store.markNeedsReauth(account.id)
      throw new TikTokError('TikTok authorisation expired.', { code: 'reauth_required', status: 401 })
    }
    try {
      const tokens = await refreshAccessToken({ clientKey, clientSecret, refreshToken: account.refreshToken })
      await store.updateTokens(account.id, {
        ...tokens,
        refreshToken: tokens.refreshToken || account.refreshToken,
      })
      log('access token refreshed', { account: account.username || account.id })
      return tokens.accessToken
    } catch (error) {
      await store.markNeedsReauth(account.id)
      throw new TikTokError('TikTok authorisation expired.', {
        code: 'reauth_required',
        status: 401,
        details: { message: error.message, code: error.code, logId: error.logId },
      })
    }
  }

  async function runPublishJob(job, record, accountId, options) {
    const account = await store.get(accountId)
    if (!account) {
      throw new TikTokError('TikTok account not found.', { code: 'reauth_required', status: 401 })
    }
    job.accountLabel = account.username || account.displayName || account.id
    appendJobLog(
      job,
      `start video=${job.videoId} account=${job.accountLabel} privacy=${options.privacyLevel} ` +
        `titleLength=${options.caption.length} size=${options.size}`,
    )

    let accessToken = await ensureAccessToken(account)
    job.status = 'initializing'
    const chunks = planChunks(options.size)
    appendJobLog(
      job,
      `init chunks=${chunks.totalChunkCount} chunkSize=${chunks.chunkSize} size=${options.size}`,
    )

    const init = await initDirectPost({
      accessToken,
      title: options.caption,
      privacyLevel: options.privacyLevel,
      videoSize: options.size,
      chunkSize: chunks.chunkSize,
      totalChunkCount: chunks.totalChunkCount,
      disableComment: options.disableComment,
      disableDuet: options.disableDuet,
      disableStitch: options.disableStitch,
    })
    job.publishId = init.publishId
    job.progress = 8
    appendJobLog(job, `publish_id=${init.publishId}`)

    job.status = 'uploading'
    const handle = await fsp.open(options.file, 'r')
    try {
      let offset = 0
      for (let index = 0; index < chunks.totalChunkCount; index += 1) {
        const length = Math.min(chunks.chunkSize, options.size - offset)
        const buffer = Buffer.alloc(length)
        const { bytesRead } = await handle.read(buffer, 0, length, offset)
        if (bytesRead !== length) throw new Error('Could not read the processed video file.')
        await uploadVideoChunk({
          uploadUrl: init.uploadUrl,
          buffer,
          start: offset,
          endExclusive: offset + length,
          totalSize: options.size,
        })
        offset += length
        job.progress = 8 + Math.round((offset / options.size) * 77)
        appendJobLog(job, `uploaded chunk ${index + 1}/${chunks.totalChunkCount} bytes=${offset}`)
      }
    } finally {
      await handle.close()
    }

    job.status = 'processing'
    job.progress = 88
    const timeoutMs = Number(process.env.TIKTOK_STATUS_TIMEOUT_MS || 15 * 60 * 1000)
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      const status = await fetchPostStatus({ accessToken, publishId: init.publishId })
      job.tiktokStatus = status.status
      appendJobLog(job, `status=${status.status}${status.failReason ? ` fail=${status.failReason}` : ''}`)
      if (status.status === 'PUBLISH_COMPLETE') {
        job.status = 'published'
        job.progress = 100
        job.postIds = status.postIds
        job.finishedAt = new Date().toISOString()
        appendJobLog(job, `published postIds=${JSON.stringify(status.postIds)}`)
        log('publish complete', { publishId: init.publishId, postIds: status.postIds })
        return
      }
      if (status.status === 'FAILED') {
        throw new TikTokError(`TikTok publishing failed: ${status.failReason || 'unknown reason'}`, {
          code: 'publish_failed',
          status: 502,
          details: status,
        })
      }
      job.progress = Math.min(97, job.progress + 1)
      await wait(2000)
    }
    throw new TikTokError('TikTok did not finish processing in time.', { code: 'timeout', status: 504 })
  }

  const router = express.Router()

  router.get('/status', (_req, res) => {
    res.json({
      configured,
      redirectUri,
      appOrigin,
      scopes,
      privacyLevels: PRIVACY_LEVELS,
    })
  })

  router.get('/connect', (req, res) => {
    if (!configured) {
      redirectToApp(res, { tiktok: 'unconfigured' })
      return
    }
    const state = crypto.randomBytes(24).toString('base64url')
    states.set(state, { createdAt: Date.now() })
    res.redirect(302, buildAuthorizeUrl({ clientKey, redirectUri, scopes, state }))
  })

  router.get('/callback', async (req, res) => {
    const { code, state, error, error_description: errorDescription } = req.query
    const pending = typeof state === 'string' ? states.get(state) : null
    if (typeof state === 'string') states.delete(state)
    try {
      if (!pending || Date.now() - pending.createdAt > 10 * 60 * 1000) {
        await writeOauthLog(`callback rejected: invalid or expired state`)
        redirectToApp(res, { tiktok: 'error', reason: 'state' })
        return
      }
      if (error) {
        await writeOauthLog(`callback denied: ${String(error)} ${String(errorDescription || '').slice(0, 200)}`)
        redirectToApp(res, { tiktok: 'error', reason: 'denied' })
        return
      }
      if (!configured) {
        redirectToApp(res, { tiktok: 'unconfigured' })
        return
      }
      if (typeof code !== 'string' || !code) {
        redirectToApp(res, { tiktok: 'error', reason: 'code' })
        return
      }
      const tokens = await exchangeAuthorizationCode({ clientKey, clientSecret, code, redirectUri })
      const profile = await fetchUserInfo(tokens.accessToken)
      const account = await store.upsert({ profile, tokens })
      await writeOauthLog(
        `connected account=${account.username || account.id} scopes=${account.scopes.join(',')}`,
      )
      log('account connected', { account: account.username || account.id })
      redirectToApp(res, { tiktok: 'connected' })
    } catch (err) {
      await writeOauthLog(
        `callback failed: ${err.name} code=${err.code || ''} status=${err.status || ''} ` +
          `logId=${err.logId || ''} message=${String(err.message).slice(0, 300)}`,
      )
      console.error('[tiktok] OAuth callback failed', {
        code: err.code,
        status: err.status,
        logId: err.logId,
        message: err.message,
      })
      redirectToApp(res, { tiktok: 'error', reason: 'exchange' })
    }
  })

  router.get('/accounts', async (_req, res, next) => {
    try {
      res.json({ accounts: await store.list() })
    } catch (error) {
      next(error)
    }
  })

  router.delete('/accounts/:id', async (req, res, next) => {
    try {
      const account = await store.get(req.params.id)
      if (!account) {
        res.status(404).json({ error: 'TikTok account not found.' })
        return
      }
      if (configured && account.accessToken) {
        void revokeToken({ clientKey, clientSecret, token: account.accessToken })
      }
      await store.remove(account.id)
      log('account removed', { account: account.username || account.id })
      res.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  router.post('/videos/:videoId/upload', async (req, res, next) => {
    try {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.videoId)) {
        res.status(400).json({ error: 'Invalid video id.' })
        return
      }
      if (!configured) {
        res.status(503).json({ error: FRIENDLY_TIKTOK_ERRORS.not_configured, code: 'not_configured' })
        return
      }
      const record = await readRecord(req.params.videoId)
      if (!record) {
        res.status(404).json({ error: 'Video not found.' })
        return
      }
      if (!record.output) {
        res.status(409).json({ error: 'Process the video before uploading it to TikTok.' })
        return
      }
      const file = outputPathOf(record)
      if (!fs.existsSync(file)) {
        res.status(410).json({ error: 'The processed video is no longer available.' })
        return
      }
      const account = await store.get(String(req.body.accountId || ''))
      if (!account) {
        res.status(404).json({ error: 'TikTok account not found.' })
        return
      }
      if (account.needsReauth || Number(account.refreshExpiresAt || 0) <= Date.now()) {
        res.status(401).json({ error: FRIENDLY_TIKTOK_ERRORS.reauth_required, code: 'reauth_required' })
        return
      }
      if (!account.scopes.includes('video.publish')) {
        res.status(403).json({
          error: 'This TikTok account was connected without the video.publish scope. Reconnect it and approve publishing.',
          code: 'scope_missing',
        })
        return
      }
      const { caption } = composeCaption(req.body.title, req.body.hashtags)
      const privacyLevel = normalizePrivacyLevel(req.body.privacyLevel)
      const stat = await fsp.stat(file)
      if (stat.size > 4 * 1024 ** 3) {
        res.status(413).json({ error: FRIENDLY_TIKTOK_ERRORS.too_large, code: 'too_large' })
        return
      }

      const job = {
        id: crypto.randomUUID(),
        videoId: record.id,
        accountId: account.id,
        status: 'queued',
        progress: 0,
        tiktokStatus: null,
        publishId: null,
        postIds: null,
        error: null,
        errorCode: null,
        createdAt: new Date().toISOString(),
        finishedAt: null,
        logPath: path.join(logsDir, `tiktok-${crypto.randomUUID()}.log`),
        logQueue: Promise.resolve(),
      }
      jobs.set(job.id, job)
      appendJobLog(
        job,
        `queued video=${record.originalName} account=${account.username || account.id} ` +
          `privacy=${privacyLevel} file=${path.basename(file)} size=${stat.size}`,
      )
      res.status(202).json(publicJob(job))

      void runPublishJob(job, record, account.id, {
        file,
        size: stat.size,
        caption,
        privacyLevel,
        disableComment: Boolean(req.body.disableComment),
        disableDuet: Boolean(req.body.disableDuet),
        disableStitch: Boolean(req.body.disableStitch),
      })
        .catch(async (error) => {
          const code = mapTikTokError(error)
          job.status = 'failed'
          job.errorCode = code
          job.error = FRIENDLY_TIKTOK_ERRORS[code] || FRIENDLY_TIKTOK_ERRORS.tiktok_error
          job.finishedAt = new Date().toISOString()
          job.progress = Math.min(job.progress, 99)
          appendJobLog(
            job,
            `FAILED code=${error.code || ''} mapped=${code} status=${error.status || ''} ` +
              `logId=${error.logId || ''} message=${String(error.message).slice(0, 500)} ` +
              `details=${JSON.stringify(error.details || {}).slice(0, 1000)}`,
          )
          if (code === 'reauth_required') await store.markNeedsReauth(account.id).catch(() => {})
          console.error('[tiktok] upload failed', {
            job: job.id,
            code: error.code,
            mapped: code,
            status: error.status,
            logId: error.logId,
            message: error.message,
            log: job.logPath,
          })
        })
    } catch (error) {
      if (error instanceof TikTokError) {
        res.status(error.status >= 400 && error.status < 600 ? error.status : 400).json({
          error: FRIENDLY_TIKTOK_ERRORS[mapTikTokError(error)] || error.message,
          code: mapTikTokError(error),
        })
        return
      }
      next(error)
    }
  })

  router.get('/uploads/:id', (req, res) => {
    const job = jobs.get(req.params.id)
    if (!job) {
      res.status(404).json({ error: 'TikTok upload job not found.' })
      return
    }
    res.json(publicJob(job))
  })

  const stateCleanup = setInterval(() => {
    const cutoff = Date.now() - 15 * 60 * 1000
    for (const [state, value] of states) {
      if (value.createdAt < cutoff) states.delete(state)
    }
    const jobCutoff = Date.now() - 24 * 60 * 60 * 1000
    for (const [id, job] of jobs) {
      if (job.finishedAt && new Date(job.finishedAt).getTime() < jobCutoff) jobs.delete(id)
    }
  }, 5 * 60 * 1000)
  stateCleanup.unref()

  return router
}
