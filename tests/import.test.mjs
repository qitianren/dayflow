import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { DataRoot } from '../local/backup.mjs'
import { at } from '../shared.mjs'

function create(t) {
  const tmp = resolve('tmp')
  mkdirSync(tmp, { recursive: true })
  const home = mkdtempSync(join(tmp, '批量验证 '))
  const root = new DataRoot(home)
  t.after(() => {
    root.store.close()
    if (home.startsWith(join(tmp, '批量验证 ')))
      rmSync(home, { recursive: true, force: true, maxRetries: 5 })
  })
  return root
}
test('多笔饮水和消费原子导入、重复请求、重置前备份和恢复', (t) => {
  const root = create(t)
  const day = '2026-12-12',
    water = { day, type: 'water', ml: 250, title: '饮水' },
    expense = { day, type: 'expense', amount: 2.53, title: '游戏' }
  const items = [water, water, expense, expense].map((x, i) => ({ ...x, id: 'row' + i }))
  root.store.commit(items, 'batch')
  root.store.commit(items, 'batch')
  assert.equal(root.store.get('select sum(ml) as ml from water').ml, 500)
  assert.equal(root.store.get('select sum(cents) as cost from expenses').cost, 506)
  root.reset()
  assert.equal(root.store.list().length, 0)
  root.restore(root.list().find((x) => x.kind === 'before-reset').id)
  assert.equal(root.store.list().length, 4)
})
test('重复日期移动、手动收尾与自动顺延冲突不重复写入', (t) => {
  const { store } = create(t),
    first = '2026-12-08',
    today = '2026-12-12'
  const item = {
    type: 'task',
    day: first,
    source: 'dev',
    state: 'todo',
    start: '10:00',
    end: '11:00',
    title: '开发',
  }
  store.commit(
    [
      { ...item, id: 'same' },
      { ...item, id: 'reserved', day: today },
      { ...item, id: 'manual', state: 'skipped' },
      { ...item, id: 'repeat', repeat: 'daily' },
    ],
    'initial',
  )
  store.tick(at(today, '05:00'))
  const data = store.list()
  assert.equal(data.find((x) => x.id === 'same').needsTime, true)
  assert.equal(data.find((x) => x.id === 'manual').day, first)
  const instance = data.find((x) => x.repeatOf === 'repeat' && x.day === '2026-12-09')
  store.commit([{ ...instance, day: '2026-12-13' }], 'reschedule')
  store.tick(at(today, '05:01'))
  store.tick(at(today, '01:00'))
  store.tick(at(today, '06:00'))
  assert.equal(store.list().filter((x) => x.repeatOf === 'repeat').length, 4)
  assert.equal(store.list('same')[0].moves.length, 1)
})

test('同批顺延会避开彼此和当天新生成的周期计划，取消和跳过不占时段', (t) => {
  const { store } = create(t)
  const day = '2026-12-12'
  const task = (id, start, end, patch = {}) => ({
    id,
    title: id,
    source: 'life',
    type: 'task',
    state: 'todo',
    day: '2026-12-11',
    start,
    end,
    ...patch,
  })
  store.commit(
    [
      task('a', '09:00', '10:00'),
      task('b', '09:30', '10:30'),
      task('c', '11:00', '12:00'),
      task('daily', '11:30', '12:30', { repeat: 'daily' }),
      task('d', '15:00', '16:00'),
      task('e', '15:00', '15:40', { day, state: 'cancelled' }),
      task('f', '15:40', '16:00', { day, state: 'skipped' }),
      task('adjacent', '12:30', '13:00'),
    ],
    'batch',
  )
  store.tick(at(day, '04:01'))
  const get = (id) => store.list(id)[0]
  assert.equal([get('a'), get('b')].filter((t) => t.needsTime && !t.start).length, 1)
  assert.equal(get('c').needsTime, true)
  assert.equal(get('d').start, '15:00')
  assert.equal(get('adjacent').start, '12:30')
  assert.equal(store.tick(at(day, '04:02')), 0)
})
test('按完成日重复的计划调期后不会卡死或提前生成', (t) => {
  const { store } = create(t)
  const date = '2026-12-10'
  store.commit(
    [
      {
        id: 'recurring',
        type: 'task',
        title: '周期任务',
        day: date,
        state: 'done',
        source: 'life',
        repeat: 'after',
        interval: 1,
      },
    ],
    'create',
    at(date, '10:00'),
  )
  store.tick(at('2026-12-11', '10:00'))
  const child = store.list().find((x) => x.repeatOf)
  store.commit([{ ...child, day: '2026-12-09', state: 'done' }], 'change', at('2026-12-11', '11:00'))
  store.tick(at('2026-12-12', '10:00'))
  assert.deepEqual(
    store
      .list()
      .filter((x) => x.repeatOf)
      .map((x) => x.slot)
      .sort(),
    ['2026-12-11', '2026-12-12'],
  )
})
