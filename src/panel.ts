export const DOCS = 'https://docs.claudeip.online'
export const PANEL = 'https://www.claudeip.online'

export type Profile = {
  agent_keys?: boolean
  id: number
  username: string
  email: string
  balance: number
  concurrency: number
}
export type Stats = {
  today_actual_cost: number
  today_requests: number
  today_tokens: number
  total_actual_cost: number
  total_requests: number
  active_api_keys: number
  total_api_keys: number
}
export type Point = { date: string; requests: number; actual_cost: number; total_tokens: number }
export type Group = {
  id: number
  name: string
  platform: string
  claude_code_only?: boolean
  allow_messages_dispatch?: boolean
  rate_multiplier: number
  user_rate_multiplier?: number
  models?: { name: string }[]
}
export type Channel = {
  id: number
  name: string
  primary_model: string
  group_name: string
  primary_status: string
  primary_latency_ms: number | null
}
type Grant = { access_token: string; refresh_token?: string; user: Profile }
type Challenge = { requires_2fa: true; temp_token: string }
export class PanelError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
const unreachable = '无法连接 LUX-Code，请检查网络后重试。'
function failure(status: number, login: boolean, reason: string) {
  if (status === 422) return '配置文件格式异常或有冲突，已保留原文件。'
  if (status === 423) return '无法写入，请检查文件权限、文件大小和占用情况。'
  if (status === 409) return '密钥状态或分组有变化，请刷新后重试。'
  if (status === 429) return '操作过于频繁，请稍后重试。'
  if (status >= 500 || !status) return unreachable
  if (/captcha|turnstile/i.test(reason)) return '本次登录需要网页验证，请在官方面板完成登录。'
  if (login)
    return status === 403
      ? '登录未获授权，请在官方面板确认账户状态。'
      : '登录未成功，请检查邮箱、密码或动态验证码。'
  if (status === 401) return '登录已过期，请重新登录。'
  if (status === 403) return '当前账户暂时无法使用这项服务。'
  if (status === 404) return '当前面板尚未开放这项服务。'
  return '数据读取失败，请稍后刷新。'
}
export async function request<T>(path: string, body?: object, access?: string): Promise<T> {
  let response: Response
  const headers: Record<string, string> = { 'X-Lux-Client': 'desktop', Accept: 'application/json' }
  if (access) headers.Authorization = 'Bearer ' + access
  if (body) headers['Content-Type'] = 'application/json'
  try {
    response = await fetch('/api/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'same-origin',
      signal: AbortSignal.timeout(23000),
    })
  } catch {
    throw new PanelError(0, unreachable)
  }
  const envelope = await response.json().catch(() => null)
  if (
    !response.ok ||
    !envelope ||
    envelope.code !== 0 ||
    typeof envelope !== 'object' ||
    !('data' in envelope)
  ) {
    const status = response.ok ? 400 : response.status
    throw new PanelError(
      status,
      failure(status, path.startsWith('auth/login'), String(envelope?.reason || '')),
    )
  }
  return envelope.data as T
}

export function isProfile(p: Profile) {
  return !!p && Number.isInteger(p.id) && Number.isFinite(p.balance) && typeof p.email === 'string'
}
export const login = (email: string, password: string) =>
  request<Grant | Challenge>('auth/login', { email, password })
export const verify = (temp_token: string, totp_code: string) =>
  request<Grant>('auth/login/2fa', { temp_token, totp_code })
export const publicCatalog = () => request<{ groups: Group[] }>('model-plaza')

type Delegation = {
  refresh: (token: string) => Promise<Pick<Grant, 'access_token' | 'refresh_token'>>
  revoke: (token: string) => Promise<void>
  clear: () => void
}
export function sessionFor(initial: Grant, expired: () => void, oidc?: Delegation) {
  if (!initial.access_token || !isProfile(initial.user))
    throw new Error('面板返回的账户信息不完整，请重新登录。')
  let access = initial.access_token,
    refresh = initial.refresh_token,
    closed = false
  let renewing: Promise<void> | undefined
  function clear() {
    closed = true
    access = ''
    refresh = undefined
  }
  function expire() {
    if (!closed) {
      clear()
      oidc?.clear()
      expired()
    }
  }
  async function renew() {
    if (!refresh) {
      expire()
      throw new PanelError(401, '请重新登录。')
    }
    try {
      const result = oidc
        ? await oidc.refresh(refresh)
        : await request<Grant>('auth/refresh', { refresh_token: refresh })
      if (closed) {
        if (oidc && result.refresh_token) void oidc.revoke(result.refresh_token).catch(() => {})
        else if (result.refresh_token)
          void request(
            'auth/logout',
            { refresh_token: result.refresh_token },
            result.access_token,
          ).catch(() => {})
        throw new Error('已退出登录')
      }
      if (!result?.access_token) {
        expire()
        throw new Error('请重新登录。')
      }
      access = result.access_token
      refresh = result.refresh_token || refresh
    } catch (error) {
      if (error instanceof PanelError && [400, 401, 403].includes(error.status)) expire()
      throw error
    }
  }
  async function read<T>(path: string, body?: object): Promise<T> {
    if (closed) throw new Error('已退出登录')
    if (path.startsWith('agents/')) path = (oidc ? 'lux/' : 'lux/panel/') + path
    else if (oidc) path = 'lux/' + path
    const sent = access
    try {
      return await request<T>(path, body, sent)
    } catch (error) {
      if (closed || !(error instanceof PanelError) || error.status !== 401) throw error
      if (sent === access) {
        if (!renewing)
          renewing = renew().finally(() => {
            renewing = undefined
          })
        await renewing
      }
      if (closed) throw error
      try {
        return await request<T>(path, body, access)
      } catch (retry) {
        if (retry instanceof PanelError && retry.status === 401) expire()
        throw retry
      }
    }
  }
  return {
    user: initial.user,
    device: oidc ? initial.access_token.slice(0, 6) : undefined,
    read,
    logout() {
      const key = refresh,
        token = access
      clear()
      if (oidc && key)
        return oidc.revoke(key).then(
          () => true,
          () => false,
        )
      return key
        ? request('auth/logout', { refresh_token: key }, token).then(
            () => true,
            () => false,
          )
        : Promise.resolve(true)
    },
  }
}
export type Session = ReturnType<typeof sessionFor>
export function lastWeek(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(now.getTime() - (6 - i) * 86400000)))
}
export function trendURL(days: string[]) {
  return (
    'usage/dashboard/trend?' +
    new URLSearchParams({
      start_date: days[0],
      end_date: days[6],
      granularity: 'day',
      timezone: 'Asia/Shanghai',
    }).toString()
  )
}
export function asMoney(v?: number) {
  if (v == null || !Number.isFinite(v)) return '—'
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6 })
}
export function message(e: unknown) {
  return e instanceof PanelError ? e.message : '暂时无法显示数据，请刷新重试。'
}
