import React, { useState, useMemo, useRef, useEffect } from 'react'
import {
  Search,
  X,
  ArrowRight,
  CalendarDays,
  Plus,
  Droplets,
  Bug,
  NotebookPen,
  CornerDownLeft,
  ListPlus,
} from 'lucide-react'
import { Modal, Small, Button, useApp, icons, pages, id, short, dateText, Select } from './ui.jsx'
import { parsePlan, searchIndex, matches } from './flow.mjs'
import { modules } from './shared.mjs'

function Mark({ text, terms }) {
  if (!terms.length) return text
  const parts = [],
    lower = text.toLowerCase()
  let start = 0
  while (start < text.length) {
    let first = -1,
      longest = ''
    for (const t of terms) {
      const i = lower.indexOf(t, start)
      if (i >= 0 && (first < 0 || i < first || (i === first && t.length > longest.length))) {
        first = i
        longest = t
      }
    }
    if (first < 0) break
    parts.push(
      text.slice(start, first),
      <mark key={first}>{text.slice(first, first + longest.length)}</mark>,
    )
    start = first + longest.length
  }
  return (
    <>
      {parts}
      {text.slice(start)}
    </>
  )
}
const colors = ['blue', 'blue', 'gold', 'blue', 'green', 'orange', 'purple', 'blue', 'blue']
export function Finder() {
  const { rows, go, task, close, open, today } = useApp()
  const [q, Q] = useState(''),
    [area, A] = useState(''),
    [date, D] = useState(''),
    [active, S] = useState(0),
    [limit, L] = useState(35)
  const input = useRef(),
    list = useRef()
  const index = useMemo(() => searchIndex(rows), [rows])
  const terms = useMemo(() => [...new Set(q.trim().toLowerCase().split(/\s+/).filter(Boolean))], [q])
  const results = useMemo(() => matches(index, terms, area, date), [index, terms, area, date])
  const nav =
    area || date
      ? []
      : pages
          .map((s, i) => ({ title: s, area: i }))
          .filter((o) => terms.length && terms.every((t) => o.title.includes(t)))
  const options = [...nav, ...results.slice(0, limit).map(({ x, snippet }) => ({ ...x, snippet }))]
  const selected = Math.max(0, Math.min(active, options.length - 1))
  const reset = () => {
    S(0)
    L(35)
    if (list.current) list.current.scrollTop = 0
  }
  function visit({ area, r }) {
    if (!r) return go(area)
    if (r.type === 'task') return task(r)
    if (r.type === 'note') {
      const body = (r.body || '').toLowerCase()
      const offset = terms.map((t) => body.indexOf(t)).find((pos) => pos >= 0)
      return go(area, offset == null ? r.id : r.id + '@' + offset)
    }
    go(area, r.type === 'project' ? r.id : r.projectId || r.day)
  }
  function key(e) {
    if (e.nativeEvent.isComposing || !options.length) return
    if (e.key === 'Enter') {
      e.preventDefault()
      visit(options[selected])
    }
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault()
      const i = (selected + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
      S(i)
      list.current.children[i]?.scrollIntoView({ block: 'nearest' })
    }
  }
  return (
    <Modal name="全局搜索" close={close}>
      <div className="findBox">
        <div className="queryLine">
          <Search size={20} />
          <input
            ref={input}
            autoFocus
            role="combobox"
            maxLength={160}
            aria-label="搜索内容"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls="matches"
            aria-activedescendant={options.length ? 'match-' + selected : undefined}
            placeholder="输入标题、内容或标签"
            value={q}
            onChange={(e) => {
              Q(e.target.value)
              reset()
            }}
            onKeyDown={key}
          />
          {q && (
            <Small
              icon={X}
              title="清空搜索"
              onClick={() => {
                Q('')
                reset()
                input.current.focus()
              }}
            />
          )}
        </div>
        <div className="filters">
          <Select
            aria-label="搜索模块"
            value={area}
            options={{
              '': '全部模块',
              ...Object.fromEntries(pages.slice(1, 8).map((s, i) => [i + 1, s])),
            }}
            onChange={(e) => {
              A(e.target.value)
              reset()
            }}
          />
          <input
            aria-label="搜索日期"
            type="date"
            value={date}
            onChange={(e) => {
              D(e.target.value)
              reset()
            }}
          />
          <Button
            kind={date === today ? 'light' : ''}
            onClick={() => {
              D(date === today ? '' : today)
              reset()
            }}
          >
            今天
          </Button>
          {(area || date) && (
            <Button
              kind="bare"
              onClick={() => {
                D('')
                A('')
                reset()
                input.current.focus()
              }}
            >
              重置
            </Button>
          )}
        </div>
        <div className="between findLabel">
          <small aria-live="polite">
            {q.trim() || area || date ? '匹配结果' : '最近更新'} · {results.length + nav.length}
          </small>
          <small>↑ ↓ 选择　Enter 打开</small>
        </div>
        <div ref={list} id="matches" role="listbox" aria-label="匹配结果">
          {options.map(({ r, title, area, snippet, date }, i) => {
            const Icon = icons[area]
            return (
              <button
                role="option"
                aria-selected={selected === i}
                id={'match-' + i}
                className="hit"
                key={r?.id || 'nav' + area}
                onClick={() => visit(options[i])}
              >
                <span className={'symbol ' + colors[area]}>
                  <Icon size={18} />
                </span>
                <span className="hitText">
                  <b>
                    <Mark text={title} terms={terms} />
                  </b>
                  {snippet && (
                    <small>
                      <Mark text={snippet} terms={terms} />
                    </small>
                  )}
                </span>
                <small className="hitMeta">
                  {r ? pages[area] : '打开页面'}
                  {date && (
                    <>
                      <br />
                      {date}
                    </>
                  )}
                </small>
                <CornerDownLeft size={15} />
              </button>
            )
          })}
        </div>
        {results.length > limit && (
          <Button kind="bare" onClick={() => L(limit + 35)}>
            显示更多结果
          </Button>
        )}
        {!options.length && (
          <div className="noHits">
            <Search size={28} />
            <b>没有找到匹配的记录</b>
            <small>试试更短的关键词或清除筛选。</small>
          </div>
        )}
        <div className="findFooter">
          <Button icon={ListPlus} onClick={() => task({ title: q.trim(), day: date || today })}>
            新建计划
          </Button>
          <Button icon={NotebookPen} onClick={() => open(<Quick initial={q.trim()} note />)}>
            记为便签
          </Button>
        </div>
      </div>
    </Modal>
  )
}
function overlaps(t, o) {
  return (
    t.start &&
    o.start &&
    o.state !== 'done' &&
    o.start < (t.end || t.start + 'a') &&
    t.start < (o.end || o.start + 'a')
  )
}
export function Capture({ date, initial = '', note = false, inline = false, source = 'life' }) {
  const { today, task, on, save, toast, close, captures } = useApp()
  const draftKey = inline ? 'inline' : initial ? 'fromSearch' : 'quick'
  const cached = initial ? null : captures.current[draftKey]
  const [value, V] = useState(cached?.value ?? initial),
    [memo, M] = useState(cached?.memo ?? note),
    [busy, B] = useState(false),
    [category, C] = useState(cached?.category || source || 'life')
  useEffect(() => {
    if (!initial) captures.current[draftKey] = value ? { value, memo, category } : null
  }, [value, memo, category])
  const input = useRef(),
    lock = useRef(false)
  const { issue, ...plan } = parsePlan(value, date || today, today)
  const clashes = !memo && plan.start ? on(plan.day).filter((t) => overlaps(plan, t)) : []
  const hint = memo
    ? '仅保存在本机'
    : issue ||
      [
        plan.day === today ? '今天' : dateText(plan.day),
        plan.start || '全天',
        plan.end && '– ' + plan.end,
        plan.title,
      ]
        .filter(Boolean)
        .join(' ')
  async function submit(e) {
    e.preventDefault()
    if (!value.trim() || lock.current) return
    if (!memo && (issue || !plan.title)) {
      toast(issue || '请补充计划名称')
      input.current.focus()
      return
    }
    lock.current = true
    B(true)
    try {
      const saved = await save(
        memo
          ? { id: id(), type: 'note', body: value, title: short(value) }
          : {
              ...plan,
              id: id(),
              type: 'task',
              source: inline ? source || 'life' : category,
              state: 'todo',
              checks: [],
            },
        null,
      )
      if (saved) {
        toast(
          memo ? '便签已保存' : plan.day === today ? '已加入今日计划' : '已加入 ' + plan.day + ' 的计划',
          () => save({ ...saved, deleted: Date.now() }, '已撤销'),
        )
        delete captures.current[draftKey]
        V('')
        if (inline) requestAnimationFrame(() => input.current?.focus())
        else close()
      }
    } finally {
      lock.current = false
      B(false)
    }
  }
  const details = () => {
    if (lock.current) return
    task(
      {
        ...(issue ? { title: value, day: date || today } : plan),
        source: inline ? source || 'life' : category,
      },
      () => {
        delete captures.current[draftKey]
        if (inline) V('')
      },
    )
  }
  const props = {
    ref: input,
    autoFocus: !inline,
    disabled: busy,
    value,
    onChange: (e) => V(e.target.value),
    onKeyDown: (e) => {
      if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
      if (e.repeat) {
        e.preventDefault()
        return
      }
      if (!memo && e.shiftKey) {
        e.preventDefault()
        details()
      } else if (memo && e.ctrlKey) submit(e)
    },
  }
  return (
    <form className={'capture ' + (inline ? 'inlineCapture' : '')} onSubmit={submit}>
      {!inline && (
        <div className="between">
          <div className="seg">
            {['计划', '便签'].map((s, i) => (
              <button
                type="button"
                key={s}
                className={memo === !!i ? 'on' : ''}
                onClick={() => {
                  M(!!i)
                  requestAnimationFrame(() => input.current?.focus())
                }}
              >
                {s}
              </button>
            ))}
          </div>
          {!memo && (
            <Select
              aria-label="快速录入模块"
              options={modules}
              value={category}
              onChange={(e) => C(e.target.value)}
            />
          )}
        </div>
      )}
      {memo ? (
        <textarea {...props} rows={4} placeholder="写下想法，Ctrl + Enter 保存" aria-label="速记便签" />
      ) : (
        <div className="quicktask">
          <Plus size={18} />
          <input
            {...props}
            aria-label={inline ? '快速添加计划' : '速记计划'}
            placeholder="明天下午3点半 整理文档 30分钟"
          />
          {inline && (
            <>
              <button disabled={!value.trim() || busy}>添加</button>
              <Small title="详细编辑" icon={ArrowRight} onClick={details} />
            </>
          )}
        </div>
      )}
      {value.trim() && !memo && (
        <div className="captureHint" role="status">
          <CalendarDays size={15} />
          <span title={hint}>{hint}</span>
        </div>
      )}
      {clashes.length > 0 && (
        <small className="conflictHint">与「{clashes[0].title}」时段重叠，仍可添加。</small>
      )}
      {!inline && (
        <div className="between">
          <small>{memo ? 'Ctrl + Enter 保存' : 'Enter 保存 · Shift + Enter 详细编辑'}</small>
          <div className="row">
            {!memo && <Button onClick={details}>详细编辑</Button>}
            <button disabled={busy || !value.trim()} className="btn primary">
              {memo ? '保存便签' : '加入计划'}
            </button>
          </div>
        </div>
      )}
    </form>
  )
}
export function Quick({ initial = '', note = false }) {
  const { go, task, close, save, today, toast } = useApp()
  const [busy, B] = useState(false)
  const items = [
    [2, '开发工作项', () => task({ source: 'dev' })],
    [3, '训练记录'],
    [4, '餐食'],
    [5, '游戏'],
    [6, '今日复盘', () => go(7)],
    [0, '报告 Bug', () => task({ source: 'dev', kind: 'bug' }), Bug],
    [
      4,
      '饮水 250 ml',
      async () => {
        if (busy) return
        B(true)
        const w = await save({ id: id(), type: 'water', day: today, ml: 250, title: '饮水' }, null)
        if (w) {
          close()
          toast('已记录饮水 250 ml', () => save({ ...w, deleted: Date.now() }, '已撤销'))
        }
        B(false)
      },
      Droplets,
    ],
    [1, '完整便签', () => go(2, 'new')],
  ]
  return (
    <Modal name="快速新增" close={close}>
      <Capture {...{ initial, note }} />
      <div className="between findLabel">
        <small>常用操作</small>
        <kbd>Alt + N</kbd>
      </div>
      <div className="launchGrid">
        {items.map(([i, s, action, Icon = icons[i + 1]]) => (
          <button key={s} disabled={busy} onClick={action || (() => go(i + 1, 'new'))}>
            <span className={'symbol ' + colors[i + 1]}>
              <Icon size={18} />
            </span>
            {s}
          </button>
        ))}
      </div>
    </Modal>
  )
}
