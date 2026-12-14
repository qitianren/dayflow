import { Guard } from './protection.mjs'
import { error } from './error.mjs'
import { createBackground } from './background.mjs'

export function createService(data, { publish, hasClients, stop }) {
  let guard = new Guard(data),
    policy = 0,
    warning = ''
  const broadcast = (saved = false) =>
    publish(saved ? 'saved ' + data.id + ' ' + data.store.revision() : 'refresh')
  const jobs = createBackground(data, {
    broadcast,
    warn: (message) => {
      warning = message
    },
    canNotify: () => !hasClients() && !guard.mode,
    checkIdle() {
      if (guard.idle()) {
        guard.lock()
        policy++
        broadcast()
      }
    },
  })
  function snapshot(base) {
    const seq = data.store.revision()
    const delta =
      !guard.mode &&
      base?.epoch === data.id &&
      base.policy === policy &&
      Number.isSafeInteger(base.seq) &&
      base.seq >= 0 &&
      base.seq <= seq &&
      seq - base.seq <= 1000
    return {
      access: guard.info(),
      policy,
      directory: guard.mode ? '' : data.root,
      warning: warning || data.mirrorError || '',
      mirror: guard.mode ? {} : { folder: data.mirror.folder, at: data.mirror.at },
      epoch: data.id,
      seq,
      ...(delta
        ? { from: base.seq, changes: seq === base.seq ? [] : data.store.since(base.seq) }
        : { records: guard.mode === 'full' ? [] : guard.filter(data.store.list()) }),
      backups: guard.mode ? [] : data.list(),
    }
  }

  // Check current state after the full request has arrived. A restore or lock can
  // happen while a large upload is in flight.
  function execute(action, epoch, p) {
    if (epoch !== data.id) error('数据已恢复，请刷新页面', 409)
    if (guard.mode && action !== 'unlock') error('请先解除隐私保护', 403)
    if (action === 'upload') return { id: data.store.upload(p.bytes, p.mime) }
    if (action === 'import-package') {
      data.receive(p.bytes)
      broadcast()
      return snapshot()
    }
    if (action === 'unlock') {
      guard.unlock(p)
      policy++
    } else if (action === 'lock') {
      guard.lock(p.partial)
      policy++
    } else if (action === 'security') {
      guard.configure(p)
      policy++
    } else if (action === 'pulse') {
      guard.last = Date.now()
      return { ok: true }
    } else if (action === 'save') {
      data.store.commit(p.items, p.key)
      if (p.items.some((x) => x.type === 'timer')) {
        jobs.heartbeat()
        jobs.schedule()
      }
    } else if (action === 'backup-location') {
      data.setMirror(p.folder)
    } else if (action === 'clean-asset') {
      data.clean(p.id)
    } else if (action === 'backup') {
      data.backup()
      warning = ''
    } else if (action === 'check') {
      data.inspect(p.id)
      return { ok: true }
    } else if (action === 'reset') {
      if (p.seq !== data.store.revision() || p.confirm !== '清空当前记录') error('请核对清空范围', 409)
      guard.verify(p.password)
      data.reset()
      guard = new Guard(data)
      policy++
      jobs.schedule()
    } else if (action === 'restore') {
      if (p.seq !== data.store.revision() || p.confirm !== '恢复')
        error('当前数据发生变化，请重新核对', 409)
      data.restore(p.id)
      guard = new Guard(data)
      jobs.recoverTimer()
      policy++
      jobs.schedule()
    } else if (action === 'exit') {
      setTimeout(stop, 150)
      return { ok: true }
    } else error('未找到操作', 404)

    const saving = action === 'save'
    const result = snapshot(saving ? p.base : null)
    broadcast(saving)
    return result
  }
  function read(action, id) {
    if (guard.mode) error('请先解锁', 403)
    switch (action) {
      case 'health':
        return data.health()
      case 'package':
        return data.bundle(id)
      case 'history':
        return data.store.history(id)
      case 'asset':
        return data.store.asset(id)
      default:
        error('未找到操作', 404)
    }
  }
  return {
    snapshot,
    read,
    execute,
    start: jobs.start,
    close() {
      jobs.close()
      data.store.close()
    },
  }
}
