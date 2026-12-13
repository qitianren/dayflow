import { Locked, useAlarms } from './manage.jsx'
import { LockKeyhole } from 'lucide-react'
import { inactive } from './shared.mjs'
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  Search,
  Bell,
  PanelLeft,
  Moon,
  Sun,
  Check,
  CheckCircle2,
  Timer,
  ChevronRight,
  Settings2,
  X,
  RotateCcw,
  AlertCircle,
  GripVertical,
  NotebookPen,
} from 'lucide-react'
import { Brand, Avatar } from './Art.jsx'
import {
  C,
  id,
  icons,
  pages,
  routes,
  Small,
  Button,
  Modal,
  useApp,
  Confirm,
  Empty,
  dateText,
} from './ui.jsx'
import { day, clock, shift, timerLabel, defaults, at, modules } from './shared.mjs'
import { TaskEditor, Plans, Focus } from './plans.jsx'
import { Home } from './home.jsx'
import { Notes, Floating } from './notes.jsx'
import { Work, Fitness, Food, Games } from './modules.jsx'
import { Review, Settings } from './other.jsx'
import './style.css'
import './plus.css'

let auth = {},
  epoch = ''
async function api(path, p, blob = false) {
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
          body: blob ? p : JSON.stringify(p),
          keepalive: !blob && JSON.stringify(p).length < 30000,
        }
      : { cache: 'no-store' },
  )
  const data = await res.json()
  if (!res.ok) throw Object.assign(new Error(data.message), { status: res.status })
  return data
}
const getPage = () => Math.max(0, routes.indexOf(location.hash.slice(1).split('/')[0]))
const screens = [Home, Plans, Notes, Work, Fitness, Food, Games, Review, Settings]
const badges = { 1: 'task', 2: 'note', 3: 'project', 4: 'workout', 5: 'meal', 6: 'game', 7: 'review' }
function App() {
  const [snap, render] = useState(),
    [page, setPage] = useState(getPage),
    [now, tick] = useState(Date.now()),
    [dialog, open] = useState(),
    [msg, say] = useState(),
    [compact, fold] = useState(false),
    [offline, offlineSet] = useState(false),
    [destination, to] = useState(() => new URLSearchParams(location.hash.split('/')[1]).get('id')),
    [full, focus] = useState(false),
    [exit, setExit] = useState(false)
  const [floating, float] = useState(null)
  const latest = useRef(),
    timeout = useRef()
  const update = useCallback((r) => {
    if (r.token && auth.token && r.token !== auth.token) {
      location.reload()
      return
    }
    if (r.token) auth = r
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
    if (!latest.current && !location.hash && r.records.find((x) => x.type === 'settings')?.startPage)
      location.hash = routes[+r.records.find((x) => x.type === 'settings').startPage]
    if (r.access.mode) {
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
  const refresh = useCallback(
    () =>
      api('state')
        .then(update)
        .catch(() => offlineSet(true)),
    [update],
  )
  useEffect(() => {
    refresh()
    const t = setInterval(() => tick(Date.now()), 1000),
      s = new EventSource('/api/events')
    s.onmessage = refresh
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
      clearInterval(t)
      s.close()
      window.removeEventListener('hashchange', handle)
    }
  }, [])
  function go(i, target) {
    const hash = '#' + routes[i] + (target ? '/id=' + encodeURIComponent(target) : '')
    if (location.hash === hash) {
      to(target)
      open(null)
      focus(false)
      window.scrollTo(0, 0)
    } else location.hash = hash
  }
  const close = () => open(null)
  async function post(path, p, onConflict) {
    try {
      const r = await api(path, p)
      if (r.records) update(r)
      return r
    } catch (e) {
      toast(e.message)
      refresh()
      if (e.status === 409 && onConflict && e.message.startsWith('另一处')) await onConflict()
      return false
    }
  }
  const save = async (items, notice = '已保存到本机', onConflict) => {
    if (!Array.isArray(items)) items = [items]
    const key = id()
    const r = await post('save', { key, items }, onConflict)
    if (!r) return false
    if (notice) toast(notice)
    return r.records.find((x) => x.id === items[0].id) || true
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
  function task(t = {}) {
    open(<TaskEditor key={t.id || id()} initial={t} />)
  }
  const all = snap?.records || [],
    rows = all.filter((r) => !r.deleted)
  const of = (type) => rows.filter((r) => r.type === type)
  const prefs = { ...defaults, ...of('settings')[0] }
  const configure = (p, n) =>
    save({ id: 'preferences', type: 'settings', title: '个人设置', ...prefs, ...p }, n)
  const today = day(now)
  const tasks = of('task').sort(
    (a, b) => (a.start || '99').localeCompare(b.start || '99') || b.priority - a.priority,
  )
  const on = (d) => tasks.filter((t) => t.day === d && !inactive(t) && !t.unscheduled)
  const timer = of('timer').find((t) => !t.finished)
  const timers = of('timer')
  const review = (d) => of('review').find((r) => r.day === d)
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
  const search = () => open(<Finder />)
  const create = () => open(<Quick />)
  useEffect(() => {
    const handle = (e) => {
      if (snap?.access.mode || dialog || e.isComposing) return
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === (prefs.searchKey || 'k')) {
        e.preventDefault()
        search()
      }
      if (e.altKey && +e.key >= 1 && +e.key <= 9) {
        e.preventDefault()
        go(prefs.altKeys?.[e.key] ?? +e.key - 1)
      }
      if (e.key === 'Escape' && !dialog) focus(false)
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [dialog, snap?.access.mode, prefs.searchKey, prefs.altKeys])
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
    wall,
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
    open,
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
            <Small icon={PanelLeft} title="收起或展开侧栏" onClick={() => fold(!compact)} />
            <strong>{pages[page]}</strong>
            <button className="search" onClick={search}>
              <Search size={17} />
              搜索计划、便签、项目…<kbd>Ctrl {(prefs.searchKey || 'k').toUpperCase()}</kbd>
            </button>
            <div className="spacer" />
            {timer && (
              <Button kind="light timerBtn" icon={Timer} onClick={() => focus(true)}>
                {timerLabel(timer, now)}
              </Button>
            )}
            <Button kind="primary addBtn" icon={Plus} onClick={create}>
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
                  open(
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
          <Screen key={page + '-' + (destination || '')} />
        </main>
        {floating && !full && of('note').some((x) => x.id === floating) && (
          <Floating key={floating} note={of('note').find((x) => x.id === floating)} />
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
function Finder() {
  const { rows, go, task, close } = useApp(),
    [q, set] = useState(''),
    [area, A] = useState(''),
    [date, D] = useState('')
  const map = {
    note: 2,
    task: 1,
    project: 3,
    log: 3,
    material: 3,
    workout: 4,
    measurement: 4,
    meal: 5,
    food: 5,
    recipe: 5,
    game: 6,
    media: 6,
    review: 7,
  }
  return (
    <Modal name="全局搜索" close={close}>
      <input
        autoFocus
        placeholder="输入标题、内容或标签"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <div className="row">
        <select value={area} onChange={(e) => A(e.target.value)}>
          <option value="">全部模块</option>
          {pages.slice(1, 8).map((name, j) => (
            <option key={j} value={j + 1}>
              {name}
            </option>
          ))}
        </select>
        <input type="date" value={date} onChange={(e) => D(e.target.value)} />
      </div>
      <h4>{q ? '搜索结果' : '最近更新'}</h4>
      {rows
        .filter(
          (r) =>
            map[r.type] &&
            (!area || map[r.type] === +area) &&
            (!date || (r.day || day(r.updated)) === date) &&
            [r.title, r.body, r.desc, r.tag, r.day].join(' ').toLowerCase().includes(q.toLowerCase()),
        )
        .slice(0, 40)
        .map((r) => (
          <button
            key={r.id}
            className="result"
            onClick={() =>
              r.type === 'task'
                ? task(r)
                : go(map[r.type], r.type === 'note' || r.type === 'project' ? r.id : r.day)
            }
          >
            <span>{r.title || '未命名便签'}</span>
            <small>{pages[map[r.type]]}</small>
          </button>
        ))}
    </Modal>
  )
}
function Quick() {
  const { go, task, close, save, today } = useApp()
  return (
    <Modal name="快速新增" close={close}>
      <div className="quickGrid">
        {['计划', '便签', '开发工作项', '训练记录', '餐食', '游戏', '今日复盘'].map((s, i) => {
          const IC = icons[i + 1]
          return (
            <button
              key={s}
              onClick={() => (i === 0 ? task() : i === 2 ? task({ source: 'dev' }) : go(i + 1, 'new'))}
            >
              <IC size={24} />
              {s}
            </button>
          )
        })}
        <button onClick={() => task({ source: 'dev', kind: 'bug' })}>报告 Bug</button>
        <button
          onClick={async () => {
            if (await save({ id: id(), type: 'water', day: today, ml: 250, title: '饮水' })) close()
          }}
        >
          饮水 250 ml
        </button>
      </div>
    </Modal>
  )
}
createRoot(document.getElementById('root')).render(<App />)
