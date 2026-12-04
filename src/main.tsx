import { DOCS } from './panel'
import React, { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { AccountApp } from './account'
import './account.css'
import {
  LayoutGrid,
  Boxes,
  FolderClosed,
  ChartNoAxesCombined,
  Settings,
  BookOpen,
  Plus,
  ArrowRight,
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  Ellipsis,
  Play,
  Wallet,
  Eye,
  EyeOff,
  RotateCcw,
  LogOut,
  History,
  ScanLine,
  TriangleAlert,
  Pencil,
  Trash2,
  Check,
  Search,
  Activity,
  ShieldCheck,
  Monitor,
  CloudSun,
  Layers3,
  RefreshCw,
  Info,
  FolderOpen,
} from 'lucide-react'
import {
  initialState,
  loadState,
  saveState,
  applySetup,
  restoreBackup,
  simulateIssue,
  addProject,
  openProject,
  renameProject,
  removeProject,
} from './demo'
import type { ToolId, DemoState } from './demo'
import {
  ids,
  names,
  docs,
  labels,
  actions,
  BtnIcons,
  Status,
  Logo,
  Dialog,
  Setup,
  ChooseProject,
  Launch,
  Diagnostic,
  InfoBox,
  ProjectDialog,
} from './ui'
import type { Project } from './ui'
import './style.css'

const nav = [
  ['工作台', LayoutGrid],
  ['应用管理', Boxes],
  ['我的项目', FolderClosed],
  ['使用统计', ChartNoAxesCombined],
  ['帮助中心', BookOpen],
  ['设置', Settings],
] as const
type Page = (typeof nav)[number][0]
type Modal =
  | 'setup'
  | 'choose'
  | 'launch'
  | 'add'
  | 'rename'
  | 'delete'
  | 'inspect'
  | 'diagnose'
  | 'restore'
  | 'reset'
  | 'account'
  | 'demo'
  | 'logout'
  | 'balance'
  | 'service'
  | 'auth'
  | 'issue'
  | null
const dates = ['11/28', '11/29', '11/30', '12/01', '12/02', '12/03', '12/04']
const spend = [1.52, 2.87, 1.14, 3.06, 2.17, 3.85, 1.26]
const counts = [42, 68, 30, 79, 56, 94, 32]
const about = [
  '你的 AI 编程工具已集中在这里',
  '安装、配置和诊断你的编程工具',
  '选择一个项目，继续上次的工作',
  '按日期查看模拟用量与费用',
  '从安装到第一次启动',
  '管理演示偏好与本地数据',
]
function Toggle({ value, change, label }: { value: boolean; change: () => void; label: string }) {
  return (
    <button
      className={'switch ' + (value ? 'on' : '')}
      aria-label={label}
      role="switch"
      aria-checked={value}
      onClick={change}
    >
      <i />
    </button>
  )
}
function Usage() {
  const [metric, setMetric] = useState(0)
  const [day, setDay] = useState(6)
  const data = metric ? counts : spend
  return (
    <>
      <div className="panel stats">
        <div className="section-head">
          <h2>近七天用量</h2>
          <div className="segments">
            {['消费金额', '请求次数'].map((n, i) => (
              <button key={n} className={i === metric ? 'sel' : ''} onClick={() => setMetric(i)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="bignum">
          {metric
            ? data.reduce((a, b) => a + b, 0) + ' 次'
            : '$' + data.reduce((a, b) => a + b, 0).toFixed(2)}
        </div>
        <div className="chart">
          {data.map((v, i) => (
            <button key={i} onClick={() => setDay(i)} className={day === i ? 'current' : ''}>
              <small>{metric ? v : '$' + v.toFixed(2)}</small>
              <i style={{ height: (v / Math.max(...data)) * 142 }} />
              <span>{dates[i]}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="panel split">
        <h2>{dates[day]} · 应用明细</h2>
        {ids.map((id, i) => (
          <div className="line" key={id}>
            <Logo id={id} size={24} />
            <strong>{names[id]}</strong>
            <span className="grow" />
            <span className="muted">
              {i === 0
                ? Math.round(counts[day] * 0.7)
                : i === 1
                  ? counts[day] - Math.round(counts[day] * 0.7)
                  : 0}{' '}
              次
            </span>
            <b className="cost">
              $
              {(i === 0
                ? Math.round(spend[day] * 70) / 100
                : i === 1
                  ? spend[day] - Math.round(spend[day] * 70) / 100
                  : 0
              ).toFixed(2)}
            </b>
          </div>
        ))}
      </div>
    </>
  )
}
function Demo({ leave }: { leave: () => void }) {
  const [s, set] = useState<DemoState>(loadState)
  const [page, goPage] = useState<Page>('工作台')
  const [modal, show] = useState<Modal>(null)
  const [id, pick] = useState<ToolId>('claude')
  const [project, select] = useState<Project | undefined>()
  const [query, search] = useState('')
  const [notice, notify] = useState('')
  const [hidden, hide] = useState(false)
  const [pending, setPending] = useState(false)
  const home = page === '工作台'
  const tool = s.tools[id]
  const headerIndex = nav.findIndex(([n]) => page === n)
  useEffect(() => {
    saveState(s)
  }, [s])
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(''), 2400)
      return () => clearTimeout(t)
    }
  }, [notice])
  const go = (n: Page) => {
    goPage(n)
    show(null)
    search('')
    document.querySelector('main')?.scrollTo(0, 0)
  }
  const close = () => show(null)
  const showTool = (k: ToolId, m: Modal) => {
    pick(k)
    show(m)
  }
  const create = (k: ToolId) => {
    pick(k)
    select(undefined)
    show('add')
  }
  const start = (k: ToolId, p?: Project, state = s) => {
    pick(k)
    select(p)
    setPending(!!p)
    if (state.tools[k] !== 'ready') {
      show('setup')
      return
    }
    if (!p) {
      show('choose')
      return
    }
    const opened = openProject(state, p.id)
    set({ ...opened, projects: opened.projects.map((x) => (x.id === p.id ? { ...x, tool: k } : x)) })
    show('launch')
  }
  const commit = (n: string, k: ToolId) => {
    if (modal === 'rename' && project) {
      const next = renameProject(s, project.id, n)
      set(next)
      close()
      notify('已保存项目名称')
      return
    }
    const next = addProject(s, n, k)
    if (next === s) {
      notify('请检查项目名称')
      return
    }
    set(next)
    search('')
    start(k, next.projects[0], next)
  }
  const finish = () => {
    const next = applySetup(s, id)
    set(next)
    if (pending && project) start(id, project, next)
    else if (s.launchAfter) start(id, undefined, next)
    else {
      close()
      notify(names[id] + ' 已就绪')
    }
  }
  const rows = s.projects
    .filter(
      (p) =>
        p.name.toLowerCase().includes(query.toLowerCase().trim()) ||
        names[p.tool].toLowerCase().includes(query.toLowerCase().trim()),
    )
    .slice(0, home ? 3 : undefined)
  const accounts = (
    <>
      <button className="line click" onClick={() => show('balance')}>
        <Wallet />
        账户余额
        <span className="grow" />
        <b>{hidden ? '••••' : '$' + s.balance.toFixed(2)}</b>
        <ChevronRight />
      </button>
      <button className="line click red" onClick={() => show('logout')}>
        <LogOut />
        退出演示账户
      </button>
    </>
  )
  const auth = (
    <Dialog title="授权 LUX-Switch" close={close}>
      <div className="tool-banner">
        <div className="avatar">Y</div>
        <div>
          <strong>Yutao</strong>
          <p>LUX-Code 演示账户</p>
        </div>
      </div>
      <p className="body">
        体验自动匹配分组、配置应用和查看用量的流程。这里使用示例数据，无需输入密码或 API 密钥。
      </p>
      <button
        className="btn purple full"
        onClick={() => {
          set({ ...s, signedIn: true })
          go('工作台')
        }}
      >
        确认演示授权
        <ArrowRight size={17} />
      </button>
    </Dialog>
  )
  if (!s.signedIn)
    return (
      <div className="login">
        <div className="login-card">
          <img src="./brand.svg" width="54" />
          <h1>LUX-Switch</h1>
          <p>安装、配置、启动，一处完成。</p>
          <img className="login-art" src="./stack.svg" />
          <button className="btn purple full" onClick={() => show('auth')}>
            进入演示账户
            <ArrowRight size={17} />
          </button>
          <small>本地演示 · 不会连接真实账户</small>
          <button className="textbtn" onClick={leave}>
            返回真实登录
          </button>
        </div>
        {modal === 'auth' && auth}
      </div>
    )
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <img src="./brand.svg" width="33" height="33" />
          LUX-Switch
        </div>
        <nav>
          {nav.map(([name, Icon], i) => (
            <React.Fragment key={name}>
              {i === 4 && <div className="rule" />}
              <button
                onClick={() => go(name)}
                className={name === page ? 'active' : ''}
                aria-current={name === page ? 'page' : undefined}
              >
                <Icon />
                {name}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="grow" />
        <button className="service" onClick={() => show('service')}>
          <i />
          服务正常
          <ChevronRight size={14} />
        </button>
        <button className="profile" onClick={() => show('account')}>
          <div className="avatar">Y</div>
          <div>
            <b>Yutao</b>
            <small>演示账户</small>
          </div>
          <ChevronDown size={16} />
        </button>
      </aside>
      <main>
        <div className="content">
          <header>
            <div>
              <h1>
                {home ? '你好，Yutao' : page}
                {home && <CloudSun className="sun" size={26} />}
              </h1>
              <p>{about[headerIndex]}</p>
            </div>
            <div className="header-actions">
              <button className="textbtn" onClick={leave}>
                返回真实登录
              </button>
              <button className="demo-tag" onClick={() => show('demo')}>
                <Info size={14} />
                演示模式
              </button>
              {(home || page === '我的项目') && (
                <button className="btn purple" onClick={() => create('claude')}>
                  <Plus size={17} />
                  新建项目
                </button>
              )}
            </div>
          </header>
          {home && (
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
                    {hidden ? (
                      '••••'
                    ) : (
                      <>
                        <em>$</em>
                        {s.balance.toFixed(2)}
                      </>
                    )}
                  </strong>
                  <button onClick={() => show('balance')}>
                    充值
                    <ArrowUpRight size={14} />
                  </button>
                </div>
              </div>
              <div className="stat">
                <div className="stat-title">今日消费</div>
                <strong>{hidden ? '••••' : '$' + s.usage.toFixed(2)}</strong>
              </div>
              <button className="stat clickable" onClick={() => go('使用统计')}>
                <div className="stat-title">
                  今日请求 <ChevronRight size={13} />
                </div>
                <strong>
                  32 <small>次</small>
                </strong>
              </button>
            </section>
          )}
          {(home || page === '应用管理') && (
            <section className="apps">
              <div className="section-head">
                <h2>
                  {home ? '我的应用' : '全部应用'}
                  <small>{ids.length}</small>
                </h2>
                {home ? (
                  <button className="textbtn" onClick={() => go('应用管理')}>
                    管理应用 <ChevronRight />
                  </button>
                ) : (
                  <button className="textbtn" onClick={() => show('demo')}>
                    <Info />
                    演示说明
                  </button>
                )}
              </div>
              <div className="cards">
                {ids.map((k) => {
                  const status = s.tools[k],
                    Icon = BtnIcons[status]
                  return (
                    <article key={k}>
                      <div className="tooltop">
                        <Logo id={k} size={43} />
                        <div>
                          <h3>{names[k]}</h3>
                          <Status value={status} />
                        </div>
                        <button
                          className="icon more"
                          aria-label={names[k] + ' 更多操作'}
                          onClick={() => showTool(k, 'inspect')}
                        >
                          <Ellipsis />
                        </button>
                      </div>
                      {!home && (
                        <div className="extra">
                          <div className="kv">
                            <span>配置备份</span>
                            <b>{s.backups[k].length ? '可恢复' : '暂无'}</b>
                          </div>
                          <div className="kv">
                            <span>接入方式</span>
                            <b>直接连接</b>
                          </div>
                        </div>
                      )}
                      <button
                        className={
                          'btn full ' +
                          (status === 'unconfigured' || status === 'issue'
                            ? 'purple'
                            : status === 'ready'
                              ? 'soft'
                              : '')
                        }
                        onClick={() => start(k)}
                      >
                        <Icon size={16} />
                        {actions[status]}
                      </button>
                      {!home && (
                        <div className="app-links">
                          <button onClick={() => showTool(k, 'diagnose')}>环境诊断</button>
                          <button onClick={() => showTool(k, 'inspect')}>管理配置</button>
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            </section>
          )}
          {(home || page === '我的项目') && (
            <section className="projects">
              <div className="section-head">
                <h2>
                  {home ? '最近项目' : '全部项目'}
                  {!home && <small>{s.projects.length}</small>}
                </h2>
                {home ? (
                  <button className="textbtn" onClick={() => go('我的项目')}>
                    查看全部 <ChevronRight />
                  </button>
                ) : (
                  <label className="search">
                    <Search size={15} />
                    <input
                      placeholder="搜索项目或工具"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  </label>
                )}
              </div>
              <div className="project-list">
                {rows.map((p, i) => (
                  <div className="project-row" key={p.id}>
                    <button className="project-name" onClick={() => start(p.tool, p)}>
                      <span className={'folder f' + (i % 3)}>
                        <FolderClosed />
                      </span>
                      <b>{p.name}</b>
                    </button>
                    <div className="project-tool">
                      <Logo id={p.tool} size={18} />
                      {names[p.tool]}
                    </div>
                    <span className="time">{p.lastUsed}</span>
                    <div className="row-action">
                      {!home && (
                        <>
                          <button
                            className="icon"
                            title="重命名"
                            aria-label={'重命名 ' + p.name}
                            onClick={() => {
                              select(p)
                              show('rename')
                            }}
                          >
                            <Pencil />
                          </button>
                          <button
                            className="icon"
                            title="移除"
                            aria-label={'移除 ' + p.name}
                            onClick={() => {
                              select(p)
                              show('delete')
                            }}
                          >
                            <Trash2 />
                          </button>
                        </>
                      )}
                      <button className="open" onClick={() => start(p.tool, p)}>
                        打开 <ArrowUpRight size={15} />
                      </button>
                    </div>
                  </div>
                ))}
                {rows.length === 0 && (
                  <div className="empty">
                    <FolderOpen />
                    {query ? '没有匹配的项目' : '还没有项目，点击「新建项目」开始。'}
                  </div>
                )}
              </div>
            </section>
          )}
          {page === '使用统计' && <Usage />}
          {page === '帮助中心' && (
            <>
              <div className="panel">
                <h2>使用指南</h2>
                {[
                  ...ids.map((k) => [names[k] + ' 接入教程', 'setup/' + docs[k]]),
                  ['常见问题', 'faq/'],
                  ['故障排查', 'faq/troubleshooting'],
                  ['联系支持', 'faq/support'],
                ].map(([title, path]) => (
                  <a
                    className="line click"
                    key={path}
                    href={DOCS + '/' + path}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <BookOpen />
                    {title}
                    <span className="grow" />
                    <ArrowUpRight />
                  </a>
                ))}
              </div>
              <InfoBox>教程将在默认浏览器中打开。演示中的安装、修复和项目启动均在本地模拟。</InfoBox>
            </>
          )}
          {page === '设置' && (
            <>
              <div className="panel">
                <h2>应用偏好</h2>
                <div className="line">
                  <ShieldCheck />
                  <div className="grow">
                    自动备份配置<p>在模拟修改前保留一份可恢复的配置。</p>
                  </div>
                  <Toggle
                    label="自动备份配置"
                    value={s.autoBackup}
                    change={() => set({ ...s, autoBackup: !s.autoBackup })}
                  />
                </div>
                <div className="line">
                  <Play />
                  <div className="grow">
                    配置后打开项目选择器<p>完成配置后，直接选择想要启动的项目。</p>
                  </div>
                  <Toggle
                    label="配置后打开项目选择器"
                    value={s.launchAfter}
                    change={() => set({ ...s, launchAfter: !s.launchAfter })}
                  />
                </div>
              </div>
              <div className="panel">
                <h2>演示管理</h2>
                <button className="line click" onClick={() => show('issue')}>
                  <TriangleAlert />
                  模拟配置冲突
                  <span className="grow" />
                  <ChevronRight />
                </button>
                <button className="line click" onClick={() => show('reset')}>
                  <RotateCcw />
                  重置演示数据
                  <span className="grow" />
                  <ChevronRight />
                </button>
                {accounts}
              </div>
              <p className="hint">LUX-Switch 0.2.0 · 本地演示版</p>
            </>
          )}
        </div>
      </main>
      {modal === 'setup' && (
        <Setup
          id={id}
          status={tool}
          autoBackup={s.autoBackup}
          launchAfter={s.launchAfter || pending}
          close={close}
          finish={finish}
        />
      )}
      {modal === 'choose' && (
        <ChooseProject
          id={id}
          projects={s.projects}
          open={(p) => start(id, p)}
          create={() => create(id)}
          close={close}
        />
      )}
      {modal === 'launch' && project && <Launch id={id} project={project} close={() => go('工作台')} />}
      {(modal === 'add' || modal === 'rename') && (
        <ProjectDialog
          state={s}
          original={modal === 'rename' ? project : undefined}
          initial={id}
          save={commit}
          close={close}
        />
      )}
      {modal === 'diagnose' && <Diagnostic id={id} status={tool} fix={() => start(id)} close={close} />}
      {modal === 'inspect' && (
        <Dialog title={names[id] + ' · 管理配置'} close={close}>
          <div className="tool-banner">
            <Logo id={id} />
            <div>
              <strong>{names[id]}</strong>
              <Status value={tool} />
            </div>
          </div>
          <button className="line click" onClick={() => show('diagnose')}>
            <ScanLine />
            环境诊断
            <span className="grow" />
            <ChevronRight />
          </button>
          <button
            className="line click"
            disabled={!s.backups[id].length}
            onClick={() => show('restore')}
          >
            <History />
            恢复上次配置
            <span className="grow" />
            {s.backups[id].length ? '可恢复' : '暂无备份'}
            <ChevronRight />
          </button>
          <a className="line click" href={DOCS + '/setup/' + docs[id]} target="_blank" rel="noreferrer">
            <BookOpen />
            查看使用教程
            <span className="grow" />
            <ArrowUpRight />
          </a>
          <button className="btn purple full" onClick={() => start(id)}>
            {actions[tool]}
          </button>
        </Dialog>
      )}
      {modal === 'account' && (
        <Dialog title="我的账户" close={close}>
          <div className="tool-banner">
            <div className="avatar">Y</div>
            <div>
              <strong>Yutao</strong>
              <p>LUX-Code 演示账户</p>
            </div>
          </div>
          {accounts}
        </Dialog>
      )}
      {modal === 'service' && (
        <Dialog title="服务状态" close={close}>
          <div className="line">
            <Activity className="green" />
            亚太优化精品线路
            <span className="grow" />
            <span className="green">运行正常</span>
          </div>
          <InfoBox>这里展示模拟的线路状态。实际服务情况请登录面板查看。</InfoBox>
          <a
            className="btn full"
            href="https://www.claudeip.online/monitor"
            target="_blank"
            rel="noreferrer"
          >
            打开渠道状态
            <ArrowUpRight size={15} />
          </a>
        </Dialog>
      )}
      {modal === 'balance' && (
        <Dialog title="账户余额" close={close}>
          <div className="bignum">${s.balance.toFixed(2)}</div>
          <p className="body">这里显示演示余额。可前往文档了解充值和兑换方式，演示版不会发起付款。</p>
          <a
            href={DOCS + '/guides/recharge'}
            target="_blank"
            rel="noreferrer"
            className="btn full purple"
          >
            查看充值说明
            <ArrowUpRight size={16} />
          </a>
        </Dialog>
      )}
      {modal === 'demo' && (
        <Dialog title="体验 LUX-Switch" close={close}>
          <p className="body">
            这是一个本地交互演示。账户、用量、工具状态和项目都是模拟数据，设置会保存在本机。
          </p>
          <div className="line">
            <Monitor />
            选择 Codex，体验一键配置
          </div>
          <div className="line">
            <Layers3 />
            选择 OpenCode，体验安装流程
          </div>
          <div className="line">
            <RefreshCw />
            在设置中模拟故障、修复或重置
          </div>
          <button className="btn full purple" onClick={close}>
            知道了
          </button>
        </Dialog>
      )}
      {modal === 'issue' && (
        <Dialog title="模拟配置冲突" close={close}>
          <p className="body">选择已就绪的应用，模拟分组不匹配并体验一键修复。</p>
          {ids.map((k) => (
            <button
              key={k}
              className="line click"
              disabled={s.tools[k] !== 'ready'}
              onClick={() => {
                set(simulateIssue(s, k))
                showTool(k, 'diagnose')
              }}
            >
              <Logo id={k} size={24} />
              {names[k]}
              <span className="grow" />
              <Status value={s.tools[k]} />
            </button>
          ))}
          {!ids.some((k) => s.tools[k] === 'ready') && (
            <button className="btn purple full" onClick={() => go('应用管理')}>
              先配置应用
            </button>
          )}
        </Dialog>
      )}
      {(modal === 'delete' || modal === 'restore' || modal === 'reset' || modal === 'logout') && (
        <Dialog
          close={close}
          title={
            {
              delete: '移除项目',
              restore: '恢复上次配置',
              reset: '重置演示数据',
              logout: '退出演示账户',
            }[modal]
          }
        >
          <p className="body">
            {
              {
                delete: '将「' + project?.name + '」从演示项目中移除？不会删除电脑上的文件。',
                restore:
                  '将 ' +
                  names[id] +
                  ' 恢复至上次备份的状态「' +
                  (labels[s.backups[id].at(-1)!] || '') +
                  '」。',
                reset: '工具、项目和偏好将恢复为初始示例，自己添加的演示项目会被清除。',
                logout: '本地演示数据将保留。重新登录即可继续体验。',
              }[modal]
            }
          </p>
          <div className="dialog-actions">
            <button className="btn" onClick={close}>
              取消
            </button>
            <button
              className="btn purple"
              onClick={() => {
                if (modal === 'delete' && project) set(removeProject(s, project.id))
                if (modal === 'restore') set(restoreBackup(s, id))
                if (modal === 'reset') {
                  set(initialState())
                  hide(false)
                  go('工作台')
                }
                if (modal === 'logout') set({ ...s, signedIn: false })
                close()
                if (modal !== 'logout')
                  notify(
                    { delete: '项目已移除', restore: '已恢复上次配置', reset: '已重置演示数据' }[modal],
                  )
              }}
            >
              {{ delete: '确认移除', restore: '确认恢复', reset: '重置', logout: '退出登录' }[modal]}
            </button>
          </div>
        </Dialog>
      )}
      {notice && (
        <div role="status" className="toast">
          <Check size={17} />
          {notice}
        </div>
      )}
    </div>
  )
}
function Root() {
  const [demo, setDemo] = useState(location.hash === '#demo')
  useEffect(() => {
    const sync = () => setDemo(location.hash === '#demo')
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  function mode(next: boolean) {
    history.replaceState(null, '', next ? '#demo' : location.pathname)
    setDemo(next)
  }
  return demo ? <Demo leave={() => mode(false)} /> : <AccountApp demo={() => mode(true)} />
}
createRoot(document.getElementById('root')!).render(<Root />)
