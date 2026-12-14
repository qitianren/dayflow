import { join, extname } from 'node:path'
import fs from 'node:fs'
import { error } from './error.mjs'

function payload(action, raw, mime) {
  if (action === 'upload' || action === 'import-package') return { bytes: raw, mime }
  let p
  try {
    p = JSON.parse(raw)
  } catch {
    error('请求内容格式有误', 400)
  }
  if (!p || typeof p !== 'object' || Array.isArray(p)) error('请求内容格式有误', 400)
  return p
}

async function body(req, limit = 5e6) {
  const parts = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) error('文件或内容过大', 413)
    parts.push(chunk)
  }
  return Buffer.concat(parts)
}
export function createHandler({ origin, service, token, instance, listeners, dist }) {
  return async (req, res) => {
    const reply = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json;charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    try {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
      )
      if (
        'http://' + req.headers.host !== origin ||
        (req.headers.origin && req.headers.origin !== origin) ||
        req.headers['sec-fetch-site'] === 'cross-site'
      )
        error('仅允许从本机应用访问', 403)
      const url = new URL(req.url, origin),
        path = url.pathname
      if (req.method === 'GET') {
        if (path === '/identity') return reply({ app: 'dayflow', instance })
        if (path === '/api/state') {
          const q = url.searchParams
          const base =
            q.has('since') && q.has('policy')
              ? { seq: Number(q.get('since')), policy: Number(q.get('policy')), epoch: q.get('epoch') }
              : null
          return reply({ ...service.snapshot(base), token })
        }
        if (path === '/api/events') {
          res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
          res.write('data: ready\n\n')
          listeners.add(res)
          res.on('close', () => listeners.delete(res))
          return
        }
        if (path === '/api/health') return reply(service.read('health'))
        if (path === '/api/package') {
          const raw = service.read('package', url.searchParams.get('id'))
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': 'attachment; filename="Dayflow.dayflow"',
          })
          res.end(raw)
          return
        }
        if (path === '/api/history') return reply(service.read('history', url.searchParams.get('id')))
        if (/^\/files\/[a-f0-9]{64}$/.test(path)) {
          const { mime, content } = service.read('asset', path.slice(7))
          if (mime === 'application/octet-stream') res.setHeader('Content-Disposition', 'attachment')
          res.writeHead(200, { 'Content-Type': mime })
          res.end(content)
          return
        }
        const file = path === '/' ? 'index.html' : path.slice(1)
        if (file !== 'index.html' && !/^assets\/[\w.-]+\.(js|css|svg|woff2?|ttf|png|gif)$/.test(file))
          error('未找到页面', 404)
        const content = fs.readFileSync(join(dist, file))
        res.writeHead(200, {
          'Content-Type': {
            '.html': 'text/html;charset=utf-8',
            '.js': 'text/javascript',
            '.css': 'text/css',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
            '.woff': 'font/woff',
            '.ttf': 'font/ttf',
            '.woff2': 'font/woff2',
          }[extname(file)],
        })
        res.end(content)
        return
      }
      if (req.method !== 'POST' || req.headers['x-dayflow'] !== token || req.headers.origin !== origin)
        error('页面已失效，请刷新重试', 403)
      const raw = await body(
        req,
        path === '/api/import-package'
          ? 512 * 1024 * 1024
          : path === '/api/upload'
            ? 32 * 1024 * 1024
            : 32e6,
      )
      if (!path.startsWith('/api/')) error('未找到操作', 404)
      const action = path.slice(5)
      reply(
        service.execute(
          action,
          req.headers['x-epoch'],
          payload(action, raw, req.headers['content-type']),
        ),
      )
    } catch (e) {
      if (!e.status) console.error(e.code || e.name, e.errcode || '')
      reply(
        {
          message: e.status
            ? e.message
            : e.code === 'ENOSPC'
              ? '空间不足，未保存'
              : e.code === 'ENOENT'
                ? '本地文件缺失，请核对文件位置'
                : '本地操作未完成，请检查输入和存储状态',
        },
        e.status || 500,
      )
    }
  }
}
