export type Lang = 'ms' | 'en'

export type Review = {
  id: string
  name: string
  stars: number
  text: string
  date: string
}

export type VideoMeta = {
  width: number
  height: number
  duration: number
  size: number
  type: string
  fps?: number | null
  codec?: string
  audioCodec?: string | null
  hasAudio?: boolean
  bitrate?: number
  hdr?: boolean
  container?: string
}

export type SelectedVideo = {
  id: string
  name: string
  originalUrl: string
  meta: VideoMeta
  sample?: boolean
}

export type ProcessSettings = {
  mode: 'copy' | 'encode'
  resolution: '720' | '1080' | '2160'
  fps: '30' | '60' | '120'
  quality: 'standard' | 'tinggi' | 'maksimum'
  color: 'sdr' | 'hdr'
}

export type ProcessResult = {
  name: string
  size: number
  url: string
  downloadUrl: string
  effectiveMode: 'copy' | 'encode'
}
