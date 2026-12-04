import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
await mkdir('release', { recursive: true })
const srv = await preview({ base: './', preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const p = await browser.newPage({ viewport: { width: 1180, height: 780 } })
  const failures = []
  const user = {
    username: '测试账户',
    email: 'fixture@example.invalid',
    id: 33,
    balance: 8.754,
    concurrency: 4,
  }
  const sign = { user, access_token: 'sample-session', refresh_token: 'sample-refresh' }
  let revoke = false,
    refreshes = 0,
    loginCount = 0,
    expired = false
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => failures.push(e.message))
  await p.route('**/api/v1/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.slice(8)
    const result = (data, status = 200) =>
      route.fulfill({ status, json: { code: status === 200 ? 0 : status, data } })
    if (path === 'auth/login') {
      loginCount++
      assert.equal(req.method(), 'POST')
      assert.deepEqual(req.postDataJSON(), { email: user.email, password: 'sample-password' })
      if (loginCount === 1) return result(null, 401)
      if (loginCount === 2) return result({ requires_2fa: true, temp_token: 'sample-stage' })
      return result(sign)
    }
    if (path === 'auth/login/2fa') {
      assert.deepEqual(req.postDataJSON(), { temp_token: 'sample-stage', totp_code: '111111' })
      return result(sign)
    }
    if (path === 'auth/refresh') {
      refreshes++
      if (expired) return result(null, 401)
      await new Promise((r) => setTimeout(r, 100))
      return result({ access_token: 'sample-next', refresh_token: 'sample-next-refresh' })
    }
    if (path === 'auth/logout') {
      assert.equal(req.postDataJSON().refresh_token, 'sample-next-refresh')
      revoke = true
      return result({})
    }
    if (req.headers().authorization !== 'Bearer sample-next') return result(null, 401)
    switch (path) {
      case 'auth/me':
        return result(user)
      case 'usage/dashboard/stats':
        return result({
          today_actual_cost: 0.052,
          today_requests: 27,
          total_api_keys: 4,
          active_api_keys: 3,
        })
      case 'groups/available':
        return result([{ id: 2, name: '示例组', platform: 'openai', rate_multiplier: 0.5 }])
      case 'model-plaza':
        return result({
          groups: [
            {
              id: 2,
              name: '示例组',
              platform: 'openai',
              rate_multiplier: 0.5,
              models: [{ name: 'SampleModel' }],
            },
          ],
        })
      case 'usage/dashboard/trend':
        return result({
          trend: [
            {
              date: url.searchParams.get('end_date'),
              actual_cost: 0.052,
              requests: 27,
              total_tokens: 1898,
            },
          ],
        })
      case 'usage/dashboard/models':
        return result({ models: [{ model: 'SampleModel', actual_cost: 0.052, requests: 27 }] })
      case 'channel-monitors':
        return result({
          items: [
            {
              id: 1,
              primary_status: 'operational',
              name: '测试线路',
              primary_model: 'SampleModel',
              primary_latency_ms: 241,
            },
          ],
        })
      case 'payment/orders/my':
        return result({
          total: 1,
          pages: 1,
          items: [
            {
              id: 1,
              status: 'COMPLETED',
              out_trade_no: 'fixture-111222',
              pay_amount: 15,
              currency: 'CNY',
              created_at: '2026-12-01T00:00:00Z',
              order_type: 'balance',
            },
          ],
        })
      default:
        failures.push(path)
        return result(null, 404)
    }
  })
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
  const see = (t) => p.getByText(t, { exact: true }).first().waitFor()
  const submit = async () => {
    if (!(await p.locator('input[name=email]').count())) await click('使用邮箱和密码')
    await p.locator('input[name=email]').fill(user.email)
    await p.locator('input[name=proof]').fill('sample-password')
    await click('登录')
  }
  await p.goto('http://127.0.0.1:' + srv.httpServer.address().port + '/', { waitUntil: 'networkidle' })
  await p.screenshot({ path: 'release/sign-in.png' })
  await submit()
  await see('登录未成功，请检查邮箱、密码或动态验证码。')
  assert.equal(await p.locator('input[name=proof]').inputValue(), '')
  await submit()
  await see('动态验证码')
  await p.locator('input[name=proof]').fill('111111')
  await click('确认登录')
  await see('$8.754')
  await see('$0.052')
  assert.equal(refreshes, 1)
  await p.screenshot({ path: 'release/account-fixture.png' })
  assert(!(await p.locator('body').innerText()).includes('Yutao'))
  await click('模型与分组')
  await see('SampleModel')
  await see('当前账户可选此分组')
  await click('使用统计')
  await see('SampleModel')
  await see('1,898')
  await click('请求次数')
  await see('27 次')
  await click('渠道状态')
  await see('241 ms')
  await click('我的订单')
  await see('已完成')
  await see('CNY 15.00')
  await click('帮助中心')
  assert(
    (await p.locator('main section a').evaluateAll((a) => a.map((x) => x.href))).every((url) =>
      url.startsWith('https://docs.claudeip.online/'),
    ),
  )
  await click('退出登录')
  await see('登录 LUX-Code')
  await p.waitForTimeout(150)
  assert.equal(revoke, true)
  assert.equal(await p.evaluate(() => localStorage.length + sessionStorage.length), 0)
  expired = true
  await submit()
  await see('登录已过期，请重新登录。')
  await click('体验演示版')
  await see('云端笔记')
  await click('返回真实登录')
  await see('登录 LUX-Code')
  await click('使用邮箱和密码')
  assert.equal(await p.locator('input[name=email]').inputValue(), '')
  assert.deepEqual(failures, [])
  console.log(
    'Isolated account test passed: login, 2FA, refresh, dashboard, groups, daily usage, monitors, orders, docs, logout, expiry, demo isolation.',
  )
} finally {
  await browser?.close()
  await srv.close()
}
