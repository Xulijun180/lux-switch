import { createLocalJWKSet, jwtVerify } from 'jose'
import { PANEL, PanelError, request, sessionFor, type Profile, type Session } from './panel'

export const native = location.origin === 'https://lux-switch.invalid'
const client = 'lux-switch'
const legacyScope = 'openid profile email lux.read'
const scope = legacyScope + ' lux.keys'
const headers = { 'X-Lux-Client': 'desktop' }
const options = { cache: 'no-store', credentials: 'omit', redirect: 'error' } as const
const failed = () => new PanelError(400, '未能验证 LUX-Code 登录，请重新发起授权。')
type Tokens = {
  access_token: string
  refresh_token: string
  id_token?: string
  token_type: string
  scope: string
}

export async function bridge(path: string, data: Record<string, string> = {}) {
  const res = await fetch('/native/' + path, {
    ...options,
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new PanelError(400, '无法完成浏览器登录，请重新尝试。')
  return res.json()
}

async function protocol(path: string, fields?: Record<string, string>, remember = false) {
  const res = await fetch('/api/v1/lux/' + path, {
    ...options,
    method: fields ? 'POST' : 'GET',
    headers: {
      ...headers,
      ...(fields ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(native && remember ? { 'X-Lux-Remember': 'yes' } : {}),
    },
    body: fields ? new URLSearchParams({ client_id: client, ...fields }).toString() : undefined,
    signal: AbortSignal.timeout(22000),
  })
  if (!res.ok)
    throw new PanelError(
      res.status,
      res.status === 400 ? '授权已失效，请重新登录。' : '暂时无法连接授权服务，请稍后重试。',
    )
  return res.json()
}
async function exchange(fields: Record<string, string>, remember: boolean): Promise<Tokens> {
  const t = await protocol('token', fields, remember)
  if (
    !t.access_token ||
    !t.refresh_token ||
    t.token_type !== 'Bearer' ||
    (t.scope !== scope && !(fields.grant_type === 'refresh_token' && t.scope === legacyScope))
  )
    throw failed()
  return t
}

const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const random = () => encode(crypto.getRandomValues(new Uint8Array(32)))
const clear = () => (native ? bridge('clear') : Promise.resolve())
async function revoke(token: string) {
  try {
    await protocol('revoke', { token })
  } finally {
    if (token === '@device') await clear()
  }
}
function refresh(token: string) {
  return exchange({ grant_type: 'refresh_token', refresh_token: token }, token === '@device')
}
async function openSession(t: Tokens, expire: () => void, subject?: string) {
  const user = await request<Profile>('lux/auth/me', undefined, t.access_token)
  if (subject !== undefined && subject !== String(user.id)) throw failed()
  return sessionFor({ ...t, user }, expire, {
    refresh,
    revoke,
    clear: () => {
      if (t.refresh_token === '@device') void clear().catch(() => {})
    },
  })
}
export async function resume(expire: () => void): Promise<Session | undefined> {
  if (!native || !(await bridge('saved')).saved) return
  try {
    return await openSession(await refresh('@device'), expire)
  } catch (e) {
    if (e instanceof PanelError && [400, 401, 403].includes(e.status)) await clear()
    throw e
  }
}

export async function browserLogin(
  signal: AbortSignal,
  remember: boolean,
  expire: () => void,
): Promise<Session> {
  const state = random(),
    nonce = random(),
    verifier = random()
  const popup = native ? null : window.open('about:blank', '_blank')
  if (!native && !popup) throw new PanelError(400, '浏览器拦截了登录窗口，请允许弹窗后重试。')
  if (popup) popup.opener = null
  const bus = native ? null : new BroadcastChannel('lux-' + state)
  let result = '',
    redirect = ''
  const until = Date.now() + 300000
  try {
    const challenge = encode(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
    )
    const query = new URLSearchParams({
      client_id: client,
      response_type: 'code',
      scope,
      code_challenge_method: 'S256',
      code_challenge: challenge,
      state,
      nonce,
    })
    signal.throwIfAborted()
    if (native) {
      redirect = (await bridge('begin', { state, query: query.toString() })).redirect
    } else if (bus && popup) {
      redirect = location.origin + '/lux/callback'
      query.set('redirect_uri', redirect)
      bus.onmessage = (e) => {
        if (typeof e.data === 'string') result = e.data
      }
      popup.location.replace(PANEL + '/lux/authorize?' + query)
    }
    while (!result) {
      signal.throwIfAborted()
      if (Date.now() >= until) throw new PanelError(400, '等待授权超时，请重新登录。')
      if (popup?.closed) throw new PanelError(400, '登录窗口已关闭，请重试。')
      await new Promise((r) => setTimeout(r, 350))
      if (native) result = (await bridge('poll', { state })).query || ''
    }
  } finally {
    bus?.close()
    if (native) void bridge('cancel', { state }).catch(() => {})
    if (popup && !popup.closed) popup.close()
  }
  signal.throwIfAborted()
  const q = new URLSearchParams(result)
  if (
    q.get('state') !== state ||
    q.get('iss') !== PANEL ||
    ['iss', 'state', 'code', 'error'].some((k) => q.getAll(k).length > 1)
  )
    throw failed()
  if (q.get('error') === 'access_denied') throw new PanelError(400, '已取消授权。')
  const code = q.get('code')
  if (!code || !/^[A-Za-z0-9_-]{43}$/.test(code) || q.has('error')) throw failed()
  const t = await exchange(
    { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier },
    remember,
  )
  try {
    if (!t.id_token) throw failed()
    const { payload } = await jwtVerify(t.id_token, createLocalJWKSet(await protocol('jwks')), {
      issuer: PANEL,
      audience: client,
      algorithms: ['RS256'],
      requiredClaims: ['iat', 'exp', 'sub', 'nonce'],
      maxTokenAge: '5m',
      clockTolerance: 30,
    })
    if (payload.nonce !== nonce || payload.aud !== client || !payload.sub) throw failed()
    const session = await openSession(t, expire, payload.sub)
    signal.throwIfAborted()
    return session
  } catch (e) {
    await revoke(t.refresh_token).catch(() => {})
    throw e instanceof PanelError ? e : failed()
  }
}
