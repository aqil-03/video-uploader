import type { ProcessSettings, VideoMeta } from './types'

export type ServerVideo = {
  id: string
  name: string
  size: number
  mime: string
  createdAt: string
  updatedAt: string
  meta: VideoMeta
  status: 'uploaded' | 'processing' | 'done' | 'failed'
  originalUrl: string
  downloadUrl: string | null
  resultUrl: string | null
  output: {
    name: string
    size: number
    effectiveMode: 'copy' | 'encode'
  } | null
  error: string | null
}

export type ProcessStatus = {
  id: string
  status: ServerVideo['status']
  progress: number
  stage: string | null
  error: string | null
  errorCode?: string | null
  output: {
    name: string
    size: number
    effectiveMode: 'copy' | 'encode'
    width?: number | null
    height?: number | null
    duration?: number | null
    videoCodec?: string | null
    audioCodec?: string | null
    attempt?: number
    fallbackReason?: string | null
    downloadUrl: string
    resultUrl: string
  } | null
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch {
    throw new Error('Cannot reach the KilatFrame server. Start it with "npm run dev".')
  }
  if (!response.ok) {
    let message = `Request failed (${response.status}).`
    try {
      const body = (await response.json()) as { error?: string }
      if (body?.error) message = body.error
    } catch {
      /* non-JSON error */
    }
    throw new Error(message)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/** Uploads a file with real progress reporting through XHR. */
export function uploadVideo(file: File, onProgress: (percent: number) => void): Promise<ServerVideo> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    form.append('video', file, file.name)

    xhr.open('POST', '/api/videos')
    xhr.responseType = 'json'
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(100, (event.loaded / event.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response) {
        resolve(xhr.response as ServerVideo)
        return
      }
      const message =
        (xhr.response as { error?: string } | null)?.error || `Upload failed (${xhr.status || 'network error'}).`
      reject(new Error(message))
    }
    xhr.onerror = () => reject(new Error('Network error while uploading the video.'))
    xhr.onabort = () => reject(new Error('Upload canceled.'))
    xhr.send(form)
  })
}

export function startProcessing(id: string, settings: ProcessSettings) {
  return request<{ id: string }>(`/api/videos/${id}/process`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  })
}

export function getProcessStatus(id: string) {
  return request<ProcessStatus>(`/api/videos/${id}/status`, { cache: 'no-store' })
}

export function cancelProcessing(id: string) {
  return request<{ id: string }>(`/api/videos/${id}/process`, { method: 'DELETE' })
}

export function deleteVideo(id: string) {
  return request<void>(`/api/videos/${id}`, { method: 'DELETE' })
}

export function originalUrl(id: string) {
  return `/api/videos/${id}/original`
}

export function resultUrl(id: string) {
  return `/api/videos/${id}/result`
}

export function downloadUrl(id: string) {
  return `/api/videos/${id}/download`
}
