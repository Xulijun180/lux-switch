import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { preview } from 'vite'
await mkdir('release', { recursive: true })
const server = await preview({ base: './', preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const p = await browser.newPage({ viewport: { width: 1180, height: 780 } })
  p.setDefaultTimeout(6500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const shot = async (n) => p.screenshot({ path: 'release/' + n + '.png', animations: 'disabled' }),
    click = async (name) => p.getByRole('button', { name, exact: true }).first().click(),
    see = async (s) => p.getByText(s, { exact: true }).first().waitFor(),
    dclick = async (name) => p.locator('dialog').getByRole('button', { name, exact: true }).click()
  await p.goto('http://127.0.0.1:' + server.httpServer.address().port + '/#demo', {
    waitUntil: 'networkidle',
  })
  await see('云端笔记')
  await shot('dashboard')
  await click('一键配置')
  await shot('configure')
  await dclick('开始配置')
  await p.waitForTimeout(1270)
  await shot('progress')
  await dclick('完成')
  await p.reload()
  await see('云端笔记')
  assert.equal(await p.getByText('已就绪', { exact: true }).count(), 2)
  await click('Codex 更多操作')
  await p.locator('dialog button').filter({ hasText: '恢复上次配置' }).click()
  await dclick('确认恢复')
  await see('待配置')
  console.log('restore OK')
  await click('安装并配置')
  await dclick('开始安装并配置')
  await dclick('取消配置')
  await see('未安装')
  await click('数据分析助手')
  await dclick('开始安装并配置')
  await dclick('继续打开项目')
  await see('项目已打开')
  await shot('launch')
  await dclick('返回工作台')
  console.log('install, cancel and project launch OK')
  await click('新建项目')
  await p.locator('dialog input').fill('构建演示')
  await dclick('创建并打开')
  await dclick('返回工作台')
  await click('我的项目')
  await click('重命名 构建演示')
  await p.locator('dialog input').fill('构建演示2')
  await dclick('保存')
  await click('移除 构建演示2')
  await dclick('确认移除')
  console.log('project CRUD OK')
  await click('使用统计')
  await click('请求次数')
  await shot('usage')
  await click('设置')
  await click('模拟配置冲突')
  await p.locator('dialog button').filter({ hasText: 'Claude Code' }).click()
  await dclick('一键修复')
  await dclick('开始修复')
  await dclick('完成')
  await click('重置演示数据')
  await dclick('重置')
  console.log('diagnostics and repair OK')
  await click('设置')
  await click('退出演示账户')
  await dclick('退出登录')
  await shot('login')
  await click('进入演示账户')
  await dclick('确认演示授权')
  await see('云端笔记')
  console.log('login OK')
  await p.reload()
  await see('云端笔记')
  for (const [width, height] of [
    [980, 680],
    [1180, 780],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(170)
    console.log(
      width,
      await p
        .locator('main')
        .evaluate((e) => [e.clientWidth, e.scrollWidth, e.scrollHeight, e.clientHeight]),
    )
    assert(await p.locator('main').evaluate((e) => e.scrollWidth === e.clientWidth))
    if (width === 980) await shot('small')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
