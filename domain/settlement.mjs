import {
  day,
  shift,
  clock,
  defaults,
  seconds,
  timerSegments,
  slots,
  occupiesTime,
  overlaps,
} from '../shared.mjs'

// Build a bounded write set without touching SQLite or consulting the system clock.
// Existing appointments and new repeats reserve their time before overdue tasks move.
export function settlement(records, now, newId, limit = 1000) {
  const today = day(now),
    live = records.filter((i) => !i.deleted)
  const prefs = { ...defaults, ...live.find((i) => i.type === 'settings') }
  const changes = []
  const timer = live.find((i) => i.type === 'timer' && !i.finished)
  if (timer?.started && timer.limit && seconds(timer, now) >= timer.limit) {
    const periods = timerSegments(timer, now)
    changes.push({
      ...timer,
      periods,
      elapsed: timer.limit * 1000,
      started: null,
      finished: periods.at(-1)[1],
      expired: true,
    })
  }
  const cutoff = clock(new Date(now)) >= prefs.settleAt ? today : shift(today, -1)
  const dates = new Set(
    records.filter((i) => i.repeatOf).map((i) => i.repeatOf + '-' + (i.slot || i.day)),
  )
  const tasks = live.filter((i) => i.type === 'task')
  for (const t of tasks) {
    if (t.repeat && !t.repeatOf && t.state !== 'cancelled') {
      const until = t.reset && clock(new Date(now)) < t.reset ? shift(today, -1) : today
      const pattern = { ...t, ...t.pattern }
      for (const date of slots(t, until, records)) {
        if (changes.length >= limit) return changes
        if (dates.has(t.id + '-' + date) || (t.ends && date > t.ends)) continue
        changes.push({
          ...pattern,
          pattern: null,
          anchor: null,
          id: newId(),
          rev: 0,
          slot: date,
          day: date,
          repeatOf: t.id,
          state: 'todo',
          completed: null,
          checks: pattern.checks?.map((x) => ({ ...x, done: false })),
          moves: [],
          noteId: null,
          remind: pattern.remind ? date + pattern.remind.slice(10) : null,
          core: false,
        })
        dates.add(t.id + '-' + date)
      }
    }
  }
  // Fixed appointments and freshly generated repeat slots have priority.
  const busy = [...tasks, ...changes].filter((x) => x.day === cutoff && occupiesTime(x))
  for (const t of tasks) {
    if (changes.length >= limit) return changes
    const rule =
      t.rule || prefs.rules?.[t.source] || (['dev', 'life'].includes(t.source) ? 'move' : 'stay')
    if (
      !t.unscheduled &&
      !t.repeat &&
      !t.repeatOf &&
      t.day < cutoff &&
      !['done', 'skipped', 'cancelled'].includes(t.state) &&
      timer?.taskId !== t.id &&
      !t.noMove
    ) {
      if (rule === 'move' && (!t.ends || t.ends >= cutoff)) {
        const conflict = busy.some((x) => overlaps(t, x))
        if (t.start && !conflict) busy.push(t)
        changes.push({
          ...t,
          day: cutoff,
          core: false,
          priority: t.important && t.urgent ? 3 : t.priority,
          ...(conflict ? { start: '', end: '', needsTime: true } : {}),
        })
      }
      if (rule === 'skip') changes.push({ ...t, state: 'skipped', core: false })
    }
  }
  return changes
}
