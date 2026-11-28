import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpegPath from 'ffmpeg-static'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..', '..')
const serverEntry = path.join(root, 'server', 'index.mjs')
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kilatframe-tiktok-flow-'))
const dataDir = path.join(workDir, 'data')

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const mockState = {
  authorizeCount: 0,
  tokenRequests: [],
  userInfoRequests: [],
  initRequests: [],
  uploads: [],
  statusRequests: 0,
  refreshRequests: 0,
}

let mockServer = null
let mockPort = 0
let apiServer = null
let apiPort = 0
let apiBase = ''
let serverOutput = ''

function json(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) })
  res.end(text)
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
  })
}

function accountForCode(code) {
  if (String(code).includes('2') || String(code).includes('two')) {
    return { openId: 'open-2', username: 'owner2', displayName: 'Owner Two', token: 'act-2' }
  }
  return { openId: 'open-1', username: 'owner1', displayName: 'Owner One', token: 'act-1' }
}

async function startMockTikTok() {
  mockServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${mockPort}`)

    if (url.pathname === '/authorize') {
      mockState.authorizeCount += 1
      const redirect = url.searchParams.get('redirect_uri')
      const state = url.searchParams.get('state')
      const code = mockState.authorizeCount === 1 ? 'code-one' : 'code-two'
      const target = new URL(redirect)
      target.searchParams.set('code', code)
      target.searchParams.set('state', state)
      res.writeHead(302, { location: target.toString() })
      res.end()
      return
    }

    if (url.pathname === '/token') {
      const body = new URLSearchParams((await readBody(req)).toString())
      mockState.tokenRequests.push(Object.fromEntries(body.entries()))
      if (body.get('grant_type') === 'refresh_token') {
        mockState.refreshRequests += 1
        return json(res, 200, {
          access_token: 'act-refreshed',
          expires_in: 86400,
          refresh_token: body.get('refresh_token'),
          refresh_expires_in: 86400,
          open_id: 'open-1',
          scope: 'user.info.basic,video.publish',
          token_type: 'Bearer',
        })
      }
      const account = accountForCode(body.get('code'))
      return json(res, 200, {
        access_token: account.token,
        expires_in: 86400,
        refresh_token: `rft-${account.openId}`,
        refresh_expires_in: 86400,
        open_id: account.openId,
        scope: 'user.info.basic,video.publish',
        token_type: 'Bearer',
      })
    }

    if (url.pathname === '/v2/user/info/') {
      const auth = req.headers.authorization || ''
      const token = auth.replace(/^Bearer\s+/, '')
      mockState.userInfoRequests.push(token)
      const account = token.endsWith('2') || token.includes('refreshed') ? accountForCode('code-two') : accountForCode('code-one')
      return json(res, 200, {
        data: {
          user: {
            open_id: account.openId,
            union_id: `union-${account.openId}`,
            avatar_url: `https://example.test/${account.openId}.jpg`,
            display_name: account.displayName,
            username: account.username,
          },
        },
        error: { code: 'ok', message: '', log_id: 'log-user' },
      })
    }

    if (url.pathname === '/v2/post/publish/video/init/') {
      const body = JSON.parse((await readBody(req)).toString())
      mockState.initRequests.push({ headers: req.headers, body })
      return json(res, 200, {
        data: {
          publish_id: 'publish-123',
          upload_url: `http://127.0.0.1:${mockPort}/upload/publish-123`,
        },
        error: { code: 'ok', message: '', log_id: 'log-init' },
      })
    }

    if (url.pathname === '/upload/publish-123') {
      const body = await readBody(req)
      mockState.uploads.push({ headers: req.headers, bytes: body.length })
      res.writeHead(201)
      res.end()
      return
    }

    if (url.pathname === '/v2/post/publish/status/fetch/') {
      mockState.statusRequests += 1
      if (mockState.statusRequests < 2) {
        return json(res, 200, {
          data: { status: 'PROCESSING_UPLOAD' },
          error: { code: 'ok', message: '', log_id: 'log-status' },
        })
      }
      return json(res, 200, {
        data: { status: 'PUBLISH_COMPLETE', publicaly_available_post_id: ['post-999'] },
        error: { code: 'ok', message: '', log_id: 'log-status' },
      })
    }

    json(res, 404, { error: { code: 'not_found', message: url.pathname, log_id: 'log-404' } })
  })

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve))
  mockPort = mockServer.address().port
}

async function waitForHealth(base) {
  for (let i = 0; i < 120; i += 1) {
    try {
      const response = await fetch(`${base}/api/health`)
      if (response.ok) return
    } catch {
      /* not ready */
    }
    await delay(100)
  }
  throw new Error(`API did not start:\n${serverOutput}`)
}

async function pollJson(url, predicate, timeoutMs = 60000) {
  const started = Date.now()
  let body = null
  while (Date.now() - started < timeoutMs) {
    body = await (await fetch(url)).json()
    if (predicate(body)) return body
    await delay(250)
  }
  throw new Error(`Timed out polling ${url}: ${JSON.stringify(body)}`)
}

async function connectAccount() {
  const connect = await fetch(`${apiBase}/api/tiktok/connect`, { redirect: 'manual' })
  assert.equal(connect.status, 302)
  const authorizeUrl = connect.headers.get('location')
  assert.ok(authorizeUrl.startsWith(`http://127.0.0.1:${mockPort}/authorize`))

  const authorize = await fetch(authorizeUrl, { redirect: 'manual' })
  assert.equal(authorize.status, 302)
  const callbackUrl = authorize.headers.get('location')
  assert.ok(callbackUrl.startsWith(`http://127.0.0.1:${apiPort}/api/tiktok/callback`))

  const callback = await fetch(callbackUrl, { redirect: 'manual' })
  assert.equal(callback.status, 302)
  assert.match(callback.headers.get('location') || '', /tiktok=connected/)
}

before(async () => {
  fs.mkdirSync(dataDir, { recursive: true })
  await startMockTikTok()

  apiPort = 20000 + (process.pid % 300)
  apiBase = `http://127.0.0.1:${apiPort}`
  apiServer = spawn(process.execPath, [serverEntry], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(apiPort),
      HOST: '127.0.0.1',
      KILATFRAME_DATA_DIR: dataDir,
      APP_ORIGIN: `http://127.0.0.1:${apiPort}`,
      TIKTOK_CLIENT_KEY: 'test-client-key',
      TIKTOK_CLIENT_SECRET: 'test-client-secret',
      TIKTOK_REDIRECT_URI: `http://127.0.0.1:${apiPort}/api/tiktok/callback`,
      TIKTOK_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 5).toString('base64'),
      TIKTOK_AUTH_URL: `http://127.0.0.1:${mockPort}/authorize`,
      TIKTOK_TOKEN_URL: `http://127.0.0.1:${mockPort}/token`,
      TIKTOK_API_BASE: `http://127.0.0.1:${mockPort}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  apiServer.stdout.on('data', (chunk) => {
    serverOutput += chunk.toString()
  })
  apiServer.stderr.on('data', (chunk) => {
    serverOutput += chunk.toString()
  })
  await waitForHealth(apiBase)
})

after(async () => {
  if (apiServer && apiServer.exitCode === null) {
    await new Promise((resolve) => {
      apiServer.once('exit', resolve)
      apiServer.kill('SIGKILL')
      setTimeout(resolve, 3000)
    })
  }
  if (mockServer) await new Promise((resolve) => mockServer.close(resolve))
  await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {})
})

test('connects multiple TikTok accounts securely', async () => {
  await connectAccount()
  await connectAccount()
  const accounts = await (await fetch(`${apiBase}/api/tiktok/accounts`)).json()
  assert.equal(accounts.accounts.length, 2)
  assert.deepEqual(
    accounts.accounts.map((account) => account.username).sort(),
    ['owner1', 'owner2'],
  )
  for (const account of accounts.accounts) {
    assert.ok(!('accessToken' in account))
    assert.ok(!('refreshToken' in account))
    assert.equal(account.canPublish, true)
    assert.equal(account.needsReauth, false)
  }

  const rawStore = await fsp.readFile(path.join(dataDir, 'tiktok', 'accounts.json'), 'utf8')
  assert.ok(!rawStore.includes('act-1'))
  assert.ok(!rawStore.includes('rft-open-1'))
})

test('publishes a processed video through the official post flow', async () => {
  const videoFile = path.join(workDir, 'flow.mp4')
  execFileSync(
    ffmpegPath,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=320x240:rate=24:duration=1',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-shortest',
      videoFile,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )

  const form = new FormData()
  form.append('video', new Blob([await fsp.readFile(videoFile)]), 'flow.mp4')
  const upload = await fetch(`${apiBase}/api/videos`, { method: 'POST', body: form })
  const record = await upload.json()
  assert.equal(upload.status, 201)

  const processStart = await fetch(`${apiBase}/api/videos/${record.id}/process`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'copy', resolution: '1080', fps: '30', quality: 'tinggi', color: 'sdr' }),
  })
  assert.equal(processStart.status, 202)
  await pollJson(`${apiBase}/api/videos/${record.id}/status`, (status) => status.status === 'done')

  const accounts = (await (await fetch(`${apiBase}/api/tiktok/accounts`)).json()).accounts
  const target = accounts.find((account) => account.username === 'owner1')

  const start = await fetch(`${apiBase}/api/tiktok/videos/${record.id}/upload`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      accountId: target.id,
      title: 'Test clip',
      hashtags: '#fyp #hd',
      privacyLevel: 'SELF_ONLY',
    }),
  })
  const created = await start.json()
  assert.equal(start.status, 202, JSON.stringify(created))

  const job = await pollJson(
    `${apiBase}/api/tiktok/uploads/${created.id}`,
    (status) => status.status === 'published' || status.status === 'failed',
    60000,
  )
  assert.equal(job.status, 'published', JSON.stringify(job))
  assert.equal(job.progress, 100)
  assert.equal(job.publishId, 'publish-123')
  assert.deepEqual(job.postIds, ['post-999'])

  assert.equal(mockState.initRequests.length >= 1, true)
  const init = mockState.initRequests.at(-1)
  assert.equal(init.body.post_info.title, 'Test clip #fyp #hd')
  assert.equal(init.body.post_info.privacy_level, 'SELF_ONLY')
  assert.equal(init.body.source_info.source, 'FILE_UPLOAD')
  assert.equal(init.body.source_info.total_chunk_count, 1)
  assert.equal(init.headers.authorization, 'Bearer act-1')

  assert.equal(mockState.uploads.length >= 1, true)
  const chunk = mockState.uploads.at(-1)
  const range = /^bytes 0-(\d+)\/(\d+)$/.exec(chunk.headers['content-range'] || '')
  assert.ok(range, `Unexpected Content-Range: ${chunk.headers['content-range']}`)
  assert.equal(Number(range[1]), chunk.bytes - 1)
  assert.equal(Number(range[2]), chunk.bytes)
  assert.equal(chunk.headers['content-type'], 'video/mp4')
  assert.ok(chunk.bytes > 1000)
  assert.ok(mockState.statusRequests >= 2)
})

test('removes a connected TikTok account', async () => {
  const accounts = (await (await fetch(`${apiBase}/api/tiktok/accounts`)).json()).accounts
  const target = accounts.find((account) => account.username === 'owner2')
  const remove = await fetch(`${apiBase}/api/tiktok/accounts/${encodeURIComponent(target.id)}`, {
    method: 'DELETE',
  })
  assert.equal(remove.status, 204)
  const remaining = (await (await fetch(`${apiBase}/api/tiktok/accounts`)).json()).accounts
  assert.equal(remaining.length, 1)
  assert.equal(remaining[0].username, 'owner1')
})
