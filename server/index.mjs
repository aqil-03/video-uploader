import express from 'express'
import multer from 'multer'
import ffmpegPath from 'ffmpeg-static'
import ffprobeStatic from 'ffprobe-static'
import { spawn, execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createTikTokRouter } from './tiktok/routes.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
try {
  process.loadEnvFile(path.join(root, '.env'))
} catch (error) {
  if (error.code !== 'ENOENT') console.warn(`[env] Could not load .env: ${error.message}`)
}
const dataDir = process.env.KILATFRAME_DATA_DIR
  ? path.resolve(root, process.env.KILATFRAME_DATA_DIR)
  : path.join(here, 'data')
const uploadsDir = path.join(dataDir, 'uploads')
const outputsDir = path.join(dataDir, 'outputs')
const recordsDir = path.join(dataDir, 'records')
const logsDir = path.join(dataDir, 'logs')
const distDir = path.join(root, 'dist')

const port = Number(process.env.PORT || 8787)
const host = process.env.HOST || '127.0.0.1'
const maxUploadBytes = Number(process.env.MAX_UPLOAD_BYTES || 10 * 1024 ** 3)

const ffprobePath = ffprobeStatic.path
const ffmpegBinary = ffmpegPath ? path.resolve(ffmpegPath) : ''
if (!ffmpegBinary || !fs.existsSync(ffmpegBinary) || !ffprobePath || !fs.existsSync(ffprobePath)) {
  console.error('FFmpeg/ffprobe binaries are missing. Run "npm install" to fetch them.')
  process.exit(1)
}
const copyableVideoCodecs = new Set(['h264', 'hevc', 'av1', 'mpeg4'])
// Opus stays out: MP4 support is inconsistent across players, so it is transcoded to AAC.
const copyableAudioCodecs = new Set(['aac', 'mp3', 'ac3', 'eac3', 'alac'])

const SUPPORTED_EXTENSIONS = [
  '.mp4',
  '.mov',
  '.mkv',
  '.avi',
  '.webm',
  '.m4v',
  '.ts',
  '.mts',
  '.flv',
  '.wmv',
  '.mpeg',
  '.mpg',
  '.3gp',
]
const mimeByExtension = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.avi': 'video/x-msvideo',
  '.ts': 'video/mp2t',
  '.mts': 'video/mp2t',
  '.flv': 'video/x-flv',
  '.wmv': 'video/x-ms-wmv',
  '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpeg',
  '.3gp': 'video/3gpp',
}

const FRIENDLY_ERRORS = {
  no_video_stream: 'The uploaded file does not contain a playable video stream.',
  unreadable_video: 'The video could not be read. It may be damaged or use an unsupported container.',
  output_empty:
    'The video could not be converted because the encoder produced an empty file. Please try another file or re-export it as H.264/AAC.',
  output_truncated:
    'The video could not be converted completely. The source may be damaged or incomplete.',
  unsupported_codec:
    'This video uses a codec the server could not convert. Please re-export it as H.264/AAC and try again.',
  corrupt: 'The video file appears to be damaged or incomplete. Please try another copy of the file.',
  disk_full: 'The server ran out of disk space while processing the video. Free some space and try again.',
  permission: 'The server could not write the processed file. Check the data folder permissions.',
  timeout: 'Processing took too long and was stopped. Try a shorter clip or lower settings.',
  processing_failed: 'The video could not be processed. Please try another file or re-export it as H.264/AAC.',
}

await Promise.all([
  fsp.mkdir(uploadsDir, { recursive: true }),
  fsp.mkdir(outputsDir, { recursive: true }),
  fsp.mkdir(recordsDir, { recursive: true }),
  fsp.mkdir(logsDir, { recursive: true }),
])

const recordPath = (id) => path.join(recordsDir, `${id}.json`)
const originalPath = (record) => path.join(uploadsDir, record.storedName)
const outputPathFor = (record) => path.join(outputsDir, record.output?.fileName || '')

async function readRecord(id) {
  try {
    return JSON.parse(await fsp.readFile(recordPath(id), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function writeRecord(record) {
  const target = recordPath(record.id)
  const temp = `${target}.${process.pid}.${Date.now()}.tmp`
  const data = JSON.stringify(record, null, 2)
  let lastError = null
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await fsp.writeFile(temp, data)
      await fsp.rename(temp, target)
      return
    } catch (error) {
      lastError = error
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt === 4) break
      await new Promise((resolve) => setTimeout(resolve, 40 * (attempt + 1)))
    }
  }
  await fsp.rm(temp, { force: true }).catch(() => {})
  throw lastError
}

function safeExtension(name, mime) {
  const ext = path.extname(String(name || '')).toLowerCase()
  if (/^\.[a-z0-9]{1,8}$/.test(ext)) return ext
  const known = Object.entries(mimeByExtension).find(([, value]) => value === mime)
  return known?.[0] || '.mp4'
}

function cleanName(name) {
  return path.basename(String(name || 'video.mp4')).replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_').slice(0, 180) || 'video.mp4'
}

function parseRate(value) {
  if (!value) return null
  const [a, b] = String(value).split('/').map(Number)
  if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null
  const fps = a / b
  return fps > 0 && fps < 1000 ? Math.round(fps * 100) / 100 : null
}

function runFfprobe(file) {
  return new Promise((resolve, reject) => {
    execFile(
      ffprobePath,
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          const raw = (stderr || error.message).trim().slice(0, 2000)
          reject(Object.assign(new Error('ffprobe could not read the file'), { code: 'unreadable_video', raw }))
          return
        }
        try {
          resolve(JSON.parse(stdout))
        } catch {
          reject(Object.assign(new Error('ffprobe returned invalid JSON'), { code: 'unreadable_video' }))
        }
      },
    )
  })
}

async function probeVideo(file) {
  const info = await runFfprobe(file)
  const streams = Array.isArray(info.streams) ? info.streams : []
  const video = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1)
  const audio = streams.find((s) => s.codec_type === 'audio')
  if (!video) {
    throw Object.assign(new Error('No video stream'), { code: 'no_video_stream' })
  }

  const rotation = Number(
    video.side_data_list?.find((d) => typeof d.rotation === 'number')?.rotation ?? video.tags?.rotate ?? 0,
  )
  const rotated = Math.abs(rotation) % 180 === 90
  const duration = Number(info.format?.duration ?? video.duration ?? 0)
  const bitrate = Number(info.format?.bit_rate ?? video.bit_rate ?? 0)
  const transfer = String(video.color_transfer || '').toLowerCase()
  const formatName = String(info.format?.format_name || '')
  const hasHdrMetadata = Boolean(
    video.side_data_list?.some((d) => (d.side_data_type || '').toLowerCase().includes('hdr')) ||
      transfer === 'smpte2084' ||
      transfer === 'arib-std-b67',
  )
  if (
    !video.width ||
    !video.height ||
    duration < 0.1 ||
    video.codec_name === 'ansi' ||
    formatName.split(',').includes('tty')
  ) {
    throw Object.assign(new Error('Not a playable video'), { code: 'no_video_stream' })
  }

  return {
    width: rotated ? Number(video.height) || 0 : Number(video.width) || 0,
    height: rotated ? Number(video.width) || 0 : Number(video.height) || 0,
    duration: Number.isFinite(duration) ? Math.round(duration * 1000) / 1000 : 0,
    fps: parseRate(video.avg_frame_rate) || parseRate(video.r_frame_rate),
    codec: video.codec_name || 'unknown',
    audioCodec: audio?.codec_name || null,
    hasAudio: Boolean(audio),
    bitrate: Number.isFinite(bitrate) ? bitrate : 0,
    pixFmt: video.pix_fmt || null,
    hdr: hasHdrMetadata,
    rotation,
    container: String(info.format?.format_name || ''),
  }
}

const jobs = new Map()

function sourceMime(record) {
  const container = String(record.meta?.container || '')
  const ext = path.extname(record.storedName || record.originalName || '').toLowerCase()
  if (container.includes('mpegts')) return 'video/mp2t'
  if (container.includes('flv')) return 'video/x-flv'
  if (container.includes('asf')) return 'video/x-ms-wmv'
  if (container.includes('3gp')) return 'video/3gpp'
  if (container.includes('webm')) return 'video/webm'
  if (container.includes('matroska')) return 'video/x-matroska'
  if (container.includes('avi')) return 'video/x-msvideo'
  if (container.includes('mpeg')) return 'video/mpeg'
  if (container.includes('mov') || container.includes('mp4') || container.includes('m4a')) return 'video/mp4'
  if (mimeByExtension[ext]) return mimeByExtension[ext]
  if (String(record.mime || '').startsWith('video/')) return record.mime
  return 'video/mp4'
}

function publicRecord(record) {
  const job = jobs.get(record.id) || record.job || null
  return {
    id: record.id,
    name: record.originalName,
    size: record.size,
    mime: record.mime,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    meta: record.meta,
    status: record.status,
    originalUrl: `/api/videos/${record.id}/original`,
    downloadUrl: record.output ? `/api/videos/${record.id}/download` : null,
    resultUrl: record.output ? `/api/videos/${record.id}/result` : null,
    output: record.output || null,
    job: job
      ? {
          status: job.status,
          progress: job.progress,
          stage: job.stage,
          error: job.error || null,
          errorCode: job.errorCode || null,
          startedAt: job.startedAt || null,
          finishedAt: job.finishedAt || null,
          effectiveMode: job.effectiveMode || null,
          attempt: job.attempt || 1,
          fallbackReason: job.fallbackReason || null,
        }
      : null,
    error: record.error || null,
    errorCode: record.errorCode || null,
  }
}

function normaliseSettings(body = {}) {
  const modes = new Set(['copy', 'encode'])
  const resolutions = new Set(['720', '1080', '2160'])
  const rates = new Set(['30', '60', '120'])
  const qualities = new Set(['standard', 'tinggi', 'maksimum'])
  const colors = new Set(['sdr', 'hdr'])
  const rawResolution = String(body.resolution).toLowerCase()
  return {
    mode: modes.has(String(body.mode)) ? String(body.mode) : 'copy',
    resolution:
      rawResolution === '4k' || rawResolution === '2160'
        ? '2160'
        : resolutions.has(rawResolution)
          ? rawResolution
          : '1080',
    fps: rates.has(String(body.fps)) ? String(body.fps) : '60',
    quality: qualities.has(String(body.quality)) ? String(body.quality) : 'tinggi',
    color: colors.has(String(body.color)) ? String(body.color) : 'sdr',
  }
}

function stageFor(progress) {
  if (progress < 8) return 'preparing'
  if (progress < 45) return 'encoding'
  if (progress < 85) return 'muxing'
  return 'finalising'
}

function copyEligibility(meta) {
  if (!copyableVideoCodecs.has(meta.codec)) {
    return { canCopy: false, reason: `video codec "${meta.codec}" needs transcoding` }
  }
  if (meta.hasAudio && !copyableAudioCodecs.has(meta.audioCodec)) {
    return { canCopy: false, reason: `audio codec "${meta.audioCodec}" needs transcoding` }
  }
  return { canCopy: true, reason: null }
}

function appendJobLog(job, text) {
  if (!job?.logPath) return
  const line = `[${new Date().toISOString()}] ${String(text).trimEnd()}\n`
  job.logQueue = (job.logQueue || Promise.resolve())
    .then(() => fsp.appendFile(job.logPath, line))
    .catch(() => {})
}

function createJobLog(job, record) {
  const header = [
    'KilatFrame processing log',
    `videoId:   ${record.id}`,
    `file:      ${record.originalName}`,
    `size:      ${record.size} bytes`,
    `container: ${record.meta.container || 'unknown'}`,
    `codecs:    ${record.meta.codec}${record.meta.audioCodec ? ' + ' + record.meta.audioCodec : ' (no audio)'}`,
    `source:    ${record.meta.width}x${record.meta.height} @ ${record.meta.fps || '?'} fps, ${record.meta.duration}s`,
    `settings:  ${JSON.stringify(job.settings)}`,
    `mode:      ${job.effectiveMode}${job.preserveSource ? ' (preserve source resolution/fps)' : ''}`,
    `attempt:   ${job.attempt}`,
    job.fallbackReason ? `fallback:  ${job.fallbackReason}` : '',
    `ffmpeg:    ${ffmpegBinary}`,
    '',
  ]
    .filter(Boolean)
    .join('\n')
  job.logQueue = fsp.writeFile(job.logPath, `${header}\n`).catch(() => {})
}

function classifyFailure(stderr, fallback = 'processing_failed') {
  const text = String(stderr || '')
  if (/No space left on device|ENOSPC/i.test(text)) return 'disk_full'
  if (/Permission denied|EACCES|EPERM/i.test(text)) return 'permission'
  if (/timed out|Killed/i.test(text)) return 'timeout'
  if (/Nothing was written into output file|Output file.*empty|does not contain any stream/i.test(text)) {
    return 'output_empty'
  }
  if (
    /Unknown encoder|Encoder .* not found|Decoder .* not found|Could not find codec parameters|Unsupported codec|not currently supported in container|codec not supported|Invalid argument/i.test(
      text,
    )
  ) {
    return 'unsupported_codec'
  }
  if (/Invalid data found|moov atom not found|Error while decoding|corrupt|Invalid NAL unit/i.test(text)) {
    return 'corrupt'
  }
  return fallback
}

function buildArgs(record, settings, job, output) {
  const input = originalPath(record)
  const args = [
    '-hide_banner',
    '-y',
    '-fflags',
    '+genpts',
    '-i',
    input,
    // Capital V excludes attached cover-art pictures that can make a remux write no frames.
    '-map',
    '0:V:0',
    '-map',
    '0:a:0?',
    '-dn',
    '-sn',
  ]

  if (job.effectiveMode === 'copy') {
    args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero')
    if (record.meta.hasAudio && record.meta.audioCodec === 'aac' && String(record.meta.container).includes('mpegts')) {
      // Required when remuxing ADTS AAC out of MPEG-TS/MTS into MP4.
      args.push('-bsf:a', 'aac_adtstoasc')
    }
    if (record.meta.codec === 'hevc') {
      args.push('-tag:v', 'hvc1')
    }
  } else {
    const videoFilter = job.preserveSource
      ? 'scale=trunc(iw/2)*2:trunc(ih/2)*2'
      : `scale=-2:${settings.resolution}:flags=lanczos,fps=${settings.fps}`
    args.push(
      '-vf',
      videoFilter,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      String(job.crf),
      '-profile:v',
      'high',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ac',
      '2',
    )
  }

  args.push(
    '-max_muxing_queue_size',
    '4096',
    '-movflags',
    '+faststart',
    '-progress',
    'pipe:1',
    '-nostats',
    '-f',
    process.env.KILATFRAME_TEST_FORCE_COPY_FAILURE === '1' && job.effectiveMode === 'copy'
      ? 'forced_copy_failure'
      : process.env.KILATFRAME_TEST_FORCE_ENCODE_FAILURE === '1' && job.effectiveMode === 'encode'
        ? 'forced_encode_failure'
        : 'mp4',
    output,
  )
  return args
}

async function inspectOutput(file, sourceMeta) {
  const stat = await fsp.stat(file).catch(() => null)
  if (!stat || stat.size < 2048) {
    throw Object.assign(new Error('The encoder produced an empty output file.'), { code: 'output_empty' })
  }

  let info
  try {
    info = await runFfprobe(file)
  } catch {
    throw Object.assign(new Error('The encoded output could not be read.'), { code: 'output_empty' })
  }
  const streams = Array.isArray(info.streams) ? info.streams : []
  const video = streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1)
  if (!video) {
    throw Object.assign(new Error('The encoded output has no video stream.'), { code: 'output_empty' })
  }
  const duration = Number(info.format?.duration ?? video.duration ?? 0)
  if (!Number.isFinite(duration) || duration < 0.05) {
    throw Object.assign(new Error('The encoded output has no usable duration.'), { code: 'output_empty' })
  }
  if (sourceMeta.duration > 2 && duration < sourceMeta.duration * 0.5) {
    throw Object.assign(new Error('The encoded output is much shorter than the source.'), {
      code: 'output_truncated',
    })
  }

  const audio = streams.find((s) => s.codec_type === 'audio')
  return {
    size: stat.size,
    width: Number(video.width) || 0,
    height: Number(video.height) || 0,
    duration: Math.round(duration * 1000) / 1000,
    codec: video.codec_name || 'unknown',
    audioCodec: audio?.codec_name || null,
    hasAudio: Boolean(audio),
  }
}

function startJob(record, settings, options = {}) {
  const { forceEncode = false, fallbackReason = null, attempt = 1 } = options
  const eligibility = copyEligibility(record.meta)
  const effectiveMode = settings.mode === 'copy' && eligibility.canCopy && !forceEncode ? 'copy' : 'encode'
  // Copy mode means "keep the source"; if it has to be transcoded, do not downscale a 4K source.
  const preserveSource = settings.mode === 'copy'
  const output = path.join(outputsDir, `${record.id}-${Date.now()}.mp4`)
  const job = {
    status: 'processing',
    progress: 0,
    stage: 'preparing',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
    errorCode: null,
    settings,
    effectiveMode,
    preserveSource,
    attempt,
    fallbackReason,
    outputName: `${path.parse(record.originalName).name}-kilatframe.mp4`,
    outputFile: output,
    crf: settings.quality === 'maksimum' ? 19 : settings.quality === 'standard' ? 26 : 23,
    child: null,
    canceled: false,
    finished: false,
    handling: false,
    stderr: '',
    logPath: path.join(logsDir, `${record.id}-${Date.now()}-a${attempt}.log`),
    logQueue: Promise.resolve(),
  }
  jobs.set(record.id, job)
  createJobLog(job, record)
  if (settings.mode === 'copy' && !eligibility.canCopy) {
    appendJobLog(job, `copy skipped: ${eligibility.reason}`)
  }
  if (fallbackReason) appendJobLog(job, `fallback after copy failure: ${fallbackReason}`)

  const args = buildArgs(record, settings, job, output)
  appendJobLog(
    job,
    `command: ${ffmpegBinary} ${args.map((arg) => (/[\s"]/.test(arg) ? JSON.stringify(arg) : arg)).join(' ')}`,
  )

  const child = spawn(ffmpegBinary, args, { windowsHide: true })
  job.child = child
  let stdoutBuffer = ''
  const duration = Math.max(record.meta.duration, 0.1)

  child.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk.toString()
    const lines = stdoutBuffer.split(/\r?\n/)
    stdoutBuffer = lines.pop() || ''
    for (const line of lines) {
      const [key, value] = line.split('=')
      if (key === 'out_time_us' || key === 'out_time_ms') {
        const seconds = Number(value) / 1_000_000
        if (Number.isFinite(seconds)) {
          const pct = Math.min(99, Math.max(1, (seconds / duration) * 100))
          job.progress = Math.round(pct * 10) / 10
          job.stage = stageFor(job.progress)
        }
      } else if (key === 'progress' && value === 'end') {
        job.progress = 99
        job.stage = 'finalising'
      }
    }
  })

  child.stderr.on('data', (chunk) => {
    job.stderr = (job.stderr + chunk.toString()).slice(-131072)
  })

  child.on('error', (error) => {
    void handleAttempt(record, job, output, -1, `${job.stderr}\nspawn error: ${error.message}`)
  })
  child.on('close', (code) => {
    void handleAttempt(record, job, output, code, job.stderr)
  })

  record.status = 'processing'
  record.error = null
  record.errorCode = null
  record.job = {
    status: 'processing',
    progress: 0,
    stage: 'preparing',
    startedAt: job.startedAt,
    finishedAt: null,
    error: null,
    errorCode: null,
    settings,
    effectiveMode,
    preserveSource,
    attempt,
    fallbackReason,
  }
  void writeRecord(record)
}

async function handleAttempt(record, job, output, code, stderr) {
  if (job.finished || job.handling || jobs.get(record.id) !== job) return
  job.handling = true
  if (job.canceled) {
    await fsp.rm(output, { force: true }).catch(() => {})
    appendJobLog(job, 'canceled by user')
    return
  }

  let failure = null
  if (code !== 0) {
    failure = {
      code: classifyFailure(stderr),
      detail: `ffmpeg exited with code ${code}`,
      stderr,
    }
  } else {
    try {
      const outputInfo = await inspectOutput(output, record.meta)
      await finishJobSuccess(record, job, output, outputInfo)
      return
    } catch (error) {
      failure = {
        code: error.code || 'processing_failed',
        detail: error.message,
        stderr,
      }
    }
  }

  await fsp.rm(output, { force: true }).catch(() => {})
  appendJobLog(job, `attempt ${job.attempt} (${job.effectiveMode}) failed: ${failure.code}\n${failure.stderr}`)

  if (job.effectiveMode === 'copy' && !job.canceled) {
    job.finished = true
    appendJobLog(job, 'retrying with H.264/AAC transcode')
    console.warn(
      `[process] ${record.id} copy attempt failed (${failure.code}); retrying with H.264/AAC. log: ${job.logPath}`,
    )
    startJob(record, job.settings, {
      forceEncode: true,
      fallbackReason: failure.code,
      attempt: job.attempt + 1,
    })
    return
  }

  await finishJobFailure(record, job, failure)
}

async function finishJobSuccess(record, job, outputFile, info) {
  if (job.finished) return
  job.status = 'done'
  job.progress = 100
  job.stage = 'done'
  job.finishedAt = new Date().toISOString()
  record.status = 'done'
  record.error = null
  record.errorCode = null
  record.updatedAt = job.finishedAt

  const previous = record.output?.fileName
  record.output = {
    fileName: path.basename(outputFile),
    name: job.outputName,
    size: info.size,
    createdAt: job.finishedAt,
    settings: job.settings,
    effectiveMode: job.effectiveMode,
    attempt: job.attempt,
    fallbackReason: job.fallbackReason,
    width: info.width,
    height: info.height,
    duration: info.duration,
    videoCodec: info.codec,
    audioCodec: info.audioCodec,
    source: {
      width: record.meta.width,
      height: record.meta.height,
      codec: record.meta.codec,
      audioCodec: record.meta.audioCodec,
    },
  }
  record.job = {
    status: 'done',
    progress: 100,
    stage: 'done',
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    settings: job.settings,
    effectiveMode: job.effectiveMode,
    preserveSource: job.preserveSource,
    attempt: job.attempt,
    fallbackReason: job.fallbackReason,
    error: null,
    errorCode: null,
  }
  if (previous && previous !== record.output.fileName) {
    await fsp.rm(path.join(outputsDir, previous), { force: true }).catch(() => {})
  }
  await writeRecord(record)
  job.finished = true
  appendJobLog(
    job,
    `success: ${info.codec}/${info.audioCodec || 'no audio'} ${info.width}x${info.height}, ${info.duration}s, ${info.size} bytes`,
  )
  console.log(
    `[process] ${record.id} done (${job.effectiveMode}${job.preserveSource ? ', source size' : ''}, ${info.codec}/${info.audioCodec || '-'}, ${info.width}x${info.height}, ${info.size} bytes)`,
  )
}

async function finishJobFailure(record, job, failure) {
  if (job.finished) return
  job.status = 'failed'
  job.errorCode = failure.code
  job.error = FRIENDLY_ERRORS[failure.code] || FRIENDLY_ERRORS.processing_failed
  job.stage = 'failed'
  job.finishedAt = new Date().toISOString()
  record.status = 'failed'
  record.error = job.error
  record.errorCode = failure.code
  record.updatedAt = job.finishedAt
  record.output = null
  record.job = {
    status: 'failed',
    progress: job.progress,
    stage: 'failed',
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    settings: job.settings,
    effectiveMode: job.effectiveMode,
    preserveSource: job.preserveSource,
    attempt: job.attempt,
    fallbackReason: job.fallbackReason,
    error: job.error,
    errorCode: failure.code,
  }
  await fsp.rm(job.outputFile, { force: true }).catch(() => {})
  try {
    await writeRecord(record)
  } catch (error) {
    console.error(`[process] ${record.id} could not persist the failed record: ${error.message}`, error)
  }
  job.finished = true
  appendJobLog(job, `FAILED ${failure.code}: ${failure.detail}\n${failure.stderr || ''}`)
  console.error(`[process] ${record.id} failed (${failure.code}): ${failure.detail} | log: ${job.logPath}`)
}

/* ------------------------------------------------------------------ */
/* HTTP                                                                */
/* ------------------------------------------------------------------ */

const app = express()
app.disable('x-powered-by')
app.param('id', (req, res, next, id) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    res.status(400).json({ error: 'Invalid video id.' })
    return
  }
  next()
})
app.use(express.json({ limit: '1mb' }))
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  next()
})

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (req, file, cb) => {
      const id = randomUUID()
      req.uploadId = id
      cb(null, `${id}${safeExtension(file.originalname, file.mimetype)}`)
    },
  }),
  limits: { fileSize: maxUploadBytes, files: 1 },
})

const tiktokRouter = await createTikTokRouter({
  dataDir,
  readRecord,
  outputPathOf: outputPathFor,
})
app.use('/api/tiktok', tiktokRouter)

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'kilatframe-api',
    ffmpeg: true,
    maxUploadBytes,
    supportedFormats: SUPPORTED_EXTENSIONS,
  })
})

app.post('/api/videos', upload.single('video'), async (req, res, next) => {
  if (!req.file) {
    res.status(400).json({ error: 'No video file was uploaded.' })
    return
  }
  try {
    let meta
    try {
      meta = await probeVideo(req.file.path)
    } catch (error) {
      await fsp.rm(req.file.path, { force: true }).catch(() => {})
      const code = error.code === 'no_video_stream' ? 'no_video_stream' : 'unreadable_video'
      const message = FRIENDLY_ERRORS[code]
      const logPath = path.join(logsDir, `upload-${req.uploadId}.log`)
      const detail = [
        'KilatFrame upload validation log',
        `uploadId: ${req.uploadId}`,
        `file: ${cleanName(req.file.originalname)}`,
        `size: ${req.file.size}`,
        `mime: ${req.file.mimetype || 'unknown'}`,
        `error: ${error.message}`,
        error.raw ? `ffprobe: ${error.raw}` : '',
        '',
      ]
        .filter(Boolean)
        .join('\n')
      await fsp.writeFile(logPath, detail).catch(() => {})
      console.error(
        `[upload] ${req.uploadId} rejected (${code}): ${error.message}${error.raw ? ` | ${String(error.raw).slice(0, 500)}` : ''} | log: ${logPath}`,
      )
      res.status(415).json({ error: message, code })
      return
    }

    const now = new Date().toISOString()
    const record = {
      id: req.uploadId,
      originalName: cleanName(req.file.originalname),
      storedName: req.file.filename,
      mime: req.file.mimetype || 'video/mp4',
      size: req.file.size,
      createdAt: now,
      updatedAt: now,
      status: 'uploaded',
      meta,
      output: null,
      job: null,
      error: null,
    }
    await writeRecord(record)
    console.log(`[upload] ${record.id} ${record.originalName} ${record.size} bytes`)
    res.status(201).json(publicRecord(record))
  } catch (error) {
    next(error)
  }
})

app.get('/api/videos/:id', async (req, res, next) => {
  try {
    const record = await readRecord(req.params.id)
    if (!record) {
      res.status(404).json({ error: 'Video not found.' })
      return
    }
    res.json(publicRecord(record))
  } catch (error) {
    next(error)
  }
})

app.post('/api/videos/:id/process', async (req, res, next) => {
  try {
    const record = await readRecord(req.params.id)
    if (!record) {
      res.status(404).json({ error: 'Video not found.' })
      return
    }
    if (jobs.get(record.id)?.status === 'processing') {
      res.status(409).json({ error: 'This video is already being processed.' })
      return
    }
    if (!fs.existsSync(originalPath(record))) {
      res.status(410).json({ error: 'The uploaded file is no longer available.' })
      return
    }
    const settings = normaliseSettings(req.body)
    startJob(record, settings)
    res.status(202).json(publicRecord(record))
  } catch (error) {
    next(error)
  }
})

app.get('/api/videos/:id/status', async (req, res, next) => {
  try {
    const record = await readRecord(req.params.id)
    if (!record) {
      res.status(404).json({ error: 'Video not found.' })
      return
    }
    const job = jobs.get(record.id) || record.job || null
    const status = job?.status === 'failed' ? 'failed' : record.status
    res.json({
      id: record.id,
      status,
      progress: job?.progress ?? (record.status === 'done' ? 100 : 0),
      stage: job?.stage ?? null,
      error: job?.error ?? record.error ?? null,
      errorCode: job?.errorCode ?? record.errorCode ?? null,
      output: record.output
        ? {
            name: record.output.name,
            size: record.output.size,
            effectiveMode: record.output.effectiveMode,
            width: record.output.width ?? null,
            height: record.output.height ?? null,
            duration: record.output.duration ?? null,
            videoCodec: record.output.videoCodec ?? null,
            audioCodec: record.output.audioCodec ?? null,
            attempt: record.output.attempt ?? 1,
            fallbackReason: record.output.fallbackReason ?? null,
            downloadUrl: `/api/videos/${record.id}/download`,
            resultUrl: `/api/videos/${record.id}/result`,
          }
        : null,
    })
  } catch (error) {
    next(error)
  }
})

app.delete('/api/videos/:id/process', async (req, res, next) => {
  try {
    const record = await readRecord(req.params.id)
    if (!record) {
      res.status(404).json({ error: 'Video not found.' })
      return
    }
    const job = jobs.get(record.id)
    if (job?.status === 'processing') {
      job.canceled = true
      job.status = 'canceled'
      job.stage = 'canceled'
      job.error = null
      job.errorCode = null
      job.finishedAt = new Date().toISOString()
      job.child?.kill('SIGKILL')
      await fsp.rm(job.outputFile, { force: true }).catch(() => {})
      record.status = 'uploaded'
      record.job = {
        status: 'canceled',
        progress: job.progress,
        stage: 'canceled',
        startedAt: job.startedAt,
        finishedAt: job.finishedAt,
        settings: job.settings,
        effectiveMode: job.effectiveMode,
        preserveSource: job.preserveSource,
        attempt: job.attempt,
        fallbackReason: job.fallbackReason,
        error: null,
        errorCode: null,
      }
      await writeRecord(record)
    }
    res.json(publicRecord(record))
  } catch (error) {
    next(error)
  }
})

app.get('/api/videos/:id/original', async (req, res, next) => {
  try {
    const record = await readRecord(req.params.id)
    if (!record) {
      res.status(404).json({ error: 'Video not found.' })
      return
    }
    const file = originalPath(record)
    if (!fs.existsSync(file)) {
      res.status(410).json({ error: 'The uploaded file is no longer available.' })
      return
    }
    res.type(sourceMime(record))
    res.sendFile(file, { headers: { 'Cache-Control': 'private, max-age=3600' } })
  } catch (error) {
    next(error)
  }
})

async function sendOutput(req, res, next, attachment) {
  try {
    const record = await readRecord(req.params.id)
    if (!record?.output) {
      res.status(404).json({ error: 'No processed video is available.' })
      return
    }
    const file = outputPathFor(record)
    if (!fs.existsSync(file)) {
      res.status(410).json({ error: 'The processed file is no longer available.' })
      return
    }
    if (attachment) {
      res.download(file, record.output.name)
    } else {
      res.type('video/mp4')
      res.sendFile(file, { headers: { 'Cache-Control': 'private, max-age=3600' } })
    }
  } catch (error) {
    next(error)
  }
}

app.get('/api/videos/:id/result', (req, res, next) => sendOutput(req, res, next, false))
app.get('/api/videos/:id/download', (req, res, next) => sendOutput(req, res, next, true))

app.delete('/api/videos/:id', async (req, res, next) => {
  try {
    const record = await readRecord(req.params.id)
    if (!record) {
      res.status(404).json({ error: 'Video not found.' })
      return
    }
    const job = jobs.get(record.id)
    if (job?.status === 'processing') {
      job.canceled = true
      job.status = 'canceled'
      job.child?.kill('SIGKILL')
    }
    jobs.delete(record.id)
    await Promise.all([
      fsp.rm(originalPath(record), { force: true }).catch(() => {}),
      record.output ? fsp.rm(outputPathFor(record), { force: true }).catch(() => {}) : null,
      fsp.rm(recordPath(record.id), { force: true }).catch(() => {}),
    ])
    res.status(204).end()
  } catch (error) {
    next(error)
  }
})

// Production: serve the built frontend from the same origin as the API.
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }))
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next()
      return
    }
    if (req.path.startsWith('/api/')) {
      next()
      return
    }
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

app.use((req, res) => {
  res.status(404).json({ error: 'Not found.' })
})

app.use((error, _req, res, _next) => {
  if (error?.code === 'LIMIT_FILE_SIZE') {
    const limitLabel =
      maxUploadBytes >= 1024 ** 3
        ? `${Math.round((maxUploadBytes / 1024 ** 3) * 10) / 10} GB`
        : `${Math.round(maxUploadBytes / 1024 ** 2)} MB`
    res.status(413).json({ error: `File is larger than the ${limitLabel} upload limit.`, code: 'file_too_large' })
    return
  }
  const status = Number(error?.statusCode) || 500
  if (status >= 500) console.error('[api]', error)
  res.status(status).json({
    error: status >= 500 ? 'Unexpected server error. Check the server log for details.' : error?.message || 'Request failed.',
    code: status >= 500 ? 'server_error' : 'request_failed',
  })
})

// Any job left running from a previous process can no longer report progress.
for (const name of await fsp.readdir(recordsDir)) {
  if (!name.endsWith('.json')) continue
  const record = await readRecord(name.slice(0, -5))
  if (record?.status === 'processing') {
    record.status = 'failed'
    record.job = {
      ...(record.job || {}),
      status: 'failed',
      error: 'Server restarted before processing finished.',
      errorCode: 'server_restarted',
    }
    record.error = 'Server restarted before processing finished.'
    record.errorCode = 'server_restarted'
    await writeRecord(record)
  } else if (record?.status === 'failed') {
    // Migrate legacy records that still contain raw FFmpeg output.
    const code = record.errorCode || classifyFailure(record.error || '', 'processing_failed')
    const friendly = FRIENDLY_ERRORS[code] || FRIENDLY_ERRORS.processing_failed
    if (record.error !== friendly || record.errorCode !== code) {
      record.error = friendly
      record.errorCode = code
      if (record.job) {
        record.job.status = 'failed'
        record.job.error = friendly
        record.job.errorCode = code
      }
      await writeRecord(record)
    }
  }
}

const server = app.listen(port, host, () => {
  console.log(`KilatFrame API listening on http://${host}:${port}`)
})

function shutdown(signal) {
  console.log(`\n[server] ${signal}, shutting down`)
  for (const job of jobs.values()) {
    if (job.status === 'processing') job.child?.kill('SIGKILL')
  }
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 3000).unref()
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
