import { error } from './error.mjs'
import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import fs from 'node:fs'
import { randomUUID as uuid, createHash } from 'node:crypto'
import schema from './schema-v1.json' with { type: 'json' }
import { day, at } from '../shared.mjs'
import { writeProjection } from './projections.mjs'
import { settlement } from '../domain/settlement.mjs'
export const sha = (x) => createHash('sha256').update(x).digest('hex')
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
  runningTimer() {
    const row = this.get("SELECT id FROM sessions WHERE status='running'")
    return row && this.list(row.id)[0]
  }
  checkpoint() {
    return this.get('SELECT * FROM clock_checkpoint WHERE k=1')
  }
  heartbeat(now) {
    const row = this.get("SELECT id FROM sessions WHERE status='running'")
    if (row) this.run('INSERT OR REPLACE INTO clock_checkpoint VALUES(1,?,?)', row.id, now)
  }
  asset(id) {
    const asset = this.get('SELECT mime FROM assets WHERE id=?', id)
    if (!asset) error('找不到图片', 404)
    return { mime: asset.mime, content: fs.readFileSync(join(this.files, id)) }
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
    writeProjection(this, type, { id, d, old, title, rev, req, now, gone, auto })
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
    const batch = settlement(this.scheduled(), now, uuid)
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
