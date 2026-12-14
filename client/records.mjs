import { defaults, inactive, scheduleIndex } from '../shared.mjs'

// Group once for each new set of records. Callers may independently sort their results.
export function indexRecords(all = []) {
  const rows = all.filter((r) => !r.deleted)
  const index = Map.groupBy(rows, (r) => r.type)
  const of = (type) => index.get(type)?.slice() || []
  const tasks = of('task').sort(
    (a, b) => (a.start || '99').localeCompare(b.start || '99') || b.priority - a.priority,
  )
  const dated = Map.groupBy(
    tasks.filter((t) => !inactive(t) && !t.unscheduled),
    (t) => t.day,
  )
  const reviews = new Map(of('review').map((r) => [r.day, r]))
  return {
    all,
    conflictsFor: scheduleIndex(all),
    rows,
    of,
    prefs: { ...defaults, ...of('settings')[0] },
    tasks,
    timers: of('timer'),
    on: (d) => dated.get(d)?.slice() || [],
    review: (d) => reviews.get(d),
  }
}
