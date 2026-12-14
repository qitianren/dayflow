import { join, relative, isAbsolute, sep } from 'node:path'
import fs from 'node:fs'
import { randomUUID as uuid } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { Store, sha } from './db.mjs'
import { error } from './error.mjs'
import { day } from '../shared.mjs'

// Windows can briefly keep a verified SQLite file open during an index/AV scan.
function publish(a, b) {
  for (let i = 0; ; i++) {
    try {
      return fs.renameSync(a, b)
    } catch (x) {
      if (i >= 8 || !['EBUSY', 'EPERM', 'EACCES'].includes(x.code)) throw x
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (i + 1))
    }
  }
}
function verify(db) {
  if (
    db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' ||
    db.prepare('PRAGMA foreign_key_check').get()
  )
    error('数据库完整性检查未通过')
}
const read = (f) => fs.readFileSync(f)
const parse = (f) => JSON.parse(read(f))
const validId = (id) => /^[a-f0-9-]{36}$/.test(id)
function validate(dir, m) {
  const path = join(dir, 'dayflow.sqlite')
  if (m.version !== 1 || sha(read(path)) !== m.digest) error('备份版本不兼容或数据库摘要不匹配')
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    verify(db)
    const assets = db.prepare('SELECT id FROM assets').all()
    if (assets.length !== m.count) error('附件数量与清单不符')
    for (const { id } of assets) {
      if (!/^[a-f0-9]{64}$/.test(id) || sha(read(join(dir, 'files', id))) !== id)
        error('备份中的图片缺失或损坏')
    }
  } finally {
    db.close()
  }
}
export class DataRoot {
  constructor(root) {
    this.root = root
    this.location = join(root, 'backup-location.json')
    this.mirror = {}
    if (fs.existsSync(this.location)) {
      try {
        this.mirror = parse(this.location) || {}
      } catch {
        this.mirrorError = '第二备份目录配置读取失败，请重新指定'
      }
    }
    this.copies = join(root, 'Backups')
    this.stores = join(root, 'stores')
    this.pointer = join(root, 'active.json')
    for (const path of [this.copies, this.stores]) fs.mkdirSync(path, { recursive: true })
    if (!fs.existsSync(this.pointer)) {
      if (fs.readdirSync(this.stores).length || fs.readdirSync(this.copies).some(validId))
        error('未找到当前数据库指针，已停止以保护原数据')
      const id = uuid()
      this.store = new Store(join(this.stores, id))
      this.switch(id)
    } else {
      this.id = parse(this.pointer).id
      if (
        !validId(this.id) ||
        !fs.statSync(join(this.stores, this.id, 'dayflow.sqlite'), { throwIfNoEntry: false })?.size
      )
        error('原数据库缺失，未创建空库。请保留 Dayflow 目录和 Backups 文件夹以便恢复')
      this.store = new Store(join(this.stores, this.id))
    }
  }
  switch(id) {
    const tmp = this.pointer + '.' + uuid()
    fs.writeFileSync(tmp, JSON.stringify({ id, previous: this.id }), { flush: true })
    publish(tmp, this.pointer)
    this.id = id
  }
  list() {
    return fs
      .readdirSync(this.copies)
      .filter(validId)
      .flatMap((id) => {
        try {
          const { at, kind, count, size } = parse(join(this.copies, id, 'manifest.json'))
          return [{ id, at, kind, count, size }]
        } catch {
          return []
        }
      })
      .sort((a, b) => b.at - a.at)
  }
  inspect(id) {
    if (!validId(id)) error('无效备份')
    const dir = join(this.copies, id),
      m = parse(join(dir, 'manifest.json'))
    validate(dir, m)
    return { dir, m }
  }
  backup(kind = 'manual') {
    const id = uuid(),
      dir = join(this.copies, '.pending-' + id),
      dbPath = join(dir, 'dayflow.sqlite')
    fs.mkdirSync(join(dir, 'files'), { recursive: true })
    // VACUUM INTO creates a self-contained snapshot including committed WAL pages.
    this.store.db.prepare('VACUUM INTO ?').run(dbPath)
    const bytes = read(dbPath),
      m = { id, version: 1, kind, at: Date.now(), digest: sha(bytes), size: bytes.length, count: 0 }
    for (const a of this.store.all('SELECT id,bytes FROM assets')) {
      if (!/^[a-f0-9]{64}$/.test(a.id)) error('附件编号不正确')
      fs.copyFileSync(join(this.store.files, a.id), join(dir, 'files', a.id))
      m.size += a.bytes
      m.count++
    }
    validate(dir, m)
    fs.writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m), { flush: true })
    publish(dir, join(this.copies, id))
    return m
  }
  bundle(id) {
    const { dir, m } = this.inspect(id)
    const bytes = [read(join(dir, 'dayflow.sqlite'))]
    const files = []
    for (const f of fs.readdirSync(join(dir, 'files')))
      if (/^[0-9a-f]{64}$/.test(f)) {
        const buf = read(join(dir, 'files', f))
        bytes.push(buf)
        files.push([f, buf.length])
      }
    const header = Buffer.from(
      JSON.stringify({ format: 'Dayflow/1', manifest: m, db: bytes[0].length, files }) + '\n',
    )
    return Buffer.concat([header, ...bytes])
  }
  receive(raw) {
    const split = raw.indexOf(10)
    if (split < 1 || split > 4e6) error('完整备份包头无效')
    const h = JSON.parse(raw.subarray(0, split).toString())
    if (h.format !== 'Dayflow/1' || h.files.length !== h.manifest.count) error('此备份包版本或附件数不符')
    const id = uuid(),
      dir = join(this.copies, '.pending-' + id),
      m = { ...h.manifest, id, kind: 'import', at: Date.now() }
    fs.mkdirSync(join(dir, 'files'), { recursive: true })
    let cursor = split + 1
    const take = (n, path) => {
      if (!Number.isSafeInteger(n) || n <= 0 || cursor + n > raw.length) error('文件不完整')
      fs.writeFileSync(path, raw.subarray(cursor, cursor + n), { flag: 'wx', flush: true })
      cursor += n
    }
    take(h.db, join(dir, 'dayflow.sqlite'))
    for (const [hash, size] of h.files) {
      if (!/^[0-9a-f]{64}$/.test(hash)) error('附件标识无效')
      take(size, join(dir, 'files', hash))
    }
    if (cursor !== raw.length) error('文件长度不符')
    validate(dir, m)
    fs.writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m), { flush: true })
    publish(dir, join(this.copies, id))
    return id
  }
  mirrorFolder(path) {
    if (
      typeof path !== 'string' ||
      !isAbsolute(path) ||
      (process.platform === 'win32' && !/^[a-z]:[\\/][^:*?"<>|]*$/i.test(path))
    )
      error('请填写已存在的本机绝对目录')
    try {
      const folder = fs.realpathSync.native(path)
      if (
        (process.platform === 'win32' && !/^[a-z]:\\/i.test(folder)) ||
        !fs.statSync(folder).isDirectory()
      )
        throw Error()
      const rel = relative(fs.realpathSync.native(this.root), folder)
      if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)) throw Error()
      return folder
    } catch {
      error('目录不可用，请选择 Dayflow 数据目录以外的本机文件夹')
    }
  }
  writeMirror(config) {
    const tmp = this.location + '.' + uuid()
    fs.writeFileSync(tmp, JSON.stringify(config), { flag: 'wx', flush: true })
    publish(tmp, this.location)
    this.mirror = config
    this.mirrorError = ''
    this.retryAt = 0
  }
  copyPackage(folder, m, history = []) {
    if (m.size > 512 * 1024 ** 2) error('第二份整包超过 512 MB，请离线复制数据目录')
    const raw = this.bundle(m.id)
    if (raw.length > 512 * 1024 ** 2 || raw.indexOf(10) > 4e6)
      error('第二份整包超过导入限制，请离线复制数据目录')
    const file = join(folder, 'Dayflow-' + m.id + '.dayflow')
    const digest = sha(raw)
    if (!fs.existsSync(file)) {
      const tmp = join(folder, '.dayflow-' + uuid() + '.tmp')
      fs.writeFileSync(tmp, raw, { flag: 'wx', flush: true })
      if (sha(read(tmp)) !== digest) error('第二份整包校验失败')
      // Copy with exclusive creation to avoid replacing a file in the selected folder.
      fs.copyFileSync(tmp, file, fs.constants.COPYFILE_EXCL)
      fs.unlinkSync(tmp)
    }
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || stat.size !== raw.length || sha(read(file)) !== digest)
      error('第二份整包校验失败')
    const keep = Math.max(1, Number(this.store.list('preferences')[0]?.backupCount) || 30)
    const entries = [{ id: m.id, digest }, ...history]
    this.writeMirror({ folder, at: m.at, entries: entries.slice(0, keep) })
    for (const old of entries.slice(keep)) {
      if (!validId(old.id)) continue
      const path = join(folder, 'Dayflow-' + old.id + '.dayflow')
      try {
        // Only retire unmodified single files recorded by this installation.
        const stat = fs.lstatSync(path)
        if (stat.isFile() && stat.size <= 512 * 1024 ** 2 && sha(read(path)) === old.digest)
          fs.unlinkSync(path)
      } catch {}
    }
  }
  setMirror(path) {
    if (path === '') return this.writeMirror({})
    const folder = this.mirrorFolder(path)
    this.copyPackage(
      folder,
      this.backup('manual'),
      folder === this.mirror.folder ? this.mirror.entries : [],
    )
  }
  unused() {
    const used = new Set(this.store.all('SELECT DISTINCT asset FROM asset_refs').map((x) => x.asset))
    for (const row of this.store.all(
      'SELECT data FROM documents UNION ALL SELECT body_json AS data FROM note_versions',
    ))
      for (const id of row.data.match(/[0-9a-f]{64}/g) || []) used.add(id)
    return this.store
      .all(
        "SELECT id,bytes,mime FROM assets WHERE state='ready' AND created_ms<?",
        Date.now() - 7 * 86400000,
      )
      .filter((a) => /^[0-9a-f]{64}$/.test(a.id) && !used.has(a.id))
  }
  clean(id) {
    if (!this.unused().some((a) => a.id === id)) error('附件正在使用或未满七天，请重新检查', 409)
    this.backup('before-clean')
    const file = join(this.store.files, id)
    if (!fs.lstatSync(file).isFile()) error('不是普通附件，已取消')
    // Commit the index before unlinking. A failed commit must leave the file intact.
    const original = this.store.get('SELECT * FROM assets WHERE id=?', id)
    this.store.run('DELETE FROM assets WHERE id=?', id)
    try {
      fs.unlinkSync(file)
    } catch (e) {
      this.store.up('assets', original)
      throw e
    }
  }
  health() {
    verify(this.store.db)
    const missing = this.store.all('SELECT id FROM assets').filter(({ id }) => {
      try {
        return sha(read(join(this.store.files, id))) !== id
      } catch {
        return true
      }
    })
    return {
      missing,
      unused: this.unused(),
      history: this.store.all('SELECT kind,seq,at_ms FROM changes ORDER BY seq DESC LIMIT 60'),
      assets: this.store.all(
        'SELECT a.id,bytes,mime,COUNT(r.id) refs FROM assets a LEFT JOIN asset_refs r ON a.id=r.asset GROUP BY a.id',
      ),
      size: fs.statSync(this.store.path).size,
    }
  }
  auto() {
    if (!this.store.revision()) return
    const prefs = this.store.list('preferences')[0] || {}
    if (prefs.backupEvery === 'manual') return
    const today = day()
    if (this.last === today) return
    const backups = this.list().filter((x) => x.kind === 'auto')
    if (
      !backups.some(
        (x) => day(x.at) === today || (prefs.backupEvery === 'week' && Date.now() - x.at < 7 * 86400000),
      )
    ) {
      this.backup('auto')
      for (const old of backups.slice(Math.max(0, (prefs.backupCount || 30) - 1))) {
        const dir = join(this.copies, old.id),
          m = parse(join(dir, 'manifest.json'))
        if (
          m.id === old.id &&
          m.kind === 'auto' &&
          m.version === 1 &&
          !fs.lstatSync(dir).isSymbolicLink()
        )
          fs.rmSync(dir, { recursive: true })
      }
    }
    if (this.mirror.folder) {
      const latest = this.list().find((x) => x.kind === 'auto')
      if (latest && (!this.mirror.at || this.mirror.at < latest.at)) {
        if (Date.now() < this.retryAt) return
        try {
          const folder = this.mirrorFolder(this.mirror.folder)
          if (folder !== this.mirror.folder) throw Error()
          this.copyPackage(folder, latest, this.mirror.entries)
        } catch {
          this.mirrorError =
            '本机备份已保留，第二备份未写入。请检查目录、磁盘空间或整包大小，五分钟后重试'
          this.retryAt = Date.now() + 300000
          return
        }
      }
    }
    this.last = today
  }
  reset() {
    this.backup('before-reset')
    const next = uuid(),
      fresh = new Store(join(this.stores, next))
    try {
      verify(fresh.db)
      const guard = this.store.get("SELECT * FROM sqlite_master WHERE type='table' AND name='protection'")
      if (guard) {
        fresh.db.exec(
          'CREATE TABLE IF NOT EXISTS protection (id INTEGER PRIMARY KEY, salt TEXT, proof TEXT, config TEXT NOT NULL)',
        )
        const old = this.store.get('SELECT * FROM protection WHERE id=1')
        if (old) fresh.run('INSERT INTO protection VALUES(1,?,?,?)', old.salt, old.proof, old.config)
      }
      this.switch(next)
    } catch (e) {
      fresh.close()
      throw e
    }
    const old = this.store
    this.store = fresh
    this.last = null
    old.close()
  }
  restore(id) {
    const { dir, m } = this.inspect(id)
    this.backup('before-restore')
    const next = uuid(),
      folder = join(this.stores, next)
    fs.mkdirSync(join(folder, 'files'), { recursive: true })
    fs.copyFileSync(join(dir, 'dayflow.sqlite'), join(folder, 'dayflow.sqlite'))
    for (const f of fs.readdirSync(join(dir, 'files')))
      if (/^[a-f0-9]{64}$/.test(f)) fs.copyFileSync(join(dir, 'files', f), join(folder, 'files', f))
    validate(folder, m)
    const fresh = new Store(folder)
    try {
      verify(fresh.db)
      fresh.list()
      this.switch(next)
    } catch (e) {
      fresh.close()
      throw e
    }
    const old = this.store
    this.store = fresh
    this.last = null
    old.close()
  }
}
