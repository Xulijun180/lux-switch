const toolIds = ['claude', 'codex', 'opencode'] as const
const statuses = ['ready', 'unconfigured', 'missing', 'issue'] as const
const storageKey = 'lux-switch:demo:v1'

export type ToolId = (typeof toolIds)[number]
export type ToolStatus = (typeof statuses)[number]
type Project = { id: string; name: string; tool: ToolId; lastUsed: string }

export type DemoState = {
  signedIn: boolean
  tools: Record<ToolId, ToolStatus>
  backups: Record<ToolId, ToolStatus[]>
  projects: Project[]
  autoBackup: boolean
  launchAfter: boolean
  usage: number
  balance: number
}

export function initialState(): DemoState {
  return {
    signedIn: true,
    tools: { claude: 'ready', codex: 'unconfigured', opencode: 'missing' },
    backups: { claude: ['unconfigured'], codex: [], opencode: [] },
    projects: [
      { id: 'p1', name: '云端笔记', tool: 'claude', lastUsed: '10 分钟前' },
      { id: 'p2', name: '个人作品集', tool: 'codex', lastUsed: '昨天' },
      { id: 'p3', name: '数据分析助手', tool: 'opencode', lastUsed: '3 天前' },
    ],
    autoBackup: true,
    launchAfter: false,
    usage: 1.26,
    balance: 28.5,
  }
}

function validName(name: string) {
  return (
    name.length > 0 &&
    Array.from(name).length <= 48 &&
    !/[\u0000-\u001f<>:"/\\|?*]/u.test(name) &&
    name !== '.' &&
    name !== '..'
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isTool(value: unknown): value is ToolId {
  return toolIds.some((id) => id === value)
}

function isStatus(value: unknown): value is ToolStatus {
  return statuses.some((status) => status === value)
}

function isState(value: unknown): value is DemoState {
  if (!isRecord(value)) return false
  const { tools, backups, projects, autoBackup, launchAfter, signedIn, usage, balance } = value
  if (
    ![signedIn, autoBackup, launchAfter].every((flag) => typeof flag === 'boolean') ||
    ![usage, balance].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0) ||
    !isRecord(tools) ||
    !isRecord(backups) ||
    !Array.isArray(projects)
  )
    return false
  for (const id of toolIds) {
    const history = backups[id]
    if (!isStatus(tools[id]) || !Array.isArray(history) || !history.every(isStatus)) return false
  }
  const ids = new Set<string>()
  const names = new Set<string>()
  for (const project of projects) {
    if (!isRecord(project)) return false
    const { id, name, tool, lastUsed } = project
    if (
      typeof id !== 'string' ||
      !id ||
      ids.has(id) ||
      !isTool(tool) ||
      typeof lastUsed !== 'string' ||
      typeof name !== 'string' ||
      name !== name.trim() ||
      !validName(name) ||
      names.has(name.toLowerCase())
    )
      return false
    ids.add(id)
    names.add(name.toLowerCase())
  }
  return true
}

export function loadState(): DemoState {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) {
      const value: unknown = JSON.parse(raw)
      if (isState(value)) return value
    }
  } catch {
    // Private browsing or a corrupt demo snapshot must not block startup.
  }
  return initialState()
}

export function saveState(state: DemoState): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state))
  } catch {
    // The UI can keep working in memory when persistence is unavailable.
  }
}

// The demo only models states. No commands, real accounts or config files are involved.
export function applySetup(state: DemoState, id: ToolId): DemoState {
  const before = state.tools[id]
  if (before === 'ready') return state
  // Don't replace a usable restore point with a simulated broken configuration.
  const backup = state.autoBackup && (before !== 'issue' || !state.backups[id].length)
  return {
    ...state,
    tools: { ...state.tools, [id]: 'ready' },
    backups: backup ? { ...state.backups, [id]: [before] } : state.backups,
  }
}

export function restoreBackup(state: DemoState, id: ToolId): DemoState {
  const before = state.backups[id].at(-1)
  if (!before) return state
  return { ...state, tools: { ...state.tools, [id]: before }, backups: { ...state.backups, [id]: [] } }
}

export function simulateIssue(state: DemoState, id: ToolId): DemoState {
  if (state.tools[id] === 'issue') return state
  return { ...state, tools: { ...state.tools, [id]: 'issue' } }
}

function availableName(projects: Project[], name: string, except?: string) {
  return (
    validName(name) &&
    !projects.some((p) => p.id !== except && p.name.toLowerCase() === name.toLowerCase())
  )
}

export function addProject(state: DemoState, name: string, tool: ToolId): DemoState {
  name = name.trim()
  if (!isTool(tool) || !availableName(state.projects, name)) return state
  const ids = new Set(state.projects.map((p) => p.id))
  let n = ids.size + 1
  while (ids.has('p' + n)) n++
  const project = { id: 'p' + n, name, tool, lastUsed: '刚刚' }
  return { ...state, projects: [project, ...state.projects] }
}

export function openProject(state: DemoState, projectId: string): DemoState {
  const project = state.projects.find((p) => p.id === projectId)
  if (!project || (project === state.projects[0] && project.lastUsed === '刚刚')) return state
  return {
    ...state,
    projects: [{ ...project, lastUsed: '刚刚' }, ...state.projects.filter((p) => p.id !== projectId)],
  }
}

export function renameProject(state: DemoState, id: string, name: string): DemoState {
  const project = state.projects.find((p) => p.id === id)
  name = name.trim()
  if (!project || name === project.name || !availableName(state.projects, name, id)) return state
  return { ...state, projects: state.projects.map((p) => (p.id === id ? { ...p, name } : p)) }
}

export function removeProject(state: DemoState, id: string): DemoState {
  const projects = state.projects.filter((p) => p.id !== id)
  return projects.length === state.projects.length ? state : { ...state, projects }
}
