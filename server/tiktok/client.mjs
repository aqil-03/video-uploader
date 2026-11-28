const AUTH_URL = process.env.TIKTOK_AUTH_URL || 'https://www.tiktok.com/v2/auth/authorize/'
const TOKEN_URL = process.env.TIKTOK_TOKEN_URL || 'https://open.tiktokapis.com/v2/oauth/token/'
const API_BASE = (process.env.TIKTOK_API_BASE || 'https://open.tiktokapis.com').replace(/\/$/, '')

export const DEFAULT_SCOPES = ['user.info.basic', 'video.publish']
export const PRIVACY_LEVELS = [
  'PUBLIC_TO_EVERYONE',
  'MUTUAL_FOLLOW_FRIENDS',
  'FOLLOWER_OF_CREATOR',
  'SELF_ONLY',
]

export const FRIENDLY_TIKTOK_ERRORS = {
  reauth_required: 'The TikTok connection expired. Reconnect this account and try again.',
  privacy_restricted:
    'TikTok blocked this privacy setting. Apps that have not completed TikTok\'s audit can only post privately (SELF_ONLY).',
  rate_limited: 'TikTok is rate-limiting uploads right now. Wait a few minutes and try again.',
  too_large: 'This video is larger than TikTok\'s 4 GB upload limit.',
  invalid_request: 'TikTok rejected the upload details. Check the title, hashtags and privacy setting.',
  publish_failed: 'TikTok could not publish this video. Check the server log for the TikTok status.',
  timeout: 'TikTok did not finish processing the video in time. Check TikTok before retrying.',
  not_configured: 'TikTok is not configured on this server yet.',
  tiktok_error: 'TikTok could not complete the upload. Check the server log for details.',
}

export class TikTokError extends Error {
  constructor(message, { code = 'tiktok_error', status = 502, logId = null, details = null } = {}) {
    super(message)
    this.name = 'TikTokError'
    this.code = code
    this.status = status
    this.logId = logId
    this.details = details
  }
}

function tokenTimestamps(payload) {
  const now = Date.now()
  const accessExpiresAt = now + Math.max(0, Number(payload.expires_in) || 0) * 1000
  const refreshExpiresAt = now + Math.max(0, Number(payload.refresh_expires_in) || 0) * 1000
  return {
    accessToken: payload.access_token || '',
    refreshToken: payload.refresh_token || '',
    accessExpiresAt,
    refreshExpiresAt,
    scopes: String(payload.scope || '')
      .split(',')
      .map((scope) => scope.trim())
      .filter(Boolean),
  }
}

async function parseResponse(response) {
  const text = await response.text()
  let body = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = { raw: text.slice(0, 1000) }
  }
  return { body, text, status: response.status }
}

function errorFromBody(body, status) {
  const error = body?.error
  if (error && typeof error === 'object') {
    return new TikTokError(error.message || 'TikTok API request failed.', {
      code: error.code || 'tiktok_error',
      status,
      logId: error.log_id || null,
      details: error,
    })
  }
  if (typeof error === 'string') {
    return new TikTokError(body.error_description || error, {
      code: error,
      status,
      details: body,
    })
  }
  return new TikTokError(body?.message || `TikTok API request failed (${status}).`, {
    code: 'tiktok_error',
    status,
    details: body,
  })
}

async function tiktokFetch(url, options, timeoutMs = 30000) {
  let response
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) })
  } catch (error) {
    throw new TikTokError(`Could not reach TikTok: ${error.message}`, {
      code: 'network_error',
      status: 502,
    })
  }
  const parsed = await parseResponse(response)
  if (!response.ok) throw errorFromBody(parsed.body, response.status)
  if (parsed.body?.error && parsed.body.error.code && parsed.body.error.code !== 'ok') {
    throw errorFromBody(parsed.body, response.status)
  }
  return parsed.body
}

export function buildAuthorizeUrl({ clientKey, redirectUri, scopes = DEFAULT_SCOPES, state }) {
  const url = new URL(AUTH_URL)
  url.searchParams.set('client_key', clientKey)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', scopes.join(','))
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('state', state)
  return url.toString()
}

async function tokenRequest(params) {
  const body = new URLSearchParams(params)
  const payload = await tiktokFetch(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cache-Control': 'no-cache',
    },
    body,
  })
  return tokenTimestamps(payload)
}

export function exchangeAuthorizationCode({ clientKey, clientSecret, code, redirectUri }) {
  return tokenRequest({
    client_key: clientKey,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  })
}

export async function refreshAccessToken({ clientKey, clientSecret, refreshToken }) {
  if (!refreshToken) {
    throw new TikTokError('No refresh token is available.', { code: 'reauth_required', status: 401 })
  }
  return tokenRequest({
    client_key: clientKey,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  })
}

export async function revokeToken({ clientKey, clientSecret, token }) {
  if (!token) return
  try {
    await tiktokFetch(`${API_BASE}/v2/oauth/revoke/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_key: clientKey, client_secret: clientSecret, token }),
    })
  } catch {
    /* Local token deletion still proceeds. */
  }
}

export async function fetchUserInfo(accessToken) {
  const url = `${API_BASE}/v2/user/info/?fields=open_id,union_id,avatar_url,display_name,username`
  const payload = await tiktokFetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const user = payload?.data?.user
  if (!user?.open_id) {
    throw new TikTokError('TikTok did not return an account profile.', {
      code: 'invalid_profile',
      status: 502,
      details: payload,
    })
  }
  return {
    openId: user.open_id,
    unionId: user.union_id || null,
    displayName: user.display_name || '',
    username: user.username || '',
    avatarUrl: user.avatar_url || null,
  }
}

export function normalizeHashtags(value) {
  const raw = Array.isArray(value) ? value : String(value || '').split(/[,\s]+/)
  const seen = new Set()
  const tags = []
  for (const item of raw) {
    const tag = String(item)
      .trim()
      .replace(/^#+/, '')
      .replace(/[^\p{L}\p{N}_]/gu, '')
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    tags.push(tag)
  }
  return tags.slice(0, 30)
}

export function composeCaption(title, hashtags) {
  const cleanTitle = String(title || '').trim()
  if (!cleanTitle) {
    throw new TikTokError('Add a title before uploading.', { code: 'invalid_request', status: 400 })
  }
  const tags = normalizeHashtags(hashtags)
  const caption = [cleanTitle, tags.map((tag) => `#${tag}`).join(' ')].filter(Boolean).join(' ')
  if (caption.length > 2200) {
    throw new TikTokError('The title and hashtags are longer than TikTok\'s 2200-character limit.', {
      code: 'invalid_request',
      status: 400,
    })
  }
  return { caption, hashtags: tags }
}

export function normalizePrivacyLevel(value) {
  const level = String(value || 'SELF_ONLY').toUpperCase()
  if (!PRIVACY_LEVELS.includes(level)) {
    throw new TikTokError('Choose a valid TikTok privacy setting.', { code: 'invalid_request', status: 400 })
  }
  return level
}

export function planChunks(videoSize) {
  const size = Number(videoSize)
  if (!Number.isFinite(size) || size <= 0) {
    throw new TikTokError('The processed video is empty.', { code: 'invalid_request', status: 400 })
  }
  const maxChunk = 64 * 1024 * 1024
  if (size <= maxChunk) return { chunkSize: size, totalChunkCount: 1 }
  return {
    chunkSize: maxChunk,
    totalChunkCount: Math.ceil(size / maxChunk),
  }
}

export async function initDirectPost({
  accessToken,
  title,
  privacyLevel,
  videoSize,
  chunkSize,
  totalChunkCount,
  disableComment = false,
  disableDuet = false,
  disableStitch = false,
}) {
  const payload = await tiktokFetch(`${API_BASE}/v2/post/publish/video/init/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      post_info: {
        title,
        privacy_level: privacyLevel,
        disable_comment: Boolean(disableComment),
        disable_duet: Boolean(disableDuet),
        disable_stitch: Boolean(disableStitch),
      },
      source_info: {
        source: 'FILE_UPLOAD',
        video_size: videoSize,
        chunk_size: chunkSize,
        total_chunk_count: totalChunkCount,
      },
    }),
  })
  const data = payload?.data
  if (!data?.publish_id || !data?.upload_url) {
    throw new TikTokError('TikTok did not return an upload URL.', {
      code: 'invalid_response',
      status: 502,
      details: payload,
    })
  }
  return { publishId: data.publish_id, uploadUrl: data.upload_url }
}

export async function uploadVideoChunk({ uploadUrl, buffer, start, endExclusive, totalSize }) {
  const last = endExclusive - 1
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(buffer.length),
      'Content-Range': `bytes ${start}-${last}/${totalSize}`,
    },
    body: buffer,
    signal: AbortSignal.timeout(180000),
  })
  if (!response.ok) {
    const body = await response.text().catch(() => '')
    throw new TikTokError(`TikTok rejected the video chunk (${response.status}).`, {
      code: 'upload_failed',
      status: 502,
      details: body.slice(0, 1000),
    })
  }
}

export async function fetchPostStatus({ accessToken, publishId }) {
  const payload = await tiktokFetch(`${API_BASE}/v2/post/publish/status/fetch/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({ publish_id: publishId }),
  })
  const data = payload?.data || {}
  return {
    status: data.status || 'UNKNOWN',
    failReason: data.fail_reason || null,
    postIds:
      data.publicaly_available_post_id ||
      data.publicly_available_post_id ||
      data.post_id ||
      null,
  }
}

export function mapTikTokError(error) {
  const code = String(error?.code || '')
  if (
    ['access_token_invalid', 'scope_permission_missed', 'invalid_grant', 'refresh_token_invalid', 'reauth_required'].includes(
      code,
    )
  ) {
    return 'reauth_required'
  }
  if (['unaudited_client_can_only_post_to_private_accounts', 'privacy_level_not_allowed'].includes(code)) {
    return 'privacy_restricted'
  }
  if (['spam_risk_too_many_posts', 'rate_limit_exceeded', 'too_many_requests'].includes(code)) {
    return 'rate_limited'
  }
  if (['video_size_too_large', 'file_size_too_large'].includes(code)) return 'too_large'
  if (['invalid_params', 'invalid_request', 'invalid_response'].includes(code)) return 'invalid_request'
  if (code === 'timeout') return 'timeout'
  return 'tiktok_error'
}
