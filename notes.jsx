import { noteBlocks, moveBlock } from './blocks.mjs'
import { Vault, Canvas, ImportNote, Rich, Code, Formula, Files } from './studio.jsx'
import React, { useState, useRef, useEffect } from 'react'
import {
  Plus,
  Check,
  X,
  Search,
  Pin,
  Star,
  Archive,
  Trash2,
  History,
  NotebookPen,
  ImagePlus,
  ListChecks,
  Tags,
  Palette,
  ArrowRight,
  FileDown,
  Copy,
  Maximize2,
  CalendarPlus,
  Pencil,
  Clock,
  FileText,
  CodeXml,
  Bold,
  Heading,
  Eye,
  RotateCcw,
  ChevronRight,
  CheckSquare,
} from 'lucide-react'
import {
  useApp,
  id,
  short,
  Button,
  Small,
  Page,
  Title,
  Modal,
  Field,
  Select,
  Tabs,
  Gallery,
  Empty,
  Confirm,
  dateText,
} from './ui.jsx'
import { day, clock } from './shared.mjs'
export const colors = ['#fff6ce', '#e4f0ff', '#ebf9e8', '#fce4e4', '#ece6ff']
export function download(name, data, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([data], { type: mime })),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export function useDraft(source) {
  const { save, toast, all, track } = useApp()
  const retired =
    ['training', 'draft'].includes(source.type) && all.find((x) => x.id === source.id && x.deleted)
  if (retired && !source.rev) source = { ...source, rev: retired.rev }
  const [value, show] = useState(source),
    [status, mark] = useState(source.rev ? '已保存到本机' : '')
  const current = useRef(source),
    dirty = useRef(false),
    timeout = useRef(),
    pending = useRef(),
    conflict = useRef(null),
    request = useRef(null)
  const trackEdit = (failed = false) => track(current, { current, failed, flush })
  const flush = async () => {
    clearTimeout(timeout.current)
    if (pending.current) return pending.current.then((ok) => (ok ? flush() : false))
    if (!dirty.current) return conflict.current ? false : current.current

    const data = current.current
    if (
      data.type === 'note' &&
      !data.rev &&
      !data.title.trim() &&
      !data.body?.trim() &&
      !data.images?.length &&
      !data.files?.length
    ) {
      dirty.current = false
      track(current, null)
      mark('')
      return data
    }
    if (request.current?.data !== data) request.current = { data, key: id() }
    mark('保存中…')
    dirty.current = false
    const preserve = async () => {
      const latest = current.current
      if (!['note', 'review'].includes(latest.type)) return false
      const copy = {
        type: 'note',
        title: '待合并 · ' + (latest.title || '便签'),
        id: id(),
        tag: '编辑冲突',
        ...conflict.current,
        images: latest.images || [],
        files: latest.files || [],
        body:
          latest.type === 'review'
            ? [
                '复盘日期 ' + latest.day,
                latest.mood,
                latest.body,
                latest.gain,
                latest.improve,
                latest.tomorrow,
                JSON.stringify(latest, null, 2),
              ]
                .filter(Boolean)
                .join('\n\n')
            : latest.body,
      }
      const saved = await save(copy, '同时编辑的内容已另存到便签「编辑冲突」')
      if (saved) conflict.current = saved
      return saved
    }
    const updatingCopy = !!conflict.current
    pending.current = (updatingCopy ? preserve() : save(data, null, preserve, request.current.key)).then(
      (r) => {
        if (updatingCopy && !r) {
          pending.current = null
          dirty.current = true
          trackEdit(true)
          mark('副本未保存，请另存')
          return false
        }
        if (conflict.current) {
          pending.current = null
          mark('已另存至便签「编辑冲突」')
          if (dirty.current) return flush()
          track(current, null)
          return false
        }
        pending.current = null
        if (!r) {
          dirty.current = true
          trackEdit(true)
          mark('未保存，请核对或另存')
          return false
        }
        current.current = { ...current.current, rev: r.rev, updated: r.updated, created: r.created }
        show(current.current)
        if (dirty.current) return flush()
        track(current, null)
        request.current = null
        mark('已保存到本机')
        return current.current
      },
    )
    return pending.current
  }
  function patch(fields, instant = false) {
    current.current = { ...current.current, ...fields }
    show(current.current)
    dirty.current = true
    trackEdit()
    mark('保存中…')
    clearTimeout(timeout.current)
    if (instant) return flush()
    timeout.current = setTimeout(flush, 320)
  }
  useEffect(() => {
    if (
      !conflict.current &&
      source.rev &&
      source.rev > (current.current.rev || 0) &&
      !dirty.current &&
      !pending.current
    ) {
      current.current = source
      show(source)
      mark('已保存到本机')
    }
  }, [source.rev])
  useEffect(() => {
    const leave = () => {
      if (dirty.current) flush()
    }
    const warn = (e) => {
      if (dirty.current || pending.current) {
        leave()
        e.preventDefault()
        e.returnValue = true
      }
    }
    window.addEventListener('pagehide', leave)
    window.addEventListener('beforeunload', warn)
    return () => {
      leave()
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('beforeunload', warn)
    }
  }, [])
  return { value, patch, flush, status, current }
}
export function QuickNote() {
  const [key, next] = useState(0)
  return <Pad key={key} resume={key > 0} reset={() => next((k) => k + 1)} />
}
function Pad({ reset, resume }) {
  const { go, of, upload, today, toast, task } = useApp()
  const [initial] = useState(() => ({
    id: id(),
    type: 'note',
    title: '',
    body: '',
    color: colors[0],
    images: [],
  }))
  const [active, focus] = useState(false)
  const { value, patch, flush, status } = useDraft(of('note').find((n) => n.id === initial.id) || initial)
  const recent = of('note')
    .filter((n) => !n.archived && n.id !== value.id)
    .sort((a, b) => +!!b.pinned - +!!a.pinned)
    .slice(0, 3)
  const input = useRef()
  useEffect(() => {
    if (resume) input.current?.focus({ preventScroll: true })
  }, [])
  async function finish() {
    const r = await flush()
    if (!r?.rev) {
      input.current.focus()
      return
    }
    go(2, r.id)
  }
  const fresh = async () => {
    const r = await flush()
    if (!r?.rev) {
      input.current.focus()
      return
    }
    focus(false)
    reset()
    toast('已保存到便签')
  }
  async function image(file) {
    const img = await upload(file)
    if (img) patch({ images: [...(value.images || []), img] }, true)
  }
  return (
    <section className="card memoCard">
      <Title
        icon={NotebookPen}
        color="gold"
        right={
          <Small
            title="打开便签"
            icon={Maximize2}
            onClick={() => (value.body || value.images?.length ? finish() : go(2))}
          />
        }
      >
        快速备忘
      </Title>
      <div
        className="pad"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) focus(false)
        }}
        onFocus={() => focus(true)}
        style={{ background: value.color }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          image(e.dataTransfer.files[0])
        }}
      >
        <textarea
          aria-label="快速备忘"
          ref={input}
          placeholder="随手记一点想法…"
          value={value.body}
          onFocus={() => focus(true)}
          onBlur={flush}
          onChange={(e) => patch({ body: e.target.value, title: short(e.target.value) })}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault()
              image(e.clipboardData.files[0])
            }
          }}
          onKeyDown={(e) => {
            if (!e.nativeEvent.isComposing && e.key === 'Enter' && e.ctrlKey) {
              e.preventDefault()
              fresh()
            }
          }}
        />
        {value.images?.length > 0 && (
          <Gallery images={value.images} set={(images) => patch({ images })} />
        )}
        {active && (
          <div className="row wrap" onMouseDown={(e) => e.preventDefault()}>
            {['临时备忘', '开发灵感', '工作事项', '生活记录', '重要提醒'].map((tag, i) => (
              <button
                key={tag}
                style={{ fontSize: 12, color: '#6f5c42', fontWeight: value.tag === tag ? 700 : 400 }}
                onClick={() => patch({ tag, color: colors[i] })}
              >
                {tag}
              </button>
            ))}
            <button onClick={() => patch({ body: value.body + '\n\x60\x60\x60\n\n\x60\x60\x60' })}>
              代码块
            </button>
          </div>
        )}
        <div className="row">
          {colors.map((c) => (
            <button
              aria-label={'便签颜色 ' + c}
              key={c}
              className={'swatch ' + (c === value.color ? 'chosen' : '')}
              style={{ background: c }}
              onClick={() => patch({ color: c })}
            />
          ))}
          <div className="spacer" />
          <label className="small" title="插入图片">
            <ImagePlus size={17} />
            <input hidden type="file" accept="image/*" onChange={(e) => image(e.target.files[0])} />
          </label>
          <Small
            icon={ListChecks}
            title="待办清单"
            onClick={() => {
              patch({ body: value.body + (value.body ? '\n' : '') + '- [ ] ' })
              input.current.focus()
            }}
          />
          <Small title="保存并新建" icon={ArrowRight} onClick={fresh} />
        </div>
      </div>
      <div className="between memoBottom">
        <small>
          <span role="status">{status || '自动保存到本机'}</span>
          {active && <span className="padKey"> · Ctrl + Enter 新建</span>}
        </small>
        <button className="link" onClick={() => go(2)}>
          全部便签 <ChevronRight size={14} />
        </button>
      </div>
      {recent.map((r) => (
        <button key={r.id} className="recent" onClick={() => go(2, r.id)}>
          <i style={{ background: r.color || colors[0] }} />
          {r.pinned && <Pin size={12} />}
          <span>{r.title || short(r.body) || '图片便签'}</span>
          <small>{day(r.updated) === today ? clock(new Date(r.updated)) : day(r.updated).slice(5)}</small>
        </button>
      ))}
    </section>
  )
}
function Inline({ s }) {
  const { of, go } = useApp()
  return s.split(/(\*\*[^*]+\*\*|\x60[^\x60]+\x60|\[\[.*?\]\])/g).map((v, i) =>
    v.startsWith('**') ? (
      <strong key={i}>{v.slice(2, -2)}</strong>
    ) : v.startsWith('\x60') ? (
      <code key={i}>{v.slice(1, -1)}</code>
    ) : v.startsWith('[[') ? (
      <button
        className="link"
        key={i}
        onClick={() => {
          const n = of('note').find(
            (x) => x.title === v.slice(2, -2) || x.id === v.slice(2, -2).split('|')[0],
          )
          if (n) go(2, n.id)
        }}
      >
        {v.slice(2, -2).split('|').at(-1)}
      </button>
    ) : (
      v
    ),
  )
}
export function Markdown({ text = '', update }) {
  let code = false,
    language = '',
    lines = []
  return (
    <div className="md">
      {text.split('\n').map((s, i) => {
        const k = s.match(/^(#{1,3})\s(.*)/),
          box = s.match(/^- \[([x ])\] (.*)/)
        if (s.startsWith('\x60\x60\x60')) {
          code = !code
          if (code) {
            language = s.slice(3).trim()
            lines = []
            return null
          }
          return <Code key={i} source={lines.join('\n')} lang={language} />
        }
        if (code) {
          lines.push(s)
          return null
        }
        if (s.startsWith('$$') && s.endsWith('$$')) return <Formula key={i} source={s.slice(2, -2)} />
        if (s.startsWith('|'))
          return (
            <div className="mdRow" key={i}>
              {s
                .slice(1)
                .split('|')
                .map((cell, j) => (
                  <span key={j}>{cell}</span>
                ))}
            </div>
          )
        if (s === '---') return <hr key={i} />
        if (k) return React.createElement('h' + k[1].length, { key: i }, <Inline s={k[2]} />)
        if (box)
          return (
            <div className="row" key={i}>
              <input
                type="checkbox"
                checked={box[1] === 'x'}
                disabled={!update}
                onChange={() => {
                  let a = text.split('\n')
                  a[i] = s.replace(box[1] === 'x' ? '[x]' : '[ ]', box[1] === 'x' ? '[ ]' : '[x]')
                  update(a.join('\n'))
                }}
              />
              {box[2]}
            </div>
          )
        if (s.startsWith('> ')) return <blockquote key={i}>{s.slice(2)}</blockquote>
        return (
          <p key={i}>
            <Inline s={s || ' '} />
          </p>
        )
      })}
    </div>
  )
}
function BlockPanel({ body, change, locate }) {
  const [undo, U] = useState([])
  const parts = noteBlocks(body)
  const apply = (next) => {
    if (next !== body) {
      U([...undo.slice(-19), body])
      change(next)
    }
  }
  const move = (i, to) => apply(moveBlock(body, i, to))
  return (
    <div className="blockPanel">
      <div className="between">
        <small>拖动段落排序，点击正文定位到源码。代码块、表格和列表整组移动。</small>
        <Button
          disabled={!undo.length}
          onClick={() => {
            change(undo.at(-1))
            U(undo.slice(0, -1))
          }}
        >
          撤销段落操作
        </Button>
      </div>
      {parts.map((part, i) => (
        <article
          key={i}
          draggable
          onDragStart={(e) => e.dataTransfer.setData('application/dayflow-block', String(i))}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const raw = e.dataTransfer.getData('application/dayflow-block')
            if (raw !== '') {
              e.preventDefault()
              e.stopPropagation()
              move(Number(raw), i)
            }
          }}
        >
          <b>⠿ {i + 1}</b>
          <button className="blockText" onClick={() => locate(part)}>
            {part.body}
          </button>
          <Button disabled={!i} onClick={() => move(i, i - 1)}>
            上移
          </Button>
          <Button disabled={i === parts.length - 1} onClick={() => move(i, i + 1)}>
            下移
          </Button>
          <Button
            onClick={() => apply(body.slice(0, part.end) + '\n\n' + part.body + body.slice(part.end))}
          >
            复制
          </Button>
          <Button onClick={() => apply(body.slice(0, part.start) + body.slice(part.end))}>移除</Button>
        </article>
      ))}
      {!parts.length && <small>写下第一段内容后，就能在这里排序。</small>}
    </div>
  )
}
function Editor({ note, offset }) {
  const { of, go, api, open, close, upload, save, task, trash, toast, tasks, float } = useApp()
  const { value: n, patch, flush, status } = useDraft(note)
  const [mode, set] = useState('编辑'),
    ref = useRef()
  const [cursor, point] = useState(offset || 0)
  const previewRef = useRef()
  const segments = React.useMemo(() => noteBlocks(n.body), [n.body])
  const currentIndex = Math.max(
    0,
    segments.findLastIndex((s) => s.start <= cursor),
  )
  function locate(part) {
    if (!part) return
    set('分栏')
    point(part.start)
    requestAnimationFrame(() => {
      const input = ref.current
      if (!input) return
      input.focus({ preventScroll: true })
      input.setSelectionRange(part.start, part.end)
      const mirror = document.createElement('div')
      const css = getComputedStyle(input)
      Object.assign(mirror.style, {
        position: 'fixed',
        left: '-10000px',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'break-word',
        width: input.clientWidth + 'px',
        font: css.font,
        lineHeight: css.lineHeight,
        padding: css.padding,
      })
      mirror.textContent = n.body.slice(0, part.start) + ' '
      document.body.append(mirror)
      input.scrollTop = mirror.offsetHeight - input.clientHeight / 3
      mirror.remove()
    })
  }
  useEffect(() => {
    if (offset != null) locate(segments.find((p) => p.end >= offset))
  }, [])
  useEffect(() => {
    if (mode !== '分栏') return
    const box = previewRef.current,
      child = box?.children[currentIndex]
    if (
      child &&
      (child.offsetTop < box.scrollTop ||
        child.offsetTop + child.offsetHeight > box.scrollTop + box.clientHeight)
    )
      box.scrollTop = Math.max(0, child.offsetTop - 38)
  }, [currentIndex, mode])
  const add = (prefix, suffix = '') => {
    const el = ref.current,
      a = el?.selectionStart ?? n.body.length,
      b = el?.selectionEnd ?? a
    const body = n.body.slice(0, a) + prefix + n.body.slice(a, b) + suffix + n.body.slice(b)
    patch({ body })
    set('编辑')
    requestAnimationFrame(() => {
      ref.current?.focus()
      ref.current?.setSelectionRange(b + prefix.length, b + prefix.length)
    })
  }
  async function attach(file) {
    const img = await upload(file)
    if (img) patch({ images: [...(n.images || []), img] }, true)
  }
  async function convert() {
    const r = await flush()
    if (!r?.rev) {
      toast('请先写一点内容')
      return
    }
    const prior = tasks.find((t) => t.noteId === r.id)
    task(
      prior || {
        title: r.title || short(r.body) || '图片便签',
        noteId: r.id,
        checks: r.body
          .split('\n')
          .filter((l) => /^- \[[ x]\]/.test(l))
          .map((l) => ({ s: l.slice(6), done: l[3] === 'x' })),
      },
    )
  }
  async function history() {
    if (!(await flush())) return
    const list = await api('history?id=' + n.id)
    open(
      <Modal name="版本历史" close={close}>
        {list.length ? (
          list.map((v, i) => (
            <section key={i} className="record">
              <div className="between">
                <b>{v.title}</b>
                <small>{new Date(v.time).toLocaleString()}</small>
              </div>
              <p>{v.body}</p>
              <Button
                onClick={() => {
                  patch(
                    {
                      title: v.title,
                      files: v.files || [],
                      tag: v.tag || '',
                      body: v.body,
                      beforeRich: null,
                      images: v.images,
                    },
                    true,
                  )
                  close()
                }}
              >
                恢复此版本
              </Button>
            </section>
          ))
        ) : (
          <Empty title="还没有历史版本" />
        )}
      </Modal>,
    )
  }
  const old = () => flush()
  const [find, Q] = useState(''),
    [replacement, R] = useState(''),
    [compare, S] = useState('')
  const peers = of('note').filter((v) => v.id !== n.id)
  const references = peers.filter(
    (x) => x.body.includes('[[' + n.id + '|') || x.body.includes('[[' + n.title + ']]'),
  )
  const options = Object.fromEntries(peers.map((x) => [x.id, (x.tag || '全部') + ' / ' + x.title]))
  const slash = n.body.split('\n').at(-1)
  const blocks = {
    标题: '## ',
    引用: '> ',
    代码块: '\x60\x60\x60js\n\n\x60\x60\x60',
    公式: '$$x^2$$',
    表格: '| 项目 | 数量 |\n| --- | --- |\n|    |     |',
    待办: '- [ ] ',
    提示: '> 提示　',
    分割线: '---',
  }
  const menu = slash.startsWith('/') ? Object.keys(blocks).filter((k) => k.includes(slash.slice(1))) : []
  const insert = (k) => {
    patch({ body: n.body.slice(0, -slash.length) + blocks[k] })
    ref.current?.focus()
  }
  const html = () => {
    const pre = document.createElement('pre')
    pre.textContent = n.body
    download(n.title + '.html', '<meta charset="utf-8">' + pre.outerHTML, 'text/html')
  }
  return (
    <section
      className="card editor"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        attach(e.dataTransfer.files[0])
      }}
    >
      <div className="between wrap">
        <Tabs
          value={mode}
          items={['编辑', '富文本', '预览', '分栏', '段落']}
          set={async (next) => {
            if (next === '富文本' && !(await flush())) return
            set(next)
          }}
        />
        <div className="row">
          <Small title="置顶" icon={Pin} onClick={() => patch({ pinned: !n.pinned }, true)} />
          <Small title="收藏" icon={Star} onClick={() => patch({ starred: !n.starred }, true)} />
          <Small icon={History} title="版本历史" onClick={history} />
          <Button kind="light" icon={CalendarPlus} onClick={convert}>
            {tasks.some((t) => t.noteId === n.id) ? '关联计划' : '转为计划'}
          </Button>
        </div>
      </div>
      <input
        className="noteTitle"
        placeholder="便签标题"
        value={n.title}
        onChange={(e) => patch({ title: e.target.value })}
        onBlur={old}
      />
      <div className="row noteTags">
        <Tags size={15} />
        <input
          placeholder="添加分类或标签"
          value={n.tag || ''}
          onChange={(e) => patch({ tag: e.target.value })}
        />
        {colors.map((c) => (
          <button
            key={c}
            className={'swatch ' + (n.color === c ? 'chosen' : '')}
            style={{ background: c }}
            onClick={() => patch({ color: c })}
          />
        ))}
      </div>
      <div className="row tools wrap">
        <Small title="标题" icon={Heading} onClick={() => add('## ')} />
        <Small title="粗体" icon={Bold} onClick={() => add('**', '**')} />
        <Small title="待办清单" icon={ListChecks} onClick={() => add('\n- [ ] ')} />
        <Small
          title="代码块"
          icon={CodeXml}
          onClick={() => add('\n\x60\x60\x60\n', '\n\x60\x60\x60\n')}
        />
        <label className="small" title="插入图片">
          <ImagePlus size={17} />
          <input hidden type="file" accept="image/*" onChange={(e) => attach(e.target.files[0])} />
        </label>
        <Small
          title="下载 Markdown"
          icon={FileDown}
          onClick={() => download((n.title || '便签') + '.md', '# ' + n.title + '\n\n' + n.body)}
        />
        <Small
          title="另存副本"
          icon={Copy}
          onClick={async () => {
            const x = await save({ ...n, id: id(), rev: 0, title: n.title + ' 副本' })
            if (x) go(2, x.id)
          }}
        />
        <Small
          title={n.archived ? '取消归档' : '归档'}
          icon={Archive}
          onClick={() => patch({ archived: n.archived ? null : Date.now() }, true)}
        />
        <Small
          title="删除便签"
          icon={Trash2}
          onClick={async () => {
            const x = await flush()
            if (x?.rev && (await trash(x))) go(2)
          }}
        />
      </div>
      <details>
        <summary>更多工具 · 关联、目录、查找与导出</summary>
        <div className="fields">
          <div className="cols">
            <Field label="关联项目">
              <Select
                value={n.projectId || ''}
                options={{ '': '无', ...Object.fromEntries(of('project').map((a) => [a.id, a.title])) }}
                onChange={(e) => patch({ projectId: e.target.value })}
              />
            </Field>
            <Field
              label="文件夹（用 / 区分层级）"
              value={n.folder || ''}
              onChange={(e) => patch({ folder: e.target.value })}
            />
            <Field
              label="提醒时间"
              type="datetime-local"
              value={n.remind || ''}
              onChange={(e) => patch({ remind: e.target.value })}
            />
          </div>
          <div className="cols">
            <Select
              value=""
              options={{ '': '插入便签引用', ...options }}
              onChange={(e) => {
                const x = peers.find((a) => a.id === e.target.value)
                if (x) add('[[' + x.id + '|' + x.title + ']]')
              }}
            />
            <Select
              value={compare}
              options={{ '': '并排对照另一篇', ...options }}
              onChange={(e) => S(e.target.value)}
            />
          </div>
          <div className="row wrap">
            {references.map((x) => (
              <Button
                key={x.id}
                onClick={() =>
                  go(
                    2,
                    x.id +
                      '@' +
                      Math.max(x.body.indexOf('[[' + n.id + '|'), x.body.indexOf('[[' + n.title + ']]')),
                  )
                }
              >
                被引用 · {x.title}
              </Button>
            ))}
            {n.body
              .split('\n')
              .filter((x) => x.startsWith('#'))
              .map((s, i) => (
                <button
                  key={i}
                  className="link"
                  onClick={() => {
                    set('编辑')
                    requestAnimationFrame(() => {
                      const p = n.body.indexOf(s)
                      ref.current?.focus()
                      ref.current?.setSelectionRange(p, p + s.length)
                    })
                  }}
                >
                  {s}
                </button>
              ))}
          </div>
          <div className="row">
            <input placeholder="查找" value={find} onChange={(e) => Q(e.target.value)} />
            <input placeholder="替换为" value={replacement} onChange={(e) => R(e.target.value)} />
            <Button
              disabled={!find}
              onClick={() => patch({ body: n.body.replaceAll(find, () => replacement) })}
            >
              全部替换
            </Button>
          </div>
          <div className="row wrap">
            <Button onClick={() => download(n.title + '.txt', n.body)}>TXT</Button>
            <Button onClick={html}>HTML</Button>
            <Button
              onClick={() => exportPicture(n, toast).catch(() => toast('无法载入图片，请核对本地附件'))}
            >
              预览 PNG
            </Button>
            <Button onClick={() => window.print()}>打印 / PDF</Button>
            <Button
              onClick={async () => {
                if ((await flush())?.rev) float(n.id)
              }}
            >
              悬浮便签
            </Button>
            <Button
              onClick={() => window.open('/#notes/id=' + n.id, '_blank', 'popup,width=1000,height=750')}
            >
              独立窗口
            </Button>
            <Button onClick={() => patch({ isTemplate: !n.isTemplate }, true)}>
              {n.isTemplate ? '移出模板' : '设为模板'}
            </Button>
            <Button onClick={() => open(<Vault source={n} />)}>加密副本</Button>
          </div>
        </div>
      </details>
      {menu.length > 0 && (
        <div className="row wrap">
          {menu.map((k) => (
            <Button key={k} onClick={() => insert(k)}>
              {k}
            </Button>
          ))}
        </div>
      )}
      {n.beforeRich != null && n.beforeRich !== n.body && (
        <div className="between">
          <small>富文本可能调整 Markdown 格式，已保留转换前的源码。</small>
          <Button
            onClick={() => {
              if (window.confirm('还原上次进入富文本前的正文？')) {
                set('编辑')
                patch({ body: n.beforeRich, beforeRich: null }, true)
              }
            }}
          >
            还原转换前源码
          </Button>
        </div>
      )}
      {mode === '段落' ? (
        <BlockPanel body={n.body} change={(body) => patch({ body })} locate={locate} />
      ) : mode === '富文本' ? (
        <Rich value={n.body} onChange={(body, beforeRich) => patch({ body, beforeRich })} />
      ) : (
        <div className="editing">
          {mode !== '预览' && (
            <textarea
              aria-label="便签正文"
              ref={ref}
              onSelect={(e) => point(e.target.selectionStart)}
              onKeyDown={(e) => {
                if (menu.length && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  insert(menu[0])
                }
              }}
              placeholder="写下想法，支持 Markdown 和粘贴图片…"
              value={n.body}
              onBlur={old}
              onChange={(e) =>
                patch({
                  body: e.target.value,
                  ...(!n.title || n.title === short(n.body) ? { title: short(e.target.value) } : {}),
                })
              }
              onPaste={(e) => {
                if (e.clipboardData.files.length) {
                  e.preventDefault()
                  attach(e.clipboardData.files[0])
                }
              }}
            />
          )}
          {mode === '分栏' ? (
            <div className="linkedPreview" ref={previewRef}>
              {segments.map((part, i) => (
                <div
                  key={i}
                  className={currentIndex === i ? 'activeBlock' : ''}
                  onClick={(e) => {
                    if (!e.target.closest('button,input,a')) locate(part)
                  }}
                >
                  {part.body.startsWith('$$') && part.body.endsWith('$$') ? (
                    <Formula source={part.body.slice(2, -2)} />
                  ) : (
                    <Markdown
                      text={part.body}
                      update={(body) =>
                        patch({ body: n.body.slice(0, part.start) + body + n.body.slice(part.end) })
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          ) : (
            mode === '预览' && <Markdown text={n.body} update={(body) => patch({ body })} />
          )}
          {compare && <Markdown text={peers.find((x) => x.id === compare)?.body} />}
        </div>
      )}
      <Files value={n.files} set={(files) => patch({ files }, true)} />
      {n.images?.length > 0 && <Gallery images={n.images} set={(images) => patch({ images }, true)} />}
      <div className="between">
        <small>
          {n.body.length} 字　{n.pinned ? '置顶 ' : ''}
          {n.starred ? '已收藏' : ''}
        </small>
        <button className="link" onClick={flush}>
          {status || '立即保存'}
        </button>
      </div>
    </section>
  )
}
export function Notes() {
  const { of, go, destination, all, save, open } = useApp()
  const [batch, B] = useState([]),
    [view, set] = useState('三栏编辑'),
    [filter, select] = useState('全部便签'),
    [q, search] = useState(''),
    [fresh, newNote] = useState(() =>
      destination === 'new' ? { id: id(), type: 'note', title: '', body: '' } : null,
    )
  const list = of('note'),
    choices = ['全部便签', '置顶便签', '我的收藏', '待办清单', '已归档', '回收站']
  const selected = all
    .filter(
      (n) =>
        n.type === 'note' &&
        (filter === '回收站'
          ? n.deleted
          : !n.deleted &&
            (filter === '已归档'
              ? n.archived
              : !n.archived &&
                (filter === choices[0] ||
                  (filter === choices[1] && n.pinned) ||
                  (filter === choices[2] && n.starred) ||
                  (filter === choices[3] && n.body.includes('- [ ]')) ||
                  filter === n.tag ||
                  (n.folder && filter === '📁 ' + n.folder) ||
                  (filter === '提醒' && n.remind) ||
                  (filter === '模板' && n.isTemplate)))) &&
        [n.body, n.title, n.tag].join('').toLowerCase().includes(q.toLowerCase()),
    )
    .sort((a, b) => +!!b.pinned - +!!a.pinned)
  const [sel, pick] = useState(destination === 'new' ? null : destination?.split('@')[0])
  const n =
    list.find((x) => x.id === fresh?.id) || fresh || selected.find((x) => x.id === sel) || selected[0]
  useEffect(() => {
    if (!fresh && n?.id && n.id !== sel) pick(n.id)
  }, [n?.id, sel, fresh])
  const choose = (x) => {
    pick(x.id)
    newNote(null)
    set('三栏编辑')
  }
  const start = () => {
    select(choices[0])
    search('')
    set('三栏编辑')
    newNote({ type: 'note', id: id(), title: '', body: '', color: colors[0] })
  }
  return (
    <Page
      name="便签"
      sub={list.length + ' 条便签 · 自动保存在这台电脑'}
      actions={
        <>
          <input
            className="inlineInput"
            placeholder="搜索便签和标签"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <Button onClick={() => open(<ImportNote />)}>导入</Button>
          <Button kind="primary" icon={Plus} onClick={start}>
            新建便签
          </Button>
        </>
      }
    >
      <Tabs
        value={view}
        set={set}
        items={['三栏编辑', '便签墙', '列表', '时间轴', '自由画布', '引用图谱', '沉浸写作', '加密便签']}
      />
      {view === '列表' && (
        <div className="row wrap">
          <small>已选 {batch.length}</small>
          {['归档', '删除'].map((v, i) => (
            <Button
              key={i}
              disabled={!batch.length}
              onClick={async () => {
                if (
                  await save(
                    list
                      .filter((x) => batch.includes(x.id))
                      .map((x) => ({ ...x, [i ? 'deleted' : 'archived']: Date.now() })),
                  )
                )
                  B([])
              }}
            >
              {v}选中项
            </Button>
          ))}
        </div>
      )}
      {view === '加密便签' ? (
        <section className="card">
          <Button kind="primary" onClick={() => open(<Vault />)}>
            新建加密便签
          </Button>
          {of('vault').map((x) => (
            <button className="result" key={x.id} onClick={() => open(<Vault note={x} />)}>
              加密便签 · {new Date(x.updated).toLocaleString()}　解锁
            </button>
          ))}
        </section>
      ) : ['自由画布', '引用图谱'].includes(view) ? (
        <Canvas
          notes={selected.filter((n) => !n.deleted)}
          choose={choose}
          key={view}
          graph={view === '引用图谱'}
        />
      ) : (
        <div className="noteGrid">
          {view !== '沉浸写作' && (
            <div className="card categories">
              {[
                ...choices,
                '提醒',
                '模板',
                ...new Set(list.map((n) => (n.folder ? '📁 ' + n.folder : null)).filter(Boolean)),
                ...new Set(list.map((n) => n.tag).filter(Boolean)),
              ].map((f, i) => (
                <button
                  key={i}
                  className={f === filter ? 'on' : ''}
                  onClick={() => {
                    select(f)
                    pick(null)
                    newNote(null)
                  }}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
          {view !== '沉浸写作' && (
            <div
              className={
                'card noteList ' +
                (view !== '三栏编辑' ? 'expanded ' : '') +
                (view === '便签墙' ? 'wall' : '')
              }
            >
              {(view === '时间轴'
                ? selected.slice().sort((a, b) => b.updated - a.updated)
                : selected
              ).map((v) => (
                <button
                  key={v.id}
                  className={'noteTile ' + (v.id === n?.id ? 'selected' : '')}
                  style={view === '便签墙' ? { background: v.color || colors[0] } : {}}
                  onClick={() =>
                    v.deleted
                      ? save({ ...v, deleted: null }, '便签已恢复')
                      : filter === '模板'
                        ? (() => {
                            select(choices[0])
                            set('三栏编辑')
                            newNote({
                              ...v,
                              id: id(),
                              rev: 0,
                              title: v.title + ' 副本',
                              isTemplate: false,
                            })
                          })()
                        : choose(v)
                  }
                >
                  {view === '列表' && (
                    <input
                      type="checkbox"
                      checked={batch.includes(v.id)}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() =>
                        B(batch.includes(v.id) ? batch.filter((x) => x !== v.id) : [...batch, v.id])
                      }
                    />
                  )}
                  {view === '时间轴' && <h4>{new Date(v.updated).toLocaleString()}</h4>}
                  {v.images?.length > 0 && <img className="tilePic" src={'/files/' + v.images[0]} />}
                  <b>
                    {v.pinned ? '★ ' : ''}
                    {v.title || short(v.body) || '图片便签'}
                  </b>
                  <p>{v.body.slice(0, 90)}</p>
                  <small>
                    {day(v.updated)}　{v.deleted ? '点击恢复' : v.tag}
                  </small>
                </button>
              ))}
              {!selected.length && <small>这里还没有便签</small>}
            </div>
          )}
          {['三栏编辑', '沉浸写作'].includes(view) &&
            filter !== '回收站' &&
            (n ? (
              <Editor
                note={n}
                key={n.id}
                offset={destination?.startsWith(n.id + '@') ? Number(destination.split('@')[1]) : null}
              />
            ) : (
              <section className="card flex1">
                <Empty
                  icon={NotebookPen}
                  title="留住灵感的第一步"
                  action={
                    <Button kind="light" onClick={start}>
                      写一条便签
                    </Button>
                  }
                />
              </section>
            ))}
        </div>
      )}
    </Page>
  )
}

async function exportPicture(note, toast) {
  const canvas = document.createElement('canvas')
  canvas.width = 1240
  const ctx = canvas.getContext('2d')
  const rows = []
  const wrap = (text, size) => {
    ctx.font = size + 'px "Microsoft YaHei"'
    for (const para of text.split('\n')) {
      let row = ''
      for (const char of para) {
        if (ctx.measureText(row + char).width > 1090) {
          rows.push({ row, size })
          row = ''
        }
        row += char
      }
      rows.push({ row, size })
    }
  }
  wrap(note.title || '便签', 44)
  wrap('\n' + note.body, 28)
  const photos = await Promise.all(
    (note.images || []).map(async (hash) => {
      const img = new Image()
      img.src = '/files/' + hash
      await img.decode()
      const width = Math.min(1090, img.naturalWidth)
      return {
        img,
        width,
        height: Math.min(1450, Math.round((width * img.naturalHeight) / img.naturalWidth)),
      }
    }),
  )
  const blocks = [...rows.map((r) => ({ ...r, height: r.size * 1.65 })), ...photos]
  const pages = [[]]
  let used = 0
  for (const r of blocks) {
    if (used + r.height > 1550) {
      pages.push([])
      used = 0
    }
    pages.at(-1).push(r)
    used += r.height
  }
  let page = 0
  function draw() {
    canvas.height = 1754
    ctx.fillStyle = '#fffdf6'
    ctx.fillRect(0, 0, 1240, 1754)
    let y = 75
    for (const r of pages[page]) {
      if (r.img) ctx.drawImage(r.img, 75, y, r.width, r.height)
      else {
        ctx.fillStyle = '#18345c'
        ctx.font = r.size + 'px "Microsoft YaHei"'
        ctx.fillText(r.row, 75, y + r.size)
      }
      y += r.height
    }
    ctx.fillStyle = '#7691ba'
    ctx.font = '22px "Segoe UI"'
    ctx.fillText('Dayflow    /    ' + (page + 1) + ' · ' + pages.length, 75, 1684)
  }
  const dialog = document.createElement('dialog')
  dialog.className = 'imageExport'
  const buttons = document.createElement('div')
  for (const title of ['上一页', '下一页', '保存本页 PNG', '关闭']) {
    const b = document.createElement('button')
    b.textContent = title
    b.className = 'btn'
    b.onclick = () => {
      if (title === '关闭') return dialog.close()
      if (title === '保存本页 PNG')
        return canvas.toBlob((blob) => {
          if (!blob) return toast('图片生成失败')
          download((note.title || '便签') + '-' + (page + 1) + '.png', blob, 'image/png')
        })
      page = Math.max(0, Math.min(pages.length - 1, page + (title === '上一页' ? -1 : 1)))
      draw()
    }
    buttons.appendChild(b)
  }
  dialog.append(buttons, canvas)
  document.querySelector('.editor')?.appendChild(dialog)
  dialog.addEventListener('close', () => dialog.remove())
  draw()
  dialog.showModal()
}
export function Floating({ note }) {
  const { float, go } = useApp(),
    [mini, F] = useState(false),
    [xy, M] = useState([Math.min(window.innerWidth - 360, 800), 160]),
    drag = useRef()
  const { value, patch, flush, status } = useDraft(note)
  const [opacity, O] = useState(98)
  return (
    <aside
      className={'floating card ' + (mini ? 'minimized' : '')}
      style={{ left: xy[0], top: xy[1], opacity: opacity / 100 }}
    >
      <div
        className="between"
        onPointerDown={(e) => {
          if (!e.target.closest('button')) {
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current = [e.clientX - xy[0], e.clientY - xy[1]]
          }
        }}
        onPointerMove={(e) => {
          if (drag.current)
            M([
              Math.min(innerWidth - 120, Math.max(0, e.clientX - drag.current[0])),
              Math.min(innerHeight - 60, Math.max(0, e.clientY - drag.current[1])),
            ])
        }}
        onPointerUp={() => (drag.current = null)}
      >
        <b>{value.title || '悬浮便签'}</b>
        <button onClick={() => F(!mini)}>{mini ? '展开' : '收起'}</button>
        <button onClick={() => float(null)}>关闭</button>
      </div>
      {!mini && (
        <>
          <textarea value={value.body} onChange={(e) => patch({ body: e.target.value })} onBlur={flush} />
          <div className="between">
            <small>{status}</small>
            <input
              aria-label="透明度"
              type="range"
              min="50"
              max="100"
              value={opacity}
              onChange={(e) => O(e.target.value)}
            />
            <button
              className="link"
              onClick={() => {
                go(2, note.id)
                float(null)
              }}
            >
              打开
            </button>
          </div>
        </>
      )}
    </aside>
  )
}
