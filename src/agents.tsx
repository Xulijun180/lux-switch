import { AgentPicker } from './AgentPicker'
import { useEffect, useState, useRef } from 'react'
import { Check, RefreshCw, RotateCcw, Download, LoaderCircle, ShieldCheck } from 'lucide-react'
import { bridge, native } from './oidc'
import { message, type Group, type Session } from './panel'
import { Dialog, Logo, names, ids } from './ui'
import type { ToolId } from './demo'
import './agents.css'

const platformNames: Record<string, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Gemini',
}
type KeyRow = { id: number; name: string; suffix: string; status: string; group_id: number | null }
type State = { path: string; exists: boolean; backup: boolean; desktop?: string }
type Load = { groups: Group[]; keys: KeyRow[]; catalog: Group[] }
type Props = {
  agent: ToolId
  initialKey?: number
  session: Session
  close: () => void
  refresh: () => void
  logout: () => void
}
const desktopModel = (id: string) =>
  /^(?:anthropic\/)?claude-(?:opus|haiku|sonnet|fable)-[a-z0-9_.@+:/-]+$/i.test(id)
function supports(g: Group, agent: ToolId) {
  if (g.claude_code_only) return agent === 'claude'
  if (agent === 'claude')
    return g.platform === 'anthropic' || (g.platform === 'openai' && g.allow_messages_dispatch === true)
  if (agent === 'codex') return ['openai', 'gemini'].includes(g.platform)
  return ['openai', 'anthropic', 'gemini'].includes(g.platform)
}
function reason(k: KeyRow, groups: Group[], agent: ToolId) {
  if (k.status !== 'active')
    return (
      ({ expired: '已过期', quota_exhausted: '额度已用完' } as Record<string, string>)[k.status] ||
      '已停用'
    )
  const g = groups.find((g) => g.id === k.group_id)
  if (!g) return '分组不可用'
  if (!supports(g, agent)) return '协议不匹配'
  return ''
}
function idempotency() {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .slice(0, 43)
}
async function list(session: Session) {
  const rows: KeyRow[] = []
  for (let page = 1; ; page++) {
    const d = await session.read<{ items: KeyRow[]; pages: number }>(
      'agents/keys?page=' + page + '&page_size=100',
    )
    if (!Array.isArray(d.items)) throw Error()
    rows.push(...d.items)
    if (!d.items.length || !d.pages || page >= d.pages) break
  }
  return rows
}
export function AgentDialog({ agent, session, close, refresh, logout, initialKey }: Props) {
  const old = !!session.device && !session.user.agent_keys
  const [data, set] = useState<Load>(),
    [local, status] = useState<State>(),
    [error, warn] = useState(''),
    [busy, wait] = useState(''),
    [notice, tell] = useState('')
  const [create, mode] = useState(false),
    [keyID, choose] = useState(0),
    [groupID, group] = useState(0),
    [name, rename] = useState('LUX-Switch · ' + names[agent]),
    [manual, model] = useState(''),
    [version, format] = useState('auto'),
    [done, finish] = useState(false),
    [restore, confirmRestore] = useState(false)
  const [sync, setSync] = useState(true)
  const requestID = useRef(idempotency())
  const groups = data?.groups || [],
    available = groups.filter((g) => supports(g, agent))
  const keys = data?.keys || [],
    key = keys.find((k) => k.id === keyID)
  const chosen = groups.find((g) => g.id === (create ? groupID : key?.group_id))
  const models = Array.from(
    new Set(
      data?.catalog
        .find((g) => g.id === chosen?.id)
        ?.models?.map((m) => m.name)
        .filter((m) => m && !/(?:image|seedance|embedding|sora|tts|whisper|video)/i.test(m)) || [],
    ),
  )
  const preferred =
    models.find((m) =>
      agent === 'claude' ? desktopModel(m) && /sonnet/i.test(m) : /codex|gpt-5\.5$/i.test(m),
    ) ||
    (agent === 'claude' ? models.find(desktopModel) : undefined) ||
    models[0] ||
    ''
  const selected = manual || preferred
  const claude = agent === 'claude'
  const desktopReady = !!local?.desktop && !chosen?.claude_code_only && desktopModel(selected)
  const syncDesktop = claude && sync && desktopReady
  const incompatible = claude && sync && !desktopReady
  const completedName =
    claude && local?.desktop
      ? 'Claude Code 和 Claude Desktop'
      : agent === 'codex'
        ? 'Codex CLI 和桌面端'
        : names[agent]
  const ready =
    !!chosen &&
    supports(chosen, agent) &&
    (create ? !!name.trim() : !!key && !reason(key, groups, agent))
  async function load() {
    warn('')
    wait('正在读取密钥和分组…')
    try {
      const [keys, groups, plaza, config] = await Promise.all([
        list(session),
        session.read<Group[]>('groups/available'),
        session.read<{ groups: Group[] }>('model-plaza').catch(() => ({ groups: [] })),
        native ? bridge('config-status', { agent }) : undefined,
      ])
      set({ keys, groups, catalog: plaza.groups || [] })
      status(config)
      const pairedGroup = (id: number | null) =>
        agent === 'claude' &&
        !!config?.desktop &&
        groups.some((g) => g.id === id && !g.claude_code_only && supports(g, agent)) &&
        plaza.groups?.some((g) => g.id === id && g.models?.some((m) => desktopModel(m.name)))
      const first = initialKey
        ? keys.find((k) => k.id === initialKey && !reason(k, groups, agent))
        : keys.find((k) => !reason(k, groups, agent) && pairedGroup(k.group_id)) ||
          keys.find((k) => !reason(k, groups, agent))
      choose(first?.id || 0)
      if (initialKey && !first) warn('所选密钥已不可用，请重新选择。')
      mode(initialKey === 0 || (!first && !initialKey))
      group(groups.find((g) => pairedGroup(g.id))?.id || groups.find((g) => supports(g, agent))?.id || 0)
      model('')
    } catch (e) {
      warn(message(e))
    } finally {
      wait('')
    }
  }
  useEffect(() => {
    if (!old) void load()
  }, [])
  async function apply(importNow: boolean) {
    if (!ready || !chosen || !data || busy || (importNow && incompatible)) return
    warn('')
    tell('')
    let row = key
    try {
      if (create) {
        wait('正在创建密钥…')
        row = await session.read<KeyRow>('agents/keys', {
          Name: name.trim(),
          GroupID: chosen.id,
          RequestID: requestID.current,
        })
        if (!row?.id) throw Error()
        requestID.current = idempotency()
        set({ ...data, keys: [row, ...keys.filter((k) => k.id !== row!.id)] })
        choose(row.id)
        mode(false)
        refresh()
        tell('密钥已创建。' + (importNow ? '如果写入失败，可以直接重试导入。' : '已选中新密钥。'))
      }
      if (!importNow || !row || !native) return
      wait('正在备份并写入…')
      const result = await session.read<{
        same: boolean
        path: string
        backup: boolean
        desktop?: string
      }>('agents/import', {
        Agent: agent,
        ID: row.id,
        GroupID: chosen.id,
        Model: selected,
        Version: version,
        Desktop: syncDesktop,
      })
      if (!result?.path) throw Error()
      status({ path: result.path, backup: result.backup, exists: true, desktop: result.desktop })
      tell(result.same ? '本机已使用这份配置。' : '已写入本机个人配置。')
      finish(true)
    } catch (e) {
      warn(message(e))
    } finally {
      wait('')
    }
  }
  async function undo() {
    wait('正在恢复…')
    warn('')
    tell('')
    try {
      const res = await bridge('config-restore', { agent })
      if (res.changed) {
        warn('配置在导入后被修改过，已保留现有文件和备份。')
        return
      }
      if (!res.restored) throw Error()
      status(await bridge('config-status', { agent }))
      finish(false)
      tell('已恢复导入前的配置。账户中的密钥仍然保留。')
    } catch {
      warn('恢复失败，请检查文件权限和备份是否可用。')
    } finally {
      wait('')
      confirmRestore(false)
    }
  }
  return (
    <Dialog title={'配置 ' + names[agent]} close={close} lock={!!busy}>
      <div className="agent-form">
        {old ? (
          <>
            <p>当前登录仅支持查看账户。请退出后使用新版重新登录一次，即可在软件里管理和导入密钥。</p>
            <button onClick={logout} className="btn purple full">
              退出并重新登录
            </button>
          </>
        ) : (
          <>
            {restore ? (
              <>
                <p>
                  将一起恢复上次导入改动的所有配置文件。如当时没有配置文件，将移除本次新建的文件。不会删除账号中的
                  Key。
                </p>
                <code>{local?.path}</code>
                <div className="dialog-actions">
                  <button className="btn" disabled={!!busy} onClick={() => confirmRestore(false)}>
                    取消
                  </button>
                  <button className="btn purple" disabled={!!busy} onClick={undo}>
                    确认恢复
                  </button>
                </div>
              </>
            ) : done ? (
              <>
                <div className="agent-success">
                  <Logo id={agent} />
                  <div>
                    <h3>{completedName} 配置完成</h3>
                    <p>
                      {key?.name} · {selected}
                    </p>
                  </div>
                </div>
                <p>
                  {notice} 请完全退出并重新打开 {completedName}。
                  {agent === 'opencode' ? '在模型列表中选择 LUX-Code。' : ''} 暂未调用模型或产生费用。
                </p>
                <code>{local?.path}</code>
                {claude && local?.desktop && <code>{local.desktop}</code>}
                <button className="btn purple full" onClick={close}>
                  <Check size={16} />
                  完成
                </button>
              </>
            ) : data ? (
              <>
                <div className="agent-tabs">
                  {['已有 Key · ' + keys.length, '新建 Key'].map((t, i) => (
                    <button
                      key={i}
                      disabled={!!busy}
                      aria-pressed={create === !!i}
                      onClick={() => {
                        mode(!!i)
                        model('')
                        warn('')
                        tell('')
                      }}
                    >
                      {t}
                    </button>
                  ))}
                  <button aria-label="刷新密钥" disabled={!!busy} onClick={() => void load()}>
                    <RefreshCw size={15} />
                  </button>
                </div>
                <fieldset disabled={!!busy}>
                  {create ? (
                    <>
                      <AgentPicker
                        kind="group"
                        rows={available.map((g) => ({
                          id: g.id,
                          name: g.name,
                          detail: platformNames[g.platform] ?? g.platform,
                          badge: '×' + (g.user_rate_multiplier ?? g.rate_multiplier),
                        }))}
                        value={groupID}
                        onChange={(id) => {
                          group(id)
                          model('')
                          warn('')
                          tell('')
                          requestID.current = idempotency()
                        }}
                      />
                      <label>
                        密钥名称
                        <input
                          value={name}
                          maxLength={64}
                          onChange={(e) => {
                            rename(e.target.value)
                            requestID.current = idempotency()
                          }}
                        />
                      </label>
                      <p>使用面板默认额度和有效期。之后可在面板设置限额。</p>
                    </>
                  ) : (
                    <>
                      <AgentPicker
                        kind="key"
                        rows={keys.map((k) => ({
                          id: k.id,
                          name: k.name,
                          detail: k.suffix,
                          badge: groups.find((g) => g.id === k.group_id)?.name || '无分组',
                          reason: reason(k, groups, agent),
                        }))}
                        value={keyID}
                        onChange={(id) => {
                          choose(id)
                          model('')
                          warn('')
                          tell('')
                        }}
                      />
                      {!keyID && <p>没有匹配的密钥，可切换到「新建 Key」选择分组。</p>}
                    </>
                  )}
                  {chosen &&
                    (models.length ? (
                      <AgentPicker
                        kind="model"
                        rows={models.map((m) => ({ id: m, name: m }))}
                        value={selected}
                        onChange={(id) => model(id)}
                      />
                    ) : (
                      <label>
                        默认模型
                        <input
                          value={manual}
                          placeholder="填写此分组支持的模型 ID"
                          onChange={(e) => model(e.target.value.trim())}
                        />
                      </label>
                    ))}
                  {native && claude && (
                    <div className="pair-option">
                      <label>
                        <input
                          type="checkbox"
                          checked={sync}
                          onChange={(e) => setSync(e.target.checked)}
                        />
                        同时配置 Claude Desktop
                      </label>
                      <p>
                        {!sync
                          ? '仅修改 Claude Code，保留现有桌面端设置。'
                          : !local?.desktop
                            ? '无法访问桌面端配置目录。取消勾选可仅配置 Claude Code。'
                            : chosen?.claude_code_only
                              ? '此分组仅支持 Claude Code。请选择其他分组或取消勾选。'
                              : !desktopModel(selected)
                                ? '桌面端直连需要 Claude 系列模型。请更换模型或取消勾选。'
                                : '两个客户端使用同一个 Key。桌面端将切换到 LUX-Switch 网关配置。'}
                      </p>
                    </div>
                  )}
                  {agent === 'opencode' && (
                    <AgentPicker
                      kind="format"
                      rows={[
                        { id: 'auto', name: '自动识别已有配置，新安装使用 V2' },
                        { id: 'v1', name: 'OpenCode V1' },
                        { id: 'v2', name: 'OpenCode V2' },
                      ]}
                      value={version}
                      onChange={(id) => format(id)}
                    />
                  )}
                </fieldset>
                {native ? (
                  <div className="agent-info">
                    <b>
                      <ShieldCheck size={15} />
                      {agent === 'codex'
                        ? 'Codex CLI 和桌面端共用此配置'
                        : syncDesktop
                          ? '一起备份并写入两端配置'
                          : local?.exists
                            ? '备份并合并个人配置'
                            : '创建个人配置'}
                    </b>
                    <code>{local?.path}</code>
                    {syncDesktop && <code>{local?.desktop}</code>}
                    <p>密钥将明文保存在上述配置中。导入会切换默认模型，退出登录不会移除配置。</p>
                  </div>
                ) : (
                  <p className="agent-info">
                    浏览器可查看和创建 Key。写入本机配置请使用 Windows 版 LUX-Switch。
                  </p>
                )}
                {notice && <p role="status">{notice}</p>}
                <div className="agent-actions">
                  {create && (
                    <button
                      className="btn"
                      disabled={!ready || !!busy}
                      onClick={() => void apply(false)}
                    >
                      {native ? '仅创建' : '创建 Key'}
                    </button>
                  )}
                  {native && (
                    <button
                      className="btn purple"
                      disabled={!ready || !!busy || !selected || !local || incompatible}
                      onClick={() => void apply(true)}
                    >
                      <Download size={16} />
                      {create ? '创建并导入' : '一键导入'}
                    </button>
                  )}
                </div>
              </>
            ) : null}
            {busy && (
              <p className="agent-progress" role="status">
                <LoaderCircle size={15} className="spin" />
                {busy}
              </p>
            )}
            {error && (
              <div className="auth-error" role="alert">
                {error}{' '}
                {!data && (
                  <button className="link" onClick={load}>
                    重试
                  </button>
                )}
              </div>
            )}
            {local?.backup && !restore && (
              <button className="link agent-undo" disabled={!!busy} onClick={() => confirmRestore(true)}>
                <RotateCcw size={14} />
                恢复上次配置
              </button>
            )}
          </>
        )}
      </div>
    </Dialog>
  )
}

export function KeyLibrary({
  session,
  close,
  open,
  logout,
}: {
  session: Session
  close: () => void
  logout: () => void
  open: (agent: ToolId, key: number) => void
}) {
  const [data, set] = useState<{ keys: KeyRow[]; groups: Group[] }>()
  const [error, warn] = useState('')
  const old = !!session.device && !session.user.agent_keys
  useEffect(() => {
    if (old) return
    Promise.all([list(session), session.read<Group[]>('groups/available')]).then(
      ([keys, groups]) => set({ keys, groups }),
      (e) => warn(message(e)),
    )
  }, [])
  return (
    <Dialog title="我的 API 密钥" close={close} wide>
      {old ? (
        <div className="agent-form">
          <p>旧会话为只读权限，请退出后重新登录。</p>
          <button className="btn purple" onClick={logout}>
            退出并重新登录
          </button>
        </div>
      ) : (
        <>
          <div className="key-actions">
            <b>新建 Key</b>
            {ids.map((id) => (
              <button key={id} className="btn soft" onClick={() => open(id, 0)}>
                <Logo id={id} size={16} />
                {names[id]}
              </button>
            ))}
          </div>
          {error && <p className="auth-error">{error}</p>}
          {!data && !error && <div className="load-info">正在读取密钥…</div>}
          {data && !data.keys.length && (
            <p className="load-info">还没有密钥。选择上方工具，再选择分组即可创建。</p>
          )}
          {data?.keys.map((k) => {
            const tools = ids.filter((id) => !reason(k, data.groups, id))
            const group = data.groups.find((g) => g.id === k.group_id)
            return (
              <div className="key-entry" key={k.id}>
                <div>
                  <b>{k.name}</b> <small>{k.suffix}</small>
                  <p>
                    {group?.name || '无可用分组'} ·{' '}
                    {tools.length ? '可用' : reason(k, data.groups, 'codex')}
                  </p>
                </div>
                <div>
                  {tools.map((id) => (
                    <button className="btn" key={id} onClick={() => open(id, k.id)}>
                      <Logo id={id} size={16} />
                      {names[id]}
                    </button>
                  ))}
                </div>
              </div>
            )
          })}
          <p className="key-hint">
            选择密钥右侧的工具即可配置。
            <a href="https://www.claudeip.online/keys" target="_blank" rel="noreferrer">
              在面板管理限额与有效期 ↗
            </a>
          </p>
        </>
      )}
    </Dialog>
  )
}
