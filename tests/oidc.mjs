import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const panel = 'https://www.claudeip.online'
const fixture = process.env.LUX_FIXTURE
const dist = process.env.LUX_PANEL_DIST
assert.match(fixture || '', /^http:\/\/127\.0\.0\.1:\d+$/)
assert.ok(dist)
const srv = await preview({ base: './', preview: { host: '127.0.0.1', port: 0 } })
const home = 'http://127.0.0.1:' + srv.httpServer.address().port
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const context = await browser.newContext({ viewport: { width: 1180, height: 780 } })
context.setDefaultTimeout(7500)
let logins = 0,
  revoked = false
const user = {
  id: 46,
  role: 'user',
  email: 'fixture@example.invalid',
  username: 'Demo',
  balance: 21.55,
  concurrency: 5,
  status: 'active',
}
try {
  await context.route('**/*', async (r) => {
    const req = r.request(),
      u = new URL(req.url()),
      path = u.pathname
    const ok = (data) => r.fulfill({ json: { code: 0, data } })
    if (u.origin !== panel && u.origin !== home) return r.abort()
    if (path.startsWith('/api/v1/lux/')) {
      if (path.endsWith('/groups/available'))
        return ok([{ id: 12, name: '开发组', platform: 'openai', rate_multiplier: 1 }])
      if (path.endsWith('/model-plaza'))
        return ok({ groups: [{ id: 12, models: [{ name: 'example-model' }] }] })
      if (path.endsWith('/stats')) return ok({ today_requests: 9, today_actual_cost: 1.2 })
      if (path.endsWith('/revoke')) revoked = true
      const result = await context.request.fetch(fixture + path + u.search, {
        method: req.method(),
        headers: {
          'Content-Type': req.headers()['content-type'] || 'application/json',
          Origin: req.headers().origin || home,
          Authorization: req.headers().authorization || '',
        },
        data: req.postDataBuffer() || undefined,
      })
      if (!result.ok()) console.log(path, result.status())
      return r.fulfill({ response: result })
    }
    if (u.origin === home) return r.continue()
    if (path === '/api/v1/auth/login') {
      logins++
      return ok({ user, access_token: 'test-panel', token_type: 'Bearer' })
    }
    if (path === '/api/v1/auth/me') return ok(user)
    if (path === '/api/v1/settings/public')
      return ok({ site_name: 'LUX-Code', registration_enabled: true, linuxdo_oauth_enabled: true })
    if (path === '/setup/status') return ok({ needs_setup: false })
    if (path.startsWith('/api/')) return ok([])
    const file = path.startsWith('/assets/') || path === '/logo.svg' ? path.slice(1) : 'index.html'
    return r.fulfill({ path: resolve(dist, file) })
  })
  const app = await context.newPage()
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
  const launch = async () => {
    const opened = context.waitForEvent('page')
    await click(app, '使用 LUX-Code 登录')
    return await opened
  }
  await app.goto(home)
  let auth = await launch()
  await auth.locator('input[type=email]').fill(user.email)
  await auth.locator('input[type=password]').fill('fixture-only')
  await auth.locator('button[type=submit]').click()
  await auth.getByText('允许 LUX-Switch 登录？', { exact: true }).waitFor()
  await auth.screenshot({ path: 'release/consent-fixture.png' })
  await click(auth, '取消')
  await app.getByText('已取消授权。', { exact: true }).waitFor()
  auth = await launch()
  await click(auth, '允许并登录')
  await app.getByText('$21.55', { exact: true }).first().waitFor()
  assert.equal(logins, 1)
  await click(app, '配置 Codex')
  await app.getByRole('combobox', { name: '选择密钥' }).waitFor()
  assert.match(await app.getByRole('dialog').innerText(), /已有开发密钥/)
  await click(app, '新建 Key')
  await click(app, '创建 Key')
  await app.getByText('密钥已创建。已选中新密钥。').waitFor()
  assert(!(await app.getByRole('dialog').innerText()).includes('fixture-key-'))
  await click(app, '关闭')
  const devices = await context.newPage()
  await devices.goto(panel + '/lux/devices')
  await devices.getByRole('button', { name: '撤销' }).waitFor()
  await click(app, '退出登录')
  await app.waitForTimeout(400)
  assert.equal(revoked, true)
  await devices.reload()
  await devices.getByText('暂无设备', { exact: true }).waitFor()
  assert.equal(await app.evaluate(() => localStorage.length + sessionStorage.length), 0)
  console.log(
    'PASS: browser login, deny, reuse, approve, PKCE, JWT, profile, device listing, logout and revocation',
  )
} catch (e) {
  for (const p of context.pages())
    try {
      console.log(
        new URL(p.url()).pathname,
        (await p.locator('body').innerText({ timeout: 500 })).slice(0, 320),
      )
    } catch {}
  throw e
} finally {
  await browser.close()
  await srv.close()
}
