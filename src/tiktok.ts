export type TikTokStatus = {
  configured: boolean
  redirectUri: string
  appOrigin: string
  scopes: string[]
  privacyLevels: string[]
}

export type TikTokAccount = {
  id: string
  displayName: string
  username: string
  avatarUrl: string | null
  scopes: string[]
  connectedAt: string
  accessExpiresAt: number
  needsReauth: boolean
  canPublish: boolean
}

export type TikTokJob = {
  id: string
  videoId: string
  accountId: string
  status: 'queued' | 'initializing' | 'uploading' | 'processing' | 'published' | 'failed'
  progress: number
  tiktokStatus: string | null
  publishId: string | null
  postIds: string[] | null
  error: string | null
  errorCode: string | null
  createdAt: string
  finishedAt: string | null
}

export type TikTokUploadInput = {
  accountId: string
  title: string
  hashtags: string
  privacyLevel: string
  disableComment?: boolean
  disableDuet?: boolean
  disableStitch?: boolean
}

export class TikTokRequestError extends Error {
  code: string
  constructor(message: string, code = 'request_failed') {
    super(message)
    this.name = 'TikTokRequestError'
    this.code = code
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch {
    throw new TikTokRequestError('Cannot reach the KilatFrame server.')
  }
  if (response.status === 204) return undefined as T
  const body = (await response.json().catch(() => null)) as
    | { error?: string; code?: string }
    | T
    | null
  if (!response.ok) {
    const error = body as { error?: string; code?: string } | null
    throw new TikTokRequestError(error?.error || `Request failed (${response.status}).`, error?.code)
  }
  return body as T
}

export function getTikTokStatus() {
  return request<TikTokStatus>('/api/tiktok/status', { cache: 'no-store' })
}

export async function getTikTokAccounts() {
  const data = await request<{ accounts: TikTokAccount[] }>('/api/tiktok/accounts', { cache: 'no-store' })
  return data.accounts
}

export function removeTikTokAccount(id: string) {
  return request<void>(`/api/tiktok/accounts/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function tiktokConnectUrl() {
  return '/api/tiktok/connect'
}

export function startTikTokUpload(videoId: string, input: TikTokUploadInput) {
  return request<TikTokJob>(`/api/tiktok/videos/${videoId}/upload`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

export function getTikTokUpload(jobId: string) {
  return request<TikTokJob>(`/api/tiktok/uploads/${encodeURIComponent(jobId)}`, { cache: 'no-store' })
}
