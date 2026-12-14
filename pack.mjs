import { appVersion } from './shared.mjs'
import { zipSync, unzipSync } from 'fflate'
import {
  existsSync,
  readFileSync,
  writeFileSync,
  copyFileSync,
  mkdirSync,
  readdirSync,
  statSync,
} from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
assert.equal(process.platform, 'win32')
assert.equal(process.arch, 'x64')
const digest = (b) => createHash('sha256').update(b).digest('hex')
const filename = `Dayflow-${appVersion}-Windows-x64.zip`
const output = process.env.DAYFLOW_OUTPUT || 'output'
mkdirSync(output, { recursive: true })
const folder = join(output, filename)
mkdirSync('runtime', { recursive: true })
const bin = 'runtime/node.exe'
if (!existsSync(bin) || digest(readFileSync(bin)) !== digest(readFileSync(process.execPath)))
  copyFileSync(process.execPath, bin)
const items = {}
for (const f of [
  'server.mjs',
  'shared.mjs',
  '启动 Dayflow.cmd',
  '使用说明.md',
  bin,
  'local/schema-v1.json',
  'local/db.mjs',
  'local/projections.mjs',
  'local/error.mjs',
  'local/service.mjs',
  'local/http.mjs',
  'local/background.mjs',
  'domain/settlement.mjs',
  'local/backup.mjs',
  'local/protection.mjs',
  'local/Dayflow.ico',
  'dist/index.html',
  ...readdirSync('dist/assets').map((x) => 'dist/assets/' + x),
])
  items['Dayflow/' + f] = readFileSync(f)
let licenses =
  'Dayflow · Personal local use · Windows x64 · Node.js ' +
  process.versions.node +
  '\nhttps://github.com/nodejs/node/blob/' +
  process.version +
  '/LICENSE\n'
const seen = new Set()
function credit(pkg, root = 'node_modules') {
  const dir = join(root, pkg)
  if (seen.has(dir) || !existsSync(join(dir, 'package.json'))) return
  seen.add(dir)
  const m = JSON.parse(readFileSync(join(dir, 'package.json')))
  licenses += '\n' + pkg + ' ' + m.version + ' · ' + m.license + ' · ' + (m.homepage || '') + '\n'
  const text = readdirSync(dir).find((x) => /^licen[cs]e(\..*)?$/i.test(x))
  if (text && statSync(join(dir, text)).isFile()) licenses += readFileSync(join(dir, text), 'utf8')
  for (const d of Object.keys(m.dependencies || {}))
    credit(d, existsSync(join(dir, 'node_modules', d)) ? join(dir, 'node_modules') : 'node_modules')
}
for (const name of [
  'react',
  'react-dom',
  'lucide-react',
  '@toast-ui/editor',
  'dompurify',
  'highlight.js',
  'katex',
])
  credit(name)
items['Dayflow/THIRD-PARTY.txt'] = Buffer.from(licenses)
const zip = zipSync(items, { level: 6 })
const copied = unzipSync(zip)
for (const [n, b] of Object.entries(items)) assert.equal(digest(copied[n]), digest(b))
writeFileSync(folder, zip)
writeFileSync(folder + '.sha256', digest(zip) + '  ' + filename + '\n')
console.log('ZIP verified', Object.keys(copied).length, zip.length, digest(zip))
