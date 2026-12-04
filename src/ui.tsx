import { DOCS } from './panel'
import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronRight,
  X,
  Check,
  CircleCheck,
  CircleAlert,
  LoaderCircle,
  FolderOpen,
  Plus,
  CheckCircle2,
  RotateCcw,
  Play,
  ArrowRight,
  Terminal,
  ShieldCheck,
  Zap,
  Download,
  Info,
} from 'lucide-react'
import claude from '@lobehub/icons-static-svg/icons/claude-color.svg'
import codex from '@lobehub/icons-static-svg/icons/codex-color.svg'
import opencode from '@lobehub/icons-static-svg/icons/opencode.svg'
import type { ToolId, ToolStatus, DemoState } from './demo'

export const ids: ToolId[] = ['claude', 'codex', 'opencode']
export const names = { claude: 'Claude Code', codex: 'Codex', opencode: 'OpenCode' }
export const docs = { claude: 'claude-code', codex: 'codex', opencode: 'opencode' }
export const logos = { claude, codex, opencode }
export const labels = { ready: '已就绪', unconfigured: '待配置', missing: '未安装', issue: '需要修复' }
export const actions = {
  ready: '启动应用',
  unconfigured: '一键配置',
  missing: '安装并配置',
  issue: '一键修复',
}
export const BtnIcons = { ready: Play, unconfigured: Zap, missing: Download, issue: RotateCcw }
export type Project = DemoState['projects'][number]
export function Logo({ id, size = 40 }: { id: ToolId; size?: number }) {
  return <img className={'tool-logo ' + id} src={logos[id]} width={size} height={size} alt="" />
}
export function Status({ value }: { value: ToolStatus }) {
  return (
    <span className={'status ' + value}>
      <i />
      {labels[value]}
    </span>
  )
}
export function Dialog({
  title,
  close,
  children,
  wide = false,
  lock = false,
}: {
  title: string
  close: () => void
  children: React.ReactNode
  wide?: boolean
  lock?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        if (!lock) close()
      }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current && !lock) close()
      }}
    >
      <div className="dialog-in">
        <div className="dialog-head">
          <h2>{title}</h2>
          {!lock && (
            <button aria-label="关闭" className="icon" onClick={close}>
              <X size={19} />
            </button>
          )}
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function ToolPicker({ id, setId }: { id: ToolId; setId: (v: ToolId) => void }) {
  return (
    <div className="toolpicker">
      {ids.map((k) => (
        <button
          key={k}
          type="button"
          className={k === id ? 'picked' : ''}
          onClick={() => setId(k)}
          aria-pressed={k === id}
        >
          <Logo id={k} size={22} />
          {names[k]}
        </button>
      ))}
    </div>
  )
}
export function ProjectDialog({
  state,
  original,
  initial,
  save,
  close,
}: {
  state: DemoState
  original?: Project
  initial: ToolId
  save: (n: string, id: ToolId) => void
  close: () => void
}) {
  const [name, setName] = useState(original?.name || '')
  const [tool, setTool] = useState(initial)
  const n = name.trim()
  const err =
    n === '.' || n === '..'
      ? '请换一个项目名称。'
      : state.projects.some((p) => p.id !== original?.id && p.name.toLowerCase() === n.toLowerCase())
        ? '这个名称已被使用，请换一个。'
        : /[\\/:*?"<>|]/.test(n)
          ? '名称不能包含路径或特殊字符。'
          : ''
  return (
    <Dialog title={original ? '重命名项目' : '新建项目'} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (n && !err) save(n, tool)
        }}
      >
        <label className="field">
          项目名称
          <input
            autoFocus
            placeholder="例如：我的第一个网站"
            value={name}
            maxLength={48}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {err && <div className="error">{err}</div>}
        {!original && (
          <>
            <div className="field">选择编程工具</div>
            <ToolPicker id={tool} setId={setTool} />
            <p className="hint">演示项目只保存在本机应用内，不会创建真实文件夹。</p>
          </>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={close}>
            取消
          </button>
          <button className="btn purple" disabled={!n || !!err}>
            {original ? '保存' : state.tools[tool] === 'ready' ? '创建并打开' : '创建并配置'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
export function Setup({
  id,
  status,
  autoBackup,
  close,
  finish,
  launchAfter,
}: {
  id: ToolId
  status: ToolStatus
  autoBackup: boolean
  close: () => void
  finish: () => void
  launchAfter: boolean
}) {
  const install = status === 'missing',
    repair = status === 'issue'
  const steps = [
    '检查运行环境',
    ...(install ? ['安装 ' + names[id]] : []),
    '匹配推荐分组与模型',
    ...(autoBackup && !install ? ['备份当前配置'] : []),
    repair ? '修复冲突的配置' : '应用专用密钥与配置',
    '验证连接',
  ]
  const [step, setStep] = useState(-1)
  const done = step === steps.length
  useEffect(() => {
    if (step < 0 || done) return
    const t = setTimeout(() => setStep((v) => v + 1), 490)
    return () => clearTimeout(t)
  }, [step, done])
  const title = done ? '配置检查完成' : install ? '安装并配置' : repair ? '修复配置' : '一键配置'
  return (
    <Dialog title={title} close={done ? finish : close} lock={step >= 0 && !done}>
      <div className="tool-banner">
        <Logo id={id} size={44} />
        <div>
          <strong>{names[id]}</strong>
          <p>{done ? '模拟连接成功，已准备就绪' : 'LUX-Code · 推荐配置'}</p>
        </div>
        {done ? <CircleCheck className="green" /> : <span className="demo-tag">演示模式</span>}
      </div>
      {step === -1 ? (
        <>
          <div className="kv">
            <span>服务线路</span>
            <b>亚太优化精品线路</b>
          </div>
          <div className="kv">
            <span>专用密钥</span>
            <b>自动分配</b>
          </div>
          <div className="kv">
            <span>配置备份</span>
            <b>{autoBackup ? (install ? '保留初始状态' : '已开启') : '已关闭'}</b>
          </div>
          <div className="tip">
            <ShieldCheck size={17} />
            本地模拟，不安装软件、不写入密钥、不产生费用。
          </div>
          <div className="dialog-actions">
            <button className="btn" onClick={close}>
              取消
            </button>
            <button className="btn purple" onClick={() => setStep(0)}>
              {install ? '开始安装并配置' : repair ? '开始修复' : '开始配置'}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="meter">
            <div style={{ width: (100 * step) / steps.length + '%' }} />
          </div>
          <div className="step-list" aria-live="polite">
            {steps.map((s, i) => (
              <div className={i <= step ? 'past' : ''} key={s}>
                {i < step ? (
                  <CheckCircle2 className="green" />
                ) : i === step ? (
                  <LoaderCircle className="spin" />
                ) : (
                  <i />
                )}
                {s}
              </div>
            ))}
          </div>
          <div className="dialog-actions">
            {done ? (
              <button className="btn purple full" onClick={finish}>
                {launchAfter ? '继续打开项目' : '完成'}
                <Check size={16} />
              </button>
            ) : (
              <>
                <span className="muted">正在模拟配置 · {Math.floor((100 * step) / steps.length)}%</span>
                <button className="btn" onClick={close}>
                  取消配置
                </button>
              </>
            )}
          </div>
        </>
      )}
    </Dialog>
  )
}
export function ChooseProject({
  id,
  projects,
  open,
  create,
  close,
}: {
  id: ToolId
  projects: Project[]
  open: (p: Project) => void
  create: () => void
  close: () => void
}) {
  return (
    <Dialog title={'启动 ' + names[id]} close={close}>
      <p className="muted">选择一个演示项目，用 {names[id]} 打开。</p>
      <div className="choose-list">
        {projects.map((p) => (
          <button key={p.id} onClick={() => open(p)}>
            <FolderOpen size={19} />
            <span>{p.name}</span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      <button className="btn full purple" onClick={create}>
        <Plus size={16} />
        新建项目
      </button>
    </Dialog>
  )
}
export function Launch({ id, project, close }: { id: ToolId; project: Project; close: () => void }) {
  return (
    <Dialog title="项目已打开" close={close} wide>
      <div className="terminal">
        <div>
          <Terminal size={16} />
          {names[id]}
          <span>模拟终端</span>
        </div>
        <section>
          <span>❯</span> {project.name}
          <br />
          <br />
          <b>✓</b> 已载入 LUX-Code 推荐配置
          <br />
          <b>✓</b> 项目工作区已就绪
          <br />
          <br />
          <span>›</span> 描述你想完成的任务… <i />
        </section>
      </div>
      <p className="hint">这里展示启动后的效果。演示版不会打开真实终端或发送模型请求。</p>
      <div className="dialog-actions">
        <a href={DOCS + '/setup/' + docs[id]} target="_blank" rel="noreferrer" className="textbtn">
          使用教程 <ArrowUpRight size={15} />
        </a>
        <button className="btn purple" onClick={close}>
          返回工作台
        </button>
      </div>
    </Dialog>
  )
}
export function InfoBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="tip">
      <Info size={17} />
      {children}
    </div>
  )
}
export function Diagnostic({
  id,
  status,
  fix,
  close,
}: {
  id: ToolId
  status: ToolStatus
  fix: () => void
  close: () => void
}) {
  const ok = status === 'ready'
  return (
    <Dialog title={names[id] + ' · 环境诊断'} close={close}>
      <div className="step-list">
        {[
          '系统环境正常',
          '账户授权正常',
          status === 'missing' ? '尚未安装客户端' : '已检测到客户端',
          ok ? '配置与推荐分组匹配' : status === 'issue' ? '检测到配置冲突' : '还没有可用配置',
        ].map((s, i) => (
          <div key={s} className="past">
            {(i === 2 && status === 'missing') || (i === 3 && !ok) ? (
              <CircleAlert className="amber" />
            ) : (
              <CircleCheck className="green" />
            )}
            {s}
          </div>
        ))}
      </div>
      <InfoBox>以上为模拟诊断结果，不会扫描电脑上的实际文件。</InfoBox>
      <div className="dialog-actions">
        <button className="btn purple" onClick={ok ? close : fix}>
          {ok ? '完成' : actions[status]}
        </button>
      </div>
    </Dialog>
  )
}
