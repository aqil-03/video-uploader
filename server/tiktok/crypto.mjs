import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'

function decodeKey(value) {
  const raw = String(value || '').trim()
  if (!raw) return null
  const candidates = []
  if (/^[0-9a-f]{64}$/i.test(raw)) candidates.push(Buffer.from(raw, 'hex'))
  try {
    candidates.push(Buffer.from(raw, 'base64'))
  } catch {
    /* not base64 */
  }
  return candidates.find((buffer) => buffer.length === 32) || null
}

export async function loadOrCreateKey({ envKey, keyFile }) {
  const fromEnv = decodeKey(envKey)
  if (fromEnv) return fromEnv

  try {
    const existing = await fsp.readFile(keyFile)
    if (existing.length === 32) return existing
    throw new Error(`TikTok encryption key file is corrupt (expected 32 bytes, got ${existing.length}).`)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }

  await fsp.mkdir(path.dirname(keyFile), { recursive: true })
  const key = crypto.randomBytes(32)
  await fsp.writeFile(keyFile, key, { mode: 0o600 })
  try {
    fs.chmodSync(keyFile, 0o600)
  } catch {
    /* Windows may ignore POSIX modes */
  }
  console.warn(
    `[tiktok] Generated a local token encryption key at ${keyFile}. Set TIKTOK_TOKEN_ENCRYPTION_KEY to manage it yourself.`,
  )
  return key
}

export function createCipher(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) {
    throw new Error('AES-256-GCM requires a 32-byte key.')
  }

  return {
    encrypt(plaintext) {
      if (!plaintext) return ''
      const iv = crypto.randomBytes(12)
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
      const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()])
      const tag = cipher.getAuthTag()
      return [
        'v1',
        iv.toString('base64url'),
        tag.toString('base64url'),
        ciphertext.toString('base64url'),
      ].join('.')
    },
    decrypt(payload) {
      if (!payload) return ''
      const [version, ivPart, tagPart, dataPart] = String(payload).split('.')
      if (version !== 'v1' || !ivPart || !tagPart || !dataPart) {
        throw new Error('Unsupported encrypted token format.')
      }
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64url'))
      decipher.setAuthTag(Buffer.from(tagPart, 'base64url'))
      return Buffer.concat([
        decipher.update(Buffer.from(dataPart, 'base64url')),
        decipher.final(),
      ]).toString('utf8')
    },
  }
}
