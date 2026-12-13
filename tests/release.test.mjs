import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, renameSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { randomUUID } from 'node:crypto'
import { day, at } from '../shared.mjs'
import { DataRoot } from '../local/backup.mjs'
function root(t, close) {
  const dir = resolve('tmp')
  mkdirSync(dir, { recursive: true })
  const path = mkdtempSync(join(dir, '隔离测试 '))
  t.after(() => {
    close?.()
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
import { seriesEdits, comparisonRange, habitProgress, habitRest, shift } from '../shared.mjs'
import { moveBlock, noteBlocks, retainSource } from '../blocks.mjs'
test('本地双份备份、重开、盘符离线回退、重试和导入', (t) => {
  const dir = root(t, () => data.store.close()),
    home = join(dir, '工作区'),
    folder = join(dir, '我的 备份')
  mkdirSync(folder)
  let data = new DataRoot(home)

  const item = { type: 'note', id: 'n', title: '测试', body: '第一份' }
  data.store.commit([item], 'a')
  for (const dir of ['relative', home, join(home, 'stores'), join(folder, 'missing')])
    assert.throws(() => data.setMirror(dir))
  data.setMirror(folder)
  const first = readdirSync(folder)[0]
  assert.match(first, /\.dayflow$/)
  data.store.close()
  data = new DataRoot(home)
  assert.equal(data.mirror.folder, folder)
  assert.throws(() => data.setMirror(join(folder, 'not-found')))
  assert.equal(data.mirror.folder, folder)
  data.store.commit([{ ...data.store.list('n')[0], body: '第二份' }], 'b')
  renameSync(folder, folder + ' offline')
  data.auto()
  assert.match(data.mirrorError, /第二备份/)
  assert.equal(data.list().filter((m) => m.kind === 'auto').length, 1)
  renameSync(folder + ' offline', folder)
  data.retryAt = 0
  data.auto()
  assert.equal(data.mirrorError, '')
  const second = readdirSync(folder).find((x) => x !== first)
  const id = data.receive(readFileSync(join(folder, second)))
  data.reset()
  data.restore(id)
  assert.equal(data.store.list('n')[0].body, '第二份')
  data.setMirror('')
  assert.equal(readdirSync(folder).length, 2)
})
test('单附件清理保护历史、回收站、最近上传与并发新增引用，安全备份可恢复', (t) => {
  const data = new DataRoot(root(t, () => data.store.close()))

  const s = data.store
  const [old, live, unused, stale] = [1, 2, 3, 4].map((i) => s.upload(Buffer.from([i]), 'image/png'))
  s.run('UPDATE assets SET created_ms=0')
  s.upload(Buffer.from([5]), 'image/png')
  s.commit([{ id: 'n', title: '历史', type: 'note', body: '![](/files/' + old + ')' }], 'a')
  s.commit([{ ...s.list('n')[0], body: '现在', images: [live], deleted: Date.now() }], 'b')
  assert.deepEqual(
    data
      .health()
      .unused.map((x) => x.id)
      .sort(),
    [stale, unused].sort(),
  )
  s.commit([{ id: 'preferences', title: '设置', type: 'settings', wall: stale }], 'c')
  assert.throws(() => data.clean(stale))
  data.clean(unused)
  assert.equal(data.health().assets.length, 4)
  data.restore(data.list().find((x) => x.kind === 'before-clean').id)
  assert.equal(data.health().assets.length, 5)
  assert.deepEqual(data.health().missing, [])
})
test('修改首条、跳过日期、调期后按原槽位修改未来系列和幂等补建', (t) => {
  const d = new DataRoot(root(t, () => s.close())),
    s = d.store

  const save = (rows) => s.commit(rows, randomUUID())
  const get = () => s.list('r')[0]
  save([
    {
      type: 'task',
      id: 'r',
      title: '阅读',
      source: 'life',
      state: 'todo',
      repeat: 'daily',
      day: '2026-02-01',
      except: ['2026-02-03'],
    },
  ])
  save(seriesEdits({ ...get(), title: '临时安排' }, get(), s.list(), 'one'))
  s.tick(at('2026-02-04', '12:00'))
  const second = s.list().find((x) => x.slot === '2026-02-02')
  assert.equal(second.title, '阅读')
  assert.equal(s.list().length, 3)
  save(seriesEdits({ ...second, day: '2026-02-08' }, second, s.list(), 'one'))
  const fourth = s.list().find((x) => x.slot === '2026-02-04')
  save(
    seriesEdits(
      { ...fourth, title: '新版', repeat: 'interval', interval: 2 },
      fourth,
      s.list(),
      'future',
    ),
  )
  s.tick(at('2026-02-07', '12:00'))
  s.tick(at('2026-02-07', '12:00'))
  assert.equal(s.list().length, 4)
  assert.equal(s.list(second.id)[0].title, '阅读')
  assert.equal(get().title, '临时安排')
  assert.equal(s.list().find((x) => x.slot === '2026-02-06').title, '新版')
})
test('周期习惯、暂停恢复、闰年和同期对齐', () => {
  const h = {
    cycle: 'month',
    monthly: 20,
    from: '2024-02-01',
    rest: 'days',
    days: [1, 3, 5],
    pause: '2024-02-05',
    resume: '2024-02-12',
  }
  const result = habitProgress(h, ['', '', '', '2024-02-13'], () => true)
  assert.equal(result.dates.length, 29)
  assert.equal(result.goal, 9)
  assert.equal(result.count, result.goal)
  assert.ok(habitRest({ ...h, rest: 'interval', every: 3 }, '2024-02-02'))
  assert.ok(!habitRest({ ...h, rest: 'interval', every: 3 }, '2024-02-04'))
  assert.deepEqual(comparisonRange('2024-02-01', '2024-02-29', '2024-02-29', '月报', true)[1], [
    '2023-02-01',
    '2023-02-28',
  ])
  assert.deepEqual(comparisonRange('2026-03-01', '2026-03-31', '2026-03-16', '月报')[1], [
    '2026-02-01',
    '2026-02-16',
  ])
  assert.equal(comparisonRange('2026-12-01', '2026-12-31', '2026-11-30', '月报'), null)
})
test('段落移动保持多行公式、代码、表格和换行，富文本保留未修改内容', () => {
  const fence = '\x60\x60\x60js\nlet a=1\n\nlet b=2\n\x60\x60\x60'
  const src = '标题\n\n' + fence + '\n\n$$\nx=1\n$$\n\n|a|\n|--|\n'
  assert.equal(noteBlocks(src).length, 4)
  const result = moveBlock(src, 1, 3)
  assert.equal(noteBlocks(result).at(-1).body, fence)
  assert.equal(moveBlock(result, 3, 1), src)
  assert.equal(moveBlock('a\r\n\r\nb', 0, 1), 'b\r\n\r\na')
  assert.equal(
    retainSource('__原格式__\n\n旧', '**原格式**\n\n旧', '**原格式**\n\n新'),
    '__原格式__\n\n新',
  )
})

test('Edge 编辑横幅、计划例外、段落定位、月报与第二目录持久化', async (t) => {
  const home = root(t),
    folder = root(t)
  const s = await run(home)
  let browser
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    const p = await browser.newPage({ viewport: { width: 1480, height: 970 } })
    const issues = []
    p.on('pageerror', (e) => {
      issues.push(e.message)
      console.log(e.message)
    })
    p.setDefaultTimeout(6500)
    const nav = (name) => p.locator('nav').getByRole('button', { name }).click()
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    await p.goto(s.url)
    await click('编辑首页')
    const badge = p.locator('.greet')
    const before = await badge.boundingBox()
    await p.mouse.move(before.x + 12, before.y + 15)
    await p.mouse.down()
    await p.mouse.move(before.x + 185, before.y + 20, { steps: 5 })
    await p.mouse.up()
    await click('保存布局')
    await p.getByText('首页布局已保存').waitFor()
    await p.reload()
    await badge.waitFor()
    assert.ok((await badge.boundingBox()).x > before.x + 100)
    await click('编辑首页')
    await click('恢复双栏')
    await click('快速添加计划')
    const modal = p.getByRole('dialog')
    await modal.getByLabel('计划名称').fill('周期检查')
    await modal.getByLabel('开始时间').fill('09:00')
    await modal.getByLabel('结束时间').fill('10:00')
    await modal.getByRole('combobox', { name: '重复', exact: true }).selectOption('daily')
    await modal.locator('.seriesPreview summary').click()
    await modal.getByLabel('跳过日期').fill(shift(day(), 1))
    await click('跳过该日')
    await click('加入计划')
    await modal.waitFor({ state: 'hidden' })
    const task = (await s.state()).records.find((x) => x.type === 'task')
    assert.deepEqual(task.except, [shift(day(), 1)])
    await click('快速添加计划')
    await modal.getByLabel('计划名称').fill('交叉时段')
    await modal.getByLabel('开始时间').fill('09:30')
    await modal.getByLabel('结束时间').fill('10:30')
    await modal.getByRole('combobox', { name: '重复', exact: true }).selectOption('daily')
    await modal.locator('.seriesPreview summary').click()
    await modal.locator('.seriesPreview .alert').first().waitFor()
    assert.equal(await modal.locator('.seriesPreview .alert').count(), 28)
    await click('加入计划')
    await modal.waitFor({ state: 'hidden' })
    await nav('今日计划')
    await click('习惯打卡')
    await click('添加习惯')
    await modal.getByLabel('名称', { exact: true }).fill('月度阅读')
    await modal.getByRole('combobox', { name: '打卡安排' }).selectOption('interval')
    await modal.getByRole('combobox', { name: '统计周期' }).selectOption('month')
    await modal.getByLabel('每隔多少天打卡一次').fill('3')
    await modal.getByLabel('每月目标天数').fill('6')
    await modal.getByRole('button', { name: '保存', exact: true }).click()
    await modal.waitFor({ state: 'hidden' })
    const habit = (await s.state()).records.find((x) => x.type === 'habit')
    assert.equal(+habit.every, 3)
    assert.equal(+habit.monthly, 6)
    await nav('便签')
    await click('新建便签')
    await p.getByLabel('便签正文').fill('第一段\n\n第二段')
    await click('段落')
    await click('下移')
    await p.locator('.blockText').first().click()
    assert.equal(await p.getByLabel('便签正文').inputValue(), '第二段\n\n第一段')
    await p.locator('.linkedPreview .md').last().click()
    assert.equal(await p.getByLabel('便签正文').evaluate((e) => e.selectionStart), 5)
    await click('富文本')
    const rich = p.locator('.toastui-editor-ww-container .ProseMirror')
    await rich.click()
    await p.keyboard.press('Control+End')
    await p.keyboard.insertText('加字')
    await click('编辑')
    assert.match(await p.getByLabel('便签正文').inputValue(), /加字/)
    p.once('dialog', (d) => d.accept())
    await click('还原转换前源码')
    assert.equal(await p.getByLabel('便签正文').inputValue(), '第二段\n\n第一段')
    await nav('今日总结')
    await click('月报')
    await click('去年同期')
    await p.locator('.metrics').getByText('完成任务', { exact: true }).waitFor()
    await nav('数据与设置')
    await click('备份与恢复')
    await p.getByText(/第二备份目录 ·/).click()
    await p.getByLabel('已有文件夹的完整路径').fill(folder)
    await click('保存目录并验证')
    await p.getByText('第二份整包已保存并校验').waitFor()
    assert.equal((await s.state()).mirror.folder, folder)
    await click('本地运行')
    await click('检查数据库、附件与操作历史')
    await p.getByText(/清理未引用附件 · 0 个/).waitFor()
    assert.deepEqual(issues, [])
  } finally {
    await browser?.close()
    await s.stop()
  }
})
