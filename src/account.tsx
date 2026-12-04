import { AgentDialog, KeyLibrary } from './agents'
import { native, browserLogin, resume } from './oidc'
import React, { useState, useEffect, useRef } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Boxes,
  ChartNoAxesCombined,
  ChevronRight,
  CircleAlert,
  CloudSun,
  Eye,
  EyeOff,
  KeyRound,
  LayoutGrid,
  LoaderCircle,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Wallet,
} from 'lucide-react'
import {
  DOCS,
  PANEL,
  asMoney,
  isProfile,
  lastWeek,
  login,
  message,
  publicCatalog,
  sessionFor,
  trendURL,
  verify,
} from './panel'
import type { Channel, Group, Point, Profile, Session, Stats } from './panel'
import { Dialog, Logo, docs, ids, names } from './ui'

function External({
  to,
  children,
  style = 'textbtn',
}: {
  to: string
  children: React.ReactNode
  style?: string
}) {
  return (
    <a className={style} href={to} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight size={15} />
    </a>
  )
}

function useData<T>(load: () => Promise<T>, key: string | number): { value?: T; error?: string } {
  const [result, put] = useState<{ key: string | number; value?: T; error?: string }>()
  useEffect(() => {
    let current = true
    load().then(
      (value) => {
        if (current) put({ key, value })
      },
      (e) => {
        if (current) put({ key, error: message(e) })
      },
    )
    return () => {
      current = false
    }
  }, [key])
  return result?.key === key ? result : {}
}
function Loading({ error, retry }: { error?: string; retry?: () => void }) {
  return (
    <div role="status" className="load-info">
      {error ? (
        <>
          <CircleAlert size={16} />
          {error}
          {retry && (
            <button className="link" onClick={retry}>
              重试
            </button>
          )}
        </>
      ) : (
        <>
          <LoaderCircle className="spin" size={16} />
          正在读取面板数据…
        </>
      )}
    </div>
  )
}
function Catalog({ groups, available }: { groups: Group[]; available?: Group[] }) {
  const [q, filter] = useState('')
  const [selected, choose] = useState<number | null>(null)
  const query = q.trim().toLowerCase()
  const filtered = groups.filter((g) =>
    [g.name, g.platform, ...(g.models || []).map((m) => m.name)].some((v) =>
      v?.toLowerCase().includes(query),
    ),
  )
  const current = filtered.find((g) => g.id === selected) || filtered[0]
  return (
    <div className="catalog">
      <div className="catalog-top">
        <label className="search">
          <Search size={16} />
          <input
            aria-label="搜索分组或模型"
            placeholder="搜索分组或模型"
            value={q}
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        <small>{filtered.length} 个分组</small>
      </div>
      {current ? (
        <div className="catalog-grid">
          <div className="catalog-list">
            {filtered.map((g) => (
              <button aria-pressed={current.id === g.id} onClick={() => choose(g.id)} key={g.id}>
                <span>{g.name}</span>
                <small>{g.platform}</small>
              </button>
            ))}
          </div>
          <div className="model-list">
            <h3>{current.name}</h3>
            <p>
              {current.platform} ·{' '}
              {Number.isFinite(current.user_rate_multiplier ?? current.rate_multiplier)
                ? '基础倍率 × ' + (current.user_rate_multiplier ?? current.rate_multiplier)
                : '请查看面板报价'}
            </p>
            {available && (
              <div className="group-state">
                {available.some((g) => g.id === current.id)
                  ? '当前账户可选此分组'
                  : '当前未列入可选分组'}
              </div>
            )}
            <div className="chips">
              {current.models?.map((m) => (
                <span key={m.name}>{m.name}</span>
              ))}
              {!current.models?.length && <p>该分组暂无公开模型列表。</p>}
            </div>
          </div>
        </div>
      ) : (
        <div className="empty">没有匹配的分组或模型。</div>
      )}
      <footer>
        倍率仅供参考，实际价格和计费单位请查看模型广场。
        <External to={PANEL + '/model-plaza'}>查看完整报价</External>
      </footer>
    </div>
  )
}
function PublicModels({ close }: { close: () => void }) {
  const [key, bump] = useState(0)
  const data = useData(publicCatalog, key)
  return (
    <Dialog title="公开模型广场" wide close={close}>
      {Array.isArray(data.value?.groups) ? (
        <Catalog groups={data.value.groups} />
      ) : (
        <Loading error={data.error} retry={() => bump(key + 1)} />
      )}
    </Dialog>
  )
}
function SignIn({
  enter,
  demo,
  reason,
  expire,
}: {
  expire: () => void
  enter: (s: Session) => void
  demo: () => void
  reason: string
}) {
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [challenge, twoFactor] = useState('')
  const [models, setModels] = useState(false)
  const [shown, setShown] = useState(false)
  const [email, setEmail] = useState('')
  const [manual, setManual] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [remember, setRemember] = useState(true)
  const attempt = useRef<AbortController>()
  const current = useRef(true)
  async function authorize() {
    if (busy) return
    const controller = new AbortController()
    attempt.current = controller
    wait(true)
    setWaiting(true)
    warn('')
    try {
      const session = await browserLogin(controller.signal, remember, expire)
      if (current.current && !controller.signal.aborted) enter(session)
      else void session.logout()
    } catch (e) {
      if (current.current && !controller.signal.aborted)
        warn(e instanceof Error && e.name === 'AbortError' ? '登录已取消。' : message(e))
    } finally {
      if (current.current) {
        wait(false)
        setWaiting(false)
      }
    }
  }
  useEffect(() => {
    current.current = true
    return () => {
      current.current = false
      attempt.current?.abort()
    }
  }, [])
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const input = e.currentTarget.elements.namedItem('proof') as HTMLInputElement
    const pending = challenge ? verify(challenge, input.value.trim()) : login(email.trim(), input.value)
    input.value = ''
    wait(true)
    warn('')
    setShown(false)
    try {
      const response = await pending
      if (!current.current) return
      if ('requires_2fa' in response && response.requires_2fa) {
        if (!response.temp_token) {
          warn('验证信息已失效，请重新登录。')
          return
        }
        twoFactor(response.temp_token)
        return
      }
      if (!('access_token' in response)) {
        warn('账户授权未完成，请重新登录。')
        return
      }
      const session = sessionFor(response, expire)
      enter(session)
    } catch (err) {
      if (current.current) warn(message(err))
    } finally {
      if (current.current) wait(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-wrap">
        <section className="auth-art">
          <div className="brand">
            <img src="./brand.svg" width={34} />
            LUX-Switch
          </div>
          <div className="auth-title">
            <h1>
              一个账户，
              <br />
              连接你的 AI 工具
            </h1>
            <p>
              查看余额、用量与可用模型，
              <br />
              找到适合你的接入方式。
            </p>
          </div>
          <img className="auth-graphic" src="./stack.svg" alt="" />
          <div className="auth-logos">
            {ids.map((id) => (
              <span key={id}>
                <Logo id={id} size={22} />
                {names[id]}
              </span>
            ))}
          </div>
        </section>
        <section className="auth-form">
          {!manual ? (
            <div className="sso">
              <h2>登录 LUX-Code</h2>
              <p>
                {waiting
                  ? '在浏览器中确认账户并允许授权，完成后将自动登录。'
                  : '使用浏览器里已登录的账户，确认授权即可继续。'}
              </p>
              <button className="btn purple full auth-submit" onClick={authorize} disabled={busy}>
                {waiting ? (
                  <>
                    <LoaderCircle size={17} className="spin" />
                    等待浏览器授权…
                  </>
                ) : (
                  <>
                    使用 LUX-Code 登录
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
              {native && !waiting && (
                <label className="keep-login">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                  />
                  在这台电脑上保持登录 30 天
                </label>
              )}
              {waiting ? (
                <button className="btn full" onClick={() => attempt.current?.abort()}>
                  取消登录
                </button>
              ) : (
                <button
                  className="btn full"
                  disabled={busy}
                  onClick={() => {
                    setManual(true)
                    warn('')
                  }}
                >
                  使用邮箱和密码
                </button>
              )}
              {(error || reason) && (
                <div role="alert" className={error ? 'auth-error' : 'auth-note'}>
                  {error || reason}
                </div>
              )}
              <div className="auth-trust">
                <ShieldCheck size={16} />
                可查看账户、创建密钥并导入本机，随时可撤销授权。
              </div>
              <div className="auth-links">
                <External to={PANEL + '/register'}>注册账户</External>
                <External to={DOCS}>查看教程</External>
              </div>
            </div>
          ) : (
            <form onSubmit={submit}>
              <h2>{challenge ? '动态验证码' : '登录 LUX-Code'}</h2>
              <p>
                {challenge ? '请在身份验证器中查看 6 位验证码。' : '使用 LUX-Code 面板的邮箱和密码。'}
              </p>
              {!challenge && (
                <label className="field">
                  邮箱
                  <input
                    required
                    name="email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="请输入注册邮箱"
                    maxLength={254}
                    disabled={busy}
                  />
                </label>
              )}
              <label className="field" key={challenge ? 'otp' : 'password'}>
                {challenge ? '验证码' : '密码'}
                <div className="secret-field">
                  <input
                    required
                    type={challenge || shown ? 'text' : 'password'}
                    name="proof"
                    autoComplete={challenge ? 'one-time-code' : 'current-password'}
                    inputMode={challenge ? 'numeric' : undefined}
                    pattern={challenge ? '[0-9]{6}' : undefined}
                    placeholder={challenge ? '6 位动态验证码' : '请输入账户密码'}
                    maxLength={challenge ? 6 : 512}
                    disabled={busy}
                  />
                  {!challenge && (
                    <button
                      type="button"
                      className="icon"
                      onClick={() => setShown(!shown)}
                      aria-label={shown ? '隐藏密码' : '显示密码'}
                    >
                      {shown ? <EyeOff /> : <Eye />}
                    </button>
                  )}
                </div>
              </label>
              {(error || reason) && (
                <div role="alert" className={error ? 'auth-error' : 'auth-note'}>
                  {error || reason}
                </div>
              )}
              <button className="btn purple full auth-submit" disabled={busy}>
                {busy ? (
                  <>
                    <LoaderCircle className="spin" size={16} />
                    正在验证
                  </>
                ) : challenge ? (
                  '确认登录'
                ) : (
                  '登录'
                )}
                {!busy && <ArrowRight size={16} />}
              </button>
              {challenge ? (
                <button
                  type="button"
                  className="link"
                  disabled={busy}
                  onClick={() => {
                    twoFactor('')
                    warn('')
                  }}
                >
                  返回邮箱登录
                </button>
              ) : (
                <div className="auth-links">
                  <External to={PANEL + '/register'}>注册账户</External>
                  <External to={PANEL + '/forgot-password'}>忘记密码</External>
                </div>
              )}
              <div className="auth-trust">
                <ShieldCheck size={15} />
                连接 www.claudeip.online，关闭后需重新登录。
              </div>
              {!challenge && (
                <button
                  className="link"
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setManual(false)
                    warn('')
                    setShown(false)
                  }}
                >
                  返回 LUX-Code 登录
                </button>
              )}
            </form>
          )}
          <div className="auth-footer">
            <button disabled={busy} onClick={() => setModels(true)}>
              浏览公开模型
            </button>
            <i />
            <button disabled={busy} onClick={demo}>
              体验演示版
            </button>
          </div>
        </section>
      </div>
      {models && <PublicModels close={() => setModels(false)} />}
    </div>
  )
}

const pages = [
  ['工作台', LayoutGrid],
  ['模型与分组', Boxes],
  ['使用统计', ChartNoAxesCombined],
  ['渠道状态', Activity],
  ['帮助中心', BookOpen],
  ['我的订单', Wallet],
] as const
const subtitles = [
  '账户余额和今日用量来自 LUX-Code 面板。',
  '查看当前账户可用的分组与模型。',
  '按北京时间统计近七天的实际扣费和请求。',
  '查看面板最近一次检测的结果。',
  '浏览接入教程和常见问题。',
  '查看本账户的订单状态和支付金额。',
]
function Usage({ session, epoch, retry }: { session: Session; epoch: number; retry: () => void }) {
  const days = lastWeek()
  const data = useData(() => session.read<{ trend: Point[] | null }>(trendURL(days)), epoch)
  const [metric, setMetric] = useState(0)
  const [day, setDay] = useState(6)
  const detail = useData(
    () =>
      session.read<{ models: { model: string; requests: number; actual_cost: number }[] }>(
        'usage/dashboard/models?' +
          new URLSearchParams({
            start_date: days[day],
            end_date: days[day],
            timezone: 'Asia/Shanghai',
          }).toString(),
      ),
    epoch + '-' + days[day],
  )
  if (!data.value) return <Loading error={data.error} retry={retry} />
  const series = days.map(
    (date) =>
      (data.value?.trend || []).find((p) => p.date?.slice(0, 10) === date) || {
        date,
        requests: 0,
        actual_cost: 0,
        total_tokens: 0,
      },
  )
  const values = series.map((p) => (metric ? p.requests : p.actual_cost))
  const max = Math.max(0.000001, ...values)
  const current = series[day]

  const total = values.reduce((n, v) => n + v, 0)
  return (
    <>
      <section className="panel stats">
        <div className="section-head">
          <h2>近七天用量</h2>
          <div className="segments">
            {['消费金额', '请求次数'].map((x, i) => (
              <button key={x} onClick={() => setMetric(i)} className={metric === i ? 'sel' : ''}>
                {x}
              </button>
            ))}
          </div>
        </div>
        <div className="bignum">{metric ? total.toLocaleString() + ' 次' : asMoney(total)}</div>
        <div className="chart">
          {values.map((n, i) => (
            <button key={days[i]} onClick={() => setDay(i)} className={day === i ? 'current' : ''}>
              <small>{metric ? n.toLocaleString() : asMoney(n)}</small>
              <i style={{ height: Math.max(2, (n / max) * 142) }} />
              <span>{days[i].slice(5).replace('-', '/')}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="panel">
        <div className="section-head">
          <h2>{days[day]} 用量</h2>
          <External to={PANEL + '/usage'}>查看使用记录</External>
        </div>
        {Object.entries({
          实际扣费: asMoney(current.actual_cost),
          请求次数: current.requests,
          'Token 用量': current.total_tokens,
        }).map(([k, v]) => (
          <div key={k} className="kv">
            <span>{k}</span>
            <b>{v?.toLocaleString() ?? '—'}</b>
          </div>
        ))}
        {!detail.value ? (
          <Loading error={detail.error} retry={retry} />
        ) : (
          detail.value.models?.map((m, i) => (
            <div className="line" key={i}>
              <span className="grow">{m.model}</span>
              <span className="muted">{m.requests} 次</span>
              <b>{asMoney(m.actual_cost)}</b>
            </div>
          ))
        )}
      </section>
    </>
  )
}
function Models({ session, epoch, retry }: { session: Session; epoch: number; retry: () => void }) {
  const catalog = useData(() => session.read<{ groups: Group[] }>('model-plaza'), epoch)
  const available = useData(() => session.read<Group[]>('groups/available'), epoch)
  const groups = Array.isArray(available.value) ? available.value : undefined
  const list = catalog.value?.groups || []
  const merged = groups
    ? [
        ...groups.map((g) => list.find((a) => a.id === g.id) || g),
        ...list.filter((g) => !groups.some((a) => a.id === g.id)),
      ]
    : list
  return (
    <section className="panel">
      <div className="section-head">
        <h2>{groups ? '可选分组 ' + groups.length + ' 个' : '模型广场'}</h2>
        <External to={PANEL + '/keys'}>管理密钥</External>
      </div>
      {available.error && <Loading error={available.error} retry={retry} />}
      {catalog.error && <Loading error={catalog.error} retry={retry} />}
      {merged.length > 0 || catalog.value ? (
        <Catalog groups={merged} available={groups} />
      ) : (
        !catalog.error && <Loading />
      )}
    </section>
  )
}
function Channels({ session, epoch, retry }: { session: Session; epoch: number; retry: () => void }) {
  const data = useData(() => session.read<{ items: Channel[] }>('channel-monitors'), epoch)
  const items = data.value?.items || []
  const text: Record<string, string> = {
    operational: '正常',
    degraded: '性能下降',
    failed: '不可用',
    error: '检测异常',
  }
  return (
    <div className="panel">
      <div className="section-head">
        <h2>渠道监控</h2>
        <External to={PANEL + '/monitor'}>查看详情</External>
      </div>
      {!data.value ? (
        <Loading error={data.error} retry={retry} />
      ) : !items.length ? (
        <p className="hint">暂无可展示的渠道。</p>
      ) : (
        items.map((c) => (
          <div className="line" key={c.id}>
            <div className="grow">
              <strong>{c.name}</strong>
              <p>
                {c.group_name} · {c.primary_model}
              </p>
            </div>
            <span className="muted">
              {c.primary_latency_ms == null ? '—' : c.primary_latency_ms + ' ms'}
            </span>
            <span className={c.primary_status === 'operational' ? 'green' : 'amber'}>
              {text[c.primary_status] || '暂无数据'}
            </span>
          </div>
        ))
      )}
    </div>
  )
}
type Order = {
  id: number
  out_trade_no: string
  status: string
  order_type: string
  pay_amount: number
  currency?: string
  created_at: string
}
const orderNames: Record<string, string> = {
  PENDING: '待付款',
  PAID: '已付款',
  RECHARGING: '入账中',
  COMPLETED: '已完成',
  EXPIRED: '已过期',
  CANCELLED: '已取消',
  FAILED: '支付失败',
  REFUND_REQUESTED: '申请退款',
  REFUNDING: '退款中',
  REFUND_PENDING: '等待退款',
  PARTIALLY_REFUNDED: '部分退款',
  REFUNDED: '已退款',
  REFUND_FAILED: '退款失败',
}
function Orders({ session, epoch, retry }: { session: Session; epoch: number; retry: () => void }) {
  const [page, setPage] = useState(1)
  const result = useData(
    () =>
      session.read<{ items: Order[]; pages: number; total: number }>(
        'payment/orders/my?page=' + page + '&page_size=10',
      ),
    epoch + '-' + page,
  )
  const data = result.value
  if (!data) return <Loading error={result.error} retry={retry} />
  return (
    <section className="panel">
      <div className="section-head">
        <h2>我的订单 · {data.total}</h2>
        <External to={PANEL + '/orders'}>到面板查看详情</External>
      </div>
      {!data.items?.length ? (
        <p className="hint">当前没有订单。</p>
      ) : (
        data.items.map((order) => (
          <div className="line order" key={order.id}>
            <div className="grow">
              <strong>
                {order.order_type === 'balance' ? '账户充值' : '订阅订单'} · 尾号{' '}
                {order.out_trade_no?.slice(-6) || order.id}
              </strong>
              <p>
                {new Date(order.created_at).toLocaleString('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                  hour12: false,
                })}
                （北京时间）
              </p>
            </div>
            <b>
              {order.currency || ''} {Number(order.pay_amount).toFixed(2)}
            </b>
            <span className={order.status === 'COMPLETED' ? 'green' : 'muted'}>
              {orderNames[order.status] || order.status}
            </span>
          </div>
        ))
      )}
      {data.pages > 1 && (
        <div className="dialog-actions">
          <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            上一页
          </button>
          {page} / {data.pages}
          <button className="btn" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>
            下一页
          </button>
        </div>
      )}
    </section>
  )
}
function AccountHome({ session, logout }: { session: Session; logout: () => void }) {
  const [page, go] = useState(0),
    [epoch, setEpoch] = useState(0),
    [hidden, hide] = useState(false),
    [profile, show] = useState(false)
  const [agent, selectAgent] = useState<(typeof ids)[number]>()
  const [library, showKeys] = useState(false)
  const [initialKey, pickKey] = useState<number>()
  const refresh = () => setEpoch((t) => t + 1)
  const me = useData(
    () =>
      session.read<Profile>('auth/me?timezone=Asia%2FShanghai').then((p) => {
        if (!isProfile(p) || p.id !== session.user.id) throw Error()
        return p
      }),
    epoch,
  )
  const stats = useData(
    () => session.read<Stats>('usage/dashboard/stats?timezone=Asia%2FShanghai'),
    epoch,
  )
  const user = me.value || session.user
  const nickname = user.username || user.email.split('@')[0] || 'LUX-Code'
  const conceal = (n?: number) => (hidden ? '••••' : asMoney(n))
  function pageTo(i: number) {
    go(i)
    document.querySelector('main')?.scrollTo(0, 0)
  }
  return (
    <div className="shell live">
      <aside>
        <div className="brand">
          <img src="./brand.svg" width={33} />
          LUX-Switch
        </div>
        <nav>
          {pages.map(([name, Icon], i) => (
            <button
              key={name}
              className={i === page ? 'active' : ''}
              aria-current={i === page ? 'page' : undefined}
              onClick={() => pageTo(i)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="grow" />
        <button className="service" onClick={logout}>
          <LogOut size={15} />
          退出登录
        </button>
        <button className="profile" onClick={() => show(true)}>
          <div className="avatar">{nickname.slice(0, 1).toUpperCase() || 'L'}</div>
          <div>
            <b>{nickname}</b>
            <small>LUX-Code 账户</small>
          </div>
          <ChevronRight size={14} />
        </button>
      </aside>
      <main>
        <div className="content">
          <header>
            <div>
              <h1>
                {page ? pages[page][0] : '你好，' + nickname}
                {page === 0 && <CloudSun className="sun" size={25} />}
              </h1>
              <p>{subtitles[page]}</p>
            </div>
            <div className="header-actions">
              <button className="textbtn" onClick={refresh}>
                <RefreshCw size={15} />
                刷新
              </button>
              <External style="btn purple" to={PANEL + '/dashboard'}>
                打开控制台
              </External>
            </div>
          </header>
          {page === 0 && (
            <>
              <section className="overview">
                <div className="balance">
                  <div className="stat-title">
                    <Wallet size={16} />
                    账户余额
                    <button aria-label={hidden ? '显示金额' : '隐藏金额'} onClick={() => hide(!hidden)}>
                      {hidden ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                  <div className="numrow">
                    <strong>
                      {me.error
                        ? '—'
                        : conceal(me.value?.balance ?? (epoch === 0 ? session.user.balance : undefined))}
                    </strong>
                    <External to={PANEL + '/purchase'} style="top-up">
                      充值
                    </External>
                  </div>
                </div>
                <div className="stat">
                  <div className="stat-title">今日消费</div>
                  <strong>{conceal(stats.value?.today_actual_cost)}</strong>
                </div>
                <button className="stat clickable" onClick={() => pageTo(2)}>
                  <div className="stat-title">
                    今日请求
                    <ChevronRight size={14} />
                  </div>
                  <strong>
                    {stats.value?.today_requests?.toLocaleString() ?? '—'} <small>次</small>
                  </strong>
                </button>
              </section>
              {(me.error || stats.error) && <Loading error={me.error || stats.error} retry={refresh} />}
              <section className="apps">
                <div className="section-head">
                  <h2>快速接入</h2>
                  <button className="textbtn" onClick={() => showKeys(true)}>
                    <KeyRound size={16} />
                    我的 API 密钥
                  </button>
                </div>
                <div className="cards">
                  {ids.map((k) => (
                    <article key={k}>
                      <div className="tooltop">
                        <Logo id={k} size={40} />
                        <div>
                          <h3>{names[k]}</h3>
                          <p className="client-note">
                            {k === 'claude'
                              ? 'Claude Code + Desktop'
                              : k === 'codex'
                                ? 'CLI 与桌面端共享配置'
                                : '多种接口协议'}
                          </p>
                        </div>
                      </div>
                      <button className="btn purple full" onClick={() => selectAgent(k)}>
                        配置 {names[k]}
                        <ArrowRight size={15} />
                      </button>
                      <External to={DOCS + '/setup/' + docs[k]} style="agent-help">
                        查看教程
                      </External>
                    </article>
                  ))}
                </div>
              </section>
              <section className="projects">
                <div className="section-head">
                  <h2>账户服务</h2>
                  <button className="textbtn" onClick={() => pageTo(1)}>
                    模型与分组
                    <ChevronRight />
                  </button>
                </div>
                <div className="project-list">
                  {[
                    [
                      KeyRound,
                      'API 密钥',
                      stats.value
                        ? stats.value.active_api_keys + ' / ' + stats.value.total_api_keys + ' 已启用'
                        : '密钥管理',
                      'keys',
                    ],
                    [ChartNoAxesCombined, '使用记录', '查看逐笔用量与扣费', 'usage'],
                    [Wallet, '充值与兑换', '使用兑换码', 'redeem'],
                  ].map(([Icon, label, hint, path]: any) =>
                    path === 'keys' ? (
                      <button key={path} className="line click" onClick={() => showKeys(true)}>
                        <Icon />
                        {label}
                        <span className="grow" />
                        <span className="muted">{hint}</span>
                        <ChevronRight />
                      </button>
                    ) : (
                      <a
                        className="line click"
                        key={path}
                        href={PANEL + '/' + path}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icon />
                        {label}
                        <span className="grow" />
                        <span className="muted">{hint}</span>
                        <ArrowUpRight />
                      </a>
                    ),
                  )}
                </div>
              </section>
            </>
          )}
          {page === 1 && <Models session={session} epoch={epoch} retry={refresh} />}
          {page === 2 && <Usage session={session} epoch={epoch} retry={refresh} />}
          {page === 3 && <Channels session={session} epoch={epoch} retry={refresh} />}
          {page === 5 && <Orders session={session} epoch={epoch} retry={refresh} />}
          {page === 4 && (
            <section className="panel">
              <h2>使用指南</h2>
              {[
                ['快速开始', 'quick-start'],
                ['API 密钥与分组', 'guides/core-concepts'],
                ['充值与兑换', 'guides/recharge'],
                ['CC Switch', 'setup/cc-switch'],
                ...ids.map((id) => [names[id], 'setup/' + docs[id]]),
                ['常见问题', 'faq/'],
                ['故障排查', 'faq/troubleshooting'],
                ['联系支持', 'faq/support'],
              ].map(([name, path]) => (
                <External key={path} style="line click" to={DOCS + '/' + path}>
                  <BookOpen />
                  {name}
                  <span className="grow" />
                </External>
              ))}
            </section>
          )}
          <p className="live-foot">
            带 ↗ 的链接在浏览器中打开，可能需要单独登录。桌面端不会自动创建密钥或扣费。
          </p>
        </div>
      </main>
      {library && (
        <KeyLibrary
          close={() => showKeys(false)}
          session={session}
          logout={logout}
          open={(id, key) => {
            showKeys(false)
            pickKey(key)
            selectAgent(id)
          }}
        />
      )}
      {agent && (
        <AgentDialog
          key={agent}
          agent={agent}
          session={session}
          initialKey={initialKey}
          close={() => {
            selectAgent(undefined)
            pickKey(undefined)
          }}
          refresh={refresh}
          logout={logout}
        />
      )}
      {profile && (
        <Dialog title="我的账户" close={() => show(false)}>
          <div className="tool-banner">
            <div className="avatar">{nickname.slice(0, 1).toUpperCase()}</div>
            <div>
              <strong>{nickname}</strong>
              <p>{user.email}</p>
            </div>
          </div>
          <div className="kv">
            <span>并发上限</span>
            <b>{user.concurrency ?? '—'}</b>
          </div>
          <External to={PANEL + '/profile'} style="line click">
            账户设置
            <span className="grow" />
          </External>
          {session.device && (
            <External to={PANEL + '/lux/devices'} style="line click">
              管理授权设备 · {session.device}
              <span className="grow" />
            </External>
          )}
          <button className="btn full" onClick={logout}>
            退出登录
          </button>
        </Dialog>
      )}
    </div>
  )
}

export function AccountApp({ demo }: { demo: () => void }) {
  const [session, enter] = useState<Session | null>(null)
  const [reason, info] = useState('')
  const expire = () => {
    enter(null)
    info('登录已过期，请重新登录。')
  }
  const [restoring, restore] = useState(native)
  useEffect(() => {
    if (!native) return
    let active = true
    resume(expire)
      .then(
        (s) => {
          if (active && s) enter(s)
        },
        (e) => {
          if (active) info(message(e))
        },
      )
      .finally(() => {
        if (active) restore(false)
      })
    return () => {
      active = false
    }
  }, [])
  if (restoring)
    return (
      <div className="auth-page">
        <div className="load-info">
          <LoaderCircle className="spin" size={18} />
          正在恢复登录…
        </div>
      </div>
    )
  function logout() {
    if (!session) return
    enter(null)
    void session.logout().then((ok) => {
      if (!ok) info('本地已退出，服务端注销未确认。')
    })
  }
  return (
    <>
      {session ? (
        <AccountHome session={session} logout={logout} />
      ) : (
        <SignIn
          expire={expire}
          enter={(s) => {
            info('')
            enter(s)
          }}
          reason={reason}
          demo={demo}
        />
      )}
    </>
  )
}
