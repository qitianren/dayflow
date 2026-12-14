import { cursor, reconcile } from './sync.mjs'

// A single tab owns its credentials, revision cursor, and event stream.
export function createConnection({ hasEdits, toast, onSnapshot, onOffline, reload }) {
  let token, epoch, latest
  async function api(path, p, blob = false) {
    const body = p ? (blob ? p : JSON.stringify(p)) : undefined
    const res = await fetch(
      '/api/' + path,
      p
        ? {
            method: 'POST',
            headers: {
              'x-dayflow': token,
              'x-epoch': epoch,
              'Content-Type': blob ? p.type : 'application/json',
            },
            body,
            keepalive: !blob && body.length < 30000 && new TextEncoder().encode(body).length < 60000,
          }
        : { cache: 'no-store' },
    )
    const data = await res.json()
    if (!res.ok) throw Object.assign(new Error(data.message), { status: res.status })
    return data
  }

  function update(r) {
    if (epoch && epoch !== r.epoch) return reload()
    if (r.token && token && r.token !== token) {
      if (!hasEdits()) return reload()
      latest = undefined
    }
    if (r.token) token = r.token
    epoch = r.epoch
    if (!r.access || !r.mirror) {
      r = { ...r, records: [], backups: [], access: { mode: 'upgrade' } }
    }
    const next = reconcile(latest, r)
    if (!next) return refresh(true)
    if (next === latest) return
    const previous = latest
    latest = next
    onSnapshot(next, previous)
    onOffline(false)
  }
  function refresh(full = false) {
    const base = !full && cursor(latest)
    const query = base
      ? '?' + new URLSearchParams({ epoch: base.epoch, policy: base.policy, since: base.seq })
      : ''
    return api('state' + query)
      .then(update)
      .catch(() => onOffline(true))
  }
  function subscribe() {
    // The server sends "ready" on every connection, including reconnections.
    // Reading after that event closes the gap between the initial GET and subscription.
    const s = new EventSource('/api/events')
    const fallback = setTimeout(() => refresh(), 1000)
    let delay
    s.onmessage = ({ data }) => {
      clearTimeout(fallback)
      if (!data.startsWith('saved ')) {
        clearTimeout(delay)
        refresh()
        return
      }
      const [, origin, seq] = data.split(' ')
      clearTimeout(delay)
      delay = setTimeout(() => {
        if (latest?.epoch !== origin || latest.seq < Number(seq)) refresh()
      }, 65)
    }
    s.onerror = () => onOffline(true)
    return () => {
      clearTimeout(delay)
      clearTimeout(fallback)
      s.close()
    }
  }
  async function post(path, p, onConflict) {
    if (['exit', 'restore', 'reset'].includes(path) && hasEdits()) {
      toast('有编辑内容还没保存，保存成功后请再试')
      return false
    }
    try {
      let r
      try {
        r = await api(path, p)
      } catch (e) {
        // Only saves have a request key in SQLite. Never replay other operations.
        if (path !== 'save' || e.status || !p.key || epoch !== p.base?.epoch) throw e
        await new Promise((resolve) => setTimeout(resolve, 220))
        if (!latest || epoch !== p.base.epoch || latest.access.mode || latest.policy !== p.base.policy)
          throw e
        r = await api(path, p)
      }
      if (r.records || r.changes) update(r)
      return r
    } catch (e) {
      toast(e.status ? e.message : '本机服务暂时不可用，请保留此页面并重试')
      refresh()
      if (e.status === 409 && onConflict && e.message.startsWith('另一处')) await onConflict()
      return false
    }
  }
  const save = async (items, notice = '已保存到本机', onConflict, key = crypto.randomUUID()) => {
    if (!Array.isArray(items)) items = [items]
    const base = cursor(latest)
    const r = await post('save', { key, items, base }, onConflict)
    if (!r) return false
    const saved =
      (r.records || r.changes).find((x) => x.id === items[0].id) ||
      latest?.records.find((x) => x.id === items[0].id)
    if (onConflict && saved && saved.rev !== (items[0].rev || 0) + 1) {
      await onConflict()
      return false
    }
    if (notice) toast(notice)
    return saved || true
  }
  async function upload(file) {
    if (!file) return
    try {
      return (await api('upload', file, true)).id
    } catch (e) {
      toast(e.message)
    }
  }

  return { subscribe, post, save, api, upload, locked: () => !!latest?.access.mode }
}
