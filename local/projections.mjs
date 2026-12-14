import { randomUUID as uuid } from 'node:crypto'
import { at, timerSegments } from '../shared.mjs'
import { error } from './error.mjs'
const js = JSON.stringify

// Called inside Store.commit after the object row exists and before the document
// and change log are written. Only records with dedicated tables need a writer.
// The task writer can amend the private document copy (moves and core rank).
const writers = {
  task(store, { id, d, old, gone, now, auto }) {
    if (d.noteId && !old?.noteId) {
      const link = store.get(
        "SELECT dst FROM links JOIN objects ON objects.id=dst WHERE src=? AND relation='converted' AND deleted_ms IS NULL",
        d.noteId,
      )
      if (link && !d.another) error('这条便签已经转为计划，请查看关联任务', 409)
      store.up('links', { id: uuid(), src: d.noteId, dst: id, relation: 'converted', anchor: '' })
    }
    store.up('tasks', {
      id,
      module: d.source,
      detail_json: js({ text: d.desc || '', checks: d.checks || [] }),
      state: d.state || 'todo',
      priority: +d.priority || 0,
      important: +!!d.important,
      urgent: +!!d.urgent,
      due_ms: d.due ? at(d.due, '23:59') : null,
      completed_ms: d.completed,
    })
    const prev = store.get("SELECT * FROM plans WHERE task=? AND status='current'", id)
    const moved = prev && prev.day !== d.day
    if (prev && (moved || gone)) {
      store.run(
        'UPDATE plans SET status=?,changed_ms=? WHERE id=?',
        gone ? 'removed' : 'moved',
        now,
        prev.id,
      )
      d.moves = [...(old.moves || []), { date: prev.day, to: d.day, at: now, auto, removed: !!gone }]
    }
    if (!gone) {
      const planId = prev && !moved ? prev.id : uuid()
      const occupied = store
        .all("SELECT core_rank FROM plans WHERE day=? AND status='current' AND task<>?", d.day, id)
        .map((p) => p.core_rank)
      const core = d.core ? [1, 2, 3].find((n) => !occupied.includes(n)) : null
      if (d.core && !core) {
        if (auto) d.core = false
        else error('当天已有三个核心目标，请先取消其中一项')
      }
      store.up('plans', {
        id: planId,
        task: id,
        day: d.day,
        start_ms: d.start ? at(d.day, d.start) : null,
        end_ms: d.start && d.end ? at(d.day, d.end) : null,
        status: 'current',
        position: d.order || 0,
        core_rank: core,
        changed_ms: now,
      })
      if (moved) {
        store.run('UPDATE plans SET prior=? WHERE id=?', prev.id, planId)
        store.up('settlements', {
          id: uuid(),
          plan: prev.id,
          source_day: prev.day,
          action: 'move',
          via: auto ? 'auto' : 'manual',
          target: planId,
          at_ms: now,
        })
      }
    }
    if (d.projectId)
      store.up('work_items', {
        id,
        project: d.projectId,
        kind: d.kind || 'task',
        severity: d.severity,
        detail_json: js({ desc: d.desc || '' }),
      })
    else store.run('DELETE FROM work_items WHERE id=?', id)
  },
  note(store, { id, d, old, title, rev }) {
    if (
      old &&
      (old.body !== d.body ||
        old.title !== title ||
        old.tag !== d.tag ||
        js(old.files) !== js(d.files) ||
        js(old.images || []) !== js(d.images || []))
    ) {
      const version = uuid()
      store.up('note_versions', {
        id: version,
        note: id,
        number: rev,
        title: old.title,
        body_json: js({ body: old.body, tag: old.tag, files: old.files, images: old.images || [] }),
        at_ms: old.updated,
      })
      store.run('UPDATE asset_refs SET owner=NULL,version=? WHERE owner=?', version, id)
    }
    store.up('notes', {
      id,
      body_json: js({ body: d.body || '' }),
      format: 'markdown',
      content_rev: rev + 1,
      pinned: +!!d.pinned,
      starred: +!!d.starred,
      color: d.color,
      archived_ms: d.archived,
    })
  },
  review(store, { id, d, old, now }) {
    store.up('reviews', {
      id,
      day: d.day,
      body_json: js(d),
      mood: d.mood,
      energy: d.energy,
      stress: d.stress,
      score: d.score,
      completed_ms: d.finished ? old?.finishedAt || now : null,
    })
  },
  project(store, { id, d }) {
    store.up('projects', { id, state: d.status || 'active', description: d.desc, target_day: d.due })
  },
  settings(store, { id, d, rev, now }) {
    if (id !== 'preferences' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.settleAt || '04:00'))
      error('无效的偏好设置')
    store.up('settings', {
      id,
      scope: 'app',
      key: 'preferences',
      value_json: js(d),
      rev: rev + 1,
      updated_ms: now,
    })
  },
  water(store, { id, d, gone, req, now }) {
    const entry = store.get('SELECT water_id FROM water_source WHERE id=?', id)
    if (entry)
      store.run('UPDATE water SET day=?,ml=?,revoked_ms=? WHERE id=?', d.day, d.ml, gone, entry.water_id)
    else {
      const key = uuid()
      store.up('water', { id: key, day: d.day, at_ms: now, ml: d.ml, request: req })
      store.run('INSERT INTO water_source VALUES(?,?)', id, key)
    }
  },
  game(store, { id, d }) {
    store.up('games', {
      id,
      platform: d.platform || 'PC',
      status: d.status,
      rating: d.rating || null,
      review: d.desc,
      progress_json: js({ progress: d.progress }),
    })
  },
  media(store, { id, d }) {
    store.up('media', {
      id,
      type: d.kind,
      status: d.status,
      progress_json: js({ position: d.position }),
      rating: d.rating || null,
      review: d.desc,
    })
  },
  expense(store, { id, d, title, req }) {
    store.up('expenses', {
      id,
      game: d.gameId || null,
      day: d.day,
      category: title,
      cents: Math.round(d.amount * 100),
      currency: 'CNY',
      request: req,
    })
  },
  measurement(store, { id, d, old, now }) {
    store.up('measurements', {
      id,
      day: d.day,
      measured_ms: old?.created || now,
      height_mm: d.height ? Math.round(d.height * 10) : null,
      weight_g: Math.round(d.weight * 1000),
      fat_bp: d.fat ? Math.round(d.fat * 100) : null,
      girths_json: js(d.girths || {}),
    })
  },
  habit(store, { id, d }) {
    store.up('habits', {
      id,
      type: d.kind,
      schedule_json: js(d.week || []),
      target_json: js({ target: d.target }),
      active_from: d.from,
      metric: d.kind,
    })
  },
  timer(store, { id, d }) {
    const status = d.finished ? 'finished' : d.started ? 'running' : 'paused'
    if (
      !d.finished &&
      store.get("SELECT id FROM sessions WHERE status IN ('paused','running') AND id<>?", id)
    )
      error('请先结束当前计时')
    store.up('sessions', {
      id,
      task: d.taskId || null,
      project: d.projectId || null,
      game: d.gameId || null,
      kind: d.kind,
      mode: d.limit ? 'countdown' : 'up',
      status,
      round: d.round || 1,
      config_json: js({ limit: d.limit }),
      outcome: d.outcome,
    })
    store.run('DELETE FROM segments WHERE session=?', id)
    for (const [a, b] of timerSegments({ ...d, started: null }))
      store.up('segments', { id: uuid(), session: id, phase: d.kind, start_ms: a, end_ms: b })
    if (d.started) store.up('segments', { id: uuid(), session: id, phase: d.kind, start_ms: d.started })
  },
  meal(store, { id, d, old, now }) {
    store.up('meals', {
      id,
      task: d.taskId || null,
      day: d.day,
      kind: d.kind,
      plan_json: js(d),
      consumed_ms: old?.created || now,
    })
  },
  workout(store, { id, d }) {
    store.up('workouts', {
      id,
      task: d.taskId || null,
      day: d.day,
      snapshot_json: js(d),
      actual_sec: Math.round(+d.minutes * 60),
    })
  },
}

export function writeProjection(store, type, context) {
  if (Object.hasOwn(writers, type)) writers[type](store, context)
}
