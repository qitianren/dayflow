import { Locked, useAlarms } from './manage.jsx'
import { LockKeyhole } from 'lucide-react'
import { inactive, scheduleIndex } from './shared.mjs'
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  Search,
  Bell,
  PanelLeft,
  Moon,
  Sun,
  Timer,
  ChevronRight,
  Settings2,
  X,
  RotateCcw,
} from 'lucide-react'
import { Brand, Avatar } from './Art.jsx'
import { C, id, icons, pages, routes, Small, Button, Modal, Empty } from './ui.jsx'
import { day, clock, shift, timerLabel, defaults, at } from './shared.mjs'
import { TaskEditor, Plans, Focus } from './plans.jsx'
import { Home } from './home.jsx'
import { Notes, Floating, download } from './notes.jsx'
import { Work, Fitness, Food, Games } from './modules.jsx'
import { Review, Settings } from './other.jsx'
import './style.css'
import './plus.css'
import './flow.css'
import { Finder, Quick } from './flow.jsx'
import { useClock } from './ui.jsx'
function TimerReadout({ timer }) {
  const now = useClock(!!timer.started)
  return <>{timerLabel(timer, now)}</>
}

let auth = {},
  epoch = ''
async function api(path, p, blob = false) {
  const body = p ? (blob ? p : JSON.stringify(p)) : undefined
  const res = await fetch(
    '/api/' + path,
    p
      ? {
          method: 'POST',
          headers: {
            'x-dayflow': auth.token,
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
const getPage = () => Math.max(0, routes.indexOf(location.hash.slice(1).split('/')[0]))
const screens = [Home, Plans, Notes, Work, Fitness, Food, Games, Review, Settings]
function App() {
  const [snap, render] = useState(),
    [page, setPage] = useState(getPage),
    now = useClock(
      true,
      snap?.records.some((r) => r.type === 'timer' && r.kind === 'play' && r.started && !r.deleted)
        ? 5000
        : 60000,
    ),
    [dialog, open] = useState(),
    [msg, say] = useState(),
    [compact, fold] = useState(() => {
      try {
        return localStorage.getItem('dayflow.compact') === '1'
      } catch {
        return false
      }
    }),
    [offline, offlineSet] = useState(false),
    [destination, to] = useState(() => new URLSearchParams(location.hash.split('/')[1]).get('id')),
    [full, focus] = useState(false),
    [exit, setExit] = useState(false)
  const [floating, float] = useState(null)
  const captures = useRef({})
  // Unsaved edits stay in this tab only, even when their editor unmounts.
  const edits = useRef(new Map())
  const [failed, setFailed] = useState(0),
    [retrying, retryingSet] = useState(false)
  const track = useCallback((key, entry) => {
    const pending = edits.current,
      prior = pending.get(key)
    if (entry) pending.set(key, entry)
    else pending.delete(key)
    if (entry?.failed || prior?.failed) setFailed([...pending.values()].filter((x) => x.failed).length)
  }, [])
  const retry = async () => {
    if (retrying) return
    retryingSet(true)
    try {
      for (const item of [...edits.current.values()]) {
        if (latest.current?.access.mode) break
        if (item.failed) await item.flush()
      }
    } finally {
      retryingSet(false)
    }
  }
  useEffect(() => {
    const warn = (e) => {
      if (!edits.current.size) return
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])
  const [visit, repeatVisit] = useState(0)
  const latest = useRef(),
    timeout = useRef()
  const update = useCallback((r) => {
    if (r.token && auth.token && r.token !== auth.token) {
      if (!edits.current.size || epoch !== r.epoch) {
        location.reload()
        return
      }
      // Same data directory, restarted service. Obtain fresh access policy and rows.
      auth = { token: r.token }
      latest.current = null
      if (r.changes) {
        api('state')
          .then(update)
          .catch(() => offlineSet(true))
        return
      }
    }
    if (r.token) auth = { token: r.token }
    if (!r.access || !r.mirror) {
      epoch = r.epoch
      render({ ...r, records: [], backups: [], access: { mode: 'upgrade' } })
      return
    }
    if (epoch && epoch !== r.epoch) {
      location.reload()
      return
    }
    epoch = r.epoch
    if (latest.current && r.policy < latest.current.policy) return
    if (r.changes) {
      const old = latest.current
      if (
        !old ||
        old.epoch !== r.epoch ||
        old.policy !== r.policy ||
        old.seq < r.from ||
        old.access.mode
      ) {
        api('state')
          .then(update)
          .catch(() => offlineSet(true))
        return
      }
      if (r.seq < old.seq) return
      const { changes, from, ...meta } = r
      const ids = new Set(changes.map((x) => x.id))
      const records =
        old.seq === r.seq ? old.records : [...changes, ...old.records.filter((x) => !ids.has(x.id))]
      r = { ...meta, records }
    }
    if (!latest.current && !location.hash && r.records.find((x) => x.type === 'settings')?.startPage)
      location.hash = routes[+r.records.find((x) => x.type === 'settings').startPage]
    if (r.access.mode) {
      captures.current = {}
      float(null)
      open(null)
      focus(false)
      if (!latest.current?.access.mode) say(null)
    }
    if (!latest.current || r.seq >= latest.current.seq) {
      latest.current = r
      render(r)
    }
    offlineSet(false)
  }, [])
  function toast(text, undo) {
    clearTimeout(timeout.current)
    say({ text, undo })
    timeout.current = setTimeout(() => say(null), undo ? 6500 : 3400)
  }
  const refresh = useCallback(() => {
    const prev = latest.current
    const query =
      prev && !prev.access.mode
        ? '?epoch=' + prev.epoch + '&policy=' + prev.policy + '&since=' + prev.seq
        : ''
    return api('state' + query)
      .then(update)
      .catch(() => offlineSet(true))
  }, [update])
  useEffect(() => {
    refresh()
    const s = new EventSource('/api/events')
    let delay
    s.onmessage = ({ data }) => {
      if (!data.startsWith('saved ')) {
        refresh()
        return
      }
      // The originating tab normally already received this revision in the POST response.
      const [, origin, seq] = data.split(' ')
      clearTimeout(delay)
      delay = setTimeout(() => {
        if (latest.current?.epoch !== origin || latest.current.seq < Number(seq)) refresh()
      }, 65)
    }
    s.onerror = () => offlineSet(true)
    const handle = () => {
      setPage(getPage())
      to(new URLSearchParams(location.hash.split('/')[1]).get('id'))
      open(null)
      focus(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', handle)
    return () => {
      clearTimeout(delay)
      s.close()
      window.removeEventListener('hashchange', handle)
    }
  }, [])
  function go(i, target) {
    const hash = '#' + routes[i] + (target ? '/id=' + encodeURIComponent(target) : '')
    if (location.hash === hash) {
      if (target) repeatVisit((n) => n + 1)
      to(target)
      open(null)
      focus(false)
      window.scrollTo(0, 0)
    } else location.hash = hash
  }
  const close = () => open(null)
  const priorFocus = useRef()
  React.useLayoutEffect(() => {
    if (!dialog && priorFocus.current) {
      if (priorFocus.current.isConnected) priorFocus.current.focus({ preventScroll: true })
      priorFocus.current = null
    }
  }, [dialog])
  function present(node) {
    if (node && !dialog) priorFocus.current = document.activeElement
    open(node)
  }
  async function post(path, p, onConflict) {
    if (['exit', 'restore', 'reset'].includes(path) && edits.current.size) {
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
        if (epoch !== p.base.epoch || latest.current?.access.mode) throw e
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
  const save = async (items, notice = '已保存到本机', onConflict, key = id()) => {
    if (!Array.isArray(items)) items = [items]
    const prev = latest.current
    const base =
      prev && !prev.access.mode ? { seq: prev.seq, epoch: prev.epoch, policy: prev.policy } : null
    const r = await post('save', { key, items, base }, onConflict)
    if (!r) return false
    const saved =
      (r.records || r.changes).find((x) => x.id === items[0].id) ||
      latest.current?.records.find((x) => x.id === items[0].id)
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
  async function change(o, patch, label) {
    const saved = await save({ ...o, ...patch }, null)
    if (saved) toast(label, () => save({ ...o, rev: saved.rev }, '已撤销'))
    return saved
  }
  const trash = (o) => change(o, { deleted: Date.now() }, '已移至回收站')
  const toggle = (t) =>
    t.state !== 'done' &&
    t.dependsId &&
    of('task').some((a) => a.id === t.dependsId && a.state !== 'done') &&
    !window.confirm('前置任务尚未完成，仍要完成此项吗？')
      ? false
      : change(
          t,
          {
            state: t.state === 'done' ? t.previous || 'todo' : 'done',
            previous: t.state === 'done' ? undefined : t.state,
          },
          t.state === 'done' ? '已重新打开' : '已完成 · 复盘已更新',
        )
  function task(t = {}, afterSave) {
    present(<TaskEditor key={t.id || id()} initial={t} afterSave={afterSave} />)
  }
  const { all, conflictsFor, rows, of, prefs, tasks, timers, on, review } = React.useMemo(() => {
    const all = snap?.records || [],
      rows = all.filter((r) => !r.deleted)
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
  }, [snap?.records])
  const configure = (p, n) =>
    save({ id: 'preferences', type: 'settings', title: '个人设置', ...prefs, ...p }, n)
  const today = day(now)
  const timer = timers.find((t) => !t.finished)
  const reminders = tasks
    .filter(
      (t) =>
        t.state !== 'done' &&
        !inactive(t) &&
        ((t.day === today && t.start) || (t.due && t.due <= today)) &&
        (!t.ends || t.ends >= today),
    )
    .map((t) => ({ s: (t.start || '今天') + '  ' + t.title, action: () => task(t) }))
  if (clock(new Date(now)) >= prefs.reviewAt && !review(today)?.finished)
    reminders.push({ s: '今天的复盘还没完成', action: () => go(7) })
  if (clock(new Date(now)) < prefs.settleAt && on(shift(today, -1)).some((t) => t.state !== 'done'))
    reminders.push({ s: '昨日待收尾', action: () => go(7, shift(today, -1)) })
  for (const x of of('event').filter((x) => x.day <= today && x.ends >= today))
    reminders.push({ s: x.title + ' · ' + x.ends + ' 结束', action: () => go(6, 'events') })
  useAlarms({ snap, prefs, tasks, timer, of, toast, post, now, today })
  const reminded = useRef('')
  useEffect(() => {
    if (
      !snap ||
      snap.access.mode ||
      review(today)?.finished ||
      clock(new Date(now)) < prefs.reviewAt ||
      reminded.current === today
    )
      return
    reminded.current = today
    toast('复盘时间到了，可以到「今日总结」整理今天的记录。')
  }, [today, prefs.reviewAt, !!snap, clock(new Date(now))])
  const walls = prefs.wallpapers || []
  const wall =
    prefs.wallByPage?.[page] ||
    walls[
      (prefs.rotation === 'time'
        ? Math.floor(new Date(now).getHours() / 6)
        : Math.floor(at(today) / 86400000)) % walls.length
    ] ||
    prefs.wallpaper
  const dark =
    prefs.theme === 'dark' ||
    (prefs.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
  const search = () => present(<Finder />)
  const create = () => present(<Quick />)
  useEffect(() => {
    const handle = (e) => {
      if (!snap || snap.access.mode || dialog || e.isComposing || e.defaultPrevented) return
      if (e.key === 'Escape') {
        focus(false)
        return
      }
      if (full || e.repeat) return
      if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        create()
        return
      }
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === (prefs.searchKey || 'k')) {
        e.preventDefault()
        search()
      }
      if (e.altKey && +e.key >= 1 && +e.key <= 9) {
        e.preventDefault()
        go(prefs.altKeys?.[e.key] ?? +e.key - 1)
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [dialog, full, snap?.access.mode, prefs.searchKey, prefs.altKeys])
  useEffect(() => {
    if (!snap) return
    const finished = timers.find((t) => t.expired && Date.now() - t.finished < 33000)
    if (finished) toast('计时已结束 · ' + finished.title)
  }, [timers.find((t) => t.expired)?.id])
  if (exit) return <div className="centerScreen">Dayflow 已退出，可关闭此标签页。</div>
  if (!snap)
    return (
      <div className="centerScreen">
        <Brand />
        {offline ? '无法连接本地服务，请重新启动 Dayflow' : '正在打开你的工作台…'}
      </div>
    )
  if (snap.access.mode === 'upgrade')
    return (
      <div className="centerScreen">
        <h2>检测到旧版本程序</h2>
        <p>请确认其他标签页已保存。退出旧程序后，重新双击桌面 Dayflow 即可更新。</p>
        <Button
          onClick={async () => {
            if (await post('exit', {})) setExit(true)
          }}
        >
          退出旧程序
        </Button>
      </div>
    )
  if (snap.access.mode) return <Locked snap={snap} post={post} message={msg?.text} />
  const Screen = screens[page]
  const context = {
    track,
    conflictsFor,
    wall,
    captures,
    float,
    all,
    rows,
    of,
    prefs,
    configure,
    task,
    save,
    post,
    change,
    trash,
    toggle,
    api,
    upload,
    today,
    review,
    on,
    tasks,
    timer,
    timers,
    go,
    destination,
    toast,
    close,
    open: present,
    now,
    focus,
    reminders,
    snap,
    exit: () => setExit(true),
  }
  return (
    <C.Provider value={context}>
      <div
        className={
          'app ' + (dark ? 'dark ' : '') + (compact ? 'compact ' : '') + (prefs.still ? 'still' : '')
        }
        style={{
          '--brand': prefs.color,
          fontFamily: prefs.font || undefined,
          '--corner': prefs.radius != null ? prefs.radius + 'px' : undefined,
          '--gap': prefs.space ? prefs.space + 'px' : undefined,
          '--panel': prefs.opacity
            ? 'rgba(' + (dark ? '26,42,65,' : '255,255,255,') + prefs.opacity / 100 + ')'
            : undefined,
        }}
      >
        {prefs.background === 'full' && wall && (
          <div
            className="wallpaper"
            style={{
              backgroundImage: 'url(/files/' + wall + ')',
              filter: 'blur(' + (prefs.blur || 0) + 'px) brightness(' + (prefs.brightness || 100) + '%)',
            }}
          />
        )}
        <aside inert={!!full || !!dialog} className="sidebar glass">
          <button className="brand" onClick={() => go(0)}>
            <Brand />
            <b>{prefs.appTitle || 'Dayflow'}</b>
          </button>
          <nav>
            {(prefs.order || pages.map((_, i) => i))
              .filter((i) => !prefs.hide?.includes(i))
              .map((i) => {
                const Icon = icons[i],
                  s = pages[i]
                return (
                  <React.Fragment key={s}>
                    {!prefs.order && [0, 3, 7].includes(i) && (
                      <div className="group">
                        {i === 0 ? '我的空间' : i === 3 ? '工作与生活' : '复盘与管理'}
                      </div>
                    )}
                    <button
                      aria-label={s}
                      title={s}
                      aria-current={page === i ? 'page' : undefined}
                      className={page === i ? 'active' : ''}
                      onClick={() => go(i)}
                    >
                      <Icon size={20} />
                      <span>{s}</span>
                      {i === 1 && on(today).some((x) => x.state !== 'done') && (
                        <em>{on(today).filter((x) => x.state !== 'done').length}</em>
                      )}
                    </button>
                  </React.Fragment>
                )
              })}
          </nav>
          <button className="profile" onClick={() => go(8)}>
            {prefs.avatar ? <img className="profilePic" src={'/files/' + prefs.avatar} /> : <Avatar />}
            <div>
              <b>{prefs.name || '我的工作台'}</b>
              <small>
                <i className={'dot ' + (offline ? 'bad' : '')} />
                {offline ? '连接中断' : '本地运行中'}
              </small>
            </div>
            <ChevronRight size={15} />
          </button>
        </aside>
        <main inert={!!full || !!dialog}>
          <header className="top glass">
            <Small
              icon={PanelLeft}
              title="收起或展开侧栏"
              aria-expanded={!compact}
              onClick={() => {
                fold(!compact)
                try {
                  localStorage.setItem('dayflow.compact', compact ? '0' : '1')
                } catch {}
              }}
            />
            <strong>{pages[page]}</strong>
            <button
              className="search"
              aria-label="全局搜索"
              aria-keyshortcuts={'Control+' + (prefs.searchKey || 'k').toUpperCase()}
              onClick={search}
            >
              <Search size={17} />
              搜索计划、便签、项目…<kbd>Ctrl {(prefs.searchKey || 'k').toUpperCase()}</kbd>
            </button>
            <div className="spacer" />
            {timer && (
              <Button kind="light timerBtn" icon={Timer} onClick={() => focus(true)}>
                <TimerReadout timer={timer} />
              </Button>
            )}
            <Button
              kind="primary addBtn"
              title="快速新增 · Alt + N"
              aria-keyshortcuts="Alt+N"
              icon={Plus}
              onClick={create}
            >
              快速新增
            </Button>
            <Small
              icon={dark ? Sun : Moon}
              title="切换深浅主题"
              onClick={() => configure({ theme: dark ? 'light' : 'dark' }, null)}
            />
            <div className="bell">
              <Small
                title="提醒中心"
                icon={Bell}
                onClick={() =>
                  present(
                    <Modal name="提醒中心" close={close}>
                      {reminders.length ? (
                        reminders.map((r, i) => (
                          <button key={i} className="result" onClick={r.action}>
                            {r.s}
                            <ChevronRight size={16} />
                          </button>
                        ))
                      ) : (
                        <Empty title="暂无提醒" icon={Bell} />
                      )}
                    </Modal>,
                  )
                }
              />
              {reminders.length > 0 && <i />}
            </div>
            <Small title="一键隐私锁定" icon={LockKeyhole} onClick={() => post('lock', {})} />
            <Small title="布局与偏好" icon={Settings2} onClick={() => go(8)} />
          </header>
          {(offline || snap.warning) && (
            <div className="alert">
              {offline ? '暂时无法连接本机服务，请保留此页面和未保存的内容。' : snap.warning}
            </div>
          )}
          {failed > 0 && (
            <div role="alert" className="alert between wrap">
              <div>
                <b>{failed} 处编辑尚未保存</b>
                <p>内容暂存在当前标签页，保存成功前请勿刷新或关闭。</p>
              </div>
              <div className="row">
                <Button
                  onClick={() =>
                    download(
                      'Dayflow-未保存内容-' + today + '.json',
                      JSON.stringify(
                        [...edits.current.values()].filter((x) => x.failed).map((x) => x.current.current),
                        null,
                        2,
                      ),
                      'application/json',
                    )
                  }
                  title="仅导出未保存的文字和附件引用，文件未加密"
                >
                  导出未保存内容
                </Button>
                <Button kind="primary" disabled={retrying} onClick={retry}>
                  {retrying ? '正在重试…' : '重新保存'}
                </Button>
              </div>
            </div>
          )}
          <Screen key={page + '-' + (destination || '') + '-' + visit} />
        </main>
        {floating && !full && of('note').some((x) => x.id === floating) && (
          <div inert={!!dialog}>
            <Floating key={floating} note={of('note').find((x) => x.id === floating)} />
          </div>
        )}
        {full && <Focus />}
        {dialog && <div className="dialogs">{dialog}</div>}
        {msg && (
          <div className="toast" role="status">
            {msg.text}
            {msg.undo && (
              <button
                onClick={() => {
                  say(null)
                  msg.undo()
                }}
              >
                <RotateCcw size={15} />
                撤销
              </button>
            )}
            <Small icon={X} title="关闭提示" onClick={() => say(null)} />
          </div>
        )}
      </div>
    </C.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
