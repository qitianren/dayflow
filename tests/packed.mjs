import { appVersion } from '../shared.mjs'
import { unzipSync } from 'fflate'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
const output = process.env.DAYFLOW_OUTPUT || 'output'
const dir = mkdtempSync(resolve('tmp', '纯离线 中文环境 '))
const home = join(dir, '我的数据')
const cwd = join(dir, 'Dayflow')
let url
const system = process.env.SystemRoot
const env = {
  ...process.env,
  DAYFLOW_HOME: home,
  DAYFLOW_NO_BROWSER: '1',
  PATH: system + '\\System32;' + system + '\\System32\\WindowsPowerShell\\v1.0;' + system,
}
const start = () =>
  execFileSync(process.env.ComSpec, ['/d', '/c', 'call "启动 Dayflow.cmd"'], {
    cwd,
    env,
    windowsVerbatimArguments: true,
    windowsHide: true,
    timeout: 25000,
    stdio: 'inherit',
  })
const state = async () => {
  const endpoint = JSON.parse(readFileSync(join(home, 'endpoint.json'), 'utf8'))
  url = 'http://127.0.0.1:' + endpoint.port
  const s = await fetch(url + '/api/state').then((r) => r.json())
  assert.equal(s.directory, home)
  return s
}
async function stop() {
  const s = await state()
  await fetch(url + '/api/exit', {
    method: 'POST',
    headers: { 'x-dayflow': s.token, 'x-epoch': s.epoch, Origin: url },
    body: '{}',
  })
  await new Promise((r) => setTimeout(r, 800))
}
let browser
try {
  for (const [path, bytes] of Object.entries(
    unzipSync(readFileSync(join(output, `Dayflow-${appVersion}-Windows-x64.zip`))),
  )) {
    const target = resolve(dir, path)
    assert.ok(target.startsWith(cwd + '\\'))
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes)
  }
  start()
  const a = await state()
  assert.equal(a.records.length, 0)
  start()
  assert.equal((await state()).token, a.token)
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } })
  const net = []
  await p.route('**/*', (route) => {
    if (
      !route
        .request()
        .url()
        .startsWith(url + '/')
    ) {
      net.push(route.request().url())
      return route.abort()
    }
    return route.continue()
  })
  await p.goto(url)
  await p.getByLabel('快速备忘').waitFor({ timeout: 8000 })
  await p.screenshot({ path: join(output, `Dayflow-${appVersion}-离线版首页.png`) })
  await p.getByLabel('快速备忘').fill('完整离线交付测试')
  await p.getByText('已保存到本机', { exact: true }).first().waitFor({ timeout: 8000 })
  await p.goto('about:blank')
  await stop()
  start()
  assert.equal((await state()).records[0].body, '完整离线交付测试')
  await p.goto(url)
  await p.locator('.recent').filter({ hasText: '完整离线交付测试' }).waitFor({ timeout: 8000 })
  // Exercise the three lazy entry points using the files extracted from the ZIP.
  p.setDefaultTimeout(10000)
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
  await p.locator('nav').getByLabel('便签').click()
  await click('新建便签')
  await p.getByLabel('便签正文').fill('```js\nconst ok = true\n```\n\n$$a+b$$')
  await p.getByText('已保存到本机', { exact: true }).first().waitFor()
  await click('预览')
  await p.locator('.md .hljs code span').first().waitFor()
  await p.locator('.md .katex').first().waitFor()
  await click('富文本')
  await p.locator('.toastui-editor-ww-container .ProseMirror').waitFor()
  assert.deepEqual(net, [])
  console.log(
    'PASS: isolated ZIP, no global Node on PATH, no external browser requests, Chinese path, empty start, duplicate start, persistence, restart and lazy editors',
  )
} finally {
  await browser?.close()
  await stop().catch(() => {})
  if (dir.startsWith(resolve('tmp', '纯离线 中文环境 ')))
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
}
