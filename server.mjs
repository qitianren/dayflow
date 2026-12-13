import { Guard } from './local/protection.mjs'
import { day, clock, timerSegments } from './shared.mjs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { join, extname, resolve } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { DataRoot } from './local/backup.mjs'
import { error, sha } from './local/db.mjs'

const dist = fileURLToPath(new URL('./dist/', import.meta.url))
const root = resolve(process.env.DAYFLOW_HOME || join(process.env.LOCALAPPDATA || homedir(), 'Dayflow'))
const instance = sha(root).slice(0, 24),
  token = randomUUID(),
  listeners = new Set()
const arg = (n) => process.argv[process.argv.indexOf(n) + 1]
const explicit = process.argv.includes('--port')
const endpoint = join(root, 'endpoint.json')
let preferred = 41826
if (!explicit && fs.existsSync(endpoint))
  try {
    const saved = JSON.parse(fs.readFileSync(endpoint, 'utf8'))
    if (
      saved.instance === instance &&
      Number.isInteger(saved.port) &&
      saved.port >= 1024 &&
      saved.port <= 65535
    )
      preferred = saved.port
  } catch {}
const port = Number(explicit ? arg('--port') : preferred)
let guard,
  policy = 0,
  data,
  origin,
  warning = '',
  alarm
function open() {
  console.log('Dayflow ' + origin)
  if (process.argv.includes('--open') && !process.env.DAYFLOW_NO_BROWSER)
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true }, (e) => {
      if (e) console.error('请在浏览器打开 ' + origin)
    })
}
function broadcast(saved = false) {
  const notification = saved ? 'saved ' + data.id + ' ' + data.store.revision() : 'refresh'
  for (const res of listeners) res.write('data: ' + notification + '\n\n')
}
function snapshot(base) {
  const seq = data.store.revision()
  const delta =
    !guard.mode &&
    base?.epoch === data.id &&
    base.policy === policy &&
    Number.isSafeInteger(base.seq) &&
    base.seq >= 0 &&
    base.seq <= seq &&
    seq - base.seq <= 1000
  return {
    access: guard.info(),
    policy,
    directory: guard.mode ? '' : data.root,
    warning: warning || data.mirrorError || '',
    mirror: guard.mode ? {} : { folder: data.mirror.folder, at: data.mirror.at },
    epoch: data.id,
    seq,
    ...(delta
      ? { from: base.seq, changes: seq === base.seq ? [] : data.store.since(base.seq) }
      : { records: guard.mode === 'full' ? [] : guard.filter(data.store.list()) }),
    backups: guard.mode ? [] : data.list(),
  }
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
const server = http.createServer(async (req, res) => {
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
        return reply({ ...snapshot(base), token })
      }
      if (path === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', Connection: 'keep-alive' })
        res.write('data: ready\n\n')
        listeners.add(res)
        res.on('close', () => listeners.delete(res))
        return
      }
      if (guard.mode && (path.startsWith('/api/') || path.startsWith('/files/'))) error('请先解锁', 403)
      if (path === '/api/health') return reply(data.health())
      if (path === '/api/package') {
        const raw = data.bundle(url.searchParams.get('id'))
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': 'attachment; filename="Dayflow.dayflow"',
        })
        res.end(raw)
        return
      }
      if (path === '/api/history') return reply(data.store.history(url.searchParams.get('id')))
      if (/^\/files\/[a-f0-9]{64}$/.test(path)) {
        const id = path.slice(7),
          a = data.store.get('SELECT mime FROM assets WHERE id=?', id)
        if (!a) error('找不到图片', 404)
        const content = fs.readFileSync(join(data.store.files, id))
        if (a.mime === 'application/octet-stream') res.setHeader('Content-Disposition', 'attachment')
        res.writeHead(200, { 'Content-Type': a.mime })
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
    if (req.headers['x-epoch'] !== data.id) error('数据已恢复，请刷新页面', 409)
    if (guard.mode && path !== '/api/unlock') error('请先解除隐私保护', 403)
    if (path === '/api/import-package') {
      data.receive(raw)
      reply(snapshot())
      broadcast()
      return
    }
    if (path === '/api/upload') return reply({ id: data.store.upload(raw, req.headers['content-type']) })
    const p = JSON.parse(raw)
    if (path === '/api/unlock') {
      guard.unlock(p)
      policy++
    } else if (path === '/api/lock') {
      guard.lock(p.partial)
      policy++
    } else if (path === '/api/security') {
      guard.configure(p)
      policy++
    } else if (path === '/api/pulse') {
      guard.last = Date.now()
      return reply({ ok: true })
    } else if (path === '/api/save') {
      data.store.commit(p.items, p.key)
      if (p.items.some((x) => x.type === 'timer')) {
        heartbeat()
        schedule()
      }
    } else if (path === '/api/backup-location') {
      data.setMirror(p.folder)
    } else if (path === '/api/clean-asset') {
      data.clean(p.id)
    } else if (path === '/api/backup') {
      data.backup()
      warning = ''
    } else if (path === '/api/check') {
      data.inspect(p.id)
      return reply({ ok: true })
    } else if (path === '/api/reset') {
      if (p.seq !== data.store.revision() || p.confirm !== '清空当前记录') error('请核对清空范围', 409)
      guard.verify(p.password)
      data.reset()
      guard = new Guard(data)
      policy++
      schedule()
    } else if (path === '/api/restore') {
      if (p.seq !== data.store.revision() || p.confirm !== '恢复')
        error('当前数据发生变化，请重新核对', 409)
      data.restore(p.id)
      guard = new Guard(data)
      recoverTimer()
      policy++
      schedule()
    } else if (path === '/api/exit') {
      reply({ ok: true })
      setTimeout(stop, 150)
      return
    } else error('未找到操作', 404)
    const saving = path === '/api/save'
    reply(snapshot(saving ? p.base : null))
    broadcast(saving)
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
})
function heartbeat() {
  const run = data?.store.get("SELECT id FROM sessions WHERE status='running'")
  if (run)
    try {
      data.store.run('INSERT OR REPLACE INTO clock_checkpoint VALUES(1,?,?)', run.id, Date.now())
    } catch {
      warning = '计时检查点保存失败'
    }
}
function recoverTimer() {
  const store = data.store,
    checkpoint = store.get('SELECT * FROM clock_checkpoint WHERE k=1')
  const t = store.list().find((x) => x.type === 'timer' && x.started && !x.finished)
  if (!t) return
  const stopAt = Math.max(
    t.started,
    checkpoint?.session === t.id ? Math.min(Date.now(), checkpoint.at_ms) : t.started,
  )
  const periods = timerSegments(t, stopAt)
  const elapsed = periods.reduce((n, [a, b]) => n + b - a, 0)
  if (!t.limit || elapsed < t.limit * 1000)
    store.commit([{ ...t, started: null, periods, elapsed, recovered: true }], randomUUID())
}
function stop() {
  heartbeat()
  for (const r of listeners) r.end()
  server.close()
  data?.store.close()
  process.exit(0)
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
function schedule() {
  clearTimeout(alarm)
  const row = data.store.get("SELECT data FROM documents JOIN sessions USING(id) WHERE status='running'")
  if (row) {
    const t = JSON.parse(row.data)
    if (t.limit && t.started) {
      const wait = t.started + t.limit * 1000 - (t.elapsed || 0) - Date.now()
      alarm = setTimeout(tick, Math.max(50, Math.min(wait, 2147483647)))
    }
  }
}
let notified = ''
function notifyClosed() {
  if (listeners.size || guard.mode || process.platform !== 'win32' || process.env.DAYFLOW_NO_BROWSER)
    return
  const p = data.store.list('preferences')[0]
  if (!p?.desktop) return
  const h = clock(new Date()),
    dt = day() + 'T' + h
  if (
    dt === notified ||
    (p.quietStart &&
      p.quietEnd &&
      (p.quietStart < p.quietEnd
        ? h >= p.quietStart && h < p.quietEnd
        : h >= p.quietStart || h < p.quietEnd))
  )
    return
  const records = data.store.list().filter((x) => !x.deleted)
  if (
    !records.some((x) => x.remind === dt && !['done', 'skipped', 'cancelled'].includes(x.state)) &&
    !(
      h === (p.reviewAt || '22:00') &&
      !records.some((r) => r.type === 'review' && r.day === day() && r.finished)
    )
  )
    return
  notified = dt
  // No user content, passwords or arguments from records enter the Windows process.
  const cmd =
    "Add-Type -AssemblyName System.Windows.Forms; Add-Type -AssemblyName System.Drawing; $n=New-Object System.Windows.Forms.NotifyIcon; $n.Icon=[System.Drawing.SystemIcons]::Information; $n.Visible=$true; $n.ShowBalloonTip(8000,'Dayflow','工作台有一项到期提醒，请打开查看。',[System.Windows.Forms.ToolTipIcon]::Info); Start-Sleep -Seconds 9; $n.Dispose()"
  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', cmd],
    { windowsHide: true },
    (e) => {
      if (e) warning = 'Windows 通知不可用，请查看应用内提醒'
    },
  )
}
function tick() {
  try {
    const changed = data.store.tick(),
      before = data.last,
      previousError = data.mirrorError
    schedule()
    data.auto()
    notifyClosed()
    if (changed || before !== data.last || previousError !== data.mirrorError) broadcast()
  } catch (e) {
    warning = e.status ? e.message : '自动结算或备份失败，请检查数据目录'
    broadcast()
  }
}
async function start(p) {
  if (!fs.existsSync(join(dist, 'index.html')))
    throw Error('缺少界面文件，请在程序目录运行 npm run build')
  const status = await new Promise((resolve) => {
    const failed = (e) => resolve(e)
    server.once('error', failed)
    server.listen(p, '127.0.0.1', () => {
      server.off('error', failed)
      resolve(null)
    })
  })
  if (status) {
    if (status.code !== 'EADDRINUSE') throw status
    origin = 'http://127.0.0.1:' + p
    const found = await fetch(origin + '/identity', {
      signal: AbortSignal.timeout(1200),
      redirect: 'error',
    })
      .then((r) => r.json())
      .catch(() => null)
    if (found?.app === 'dayflow' && found.instance === instance) {
      open()
      return
    }
    if (!explicit && p !== 0) return start(0)
    throw new Error('端口被占用，请在空闲端口启动')
  }
  origin = 'http://127.0.0.1:' + server.address().port
  data = new DataRoot(root)
  guard = new Guard(data)
  if (!explicit)
    fs.writeFileSync(endpoint, JSON.stringify({ instance, port: server.address().port }), { flush: true })
  recoverTimer()
  setInterval(heartbeat, 15000).unref()
  setInterval(() => {
    if (guard.idle()) {
      guard.lock()
      policy++
      broadcast()
    }
  }, 5000).unref()
  tick()
  setInterval(tick, 30000).unref()
  setInterval(() => {
    for (const res of listeners) res.write(': keepalive\n\n')
  }, 18000).unref()
  open()
}
start(port).catch((e) => {
  console.error(e.message)
  process.exit(1)
})
