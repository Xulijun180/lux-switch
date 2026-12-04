import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  initialState,
  applySetup,
  simulateIssue,
  restoreBackup,
  addProject,
  openProject,
  renameProject,
  removeProject,
  saveState,
  loadState,
} from '../src/demo.ts'

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}

const start = freeze(initialState())

test('defaults are independent and represent three distinct setup paths', () => {
  assert.deepEqual(start.tools, { claude: 'ready', codex: 'unconfigured', opencode: 'missing' })
  assert.deepEqual(
    start.projects.map((p) => p.name),
    ['云端笔记', '个人作品集', '数据分析助手'],
  )
  assert.equal(start.usage, 1.26)
  assert.equal(start.balance, 28.5)
  assert.equal(start.signedIn, true)
  assert.equal(start.launchAfter, false)
  assert.notEqual(initialState().backups.claude, start.backups.claude)
})

test('setup and restore are idempotent, reversible and scoped to the selected tool', () => {
  assert.equal(applySetup(start, 'claude'), start)
  for (const id of ['codex', 'opencode']) {
    const ready = freeze(applySetup(start, id))
    assert.equal(ready.tools[id], 'ready')
    assert.deepEqual(ready.backups[id], [start.tools[id]])
    assert.equal(applySetup(ready, id), ready)
    const restored = restoreBackup(ready, id)
    assert.deepEqual(restored, start)
    assert.equal(restoreBackup(restored, id), restored)
  }
})

test('repair preserves the original snapshot and does not change balance', () => {
  const broken = freeze(simulateIssue(start, 'claude'))
  assert.equal(broken.tools.claude, 'issue')
  assert.equal(simulateIssue(broken, 'claude'), broken)
  const repaired = applySetup(broken, 'claude')
  assert.deepEqual(repaired, start)
  assert.equal(restoreBackup(repaired, 'claude').tools.claude, 'unconfigured')
})

test('disabled backup does not create restore points', () => {
  const ready = applySetup({ ...start, autoBackup: false }, 'opencode')
  assert.equal(ready.tools.opencode, 'ready')
  assert.deepEqual(ready.backups.opencode, [])
  assert.equal(restoreBackup(ready, 'opencode'), ready)
})

test('project actions never mutate inputs or create repeated entries', () => {
  const created = freeze(addProject(start, '  Project A  ', 'codex'))
  const { id, name } = created.projects[0]
  assert.equal(name, 'Project A')
  assert.equal(addProject(created, 'project a', 'claude'), created)
  assert.equal(openProject(created, id), created)
  const other = created.projects[2].id
  const opened = freeze(openProject(created, other))
  assert.equal(opened.projects[0].id, other)
  assert.equal(opened.projects[0].lastUsed, '刚刚')
  assert.equal(openProject(opened, other), opened)
  assert.equal(renameProject(opened, other, name), opened)
  const renamed = freeze(renameProject(opened, id, '  A  '))
  assert.equal(renamed.projects[1].name, 'A')
  assert.equal(renameProject(renamed, id, ' A '), renamed)
  const removed = removeProject(renamed, id)
  assert.equal(removed.projects.length, start.projects.length)
  assert.equal(removeProject(removed, id), removed)
  assert.equal(openProject(removed, id), removed)
  assert.equal(renameProject(removed, id, 'X'), removed)
})

test('rejects malformed project names and allows empty lists', () => {
  for (const name of ['', '   ', '云端笔记', '.', '..', 'a/b', 'a\\b', 'a:b', 'a\nb', '长'.repeat(49)]) {
    assert.equal(addProject(start, name, 'claude'), start)
    assert.equal(renameProject(start, start.projects[1].id, name), start)
  }
  const empty = start.projects.reduce((state, p) => removeProject(state, p.id), start)
  assert.deepEqual(empty.projects, [])
  assert.equal(addProject(empty, '我的项目', 'claude').projects.length, 1)
})

test('project ids stay unique after deleting a middle entry', () => {
  const pruned = removeProject(start, start.projects[1].id)
  const created = addProject(pruned, '新项目', 'claude')
  assert.equal(new Set(created.projects.map((p) => p.id)).size, created.projects.length)
  assert.deepEqual(created, addProject(pruned, '新项目', 'claude'))
})

test('persists only to demo storage and recovers from invalid data or blocked storage', (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  let raw = null
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      setItem(key, value) {
        assert.equal(key, 'lux-switch:demo:v1')
        raw = value
      },
      getItem(key) {
        assert.equal(key, 'lux-switch:demo:v1')
        return raw
      },
    },
  })
  const modified = { ...applySetup(start, 'codex'), signedIn: false, launchAfter: true }
  saveState(modified)
  assert.deepEqual(loadState(), modified)
  for (const corrupt of [
    null,
    'invalid JSON',
    'null',
    '{}',
    '[]',
    JSON.stringify({ ...modified, usage: -1 }),
    JSON.stringify({ ...modified, tools: { ...modified.tools, claude: 'unknown' } }),
    JSON.stringify({ ...modified, backups: { ...modified.backups, codex: [null] } }),
    JSON.stringify({ ...modified, projects: [modified.projects[0], modified.projects[0]] }),
    JSON.stringify({ ...modified, projects: [false] }),
  ]) {
    raw = corrupt
    assert.deepEqual(loadState(), start)
  }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('Storage disabled')
    },
  })
  assert.doesNotThrow(() => saveState(modified))
  assert.deepEqual(loadState(), start)
})
