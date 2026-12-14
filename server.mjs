import { createService } from './local/service.mjs'
import { createHandler } from './local/http.mjs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { DataRoot } from './local/backup.mjs'
import { sha } from './local/db.mjs'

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
let service, origin, keepalive
const server = http.createServer()
function open() {
  console.log('Dayflow ' + origin)
  if (process.argv.includes('--open') && !process.env.DAYFLOW_NO_BROWSER)
    execFile('rundll32.exe', ['url.dll,FileProtocolHandler', origin], { windowsHide: true }, (e) => {
      if (e) console.error('请在浏览器打开 ' + origin)
    })
}
function stop() {
  clearInterval(keepalive)
  for (const r of listeners) r.end()
  server.close()
  service?.close()
  process.exit(0)
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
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
  service = createService(new DataRoot(root), {
    stop,
    hasClients: () => listeners.size > 0,
    publish(message) {
      for (const res of listeners) res.write('data: ' + message + '\n\n')
    },
  })
  server.on('request', createHandler({ origin, service, token, instance, listeners, dist }))
  if (!explicit)
    fs.writeFileSync(endpoint, JSON.stringify({ instance, port: server.address().port }), { flush: true })
  service.start()
  keepalive = setInterval(() => {
    for (const res of listeners) res.write(': keepalive\n\n')
  }, 18000).unref()
  open()
}
start(port).catch((e) => {
  console.error(e.message)
  process.exit(1)
})
