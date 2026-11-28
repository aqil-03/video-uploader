import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { createCipher, loadOrCreateKey } from '../tiktok/crypto.mjs'
import { createAccountStore } from '../tiktok/store.mjs'
import {
  buildAuthorizeUrl,
  composeCaption,
  mapTikTokError,
  normalizeHashtags,
  normalizePrivacyLevel,
  planChunks,
} from '../tiktok/client.mjs'

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kilatframe-tiktok-test-'))

test.after(async () => {
  await fsp.rm(workDir, { recursive: true, force: true }).catch(() => {})
})

test('AES-256-GCM token encryption round-trips and rejects the wrong key', () => {
  const key = Buffer.alloc(32, 7)
  const cipher = createCipher(key)
  const encrypted = cipher.encrypt('access-token-value')
  assert.notEqual(encrypted, 'access-token-value')
  assert.ok(!encrypted.includes('access-token-value'))
  assert.equal(cipher.decrypt(encrypted), 'access-token-value')
  assert.throws(() => createCipher(Buffer.alloc(32, 8)).decrypt(encrypted))
})

test('loads a key from env or creates a 32-byte key file', async () => {
  const envKey = Buffer.alloc(32, 3).toString('base64')
  assert.equal((await loadOrCreateKey({ envKey, keyFile: path.join(workDir, 'unused.bin') })).length, 32)

  const keyFile = path.join(workDir, 'generated.key')
  const key = await loadOrCreateKey({ keyFile })
  assert.equal(key.length, 32)
  assert.equal(fs.statSync(keyFile).size, 32)
  const again = await loadOrCreateKey({ keyFile })
  assert.deepEqual(again, key)
})

test('account store encrypts tokens at rest and never exposes them in lists', async () => {
  const dataDir = path.join(workDir, 'store-data')
  const cipher = createCipher(Buffer.alloc(32, 9))
  const store = await createAccountStore({ dataDir, cipher })
  const accessToken = 'act.secret-access-token'
  const refreshToken = 'rft.secret-refresh-token'

  await store.upsert({
    profile: {
      openId: 'open-123',
      unionId: 'union-123',
      displayName: 'Owner',
      username: 'owner',
      avatarUrl: 'https://example.test/avatar.jpg',
    },
    tokens: {
      accessToken,
      refreshToken,
      accessExpiresAt: Date.now() + 3600_000,
      refreshExpiresAt: Date.now() + 86400_000,
      scopes: ['user.info.basic', 'video.publish'],
    },
  })

  const publicList = await store.list()
  assert.equal(publicList.length, 1)
  assert.equal(publicList[0].username, 'owner')
  assert.equal(publicList[0].canPublish, true)
  assert.equal(publicList[0].needsReauth, false)
  assert.ok(!('accessToken' in publicList[0]))
  assert.ok(!('refreshToken' in publicList[0]))

  const raw = await fsp.readFile(path.join(dataDir, 'tiktok', 'accounts.json'), 'utf8')
  assert.ok(!raw.includes(accessToken))
  assert.ok(!raw.includes(refreshToken))

  const internal = await store.get('open-123')
  assert.equal(internal.accessToken, accessToken)
  assert.equal(internal.refreshToken, refreshToken)

  await store.markNeedsReauth('open-123')
  assert.equal((await store.list())[0].needsReauth, true)

  await store.updateTokens('open-123', {
    accessToken: 'act.new',
    refreshToken: 'rft.new',
    accessExpiresAt: Date.now() + 3600_000,
    refreshExpiresAt: Date.now() + 86400_000,
    scopes: ['user.info.basic', 'video.publish'],
  })
  assert.equal((await store.list())[0].needsReauth, false)

  assert.equal(await store.remove('open-123'), true)
  assert.equal((await store.list()).length, 0)
})

test('builds an official TikTok authorisation URL', () => {
  const url = new URL(
    buildAuthorizeUrl({
      clientKey: 'client-key',
      redirectUri: 'https://example.test/api/tiktok/callback',
      state: 'state-123',
    }),
  )
  assert.equal(url.origin + url.pathname, 'https://www.tiktok.com/v2/auth/authorize/')
  assert.equal(url.searchParams.get('client_key'), 'client-key')
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(url.searchParams.get('scope'), 'user.info.basic,video.publish')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://example.test/api/tiktok/callback')
  assert.equal(url.searchParams.get('state'), 'state-123')
})

test('composes captions, normalises hashtags and enforces limits', () => {
  assert.deepEqual(normalizeHashtags('#fyp, hd #FYP, 4k!!'), ['fyp', 'hd', '4k'])
  const result = composeCaption('  My video  ', '#fyp #HD')
  assert.equal(result.caption, 'My video #fyp #HD')
  assert.throws(() => composeCaption('', '#fyp'))
  assert.throws(() => composeCaption('x'.repeat(2200), '#fyp'))
})

test('plans TikTok media chunks within the official limits', () => {
  assert.deepEqual(planChunks(4 * 1024 * 1024), { chunkSize: 4 * 1024 * 1024, totalChunkCount: 1 })
  const large = planChunks(65 * 1024 * 1024)
  assert.equal(large.chunkSize, 64 * 1024 * 1024)
  assert.equal(large.totalChunkCount, 2)
  assert.equal(planChunks(200 * 1024 * 1024).totalChunkCount, 4)
  assert.throws(() => planChunks(0))
})

test('validates privacy levels and maps TikTok error codes', () => {
  assert.equal(normalizePrivacyLevel('self_only'), 'SELF_ONLY')
  assert.throws(() => normalizePrivacyLevel('EVERYONE'))
  assert.equal(mapTikTokError({ code: 'access_token_invalid' }), 'reauth_required')
  assert.equal(mapTikTokError({ code: 'unaudited_client_can_only_post_to_private_accounts' }), 'privacy_restricted')
  assert.equal(mapTikTokError({ code: 'spam_risk_too_many_posts' }), 'rate_limited')
  assert.equal(mapTikTokError({ code: 'video_size_too_large' }), 'too_large')
  assert.equal(mapTikTokError({ code: 'weird' }), 'tiktok_error')
})
