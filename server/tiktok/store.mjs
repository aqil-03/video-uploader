import fsp from 'node:fs/promises'
import path from 'node:path'

export async function createAccountStore({ dataDir, cipher }) {
  const dir = path.join(dataDir, 'tiktok')
  const file = path.join(dir, 'accounts.json')
  await fsp.mkdir(dir, { recursive: true })

  async function readAll() {
    try {
      const parsed = JSON.parse(await fsp.readFile(file, 'utf8'))
      return Array.isArray(parsed.accounts) ? parsed.accounts : []
    } catch (error) {
      if (error.code === 'ENOENT') return []
      throw new Error(`Could not read the TikTok account store: ${error.message}`)
    }
  }

  async function writeAll(accounts) {
    const target = `${file}.${process.pid}.${Date.now()}.tmp`
    await fsp.writeFile(target, JSON.stringify({ version: 1, accounts }, null, 2), { mode: 0o600 })
    await fsp.rename(target, file)
    try {
      await fsp.chmod(file, 0o600)
    } catch {
      /* Windows may ignore POSIX modes */
    }
  }

  function publicAccount(account) {
    const refreshExpired = Number(account.refreshExpiresAt || 0) <= Date.now()
    return {
      id: account.id,
      displayName: account.displayName || account.username || 'TikTok account',
      username: account.username || '',
      avatarUrl: account.avatarUrl || null,
      scopes: Array.isArray(account.scopes) ? account.scopes : [],
      connectedAt: account.connectedAt,
      accessExpiresAt: account.accessExpiresAt,
      needsReauth: Boolean(account.needsReauth) || refreshExpired,
      canPublish: (Array.isArray(account.scopes) ? account.scopes : []).includes('video.publish'),
    }
  }

  return {
    async list() {
      const accounts = await readAll()
      return accounts
        .map(publicAccount)
        .sort((a, b) => String(a.connectedAt).localeCompare(String(b.connectedAt)))
    },

    async get(id) {
      const accounts = await readAll()
      const account = accounts.find((item) => item.id === id)
      if (!account) return null
      return {
        ...account,
        accessToken: account.accessToken ? cipher.decrypt(account.accessToken) : '',
        refreshToken: account.refreshToken ? cipher.decrypt(account.refreshToken) : '',
      }
    },

    async upsert({ profile, tokens }) {
      const accounts = await readAll()
      const now = new Date().toISOString()
      const existingIndex = accounts.findIndex((item) => item.id === profile.openId)
      const base = existingIndex >= 0 ? accounts[existingIndex] : null
      const record = {
        id: profile.openId,
        openId: profile.openId,
        unionId: profile.unionId || base?.unionId || null,
        displayName: profile.displayName || base?.displayName || '',
        username: profile.username || base?.username || '',
        avatarUrl: profile.avatarUrl || base?.avatarUrl || null,
        scopes: tokens.scopes?.length ? tokens.scopes : base?.scopes || [],
        accessToken: cipher.encrypt(tokens.accessToken),
        refreshToken: cipher.encrypt(tokens.refreshToken),
        accessExpiresAt: tokens.accessExpiresAt,
        refreshExpiresAt: tokens.refreshExpiresAt,
        connectedAt: base?.connectedAt || now,
        updatedAt: now,
        needsReauth: false,
      }
      if (existingIndex >= 0) accounts[existingIndex] = record
      else accounts.push(record)
      await writeAll(accounts)
      return publicAccount(record)
    },

    async updateTokens(id, tokens) {
      const accounts = await readAll()
      const index = accounts.findIndex((item) => item.id === id)
      if (index < 0) return null
      accounts[index] = {
        ...accounts[index],
        accessToken: cipher.encrypt(tokens.accessToken),
        refreshToken: cipher.encrypt(tokens.refreshToken || ''),
        accessExpiresAt: tokens.accessExpiresAt,
        refreshExpiresAt: tokens.refreshExpiresAt,
        scopes: tokens.scopes?.length ? tokens.scopes : accounts[index].scopes,
        updatedAt: new Date().toISOString(),
        needsReauth: false,
      }
      await writeAll(accounts)
      return publicAccount(accounts[index])
    },

    async markNeedsReauth(id) {
      const accounts = await readAll()
      const index = accounts.findIndex((item) => item.id === id)
      if (index < 0) return
      accounts[index] = { ...accounts[index], needsReauth: true, updatedAt: new Date().toISOString() }
      await writeAll(accounts)
    },

    async remove(id) {
      const accounts = await readAll()
      const next = accounts.filter((item) => item.id !== id)
      if (next.length === accounts.length) return false
      await writeAll(next)
      return true
    },
  }
}
