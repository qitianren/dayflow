import { test } from 'node:test'
import assert from 'node:assert/strict'
import { at } from '../shared.mjs'
import { settlement } from '../domain/settlement.mjs'
import { indexRecords } from '../client/records.mjs'
import { cursor, reconcile } from '../client/sync.mjs'

test('结算可按固定时刻重放，分批补建结果与单次结算一致', () => {
  const now = at('2026-12-13', '04:00')
  const task = Object.freeze({
    type: 'task',
    id: 'a',
    state: 'todo',
    day: '2026-12-10',
    start: '10:00',
    end: '11:00',
    source: 'dev',
  })
  const series = Object.freeze({ ...task, id: 'b', repeat: 'daily' })
  const original = Object.freeze([task, series])
  let n = 0
  const next = () => 'slot-' + ++n
  const first = settlement(original, now, next, 2)
  assert.equal(n, 2)
  assert.deepEqual(
    first.map((t) => t.slot),
    ['2026-12-11', '2026-12-12'],
  )
  const second = settlement([...original, ...first], now, next, 2)
  assert.equal(second[0].slot, '2026-12-13')
  assert.equal(second[1].needsTime, true)
  n = 0
  assert.deepEqual([...first, ...second], settlement(original, now, next))
  assert.equal(task.day, '2026-12-10')
})

test('凌晨结算遵守自定义时刻，倒计时按实际到期时刻截断', () => {
  const day = '2026-12-13'
  const rows = [
    { type: 'settings', settleAt: '05:30' },
    { type: 'task', id: 'prior', day: '2026-12-12', state: 'todo', source: 'life' },
    { type: 'timer', started: at(day, '05:20'), limit: 60 },
  ]
  const before = settlement(rows, at(day, '05:29'), assert.fail)
  assert.equal(before.length, 1)
  assert.equal(before[0].finished, at(day, '05:21'))
  const after = settlement(rows, at(day, '05:30'), assert.fail)
  assert.equal(after[1].day, day)
})

const full = { epoch: 'a', seq: 4, policy: 1, access: { mode: '' }, records: [{ id: 'a' }, { id: 'b' }] }
const delta = {
  ...cursor(full),
  access: full.access,
  from: 3,
  seq: 5,
  changes: [{ id: 'a', deleted: 1 }],
}

test('增量合并容忍重叠响应，拒绝修订缺口和过期数据', () => {
  const merged = reconcile(full, delta)
  assert.deepEqual(merged.records, [delta.changes[0], full.records[1]])
  assert.equal(merged.records[1], full.records[1])
  assert.equal(reconcile(merged, full), merged)
  assert.equal(reconcile(merged, delta).records, merged.records)
  assert.equal(reconcile(full, { ...delta, from: 6, seq: 7 }), null)
  assert.equal(reconcile(full, { ...delta, epoch: 'b' }), null)
  assert.equal(reconcile(undefined, delta), null)
})

test('锁定后忽略在途的旧权限响应，解锁必须重新获取完整状态', () => {
  const locked = reconcile(full, { ...full, policy: 2, access: { mode: 'full' }, records: [] })
  assert.equal(cursor(locked), null)
  assert.equal(reconcile(locked, delta), locked)
  assert.equal(reconcile(locked, { ...full, seq: 10 }), locked)
  assert.equal(reconcile(locked, { ...delta, policy: 3 }), null)
  assert.deepEqual(reconcile(locked, { ...full, policy: 3 }).records, full.records)
})

test('页面索引分离回收站与有效日程，局部排序不会污染其他模块', () => {
  const day = '2026-12-13'
  const t = { type: 'task', state: 'todo', day, start: '09:00' }
  const rows = [
    { ...t, id: 'b', start: '11:00' },
    { ...t, id: 'a' },
    { ...t, id: 'c', deleted: 1 },
    { ...t, id: 'd', state: 'skipped' },
  ]
  const view = indexRecords(rows)
  view.of('task').pop()
  view.on(day).reverse()
  assert.equal(view.all.length, 4)
  assert.equal(view.of('task').length, 3)
  assert.deepEqual(
    view.on(day).map((x) => x.id),
    ['a', 'b'],
  )
  assert.equal(rows[0].id, 'b')
})
