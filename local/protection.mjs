import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto'
import { error } from './error.mjs'
import { moduleOf } from '../shared.mjs'
const derive = (password, salt) =>
  scryptSync(password, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
export class Guard {
  constructor(data) {
    this.store = data.store
    this.store.db.exec(
      'CREATE TABLE IF NOT EXISTS protection (id INTEGER PRIMARY KEY, salt TEXT, proof TEXT, config TEXT NOT NULL)',
    )
    const row = this.store.get('SELECT * FROM protection WHERE id=1')
    this.config = row ? JSON.parse(row.config) : { minutes: 15, modules: [] }
    this.proof = row?.proof
    this.salt = row?.salt
    this.mode = this.proof ? 'full' : ''
    this.last = Date.now()
    this.attempts = 0
  }
  info() {
    return { mode: this.mode, password: !!this.proof, ...this.config }
  }
  verify(password) {
    if (!this.proof) return
    if (this.retry > Date.now()) error('连续尝试过多，请稍后重试', 429)
    if (!password || !timingSafeEqual(derive(password, this.salt), Buffer.from(this.proof, 'hex'))) {
      if (++this.attempts >= 5) {
        this.retry = Date.now() + 30000
        this.attempts = 0
      }
      error('访问密码不正确', 403)
    }
    this.attempts = 0
  }
  configure(p) {
    this.verify(p.current)
    if (p.password && p.password.length < 6) error('新密码至少 6 个字符')
    const salt = randomBytes(24).toString('hex')
    const proof = p.password ? derive(p.password, salt).toString('hex') : null
    const config = { minutes: Math.max(0, Number(p.minutes) || 0), modules: p.modules || [] }
    this.store.run(
      'INSERT OR REPLACE INTO protection VALUES (1,?,?,?)',
      salt,
      proof,
      JSON.stringify(config),
    )
    this.proof = proof
    this.salt = salt
    this.config = config
    this.last = Date.now()
  }
  lock(partial = false) {
    this.mode = partial && this.config.modules.length ? 'partial' : 'full'
  }
  unlock(p) {
    this.verify(p.password)
    this.mode = ''
    this.last = Date.now()
  }
  idle() {
    return (
      !this.mode &&
      this.proof &&
      this.config.minutes > 0 &&
      Date.now() - this.last > this.config.minutes * 60000
    )
  }
  filter(rows) {
    if (!this.mode) return rows
    if (this.mode === 'full') return []
    const denied = new Set(this.config.modules)
    const visible = rows.filter(
      (x) =>
        !denied.has(moduleOf(x)) &&
        !['settings', 'canvas', 'draft', 'review', 'habit', 'template'].includes(x.type),
    )
    const ids = new Set(visible.map((x) => x.id))
    const hidden = new Set(rows.filter((x) => !ids.has(x.id)).map((x) => x.id))
    let changed = true
    while (changed) {
      changed = false
      for (const x of visible) {
        if (
          !hidden.has(x.id) &&
          (Object.entries(x).some(([k, v]) => k.endsWith('Id') && hidden.has(v)) ||
            x.body?.includes?.('[['))
        ) {
          hidden.add(x.id)
          changed = true
        }
      }
    }
    return visible
      .filter((x) => !hidden.has(x.id))
      .map(({ type, id, title, source, deleted }) => ({ type, id, title, source, deleted }))
  }
}
