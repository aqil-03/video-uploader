function pickMime() {
  const candidates = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
  for (const type of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) return type
  }
  return ''
}

/**
 * Records a short, original demo clip in the browser so visitors can try the
 * whole flow without uploading a personal video.
 */
export async function createSampleVideo(): Promise<File> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder unsupported')
  }

  const canvas = document.createElement('canvas')
  canvas.width = 540
  canvas.height = 960
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unsupported')

  const stream = canvas.captureStream(30)
  const mime = pickMime()
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined)
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })

  recorder.start(120)
  const start = performance.now()

  await new Promise<void>((resolve) => {
    const draw = () => {
      const t = (performance.now() - start) / 1000
      const w = canvas.width
      const h = canvas.height

      const sky = ctx.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, '#1b0d18')
      sky.addColorStop(0.42, '#6b2424')
      sky.addColorStop(0.72, '#d1733f')
      sky.addColorStop(1, '#ffd39b')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, w, h)

      const glow = ctx.createRadialGradient(w * 0.62, h * 0.34, 10, w * 0.62, h * 0.34, 230)
      glow.addColorStop(0, 'rgba(255,246,220,.95)')
      glow.addColorStop(0.35, 'rgba(255,200,130,.45)')
      glow.addColorStop(1, 'rgba(255,150,80,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, w, h)

      ctx.fillStyle = '#fff1cf'
      ctx.beginPath()
      ctx.arc(w * 0.62, h * 0.34, 44, 0, Math.PI * 2)
      ctx.fill()

      // skyline
      ctx.fillStyle = 'rgba(72,30,30,.55)'
      const base = h * 0.66
      for (let i = 0; i < 9; i++) {
        const bw = w / 8
        const bh = 40 + ((i * 37) % 90)
        ctx.fillRect(i * bw, base - bh, bw - 6, bh + 40)
      }

      // minaret
      const mx = w * 0.46
      ctx.fillStyle = '#f6e5cd'
      ctx.fillRect(mx, h * 0.3, w * 0.1, h * 0.36)
      ctx.beginPath()
      ctx.arc(mx + w * 0.05, h * 0.3, w * 0.05, Math.PI, 0)
      ctx.fill()
      ctx.fillRect(mx - 8, h * 0.4, w * 0.1 + 16, 8)
      ctx.fillRect(mx - 8, h * 0.5, w * 0.1 + 16, 8)

      // moving light band
      const band = ((t / 3.2) % 1) * (w + 240) - 120
      const shine = ctx.createLinearGradient(band - 120, 0, band + 120, h)
      shine.addColorStop(0, 'rgba(255,255,255,0)')
      shine.addColorStop(0.5, 'rgba(255,236,205,.18)')
      shine.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = shine
      ctx.fillRect(0, 0, w, h)

      ctx.fillStyle = 'rgba(20,8,10,.55)'
      ctx.fillRect(0, h * 0.86, w, h * 0.14)

      ctx.fillStyle = 'rgba(255,255,255,.92)'
      ctx.font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('KilatFrame', w / 2, h * 0.9)
      ctx.fillStyle = 'rgba(255,255,255,.6)'
      ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif'
      ctx.fillText('VIDEO CONTOH · 9:16', w / 2, h * 0.935)

      if (t < 3.2) {
        requestAnimationFrame(draw)
      } else {
        resolve()
      }
    }
    draw()
  })

  recorder.stop()
  await stopped
  stream.getTracks().forEach((track) => track.stop())

  const type = recorder.mimeType || mime || 'video/webm'
  const blob = new Blob(chunks, { type })
  const extension = type.includes('mp4') ? 'mp4' : 'webm'
  return new File([blob], `kilatframe-contoh.${extension}`, { type })
}
