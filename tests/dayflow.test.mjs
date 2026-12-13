import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { day, at, durationOn } from '../shared.mjs'
import { DataRoot } from '../local/backup.mjs'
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
test('跨日计时、游戏刷新、结算、请求去重和并发回滚', (t) => {
  const store = new DataRoot(root(t)).store
  try {
    const a = '2026-12-11',
      b = '2026-12-12',
      start = at(a, '23:59')
    const task = { type: 'task', id: 'dev', title: '开发任务', source: 'dev', day: a, state: 'todo' }
    const game = {
      ...task,
      id: 'gametask',
      title: '每日活动',
      source: 'play',
      repeat: 'daily',
      reset: '06:00',
    }
    const timer = {
      id: 'timer',
      type: 'timer',
      title: '专注',
      kind: 'focus',
      started: start,
      elapsed: 0,
      periods: [],
      limit: 120,
    }
    const input = [task, game, timer]
    store.commit(input, '1', start)
    store.commit(input, '1', start)
    assert.equal(store.list().length, 3)
    assert.throws(
      () => store.commit([{ ...task, id: 'extra' }, task], '2'),
      (e) => e.status === 409,
    )
    assert.equal(store.list('extra').length, 0)
    store.tick(at(b, '03:59'))
    const r = store.list('timer')[0]
    assert.equal(r.finished, at(b, '00:01'))
    assert.equal(durationOn(r, a), 60)
    assert.equal(durationOn(r, b), 60)
    assert.equal(store.list('dev')[0].day, a)
    store.tick(at(b, '04:00'))
    assert.equal(store.list('dev')[0].day, b)
    assert.equal(store.list().length, 3)
    store.tick(at(b, '06:00'))
    store.tick(at(b, '06:01'))
    assert.equal(store.list().length, 4)
    assert.equal(store.list('dev')[0].moves.length, 1)
  } finally {
    store.close()
  }
})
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
test('Edge 离线流程，便签、图片、计划、撤销、复盘、程序重启和恢复', async (t) => {
  const home = root(t)
  let s = await run(home),
    browser
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } })
    const p = await context.newPage()
    const issues = []
    p.on('pageerror', (e) => issues.push(e.message))
    p.on('request', (r) => {
      if (!r.url().startsWith('http://127.0.0.1:')) issues.push(r.url())
    })
    p.setDefaultTimeout(10000)
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const nav = (name) => p.locator('nav').getByRole('button', { name }).click()
    const saved = () => p.getByText('已保存到本机', { exact: true }).first().waitFor()
    const item = '校对设计草图'
    const peer = await p.context().newPage()
    peer.setDefaultTimeout(10000)
    await peer.goto(s.url + '/#review')
    await peer.locator('.summaryText').waitFor()
    await p.goto(s.url)
    await p.getByLabel('快速备忘').fill(item)
    await saved()
    const bytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
      'base64',
    )
    await p
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: '草图 1.png', mimeType: 'image/png', buffer: bytes })
    await p.locator('.gallery img').waitFor()
    await p.getByTitle('打开便签').click()
    await click('转为计划')
    await click('加入计划')
    await click('完成 ' + item)
    await peer.locator('.summaryText').filter({ hasText: item }).waitFor()
    await click('撤销')
    await peer.locator('.summaryText').filter({ hasText: item }).waitFor({ state: 'detached' })
    await peer.close()
    await click('完成 ' + item)
    await nav('今日总结')
    await p
      .locator('.summaryText')
      .getByText(item, { exact: false })
      .or(p.locator('.summaryText').filter({ hasText: item }))
      .first()
      .waitFor()
    await p.locator('textarea').first().fill('复盘文字独立保存')
    await saved()
    await p.reload()
    await p.locator('textarea').first().waitFor()
    assert.equal(await p.locator('textarea').first().inputValue(), '复盘文字独立保存')
    await nav('便签')
    const body = p.getByLabel('便签正文')
    await body.fill(item + '的修改版')
    await nav('首页总览')
    await p.locator('.recent').filter({ hasText: item }).waitFor()
    const snap = await s.state()
    const note = snap.records.find((x) => x.type === 'note')
    assert.equal(note.body, item + '的修改版')
    assert.equal(snap.records.filter((x) => x.type === 'task').length, 1)
    assert.equal(snap.records.find((x) => x.type === 'task').state, 'done')
    assert.equal(note.images.length, 1)
    assert.equal((await s.post('backup', {})).status, 200)
    const backup = (await s.state()).backups.find((x) => x.kind === 'manual')
    const cache = await p.context().newCDPSession(p)
    await cache.send('Network.clearBrowserCache')
    await p.goto('about:blank')
    await s.stop()
    s = await run(home)
    await p.goto(s.url)
    await nav('便签')
    assert.equal(await body.inputValue(), note.body)
    assert.equal(
      await p.locator('.gallery img').evaluate((img) => img.decode().then(() => img.naturalWidth)),
      1,
    )
    const stale = await s.state()
    await body.fill('新的内容')
    await saved()
    assert.equal((await s.post('save', { key: randomUUID(), items: [note] })).status, 409)
    assert.equal(
      (await s.post('restore', { id: backup.id, seq: stale.seq, confirm: '恢复' })).status,
      409,
    )
    const tab = await context.newPage()
    tab.setDefaultTimeout(8000)
    await tab.goto(s.url + '/#notes')
    await tab.getByLabel('便签正文').waitFor()
    let blocked, release
    const pending = new Promise((r) => (blocked = r)),
      resume = new Promise((r) => (release = r))
    await tab.route(
      '**/api/save',
      async (route) => {
        blocked()
        await resume
        await route.continue()
      },
      { times: 1 },
    )
    await tab.getByLabel('便签正文').fill('第二页编辑')
    await pending
    await body.fill('第一页编辑')
    await saved()
    release()
    await tab.getByText('已另存至便签「编辑冲突」').waitFor()
    const records = (await s.state()).records
    assert.equal(records.find((x) => x.id === note.id).body, '第一页编辑')
    assert.equal(records.find((x) => x.tag === '编辑冲突').body, '第二页编辑')
    await tab.close()
    await p.goto('about:blank')
    assert.equal(
      (await s.post('restore', { id: backup.id, seq: (await s.state()).seq, confirm: '恢复' })).status,
      200,
    )
    assert.equal((await s.post('save', { key: randomUUID(), items: [note] }, stale)).status, 409)
    assert.equal((await s.state()).records.find((x) => x.type === 'note').body, note.body)
    const image = await fetch(s.url + '/files/' + note.images[0])
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes)
    assert.deepEqual(issues, [])
  } finally {
    await browser?.close()
    await s.stop()
  }
})
test('损坏备份和缺失原库时保护原有数据', (t) => {
  const dir = root(t),
    data = new DataRoot(dir)
  const note = { type: 'note', id: 'test', title: '检查', body: '第一版' }
  const path = data.store.path
  try {
    const asset = data.store.upload(Buffer.from('mock'), 'image/png')
    data.store.commit([{ ...note, images: [asset] }], 'add')
    data.store.commit([{ ...note, images: [], rev: 1 }], 'remove')
    assert.deepEqual(data.store.history(note.id)[0].images, [asset])
    const backup = data.backup()
    writeFileSync(join(data.copies, backup.id, 'files', asset), 'changed')
    assert.throws(() => data.restore(backup.id), /图片缺失或损坏/)
    assert.equal(data.store.list()[0].body, note.body)
  } finally {
    data.store.close()
  }
  renameSync(path, path + '.missing')
  assert.throws(() => new DataRoot(dir), /原数据库缺失/)
})
test('重复启动复用实例，四个模块录入和设置持久化', async (t) => {
  const home = root(t),
    s = await run(home)
  let browser
  try {
    const proc = spawn(process.execPath, ['server.mjs', '--port', new URL(s.url).port], {
      env: { ...process.env, DAYFLOW_HOME: home },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    const ended = once(proc, 'exit')
    assert.equal(String((await once(proc.stdout, 'data'))[0]).trim(), 'Dayflow ' + s.url)
    assert.equal((await ended)[0], 0)
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    const p = await browser.newPage({ viewport: { width: 1280, height: 840 } })
    const issues = []
    p.on('pageerror', (e) => issues.push(e.message))
    p.setDefaultTimeout(10000)
    await p.goto(s.url)
    const nav = (name) => p.locator('nav').getByRole('button', { name }).click(),
      click = (name) => p.getByRole('button', { name, exact: true }).first().click(),
      modal = p.getByRole('dialog')
    const fill = async (arr, save = '保存') => {
      for (const [j, v] of arr.entries()) if (v) await modal.locator('input').nth(j).fill(v)
      await modal.getByRole('button', { name: save, exact: true }).click()
      await modal.waitFor({ state: 'hidden' })
    }
    await nav('开发工作')
    await click('新建项目')
    await fill(['个人工具'])
    await click('新增工作项')
    await fill(['优化界面'], '加入计划')
    await nav('健身计划')
    await click('记录训练')
    await fill(['力量训练', '45', null, '深蹲', '20', '15'], '保存训练')
    await nav('饮食计划')
    await click('记录餐食')
    await modal.locator('select').nth(1).selectOption({ index: 1 })
    await fill([], '确认食用')
    await click('＋ 250 ml')
    await nav('游戏娱乐')
    await click('添加游戏')
    await fill(['冒险日记', 'PC', '75', '9'])
    await click('记录消费')
    await fill(['购买游戏', null, '23.50'])
    await nav('首页总览')
    await p.locator('.summaries').filter({ hasText: '250 ml' }).waitFor()
    await click('展开数据分析')
    await click('30 天')
    assert.equal(await modal.locator('.dataTable .result').count(), 31)
    await p.keyboard.press('Escape')
    await nav('今日计划')
    await p.locator('.tabs').getByText('习惯打卡').click()
    await click('添加习惯')
    await fill(['补充水分'])
    await p.locator('.habitgrid').waitFor()
    await nav('数据与设置')
    await p.getByPlaceholder('首页问候语使用的名字').fill('小林')
    await click('保存设置')
    await p.getByText('设置已保存').waitFor()
    await p.reload()
    await nav('首页总览')
    await p.locator('.greet').filter({ hasText: '小林' }).waitFor()
    const records = (await s.state()).records
    for (const type of [
      'project',
      'task',
      'workout',
      'meal',
      'water',
      'game',
      'expense',
      'habit',
      'settings',
    ])
      assert.equal(records.filter((r) => r.type === type).length, 1, type)
    assert.deepEqual(issues, [])
  } finally {
    await browser?.close()
    await s.stop()
  }
})

import { goalFor, slots, pity } from '../shared.mjs'
import { readFileSync } from 'node:fs'
import { sha } from '../local/db.mjs'
test('独立周期、训练日目标、抽卡共享与纠正', () => {
  const t = { type: 'task', id: 'one', source: 'fitness', day: '2026-01-30', repeat: 'monthly' }
  assert.deepEqual(slots(t, '2026-04-01'), ['2026-03-30'])
  assert.deepEqual(slots({ ...t, repeat: 'days', week: [6, 0], count: 3 }, '2026-03-01'), [
    '2026-01-31',
    '2026-02-01',
  ])
  assert.deepEqual(
    slots(
      { ...t, repeat: 'after', interval: 3, state: 'done', completed: at('2026-02-01') },
      '2026-02-05',
    ),
    ['2026-02-04'],
  )
  const prefs = { restGoal: { kcal: 1700 }, activeGoal: { kcal: 2000 } }
  assert.equal(goalFor(t.day, prefs, [t]).kcal, 2000)
  assert.equal(goalFor(t.day, prefs, [t, { type: 'target', day: t.day, kcal: 1600 }]).kcal, 1600)
  assert.equal(goalFor(t.day, prefs, []).kcal, 1700)
  const pool = { type: 'pool', id: 'p1', gameId: 'g', shared: 'i', threshold: 80 },
    pool2 = { ...pool, id: 'p2' }
  const draw = { day: t.day, type: 'pull', poolId: 'p1', avatarId: 'u', number: 10, resetAt: 6 }
  assert.deepEqual(
    pity(
      pool2,
      [pool, pool2, draw, { ...draw, avatarId: 'q' }, { ...draw, poolId: 'p2', resetAt: 0 }],
      'u',
    ),
    { total: 20, progress: 14, remaining: 66 },
  )
})
test('旧库兼容、导出整包、异目录迁移、损坏拒绝、模拟磁盘已满', (t) => {
  const a = new DataRoot(root(t)),
    b = new DataRoot(root(t))
  try {
    const image = a.store.upload(Buffer.from('示意附件'), 'application/octet-stream')
    a.store.commit(
      [{ id: 'n', type: 'note', title: '迁移', body: '本地', files: [{ id: image, name: 'a.txt' }] }],
      'request',
    )
    const raw = a.bundle(a.backup().id)
    const id = b.receive(raw)
    b.restore(id)
    assert.equal(b.store.list('n')[0].body, '本地')
    assert.equal(sha(readFileSync(join(b.store.files, image))), image)
    const bad = Buffer.from(raw)
    bad[bad.length - 1] ^= 1
    const previous = b.id
    assert.throws(() => b.receive(bad))
    b.backup = () => {
      throw Object.assign(Error('磁盘不足'), { code: 'ENOSPC' })
    }
    assert.throws(() => b.restore(id), /磁盘不足/)
    assert.equal(b.id, previous)
    assert.equal(b.store.list('n')[0].body, '本地')
  } finally {
    a.store.close()
    b.store.close()
  }
})
test('本机访问保护、跨页锁定、重启、口令校验和受限附件', async (t) => {
  const dir = root(t),
    password = 'local-test-928'
  let s = await run(dir)
  try {
    const { epoch, token } = await s.state()
    const asset = await fetch(s.url + '/api/upload', {
      method: 'POST',
      headers: {
        Origin: s.url,
        'x-dayflow': token,
        'x-epoch': epoch,
        'Content-Type': 'application/octet-stream',
      },
      body: '私密内容',
    }).then((r) => r.json())
    assert.equal(
      (
        await s.post('save', {
          key: 'k',
          items: [{ type: 'note', title: '私密', id: 'test', body: '私密内容', files: [asset] }],
        })
      ).status,
      200,
    )
    assert.equal(
      (await fetch(s.url + '/api/state', { headers: { Origin: 'http://localhost:9999' } })).status,
      403,
    )
    await s.post('security', { password, minutes: 3, modules: ['notes'] })
    await s.post('lock', { partial: true })
    assert.equal((await s.state()).records.length, 0)
    for (const path of ['/api/history?id=test', '/files/' + asset.id, '/api/health'])
      assert.equal((await fetch(s.url + path)).status, 403)
    assert.equal((await s.post('unlock', { password: 'wrong' })).status, 403)
    assert.equal((await s.post('unlock', { password })).status, 200)
    await s.stop()
    s = await run(dir)
    assert.equal((await s.state()).access.mode, 'full')
    assert.equal((await s.state()).records.length, 0)
    await s.post('unlock', { password })
    assert.equal((await s.state()).records[0].body, '私密内容')
  } finally {
    await s.post('unlock', { password }).catch(() => {})
    await s.stop()
  }
})

test('Edge 画布、富文本、加密正文与附件、双页锁定和九个页面', async (t) => {
  const home = root(t),
    s = await run(home)
  let b
  try {
    b = await chromium.launch({ channel: 'msedge', headless: true })
    const ctx = await b.newContext({ viewport: { width: 1440, height: 960 } }),
      p = await ctx.newPage()
    const bad = [],
      errors = []
    await ctx.route('**/*', (r) => {
      if (
        !r
          .request()
          .url()
          .startsWith(s.url + '/')
      ) {
        bad.push(r.request().url().slice(0, 50))
        return r.abort()
      }
      return r.continue()
    })
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.log('UI:', e.message)
    })
    p.setDefaultTimeout(7500)
    await p.goto(s.url)
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const nav = (name) => p.locator('nav').getByRole('button', { name }).click()
    const modal = p.getByRole('dialog')
    await nav('便签')
    await click('新建便签')
    await p.getByLabel('便签正文').fill('## 时间管理\n\n明天的计划')
    await p.getByText('已保存到本机', { exact: true }).first().waitFor()
    await click('富文本')
    await p.locator('.toastui-editor-ww-container .ProseMirror').waitFor()
    await click('编辑')
    assert.match(await p.getByLabel('便签正文').inputValue(), /时间管理/)
    await p.locator('.editor summary').first().click()
    await click('预览 PNG')
    const [imageFile] = await Promise.all([p.waitForEvent('download'),click('保存本页 PNG')])
    assert.equal(readFileSync(await imageFile.path()).subarray(1,4).toString(), 'PNG')
    await p.locator('.imageExport').getByText('关闭').click()
    await click('自由画布')
    await p.locator('.canvas article').waitFor()
    await p.mouse.move(398, 420)
    await p.mouse.down()
    await p.mouse.move(544, 503)
    await p.mouse.up()
    await click('自动排列')
    await click('加密便签')
    await click('新建加密便签')
    const password = '测试 secret 869'
    const secret = '密文内容-X05'
    await modal.getByLabel('独立口令').fill(password)
    await modal.getByLabel('重复口令').fill(password)
    await modal.getByLabel('私密标题').fill('私人标题')
    await modal.getByPlaceholder('加密正文').fill(secret)
    await modal
      .locator('input[type=file]')
      .setInputFiles({ name: '私密文档.txt', mimeType: 'text/plain', buffer: Buffer.from(secret) })
    await modal.getByText(/私密文档/).waitFor()
    await click('加密保存')
    await modal.waitFor({ state: 'hidden' })
    const saved = await s.state()
    assert.ok(saved.records.find((x) => x.type === 'vault'))
    assert.doesNotMatch(JSON.stringify(saved), /密文内容-X05|私人标题|私密文档|测试 secret 869/)
    await p.locator('.result').filter({ hasText: '加密便签' }).first().click()
    await modal.getByLabel('独立口令').fill('incorrect')
    await click('解锁便签')
    await p.getByText('口令错误或密文已损坏').waitFor()
    await modal.getByLabel('独立口令').fill(password)
    await click('解锁便签')
    assert.equal(await modal.getByPlaceholder('加密正文').inputValue(), secret)
    await p.keyboard.press('Escape')
    const peer = await ctx.newPage()
    await peer.goto(s.url + '/#notes')
    await peer.getByLabel('便签正文').waitFor()
    await click('一键隐私锁定')
    await peer.getByText('解锁工作台').waitFor({ timeout: 8000 })
    assert.equal(await peer.getByLabel('便签正文').count(), 0)
    await click('解锁工作台')
    await peer.close()
    for (const [module, tabs] of Object.entries({
      今日计划: ['时间轴', '清单', '周计划', '月历', '四象限', '习惯打卡', '数据统计'],
      便签: ['便签墙', '列表', '时间轴', '自由画布', '引用图谱', '沉浸写作'],
      开发工作: ['项目库', '列表与版本', '工时统计'],
      健身计划: ['训练模板', '成效与对比'],
      饮食计划: ['食谱与采购', '目标与趋势'],
      游戏娱乐: ['活动与成就', '账号与抽卡', '娱乐统计'],
      今日总结: ['周报', '月报', '年度总结'],
      数据与设置: ['隐私保护', '导航与规则', '导入导出', '本地运行'],
    })) {
      await nav(module)
      for (const name of tabs)
        await p.locator('main .tabs').first().getByText(name, { exact: true }).click()
      assert.equal(await p.evaluate(() => document.body.scrollWidth <= window.innerWidth), true, module)
    }
    await nav('首页总览')
    assert.deepEqual(errors, [])
    assert.deepEqual(bad, [])
  } finally {
    await b?.close()
    await s.post('unlock', {})
    await s.stop()
  }
})

test('Edge 真实录入、两组训练、采购与更正、抽卡和游戏任务', async (t) => {
  const home = root(t),
    s = await run(home)
  let b
  try {
    const today = day()
    const task = {
      id: 'exercise-1',
      type: 'task',
      day: today,
      source: 'fitness',
      title: '日常训练',
      state: 'todo',
      routine: { lines: [{ name: '坐姿划船', groups: 3, weight: 10, reps: 10, rest: 30 }] },
    }
    const plan = {
      id: 'lunch',
      type: 'task',
      day: today,
      source: 'food',
      title: '午餐食谱',
      state: 'todo',
      recipe: { lines: [{ name: '燕麦片', grams: 200, base: ['燕麦片', 379, 13.2, 67.7, 6.5] }] },
    }
    const game = { id: 'game1', type: 'game', title: '旅行游戏', status: '在玩' }
    const logged = await s.post('save', { key: 'pre', items: [task, plan, game] })
    assert.equal(logged.status, 200)
    b = await chromium.launch({ channel: 'msedge', headless: true })
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
    p.setDefaultTimeout(8000)
    const issues = []
    p.on('pageerror', (e) => {
      console.log(e.message)
      issues.push(e.message)
    })
    await p.goto(s.url)
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const nav = (name) => p.locator('nav').getByRole('button', { name }).click()
    const modal = p.getByRole('dialog')
    const finish = async (name) => {
      await modal.getByRole('button', { name, exact: true }).click()
      await modal.waitFor({ state: 'hidden' })
    }
    await nav('健身计划')
    await click('录入')
    await modal.getByLabel('训练时间（分钟）').fill('30')
    for (let i = 0; i < 2; i++) {
      await modal.getByPlaceholder('kg', { exact: true }).nth(i).fill('10')
      await modal.getByPlaceholder('次数', { exact: true }).nth(i).fill('9')
      await click('确认第' + (i + 1) + '组')
    }
    p.once('dialog', (d) => d.accept())
    await finish('保存训练')
    await p.getByText('180 kg', { exact: true }).waitFor()
    const data = await s.state()
    assert.equal(data.records.find((x) => x.type === 'workout').sets.length, 2)
    assert.equal(data.records.find((x) => x.id === task.id).state, 'done')
    await nav('饮食计划')
    await click('食谱与采购')
    await p.getByText('燕麦片 200 g').first().click()
    await click('分餐记录')
    await click('完成 午餐食谱')
    await click('待补分量')
    assert.equal((await s.state()).records.filter((x) => x.type === 'meal').length, 0)
    await modal.getByLabel('燕麦片 (g)').fill('150')
    await finish('确认食用')
    await p.getByText('午餐食谱 · 150 g', { exact: false }).first().click()
    await modal.getByLabel('燕麦片 (g)').fill('160')
    await finish('确认食用')
    const meals = (await s.state()).records.filter((x) => x.type === 'meal')
    assert.equal(meals.length, 1)
    assert.equal(meals[0].kcal, 606.4)
    await nav('游戏娱乐')
    await click('账号与抽卡')
    await click('添加角色')
    await modal.getByLabel('名称', { exact: true }).fill('小号')
    await modal.getByLabel('等级').fill('22')
    await finish('保存')
    await click('新建卡池')
    await modal.getByLabel('名称', { exact: true }).fill('测试卡池')
    await modal.getByLabel(/保底次数/).fill('80')
    await finish('保存')
    await click('记录抽卡')
    await modal.getByLabel(/本次最后一次/).fill('6')
    await finish('保存')
    await p.getByText(/距保底 76/).waitFor()
    assert.deepEqual(issues, [])
  } finally {
    await b?.close()
    await s.stop()
  }
})
test('已确认写入后终止独立服务进程，重开时从 WAL 读取正文和图片', async (t) => {
  const dir = root(t)
  let s = await run(dir)
  const { token, epoch } = await s.state(),
    data = Buffer.alloc(120000, 14)
  const aid = await fetch(s.url + '/api/upload', {
    method: 'POST',
    headers: {
      Origin: s.url,
      'x-dayflow': token,
      'x-epoch': epoch,
      'Content-Type': 'application/octet-stream',
    },
    body: data,
  }).then((r) => r.json())
  const payload = {
    key: 'emergency',
    items: [{ id: 'saved', title: '断开测试', type: 'note', body: '重开后仍有内容', files: [aid] }],
  }
  assert.equal((await s.post('save', payload)).status, 200)
  await s.crash()
  s = await run(dir)
  try {
    assert.equal((await s.post('save', payload)).status, 200)
    const records = (await s.state()).records
    assert.equal(records.length, 1)
    assert.equal(records[0].body, '重开后仍有内容')
    assert.equal(
      sha(Buffer.from(await fetch(s.url + '/files/' + aid.id).then((r) => r.arrayBuffer()))),
      aid.id,
    )
  } finally {
    await s.stop()
  }
})
test('模拟三年记录、中文全文和本地大附件的校验恢复', (t) => {
  const a = new DataRoot(root(t))
  try {
    const photos = Array.from({ length: 12 }, (_, i) =>
      a.store.upload(Buffer.alloc(1024 * 1024, i), 'application/octet-stream'),
    )
    for (let batch = 0; batch < 3; batch++) {
      const rows = Array.from({ length: 800 }, (_, i) => ({
        type: 'note',
        id: 'bulk-' + batch + '-' + i,
        title: '日记' + i,
        body: '专注于今天的目标。'.repeat(20) + batch + '/' + i,
        ...(i < 4 ? { files: [{ id: photos[batch * 4 + i] }] } : {}),
      }))
      a.store.commit(rows, 'test-' + batch, at('202' + (4 + batch) + '-01-01'))
    }
    const start = performance.now(),
      list = a.store.list()
    assert.equal(list.length, 2400)
    assert.equal(list.filter((n) => n.body.includes('目标。2/798')).length, 1)
    const query = performance.now()
    const m = a.backup()
    a.restore(m.id)
    assert.equal(a.store.list().length, 2400)
    assert.equal(a.health().missing.length, 0)
    console.log(
      '本机隔离测试，载入和检索 ms',
      Math.round(query - start),
      '备份及恢复校验 ms',
      Math.round(performance.now() - query),
    )
  } finally {
    a.store.close()
  }
})
test('退出时保存专注进度、阻止重复计时、重启后暂停', async (t) => {
  const home = root(t)
  let s = await run(home)
  try {
    const started = Date.now()
    const timer = {
      type: 'timer',
      title: '正在计时',
      id: 'clock',
      kind: 'focus',
      started,
      elapsed: 0,
      periods: [],
      limit: 1500,
    }
    assert.equal((await s.post('save', { key: 'timer', items: [timer] })).status, 200)
    assert.equal(
      (await s.post('save', { key: 'double', items: [{ ...timer, id: 'another' }] })).status,
      400,
    )
    await s.stop()
    s = await run(home)
    const record = (await s.state()).records[0]
    assert.equal(record.recovered, true)
    assert.equal(record.started, null)
    assert.ok(record.elapsed < 10000)
  } finally {
    await s.stop()
  }
})
test('Edge 布局、重复编辑和跨模块专注计时', async (t) => {
  const s = await run(root(t))
  let b
  try {
    b = await chromium.launch({ channel: 'msedge', headless: true })
    const p = await b.newPage({ viewport: { width: 1440, height: 940 } })
    const issues = []
    p.on('pageerror', (e) => {
      issues.push(e.message)
      console.log(e.message)
    })
    p.setDefaultTimeout(8000)
    await p.goto(s.url)
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const nav = (name) => p.locator('nav').getByRole('button', { name }).click()
    await click('编辑首页')
    await click('工作')
    await click('保存布局')
    await p.getByText('首页布局已保存').waitFor()
    await p.reload()
    await p.locator('.widgetGrid').waitFor()
    await click('编辑首页')
    await click('恢复双栏')
    await p.locator('.homePlan').waitFor()
    await click('快速添加计划')
    const modal = p.getByRole('dialog')
    await modal.getByLabel('计划名称').fill('联调步骤')
    await click('加入计划')
    await modal.waitFor({ state: 'hidden' })
    for (let i = 1; i < 4; i++) {
      await p.locator('.taskName').first().click()
      await modal.getByLabel('计划名称').fill('联调步骤 ' + i)
      await click('保存更改')
      await modal.waitFor({ state: 'hidden' })
    }
    await p.getByLabel('专注任务').selectOption({ label: '联调步骤 3' })
    await click('开始专注')
    await click('暂停')
    await nav('今日计划')
    await click('继续')
    await click('全屏专注')
    await p.locator('.fullFocus').getByRole('button', { name: '结束', exact: true }).click()
    await click('退出全屏')
    await nav('首页总览')
    await click('完成 联调步骤 3')
    const state = await s.state()
    const timer = state.records.find((x) => x.type === 'timer')
    assert.ok(timer.finished)
    assert.equal(timer.taskId, state.records.find((x) => x.type === 'task').id)
    assert.equal(state.records.filter((x) => x.type === 'draft' && !x.deleted).length, 0)
    assert.deepEqual(issues, [])
  } finally {
    await b?.close()
    await s.stop()
  }
})
