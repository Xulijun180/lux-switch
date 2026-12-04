import {
  type KeyboardEvent as ReactKeyboardEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Check, ChevronDown, KeyRound, Layers, Cpu, SlidersHorizontal, Search, X } from 'lucide-react'
import './key-picker.css'

type Choice<T = number | string> = {
  id: T
  name: string
  detail?: string
  badge?: string
  reason?: string
}

const fields = {
  key: {
    label: '选择密钥',
    noun: '密钥',
    icon: KeyRound,
    hint: '搜索名称、尾号或分组',
    empty: '请选择可用的密钥',
  },
  group: {
    label: '分组',
    noun: '分组',
    icon: Layers,
    hint: '搜索分组名称、平台或倍率',
    empty: '暂无适用于此工具的分组',
  },
  model: { label: '默认模型', noun: '模型', icon: Cpu, hint: '搜索模型名称', empty: '请选择模型' },
  format: {
    label: '配置格式',
    noun: '配置格式',
    icon: SlidersHorizontal,
    hint: '',
    empty: '请选择配置格式',
  },
}

function Identity({ row }: { row: Choice }) {
  return (
    <>
      <span className="kp-identity">
        <strong title={row.name}>{row.name}</strong>
        {row.detail && <span className="kp-tail">{row.detail}</span>}
      </span>
      {row.badge && (
        <span className="kp-group" title={row.badge}>
          {row.badge}
        </span>
      )}
    </>
  )
}

export function AgentPicker<T extends number | string>({
  kind,
  rows,
  value,
  onChange,
}: {
  kind: keyof typeof fields
  rows: Choice<T>[]
  value: T
  onChange: (id: T) => void
}) {
  const { label, noun, icon: Icon, hint, empty } = fields[kind]
  const id = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [unavailable, showUnavailable] = useState(false)
  const [cursor, move] = useState<T | undefined>(value)
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const selected = rows.find((row) => row.id === value)
  const terms = query.trim().toLowerCase().split(/\s+/)
  const matches = rows.filter((r) =>
    terms.every((term) =>
      [r.name, r.detail, r.badge, r.reason].some((s) => s?.toLowerCase().includes(term)),
    ),
  )
  const valid = matches.filter((r) => !r.reason)
  const invalid = matches.filter((r) => r.reason)
  const viewingInvalid = unavailable ? invalid.length > 0 : !valid.length && invalid.length > 0
  const list = viewingInvalid ? invalid : valid
  const active = viewingInvalid ? undefined : (valid.find((r) => r.id === cursor) ?? valid[0])
  function close(returnFocus = true) {
    setOpen(false)
    if (returnFocus) trigger.current?.focus({ preventScroll: true })
  }
  function begin() {
    setQuery('')
    showUnavailable(false)
    move(value)
    setOpen(true)
  }
  function select(row: Choice<T>) {
    if (row.reason) return
    if (row.id !== value) onChange(row.id)
    close()
  }
  function navigate(e: ReactKeyboardEvent) {
    if (e.nativeEvent.isComposing || !active) return
    if (e.key === 'Enter') {
      e.preventDefault()
      select(active)
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const current = valid.indexOf(active)
      move(valid[(current + (e.key === 'ArrowUp' ? -1 : 1) + valid.length) % valid.length].id)
    }
  }
  const activeId = active ? id + '-' + valid.indexOf(active) : undefined
  useLayoutEffect(() => {
    if (!open) return
    const anchor = trigger.current!,
      box = popup.current!
    const dialog = anchor.closest('dialog')
    function position() {
      const rect = anchor.getBoundingClientRect()
      const below = innerHeight - rect.bottom - 16,
        above = rect.top - 16
      const up = below < 275 && above > below
      Object.assign(box.style, {
        width: rect.width + 'px',
        left: rect.left + 'px',
        maxHeight: Math.max(120, Math.min(364, up ? above : below)) + 'px',
        top: up ? 'auto' : rect.bottom + 6 + 'px',
        bottom: up ? innerHeight - rect.top + 6 + 'px' : 'auto',
      })
    }
    // A top-layer popover stays inside the modal's focus scope without being clipped by its scroll area.
    if (typeof box.showPopover === 'function') {
      box.setAttribute('popover', 'manual')
      box.showPopover()
    }
    position()
    const focusTarget = search.current ?? box.querySelector<HTMLElement>('.kp-list')
    focusTarget?.focus({ preventScroll: true })
    const outside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) close(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    document.addEventListener('keydown', escape, true)
    window.addEventListener('resize', position)
    dialog?.addEventListener('scroll', position)
    dialog?.addEventListener('animationend', position)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      document.removeEventListener('keydown', escape, true)
      window.removeEventListener('resize', position)
      dialog?.removeEventListener('scroll', position)
      dialog?.removeEventListener('animationend', position)
      if (typeof box.hidePopover === 'function' && box.matches(':popover-open')) box.hidePopover()
    }
  }, [open])
  useLayoutEffect(() => {
    if (!open) return
    const container = popup.current?.querySelector('.kp-list')
    const current = container?.querySelector<HTMLElement>('[data-current="true"]')
    if (!container) return
    if (!current) {
      container.scrollTop = 0
      return
    }
    const top = current.offsetTop,
      bottom = top + current.offsetHeight
    if (top < container.scrollTop) container.scrollTop = top
    else if (bottom > container.scrollTop + container.clientHeight)
      container.scrollTop = bottom - container.clientHeight
  }, [open, active?.id, query, viewingInvalid])
  return (
    <div className="kp" data-kind={kind} ref={root}>
      <span id={id + '-label'}>{label}</span>
      <button
        ref={trigger}
        disabled={!rows.length}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? id : undefined}
        aria-labelledby={id + '-label'}
        aria-describedby={id + '-value'}
        className="kp-trigger"
        onClick={() => (open ? close() : begin())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            begin()
          }
        }}
      >
        <span className="kp-icon">
          <Icon size={15} />
        </span>
        <span id={id + '-value'} className="kp-value">
          {selected ? <Identity row={selected} /> : <span className="kp-placeholder">{empty}</span>}
        </span>
        <ChevronDown className="kp-chevron" size={16} />
      </button>
      {open && (
        <div className="kp-menu" ref={popup}>
          {hint && (
            <div className="kp-search">
              <Search size={16} />
              <input
                ref={search}
                aria-label={'搜索' + noun}
                role="combobox"
                aria-expanded="true"
                aria-controls={id}
                aria-autocomplete="list"
                aria-activedescendant={activeId}
                autoComplete="off"
                spellCheck={false}
                placeholder={hint}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  move(undefined)
                }}
                onKeyDown={navigate}
              />
              {query && (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => {
                    setQuery('')
                    move(value)
                    search.current?.focus()
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}
          {kind === 'key' && (
            <div className="kp-filters">
              {[valid, invalid].map((part, i) => (
                <button
                  type="button"
                  key={i}
                  aria-pressed={viewingInvalid === !!i}
                  disabled={!part.length}
                  onClick={() => {
                    showUnavailable(!!i)
                    move(value)
                    search.current?.focus({ preventScroll: true })
                  }}
                >
                  {i ? '不可用' : '可用'}
                  <span>{part.length}</span>
                </button>
              ))}
              <span>所属分组</span>
            </div>
          )}
          {kind === 'group' && (
            <div className="kp-columns">
              <span>可选分组 · {list.length}</span>
              <span>计费倍率</span>
            </div>
          )}
          <div
            id={id}
            role="listbox"
            aria-label={noun + '列表'}
            className="kp-list"
            tabIndex={hint ? undefined : -1}
            aria-activedescendant={!hint ? activeId : undefined}
            onKeyDown={!hint ? navigate : undefined}
          >
            {list.map((row, index) => (
              <div
                key={row.id}
                id={id + '-' + index}
                role="option"
                aria-disabled={!!row.reason}
                aria-selected={row.id === value}
                data-current={active?.id === row.id}
                className="kp-option"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(row)}
              >
                <span className="kp-mark">{value === row.id && <Check size={15} />}</span>
                <Identity row={row} />
                {row.reason && <span className="kp-reason">{row.reason}</span>}
              </div>
            ))}
          </div>
          {!matches.length && (
            <div className="kp-empty" role="status">
              没有匹配的{noun}，试试其他关键词。
            </div>
          )}
        </div>
      )}
    </div>
  )
}
