import { Files } from './studio.jsx'
import { useDraft } from './notes.jsx'
import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  Plus,
  Check,
  X,
  Clock3,
  ListChecks,
  CalendarDays,
  CalendarCheck,
  Flag,
  Star,
  MoreHorizontal,
  Timer,
  Play,
  Pause,
  Square,
  Maximize2,
  Minimize2,
  Target,
  ChevronRight,
  ChevronDown,
  NotebookPen,
  Trash2,
  CheckCircle2,
  ArrowRight,
  GripVertical,
  RotateCcw,
  ChartColumn,
  Flame,
} from 'lucide-react'
import {
  useApp,
  useClock,
  id,
  Button,
  Small,
  Tabs,
  Modal,
  Field,
  Select,
  Gallery,
  Page,
  Title,
  DateNav,
  Empty,
  Bar,
  Chart,
  Step,
  dateText,
  mins,
  pct,
  weekDays,
  useEdit,
  titleField,
} from './ui.jsx'
import {
  modules,
  seriesEdits,
  slots,
  occurrenceKey,
  habitRest,
  habitProgress,
  at,
  shift,
  clock,
  day,
  weekday,
  timerLabel,
  timerSegments,
  seconds,
  durationOn,
} from './shared.mjs'
import { scenery } from './Art.jsx'
export const done = (t) => t.state === 'done'
const stage = { todo: '待处理', doing: '进行中', verify: '待验证', done: '已完成' }
import { parsePlan } from './flow.mjs'
import { Capture } from './flow.jsx'
export function TaskEditor({ initial, afterSave }) {
  const { close, today, of, save, trash, on, go, toast, task, tasks } = useApp()
  const [t, set] = useState(() => ({
    type: 'task',
    id: id(),
    title: '',
    day: today,
    source: 'life',
    state: 'todo',
    priority: 0,
    checks: [],
    ...initial,
  }))
  const [scope, Scope] = useState('one')
  const draftId = 'draft-' + t.id
  const { patch, flush, status } = useDraft(
    of('draft').find((x) => x.id === draftId) || {
      type: 'draft',
      id: draftId,
      title: '计划草稿',
      value: t,
    },
  )
  const edit = (v) => {
    const value = { ...t, ...v }
    set(value)
    patch({ value })
  }
  const series = t.repeatOf || t.id
  const [exception, E] = useState('')
  const root = tasks.find((x) => x.id === series)
  const updates = seriesEdits(t, initial, tasks, scope)
  const parent = updates.find((x) => x.id === series) || root || t
  const pattern = { ...parent, ...parent.pattern }
  const anchor = pattern.originDay || pattern.day
  const previewStart = t.day >= today ? t.day : today
  const previewEnd = shift(previewStart, 29)
  const preview = useMemo(() => {
    if (!pattern.repeat || !anchor || !t.day || !Number.isFinite(at(anchor))) return []
    const used = new Set(tasks.filter((x) => x.repeatOf === series).map(occurrenceKey))
    const future = slots(pattern, previewEnd, tasks).filter((d) => d >= previewStart && !used.has(d))
    if (!pattern.start || !future.length) return future.map((day) => ({ day, clashes: [] }))
    const occupied = new Map()
    for (const x of tasks) {
      if (x.id === series || x.repeatOf === series || x.unscheduled) continue
      const check = (d, other) => {
        if (
          d >= previewStart &&
          d <= previewEnd &&
          other.start &&
          pattern.start < (other.end || other.start + 'a') &&
          (pattern.end || pattern.start + 'a') > other.start
        )
          occupied.set(d, [...(occupied.get(d) || []), other.title])
      }
      if (!['cancelled', 'skipped', 'done'].includes(x.state)) check(x.day, x)
      if (x.repeat && !x.repeatOf && x.state !== 'cancelled') {
        const built = new Set(tasks.filter((k) => k.repeatOf === x.id).map(occurrenceKey))
        for (const d of slots(x, previewEnd, tasks)) if (!built.has(d)) check(d, { ...x, ...x.pattern })
      }
    }
    return future.map((day) => ({ day, clashes: occupied.get(day) || [] }))
  }, [tasks, t, scope, today])
  const single = !!(initial.rev && initial.repeat && scope === 'one')
  const prop = (k) => ({ value: t[k] ?? '', onChange: (e) => edit({ [k]: e.target.value }) })
  const [draft, write] = useState(''),
    [busy, lock] = useState(false)
  const projects = of('project')
  const conflicts = on(t.day).filter(
    (x) =>
      x.id !== t.id &&
      x.start &&
      t.start &&
      t.start < (x.end || x.start + 'a') &&
      (t.end || t.start + 'a') > x.start &&
      !done(x),
  )
  async function submit(e) {
    e.preventDefault()
    if (!t.title.trim() || busy) return
    if (!single && t.repeat === 'days' && !t.week?.length) return toast('请至少选一个星期')
    if (!single && t.until && t.until < t.day && t.repeat) return toast('请检查重复结束日期')
    lock(true)
    const d = await flush()
    if (!d) {
      lock(false)
      return
    }
    const { issue, ...parsed } = parsePlan(t.title, t.day, today)
    const base = {
      ...t,
      ...(!t.rev && !t.start && !issue && parsed.title && parsed.title !== t.title ? parsed : {}),
      projectId: t.source === 'dev' ? t.projectId || null : null,
      checks: draft.trim() ? [...t.checks, { s: draft, done: false }] : t.checks,
    }
    if (t.kind === 'bug' && initial.state !== t.state)
      base.validation = [...(t.validation || []), { state: t.state, at: Date.now(), result: t.fix }]
    const items = seriesEdits(base, initial, tasks, scope)
    if (d.rev) items.push({ ...d, deleted: Date.now() })
    const r = await save(
      items,
      initial.noteId && !initial.rev ? '已关联到计划' : t.rev ? '更改已保存' : '已添加计划',
    )
    if (r) {
      if (typeof afterSave === 'function') afterSave()
      close()
      if (initial.noteId && !initial.rev) go(1, base.day)
    }
    lock(false)
  }
  return (
    <Modal side name={t.rev ? '计划详情' : t.noteId ? '便签转为计划' : '新增计划'} close={close}>
      <form onSubmit={submit}>
        <div className="fields">
          <Field
            label="计划名称"
            required
            autoFocus
            placeholder="例：明天下午3点整理开发文档"
            {...prop('title')}
            onBlur={() => {
              if (!t.rev && !t.start) {
                const { issue, ...a } = parsePlan(t.title, t.day)
                if (!issue && a.title && a.title !== t.title) edit(a)
              }
            }}
          />
          <div className="cols">
            <Field label="所属模块">
              <Select options={modules} {...prop('source')} />
            </Field>
            <Field label="执行日期" type="date" required {...prop('day')} />
          </div>
          {t.source === 'dev' && (
            <div className="cols">
              <Field label="关联项目">
                <Select
                  options={{
                    '': '未指定项目',
                    ...Object.fromEntries(projects.map((p) => [p.id, p.title])),
                  }}
                  {...prop('projectId')}
                />
              </Field>
              <Field label="工作项类型">
                <Select options={{ task: '任务', requirement: '需求', bug: 'Bug' }} {...prop('kind')} />
              </Field>
            </div>
          )}
          {t.source === 'dev' && (
            <>
              <div className="cols">
                <Field label="目标版本" {...prop('version')} />
                <Field label="验收条件" {...prop('criteria')} />
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={!!t.unscheduled}
                  onChange={() => edit({ unscheduled: !t.unscheduled })}
                />{' '}
                仅跟踪截止日期，暂不安排执行
              </label>
              {t.kind === 'bug' && (
                <>
                  <div className="cols">
                    <Field label="严重程度">
                      <Select
                        options={{ '': '未分级', low: '低', medium: '中', high: '高', critical: '阻塞' }}
                        {...prop('severity')}
                      />
                    </Field>
                    <Field label="现象" {...prop('symptom')} />
                    <Field label="预期" {...prop('expected')} />
                    <Field label="实际" {...prop('actual')} />
                  </div>
                  <Field label="修复与验证结果" {...prop('fix')} />
                  {t.validation?.map((v, i) => (
                    <small key={i}>
                      {day(v.at)} · {stage[v.state]} · {v.result}
                    </small>
                  ))}
                </>
              )}
            </>
          )}
          {t.recipe && (
            <div className="cols">
              <Field label="份数" type="number" min=".1" required step=".1" {...prop('portions')} />
              <Field label="餐次">
                <Select
                  options={{ 早餐: '早餐', 午餐: '午餐', 晚餐: '晚餐', 加餐: '加餐' }}
                  {...prop('mealKind')}
                />
              </Field>
            </div>
          )}
          <div className="cols">
            <Field label="开始时间" type="time" {...prop('start')} />
            <Field label="结束时间" type="time" {...prop('end')} />
          </div>
          {conflicts.length > 0 && (
            <div className="alert">与「{conflicts[0].title}」时间重叠。可调整时间或保留重叠。</div>
          )}
          <div className="cols">
            <Field label="状态">
              <Select options={stage} {...prop('state')} />
            </Field>
            <Field label="优先级">
              <Select options={{ 0: '无', 1: '低', 2: '中', 3: '高' }} {...prop('priority')} />
            </Field>
          </div>
          <div className="cols">
            <Field label="截止日期" type="date" {...prop('due')} />
            <Field label="重复">
              <Select
                aria-label="重复"
                disabled={single}
                options={{
                  '': '不重复',
                  daily: '每天',
                  weekdays: '周一至周五',
                  weekly: '每周',
                  weekend: '周末',
                  monthly: '每月',
                  yearly: '每年',
                  days: '指定星期',
                  interval: '每隔若干天',
                  after: '完成后间隔',
                }}
                {...prop('repeat')}
              />
            </Field>
          </div>
          {t.repeat && !single && (
            <div className="cols">
              <Field label="重复至（可选）" type="date" {...prop('until')} />
              {t.source === 'play' && <Field label="每日刷新时间" type="time" {...prop('reset')} />}
            </div>
          )}
          {t.repeat && !single && (
            <>
              <div className="cols">
                <Field label="总次数（含本次）" type="number" min={1} {...prop('count')} />
                {['interval', 'after'].includes(t.repeat) && (
                  <Field label="间隔天数" type="number" required min={1} {...prop('interval')} />
                )}
              </div>
              {t.repeat === 'days' && (
                <div className="row wrap">
                  {[1, 2, 3, 4, 5, 6, 0].map((w) => (
                    <label key={w}>
                      <input
                        type="checkbox"
                        checked={!!t.week?.includes(w)}
                        onChange={(e) =>
                          edit({
                            week: e.target.checked
                              ? [...(t.week || []), w]
                              : t.week.filter((x) => x !== w),
                          })
                        }
                      />
                      {'日一二三四五六'[w]}
                    </label>
                  ))}
                </div>
              )}
            </>
          )}
          {initial.repeat && initial.rev && (
            <Field label="修改周期范围">
              <Select
                options={{ one: '仅本次', future: '本次及以后（含系列规则）', all: '全部重复事项' }}
                value={scope}
                onChange={(e) => {
                  Scope(e.target.value)
                  if (root && initial.repeatOf && e.target.value !== 'one' && scope === 'one')
                    edit({
                      repeat: root.repeat,
                      interval: root.interval,
                      week: root.week,
                      count: root.count,
                      until: root.until,
                      except: root.except,
                      reset: root.reset,
                    })
                }}
              />
              <small>
                {single
                  ? '仅调整这次的安排。修改重复规则请先切换范围。'
                  : '更新后续生成规则和未完成事项，保留其他已结束记录。涉及 ' +
                    updates.length +
                    ' 条记录（含系列设置）。'}
              </small>
            </Field>
          )}
          {pattern.repeat && (
            <details className="seriesPreview">
              <summary>
                未来 30 天 · 待生成 {preview.length} 次 · {preview.filter((x) => x.clashes.length).length}{' '}
                次冲突
              </summary>
              <small>只预览尚未生成的日期。跳过的日期占用一次重复名额，已生成的任务请单独调整。</small>
              {!single && pattern.repeat !== 'after' && (
                <div className="row wrap">
                  <input
                    aria-label="跳过日期"
                    type="date"
                    value={exception}
                    onChange={(e) => E(e.target.value)}
                  />
                  <Button
                    disabled={!exception || exception <= anchor}
                    onClick={() => {
                      edit({ except: [...new Set([...(t.except || []), exception])].sort() })
                      E('')
                    }}
                  >
                    跳过该日
                  </Button>
                </div>
              )}
              <div className="row wrap">
                {pattern.except?.map((d) => (
                  <Button
                    key={d}
                    disabled={single}
                    onClick={() => edit({ except: pattern.except.filter((x) => x !== d) })}
                  >
                    已跳过 {d} {single ? '' : '×'}
                  </Button>
                ))}
              </div>
              {preview.map((x) => (
                <p key={x.day} className={x.clashes.length ? 'alert' : ''}>
                  {x.day}　{pattern.start || '全天'}{' '}
                  {x.clashes.length ? '与 ' + x.clashes.join('、') + ' 重叠' : ''}
                </p>
              ))}
            </details>
          )}
          <div className="row wrap">
            <label>
              <input
                type="checkbox"
                checked={!!t.core}
                onChange={(e) => edit({ core: e.target.checked })}
              />{' '}
              核心目标
            </label>
            <label>
              <input
                type="checkbox"
                checked={!!t.important}
                onChange={() => edit({ important: !t.important })}
              />{' '}
              重要
            </label>
            <label>
              <input type="checkbox" checked={!!t.urgent} onChange={() => edit({ urgent: !t.urgent })} />{' '}
              紧急
            </label>
          </div>
          {t.checks.map((x, i) => (
            <div className="row" key={i}>
              <input
                type="checkbox"
                checked={x.done}
                onChange={() =>
                  edit({ checks: t.checks.map((v, k) => (i === k ? { ...v, done: !v.done } : v)) })
                }
              />
              <span>{x.s}</span>
              <Small
                title="删除子任务"
                icon={X}
                onClick={() => edit({ checks: t.checks.filter((_, j) => j !== i) })}
              />
            </div>
          ))}
          <div className="row">
            <input
              placeholder="添加子任务"
              value={draft}
              onChange={(e) => write(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  if (draft.trim()) {
                    edit({ checks: [...t.checks, { s: draft, done: false }] })
                    write('')
                  }
                }
              }}
            />
            <Small
              icon={Plus}
              title="添加子任务"
              onClick={() => {
                if (draft.trim()) {
                  edit({ checks: [...t.checks, { s: draft, done: false }] })
                  write('')
                }
              }}
            />
          </div>
          <Field label={t.kind === 'bug' ? '复现步骤和解决记录' : '备注'}>
            <textarea {...prop('desc')} rows={3} />
          </Field>
          <details>
            <summary>关联、提醒、附件与结算</summary>
            <div className="fields">
              <div className="cols">
                <Field label="自定义提醒" type="datetime-local" {...prop('remind')} />
                <Field label="预计分钟" type="number" min={1} {...prop('estimate')} />
                <Field label="标签" {...prop('tag')} />
                <Field label="未完成时">
                  <Select
                    {...prop('rule')}
                    options={{ '': '沿用模块规则', move: '顺延', skip: '跳过', stay: '原日保留' }}
                  />
                </Field>
              </div>
              <Field label="前置任务">
                <Select
                  options={{
                    '': '无',
                    ...Object.fromEntries(tasks.filter((v) => v.id !== t.id).map((v) => [v.id, v.title])),
                  }}
                  {...prop('dependsId')}
                />
              </Field>
              <Field label="来源便签">
                <Select
                  options={{ '': '无', ...Object.fromEntries(of('note').map((v) => [v.id, v.title])) }}
                  {...prop('noteId')}
                />
              </Field>
              <Files value={t.files} set={(files) => edit({ files })} />
              <div className="row wrap">
                <Button
                  disabled={!t.title.trim()}
                  onClick={() =>
                    save({ type: 'template', id: id(), title: t.title, value: t }, '计划模板已保存')
                  }
                >
                  保存为模板
                </Button>
                {t.rev && (
                  <Button
                    onClick={() =>
                      task({
                        ...t,
                        id: id(),
                        rev: 0,
                        state: 'todo',
                        noteId: null,
                        repeatOf: null,
                        originDay: null,
                        slot: null,
                        pattern: null,
                        anchor: null,
                        except: [],
                        core: false,
                        moves: [],
                      })
                    }
                  >
                    复制计划
                  </Button>
                )}
              </div>
            </div>
          </details>
          <Gallery images={t.images} set={(images) => edit({ images })} />
          {t.noteId && (
            <Button icon={NotebookPen} onClick={() => go(2, t.noteId)}>
              打开原便签
            </Button>
          )}
          {t.moves?.length > 0 && (
            <small>改期记录　{t.moves.map((m) => m.date + ' → ' + m.to).join('、')}</small>
          )}
        </div>
        <div className="actions">
          <small>{status && '草稿 · ' + status}</small>
          {t.rev && (
            <Small
              icon={Trash2}
              title="删除计划"
              onClick={async () => {
                if (await trash(t)) close()
              }}
            />
          )}
          <Button onClick={close}>取消</Button>
          <button className="btn primary" disabled={busy}>
            {t.rev ? '保存更改' : '加入计划'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function Tasks({ list, compact = false, allowDrop = false, timeline = false, highlight }) {
  const { toggle, task, today, timer, focus, now, toast } = useApp()
  const { start } = useTimer()
  const time = clock(new Date(now))
  const current = (t) =>
    (timer?.taskId === t.id && !!timer.started) ||
    t.state === 'doing' ||
    (!done(t) && t.day === today && t.start && t.start <= time && t.end && time < t.end)
  return (
    <div className={'taskList' + (timeline ? ' timelineRows' : '')}>
      {list.map((t) => (
        <div
          key={t.id}
          draggable={allowDrop}
          onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
          className={'taskRow ' + (done(t) ? 'completed ' : '') + (current(t) ? 'working' : '')}
        >
          <span className="taskTime">
            {t.start || '全天'}
            {timeline && t.end && <small>{t.end}</small>}
          </span>
          <button
            title={done(t) ? '取消完成' : '标为完成'}
            aria-label={(done(t) ? '取消完成 ' : '完成 ') + t.title}
            className={'check ' + (done(t) ? 'on' : '')}
            onClick={() => toggle(t)}
          >
            {done(t) && <Check size={14} />}
          </button>
          <button className="taskName" onClick={() => task(t)}>
            {t.core && <Star size={14} fill="#ffac25" color="#ffac25" />}
            <span title={t.title}>{t.title}</span>
            {t.checks?.length > 0 && (
              <small>
                {t.checks.filter((x) => x.done).length}/{t.checks.length}
              </small>
            )}
            {t.priority == 3 && <Flag size={14} color="#e65e59" />}
          </button>
          {highlight === t.id && <small className="nowFlag">{current(t) ? '进行中' : '接下来'}</small>}
          {t.needsTime && !t.start && <small className="redText">冲突待排期</small>}
          {t.estimate && <small>{t.estimate} 分钟</small>}
          {t.due && t.due < today && !done(t) && <small className="redText">逾期</small>}
          <span className={'pill ' + t.source}>{modules[t.source]}</span>
          {t.day === today && !done(t) && (!timer || timer.taskId === t.id) && (
            <button
              className={'startHere ' + (timer ? 'inProgress' : '')}
              title={timer ? '查看专注' : '开始专注'}
              aria-label={(timer ? '查看专注 ' : '开始专注 ') + t.title}
              onClick={async () => {
                if (timer) focus(true)
                else if (await start(t)) toast('开始专注 · ' + t.title)
              }}
            >
              {timer ? <Timer size={15} /> : <Play size={14} />}
            </button>
          )}
          {!compact && <Small icon={MoreHorizontal} title="编辑计划" onClick={() => task(t)} />}
        </div>
      ))}
    </div>
  )
}
export function QuickTask({ date, source }) {
  return <Capture inline date={date} source={source} />
}
export function useTimer() {
  const { save, timer, prefs, toast, timers, today, focus } = useApp()
  async function start(task, kind = 'focus', game, mode = 'normal', custom) {
    if (timer) {
      toast('请先结束当前计时')
      return
    }
    const round =
      (timers.filter((t) => t.kind === 'focus' && t.expired && day(t.finished) === today).length % 4) + 1
    const limit =
      kind === 'break'
        ? (round === 1 ? prefs.longRest : prefs.rest) * 60
        : custom || (kind === 'focus' && mode !== 'up' ? prefs.focus * 60 : 0)
    return save(
      {
        id: id(),
        type: 'timer',
        title: kind === 'break' ? '放松休息' : task?.title || game?.title || '自由专注',
        started: Date.now(),
        elapsed: 0,
        taskId: task?.id,
        projectId: task?.projectId,
        gameId: game?.id,
        limit,
        kind,
        round,
        periods: [],
      },
      null,
    )
  }
  async function control(action) {
    const n = Date.now(),
      periods = timerSegments(timer, n),
      elapsed = periods.reduce((s, [a, b]) => s + b - a, 0)
    return save(
      {
        ...timer,
        periods,
        recovered: false,
        started: action === 'resume' ? n : null,
        elapsed,
        finished: action === 'finish' ? n : null,
      },
      action === 'finish' ? '计时已记录' : null,
    )
  }
  return { start, control }
}
function Soundscape() {
  const [tone, T] = useState(''),
    [level, V] = useState(15),
    audio = useRef(),
    music = useRef()
  function stop() {
    audio.current?.ctx.close()
    if (music.current) {
      music.current.pause()
      URL.revokeObjectURL(music.current.src)
    }
    audio.current = null
    music.current = null
  }
  useEffect(() => stop, [])
  const noise = (k) => {
    stop()
    T(k)
    if (!k) return
    const ctx = new AudioContext(),
      b = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate)
    const d = b.getChannelData(0)
    let last = 0
    for (let i = 0; i < d.length; i++) {
      let x = Math.random() * 2 - 1
      last = 0.985 * last + 0.065 * x
      d[i] = k === 'white' ? x : last
    }
    const source = ctx.createBufferSource(),
      gain = ctx.createGain()
    gain.gain.value = level / 400
    source.buffer = b
    source.loop = true
    source.connect(gain).connect(ctx.destination)
    source.start()
    audio.current = { ctx, gain }
  }
  return (
    <div className="row wrap">
      <Select
        value={tone}
        options={{
          '': '关闭背景音',
          white: '白噪音',
          brown: '棕噪音',
          ...(tone === 'file' ? { file: '本机音乐' } : {}),
        }}
        onChange={(e) => noise(e.target.value)}
      />
      <label className="btn">
        本地音乐
        <input
          type="file"
          hidden
          accept="audio/*"
          onChange={(e) => {
            let f = e.target.files[0]
            if (!f) return
            stop()
            const a = (music.current = new Audio(URL.createObjectURL(f)))
            a.volume = level / 100
            a.loop = true
            a.play()
            T('file')
          }}
        />
      </label>
      <input
        type="range"
        aria-label="音量"
        min={0}
        max={100}
        value={level}
        onChange={(e) => {
          const v = +e.target.value
          V(v)
          if (audio.current) audio.current.gain.gain.value = v / 400
          if (music.current) music.current.volume = v / 100
        }}
      />
    </div>
  )
}
export function Focus({ mini = false }) {
  const { timer, timers, focus, today, on, prefs, toast, save, toggle, tasks } = useApp(),
    now = useClock(!!timer?.started),
    { start, control } = useTimer()
  const [choice, pick] = useState(''),
    [mode, set] = useState('normal')
  const [memo, M] = useState(''),
    [outcome, O] = useState('')
  const list = on(today).filter((t) => !done(t))
  const linked = tasks.find((t) => t.id === timer?.taskId)
  const last = timers.find((t) => t.finished),
    rest = last?.kind === 'focus' && last?.expired
  const active = timer || { limit: mode === 'up' ? 0 : prefs.focus * 60 }
  const priorSeconds = useMemo(
    () =>
      mini
        ? 0
        : timers
            .filter((t) => t.kind === 'focus' && t.finished)
            .reduce((s, t) => s + durationOn(t, today), 0),
    [mini, timers, today],
  )
  const elapsed = priorSeconds + (timer?.kind === 'focus' ? durationOn(timer, today, now) : 0)
  const finish = async () => {
    const t = await control('finish')
    if (t && outcome) await save({ ...t, outcome })
    O('')
  }
  const controls = timer ? (
    <>
      <Button
        kind="primary"
        icon={timer.started ? Pause : Play}
        onClick={() => control(timer.started ? 'pause' : 'resume')}
      >
        {timer.started ? '暂停' : '继续'}
      </Button>
      <Button icon={Square} onClick={finish}>
        结束
      </Button>
    </>
  ) : (
    <>
      <Button
        kind="primary"
        icon={Play}
        onClick={() =>
          start(
            list.find((t) => t.id === choice),
            'focus',
            null,
            mode,
          )
        }
      >
        开始专注
      </Button>
      {rest && <Button onClick={() => start(null, 'break')}>休息</Button>}
    </>
  )
  if (mini)
    return (
      <section className="card miniTimer">
        <Title
          icon={Timer}
          color="purple"
          right={<Small title="全屏专注" icon={Maximize2} onClick={() => focus(true)} />}
        >
          {timer ? '正在计时' : '专注计时'}
        </Title>
        <div className="between">
          <b className="digits">{timerLabel(active, now)}</b>
          <div className="row">{controls}</div>
        </div>
        {timer ? (
          <small>
            {timer.title} ·{' '}
            {timer.started
              ? '进行中'
              : timer.recovered
                ? '上次中断，已暂停，请核对后继续或结束'
                : '已暂停'}
          </small>
        ) : (
          <div className="row focusSelect">
            <select aria-label="专注任务" value={choice} onChange={(e) => pick(e.target.value)}>
              <option value="">自由专注</option>
              {list.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <button onClick={() => set(mode === 'up' ? 'normal' : 'up')}>
              {mode === 'up' ? '正计时' : '番茄钟'}
            </button>
          </div>
        )}
      </section>
    )
  return (
    <div className="fullFocus">
      {scenery}
      <Button className="leave" icon={Minimize2} onClick={() => focus(false)}>
        退出全屏
      </Button>
      <div className="focusMain">
        <p>今日已专注 {mins(elapsed)}</p>
        <h1>{timer?.title || '准备好，专注一件事'}</h1>
        <div
          className="dial"
          style={{ '--piece': (active.limit ? seconds(active, now) / active.limit : 0) * 360 + 'deg' }}
        >
          <b>{timerLabel(active, now)}</b>
          <span>{timer ? '第 ' + timer.round + ' 轮' : '番茄专注'}</span>
        </div>
        <div className="row">
          {controls}
          {linked && !done(linked) && <Button onClick={() => toggle(linked)}>完成任务</Button>}
        </div>
        <div className="focusTools fields">
          <Soundscape />
          {!timer && (
            <select value={choice} onChange={(e) => pick(e.target.value)}>
              <option value="">自由专注</option>
              {list.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          )}
          {timer && (
            <input
              placeholder="本轮成果 · 结束时保存"
              value={outcome}
              onChange={(e) => O(e.target.value)}
            />
          )}
          <div className="row">
            <input value={memo} onChange={(e) => M(e.target.value)} placeholder="专注中想到的事…" />
            <Button
              disabled={!memo.trim()}
              onClick={async () => {
                if (await save({ type: 'note', title: memo.slice(0, 50), body: memo, id: id() })) M('')
              }}
            >
              记便签
            </Button>
          </div>
          {linked?.checks?.map((x, i) => (
            <label key={i}>
              <input
                type="checkbox"
                checked={x.done}
                onChange={() =>
                  save({
                    ...linked,
                    checks: linked.checks.map((v) => (v === x ? { ...v, done: !v.done } : v)),
                  })
                }
              />
              {x.s}
            </label>
          ))}
        </div>
      </div>
    </div>
  )
}
function Habits({ days, setD }) {
  const { of, save, trash, today, review, timers, task, snap, toast } = useApp(),
    edit = useEdit()
  const habits = of('habit')
  function auto(h, d) {
    if (h.kind === 'protein')
      return (
        of('meal')
          .filter((x) => x.day === d)
          .reduce((s, x) => s + (+x.protein || 0), 0) >= h.target
      )
    if (h.kind === 'work')
      return (
        timers
          .filter((t) => t.kind === 'work' || (t.kind === 'focus' && t.projectId))
          .reduce((s, t) => s + durationOn(t, d), 0) >=
        h.target * 60
      )
    if (h.kind === 'sleep')
      return !!review(d)?.bed && review(d).bed >= '12:00' && review(d).bed <= (h.bed || '23:00')
    if (h.kind === 'play') {
      const amount = timers.filter((t) => t.kind === 'play').reduce((s, t) => s + durationOn(t, d), 0)
      return d < today && amount > 0 && amount <= h.target * 60
    }
    if (h.kind === 'water')
      return (
        of('water')
          .filter((w) => w.day === d)
          .reduce((s, w) => s + w.ml, 0) >= h.target
      )
    if (h.kind === 'fitness') return of('workout').some((w) => w.day === d)
    if (h.kind === 'review') return !!review(d)?.finished
    if (h.kind === 'focus')
      return (
        timers.filter((t) => t.kind === 'focus').reduce((s, t) => s + durationOn(t, d), 0) >=
        h.target * 60
      )
    return false
  }
  const [selected, select] = useState('')
  const tracked = habits.find((h) => h.id === selected)
  const year = days[3].slice(0, 4),
    jan = year + '-01-01'
  const first = weekDays(jan)[0]
  const calendar = Array.from({ length: 378 }, (_, i) => shift(first, i))
  const resting = habitRest
  const achieved = (h, d) => d >= h.from && d <= today && !resting(h, d) && (h.log?.[d] || auto(h, d))
  const series = useMemo(() => {
    const combined = tracked ? [tracked] : habits
    return calendar.map((d) => combined.filter((h) => achieved(h, d)).length)
  }, [year, tracked?.id, snap.seq, today, Math.floor(Date.now() / 60000)])
  const total = series.reduce((n, v, i) => n + (calendar[i].startsWith(year) && v > 0 ? 1 : 0), 0)
  function add(h = {}) {
    edit(
      'habit',
      h.id ? '编辑习惯' : '添加习惯',
      [
        titleField,
        [
          'kind',
          '自动关联',
          'select',
          {
            manual: '手动打卡',
            water: '饮水量 (ml)',
            fitness: '完成训练',
            review: '今日复盘',
            focus: '专注分钟数',
            protein: '蛋白质 (g)',
            work: '开发分钟数',
            sleep: '入睡时间',
            play: '游戏上限（分钟）',
          },
        ],
        ['target', '数量目标', 'number', { min: 1 }],
        ['bed', '最迟入睡', 'time'],
        ['from', '起始日期', 'date', {}, true],
        [
          'rest',
          '打卡安排',
          'select',
          { none: '每天', weekend: '周末休息', days: '指定星期', interval: '按间隔天数' },
        ],
        ['cycle', '统计周期', 'select', { week: '每周', month: '每月' }],
        ['pause', '暂停日期', 'date'],
        ['resume', '恢复日期', 'date'],

        ['reward', '达标奖励'],
      ],
      {
        kind: 'manual',
        from: today,
        target: 1,
        cycle: 'week',
        rest: 'none',
        days: [1, 2, 3, 4, 5],
        every: 2,
        ...h,
      },
      (x) => {
        if (x.rest === 'days' && !x.days?.length) {
          toast('请至少选择一个星期')
          return false
        }
        if (x.resume && x.pause && x.resume <= x.pause) {
          toast('恢复日期需要晚于暂停日期')
          return false
        }
        return x
      },
      {
        children: (x, set) => (
          <div className="fields">
            {x.rest === 'days' && (
              <div className="row wrap">
                {[1, 2, 3, 4, 5, 6, 0].map((w) => (
                  <Button
                    key={w}
                    kind={x.days?.includes(w) ? 'primary' : ''}
                    onClick={() =>
                      set({
                        ...x,
                        days: x.days.includes(w) ? x.days.filter((v) => v !== w) : [...x.days, w],
                      })
                    }
                  >
                    周{'日一二三四五六'[w]}
                  </Button>
                ))}
              </div>
            )}
            {x.rest === 'interval' && (
              <Field
                label="每隔多少天打卡一次"
                type="number"
                min="1"
                max="365"
                required
                value={x.every}
                onChange={(e) => set({ ...x, every: e.target.value })}
              />
            )}
            {x.cycle === 'month' ? (
              <Field
                label="每月目标天数"
                type="number"
                min="1"
                max="31"
                value={x.monthly || ''}
                onChange={(e) => set({ ...x, monthly: e.target.value })}
              />
            ) : (
              <Field
                label="每周目标天数"
                type="number"
                min="1"
                max="7"
                value={x.weekly || ''}
                onChange={(e) => set({ ...x, weekly: e.target.value })}
              />
            )}
            <small>留空则按全部计划日计算。暂停和休息日不计入目标。</small>
          </div>
        ),
      },
    )
  }
  return (
    <section className="card">
      <Title
        icon={Flame}
        color="orange"
        right={
          <Button icon={Plus} onClick={() => add()}>
            添加习惯
          </Button>
        }
      >
        习惯打卡
      </Title>
      {habits.length ? (
        <div className="habitgrid">
          {['习惯', ...days.map((d) => '周' + weekday(d))].map((s) => (
            <small key={s}>{s}</small>
          ))}
          {habits.map((h) => (
            <React.Fragment key={h.id}>
              <button onClick={() => add(h)}>{h.title}</button>
              {days.map((d) => (
                <button
                  key={d}
                  title={
                    d +
                    ' ' +
                    h.title +
                    (resting(h, d)
                      ? ' · 休息'
                      : auto(h, d)
                        ? ' · 自动达标'
                        : h.log?.[d]
                          ? ' · 手动打卡'
                          : '')
                  }
                  disabled={d < h.from || d > today || resting(h, d) || auto(h, d)}
                  className={'check ' + (achieved(h, d) ? 'on' : '')}
                  onClick={() => save({ ...h, log: { ...h.log, [d]: !h.log?.[d] } }, '习惯记录已更新')}
                >
                  {resting(h, d) ? (
                    '休'
                  ) : achieved(h, d) ? (
                    <Check size={14} />
                  ) : d <= today && ['sleep', 'play'].includes(h.kind) ? (
                    '?'
                  ) : (
                    ''
                  )}
                </button>
              ))}
            </React.Fragment>
          ))}
        </div>
      ) : (
        <Empty title="从一个小习惯开始" desc="手动打卡，或关联专注、训练、复盘和饮水记录。" />
      )}
      {habits.map((h) => {
        const { goal, count, dates } = habitProgress(h, days, achieved)
        return (
          <p key={h.id}>
            {h.title} · {h.cycle === 'month' ? dates[0].slice(0, 7) : '本周'}　{count} / {goal} 天　
            {goal > 0 && count >= goal ? h.reward || '已达标' : ''}
          </p>
        )
      })}
      <div className="between habitTop">
        <h3>{year} 年打卡热力图</h3>
        <Select
          aria-label="查看习惯"
          options={{ '': '全部习惯', ...Object.fromEntries(habits.map((h) => [h.id, h.title])) }}
          value={selected}
          onChange={(e) => select(e.target.value)}
        />
      </div>
      <div className="heatmap">
        {calendar.map((d, i) => (
          <i
            key={d}
            onClick={() => setD(d)}
            style={{
              cursor: 'pointer',
              visibility: d.startsWith(year) ? 'visible' : 'hidden',
              background: series[i] ? 'var(--brand)' : 'var(--field)',
              opacity: series[i] ? 0.45 + (0.55 * series[i]) / (tracked ? 1 : habits.length) : 1,
            }}
            title={d + ' · 达标 ' + series[i] + ' 项'}
          />
        ))}
      </div>
      <h3>个人成就 · 全年打卡 {total} 天</h3>
      <div className="row wrap awards">
        {[1, 7, 30, 100, 200, 365].map((n) => (
          <span key={n} className={total >= n ? 'lit' : ''}>
            <Flame size={18} /> {n === 1 ? '初次打卡' : n + ' 天'}
          </span>
        ))}
      </div>
    </section>
  )
}
export function Plans() {
  const { destination, today, on, task, change, tasks, of, trash, save } = useApp()
  const [date, setD] = useState(/^\d{4}-/.test(destination) ? destination : today),
    [view, pick] = useState(destination === 'habit' ? '习惯打卡' : '时间轴'),
    [filter, choose] = useState(''),
    [left, L] = useState(true),
    [right, R] = useState(true)
  useEffect(() => setD((d) => (d === shift(today, -1) && !destination ? today : d)), [today])
  const list = on(date).filter((t) => !filter || t.source === filter),
    days = weekDays(date)
  useEffect(() => {
    if (destination === 'new') task()
  }, [])
  const drop = (e, d) => {
    e.preventDefault()
    const t = tasks.find((t) => t.id === e.dataTransfer.getData('text/plain'))
    if (t && t.day !== d) change(t, { day: d }, '已调整日期')
  }
  const beginning = date.slice(0, 8) + '01',
    month = Array.from({ length: 42 }, (_, i) => shift(weekDays(beginning)[0], i))
  const calendar = (dates, small) => (
    <div className={'cal ' + (small ? 'smallcal' : '')}>
      {'一二三四五六日'.split('').map((d) => (
        <small key={d}>{d}</small>
      ))}
      {dates.map((d) => (
        <button
          onDrop={(e) => drop(e, d)}
          onDragOver={(e) => e.preventDefault()}
          key={d}
          className={date === d ? 'selected' : date.slice(0, 7) !== d.slice(0, 7) ? 'faded' : ''}
          onClick={() => {
            setD(d)
            if (!small) pick('时间轴')
          }}
        >
          {+d.slice(-2)}
          {on(d).length > 0 &&
            (small ? (
              <i />
            ) : (
              on(d)
                .slice(0, 3)
                .map((t) => (
                  <span
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
                    key={t.id}
                    className={'pill ' + t.source}
                  >
                    {t.title}
                  </span>
                ))
            ))}
        </button>
      ))}
    </div>
  )
  return (
    <Page
      name={dateText(date)}
      sub={'已完成 ' + list.filter(done).length + ' / ' + list.length + ' 项计划'}
      actions={
        <>
          <DateNav date={date} set={setD} />
          <Button kind="primary" icon={Plus} onClick={() => task({ day: date })}>
            新增计划
          </Button>
        </>
      }
    >
      {(of('draft').length > 0 || of('template').length > 0 || list.length > 1) && (
        <details className="planTools">
          <summary>
            草稿 {of('draft').length} · 模板 {of('template').length} · 批量安排
          </summary>
          <div className="card fields">
            {[...of('draft'), ...of('template')].map((o) => (
              <div key={o.id} className="between">
                <Button
                  onClick={() =>
                    task(
                      o.type === 'draft'
                        ? o.value
                        : {
                            ...o.value,
                            rev: 0,
                            id: id(),
                            noteId: null,
                            day: date,
                            core: false,
                            moves: [],
                            state: 'todo',
                            repeatOf: null,
                            slot: null,
                            pattern: null,
                            anchor: null,
                            except: [],
                            originDay: date,
                          },
                    )
                  }
                >
                  {o.type === 'draft' ? '继续草稿' : '从模板新建'} · {o.value.title}
                </Button>
                <Button onClick={() => trash(o)}>移除</Button>
              </div>
            ))}
            <Button
              onClick={() => {
                const rows = list.filter((t) => !done(t) && !t.repeat && !t.repeatOf)
                if (
                  rows.length &&
                  window.confirm(
                    '顺延所有普通未完成任务至次日？\\n' + rows.map((x) => x.title).join('、'),
                  )
                )
                  save(rows.map((t) => ({ ...t, day: shift(date, 1), core: false })))
              }}
            >
              顺延本日非重复待办
            </Button>
          </div>
        </details>
      )}
      <div className="week">
        {days.map((d) => (
          <button key={d} className={d === date ? 'on' : ''} onClick={() => setD(d)}>
            周{weekday(d)}　{+d.slice(-2)}
            <small>
              {on(d).filter(done).length}/{on(d).length}
            </small>
          </button>
        ))}
      </div>
      <Tabs
        items={['时间轴', '清单', '周计划', '月历', '四象限', '习惯打卡', '数据统计']}
        value={view}
        set={pick}
      />
      {view === '习惯打卡' ? (
        <Habits days={days} setD={setD} />
      ) : view === '月历' ? (
        <section className="card">{calendar(month)}</section>
      ) : view === '周计划' ? (
        <div className="weekView">
          {days.map((d) => (
            <section
              className="card"
              key={d}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => drop(e, d)}
            >
              <div className="between">
                周{weekday(d)}
                <Small icon={Plus} title="添加" onClick={() => task({ day: d })} />
              </div>
              {on(d).map((t) => (
                <button
                  className="weekTask"
                  key={t.id}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)}
                  onClick={() => task(t)}
                >
                  {t.start}
                  <br />
                  {t.title}
                </button>
              ))}
            </section>
          ))}
        </div>
      ) : view === '四象限' ? (
        <div className="cols">
          {['重要且紧急', '重要不紧急', '紧急不重要', '不重要不紧急'].map((s, i) => (
            <section key={s} className="card quadrant">
              <Title icon={Flag} color={['orange', 'blue', 'purple', 'green'][i]}>
                {s}
              </Title>
              <Tasks
                list={list.filter((t) => !!t.important === i < 2 && !!t.urgent === (i % 2 === 0))}
                compact
              />
            </section>
          ))}
        </div>
      ) : view === '数据统计' ? (
        <section className="card">
          <Title icon={ChartColumn}>本周任务完成率 (%)</Title>
          <Chart
            labels={days.map((d) => '周' + weekday(d))}
            values={days.map((d) => (on(d).length ? pct(on(d).filter(done).length, on(d).length) : null))}
          />
        </section>
      ) : (
        <div className="planGrid">
          {left && (
            <section className="card calpan">
              <h3>{date.slice(0, 7)}</h3>
              {calendar(month, true)}
              <h4>核心三件事</h4>
              {[0, 1, 2].map((i) => {
                const t = list.filter((t) => t.core)[i]
                return (
                  <button key={i} className="result" onClick={() => task(t || { day: date, core: true })}>
                    {t?.title || '＋ 添加核心目标'}
                  </button>
                )
              })}
              <h4>计划来源</h4>
              <Select
                value={filter}
                options={{ '': '所有模块', ...modules }}
                onChange={(e) => choose(e.target.value)}
              />
            </section>
          )}
          <section className="card flex1">
            <Title
              icon={ListChecks}
              right={
                <div className="row">
                  {view === '时间轴' && date === today && (
                    <button
                      className="link"
                      onClick={() =>
                        document.querySelector('.currentHour')?.scrollIntoView({ block: 'center' })
                      }
                    >
                      回到现在
                    </button>
                  )}
                  <button className="link" onClick={() => L(!left)}>
                    {left ? '收起' : '打开'}左栏
                  </button>
                  <button className="link" onClick={() => R(!right)}>
                    {right ? '收起' : '打开'}右栏
                  </button>
                </div>
              }
            >
              {view}
            </Title>
            <QuickTask date={date} source={filter} />
            {view === '清单' ? (
              <Tasks list={list} allowDrop />
            ) : (
              <>
                <Tasks list={list.filter((t) => !t.start)} allowDrop />
                <div className="hours">
                  {Array.from({ length: 24 }, (_, j) => j).map((h) => (
                    <div
                      key={h}
                      ref={(el) => {
                        if (
                          el &&
                          h === (date === today ? Math.max(0, new Date().getHours() - 2) : 7) &&
                          !el.parentElement.dataset.ready
                        ) {
                          el.parentElement.scrollTop = el.offsetTop
                          el.parentElement.dataset.ready = 'yes'
                        }
                      }}
                      className={
                        'hour ' + (date === today && new Date().getHours() === h ? 'currentHour' : '')
                      }
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        const t = tasks.find((t) => t.id === e.dataTransfer.getData('text/plain'))
                        if (t) {
                          const start = String(h).padStart(2, '0') + ':00'
                          const duration = t.end && t.start ? at(date, t.end) - at(date, t.start) : 0
                          const end = duration ? clock(new Date(at(date, start) + duration)) : ''
                          if (end && end <= start) task({ ...t, day: date, start, end: '' })
                          else change(t, { day: date, start, end }, '排期已更新')
                        }
                      }}
                    >
                      <button
                        onClick={() => task({ day: date, start: String(h).padStart(2, '0') + ':00' })}
                      >
                        {String(h).padStart(2, '0')}:00　＋
                      </button>
                      <Tasks
                        list={list.filter((t) => t.start && +t.start.slice(0, 2) === h)}
                        compact
                        allowDrop
                      />
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
          {right && (
            <div className="stack planRight">
              <Focus mini />
              <section className="card">
                <Title icon={Target}>当日进度</Title>
                <h1>{list.length ? pct(list.filter(done).length, list.length) + '%' : '—'}</h1>
                <Bar value={list.filter(done).length} total={list.length} />
                <h4>习惯打卡</h4>
                <Button onClick={() => pick('习惯打卡')}>本周习惯　{of('habit').length} 项</Button>
              </section>
            </div>
          )}
        </div>
      )}
    </Page>
  )
}
