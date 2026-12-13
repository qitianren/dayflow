import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { day, shift } from '../shared.mjs'
import { parsePlan, searchIndex, matches } from '../flow.mjs'
function root(t) {
  const dir = resolve('tmp')
  mkdirSync(dir, { recursive: true })
  const path = mkdtempSync(join(dir, '隔离测试 '))
  t.after(() => {
    if (path.startsWith(join(dir, '隔离测试 ')))
      rmSync(path, { force: true, recursive: true, maxRetries: 4 })
  })
  return path
}
async function run(home) {
  const proc = spawn(process.execPath, ['server.mjs', '--port', '0'], {
    env: { ...process.env, DAYFLOW_HOME: home },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const exited = once(proc, 'exit')
  const line = await Promise.race([
    once(proc.stdout, 'data').then(([b]) => String(b)),
    exited.then(() => {
      throw Error('服务启动失败')
    }),
  ])
  const url = line.trim().split(' ')[1]
  const state = () => fetch(url + '/api/state').then((r) => r.json())
  const post = async (route, body, auth) => {
    const { epoch, token } = auth || (await state())
    return fetch(url + '/api/' + route, {
      method: 'POST',
      headers: { Origin: url, 'Content-Type': 'application/json', 'x-dayflow': token, 'x-epoch': epoch },
      body: JSON.stringify(body),
    })
  }
  return {
    url,
    state,
    post,
    async crash() {
      proc.kill('SIGKILL')
      await exited
    },
    async stop() {
      if (proc.exitCode === null) {
        await post('exit', {})
        await exited
      }
    },
  }
}

test('快速计划解析半点、起止时间、无时间任务与跨日保护', () => {
  const d = '2026-12-31'
  assert.deepEqual(parsePlan('明天下午3点半 整理文档 30分钟', d, d), {
    day: '2027-01-01',
    title: '整理文档',
    start: '15:30',
    end: '16:00',
    issue: '',
  })
  assert.deepEqual(parsePlan('下午3点到4点半 评审', d, d), {
    day: d,
    title: '评审',
    start: '15:00',
    end: '16:30',
    issue: '',
  })
  assert.deepEqual(parsePlan('09:15 - 11:30 代码评审', d, d), {
    day: d,
    title: '代码评审',
    start: '09:15',
    end: '11:30',
    issue: '',
  })
  assert.equal(parsePlan('半小时散步', d).title, '半小时散步')
  assert.ok(parsePlan('23:30 跑步 60分钟', d).issue)
  assert.ok(parsePlan('25:70 会议', d).issue)
})
test('组合关键词、模块与日期筛选，排除回收站和加密内容', () => {
  const data = searchIndex([
    { type: 'note', title: '开发', body: 'React 学习', day: '2026-01-02' },
    { type: 'note', title: '开发', body: 'React', deleted: 23, day: '2026-01-02' },
    { type: 'vault', title: '开发', body: 'React', day: '2026-01-02' },
    { type: 'task', title: 'React 开发', day: '2026-01-03' },
    { type: 'task', title: '其他工作', checks: [{ s: '检查客户端' }], day: '2026-01-03' },
  ])
  const terms = ['react', '开发']
  assert.deepEqual(
    matches(data, terms).map((x) => x.x.area),
    [1, 2],
  )
  assert.equal(matches(data, ['客户端'])[0].x.title, '其他工作')
  assert.equal(matches(data, terms, '1', '2026-01-02').length, 0)
  assert.equal(matches(data, terms, '2', '2026-01-02').length, 1)
})
test('Edge 原地录入、草稿续写、键盘搜索、撤销、直接专注和侧栏设置', async (t) => {
  const s = await run(root(t))
  let b
  try {
    b = await chromium.launch({ channel: 'msedge', headless: true })
    const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
    p.setDefaultTimeout(6000)
    const errors = []
    p.on('pageerror', (err) => {
      errors.push(err.message)
      console.log(err.message)
    })
    await p.goto(s.url)
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const press = (k) => p.keyboard.press(k)
    const dialog = p.getByRole('dialog')
    const closed = () => dialog.waitFor({ state: 'hidden' })
    const quick = p.getByLabel('速记计划')
    await p.locator('.weekStrip').waitFor()
    await press('Alt+n')
    await quick.fill('今天 09:15-10:30 检查交互')
    await press('Escape')
    await closed()
    await press('Alt+n')
    assert.equal(await quick.inputValue(), '今天 09:15-10:30 检查交互')
    await p.getByLabel('快速录入模块').selectOption('dev')
    await press('Enter')
    await closed()
    await p.getByLabel('完成 检查交互', { exact: true }).waitFor()
    const task = (await s.state()).records.find((x) => x.type === 'task')
    assert.equal(task.source, 'dev')
    assert.equal(task.end, '10:30')
    await press('Alt+n')
    await quick.fill('09:45 快速复核')
    await p.locator('.conflictHint').waitFor()
    await dialog.getByRole('button', { name: '便签', exact: true }).click()
    const note = p.getByLabel('速记便签')
    await note.fill('整理反馈\n检查交互记录')
    await press('Control+Enter')
    await closed()
    await p.locator('.recent').filter({ hasText: '整理反馈' }).waitFor()
    assert.ok(await p.locator('.homePlan').isVisible())
    await press('Control+k')
    const input = p.getByLabel('搜索内容')
    await input.fill('检查交互')
    assert.equal(await p.locator('.hit').count(), 2)
    assert.ok((await p.locator('.hit mark').count()) >= 2)
    await press('ArrowDown')
    await press('Enter')
    await p.getByLabel('便签正文').waitFor()
    await p.locator('.linkedPreview .activeBlock').filter({ hasText: '检查交互记录' }).waitFor()
    assert.match(await p.getByLabel('便签正文').inputValue(), /检查交互记录/)
    await press('Control+k')
    await input.fill('首页总览')
    await press('Enter')
    await p.locator('.weekStrip').waitFor()
    await click('开始专注 检查交互')
    const timer = p.locator('.top .timerBtn')
    await timer.waitFor()
    const first = await timer.innerText()
    await p.waitForFunction((v) => document.querySelector('.timerBtn')?.innerText !== v, first)
    await click('暂停')
    await click('结束')
    await timer.waitFor({ state: 'hidden' })
    await click('快速新增')
    await dialog.getByRole('button', { name: '饮水 250 ml', exact: true }).click()
    await closed()
    await click('撤销')
    await p.getByText('已撤销', { exact: true }).waitFor()
    assert.ok((await s.state()).records.find((x) => x.type === 'water').deleted)
    await click('收起或展开侧栏')
    await p.reload()
    await p.locator('.app.compact').waitFor()
    await click('切换深浅主题')
    await p.locator('.app.dark').waitFor()
    await p.locator('nav').getByLabel('今日计划').click()
    const field = p.getByLabel('快速添加计划')
    await field.fill('后天 14:00 回访')
    await press('Enter')
    await p
      .locator('.toast')
      .filter({ hasText: '已加入 ' + shift(day(), 2) + ' 的计划' })
      .waitFor()
    assert.equal(await field.inputValue(), '')
    await field.fill('明天上午10点 整理报告')
    await press('Shift+Enter')
    await dialog.waitFor()
    assert.equal(await dialog.getByLabel('计划名称').inputValue(), '整理报告')
    await press('Control+Enter')
    await closed()
    assert.equal(await field.inputValue(), '')
    await press('Control+k')
    await input.fill('不存在的结果')
    await p.locator('.noHits').waitFor()
    await press('Escape')
    await closed()
    assert.equal(await field.evaluate((n) => n === document.activeElement), true)
    const tasks = (await s.state()).records.filter((r) => r.type === 'task')
    assert.equal(tasks.length, 3)
    assert.deepEqual(errors, [])
  } finally {
    await b?.close()
    await s.stop()
  }
})
