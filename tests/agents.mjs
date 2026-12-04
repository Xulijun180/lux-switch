import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
const host = 'https://lux-switch.invalid',
  browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const p = await browser.newPage({ viewport: { width: 1180, height: 780 } })
  p.setDefaultTimeout(4500)
  let creates = 0,
    writes = 0,
    restores = 0
  const user = {
    id: 42,
    email: 'user@example.invalid',
    balance: 2,
    concurrency: 1,
    username: '测试账户',
  }
  const groups = [
    { id: 1, name: 'Claude 专用', platform: 'anthropic', rate_multiplier: 1 },
    { id: 2, name: '编程分组', platform: 'openai', rate_multiplier: 0.8 },
  ]
  const keys = [
    { id: 1, name: '我的 Claude', suffix: '••••5555', group_id: 1, status: 'active' },
    { id: 2, name: '日常编程', suffix: '••••1122', group_id: 2, status: 'active' },
    { id: 3, name: '已暂停', group_id: 2, suffix: '••••6688', status: 'disabled' },
  ]
  groups.push(
    { id: 6, name: '日常对话', platform: 'gemini', rate_multiplier: 0.5 },
    { id: 3, name: 'pro 号池', platform: 'openai', rate_multiplier: 1 },
    { id: 4, name: '国产模型', platform: 'openai', rate_multiplier: 1, user_rate_multiplier: 0.6 },
    {
      id: 7,
      name: '团队共享',
      platform: 'openai',
      rate_multiplier: 1.2,
    },
    {
      id: 5,
      name: '代码助手专用的超长分组名称用于测试截断显示',
      platform: 'openai',
      rate_multiplier: 1,
    },
  )
  const examples = [
    '工作电脑',
    'mino',
    '项目 A',
    '开发环境',
    'Lhub',
    '个人测试',
    '工作室的笔记本电脑和其他终端使用的长期密钥',
    'sd',
    'Rika',
    '备用线路',
    '笔记本',
    'cloud',
  ]
  for (let i = 0; i < 25; i++)
    keys.push({
      id: 100 + i,
      name: examples[i] || '开发测试 ' + i,
      suffix: '••••' + (0xad81 + i * 143).toString(16),
      group_id: i === 6 ? 5 : i >= 15 ? 1 : [3, 3, 4, 2, 3, 4][i % 6],
      status: i === 19 ? 'expired' : 'active',
    })
  let keyReads = 0
  await p.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    assert.equal(url.origin, host)
    const ok = (data) => route.fulfill({ json: { code: 0, data } })
    if (path === '/native/saved') return route.fulfill({ json: { saved: false } })
    if (path === '/native/config-status')
      return route.fulfill({
        json:
          req.postDataJSON().agent === 'claude'
            ? {
                path: 'C:/Users/Demo/.claude/settings.json',
                desktop:
                  'C:/Users/Demo/AppData/Local/Claude-3p/configLibrary/c8c84be0-bc34-4227-a3ad-f143efbc0b11.json',
                exists: true,
                backup: false,
              }
            : { path: 'C:/Users/Demo/.codex/config.toml', exists: true, backup: false },
      })
    if (path === '/native/config-restore') {
      restores++
      return route.fulfill({ json: { restored: true } })
    }
    if (!path.startsWith('/api/'))
      return route.fulfill({ path: resolve('dist', path === '/' ? 'index.html' : path.slice(1)) })
    if (path.endsWith('/auth/login')) return ok({ user, access_token: 'fixture-access' })
    assert.equal(req.headers().authorization, 'Bearer fixture-access')
    if (path.endsWith('/auth/me')) return ok(user)
    if (path.endsWith('/stats')) return ok({ active_api_keys: 2, total_api_keys: 3 })
    if (path.endsWith('/groups/available')) return ok(groups)
    if (path.endsWith('/model-plaza'))
      return ok({
        groups: groups.map((g) => ({
          ...g,
          models:
            g.id === 1
              ? [{ name: 'claude-sonnet-5' }, { name: 'custom-route' }]
              : g.id === 4
                ? [{ name: 'deepseek-v3' }, { name: 'qwen-coder' }]
                : [{ name: 'gpt-5.5' }, { name: 'gpt-5.4' }, { name: 'gpt-5.4-mini' }],
        })),
      })
    if (path.endsWith('/panel/agents/keys')) {
      if (req.method() === 'GET')
        return ok({ items: ++keyReads === 1 ? keys.slice(0, 3) : keys, pages: 1 })
      creates++
      const body = req.postDataJSON()
      assert.equal(body.GroupID, 2)
      assert.equal(body.RequestID.length, 43)
      return ok({ id: 5, name: body.Name, suffix: '••••7777', group_id: 2, status: 'active' })
    }
    if (path.endsWith('/panel/agents/import')) {
      const b = req.postDataJSON()
      if (b.Agent === 'claude') {
        assert.equal(b.Desktop, true)
        assert.equal(b.ID, 1)
        assert.equal(b.Model, 'claude-sonnet-5')
        return ok({
          path: 'C:/Users/Demo/.claude/settings.json',
          desktop: 'C:/Users/Demo/AppData/Local/Claude-3p/configLibrary/lux.json',
          backup: true,
          same: false,
        })
      }
      writes++
      assert.equal(b.Agent, 'codex')
      assert.equal(b.ID, writes === 1 ? 2 : 5)
      assert.equal(b.Model, 'gpt-5.5')
      if (writes === 2) return route.fulfill({ status: 423, json: { code: 423 } })
      return ok({ path: 'C:/Users/Demo/.codex/config.toml', backup: true, same: false })
    }
    throw Error(path)
  })
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
  await p.goto(host + '/')
  await click('使用邮箱和密码')
  await p.locator('[name=email]').fill(user.email)
  await p.locator('[name=proof]').fill('fixture')
  await click('登录')
  await click('我的 API 密钥')
  await p.getByText('日常编程', { exact: true }).waitFor()
  await p.waitForTimeout(400)
  await p.screenshot({ path: 'release/key-library-fixture.png' })
  await p
    .locator('.key-entry')
    .filter({ hasText: '日常编程' })
    .getByRole('button', { name: 'Codex', exact: true })
    .click()
  await p.getByRole('button', { name: '一键导入' }).waitFor()
  const pick = p.getByRole('combobox', { name: '选择密钥', exact: true })
  const search = p.getByRole('combobox', { name: '搜索密钥' })
  const options = p.getByRole('option').and(p.locator('.kp-option'))
  assert.match(await pick.innerText(), /日常编程/)
  await p.waitForTimeout(300)
  await pick.click()
  await search.waitFor()
  assert.equal(await options.count(), 16)
  await p.waitForTimeout(180)
  const screenshot = async (name, anchor = pick) => {
    await p.waitForTimeout(180)
    const r = await anchor.boundingBox()
    const m = await p.locator('.kp-menu').boundingBox()
    assert(m.y >= 0 && m.y + m.height <= p.viewportSize().height)
    const t = Math.min(r.y - 30, m.y - 8)
    await p.screenshot({
      path: 'release/' + name + '.png',
      clip: {
        x: r.x - 16,
        y: t,
        width: r.width + 32,
        height: Math.max(r.y + r.height, m.y + m.height) - t + 15,
      },
    })
  }
  await screenshot('key-picker')
  await p.locator('.kp-filters button').last().click()
  assert.equal(await options.count(), 12)
  assert.equal(await options.first().getAttribute('aria-disabled'), 'true')
  await options.first().click({ force: true })
  assert.equal(await search.isVisible(), true)
  await p.waitForTimeout(180)
  await screenshot('key-unavailable')
  await p.locator('.kp-filters button').first().click()
  await search.fill('国产')
  assert.equal(await options.count(), 5)
  await search.fill('zz-no-match')
  await p.getByText(/没有匹配的密钥/).waitFor()
  await click('清空搜索')
  await search.fill('ad81')
  assert.equal(await options.count(), 1)
  await search.press('Enter')
  assert.match(await pick.innerText(), /工作电脑/)
  await pick.press('ArrowDown')
  await search.press('ArrowUp')
  await search.press('Enter')
  assert.match(await pick.innerText(), /日常编程/)
  await p.setViewportSize({ width: 980, height: 640 })
  await pick.click()
  await search.fill('超长')
  await screenshot('key-long')
  await search.press('Escape')
  assert.equal(await p.getByRole('dialog').isVisible(), true)
  await p.setViewportSize({ width: 1180, height: 780 })
  await pick.click()
  await p.getByText('配置 Codex', { exact: true }).last().click()
  assert.equal(await search.isVisible(), false)
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'release/agent-import-fixture.png' })
  await click('一键导入')
  await click('恢复上次配置')
  await click('确认恢复')
  await p.getByText(/已恢复导入前/).waitFor()
  await click('新建 Key')
  await p.waitForTimeout(350)
  await p.screenshot({ path: 'release/agent-create-fixture.png' })
  const combo = (name) => p.getByRole('combobox', { name, exact: true })
  const group = combo('分组'),
    model = combo('默认模型')
  await group.click()
  await combo('搜索分组').waitFor()
  assert.equal(await options.count(), 6)
  assert.doesNotMatch(await p.locator('.kp-list').innerText(), /Claude 专用/)
  await screenshot('group-picker', group)
  await combo('搜索分组').fill('超长')
  assert.equal(await options.count(), 1)
  await combo('搜索分组').fill('Gemini')
  assert.equal(await options.count(), 1)
  await combo('搜索分组').fill('国产 0.6')
  assert.equal(await options.count(), 1)
  await combo('搜索分组').press('Enter')
  assert.match(await group.innerText(), /×0.6/)
  assert.match(await model.innerText(), /deepseek-v3/)
  await model.click()
  await combo('搜索模型').fill('qwen')
  await combo('搜索模型').press('Enter')
  assert.match(await model.innerText(), /qwen-coder/)
  await group.click()
  await options.filter({ hasText: '编程分组' }).click()
  assert.match(await model.innerText(), /gpt-5\.5/)
  await model.click()
  await screenshot('model-picker', model)
  await combo('搜索模型').press('Escape')
  await click('创建并导入')
  await p.getByText(/无法写入/).waitFor()
  await click('一键导入')
  await p.getByText('Codex CLI 和桌面端 配置完成').waitFor()
  assert.deepEqual([creates, writes, restores], [1, 3, 1])
  await click('完成')
  await click('配置 Claude Code')
  const pair = p.getByRole('checkbox', { name: '同时配置 Claude Desktop' })
  await pair.waitFor()
  assert.equal(await pair.isChecked(), true)
  await model.click()
  await p.getByRole('option', { name: 'custom-route', exact: true }).click()
  assert.equal(await p.getByRole('button', { name: '一键导入' }).isDisabled(), true)
  await pair.uncheck()
  assert.equal(await p.getByRole('button', { name: '一键导入' }).isEnabled(), true)
  await pair.check()
  await model.click()
  await p.getByRole('option', { name: 'claude-sonnet-5', exact: true }).click()
  await p.waitForTimeout(400)
  await p.screenshot({ path: 'release/claude-pair-fixture.png' })
  await click('一键导入')
  await p.getByText('Claude Code 和 Claude Desktop 配置完成').waitFor()
  await click('完成')
  await click('配置 OpenCode')
  await click('新建 Key')
  await combo('配置格式').click()
  await p.getByRole('listbox').press('ArrowDown')
  await p.getByRole('listbox').press('Enter')
  assert.match(await combo('配置格式').innerText(), /OpenCode V1/)
  assert.equal(creates, 1)
  console.log(
    'PASS existing, compatible groups, create, import failure retry without duplicate creation, restore',
  )
} finally {
  await browser.close()
}
