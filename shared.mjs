export const appVersion = '1.1.1'

export function day(d = new Date()) {
  if (typeof d !== 'object') d = new Date(d)
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-')
}
export const pad = (n) => String(n).padStart(2, '0')
export const clock = (d) => pad(d.getHours()) + ':' + pad(d.getMinutes())
export function shift(date, n) {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return day(d)
}
export function at(date, t = '00:00') {
  return new Date(date + 'T' + (t || '00:00')).getTime()
}
export const weekday = (d) => '日一二三四五六'[new Date(d + 'T12:00').getDay()]
export function dueRepeat(rule, date) {
  if (!rule) return false
  const d = new Date(date + 'T12:00')
  return (
    rule === 'daily' ||
    (rule === 'weekdays' && d.getDay() % 6 !== 0) ||
    rule === 'weekly' ||
    (Array.isArray(rule) && rule.includes(d.getDay()))
  )
}
export function seconds(timer, now = Date.now()) {
  if (!timer) return 0
  const elapsed = (timer.elapsed || 0) + (timer.started ? Math.max(0, now - timer.started) : 0)
  return Math.floor(Math.min(elapsed, (timer.limit || Infinity) * 1000) / 1000)
}
export function timerLabel(timer, now) {
  const s = seconds(timer, now),
    value = timer?.limit ? Math.max(0, timer.limit - s) : s
  return (
    (value >= 3600 ? pad(Math.floor(value / 3600)) + ':' : '') +
    pad(Math.floor(value / 60) % 60) +
    ':' +
    pad(value % 60)
  )
}
export function timerSegments(t, now = Date.now()) {
  let left = t.limit ? t.limit * 1000 : Infinity
  return (t.periods || [])
    .concat(t.started ? [[t.started, now]] : [])
    .map(([a, b]) => {
      const span = Math.min(left, Math.max(0, b - a))
      left -= span
      return [a, a + span]
    })
    .filter(([a, b]) => a < b)
}
export function durationOn(t, date, now) {
  return (
    timerSegments(t, now).reduce(
      (r, [a, b]) => r + Math.max(0, Math.min(b, at(shift(date, 1))) - Math.max(a, at(date))),
      0,
    ) / 1000
  )
}
export const modules = { life: '生活', dev: '开发', fitness: '健身', food: '饮食', play: '娱乐' }
export const defaults = {
  name: '',
  theme: 'light',
  color: '#356CF6',
  reviewAt: '22:00',
  settleAt: '04:00',
  water: 2000,
  kcal: 2100,
  protein: 110,
  carb: 260,
  fat: 70,
  focus: 25,
  rest: 5,
  longRest: 15,
  gameLimit: 60,
  budget: 500,
  backupCount: 30,
}

export const inactive = (t) => ['skipped', 'cancelled'].includes(t.state)
export function moduleOf(r) {
  if (['task', 'draft', 'template'].includes(r.type)) return r.source || r.value?.source || 'life'
  if (r.type === 'timer') return r.gameId ? 'play' : r.projectId ? 'dev' : 'life'
  return (
    Object.entries({
      dev: 'project log material milestone',
      fitness: 'workout training exercise routine measurement physique',
      food: 'meal recipe food target water shopping',
      play: 'game media expense avatar pull pool achievement event',
      notes: 'note vault canvas',
      review: 'review milestoneLife',
      life: 'habit reminder',
    }).find(([k, v]) => v.split(' ').includes(r.type))?.[0] || 'settings'
  )
}
// A series keeps the first occurrence independent of the template. Slot keys
// survive moving an occurrence. A new cadence starts at the edited slot.
export const occurrenceKey = (x) => x.slot || (x.repeatOf ? x.day : x.originDay || x.day)

// A missing end denotes an appointment at one instant. Adjacent ranges are allowed.
export function overlaps(a, b) {
  return !!(
    a.start &&
    b.start &&
    a.start < (b.end || b.start + 'a') &&
    b.start < (a.end || a.start + 'a')
  )
}
export function occupiesTime(t) {
  return !!(t.start && !t.deleted && !t.unscheduled && !inactive(t) && t.state !== 'done')
}
export function scheduleIndex(records) {
  const dated = new Map(),
    built = new Map(),
    roots = []
  for (const t of records) {
    if (t.type !== 'task') continue
    if (t.repeatOf) {
      if (!built.has(t.repeatOf)) built.set(t.repeatOf, new Set())
      built.get(t.repeatOf).add(occurrenceKey(t))
    }
    if (t.deleted || t.unscheduled) continue
    if (t.repeat && !t.repeatOf && t.state !== 'cancelled') roots.push(t)
    if (!occupiesTime(t)) continue
    if (!dated.has(t.day)) dated.set(t.day, [])
    dated.get(t.day).push(t)
  }
  // Include projected repeats before the daily job runs. Moved or deleted occurrences
  // still consume their original slot and must not appear there a second time.
  return (task, from = task.day, through = from, excludeSeries = null) => {
    const conflicts = new Map()
    if (!task.start || !from || !through) return conflicts
    const check = (d, other) => {
      if (other.id === task.id || !overlaps(task, other)) return
      if (!conflicts.has(d)) conflicts.set(d, [])
      conflicts.get(d).push(other)
    }
    for (let d = from; d <= through; d = shift(d, 1)) {
      for (const x of dated.get(d) || []) check(d, x)
      if (d === through) break
    }
    for (const root of roots) {
      if (root.id === excludeSeries) continue
      const pattern = { ...root, ...root.pattern }
      if (!overlaps(task, pattern)) continue
      for (const d of slots(root, through, records, from)) {
        if (!built.get(root.id)?.has(d) && !(task.repeatOf === root.id && occurrenceKey(task) === d))
          check(d, { ...pattern, id: root.id + '@' + d, day: d, projected: true })
      }
    }
    return conflicts
  }
}
const fieldsOf = (item, keys) => Object.fromEntries(keys.map((k) => [k, item[k] ?? null]))
const template = (x) =>
  fieldsOf(x, [
    'title',
    'start',
    'end',
    'tag',
    'desc',
    'priority',
    'remind',
    'checks',
    'important',
    'urgent',
  ])
const cadence = (x) => fieldsOf(x, ['repeat', 'until', 'interval', 'week', 'count', 'reset'])
export function seriesEdits(base, initial, tasks, scope) {
  if (!initial.rev || !initial.repeat)
    return [
      {
        ...base,
        ...(!initial.repeat && base.repeat ? { pattern: null, anchor: null, originDay: base.day } : {}),
      },
    ]
  const series = initial.repeatOf || initial.id
  const root = tasks.find((x) => x.id === series)
  if (!root) return [base]
  if (scope === 'one')
    return [
      {
        ...base,
        ...cadence(initial),
        except: initial.except,
        ...(base.id === series ? { pattern: root.pattern || template(root) } : {}),
      },
    ]
  const changes = template(base)
  const rule = cadence(base)
  const update = { ...rule, except: rule.repeat === 'after' ? [] : base.except || [] }
  const isFuture = scope === 'future' && series !== base.id
  const from = occurrenceKey(initial)
  const previous = { ...root, ...root.pattern }
  const changedRule = ['repeat', 'week', 'interval'].some(
    (k) => String(previous[k] || '') !== String(base[k] || ''),
  )
  const anchor =
    isFuture && changedRule ? from : scope === 'all' ? root.originDay || root.day : root.anchor
  const result = [{ ...base, ...update }]
  if (base.id === series) Object.assign(result[0], { pattern: changes, anchor })
  for (const item of tasks) {
    if (item.id === base.id || (item.id !== series && item.repeatOf !== series)) continue
    const eligible =
      (!isFuture || occurrenceKey(item) >= from) && !['done', 'skipped', 'cancelled'].includes(item.state)
    if (!eligible && item.id !== series) continue
    const out = { ...item, ...update }
    if (eligible) {
      const { checks, remind, ...shared } = changes
      Object.assign(out, shared)
      if ((remind || '').slice(10) !== (previous.remind || '').slice(10))
        out.remind = remind ? item.day + remind.slice(10) : null
    }
    if (item.id === series) Object.assign(out, { pattern: changes, anchor })
    result.push(out)
  }
  return result
}
export function slots(t, through, all = [], from) {
  if (!t.repeat) return []
  const dates = rawSlots(t.anchor ? { ...t, originDay: t.anchor } : t, through, all, from)
  return dates.filter((d) => (!from || d >= from) && !t.except?.includes(d) && (!t.ends || d <= t.ends))
}
function rawSlots(t, through, all, from) {
  const origin = t.originDay || t.day,
    end = t.until && t.until < through ? t.until : through
  if (t.repeat === 'after') {
    const children = all.filter((x) => x.repeatOf === t.id)
    const last =
      children.reduce((prev, x) => (!prev || occurrenceKey(x) > occurrenceKey(prev) ? x : prev), null) ||
      t
    if (!last?.completed || last.deleted || last.state !== 'done') return []
    const date = shift(day(last.completed), Math.max(1, +t.interval || 1))
    return date <= end && (!t.count || children.length + 1 < t.count) ? [date] : []
  }
  const dates = []
  // Count-limited series need the earlier matches to apply their occurrence cap.
  const offset = from && !t.count ? Math.max(1, Math.round((at(from) - at(origin)) / 86400000)) : 1
  for (
    let i = offset, d = shift(origin, offset);
    d <= end && i <= 36525 && (!t.count || dates.length + 1 < t.count);
    i++, d = shift(origin, i)
  ) {
    const w = new Date(at(d)).getDay()
    if (
      {
        daily: true,
        weekdays: w % 6 !== 0,
        weekly: i % 7 === 0,
        weekend: w % 6 === 0,
        monthly: d.slice(-2) === origin.slice(-2),
        yearly: d.slice(5) === origin.slice(5),
        interval: i % (+t.interval || 1) === 0,
        days: t.week?.includes(w),
      }[t.repeat]
    )
      dates.push(d)
  }
  return dates
}
export function goalFor(d, prefs, rows) {
  const active = rows.filter((x) => !x.deleted)
  const training = active.some(
    (r) =>
      r.day === d &&
      (r.type === 'workout' || (r.type === 'task' && r.source === 'fitness' && !inactive(r) && !r.rest)),
  )
  const custom = active.find((x) => x.type === 'target' && x.day === d)
  const history =
    (prefs.goalHistory || []).filter((g) => g.day <= d).sort((a, b) => b.day.localeCompare(a.day))[0] ||
    prefs
  const selected = custom || (training ? history.activeGoal : history.restGoal) || history
  return { ...prefs, ...history, ...selected, mode: custom ? '手动目标' : training ? '训练日' : '休息日' }
}
export const sum = (a, key) => a.reduce((s, x) => s + (+x[key] || 0), 0)
export function pity(pool, rows, account) {
  const pools = rows.filter(
    (x) =>
      x.type === 'pool' &&
      x.gameId === pool.gameId &&
      (x.id === pool.id || (pool.shared && x.shared === pool.shared)),
  )
  const draws = rows
    .filter((x) => x.type === 'pull' && x.avatarId === account && pools.some((p) => p.id === x.poolId))
    .sort((a, b) => a.day.localeCompare(b.day) || a.created - b.created)
  let progress = 0
  for (const draw of draws) progress = draw.resetAt ? draw.number - draw.resetAt : progress + draw.number
  return {
    total: sum(draws, 'number'),
    progress,
    remaining: pool.threshold ? Math.max(0, pool.threshold - progress) : null,
  }
}

export function habitRest(h, d) {
  if ((h.pause && d >= h.pause && (!h.resume || d < h.resume)) || h.off?.includes(d)) return true
  const weekday = new Date(at(d)).getDay()
  if (h.rest === 'weekend') return weekday % 6 === 0
  if (h.rest === 'days') return !h.days?.includes(weekday)
  if (h.rest === 'interval' && h.from)
    return Math.round((at(d) - at(h.from)) / 86400000) % Math.max(1, +h.every || 1) !== 0
  return false
}
export function habitProgress(h, week, achieved) {
  let dates = week
  if (h.cycle === 'month') {
    const first = week[3].slice(0, 8) + '01'
    dates = Array.from({ length: 31 }, (_, i) => shift(first, i)).filter(
      (d) => d.slice(0, 7) === first.slice(0, 7),
    )
  }
  const available = dates.filter((d) => (!h.from || d >= h.from) && !habitRest(h, d))
  const target = h.cycle === 'month' ? h.monthly : h.weekly
  return {
    dates,
    goal: Math.min(+target || available.length, available.length),
    count: available.filter((d) => achieved(h, d)).length,
  }
}
export function comparisonRange(from, to, today, period, yearAgo = false) {
  if (today < from) return null
  const end = today < to ? today : to
  const weekly = period === '周报'
  const previous = weekly
    ? shift(from, yearAgo ? -364 : -7)
    : yearAgo || period === '年度总结'
      ? String(+from.slice(0, 4) - 1) + from.slice(4)
      : shift(from, -1).slice(0, 8) + '01'
  const clamp = (month, d) => {
    const last = shift(shift(month + '-01', 32).slice(0, 8) + '01', -1)
    const date = month + '-' + d
    return date < last ? date : last
  }
  const priorEnd = weekly
    ? shift(end, yearAgo ? -364 : -7)
    : period === '年度总结'
      ? clamp(previous.slice(0, 4) + end.slice(4, 7), end.slice(8))
      : end === to
        ? clamp(previous.slice(0, 7), '31')
        : clamp(previous.slice(0, 7), end.slice(8))
  return [
    [from, end],
    [previous, priorEnd],
  ]
}
