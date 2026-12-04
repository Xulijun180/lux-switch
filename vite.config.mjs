import { defineConfig } from 'vite'
import { Buffer } from 'node:buffer'

// Local developer preview only. The packaged Windows app uses its own HTTPS client.
const reads = new Set([
  'lux/agents/keys',
  'lux/panel/agents/keys',
  'auth/me',
  'usage/dashboard/stats',
  'usage/dashboard/trend',
  'payment/orders/my',
  'usage/dashboard/models',
  'groups/available',
  'channel-monitors',
  'model-plaza',
])
const writes = new Set([
  'lux/agents/keys',
  'lux/panel/agents/keys',
  'lux/token',
  'lux/revoke',
  'auth/login',
  'auth/login/2fa',
  'auth/logout',
  'auth/refresh',
])
function install(server) {
  server.middlewares.use('/lux/callback', (req, res) => {
    if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:' + req.socket.localPort) {
      res.writeHead(403)
      res.end()
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'none'; script-src 'unsafe-inline'; frame-ancestors 'none'",
    })
    res.end(`<!doctype html><meta charset=utf-8><title>LUX-Switch</title><h2>LUX-Switch</h2><p>请返回应用查看登录结果，可关闭此页面。</p><script>
      const q=location.search;history.replaceState(null,'','/lux/callback');
      const bus=new BroadcastChannel('lux-'+new URLSearchParams(q).get('state'));bus.postMessage(q);bus.close()
    </script>`)
  })
  server.middlewares.use('/api/v1', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    const end = (code, data = '{}') => {
      res.statusCode = code
      res.end(data)
    }
    const host = '127.0.0.1:' + req.socket.localPort
    const post = req.method === 'POST'
    if (
      req.headers.host !== host ||
      req.headers['x-lux-client'] !== 'desktop' ||
      req.headers['sec-fetch-site'] !== 'same-origin' ||
      (post && req.headers.origin !== 'http://' + host)
    )
      return end(403)
    try {
      const url = new URL(req.url, 'http://' + host)
      const route = url.pathname.slice(1)
      if (
        !(post
          ? writes.has(route) && !url.search
          : req.method === 'GET' &&
            (reads.has(route) ||
              route === 'lux/jwks' ||
              (route.startsWith('lux/') && reads.has(route.slice(4))))) ||
        url.search.length > 300
      )
        return end(403)
      const headers = {
        Accept: 'application/json',
        'Accept-Language': 'zh-CN',
        'User-Agent': 'LUX-Switch/0.5.2',
      }
      if (req.headers.authorization?.startsWith('Bearer '))
        headers.Authorization = req.headers.authorization
      let body
      if (post) {
        headers['Content-Type'] = ['lux/token', 'lux/revoke'].includes(route)
          ? 'application/x-www-form-urlencoded'
          : 'application/json'
        const chunks = []
        let bytes = 0
        for await (const chunk of req) {
          bytes += chunk.length
          if (bytes > 16384) return end(413)
          chunks.push(chunk)
        }
        body = Buffer.concat(chunks)
      }
      const response = await fetch('https://www.claudeip.online/api/v1/' + route + url.search, {
        method: req.method,
        headers,
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      })
      if (!response.headers.get('content-type')?.includes('application/json'))
        return end(response.ok ? 502 : response.status)
      end(response.status, Buffer.from(await response.arrayBuffer()))
    } catch {
      end(502)
    }
  })
}
export default defineConfig({
  server: { host: '127.0.0.1', cors: false },
  preview: { host: '127.0.0.1', cors: false },
  plugins: [{ name: 'lux-preview', configureServer: install, configurePreviewServer: install }],
})
