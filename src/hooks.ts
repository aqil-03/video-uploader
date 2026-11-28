import { useCallback, useEffect, useState } from 'react'

export function useLocalStorage<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* storage may be unavailable */
    }
  }, [key, value])

  return [value, setValue] as const
}

export function useToast() {
  const [toast, setToast] = useState<string | null>(null)

  const show = useCallback((message: string) => {
    setToast(message)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  return { toast, show, clear: () => setToast(null) }
}

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(bytes > 100 * 1024 * 1024 ? 0 : 1)} MB`
}

export function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds)) return '—'
  const total = Math.max(0, Math.round(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function timecode(seconds: number) {
  const total = Math.max(0, Math.round(seconds * 30))
  const frames = total % 30
  const secs = Math.floor(total / 30) % 60
  const mins = Math.floor(total / 1800) % 60
  const hrs = Math.floor(total / 108000)
  return [hrs, mins, secs, frames].map((n) => String(n).padStart(2, '0')).join(':')
}
