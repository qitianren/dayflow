import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import fs from 'node:fs'
import { randomUUID as uuid, createHash } from 'node:crypto'
import schema from './schema-v1.json' with { type: 'json' }
import {
  day,
  shift,
  at,
  clock,
  defaults,
  seconds,
  timerSegments,
  slots,
  occupiesTime,
  overlaps,
} from '../shared.mjs'
export const sha = (x) => createHash('sha256').update(x).digest('hex')
export function error(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}
const js = JSON.stringify
const checksum = sha(js(schema))
const validDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d) && day(at(d)) === d
const types = new Set(
  'task note project game review timer settings habit water workout meal measurement expense media log material food recipe achievement sleep layout canvas reminder training exercise routine physique target shopping avatar pull pool event draft template milestone milestoneLife vault'.split(
    ' ',
  ),
)
const permanent = new Set(['settings', 'timer', 'review'])
export class Store {
  constructor(dir) {
    this.dir = dir
    this.path = join(dir, 'dayflow.sqlite')
    this.files = join(dir, 'files')
    fs.mkdirSync(this.files, { recursive: true })
    const db = (this.db = new DatabaseSync(this.path))
    db.exec(
      'PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=4000;',
    )
    const v = this.get('PRAGMA user_version').user_version
    if (!v)
      this.transaction(() => {
        for (const t of schema.tables) {
          const cols = t.fields.map(
            (f) =>
              f.name +
              ' ' +
              f.type +
              (f.name === 'id' ? ' PRIMARY KEY' : '') +
              (f.nullable ? '' : ' NOT NULL') +
              (f.ref ? ' REFERENCES ' + f.ref + '(id)' : ''),
          )
          db.exec(
            'CREATE TABLE ' +
              t.name +
              ' (' +
              cols
                .concat(
                  t.unique.map((u) => 'UNIQUE (' + u + ')'),
                  t.checks.map((e) => 'CHECK (' + e + ')'),
                )
                .join(', ') +
              ') STRICT',
          )
          for (const [j, i] of t.indexes.entries())
            db.exec('CREATE INDEX ix_' + t.name + '_' + j + ' ON ' + t.name + ' (' + i + ')')
        }
        schema.uniqueWhere.forEach(([tab, fields, where], i) =>
          db.exec('CREATE UNIQUE INDEX ux_' + i + ' ON ' + tab + ' (' + fields + ') WHERE ' + where),
        )
        // Preserve editor-specific fields alongside the relational records.
        db.exec(`CREATE TABLE documents(id TEXT PRIMARY KEY REFERENCES objects(id), data TEXT NOT NULL CHECK(json_valid(data))) STRICT;
    CREATE TABLE water_source(id TEXT PRIMARY KEY REFERENCES objects(id), water_id TEXT UNIQUE REFERENCES water(id)) STRICT;
    PRAGMA user_version=1;`)
        this.run('INSERT INTO migrations VALUES(?,?,?,?)', uuid(), 1, checksum, Date.now())
      })
    else if (
      v !== 1 ||
      this.get('SELECT checksum FROM migrations WHERE version=1')?.checksum !== checksum
    )
      error('数据版本不兼容，未更改原有内容')
    db.exec(
      'CREATE TABLE IF NOT EXISTS clock_checkpoint(k INTEGER PRIMARY KEY, session TEXT, at_ms INTEGER)',
    )
  }
  get(q, ...a) {
    return this.db.prepare(q).get(...a)
  }
  all(q, ...a) {
    return this.db.prepare(q).all(...a)
  }
  run(q, ...a) {
    return this.db.prepare(q).run(...a)
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const r = fn()
      this.db.exec('COMMIT')
      return r
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  revision() {
    return this.get('SELECT COALESCE(MAX(seq),0) seq FROM changes').seq
  }
  list(id) {
    return id ? this.documents('WHERE o.id=?', id) : this.documents('ORDER BY o.updated_ms DESC,o.id')
  }
  since(seq) {
    return this.documents(
      'WHERE o.id IN (SELECT target FROM changes WHERE seq>?) ORDER BY o.updated_ms DESC,o.id',
      seq,
    )
  }
  scheduled() {
    return this.documents(
      "WHERE o.kind IN ('task','settings') OR o.id IN (SELECT id FROM sessions WHERE status IN ('paused','running')) ORDER BY o.updated_ms DESC,o.id",
    )
  }
  documents(clause, ...params) {
    return this.all(
      'SELECT o.*,d.data FROM objects o JOIN documents d ON d.id=o.id ' + clause,
      ...params,
    ).map((o) => ({
      ...JSON.parse(o.data),
      id: o.id,
      type: o.kind,
      title: o.title,
      rev: o.rev,
      created: o.created_ms,
      updated: o.updated_ms,
      deleted: o.deleted_ms,
    }))
  }
  up(table, row) {
    const fields = Object.keys(row)
    this.run(
      'INSERT INTO ' +
        table +
        ' (' +
        fields +
        ') VALUES (' +
        fields.map(() => '?') +
        ') ON CONFLICT(id) DO UPDATE SET ' +
        fields.slice(1).map((k) => k + '=excluded.' + k),
      ...Object.values(row).map((v) => v ?? null),
    )
  }
  save(item, req, now = Date.now(), auto = false) {
    const { id, type, rev = 0, title = '', created, updated, deleted, ...d } = item
    if (
      !types.has(type) ||
      typeof id !== 'string' ||
      !/^[-a-zA-Z0-9_]{1,120}$/.test(id) ||
      typeof title !== 'string'
    )
      error('无效的记录')
    if (
      type === 'vault' &&
      (!d.sealed || title !== '加密便签' || Object.keys(d).some((k) => k !== 'sealed'))
    )
      error('加密内容格式无效')
    if (type === 'task' && d.ends && d.day > d.ends) error('计划日期超出活动期限')
    if (type === 'timer' && d.manual) {
      const [a, b] = d.periods[0]
      if (!a || !b || b <= a || b > Date.now() + 5000) error('请核对起止时间，不可补录未来工时')
      const clash = this.get(
        'SELECT * FROM segments WHERE session<>? AND start_ms<? AND COALESCE(end_ms,?)>? LIMIT 1',
        id,
        b,
        now,
        a,
      )
      if (clash)
        error(
          '与已有计时 ' +
            new Date(clash.start_ms).toLocaleString() +
            ' 至 ' +
            new Date(clash.end_ms || now).toLocaleString() +
            ' 重叠，请裁剪后重试',
        )
    }
    if (type === 'event' && (!validDay(d.ends) || d.ends < d.day)) error('请检查活动结束日期')
    if (type === 'pull' && (!(d.number > 0) || d.resetAt > d.number)) error('请检查抽取次数与重置位置')
    const old = this.list(id)[0]
    if ((old?.rev || 0) !== rev || (old && old.type !== type))
      error('另一处已修改这条记录，请核对最新内容', 409)
    if (!title.trim() && type !== 'note') error('请填写名称')
    if ('day' in d && !validDay(d.day)) error('请检查日期')
    if (deleted && permanent.has(type)) error('此记录不可移除')
    if ((d.images && !Array.isArray(d.images)) || (d.files && !Array.isArray(d.files)))
      error('附件格式无效')
    if (type === 'note' && typeof d.body !== 'string') error('便签缺少正文')
    if (
      type === 'task' &&
      (!['life', 'dev', 'fitness', 'food', 'play'].includes(d.source) ||
        (d.checks && !Array.isArray(d.checks)))
    )
      error('任务字段无效')
    if (type === 'task' && d.remind && d.day !== old?.day && old?.remind === d.remind) {
      d.remind = d.day + d.remind.slice(10)
    }
    const gone = deleted ? old?.deleted || now : null
    this.up('objects', {
      id,
      kind: type,
      title: title.trim(),
      created_ms: old?.created || now,
      updated_ms: now,
      rev: rev + 1,
      deleted_ms: gone,
    })
    if (type === 'task') {
      if (d.repeat && !d.repeatOf && !d.originDay) d.originDay = d.day
      if (!validDay(d.day)) error('请选择执行日期')
      if (d.except && (!Array.isArray(d.except) || !d.except.every(validDay))) error('请检查跳过的日期')
      if (d.anchor && !validDay(d.anchor)) error('请检查周期起点')
      if (d.end && !d.start) error('请先选择开始时间')
      if (d.start && d.end && d.end <= d.start) error('结束时间需晚于开始时间')
      if (d.source === 'dev' && !d.kind) d.kind = 'task'
      if (!d.checks) d.checks = []
      if (d.state === 'done') d.completed = old?.completed || now
      else d.completed = null
      if (d.noteId && !old?.noteId) {
        const link = this.get(
          "SELECT dst FROM links JOIN objects ON objects.id=dst WHERE src=? AND relation='converted' AND deleted_ms IS NULL",
          d.noteId,
        )
        if (link && !d.another) error('这条便签已经转为计划，请查看关联任务', 409)
        this.up('links', { id: uuid(), src: d.noteId, dst: id, relation: 'converted', anchor: '' })
      }
      this.up('tasks', {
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
      const prev = this.get("SELECT * FROM plans WHERE task=? AND status='current'", id)
      const moved = prev && prev.day !== d.day
      if (prev && (moved || gone)) {
        this.run(
          'UPDATE plans SET status=?,changed_ms=? WHERE id=?',
          gone ? 'removed' : 'moved',
          now,
          prev.id,
        )
        d.moves = [...(old.moves || []), { date: prev.day, to: d.day, at: now, auto, removed: !!gone }]
      }
      if (!gone) {
        const planId = prev && !moved ? prev.id : uuid()
        const occupied = this.all(
          "SELECT core_rank FROM plans WHERE day=? AND status='current' AND task<>?",
          d.day,
          id,
        ).map((p) => p.core_rank)
        const core = d.core ? [1, 2, 3].find((n) => !occupied.includes(n)) : null
        if (d.core && !core) {
          if (auto) d.core = false
          else error('当天已有三个核心目标，请先取消其中一项')
        }
        this.up('plans', {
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
          this.run('UPDATE plans SET prior=? WHERE id=?', prev.id, planId)
          this.up('settlements', {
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
        this.up('work_items', {
          id,
          project: d.projectId,
          kind: d.kind || 'task',
          severity: d.severity,
          detail_json: js({ desc: d.desc || '' }),
        })
      else this.run('DELETE FROM work_items WHERE id=?', id)
    }
    if (type === 'note') {
      if (
        old &&
        (old.body !== d.body ||
          old.title !== title ||
          old.tag !== d.tag ||
          js(old.files) !== js(d.files) ||
          js(old.images || []) !== js(d.images || []))
      ) {
        const version = uuid()
        this.up('note_versions', {
          id: version,
          note: id,
          number: rev,
          title: old.title,
          body_json: js({ body: old.body, tag: old.tag, files: old.files, images: old.images || [] }),
          at_ms: old.updated,
        })
        this.run('UPDATE asset_refs SET owner=NULL,version=? WHERE owner=?', version, id)
      }
      this.up('notes', {
        id,
        body_json: js({ body: d.body || '' }),
        format: 'markdown',
        content_rev: rev + 1,
        pinned: +!!d.pinned,
        starred: +!!d.starred,
        color: d.color,
        archived_ms: d.archived,
      })
    }
    if (type === 'review')
      this.up('reviews', {
        id,
        day: d.day,
        body_json: js(d),
        mood: d.mood,
        energy: d.energy,
        stress: d.stress,
        score: d.score,
        completed_ms: d.finished ? old?.finishedAt || now : null,
      })
    if (type === 'project')
      this.up('projects', { id, state: d.status || 'active', description: d.desc, target_day: d.due })
    if (type === 'settings') {
      if (id !== 'preferences' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.settleAt || '04:00'))
        error('无效的偏好设置')
      this.up('settings', {
        id,
        scope: 'app',
        key: 'preferences',
        value_json: js(d),
        rev: rev + 1,
        updated_ms: now,
      })
    }
    if (type === 'water') {
      const entry = this.get('SELECT water_id FROM water_source WHERE id=?', id)
      if (entry)
        this.run('UPDATE water SET day=?,ml=?,revoked_ms=? WHERE id=?', d.day, d.ml, gone, entry.water_id)
      else {
        const key = uuid()
        this.up('water', { id: key, day: d.day, at_ms: now, ml: d.ml, request: req })
        this.run('INSERT INTO water_source VALUES(?,?)', id, key)
      }
    }
    if (type === 'game')
      this.up('games', {
        id,
        platform: d.platform || 'PC',
        status: d.status,
        rating: d.rating || null,
        review: d.desc,
        progress_json: js({ progress: d.progress }),
      })
    if (type === 'media')
      this.up('media', {
        id,
        type: d.kind,
        status: d.status,
        progress_json: js({ position: d.position }),
        rating: d.rating || null,
        review: d.desc,
      })
    if (type === 'expense')
      this.up('expenses', {
        id,
        game: d.gameId || null,
        day: d.day,
        category: title,
        cents: Math.round(d.amount * 100),
        currency: 'CNY',
        request: req,
      })
    if (type === 'measurement')
      this.up('measurements', {
        id,
        day: d.day,
        measured_ms: old?.created || now,
        height_mm: d.height ? Math.round(d.height * 10) : null,
        weight_g: Math.round(d.weight * 1000),
        fat_bp: d.fat ? Math.round(d.fat * 100) : null,
        girths_json: js(d.girths || {}),
      })
    if (type === 'habit')
      this.up('habits', {
        id,
        type: d.kind,
        schedule_json: js(d.week || []),
        target_json: js({ target: d.target }),
        active_from: d.from,
        metric: d.kind,
      })
    if (type === 'timer') {
      const status = d.finished ? 'finished' : d.started ? 'running' : 'paused'
      if (
        !d.finished &&
        this.get("SELECT id FROM sessions WHERE status IN ('paused','running') AND id<>?", id)
      )
        error('请先结束当前计时')
      this.up('sessions', {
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
      this.run('DELETE FROM segments WHERE session=?', id)
      for (const [a, b] of timerSegments({ ...d, started: null }))
        this.up('segments', { id: uuid(), session: id, phase: d.kind, start_ms: a, end_ms: b })
      if (d.started) this.up('segments', { id: uuid(), session: id, phase: d.kind, start_ms: d.started })
    }
    if (type === 'meal')
      this.up('meals', {
        id,
        task: d.taskId || null,
        day: d.day,
        kind: d.kind,
        plan_json: js(d),
        consumed_ms: old?.created || now,
      })
    if (type === 'workout')
      this.up('workouts', {
        id,
        task: d.taskId || null,
        day: d.day,
        snapshot_json: js(d),
        actual_sec: Math.round(+d.minutes * 60),
      })
    if (old?.images || d.images || old?.files || d.files) {
      this.run('DELETE FROM asset_refs WHERE owner=?', id)
      for (const [ordinal, asset] of [...(d.images || []), ...(d.files || []).map((f) => f.id)].entries())
        this.up('asset_refs', {
          id: uuid(),
          owner: id,
          asset,
          role: 'image',
          ordinal,
          display_name: '图片',
        })
    }
    this.up('documents', { id, data: js(d) })
    this.up('changes', {
      id: uuid(),
      seq: this.revision() + 1,
      request: req,
      target: id,
      kind: type,
      before_rev: rev,
      after_rev: rev + 1,
      at_ms: now,
    })
    return this.list(id)[0]
  }

  commit(items, key, now = Date.now(), auto = false) {
    if (!Array.isArray(items) || !items.length || items.length > 1000 || !key) error('没有可保存的内容')
    const hash = sha(js(items))
    return this.transaction(() => {
      const prior = this.get('SELECT * FROM requests WHERE request_key=?', key)
      if (prior) {
        if (hash !== prior.payload_hash) error('请求内容冲突', 409)
        return JSON.parse(prior.result_json)
      }
      const id = uuid()
      this.up('requests', {
        id,
        request_key: key,
        payload_hash: hash,
        result_json: js(items.map((i) => i.id)),
        commit_ms: now,
      })
      return items.map((item) => {
        if (items.length === 1 || !['expense', 'water'].includes(item.type))
          return this.save(item, id, now, auto).id
        // Each ledger entry needs a unique request reference, while retries
        // of the enclosing transaction are still deduplicated as a unit.
        const child = uuid()
        this.up('requests', {
          id: child,
          request_key: child,
          payload_hash: sha(js(item)),
          result_json: js([item.id]),
          commit_ms: now,
        })
        return this.save(item, child, now, auto).id
      })
    })
  }
  history(id) {
    return this.all('SELECT * FROM note_versions WHERE note=? ORDER BY number DESC LIMIT 50', id).map(
      (r) => ({ title: r.title, time: r.at_ms, ...JSON.parse(r.body_json) }),
    )
  }
  tick(now = Date.now()) {
    const today = day(now),
      records = this.scheduled(),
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
          if (dates.has(t.id + '-' + date) || (t.ends && date > t.ends)) continue
          changes.push({
            ...pattern,
            pattern: null,
            anchor: null,
            id: uuid(),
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
    const batch = changes.slice(0, 1000)
    if (batch.length) this.commit(batch, uuid(), now, true)
    return batch.length
  }
  upload(data, mime) {
    if (
      ![
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'application/octet-stream',
        'audio/mpeg',
        'audio/wav',
        'audio/ogg',
      ].includes(mime) ||
      !data.length
    )
      error('文件格式无效或内容为空')
    const id = sha(data),
      path = join(this.files, id)
    if (!fs.existsSync(path)) {
      const part = path + '.' + uuid() + '.tmp'
      fs.writeFileSync(part, data, { flag: 'wx', flush: true })
      fs.renameSync(part, path)
    }
    this.up('assets', {
      id,
      hash: id,
      bytes: data.length,
      mime,
      storage_key: id,
      state: 'ready',
      created_ms: Date.now(),
    })
    return id
  }
  close() {
    this.db.close()
  }
}
