import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpegPath from 'ffmpeg-static'
import ffprobeStatic from 'ffprobe-static'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..', '..')
const serverEntry = path.join(root, 'server', 'index.mjs')
const ffmpeg = ffmpegPath
const ffprobe = ffprobeStatic.path

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kilatframe-test-'))
const fixturesDir = path.join(workDir, 'fixtures')
const dataDir = path.join(workDir, 'data')
fs.mkdirSync(fixturesDir, { recursive: true })
fs.mkdirSync(dataDir, { recursive: true })

const basePort = 18000 + (process.pid % 500)
let server = null
let serverOutput = ''
let apiBase = ''

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function startServer({ port, data, env = {} }) {
  const child = spawn(process.execPath, [serverEntry], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      KILATFRAME_DATA_DIR: data,
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', (chunk) => {
    serverOutput += chunk.toString()
  })
  child.stderr.on('data', (chunk) => {
    serverOutput += chunk.toString()
  })
  return child
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return
  await new Promise((resolve) => {
    child.once('exit', resolve)
    child.kill('SIGKILL')
    setTimeout(resolve, 3000)
  })
}

async function waitForHealth(base) {
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(`${base}/api/health`)
      if (response.ok) return await response.json()
    } catch {
      /* not ready yet */
    }
    await delay(100)
  }
  throw new Error(`Server did not become ready:\n${serverOutput}`)
}

function makeFixture(name, ext, size, args) {
  const output = path.join(fixturesDir, `${name}.${ext}`)
  execFileSync(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      `testsrc2=size=${size}:rate=${args.rate || 24}:duration=1`,
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      ...args.video,
      ...args.audio,
      '-shortest',
      ...(args.format ? ['-f', args.format] : []),
      output,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  return output
}

function probeFile(file) {
  const info = JSON.parse(
    execFileSync(
      ffprobe,
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    ).toString(),
  )
  const streams = info.streams || []
  return {
    video: streams.find((s) => s.codec_type === 'video' && s.disposition?.attached_pic !== 1),
    audio: streams.find((s) => s.codec_type === 'audio'),
    duration: Number(info.format?.duration || 0),
  }
}

async function uploadFile(file, name = path.basename(file)) {
  const form = new FormData()
  form.append('video', new Blob([await fsp.readFile(file)]), name)
  const response = await fetch(`${apiBase}/api/videos`, { method: 'POST', body: form })
  const body = await response.json()
  return { response, body }
}

async function processVideo(id, settings = {}) {
  const response = await fetch(`${apiBase}/api/videos/${id}/process`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      mode: 'copy',
      resolution: '1080',
      fps: '30',
      quality: 'tinggi',
      color: 'sdr',
      ...settings,
    }),
  })
  assert.equal(response.status, 202, await response.text())
}

async function waitForCompletion(id, timeoutMs = 180000) {
  const started = Date.now()
  let status = null
  while (Date.now() - started < timeoutMs) {
    const response = await fetch(`${apiBase}/api/videos/${id}/status`, { cache: 'no-store' })
    status = await response.json()
    if (status.status !== 'processing') return status
    await delay(250)
  }
  throw new Error(`Timed out waiting for ${id}: ${JSON.stringify(status)}`)
}

function readJobLogs(id) {
  const logsDir = path.join(dataDir, 'logs')
  if (!fs.existsSync(logsDir)) return '(no logs)'
  return fs
    .readdirSync(logsDir)
    .filter((name) => name.startsWith(id))
    .map((name) => `--- ${name} ---\n${fs.readFileSync(path.join(logsDir, name), 'utf8')}`)
    .join('\n')
}

async function downloadResult(id) {
  const response = await fetch(`${apiBase}/api/videos/${id}/download`)
  assert.equal(response.status, 200)
  const buffer = Buffer.from(await response.arrayBuffer())
  const file = path.join(fixturesDir, `${id}-result.mp4`)
  await fsp.writeFile(file, buffer)
  return file
}

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const h264 = { video: ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-pix_fmt', 'yuv420p'], audio: ['-c:a', 'aac', '-b:a', '96k'] }
const mpeg2 = { video: ['-c:v', 'mpeg2video', '-q:v', '6', '-pix_fmt', 'yuv420p'], audio: ['-c:a', 'mp2', '-b:a', '96k'] }

const cases = []

before(async () => {
  const add = (name, ext, size, args, expect = {}) => {
    const file = makeFixture(name, ext, size, args)
    cases.push({ name, file, ...expect })
    return file
  }

  add('mp4-h264-aac', 'mp4', '320x240', h264, { mode: 'copy', codec: 'h264', audioCodec: 'aac' })
  add('mov-h264-aac', 'mov', '320x240', h264, { mode: 'copy', codec: 'h264', audioCodec: 'aac' })
  add('m4v-h264-aac', 'm4v', '320x240', { ...h264, format: 'mp4' }, { mode: 'copy', codec: 'h264', audioCodec: 'aac' })
  add('avi-mpeg4-mp3', 'avi', '320x240', {
    video: ['-c:v', 'mpeg4', '-q:v', '5'],
    audio: ['-c:a', 'libmp3lame', '-b:a', '96k'],
  }, { mode: 'copy', codec: 'mpeg4', audioCodec: 'mp3' })
  add('mkv-vp9-opus', 'mkv', '320x240', {
    video: ['-c:v', 'libvpx-vp9', '-b:v', '250k', '-cpu-used', '8', '-deadline', 'realtime'],
    audio: ['-c:a', 'libopus', '-b:a', '64k'],
  }, { mode: 'encode', codec: 'h264', audioCodec: 'aac' })
  add('webm-vp9-opus', 'webm', '320x240', {
    video: ['-c:v', 'libvpx-vp9', '-b:v', '250k', '-cpu-used', '8', '-deadline', 'realtime'],
    audio: ['-c:a', 'libopus', '-b:a', '64k'],
  }, { mode: 'encode', codec: 'h264', audioCodec: 'aac' })
  add('ts-mpeg2-mp2', 'ts', '320x240', { ...mpeg2, format: 'mpegts' }, { mode: 'encode', codec: 'h264', audioCodec: 'aac' })
  add('ts-h264-aac', 'ts', '320x240', {
    video: ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
    audio: ['-c:a', 'aac', '-b:a', '96k'],
    format: 'mpegts',
  }, { mode: 'copy', codec: 'h264', audioCodec: 'aac' })
  add('mts-h264-ac3', 'mts', '320x240', {
    video: ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p'],
    audio: ['-c:a', 'ac3', '-b:a', '96k'],
    format: 'mpegts',
  }, { mode: 'copy', codec: 'h264', audioCodec: 'ac3' })
  add('flv-flv1-mp3', 'flv', '320x240', {
    video: ['-c:v', 'flv1', '-q:v', '6'],
    audio: ['-c:a', 'libmp3lame', '-ar', '44100', '-b:a', '96k'],
    format: 'flv',
  }, { mode: 'encode', codec: 'h264', audioCodec: 'aac' })
  add('wmv-wmv2-wma', 'wmv', '320x240', {
    video: ['-c:v', 'wmv2', '-b:v', '300k'],
    audio: ['-c:a', 'wmav2', '-b:a', '96k'],
  }, { mode: 'encode', codec: 'h264', audioCodec: 'aac' })
  add('mpeg-mpeg2-mp2', 'mpeg', '320x240', mpeg2, { mode: 'encode', codec: 'h264', audioCodec: 'aac' })
  add('mpg-mpeg2-mp2', 'mpg', '320x240', mpeg2, { mode: 'encode', codec: 'h264', audioCodec: 'aac' })
  add('3gp-h263-aac', '3gp', '176x144', {
    rate: 15,
    video: ['-c:v', 'h263', '-r', '15', '-pix_fmt', 'yuv420p'],
    audio: ['-c:a', 'aac', '-ar', '8000', '-ac', '1', '-b:a', '32k'],
    format: '3gp',
  }, { mode: 'encode', codec: 'h264', audioCodec: 'aac' })

  // 4K source whose audio cannot be stream-copied: fallback encode must keep 3840x2160.
  add('4k-h264-pcm', 'mkv', '3840x2160', {
    rate: 24,
    video: ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '34', '-pix_fmt', 'yuv420p'],
    audio: ['-c:a', 'pcm_s16le'],
  }, { mode: 'encode', codec: 'h264', audioCodec: 'aac', width: 3840, height: 2160 })

  // Portrait 4K: scaling to h=2160 produces an odd width (1215) without even-dimension handling.
  add('portrait-4k-2160x3840', 'mp4', '2160x3840', {
    rate: 30,
    video: ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '34', '-pix_fmt', 'yuv420p'],
    audio: ['-c:a', 'aac', '-b:a', '96k'],
  }, {
    mode: 'encode',
    codec: 'h264',
    audioCodec: 'aac',
    width: 1216,
    height: 2160,
    settings: { mode: 'encode', resolution: '2160', fps: '30' },
  })

  // Optional HEVC copy path (kept when the encoder is available).
  try {
    add('hevc-aac', 'mp4', '320x240', {
      video: ['-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=error', '-pix_fmt', 'yuv420p'],
      audio: ['-c:a', 'aac', '-b:a', '96k'],
    }, { mode: 'copy', codec: 'hevc', audioCodec: 'aac' })
  } catch {
    console.warn('libx265 unavailable; skipping the HEVC copy fixture')
  }

  server = startServer({ port: basePort, data: dataDir })
  const health = await waitForHealth(`http://127.0.0.1:${basePort}`)
  apiBase = `http://127.0.0.1:${basePort}`
  assert.equal(health.maxUploadBytes, 10 * 1024 ** 3)
})

after(async () => {
  await stopServer(server)
  await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {})
})

/* ------------------------------------------------------------------ */
/* Tests                                                               */
/* ------------------------------------------------------------------ */

test('accepts and processes every supported container/codec', async (t) => {
  for (const item of cases) {
    await t.test(item.name, async () => {
      const { response, body } = await uploadFile(item.file)
      assert.equal(response.status, 201, `${item.name}: ${JSON.stringify(body)}`)
      await processVideo(body.id, item.settings)
      const status = await waitForCompletion(body.id)
      if (status.status !== 'done') {
        throw new Error(
          `${item.name} failed: ${status.status} ${status.error || ''}\n${readJobLogs(body.id)}\nServer:\n${serverOutput}`,
        )
      }

      assert.equal(status.status, 'done')
      assert.equal(status.output.effectiveMode, item.mode, `${item.name}: unexpected processing mode`)
      assert.equal(status.output.videoCodec, item.codec)
      assert.equal(status.output.audioCodec, item.audioCodec)

      if (item.width) assert.equal(status.output.width, item.width)
      if (item.height) assert.equal(status.output.height, item.height)

      const output = await downloadResult(body.id)
      const probe = probeFile(output)
      assert.ok(probe.video, `${item.name}: output has no video stream`)
      assert.equal(probe.video.codec_name, item.codec)
      assert.ok(probe.duration > 0.1)
      if (item.width) {
        assert.equal(probe.video.width, item.width)
        assert.equal(probe.video.height, item.height)
      }
    })
  }
})

test('explicit 4K encode preserves 3840x2160', async () => {
  const item = cases.find((entry) => entry.name === '4k-h264-pcm')
  const { response, body } = await uploadFile(item.file)
  assert.equal(response.status, 201)
  await processVideo(body.id, { mode: 'encode', resolution: '2160', fps: '30' })
  const status = await waitForCompletion(body.id)
  assert.equal(status.status, 'done', JSON.stringify(status))
  assert.equal(status.output.effectiveMode, 'encode')
  assert.equal(status.output.width, 3840)
  assert.equal(status.output.height, 2160)
  assert.equal(status.output.videoCodec, 'h264')
})

test('rejects non-video content with a human-readable error', async () => {
  const file = path.join(fixturesDir, 'not-a-video.txt')
  await fsp.writeFile(file, 'this is definitely not a video')
  const { response, body } = await uploadFile(file, 'not-a-video.txt')
  assert.equal(response.status, 415)
  assert.equal(body.code, 'no_video_stream')
  assert.match(body.error, /does not contain a playable video/i)
  assert.doesNotMatch(body.error, /ffmpeg|ffprobe|stderr|Invalid data/i)
})

test('copy failure automatically retries with a transcode', async () => {
  const fallbackData = path.join(workDir, 'fallback-data')
  const fallbackPort = basePort + 1
  const fallbackServer = startServer({
    port: fallbackPort,
    data: fallbackData,
    env: { KILATFRAME_TEST_FORCE_COPY_FAILURE: '1' },
  })
  const fallbackBase = `http://127.0.0.1:${fallbackPort}`
  try {
    await waitForHealth(fallbackBase)
    const fixture = cases.find((item) => item.name === 'mp4-h264-aac').file
    const form = new FormData()
    form.append('video', new Blob([await fsp.readFile(fixture)]), 'fallback.mp4')
    const upload = await fetch(`${fallbackBase}/api/videos`, { method: 'POST', body: form })
    const record = await upload.json()
    assert.equal(upload.status, 201)

    const start = await fetch(`${fallbackBase}/api/videos/${record.id}/process`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'copy', resolution: '1080', fps: '30', quality: 'tinggi', color: 'sdr' }),
    })
    assert.equal(start.status, 202)

    let status = null
    for (let i = 0; i < 240; i += 1) {
      status = await (await fetch(`${fallbackBase}/api/videos/${record.id}/status`)).json()
      if (status.status !== 'processing') break
      await delay(250)
    }
    assert.equal(status.status, 'done', JSON.stringify(status))
    assert.equal(status.output.effectiveMode, 'encode')
    assert.ok(status.output.attempt >= 2)
    assert.ok(status.output.fallbackReason)

    const logs = fs
      .readdirSync(path.join(fallbackData, 'logs'))
      .filter((name) => name.startsWith(record.id))
      .map((name) => fs.readFileSync(path.join(fallbackData, 'logs', name), 'utf8'))
      .join('\n')
    assert.match(logs, /retrying with H\.264\/AAC transcode/)

    const response = await fetch(`${fallbackBase}/api/videos/${record.id}/download`)
    assert.equal(response.status, 200)
    const file = path.join(fixturesDir, `${record.id}-fallback.mp4`)
    await fsp.writeFile(file, Buffer.from(await response.arrayBuffer()))
    const probe = probeFile(file)
    assert.equal(probe.video?.codec_name, 'h264')
    assert.equal(probe.audio?.codec_name, 'aac')
  } finally {
    await stopServer(fallbackServer)
  }
})

test('processing failures return friendly errors and write detailed logs', async () => {
  const failureData = path.join(workDir, 'failure-data')
  const failurePort = basePort + 2
  const failureServer = startServer({
    port: failurePort,
    data: failureData,
    env: {
      KILATFRAME_TEST_FORCE_COPY_FAILURE: '1',
      KILATFRAME_TEST_FORCE_ENCODE_FAILURE: '1',
    },
  })
  const failureBase = `http://127.0.0.1:${failurePort}`
  try {
    await waitForHealth(failureBase)
    const fixture = cases.find((item) => item.name === 'mp4-h264-aac').file
    const form = new FormData()
    form.append('video', new Blob([await fsp.readFile(fixture)]), 'broken-pipeline.mp4')
    const upload = await fetch(`${failureBase}/api/videos`, { method: 'POST', body: form })
    const record = await upload.json()
    assert.equal(upload.status, 201)

    const start = await fetch(`${failureBase}/api/videos/${record.id}/process`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ mode: 'copy', resolution: '1080', fps: '30', quality: 'tinggi', color: 'sdr' }),
    })
    assert.equal(start.status, 202)

    let status = null
    for (let i = 0; i < 240; i += 1) {
      status = await (await fetch(`${failureBase}/api/videos/${record.id}/status`)).json()
      if (status.status !== 'processing') break
      await delay(250)
    }
    assert.equal(status.status, 'failed')
    assert.ok(status.errorCode)
    assert.match(status.error, /could not|try another|re-export/i)
    assert.doesNotMatch(status.error, /ffmpeg|ffprobe|Invalid argument|muxer|stderr/i)

    const logs = fs
      .readdirSync(path.join(failureData, 'logs'))
      .filter((name) => name.startsWith(record.id))
      .map((name) => fs.readFileSync(path.join(failureData, 'logs', name), 'utf8'))
      .join('\n')
    assert.match(logs, /FAILED/)
    assert.match(logs, /command:/)
    assert.match(logs, /attempt 1/)
    assert.match(logs, /attempt 2/)
    assert.match(logs, /forced_(copy|encode)_failure|Requested output format/i)
  } finally {
    await stopServer(failureServer)
  }
})

test('server reports supported containers and 10 GB limit', async () => {
  const health = await (await fetch(`${apiBase}/api/health`)).json()
  assert.equal(health.maxUploadBytes, 10 * 1024 ** 3)
  for (const ext of ['.mp4', '.mov', '.mkv', '.avi', '.webm', '.m4v', '.ts', '.mts', '.flv', '.wmv', '.mpeg', '.mpg', '.3gp']) {
    assert.ok(health.supportedFormats.includes(ext), `${ext} missing from health`)
  }
})
