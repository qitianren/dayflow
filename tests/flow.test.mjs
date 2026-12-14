import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync, readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { day, shift, scheduleIndex } from '../shared.mjs'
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

test('Edge 首页不预载编辑器，按需渲染代码和公式，富文本加载失败保留正文', async (t) => {
  const s = await run(root(t))
  let browser
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    const p = await browser.newPage()
    p.setDefaultTimeout(10000)
    const loaded = new Set()
    await p.route('**/assets/*.js', (route) => {
      const name = new URL(route.request().url()).pathname.split('/').at(-1).split('-')[0]
      loaded.add(name)
      return name === 'Rich' ? route.abort('failed') : route.continue()
    })
    await p.goto(s.url)
    await p.locator('.homePlan').waitFor()
    for (const name of ['Rich', 'Code', 'Formula']) assert.ok(!loaded.has(name))
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    await p.locator('nav').getByLabel('便签').click()
    await click('新建便签')
    const body = '示例\n\n```js\nconst a = 1\n```\n\n$$x^2$$'
    await p.getByLabel('便签正文').fill(body)
    await p.getByText('已保存到本机', { exact: true }).first().waitFor()
    await click('预览')
    await p.locator('.md .hljs code span').first().waitFor()
    await p.locator('.md .katex').first().waitFor()
    assert.ok(loaded.has('Formula') && loaded.has('Code') && !loaded.has('Rich'))
    await click('富文本')
    await p.getByText(/富文本编辑器加载失败/).waitFor()
    await click('编辑')
    assert.equal(await p.getByLabel('便签正文').inputValue(), body)
    assert.equal((await s.state()).records.find((x) => x.type === 'note').body, body)
  } finally {
    await browser?.close()
    await s.stop()
  }
})

test('快捷录入识别中文时间、复合时长和多种连接符', () => {
  const d = '2026-12-13'
  const cases = [
    ['明天下午三点半 整理文档 1小时30分钟', '15:30', '17:00', '整理文档'],
    ['09:00–10:00 周会', '09:00', '10:00', '周会'],
    ['早上八点一刻 晨练半小时', '08:15', '08:45', '晨练'],
    ['下午2点到三点半 评审', '14:00', '15:30', '评审'],
    ['晚上九点 读书，持续一小时半', '21:00', '22:30', '读书'],
    ['上午 9 点 整理文件 1 小时 30 分钟', '09:00', '10:30', '整理文件'],
    ['整理3点建议', '', '', '整理3点建议'],
    ['记录一点想法', '', '', '记录一点想法'],
    ['明天下午一点开会', '13:00', '', '开会'],
    ['阅读第一章', '', '', '阅读第一章'],
  ]
  for (const [s, a, b, title] of cases) {
    const p = parsePlan(s, d, d)
    assert.deepEqual([p.start, p.end, p.title], [a, b, title], s)
  }
  assert.ok(parsePlan('晚上十一点 读书两小时', d, d).issue)
})

test('排程预览覆盖尚未生成的重复项，并排除调期、跳过日期和回收站', () => {
  const origin = '2026-12-13'
  const root = {
    id: 'r',
    type: 'task',
    day: origin,
    title: '例会',
    state: 'todo',
    repeat: 'daily',
    start: '09:00',
    end: '10:00',
    except: [shift(origin, 2)],
  }
  const row = {
    ...root,
    id: 'child',
    slot: shift(origin, 1),
    day: shift(origin, 3),
    repeatOf: root.id,
    originDay: origin,
  }
  const deleted = { ...row, id: 'removed', slot: shift(origin, 4), day: shift(origin, 4), deleted: 42 }
  const conflicts = scheduleIndex([root, row, deleted])
  const found = conflicts({ start: '09:30', end: '10:30' }, origin, shift(origin, 5))
  assert.equal(found.has(shift(origin, 1)), false)
  assert.equal(found.has(shift(origin, 2)), false)
  assert.equal(found.get(shift(origin, 3)).length, 2)
  assert.equal(found.has(shift(origin, 4)), false)
  assert.equal(found.get(shift(origin, 5))[0].projected, true)
  assert.equal(conflicts({ start: '10:00' }, origin, shift(origin, 7)).size, 0)
})

test('增量同步包含修改和删除，旧修订回退整库，锁定后清空可见记录', async (t) => {
  const s = await run(root(t))
  try {
    const first = await s.state()
    const seed = Array.from({ length: 100 }, (_, n) => ({
      type: 'note',
      id: 'n' + n,
      title: '便签' + n,
      body: '长文本'.repeat(200),
    }))
    assert.ok((await s.post('save', { key: randomUUID(), items: seed }, first)).ok)
    const base = await s.state()
    const query = '/api/state?epoch=' + base.epoch + '&policy=' + base.policy + '&since='
    const get = (seq) => fetch(s.url + query + seq).then((r) => r.json())
    const note = base.records[0]
    const res = await s.post(
      'save',
      {
        base: { epoch: base.epoch, seq: base.seq, policy: base.policy },
        key: randomUUID(),
        items: [{ ...note, body: '更新内容' }],
      },
      base,
    )
    const patch = await res.json()
    assert.equal(patch.records, undefined)
    assert.equal(patch.changes.length, 1)
    assert.equal(patch.changes[0].body, '更新内容')
    const size = (x) => Buffer.byteLength(JSON.stringify(x))
    const full = await s.state()
    assert.ok(size(patch) < size(full) / 10)
    console.log('100 条便签修改一条，完整状态与增量响应字节数', size(full), size(patch))
    assert.equal((await get(patch.seq)).changes.length, 0)
    const deleted = { ...base.records[1], deleted: Date.now() }
    await s.post('save', { key: randomUUID(), items: [deleted] }, base)
    const changed = await get(base.seq)
    assert.equal(changed.changes.length, 2)
    assert.ok(changed.changes.find((r) => r.id === deleted.id).deleted)
    assert.equal((await get(-2)).records.length, 100)
    assert.equal((await get(changed.seq + 1)).records.length, 100)
    await s.post('lock', {}, base)
    const locked = await get(base.seq)
    assert.deepEqual(locked.records, [])
    assert.equal(locked.changes, undefined)
    await s.post('unlock', {}, base)
    assert.equal((await get(base.seq)).records.length, 100)
  } finally {
    await s.stop()
  }
})

test('Edge 断开保存响应不重复写入，失败后跨页重试，另一窗口同步正文', async (t) => {
  const s = await run(root(t))
  let b
  try {
    b = await chromium.launch({ channel: 'msedge', headless: true })
    const ctx = await b.newContext(),
      p = await ctx.newPage(),
      peer = await ctx.newPage()
    const errors = []
    for (const page of [p, peer]) {
      page.setDefaultTimeout(8500)
      page.on('pageerror', (err) => errors.push(err.message))
      await page.goto(s.url)
      await page.locator('.homePlan').waitFor()
    }
    const ids = []
    let offline = false
    await p.route('**/api/save', async (route) => {
      ids.push(route.request().postDataJSON().key)
      if (offline) return route.abort('failed')
      if (ids.length === 1) {
        await route.fetch()
        return route.abort('failed')
      }
      await route.continue()
    })
    const field = p.getByLabel('快速备忘')
    await field.fill('模拟响应丢失')
    await p.getByText('已保存到本机', { exact: true }).first().waitFor()
    assert.equal(ids.length, 2)
    assert.equal(ids[0], ids[1])
    await peer.locator('.recent').filter({ hasText: '模拟响应丢失' }).waitFor()
    offline = true
    await field.fill('跨页重试后同步')
    await p.getByText('1 处编辑尚未保存').waitFor()
    await p.locator('nav').getByLabel('今日总结').click()
    await p.locator('.summaryText').waitFor()
    const download = p.waitForEvent('download')
    await p.getByRole('button', { name: '导出未保存内容', exact: true }).click()
    const backup = JSON.parse(readFileSync(await (await download).path(), 'utf8'))
    assert.deepEqual(
      backup.map((item) => item.body),
      ['跨页重试后同步'],
    )
    await p.getByText('1 处编辑尚未保存').waitFor()
    assert.equal((await s.state()).records.find((x) => x.type === 'note').body, '模拟响应丢失')
    offline = false
    await p.getByRole('button', { name: '重新保存', exact: true }).click()
    await p.getByText('1 处编辑尚未保存').waitFor({ state: 'hidden' })
    await peer.locator('.recent').filter({ hasText: '跨页重试后同步' }).waitFor()
    const notes = (await s.state()).records.filter((x) => x.type === 'note')
    assert.equal(notes.length, 1)
    assert.equal(notes[0].rev, 2)
    assert.equal(notes[0].body, '跨页重试后同步')
    assert.deepEqual(errors, [])
  } finally {
    await b?.close()
    await s.stop()
  }
})
